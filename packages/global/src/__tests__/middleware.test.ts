/**
 * Unit tests for Global Plane middleware.
 *
 * Covers (no database connection required):
 *   - authMiddleware: missing token → 401, invalid token → 401, valid token → passes through
 *   - authMiddleware: public auth routes bypass JWT check
 *   - globalErrorHandler: AtsError → correct status + body, unknown error → 500
 *   - notFoundHandler: unregistered route → 404 NOT_FOUND
 *   - parsePaginationParams: limit defaults, limit capped at 100, cursor passthrough
 *
 * Requirements: 12.2, 12.4, 12.5, 12.6
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import { authMiddleware, type AuthJwtPayload } from "../middleware/auth-middleware.js";
import {
  parsePaginationParams,
  paginatedResponse,
  globalErrorHandler,
  notFoundHandler,
} from "../middleware/pagination.js";
import { AtsError, Errors, ErrorCode } from "@ats/shared";
import { signJwt, _resetKeysForTesting } from "../auth/jwt.js";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Build a minimal Hono app with the authMiddleware and a protected route
 * that echoes back whether it received the jwtPayload in context.
 */
function buildApp() {
  type Variables = { jwtPayload: AuthJwtPayload };
  const app = new Hono<{ Variables: Variables }>();

  app.use("*", authMiddleware);

  // Protected sentinel route
  app.get("/v1/protected", (c) => {
    const payload = c.get("jwtPayload");
    return c.json({ ok: true, sub: payload?.sub ?? null });
  });

  // Public auth routes
  app.post("/v1/auth/register", (c) => c.json({ ok: true, route: "register" }));
  app.post("/v1/auth/login", (c) => c.json({ ok: true, route: "login" }));
  app.post("/v1/auth/refresh", (c) => c.json({ ok: true, route: "refresh" }));

  app.onError(globalErrorHandler);
  app.notFound(notFoundHandler);

  return app;
}

// ─── authMiddleware ───────────────────────────────────────────────────────────

describe("authMiddleware", () => {
  beforeEach(() => {
    _resetKeysForTesting();
  });

  it("returns 401 when Authorization header is missing", async () => {
    const app = buildApp();
    const res = await app.request("/v1/protected", { method: "GET" });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error_code).toBe(ErrorCode.UNAUTHENTICATED);
    expect(body.message).toBe("Authentication required.");
  });

  it("returns 401 when Authorization header has no Bearer prefix", async () => {
    const app = buildApp();
    const res = await app.request("/v1/protected", {
      method: "GET",
      headers: { Authorization: "Basic sometoken" },
    });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error_code).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it("returns 401 when token is malformed / invalid", async () => {
    const app = buildApp();
    const res = await app.request("/v1/protected", {
      method: "GET",
      headers: { Authorization: "Bearer not.a.valid.jwt" },
    });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error_code).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it("returns 401 for an expired token", async () => {
    // Sign a token that expired 1 second ago
    const token = await signJwt(
      { sub: "user-1", email: "user@example.com", accounts: [] },
      "-1s"
    );
    const app = buildApp();
    const res = await app.request("/v1/protected", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error_code).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it("passes through and sets jwtPayload for a valid token", async () => {
    const token = await signJwt(
      { sub: "user-abc", email: "user@example.com", accounts: [] },
      "15m"
    );
    const app = buildApp();
    const res = await app.request("/v1/protected", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.sub).toBe("user-abc");
  });

  // ── Public routes bypass ───────────────────────────────────────────────────

  it("bypasses auth for POST /v1/auth/register", async () => {
    const app = buildApp();
    const res = await app.request("/v1/auth/register", { method: "POST" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.route).toBe("register");
  });

  it("bypasses auth for POST /v1/auth/login", async () => {
    const app = buildApp();
    const res = await app.request("/v1/auth/login", { method: "POST" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.route).toBe("login");
  });

  it("bypasses auth for POST /v1/auth/refresh", async () => {
    const app = buildApp();
    const res = await app.request("/v1/auth/refresh", { method: "POST" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.route).toBe("refresh");
  });

  it("does NOT bypass auth for GET /v1/auth/register (different method)", async () => {
    const app = buildApp();
    const res = await app.request("/v1/auth/register", { method: "GET" });
    // No token — should be 401 (route doesn't exist so it hits notFound after auth)
    expect(res.status).toBe(401);
  });
});

// ─── globalErrorHandler ───────────────────────────────────────────────────────

describe("globalErrorHandler", () => {
  function buildErrorApp() {
    const app = new Hono();

    app.get("/throw-ats-error", () => {
      throw Errors.forbidden("You shall not pass.");
    });

    app.get("/throw-unknown-error", () => {
      throw new Error("Something blew up.");
    });

    app.onError(globalErrorHandler);
    app.notFound(notFoundHandler);

    return app;
  }

  it("returns the AtsError httpStatus and apiError body", async () => {
    const app = buildErrorApp();
    const res = await app.request("/throw-ats-error");
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error_code).toBe(ErrorCode.FORBIDDEN);
    expect(body.message).toBe("You shall not pass.");
  });

  it("returns 500 VALIDATION_ERROR for unknown errors", async () => {
    const app = buildErrorApp();
    const res = await app.request("/throw-unknown-error");
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error_code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(body.message).toBe("An unexpected error occurred.");
  });
});

// ─── notFoundHandler ─────────────────────────────────────────────────────────

describe("notFoundHandler", () => {
  it("returns 404 NOT_FOUND for an unregistered route", async () => {
    const app = new Hono();
    app.notFound(notFoundHandler);

    const res = await app.request("/this/does/not/exist");
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error_code).toBe(ErrorCode.NOT_FOUND);
    expect(body.message).toBe("The requested resource was not found.");
  });
});

// ─── parsePaginationParams ────────────────────────────────────────────────────

describe("parsePaginationParams", () => {
  function buildPaginationApp() {
    const app = new Hono();
    app.get("/paginate", (c) => {
      const result = parsePaginationParams(c);
      return c.json(result);
    });
    return app;
  }

  it("defaults limit to 20 when query param is absent", async () => {
    const app = buildPaginationApp();
    const res = await app.request("/paginate");
    const body = await res.json();
    expect(body.limit).toBe(20);
    expect(body.cursor).toBeNull();
  });

  it("returns the requested limit when within bounds", async () => {
    const app = buildPaginationApp();
    const res = await app.request("/paginate?limit=50");
    const body = await res.json();
    expect(body.limit).toBe(50);
  });

  it("caps limit at 100 when the requested value exceeds max", async () => {
    const app = buildPaginationApp();
    const res = await app.request("/paginate?limit=999");
    const body = await res.json();
    expect(body.limit).toBe(100);
  });

  it("caps limit at exactly 100 when requesting 100", async () => {
    const app = buildPaginationApp();
    const res = await app.request("/paginate?limit=100");
    const body = await res.json();
    expect(body.limit).toBe(100);
  });

  it("falls back to default for non-numeric limit", async () => {
    const app = buildPaginationApp();
    const res = await app.request("/paginate?limit=abc");
    const body = await res.json();
    expect(body.limit).toBe(20);
  });

  it("falls back to default for zero limit", async () => {
    const app = buildPaginationApp();
    const res = await app.request("/paginate?limit=0");
    const body = await res.json();
    expect(body.limit).toBe(20);
  });

  it("falls back to default for negative limit", async () => {
    const app = buildPaginationApp();
    const res = await app.request("/paginate?limit=-5");
    const body = await res.json();
    expect(body.limit).toBe(20);
  });

  it("passes through cursor as a string", async () => {
    const app = buildPaginationApp();
    const res = await app.request("/paginate?cursor=abc123");
    const body = await res.json();
    expect(body.cursor).toBe("abc123");
  });

  it("returns null cursor when cursor param is absent", async () => {
    const app = buildPaginationApp();
    const res = await app.request("/paginate");
    const body = await res.json();
    expect(body.cursor).toBeNull();
  });
});

// ─── paginatedResponse ────────────────────────────────────────────────────────

describe("paginatedResponse", () => {
  it("wraps items with total_count and next_cursor", () => {
    const result = paginatedResponse([1, 2, 3], 10, "cursor-xyz");
    expect(result).toEqual({
      items: [1, 2, 3],
      total_count: 10,
      next_cursor: "cursor-xyz",
    });
  });

  it("passes null next_cursor through", () => {
    const result = paginatedResponse(["a", "b"], 2, null);
    expect(result).toEqual({
      items: ["a", "b"],
      total_count: 2,
      next_cursor: null,
    });
  });

  it("handles empty items array", () => {
    const result = paginatedResponse([], 0, null);
    expect(result).toEqual({ items: [], total_count: 0, next_cursor: null });
  });
});
