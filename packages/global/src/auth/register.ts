/**
 * POST /v1/auth/register
 *
 * Creates a new User identity in the Global Store.
 *
 * Request body:  { email, password, display_name }
 * Success:       201 { id, email, display_name, created_at }
 * Errors:
 *   422 VALIDATION_ERROR  — missing fields or password policy violation
 *   409 DUPLICATE_EMAIL   — email already registered
 *
 * Requirements: 1.2, 1.3, 1.9
 */

import type { Context } from "hono";
import bcryptjs from "bcryptjs";
import { db } from "../db/client.js";
import { users } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";

// Salt rounds for bcrypt (12 is the recommended production value)
const SALT_ROUNDS = 12;

/**
 * Validates the password against the policy:
 *   - Minimum 8 characters
 *   - At least one uppercase letter (A-Z)
 *   - At least one lowercase letter (a-z)
 *   - At least one digit (0-9)
 *   - At least one special character (non-alphanumeric)
 *
 * Returns a human-readable error message if the password is invalid,
 * or null if the password satisfies all requirements.
 */
export function validatePasswordPolicy(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must contain at least one uppercase letter.";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must contain at least one lowercase letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must contain at least one digit.";
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return "Password must contain at least one special character.";
  }
  return null; // valid
}

/**
 * Detects whether a PostgreSQL error represents a unique constraint violation.
 * pg driver surfaces this as error code "23505".
 */
function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as Record<string, unknown>)["code"] === "23505"
  );
}

/**
 * Hono handler for POST /v1/auth/register.
 */
export async function registerHandler(c: Context): Promise<Response> {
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

  const { email, password, display_name } = body;

  // ── 1. Input presence validation ─────────────────────────────────────────
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    typeof display_name !== "string" ||
    email.trim() === "" ||
    display_name.trim() === ""
  ) {
    return c.json(
      {
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "Fields 'email', 'password', and 'display_name' are required.",
      },
      422
    );
  }

  // ── 2. Password policy validation ────────────────────────────────────────
  const policyViolation = validatePasswordPolicy(password);
  if (policyViolation !== null) {
    return c.json(
      {
        error_code: ErrorCode.VALIDATION_ERROR,
        message: policyViolation,
      },
      422
    );
  }

  // ── 3. Hash password ─────────────────────────────────────────────────────
  const passwordHash = await bcryptjs.hash(password, SALT_ROUNDS);

  // ── 4. Persist user record ───────────────────────────────────────────────
  try {
    const [newUser] = await db
      .insert(users)
      .values({
        email: email.trim().toLowerCase(),
        passwordHash,
        displayName: display_name.trim(),
      })
      .returning({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        createdAt: users.createdAt,
      });

    return c.json(
      {
        id: newUser!.id,
        email: newUser!.email,
        display_name: newUser!.displayName,
        created_at: newUser!.createdAt,
      },
      201
    );
  } catch (err: unknown) {
    if (isUniqueViolation(err)) {
      return c.json(
        {
          error_code: ErrorCode.DUPLICATE_EMAIL,
          message: "A user with this email already exists.",
        },
        409
      );
    }
    // Unexpected DB error — re-throw so Hono's error handler deals with it
    throw err;
  }
}
