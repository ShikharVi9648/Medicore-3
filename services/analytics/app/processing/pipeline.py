from __future__ import annotations

import json
from collections import Counter
from pathlib import Path
from typing import Any
from pydantic import BaseModel

from .validator import (
    REFERENCE_TEST_CATALOG,
    AppointmentRecordInput,
    LabRecordInput,
    RejectedRecord,
    validate_appointment_record,
    validate_lab_record,
)


class OperationalReport(BaseModel):
    total_lab_records: int
    valid_lab_records: int
    rejected_lab_records: int
    abnormal_lab_count: int
    average_lab_turnaround_minutes: float
    total_appointments: int
    valid_appointments: int
    rejected_appointments: int
    appointment_status_breakdown: dict[str, int]
    department_appointment_counts: dict[str, int]
    average_wait_time_minutes: float
    rejected_records: list[RejectedRecord]


def process_clinical_datasets(
    lab_rows: list[Any], appointment_rows: list[Any]
) -> OperationalReport:
    valid_labs: list[LabRecordInput] = []
    rejected: list[RejectedRecord] = []

    for idx, row in enumerate(lab_rows):
        parsed, err = validate_lab_record(row, idx)
        if err:
            rejected.append(err)
        elif parsed:
            valid_labs.append(parsed)

    valid_apts: list[AppointmentRecordInput] = []
    for idx, row in enumerate(appointment_rows):
        parsed, err = validate_appointment_record(row, idx)
        if err:
            rejected.append(err)
        elif parsed:
            valid_apts.append(parsed)

    abnormal_count = 0
    turnarounds: list[float] = []
    for lab in valid_labs:
        ref = REFERENCE_TEST_CATALOG[lab.test_code]
        if lab.value < ref["normal_low"] or lab.value > ref["normal_high"]:
            abnormal_count += 1
        if lab.verified_at:
            turnarounds.append((lab.verified_at - lab.ordered_at).total_seconds() / 60.0)

    status_counts = Counter(apt.status for apt in valid_apts)
    dept_counts = Counter(apt.department_id for apt in valid_apts)

    waits: list[float] = []
    for apt in valid_apts:
        if apt.checked_in_at:
            wait_mins = (apt.checked_in_at - apt.scheduled_start).total_seconds() / 60.0
            waits.append(max(0.0, wait_mins))

    avg_turnaround = round(sum(turnarounds) / len(turnarounds), 2) if turnarounds else 0.0
    avg_wait = round(sum(waits) / len(waits), 2) if waits else 0.0

    return OperationalReport(
        total_lab_records=len(lab_rows),
        valid_lab_records=len(valid_labs),
        rejected_lab_records=sum(1 for r in rejected if r.dataset == "labs"),
        abnormal_lab_count=abnormal_count,
        average_lab_turnaround_minutes=avg_turnaround,
        total_appointments=len(appointment_rows),
        valid_appointments=len(valid_apts),
        rejected_appointments=sum(1 for r in rejected if r.dataset == "appointments"),
        appointment_status_breakdown=dict(status_counts),
        department_appointment_counts=dict(dept_counts),
        average_wait_time_minutes=avg_wait,
        rejected_records=rejected,
    )


def run_cli_report(labs_path: Path, appointments_path: Path) -> OperationalReport:
    lab_rows = json.loads(labs_path.read_text(encoding="utf-8"))
    apt_rows = json.loads(appointments_path.read_text(encoding="utf-8"))
    if not isinstance(lab_rows, list) or not isinstance(apt_rows, list):
        raise ValueError("Input JSON files must contain top-level arrays")
    return process_clinical_datasets(lab_rows, apt_rows)


if __name__ == "__main__":
    base = Path(__file__).resolve().parents[2] / "sample_data"
    report = run_cli_report(
        base / "synthetic_labs.json",
        base / "synthetic_appointments.json",
    )
    print(report.model_dump_json(indent=2))
