/**
 * JWT Authentication Middleware for the Global Plane.
 *
 * Runs on all routes EXCEPT the public auth paths:
 *   POST /v1/auth/register
 *   POST /v1/auth/login
 *   POST /v1/auth/refresh
 *
 * Extracts the Authorization: Bearer <token> header, verifies it with
 * verifyJwt() (RS256), and stores the decoded payload in Hono context
 * via c.set('jwtPayload', payload).
 *
 * On failure returns 401 UNAUTHENTICATED.
 *
 * Requirements: 12.5
 */

import type { Context, Next } from "hono";
import type { JWTPayload } from "jose";
import { verifyJwt } from "../auth/jwt.js";
import { ErrorCode } from "@ats/shared";

// ─── Public routes that bypass JWT verification ───────────────────────────────

const PUBLIC_PATHS = new Set([
  "POST /v1/auth/register",
  "POST /v1/auth/login",
  "POST /v1/auth/refresh",
]);

// ─── JWT payload shape (as issued by login.ts) ────────────────────────────────

export interface AccountClaim {
  accountId: string;
  region: string;
  role: string;
}

export interface AuthJwtPayload extends JWTPayload {
  sub: string;
  email: string;
  accounts: AccountClaim[];
}

// ─── Middleware ───────────────────────────────────────────────────────────────

/**
 * Hono middleware that enforces JWT authentication on all non-public routes.
 */
export async function authMiddleware(c: Context, next: Next): Promise<Response | void> {
  const routeKey = `${c.req.method} ${c.req.path}`;

  // Skip auth for public paths
  if (PUBLIC_PATHS.has(routeKey)) {
    return next();
  }

  // Extract Bearer token
  const authHeader = c.req.header("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return c.json(
      {
        error_code: ErrorCode.UNAUTHENTICATED,
        message: "Authentication required.",
      },
      401
    );
  }

  const token = authHeader.slice(7); // Remove "Bearer " prefix

  try {
    const payload = await verifyJwt(token);
    // Store payload for downstream handlers
    c.set("jwtPayload", payload as AuthJwtPayload);
    return next();
  } catch {
    return c.json(
      {
        error_code: ErrorCode.UNAUTHENTICATED,
        message: "Authentication required.",
      },
      401
    );
  }
}
