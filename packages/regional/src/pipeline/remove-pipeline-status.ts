/**
 * DELETE /v1/jobs/:jobId/pipeline/statuses/:statusId
 *
 * Removes a pipeline status. Before removal:
 *   - If only 1 status remains → 422 LAST_STATUS
 *   - If candidates are assigned to this status and `target_status_id` is
 *     missing → 422 VALIDATION_ERROR
 *   - Otherwise, atomically reassign candidates, delete the status, and
 *     re-sequence remaining positions.
 *
 * Auth context (set by middleware):
 *   req.accountId  — tenant scope
 *
 * Query params:
 *   target_status_id?  — required when candidates are assigned to this status
 *
 * Responses:
 *   204  No Content
 *   404  NOT_FOUND — status or job not found
 *   422  LAST_STATUS — cannot remove the last status
 *   422  VALIDATION_ERROR — candidates assigned but no target_status_id given
 *
 * Requirements: 6.5, 6.6
 */

import type { Request, Response } from "express";
import { and, eq, isNull, asc, count } from "drizzle-orm";
import { db } from "../db/client.js";
import { jobs, pipelineStatuses, pipelineEntries } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";
import { resequencePositions } from "./pipeline-helpers.js";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function removePipelineStatusHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { jobId, statusId } = req.params as { jobId: string; statusId: string };
  const { target_status_id } = req.query as { target_status_id?: string };

  // Verify the job exists and is not deleted (tenant-scoped)
  const [job] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        tenantCondition(jobs, accountId),
        eq(jobs.id, jobId),
        isNull(jobs.deletedAt)
      )
    )
    .limit(1);

  if (!job) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Job not found.",
    });
    return;
  }

  // Verify the status exists within this job (tenant-scoped)
  const [existing] = await db
    .select({ id: pipelineStatuses.id, position: pipelineStatuses.position })
    .from(pipelineStatuses)
    .where(
      and(
        tenantCondition(pipelineStatuses, accountId),
        eq(pipelineStatuses.id, statusId),
        eq(pipelineStatuses.jobId, jobId)
      )
    )
    .limit(1);

  if (!existing) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Pipeline status not found.",
    });
    return;
  }

  // Count all statuses for this job to enforce LAST_STATUS rule
  const [countRow] = await db
    .select({ total: count() })
    .from(pipelineStatuses)
    .where(
      and(
        tenantCondition(pipelineStatuses, accountId),
        eq(pipelineStatuses.jobId, jobId)
      )
    );

  if ((countRow?.total ?? 0) <= 1) {
    res.status(422).json({
      error_code: ErrorCode.LAST_STATUS,
      message: "Cannot remove the last pipeline status.",
    });
    return;
  }

  // Count candidates currently assigned to this status
  const [assignedCountRow] = await db
    .select({ total: count() })
    .from(pipelineEntries)
    .where(
      and(
        tenantCondition(pipelineEntries, accountId),
        eq(pipelineEntries.currentStatusId, statusId)
      )
    );

  const assignedCount = assignedCountRow?.total ?? 0;

  if (assignedCount > 0 && !target_status_id) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message:
        "target_status_id is required when candidates are assigned to this status.",
    });
    return;
  }

  // Execute as a single transaction
  await db.transaction(async (tx) => {
    // Reassign candidates if any are assigned and target_status_id is provided
    if (assignedCount > 0 && target_status_id) {
      await tx
        .update(pipelineEntries)
        .set({ currentStatusId: target_status_id })
        .where(
          and(
            tenantCondition(pipelineEntries, accountId),
            eq(pipelineEntries.currentStatusId, statusId)
          )
        );
    }

    // Delete the status
    await tx
      .delete(pipelineStatuses)
      .where(
        and(
          tenantCondition(pipelineStatuses, accountId),
          eq(pipelineStatuses.id, statusId)
        )
      );

    // Re-sequence remaining statuses
    const remaining = await tx
      .select({ id: pipelineStatuses.id, position: pipelineStatuses.position })
      .from(pipelineStatuses)
      .where(
        and(
          tenantCondition(pipelineStatuses, accountId),
          eq(pipelineStatuses.jobId, jobId)
        )
      )
      .orderBy(asc(pipelineStatuses.position));

    const resequenced = resequencePositions(remaining);

    for (const { id, position } of resequenced) {
      await tx
        .update(pipelineStatuses)
        .set({ position })
        .where(eq(pipelineStatuses.id, id));
    }
  });

  res.status(204).send();
}
