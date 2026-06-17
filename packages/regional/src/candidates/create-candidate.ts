/**
 * POST /v1/candidates
 *
 * Creates a new Candidate in the regional store.
 *
 * Auth context (set by middleware):
 *   req.accountId       — tenant scope
 *   req.jwtPayload.sub  — userId (updatedBy at creation)
 *
 * Request body:
 *   {
 *     first_name: string (1–100 chars),
 *     last_name:  string (1–100 chars),
 *     email?:     RFC 5322 email,
 *     phone?:     E.164 phone,
 *     skills?:    string[] (optional skill IDs — ignored here; attach via separate endpoint)
 *   }
 *
 * At least one of email or phone must be provided and valid.
 *
 * Responses:
 *   201  { id, account_id, first_name, last_name, email, phone, created_at, updated_at, updated_by }
 *   409  DUPLICATE_CANDIDATE_EMAIL
 *   422  VALIDATION_ERROR
 *
 * Requirements: 7.1, 7.2
 */

import type { Request, Response } from "express";
import { db } from "../db/client.js";
import { candidates } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";

// ─── Validation helpers (exported for testing) ────────────────────────────────

/**
 * Validates a candidate name field: must be a non-empty string of 1–100 chars.
 */
export function validateName(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= 100;
}

/**
 * Validates an email address: must be a string with a non-empty local part,
 * an '@' separator, and a non-empty domain part (basic RFC 5322 check).
 */
export function validateEmail(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const atIdx = value.indexOf("@");
  if (atIdx <= 0) return false; // '@' must not be first char and must exist
  const localPart = value.slice(0, atIdx);
  const domainPart = value.slice(atIdx + 1);
  return localPart.length > 0 && domainPart.length > 0;
}

/**
 * Validates an E.164 phone number: starts with '+' followed by 7–14 digits
 * (total 8–15 characters including the leading '+').
 */
export function validatePhone(value: unknown): value is string {
  if (typeof value !== "string") return false;
  // E.164: '+' followed by 7 to 14 digits (total length 8–15)
  return /^\+\d{7,14}$/.test(value);
}

/**
 * Validates that at least one of email or phone is valid.
 */
export function validateCandidateContact(
  email: unknown,
  phone: unknown
): boolean {
  const hasEmail = email !== null && email !== undefined && validateEmail(email);
  const hasPhone = phone !== null && phone !== undefined && validatePhone(phone);
  return hasEmail || hasPhone;
}

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function createCandidateHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const userId = req.jwtPayload!.sub;

  const body = req.body as {
    first_name?: unknown;
    last_name?: unknown;
    email?: unknown;
    phone?: unknown;
    skills?: unknown;
  };

  // Validate first_name and last_name
  if (!validateName(body.first_name)) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "first_name must be between 1 and 100 characters.",
    });
    return;
  }

  if (!validateName(body.last_name)) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "last_name must be between 1 and 100 characters.",
    });
    return;
  }

  // Validate email if provided
  const emailValue =
    body.email !== undefined && body.email !== null ? body.email : null;
  const phoneValue =
    body.phone !== undefined && body.phone !== null ? body.phone : null;

  if (emailValue !== null && !validateEmail(emailValue)) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "email must be a valid RFC 5322 email address.",
    });
    return;
  }

  if (phoneValue !== null && !validatePhone(phoneValue)) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "phone must be a valid E.164 phone number (e.g. +1234567890).",
    });
    return;
  }

  // At least one of email or phone must be present and valid
  if (!validateCandidateContact(emailValue, phoneValue)) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "At least one of email or phone must be provided.",
    });
    return;
  }

  try {
    const [row] = await db
      .insert(candidates)
      .values({
        accountId,
        firstName: body.first_name as string,
        lastName: body.last_name as string,
        email: emailValue as string | null,
        phone: phoneValue as string | null,
        updatedBy: userId,
      })
      .returning();

    if (!row) {
      throw new Error("Candidate insert returned no rows.");
    }

    res.status(201).json({
      id: row.id,
      account_id: row.accountId,
      first_name: row.firstName,
      last_name: row.lastName,
      email: row.email,
      phone: row.phone,
      created_at: row.createdAt,
      updated_at: row.updatedAt,
      updated_by: row.updatedBy,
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
          message: `A candidate with email '${emailValue}' already exists in this account.`,
        });
        return;
      }
    }
    throw err;
  }
}
