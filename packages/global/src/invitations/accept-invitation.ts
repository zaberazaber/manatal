/**
 * POST /v1/invitations/:token/accept
 *
 * Accepts an invitation, creating an account_members record and linking the
 * Account to the authenticated User's global identity.
 *
 * Authentication:
 *   Reads the authenticated user's ID from the `X-User-Id` request header.
 *   This is a placeholder — task 10.1 will replace it with a real JWT middleware.
 *
 * The `:token` path param is the raw 256-bit hex token.  We SHA-256 hash it
 * before looking it up so the plain-text token never touches the database.
 *
 * Success:  200 { account_id, role: 'member' }
 * Errors:
 *   401 UNAUTHENTICATED        — missing X-User-Id header
 *   404 NOT_FOUND              — no invitation found for this token
 *   409 INVITATION_ALREADY_USED — invitation has already been accepted
 *   410 INVITATION_EXPIRED     — invitation is past its expiry date or marked expired
 *
 * Requirements: 3.3, 3.4, 3.5, 3.6, 3.7
 */

import { createHash } from "crypto";
import type { Context } from "hono";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { invitations, accountMembers } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";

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
 * Detects whether the unique violation is on the account_members unique index
 * `account_members_account_user_uniq` (user is already a member of this account).
 */
function isAlreadyMemberViolation(err: unknown): boolean {
  if (!isUniqueViolation(err)) return false;

  const detail = [
    "constraint_name" in (err as Record<string, unknown>)
      ? String((err as Record<string, unknown>)["constraint_name"])
      : "",
    "constraint" in (err as Record<string, unknown>)
      ? String((err as Record<string, unknown>)["constraint"])
      : "",
    "message" in (err as Record<string, unknown>)
      ? String((err as Record<string, unknown>)["message"])
      : "",
  ].join(" ");

  return detail.includes("account_members_account_user_uniq");
}

/**
 * Hono handler for POST /v1/invitations/:token/accept.
 */
export async function acceptInvitationHandler(c: Context): Promise<Response> {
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
  const trimmedUserId = userId.trim();

  // ── 2. Hash the raw token from the URL ────────────────────────────────────
  const rawToken = c.req.param("token");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");

  // ── 3. Look up invitation by token hash ───────────────────────────────────
  const [invitation] = await db
    .select({
      id: invitations.id,
      accountId: invitations.accountId,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
    })
    .from(invitations)
    .where(eq(invitations.tokenHash, tokenHash))
    .limit(1);

  if (!invitation) {
    return c.json(
      {
        error_code: ErrorCode.NOT_FOUND,
        message: "Invitation not found.",
      },
      404
    );
  }

  // ── 4. Already accepted? (409, not 410 — per requirements) ───────────────
  // Requirement 3.6: re-acceptance attempt must return INVITATION_ALREADY_USED.
  if (invitation.status === "accepted") {
    return c.json(
      {
        error_code: ErrorCode.INVITATION_ALREADY_USED,
        message: "This invitation has already been accepted.",
      },
      409
    );
  }

  // ── 5. Expired? (by timestamp or explicit status) ─────────────────────────
  const now = new Date();
  if (invitation.expiresAt < now || invitation.status === "expired") {
    return c.json(
      {
        error_code: ErrorCode.INVITATION_EXPIRED,
        message: "This invitation has expired.",
      },
      410
    );
  }

  // ── 6. Transactional accept ───────────────────────────────────────────────
  // a. Mark invitation as accepted.
  // b. Insert account_members record with role='member'.
  //    If user is already a member (unique constraint violation), ignore and continue.
  // Requirements: 3.5, 3.7
  await db.transaction(async (tx) => {
    // a. Update invitation status → accepted
    await tx
      .update(invitations)
      .set({ status: "accepted" })
      .where(eq(invitations.id, invitation.id));

    // b. Insert membership record; ignore duplicate (user already a member)
    try {
      await tx.insert(accountMembers).values({
        accountId: invitation.accountId,
        userId: trimmedUserId,
        role: "member",
      });
    } catch (err: unknown) {
      if (isAlreadyMemberViolation(err)) {
        // User is already a member of this account — that's fine, just continue.
        // The invitation is still marked accepted so it cannot be re-used.
        return;
      }
      throw err;
    }
  });

  // ── 7. Return success ─────────────────────────────────────────────────────
  return c.json(
    {
      account_id: invitation.accountId,
      role: "member",
    },
    200
  );
}
