/**
 * Pagination utilities for the Regional API Gateway.
 *
 * parsePaginationParams: reads `page` and `limit` query params from an Express
 * request and returns validated, capped values.
 *   - `limit` defaults to 20, capped at MAX 100, minimum 1.
 *   - `page` defaults to 1, minimum 1.
 *   - Non-numeric or negative values fall back to their defaults.
 *
 * paginatedResponse: wraps a page of items in the standard pagination envelope
 *   { items, next_cursor, total_count }.
 *
 * Requirements: 12.6
 */

import type { Request } from "express";

// ─── Constants ────────────────────────────────────────────────────────────────

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const DEFAULT_PAGE = 1;

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PaginationParams {
  page: number;
  limit: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total_count: number;
  next_cursor: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Parses `page` and `limit` query params from an Express request.
 *
 * - `limit`: defaults to 20, capped at 100; negative or non-numeric → 1.
 * - `page`: defaults to 1; negative or non-numeric → 1.
 */
export function parsePaginationParams(req: Request): PaginationParams {
  const rawLimit = req.query["limit"] as string | undefined;
  const rawPage = req.query["page"] as string | undefined;

  let limit = DEFAULT_LIMIT;
  let page = DEFAULT_PAGE;

  if (rawLimit !== undefined) {
    const parsed = parseInt(rawLimit, 10);
    if (isNaN(parsed) || parsed < 0) {
      limit = 1;
    } else if (parsed === 0) {
      limit = DEFAULT_LIMIT;
    } else {
      limit = Math.min(parsed, MAX_LIMIT);
    }
  }

  if (rawPage !== undefined) {
    const parsed = parseInt(rawPage, 10);
    if (!isNaN(parsed) && parsed > 0) {
      page = parsed;
    }
    // Silently use default for non-positive / non-numeric values
  }

  return { page, limit };
}

/**
 * Wraps a page of items in the standard pagination envelope.
 */
export function paginatedResponse<T>(
  items: T[],
  total_count: number,
  next_cursor: string | null
): PaginatedResult<T> {
  return { items, total_count, next_cursor };
}
