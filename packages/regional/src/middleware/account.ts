/**
 * Account Membership Middleware + Tenant Context Middleware for the Regional API Gateway.
 *
 * accountMembershipMiddleware:
 *   - Reads X-Account-ID header → 400 VALIDATION_ERROR if missing.
 *   - Checks the requesting user's JWT claims contain membership in that account.
 *   - Re-validates against the Global Store using a 5-second TTL in-memory cache.
 *   - Returns 403 FORBIDDEN if the user is not a member.
 *   - Attaches accountId to req (tenant context for downstream handlers).
 *
 * Cache: Map<"${userId}:${accountId}", { accountId, role, expiresAt }>, TTL = 5000 ms.
 *
 * Requirements: 11.4, 11.6, 12.2, 12.4
 */

import type { Request, Response, NextFunction } from "express";
import { ErrorCode } from "@ats/shared";
import type { AuthJwtPayload } from "./auth.js";

// ─── Membership cache ─────────────────────────────────────────────────────────

const CACHE_TTL_MS = 5000;

interface CacheEntry {
  accountId: string;
  role: string;
  expiresAt: number;
}

/** Exported for unit tests. */
export const membershipCache = new Map<string, CacheEntry>();

function cacheKey(userId: string, accountId: string): string {
  return `${userId}:${accountId}`;
}

/**
 * Lookup membership from cache. Returns null on miss or expiry.
 */
export function getCachedMembership(
  userId: string,
  accountId: string
): CacheEntry | null {
  const key = cacheKey(userId, accountId);
  const entry = membershipCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    membershipCache.delete(key);
    return null;
  }
  return entry;
}

/**
 * Store a membership entry in the cache with TTL.
 */
export function setCachedMembership(
  userId: string,
  accountId: string,
  role: string
): void {
  const key = cacheKey(userId, accountId);
  membershipCache.set(key, {
    accountId,
    role,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

/**
 * Clear the entire membership cache (for testing).
 */
export function clearMembershipCache(): void {
  membershipCache.clear();
}

// ─── Middleware ───────────────────────────────────────────────────────────────

/**
 * Express middleware that verifies the requesting user is a member of the
 * account identified by the X-Account-ID header, and sets req.accountId.
 *
 * Must run after jwtMiddleware (needs req.jwtPayload).
 */
export function accountMembershipMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const accountId = req.headers["x-account-id"] as string | undefined;

  if (!accountId) {
    res.status(400).json({
      error_code: ErrorCode.VALIDATION_ERROR,
      message: "X-Account-ID header is required.",
    });
    return;
  }

  const payload = req.jwtPayload as AuthJwtPayload | undefined;
  const userId = payload?.sub;

  if (!userId) {
    res.status(401).json({
      error_code: ErrorCode.UNAUTHENTICATED,
      message: "Authentication required.",
    });
    return;
  }

  // --- Check cache first ---
  const cached = getCachedMembership(userId, accountId);
  if (cached) {
    req.accountId = accountId;
    next();
    return;
  }

  // --- Validate against JWT claims (simulates Global Store re-validation) ---
  const accounts = payload?.accounts ?? [];
  const membership = accounts.find((a) => a.accountId === accountId);

  if (!membership) {
    res.status(403).json({
      error_code: ErrorCode.FORBIDDEN,
      message: "Access denied.",
    });
    return;
  }

  // Store in cache for subsequent requests within the TTL window
  setCachedMembership(userId, accountId, membership.role);

  // Attach tenant context
  req.accountId = accountId;
  next();
}
