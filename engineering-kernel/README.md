# SSVISIONLAB Engineering Kernel

Go backend providing the universal Python MNA circuit solver, AI tutor explanation proxy (with daily quota & caching), Supabase-backed public Custom IC library (AES-256-GCM encrypted at rest), and EDA/FPGA toolchain endpoints.

## Running the Server Locally

```bash
cd engineering-kernel
set -a && source .env && set +a
go run ./cmd/server
```

## Database Setup (Supabase PostgreSQL)

1. Run **all three required SQL migrations in exact order** in your Supabase SQL Editor before starting the server with `APP_ENV=production`:
   1. [`migrations/001_ssvisionlab_core.sql`](./migrations/001_ssvisionlab_core.sql) — `custom_ics`, `custom_ic_versions`, `user_starred_ics`, `daily_ai_usage`
   2. [`migrations/002_component_definitions.sql`](./migrations/002_component_definitions.sql) — `component_definitions` (18 Level 0 primitives)
   3. [`migrations/003_projects_metadata.sql`](./migrations/003_projects_metadata.sql) — `projects_metadata` (durable project metadata & ownership)
2. Ensure `DATABASE_URL` and `IC_ENCRYPTION_KEY` are set in `.env` (or Render environment variables).
   - If your database password contains special characters like `@`, URL-encode them (e.g. `@` → `%40`).
   - In `APP_ENV=production`, startup fails fast if `DATABASE_URL` is missing, PostgreSQL is unreachable, or project metadata rehydration fails.

## Seeding the Official Custom IC Starter Library

Populate Supabase with the 9 official starter Custom ICs (Half Adder, Full Adder, 2:1 Multiplexer, SR Latch, D Latch, 2-to-4 Decoder, Voltage Divider 1:2, RC Low-Pass Filter, and Protected Logic Core Demo):

```bash
cd engineering-kernel
set -a && source .env && set +a
go run ./cmd/seed_ics
```

- The seeder is **100% idempotent** (skips existing entries matching `(author_id, display_name)`).
- Every IC is sanity-checked with `solver/solve_circuit_cli.py` and encrypted at rest using `IC_ENCRYPTION_KEY` (AES-256-GCM).
- Pass `--force` to update and re-encrypt existing official ICs:

```bash
go run ./cmd/seed_ics --force
```

## Tests & Build

```bash
python3 -m unittest discover -s solver -p "test_*.py" -v
go test ./...
go build -o server ./cmd/server
```
