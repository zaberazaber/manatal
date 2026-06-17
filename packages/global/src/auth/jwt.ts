/**
 * JWT utilities for the Global Plane Authentication Service.
 *
 * Key strategy:
 *   - Production: load RSA-2048 key pair from JWT_PRIVATE_KEY / JWT_PUBLIC_KEY
 *     env vars (PEM-encoded).
 *   - Dev / test: generate an in-memory RSA-2048 key pair on first use.
 *
 * All JWTs are signed with RS256 (asymmetric) so Regional Planes can verify
 * tokens using the public key without access to the private key.
 *
 * Requirements: 1.4, 1.7
 */

import { generateKeyPair, createPrivateKey, createPublicKey } from "node:crypto";
import { promisify } from "node:util";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";

const generateKeyPairAsync = promisify(generateKeyPair);

// ─── Key management ───────────────────────────────────────────────────────────

interface KeyPair {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
}

let _keys: KeyPair | null = null;

/**
 * Loads or generates the RSA-2048 key pair used for RS256 JWT signing.
 *
 * Priority:
 *   1. JWT_PRIVATE_KEY + JWT_PUBLIC_KEY env vars (production PEM strings).
 *   2. Freshly generated in-memory keys (dev / test).
 *
 * The result is cached for the lifetime of the process.
 */
async function getKeys(): Promise<KeyPair> {
  if (_keys !== null) {
    return _keys;
  }

  const privateKeyPem = process.env["JWT_PRIVATE_KEY"];
  const publicKeyPem = process.env["JWT_PUBLIC_KEY"];

  if (privateKeyPem && publicKeyPem) {
    // Production path — import PEM-encoded keys.
    const privateKeyNode = createPrivateKey(privateKeyPem);
    const publicKeyNode = createPublicKey(publicKeyPem);

    // Convert Node.js KeyObject → WebCrypto CryptoKey for jose.
    const privateKey = await crypto.subtle.importKey(
      "pkcs8",
      privateKeyNode.export({ type: "pkcs8", format: "der" }),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"]
    );

    const publicKey = await crypto.subtle.importKey(
      "spki",
      publicKeyNode.export({ type: "spki", format: "der" }),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      true,
      ["verify"]
    );

    _keys = { privateKey, publicKey };
    return _keys;
  }

  // Dev / test path — generate ephemeral in-memory RSA-2048 key pair.
  const { privateKey: privNode, publicKey: pubNode } =
    await generateKeyPairAsync("rsa", {
      modulusLength: 2048,
    });

  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    privNode.export({ type: "pkcs8", format: "der" }),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const publicKey = await crypto.subtle.importKey(
    "spki",
    pubNode.export({ type: "spki", format: "der" }),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    true,
    ["verify"]
  );

  _keys = { privateKey, publicKey };
  return _keys;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Signs a JWT with RS256 using the Global Plane private key.
 *
 * @param payload   - Custom claims to embed (e.g. `{ sub, email, accounts }`).
 * @param expiresIn - Expiry expressed as a relative time string (default: "15m").
 * @returns         - Signed compact JWT string.
 */
export async function signJwt(
  payload: Record<string, unknown>,
  expiresIn = "15m"
): Promise<string> {
  const { privateKey } = await getKeys();

  return new SignJWT(payload)
    .setProtectedHeader({ alg: "RS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(privateKey);
}

/**
 * Verifies an RS256 JWT and returns the decoded payload.
 *
 * Throws if the token is missing, malformed, has an invalid signature,
 * or has expired.
 */
export async function verifyJwt(token: string): Promise<JWTPayload> {
  const { publicKey } = await getKeys();
  const { payload } = await jwtVerify(token, publicKey, {
    algorithms: ["RS256"],
  });
  return payload;
}

/**
 * Returns the RSA public key (WebCrypto CryptoKey) used to verify JWTs.
 * Regional Plane middleware uses this to validate Bearer tokens.
 */
export async function getPublicKey(): Promise<CryptoKey> {
  const { publicKey } = await getKeys();
  return publicKey;
}

/**
 * Resets the cached key pair.
 * Intended for use in tests only — do NOT call in production code.
 */
export function _resetKeysForTesting(): void {
  _keys = null;
}
