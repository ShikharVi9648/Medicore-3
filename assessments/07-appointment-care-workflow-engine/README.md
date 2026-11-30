# Assessment 07 — Appointment & Care Workflow Engine

## Objective
Manage provider availability, IANA time zones, booking conflicts, cancellations, priority waiting lists, encounter lifecycle, and controlled prescription/lab state transitions.

## Key Capabilities (`apps/api/src/services/workflowEngine.ts` & `waitlistRoutes.ts`)
1. **Provider Availability & Time Zones**:
   - `GET /api/v1/providers/:id/availability?date=YYYY-MM-DD&timezone=America/New_York` computes bookable slots in the requested IANA timezone and marks conflicting slots unavailable.
   - `POST /api/v1/appointments` validates `timezone` via `Intl.DateTimeFormat`, optionally enforces `enforceScheduleWindow`, prevents provider overlaps (`409`), and supports `Idempotency-Key` safe retries.
2. **Waitlist & Cancellation Auto-Promotion**:
   - `GET / POST /api/v1/waitlist` tracks `ROUTINE` and `URGENT` requests.
   - Cancelling an appointment (`PATCH /api/v1/appointments/:id/status`) automatically promotes the highest-priority (`URGENT` before `ROUTINE`, FIFO within priority) matching waitlist entry into the freed slot and logs `PROMOTE_WAITLIST_ON_CANCELLATION`.
3. **Finite State Machines**:
   - Enforces valid transitions for appointments (`SCHEDULED -> CHECKED_IN -> IN_PROGRESS -> COMPLETED`), encounters (`IN_PROGRESS -> COMPLETED`), prescriptions (`ACTIVE -> COMPLETED | CANCELLED`), and lab orders (`ORDERED -> IN_PROGRESS -> COMPLETED`). Illegal transitions fail with `409 CONFLICT`.

## Verification

```bash
npm run build --workspace=@medicore/shared
npm run typecheck
npm test
```

Captured results are saved in [`test-results.txt`](./test-results.txt).
