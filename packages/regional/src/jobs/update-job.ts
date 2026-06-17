/**
 * PATCH /v1/jobs/:jobId
 *
 * Updates a job's title, description, and/or lifecycle status.
 *
 * Lifecycle state machine:
 *   Draft → Open       (publish)
 *   Open  → Paused
 *   Open  → Closed
 *   Paused → Open
 *   Paused → Closed
 *
 * On publish (Draft → Open): title must be 1–200 chars AND pipeline must
 * have at least 1 status.
 *
 * Auth context (set by middleware):
 *   req.accountId  — tenant scope
 *
 * Response:
 *   200  updated job
 *   404  NOT_FOUND — job missing or belongs to another tenant
 *   422  VALIDATION_ERROR — invalid transition or validation failure
 *
 * Requirements: 5.4, 5.5
 */

import type { Request, Response } from "express";
import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "../db/client.js";
import { jobs, pipelineStatuses } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";
import type { JobLifecycleStatus } from "@ats/shared";
import { validateJobTitle } from "./create-job.js";

// ─── Lifecycle state machine ──────────────────────────────────────────────────

type Transition = `${JobLifecycleStatus}->${JobLifecycleStatus}`;

const VALID_TRANSITIONS = new Set<Transition>([
  "draft->open",
  "open->paused",
  "open->closed",
  "paused->open",
  "paused->closed",
]);

/**
 * Returns true if the transition from `from` to `to` is allowed.
 * Same-state transitions are always invalid.
 *
 * Requirements: 5.5
 */
export function isValidLifecycleTransition(
  from: JobLifecycleStatus,
  to: JobLifecycleStatus
): boolean {
  if (from === to) return false;
  const key = `${from}->${to}` as Transition;
  return VALID_TRANSITIONS.has(key);
}

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function updateJobHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { jobId } = req.params as { jobId: string };

  const body = req.body as {
    title?: unknown;
    description?: unknown;
    lifecycle_status?: unknown;
  };

  // Fetch existing job
  const [existing] = await db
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

  if (!existing) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Job not found.",
    });
    return;
  }

  // Determine new lifecycle status (if requested)
  let newStatus: JobLifecycleStatus = existing.lifecycleStatus;

  if (body.lifecycle_status !== undefined) {
    const requestedStatus = body.lifecycle_status as string;

    if (!isValidLifecycleTransition(existing.lifecycleStatus, requestedStatus as JobLifecycleStatus)) {
      res.status(422).json({
        error_code: ErrorCode.VALIDATION_ERROR,
        message: `Invalid lifecycle transition: ${existing.lifecycleStatus} → ${requestedStatus}.`,
      });
      return;
    }

    newStatus = requestedStatus as JobLifecycleStatus;
  }

  // Determine new title (if provided, validate it)
  let newTitle = existing.title;
  if (body.title !== undefined) {
    if (!validateJobTitle(body.title)) {
      res.status(422).json({
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "Job title must be between 1 and 200 characters.",
      });
      return;
    }
    newTitle = body.title as string;
  }

  // Determine new description
  const newDescription =
    body.description !== undefined
      ? typeof body.description === "string"
        ? body.description
        : null
      : existing.description;

  // Publishing (Draft → Open): extra validation
  if (existing.lifecycleStatus === "draft" && newStatus === "open") {
    if (!validateJobTitle(newTitle)) {
      res.status(422).json({
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "A published job must have a title of 1 to 200 characters.",
      });
      return;
    }

    const [statusCount] = await db
      .select({ count: count() })
      .from(pipelineStatuses)
      .where(eq(pipelineStatuses.jobId, jobId));

    if (!statusCount || statusCount.count < 1) {
      res.status(422).json({
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "A published job must have at least one pipeline status.",
      });
      return;
    }
  }

  // Perform update
  const [updated] = await db
    .update(jobs)
    .set({
      title: newTitle,
      description: newDescription,
      lifecycleStatus: newStatus,
      updatedAt: new Date(),
    })
    .where(and(tenantCondition(jobs, accountId), eq(jobs.id, jobId)))
    .returning();

  if (!updated) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Job not found.",
    });
    return;
  }

  res.status(200).json({
    id: updated.id,
    title: updated.title,
    description: updated.description,
    lifecycle_status: updated.lifecycleStatus,
    created_by: updated.createdBy,
    created_at: updated.createdAt,
    updated_at: updated.updatedAt,
  });
}
