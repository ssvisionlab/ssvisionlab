-- SSVISIONLAB Official & Custom IC Physical/Schematic/Limits Metadata
-- Persists datasheet package, pinMap, schematic shape, and electrical ratings
-- so GET /api/catalog serves rich metadata directly from PostgreSQL.

ALTER TABLE custom_ics
    ADD COLUMN IF NOT EXISTS part_number    TEXT  NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS schematic_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS physical_meta  JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS limits_meta    JSONB NOT NULL DEFAULT '{}'::jsonb;
