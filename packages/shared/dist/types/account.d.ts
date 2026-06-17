import type { Region, AccountRole } from "./common.js";
/**
 * Tenant workspace. Each Account belongs to exactly one Region.
 */
export interface Account {
    id: string;
    name: string;
    region: Region;
    createdAt: Date;
    updatedAt: Date;
}
/**
 * Association between a User and an Account with a specific role.
 */
export interface AccountMember {
    id: string;
    accountId: string;
    userId: string;
    role: AccountRole;
    joinedAt: Date;
}
/**
 * Summary of an Account in the login response / JWT claims.
 */
export interface AccountSummary {
    accountId: string;
    name: string;
    region: Region;
    role: AccountRole;
}
//# sourceMappingURL=account.d.ts.map