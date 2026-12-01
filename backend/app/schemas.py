from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class CompanySummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    industry: str
    city: str
    district: str
    pincode: str
    annual_revenue: float
    is_prospect: bool


class ReviewDecision(BaseModel):
    status: Literal["approved", "rejected"]
    acknowledge_conflicts: bool = False
    reason: str | None = Field(default=None, max_length=500)


class ActivityItem(BaseModel):
    event_type: str
    detail: str
    occurred_at: datetime
    source_record_id: str
