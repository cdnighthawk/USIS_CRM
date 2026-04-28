"""Documentation-only change order domain model.

This backend uses psycopg2 + SQL migrations rather than a live ORM, so these
aclasses document the expected table shape for the Change Order automation
workflow.
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from datetime import datetime
from typing import Any, Dict, List, Optional


class ChangeOrderStatus(str, Enum):
    DRAFT = 'DRAFT'
    SUBMITTED = 'SUBMITTED'
    APPROVED = 'APPROVED'


@dataclass
class ChangeOrder:
    id: int
    co_number: str
    project_id: Optional[int]
    lead_bid_id: Optional[int]
    title: Optional[str]
    status: ChangeOrderStatus
    ai_trigger_id: Optional[int]
    original_amount: float
    revised_amount: float
    reason: Dict[str, Any]
    line_item_changes: List[Dict[str, Any]]
    created_by: Optional[int]
    updated_by: Optional[int]
    created_at: Optional[datetime]
    updated_at: Optional[datetime]


@dataclass
class ChangeOrderLineItem:
    id: int
    change_order_id: int
    description: Optional[str]
    quantity: float
    unit_price: float
    extended_amount: float
    job_cost_code_id: Optional[int]
    metadata: Optional[Dict[str, Any]]


@dataclass
class ChangeOrderAuditLog:
    id: int
    change_order_id: int
    actor_user_id: Optional[int]
    actor_email: Optional[str]
    action: str
    metadata: Optional[Dict[str, Any]]
    created_at: Optional[datetime]
