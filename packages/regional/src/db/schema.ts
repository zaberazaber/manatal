/**
 * Regional Store database schema definitions (Drizzle ORM).
 *
 * Tables:
 *   jobs, pipeline_statuses, candidates, candidate_skills,
 *   pipeline_entries, pipeline_transitions
 *
 * Every table includes an `account_id` column to enable the mandatory
 * per-tenant filter enforced at the ORM layer (Requirement 11.4).
 *
 * Requirements: 5.1, 6.1, 7.1, 8.1, 9.1
 */

import {
  pgTable,
  uuid,
  varchar,
  pgEnum,
  text,
  timestamp,
  integer,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ─── Enums ────────────────────────────────────────────────────────────────────

export const jobLifecycleStatusEnum = pgEnum("job_lifecycle_status", [
  "draft",
  "open",
  "paused",
  "closed",
]);

// ─── jobs ─────────────────────────────────────────────────────────────────────

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Tenant scope — mandatory filter on all job queries. */
    accountId: uuid("account_id").notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    description: text("description"),
    lifecycleStatus: jobLifecycleStatusEnum("lifecycle_status")
      .notNull()
      .default("draft"),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    /** Soft-delete / archive timestamp. NULL = active. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => ({
    accountIdx: index("jobs_account_idx").on(t.accountId),
  })
);

// ─── pipeline_statuses ────────────────────────────────────────────────────────

export const pipelineStatuses = pgTable(
  "pipeline_statuses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    /** Denormalized tenant scope for ORM filter. */
    accountId: uuid("account_id").notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    /** 1-based, contiguous integer; re-sequenced after every mutation. */
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // Case-insensitive unique name within a pipeline (Req 6.4):
    //   UNIQUE(job_id, LOWER(name)) — enforced via raw SQL in migration
    //   (Drizzle does not support expression-based unique indexes inline)
    jobPositionUniq: uniqueIndex("pipeline_statuses_job_position_uniq").on(
      t.jobId,
      t.position
    ),
    accountIdx: index("pipeline_statuses_account_idx").on(t.accountId),
  })
);

// ─── candidates ───────────────────────────────────────────────────────────────

export const candidates = pgTable(
  "candidates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Tenant scope. */
    accountId: uuid("account_id").notNull(),
    firstName: varchar("first_name", { length: 100 }).notNull(),
    lastName: varchar("last_name", { length: 100 }).notNull(),
    /** RFC 5322 email. Unique per account when not null. */
    email: varchar("email", { length: 320 }),
    /** E.164 phone number. */
    phone: varchar("phone", { length: 20 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    /** userId of last updater. */
    updatedBy: uuid("updated_by").notNull(),
  },
  (t) => ({
    accountIdx: index("candidates_account_idx").on(t.accountId),
    // Partial unique: UNIQUE(account_id, email) WHERE email IS NOT NULL
    // — enforced via raw SQL in migration (Drizzle does not support partial indexes inline)
    emailOrPhoneCheck: check(
      "candidates_email_or_phone",
      sql`${t.email} IS NOT NULL OR ${t.phone} IS NOT NULL`
    ),
  })
);

// ─── candidate_skills ─────────────────────────────────────────────────────────

export const candidateSkills = pgTable(
  "candidate_skills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    /** Denormalized tenant scope. */
    accountId: uuid("account_id").notNull(),
    /** References global skills catalog (validated at service layer). */
    skillId: uuid("skill_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    candidateSkillUniq: uniqueIndex("candidate_skills_candidate_skill_uniq").on(
      t.candidateId,
      t.skillId
    ),
    accountIdx: index("candidate_skills_account_idx").on(t.accountId),
  })
);

// ─── pipeline_entries ─────────────────────────────────────────────────────────

export const pipelineEntries = pgTable(
  "pipeline_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    /** Tenant scope. */
    accountId: uuid("account_id").notNull(),
    /** The Status the Candidate is currently at within this pipeline. */
    currentStatusId: uuid("current_status_id")
      .notNull()
      .references(() => pipelineStatuses.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // One pipeline entry per (job, candidate)
    jobCandidateUniq: uniqueIndex("pipeline_entries_job_candidate_uniq").on(
      t.jobId,
      t.candidateId
    ),
    accountIdx: index("pipeline_entries_account_idx").on(t.accountId),
  })
);

// ─── pipeline_transitions ─────────────────────────────────────────────────────

export const pipelineTransitions = pgTable(
  "pipeline_transitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pipelineEntryId: uuid("pipeline_entry_id")
      .notNull()
      .references(() => pipelineEntries.id, { onDelete: "cascade" }),
    /** Tenant scope. */
    accountId: uuid("account_id").notNull(),
    /** NULL for initial placement (entry creation). */
    fromStatusId: uuid("from_status_id"),
    toStatusId: uuid("to_status_id")
      .notNull()
      .references(() => pipelineStatuses.id),
    performedBy: uuid("performed_by").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    entryIdx: index("pipeline_transitions_entry_idx").on(t.pipelineEntryId),
    accountIdx: index("pipeline_transitions_account_idx").on(t.accountId),
  })
);

// ─── Inferred Row Types ────────────────────────────────────────────────────────

export type JobRow = typeof jobs.$inferSelect;
export type NewJobRow = typeof jobs.$inferInsert;

export type PipelineStatusRow = typeof pipelineStatuses.$inferSelect;
export type NewPipelineStatusRow = typeof pipelineStatuses.$inferInsert;

export type CandidateRow = typeof candidates.$inferSelect;
export type NewCandidateRow = typeof candidates.$inferInsert;

export type CandidateSkillRow = typeof candidateSkills.$inferSelect;
export type NewCandidateSkillRow = typeof candidateSkills.$inferInsert;

export type PipelineEntryRow = typeof pipelineEntries.$inferSelect;
export type NewPipelineEntryRow = typeof pipelineEntries.$inferInsert;

export type PipelineTransitionRow = typeof pipelineTransitions.$inferSelect;
export type NewPipelineTransitionRow = typeof pipelineTransitions.$inferInsert;
