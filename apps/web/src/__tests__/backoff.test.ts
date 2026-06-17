// Feature: multi-tenant-ats, Property 51: WebSocket reconnect uses exponential backoff capped at 30 seconds

import { describe, it, expect } from "vitest";
import { computeBackoffMs } from "../utils/backoff";

describe("computeBackoffMs", () => {
  describe("default baseMs=1000, capMs=30000", () => {
    it("attempt 0 → 1000ms", () => {
      expect(computeBackoffMs(0)).toBe(1000);
    });

    it("attempt 1 → 2000ms", () => {
      expect(computeBackoffMs(1)).toBe(2000);
    });

    it("attempt 2 → 4000ms", () => {
      expect(computeBackoffMs(2)).toBe(4000);
    });

    it("attempt 3 → 8000ms", () => {
      expect(computeBackoffMs(3)).toBe(8000);
    });

    it("attempt 4 → 16000ms", () => {
      expect(computeBackoffMs(4)).toBe(16000);
    });

    it("attempt 5 → 30000ms (capped)", () => {
      expect(computeBackoffMs(5)).toBe(30000);
    });

    it("attempt 10 → 30000ms (capped)", () => {
      expect(computeBackoffMs(10)).toBe(30000);
    });
  });

  describe("custom baseMs and capMs", () => {
    it("baseMs=500, capMs=4000: attempt 0 → 500ms", () => {
      expect(computeBackoffMs(0, 500, 4000)).toBe(500);
    });

    it("baseMs=500, capMs=4000: attempt 1 → 1000ms", () => {
      expect(computeBackoffMs(1, 500, 4000)).toBe(1000);
    });

    it("baseMs=500, capMs=4000: attempt 2 → 2000ms", () => {
      expect(computeBackoffMs(2, 500, 4000)).toBe(2000);
    });

    it("baseMs=500, capMs=4000: attempt 3 → 4000ms (capped)", () => {
      expect(computeBackoffMs(3, 500, 4000)).toBe(4000);
    });

    it("baseMs=500, capMs=4000: attempt 10 → 4000ms (capped)", () => {
      expect(computeBackoffMs(10, 500, 4000)).toBe(4000);
    });

    it("baseMs=200, capMs=1000: attempt 2 → 800ms", () => {
      expect(computeBackoffMs(2, 200, 1000)).toBe(800);
    });

    it("capMs equal to baseMs: always returns baseMs", () => {
      expect(computeBackoffMs(0, 500, 500)).toBe(500);
      expect(computeBackoffMs(5, 500, 500)).toBe(500);
    });
  });
});
