/**
 * POST /v1/candidates/:candidateId/skills
 *
 * Attaches a skill from the global catalog to a candidate.
 *
 * Auth context (set by middleware):
 *   req.accountId  — tenant scope
 *
 * Request body:
 *   { skill_id: string }
 *
 * Validation:
 *   - Candidate must exist and belong to the tenant (404 otherwise)
 *   - Skill must be active in the global catalog (422 DEACTIVATED_SKILL if not found or inactive)
 *   - Skill must not already be attached to this candidate (409 VALIDATION_ERROR)
 *
 * Responses:
 *   201  { id, candidate_id, skill_id, created_at }
 *   404  NOT_FOUND (candidate)
 *   409  VALIDATION_ERROR (skill already attached)
 *   422  DEACTIVATED_SKILL (skill not found or inactive)
 *   422  VALIDATION_ERROR (missing skill_id)
 *
 * Requirements: 7.5, 10.3
 */

import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { db } from "../db/client.js";
import { candidates, candidateSkills } from "../db/schema.js";
import { tenantCondition } from "../db/tenant-query.js";
import { ErrorCode } from "@ats/shared";

// ─── Skill validator (injectable for testing) ─────────────────────────────────

/**
 * Type for the skill validation function.
 * Returns true if the skill exists and is active, false otherwise.
 */
export type SkillValidator = (skillId: string) => Promise<boolean>;

/**
 * Default skill validator: queries the Global Store via GLOBAL_DATABASE_URL.
 */
async function defaultValidateSkillActive(skillId: string): Promise<boolean> {
  const globalUrl = process.env["GLOBAL_DATABASE_URL"];
  if (!globalUrl) {
    // If no global DB URL, treat skill as inactive to be safe
    return false;
  }

  const sql = postgres(globalUrl, { max: 1 });
  try {
    const globalDb = drizzle(sql);
    const rows = await globalDb.execute<{ is_active: boolean }>(
      globalDb.execute.bind(globalDb) as never
    );
    void rows;
    // Use raw SQL since we don't import global schema here
    const result = await sql<{ is_active: boolean }[]>`
      SELECT is_active FROM skills WHERE id = ${skillId} LIMIT 1
    `;
    return result.length > 0 && result[0]!.is_active === true;
  } finally {
    await sql.end();
  }
}

// Module-level validator — can be overridden via setSkillValidator()
let _skillValidator: SkillValidator = defaultValidateSkillActive;

/**
 * Override the skill validator function. Used in tests to avoid real DB calls.
 */
export function setSkillValidator(fn: SkillValidator): void {
  _skillValidator = fn;
}

/**
 * Reset the skill validator back to the default implementation.
 */
export function resetSkillValidator(): void {
  _skillValidator = defaultValidateSkillActive;
}

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function attachSkillHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { candidateId } = req.params as { candidateId: string };

  const body = req.body as { skill_id?: unknown };

  // Validate skill_id presence
  if (!body.skill_id || typeof body.skill_id !== "string") {
    res.status(422).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "skill_id is required and must be a string.",
    });
    return;
  }

  const skillId = body.skill_id;

  // Verify candidate exists and belongs to this tenant
  const [candidate] = await db
    .select({ id: candidates.id })
    .from(candidates)
    .where(
      and(tenantCondition(candidates, accountId), eq(candidates.id, candidateId))
    )
    .limit(1);

  if (!candidate) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Candidate not found.",
    });
    return;
  }

  // Validate skill is active in the global catalog
  const isActive = await _skillValidator(skillId);
  if (!isActive) {
    res.status(422).json({
      error_code: ErrorCode.DEACTIVATED_SKILL,
      message: `Skill '${skillId}' is deactivated and cannot be attached to candidates.`,
    });
    return;
  }

  try {
    const [row] = await db
      .insert(candidateSkills)
      .values({
        candidateId,
        accountId,
        skillId,
      })
      .returning();

    if (!row) {
      throw new Error("Skill insert returned no rows.");
    }

    res.status(201).json({
      id: row.id,
      candidate_id: row.candidateId,
      skill_id: row.skillId,
      created_at: row.createdAt,
    });
  } catch (err: unknown) {
    // PostgreSQL unique constraint violation (23505)
    if (
      err instanceof Error &&
      "code" in err &&
      (err as NodeJS.ErrnoException).code === "23505"
    ) {
      res.status(409).json({
        error_code: ErrorCode.VALIDATION_ERROR,
        message: "Skill is already attached to this candidate.",
      });
      return;
    }
    throw err;
  }
}
