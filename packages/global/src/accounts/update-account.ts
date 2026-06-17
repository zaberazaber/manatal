/**
 * PATCH /v1/accounts/:accountId
 *
 * Updates an Account's settings. Currently only `name` is updatable.
 * Restricted to Users with `role = 'owner'` or `role = 'admin'` in the Account.
 *
 * Authentication:
 *   Reads the authenticated user's ID from the `X-User-Id` request header.
 *   This is a placeholder — task 10.1 will replace it with real JWT middleware.
 *
 * Request body:  { name }
 * Success:       200 { id, name, region, updated_at }
 * Errors:
 *   401 UNAUTHENTICATED       — missing X-User-Id header
 *   403 FORBIDDEN             — User is not a member, or lacks Owner/Admin role
 *   422 VALIDATION_ERROR      — name violates length / character constraints
 *   409 DUPLICATE_ACCOUNT_NAME — (region, name) pair already exists
 *
 * Requirements: 2.4, 3.8
 */

import type { Context } from "hono";
import { and, eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { accounts, accountMembers } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";
import { validateAccountName } from "./create-account.js";

/**
 * Detects whether an error is a PostgreSQL unique constraint violation (23505).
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
 * Detects whether a unique violation is specifically on the accounts_region_name_uniq index.
 */
function isRegionNameViolation(err: unknown): boolean {
  if (!isUniqueViolation(err)) return false;
  const constraint =
    typeof err === "object" && err !== null && "constraint_name" in err
      ? (err as Record<string, unknown>)["constraint_name"]
      : typeof err === "object" && err !== null && "constraint" in err
        ? (err as Record<string, unknown>)["constraint"]
        : "";
  if (typeof constraint === "string" && constraint.includes("accounts_region_name_uniq")) {
    return true;
  }
  const message =
    typeof err === "object" && err !== null && "message" in err
      ? String((err as Record<string, unknown>)["message"])
      : "";
  return message.includes("accounts_region_name_uniq");
}

/**
 * Hono handler for PATCH /v1/accounts/:accountId.
 */
export async function updateAccountHandler(c: Context): Promise<Response> {
  // ── 1. Authentication — read user ID from placeholder header ─────────────
  const userId = c.req.header("X-User-Id");
  if (!userId || userId.trim() === "") {
    return c.json(
      {
        error_code: ErrorCode.UNAUTHENTICATED,
        message: "Authentication required. Provide a valid X-User-Id header.",
      },
      401
    );
  }

  const accountId = c.req.param("accountId");

  // ── 2. Verify membership and role (Owner or Admin only) ───────────────────
  // Requirement 3.8: only Owner/Admin can update account settings
  const [membership] = await db
    .select({ role: accountMembers.role })
    .from(accountMembers)
    .where(
      and(
        eq(accountMembers.accountId, accountId),
        eq(accountMembers.userId, userId.trim())
      )
    )
    .limit(1);

  if (!membership || (membership.role !== "owner" && membership.role !== "admin")) {
    return c.json(
      {
        error_code: ErrorCode.FORBIDDEN,
        message: "Only account Owners and Admins can update account settings.",
      },
      403
    );
  }

  // ── 3. Parse request body ─────────────────────────────────────────────────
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

  const { name } = body;

  // ── 4. Validate account name ──────────────────────────────────────────────
  // Requirement 2.4: 1–100 chars, only alphanumeric / hyphens / spaces
  if (!validateAccountName(name)) {
    return c.json(
      {
        error_code: ErrorCode.VALIDATION_ERROR,
        message:
          "Account name must be 1\u2013100 characters and contain only letters, digits, hyphens, or spaces.",
      },
      422
    );
  }

  // ── 5. Update the account ─────────────────────────────────────────────────
  try {
    const now = new Date();
    const [updated] = await db
      .update(accounts)
      .set({
        name: name.trim(),
        updatedAt: now,
      })
      .where(eq(accounts.id, accountId))
      .returning({
        id: accounts.id,
        name: accounts.name,
        region: accounts.region,
        updatedAt: accounts.updatedAt,
      });

    if (!updated) {
      // Account ID not found — treat as forbidden (don't leak account existence)
      return c.json(
        {
          error_code: ErrorCode.FORBIDDEN,
          message: "Only account Owners and Admins can update account settings.",
        },
        403
      );
    }

    // ── 6. Return 200 with updated fields ─────────────────────────────────
    return c.json(
      {
        id: updated.id,
        name: updated.name,
        region: updated.region,
        updated_at: updated.updatedAt,
      },
      200
    );
  } catch (err: unknown) {
    // Requirement 2.5 / 2.4: duplicate (region, name) on update → 409
    if (isRegionNameViolation(err)) {
      return c.json(
        {
          error_code: ErrorCode.DUPLICATE_ACCOUNT_NAME,
          message:
            "An account with this name already exists in the selected region.",
        },
        409
      );
    }
    throw err;
  }
}
