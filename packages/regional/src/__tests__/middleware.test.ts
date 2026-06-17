/**
 * Unit tests for Regional API Gateway middleware.
 *
 * Covers (no database connection required):
 *   - parsePaginationParams: limit capped at 100, defaults, negative values → 1
 *   - Membership cache: hit / miss / expiry logic
 *   - jwtMiddleware: missing token → 401, invalid token → 401, valid token → passes
 *   - accountMembershipMiddleware: missing header → 400, not a member → 403,
 *     valid member → 200 + req.accountId set
 *
 * Requirements: 11.4, 11.5, 11.6, 12.2, 12.4, 12.5, 12.6
 */

import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
} from "vitest";
import express, { type Request, type Response } from "express";
import { generateKeyPair } from "node:crypto";
import { promisify } from "node:util";
import { SignJWT, importPKCS8, importSPKI, type KeyLike } from "jose";

import {
  parsePaginationParams,
  paginatedResponse,
} from "../middleware/pagination.js";
import {
  getCachedMembership,
  setCachedMembership,
  clearMembershipCache,
  membershipCache,
} from "../middleware/account.js";
import {
  jwtMiddleware,
  setPublicKeyForTesting,
} from "../middleware/auth.js";
import { accountMembershipMiddleware } from "../middleware/account.js";
import { ErrorCode } from "@ats/shared";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const generateKeyPairAsync = promisify(generateKeyPair);

interface TestKeys {
  privateKey: KeyLike;
  publicKey: KeyLike;
  sign: (payload: Record<string, unknown>, expiresIn?: string) => Promise<string>;
}

async function makeTestKeys(): Promise<TestKeys> {
  const { privateKey: privNode, publicKey: pubNode } = await generateKeyPairAsync("rsa", {
    modulusLength: 2048,
  });

  const privDer = privNode.export({ type: "pkcs8", format: "der" }) as Buffer;
  const pubDer = pubNode.export({ type: "spki", format: "der" }) as Buffer;

  // Convert to PEM so importPKCS8 / importSPKI can handle them
  const privatePem =
    "-----BEGIN PRIVATE KEY-----\n" +
    privDer.toString("base64").match(/.{1,64}/g)!.join("\n") +
    "\n-----END PRIVATE KEY-----";
  const publicPem =
    "-----BEGIN PUBLIC KEY-----\n" +
    pubDer.toString("base64").match(/.{1,64}/g)!.join("\n") +
    "\n-----END PUBLIC KEY-----";

  const privateKey = await importPKCS8(privatePem, "RS256");
  const publicKey = await importSPKI(publicPem, "RS256");

  const sign = async (
    payload: Record<string, unknown>,
    expiresIn = "15m"
  ): Promise<string> => {
    return new SignJWT(payload)
      .setProtectedHeader({ alg: "RS256" })
      .setIssuedAt()
      .setExpirationTime(expiresIn)
      .sign(privateKey);
  };

  return { privateKey, publicKey, sign };
}

/**
 * Build a minimal Express app that applies jwtMiddleware then accountMembershipMiddleware
 * and echoes back accountId + jwtPayload sub on success.
 */
function buildFullApp(publicKey: KeyLike) {
  setPublicKeyForTesting(publicKey);
  const app = express();
  app.use(express.json());
  app.use(jwtMiddleware);
  app.use(accountMembershipMiddleware);
  app.get("/test", (req: Request, res: Response) => {
    res.json({
      ok: true,
      accountId: req.accountId,
      sub: req.jwtPayload?.sub ?? null,
    });
  });
  return app;
}

// helper: turn an Express app into a supertest-like fetch
async function appRequest(
  app: ReturnType<typeof express>,
  path: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
  const { createServer } = await import("node:http");
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as { port: number };
  const url = `http://127.0.0.1:${addr.port}${path}`;
  const res = await fetch(url, { headers });
  const body = (await res.json()) as Record<string, unknown>;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return { status: res.status, body };
}

// ─── parsePaginationParams ────────────────────────────────────────────────────

describe("parsePaginationParams", () => {
  function mockReq(query: Record<string, string> = {}): Request {
    return { query } as unknown as Request;
  }

  it("defaults limit to 20 when absent", () => {
    const { limit } = parsePaginationParams(mockReq());
    expect(limit).toBe(20);
  });

  it("returns the requested limit when within bounds", () => {
    const { limit } = parsePaginationParams(mockReq({ limit: "50" }));
    expect(limit).toBe(50);
  });

  it("caps limit at 100 when requesting 999", () => {
    const { limit } = parsePaginationParams(mockReq({ limit: "999" }));
    expect(limit).toBe(100);
  });

  it("caps limit at exactly 100 when requesting 100", () => {
    const { limit } = parsePaginationParams(mockReq({ limit: "100" }));
    expect(limit).toBe(100);
  });

  it("returns 1 for negative limit", () => {
    const { limit } = parsePaginationParams(mockReq({ limit: "-5" }));
    expect(limit).toBe(1);
  });

  it("returns 1 for non-numeric limit (NaN path)", () => {
    const { limit } = parsePaginationParams(mockReq({ limit: "abc" }));
    expect(limit).toBe(1);
  });

  it("returns default limit for zero limit", () => {
    // 0 is treated as 'falsy' → falls back to default
    const { limit } = parsePaginationParams(mockReq({ limit: "0" }));
    expect(limit).toBe(20);
  });

  it("defaults page to 1 when absent", () => {
    const { page } = parsePaginationParams(mockReq());
    expect(page).toBe(1);
  });

  it("returns requested page", () => {
    const { page } = parsePaginationParams(mockReq({ page: "3" }));
    expect(page).toBe(3);
  });

  it("falls back to page 1 for negative page", () => {
    const { page } = parsePaginationParams(mockReq({ page: "-1" }));
    expect(page).toBe(1);
  });
});

// ─── paginatedResponse ────────────────────────────────────────────────────────

describe("paginatedResponse", () => {
  it("wraps items with total_count and next_cursor", () => {
    const result = paginatedResponse([1, 2, 3], 10, "cursor-xyz");
    expect(result).toEqual({ items: [1, 2, 3], total_count: 10, next_cursor: "cursor-xyz" });
  });

  it("passes null next_cursor through", () => {
    const result = paginatedResponse(["a", "b"], 2, null);
    expect(result).toEqual({ items: ["a", "b"], total_count: 2, next_cursor: null });
  });

  it("handles empty items array", () => {
    const result = paginatedResponse([], 0, null);
    expect(result).toEqual({ items: [], total_count: 0, next_cursor: null });
  });
});

// ─── Membership cache ─────────────────────────────────────────────────────────

describe("membershipCache", () => {
  beforeEach(() => {
    clearMembershipCache();
  });

  it("returns null on cache miss", () => {
    const entry = getCachedMembership("user-1", "account-1");
    expect(entry).toBeNull();
  });

  it("returns the cached entry on a hit", () => {
    setCachedMembership("user-1", "account-1", "admin");
    const entry = getCachedMembership("user-1", "account-1");
    expect(entry).not.toBeNull();
    expect(entry?.accountId).toBe("account-1");
    expect(entry?.role).toBe("admin");
  });

  it("returns null for a different user/account pair", () => {
    setCachedMembership("user-1", "account-1", "admin");
    expect(getCachedMembership("user-2", "account-1")).toBeNull();
    expect(getCachedMembership("user-1", "account-2")).toBeNull();
  });

  it("returns null after TTL expiry", async () => {
    setCachedMembership("user-1", "account-1", "member");

    // Manually expire the entry by backdating its expiresAt
    const key = "user-1:account-1";
    const entry = membershipCache.get(key)!;
    membershipCache.set(key, { ...entry, expiresAt: Date.now() - 1 });

    const result = getCachedMembership("user-1", "account-1");
    expect(result).toBeNull();
    // Entry should be cleaned up
    expect(membershipCache.has(key)).toBe(false);
  });

  it("clears all entries", () => {
    setCachedMembership("u1", "a1", "admin");
    setCachedMembership("u2", "a2", "member");
    clearMembershipCache();
    expect(membershipCache.size).toBe(0);
  });
});

// ─── jwtMiddleware ────────────────────────────────────────────────────────────

describe("jwtMiddleware", () => {
  let keys: TestKeys;

  beforeEach(async () => {
    keys = await makeTestKeys();
    setPublicKeyForTesting(keys.publicKey);
    clearMembershipCache();
  });

  afterEach(() => {
    setPublicKeyForTesting(null);
  });

  function buildJwtApp() {
    const app = express();
    app.use(jwtMiddleware);
    app.get("/test", (req: Request, res: Response) => {
      res.json({ ok: true, sub: req.jwtPayload?.sub ?? null });
    });
    return app;
  }

  it("returns 401 when Authorization header is missing", async () => {
    const app = buildJwtApp();
    const { status, body } = await appRequest(app, "/test");
    expect(status).toBe(401);
    expect(body["error_code"]).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it("returns 401 when header has no Bearer prefix", async () => {
    const app = buildJwtApp();
    const { status, body } = await appRequest(app, "/test", {
      Authorization: "Basic sometoken",
    });
    expect(status).toBe(401);
    expect(body["error_code"]).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it("returns 401 for a malformed/invalid token", async () => {
    const app = buildJwtApp();
    const { status, body } = await appRequest(app, "/test", {
      Authorization: "Bearer not.a.valid.jwt",
    });
    expect(status).toBe(401);
    expect(body["error_code"]).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it("returns 401 for an expired token", async () => {
    const token = await keys.sign(
      { sub: "user-1", email: "u@example.com", accounts: [] },
      "-1s"
    );
    const app = buildJwtApp();
    const { status, body } = await appRequest(app, "/test", {
      Authorization: `Bearer ${token}`,
    });
    expect(status).toBe(401);
    expect(body["error_code"]).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it("passes through and sets jwtPayload for a valid token", async () => {
    const token = await keys.sign(
      { sub: "user-abc", email: "u@example.com", accounts: [] },
      "15m"
    );
    const app = buildJwtApp();
    const { status, body } = await appRequest(app, "/test", {
      Authorization: `Bearer ${token}`,
    });
    expect(status).toBe(200);
    expect(body["ok"]).toBe(true);
    expect(body["sub"]).toBe("user-abc");
  });
});

// ─── accountMembershipMiddleware ──────────────────────────────────────────────

describe("accountMembershipMiddleware", () => {
  let keys: TestKeys;
  const ACCOUNT_ID = "acct-00000000-0000-0000-0000-000000000001";

  beforeEach(async () => {
    keys = await makeTestKeys();
    clearMembershipCache();
  });

  afterEach(() => {
    setPublicKeyForTesting(null);
  });

  it("returns 400 VALIDATION_ERROR when X-Account-ID header is missing", async () => {
    const token = await keys.sign({
      sub: "user-1",
      email: "u@example.com",
      accounts: [{ accountId: ACCOUNT_ID, region: "us-east-1", role: "admin" }],
    });
    const app = buildFullApp(keys.publicKey);
    const { status, body } = await appRequest(app, "/test", {
      Authorization: `Bearer ${token}`,
    });
    expect(status).toBe(400);
    expect(body["error_code"]).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it("returns 403 FORBIDDEN when user is not a member of the account", async () => {
    const token = await keys.sign({
      sub: "user-1",
      email: "u@example.com",
      accounts: [
        { accountId: "other-account", region: "us-east-1", role: "admin" },
      ],
    });
    const app = buildFullApp(keys.publicKey);
    const { status, body } = await appRequest(app, "/test", {
      Authorization: `Bearer ${token}`,
      "X-Account-ID": ACCOUNT_ID,
    });
    expect(status).toBe(403);
    expect(body["error_code"]).toBe(ErrorCode.FORBIDDEN);
  });

  it("allows access and sets req.accountId when user is a member", async () => {
    const token = await keys.sign({
      sub: "user-1",
      email: "u@example.com",
      accounts: [{ accountId: ACCOUNT_ID, region: "us-east-1", role: "admin" }],
    });
    const app = buildFullApp(keys.publicKey);
    const { status, body } = await appRequest(app, "/test", {
      Authorization: `Bearer ${token}`,
      "X-Account-ID": ACCOUNT_ID,
    });
    expect(status).toBe(200);
    expect(body["ok"]).toBe(true);
    expect(body["accountId"]).toBe(ACCOUNT_ID);
  });

  it("uses cached membership on second request", async () => {
    // Pre-populate cache
    setCachedMembership("user-1", ACCOUNT_ID, "admin");

    const token = await keys.sign({
      sub: "user-1",
      email: "u@example.com",
      accounts: [], // empty — would normally fail, but cache should hit first
    });
    const app = buildFullApp(keys.publicKey);
    const { status, body } = await appRequest(app, "/test", {
      Authorization: `Bearer ${token}`,
      "X-Account-ID": ACCOUNT_ID,
    });
    expect(status).toBe(200);
    expect(body["accountId"]).toBe(ACCOUNT_ID);
  });
});
