"""Context-aware logging helpers for sync operations.

Provides bound structured loggers with consistent fields:
- project_id / project_slug / platform
- sync_job_id
- category / external_id / revision
- action / status
"""
from __future__ import annotations

from typing import Optional, Any, Dict
from app.core.logging_config import get_logger


def _project_slug_from_name(name: Optional[str]) -> Optional[str]:
    if not name:
        return None
    return name.strip().lower().replace(" ", "-")


def get_sync_logger(
    *,
    module_name: str,
    project: Optional[Any] = None,
    job_id: Optional[str] = None,
    category: Optional[str] = None,
    external_id: Optional[str] = None,
    revision: Optional[str] = None,
    action: Optional[str] = None,
    status: Optional[str] = None,
    extra: Optional[Dict[str, Any]] = None,
):
    """Return structured logger bound with sync context fields.

    Args:
        module_name: Name used to obtain logger instance.
        project: Optional ORM project object with `id`, `name`, and `platform`.
        job_id: Optional sync job ID.
        category: Tool category (drawings/rfis/submittals/safety/etc).
        external_id: External platform item/revision id.
        revision: Revision/version token.
        action: Current action string.
        status: Current status string.
        extra: Additional context fields.
    """
    base_logger = get_logger(module_name)

    context: Dict[str, Any] = {
        "project_id": getattr(project, "id", None) if project is not None else None,
        "project_slug": _project_slug_from_name(getattr(project, "name", None)) if project is not None else None,
        "platform": str(getattr(project, "platform", "")) if project is not None else None,
        "sync_job_id": job_id,
        "category": category,
        "external_id": external_id,
        "revision": revision,
        "action": action,
        "status": status,
    }

    if extra:
        context.update(extra)

    clean_context = {k: v for k, v in context.items() if v not in (None, "")}
    return base_logger.bind(**clean_context)


def log_sync_summary(
    *,
    module_name: str,
    project: Optional[Any],
    job_id: Optional[str],
    category_counts: Dict[str, int],
    files_saved: int,
    files_skipped: int,
    errors_count: int,
    duration_seconds: Optional[float],
    status: str,
) -> None:
    """Emit standardized sync summary log line."""
    logger = get_sync_logger(
        module_name=module_name,
        project=project,
        job_id=job_id,
        action="sync_summary",
        status=status,
        extra={
            "category_counts": category_counts,
            "files_saved": files_saved,
            "files_skipped": files_skipped,
            "errors_count": errors_count,
            "duration_seconds": duration_seconds,
        },
    )
    logger.info("Sync job summary")
