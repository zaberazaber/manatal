/**
 * GET /v1/candidates/:candidateId
 *
 * Fetches a single candidate by ID, scoped to the current tenant.
 * Returns 404 if the candidate does not exist or belongs to a different account.
 *
 * Auth context (set by middleware):
 *   req.accountId  — tenant scope (mandatory filter)
 *
 * Response:
 *   200  { id, account_id, first_name, last_name, email, phone, created_at, updated_at, updated_by }
 *   404  NOT_FOUND
 *
 * Requirements: 7.3
 */

import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { candidates } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function getCandidateHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { candidateId } = req.params as { candidateId: string };

  const [row] = await db
    .select()
    .from(candidates)
    .where(
      and(
        tenantCondition(candidates, accountId),
        eq(candidates.id, candidateId)
      )
    )
    .limit(1);

  if (!row) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Candidate not found.",
    });
    return;
  }

  res.status(200).json({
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
}
