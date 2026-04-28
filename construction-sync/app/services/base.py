"""
Abstract base class and factory for platform-specific sync services.
Defines the interface that all platform services must implement.
"""
from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional
from dataclasses import dataclass
from sqlalchemy.orm import Session
from app.db.models import Project, SyncHistory, SyncStatusEnum, ToolEnum
from app.core.logging_config import get_logger
from app.core.errors import classify_exception

logger = get_logger(__name__)


@dataclass
class SyncResult:
    """Result of a sync operation."""
    status: SyncStatusEnum
    tool: str
    items_synced: int = 0
    items_failed: int = 0
    files_downloaded: int = 0
    bytes_downloaded: int = 0
    error_message: Optional[str] = None
    error_details: Optional[Dict[str, Any]] = None


class PlatformSyncService(ABC):
    """
    Abstract base class for platform-specific sync services.
    Implement this for each supported platform (Procore, ACC, HammerTech, etc.).
    """

    def __init__(self, db: Session):
        self.db = db
        self.logger = logger

    @abstractmethod
    async def authenticate(self, project: Project) -> bool:
        """
        Authenticate with the platform and obtain/refresh access tokens.
        Returns True if authentication successful, False otherwise.
        """
        pass

    @abstractmethod
    async def sync_drawings(self, project: Project) -> SyncResult:
        """Sync drawings/plans from the platform."""
        pass

    @abstractmethod
    async def sync_specifications(self, project: Project) -> SyncResult:
        """Sync specifications/divisions from the platform."""
        pass

    @abstractmethod
    async def sync_rfis(self, project: Project) -> SyncResult:
        """Sync RFIs (Requests for Information) from the platform."""
        pass

    @abstractmethod
    async def sync_submittals(self, project: Project) -> SyncResult:
        """Sync submittals and their attachments from the platform."""
        pass

    async def sync_safety(self, project: Project) -> SyncResult:
        """
        Sync safety data (observations, incidents, etc.).
        Default: Not implemented for all platforms. Override in subclass if supported.
        """
        return SyncResult(
            status=SyncStatusEnum.FAILED,
            tool="safety",
            error_message="Safety sync not supported for this platform"
        )

    async def sync_meetings(self, project: Project) -> SyncResult:
        """
        Sync meetings and meeting minutes.
        Default: Not implemented for all platforms. Override in subclass if supported.
        """
        return SyncResult(
            status=SyncStatusEnum.FAILED,
            tool="meetings",
            error_message="Meetings sync not supported for this platform"
        )

    async def sync(
        self,
        project: Project,
        tools: Optional[List[str]] = None,
        sync_history: Optional[SyncHistory] = None,
    ) -> List[SyncResult]:
        """
        Execute sync for specified tools.
        If tools is None, use project.enabled_tools.
        """
        tools = tools or project.enabled_tools or [
            ToolEnum.DRAWINGS,
            ToolEnum.RFIS,
            ToolEnum.SUBMITTALS,
        ]

        results = []
        
        for tool in tools:
            try:
                if tool == ToolEnum.DRAWINGS:
                    result = await self.sync_drawings(project)
                elif tool == ToolEnum.SPECIFICATIONS:
                    result = await self.sync_specifications(project)
                elif tool == ToolEnum.RFIS:
                    result = await self.sync_rfis(project)
                elif tool == ToolEnum.SUBMITTALS:
                    result = await self.sync_submittals(project)
                elif tool == ToolEnum.SAFETY:
                    result = await self.sync_safety(project)
                elif tool == ToolEnum.MEETINGS:
                    result = await self.sync_meetings(project)
                else:
                    result = SyncResult(
                        status=SyncStatusEnum.FAILED,
                        tool=tool,
                        error_message=f"Unknown tool: {tool}"
                    )
                
                results.append(result)
            except Exception as e:
                mapped = classify_exception(e)
                logger.error(
                    "Error syncing tool",
                    project_id=project.id,
                    tool=tool,
                    error=mapped.message,
                    error_category=mapped.category,
                    transient=mapped.transient,
                    exc_info=True
                )
                results.append(SyncResult(
                    status=SyncStatusEnum.FAILED,
                    tool=tool,
                    error_message=mapped.message,
                    error_details={
                        "exception_type": type(e).__name__,
                        "category": mapped.category,
                        "transient": mapped.transient,
                        "critical": mapped.critical,
                    },
                ))

        return results


class PlatformServiceRegistry:
    """
    Factory/registry for platform-specific sync services.
    Instantiates the correct service based on project platform.
    """

    def __init__(self):
        self._services = {}

    def register(self, platform: str, service_class):
        """Register a service class for a platform."""
        self._services[platform] = service_class
        logger.info("Registered platform service", platform=platform, service=service_class.__name__)

    def get_service(self, platform: str, db: Session) -> PlatformSyncService:
        """Get an instance of the service for a platform."""
        if platform not in self._services:
            raise ValueError(f"Unknown platform: {platform}")
        service_class = self._services[platform]
        return service_class(db)

    def get_available_platforms(self) -> List[str]:
        """Get list of registered platforms."""
        return list(self._services.keys())
