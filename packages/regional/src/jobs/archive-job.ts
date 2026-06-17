/**
 * DELETE /v1/jobs/:jobId
 *
 * Soft-deletes a job by setting deletedAt = NOW().
 * Does NOT delete pipeline_statuses, pipeline_entries, pipeline_transitions,
 * or any candidate records.
 *
 * Auth context (set by middleware):
 *   req.accountId  — tenant scope
 *
 * Response:
 *   204  No Content
 *   404  NOT_FOUND — job missing, already deleted, or belongs to another tenant
 *
 * Requirements: 5.6
 */

import type { Request, Response } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db/client.js";
import { jobs } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function archiveJobHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { jobId } = req.params as { jobId: string };

  const [updated] = await db
    .update(jobs)
    .set({ deletedAt: new Date() })
    .where(
      and(
        tenantCondition(jobs, accountId),
        eq(jobs.id, jobId),
        isNull(jobs.deletedAt)
      )
    )
    .returning({ id: jobs.id });

  if (!updated) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Job not found.",
    });
    return;
  }

  res.status(204).send();
}
