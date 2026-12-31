-- SSVISIONLAB Core Supabase PostgreSQL Schema
-- Private custom ICs remain strictly in each user's Google Drive (appDataFolder).
-- All database reads/writes go strictly through the Go engineering-kernel backend.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Public/Community Custom ICs metadata table
CREATE TABLE IF NOT EXISTS custom_ics (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id       TEXT NOT NULL,
    author_name     TEXT NOT NULL DEFAULT '',
    display_name    TEXT NOT NULL,
    category        TEXT NOT NULL DEFAULT 'general',
    description     TEXT NOT NULL DEFAULT '',
    visibility      TEXT NOT NULL CHECK (visibility IN ('public_locked', 'public_open')),
    verified        BOOLEAN NOT NULL DEFAULT false,
    forked_from_id  UUID NULL REFERENCES custom_ics(id) ON DELETE SET NULL,
    usage_count     INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_custom_ics_visibility ON custom_ics (visibility);
CREATE INDEX IF NOT EXISTS idx_custom_ics_author_id ON custom_ics (author_id);
CREATE INDEX IF NOT EXISTS idx_custom_ics_category ON custom_ics (category);
CREATE INDEX IF NOT EXISTS idx_custom_ics_created_at ON custom_ics (created_at DESC);

-- 2. Immutable encrypted versions of Custom IC netlists
CREATE TABLE IF NOT EXISTS custom_ic_versions (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ic_id                UUID NOT NULL REFERENCES custom_ics(id) ON DELETE CASCADE,
    version              INT NOT NULL CHECK (version >= 1),
    ports_json           JSONB NOT NULL,
    internal_netlist_enc BYTEA NOT NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (ic_id, version)
);

CREATE INDEX IF NOT EXISTS idx_custom_ic_versions_ic_id_version ON custom_ic_versions (ic_id, version DESC);

-- 3. User-starred public Custom ICs
CREATE TABLE IF NOT EXISTS user_starred_ics (
    user_id     TEXT NOT NULL,
    ic_id       UUID NOT NULL REFERENCES custom_ics(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, ic_id)
);

CREATE INDEX IF NOT EXISTS idx_user_starred_ics_ic_id ON user_starred_ics (ic_id);

-- 4. Daily AI prompt quota tracking (hashed identifiers only)
CREATE TABLE IF NOT EXISTS daily_ai_usage (
    date        DATE NOT NULL,
    key_type    TEXT NOT NULL,
    key_hash    TEXT NOT NULL,
    used_count  INT NOT NULL DEFAULT 0,
    PRIMARY KEY (date, key_type, key_hash)
);

CREATE INDEX IF NOT EXISTS idx_daily_ai_usage_date ON daily_ai_usage (date);

-- ============================================================================
-- Row Level Security (RLS)
-- Strictly enable RLS on every table and expose ZERO public `anon` policies
-- on `custom_ic_versions` or `daily_ai_usage`. All access goes exclusively
-- through the Go backend using the server-side DATABASE_URL connection.
-- ============================================================================
ALTER TABLE custom_ics ENABLE ROW LEVEL SECURITY;
ALTER TABLE custom_ic_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_starred_ics ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_ai_usage ENABLE ROW LEVEL SECURITY;

-- Explicitly revoke direct anon/authenticated access as defense-in-depth.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON custom_ics, custom_ic_versions, user_starred_ics, daily_ai_usage FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON custom_ics, custom_ic_versions, user_starred_ics, daily_ai_usage FROM authenticated;
    END IF;
END
$$;
