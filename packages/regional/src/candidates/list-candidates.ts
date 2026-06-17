/**
 * GET /v1/candidates
 *
 * Lists candidates for the current tenant account with pagination.
 * Ordered by created_at ASC.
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
 * Requirements: 7.3
 */

import type { Request, Response } from "express";
import { asc, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { candidates } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { parsePaginationParams } from "../middleware/pagination.js";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function listCandidatesHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { page, limit } = parsePaginationParams(req);
  const offset = (page - 1) * limit;

  const whereClause = tenantCondition(candidates, accountId);

  const [rows, countRows] = await Promise.all([
    db
      .select({
        id: candidates.id,
        accountId: candidates.accountId,
        firstName: candidates.firstName,
        lastName: candidates.lastName,
        email: candidates.email,
        phone: candidates.phone,
        createdAt: candidates.createdAt,
        updatedAt: candidates.updatedAt,
        updatedBy: candidates.updatedBy,
      })
      .from(candidates)
      .where(whereClause)
      .orderBy(asc(candidates.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(candidates)
      .where(whereClause),
  ]);

  const totalCount = countRows[0]?.count ?? 0;
  const hasMore = offset + rows.length < totalCount;
  const nextCursor = hasMore ? String(page + 1) : null;

  res.status(200).json({
    items: rows.map((r) => ({
      id: r.id,
      account_id: r.accountId,
      first_name: r.firstName,
      last_name: r.lastName,
      email: r.email,
      phone: r.phone,
      created_at: r.createdAt,
      updated_at: r.updatedAt,
      updated_by: r.updatedBy,
    })),
    total_count: totalCount,
    next_cursor: nextCursor,
  });
}
