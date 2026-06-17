/**
 * POST /v1/skills
 *
 * Creates a new Skill in the Global Skills catalog.
 * Restricted to users with `global_role = 'administrator'`.
 *
 * Authentication:
 *   Reads the authenticated user's ID from the `X-User-Id` request header.
 *   Returns 401 UNAUTHENTICATED if missing.
 *
 * Authorization:
 *   Looks up the user in the `users` table and checks `global_role = 'administrator'`.
 *   Returns 403 FORBIDDEN if not an administrator.
 *
 * Request body:  { name }
 * Success:       201 { id, name, is_active, created_at, updated_at }
 * Errors:
 *   401 UNAUTHENTICATED    — missing X-User-Id header
 *   403 FORBIDDEN          — user is not a global administrator
 *   422 VALIDATION_ERROR   — name is empty or exceeds 100 characters
 *   409 DUPLICATE_SKILL_NAME — UNIQUE(LOWER(name)) constraint violated
 *
 * Requirements: 10.1, 10.2, 10.4, 10.5
 */

import type { Context } from "hono";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { users, skills } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";

export const SKILL_NAME_MAX_LENGTH = 100;

/**
 * Validates a skill name: must be a non-empty string of 1–100 characters.
 * Returns true if valid, false otherwise.
 *
 * Requirement 10.5
 */
export function validateSkillName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.length > 0 &&
    name.length <= SKILL_NAME_MAX_LENGTH
  );
}

/**
 * Detects whether an error is a PostgreSQL unique constraint violation (23505).
 */
export function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as Record<string, unknown>)["code"] === "23505"
  );
}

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
 * Hono handler for POST /v1/skills.
 */
export async function createSkillHandler(c: Context): Promise<Response> {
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
  // Requirement 10.2: only global administrators may create skills
  const [userRow] = await db
    .select({ globalRole: users.globalRole })
    .from(users)
    .where(eq(users.id, userId.trim()))
    .limit(1);

  if (!userRow || userRow.globalRole !== "administrator") {
    return c.json(
      {
        error_code: ErrorCode.FORBIDDEN,
        message: "Only global administrators can create skills.",
      },
      403
    );
  }

  // ── 3. Parse request body ─────────────────────────────────────────────────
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

  const { name } = body;

  // ── 4. Validate skill name ────────────────────────────────────────────────
  // Requirement 10.5: 1–100 characters
  if (!validateSkillName(name)) {
    return c.json(
      {
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "Skill name must be between 1 and 100 characters.",
      },
      422
    );
  }

  // ── 5. Insert skill ───────────────────────────────────────────────────────
  try {
    const [newSkill] = await db
      .insert(skills)
      .values({ name: name.trim() })
      .returning({
        id: skills.id,
        name: skills.name,
        isActive: skills.isActive,
        createdAt: skills.createdAt,
        updatedAt: skills.updatedAt,
      });

    if (!newSkill) {
      throw new Error("Skill insert returned no rows.");
    }

    // ── 6. Return 201 ──────────────────────────────────────────────────────
    return c.json(
      {
        id: newSkill.id,
        name: newSkill.name,
        is_active: newSkill.isActive,
        created_at: newSkill.createdAt,
        updated_at: newSkill.updatedAt,
      },
      201
    );
  } catch (err: unknown) {
    // Requirement 10.4: UNIQUE(LOWER(name)) violation → 409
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
