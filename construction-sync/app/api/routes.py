"""
FastAPI REST API routes for multi-platform construction sync service.
Handles project management, sync triggering, status monitoring, and authentication.
"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse, FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import or_
from typing import List, Optional, Dict, Any, Iterable, Tuple
from datetime import datetime, timedelta
import uuid
import mimetypes
import re
import shutil
import json
from pathlib import Path

from app.db.session import get_db
from app.db.models import (
    Project, SyncHistory, SyncStatusEnum, PlatformEnum,
    SyncedFile, SyncJob, AIReport
)
from app.services.registry import service_registry
from app.jobs.scheduler import get_sync_scheduler
from app.core.logging_config import get_logger
from app.core.logging import get_sync_logger
from app.core.errors import classify_exception
from app.core.config import settings
from app.storage.manager import get_storage_manager
from app.api.schemas import (
    ProjectCreate, ProjectResponse, SyncRequest, SyncResponse,
    ProjectSyncStatusResponse, SyncHistoryResponse, ToolSyncResult,
    HealthCheckResponse, ProjectListResponse, FileRecordResponse,
    FileListResponse, FileHistoryResponse, SyncWorkerHealthResponse,
    SyncJobResponse, AIReportResponse, BatchBidReportRequest, AIReportListEntryResponse,
)
from app.services.ai_reports import generate_batch_bid_report

logger = get_logger(__name__)
router = APIRouter(prefix="/api", tags=["construction-sync"])


# ============================================================================
# PROJECT MANAGEMENT ENDPOINTS
# ============================================================================


def _assert_project_read_access(request: Request, project_id: str) -> None:
    """Validate read permission for project-scoped file endpoints.

    Access behavior:
    - If `X-Project-Access` header is absent: allow (development-friendly default).
    - If present: must include `*` or the requested `project_id`.

    Header examples:
    - X-Project-Access: *
    - X-Project-Access: project-a,project-b,project-c
    """
    access_header = request.headers.get("X-Project-Access")
    if not access_header:
        logger.warning(
            "Permission header missing; allowing read access by default",
            project_id=project_id,
            endpoint=str(request.url.path),
        )
        return

    allowed = {token.strip() for token in access_header.split(",") if token.strip()}
    if "*" in allowed or project_id in allowed:
        logger.info(
            "Project read access granted",
            project_id=project_id,
            endpoint=str(request.url.path),
        )
        return

    logger.warning(
        "Project read access denied",
        project_id=project_id,
        endpoint=str(request.url.path),
        allowed_projects=list(allowed),
    )
    raise HTTPException(status_code=403, detail="Access denied for requested project")


def _to_file_record_response(record: SyncedFile) -> FileRecordResponse:
    """Map ORM `SyncedFile` to API schema."""
    return FileRecordResponse(
        id=record.id,
        project_id=record.project_id,
        tool=str(record.tool),
        item_type=record.item_type,
        item_id=record.item_id,
        item_name=record.item_name,
        file_path=record.file_path,
        file_name=record.file_name,
        file_size=record.file_size or 0,
        file_checksum=record.file_checksum,
        external_id=record.external_id,
        revision=record.revision,
        is_current=bool(record.is_current),
        downloaded_at=record.downloaded_at,
        platform_updated_at=record.platform_updated_at,
        metadata=record.metadata,
    )


def _to_sync_job_response(
    job: SyncJob,
    sync_history: Optional[SyncHistory] = None,
    ai_report: Optional[AIReport] = None,
) -> SyncJobResponse:
    """Map ORM `SyncJob` (+ optional `SyncHistory`) to API schema with enriched error fields."""
    error_summary: Optional[Dict[str, Any]] = None
    failed_items: List[Dict[str, Any]] = []

    if sync_history and isinstance(sync_history.error_details, dict):
        details = sync_history.error_details or {}
        summary = details.get("error_summary")
        if isinstance(summary, dict):
            error_summary = summary
        raw_failed_items = details.get("failed_items")
        if isinstance(raw_failed_items, list):
            failed_items = [x for x in raw_failed_items if isinstance(x, dict)]

    return SyncJobResponse(
        id=job.id,
        project_id=job.project_id,
        sync_history_id=job.sync_history_id,
        status=job.status,
        requested_tools=job.requested_tools or [],
        force_sync=bool(job.force_sync),
        priority=int(job.priority or 5),
        triggered_by=job.triggered_by,
        started_at=job.started_at,
        completed_at=job.completed_at,
        new_revisions=int(job.new_revisions or 0),
        files_saved=int(job.files_saved or 0),
        errors_count=int(job.errors_count or 0),
        error_message=job.error_message,
        error_summary=error_summary,
        failed_items=failed_items,
        ai_report_generated=ai_report is not None,
        ai_report_id=ai_report.id if ai_report else None,
        ai_report_file_path=(ai_report.markdown_path or ai_report.file_path) if ai_report else None,
        ai_report_markdown_path=(ai_report.markdown_path or ai_report.file_path) if ai_report else None,
        ai_report_json_path=(ai_report.json_path or ai_report.json_file_path) if ai_report else None,
        ai_report_excel_path=ai_report.excel_path if ai_report else None,
        ai_report_vision_used=bool(ai_report.vision_used) if ai_report else False,
        ai_report_vision_model=ai_report.vision_model if ai_report else None,
        ai_report_vision_images_count=int(ai_report.vision_images_count or 0) if ai_report else 0,
        ai_report_view_url=f"/api/reports/{ai_report.id}" if ai_report else None,
        ai_report_download_url=f"/api/reports/{ai_report.id}/download" if ai_report and ai_report.excel_path else None,
    )


def _parse_range_header(range_header: Optional[str], file_size: int) -> Optional[Tuple[int, int]]:
    """Parse a single RFC 7233 byte-range header.

    Supports:
    - bytes=start-end
    - bytes=start-
    - bytes=-suffix
    """
    if not range_header:
        return None

    match = re.match(r"bytes=(\d*)-(\d*)", range_header.strip())
    if not match:
        raise HTTPException(status_code=416, detail="Invalid Range header")

    start_str, end_str = match.groups()
    if start_str == "" and end_str == "":
        raise HTTPException(status_code=416, detail="Invalid Range header")

    if start_str == "":
        suffix_length = int(end_str)
        if suffix_length <= 0:
            raise HTTPException(status_code=416, detail="Invalid Range suffix")
        start = max(file_size - suffix_length, 0)
        end = file_size - 1
    else:
        start = int(start_str)
        end = int(end_str) if end_str else file_size - 1

    if start >= file_size or end < start:
        raise HTTPException(status_code=416, detail="Requested Range not satisfiable")

    end = min(end, file_size - 1)
    return start, end


def _iter_file_chunks(path: Path, start: int, end: int, chunk_size: int = 1024 * 1024) -> Iterable[bytes]:
    """Yield file bytes in chunks without loading entire file into memory."""
    with open(path, "rb") as handle:
        handle.seek(start)
        remaining = end - start + 1
        while remaining > 0:
            read_size = min(chunk_size, remaining)
            chunk = handle.read(read_size)
            if not chunk:
                break
            yield chunk
            remaining -= len(chunk)


def _to_ai_report_response(report: AIReport) -> AIReportResponse:
    md_content: Optional[str] = None
    json_content: Optional[Dict[str, Any]] = None

    try:
        markdown_path = report.markdown_path or report.file_path
        md_full_path = Path(settings.data_root) / Path((markdown_path or "").replace("/", "\\"))
        if md_full_path.exists():
            md_content = md_full_path.read_text(encoding="utf-8", errors="ignore")
    except Exception:
        md_content = None

    try:
        json_rel_path = report.json_path or report.json_file_path
        if json_rel_path:
            json_full_path = Path(settings.data_root) / Path(json_rel_path.replace("/", "\\"))
            if json_full_path.exists():
                json_content = json.loads(json_full_path.read_text(encoding="utf-8", errors="ignore"))
    except Exception:
        json_content = None

    return AIReportResponse(
        id=report.id,
        project_id=report.project_id,
        sync_job_id=report.sync_job_id,
        report_type=report.report_type,
        generated_by=report.generated_by,
        template_used=report.template_used,
        file_path=report.file_path,
        markdown_path=report.markdown_path or report.file_path,
        json_path=report.json_path or report.json_file_path,
        excel_path=report.excel_path,
        json_file_path=report.json_file_path,
        vision_used=bool(report.vision_used),
        vision_model=report.vision_model,
        vision_images_count=int(report.vision_images_count or 0),
        created_at=report.created_at,
        markdown_content=md_content,
        json_content=json_content,
        excel_download_url=f"/api/reports/{report.id}/download" if report.excel_path else None,
    )


def _to_ai_report_list_entry(report: AIReport) -> AIReportListEntryResponse:
    return AIReportListEntryResponse(
        id=report.id,
        project_id=report.project_id,
        sync_job_id=report.sync_job_id,
        report_type=report.report_type,
        generated_by=report.generated_by,
        template_used=report.template_used,
        markdown_path=report.markdown_path or report.file_path,
        json_path=report.json_path or report.json_file_path,
        excel_path=report.excel_path,
        vision_used=bool(report.vision_used),
        vision_model=report.vision_model,
        vision_images_count=int(report.vision_images_count or 0),
        created_at=report.created_at,
        view_url=f"/api/reports/{report.id}",
        download_url=f"/api/reports/{report.id}/download" if report.excel_path else None,
    )


@router.post("/projects", response_model=ProjectResponse)
async def create_project(
    project_data: ProjectCreate,
    db: Session = Depends(get_db),
) -> ProjectResponse:
    """Create a new project."""
    try:
        project = Project(
            id=str(uuid.uuid4()),
            name=project_data.name,
            platform=project_data.platform,
            external_project_id=project_data.external_project_id,
            company_id=project_data.company_id,
            account_id=project_data.account_id,
            hub_id=project_data.hub_id,
            base_url=project_data.base_url,
            auth_type=project_data.auth_type,
            enabled_tools=project_data.enabled_tools,
        )
        
        # Store encrypted credentials
        if project_data.client_id:
            project.set_encrypted_field("client_id", project_data.client_id)
        if project_data.client_secret:
            project.set_encrypted_field("client_secret", project_data.client_secret)
        if project_data.api_key:
            project.set_encrypted_field("api_key", project_data.api_key)
        
        db.add(project)
        db.commit()
        db.refresh(project)
        
        logger.info("Project created", project_id=project.id, name=project.name)
        return ProjectResponse.from_orm(project)
    except Exception as e:
        logger.error("Error creating project", error=str(e))
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/projects", response_model=List[ProjectListResponse])
async def list_projects(
    platform: Optional[PlatformEnum] = None,
    enabled_only: bool = True,
    db: Session = Depends(get_db),
) -> List[ProjectListResponse]:
    """List all projects, optionally filtered by platform."""
    try:
        query = db.query(Project)
        
        if platform:
            query = query.filter(Project.platform == platform)
        
        if enabled_only:
            query = query.filter(Project.enabled == True)
        
        projects = query.all()
        payload: List[ProjectListResponse] = []
        for project in projects:
            latest_sync = (
                db.query(SyncHistory)
                .filter(SyncHistory.project_id == project.id)
                .order_by(SyncHistory.started_at.desc())
                .first()
            )
            payload.append(
                ProjectListResponse(
                    id=project.id,
                    name=project.name,
                    platform=project.platform,
                    external_project_id=project.external_project_id,
                    enabled_tools=project.enabled_tools or [],
                    last_sync_at=project.last_sync_at,
                    enabled=bool(project.enabled),
                    last_sync_status=latest_sync.status if latest_sync else None,
                    created_at=project.created_at,
                    updated_at=project.updated_at,
                )
            )

        logger.info("Projects listed", count=len(payload), platform=platform, enabled_only=enabled_only)
        return payload
    except Exception as e:
        logger.error("Error listing projects", error=str(e))
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/projects/{project_id}", response_model=ProjectResponse)
async def get_project(
    project_id: str,
    db: Session = Depends(get_db),
) -> ProjectResponse:
    """Get a specific project."""
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return ProjectResponse.from_orm(project)


@router.put("/projects/{project_id}", response_model=ProjectResponse)
async def update_project(
    project_id: str,
    updates: dict,
    db: Session = Depends(get_db),
) -> ProjectResponse:
    """Update a project."""
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    try:
        for key, value in updates.items():
            if key in ["client_id", "client_secret", "api_key", "access_token", "refresh_token"]:
                project.set_encrypted_field(key, value)
            elif hasattr(project, key):
                setattr(project, key, value)
        
        project.updated_at = datetime.now()
        db.commit()
        db.refresh(project)
        
        logger.info("Project updated", project_id=project_id)
        return ProjectResponse.from_orm(project)
    except Exception as e:
        logger.error("Error updating project", project_id=project_id, error=str(e))
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/projects/{project_id}")
async def delete_project(
    project_id: str,
    db: Session = Depends(get_db),
):
    """Delete a project."""
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    try:
        db.delete(project)
        db.commit()
        logger.info("Project deleted", project_id=project_id)
        return {"message": "Project deleted successfully"}
    except Exception as e:
        logger.error("Error deleting project", project_id=project_id, error=str(e))
        raise HTTPException(status_code=400, detail=str(e))


# ============================================================================
# SYNC ENDPOINTS
# ============================================================================


@router.post("/sync", response_model=SyncResponse)
async def trigger_sync(
    request: SyncRequest,
    db: Session = Depends(get_db),
) -> SyncResponse:
    """
    Trigger a sync for a project.

    Behavior:
    - default: enqueue background sync job
    - if `sync_now` or `immediate` is true: execute immediately in request context
    """
    try:
        scheduler = get_sync_scheduler()

        # Get project
        project = db.query(Project).filter(Project.id == request.project_id).first()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")
        
        if not project.enabled:
            raise HTTPException(status_code=400, detail="Project is disabled")
        
        # Determine tools to sync
        tools = request.tools or project.enabled_tools
        if not tools:
            tools = ["drawings", "rfis", "submittals"]

        run_now = bool(request.sync_now or request.immediate)
        priority = int(request.priority)

        if run_now:
            sync_id = await scheduler.run_sync_now(
                project_id=project.id,
                tools=tools,
                force_sync=request.force,
                triggered_by="api-sync-now",
                priority=0,
            )
            sync_history = db.query(SyncHistory).filter(SyncHistory.id == sync_id).first()
            status = sync_history.status if sync_history else SyncStatusEnum.PARTIAL

            logger.info(
                "Sync executed immediately",
                sync_id=sync_id,
                project_id=project.id,
                status=status,
            )

            return SyncResponse(
                sync_id=sync_id,
                project_id=project.id,
                status=status,
                requested_tools=tools,
                started_at=sync_history.started_at if sync_history else datetime.now(),
                completed_at=sync_history.completed_at if sync_history else datetime.now(),
                duration_seconds=sync_history.duration_seconds if sync_history else None,
            )

        sync_id, job_id = await scheduler.enqueue_sync(
            project_id=project.id,
            tools=tools,
            force_sync=request.force,
            triggered_by="api",
            priority=priority,
        )

        logger.info(
            "Sync queued",
            sync_id=sync_id,
            job_id=job_id,
            project_id=project.id,
            priority=priority,
        )

        return SyncResponse(
            sync_id=sync_id,
            project_id=project.id,
            status=SyncStatusEnum.PENDING,
            requested_tools=tools,
            started_at=datetime.now(),
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Error triggering sync", error=str(e))
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/sync/{sync_id}", response_model=SyncResponse)
async def get_sync_status(
    sync_id: str,
    db: Session = Depends(get_db),
) -> SyncResponse:
    """Get status of a specific sync job."""
    sync_history = db.query(SyncHistory).filter(SyncHistory.id == sync_id).first()
    if not sync_history:
        raise HTTPException(status_code=404, detail="Sync not found")
    
    results = [
        ToolSyncResult(
            tool=tool,
            status=SyncStatusEnum.SUCCESS,
        )
        for tool in sync_history.successful_tools
    ] + [
        ToolSyncResult(
            tool=tool,
            status=SyncStatusEnum.FAILED,
            error_message=f"Tool failed",
        )
        for tool in sync_history.failed_tools
    ]
    
    return SyncResponse(
        sync_id=sync_history.id,
        project_id=sync_history.project_id,
        status=sync_history.status,
        requested_tools=sync_history.requested_tools,
        results=results,
        started_at=sync_history.started_at,
        completed_at=sync_history.completed_at,
        duration_seconds=sync_history.duration_seconds,
    )


@router.get("/sync/{sync_id}/status", response_model=SyncResponse)
async def get_sync_status_alias(
    sync_id: str,
    db: Session = Depends(get_db),
) -> SyncResponse:
    """Alias endpoint for sync status to match `/sync/{id}/status` style."""
    return await get_sync_status(sync_id=sync_id, db=db)


@router.get("/projects/{project_id}/sync-status", response_model=ProjectSyncStatusResponse)
async def get_project_sync_status(
    project_id: str,
    limit: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
) -> ProjectSyncStatusResponse:
    """Get sync status and history for a project."""
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    # Get recent sync history
    sync_history_records = (
        db.query(SyncHistory)
        .filter(SyncHistory.project_id == project_id)
        .order_by(SyncHistory.started_at.desc())
        .limit(limit)
        .all()
    )
    
    recent_syncs = [SyncHistoryResponse.from_orm(sh) for sh in sync_history_records]

    recent_job_records = (
        db.query(SyncJob)
        .filter(SyncJob.project_id == project_id)
        .order_by(SyncJob.created_at.desc())
        .limit(limit)
        .all()
    )
    history_by_id = {
        h.id: h
        for h in db.query(SyncHistory)
        .filter(SyncHistory.id.in_([j.sync_history_id for j in recent_job_records if j.sync_history_id]))
        .all()
    } if recent_job_records else {}
    report_map: Dict[str, AIReport] = {}
    if recent_job_records:
        for report in (
            db.query(AIReport)
            .filter(AIReport.sync_job_id.in_([j.id for j in recent_job_records]))
            .order_by(AIReport.created_at.desc())
            .all()
        ):
            if report.sync_job_id and report.sync_job_id not in report_map:
                report_map[report.sync_job_id] = report
    recent_jobs = [_to_sync_job_response(job, history_by_id.get(job.sync_history_id), report_map.get(job.id)) for job in recent_job_records]
    
    return ProjectSyncStatusResponse(
        project_id=project.id,
        project_name=project.name,
        platform=project.platform,
        last_sync_at=project.last_sync_at,
        enabled=project.enabled,
        enabled_tools=project.enabled_tools,
        recent_syncs=recent_syncs,
        recent_jobs=recent_jobs,
    )


# ============================================================================
# FILE LISTING, HISTORY, SEARCH
# ============================================================================

@router.get("/projects/{project_id}/files", response_model=FileListResponse)
async def list_project_files(
    project_id: str,
    request: Request,
    category: Optional[str] = Query(default=None, description="Filter by tool/category (drawings, rfis, submittals, safety, meetings, etc.)"),
    current_only: bool = Query(default=False, description="Only current revisions"),
    revision: Optional[str] = Query(default=None, description="Exact revision filter"),
    q: Optional[str] = Query(default=None, description="Search term for item_name/file_name/item_id"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> FileListResponse:
    """List synced files for a project with filtering and search support."""
    _assert_project_read_access(request, project_id)

    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    try:
        query = db.query(SyncedFile).filter(SyncedFile.project_id == project_id)

        if category:
            category_l = category.lower()
            query = query.filter(
                or_(
                    SyncedFile.tool == category_l,
                    SyncedFile.item_type == category_l,
                )
            )

        if current_only:
            query = query.filter(SyncedFile.is_current == True)

        if revision:
            query = query.filter(SyncedFile.revision == revision)

        if q:
            like_pattern = f"%{q}%"
            query = query.filter(
                or_(
                    SyncedFile.item_name.ilike(like_pattern),
                    SyncedFile.file_name.ilike(like_pattern),
                    SyncedFile.item_id.ilike(like_pattern),
                )
            )

        total = query.count()
        records = (
            query
            .order_by(SyncedFile.downloaded_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )

        logger.info(
            "Project files listed",
            project_id=project_id,
            category=category,
            current_only=current_only,
            revision=revision,
            q=q,
            total=total,
            returned=len(records),
            offset=offset,
            limit=limit,
        )

        return FileListResponse(
            project_id=project_id,
            total=total,
            filters={
                "category": category,
                "current_only": current_only,
                "revision": revision,
                "q": q,
                "offset": offset,
                "limit": limit,
            },
            files=[_to_file_record_response(record) for record in records],
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.error(
            "Failed to list project files",
            project_id=project_id,
            error=str(exc),
            error_type=type(exc).__name__,
        )
        raise HTTPException(status_code=400, detail="Unable to list project files")


@router.get("/projects/{project_id}/files/search", response_model=FileListResponse)
async def search_project_files(
    project_id: str,
    request: Request,
    q: str = Query(..., min_length=1, description="Search query for file/item metadata"),
    current_only: bool = Query(default=False),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> FileListResponse:
    """Convenience endpoint for project file search."""
    return await list_project_files(
        project_id=project_id,
        request=request,
        category=None,
        current_only=current_only,
        revision=None,
        q=q,
        limit=limit,
        offset=offset,
        db=db,
    )


@router.get("/projects/{project_id}/files/{logical_id}/history", response_model=FileHistoryResponse)
async def get_logical_file_history(
    project_id: str,
    logical_id: str,
    request: Request,
    db: Session = Depends(get_db),
) -> FileHistoryResponse:
    """Return full revision history for a logical item ID (e.g. `drawings:A-101`)."""
    _assert_project_read_access(request, project_id)

    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    records = (
        db.query(SyncedFile)
        .filter(
            SyncedFile.project_id == project_id,
            SyncedFile.item_id == logical_id,
        )
        .order_by(
            SyncedFile.platform_updated_at.desc(),
            SyncedFile.downloaded_at.desc(),
        )
        .all()
    )

    if not records:
        raise HTTPException(status_code=404, detail="No file revisions found for logical item")

    logger.info(
        "Logical file history returned",
        project_id=project_id,
        logical_id=logical_id,
        revisions=len(records),
    )

    return FileHistoryResponse(
        project_id=project_id,
        logical_id=logical_id,
        total_revisions=len(records),
        revisions=[_to_file_record_response(record) for record in records],
    )


# ============================================================================
# FILE STREAMING & DOWNLOAD (LOCAL DISK)
# ============================================================================

@router.get("/files/{file_record_id}/view")
async def view_file(
    file_record_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    """Stream file from local storage with HTTP range support.

    Security:
    - Validates record existence
    - Validates project-level read access
    - Enforces root-path safety through storage manager path checks
    """
    record = db.query(SyncedFile).filter(SyncedFile.id == file_record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="File record not found")

    _assert_project_read_access(request, record.project_id)

    storage = get_storage_manager()

    try:
        full_path, file_size, _ = await storage.get_file_stream(record.file_path)
    except FileNotFoundError:
        logger.warning(
            "Requested file missing on disk",
            file_record_id=file_record_id,
            project_id=record.project_id,
            file_path=record.file_path,
        )
        raise HTTPException(status_code=404, detail="File content not found on disk")
    except ValueError:
        raise HTTPException(status_code=403, detail="Invalid file path access")

    range_header = request.headers.get("range")
    byte_range = _parse_range_header(range_header, file_size)

    if byte_range:
        start, end = byte_range
        status_code = 206
        content_length = end - start + 1
        headers = {
            "Accept-Ranges": "bytes",
            "Content-Range": f"bytes {start}-{end}/{file_size}",
            "Content-Length": str(content_length),
        }
        logger.info(
            "Streaming partial file",
            file_record_id=file_record_id,
            project_id=record.project_id,
            file_path=record.file_path,
            range_start=start,
            range_end=end,
            size=file_size,
        )
    else:
        start, end = 0, file_size - 1
        status_code = 200
        headers = {
            "Accept-Ranges": "bytes",
            "Content-Length": str(file_size),
        }
        logger.info(
            "Streaming full file",
            file_record_id=file_record_id,
            project_id=record.project_id,
            file_path=record.file_path,
            size=file_size,
        )

    media_type = mimetypes.guess_type(record.file_name)[0] or "application/octet-stream"

    return StreamingResponse(
        _iter_file_chunks(full_path, start, end),
        status_code=status_code,
        media_type=media_type,
        headers=headers,
    )


@router.get("/files/{file_record_id}/download")
async def download_file(
    file_record_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    """Download file from local storage with attachment disposition and range support."""
    record = db.query(SyncedFile).filter(SyncedFile.id == file_record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="File record not found")

    _assert_project_read_access(request, record.project_id)

    storage = get_storage_manager()

    try:
        full_path, file_size, _ = await storage.get_file_stream(record.file_path)
    except FileNotFoundError:
        logger.warning(
            "Requested download file missing on disk",
            file_record_id=file_record_id,
            project_id=record.project_id,
            file_path=record.file_path,
        )
        raise HTTPException(status_code=404, detail="File content not found on disk")
    except ValueError:
        raise HTTPException(status_code=403, detail="Invalid file path access")

    range_header = request.headers.get("range")
    byte_range = _parse_range_header(range_header, file_size)

    disposition = f'attachment; filename="{record.file_name}"'

    if byte_range:
        start, end = byte_range
        status_code = 206
        content_length = end - start + 1
        headers = {
            "Accept-Ranges": "bytes",
            "Content-Range": f"bytes {start}-{end}/{file_size}",
            "Content-Length": str(content_length),
            "Content-Disposition": disposition,
        }
        logger.info(
            "Downloading partial file",
            file_record_id=file_record_id,
            project_id=record.project_id,
            file_path=record.file_path,
            range_start=start,
            range_end=end,
            size=file_size,
        )
    else:
        start, end = 0, file_size - 1
        status_code = 200
        headers = {
            "Accept-Ranges": "bytes",
            "Content-Length": str(file_size),
            "Content-Disposition": disposition,
        }
        logger.info(
            "Downloading full file",
            file_record_id=file_record_id,
            project_id=record.project_id,
            file_path=record.file_path,
            size=file_size,
        )

    media_type = mimetypes.guess_type(record.file_name)[0] or "application/octet-stream"

    return StreamingResponse(
        _iter_file_chunks(full_path, start, end),
        status_code=status_code,
        media_type=media_type,
        headers=headers,
    )


# ============================================================================
# HEALTH & INFO ENDPOINTS
# ============================================================================

@router.get("/health", response_model=HealthCheckResponse)
async def health_check(db: Session = Depends(get_db)) -> HealthCheckResponse:
    """Health check endpoint."""
    try:
        # Test database connection
        db.execute("SELECT 1")
        db_status = "connected"
    except Exception:
        db_status = "disconnected"
    
    return HealthCheckResponse(
        status="healthy" if db_status == "connected" else "degraded",
        timestamp=datetime.now(),
        database=db_status,
        available_platforms=service_registry.get_available_platforms(),
    )


@router.get("/health/sync-workers", response_model=SyncWorkerHealthResponse)
async def sync_workers_health(db: Session = Depends(get_db)) -> SyncWorkerHealthResponse:
    """Health endpoint focused on sync processing readiness."""
    try:
        scheduler = get_sync_scheduler()
        stats = scheduler.get_runtime_stats()

        pending = db.query(SyncHistory).filter(SyncHistory.status == SyncStatusEnum.PENDING).count()
        running = db.query(SyncHistory).filter(SyncHistory.status == SyncStatusEnum.RUNNING).count()
        recent_errors_24h = (
            db.query(SyncJob)
            .filter(
                SyncJob.status == SyncStatusEnum.FAILED,
                SyncJob.updated_at >= (datetime.now() - timedelta(hours=24)),
            )
            .count()
        )

        data_root = Path(get_storage_manager().root_path)
        disk_total = disk_used = disk_free = 0
        disk_percent_used = 0.0
        disk_warning = False
        try:
            usage = shutil.disk_usage(data_root)
            disk_total = int(usage.total)
            disk_used = int(usage.used)
            disk_free = int(usage.free)
            disk_percent_used = round((disk_used / disk_total) * 100, 2) if disk_total else 0.0
            disk_warning = disk_percent_used >= 85.0
        except Exception as disk_exc:
            logger.warning("Disk usage diagnostics failed", error=str(disk_exc), path=str(data_root))

        status = "healthy"
        if running > 20 or not stats.get("running", False) or disk_warning:
            status = "degraded"

        logger.info(
            "Sync worker health checked",
            pending=pending,
            running=running,
            queue_size=stats.get("queue_size", 0),
            worker_count=stats.get("worker_count", 0),
            running_jobs=stats.get("running_jobs", 0),
            recent_errors_24h=recent_errors_24h,
            disk_percent_used=disk_percent_used,
            disk_warning=disk_warning,
            status=status,
        )

        return SyncWorkerHealthResponse(
            status=status,
            timestamp=datetime.now(),
            queue_mode="apscheduler+priority-queue",
            available_platforms=service_registry.get_available_platforms(),
            scheduler_running=bool(stats.get("running", False)),
            queue_size=int(stats.get("queue_size", 0)),
            worker_count=int(stats.get("worker_count", 0)),
            max_concurrent_syncs=int(stats.get("max_concurrent_syncs", 0)),
            running_jobs=int(stats.get("running_jobs", 0)),
            running_job_ids=[str(x) for x in (stats.get("running_job_ids") or [])],
            recent_errors_24h=int(recent_errors_24h),
            disk_total_bytes=disk_total,
            disk_used_bytes=disk_used,
            disk_free_bytes=disk_free,
            disk_percent_used=disk_percent_used,
            disk_warning=disk_warning,
        )
    except Exception as exc:
        mapped = classify_exception(exc)
        logger.error(
            "Sync worker health check failed",
            error=mapped.message,
            error_type=type(exc).__name__,
            error_category=mapped.category,
        )
        return SyncWorkerHealthResponse(
            status="degraded",
            timestamp=datetime.now(),
            queue_mode="apscheduler+priority-queue",
            available_platforms=service_registry.get_available_platforms(),
            scheduler_running=False,
            queue_size=0,
            worker_count=0,
            max_concurrent_syncs=0,
            running_jobs=0,
            running_job_ids=[],
            recent_errors_24h=0,
            disk_total_bytes=0,
            disk_used_bytes=0,
            disk_free_bytes=0,
            disk_percent_used=0.0,
            disk_warning=False,
        )


@router.get("/sync/jobs", response_model=List[SyncJobResponse])
async def list_sync_jobs(
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> List[SyncJobResponse]:
    """Return recent sync jobs across all projects for operational monitoring."""
    try:
        jobs = (
            db.query(SyncJob)
            .order_by(SyncJob.created_at.desc())
            .limit(limit)
            .all()
        )

        history_map = {
            h.id: h
            for h in db.query(SyncHistory)
            .filter(SyncHistory.id.in_([j.sync_history_id for j in jobs if j.sync_history_id]))
            .all()
        } if jobs else {}

        log = get_sync_logger(
            module_name=__name__,
            action="list_sync_jobs",
            status="success",
            extra={"limit": limit, "count": len(jobs)},
        )
        log.info("Sync jobs listed")

        report_map: Dict[str, AIReport] = {}
        if jobs:
            for report in (
                db.query(AIReport)
                .filter(AIReport.sync_job_id.in_([j.id for j in jobs]))
                .order_by(AIReport.created_at.desc())
                .all()
            ):
                if report.sync_job_id and report.sync_job_id not in report_map:
                    report_map[report.sync_job_id] = report

        return [_to_sync_job_response(job, history_map.get(job.sync_history_id), report_map.get(job.id)) for job in jobs]
    except Exception as exc:
        mapped = classify_exception(exc)
        logger.error(
            "Failed to list sync jobs",
            error=mapped.message,
            error_category=mapped.category,
            error_type=type(exc).__name__,
        )
        raise HTTPException(status_code=500, detail="Unable to fetch sync jobs")


@router.get("/info")
async def get_info():
    """Get API information."""
    return {
        "name": "Multi-Platform Construction Sync Service",
        "version": "1.0.0",
        "platforms": service_registry.get_available_platforms(),
        "endpoints": {
            "projects": "/api/projects",
            "sync": "/api/sync",
            "health": "/api/health",
            "reports": "/api/reports",
        },
    }


@router.get("/reports", response_model=List[AIReportListEntryResponse])
async def list_ai_reports(
    report_type: Optional[str] = Query(None),
    limit: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
) -> List[AIReportListEntryResponse]:
    """List recent AI reports, optionally filtered by report type."""
    query = db.query(AIReport)
    if report_type:
        query = query.filter(AIReport.report_type == report_type)
    reports = query.order_by(AIReport.created_at.desc()).limit(limit).all()
    return [_to_ai_report_list_entry(report) for report in reports]


@router.post("/reports/batch", response_model=AIReportResponse)
async def create_batch_ai_report(
    payload: BatchBidReportRequest,
    db: Session = Depends(get_db),
) -> AIReportResponse:
    """Generate a consolidated batch estimating report across multiple projects."""
    try:
        report = generate_batch_bid_report(
            db=db,
            project_ids=payload.project_ids,
            focus_areas=payload.focus_areas,
            include_drawings=payload.include_drawings,
            unit_prices=payload.unit_prices,
            current_only=payload.current_only,
        )
        db.commit()
        db.refresh(report)
        return _to_ai_report_response(report)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        db.rollback()
        mapped = classify_exception(exc)
        logger.error("Failed to generate batch AI report", error=mapped.message, error_type=type(exc).__name__)
        raise HTTPException(status_code=500, detail="Unable to generate batch AI report")


@router.get("/reports/{report_id}", response_model=AIReportResponse)
async def get_ai_report(report_id: str, db: Session = Depends(get_db)) -> AIReportResponse:
    """Return generated AI report artifact metadata + report content."""
    report = db.query(AIReport).filter(AIReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="AI report not found")
    return _to_ai_report_response(report)


@router.get("/reports/{report_id}/download")
async def download_ai_report_excel(report_id: str, db: Session = Depends(get_db)):
    """Download generated AI report Excel artifact."""
    report = db.query(AIReport).filter(AIReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="AI report not found")
    if not report.excel_path:
        raise HTTPException(status_code=404, detail="Excel report not available")

    excel_full_path = Path(settings.data_root) / Path(report.excel_path.replace("/", "\\"))
    if not excel_full_path.exists():
        raise HTTPException(status_code=404, detail="Excel file not found on disk")

    return FileResponse(
        path=excel_full_path,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename=excel_full_path.name,
        headers={"Content-Disposition": f'attachment; filename="{excel_full_path.name}"'},
    )
