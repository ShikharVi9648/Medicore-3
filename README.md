# MediCore — Hospital, Appointment & Patient Care Management Platform

> **Disclaimer:** Synthetic patient data and sandbox integrations only. No real patient records, real payment credentials, or personal data are used.

## Architecture Overview

MediCore is structured as a modular monorepo covering all 15 hands-on assessments:

- `apps/web` — Next.js App Router + TypeScript + Tailwind CSS + TanStack Query frontend
- `apps/api` — Node.js + Express + TypeScript + Zod + JWT/RBAC primary business API (transitioning to PostgreSQL + Prisma in Assessments 02–03)
- `packages/shared` — Shared TypeScript contracts and Zod validation schemas
- `services/analytics` — Python 3 + FastAPI clinical data processing & analytics service (Assessments 05–06)
- `assessments/` — Per-assessment documentation (`README.md`), test outputs, diagrams, and review evidence

## Assessments Progress

| # | Assessment | Status | Evidence |
|---|------------|--------|----------|
| 01 | Healthcare role-based frontend | Completed | [Assessment 01](./assessments/01-role-based-frontend/README.md) |
| 02 | Hospital backend APIs | Completed | [Assessment 02](./assessments/02-hospital-backend-apis/README.md) |
| 03 | Clinical relational database | Completed | [Assessment 03](./assessments/03-clinical-database/README.md) |
| 04 | Clinical data security | Completed | [Assessment 04](./assessments/04-clinical-data-security/README.md) |
| 05 | Python clinical data processing | Completed | [Assessment 05](./assessments/05-python-clinical-data-processing/README.md) |
| 06 | FastAPI clinical analytics | Completed | [Assessment 06](./assessments/06-fastapi-clinical-analytics/README.md) |
| 07 | Appointment and care workflow engine | Completed | [Assessment 07](./assessments/07-appointment-care-workflow-engine/README.md) |
| 08 | Healthcare interoperability | Completed | [Assessment 08](./assessments/08-healthcare-interoperability/README.md) |
| 09 | Docker healthcare environment | Completed | [Assessment 09](./assessments/09-docker-healthcare-environment/README.md) |
| 10 | Git and clinical change review | Completed | [Assessment 10](./assessments/10-git-clinical-change-review/README.md) |
| 11 | Healthcare CI/CD | Completed | [Assessment 11](./assessments/11-healthcare-cicd/README.md) |
| 12 | Privacy and workflow testing | Completed | [Assessment 12](./assessments/12-privacy-workflow-testing/README.md) |
| 13 | Healthcare API documentation | Completed | [Assessment 13](./assessments/13-healthcare-api-documentation/README.md) |
| 14 | Secure hospital deployment | Completed | [Assessment 14](./assessments/14-secure-hospital-deployment/README.md) |
| 15 | Healthcare incident simulation | Completed | [Assessment 15](./assessments/15-healthcare-incident-simulation/README.md) |

## Submission Artifacts & Diagrams

- **Architecture & Data-Flow Diagrams**: [docs/architecture.md](./docs/architecture.md)
- **Database ER Diagram**: [assessments/03-clinical-database/er-diagram.md](./assessments/03-clinical-database/er-diagram.md)
- **OpenAPI 3.1 Specification**: [docs/openapi.json](./docs/openapi.json) (`GET /api/v1/openapi.json` & `/api/v1/docs`)
- **Postman Collection**: [docs/medicore.postman_collection.json](./docs/medicore.postman_collection.json)
- **Deployment & Operations Runbook**: [docs/deployment-and-operations.md](./docs/deployment-and-operations.md)
- **CI/CD Workflow**: [.github/workflows/ci-cd.yml](./.github/workflows/ci-cd.yml)
- **Backup & Restore Drill Evidence**: [assessments/14-secure-hospital-deployment/backup-restore-evidence.txt](./assessments/14-secure-hospital-deployment/backup-restore-evidence.txt)
- **Incident Report**: [assessments/15-healthcare-incident-simulation/INCIDENT-REPORT.md](./assessments/15-healthcare-incident-simulation/INCIDENT-REPORT.md)

## Quickstart

```bash
cp .env.example .env
npm install
npm run dev
```
