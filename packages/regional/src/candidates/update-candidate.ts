/**
 * PATCH /v1/candidates/:candidateId
 *
 * Partially updates a candidate's fields (first_name, last_name, email, phone).
 * Sets updated_at = NOW() and updated_by = userId on every update.
 *
 * Auth context (set by middleware):
 *   req.accountId       — tenant scope
 *   req.jwtPayload.sub  — userId (updated_by)
 *
 * Request body (all optional):
 *   { first_name?, last_name?, email?, phone? }
 *
 * Validates same rules as create for any provided fields.
 * After update, the result must still satisfy the email-or-phone invariant.
 *
 * Responses:
 *   200  updated candidate
 *   404  NOT_FOUND
 *   409  DUPLICATE_CANDIDATE_EMAIL
 *   422  VALIDATION_ERROR
 *
 * Requirements: 7.4
 */

import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { candidates } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";
import {
  validateName,
  validateEmail,
  validatePhone,
  validateCandidateContact,
} from "./create-candidate.js";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function updateCandidateHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const userId = req.jwtPayload!.sub;
  const { candidateId } = req.params as { candidateId: string };

  // Fetch existing candidate
  const [existing] = await db
    .select()
    .from(candidates)
    .where(
      and(tenantCondition(candidates, accountId), eq(candidates.id, candidateId))
    )
    .limit(1);

  if (!existing) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Candidate not found.",
    });
    return;
  }

  const body = req.body as {
    first_name?: unknown;
    last_name?: unknown;
    email?: unknown;
    phone?: unknown;
  };

  // Validate provided fields
  if (body.first_name !== undefined && !validateName(body.first_name)) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "first_name must be between 1 and 100 characters.",
    });
    return;
  }

  if (body.last_name !== undefined && !validateName(body.last_name)) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "last_name must be between 1 and 100 characters.",
    });
    return;
  }

  // Resolve new email/phone values
  let newEmail: string | null = existing.email;
  let newPhone: string | null = existing.phone;

  if (body.email !== undefined) {
    if (body.email === null) {
      newEmail = null;
    } else if (!validateEmail(body.email)) {
      res.status(422).json({
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "email must be a valid RFC 5322 email address.",
      });
      return;
    } else {
      newEmail = body.email as string;
    }
  }

  if (body.phone !== undefined) {
    if (body.phone === null) {
      newPhone = null;
    } else if (!validatePhone(body.phone)) {
      res.status(422).json({
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "phone must be a valid E.164 phone number (e.g. +1234567890).",
      });
      return;
    } else {
      newPhone = body.phone as string;
    }
  }

  // Ensure contact invariant still holds after update
  if (!validateCandidateContact(newEmail, newPhone)) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "At least one of email or phone must be provided.",
    });
    return;
  }

  const newFirstName =
    body.first_name !== undefined
      ? (body.first_name as string)
      : existing.firstName;
  const newLastName =
    body.last_name !== undefined
      ? (body.last_name as string)
      : existing.lastName;

  try {
    const [updated] = await db
      .update(candidates)
      .set({
        firstName: newFirstName,
        lastName: newLastName,
        email: newEmail,
        phone: newPhone,
        updatedAt: new Date(),
        updatedBy: userId,
      })
      .where(
        and(tenantCondition(candidates, accountId), eq(candidates.id, candidateId))
      )
      .returning();

    if (!updated) {
      res.status(404).json({
        error_code: ErrorCode.NOT_FOUND,
        message: "Candidate not found.",
      });
      return;
    }

    res.status(200).json({
      id: updated.id,
      account_id: updated.accountId,
      first_name: updated.firstName,
      last_name: updated.lastName,
      email: updated.email,
      phone: updated.phone,
      created_at: updated.createdAt,
      updated_at: updated.updatedAt,
      updated_by: updated.updatedBy,
    });
  } catch (err: unknown) {
    // PostgreSQL unique constraint violation (23505)
    if (
      err instanceof Error &&
      "code" in err &&
      (err as NodeJS.ErrnoException).code === "23505"
    ) {
      const constraint = (err as { constraint?: string }).constraint ?? "";
      if (constraint.includes("candidates_account_email")) {
        res.status(409).json({
          error_code: ErrorCode.DUPLICATE_CANDIDATE_EMAIL,
          message: `A candidate with email '${newEmail}' already exists in this account.`,
        });
        return;
      }
    }
    throw err;
  }
}
