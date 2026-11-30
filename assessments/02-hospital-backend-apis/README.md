# Assessment 02 — Hospital Backend APIs

## Objective
Implement modular, server-validated REST APIs under `/api/v1` for patient registration, provider schedules, appointments, encounters, prescriptions, lab orders, results, billing, and consent management with consistent pagination, filtering, request correlation IDs, operational observability, and audit hooks.

## Modular Backend Architecture (`apps/api/src`)

- **Shared Contracts (`packages/shared/src/index.ts`)**: Zod schemas and TypeScript interfaces shared between API and Web.
- **Route Modules (`apps/api/src/routes/`)**:
  - `authRoutes.ts`: Login, logout with `jti` revocation, `/auth/me`, dev demo directory.
  - `patientsRoutes.ts`: Patient registration (`POST /patients`), search/consent-filtered listing (`GET /patients`), profile read/update (`GET`/`PATCH /patients/:id`), consent read/toggle (`GET`/`PATCH /patients/:id/consent`).
  - `providersRoutes.ts`: Provider directory (`GET /providers`, `GET /directory/providers`) and provider clinic schedule management (`GET`/`POST /providers/:id/schedules`, `PATCH /providers/:id/schedules/:scheduleId`) with overlap detection.
  - `appointmentsRoutes.ts`: Filtered/paginated appointments (`GET /appointments`), overlap-checked scheduling (`POST /appointments`), lifecycle transitions (`PATCH /appointments/:id/status`).
  - `encountersRoutes.ts`: Role- and consent-scoped encounters (`GET`/`POST /encounters`, `GET`/`PATCH /encounters/:id`) with nurse prescription redaction.
  - `prescriptionsRoutes.ts`: Doctor-authored prescriptions (`GET`/`POST /prescriptions`, `PATCH /prescriptions/:id/status`) with cancelled-reactivation protection.
  - `labsRoutes.ts`: Clinical lab ordering (`POST /lab-orders`), technician workflow transitions (`PATCH /lab-orders/:id/status`), and verified result submission (`PATCH /lab-orders/:id/result`).
  - `billingRoutes.ts`: Invoice creation (`POST /invoices`), filtered listing (`GET /invoices`), and status settlement/void rules (`PATCH /invoices/:id/status`).
  - `adminRoutes.ts`: Hospital operational summary (`GET /admin/overview`) and paginated/filtered audit logs (`GET /audit-logs`).
- **Observability & Error Handling**:
  - `GET /api/v1/health`, `GET /api/v1/ready`, and `GET /api/v1/metrics`
  - `X-Request-Id` correlation header, structured JSON request logging, `422 VALIDATION_ERROR` via `isZodError`, `400 INVALID_JSON`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, and zero stack traces in responses.

## Setup & Local Run

```bash
cp .env.example .env
npm install
npm run build --workspace=@medicore/shared
npm run dev:api
```

## Automated Verification

```bash
npm run typecheck
npm test
```

Captured test output is saved in [`test-results.txt`](./test-results.txt), and an importable API collection is included in [`postman-collection.json`](./postman-collection.json).
