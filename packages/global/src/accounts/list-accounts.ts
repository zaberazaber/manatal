/**
 * GET /v1/accounts
 *
 * Returns all Accounts the authenticated User is a member of,
 * along with their role in each Account.
 *
 * Authentication:
 *   Reads the authenticated user's ID from the `X-User-Id` request header.
 *   This is a placeholder — task 10.1 will replace it with real JWT middleware.
 *
 * Success:  200 { accounts: [{ id, name, region, role, created_at }] }
 * Errors:
 *   401 UNAUTHENTICATED — missing X-User-Id header
 *
 * Requirements: 2.4, 3.8
 */

import type { Context } from "hono";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { accounts, accountMembers } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";

/**
 * Hono handler for GET /v1/accounts.
 */
export async function listAccountsHandler(c: Context): Promise<Response> {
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

  // ── 2. Query account_members joined with accounts ─────────────────────────
  const rows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      region: accounts.region,
      role: accountMembers.role,
      created_at: accounts.createdAt,
    })
    .from(accountMembers)
    .innerJoin(accounts, eq(accountMembers.accountId, accounts.id))
    .where(eq(accountMembers.userId, userId.trim()));

  // ── 3. Return 200 with the accounts list ──────────────────────────────────
  return c.json(
    {
      accounts: rows.map((row) => ({
        id: row.id,
        name: row.name,
        region: row.region,
        role: row.role,
        created_at: row.created_at,
      })),
    },
    200
  );
}
