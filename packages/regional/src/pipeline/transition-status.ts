/**
 * PATCH /v1/jobs/:jobId/candidates/:candidateId/status
 *
 * Moves a candidate to a new status within a job pipeline.
 *
 * Auth context (set by middleware):
 *   req.accountId       — tenant scope
 *   req.jwtPayload.sub  — userId (performedBy)
 *
 * Request body:
 *   { status_id: string }
 *
 * Responses:
 *   200  { id, job_id, candidate_id, current_status_id, updated_at }
 *   404  NOT_FOUND — pipeline entry not found
 *   422  STATUS_NOT_FOUND — status_id not in this job's pipeline
 *
 * Requirements: 9.1, 9.2, 9.3, 9.4, 9.5
 */

import type { Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import {
  pipelineEntries,
  pipelineStatuses,
  pipelineTransitions,
} from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";
import { eventBus, type CandidateStatusChangedEvent } from "../events/event-bus.js";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function transitionStatusHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const userId = req.jwtPayload!.sub;
  const { jobId, candidateId } = req.params as {
    jobId: string;
    candidateId: string;
  };
  const { status_id } = req.body as { status_id?: unknown };

  // Validate status_id presence
  if (typeof status_id !== "string" || status_id.trim() === "") {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "status_id is required.",
    });
    return;
  }

  // Find the pipeline entry for (jobId, candidateId, accountId)
  const [entry] = await db
    .select({
      id: pipelineEntries.id,
      currentStatusId: pipelineEntries.currentStatusId,
    })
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

  // Validate status_id exists in this job's pipeline
  const [targetStatus] = await db
    .select({ id: pipelineStatuses.id })
    .from(pipelineStatuses)
    .where(
      and(
        tenantCondition(pipelineStatuses, accountId),
        eq(pipelineStatuses.id, status_id),
        eq(pipelineStatuses.jobId, jobId)
      )
    )
    .limit(1);

  if (!targetStatus) {
    res.status(422).json({
      error_code: ErrorCode.STATUS_NOT_FOUND,
      message: "The specified status does not exist in this job's pipeline.",
    });
    return;
  }

  const previousStatusId = entry.currentStatusId;
  const now = new Date();

  // Atomically update the entry and insert the transition record
  const [updatedEntry] = await db.transaction(async (tx) => {
    const updated = await tx
      .update(pipelineEntries)
      .set({
        currentStatusId: status_id,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          tenantCondition(pipelineEntries, accountId),
          eq(pipelineEntries.id, entry.id)
        )
      )
      .returning();

    await tx.insert(pipelineTransitions).values({
      pipelineEntryId: entry.id,
      accountId,
      fromStatusId: previousStatusId,
      toStatusId: status_id,
      performedBy: userId,
      occurredAt: now,
    });

    return updated;
  });

  if (!updatedEntry) {
    throw new Error("Pipeline entry update returned no rows.");
  }

  // Publish event after the DB commit
  const event: CandidateStatusChangedEvent = {
    type: "CANDIDATE_STATUS_CHANGED",
    candidateId,
    jobId,
    previousStatusId,
    newStatusId: status_id,
    timestamp: now.toISOString(),
  };
  eventBus.emit("CANDIDATE_STATUS_CHANGED", event);

  res.status(200).json({
    id: updatedEntry.id,
    job_id: updatedEntry.jobId,
    candidate_id: updatedEntry.candidateId,
    current_status_id: updatedEntry.currentStatusId,
    updated_at: updatedEntry.updatedAt,
  });
}
