"""Documentation-only models for punch list and safety compliance.

This backend continues to use Flask + psycopg2 raw SQL. These dataclasses
capture the expected table shapes for punch items, daily safety logs, and
AI-generated compliance findings.

The shape mirrors the earlier aiReviewBus / DrawingViewer / ChangeOrder
patterns so punch items can be created from local AI photo review and then
linked back into project, lead, and vendor workflows.
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from datetime import datetime
from typing import Any, Dict, Optional


class PunchItemStatus(str, Enum):
    OPEN = 'OPEN'
    IN_PROGRESS = 'IN_PROGRESS'
    RESOLVED = 'RESOLVED'


class PunchItemSeverity(str, Enum):
    CRITICAL = 'critical'
    MAJOR = 'major'
    MINOR = 'minor'
    OBSERVATION = 'observation'


@dataclass
class PunchItem:
    id: int
    punch_number: str
    project_id: int
    lead_bid_id: Optional[int]
    change_order_id: Optional[int]
    ai_review_id: Optional[int]
    source_type: str
    title: Optional[str]
    status: PunchItemStatus
    severity: PunchItemSeverity
    trade_type: Optional[str]
    trade_name: Optional[str]
    location: Optional[str]
    sheet_number: Optional[str]
    description: str
    assigned_company_id: Optional[int]
    assigned_contact_id: Optional[int]
    due_date: Optional[datetime]
    resolved_at: Optional[datetime]
    resolution_notes: Optional[str]
    photos: Dict[str, Any]
    ai_summary: Dict[str, Any]
    created_from_ai: bool
    vendor_visible: bool
    created_by: Optional[int]
    updated_by: Optional[int]
    created_at: Optional[datetime]
    updated_at: Optional[datetime]


@dataclass
class PunchItemAuditLog:
    id: int
    punch_item_id: int
    actor_user_id: Optional[int]
    actor_email: Optional[str]
    action: str
    metadata: Dict[str, Any]
    created_at: Optional[datetime]


@dataclass
class DailySafetyLog:
    id: int
    project_id: int
    log_date: datetime
    weather: Optional[str]
    crew_count: Optional[int]
    notes: Optional[str]
    ai_summary: Dict[str, Any]
    created_by: Optional[int]
    created_at: Optional[datetime]
    updated_at: Optional[datetime]
