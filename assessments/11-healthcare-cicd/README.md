# Assessment 11 — Healthcare CI/CD

## Objective
Automate static analysis, typechecking, secret-hygiene checks, dependency vulnerability scanning, PostgreSQL migration checks, Node/Web/Python tests, Docker image builds, staging deployment, and approval-controlled production releases using GitHub Actions.

## Pipeline Stages (`.github/workflows/ci-cd.yml`)
1. **`static-analysis-and-security`**: Builds `@medicore/shared`, runs `npm run typecheck` and `npm run build`, verifies no `.env`/`.key`/`.pem` files are tracked in Git, and executes `npm audit --audit-level=critical`.
2. **`test-and-migration-check`**: Boots `postgres:16-alpine`, runs `db:migrate` twice (verifying idempotency) + `db:seed`, executes `npm test` (API + Web), and runs `pytest` for Python processing & FastAPI analytics.
3. **`container-build`**: Validates all Docker Compose overlays and builds `apps/api/Dockerfile`, `apps/web/Dockerfile`, and `services/analytics/Dockerfile`.
4. **`deploy-staging`**: Deploys `main` commits to the `staging` GitHub Environment.
5. **`release-production`**: Requires manual reviewer approval configured on the GitHub `production` Environment before executing release steps.

> **Staging/Production Environment Gate**: Configure required reviewers under GitHub *Settings → Environments → production* to enforce human sign-off on production releases.

## Verification

```bash
npm run typecheck
npm test
```

Captured results are saved in [`test-results.txt`](./test-results.txt).
