/**
 * Mandatory account_id tenant filter utility.
 *
 * This is a SECURITY INVARIANT: every Regional Plane query for Account-scoped
 * resources MUST include an `account_id` filter. Queries without an explicit
 * `account_id` are rejected at this layer to prevent cross-tenant data leakage.
 *
 * Requirements: 11.4
 */
/**
 * A query-builder fragment that every tenant-scoped query must carry.
 */
export interface TenantFilter {
    account_id: string;
}
/**
 * Validates that a `TenantFilter` is present and contains a non-empty `account_id`.
 * Throws a FORBIDDEN AtsError if the filter is absent or invalid.
 *
 * @param filter - The tenant filter to validate.
 * @throws {AtsError} FORBIDDEN if filter is missing or account_id is empty.
 */
export declare function assertTenantFilter(filter: TenantFilter | undefined | null): asserts filter is TenantFilter;
/**
 * Wraps a raw query parameters object with the mandatory account_id filter.
 * Call this before executing any Regional Plane DB query.
 *
 * @param params - The original query parameters.
 * @param accountId - The tenant's account ID (from validated request context).
 * @returns A new object with `account_id` guaranteed present.
 * @throws {AtsError} FORBIDDEN if accountId is empty or missing.
 */
export declare function withTenantFilter<T extends object>(params: T, accountId: string): T & TenantFilter;
/**
 * Validates that a retrieved record belongs to the expected account.
 * Throws FORBIDDEN if the record's account_id does not match.
 *
 * This provides a second layer of defence beyond the query filter.
 *
 * @param record - The retrieved record (must have account_id).
 * @param accountId - The expected account ID from the request context.
 * @throws {AtsError} FORBIDDEN on account_id mismatch.
 */
export declare function assertRecordBelongsToAccount(record: {
    account_id: string;
} | {
    accountId: string;
}, accountId: string): void;
/**
 * ORM-level tenant filter middleware factory.
 *
 * Use this to create a middleware function that automatically appends
 * `WHERE account_id = :accountId` to all relevant queries in a request
 * handler context.
 *
 * Usage:
 *   const tenantMiddleware = createTenantFilterMiddleware(() => requestContext.accountId);
 *   // Attach to ORM query hooks
 *
 * @param getAccountId - A function that returns the current request's account ID.
 * @returns A middleware object with a `applyToQuery` method.
 */
export declare function createTenantFilterMiddleware(getAccountId: () => string | undefined): TenantFilterMiddleware;
export declare class TenantFilterMiddleware {
    private readonly getAccountId;
    constructor(getAccountId: () => string | undefined);
    /**
     * Applies the tenant filter to a query parameters object.
     * @param query - The base query parameters.
     * @returns The query with `account_id` appended.
     * @throws {AtsError} FORBIDDEN if no account ID is in context.
     */
    applyToQuery<T extends object>(query: T): T & TenantFilter;
    /**
     * Validates that a record belongs to the current tenant context.
     * @param record - The record to validate.
     * @throws {AtsError} FORBIDDEN on mismatch.
     */
    validateRecord(record: {
        account_id: string;
    } | {
        accountId: string;
    }): void;
}
//# sourceMappingURL=tenant-filter.d.ts.map