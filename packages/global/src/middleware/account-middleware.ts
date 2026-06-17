/**
 * Account Membership Middleware and Region Routing Proxy.
 *
 * Intended for account-scoped routes that need to be proxied to the
 * appropriate Regional API Gateway.
 *
 * checkAccountMembership:
 *   - Reads X-Account-ID header
 *   - Verifies the requesting user is a member of the account
 *   - Stores accountId and userRole in Hono context
 *
 * proxyToRegion:
 *   - Looks up the account's region from the accounts table
 *   - Resolves the target regional gateway URL from env vars
 *   - Proxies the request forward, forwarding headers and body
 *   - Returns 503 REGION_UNAVAILABLE if the regional gateway is unreachable
 *
 * Requirements: 2.6, 4.2, 4.5, 4.6, 11.1, 11.2, 11.3
 */

import type { Context, Next } from "hono";
import { eq, and } from "drizzle-orm";
import { db } from "../db/client.js";
import { accounts, accountMembers } from "../db/schema.js";
import { ErrorCode } from "@ats/shared";
import type { AuthJwtPayload } from "./auth-middleware.js";

// ─── Regional gateway env var map ────────────────────────────────────────────

const REGION_ENV_MAP: Record<string, string> = {
  "us-east-1": "REGIONAL_GW_US_EAST_1",
  "eu-west-1": "REGIONAL_GW_EU_WEST_1",
  "ap-southeast-1": "REGIONAL_GW_AP_SOUTHEAST_1",
  "ap-northeast-1": "REGIONAL_GW_AP_NORTHEAST_1",
  "ap-southeast-2": "REGIONAL_GW_AP_SOUTHEAST_2",
};

// ─── Helper: resolve regional gateway base URL ────────────────────────────────

export function getRegionalGatewayUrl(region: string): string | null {
  const envKey = REGION_ENV_MAP[region];
  if (!envKey) return null;
  return process.env[envKey] ?? null;
}

// ─── Membership check middleware ──────────────────────────────────────────────

/**
 * Verifies the requesting user is a member of the account identified by
 * the X-Account-ID header. Stores accountId and userRole in context.
 */
export async function checkAccountMembership(
  c: Context,
  next: Next
): Promise<Response | void> {
  const accountId = c.req.header("X-Account-ID");

  if (!accountId) {
    return c.json(
      {
        error_code: ErrorCode.FORBIDDEN,
        message: "Account context required.",
      },
      403
    );
  }

  const jwtPayload = c.get("jwtPayload") as AuthJwtPayload | undefined;
  const userId = jwtPayload?.sub;

  if (!userId) {
    return c.json(
      {
        error_code: ErrorCode.FORBIDDEN,
        message: "Account context required.",
      },
      403
    );
  }

  // Look up membership in the Global Store
  const memberRows = await db
    .select({
      role: accountMembers.role,
    })
    .from(accountMembers)
    .where(
      and(
        eq(accountMembers.accountId, accountId),
        eq(accountMembers.userId, userId)
      )
    )
    .limit(1);

  const member = memberRows[0] ?? null;

  if (!member) {
    return c.json(
      {
        error_code: ErrorCode.FORBIDDEN,
        message: "Access denied.",
      },
      403
    );
  }

  c.set("accountId", accountId);
  c.set("userRole", member.role);

  return next();
}

// ─── Region proxy middleware ──────────────────────────────────────────────────

/**
 * Looks up the account's region and proxies the full request to the
 * appropriate Regional API Gateway.
 *
 * Requires checkAccountMembership to have run first (needs accountId in context).
 */
export async function proxyToRegion(
  c: Context,
  next: Next
): Promise<Response | void> {
  const accountId = c.get("accountId") as string | undefined;

  if (!accountId) {
    // Fallback — should not happen if middleware is composed correctly
    return next();
  }

  // Fetch the account's region
  const accountRows = await db
    .select({ region: accounts.region })
    .from(accounts)
    .where(eq(accounts.id, accountId))
    .limit(1);

  const account = accountRows[0] ?? null;

  if (!account) {
    return c.json(
      {
        error_code: ErrorCode.FORBIDDEN,
        message: "Access denied.",
      },
      403
    );
  }

  const region = account.region;
  const gatewayBaseUrl = getRegionalGatewayUrl(region);

  if (!gatewayBaseUrl) {
    return c.json(
      {
        error_code: ErrorCode.REGION_UNAVAILABLE,
        message: `The regional plane for '${region}' is currently unavailable.`,
      },
      503
    );
  }

  // Build target URL: preserve path + query string
  const url = c.req.url;
  const parsedUrl = new URL(url);
  const targetUrl = `${gatewayBaseUrl.replace(/\/$/, "")}${parsedUrl.pathname}${parsedUrl.search}`;

  // Forward the original request body
  const originalRequest = c.req.raw;
  const method = originalRequest.method;

  // Build forwarded headers — include all original headers
  const forwardedHeaders = new Headers(originalRequest.headers);

  // Inject account context headers so the regional gateway doesn't need
  // to re-verify membership
  forwardedHeaders.set("X-Account-ID", accountId);
  forwardedHeaders.set("X-User-Role", c.get("userRole") as string);

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers: forwardedHeaders,
      body: method !== "GET" && method !== "HEAD" ? originalRequest.body : undefined,
      // @ts-ignore — duplex is required for streaming body in Node 18+
      duplex: "half",
    });

    if (!upstream.ok) {
      // Pass non-2xx responses from regional gateway back to client
      const body = await upstream.text();
      return new Response(body, {
        status: upstream.status,
        headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json" },
      });
    }

    // Stream the response back
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json" },
    });
  } catch {
    return c.json(
      {
        error_code: ErrorCode.REGION_UNAVAILABLE,
        message: `The regional plane for '${region}' is currently unavailable.`,
      },
      503
    );
  }
}
