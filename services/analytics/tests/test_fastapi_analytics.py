from __future__ import annotations

import time
from fastapi.testclient import TestClient
from app.main import create_app

client = TestClient(create_app())
HEADERS = {"X-Internal-Token": "medicore-dev-analytics-token"}


def test_health_and_internal_token_authorization() -> None:
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["data"]["status"] == "ok"

    # Missing internal token must fail with 401
    unauth = client.post(
        "/api/v1/analytics/utilization",
        json={"total_available_minutes": 100, "appointments": []},
    )
    assert unauth.status_code == 401
    assert unauth.json()["error"]["code"] == "UNAUTHORIZED"


def test_utilization_wait_time_lab_turnaround_and_population_endpoints() -> None:
    util = client.post(
        "/api/v1/analytics/utilization",
        headers=HEADERS,
        json={
            "total_available_minutes": 120,
            "appointments": [
                {
                    "appointment_id": "apt-1",
                    "provider_id": "prov-001",
                    "department_id": "dept-cardio",
                    "duration_minutes": 30,
                    "status": "COMPLETED",
                },
                {
                    "appointment_id": "apt-2",
                    "provider_id": "prov-001",
                    "department_id": "dept-cardio",
                    "duration_minutes": 30,
                    "status": "CANCELLED",
                },
            ],
        },
    )
    assert util.status_code == 200
    assert util.json()["data"]["utilization_percent"] == 25.0
    assert util.json()["data"]["cancelled_count"] == 1
    assert "does not generate medical diagnoses" in util.json()["meta"]["disclaimer"]

    waits = client.post(
        "/api/v1/analytics/wait-times",
        headers=HEADERS,
        json={
            "appointments": [
                {
                    "appointment_id": "apt-1",
                    "department_id": "dept-cardio",
                    "scheduled_start": "2026-12-01T09:00:00Z",
                    "checked_in_at": "2026-12-01T09:05:00Z",
                },
                {
                    "appointment_id": "apt-2",
                    "department_id": "dept-cardio",
                    "scheduled_start": "2026-12-01T10:00:00Z",
                    "checked_in_at": "2026-12-01T10:15:00Z",
                },
            ]
        },
    )
    assert waits.status_code == 200
    assert waits.json()["data"]["average_wait_minutes"] == 10.0

    labs = client.post(
        "/api/v1/analytics/lab-turnaround",
        headers=HEADERS,
        json={
            "orders": [
                {
                    "order_id": "lab-1",
                    "test_code": "CBC-SYN",
                    "priority": "ROUTINE",
                    "ordered_at": "2026-11-20T10:00:00Z",
                    "verified_at": "2026-11-20T11:30:00Z",
                    "abnormal_flag": "NORMAL",
                },
                {
                    "order_id": "lab-2",
                    "test_code": "LIPID-SYN",
                    "priority": "URGENT",
                    "ordered_at": "2026-11-20T10:00:00Z",
                    "verified_at": "2026-11-20T10:30:00Z",
                    "abnormal_flag": "HIGH",
                },
            ]
        },
    )
    assert labs.status_code == 200
    assert labs.json()["data"]["average_turnaround_minutes"] == 60.0

    pop = client.post(
        "/api/v1/analytics/population-report",
        headers=HEADERS,
        json={
            "as_of_date": "2026-11-30",
            "patients": [
                {
                    "patient_id": "pat-1",
                    "date_of_birth": "1988-04-12",
                    "insurance_plan": "Sandbox Gold",
                    "consent_granted": True,
                },
                {
                    "patient_id": "pat-2",
                    "date_of_birth": "1960-01-10",
                    "insurance_plan": "Sandbox Silver",
                    "consent_granted": False,
                },
            ],
        },
    )
    assert pop.status_code == 200
    assert pop.json()["data"]["consent_adoption_percent"] == 50.0


def test_validation_error_and_api_latency_benchmark() -> None:
    bad = client.post(
        "/api/v1/analytics/utilization",
        headers=HEADERS,
        json={"total_available_minutes": 0, "appointments": []},
    )
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "VALIDATION_ERROR"
    assert "stack" not in bad.json()["error"]

    # Benchmark 50 consecutive utilization API calls
    started = time.perf_counter()
    for _ in range(50):
        resp = client.post(
            "/api/v1/analytics/utilization",
            headers=HEADERS,
            json={"total_available_minutes": 60, "appointments": []},
        )
        assert resp.status_code == 200
    elapsed_ms = (time.perf_counter() - started) * 1000
    assert elapsed_ms < 2000
