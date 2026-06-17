/**
 * Rate-limit / account-lockout helpers for the login flow.
 *
 * These are exported as plain async functions (not Hono middleware) so that
 * the login handler (`login.ts`) can call them at the right points in the
 * request lifecycle:
 *
 *   1. Before credential verification → call `guardLockout(email, c)`
 *      Returns early with 429 if the account is locked.
 *
 *   2. After a failed credential check → call `onLoginFailure(email)`
 *      Increments the failure counter; may lock the account.
 *
 *   3. After a successful credential check → call `onLoginSuccess(email)`
 *      Clears the failure counter.
 *
 * Requirements: 1.6
 */

import type { Context } from "hono";
import { checkLockout, recordFailedAttempt, clearAttempts } from "./lockout.js";
import { ErrorCode } from "@ats/shared";

// ─── Lockout guard ────────────────────────────────────────────────────────────

/**
 * Checks whether the account for `email` is currently locked.
 * If it is, writes a 429 response to the Hono context and returns `true`
 * (signal to the caller to stop processing).
 * If the account is not locked, returns `false`.
 */
export async function guardLockout(
  email: string,
  c: Context
): Promise<boolean> {
  const status = await checkLockout(email);

  if (status.locked) {
    c.json(
      {
        error_code: ErrorCode.ACCOUNT_LOCKED,
        message: "Account is temporarily locked. Try again later.",
      },
      429
    );
    return true;
  }

  return false;
}

// ─── Post-attempt hooks ───────────────────────────────────────────────────────

/**
 * Records a failed login attempt.
 * Call this after confirming that the credentials were invalid.
 */
export async function onLoginFailure(email: string): Promise<void> {
  await recordFailedAttempt(email);
}

/**
 * Clears the failed-attempt counter for `email`.
 * Call this after confirming that the credentials were valid.
 */
export async function onLoginSuccess(email: string): Promise<void> {
  await clearAttempts(email);
}
