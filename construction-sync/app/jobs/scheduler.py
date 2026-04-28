"""Background scheduling and queue execution for project sync jobs.

Task 5 implementation:
- APScheduler-based periodic incremental syncs
- Priority queue for manual and scheduled jobs
- Concurrency limits using asyncio.Semaphore
- Graceful startup/shutdown for workers and scheduler
- SyncJob + SyncHistory updates for monitoring
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
import asyncio
import importlib
import uuid

try:
    AsyncIOScheduler = getattr(importlib.import_module("apscheduler.schedulers.asyncio"), "AsyncIOScheduler")
    IntervalTrigger = getattr(importlib.import_module("apscheduler.triggers.interval"), "IntervalTrigger")
    APSCHEDULER_AVAILABLE = True
except Exception:  # pragma: no cover - fallback when dependency not installed in editor env
    APSCHEDULER_AVAILABLE = False

    class AsyncIOScheduler:  # type: ignore[override]
        def __init__(self, *args, **kwargs):
            self.running = False

        def add_job(self, *args, **kwargs):
            return None

        def start(self):
            self.running = True

        def shutdown(self, wait: bool = False):
            self.running = False

    class IntervalTrigger:  # type: ignore[override]
        def __init__(self, *args, **kwargs):
            pass

from app.core.config import settings
from app.core.logging_config import get_logger
from app.core.logging import get_sync_logger, log_sync_summary
from app.core.errors import SyncError, classify_exception
from app.core.retry import retry_async
from app.db.models import (
    Project,
    SyncHistory,
    SyncJob,
    SyncStatusEnum,
    SyncTrackingMetadata,
)
from app.db.session import SessionLocal
from app.services.registry import service_registry
from app.services.ai_reports import generate_prebid_report_after_sync

logger = get_logger(__name__)


@dataclass(order=True)
class QueuedSyncTask:
    """Priority queue task payload for sync worker processing."""

    priority: int
    created_at: datetime = field(compare=True)
    job_id: str = field(compare=False)
    sync_id: str = field(compare=False)
    project_id: str = field(compare=False)
    tools: List[str] = field(compare=False)
    force_sync: bool = field(compare=False)
    triggered_by: str = field(compare=False)


class SyncSchedulerService:
    """Manages scheduled and queued background project sync execution."""

    def __init__(self) -> None:
        self.scheduler = AsyncIOScheduler(timezone="UTC")
        self.queue: asyncio.PriorityQueue[QueuedSyncTask] = asyncio.PriorityQueue()
        self.semaphore = asyncio.Semaphore(max(1, settings.scheduler_max_concurrent_syncs))
        self.worker_tasks: List[asyncio.Task] = []
        self.running: bool = False
        self.active_jobs: Dict[str, Dict[str, Any]] = {}

    async def start(self) -> None:
        """Start scheduler and worker pool."""
        if self.running:
            logger.info("Sync scheduler already running")
            return

        self.running = True

        worker_count = max(1, settings.scheduler_max_concurrent_syncs)
        for worker_index in range(worker_count):
            task = asyncio.create_task(self._worker_loop(worker_index + 1))
            self.worker_tasks.append(task)

        if settings.scheduler_enabled:
            if not APSCHEDULER_AVAILABLE:
                logger.warning(
                    "APScheduler not available; periodic scheduling disabled but queue workers remain active"
                )
                return

            self.scheduler.add_job(
                self.enqueue_scheduled_jobs,
                trigger=IntervalTrigger(minutes=settings.scheduler_interval_minutes),
                id="scheduled_incremental_sync",
                replace_existing=True,
                max_instances=1,
                coalesce=True,
                misfire_grace_time=300,
            )
            self.scheduler.start()

            logger.info(
                "Background scheduler started",
                interval_minutes=settings.scheduler_interval_minutes,
                max_concurrent_syncs=settings.scheduler_max_concurrent_syncs,
                workers=worker_count,
            )
        else:
            logger.info(
                "Background scheduler disabled; queue workers only",
                max_concurrent_syncs=settings.scheduler_max_concurrent_syncs,
                workers=worker_count,
            )

    async def shutdown(self) -> None:
        """Gracefully stop scheduler and worker tasks."""
        if not self.running:
            return

        logger.info("Stopping background scheduler")

        if self.scheduler.running:
            self.scheduler.shutdown(wait=False)

        self.running = False

        for task in self.worker_tasks:
            task.cancel()

        if self.worker_tasks:
            await asyncio.gather(*self.worker_tasks, return_exceptions=True)

        self.worker_tasks.clear()

        logger.info("Background scheduler stopped")

    def get_runtime_stats(self) -> Dict[str, Any]:
        """Return scheduler runtime health stats."""
        return {
            "running": self.running,
            "queue_size": self.queue.qsize(),
            "max_concurrent_syncs": settings.scheduler_max_concurrent_syncs,
            "worker_count": len(self.worker_tasks),
            "scheduler_enabled": settings.scheduler_enabled,
            "interval_minutes": settings.scheduler_interval_minutes,
            "running_jobs": len(self.active_jobs),
            "running_job_ids": list(self.active_jobs.keys()),
        }

    async def enqueue_scheduled_jobs(self) -> None:
        """Periodic scheduler job: enqueue incremental syncs for active projects."""
        logger.info("Scheduled sync scan started")

        db = SessionLocal()
        try:
            projects = db.query(Project).filter(Project.enabled == True).all()
            logger.info("Scheduled sync projects discovered", count=len(projects))

            for project in projects:
                tools = project.enabled_tools or ["drawings", "rfis", "submittals"]
                await self.enqueue_sync(
                    project_id=project.id,
                    tools=tools,
                    force_sync=False,
                    triggered_by="scheduler",
                    priority=5,
                )

            logger.info("Scheduled sync scan completed", projects=len(projects))
        except Exception as exc:
            logger.error(
                "Scheduled sync scan failed",
                error=str(exc),
                error_type=type(exc).__name__,
            )
        finally:
            db.close()

    async def enqueue_sync(
        self,
        *,
        project_id: str,
        tools: List[str],
        force_sync: bool,
        triggered_by: str,
        priority: int = 5,
        enqueue_task: bool = True,
    ) -> Tuple[str, str]:
        """Create SyncHistory/SyncJob records and enqueue task.

        Returns:
            (sync_history_id, sync_job_id)
        """
        db = SessionLocal()
        try:
            project = db.query(Project).filter(Project.id == project_id).first()
            if not project:
                raise ValueError(f"Project not found: {project_id}")

            if not project.enabled:
                raise ValueError(f"Project is disabled: {project_id}")

            if triggered_by == "scheduler":
                existing = db.query(SyncHistory).filter(
                    SyncHistory.project_id == project_id,
                    SyncHistory.status.in_([SyncStatusEnum.PENDING, SyncStatusEnum.RUNNING]),
                ).first()
                if existing:
                    logger.info(
                        "Skipping scheduled enqueue; project already has pending/running sync",
                        project_id=project_id,
                        existing_sync_id=existing.id,
                        existing_status=existing.status,
                    )
                    return existing.id, ""

            normalized_tools = tools or project.enabled_tools or ["drawings", "rfis", "submittals"]

            sync_id = str(uuid.uuid4())
            sync_history = SyncHistory(
                id=sync_id,
                project_id=project_id,
                status=SyncStatusEnum.PENDING,
                requested_tools=normalized_tools,
                force_sync=force_sync,
                triggered_by=triggered_by,
                started_at=datetime.now(),
            )
            db.add(sync_history)

            job_id = str(uuid.uuid4())
            sync_job = SyncJob(
                id=job_id,
                project_id=project_id,
                sync_history_id=sync_id,
                status=SyncStatusEnum.PENDING,
                requested_tools=normalized_tools,
                force_sync=force_sync,
                priority=priority,
                triggered_by=triggered_by,
            )
            db.add(sync_job)
            db.commit()

            if enqueue_task:
                task = QueuedSyncTask(
                    priority=priority,
                    created_at=datetime.now(),
                    job_id=job_id,
                    sync_id=sync_id,
                    project_id=project_id,
                    tools=normalized_tools,
                    force_sync=force_sync,
                    triggered_by=triggered_by,
                )
                await self.queue.put(task)

                logger.info(
                    "Sync task enqueued",
                    job_id=job_id,
                    sync_id=sync_id,
                    project_id=project_id,
                    tools=normalized_tools,
                    force_sync=force_sync,
                    triggered_by=triggered_by,
                    priority=priority,
                    queue_size=self.queue.qsize(),
                )
            else:
                logger.info(
                    "Sync task prepared for immediate execution",
                    job_id=job_id,
                    sync_id=sync_id,
                    project_id=project_id,
                    tools=normalized_tools,
                    force_sync=force_sync,
                    triggered_by=triggered_by,
                    priority=priority,
                )

            return sync_id, job_id
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    async def run_sync_now(
        self,
        *,
        project_id: str,
        tools: List[str],
        force_sync: bool,
        triggered_by: str,
        priority: int = 0,
    ) -> str:
        """Run sync immediately in request flow (sync_now=true)."""
        sync_id, job_id = await self.enqueue_sync(
            project_id=project_id,
            tools=tools,
            force_sync=force_sync,
            triggered_by=triggered_by,
            priority=priority,
            enqueue_task=False,
        )
        task = QueuedSyncTask(
            priority=priority,
            created_at=datetime.now(),
            job_id=job_id,
            sync_id=sync_id,
            project_id=project_id,
            tools=tools,
            force_sync=force_sync,
            triggered_by=triggered_by,
        )
        await self._execute_task(task)
        return sync_id

    async def _worker_loop(self, worker_number: int) -> None:
        """Worker consuming queued sync jobs."""
        logger.info("Sync worker started", worker=worker_number)

        try:
            while self.running:
                try:
                    task = await asyncio.wait_for(self.queue.get(), timeout=1.0)
                except asyncio.TimeoutError:
                    continue

                try:
                    await self._execute_task(task)
                finally:
                    self.queue.task_done()
        except asyncio.CancelledError:
            logger.info("Sync worker cancelled", worker=worker_number)
            raise
        except Exception as exc:
            logger.error(
                "Sync worker crashed",
                worker=worker_number,
                error=str(exc),
                error_type=type(exc).__name__,
            )
        finally:
            logger.info("Sync worker stopped", worker=worker_number)

    async def _execute_task(self, task: QueuedSyncTask) -> None:
        """Execute one sync task with concurrency control and full tracking updates."""
        async with self.semaphore:
            task_start = datetime.now()
            self.active_jobs[task.job_id] = {
                "sync_id": task.sync_id,
                "project_id": task.project_id,
                "started_at": task_start.isoformat(),
                "tools": task.tools,
            }

            logger.info(
                "Sync task execution started",
                job_id=task.job_id,
                sync_id=task.sync_id,
                project_id=task.project_id,
                tools=task.tools,
                force_sync=task.force_sync,
                triggered_by=task.triggered_by,
                priority=task.priority,
            )

            db = SessionLocal()
            try:
                project = db.query(Project).filter(Project.id == task.project_id).first()
                sync_history = db.query(SyncHistory).filter(SyncHistory.id == task.sync_id).first()
                sync_job = db.query(SyncJob).filter(SyncJob.id == task.job_id).first()

                if not project or not sync_history or not sync_job:
                    logger.error(
                        "Sync task references missing records",
                        job_id=task.job_id,
                        sync_id=task.sync_id,
                        project_found=bool(project),
                        sync_found=bool(sync_history),
                        job_found=bool(sync_job),
                    )
                    return

                sync_history.status = SyncStatusEnum.RUNNING
                sync_history.started_at = datetime.now()
                sync_history.triggered_by = task.triggered_by
                sync_job.status = SyncStatusEnum.RUNNING
                sync_job.started_at = datetime.now()
                db.commit()

                if task.force_sync:
                    metadata = db.query(SyncTrackingMetadata).filter(
                        SyncTrackingMetadata.project_id == project.id
                    ).first()
                    if not metadata:
                        metadata = SyncTrackingMetadata(id=str(uuid.uuid4()), project_id=project.id)
                        db.add(metadata)
                        db.flush()

                    self._reset_incremental_timestamps(metadata, task.tools)
                    db.commit()

                    logger.info(
                        "Force sync timestamps reset",
                        job_id=task.job_id,
                        sync_id=task.sync_id,
                        project_id=project.id,
                        tools=task.tools,
                    )

                slog = get_sync_logger(
                    module_name=__name__,
                    project=project,
                    job_id=task.job_id,
                    action="execute_sync_task",
                    status="running",
                    extra={
                        "sync_id": task.sync_id,
                        "tools": task.tools,
                        "triggered_by": task.triggered_by,
                        "priority": task.priority,
                    },
                )

                service = service_registry.get_service(project.platform, db)
                results = await retry_async(
                    lambda: service.sync(project, tools=task.tools, sync_history=sync_history),
                    max_attempts=3,
                    base_delay_seconds=1.0,
                    module_name=__name__,
                    action="service.sync",
                    project=project,
                    job_id=task.job_id,
                )

                successful_tools = [r.tool for r in results if r.status == SyncStatusEnum.SUCCESS]
                failed_tools = [r.tool for r in results if r.status == SyncStatusEnum.FAILED]

                sync_history.successful_tools = successful_tools
                sync_history.failed_tools = failed_tools
                sync_history.items_synced = sum(r.items_synced for r in results)
                sync_history.items_failed = sum(r.items_failed for r in results)
                sync_history.files_downloaded = sum(r.files_downloaded for r in results)
                sync_history.bytes_downloaded = sum(r.bytes_downloaded for r in results)

                if not failed_tools:
                    sync_history.status = SyncStatusEnum.SUCCESS
                elif successful_tools:
                    sync_history.status = SyncStatusEnum.PARTIAL
                else:
                    sync_history.status = SyncStatusEnum.FAILED

                sync_history.completed_at = datetime.now()
                sync_history.duration_seconds = (
                    sync_history.completed_at - (sync_history.started_at or sync_history.completed_at)
                ).total_seconds()

                project.last_sync_at = datetime.now()

                sync_job.status = sync_history.status
                sync_job.completed_at = datetime.now()
                sync_job.new_revisions = sync_history.items_synced
                sync_job.files_saved = sync_history.files_downloaded
                sync_job.errors_count = sync_history.items_failed

                auto_report = None
                if sync_history.status == SyncStatusEnum.SUCCESS:
                    try:
                        auto_report = generate_prebid_report_after_sync(
                            db=db,
                            project=project,
                            sync_job=sync_job,
                            requested_tools=task.tools,
                            current_only=True,
                        )
                    except Exception as report_exc:
                        logger.error(
                            "Auto pre-bid report generation failed",
                            job_id=task.job_id,
                            sync_id=task.sync_id,
                            project_id=task.project_id,
                            error=str(report_exc),
                            error_type=type(report_exc).__name__,
                        )

                db.commit()

                log_sync_summary(
                    module_name=__name__,
                    project=project,
                    job_id=task.job_id,
                    category_counts={
                        "requested": len(task.tools),
                        "successful_tools": len(successful_tools),
                        "failed_tools": len(failed_tools),
                    },
                    files_saved=int(sync_history.files_downloaded or 0),
                    files_skipped=0,
                    errors_count=int(sync_history.items_failed or 0),
                    duration_seconds=sync_history.duration_seconds,
                    status=str(sync_history.status),
                )

                logger.info(
                    "Sync task execution completed",
                    job_id=task.job_id,
                    sync_id=task.sync_id,
                    project_id=task.project_id,
                    status=sync_history.status,
                    new_revisions=sync_job.new_revisions,
                    files_saved=sync_job.files_saved,
                    errors_count=sync_job.errors_count,
                )

                if auto_report is not None:
                    logger.info(
                        "AI report generated after sync",
                        job_id=task.job_id,
                        sync_id=task.sync_id,
                        project_id=task.project_id,
                        ai_report_id=auto_report.id,
                        ai_report_file_path=auto_report.markdown_path or auto_report.file_path,
                        ai_report_excel_path=auto_report.excel_path,
                        ai_report_view_url=f"/api/reports/{auto_report.id}",
                        ai_report_download_url=f"/api/reports/{auto_report.id}/download" if auto_report.excel_path else None,
                    )
            except Exception as exc:
                db.rollback()

                mapped = classify_exception(exc)
                error_context = mapped.to_dict() if isinstance(mapped, SyncError) else {"message": str(mapped)}

                sync_history = db.query(SyncHistory).filter(SyncHistory.id == task.sync_id).first()
                sync_job = db.query(SyncJob).filter(SyncJob.id == task.job_id).first()

                if sync_history:
                    sync_history.status = SyncStatusEnum.FAILED
                    sync_history.error_message = mapped.message
                    sync_history.error_details = {
                        "error_summary": {
                            "category": mapped.category,
                            "transient": mapped.transient,
                            "critical": mapped.critical,
                            "message": mapped.message,
                        },
                        "failed_items": [
                            {
                                "tool": "scheduler",
                                "reason": mapped.message,
                                "category": mapped.category,
                            }
                        ],
                        "context": error_context.get("context", {}),
                    }
                    sync_history.completed_at = datetime.now()
                    if sync_history.started_at:
                        sync_history.duration_seconds = (sync_history.completed_at - sync_history.started_at).total_seconds()

                if sync_job:
                    sync_job.status = SyncStatusEnum.FAILED
                    sync_job.completed_at = datetime.now()
                    sync_job.error_message = f"{mapped.category}: {mapped.message}"
                    current_errors = int(sync_job.errors_count or 0)
                    sync_job.errors_count = current_errors + 1

                try:
                    db.commit()
                except Exception:
                    db.rollback()

                logger.error(
                    "Sync task execution failed",
                    job_id=task.job_id,
                    sync_id=task.sync_id,
                    project_id=task.project_id,
                    error=mapped.message,
                    error_type=type(exc).__name__,
                    error_category=mapped.category,
                    transient=mapped.transient,
                    critical=mapped.critical,
                )
            finally:
                self.active_jobs.pop(task.job_id, None)
                db.close()

    @staticmethod
    def _reset_incremental_timestamps(metadata: SyncTrackingMetadata, tools: List[str]) -> None:
        """Clear tool-level incremental timestamps for force sync runs."""
        tool_set = {tool.lower() for tool in (tools or [])}
        if "drawings" in tool_set:
            metadata.last_drawings_sync_at = None
        if "specifications" in tool_set:
            metadata.last_specifications_sync_at = None
        if "rfis" in tool_set:
            metadata.last_rfis_sync_at = None
        if "submittals" in tool_set:
            metadata.last_submittals_sync_at = None
        if "safety" in tool_set:
            metadata.last_safety_sync_at = None
        if "meetings" in tool_set:
            metadata.last_meetings_sync_at = None


_sync_scheduler: Optional[SyncSchedulerService] = None


def get_sync_scheduler() -> SyncSchedulerService:
    """Singleton accessor for sync scheduler service."""
    global _sync_scheduler
    if _sync_scheduler is None:
        _sync_scheduler = SyncSchedulerService()
    return _sync_scheduler
