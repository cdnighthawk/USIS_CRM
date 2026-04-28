"""Shared platform service registry used by API routes and background scheduler."""
from app.services.base import PlatformServiceRegistry
from app.db.models import PlatformEnum
from app.services.platforms.procore import ProcoreSyncService
from app.services.platforms.acc import AccSyncService
from app.services.platforms.hammertech import HammertechSyncService


service_registry = PlatformServiceRegistry()
service_registry.register(PlatformEnum.PROCORE, ProcoreSyncService)
service_registry.register(PlatformEnum.ACC, AccSyncService)
service_registry.register(PlatformEnum.HAMMERTECH, HammertechSyncService)
