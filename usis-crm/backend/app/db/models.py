"""Lightweight model definitions for backend domain entities.

Note: This backend currently uses psycopg2 + SQL migrations (not SQLAlchemy ORM).
These dataclasses document expected table shapes used by the API layer.
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Optional
from datetime import datetime


class AITaskType(str, Enum):
    BID_ITEM_EXTRACTION = "bid_item_extraction"
    REVISION_COMPARISON = "revision_comparison"
    GENERAL_QUERY = "general_query"
    SUBMITTAL_GENERATION = "submittal_generation"


@dataclass
class AITemplate:
    id: int
    name: str
    description: Optional[str]
    system_prompt: str
    user_prompt_template: str
    task_type: AITaskType
    is_default: bool
    version: int
    created_by: Optional[int]
    updated_by: Optional[int]
    project_id: Optional[int]
    created_at: Optional[datetime]
    updated_at: Optional[datetime]


@dataclass
class Drawing:
    id: int
    project_id: int
    sheet_number: str
    title: Optional[str]
    revision: str
    discipline: Optional[str]
    drawing_set: Optional[str]
    file_path: str
    status: str
    date_authorized: Optional[datetime]
    date_received: Optional[datetime]
    uploaded_at: Optional[datetime]


@dataclass
class Annotation:
    id: int
    drawing_id: int
    user_id: Optional[int]
    page: int
    type: Optional[str]
    data: Optional[dict]
    is_published: bool
    created_at: Optional[datetime]


# ---------------------------------------------------------------------------
# Certified Payroll (Davis-Bacon / California DIR eCPR)
# Note: psycopg2 raw SQL backend – these are documentation-only dataclasses.
# ---------------------------------------------------------------------------

@dataclass
class PayrollEmployee:
    id: int
    project_id: int
    name: str
    ssn_last4: Optional[str]
    address: Optional[str]
    union_affiliation: Optional[str]
    classifications: Optional[list]  # [{"code": "Laborer", "rate": 45.00, "fringe_rate": 12.50}]
    is_active: bool
    created_at: Optional[datetime]


@dataclass
class PayrollPeriod:
    id: int
    project_id: int
    payroll_number: Optional[int]
    week_ending: Optional[datetime]   # stored as DATE in PostgreSQL
    status: str                        # Draft | Certified | Submitted
    certified_by: Optional[int]        # FK → users.id
    certified_at: Optional[datetime]
    notes: Optional[str]
    created_at: Optional[datetime]


@dataclass
class PayrollEntry:
    id: int
    payroll_period_id: int
    employee_id: int
    classification: Optional[str]
    hours: Optional[dict]   # {"mon_st": 8, "mon_ot": 0, "tue_st": 8, ...}
    straight_hours: float
    ot_hours: float
    hourly_rate: float
    ot_rate: float
    fringe_rate: float
    gross_pay: float
    fringe_amount: float
    deductions: float
    net_pay: float
    withholding_exemptions: int
    notes: Optional[str]
    updated_at: Optional[datetime]


@dataclass
class PayrollPrevailingRate:
    id: int
    project_id: Optional[int]
    classification: str
    straight_rate: float
    ot_rate: Optional[float]
    fringe_rate: float
    effective_date: Optional[datetime]
    notes: Optional[str]
    created_at: Optional[datetime]
