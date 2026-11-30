from __future__ import annotations

from datetime import datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, ValidationError, field_validator


REFERENCE_TEST_CATALOG: dict[str, dict[str, Any]] = {
    "CBC-SYN": {
        "allowed_units": {"g/dL"},
        "min_val": 4.0,
        "max_val": 22.0,
        "normal_low": 12.0,
        "normal_high": 15.5,
    },
    "LIPID-SYN": {
        "allowed_units": {"mg/dL"},
        "min_val": 50.0,
        "max_val": 600.0,
        "normal_low": 0.0,
        "normal_high": 199.9,
    },
    "TSH-SYN": {
        "allowed_units": {"mIU/L"},
        "min_val": 0.01,
        "max_val": 50.0,
        "normal_low": 0.4,
        "normal_high": 4.5,
    },
    "BMP-SYN": {
        "allowed_units": {"mmol/L", "mg/dL"},
        "min_val": 1.0,
        "max_val": 500.0,
        "normal_low": 3.5,
        "normal_high": 145.0,
    },
}


class LabRecordInput(BaseModel):
    order_id: str = Field(min_length=1, max_length=64)
    patient_id: str = Field(min_length=1, max_length=64)
    test_code: str = Field(min_length=2, max_length=32)
    value: float
    unit: str = Field(min_length=1, max_length=32)
    ordered_at: datetime
    verified_at: Optional[datetime] = None
    status: Literal["ORDERED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]


class AppointmentRecordInput(BaseModel):
    appointment_id: str = Field(min_length=1, max_length=64)
    provider_id: str = Field(min_length=1, max_length=64)
    department_id: str = Field(min_length=1, max_length=64)
    scheduled_start: datetime
    scheduled_end: datetime
    checked_in_at: Optional[datetime] = None
    status: Literal["SCHEDULED", "CHECKED_IN", "IN_PROGRESS", "COMPLETED", "CANCELLED"]

    @field_validator("scheduled_end")
    @classmethod
    def validate_end_after_start(cls, value: datetime, info: Any) -> datetime:
        start = info.data.get("scheduled_start")
        if start and value <= start:
            raise ValueError("scheduled_end must be after scheduled_start")
        return value


class RejectedRecord(BaseModel):
    index: int
    record_id: Optional[str] = None
    dataset: Literal["labs", "appointments"]
    error_code: str
    message: str


def validate_lab_record(
    raw: Any, index: int
) -> tuple[Optional[LabRecordInput], Optional[RejectedRecord]]:
    if not isinstance(raw, dict):
        return None, RejectedRecord(
            index=index,
            dataset="labs",
            error_code="MALFORMED_RECORD",
            message="Lab record must be a JSON object",
        )

    record_id = str(raw.get("order_id")) if raw.get("order_id") is not None else None

    try:
        parsed = LabRecordInput.model_validate(raw)
    except ValidationError as exc:
        first_err = exc.errors()[0]
        field = ".".join(str(p) for p in first_err.get("loc", [])) or "record"
        return None, RejectedRecord(
            index=index,
            record_id=record_id,
            dataset="labs",
            error_code="VALIDATION_ERROR",
            message=f"Invalid field '{field}': {first_err.get('msg')}",
        )

    catalog_entry = REFERENCE_TEST_CATALOG.get(parsed.test_code)
    if catalog_entry is None:
        return None, RejectedRecord(
            index=index,
            record_id=parsed.order_id,
            dataset="labs",
            error_code="UNKNOWN_TEST_CODE",
            message=f"Unsupported synthetic test_code '{parsed.test_code}'",
        )

    if parsed.unit not in catalog_entry["allowed_units"]:
        return None, RejectedRecord(
            index=index,
            record_id=parsed.order_id,
            dataset="labs",
            error_code="INVALID_UNIT",
            message=f"Unit '{parsed.unit}' incompatible with test '{parsed.test_code}'",
        )

    if not (catalog_entry["min_val"] <= parsed.value <= catalog_entry["max_val"]):
        return None, RejectedRecord(
            index=index,
            record_id=parsed.order_id,
            dataset="labs",
            error_code="OUT_OF_PLAUSIBLE_BOUNDS",
            message=f"Value {parsed.value} outside plausible synthetic range",
        )

    if parsed.verified_at and parsed.verified_at < parsed.ordered_at:
        return None, RejectedRecord(
            index=index,
            record_id=parsed.order_id,
            dataset="labs",
            error_code="INVALID_TIMELINE",
            message="verified_at cannot precede ordered_at",
        )

    return parsed, None


def validate_appointment_record(
    raw: Any, index: int
) -> tuple[Optional[AppointmentRecordInput], Optional[RejectedRecord]]:
    if not isinstance(raw, dict):
        return None, RejectedRecord(
            index=index,
            dataset="appointments",
            error_code="MALFORMED_RECORD",
            message="Appointment record must be a JSON object",
        )

    record_id = (
        str(raw.get("appointment_id"))
        if raw.get("appointment_id") is not None
        else None
    )

    try:
        parsed = AppointmentRecordInput.model_validate(raw)
    except ValidationError as exc:
        first_err = exc.errors()[0]
        field = ".".join(str(p) for p in first_err.get("loc", [])) or "record"
        return None, RejectedRecord(
            index=index,
            record_id=record_id,
            dataset="appointments",
            error_code="VALIDATION_ERROR",
            message=f"Invalid field '{field}': {first_err.get('msg')}",
        )

    return parsed, None
