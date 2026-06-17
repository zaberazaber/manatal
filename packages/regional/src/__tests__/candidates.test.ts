/**
 * Unit tests for pure helper functions in the Candidates service.
 * No database connection required.
 *
 *   - validateName              (candidates/create-candidate.ts)
 *   - validateEmail             (candidates/create-candidate.ts)
 *   - validatePhone             (candidates/create-candidate.ts)
 *   - validateCandidateContact  (candidates/create-candidate.ts)
 *
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.5
 */

import { describe, it, expect } from "vitest";
import {
  validateName,
  validateEmail,
  validatePhone,
  validateCandidateContact,
} from "../candidates/create-candidate.js";

// ─── validateName ─────────────────────────────────────────────────────────────

describe("validateName", () => {
  it("returns false for an empty string", () => {
    expect(validateName("")).toBe(false);
  });

  it("returns true for a single character (min valid length)", () => {
    expect(validateName("A")).toBe(true);
  });

  it("returns true for a name of exactly 100 characters (max valid length)", () => {
    expect(validateName("A".repeat(100))).toBe(true);
  });

  it("returns false for a name of 101 characters (one over max)", () => {
    expect(validateName("A".repeat(101))).toBe(false);
  });

  it("returns false for null (non-string)", () => {
    expect(validateName(null)).toBe(false);
  });

  it("returns false for undefined (non-string)", () => {
    expect(validateName(undefined)).toBe(false);
  });

  it("returns false for a number (non-string)", () => {
    expect(validateName(42)).toBe(false);
  });

  it("returns false for an object (non-string)", () => {
    expect(validateName({})).toBe(false);
  });

  it("returns false for a boolean (non-string)", () => {
    expect(validateName(true)).toBe(false);
  });

  it("returns false for an array (non-string)", () => {
    expect(validateName(["Alice"])).toBe(false);
  });

  it("returns true for a normal name", () => {
    expect(validateName("Alice")).toBe(true);
  });
});

// ─── validateEmail ────────────────────────────────────────────────────────────

describe("validateEmail", () => {
  it("returns true for a standard email address", () => {
    expect(validateEmail("alice@example.com")).toBe(true);
  });

  it("returns true for an email with subdomain", () => {
    expect(validateEmail("user@mail.example.org")).toBe(true);
  });

  it("returns false when there is no @ sign", () => {
    expect(validateEmail("aliceexample.com")).toBe(false);
  });

  it("returns false when @ is the first character (empty local part)", () => {
    expect(validateEmail("@example.com")).toBe(false);
  });

  it("returns false when domain part is empty (@ is last character)", () => {
    expect(validateEmail("alice@")).toBe(false);
  });

  it("returns false for an empty string", () => {
    expect(validateEmail("")).toBe(false);
  });

  it("returns false for null (non-string)", () => {
    expect(validateEmail(null)).toBe(false);
  });

  it("returns false for undefined (non-string)", () => {
    expect(validateEmail(undefined)).toBe(false);
  });

  it("returns false for a number (non-string)", () => {
    expect(validateEmail(12345)).toBe(false);
  });

  it("returns false for an object (non-string)", () => {
    expect(validateEmail({})).toBe(false);
  });
});

// ─── validatePhone ────────────────────────────────────────────────────────────

describe("validatePhone", () => {
  it("returns true for a valid E.164 number (+1234567890 — 10 digits)", () => {
    expect(validatePhone("+1234567890")).toBe(true);
  });

  it("returns true for a minimal valid E.164 number (7 digits after +)", () => {
    expect(validatePhone("+1234567")).toBe(true);
  });

  it("returns true for a maximal valid E.164 number (14 digits after +)", () => {
    expect(validatePhone("+12345678901234")).toBe(true);
  });

  it("returns false when there is no leading +", () => {
    expect(validatePhone("1234567890")).toBe(false);
  });

  it("returns false when too short (fewer than 7 digits after +)", () => {
    expect(validatePhone("+123456")).toBe(false);
  });

  it("returns false when too long (more than 14 digits after +)", () => {
    expect(validatePhone("+123456789012345")).toBe(false);
  });

  it("returns false for a string with letters after +", () => {
    expect(validatePhone("+123ABC7890")).toBe(false);
  });

  it("returns false for an empty string", () => {
    expect(validatePhone("")).toBe(false);
  });

  it("returns false for null (non-string)", () => {
    expect(validatePhone(null)).toBe(false);
  });

  it("returns false for undefined (non-string)", () => {
    expect(validatePhone(undefined)).toBe(false);
  });

  it("returns false for a number (non-string)", () => {
    expect(validatePhone(1234567890)).toBe(false);
  });

  it("returns false for an object (non-string)", () => {
    expect(validatePhone({})).toBe(false);
  });
});

// ─── validateCandidateContact ─────────────────────────────────────────────────

describe("validateCandidateContact", () => {
  it("returns false when both email and phone are null", () => {
    expect(validateCandidateContact(null, null)).toBe(false);
  });

  it("returns false when both email and phone are undefined", () => {
    expect(validateCandidateContact(undefined, undefined)).toBe(false);
  });

  it("returns true when only a valid email is provided", () => {
    expect(validateCandidateContact("alice@example.com", null)).toBe(true);
  });

  it("returns true when only a valid phone is provided", () => {
    expect(validateCandidateContact(null, "+1234567890")).toBe(true);
  });

  it("returns true when both a valid email and a valid phone are provided", () => {
    expect(
      validateCandidateContact("alice@example.com", "+1234567890")
    ).toBe(true);
  });

  it("returns false when email is invalid and phone is null", () => {
    expect(validateCandidateContact("not-an-email", null)).toBe(false);
  });

  it("returns false when phone is invalid and email is null", () => {
    expect(validateCandidateContact(null, "not-a-phone")).toBe(false);
  });

  it("returns true when email is invalid but phone is valid", () => {
    expect(validateCandidateContact("bad-email", "+1234567890")).toBe(true);
  });

  it("returns true when phone is invalid but email is valid", () => {
    expect(validateCandidateContact("alice@example.com", "bad-phone")).toBe(
      true
    );
  });
});
