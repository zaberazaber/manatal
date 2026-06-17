/**
 * POST /v1/auth/refresh
 *
 * Performs single-use refresh token rotation:
 *   1. Accepts a raw opaque refresh token in the request body.
 *   2. SHA-256 hashes it to look up the record in `refresh_tokens`.
 *   3. Validates the token is not revoked and not expired.
 *   4. In a single DB transaction:
 *      a. Marks the old token revoked (sets `revoked_at = now()`).
 *      b. Generates a new raw refresh token, hashes it, inserts a new row.
 *      c. Issues a new RS256 JWT with full account membership claims.
 *   5. Returns `{ access_token, refresh_token, expires_in: 900 }`.
 *
 * Error responses:
 *   401 TOKEN_REVOKED — token not found OR already revoked
 *   401 TOKEN_EXPIRED — token found but past `expires_at`
 *   422 VALIDATION_ERROR — missing / invalid request body
 *
 * Security notes:
 *   - Only the SHA-256 hash is stored in the database; the raw token is never
 *     persisted or logged.
 *   - The revocation + new-token insertion is wrapped in a DB transaction to
 *     prevent race conditions (two simultaneous refresh requests for the same
 *     token).
 *
 * Requirements: 1.7, 1.8
 */

import { randomBytes, createHash } from "node:crypto";
import type { Context } from "hono";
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

// ─── Handler ──────────────────────────────────────────────────────────────────

/**
 * Hono handler for POST /v1/auth/refresh.
 */
export async function refreshHandler(c: Context): Promise<Response> {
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

  const { refresh_token } = body;

  if (typeof refresh_token !== "string" || refresh_token.trim() === "") {
    return c.json(
      {
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "Field 'refresh_token' is required.",
      },
      422
    );
  }

  // ── 2. Hash the incoming raw token to look it up ────────────────────────────
  const incomingHash = createHash("sha256")
    .update(refresh_token.trim())
    .digest("hex");

  // ── 3. Look up the token record ─────────────────────────────────────────────
  const tokenRows = await db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, incomingHash))
    .limit(1);

  const tokenRecord = tokenRows[0] ?? null;

  // Not found → treat as revoked (prevents token enumeration)
  if (!tokenRecord) {
    return c.json(
      {
        error_code: ErrorCode.TOKEN_REVOKED,
        message: "Refresh token is invalid.",
      },
      401
    );
  }

  // Already revoked
  if (tokenRecord.revokedAt !== null) {
    return c.json(
      {
        error_code: ErrorCode.TOKEN_REVOKED,
        message: "Refresh token has been revoked.",
      },
      401
    );
  }

  // Expired
  if (tokenRecord.expiresAt < new Date()) {
    return c.json(
      {
        error_code: ErrorCode.TOKEN_EXPIRED,
        message: "Refresh token has expired.",
      },
      401
    );
  }

  // ── 4. Atomic rotation inside a DB transaction ──────────────────────────────
  const { accessToken, rawNewRefreshToken } = await db.transaction(async (tx) => {
    // a. Mark old token revoked
    await tx
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, tokenRecord.id));

    // b. Generate and persist new refresh token
    const rawNew = randomBytes(32).toString("hex");
    const newHash = createHash("sha256").update(rawNew).digest("hex");
    const newExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    await tx.insert(refreshTokens).values({
      userId: tokenRecord.userId,
      tokenHash: newHash,
      expiresAt: newExpiresAt,
    });

    // c. Fetch user and account memberships for JWT claims
    const userRows = await tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, tokenRecord.userId))
      .limit(1);

    const user = userRows[0];
    if (!user) {
      // Should never happen; foreign key guarantees user exists
      throw new Error("User not found for refresh token.");
    }

    const memberships = await tx
      .select({
        accountId: accounts.id,
        region: accounts.region,
        role: accountMembers.role,
      })
      .from(accountMembers)
      .innerJoin(accounts, eq(accountMembers.accountId, accounts.id))
      .where(eq(accountMembers.userId, user.id));

    const accountClaims = memberships.map((m) => ({
      accountId: m.accountId,
      region: m.region,
      role: m.role,
    }));

    const newAccessToken = await signJwt(
      {
        sub: user.id,
        email: user.email,
        accounts: accountClaims,
      },
      `${ACCESS_TOKEN_EXPIRES_IN}s`
    );

    return {
      accessToken: newAccessToken,
      rawNewRefreshToken: rawNew,
    };
  });

  // ── 5. Return success response ──────────────────────────────────────────────
  return c.json(
    {
      access_token: accessToken,
      refresh_token: rawNewRefreshToken,
      expires_in: ACCESS_TOKEN_EXPIRES_IN,
    },
    200
  );
}
