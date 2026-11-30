# MediCore Healthcare Incident Simulation Report (Assessment 15)

> All incidents were reproduced and verified in the synthetic MediCore engineering environment.

## Summary Matrix

| Incident ID | Scenario | Detection Signal | Root Cause / Failure Mode | Fix & Preventive Regression Control |
|---|---|---|---|---|
| **INC-01** | Unauthorized record access | `403 FORBIDDEN` + `DENIED` audit log correlated by `X-Request-Id` | Cross-patient IDOR or clinician read after patient consent revocation | Server-side `hasClinicalRelationshipAndConsent`, per-resource `:id` guards, and `RBAC_DENIED` audit hooks (`tests/incidentSimulation.test.ts`, `tests/security.test.ts`) |
| **INC-02** | Overlapping doctor appointment | `409 CONFLICT` / PostgreSQL SQLSTATE `23P01` | Concurrent booking requests targeting overlapping time windows for the same `provider_id` | API overlap check + PostgreSQL `EXCLUDE USING gist (provider_id WITH =, tstzrange(scheduled_start, scheduled_end, '[)') WITH &&)` (`tests/database.test.ts`, `tests/incidentSimulation.test.ts`) |
| **INC-03** | Delayed / failed notifications | `DEAD_LETTER` count > 0 in `GET /api/v1/notifications?status=DEAD_LETTER` | Downstream sandbox SMS/SMTP gateway transient timeouts exhausting `maxAttempts` | Bounded retry loop + `idempotencyKey` deduplication + controlled recovery via `POST /api/v1/notifications/:id/retry` |
| **INC-04** | Database outage | `503 DEPENDENCY_UNAVAILABLE` from `GET /api/v1/ready` + alert `MediCoreApiReadinessDown` | PostgreSQL unreachable or pool timeout | Health/readiness split (`/health` liveness vs `/ready` DB probe), safe `503` response redacting connection strings/passwords, graceful pool shutdown |
| **INC-05** | Incorrect lab result association | `409 CONFLICT` + `DENIED` `LabOrder` audit event | Submitting result for wrong `patientId`/`testCode` or overwriting an already-verified result | Added `expectedPatientId` / `expectedTestCode` cross-check and immutable-completed-result guard in `labsRoutes.ts` |

## Investigation Playbook Used
1. Capture `X-Request-Id` from failing client response or structured JSON logs.
2. Query `GET /api/v1/audit-logs?outcome=DENIED` (Admin role) to trace actor, role, resource ID, and denial reason.
3. Inspect `/api/v1/ready` and `/api/v1/metrics` for dependency health and HTTP error spikes.
4. For dead-lettered notifications or FHIR syncs, inspect `DEAD_LETTER` queue and trigger idempotent operator recovery.
5. Verify regression test coverage in `apps/api/tests/incidentSimulation.test.ts` before closing the incident.
