/**
 * Unit tests for pure helper functions in the Pipeline service.
 * No database connection required.
 *
 *   - validateStatusName     (pipeline/add-pipeline-status.ts)
 *   - resequencePositions    (pipeline/pipeline-helpers.ts)
 *
 * Requirements: 6.3, 6.6
 */

import { describe, it, expect } from "vitest";
import { validateStatusName } from "../pipeline/add-pipeline-status.js";
import { resequencePositions } from "../pipeline/pipeline-helpers.js";

// ─── validateStatusName ───────────────────────────────────────────────────────

describe("validateStatusName", () => {
  it("returns false for an empty string", () => {
    expect(validateStatusName("")).toBe(false);
  });

  it("returns true for a single character (min valid length)", () => {
    expect(validateStatusName("A")).toBe(true);
  });

  it("returns true for exactly 100 characters (max valid length)", () => {
    expect(validateStatusName("A".repeat(100))).toBe(true);
  });

  it("returns false for 101 characters (one over max)", () => {
    expect(validateStatusName("A".repeat(101))).toBe(false);
  });

  it("returns false for a non-string (null)", () => {
    expect(validateStatusName(null)).toBe(false);
  });

  it("returns false for a non-string (undefined)", () => {
    expect(validateStatusName(undefined)).toBe(false);
  });

  it("returns false for a non-string (number)", () => {
    expect(validateStatusName(42)).toBe(false);
  });

  it("returns false for a non-string (boolean)", () => {
    expect(validateStatusName(true)).toBe(false);
  });

  it("returns false for a non-string (object)", () => {
    expect(validateStatusName({})).toBe(false);
  });

  it("returns false for a non-string (array)", () => {
    expect(validateStatusName(["Applied"])).toBe(false);
  });

  it("returns true for a normal status name", () => {
    expect(validateStatusName("HR Interview")).toBe(true);
  });
});

// ─── resequencePositions ──────────────────────────────────────────────────────

describe("resequencePositions", () => {
  it("re-sequences [2, 5, 8] to [1, 2, 3]", () => {
    const input = [
      { id: "a", position: 2 },
      { id: "b", position: 5 },
      { id: "c", position: 8 },
    ];
    const result = resequencePositions(input);
    expect(result.map((r) => r.position)).toEqual([1, 2, 3]);
  });

  it("re-sequences a single item to [1]", () => {
    const input = [{ id: "x", position: 7 }];
    const result = resequencePositions(input);
    expect(result.map((r) => r.position)).toEqual([1]);
  });

  it("leaves an already sequential array unchanged in values", () => {
    const input = [
      { id: "a", position: 1 },
      { id: "b", position: 2 },
      { id: "c", position: 3 },
    ];
    const result = resequencePositions(input);
    expect(result.map((r) => r.position)).toEqual([1, 2, 3]);
  });

  it("preserves the original ids", () => {
    const input = [
      { id: "first", position: 10 },
      { id: "second", position: 20 },
    ];
    const result = resequencePositions(input);
    expect(result[0]?.id).toBe("first");
    expect(result[1]?.id).toBe("second");
  });

  it("returns an empty array for empty input", () => {
    expect(resequencePositions([])).toEqual([]);
  });
});
