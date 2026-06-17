/**
 * GET /v1/jobs/:jobId
 *
 * Fetches a single job by ID, scoped to the current tenant account.
 * Returns 404 if the job does not exist, is soft-deleted, or belongs to
 * a different account.
 *
 * Auth context (set by middleware):
 *   req.accountId  — tenant scope (mandatory filter)
 *
 * Response:
 *   200  { id, title, description, lifecycle_status, created_by, created_at, updated_at }
 *   404  NOT_FOUND
 *
 * Requirements: 5.4
 */

import type { Request, Response } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db/client.js";
import { jobs } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function getJobHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { jobId } = req.params as { jobId: string };

  const [row] = await db
    .select()
    .from(jobs)
    .where(
      and(
        tenantCondition(jobs, accountId),
        eq(jobs.id, jobId),
        isNull(jobs.deletedAt)
      )
    )
    .limit(1);

  if (!row) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Job not found.",
    });
    return;
  }

  res.status(200).json({
    id: row.id,
    title: row.title,
    description: row.description,
    lifecycle_status: row.lifecycleStatus,
    created_by: row.createdBy,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  });
}
