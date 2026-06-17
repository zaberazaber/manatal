import type { Region, AccountRole } from "./common.js";

/**
 * Tenant workspace. Each Account belongs to exactly one Region.
 */
export interface Account {
  id: string; // UUID
  name: string; // 1–100 chars, alphanumeric/hyphen/space, unique within region
  region: Region;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Association between a User and an Account with a specific role.
 */
export interface AccountMember {
  id: string; // UUID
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
