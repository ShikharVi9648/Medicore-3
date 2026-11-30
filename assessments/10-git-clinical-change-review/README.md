# Assessment 10 — Git and Clinical Change Review

## Objective
Establish protected-branch discipline, peer review rules, database migration review checklists, issue tracking templates, and explicit review gates for changes affecting access control or clinical data structures.

## Implemented Governance Controls
1. **CODEOWNERS (`.github/CODEOWNERS`)**:
   - Requires explicit code-owner review on `/apps/api/src/middleware/`, `/apps/api/src/services/authorizationService.ts`, `/apps/api/db/migrations/`, `/packages/shared/src/`, and `/.github/workflows/`.
2. **Clinical PR Template (`.github/pull_request_template.md`)**:
   - Mandates issue linkage (`Closes #`), explicit migration reviewer sign-off, explicit access-control/clinical-data reviewer sign-off, and synthetic-data-only attestation.
3. **Structured Issue Templates (`.github/ISSUE_TEMPLATE/`)**:
   - `clinical_feature.yml` and `security_incident.yml` standardize tracking for clinical features and security incidents.
4. **Branch & Tag Discipline**:
   - Every assessment is developed on an isolated `feat/assessment-<NN>-...` branch, merged via `--no-ff` into `main`, and tagged (`assessment-01` through `assessment-15`).

## GitHub Branch Protection Setup
Once authenticated with `gh auth login` (with repository admin permissions), apply `main` branch protection:
```bash
gh api --method PUT /repos/ShikharVi9648/Medicore-3/branches/main/protection \
  -f required_status_checks='{"strict":true,"contexts":["ci-quality-and-tests"]}' \
  -f enforce_admins=true \
  -f required_pull_request_reviews='{"required_approving_review_count":1,"require_code_owner_reviews":true}'
```
*(Note: GitHub branch protection rules on remote `origin` are configured via GitHub repository settings/API; all repo-level governance templates, CODEOWNERS, and automated policy checks are committed and verified here.)*

## Verification

```bash
npm test --workspace=@medicore/api -- tests/governance.test.ts
```

Captured results are saved in [`test-results.txt`](./test-results.txt).
