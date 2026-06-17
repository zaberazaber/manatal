/**
 * GET /v1/jobs
 *
 * Lists jobs for the current tenant account with pagination.
 * Excludes soft-deleted jobs (deletedAt IS NULL).
 *
 * Auth context (set by middleware):
 *   req.accountId  — tenant scope (mandatory filter)
 *
 * Query params:
 *   page  — page number (default 1)
 *   limit — page size (default 20, max 100)
 *
 * Response:
 *   200 { items: [...], total_count, next_cursor }
 *
 * Requirements: 5.3
 */

import type { Request, Response } from "express";
import { isNull, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { jobs } from "../db/schema.js";
import { withTenantCondition } from "../db/tenant-query.js";
import { parsePaginationParams } from "../middleware/pagination.js";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function listJobsHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { page, limit } = parsePaginationParams(req);
  const offset = (page - 1) * limit;

  const whereClause = withTenantCondition(jobs, accountId, isNull(jobs.deletedAt));

  // Parallel: fetch page and total count
  const [rows, countRows] = await Promise.all([
    db
      .select({
        id: jobs.id,
        title: jobs.title,
        description: jobs.description,
        lifecycleStatus: jobs.lifecycleStatus,
        createdBy: jobs.createdBy,
        createdAt: jobs.createdAt,
        updatedAt: jobs.updatedAt,
      })
      .from(jobs)
      .where(whereClause)
      .orderBy(jobs.createdAt)
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(jobs)
      .where(whereClause),
  ]);

  const totalCount = countRows[0]?.count ?? 0;
  const hasMore = offset + rows.length < totalCount;
  const nextCursor = hasMore ? String(page + 1) : null;

  res.status(200).json({
    items: rows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      lifecycle_status: r.lifecycleStatus,
      created_by: r.createdBy,
      created_at: r.createdAt,
      updated_at: r.updatedAt,
    })),
    total_count: totalCount,
    next_cursor: nextCursor,
  });
}
