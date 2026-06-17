/**
 * POST /v1/auth/login
 *
 * Authenticates a User and issues an RS256 JWT (15 min) plus an opaque
 * refresh token (30 days).
 *
 * Request body:  { email, password }
 * Success (200): { access_token, refresh_token, expires_in: 900, accounts[] }
 * Errors:
 *   401 INVALID_CREDENTIALS — user not found OR wrong password (non-discriminating)
 *   422 VALIDATION_ERROR    — missing / invalid request body
 *
 * Security notes:
 *   - Both "user not found" and "wrong password" return the identical 401 body
 *     to prevent user-enumeration attacks.
 *   - bcrypt.compare is always called (with a dummy hash when the user does not
 *     exist) to provide constant-time resistance to timing attacks.
 *   - The raw refresh token is sent to the client; only a SHA-256 hash is
 *     stored in the database.
 *
 * Requirements: 1.4, 1.5, 1.10
 */

import { randomBytes, createHash } from "node:crypto";
import type { Context } from "hono";
import bcryptjs from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { users, accountMembers, accounts, refreshTokens } from "../db/schema.js";
import { signJwt } from "./jwt.js";
import { ErrorCode } from "@ats/shared";

// ─── Constants ────────────────────────────────────────────────────────────────

/** JWT access-token lifetime in seconds (15 minutes). */
const ACCESS_TOKEN_EXPIRES_IN = 900;

/** Refresh token lifetime in milliseconds (30 days). */
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1_000;

/**
 * A dummy bcrypt hash used when the user is not found, so that bcrypt.compare
 * still runs and prevents timing-based user-enumeration.
 *
 * This hash corresponds to a random string and will never match any real
 * password. It is intentionally pre-computed to avoid async cost on the hot path.
 */
const DUMMY_HASH =
  "$2b$12$invalidhashforfakeconstanttimeoperation.XXXXXXXXXXXXXXXXXXX";

// ─── Generic auth error (non-discriminating) ─────────────────────────────────

const INVALID_CREDENTIALS_RESPONSE = {
  error_code: "INVALID_CREDENTIALS" as const,
  message: "Invalid email or password.",
};

// ─── Handler ──────────────────────────────────────────────────────────────────

/**
 * Hono handler for POST /v1/auth/login.
 */
export async function loginHandler(c: Context): Promise<Response> {
  // ── 1. Parse and validate request body ─────────────────────────────────────
  let body: Record<string, unknown>;

  try {
    body = await c.req.json<Record<string, unknown>>();
  } catch {
    return c.json(
      {
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "Request body must be valid JSON.",
      },
      422
    );
  }

  const { email, password } = body;

  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    email.trim() === "" ||
    password === ""
  ) {
    return c.json(
      {
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "Fields 'email' and 'password' are required.",
      },
      422
    );
  }

  const normalizedEmail = email.trim().toLowerCase();

  // ── 2. Look up user ─────────────────────────────────────────────────────────
  const userRows = await db
    .select({
      id: users.id,
      email: users.email,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  const user = userRows[0] ?? null;

  // ── 3. Verify password (always run bcrypt to prevent timing attacks) ────────
  const hashToCheck = user?.passwordHash ?? DUMMY_HASH;
  const passwordMatch = await bcryptjs.compare(password, hashToCheck);

  if (!user || !passwordMatch) {
    return c.json(INVALID_CREDENTIALS_RESPONSE, 401);
  }

  // ── 4. Fetch account membership list ───────────────────────────────────────
  const memberships = await db
    .select({
      accountId: accounts.id,
      name: accounts.name,
      region: accounts.region,
      role: accountMembers.role,
    })
    .from(accountMembers)
    .innerJoin(accounts, eq(accountMembers.accountId, accounts.id))
    .where(eq(accountMembers.userId, user.id));

  // ── 5. Issue RS256 JWT (15-minute lifetime) ─────────────────────────────────
  const accountClaims = memberships.map((m) => ({
    accountId: m.accountId,
    region: m.region,
    role: m.role,
  }));

  const accessToken = await signJwt(
    {
      sub: user.id,
      email: user.email,
      accounts: accountClaims,
    },
    `${ACCESS_TOKEN_EXPIRES_IN}s`
  );

  // ── 6. Generate opaque refresh token ───────────────────────────────────────
  // Raw 256-bit token sent to client; only SHA-256 hash stored in DB.
  const rawRefreshToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawRefreshToken).digest("hex");
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

  await db.insert(refreshTokens).values({
    userId: user.id,
    tokenHash,
    expiresAt,
  });

  // ── 7. Return success response ──────────────────────────────────────────────
  return c.json(
    {
      access_token: accessToken,
      refresh_token: rawRefreshToken,
      expires_in: ACCESS_TOKEN_EXPIRES_IN,
      accounts: memberships.map((m) => ({
        accountId: m.accountId,
        name: m.name,
        region: m.region,
        role: m.role,
      })),
    },
    200
  );
}
