# Assessment 06 — FastAPI Clinical Analytics

## Objective
Expose bounded FastAPI operational analytics endpoints for appointment utilization, patient wait-time distribution, lab turnaround performance, synthetic population summaries, and batch dataset ingestion—explicitly excluding any diagnostic or treatment recommendations.

## Endpoints (`services/analytics/app/main.py`)
All `/api/v1/analytics/*` endpoints require `X-Internal-Token` (`ANALYTICS_INTERNAL_TOKEN`) and return structured envelopes with `X-Request-Id` and a non-diagnostic disclaimer:
- `GET /health`, `GET /ready`
- `POST /api/v1/analytics/utilization`
- `POST /api/v1/analytics/wait-times`
- `POST /api/v1/analytics/lab-turnaround`
- `POST /api/v1/analytics/population-report`
- `POST /api/v1/analytics/ingest-report`

## Local Run & Verification

```bash
PYTHONPATH=services/analytics services/analytics/.venv/bin/uvicorn app.main:app --port 8000
PYTHONPATH=services/analytics services/analytics/.venv/bin/pytest -v services/analytics/tests
```

Captured results are saved in [`test-results.txt`](./test-results.txt).
