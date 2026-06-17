/**
 * POST /v1/accounts
 *
 * Creates a new Account in the Global Store and assigns the creating
 * User the Owner role in `account_members`.
 *
 * Authentication:
 *   Reads the authenticated user's ID from the `X-User-Id` request header.
 *   This is a placeholder — task 10.1 will replace it with a real JWT middleware
 *   that populates `c.get('userId')` after verifying the Bearer token.
 *
 * Request body:  { name, region }
 * Success:       201 { id, name, region, created_at }
 * Errors:
 *   401 UNAUTHENTICATED       — missing X-User-Id header
 *   422 INVALID_REGION        — region not in the supported enum
 *   422 VALIDATION_ERROR      — name violates length / character constraints
 *   409 DUPLICATE_ACCOUNT_NAME — (region, name) pair already exists
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4, 2.5
 */

import type { Context } from "hono";
import { db } from "../db/client.js";
import { accounts, accountMembers } from "../db/schema.js";
import { ErrorCode, SUPPORTED_REGIONS } from "@ats/shared";
import type { Region } from "@ats/shared";

/**
 * Valid account name: 1–100 characters, only alphanumeric, hyphens, or spaces.
 * Requirement 2.4
 */
export const ACCOUNT_NAME_PATTERN = /^[a-zA-Z0-9\- ]+$/;
export const ACCOUNT_NAME_MAX_LENGTH = 100;

/**
 * Returns null if the account name is valid, or a human-readable error string otherwise.
 * Valid: 1–100 characters, only letters, digits, hyphens, or spaces.
 * Requirement 2.4
 *
 * @param name - Value to validate (accepts `unknown` to allow direct use with parsed JSON)
 */
export function validateAccountName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.length > 0 &&
    name.length <= ACCOUNT_NAME_MAX_LENGTH &&
    ACCOUNT_NAME_PATTERN.test(name)
  );
}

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
  const msg =
    typeof err === "object" && err !== null && "constraint_name" in err
      ? (err as Record<string, unknown>)["constraint_name"]
      : typeof err === "object" && err !== null && "constraint" in err
        ? (err as Record<string, unknown>)["constraint"]
        : "";
  // Check both the Drizzle/postgres.js constraint field and the message for the index name
  if (typeof msg === "string" && msg.includes("accounts_region_name_uniq")) {
    return true;
  }
  // Fall back to inspecting the error message string
  const message =
    typeof err === "object" && err !== null && "message" in err
      ? String((err as Record<string, unknown>)["message"])
      : "";
  return message.includes("accounts_region_name_uniq");
}

/**
 * Hono handler for POST /v1/accounts.
 */
export async function createAccountHandler(c: Context): Promise<Response> {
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

  // ── 2. Parse request body ────────────────────────────────────────────────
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

  const { name, region } = body;

  // ── 3. Region validation ─────────────────────────────────────────────────
  // Requirement 2.1: region must be one of the 5 supported values
  if (typeof region !== "string" || !(SUPPORTED_REGIONS as string[]).includes(region)) {
    return c.json(
      {
        error_code: ErrorCode.INVALID_REGION,
        message: `Region must be one of: ${SUPPORTED_REGIONS.join(", ")}`,
      },
      422
    );
  }

  // ── 4. Account name validation ───────────────────────────────────────────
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

  // ── 5. Persist in a DB transaction ───────────────────────────────────────
  // Requirement 2.3: creator gets owner role; 2.5: UNIQUE(region, name)
  try {
    const result = await db.transaction(async (tx) => {
      // a. Insert account
      const [newAccount] = await tx
        .insert(accounts)
        .values({
          name: name.trim(),
          region: region as Region,
        })
        .returning({
          id: accounts.id,
          name: accounts.name,
          region: accounts.region,
          createdAt: accounts.createdAt,
        });

      if (!newAccount) {
        throw new Error("Account insert returned no rows.");
      }

      // b. Assign creator as owner in account_members
      await tx.insert(accountMembers).values({
        accountId: newAccount.id,
        userId: userId.trim(),
        role: "owner",
      });

      return newAccount;
    });

    // ── 6. Return 201 with the new account ───────────────────────────────
    return c.json(
      {
        id: result.id,
        name: result.name,
        region: result.region,
        created_at: result.createdAt,
      },
      201
    );
  } catch (err: unknown) {
    // Requirement 2.5: duplicate (region, name) → 409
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
    // Any other unique violation (e.g. duplicate account_member insert) — propagate
    throw err;
  }
}
