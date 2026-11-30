# Assessment 03 — Clinical Relational Database

## Objective
Model patients, providers, departments, provider schedules, appointments, encounters, diagnoses, medication orders, lab orders/results, invoices, consents, idempotency keys, and audit records in PostgreSQL with referential integrity, concurrency-safe overlap prevention, explicit transactions, and measured-query indexes.

## Database & Query-Layer Selection
- **Query Layer (`pg` + versioned SQL migrations)**: Chosen over heavy magic ORMs so PostgreSQL-native features (`btree_gist` exclusion constraints, `tstzrange`, `SELECT ... FOR UPDATE`, explicit `BEGIN/COMMIT/ROLLBACK` isolation boundaries, and targeted composite indexes) are first-class and transparent.

## Schema & Concurrency Design Decisions
1. **Race-Safe Doctor Appointment Overlap Prevention**:
   - `appointments` enforces `EXCLUDE USING gist (provider_id WITH =, tstzrange(scheduled_start, scheduled_end, '[)') WITH &&) WHERE (status <> 'CANCELLED')`.
   - Even under simultaneous booking requests, PostgreSQL rejects the conflicting transaction with SQLSTATE `23P01`, mapped to `409 CONFLICT`.
2. **Idempotent Retry Safety**:
   - `idempotency_keys` (`UNIQUE(scope, idempotency_key)`) prevents duplicate bookings on client retries and rejects mismatched payloads (`409 CONFLICT`).
3. **Referential & Financial Integrity**:
   - Clinical entities use `ON DELETE RESTRICT` to prevent accidental orphan deletion.
   - `invoices` enforces `amount_cents > 0`, `appointments` enforces `scheduled_end > scheduled_start`, and `provider_schedules` enforces `end_time > start_time`.
4. **Transaction Boundaries**:
   - `withTransaction` in `apps/api/src/db/pool.ts` wraps multi-table operations (`recordEncounterWithDiagnosisAndInvoice`, `updateConsentTransactional`, `bookAppointmentTransactional`) so partial failures roll back completely.

## Setup, Migration & Seed

```bash
# Ensure PostgreSQL 16+ is running with btree_gist available
DATABASE_URL=postgresql://medicore_app:medicore_dev_pass@localhost:5432/medicore \
  npm run db:migrate --workspace=@medicore/api

DATABASE_URL=postgresql://medicore_app:medicore_dev_pass@localhost:5432/medicore \
  npm run db:seed --workspace=@medicore/api
```

## Automated Verification

```bash
npm run typecheck
npm test
```

See [`er-diagram.md`](./er-diagram.md) and [`test-results.txt`](./test-results.txt).
