// Feature: multi-tenant-ats
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { SUPPORTED_REGIONS } from "../types/common.js";
import { ErrorCode } from "../errors/error-codes.js";
import { makeApiError, AtsError } from "../errors/api-error.js";
import { assertTenantFilter, withTenantFilter } from "../tenant/tenant-filter.js";
// ─── SUPPORTED_REGIONS ────────────────────────────────────────────────────────
describe("SUPPORTED_REGIONS", () => {
    it("contains exactly 5 regions", () => {
        expect(SUPPORTED_REGIONS).toHaveLength(5);
    });
    it("contains the expected region identifiers", () => {
        const expected = [
            "us-east-1",
            "eu-west-1",
            "ap-southeast-1",
            "ap-northeast-1",
            "ap-southeast-2",
        ];
        expect(SUPPORTED_REGIONS).toEqual(expect.arrayContaining(expected));
    });
    // Feature: multi-tenant-ats
    it("property: every region is a non-empty string — Validates: Requirements 1.1", () => {
        fc.assert(fc.property(fc.constantFrom(...SUPPORTED_REGIONS), (region) => {
            expect(typeof region).toBe("string");
            expect(region.length).toBeGreaterThan(0);
        }), { numRuns: 100 });
    });
});
// ─── ErrorCode ────────────────────────────────────────────────────────────────
describe("ErrorCode", () => {
    const EXPECTED_KEYS = [
        "DUPLICATE_EMAIL",
        "ACCOUNT_LOCKED",
        "TOKEN_EXPIRED",
        "TOKEN_REVOKED",
        "UNAUTHENTICATED",
        "FORBIDDEN",
        "INVALID_REGION",
        "DUPLICATE_ACCOUNT_NAME",
        "INVITATION_EXPIRED",
        "INVITATION_ALREADY_USED",
        "DUPLICATE_SKILL_NAME",
        "DEACTIVATED_SKILL",
        "DUPLICATE_CANDIDATE_EMAIL",
        "DUPLICATE_PIPELINE_ENTRY",
        "CROSS_ACCOUNT_REFERENCE",
        "JOB_CLOSED",
        "STATUS_NOT_FOUND",
        "DUPLICATE_STATUS_NAME",
        "LAST_STATUS",
        "VALIDATION_ERROR",
        "REGION_UNAVAILABLE",
    ];
    it("contains all expected error code keys", () => {
        for (const key of EXPECTED_KEYS) {
            expect(ErrorCode).toHaveProperty(key);
        }
    });
    // Feature: multi-tenant-ats
    it("property: every ErrorCode value equals its key — Validates: Requirements 2.1", () => {
        fc.assert(fc.property(fc.constantFrom(...EXPECTED_KEYS), (key) => {
            expect(ErrorCode[key]).toBe(key);
        }), { numRuns: 100 });
    });
});
// ─── makeApiError ─────────────────────────────────────────────────────────────
describe("makeApiError", () => {
    // Feature: multi-tenant-ats
    it("property: returns correct { error_code, message } shape — Validates: Requirements 2.2", () => {
        fc.assert(fc.property(fc.constantFrom(...Object.values(ErrorCode)), fc.string({ minLength: 1, maxLength: 200 }), (code, msg) => {
            const err = makeApiError(code, msg);
            expect(err).toEqual({ error_code: code, message: msg });
            expect(Object.keys(err)).toHaveLength(2);
        }), { numRuns: 100 });
    });
});
// ─── assertTenantFilter ───────────────────────────────────────────────────────
describe("assertTenantFilter", () => {
    it("throws AtsError on null filter", () => {
        expect(() => assertTenantFilter(null)).toThrowError(AtsError);
    });
    it("throws AtsError on undefined filter", () => {
        expect(() => assertTenantFilter(undefined)).toThrowError(AtsError);
    });
    it("throws AtsError on empty account_id", () => {
        expect(() => assertTenantFilter({ account_id: "" })).toThrowError(AtsError);
    });
    it("throws AtsError on whitespace-only account_id", () => {
        expect(() => assertTenantFilter({ account_id: "   " })).toThrowError(AtsError);
    });
    it("does not throw for a valid account_id", () => {
        expect(() => assertTenantFilter({ account_id: "acc_123" })).not.toThrow();
    });
    // Feature: multi-tenant-ats
    it("property: throws on any blank/whitespace-only account_id — Validates: Requirements 11.4", () => {
        fc.assert(fc.property(fc.stringMatching(/^\s*$/), // only whitespace or empty
        (blankId) => {
            expect(() => assertTenantFilter({ account_id: blankId })).toThrowError(AtsError);
        }), { numRuns: 100 });
    });
    // Feature: multi-tenant-ats
    it("property: does not throw for non-empty account_id — Validates: Requirements 11.4", () => {
        fc.assert(fc.property(fc.string({ minLength: 1 }).filter((s) => s.trim().length > 0), (validId) => {
            expect(() => assertTenantFilter({ account_id: validId })).not.toThrow();
        }), { numRuns: 100 });
    });
});
// ─── withTenantFilter ─────────────────────────────────────────────────────────
describe("withTenantFilter", () => {
    it("merges account_id into an empty params object", () => {
        const result = withTenantFilter({}, "acc_abc");
        expect(result).toEqual({ account_id: "acc_abc" });
    });
    it("merges account_id alongside existing params", () => {
        const result = withTenantFilter({ page: 1, limit: 20 }, "acc_xyz");
        expect(result).toEqual({ page: 1, limit: 20, account_id: "acc_xyz" });
    });
    it("throws AtsError when accountId is empty", () => {
        expect(() => withTenantFilter({}, "")).toThrowError(AtsError);
    });
    it("throws AtsError when accountId is whitespace", () => {
        expect(() => withTenantFilter({}, "   ")).toThrowError(AtsError);
    });
    // Feature: multi-tenant-ats
    it("property: result always contains the supplied account_id — Validates: Requirements 11.4", () => {
        fc.assert(fc.property(fc.record({
            offset: fc.nat(),
            limit: fc.nat({ max: 100 }),
        }), fc.string({ minLength: 1 }).filter((s) => s.trim().length > 0), (params, accountId) => {
            const result = withTenantFilter(params, accountId);
            expect(result.account_id).toBe(accountId);
            expect(result.offset).toBe(params.offset);
            expect(result.limit).toBe(params.limit);
        }), { numRuns: 100 });
    });
    // Feature: multi-tenant-ats
    it("property: throws on any blank accountId — Validates: Requirements 11.4", () => {
        fc.assert(fc.property(fc.record({ someField: fc.string() }), fc.stringMatching(/^\s*$/), (params, blankId) => {
            expect(() => withTenantFilter(params, blankId)).toThrowError(AtsError);
        }), { numRuns: 100 });
    });
});
//# sourceMappingURL=smoke.test.js.map