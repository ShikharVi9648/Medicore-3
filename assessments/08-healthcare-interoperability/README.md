# Assessment 08 — Healthcare Interoperability

## Objective
Integrate synthetic `Patient`, `Appointment`, `Encounter`, and `Observation` resources with a local HL7 FHIR R4 sandbox mock, signed webhook receiver, retry-safe outbound sync, and sandbox Email/SMS notifications.

## Sandbox & Mock Disclosure
> **Explicitly Mocked / Sandboxed**: External FHIR servers and SMTP/SMS providers are implemented via local sandbox mocks (`LOCAL_FHIR_SANDBOX_MOCK`, `SMTP_SANDBOX_MOCK`, `SMS_SANDBOX_MOCK`) so zero real clinical data or real messages leave the environment. `FHIR_BASE_URL` can be pointed at a public HAPI FHIR test server if needed.

## Implemented Components
- **FHIR R4 Mapper (`apps/api/src/services/fhirMapper.ts`)**: Transforms MediCore synthetic records into FHIR `Patient`, `Appointment`, `Encounter`, and `Observation` JSON resources.
- **FHIR Mock, Bundle Export & Signed Webhooks (`apps/api/src/routes/fhirRoutes.ts`)**:
  - `GET /api/v1/fhir-mock/{Patient,Appointment,Encounter,Observation}/:id`
  - `GET /api/v1/fhir/export/patient/:id` (enforces patient self-scope and doctor care-relationship + consent)
  - `POST /api/v1/fhir/sync` (retry-safe with `idempotencyKey`, attempt limits, and `DEAD_LETTER` state)
  - `POST /api/v1/webhooks/fhir-events` (HMAC-SHA256 `X-MediCore-Signature` timing-safe verification + `X-Webhook-Delivery-Id` deduplication)
- **Sandbox Notification Queue (`apps/api/src/services/notificationQueue.ts`, `notificationsRoutes.ts`)**:
  - `POST /api/v1/notifications/send`, `GET /api/v1/notifications`, `POST /api/v1/notifications/:id/retry` for controlled recovery of dead-lettered jobs.

## Verification

```bash
npm run typecheck
npm test
```

Captured results are saved in [`test-results.txt`](./test-results.txt).
