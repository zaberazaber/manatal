/**
 * Unit tests for pure validation helpers used in Account and Invitation endpoints.
 *
 * Covers (no database connection required):
 *   - validateAccountName  (accounts/create-account.ts)  — type predicate
 *     • Length constraints: 0, 1, 100, 101 characters
 *     • Character set: letters, digits, hyphens, spaces, and disallowed chars
 *     • Non-string inputs
 *   - isValidEmail         (invitations/create-invitation.ts)  — type predicate
 *     • Structural checks: missing @, multiple @, empty local/domain parts
 *     • Whitespace trimming behaviour
 *     • Non-string inputs
 *
 * Requirements: 2.4, 3.1
 */

import { describe, it, expect } from "vitest";
import {
  validateAccountName,
  ACCOUNT_NAME_PATTERN,
  ACCOUNT_NAME_MAX_LENGTH,
} from "../accounts/create-account.js";
import { isValidEmail } from "../invitations/create-invitation.js";

// ─── validateAccountName ──────────────────────────────────────────────────────

describe("validateAccountName", () => {
  // ── Constants ──────────────────────────────────────────────────────────────

  it("exports ACCOUNT_NAME_PATTERN as a RegExp", () => {
    expect(ACCOUNT_NAME_PATTERN).toBeInstanceOf(RegExp);
  });

  it("exports ACCOUNT_NAME_MAX_LENGTH of 100", () => {
    expect(ACCOUNT_NAME_MAX_LENGTH).toBe(100);
  });

  // ── Valid inputs ───────────────────────────────────────────────────────────

  it("returns true for a simple alphabetic name", () => {
    expect(validateAccountName("Acme")).toBe(true);
  });

  it("returns true for a name with digits", () => {
    expect(validateAccountName("Team42")).toBe(true);
  });

  it("returns true for a name with hyphens", () => {
    expect(validateAccountName("my-team-name")).toBe(true);
  });

  it("returns true for a name with spaces", () => {
    expect(validateAccountName("My Team Name")).toBe(true);
  });

  it("returns true for a name with mixed allowed characters", () => {
    expect(validateAccountName("ATS Hiring-2024")).toBe(true);
  });

  it("returns true for a single character name (minimum valid length)", () => {
    expect(validateAccountName("A")).toBe(true);
  });

  it("returns true for a name of exactly 100 characters (maximum valid length)", () => {
    const name = "A".repeat(100);
    expect(validateAccountName(name)).toBe(true);
  });

  // ── Invalid — length ───────────────────────────────────────────────────────

  it("returns false for an empty string", () => {
    expect(validateAccountName("")).toBe(false);
  });

  it("returns false for a name of 101 characters (one over maximum)", () => {
    const name = "A".repeat(101);
    expect(validateAccountName(name)).toBe(false);
  });

  // ── Invalid — character set ────────────────────────────────────────────────

  it("returns false when name contains an exclamation mark", () => {
    expect(validateAccountName("Acme!")).toBe(false);
  });

  it("returns false when name contains an at-sign", () => {
    expect(validateAccountName("team@corp")).toBe(false);
  });

  it("returns false when name contains a slash", () => {
    expect(validateAccountName("team/division")).toBe(false);
  });

  it("returns false when name contains an underscore", () => {
    expect(validateAccountName("team_name")).toBe(false);
  });

  it("returns false when name contains a dot", () => {
    expect(validateAccountName("team.name")).toBe(false);
  });

  it("returns false when name contains parentheses", () => {
    expect(validateAccountName("team(main)")).toBe(false);
  });

  // ── Invalid — non-string inputs ────────────────────────────────────────────

  it("returns false for null input", () => {
    expect(validateAccountName(null)).toBe(false);
  });

  it("returns false for undefined input", () => {
    expect(validateAccountName(undefined)).toBe(false);
  });

  it("returns false for a numeric input", () => {
    expect(validateAccountName(42)).toBe(false);
  });

  it("returns false for an object input", () => {
    expect(validateAccountName({})).toBe(false);
  });

  // ── ACCOUNT_NAME_PATTERN regex directly ───────────────────────────────────

  it("ACCOUNT_NAME_PATTERN matches only letters, digits, hyphens, and spaces", () => {
    expect(ACCOUNT_NAME_PATTERN.test("abc ABC 123-")).toBe(true);
    expect(ACCOUNT_NAME_PATTERN.test("bad!char")).toBe(false);
  });
});

// ─── isValidEmail ─────────────────────────────────────────────────────────────

describe("isValidEmail", () => {
  // ── Valid inputs ───────────────────────────────────────────────────────────

  it("returns true for a standard email address", () => {
    expect(isValidEmail("user@example.com")).toBe(true);
  });

  it("returns true for an email with subdomains", () => {
    expect(isValidEmail("user@mail.example.com")).toBe(true);
  });

  it("returns true for an email with plus addressing", () => {
    expect(isValidEmail("user+tag@example.com")).toBe(true);
  });

  it("returns true for an email with leading/trailing whitespace (trimmed internally)", () => {
    expect(isValidEmail("  user@example.com  ")).toBe(true);
  });

  it("returns true for a minimal valid email (single-char local and domain)", () => {
    expect(isValidEmail("a@b")).toBe(true);
  });

  // ── Invalid — missing @ ────────────────────────────────────────────────────

  it("returns false for a string without an @ symbol", () => {
    expect(isValidEmail("notanemail")).toBe(false);
  });

  // ── Invalid — multiple @ ──────────────────────────────────────────────────

  it("returns false for a string with two consecutive @ symbols", () => {
    expect(isValidEmail("a@@b.com")).toBe(false);
  });

  it("returns false for a string with two separated @ symbols", () => {
    expect(isValidEmail("a@b@c.com")).toBe(false);
  });

  // ── Invalid — empty parts ─────────────────────────────────────────────────

  it("returns false when local part is empty (starts with @)", () => {
    expect(isValidEmail("@example.com")).toBe(false);
  });

  it("returns false when domain part is empty (ends with @)", () => {
    expect(isValidEmail("user@")).toBe(false);
  });

  // ── Invalid — non-string inputs ────────────────────────────────────────────

  it("returns false for null", () => {
    expect(isValidEmail(null)).toBe(false);
  });

  it("returns false for undefined", () => {
    expect(isValidEmail(undefined)).toBe(false);
  });

  it("returns false for a number", () => {
    expect(isValidEmail(123)).toBe(false);
  });

  it("returns false for an empty string", () => {
    expect(isValidEmail("")).toBe(false);
  });

  it("returns false for a whitespace-only string", () => {
    expect(isValidEmail("   ")).toBe(false);
  });

  it("returns false for a boolean", () => {
    expect(isValidEmail(true)).toBe(false);
  });
});
