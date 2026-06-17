/**
 * JWT Authentication Middleware for the Regional API Gateway.
 *
 * Validates RS256 Bearer tokens on every incoming request.
 * Extracts and attaches the JWT payload ({ sub: userId, email, accounts }) to `req`.
 *
 * Uses `jose` jwtVerify with RS256.
 * - Production: reads public key PEM from JWT_PUBLIC_KEY env var.
 * - Testing: accepts an override key via setPublicKeyForTesting().
 *
 * On failure returns 401 UNAUTHENTICATED.
 *
 * Requirements: 11.5, 12.5
 */

import type { Request, Response, NextFunction } from "express";
import { jwtVerify, importSPKI, type JWTPayload, type KeyLike } from "jose";
import { ErrorCode } from "@ats/shared";

// ─── JWT Payload shape ────────────────────────────────────────────────────────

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

// ─── Augment Express Request ──────────────────────────────────────────────────

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      jwtPayload?: AuthJwtPayload;
      accountId?: string;
    }
  }
}

// ─── Key management ───────────────────────────────────────────────────────────

let _testPublicKey: KeyLike | null = null;
let _cachedPublicKey: KeyLike | null = null;

/**
 * Override the public key used for JWT verification. For tests only.
 */
export function setPublicKeyForTesting(key: KeyLike | CryptoKey | null): void {
  _testPublicKey = key as KeyLike | null;
  _cachedPublicKey = null; // clear production cache
}

/**
 * Resolves the RS256 public key for JWT verification.
 * Priority: test override → JWT_PUBLIC_KEY env var → error.
 */
async function getVerificationKey(): Promise<KeyLike> {
  if (_testPublicKey !== null) {
    return _testPublicKey;
  }

  if (_cachedPublicKey !== null) {
    return _cachedPublicKey;
  }

  const pemKey = process.env["JWT_PUBLIC_KEY"] ?? process.env["TEST_JWT_PUBLIC_KEY"];
  if (!pemKey) {
    throw new Error(
      "JWT_PUBLIC_KEY environment variable is not set. " +
        "Set it to the RS256 public key PEM or call setPublicKeyForTesting() in tests."
    );
  }

  const key = await importSPKI(pemKey, "RS256");
  _cachedPublicKey = key;
  return key;
}

// ─── Middleware ───────────────────────────────────────────────────────────────

/**
 * Express middleware that enforces JWT authentication on every request.
 * Attaches the decoded payload to `req.jwtPayload`.
 */
export async function jwtMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers["authorization"];

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({
      error_code: ErrorCode.UNAUTHENTICATED,
      message: "Authentication required.",
    });
    return;
  }

  const token = authHeader.slice(7); // Remove "Bearer " prefix

  try {
    const publicKey = await getVerificationKey();
    const { payload } = await jwtVerify(token, publicKey, {
      algorithms: ["RS256"],
    });

    req.jwtPayload = payload as AuthJwtPayload;
    next();
  } catch {
    res.status(401).json({
      error_code: ErrorCode.UNAUTHENTICATED,
      message: "Authentication required.",
    });
  }
}
