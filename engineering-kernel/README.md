# SSVISIONLAB Engineering Kernel

Go backend providing the universal Python MNA circuit solver, AI tutor explanation proxy (with daily quota & caching), Supabase-backed public Custom IC library (AES-256-GCM encrypted at rest), and EDA/FPGA toolchain endpoints.

## Running the Server Locally

```bash
cd engineering-kernel
set -a && source .env && set +a
go run ./cmd/server
```

## Real-World Circuit Physics

`POST /api/simulate` remains ideal by default. Opt into modeled tolerances, thermal effects, noise, and instrument loading with `include_real_world: true` and an optional `real_world_config` object:

```json
{
  "include_real_world": true,
  "real_world_config": {
    "ambient_temp_c": 25,
    "enable_tolerance": true,
    "enable_thermal_drift": true,
    "enable_noise": true,
    "mains_freq_hz": 50,
    "mains_hum_vrms": 0.015,
    "bandwidth_hz": 1000000,
    "seed": 123
  }
}
```

Noise is repeatable for a fixed seed; omit `seed` to derive stable per-component streams. Set `enable_noise` to `false` to disable stochastic effects while retaining enabled deterministic physical models. Real-world responses include `actualValues` and `noiseMetrics` for inspection.

## Database Setup (Supabase PostgreSQL)

1. Run the SQL migrations in exact order in your Supabase SQL Editor before starting the server with `APP_ENV=production`:
   1. [`migrations/001_ssvisionlab_core.sql`](./migrations/001_ssvisionlab_core.sql) — `custom_ics`, `custom_ic_versions`, `user_starred_ics`, `daily_ai_usage`
   2. [`migrations/002_component_definitions.sql`](./migrations/002_component_definitions.sql) — `component_definitions` (18 Level 0 primitives)
   3. [`migrations/003_projects_metadata.sql`](./migrations/003_projects_metadata.sql) — `projects_metadata` (durable project metadata & ownership)
   4. [`migrations/004_ic_physical_metadata.sql`](./migrations/004_ic_physical_metadata.sql)
   5. [`migrations/005_ic_constraints_and_slug.sql`](./migrations/005_ic_constraints_and_slug.sql)
   6. [`migrations/006_primitives_full_metadata.sql`](./migrations/006_primitives_full_metadata.sql)
   7. [`migrations/007_engineering_jobs.sql`](./migrations/007_engineering_jobs.sql) — durable asynchronous job status for API replicas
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
