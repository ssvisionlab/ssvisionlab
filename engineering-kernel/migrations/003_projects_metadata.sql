-- SSVISIONLAB Durable Project Metadata & Ownership
-- Prevents server restarts from stranding projects or losing ownership checks.

CREATE TABLE IF NOT EXISTS projects_metadata (
    project_id       TEXT PRIMARY KEY,
    owner_id         TEXT NOT NULL DEFAULT '',
    name             TEXT NOT NULL DEFAULT '',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_projects_metadata_owner_id ON projects_metadata (owner_id);
CREATE INDEX IF NOT EXISTS idx_projects_metadata_last_accessed_at ON projects_metadata (last_accessed_at);

ALTER TABLE projects_metadata ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON projects_metadata FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON projects_metadata FROM authenticated;
    END IF;
END
$$;
