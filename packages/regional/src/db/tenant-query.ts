/**
 * Tenant-scoped query helpers for the Regional Store.
 *
 * This module wraps Drizzle ORM query operations to enforce the mandatory
 * `account_id` filter on every query for Account-scoped resources.
 * This is a SECURITY INVARIANT — Requirement 11.4.
 *
 * Usage:
 *   import { tenantCondition, withTenantCondition, assertTenantRecord } from "./tenant-query.js";
 *   import { jobs } from "./schema.js";
 *   import { db } from "./client.js";
 *
 *   // List jobs for an account (account_id automatically applied)
 *   const rows = await db
 *     .select()
 *     .from(jobs)
 *     .where(tenantCondition(jobs, accountId));
 */

import { eq, and, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { assertTenantFilter, AtsError, ErrorCode } from "@ats/shared";
import type { TenantFilter } from "@ats/shared";

/**
 * Returns a Drizzle `eq` condition that enforces the `account_id` tenant filter.
 *
 * @param table - Any Regional Store table that has an `accountId` column.
 * @param accountId - The tenant account ID from the validated request context.
 * @returns A SQL `eq` condition for use in `.where()` clauses.
 * @throws {AtsError} FORBIDDEN if accountId is empty or missing.
 */
export function tenantCondition(
  table: { accountId: PgColumn },
  accountId: string
): SQL {
  const filter: TenantFilter = { account_id: accountId };
  assertTenantFilter(filter);
  return eq(table.accountId, accountId);
}

/**
 * Combines the tenant filter condition with any additional WHERE conditions.
 *
 * @param table - Regional table with `accountId` column.
 * @param accountId - Validated tenant account ID.
 * @param extraCondition - Additional SQL condition (optional).
 * @returns Combined SQL condition with tenant filter always included.
 */
export function withTenantCondition(
  table: { accountId: PgColumn },
  accountId: string,
  extraCondition?: SQL
): SQL {
  const tenantCond = tenantCondition(table, accountId);
  if (extraCondition) {
    return and(tenantCond, extraCondition)!;
  }
  return tenantCond;
}

/**
 * Validates that a retrieved record's `accountId` matches the expected tenant.
 * Provides a second layer of defence after the query-level filter.
 *
 * @param record - Record retrieved from the Regional Store.
 * @param accountId - Expected account ID from the request context.
 * @throws {AtsError} FORBIDDEN if the record belongs to a different tenant.
 */
export function assertTenantRecord(
  record: { accountId: string },
  accountId: string
): void {
  if (record.accountId !== accountId) {
    throw new AtsError(
      ErrorCode.FORBIDDEN,
      "The requested resource does not belong to the active account.",
      403
    );
  }
}
