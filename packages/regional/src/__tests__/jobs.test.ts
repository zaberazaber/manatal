/**
 * Unit tests for pure helper functions in the Jobs service.
 * No database connection required.
 *
 *   - validateJobTitle    (jobs/create-job.ts)
 *   - isValidLifecycleTransition  (jobs/update-job.ts)
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6
 */

import { describe, it, expect } from "vitest";
import { validateJobTitle } from "../jobs/create-job.js";
import { isValidLifecycleTransition } from "../jobs/update-job.js";

// ─── validateJobTitle ─────────────────────────────────────────────────────────

describe("validateJobTitle", () => {
  it("returns false for an empty string", () => {
    expect(validateJobTitle("")).toBe(false);
  });

  it("returns true for a single character (min valid length)", () => {
    expect(validateJobTitle("A")).toBe(true);
  });

  it("returns true for a title of exactly 200 characters (max valid length)", () => {
    expect(validateJobTitle("A".repeat(200))).toBe(true);
  });

  it("returns false for a title of 201 characters (one over max)", () => {
    expect(validateJobTitle("A".repeat(201))).toBe(false);
  });

  it("returns false for a non-string (null)", () => {
    expect(validateJobTitle(null)).toBe(false);
  });

  it("returns false for a non-string (undefined)", () => {
    expect(validateJobTitle(undefined)).toBe(false);
  });

  it("returns false for a non-string (number)", () => {
    expect(validateJobTitle(42)).toBe(false);
  });

  it("returns false for a non-string (object)", () => {
    expect(validateJobTitle({})).toBe(false);
  });

  it("returns false for a non-string (boolean)", () => {
    expect(validateJobTitle(true)).toBe(false);
  });

  it("returns false for a non-string (array)", () => {
    expect(validateJobTitle(["Software Engineer"])).toBe(false);
  });

  it("returns true for a normal job title string", () => {
    expect(validateJobTitle("Senior Software Engineer")).toBe(true);
  });
});

// ─── isValidLifecycleTransition ───────────────────────────────────────────────

describe("isValidLifecycleTransition", () => {
  // ── Valid transitions ──────────────────────────────────────────────────────

  it("allows draft → open (publish)", () => {
    expect(isValidLifecycleTransition("draft", "open")).toBe(true);
  });

  it("allows open → paused", () => {
    expect(isValidLifecycleTransition("open", "paused")).toBe(true);
  });

  it("allows paused → open (resume)", () => {
    expect(isValidLifecycleTransition("paused", "open")).toBe(true);
  });

  it("allows open → closed", () => {
    expect(isValidLifecycleTransition("open", "closed")).toBe(true);
  });

  it("allows paused → closed", () => {
    expect(isValidLifecycleTransition("paused", "closed")).toBe(true);
  });

  // ── Invalid transitions ────────────────────────────────────────────────────

  it("rejects draft → paused", () => {
    expect(isValidLifecycleTransition("draft", "paused")).toBe(false);
  });

  it("rejects draft → closed", () => {
    expect(isValidLifecycleTransition("draft", "closed")).toBe(false);
  });

  it("rejects closed → open", () => {
    expect(isValidLifecycleTransition("closed", "open")).toBe(false);
  });

  it("rejects closed → paused", () => {
    expect(isValidLifecycleTransition("closed", "paused")).toBe(false);
  });

  it("rejects closed → draft", () => {
    expect(isValidLifecycleTransition("closed", "draft")).toBe(false);
  });

  it("rejects open → draft", () => {
    expect(isValidLifecycleTransition("open", "draft")).toBe(false);
  });

  it("rejects paused → draft", () => {
    expect(isValidLifecycleTransition("paused", "draft")).toBe(false);
  });

  // ── Same-state transitions (always invalid) ────────────────────────────────

  it("rejects draft → draft (same state)", () => {
    expect(isValidLifecycleTransition("draft", "draft")).toBe(false);
  });

  it("rejects open → open (same state)", () => {
    expect(isValidLifecycleTransition("open", "open")).toBe(false);
  });

  it("rejects paused → paused (same state)", () => {
    expect(isValidLifecycleTransition("paused", "paused")).toBe(false);
  });

  it("rejects closed → closed (same state)", () => {
    expect(isValidLifecycleTransition("closed", "closed")).toBe(false);
  });
});
