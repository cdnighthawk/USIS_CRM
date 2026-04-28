"""Centralized sync error hierarchy for resilient sync orchestration."""
from __future__ import annotations

from typing import Optional, Dict, Any


class SyncError(Exception):
    """Base error type for sync operations."""

    def __init__(
        self,
        message: str,
        *,
        transient: bool = False,
        critical: bool = False,
        category: str = "sync",
        context: Optional[Dict[str, Any]] = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.transient = transient
        self.critical = critical
        self.category = category
        self.context = context or {}

    def to_dict(self) -> Dict[str, Any]:
        return {
            "message": self.message,
            "transient": self.transient,
            "critical": self.critical,
            "category": self.category,
            "context": self.context,
        }


class AuthError(SyncError):
    def __init__(self, message: str, **kwargs) -> None:
        super().__init__(message, category="auth", **kwargs)


class PlatformError(SyncError):
    def __init__(self, message: str, **kwargs) -> None:
        super().__init__(message, category="platform", **kwargs)


class DownloadError(SyncError):
    def __init__(self, message: str, **kwargs) -> None:
        super().__init__(message, category="download", **kwargs)


class StorageError(SyncError):
    def __init__(self, message: str, **kwargs) -> None:
        super().__init__(message, category="storage", **kwargs)


class DatabaseError(SyncError):
    def __init__(self, message: str, **kwargs) -> None:
        super().__init__(message, category="database", critical=True, **kwargs)


class PermissionErrorSync(SyncError):
    def __init__(self, message: str, **kwargs) -> None:
        super().__init__(message, category="permission", **kwargs)


class DiskSpaceError(StorageError):
    def __init__(self, message: str, **kwargs) -> None:
        super().__init__(message, critical=True, **kwargs)


def classify_exception(exc: Exception) -> SyncError:
    """Map arbitrary exception to typed SyncError."""
    text = str(exc).lower()

    if isinstance(exc, SyncError):
        return exc

    if "401" in text or "unauthorized" in text or "token" in text:
        return AuthError(str(exc), transient=True)

    if "429" in text or "timeout" in text or "temporarily" in text or "connection" in text:
        return PlatformError(str(exc), transient=True)

    if "permission denied" in text or "forbidden" in text:
        return PermissionErrorSync(str(exc), transient=False)

    if "no space" in text or "disk full" in text:
        return DiskSpaceError(str(exc), transient=False)

    if "database" in text or "sql" in text:
        return DatabaseError(str(exc), transient=False)

    if "download" in text or "stream" in text:
        return DownloadError(str(exc), transient=True)

    if "path" in text or "file" in text or "storage" in text:
        return StorageError(str(exc), transient=False)

    return PlatformError(str(exc), transient=False)
