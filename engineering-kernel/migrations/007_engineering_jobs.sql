-- Store asynchronous build jobs in PostgreSQL so status polling works across API replicas.

CREATE TABLE IF NOT EXISTS public.engineering_jobs (
    id          TEXT PRIMARY KEY,
    status      TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    payload     JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_engineering_jobs_finished_at
    ON public.engineering_jobs (finished_at DESC)
    WHERE finished_at IS NOT NULL;

ALTER TABLE public.engineering_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.engineering_jobs FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE public.engineering_jobs FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE public.engineering_jobs FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT ALL ON TABLE public.engineering_jobs TO service_role;
    END IF;
END
$$;
