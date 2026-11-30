# Assessment 01 — Healthcare Role-Based Frontend

## Objective
Build separate **patient**, **clinician** (doctor & nurse), **receptionist**, **lab**, **billing**, and **administrator** experiences where sensitive clinical and financial information is displayed only where the logged-in role, care relationship, and patient consent permit it—enforced server-side rather than only in the UI.

## Architecture & Key Design Decisions

1. **Server-Side Enforcement (`apps/api`)**:
   - Authentication uses signed JWT Bearer tokens with a unique `jti` claim and server-side revocation on `/api/v1/auth/logout`.
   - Every resource endpoint enforces both **role-based access control** (`requireRoles`) and **record-relationship + consent checks** (`hasClinicalRelationshipAndConsent`).
   - All `ALLOWED` and `DENIED` sensitive record reads and mutations emit structured audit log events visible in the Administrator portal (`GET /api/v1/audit-logs`).
2. **Role & Least-Privilege Access Matrix**:
   - **Patient (`PATIENT`)**: Views only their own demographics, appointments, encounters/prescriptions, lab results, and invoices; can toggle their own care-team consent (`PATCH /api/v1/patients/:id/consent`).
   - **Doctor (`DOCTOR`)**: Views assigned patients only when `consentGrantedToCareTeam === true`; sees clinical encounters, prescriptions, and lab results.
   - **Nurse (`NURSE`)**: Views patients in their assigned department with active consent; sees care summaries without physician prescription lists.
   - **Receptionist (`RECEPTIONIST`)**: Views demographic/scheduling directory and manages appointments (with provider overlap prevention); blocked (`403 FORBIDDEN`) from clinical encounters, lab results, and invoices.
   - **Lab Technician (`LAB_TECHNICIAN`)**: Views lab order queue and records verified results; blocked from clinical encounter notes and billing invoices.
   - **Billing Officer (`BILLING_OFFICER`)**: Views invoices and records sandbox payments; blocked from clinical encounters and lab results.
   - **Hospital Administrator (`ADMIN`)**: Views department/staff directory, operational counts, and security audit trail; blocked from reading raw patient clinical encounter notes.
3. **Frontend Architecture (`apps/web`)**:
   - Next.js App Router + TypeScript + Tailwind CSS + TanStack Query + Zod.
   - Separate portal routes (`/portal/patient`, `/portal/clinician`, `/portal/receptionist`, `/portal/lab`, `/portal/billing`, `/portal/admin`) protected by `PortalShell` and backed by server-enforced API endpoints.
   - Errors are normalized through `ApiClientError` with request reference IDs; stack traces and credentials are never exposed.

## Setup & Local Execution

1. Copy environment template:
   ```bash
   cp .env.example .env
   ```
2. Install workspace dependencies:
   ```bash
   npm install
   ```
3. Build shared contracts and run both API (`:4000`) and Web (`:3000`):
   ```bash
   npm run build --workspace=@medicore/shared
   npm run dev
   ```

## Synthetic Demo Accounts

> All accounts use synthetic data only. Demo password: `MediCore!Demo2026`

| Persona | Role | Email | Portal |
|---|---|---|---|
| Maya Lin | `PATIENT` (consent ON) | `maya.lin@synthetic.medicore.local` | `/portal/patient` |
| Carlos Vega | `PATIENT` (Dr. Reed) | `carlos.vega@synthetic.medicore.local` | `/portal/patient` |
| Priya Nair | `PATIENT` (consent OFF) | `priya.nair@synthetic.medicore.local` | `/portal/patient` |
| Dr. Elena Vance | `DOCTOR` (Cardiology) | `elena.vance@synthetic.medicore.local` | `/portal/clinician` |
| Nurse Hannah Brooks | `NURSE` (Cardiology) | `hannah.brooks@synthetic.medicore.local` | `/portal/clinician` |
| Samira Patel | `RECEPTIONIST` | `samira.patel@synthetic.medicore.local` | `/portal/receptionist` |
| Devon Cho | `LAB_TECHNICIAN` | `devon.cho@synthetic.medicore.local` | `/portal/lab` |
| Jordan Morales | `BILLING_OFFICER` | `jordan.morales@synthetic.medicore.local` | `/portal/billing` |
| Avery Sterling | `ADMIN` | `avery.sterling@synthetic.medicore.local` | `/portal/admin` |

## Automated Tests

Run all API and frontend tests:
```bash
npm run typecheck
npm test
```

Captured test output is saved in [`test-results.txt`](./test-results.txt).
