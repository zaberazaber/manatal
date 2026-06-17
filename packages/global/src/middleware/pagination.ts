/**
 * Pagination helpers and global error/not-found handlers for the Global Plane.
 *
 * Exports:
 *   - parsePaginationParams  — reads limit + cursor query params
 *   - paginatedResponse      — wraps a list of items in a pagination envelope
 *   - globalErrorHandler     — Hono onError hook (AtsError → structured JSON, else 500)
 *   - notFoundHandler        — Hono notFound hook (404 NOT_FOUND)
 *
 * Requirements: 12.2, 12.4, 12.6
 */

import type { Context } from "hono";
import type { ErrorHandler, NotFoundHandler } from "hono";
import { AtsError } from "@ats/shared";
import { ErrorCode } from "@ats/shared";

// ─── Constants ────────────────────────────────────────────────────────────────

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// ─── Pagination helpers ───────────────────────────────────────────────────────

/**
 * Reads `limit` and `cursor` query params from the request context.
 *
 * - `limit` defaults to 20; silently capped at 100 if over; invalid values
 *   (non-numeric, negative) fall back to the default.
 * - `cursor` is passed through as-is (string | null).
 */
export function parsePaginationParams(c: Context): {
  limit: number;
  cursor: string | null;
} {
  const rawLimit = c.req.query("limit");
  const rawCursor = c.req.query("cursor");

  let limit = DEFAULT_LIMIT;

  if (rawLimit !== undefined) {
    const parsed = parseInt(rawLimit, 10);
    if (!isNaN(parsed) && parsed > 0) {
      limit = Math.min(parsed, MAX_LIMIT);
    }
    // Silently use default for non-positive / non-numeric values
  }

  const cursor: string | null = rawCursor ?? null;

  return { limit, cursor };
}

/**
 * Wraps a page of items in the standard pagination envelope.
 */
export function paginatedResponse<T>(
  items: T[],
  total_count: number,
  next_cursor: string | null
): { items: T[]; total_count: number; next_cursor: string | null } {
  return { items, total_count, next_cursor };
}

// ─── Global error handler ─────────────────────────────────────────────────────

/**
 * Hono `onError` hook.
 *
 * - `AtsError` instances → return their `.httpStatus` and `.apiError` body.
 * - All other errors    → return 500 with a generic VALIDATION_ERROR body.
 */
export const globalErrorHandler: ErrorHandler = (err, c) => {
  if (err instanceof AtsError) {
    return c.json(err.apiError, err.httpStatus as
      | 200 | 400 | 401 | 403 | 404 | 409 | 410 | 422 | 500 | 503);
  }

  return c.json(
    {
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "An unexpected error occurred.",
    },
    500
  );
};

// ─── Not-found handler ────────────────────────────────────────────────────────

/**
 * Hono `notFound` hook.
 *
 * Returns 404 NOT_FOUND for any unregistered route.
 */
export const notFoundHandler: NotFoundHandler = (c) => {
  return c.json(
    {
      error_code: ErrorCode.NOT_FOUND,
      message: "The requested resource was not found.",
    },
    404
  );
};
