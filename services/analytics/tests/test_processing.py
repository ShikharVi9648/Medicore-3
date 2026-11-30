from __future__ import annotations

from pathlib import Path
from app.processing.benchmark import run_benchmark
from app.processing.pipeline import process_clinical_datasets, run_cli_report


def test_processes_valid_synthetic_labs_and_appointments() -> None:
    labs = [
        {
            "order_id": "lab-100",
            "patient_id": "pat-001",
            "test_code": "CBC-SYN",
            "value": 14.2,
            "unit": "g/dL",
            "ordered_at": "2026-11-20T10:00:00Z",
            "verified_at": "2026-11-20T11:00:00Z",
            "status": "COMPLETED",
        },
        {
            "order_id": "lab-101",
            "patient_id": "pat-002",
            "test_code": "LIPID-SYN",
            "value": 240.0,
            "unit": "mg/dL",
            "ordered_at": "2026-11-20T10:00:00Z",
            "verified_at": "2026-11-20T12:00:00Z",
            "status": "COMPLETED",
        },
    ]
    appointments = [
        {
            "appointment_id": "apt-100",
            "provider_id": "prov-001",
            "department_id": "dept-cardio",
            "scheduled_start": "2026-12-01T09:00:00Z",
            "scheduled_end": "2026-12-01T09:30:00Z",
            "checked_in_at": "2026-12-01T09:10:00Z",
            "status": "COMPLETED",
        }
    ]

    report = process_clinical_datasets(labs, appointments)
    assert report.valid_lab_records == 2
    assert report.rejected_lab_records == 0
    assert report.abnormal_lab_count == 1
    assert report.average_lab_turnaround_minutes == 90.0
    assert report.valid_appointments == 1
    assert report.average_wait_time_minutes == 10.0


def test_quarantines_invalid_units_unknown_tests_and_malformed_rows_safely() -> None:
    labs = [
        "not-a-dict",
        {
            "order_id": "lab-bad-unit",
            "patient_id": "pat-001",
            "test_code": "CBC-SYN",
            "value": 13.5,
            "unit": "mg/dL",  # wrong unit for CBC-SYN
            "ordered_at": "2026-11-20T10:00:00Z",
            "status": "COMPLETED",
        },
        {
            "order_id": "lab-unknown",
            "patient_id": "pat-001",
            "test_code": "UNKNOWN-999",
            "value": 10.0,
            "unit": "g/dL",
            "ordered_at": "2026-11-20T10:00:00Z",
            "status": "COMPLETED",
        },
        {
            "order_id": "lab-bad-timeline",
            "patient_id": "pat-001",
            "test_code": "TSH-SYN",
            "value": 2.0,
            "unit": "mIU/L",
            "ordered_at": "2026-11-20T12:00:00Z",
            "verified_at": "2026-11-20T11:00:00Z",
            "status": "COMPLETED",
        },
    ]
    appointments = [
        {
            "appointment_id": "apt-bad-window",
            "provider_id": "prov-001",
            "department_id": "dept-cardio",
            "scheduled_start": "2026-12-01T10:00:00Z",
            "scheduled_end": "2026-12-01T09:30:00Z",
            "status": "SCHEDULED",
        }
    ]

    report = process_clinical_datasets(labs, appointments)
    assert report.valid_lab_records == 0
    assert report.rejected_lab_records == 4
    assert report.rejected_appointments == 1
    codes = {r.error_code for r in report.rejected_records}
    assert {"MALFORMED_RECORD", "INVALID_UNIT", "UNKNOWN_TEST_CODE", "INVALID_TIMELINE", "VALIDATION_ERROR"} <= codes


def test_sample_dataset_pipeline_and_benchmark() -> None:
    sample_dir = Path(__file__).resolve().parents[1] / "sample_data"
    report = run_cli_report(
        sample_dir / "synthetic_labs.json",
        sample_dir / "synthetic_appointments.json",
    )
    assert report.valid_lab_records == 2
    assert report.rejected_lab_records == 2
    assert report.valid_appointments == 2
    assert report.rejected_appointments == 1

    bench = run_benchmark(sample_size=2000)
    assert bench["total_records"] == 4000
    assert bench["elapsed_ms"] < 5000
