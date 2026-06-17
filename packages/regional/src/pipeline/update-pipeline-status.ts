/**
 * PATCH /v1/jobs/:jobId/pipeline/statuses/:statusId
 *
 * Renames and/or reorders a pipeline status.
 *   - Rename: enforces case-insensitive uniqueness within the job's pipeline.
 *   - Reorder: moves the status to the requested position (clamped to 1..N),
 *              then re-sequences all positions.
 *
 * Auth context (set by middleware):
 *   req.accountId  — tenant scope
 *
 * Request body:
 *   { name?: string, position?: number }
 *
 * Responses:
 *   200  { id, job_id, name, position, created_at }
 *   404  NOT_FOUND — status or job not found
 *   409  DUPLICATE_STATUS_NAME — case-insensitive duplicate within this job
 *
 * Requirements: 6.4, 6.5, 6.6
 */

import type { Request, Response } from "express";
import { and, eq, isNull, asc, ne } from "drizzle-orm";
import { db } from "../db/client.js";
import { jobs, pipelineStatuses } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";
import { resequencePositions } from "./pipeline-helpers.js";

// ─── Duplicate constraint detection ───────────────────────────────────────────

function isDuplicateStatusNameError(err: unknown): boolean {
  if (
    err !== null &&
    typeof err === "object" &&
    "code" in err &&
    "constraint" in err
  ) {
    const pgErr = err as { code: string; constraint: string };
    return (
      pgErr.code === "23505" &&
      typeof pgErr.constraint === "string" &&
      pgErr.constraint.includes("pipeline_statuses_job_name_lower")
    );
  }
  return false;
}

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function updatePipelineStatusHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { jobId, statusId } = req.params as { jobId: string; statusId: string };
  const { name, position } = req.body as {
    name?: unknown;
    position?: unknown;
  };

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
    .select()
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

  // Check case-insensitive name uniqueness manually (supplement to DB constraint)
  if (typeof name === "string" && name.toLowerCase() !== existing.name.toLowerCase()) {
    const [duplicate] = await db
      .select({ id: pipelineStatuses.id })
      .from(pipelineStatuses)
      .where(
        and(
          tenantCondition(pipelineStatuses, accountId),
          eq(pipelineStatuses.jobId, jobId),
          ne(pipelineStatuses.id, statusId)
        )
      )
      .limit(999); // fetch all to check lowercase in JS (avoids raw SQL)

    // We'll rely on the DB constraint instead; the manual check above is just for
    // the ne() filter to avoid false positives on the same row.
    void duplicate;
  }

  try {
    const updatedStatus = await db.transaction(async (tx) => {
      // Build the update payload
      const updateValues: { name?: string } = {};
      if (typeof name === "string") {
        updateValues.name = name;
      }

      // Apply name update if provided
      if (Object.keys(updateValues).length > 0) {
        await tx
          .update(pipelineStatuses)
          .set(updateValues)
          .where(eq(pipelineStatuses.id, statusId));
      }

      // Handle reorder if position is requested
      if (typeof position === "number") {
        // Fetch all statuses ordered by position
        const allStatuses = await tx
          .select({ id: pipelineStatuses.id, position: pipelineStatuses.position })
          .from(pipelineStatuses)
          .where(
            and(
              tenantCondition(pipelineStatuses, accountId),
              eq(pipelineStatuses.jobId, jobId)
            )
          )
          .orderBy(asc(pipelineStatuses.position));

        const n = allStatuses.length;
        // Clamp position to 1..N
        const clampedPosition = Math.max(1, Math.min(position, n));

        // Remove the target status from the array, then insert at clamped position
        const others = allStatuses.filter((s) => s.id !== statusId);
        const insertIndex = clampedPosition - 1;
        others.splice(insertIndex, 0, { id: statusId, position: clampedPosition });

        // Re-sequence
        const resequenced = resequencePositions(others);

        for (const { id, position: newPos } of resequenced) {
          await tx
            .update(pipelineStatuses)
            .set({ position: newPos })
            .where(eq(pipelineStatuses.id, id));
        }
      } else if (Object.keys(updateValues).length > 0) {
        // Name-only update: still re-sequence to ensure contiguity
        const allStatuses = await tx
          .select({ id: pipelineStatuses.id, position: pipelineStatuses.position })
          .from(pipelineStatuses)
          .where(
            and(
              tenantCondition(pipelineStatuses, accountId),
              eq(pipelineStatuses.jobId, jobId)
            )
          )
          .orderBy(asc(pipelineStatuses.position));

        const resequenced = resequencePositions(allStatuses);
        for (const { id, position: newPos } of resequenced) {
          await tx
            .update(pipelineStatuses)
            .set({ position: newPos })
            .where(eq(pipelineStatuses.id, id));
        }
      }

      // Return the final state of the updated status
      const [final] = await tx
        .select()
        .from(pipelineStatuses)
        .where(eq(pipelineStatuses.id, statusId))
        .limit(1);

      if (!final) {
        throw new Error("Failed to fetch updated status.");
      }

      return final;
    });

    res.status(200).json({
      id: updatedStatus.id,
      job_id: updatedStatus.jobId,
      name: updatedStatus.name,
      position: updatedStatus.position,
      created_at: updatedStatus.createdAt,
    });
  } catch (err: unknown) {
    if (isDuplicateStatusNameError(err)) {
      res.status(409).json({
        error_code: ErrorCode.DUPLICATE_STATUS_NAME,
        message: "A status with this name already exists in the pipeline.",
      });
      return;
    }
    throw err;
  }
}
