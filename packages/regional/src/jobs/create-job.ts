/**
 * POST /v1/jobs
 *
 * Creates a new Job in the regional store with lifecycle_status = 'draft'.
 * After inserting the job, initialises the pipeline with exactly 7 default
 * statuses in a single DB transaction.
 *
 * Auth context (set by middleware):
 *   req.accountId       — tenant scope
 *   req.jwtPayload.sub  — userId (createdBy)
 *
 * Request body:
 *   { title: string (1–200 chars), description?: string }
 *
 * Responses:
 *   201  { id, title, description, lifecycle_status, created_by, created_at, updated_at }
 *   422  VALIDATION_ERROR — missing / invalid title
 *
 * Requirements: 5.1, 5.2, 6.1
 */

import type { Request, Response } from "express";
import { db } from "../db/client.js";
import { jobs, pipelineStatuses } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";

// ─── Constants ────────────────────────────────────────────────────────────────

export const JOB_TITLE_MAX_LENGTH = 200;

export const DEFAULT_PIPELINE_STATUSES = [
  { name: "Applied", position: 1 },
  { name: "Screening", position: 2 },
  { name: "HR Interview", position: 3 },
  { name: "Technical Interview", position: 4 },
  { name: "Offer", position: 5 },
  { name: "Hired", position: 6 },
  { name: "Rejected", position: 7 },
] as const;

// ─── Pure helper ──────────────────────────────────────────────────────────────

/**
 * Validates a job title: must be a non-empty string of 1–200 characters.
 *
 * Requirements: 5.2
 */
export function validateJobTitle(title: unknown): title is string {
  return (
    typeof title === "string" &&
    title.length >= 1 &&
    title.length <= JOB_TITLE_MAX_LENGTH
  );
}

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function createJobHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const userId = req.jwtPayload!.sub;

  const { title, description } = req.body as {
    title?: unknown;
    description?: unknown;
  };

  // Validate title
  if (!validateJobTitle(title)) {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "Job title must be between 1 and 200 characters.",
    });
    return;
  }

  const descriptionValue =
    typeof description === "string" ? description : null;

  // Insert job + default pipeline statuses in a single transaction
  const [newJob] = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(jobs)
      .values({
        accountId,
        title,
        description: descriptionValue,
        lifecycleStatus: "draft",
        createdBy: userId,
      })
      .returning();

    if (!inserted[0]) {
      throw new Error("Job insert returned no rows.");
    }

    const job = inserted[0];

    // Insert the 7 default pipeline statuses
    await tx.insert(pipelineStatuses).values(
      DEFAULT_PIPELINE_STATUSES.map((s) => ({
        jobId: job.id,
        accountId,
        name: s.name,
        position: s.position,
      }))
    );

    return inserted;
  });

  if (!newJob) {
    throw new Error("Transaction returned no job.");
  }

  res.status(201).json({
    id: newJob.id,
    title: newJob.title,
    description: newJob.description,
    lifecycle_status: newJob.lifecycleStatus,
    created_by: newJob.createdBy,
    created_at: newJob.createdAt,
    updated_at: newJob.updatedAt,
  });
}
