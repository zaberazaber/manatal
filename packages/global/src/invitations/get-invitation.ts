/**
 * GET /v1/invitations/:token
 *
 * Public endpoint — retrieves invitation details by raw token so the frontend
 * can show the invite summary before the user registers/logs in and accepts.
 *
 * The `:token` path param is the raw 256-bit hex token.  We SHA-256 hash it
 * before looking it up so the plain-text token never touches the database.
 *
 * Success:  200 { id, account_id, invitee_email, expires_at, status }
 * Errors:
 *   404 NOT_FOUND              — no invitation found for this token
 *   410 INVITATION_ALREADY_USED — invitation has already been accepted
 *   410 INVITATION_EXPIRED     — invitation is past its expiry date or marked expired
 *
 * Requirements: 3.3, 3.4
 */

import { createHash } from "crypto";
import type { Context } from "hono";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { invitations } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";

/**
 * Hono handler for GET /v1/invitations/:token.
 */
export async function getInvitationHandler(c: Context): Promise<Response> {
  // ── 1. Hash the raw token from the URL ────────────────────────────────────
  const rawToken = c.req.param("token");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");

  // ── 2. Look up invitation by token hash ───────────────────────────────────
  const [invitation] = await db
    .select({
      id: invitations.id,
      accountId: invitations.accountId,
      inviteeEmail: invitations.inviteeEmail,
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

  // ── 3. Already accepted? ──────────────────────────────────────────────────
  if (invitation.status === "accepted") {
    return c.json(
      {
        error_code: ErrorCode.INVITATION_ALREADY_USED,
        message: "This invitation has already been accepted.",
      },
      410
    );
  }

  // ── 4. Expired? (by timestamp or explicit status) ─────────────────────────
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

  // ── 5. Return invitation details ─────────────────────────────────────────
  return c.json(
    {
      id: invitation.id,
      account_id: invitation.accountId,
      invitee_email: invitation.inviteeEmail,
      expires_at: invitation.expiresAt,
      status: invitation.status,
    },
    200
  );
}
