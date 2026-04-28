"""
Pydantic schemas for API request/response validation.
"""
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field
from datetime import datetime
from app.db.models import PlatformEnum, SyncStatusEnum, AuthTypeEnum


class ProjectCreate(BaseModel):
    """Schema for creating a new project."""
    name: str
    platform: PlatformEnum
    external_project_id: str
    company_id: Optional[str] = None
    account_id: Optional[str] = None
    hub_id: Optional[str] = None
    base_url: Optional[str] = None
    auth_type: AuthTypeEnum = AuthTypeEnum.OAUTH2_CLIENT_CREDENTIALS
    client_id: Optional[str] = None
    client_secret: Optional[str] = None
    api_key: Optional[str] = None
    enabled_tools: List[str] = Field(default_factory=lambda: ["drawings", "rfis", "submittals"])


class ProjectResponse(BaseModel):
    """Schema for project response."""
    id: str
    name: str
    platform: PlatformEnum
    external_project_id: str
    enabled_tools: List[str]
    last_sync_at: Optional[datetime] = None
    enabled: bool = True
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class ProjectListResponse(BaseModel):
    """Project list entry with latest sync status summary."""
    id: str
    name: str
    platform: PlatformEnum
    external_project_id: str
    enabled_tools: List[str]
    last_sync_at: Optional[datetime] = None
    enabled: bool = True
    last_sync_status: Optional[SyncStatusEnum] = None
    created_at: datetime
    updated_at: datetime


class SyncRequest(BaseModel):
    """Schema for sync request."""
    project_id: str
    tools: Optional[List[str]] = None
    force: bool = False
    sync_now: bool = False
    priority: int = Field(default=5, ge=0, le=10)
    immediate: bool = False


class ToolSyncResult(BaseModel):
    """Result for a single tool sync."""
    tool: str
    status: SyncStatusEnum
    items_synced: int = 0
    items_failed: int = 0
    files_downloaded: int = 0
    bytes_downloaded: int = 0
    error_message: Optional[str] = None


class SyncResponse(BaseModel):
    """Response for sync request."""
    sync_id: str
    project_id: str
    status: SyncStatusEnum
    requested_tools: List[str]
    results: List[ToolSyncResult] = []
    started_at: datetime
    completed_at: Optional[datetime] = None
    duration_seconds: Optional[float] = None


class SyncHistoryResponse(BaseModel):
    """Single sync history entry."""
    id: str
    project_id: str
    status: SyncStatusEnum
    requested_tools: List[str]
    successful_tools: List[str]
    failed_tools: List[str]
    items_synced: int
    items_failed: int
    files_downloaded: int
    started_at: datetime
    completed_at: Optional[datetime] = None
    duration_seconds: Optional[float] = None
    error_message: Optional[str] = None

    class Config:
        from_attributes = True


class SyncJobResponse(BaseModel):
    """Background sync job response model."""
    id: str
    project_id: str
    sync_history_id: Optional[str] = None
    status: SyncStatusEnum
    requested_tools: List[str]
    force_sync: bool = False
    priority: int = 5
    triggered_by: str
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    new_revisions: int = 0
    files_saved: int = 0
    errors_count: int = 0
    error_message: Optional[str] = None
    error_summary: Optional[Dict[str, Any]] = None
    failed_items: List[Dict[str, Any]] = []
    ai_report_generated: bool = False
    ai_report_id: Optional[str] = None
    ai_report_file_path: Optional[str] = None
    ai_report_markdown_path: Optional[str] = None
    ai_report_json_path: Optional[str] = None
    ai_report_excel_path: Optional[str] = None
    ai_report_vision_used: bool = False
    ai_report_vision_model: Optional[str] = None
    ai_report_vision_images_count: int = 0
    ai_report_view_url: Optional[str] = None
    ai_report_download_url: Optional[str] = None

    class Config:
        from_attributes = True


class AIReportResponse(BaseModel):
    """AI report artifact response model."""
    id: str
    project_id: str
    sync_job_id: Optional[str] = None
    report_type: str
    generated_by: str
    template_used: str
    file_path: Optional[str] = None
    markdown_path: Optional[str] = None
    json_path: Optional[str] = None
    excel_path: Optional[str] = None
    json_file_path: Optional[str] = None
    vision_used: bool = False
    vision_model: Optional[str] = None
    vision_images_count: int = 0
    created_at: datetime
    markdown_content: Optional[str] = None
    json_content: Optional[Dict[str, Any]] = None
    excel_download_url: Optional[str] = None

    class Config:
        from_attributes = True


class BatchBidReportRequest(BaseModel):
    """Request payload for batch bid comparison report generation."""
    project_ids: List[str]
    focus_areas: List[str] = Field(default_factory=lambda: ["finishes", "toilet_accessories", "bathroom_accessories"])
    include_drawings: bool = False
    unit_prices: Optional[Dict[str, Any]] = None
    current_only: bool = True


class AIReportListEntryResponse(BaseModel):
    """Compact AI report listing entry."""
    id: str
    project_id: str
    sync_job_id: Optional[str] = None
    report_type: str
    generated_by: str
    template_used: str
    markdown_path: Optional[str] = None
    json_path: Optional[str] = None
    excel_path: Optional[str] = None
    vision_used: bool = False
    vision_model: Optional[str] = None
    vision_images_count: int = 0
    created_at: datetime
    view_url: Optional[str] = None
    download_url: Optional[str] = None

    class Config:
        from_attributes = True


class ProjectSyncStatusResponse(BaseModel):
    """Project sync status with history."""
    project_id: str
    project_name: str
    platform: PlatformEnum
    last_sync_at: Optional[datetime] = None
    enabled: bool = True
    enabled_tools: List[str]
    recent_syncs: List[SyncHistoryResponse] = []
    recent_jobs: List[SyncJobResponse] = []


class FileRecordResponse(BaseModel):
    """Normalized response model for synced file records."""
    id: str
    project_id: str
    tool: str
    item_type: str
    item_id: str
    item_name: str
    file_path: str
    file_name: str
    file_size: int = 0
    file_checksum: Optional[str] = None
    external_id: Optional[str] = None
    revision: Optional[str] = None
    is_current: bool = True
    downloaded_at: Optional[datetime] = None
    platform_updated_at: Optional[datetime] = None
    metadata: Optional[Dict[str, Any]] = None

    class Config:
        from_attributes = True


class FileListResponse(BaseModel):
    """Paginated-like list response for synced files."""
    project_id: str
    total: int
    filters: Dict[str, Any] = {}
    files: List[FileRecordResponse]


class FileHistoryResponse(BaseModel):
    """History response for all revisions of one logical item."""
    project_id: str
    logical_id: str
    total_revisions: int
    revisions: List[FileRecordResponse]


class SyncWorkerHealthResponse(BaseModel):
    """Health payload for sync worker readiness endpoint."""
    status: str
    timestamp: datetime
    queue_mode: str
    available_platforms: List[str]
    scheduler_running: bool = False
    queue_size: int = 0
    worker_count: int = 0
    max_concurrent_syncs: int = 0
    running_jobs: int = 0
    running_job_ids: List[str] = []
    recent_errors_24h: int = 0
    disk_total_bytes: int = 0
    disk_used_bytes: int = 0
    disk_free_bytes: int = 0
    disk_percent_used: float = 0.0
    disk_warning: bool = False


class AuthCallbackRequest(BaseModel):
    """OAuth callback request."""
    code: str
    state: str
    platform: str


class AuthCallbackResponse(BaseModel):
    """OAuth callback response."""
    success: bool
    message: str
    project_id: Optional[str] = None


class HealthCheckResponse(BaseModel):
    """Health check response."""
    status: str
    timestamp: datetime
    version: str = "1.0.0"
    database: str
    available_platforms: List[str]
