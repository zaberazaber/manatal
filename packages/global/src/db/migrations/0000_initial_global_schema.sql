-- Migration: 0000_initial_global_schema
-- Global Store schema: users, accounts, account_members,
--   invitations, refresh_tokens, skills, login_attempts
-- Requirements: 1.1, 2.1, 2.4, 3.1, 10.2

-- ── Enums ─────────────────────────────────────────────────────────────────────

CREATE TYPE global_role AS ENUM ('user', 'administrator');
CREATE TYPE region AS ENUM (
  'us-east-1', 'eu-west-1', 'ap-southeast-1', 'ap-northeast-1', 'ap-southeast-2'
);
CREATE TYPE account_role AS ENUM ('owner', 'admin', 'member');
CREATE TYPE invitation_status AS ENUM ('pending', 'accepted', 'expired');

-- ── users ─────────────────────────────────────────────────────────────────────

CREATE TABLE users (
  id            UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  email         VARCHAR(320)  NOT NULL,
  password_hash VARCHAR(255)  NOT NULL,
  display_name  VARCHAR(255)  NOT NULL,
  global_role   global_role   NOT NULL DEFAULT 'user',
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT users_email_uniq UNIQUE (email)
);

-- ── accounts ──────────────────────────────────────────────────────────────────

CREATE TABLE accounts (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       VARCHAR(100) NOT NULL,
  region     region       NOT NULL,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
  -- Account name is unique within a region (Req 2.4, 2.5)
  CONSTRAINT accounts_region_name_uniq UNIQUE (region, name)
);

-- ── account_members ───────────────────────────────────────────────────────────

CREATE TABLE account_members (
  id         UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID          NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id    UUID          NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  role       account_role  NOT NULL,
  joined_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT account_members_account_user_uniq UNIQUE (account_id, user_id)
);

-- ── invitations ───────────────────────────────────────────────────────────────

CREATE TABLE invitations (
  id             UUID               PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id     UUID               NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  invitee_email  VARCHAR(320)       NOT NULL,
  token_hash     VARCHAR(255)       NOT NULL,
  status         invitation_status  NOT NULL DEFAULT 'pending',
  expires_at     TIMESTAMPTZ        NOT NULL,
  created_at     TIMESTAMPTZ        NOT NULL DEFAULT now(),
  CONSTRAINT invitations_token_hash_uniq UNIQUE (token_hash)
);

-- Partial unique index: only one pending invitation per (account, email) at a time
-- (Req 3.2)
CREATE UNIQUE INDEX invitations_pending_account_email_uniq
  ON invitations (account_id, invitee_email)
  WHERE status = 'pending';

-- ── refresh_tokens ────────────────────────────────────────────────────────────

CREATE TABLE refresh_tokens (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(255) NOT NULL,
  expires_at TIMESTAMPTZ  NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT refresh_tokens_hash_uniq UNIQUE (token_hash)
);

CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);

-- ── skills ────────────────────────────────────────────────────────────────────

CREATE TABLE skills (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       VARCHAR(100) NOT NULL,
  is_active  BOOLEAN      NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Case-insensitive unique name constraint (Req 10.5)
CREATE UNIQUE INDEX skills_name_lower_uniq ON skills (LOWER(name));

-- ── login_attempts ────────────────────────────────────────────────────────────

CREATE TABLE login_attempts (
  email_hash   VARCHAR(255) PRIMARY KEY,
  fail_count   INTEGER      NOT NULL DEFAULT 0,
  window_start TIMESTAMPTZ  NOT NULL,
  locked_until TIMESTAMPTZ
);
