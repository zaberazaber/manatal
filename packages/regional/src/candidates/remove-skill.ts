/**
 * DELETE /v1/candidates/:candidateId/skills/:skillId
 *
 * Removes a skill attachment from a candidate (within tenant scope).
 *
 * Auth context (set by middleware):
 *   req.accountId  — tenant scope (mandatory filter)
 *
 * Responses:
 *   204  No Content — skill detached successfully
 *   404  NOT_FOUND — no matching (candidate_id, skill_id, account_id) row found
 *
 * Requirements: 7.5
 */

import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { candidateSkills } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function removeSkillHandler(
  req: Request,
  res: Response
): Promise<void> {
  const accountId = req.accountId!;
  const { candidateId, skillId } = req.params as {
    candidateId: string;
    skillId: string;
  };

  const deleted = await db
    .delete(candidateSkills)
    .where(
      and(
        eq(candidateSkills.candidateId, candidateId),
        eq(candidateSkills.skillId, skillId),
        eq(candidateSkills.accountId, accountId)
      )
    )
    .returning({ id: candidateSkills.id });

  if (deleted.length === 0) {
    res.status(404).json({
      error_code: ErrorCode.NOT_FOUND,
      message: "Skill attachment not found.",
    });
    return;
  }

  res.status(204).send();
}
