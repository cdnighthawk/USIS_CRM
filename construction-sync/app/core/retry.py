"""Async retry helpers with exponential backoff for transient sync failures."""
from __future__ import annotations

from typing import Callable, Awaitable, TypeVar, Optional
import asyncio

from app.core.errors import SyncError, classify_exception
from app.core.logging import get_sync_logger

T = TypeVar("T")


async def retry_async(
    func: Callable[[], Awaitable[T]],
    *,
    max_attempts: int = 4,
    base_delay_seconds: float = 1.5,
    module_name: str = __name__,
    action: str = "retryable_call",
    project: Optional[object] = None,
    job_id: Optional[str] = None,
    category: Optional[str] = None,
) -> T:
    """Retry async callable on transient errors with exponential backoff."""
    last_error: Optional[Exception] = None

    for attempt in range(1, max_attempts + 1):
        try:
            return await func()
        except Exception as exc:  # noqa: PERF203
            mapped = classify_exception(exc)
            last_error = mapped

            log = get_sync_logger(
                module_name=module_name,
                project=project,
                job_id=job_id,
                category=category,
                action=action,
                status="retry" if mapped.transient and attempt < max_attempts else "failed",
                extra={
                    "attempt": attempt,
                    "max_attempts": max_attempts,
                    "error_category": mapped.category,
                    "transient": mapped.transient,
                    "critical": mapped.critical,
                    "error": str(mapped),
                },
            )

            if mapped.critical:
                log.error("Critical sync error encountered; aborting retries")
                raise mapped

            if mapped.transient and attempt < max_attempts:
                delay = base_delay_seconds * (2 ** (attempt - 1))
                log.warning("Transient sync error; retrying with backoff", delay_seconds=delay)
                await asyncio.sleep(delay)
                continue

            log.error("Non-retryable sync error or retry attempts exhausted")
            raise mapped

    raise classify_exception(last_error or RuntimeError("Retry loop exhausted"))
