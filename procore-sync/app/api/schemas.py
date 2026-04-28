"""
Pydantic schemas for API requests and responses.
"""
from pydantic import BaseModel, Field
from typing import Optional, List, Literal
from datetime import datetime


class SyncRequest(BaseModel):
    """Request to trigger a sync."""
    project_id: int = Field(..., description="Procore project ID")
    tools: List[Literal["drawings", "specifications", "rfis", "submittals"]] = Field(
        default=["drawings", "specifications", "rfis", "submittals"],
        description="Tools to sync"
    )
    since: Optional[datetime] = Field(None, description="Only sync items updated after this timestamp")
    force: bool = Field(False, description="Force re-download even if already synced")


class SyncResponse(BaseModel):
    """Response from sync endpoint."""
    success: bool
    sync_id: str
    project_id: int
    tools: List[str]
    started_at: datetime
    status: Literal["pending", "in_progress", "completed", "failed"] = "pending"
    results: Optional[dict] = None
    error: Optional[str] = None


class SyncStatusItem(BaseModel):
    """Status of a single tool sync."""
    tool: str
    last_sync: Optional[datetime] = None
    items_found: Optional[int] = None
    items_processed: Optional[int] = None
    items_failed: Optional[int] = None
    status: Optional[str] = None


class SyncStatusResponse(BaseModel):
    """Get sync status for a project."""
    project_id: int
    last_full_sync: Optional[datetime] = None
    syncs: List[SyncStatusItem]


class AuthCallbackRequest(BaseModel):
    """OAuth callback with authorization code."""
    code: str
    state: Optional[str] = None


class AuthCallbackResponse(BaseModel):
    """OAuth callback response."""
    success: bool
    message: str
    expires_in: Optional[int] = None
