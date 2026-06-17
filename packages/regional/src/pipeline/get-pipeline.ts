/**
 * GET /v1/jobs/:jobId/pipeline
 *
 * Returns the full pipeline for a job, including all statuses ordered by
 * position ASC. Tenant-scoped — filters by accountId.
 *
 * Auth context (set by middleware):
 *   req.accountId  — tenant scope
 *
 * Response:
 *   200  { job_id, statuses: [{ id, name, position, created_at }] }
 *   404  NOT_FOUND — job not found or deleted
 *
 * Requirements: 6.2
 */

import type { Request, Response } from "express";
import { and, eq, isNull, asc } from "drizzle-orm";
import { db } from "../db/client.js";
import { jobs, pipelineStatuses } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function getPipelineHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { jobId } = req.params as { jobId: string };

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

  // Fetch statuses ordered by position ASC
  const statuses = await db
    .select({
      id: pipelineStatuses.id,
      name: pipelineStatuses.name,
      position: pipelineStatuses.position,
      created_at: pipelineStatuses.createdAt,
    })
    .from(pipelineStatuses)
    .where(
      and(
        tenantCondition(pipelineStatuses, accountId),
        eq(pipelineStatuses.jobId, jobId)
      )
    )
    .orderBy(asc(pipelineStatuses.position));

  res.status(200).json({
    job_id: jobId,
    statuses,
  });
}
