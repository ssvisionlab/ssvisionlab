-- SSVISIONLAB Official IC Constraints, Canonical Slug & Cascade Cleanup
-- Idempotent migration safe to run repeatedly on an existing Supabase schema.

-- 1. Add optional canonical slug column on public.custom_ics
ALTER TABLE public.custom_ics
    ADD COLUMN IF NOT EXISTS slug TEXT;

-- Partial unique index so renaming display_name (e.g. "CMOS NOT" -> "NOT Gate")
-- updates the same official row instead of inserting duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS custom_ics_author_slug_uniq
    ON public.custom_ics (author_id, slug)
    WHERE slug IS NOT NULL AND slug <> '';

-- 2. Deduplicate any existing (ic_id, version) rows in public.custom_ic_versions
--    keeping the newest created_at (tie-broken by id DESC), then add UNIQUE constraint.
DELETE FROM public.custom_ic_versions a
USING public.custom_ic_versions b
WHERE a.ic_id = b.ic_id
  AND a.version = b.version
  AND (
      a.created_at < b.created_at
      OR (a.created_at = b.created_at AND a.id < b.id)
  );

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'custom_ic_versions_ic_id_version_uniq'
          AND conrelid = 'public.custom_ic_versions'::regclass
    ) THEN
        ALTER TABLE public.custom_ic_versions
            ADD CONSTRAINT custom_ic_versions_ic_id_version_uniq UNIQUE (ic_id, version);
    END IF;
END
$$;

-- 3. Replace foreign keys on custom_ic_versions(ic_id) and user_starred_ics(ic_id)
--    with ON DELETE CASCADE so stale/broken IC rows can be deleted cleanly.
DO $$
DECLARE
    fk_name TEXT;
BEGIN
    FOR fk_name IN
        SELECT conname
        FROM pg_constraint
        WHERE contype = 'f'
          AND conrelid = 'public.custom_ic_versions'::regclass
          AND confrelid = 'public.custom_ics'::regclass
    LOOP
        EXECUTE format('ALTER TABLE public.custom_ic_versions DROP CONSTRAINT %I', fk_name);
    END LOOP;

    ALTER TABLE public.custom_ic_versions
        ADD CONSTRAINT custom_ic_versions_ic_id_fkey
        FOREIGN KEY (ic_id) REFERENCES public.custom_ics(id) ON DELETE CASCADE;

    FOR fk_name IN
        SELECT conname
        FROM pg_constraint
        WHERE contype = 'f'
          AND conrelid = 'public.user_starred_ics'::regclass
          AND confrelid = 'public.custom_ics'::regclass
    LOOP
        EXECUTE format('ALTER TABLE public.user_starred_ics DROP CONSTRAINT %I', fk_name);
    END LOOP;

    ALTER TABLE public.user_starred_ics
        ADD CONSTRAINT user_starred_ics_ic_id_fkey
        FOREIGN KEY (ic_id) REFERENCES public.custom_ics(id) ON DELETE CASCADE;
END
$$;
