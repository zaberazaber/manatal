/**
 * POST /v1/jobs/:jobId/candidates
 *
 * Adds a candidate to a job pipeline. Creates a pipeline_entries row with the
 * candidate's initial status set to position = 1 for the job.
 *
 * Auth context (set by middleware):
 *   req.accountId       — tenant scope
 *   req.jwtPayload.sub  — userId
 *
 * Request body:
 *   { candidate_id: string }
 *
 * Responses:
 *   201  { id, job_id, candidate_id, current_status_id, created_at }
 *   404  NOT_FOUND — job or candidate not found
 *   409  DUPLICATE_PIPELINE_ENTRY — candidate already linked to this job
 *   422  JOB_CLOSED — job lifecycle_status is 'closed'
 *   422  CROSS_ACCOUNT_REFERENCE — candidate belongs to a different account
 *
 * Requirements: 8.1, 8.2, 8.3, 8.4, 8.5
 */

import type { Request, Response } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db/client.js";
import { jobs, candidates, pipelineStatuses, pipelineEntries } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function addCandidateToJobHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { jobId } = req.params as { jobId: string };
  const { candidate_id } = req.body as { candidate_id?: unknown };

  // Validate candidate_id presence
  if (typeof candidate_id !== "string" || candidate_id.trim() === "") {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "candidate_id is required.",
    });
    return;
  }

  // Fetch the job (tenant-scoped, not deleted)
  const [job] = await db
    .select({
      id: jobs.id,
      accountId: jobs.accountId,
      lifecycleStatus: jobs.lifecycleStatus,
    })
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

  // Reject if job is closed
  if (job.lifecycleStatus === "closed") {
    res.status(422).json({
      error_code: ErrorCode.JOB_CLOSED,
      message: "Cannot add a candidate to a closed job.",
    });
    return;
  }

  // Fetch the candidate (no tenant filter — we need to check cross-account)
  const [candidate] = await db
    .select({ id: candidates.id, accountId: candidates.accountId })
    .from(candidates)
    .where(eq(candidates.id, candidate_id))
    .limit(1);

  if (!candidate) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Candidate not found.",
    });
    return;
  }

  // Cross-account reference check
  if (candidate.accountId !== job.accountId) {
    res.status(422).json({
      error_code: ErrorCode.CROSS_ACCOUNT_REFERENCE,
      message: "Candidate belongs to a different account.",
    });
    return;
  }

  // Fetch the status at position = 1 for this job
  const [firstStatus] = await db
    .select({ id: pipelineStatuses.id })
    .from(pipelineStatuses)
    .where(
      and(
        tenantCondition(pipelineStatuses, accountId),
        eq(pipelineStatuses.jobId, jobId),
        eq(pipelineStatuses.position, 1)
      )
    )
    .limit(1);

  if (!firstStatus) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "This job has no pipeline statuses configured.",
    });
    return;
  }

  try {
    const [row] = await db
      .insert(pipelineEntries)
      .values({
        jobId,
        candidateId: candidate_id,
        accountId,
        currentStatusId: firstStatus.id,
      })
      .returning();

    if (!row) {
      throw new Error("Pipeline entry insert returned no rows.");
    }

    res.status(201).json({
      id: row.id,
      job_id: row.jobId,
      candidate_id: row.candidateId,
      current_status_id: row.currentStatusId,
      created_at: row.createdAt,
    });
  } catch (err: unknown) {
    // PostgreSQL unique constraint violation (23505)
    if (
      err !== null &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === "23505"
    ) {
      res.status(409).json({
        error_code: ErrorCode.DUPLICATE_PIPELINE_ENTRY,
        message: "This candidate has already been added to the job pipeline.",
      });
      return;
    }
    throw err;
  }
}
