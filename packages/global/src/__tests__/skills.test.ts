/**
 * Unit tests for pure validation helpers used in Skills endpoints.
 *
 * Covers (no database connection required):
 *   - validateSkillName  (skills/create-skill.ts)  — type predicate
 *     • Length constraints: 0, 1, 100, 101 characters
 *     • Non-string inputs
 *   - isUniqueViolation  (skills/create-skill.ts)  — pg error detection helper
 *     • Code 23505 detection
 *     • Non-matching error codes
 *
 * Requirements: 10.5
 */

import { describe, it, expect } from "vitest";
import {
  validateSkillName,
  isUniqueViolation,
  SKILL_NAME_MAX_LENGTH,
} from "../skills/create-skill.js";

// ─── validateSkillName ────────────────────────────────────────────────────────

describe("validateSkillName", () => {
  // ── Constants ──────────────────────────────────────────────────────────────

  it("exports SKILL_NAME_MAX_LENGTH of 100", () => {
    expect(SKILL_NAME_MAX_LENGTH).toBe(100);
  });

  // ── Valid inputs ───────────────────────────────────────────────────────────

  it("returns true for a simple alphabetic name", () => {
    expect(validateSkillName("TypeScript")).toBe(true);
  });

  it("returns true for a single character name (minimum valid length)", () => {
    expect(validateSkillName("A")).toBe(true);
  });

  it("returns true for a name of exactly 100 characters (maximum valid length)", () => {
    const name = "A".repeat(100);
    expect(validateSkillName(name)).toBe(true);
  });

  it("returns true for a name with spaces", () => {
    expect(validateSkillName("Machine Learning")).toBe(true);
  });

  it("returns true for a name with numbers", () => {
    expect(validateSkillName("C++14")).toBe(true);
  });

  it("returns true for a name with special characters", () => {
    expect(validateSkillName("Node.js")).toBe(true);
  });

  // ── Invalid — length ───────────────────────────────────────────────────────

  it("returns false for an empty string (0 characters)", () => {
    expect(validateSkillName("")).toBe(false);
  });

  it("returns false for a name of 101 characters (one over maximum)", () => {
    const name = "A".repeat(101);
    expect(validateSkillName(name)).toBe(false);
  });

  // ── Invalid — non-string inputs ────────────────────────────────────────────

  it("returns false for null input", () => {
    expect(validateSkillName(null)).toBe(false);
  });

  it("returns false for undefined input", () => {
    expect(validateSkillName(undefined)).toBe(false);
  });

  it("returns false for a numeric input", () => {
    expect(validateSkillName(42)).toBe(false);
  });

  it("returns false for an object input", () => {
    expect(validateSkillName({})).toBe(false);
  });

  it("returns false for a boolean input", () => {
    expect(validateSkillName(true)).toBe(false);
  });

  it("returns false for an array input", () => {
    expect(validateSkillName(["JavaScript"])).toBe(false);
  });
});

// ─── isUniqueViolation ────────────────────────────────────────────────────────

describe("isUniqueViolation", () => {
  it("returns true when error has PostgreSQL code 23505", () => {
    const err = { code: "23505", message: "duplicate key value" };
    expect(isUniqueViolation(err)).toBe(true);
  });

  it("returns false when error has a different code", () => {
    const err = { code: "23503", message: "foreign key violation" };
    expect(isUniqueViolation(err)).toBe(false);
  });

  it("returns false for a plain Error object (no code property)", () => {
    expect(isUniqueViolation(new Error("something went wrong"))).toBe(false);
  });

  it("returns false for null", () => {
    expect(isUniqueViolation(null)).toBe(false);
  });

  it("returns false for undefined", () => {
    expect(isUniqueViolation(undefined)).toBe(false);
  });

  it("returns false for a string", () => {
    expect(isUniqueViolation("23505")).toBe(false);
  });

  it("returns false for an empty object", () => {
    expect(isUniqueViolation({})).toBe(false);
  });
});
