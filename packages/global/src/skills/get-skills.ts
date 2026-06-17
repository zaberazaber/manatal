/**
 * GET /v1/skills
 *
 * Returns all active Skills (is_active = true) in the Global Skills catalog.
 * Available to any authenticated user.
 *
 * Authentication:
 *   Reads the authenticated user's ID from the `X-User-Id` request header.
 *   Returns 401 UNAUTHENTICATED if missing.
 *
 * Success:  200 { skills: Array<{ id, name, created_at, updated_at }> }
 * Errors:
 *   401 UNAUTHENTICATED — missing X-User-Id header
 *
 * Requirements: 10.1, 10.3
 */

import type { Context } from "hono";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { skills } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";

/**
 * Hono handler for GET /v1/skills.
 */
export async function getSkillsHandler(c: Context): Promise<Response> {
  // ── 1. Authentication — read user ID from placeholder header ─────────────
  const userId = c.req.header("X-User-Id");
  if (!userId || userId.trim() === "") {
    return c.json(
      {
        error_code: ErrorCode.UNAUTHENTICATED,
        message: "Authentication required. Provide a valid X-User-Id header.",
      },
      401
    );
  }

  // ── 2. Fetch all active skills ────────────────────────────────────────────
  // Requirement 10.3: GET only returns skills where is_active = true
  const rows = await db
    .select({
      id: skills.id,
      name: skills.name,
      createdAt: skills.createdAt,
      updatedAt: skills.updatedAt,
    })
    .from(skills)
    .where(eq(skills.isActive, true));

  // ── 3. Return 200 ─────────────────────────────────────────────────────────
  return c.json(
    {
      skills: rows.map((r) => ({
        id: r.id,
        name: r.name,
        created_at: r.createdAt,
        updated_at: r.updatedAt,
      })),
    },
    200
  );
}
