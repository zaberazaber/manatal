/**
 * POST /v1/accounts/:accountId/invitations
 *
 * Creates a new Invitation for the given Account and sends the token to the
 * invitee's email address (email delivery is out-of-scope here; the raw token
 * is intentionally NOT included in the API response — in production it would be
 * emailed to the invitee after this endpoint returns).
 *
 * Authentication:
 *   Reads the authenticated user's ID from the `X-User-Id` request header.
 *   This is a placeholder — task 10.1 will replace it with a real JWT middleware.
 *
 * Authorization:
 *   Only account Owners and Admins may create invitations (Requirement 3.9).
 *
 * Request body:  { email }
 * Success:       201 { id, account_id, invitee_email, expires_at, created_at }
 * Errors:
 *   401 UNAUTHENTICATED        — missing X-User-Id header
 *   403 FORBIDDEN              — user is not a member, or has role 'member'
 *   422 VALIDATION_ERROR       — email is missing or has invalid format
 *   409 DUPLICATE_INVITATION   — pending invitation already exists for this email in this account
 *
 * Requirements: 3.1, 3.2, 3.9
 */

import { randomBytes, createHash } from "crypto";
import type { Context } from "hono";
import { eq, and } from "drizzle-orm";
import { db } from "../db/client.js";
import { accountMembers, invitations } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";

/** 72 hours in milliseconds */
const EXPIRY_MS = 72 * 60 * 60 * 1000;

/**
 * Basic email format check: non-empty string that contains exactly one '@'
 * with at least one character on each side.
 * A full RFC 5322 validator is not required here per task spec.
 */
export function isValidEmail(value: unknown): value is string {
  if (typeof value !== "string" || value.trim().length === 0) return false;
  const parts = value.trim().split("@");
  return parts.length === 2 && parts[0]!.length > 0 && parts[1]!.length > 0;
}

/**
 * Detects whether an error is a PostgreSQL unique constraint violation (code 23505).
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
 * Detects whether the unique violation is on the pending-invitation partial index
 * `invitations_pending_account_email_uniq`.
 */
function isPendingInvitationViolation(err: unknown): boolean {
  if (!isUniqueViolation(err)) return false;

  const constraintName =
    typeof err === "object" && err !== null && "constraint_name" in err
      ? String((err as Record<string, unknown>)["constraint_name"])
      : typeof err === "object" && err !== null && "constraint" in err
        ? String((err as Record<string, unknown>)["constraint"])
        : "";

  if (constraintName.includes("invitations_pending_account_email_uniq")) {
    return true;
  }

  // Fall back to the error message string in case the driver surfaces it differently
  const message =
    typeof err === "object" && err !== null && "message" in err
      ? String((err as Record<string, unknown>)["message"])
      : "";
  return message.includes("invitations_pending_account_email_uniq");
}

/**
 * Hono handler for POST /v1/accounts/:accountId/invitations.
 */
export async function createInvitationHandler(c: Context): Promise<Response> {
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

  // ── 2. Extract accountId from route params ───────────────────────────────
  const accountId = c.req.param("accountId");

  // ── 3. Authorization — verify membership and role ────────────────────────
  // Requirements 3.9: only Owners and Admins can send invitations.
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

  if (!membership) {
    // User is not a member of this account at all
    return c.json(
      {
        error_code: ErrorCode.FORBIDDEN,
        message: "Only account Owners and Admins can send invitations.",
      },
      403
    );
  }

  if (membership.role === "member") {
    // User is a member but lacks admin/owner privileges (Requirement 3.9)
    return c.json(
      {
        error_code: ErrorCode.FORBIDDEN,
        message: "Only account Owners and Admins can send invitations.",
      },
      403
    );
  }

  // ── 4. Parse request body ─────────────────────────────────────────────────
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

  const { email } = body;

  // ── 5. Email validation ───────────────────────────────────────────────────
  if (!isValidEmail(email)) {
    return c.json(
      {
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "A valid email address is required.",
      },
      422
    );
  }

  const normalizedEmail = email.trim().toLowerCase();

  // ── 6. Generate invitation token ──────────────────────────────────────────
  // Requirement 3.1: 256-bit cryptographically random token.
  // SECURITY NOTE: The raw token is NOT returned in the API response.
  // In production this token would be embedded in an invitation email link
  // sent directly to the invitee. Only the SHA-256 hash is persisted in the DB.
  const rawToken = randomBytes(32).toString("hex"); // 256 bits → 64-char hex
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");

  // ── 7. Compute expiry — now + 72 hours ────────────────────────────────────
  const now = new Date();
  const expiresAt = new Date(now.getTime() + EXPIRY_MS);

  // ── 8. Persist invitation ─────────────────────────────────────────────────
  try {
    const [newInvitation] = await db
      .insert(invitations)
      .values({
        accountId,
        inviteeEmail: normalizedEmail,
        tokenHash,
        expiresAt,
      })
      .returning({
        id: invitations.id,
        accountId: invitations.accountId,
        inviteeEmail: invitations.inviteeEmail,
        expiresAt: invitations.expiresAt,
        createdAt: invitations.createdAt,
      });

    if (!newInvitation) {
      throw new Error("Invitation insert returned no rows.");
    }

    // ── 9. Return 201 — raw token intentionally omitted ───────────────────
    return c.json(
      {
        id: newInvitation.id,
        account_id: newInvitation.accountId,
        invitee_email: newInvitation.inviteeEmail,
        expires_at: newInvitation.expiresAt,
        created_at: newInvitation.createdAt,
      },
      201
    );
  } catch (err: unknown) {
    // Requirement 3.2: duplicate pending invitation for (account, email) → 409
    if (isPendingInvitationViolation(err)) {
      return c.json(
        {
          error_code: ErrorCode.DUPLICATE_INVITATION,
          message:
            "A pending invitation already exists for this email address in this account.",
        },
        409
      );
    }
    throw err;
  }
}
