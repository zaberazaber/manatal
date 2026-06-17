/**
 * PATCH /v1/skills/:skillId
 *
 * Renames a Skill or deactivates it (sets is_active = false).
 * Restricted to users with `global_role = 'administrator'`.
 *
 * Soft-delete behaviour: deactivating a Skill only sets is_active = false;
 * all existing candidate_skills associations are preserved.
 *
 * Authentication:
 *   Reads the authenticated user's ID from the `X-User-Id` request header.
 *   Returns 401 UNAUTHENTICATED if missing.
 *
 * Authorization:
 *   Looks up the user in the `users` table and checks `global_role = 'administrator'`.
 *   Returns 403 FORBIDDEN if not an administrator.
 *
 * Request body:  { name?, is_active? }
 * Success:       200 { id, name, is_active, created_at, updated_at }
 * Errors:
 *   401 UNAUTHENTICATED    — missing X-User-Id header
 *   403 FORBIDDEN          — user is not a global administrator
 *   404 NOT_FOUND          — skillId does not exist
 *   422 VALIDATION_ERROR   — name is empty or exceeds 100 characters
 *   409 DUPLICATE_SKILL_NAME — UNIQUE(LOWER(name)) constraint violated
 *
 * Requirements: 10.1, 10.2, 10.3, 10.4, 10.5
 */

import type { Context } from "hono";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { users, skills } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";
import { validateSkillName, isUniqueViolation } from "./create-skill.js";

/**
 * Detects whether a unique violation is on the skills_name_lower_uniq index.
 */
function isSkillNameViolation(err: unknown): boolean {
  if (!isUniqueViolation(err)) return false;

  const constraint =
    typeof err === "object" && err !== null && "constraint_name" in err
      ? String((err as Record<string, unknown>)["constraint_name"])
      : typeof err === "object" && err !== null && "constraint" in err
        ? String((err as Record<string, unknown>)["constraint"])
        : "";

  if (constraint.includes("skills_name_lower_uniq")) {
    return true;
  }

  const message =
    typeof err === "object" && err !== null && "message" in err
      ? String((err as Record<string, unknown>)["message"])
      : "";
  return message.includes("skills_name_lower_uniq");
}

/**
 * Hono handler for PATCH /v1/skills/:skillId.
 */
export async function updateSkillHandler(c: Context): Promise<Response> {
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

  // ── 2. Authorization — verify global_role = 'administrator' ──────────────
  // Requirement 10.2: only global administrators may update skills
  const [userRow] = await db
    .select({ globalRole: users.globalRole })
    .from(users)
    .where(eq(users.id, userId.trim()))
    .limit(1);

  if (!userRow || userRow.globalRole !== "administrator") {
    return c.json(
      {
        error_code: ErrorCode.FORBIDDEN,
        message: "Only global administrators can update skills.",
      },
      403
    );
  }

  // ── 3. Extract skillId from route params ──────────────────────────────────
  const skillId = c.req.param("skillId");

  // ── 4. Parse request body ─────────────────────────────────────────────────
  let body: Record<string, unknown>;
  try {
    body = await c.req.json<Record<string, unknown>>();
  } catch {
    return c.json(
      {
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "Request body must be valid JSON.",
      },
      422
    );
  }

  const { name, is_active } = body;

  // ── 5. Validate name (if provided) ───────────────────────────────────────
  // Requirement 10.5: 1–100 characters
  if (name !== undefined && !validateSkillName(name)) {
    return c.json(
      {
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "Skill name must be between 1 and 100 characters.",
      },
      422
    );
  }

  // Build the update payload — only include fields that were provided
  const updatePayload: { name?: string; isActive?: boolean; updatedAt: Date } = {
    updatedAt: new Date(),
  };

  if (name !== undefined && typeof name === "string") {
    updatePayload.name = name.trim();
  }

  if (is_active !== undefined) {
    if (typeof is_active !== "boolean") {
      return c.json(
        {
          error_code: ErrorCode.VALIDATION_ERROR,
          message: "is_active must be a boolean.",
        },
        422
      );
    }
    updatePayload.isActive = is_active;
  }

  // ── 6. Perform the update ─────────────────────────────────────────────────
  try {
    const [updated] = await db
      .update(skills)
      .set(updatePayload)
      .where(eq(skills.id, skillId))
      .returning({
        id: skills.id,
        name: skills.name,
        isActive: skills.isActive,
        createdAt: skills.createdAt,
        updatedAt: skills.updatedAt,
      });

    // Requirement 10.5 / task spec: non-existent skillId → 404
    if (!updated) {
      return c.json(
        {
          error_code: ErrorCode.NOT_FOUND,
          message: "Skill not found.",
        },
        404
      );
    }

    // ── 7. Return 200 ──────────────────────────────────────────────────────
    return c.json(
      {
        id: updated.id,
        name: updated.name,
        is_active: updated.isActive,
        created_at: updated.createdAt,
        updated_at: updated.updatedAt,
      },
      200
    );
  } catch (err: unknown) {
    // Requirement 10.4: UNIQUE(LOWER(name)) violation on rename → 409
    if (isSkillNameViolation(err)) {
      return c.json(
        {
          error_code: ErrorCode.DUPLICATE_SKILL_NAME,
          message: "A skill with this name already exists.",
        },
        409
      );
    }
    throw err;
  }
}
