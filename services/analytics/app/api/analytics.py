from __future__ import annotations

import os
from collections import Counter, defaultdict
from typing import Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Request

from app.processing.pipeline import process_clinical_datasets
from .schemas import (
    DatasetIngestionRequest,
    LabTurnaroundRequest,
    PopulationReportRequest,
    UtilizationRequest,
    WaitTimeRequest,
)

router = APIRouter(prefix="/api/v1/analytics", tags=["Clinical Analytics"])


def verify_internal_token(
    x_internal_token: Optional[str] = Header(default=None, alias="X-Internal-Token"),
) -> str:
    expected = os.getenv("ANALYTICS_INTERNAL_TOKEN", "medicore-dev-analytics-token")
    if not x_internal_token or x_internal_token != expected:
        raise HTTPException(
            status_code=401,
            detail="Missing or invalid internal analytics service token",
        )
    return x_internal_token


def envelope(request: Request, data: dict) -> dict:
    return {
        "success": True,
        "data": data,
        "meta": {
            "requestId": getattr(request.state, "request_id", "unknown"),
            "disclaimer": "Operational synthetic analytics only; does not generate medical diagnoses or treatment recommendations.",
        },
    }


@router.post("/utilization", dependencies=[Depends(verify_internal_token)])
def compute_utilization(payload: UtilizationRequest, request: Request) -> dict:
    active_minutes = sum(
        a.duration_minutes for a in payload.appointments if a.status != "CANCELLED"
    )
    cancelled_count = sum(1 for a in payload.appointments if a.status == "CANCELLED")
    completed_count = sum(1 for a in payload.appointments if a.status == "COMPLETED")

    by_dept: dict[str, int] = defaultdict(int)
    for apt in payload.appointments:
        if apt.status != "CANCELLED":
            by_dept[apt.department_id] += apt.duration_minutes

    utilization_pct = round(
        min(100.0, (active_minutes / payload.total_available_minutes) * 100.0), 2
    )

    return envelope(
        request,
        {
            "total_appointments": len(payload.appointments),
            "active_booked_minutes": active_minutes,
            "total_available_minutes": payload.total_available_minutes,
            "utilization_percent": utilization_pct,
            "completed_count": completed_count,
            "cancelled_count": cancelled_count,
            "booked_minutes_by_department": dict(by_dept),
        },
    )


@router.post("/wait-times", dependencies=[Depends(verify_internal_token)])
def compute_wait_times(payload: WaitTimeRequest, request: Request) -> dict:
    waits: list[float] = []
    by_dept: dict[str, list[float]] = defaultdict(list)

    for apt in payload.appointments:
        wait_mins = max(
            0.0, (apt.checked_in_at - apt.scheduled_start).total_seconds() / 60.0
        )
        waits.append(wait_mins)
        by_dept[apt.department_id].append(wait_mins)

    sorted_waits = sorted(waits)
    p95_idx = min(len(sorted_waits) - 1, int(0.95 * (len(sorted_waits) - 1)))

    return envelope(
        request,
        {
            "sample_count": len(waits),
            "average_wait_minutes": round(sum(waits) / len(waits), 2),
            "min_wait_minutes": round(sorted_waits[0], 2),
            "p95_wait_minutes": round(sorted_waits[p95_idx], 2),
            "max_wait_minutes": round(sorted_waits[-1], 2),
            "department_average_minutes": {
                dept: round(sum(vals) / len(vals), 2)
                for dept, vals in by_dept.items()
            },
        },
    )


@router.post("/lab-turnaround", dependencies=[Depends(verify_internal_token)])
def compute_lab_turnaround(payload: LabTurnaroundRequest, request: Request) -> dict:
    turnarounds: list[float] = []
    by_priority: dict[str, list[float]] = defaultdict(list)
    flags = Counter(order.abnormal_flag for order in payload.orders)

    for order in payload.orders:
        mins = (order.verified_at - order.ordered_at).total_seconds() / 60.0
        turnarounds.append(mins)
        by_priority[order.priority].append(mins)

    return envelope(
        request,
        {
            "completed_orders": len(payload.orders),
            "average_turnaround_minutes": round(sum(turnarounds) / len(turnarounds), 2),
            "max_turnaround_minutes": round(max(turnarounds), 2),
            "average_by_priority_minutes": {
                prio: round(sum(vals) / len(vals), 2)
                for prio, vals in by_priority.items()
            },
            "abnormal_flag_distribution": dict(flags),
        },
    )


@router.post("/population-report", dependencies=[Depends(verify_internal_token)])
def compute_population_report(
    payload: PopulationReportRequest, request: Request
) -> dict:
    age_bands: Counter[str] = Counter()
    plans: Counter[str] = Counter()
    consented = 0

    for pat in payload.patients:
        age = (payload.as_of_date - pat.date_of_birth).days // 365
        if age < 18:
            age_bands["0-17"] += 1
        elif age < 35:
            age_bands["18-34"] += 1
        elif age < 55:
            age_bands["35-54"] += 1
        else:
            age_bands["55+"] += 1

        plans[pat.insurance_plan] += 1
        if pat.consent_granted:
            consented += 1

    total = len(payload.patients)
    return envelope(
        request,
        {
            "total_synthetic_patients": total,
            "consent_granted_count": consented,
            "consent_adoption_percent": round((consented / total) * 100.0, 2),
            "age_band_distribution": dict(age_bands),
            "insurance_plan_distribution": dict(plans),
        },
    )


@router.post("/ingest-report", dependencies=[Depends(verify_internal_token)])
def ingest_and_report(payload: DatasetIngestionRequest, request: Request) -> dict:
    report = process_clinical_datasets(payload.labs, payload.appointments)
    return envelope(request, report.model_dump())
