/**
 * POST /v1/jobs/:jobId/pipeline/statuses
 *
 * Adds a new status to a job's pipeline. The status is appended at the end
 * (position = MAX + 1). All positions are then re-sequenced to be contiguous.
 *
 * Auth context (set by middleware):
 *   req.accountId       — tenant scope
 *   req.jwtPayload.sub  — userId
 *
 * Request body:
 *   { name: string (1–100 chars) }
 *
 * Responses:
 *   201  { id, job_id, name, position, created_at }
 *   404  NOT_FOUND — job not found or deleted
 *   409  DUPLICATE_STATUS_NAME — case-insensitive duplicate within this job
 *   422  VALIDATION_ERROR — invalid name
 *
 * Requirements: 6.3, 6.6
 */

import type { Request, Response } from "express";
import { and, eq, isNull, max, asc } from "drizzle-orm";
import { db } from "../db/client.js";
import { jobs, pipelineStatuses } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";
import { resequencePositions } from "./pipeline-helpers.js";

// ─── Constants ────────────────────────────────────────────────────────────────

export const STATUS_NAME_MAX_LENGTH = 100;

// ─── Pure helpers ─────────────────────────────────────────────────────────────

/**
 * Validates a pipeline status name: must be a non-empty string of 1–100 chars.
 *
 * Requirements: 6.3
 */
export function validateStatusName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.length >= 1 &&
    name.length <= STATUS_NAME_MAX_LENGTH
  );
}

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

export async function addPipelineStatusHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { jobId } = req.params as { jobId: string };
  const { name } = req.body as { name?: unknown };

  // Validate name
  if (!validateStatusName(name)) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "Status name must be between 1 and 100 characters.",
    });
    return;
  }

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

  try {
    const newStatus = await db.transaction(async (tx) => {
      // Get current MAX position
      const [maxRow] = await tx
        .select({ maxPos: max(pipelineStatuses.position) })
        .from(pipelineStatuses)
        .where(
          and(
            tenantCondition(pipelineStatuses, accountId),
            eq(pipelineStatuses.jobId, jobId)
          )
        );

      const nextPosition = (maxRow?.maxPos ?? 0) + 1;

      // Insert the new status
      const [inserted] = await tx
        .insert(pipelineStatuses)
        .values({
          jobId,
          accountId,
          name,
          position: nextPosition,
        })
        .returning();

      if (!inserted) {
        throw new Error("Status insert returned no rows.");
      }

      // Re-sequence all statuses for this job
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

      for (const { id, position } of resequenced) {
        await tx
          .update(pipelineStatuses)
          .set({ position })
          .where(eq(pipelineStatuses.id, id));
      }

      // Fetch the inserted row with the final re-sequenced position
      const [final] = await tx
        .select()
        .from(pipelineStatuses)
        .where(eq(pipelineStatuses.id, inserted.id))
        .limit(1);

      if (!final) {
        throw new Error("Failed to fetch inserted status after re-sequence.");
      }

      return final;
    });

    res.status(201).json({
      id: newStatus.id,
      job_id: newStatus.jobId,
      name: newStatus.name,
      position: newStatus.position,
      created_at: newStatus.createdAt,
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
