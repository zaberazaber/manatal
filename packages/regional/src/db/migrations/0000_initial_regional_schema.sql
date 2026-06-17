-- Migration: 0000_initial_regional_schema
-- Regional Store schema: jobs, pipeline_statuses, candidates, candidate_skills,
--   pipeline_entries, pipeline_transitions
-- Requirements: 5.1, 6.1, 7.1, 8.1, 9.1

-- ── Enums ─────────────────────────────────────────────────────────────────────

CREATE TYPE job_lifecycle_status AS ENUM ('draft', 'open', 'paused', 'closed');

-- ── jobs ──────────────────────────────────────────────────────────────────────

CREATE TABLE jobs (
  id               UUID                 PRIMARY KEY DEFAULT gen_random_uuid(),
  -- tenant scope — every query MUST filter by account_id (Req 11.4)
  account_id       UUID                 NOT NULL,
  title            VARCHAR(200)         NOT NULL,
  description      TEXT,
  lifecycle_status job_lifecycle_status NOT NULL DEFAULT 'draft',
  created_by       UUID                 NOT NULL,
  created_at       TIMESTAMPTZ          NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ          NOT NULL DEFAULT now(),
  -- NULL = active; non-NULL = archived/soft-deleted (Req 5.6)
  deleted_at       TIMESTAMPTZ
);

CREATE INDEX jobs_account_idx ON jobs (account_id);

-- ── pipeline_statuses ─────────────────────────────────────────────────────────

CREATE TABLE pipeline_statuses (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id     UUID        NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  account_id UUID        NOT NULL,
  name       VARCHAR(100) NOT NULL,
  -- 1-based, contiguous integer; re-sequenced after add/remove/reorder (Req 6.6)
  position   INTEGER     NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Each (job, position) pair is unique
  CONSTRAINT pipeline_statuses_job_position_uniq UNIQUE (job_id, position)
);

-- Case-insensitive unique name within a pipeline (Req 6.4)
CREATE UNIQUE INDEX pipeline_statuses_job_name_lower_uniq
  ON pipeline_statuses (job_id, LOWER(name));

CREATE INDEX pipeline_statuses_account_idx ON pipeline_statuses (account_id);

-- ── candidates ────────────────────────────────────────────────────────────────

CREATE TABLE candidates (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID        NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name  VARCHAR(100) NOT NULL,
  -- RFC 5322 email; unique within account when not null (Req 7.3)
  email      VARCHAR(320),
  -- E.164 phone number
  phone      VARCHAR(20),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- userId of last updater (Req 7.5)
  updated_by UUID        NOT NULL,
  -- At least one contact method required (Req 7.2)
  CONSTRAINT candidates_email_or_phone CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

-- Partial unique: one candidate per email per account (Req 7.3)
CREATE UNIQUE INDEX candidates_account_email_uniq
  ON candidates (account_id, email)
  WHERE email IS NOT NULL;

CREATE INDEX candidates_account_idx ON candidates (account_id);

-- ── candidate_skills ──────────────────────────────────────────────────────────

CREATE TABLE candidate_skills (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id UUID        NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  account_id   UUID        NOT NULL,
  -- Validated against global skills catalog at service layer
  skill_id     UUID        NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT candidate_skills_candidate_skill_uniq UNIQUE (candidate_id, skill_id)
);

CREATE INDEX candidate_skills_account_idx ON candidate_skills (account_id);

-- ── pipeline_entries ──────────────────────────────────────────────────────────

CREATE TABLE pipeline_entries (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id            UUID        NOT NULL REFERENCES jobs(id)              ON DELETE CASCADE,
  candidate_id      UUID        NOT NULL REFERENCES candidates(id)        ON DELETE CASCADE,
  account_id        UUID        NOT NULL,
  current_status_id UUID        NOT NULL REFERENCES pipeline_statuses(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- One pipeline entry per (job, candidate) (Req 8.3)
  CONSTRAINT pipeline_entries_job_candidate_uniq UNIQUE (job_id, candidate_id)
);

CREATE INDEX pipeline_entries_account_idx ON pipeline_entries (account_id);

-- ── pipeline_transitions ──────────────────────────────────────────────────────

CREATE TABLE pipeline_transitions (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline_entry_id UUID        NOT NULL REFERENCES pipeline_entries(id) ON DELETE CASCADE,
  account_id        UUID        NOT NULL,
  -- NULL for initial placement (Req 9.5)
  from_status_id    UUID,
  to_status_id      UUID        NOT NULL REFERENCES pipeline_statuses(id),
  performed_by      UUID        NOT NULL,
  occurred_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX pipeline_transitions_entry_idx   ON pipeline_transitions (pipeline_entry_id);
CREATE INDEX pipeline_transitions_account_idx ON pipeline_transitions (account_id);
