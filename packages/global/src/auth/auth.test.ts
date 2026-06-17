/**
 * Unit tests for pure auth utilities in the Global Plane.
 *
 * Covers:
 *   - validatePasswordPolicy  (register.ts) — boundary tests
 *   - hashEmail               (lockout.ts)  — determinism + discrimination
 *   - signJwt / verifyJwt     (jwt.ts)      — round-trip verification
 */

import { describe, it, expect, beforeEach } from "vitest";
import { validatePasswordPolicy } from "./register.js";
import { hashEmail } from "./lockout.js";
import { signJwt, verifyJwt, _resetKeysForTesting } from "./jwt.js";

// ─── validatePasswordPolicy ───────────────────────────────────────────────────

describe("validatePasswordPolicy", () => {
  it("returns null for a fully valid password", () => {
    expect(validatePasswordPolicy("StrongP@ss1")).toBeNull();
  });

  it("returns an error when password is shorter than 8 characters", () => {
    const result = validatePasswordPolicy("Ab1@xyz");
    expect(result).toMatch(/at least 8 characters/i);
  });

  it("returns an error when password has exactly 7 characters", () => {
    // boundary: 7 chars — one below the minimum
    const result = validatePasswordPolicy("Abc1@xy");
    expect(result).toMatch(/at least 8 characters/i);
  });

  it("accepts a password with exactly 8 characters that meets all rules", () => {
    // boundary: 8 chars — the minimum
    expect(validatePasswordPolicy("Abc1@xyz")).toBeNull();
  });

  it("returns an error when no uppercase letter is present", () => {
    const result = validatePasswordPolicy("nouppercase1@");
    expect(result).toMatch(/uppercase/i);
  });

  it("returns an error when no lowercase letter is present", () => {
    const result = validatePasswordPolicy("NOLOWERCASE1@");
    expect(result).toMatch(/lowercase/i);
  });

  it("returns an error when no digit is present", () => {
    const result = validatePasswordPolicy("NoDigitHere@");
    expect(result).toMatch(/digit/i);
  });

  it("returns an error when no special character is present", () => {
    const result = validatePasswordPolicy("NoSpecial1A");
    expect(result).toMatch(/special character/i);
  });

  it("returns an error for an empty string", () => {
    const result = validatePasswordPolicy("");
    expect(result).not.toBeNull();
  });

  it("evaluates each rule independently — reports the first violation", () => {
    // A password that violates multiple rules should still return a message
    const result = validatePasswordPolicy("short");
    expect(result).not.toBeNull();
  });
});

// ─── hashEmail ────────────────────────────────────────────────────────────────

describe("hashEmail", () => {
  it("returns a 64-character hex string (SHA-256 digest)", () => {
    const hash = hashEmail("user@example.com");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("produces the same hash for the same input (deterministic)", () => {
    const email = "user@example.com";
    expect(hashEmail(email)).toBe(hashEmail(email));
  });

  it("normalises email to lowercase before hashing", () => {
    expect(hashEmail("User@Example.COM")).toBe(hashEmail("user@example.com"));
  });

  it("produces different hashes for different email addresses", () => {
    expect(hashEmail("alice@example.com")).not.toBe(hashEmail("bob@example.com"));
  });

  it("does not return the original email as the hash", () => {
    const email = "user@example.com";
    expect(hashEmail(email)).not.toBe(email);
  });
});

// ─── signJwt / verifyJwt ─────────────────────────────────────────────────────

describe("signJwt / verifyJwt", () => {
  // Reset the cached key pair before each test so we start clean.
  beforeEach(() => {
    _resetKeysForTesting();
  });

  it("signs a JWT and verifies it successfully (round-trip)", async () => {
    const payload = { sub: "user-123", email: "alice@example.com" };
    const token = await signJwt(payload);
    const decoded = await verifyJwt(token);

    expect(decoded.sub).toBe("user-123");
    expect(decoded["email"]).toBe("alice@example.com");
  });

  it("embedded iat and exp claims are numbers", async () => {
    const token = await signJwt({ sub: "u1" }, "5m");
    const decoded = await verifyJwt(token);

    expect(typeof decoded.iat).toBe("number");
    expect(typeof decoded.exp).toBe("number");
  });

  it("exp is roughly 15 minutes (900 s) after iat when using the default expiry", async () => {
    const token = await signJwt({ sub: "u1" });
    const decoded = await verifyJwt(token);

    const delta = decoded.exp! - decoded.iat!;
    // Allow a ±5 s tolerance for execution time
    expect(delta).toBeGreaterThanOrEqual(895);
    expect(delta).toBeLessThanOrEqual(905);
  });

  it("rejects a tampered token", async () => {
    const token = await signJwt({ sub: "user-999" });

    // Replace the entire signature segment with a clearly invalid one.
    // Swapping a single character at the end is unreliable for RS256 because
    // base64url padding can cause two different characters to decode identically.
    const parts = token.split(".");
    // Construct a fake signature of the same length but with all 'A's
    const fakeSignature = "A".repeat(parts[2]!.length);
    const tampered = parts[0] + "." + parts[1] + "." + fakeSignature;

    await expect(verifyJwt(tampered)).rejects.toThrow();
  });

  it("rejects an expired token", async () => {
    // Sign with a 1-second expiry, then wait for it to expire.
    const token = await signJwt({ sub: "u-exp" }, "1s");

    await new Promise((r) => setTimeout(r, 1500));

    await expect(verifyJwt(token)).rejects.toThrow();
  });
});
