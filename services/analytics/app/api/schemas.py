from __future__ import annotations

from datetime import date, datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator


class UtilizationAppointmentItem(BaseModel):
    appointment_id: str = Field(min_length=1)
    provider_id: str = Field(min_length=1)
    department_id: str = Field(min_length=1)
    duration_minutes: int = Field(gt=0, le=480)
    status: Literal["SCHEDULED", "CHECKED_IN", "IN_PROGRESS", "COMPLETED", "CANCELLED"]


class UtilizationRequest(BaseModel):
    total_available_minutes: int = Field(gt=0)
    appointments: list[UtilizationAppointmentItem]


class WaitTimeAppointmentItem(BaseModel):
    appointment_id: str = Field(min_length=1)
    department_id: str = Field(min_length=1)
    scheduled_start: datetime
    checked_in_at: datetime

    @field_validator("checked_in_at")
    @classmethod
    def check_reasonable_checkin(cls, value: datetime) -> datetime:
        return value


class WaitTimeRequest(BaseModel):
    appointments: list[WaitTimeAppointmentItem] = Field(min_length=1)


class LabTurnaroundItem(BaseModel):
    order_id: str = Field(min_length=1)
    test_code: str = Field(min_length=2)
    priority: Literal["ROUTINE", "URGENT"]
    ordered_at: datetime
    verified_at: datetime
    abnormal_flag: Literal["NORMAL", "HIGH", "LOW", "CRITICAL"]

    @field_validator("verified_at")
    @classmethod
    def check_verified_after_ordered(cls, value: datetime, info: object) -> datetime:
        data = getattr(info, "data", {})
        ordered = data.get("ordered_at")
        if ordered and value < ordered:
            raise ValueError("verified_at must not precede ordered_at")
        return value


class LabTurnaroundRequest(BaseModel):
    orders: list[LabTurnaroundItem] = Field(min_length=1)


class SyntheticPopulationPatient(BaseModel):
    patient_id: str = Field(min_length=1)
    date_of_birth: date
    insurance_plan: str = Field(min_length=2)
    consent_granted: bool


class PopulationReportRequest(BaseModel):
    as_of_date: date = Field(default_factory=lambda: date(2026, 11, 30))
    patients: list[SyntheticPopulationPatient] = Field(min_length=1)


class DatasetIngestionRequest(BaseModel):
    labs: list[object]
    appointments: list[object]
    notes: Optional[str] = None
