"""Documentation-only lead/bid domain model for the CRM layer.

This backend uses psycopg2 + SQL migrations rather than a live SQLAlchemy ORM,
so these dataclasses describe the expected table shape for the lead/bid module.
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from datetime import datetime
from typing import Any, Dict, List, Optional


class BidStatus(str, Enum):
    INVITED = "INVITED"
    SUBMITTED = "SUBMITTED"
    AWARDED = "AWARDED"
    LOST = "LOST"


@dataclass
class LeadBid:
    id: int
    lead_number: str
    title: Optional[str]
    client_name: Optional[str]
    gc_company_id: Optional[int]
    gc_contact_id: Optional[int]
    project_id: Optional[int]
    bid_status: BidStatus
    estimated_value: float
    win_probability: float
    due_date: Optional[datetime]
    submitted_at: Optional[datetime]
    awarded_at: Optional[datetime]
    lost_at: Optional[datetime]
    is_government_project: bool
    is_prevailing_wage: bool
    requires_dbe: bool
    requires_bonds: bool
    attached_drawings: List[Dict[str, Any]]
    scope_notes: Optional[str]
    ai_review_summary: Dict[str, Any]
    ai_review_annotation_id: Optional[int]
    created_at: Optional[datetime]
    updated_at: Optional[datetime]


@dataclass
class LeadBidAuditLog:
    id: int
    lead_id: int
    actor_user_id: Optional[int]
    actor_email: Optional[str]
    action: str
    metadata: Optional[Dict[str, Any]]
    created_at: Optional[datetime]
