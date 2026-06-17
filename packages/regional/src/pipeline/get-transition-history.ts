/**
 * GET /v1/jobs/:jobId/candidates/:candidateId/history
 *
 * Returns the full transition history for a candidate within a job pipeline,
 * ordered chronologically (oldest first).
 *
 * Auth context (set by middleware):
 *   req.accountId  — tenant scope
 *
 * Response:
 *   200  { items: [{ id, from_status_id, to_status_id, performed_by, occurred_at }] }
 *   404  NOT_FOUND — pipeline entry not found
 *
 * Requirements: 9.5
 */

import type { Request, Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { pipelineEntries, pipelineTransitions } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function getTransitionHistoryHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { jobId, candidateId } = req.params as {
    jobId: string;
    candidateId: string;
  };

  // Verify the pipeline entry exists (tenant-scoped)
  const [entry] = await db
    .select({ id: pipelineEntries.id })
    .from(pipelineEntries)
    .where(
      and(
        tenantCondition(pipelineEntries, accountId),
        eq(pipelineEntries.jobId, jobId),
        eq(pipelineEntries.candidateId, candidateId)
      )
    )
    .limit(1);

  if (!entry) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Pipeline entry not found.",
    });
    return;
  }

  // Fetch all transitions for this pipeline entry, ordered by occurredAt ASC
  const transitions = await db
    .select({
      id: pipelineTransitions.id,
      from_status_id: pipelineTransitions.fromStatusId,
      to_status_id: pipelineTransitions.toStatusId,
      performed_by: pipelineTransitions.performedBy,
      occurred_at: pipelineTransitions.occurredAt,
    })
    .from(pipelineTransitions)
    .where(
      and(
        tenantCondition(pipelineTransitions, accountId),
        eq(pipelineTransitions.pipelineEntryId, entry.id)
      )
    )
    .orderBy(asc(pipelineTransitions.occurredAt));

  res.status(200).json({ items: transitions });
}
