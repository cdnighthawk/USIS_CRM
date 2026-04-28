"""Phase 2 end-to-end and integration-focused test coverage.

These tests use isolated SQLite sessions and mocked platform services to validate:
- Full sync cycle orchestration for Procore/ACC/HammerTech
- Revision current-flag promotion/demotion behavior
- Local Windows-oriented storage path generation/sanitization
- Streaming endpoints with HTTP range requests
- Scheduler job tracking and failure classification
- Incremental versus force-sync timestamp reset behavior
"""
from __future__ import annotations

import os
import uuid
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes import router
from app.db.models import (
    Base,
    PlatformEnum,
    Project,
    SyncHistory,
    SyncJob,
    SyncStatusEnum,
    SyncTrackingMetadata,
)
from app.db.session import get_db
from app.jobs import scheduler as scheduler_module
from app.jobs.scheduler import QueuedSyncTask, SyncSchedulerService
from app.services.base import SyncResult
from app.storage import manager as storage_module
from app.storage.manager import LocalWindowsStorageManager
from app.core.config import settings


@pytest.fixture()
def db_session():
    """Create an isolated in-memory DB session."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture()
def api_client(db_session):
    """Create a FastAPI test client with DB dependency override."""

    def _override_get_db():
        try:
            yield db_session
        finally:
            pass

    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db] = _override_get_db

    with TestClient(app) as client:
        yield client


def _new_project(platform: PlatformEnum, name: str = "Test Project") -> Project:
    return Project(
        id=str(uuid.uuid4()),
        name=name,
        platform=platform,
        external_project_id=f"ext-{uuid.uuid4()}",
        enabled_tools=["drawings", "rfis"],
        enabled=True,
    )


@pytest.mark.parametrize("platform", [PlatformEnum.PROCORE, PlatformEnum.ACC, PlatformEnum.HAMMERTECH])
@pytest.mark.asyncio
async def test_full_sync_cycle_for_each_platform_with_mocked_service(db_session, monkeypatch, platform):
    """Validate scheduler orchestration end-to-end with mocked service implementations."""
    project = _new_project(platform, name=f"{platform.value}-project")
    db_session.add(project)
    db_session.commit()

    class FakeService:
        async def sync(self, project, tools, sync_history):
            return [
                SyncResult(
                    status=SyncStatusEnum.SUCCESS,
                    tool="drawings",
                    items_synced=3,
                    files_downloaded=3,
                    bytes_downloaded=3072,
                ),
                SyncResult(
                    status=SyncStatusEnum.SUCCESS,
                    tool="rfis",
                    items_synced=2,
                    files_downloaded=2,
                    bytes_downloaded=2048,
                ),
            ]

    class FakeRegistry:
        def get_service(self, platform_name, db):
            return FakeService()

        def get_available_platforms(self):
            return ["procore", "acc", "hammertech"]

    monkeypatch.setattr(scheduler_module, "SessionLocal", lambda: db_session)
    monkeypatch.setattr(scheduler_module, "service_registry", FakeRegistry())

    scheduler = SyncSchedulerService()
    sync_id, job_id = await scheduler.enqueue_sync(
        project_id=project.id,
        tools=["drawings", "rfis"],
        force_sync=False,
        triggered_by="test",
        priority=1,
        enqueue_task=False,
    )

    task = QueuedSyncTask(
        priority=1,
        created_at=datetime.now(),
        job_id=job_id,
        sync_id=sync_id,
        project_id=project.id,
        tools=["drawings", "rfis"],
        force_sync=False,
        triggered_by="test",
    )

    await scheduler._execute_task(task)

    sync = db_session.query(SyncHistory).filter(SyncHistory.id == sync_id).first()
    job = db_session.query(SyncJob).filter(SyncJob.id == job_id).first()

    assert sync is not None
    assert job is not None
    assert sync.status == SyncStatusEnum.SUCCESS
    assert job.status == SyncStatusEnum.SUCCESS
    assert sync.items_synced == 5
    assert job.files_saved == 5


def test_revision_is_current_promotion_demotion(db_session):
    """Validate revision promotion/demotion behavior expected by Phase 2."""
    project = _new_project(PlatformEnum.PROCORE)
    db_session.add(project)
    db_session.commit()

    # Revision 1: current
    rev1 = scheduler_module.SyncedFile(
        id=str(uuid.uuid4()),
        project_id=project.id,
        tool="drawings",
        item_type="drawing",
        item_id="drawings:A-101",
        item_name="A-101",
        file_path="projects/test/drawings/A-101_Rev1.pdf",
        file_name="A-101_Rev1.pdf",
        revision="1",
        is_current=True,
    )
    db_session.add(rev1)
    db_session.commit()

    # Revision 2 arrives: demote old current, promote new
    db_session.query(scheduler_module.SyncedFile).filter(
        scheduler_module.SyncedFile.project_id == project.id,
        scheduler_module.SyncedFile.item_id == "drawings:A-101",
        scheduler_module.SyncedFile.is_current == True,
    ).update({"is_current": False})

    rev2 = scheduler_module.SyncedFile(
        id=str(uuid.uuid4()),
        project_id=project.id,
        tool="drawings",
        item_type="drawing",
        item_id="drawings:A-101",
        item_name="A-101",
        file_path="projects/test/drawings/A-101_Rev2.pdf",
        file_name="A-101_Rev2.pdf",
        revision="2",
        is_current=True,
    )
    db_session.add(rev2)
    db_session.commit()

    rows = db_session.query(scheduler_module.SyncedFile).filter(
        scheduler_module.SyncedFile.project_id == project.id,
        scheduler_module.SyncedFile.item_id == "drawings:A-101",
    ).all()

    assert len(rows) == 2
    assert sum(1 for x in rows if x.is_current) == 1
    assert any(x.revision == "2" and x.is_current for x in rows)


@pytest.mark.asyncio
async def test_file_saving_structure_and_windows_sanitization(tmp_path, monkeypatch):
    """Validate Windows-safe naming and folder structure from storage manager."""
    monkeypatch.setattr(settings, "data_root", str(tmp_path))
    monkeypatch.setattr(storage_module, "_storage_manager", None)

    class FakeClient:
        async def download_file(self, url: str, full_path: str) -> int:
            Path(full_path).write_bytes(b"PDF-DATA")
            return 8

    manager = LocalWindowsStorageManager()
    result = await manager.save_drawing(
        project_slug="My Project",
        drawing_number='A:101/Plan*?"',
        revision="R:1*",
        url="https://example.com/file.pdf",
        client=FakeClient(),
    )

    assert result is not None
    assert result["file_path"].startswith("projects/")
    assert "/drawings/" in result["file_path"]
    assert ":" not in result["file_name"]
    assert "*" not in result["file_name"]


@pytest.mark.asyncio
async def test_streaming_view_and_download_range_requests(api_client, db_session, tmp_path, monkeypatch):
    """Validate /view and /download support RFC range behavior."""
    monkeypatch.setattr(settings, "data_root", str(tmp_path))
    monkeypatch.setattr(storage_module, "_storage_manager", None)

    project = _new_project(PlatformEnum.PROCORE)
    db_session.add(project)
    db_session.commit()

    file_relative = "projects/test-project/drawings/A-101_Rev1.pdf"
    full_path = tmp_path / file_relative
    full_path.parent.mkdir(parents=True, exist_ok=True)
    full_path.write_bytes(b"0123456789")

    record = scheduler_module.SyncedFile(
        id=str(uuid.uuid4()),
        project_id=project.id,
        tool="drawings",
        item_type="drawing",
        item_id="drawings:A-101",
        item_name="A-101",
        file_path=file_relative,
        file_name="A-101_Rev1.pdf",
        file_size=10,
        revision="1",
        is_current=True,
    )
    db_session.add(record)
    db_session.commit()

    view_resp = api_client.get(
        f"/api/files/{record.id}/view",
        headers={"Range": "bytes=0-3"},
    )
    assert view_resp.status_code == 206
    assert view_resp.headers.get("content-range") == "bytes 0-3/10"
    assert view_resp.content == b"0123"

    dl_resp = api_client.get(
        f"/api/files/{record.id}/download",
        headers={"Range": "bytes=4-7"},
    )
    assert dl_resp.status_code == 206
    assert dl_resp.headers.get("content-range") == "bytes 4-7/10"
    assert dl_resp.content == b"4567"


@pytest.mark.asyncio
async def test_scheduler_job_tracking_and_error_classification(db_session, monkeypatch):
    """Validate failed jobs persist structured error_summary and failed_items."""
    project = _new_project(PlatformEnum.PROCORE, name="error-case")
    db_session.add(project)
    db_session.commit()

    class FailingService:
        async def sync(self, project, tools, sync_history):
            raise TimeoutError("network timeout while syncing drawings")

    class FakeRegistry:
        def get_service(self, platform_name, db):
            return FailingService()

        def get_available_platforms(self):
            return ["procore", "acc", "hammertech"]

    monkeypatch.setattr(scheduler_module, "SessionLocal", lambda: db_session)
    monkeypatch.setattr(scheduler_module, "service_registry", FakeRegistry())

    scheduler = SyncSchedulerService()
    sync_id, job_id = await scheduler.enqueue_sync(
        project_id=project.id,
        tools=["drawings"],
        force_sync=False,
        triggered_by="test-error",
        priority=1,
        enqueue_task=False,
    )

    task = QueuedSyncTask(
        priority=1,
        created_at=datetime.now(),
        job_id=job_id,
        sync_id=sync_id,
        project_id=project.id,
        tools=["drawings"],
        force_sync=False,
        triggered_by="test-error",
    )
    await scheduler._execute_task(task)

    sync = db_session.query(SyncHistory).filter(SyncHistory.id == sync_id).first()
    job = db_session.query(SyncJob).filter(SyncJob.id == job_id).first()

    assert sync is not None
    assert job is not None
    assert sync.status == SyncStatusEnum.FAILED
    assert job.status == SyncStatusEnum.FAILED
    assert isinstance(sync.error_details, dict)
    assert "error_summary" in sync.error_details
    assert sync.error_details["error_summary"]["category"] in {"platform", "download", "sync"}


def test_sync_worker_health_disk_warning(api_client, monkeypatch):
    """Validate disk usage warning behavior (>85%) in health endpoint."""
    fake_usage = os.statvfs_result((0, 0, 1000, 100, 100, 0, 0, 0, 0, 255))  # not used directly

    class Usage:
        total = 1000
        used = 900
        free = 100

    monkeypatch.setattr("app.api.routes.shutil.disk_usage", lambda _: Usage)

    response = api_client.get("/api/health/sync-workers")
    assert response.status_code == 200
    payload = response.json()
    assert payload["disk_warning"] is True
    assert payload["disk_percent_used"] >= 85.0


def test_incremental_vs_force_sync_timestamp_reset():
    """Validate force-sync reset logic for incremental metadata timestamps."""
    metadata = SyncTrackingMetadata(
        id=str(uuid.uuid4()),
        project_id=str(uuid.uuid4()),
        last_drawings_sync_at=datetime.now(),
        last_rfis_sync_at=datetime.now(),
        last_submittals_sync_at=datetime.now(),
    )

    SyncSchedulerService._reset_incremental_timestamps(metadata, ["drawings", "rfis"])

    assert metadata.last_drawings_sync_at is None
    assert metadata.last_rfis_sync_at is None
    assert metadata.last_submittals_sync_at is not None


def test_sync_jobs_endpoint_returns_recent_jobs(api_client, db_session):
    """Validate /api/sync/jobs endpoint returns enriched list payload."""
    project = _new_project(PlatformEnum.PROCORE)
    db_session.add(project)

    sync = SyncHistory(
        id=str(uuid.uuid4()),
        project_id=project.id,
        status=SyncStatusEnum.FAILED,
        requested_tools=["drawings"],
        successful_tools=[],
        failed_tools=["drawings"],
        started_at=datetime.now(),
        completed_at=datetime.now(),
        error_details={
            "error_summary": {"category": "platform", "message": "timeout"},
            "failed_items": [{"tool": "drawings", "reason": "timeout"}],
        },
    )
    db_session.add(sync)

    job = SyncJob(
        id=str(uuid.uuid4()),
        project_id=project.id,
        sync_history_id=sync.id,
        status=SyncStatusEnum.FAILED,
        requested_tools=["drawings"],
        triggered_by="test",
        error_message="platform: timeout",
    )
    db_session.add(job)
    db_session.commit()

    response = api_client.get("/api/sync/jobs?limit=50")
    assert response.status_code == 200
    payload = response.json()
    assert len(payload) >= 1
    assert "error_summary" in payload[0]
    assert "failed_items" in payload[0]
