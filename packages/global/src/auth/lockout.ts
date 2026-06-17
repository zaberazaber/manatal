/**
 * Account lockout / rate-limiting module.
 *
 * Tracks failed login attempts per email address using the `login_attempts`
 * table in the Global DB (Drizzle ORM). No Redis dependency.
 *
 * Rules:
 *   - Sliding 15-minute window: if `window_start` is older than 15 minutes,
 *     the fail count resets on the next recorded failure.
 *   - Account is locked when `fail_count` reaches 5 within the window.
 *   - Lock duration: 15 minutes from the moment the 5th failure is recorded.
 *   - Email is hashed (SHA-256, lowercased) before storage.
 *
 * Requirements: 1.6
 */

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { loginAttempts } from "../db/schema.js";

// ─── Constants ────────────────────────────────────────────────────────────────

/** Number of consecutive failures before the account is locked. */
const MAX_FAILURES = 5;

/** Sliding-window duration in milliseconds (15 minutes). */
const WINDOW_MS = 15 * 60 * 1_000;

/** Lock duration in milliseconds (15 minutes). */
const LOCK_MS = 15 * 60 * 1_000;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Returns a SHA-256 hex digest of the lowercased email.
 * This is the primary key used in `login_attempts`.
 */
export function hashEmail(email: string): string {
  return createHash("sha256").update(email.toLowerCase()).digest("hex");
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Checks whether the account associated with `email` is currently locked.
 *
 * Returns `{ locked: true, lockedUntil }` when the account is locked and the
 * lock has not yet expired; returns `{ locked: false }` otherwise.
 */
export async function checkLockout(
  email: string
): Promise<{ locked: boolean; lockedUntil?: Date }> {
  const hash = hashEmail(email);

  const rows = await db
    .select()
    .from(loginAttempts)
    .where(eq(loginAttempts.emailHash, hash))
    .limit(1);

  if (rows.length === 0) {
    return { locked: false };
  }

  const row = rows[0]!;
  const now = new Date();

  if (row.lockedUntil !== null && row.lockedUntil > now) {
    return { locked: true, lockedUntil: row.lockedUntil };
  }

  return { locked: false };
}

/**
 * Records a failed login attempt for `email`.
 *
 * Behaviour:
 *   1. If no record exists, create one with `fail_count = 1` and
 *      `window_start = now()`.
 *   2. If a record exists and `window_start` is older than 15 minutes,
 *      reset `fail_count` to 1 and update `window_start = now()`.
 *   3. Otherwise increment `fail_count`.
 *   4. When `fail_count` reaches `MAX_FAILURES`, set
 *      `locked_until = now() + LOCK_MS`.
 */
export async function recordFailedAttempt(email: string): Promise<void> {
  const hash = hashEmail(email);
  const now = new Date();

  const rows = await db
    .select()
    .from(loginAttempts)
    .where(eq(loginAttempts.emailHash, hash))
    .limit(1);

  if (rows.length === 0) {
    // First failure — insert a new record.
    await db.insert(loginAttempts).values({
      emailHash: hash,
      failCount: 1,
      windowStart: now,
      lockedUntil: null,
    });
    return;
  }

  const row = rows[0]!;
  const windowAgeMs = now.getTime() - row.windowStart.getTime();
  const windowExpired = windowAgeMs > WINDOW_MS;

  // If the window has expired, reset the counter (sliding window reset).
  const newFailCount = windowExpired ? 1 : row.failCount + 1;
  const newWindowStart = windowExpired ? now : row.windowStart;
  const newLockedUntil =
    newFailCount >= MAX_FAILURES
      ? new Date(now.getTime() + LOCK_MS)
      : null;

  await db
    .update(loginAttempts)
    .set({
      failCount: newFailCount,
      windowStart: newWindowStart,
      lockedUntil: newLockedUntil,
    })
    .where(eq(loginAttempts.emailHash, hash));
}

/**
 * Clears the failed-attempt record for `email` after a successful login.
 * Safe to call even when no record exists.
 */
export async function clearAttempts(email: string): Promise<void> {
  const hash = hashEmail(email);
  await db.delete(loginAttempts).where(eq(loginAttempts.emailHash, hash));
}
