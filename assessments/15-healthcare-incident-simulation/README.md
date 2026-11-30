# Assessment 15 — Healthcare Incident Simulation

## Objective
Investigate and demonstrate safe detection, containment, remediation, and regression testing for five production-style healthcare incidents:
1. Unauthorized clinical record access (`INC-01`)
2. Overlapping doctor appointment conflict (`INC-02`)
3. Delayed / failed patient notifications (`INC-03`)
4. Database outage (`INC-04`)
5. Incorrect lab result association (`INC-05`)

## Deliverables
- **Incident Postmortem & Evidence**: [`INCIDENT-REPORT.md`](./INCIDENT-REPORT.md)
- **Automated Incident Regression Suite**: [`apps/api/tests/incidentSimulation.test.ts`](../../apps/api/tests/incidentSimulation.test.ts)
- **Hardened Guards**:
  - `expectedPatientId` / `expectedTestCode` verification and completed-result overwrite protection in [`apps/api/src/routes/labsRoutes.ts`](../../apps/api/src/routes/labsRoutes.ts)
  - Readiness dependency failure handling (`503 DEPENDENCY_UNAVAILABLE`) in [`apps/api/src/app.ts`](../../apps/api/src/app.ts)
- **Captured Test Results**: [`test-results.txt`](./test-results.txt)

## Verification

```bash
npm run build --workspace=@medicore/shared
npm run typecheck
npm test
PYTHONPATH=services/analytics services/analytics/.venv/bin/pytest -v services/analytics/tests
```
