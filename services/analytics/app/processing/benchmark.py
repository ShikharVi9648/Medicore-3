from __future__ import annotations

import time
from .pipeline import process_clinical_datasets


def run_benchmark(sample_size: int = 5000) -> dict[str, float | int]:
    labs = [
        {
            "order_id": f"lab-{i}",
            "patient_id": f"pat-{i % 200}",
            "test_code": "CBC-SYN" if i % 2 == 0 else "LIPID-SYN",
            "value": 13.5 if i % 2 == 0 else 190.0,
            "unit": "g/dL" if i % 2 == 0 else "mg/dL",
            "ordered_at": "2026-11-20T10:00:00Z",
            "verified_at": "2026-11-20T11:30:00Z",
            "status": "COMPLETED",
        }
        for i in range(sample_size)
    ]

    appointments = [
        {
            "appointment_id": f"apt-{i}",
            "provider_id": f"prov-{i % 10}",
            "department_id": "dept-cardio" if i % 2 == 0 else "dept-genmed",
            "scheduled_start": "2026-12-01T09:00:00Z",
            "scheduled_end": "2026-12-01T09:30:00Z",
            "checked_in_at": "2026-12-01T09:08:00Z",
            "status": "COMPLETED",
        }
        for i in range(sample_size)
    ]

    started = time.perf_counter()
    report = process_clinical_datasets(labs, appointments)
    elapsed_ms = round((time.perf_counter() - started) * 1000, 2)

    assert report.valid_lab_records == sample_size
    assert report.valid_appointments == sample_size
    assert report.average_lab_turnaround_minutes == 90.0
    assert report.average_wait_time_minutes == 8.0

    total_records = sample_size * 2
    records_per_sec = round(total_records / max(elapsed_ms / 1000.0, 0.0001), 1)
    return {
        "total_records": total_records,
        "elapsed_ms": elapsed_ms,
        "records_per_sec": records_per_sec,
    }


if __name__ == "__main__":
    print(run_benchmark())
