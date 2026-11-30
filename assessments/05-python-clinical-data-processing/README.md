# Assessment 05 — Python Clinical Data Processing

## Objective
Process synthetic laboratory and appointment datasets, validate units and reference metadata, generate operational reports, handle malformed or missing values safely, and benchmark throughput.

## Module Structure (`services/analytics`)
- `app/processing/validator.py`: Pydantic v2 input models + `REFERENCE_TEST_CATALOG` unit/range/timeline validation (`MALFORMED_RECORD`, `VALIDATION_ERROR`, `UNKNOWN_TEST_CODE`, `INVALID_UNIT`, `OUT_OF_PLAUSIBLE_BOUNDS`, `INVALID_TIMELINE`).
- `app/processing/pipeline.py`: Quarantines invalid rows into `rejected_records` instead of crashing, computes abnormal counts, average lab turnaround minutes, wait times, and department breakdowns.
- `app/processing/benchmark.py`: Processes 5,000 synthetic lab + 5,000 appointment records (10,000 total) and measures throughput (`records/sec`).
- `sample_data/`: Synthetic input fixtures (`synthetic_labs.json`, `synthetic_appointments.json`).

## Setup & Verification

```bash
python3 -m venv services/analytics/.venv
services/analytics/.venv/bin/pip install -r services/analytics/requirements.txt

# Run pytest
PYTHONPATH=services/analytics services/analytics/.venv/bin/pytest services/analytics/tests/test_processing.py

# Run sample CLI report & benchmark
PYTHONPATH=services/analytics services/analytics/.venv/bin/python -m app.processing.pipeline
PYTHONPATH=services/analytics services/analytics/.venv/bin/python -m app.processing.benchmark
```

Captured output and benchmark timings are saved in [`test-results.txt`](./test-results.txt).
