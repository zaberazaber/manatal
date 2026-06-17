/**
 * Global Store database schema definitions (Drizzle ORM).
 *
 * Tables:
 *   users, accounts, account_members, invitations,
 *   refresh_tokens, skills, login_attempts
 *
 * Requirements: 1.1, 2.1, 2.4, 3.1, 10.2
 */

import {
  pgTable,
  uuid,
  varchar,
  pgEnum,
  boolean,
  timestamp,
  integer,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// ─── Enums ────────────────────────────────────────────────────────────────────

export const globalRoleEnum = pgEnum("global_role", ["user", "administrator"]);

export const regionEnum = pgEnum("region", [
  "us-east-1",
  "eu-west-1",
  "ap-southeast-1",
  "ap-northeast-1",
  "ap-southeast-2",
]);

export const accountRoleEnum = pgEnum("account_role", [
  "owner",
  "admin",
  "member",
]);

export const invitationStatusEnum = pgEnum("invitation_status", [
  "pending",
  "accepted",
  "expired",
]);

// ─── Tables ───────────────────────────────────────────────────────────────────

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  displayName: varchar("display_name", { length: 255 }).notNull(),
  globalRole: globalRoleEnum("global_role").notNull().default("user"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 100 }).notNull(),
    region: regionEnum("region").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // UNIQUE(region, name) — account name is unique within a region
    regionNameUniq: uniqueIndex("accounts_region_name_uniq").on(t.region, t.name),
  })
);

export const accountMembers = pgTable(
  "account_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    role: accountRoleEnum("role").notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // UNIQUE(account_id, user_id) — one membership record per user per account
    membershipUniq: uniqueIndex("account_members_account_user_uniq").on(
      t.accountId,
      t.userId
    ),
  })
);

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    inviteeEmail: varchar("invitee_email", { length: 320 }).notNull(),
    tokenHash: varchar("token_hash", { length: 255 }).notNull().unique(),
    status: invitationStatusEnum("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // Partial unique index: UNIQUE(account_id, invitee_email) WHERE status = 'pending'
    // NOTE: Drizzle does not natively support partial indexes in pgTable builder;
    // the partial index is created via raw SQL in the migration file.
    tokenHashIdx: index("invitations_token_hash_idx").on(t.tokenHash),
    accountEmailIdx: index("invitations_account_email_idx").on(
      t.accountId,
      t.inviteeEmail
    ),
  })
);

export const refreshTokens = pgTable("refresh_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  tokenHash: varchar("token_hash", { length: 255 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Global Skills catalog.
 * Unique constraint on LOWER(name) is handled via a partial/expression index
 * in the migration SQL since Drizzle doesn't support expression-based unique indexes inline.
 */
export const skills = pgTable(
  "skills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 100 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // Expression-based index: UNIQUE(LOWER(name)) — see migration for raw SQL
    nameIdx: index("skills_name_idx").on(t.name),
  })
);

/**
 * Login-attempt tracking for account lockout.
 * May be replaced by Redis in production; this table covers the DB-backed fallback.
 */
export const loginAttempts = pgTable("login_attempts", {
  emailHash: varchar("email_hash", { length: 255 }).primaryKey(),
  failCount: integer("fail_count").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
});

// ─── Inferred Row Types ────────────────────────────────────────────────────────

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;

export type AccountRow = typeof accounts.$inferSelect;
export type NewAccountRow = typeof accounts.$inferInsert;

export type AccountMemberRow = typeof accountMembers.$inferSelect;
export type NewAccountMemberRow = typeof accountMembers.$inferInsert;

export type InvitationRow = typeof invitations.$inferSelect;
export type NewInvitationRow = typeof invitations.$inferInsert;

export type RefreshTokenRow = typeof refreshTokens.$inferSelect;
export type NewRefreshTokenRow = typeof refreshTokens.$inferInsert;

export type SkillRow = typeof skills.$inferSelect;
export type NewSkillRow = typeof skills.$inferInsert;

export type LoginAttemptsRow = typeof loginAttempts.$inferSelect;
export type NewLoginAttemptsRow = typeof loginAttempts.$inferInsert;
