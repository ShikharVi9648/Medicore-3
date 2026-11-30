# Assessment 12 — Privacy and Workflow Testing

## Objective
Verify appointment collisions, role boundaries across all 7 hospital personas, patient consent revocation/restoration, invalid prescriptions, missing lab data, audit generation, and cross-patient access attempts across backend APIs and frontend workflows.

## Test Suites
- **API Privacy & Workflow Matrix (`apps/api/tests/privacyAndWorkflow.test.ts`)**:
  - Partial/exact appointment collisions (`409`), back-to-back boundary allowance (`201`), and cancelled slot re-use.
  - Real-time consent revocation blocking encounters, lab orders, and FHIR exports (`403`) until re-granted.
  - Invalid prescription validation (`422`), unconsented patient prescription block (`403`), nurse prescription block (`403`), and missing lab result validation (`422`).
  - Cross-patient IDOR attempts and role-matrix denials with verified `DENIED` audit log generation.
- **Frontend Consent Workflow (`apps/web/tests/privacyWorkflow.test.tsx`)**:
  - Exercises `PatientPortalView` consent revocation mutation and UI state update.
- **Python Malformed/Missing Data Tests (`services/analytics/tests/test_processing.py`)**:
  - Verifies missing lab values and bad units are safely quarantined.

## Verification

```bash
npm test
PYTHONPATH=services/analytics services/analytics/.venv/bin/pytest -v services/analytics/tests
```

Captured results are saved in [`test-results.txt`](./test-results.txt).
