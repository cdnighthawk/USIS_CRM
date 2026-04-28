"""
HammerTech sync service implementation.

Phase 2 Task 3 Enhancement:
- Bearer-token authentication with project-level credentials
- Full safety sync for observations, inspections, incidents, and meetings
- Incremental sync using last_safety_sync_at / last_meetings_sync_at timestamps
- Revision history handling with `is_current` tracking
- SHA-256 checksum validation and duplicate-content skip
- Continue-on-failure behavior for resilient long-running sync jobs
- Structured logging with rich context for production diagnostics
"""
from typing import Any, Dict, List, Optional, Tuple
from datetime import datetime
import asyncio
import uuid
import os
import httpx
from sqlalchemy.orm import Session
from sqlalchemy import and_
from app.services.base import PlatformSyncService, SyncResult
from app.services.auth.hammertech import HammertechAuthManager
from app.core.http_client import PlatformHttpClient
from app.core.config import settings
from app.db.models import (
    Project,
    SyncStatusEnum,
    ToolEnum,
    SyncedFile,
    SyncTrackingMetadata,
    PlatformEnum,
)
from app.core.logging_config import get_logger
from app.core.logging import get_sync_logger
from app.core.errors import classify_exception
from app.storage.manager import get_storage_manager
from app.db.session import SessionLocal

logger = get_logger(__name__)


class HammertechSyncService(PlatformSyncService):
    """Syncs safety/quality documents from HammerTech with revision tracking.

    This service focuses on HammerTech strengths:
    - Observations
    - Inspections
    - Incidents
    - Meetings

    Each item update or attachment change is treated as a potential new revision.
    Full history is preserved in `synced_files`; latest for each logical item is marked
    via `is_current=True`.
    """

    SAFETY_ENTITIES: Tuple[str, ...] = (
        "observations",
        "inspections",
        "incidents",
        "meetings",
    )

    def __init__(self, db: Session):
        super().__init__(db)
        self.auth_manager = HammertechAuthManager()
        self.base_url = (settings.hammertech_api_base_url or "https://api.hammertechglobal.com/v1").rstrip("/")

    def _sync_logger(self, project: Project, action: str, **extra: Any):
        return get_sync_logger(
            module_name=__name__,
            project=project,
            action=action,
            category="hammertech",
            extra=extra,
        )

    async def authenticate(self, project: Project) -> bool:
        """Validate and persist HammerTech Bearer token for the project.

        Credential lookup order:
        1. Encrypted project `api_key`
        2. Encrypted project `access_token`
        3. Environment default `HAMMERTECH_API_KEY`

        If a non-project token is used, it is copied into project `api_key` for
        consistency with the existing auth manager pattern.
        """
        try:
            slog = self._sync_logger(project, "authenticate")
            slog.info("HammerTech authenticate start")

            api_token = project.get_encrypted_field("api_key")
            token_source = "project.api_key"

            if not api_token:
                api_token = project.get_encrypted_field("access_token")
                token_source = "project.access_token"

            if not api_token and settings.hammertech_api_key:
                api_token = settings.hammertech_api_key
                token_source = "settings.hammertech_api_key"

            if not api_token:
                logger.error(
                    "HammerTech token missing",
                    project_id=project.id,
                    expected_fields=["api_key", "access_token"],
                )
                return False

            slog.info(
                "Validating HammerTech token",
                token_source=token_source,
            )

            is_valid = await self.auth_manager.validate_token(api_token)
            if not is_valid:
                logger.error("HammerTech token validation failed", project_id=project.id)
                return False

            if token_source != "project.api_key":
                project.set_encrypted_field("api_key", api_token)
                self.db.commit()
                slog.info(
                    "HammerTech token persisted to project.api_key",
                    original_source=token_source,
                )

            slog.info("HammerTech authentication successful", status="success")
            return True
        except Exception as exc:
            mapped = classify_exception(exc)
            logger.error(
                "HammerTech authentication error",
                project_id=project.id,
                error=mapped.message,
                error_type=type(exc).__name__,
                error_category=mapped.category,
            )
            return False

    async def _get_http_client(self, project: Project) -> PlatformHttpClient:
        """Create authenticated client for downloads and generic calls."""
        token = project.get_encrypted_field("api_key") or project.get_encrypted_field("access_token")
        if not token:
            raise ValueError(f"No HammerTech token available for project {project.id}")

        return PlatformHttpClient(
            base_url=(project.base_url or self.base_url),
            access_token=token,
            headers={"Accept": "application/json"},
        )

    def _project_slug(self, project: Project) -> str:
        """Build normalized project slug for local storage paths."""
        return (project.name or str(project.id)).strip().lower().replace(" ", "-")

    @staticmethod
    def _parse_datetime(value: Optional[str]) -> Optional[datetime]:
        """Parse ISO-like datetime strings safely."""
        if not value:
            return None
        try:
            text = value.strip()
            if text.endswith("Z"):
                text = text.replace("Z", "+00:00")
            return datetime.fromisoformat(text)
        except Exception:
            return None

    @staticmethod
    def _extract_items(payload: Any) -> List[Dict[str, Any]]:
        """Normalize response payload to list of item dicts."""
        if payload is None:
            return []

        if isinstance(payload, list):
            return [x for x in payload if isinstance(x, dict)]

        if isinstance(payload, dict):
            for key in ("data", "items", "results", "records", "value"):
                value = payload.get(key)
                if isinstance(value, list):
                    return [x for x in value if isinstance(x, dict)]
            return [payload]

        return []

    @staticmethod
    def _extract_attachments(item: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Extract attachments from multiple possible HammerTech response shapes."""
        candidates: List[Any] = [
            item.get("attachments"),
            item.get("files"),
            item.get("photos"),
            item.get("documents"),
            item.get("media"),
            item.get("evidence"),
            item.get("resources"),
        ]

        collected: List[Dict[str, Any]] = []
        for candidate in candidates:
            if isinstance(candidate, list):
                for entry in candidate:
                    if isinstance(entry, dict):
                        collected.append(entry)
            elif isinstance(candidate, dict):
                nested = candidate.get("data")
                if isinstance(nested, list):
                    for entry in nested:
                        if isinstance(entry, dict):
                            collected.append(entry)

        return collected

    async def _request_json(
        self,
        client: PlatformHttpClient,
        url: str,
        project_id: str,
        params: Optional[Dict[str, Any]] = None,
        max_attempts: int = 4,
    ) -> Any:
        """GET JSON with retry/backoff and 429 awareness."""
        last_error: Optional[Exception] = None

        for attempt in range(1, max_attempts + 1):
            try:
                timeout = httpx.Timeout(120.0)
                async with httpx.AsyncClient(timeout=timeout) as raw_client:
                    response = await raw_client.get(url, headers=client.headers, params=params)

                if response.status_code == 429:
                    retry_after = response.headers.get("Retry-After")
                    wait_seconds = float(retry_after) if retry_after and retry_after.isdigit() else min(2 ** attempt, 20)
                    logger.warning(
                        "HammerTech rate limited",
                        project_id=project_id,
                        url=url,
                        attempt=attempt,
                        wait_seconds=wait_seconds,
                    )
                    await asyncio.sleep(wait_seconds)
                    continue

                if response.status_code >= 500:
                    wait_seconds = min(2 ** attempt, 20)
                    logger.warning(
                        "HammerTech server error, retrying",
                        project_id=project_id,
                        url=url,
                        status_code=response.status_code,
                        attempt=attempt,
                        wait_seconds=wait_seconds,
                    )
                    await asyncio.sleep(wait_seconds)
                    continue

                response.raise_for_status()
                content_type = response.headers.get("content-type", "")
                if "application/json" in content_type.lower():
                    return response.json()

                text = response.text.strip()
                if not text:
                    return {}
                return response.json()

            except Exception as exc:
                last_error = exc
                wait_seconds = min(2 ** attempt, 20)
                logger.warning(
                    "HammerTech request failed, retrying",
                    project_id=project_id,
                    url=url,
                    attempt=attempt,
                    wait_seconds=wait_seconds,
                    error=str(exc),
                    error_type=type(exc).__name__,
                )
                await asyncio.sleep(wait_seconds)

        raise RuntimeError(f"HammerTech request failed after {max_attempts} attempts: {last_error}")

    async def _iter_entity_pages(
        self,
        client: PlatformHttpClient,
        project: Project,
        entity: str,
        since: Optional[datetime],
        page_size: int = 100,
    ) -> List[Dict[str, Any]]:
        """Fetch all records for an entity with tolerant pagination handling."""
        base = (project.base_url or self.base_url).rstrip("/")
        project_id = project.external_project_id

        endpoint_candidates = [
            f"{base}/projects/{project_id}/{entity}",
            f"{base}/projects/{project_id}/safety/{entity}",
            f"{base}/accounts/{project.account_id}/projects/{project_id}/{entity}" if project.account_id else None,
        ]
        endpoint_candidates = [x for x in endpoint_candidates if x]

        params: Dict[str, Any] = {"limit": page_size, "skip": 0}
        if since:
            params["updated_after"] = since.isoformat()

        for endpoint in endpoint_candidates:
            logger.info(
                "HammerTech fetch entity start",
                project_id=project.id,
                entity=entity,
                endpoint=endpoint,
                incremental=bool(since),
                since=since,
            )

            records: List[Dict[str, Any]] = []
            use_cursor = False
            cursor: Optional[str] = None
            page_count = 0
            received_404 = False

            while True:
                page_count += 1
                request_params = dict(params)
                if use_cursor and cursor:
                    request_params = {"cursor": cursor, "limit": page_size}

                try:
                    payload = await self._request_json(
                        client=client,
                        url=endpoint,
                        project_id=project.id,
                        params=request_params,
                    )
                except Exception as exc:
                    message = str(exc)
                    if "404" in message:
                        received_404 = True
                        logger.warning(
                            "HammerTech entity endpoint not available",
                            project_id=project.id,
                            entity=entity,
                            endpoint=endpoint,
                            error=message,
                        )
                        break
                    logger.error(
                        "HammerTech entity fetch failed",
                        project_id=project.id,
                        entity=entity,
                        endpoint=endpoint,
                        page=page_count,
                        error=message,
                        error_type=type(exc).__name__,
                    )
                    raise

                items = self._extract_items(payload)
                logger.info(
                    "HammerTech entity page received",
                    project_id=project.id,
                    entity=entity,
                    endpoint=endpoint,
                    page=page_count,
                    count=len(items),
                    skip=params.get("skip"),
                )

                if not items:
                    logger.info(
                        "HammerTech entity page empty",
                        project_id=project.id,
                        entity=entity,
                        endpoint=endpoint,
                        page=page_count,
                    )
                    break

                records.extend(items)

                next_cursor = None
                if isinstance(payload, dict):
                    next_cursor = payload.get("next_cursor") or payload.get("nextCursor")
                    has_more = payload.get("has_more")
                    if has_more is False and not next_cursor:
                        break

                if next_cursor:
                    use_cursor = True
                    cursor = str(next_cursor)
                    logger.info(
                        "HammerTech using cursor pagination",
                        project_id=project.id,
                        entity=entity,
                        cursor=cursor,
                    )
                    continue

                if len(items) < page_size:
                    break

                params["skip"] = int(params.get("skip", 0)) + page_size

            if records:
                logger.info(
                    "HammerTech entity fetch complete",
                    project_id=project.id,
                    entity=entity,
                    endpoint=endpoint,
                    total=len(records),
                    pages=page_count,
                )
                return records

            if not received_404:
                logger.info(
                    "HammerTech entity endpoint returned no data",
                    project_id=project.id,
                    entity=entity,
                    endpoint=endpoint,
                )

        logger.warning(
            "HammerTech entity fetch yielded no records across all endpoint candidates",
            project_id=project.id,
            entity=entity,
        )
        return []

    def _build_revision(self, item: Dict[str, Any], attachment: Optional[Dict[str, Any]] = None) -> str:
        """Build deterministic revision token from explicit revision or timestamps."""
        if attachment:
            for key in ("revision", "version", "version_number", "sequence"):
                value = attachment.get(key)
                if value not in (None, ""):
                    return str(value)

            for key in ("updated_at", "updatedAt", "modified_at", "modifiedAt", "created_at", "createdAt"):
                value = attachment.get(key)
                if value:
                    token = str(value).replace(":", "").replace("-", "").replace("+", "").replace(".", "")
                    return token[:20]

        for key in ("revision", "version", "version_number", "sequence"):
            value = item.get(key)
            if value not in (None, ""):
                return str(value)

        for key in ("updated_at", "updatedAt", "modified_at", "modifiedAt", "created_at", "createdAt"):
            value = item.get(key)
            if value:
                token = str(value).replace(":", "").replace("-", "").replace("+", "").replace(".", "")
                return token[:20]

        return "1"

    @staticmethod
    def _guess_extension(name: str, mime: Optional[str] = None) -> str:
        """Guess file extension from name/mime with safe fallback."""
        if name and "." in name:
            ext = os.path.splitext(name)[1]
            if ext:
                return ext

        mime_map = {
            "application/pdf": ".pdf",
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp",
            "application/msword": ".doc",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
            "text/plain": ".txt",
        }
        if mime and mime in mime_map:
            return mime_map[mime]

        return ".bin"

    async def _process_item_attachments(
        self,
        *,
        db: Session,
        client: PlatformHttpClient,
        storage,
        project: Project,
        result: SyncResult,
        entity: str,
        item: Dict[str, Any],
    ) -> Tuple[int, int]:
        """Process one HammerTech logical item and all its attachments.

        Returns:
            (records_created, records_failed)
        """
        created = 0
        failed = 0

        item_external_id = str(item.get("id") or item.get("uuid") or item.get("external_id") or "")
        if not item_external_id:
            logger.warning(
                "HammerTech item skipped: missing external ID",
                project_id=project.id,
                entity=entity,
                keys=list(item.keys())[:20],
            )
            return 0, 1

        item_number = str(item.get("number") or item.get("code") or item_external_id)
        item_title = str(item.get("title") or item.get("name") or item.get("subject") or f"{entity}-{item_number}")
        item_status = str(item.get("status") or "")

        logical_item_key = f"{entity}:{item_external_id}"

        attachments = self._extract_attachments(item)
        if not attachments:
            logger.info(
                "HammerTech item has no attachments",
                project_id=project.id,
                entity=entity,
                external_id=item_external_id,
                title=item_title,
            )
            return 0, 0

        logger.info(
            "HammerTech item attachment processing start",
            project_id=project.id,
            entity=entity,
            external_id=item_external_id,
            item_number=item_number,
            title=item_title,
            status=item_status,
            attachments=len(attachments),
        )

        sequence = 0
        for attachment in attachments:
            sequence += 1
            try:
                attachment_id = str(
                    attachment.get("id")
                    or attachment.get("uuid")
                    or attachment.get("external_id")
                    or f"{item_external_id}-att-{sequence}"
                )
                attachment_name = str(
                    attachment.get("file_name")
                    or attachment.get("filename")
                    or attachment.get("name")
                    or attachment.get("title")
                    or f"attachment_{sequence}"
                )
                attachment_url = (
                    attachment.get("url")
                    or attachment.get("download_url")
                    or attachment.get("downloadUrl")
                    or attachment.get("href")
                    or attachment.get("signed_url")
                )

                if not attachment_url:
                    logger.warning(
                        "HammerTech attachment missing download URL",
                        project_id=project.id,
                        entity=entity,
                        external_id=item_external_id,
                        attachment_id=attachment_id,
                        attachment_name=attachment_name,
                    )
                    failed += 1
                    result.items_failed += 1
                    continue

                revision = self._build_revision(item, attachment)
                item_updated_at = (
                    self._parse_datetime(item.get("updated_at"))
                    or self._parse_datetime(item.get("updatedAt"))
                    or self._parse_datetime(item.get("modified_at"))
                    or self._parse_datetime(item.get("modifiedAt"))
                )

                ext = self._guess_extension(attachment_name, attachment.get("content_type") or attachment.get("mime_type"))
                safe_base = os.path.splitext(attachment_name)[0]
                versioned_name = f"{safe_base}_v{revision}{ext}"

                logger.info(
                    "HammerTech downloading attachment",
                    project_id=project.id,
                    entity=entity,
                    external_id=item_external_id,
                    attachment_id=attachment_id,
                    attachment_name=attachment_name,
                    revision=revision,
                    url=attachment_url,
                )

                save_result = await storage.save_safety(
                    project_slug=self._project_slug(project),
                    observation_type=entity,
                    item_id=item_external_id,
                    file_name=versioned_name,
                    url=attachment_url,
                    client=client,
                    metadata={
                        "platform": "hammertech",
                        "platform_enum": PlatformEnum.HAMMERTECH,
                        "entity": entity,
                        "logical_item_key": logical_item_key,
                        "item_number": item_number,
                        "item_title": item_title,
                        "item_status": item_status,
                        "item_payload": item,
                        "attachment_payload": attachment,
                        "attachment_id": attachment_id,
                    },
                )

                if not save_result:
                    logger.warning(
                        "HammerTech attachment save returned empty",
                        project_id=project.id,
                        entity=entity,
                        external_id=item_external_id,
                        attachment_id=attachment_id,
                    )
                    failed += 1
                    result.items_failed += 1
                    continue

                checksum = save_result.get("checksum")
                file_path = save_result.get("file_path")
                file_name = save_result.get("file_name")
                file_size = int(save_result.get("size") or 0)

                if not checksum or not file_path:
                    logger.warning(
                        "HammerTech save result missing required fields",
                        project_id=project.id,
                        entity=entity,
                        external_id=item_external_id,
                        attachment_id=attachment_id,
                        has_checksum=bool(checksum),
                        has_file_path=bool(file_path),
                    )
                    failed += 1
                    result.items_failed += 1
                    continue

                checksum_ok = await storage.verify_checksum(file_path, checksum)
                if not checksum_ok:
                    logger.error(
                        "HammerTech checksum verification failed",
                        project_id=project.id,
                        entity=entity,
                        external_id=item_external_id,
                        attachment_id=attachment_id,
                        file_path=file_path,
                    )
                    failed += 1
                    result.items_failed += 1
                    continue

                current_same_checksum = db.query(SyncedFile).filter(
                    and_(
                        SyncedFile.project_id == project.id,
                        SyncedFile.tool == ToolEnum.SAFETY,
                        SyncedFile.item_type == entity,
                        SyncedFile.item_id == logical_item_key,
                        SyncedFile.is_current == True,
                        SyncedFile.file_checksum == checksum,
                    )
                ).first()

                if current_same_checksum:
                    logger.info(
                        "HammerTech identical current revision skipped",
                        project_id=project.id,
                        entity=entity,
                        external_id=item_external_id,
                        attachment_id=attachment_id,
                        checksum=checksum[:12],
                    )
                    continue

                logger.info(
                    "HammerTech marking prior revisions non-current",
                    project_id=project.id,
                    entity=entity,
                    logical_item_key=logical_item_key,
                )

                db.query(SyncedFile).filter(
                    and_(
                        SyncedFile.project_id == project.id,
                        SyncedFile.tool == ToolEnum.SAFETY,
                        SyncedFile.item_type == entity,
                        SyncedFile.item_id == logical_item_key,
                        SyncedFile.is_current == True,
                    )
                ).update({"is_current": False}, synchronize_session=False)

                synced_file = SyncedFile(
                    id=str(uuid.uuid4()),
                    project_id=project.id,
                    tool=ToolEnum.SAFETY,
                    item_type=entity,
                    item_id=logical_item_key,
                    item_name=f"{item_number}: {item_title} ({attachment_name})",
                    file_path=file_path,
                    file_size=file_size,
                    file_name=file_name,
                    file_checksum=checksum,
                    platform_url=attachment_url,
                    external_id=attachment_id,
                    revision=str(revision),
                    is_current=True,
                    external_updated_at=item_updated_at,
                    platform_updated_at=item_updated_at,
                    metadata={
                        "platform": "hammertech",
                        "entity": entity,
                        "logical_item_key": logical_item_key,
                        "item_external_id": item_external_id,
                        "item_number": item_number,
                        "item_title": item_title,
                        "item_status": item_status,
                        "attachment_id": attachment_id,
                        "attachment_name": attachment_name,
                        "attachment_sequence": sequence,
                        "attachment_payload": attachment,
                        "item_payload": item,
                    },
                )

                db.add(synced_file)
                db.flush()

                result.items_synced += 1
                result.files_downloaded += 1
                result.bytes_downloaded += file_size
                created += 1

                logger.info(
                    "HammerTech safety revision stored",
                    project_id=project.id,
                    entity=entity,
                    logical_item_key=logical_item_key,
                    external_id=item_external_id,
                    attachment_id=attachment_id,
                    revision=revision,
                    file_path=file_path,
                    file_size=file_size,
                    checksum=checksum[:12],
                )

            except Exception as exc:
                failed += 1
                result.items_failed += 1
                logger.error(
                    "HammerTech attachment processing failed",
                    project_id=project.id,
                    entity=entity,
                    external_id=item_external_id,
                    sequence=sequence,
                    error=str(exc),
                    error_type=type(exc).__name__,
                )
                continue

        logger.info(
            "HammerTech item attachment processing complete",
            project_id=project.id,
            entity=entity,
            external_id=item_external_id,
            created=created,
            failed=failed,
        )
        return created, failed

    async def _sync_entity(
        self,
        *,
        db: Session,
        client: PlatformHttpClient,
        storage,
        project: Project,
        result: SyncResult,
        entity: str,
        since: Optional[datetime],
    ) -> Tuple[int, int, int]:
        """Sync one HammerTech safety entity type end-to-end.

        Returns:
            (items_found, revisions_created, items_failed)
        """
        items_found = 0
        revisions_created = 0
        items_failed = 0

        logger.info(
            "HammerTech entity sync start",
            project_id=project.id,
            entity=entity,
            since=since,
        )

        records = await self._iter_entity_pages(
            client=client,
            project=project,
            entity=entity,
            since=since,
            page_size=100,
        )
        items_found = len(records)

        logger.info(
            "HammerTech entity records discovered",
            project_id=project.id,
            entity=entity,
            count=items_found,
        )

        for index, item in enumerate(records, start=1):
            try:
                logger.info(
                    "HammerTech processing entity item",
                    project_id=project.id,
                    entity=entity,
                    index=index,
                    total=items_found,
                )

                created, failed = await self._process_item_attachments(
                    db=db,
                    client=client,
                    storage=storage,
                    project=project,
                    result=result,
                    entity=entity,
                    item=item,
                )
                revisions_created += created
                items_failed += failed

            except Exception as exc:
                items_failed += 1
                result.items_failed += 1
                logger.error(
                    "HammerTech entity item failed",
                    project_id=project.id,
                    entity=entity,
                    index=index,
                    error=str(exc),
                    error_type=type(exc).__name__,
                )
                continue

        logger.info(
            "HammerTech entity sync complete",
            project_id=project.id,
            entity=entity,
            items_found=items_found,
            revisions_created=revisions_created,
            failed=items_failed,
        )
        return items_found, revisions_created, items_failed

    async def sync_safety(self, project: Project, force: bool = False) -> SyncResult:
        """Primary HammerTech sync for safety/quality artifacts.

        Entities synced:
        - observations
        - inspections
        - incidents
        - meetings

        Revision rules:
        - Preserve full history (never overwrite existing rows)
        - For each logical item, mark prior current records as `is_current=False`
        - Newest content saved with `is_current=True`
        - If checksum matches existing current revision, skip creating duplicate

        Incremental rules:
        - Uses `sync_tracking_metadata.last_safety_sync_at`
        - If `force=True`, ignores prior timestamp and performs full scan
        """
        slog = self._sync_logger(project, "sync_safety", category="safety")
        slog.info(
            "HammerTech safety sync start",
            external_project_id=project.external_project_id,
            force=force,
        )

        storage = get_storage_manager()
        db = SessionLocal()

        result = SyncResult(
            status=SyncStatusEnum.SUCCESS,
            tool=ToolEnum.SAFETY,
            items_synced=0,
            items_failed=0,
            files_downloaded=0,
            bytes_downloaded=0,
        )

        try:
            if not await self.authenticate(project):
                result.status = SyncStatusEnum.FAILED
                result.error_message = "HammerTech authentication failed"
                return result

            client = await self._get_http_client(project)

            tracking = db.query(SyncTrackingMetadata).filter(
                SyncTrackingMetadata.project_id == project.id
            ).first()
            if not tracking:
                tracking = SyncTrackingMetadata(id=str(uuid.uuid4()), project_id=project.id)
                db.add(tracking)
                db.flush()
                logger.info("HammerTech tracking metadata created", project_id=project.id)

            since = None if force else tracking.last_safety_sync_at
            if since:
                logger.info(
                    "HammerTech incremental safety sync",
                    project_id=project.id,
                    since=since,
                )
            else:
                logger.info(
                    "HammerTech full safety sync",
                    project_id=project.id,
                    reason="force=True or first sync",
                )

            total_items_found = 0
            total_revisions_created = 0
            total_entity_failures = 0

            for entity in self.SAFETY_ENTITIES:
                try:
                    found, created, failed = await self._sync_entity(
                        db=db,
                        client=client,
                        storage=storage,
                        project=project,
                        result=result,
                        entity=entity,
                        since=since,
                    )
                    total_items_found += found
                    total_revisions_created += created
                    total_entity_failures += failed
                except Exception as exc:
                    total_entity_failures += 1
                    result.items_failed += 1
                    logger.error(
                        "HammerTech entity sync crashed",
                        project_id=project.id,
                        entity=entity,
                        error=str(exc),
                        error_type=type(exc).__name__,
                    )
                    continue

            tracking.last_safety_sync_at = datetime.now()
            db.commit()

            logger.info(
                "HammerTech safety sync committed",
                project_id=project.id,
                items_found=total_items_found,
                revisions_created=total_revisions_created,
                items_synced=result.items_synced,
                items_failed=result.items_failed,
                files_downloaded=result.files_downloaded,
                bytes_downloaded=result.bytes_downloaded,
                last_safety_sync_at=tracking.last_safety_sync_at,
            )

            if result.items_failed > 0 and result.items_synced > 0:
                result.status = SyncStatusEnum.PARTIAL
            elif result.items_failed > 0 and result.items_synced == 0:
                result.status = SyncStatusEnum.FAILED
                result.error_message = "No safety items synced; all items failed or were inaccessible"
            elif result.items_synced == 0:
                result.status = SyncStatusEnum.PARTIAL
                result.error_message = "No new safety revisions found"
            else:
                result.status = SyncStatusEnum.SUCCESS

            logger.info(
                "HammerTech safety sync complete",
                project_id=project.id,
                status=result.status,
                items_synced=result.items_synced,
                items_failed=result.items_failed,
                files_downloaded=result.files_downloaded,
                bytes_downloaded=result.bytes_downloaded,
            )
            return result

        except Exception as exc:
            db.rollback()
            mapped = classify_exception(exc)
            logger.error(
                "HammerTech safety sync failed",
                project_id=project.id,
                error=mapped.message,
                error_type=type(exc).__name__,
                error_category=mapped.category,
            )
            result.status = SyncStatusEnum.FAILED
            result.error_message = mapped.message
            result.error_details = {
                "exception_type": type(exc).__name__,
                "category": mapped.category,
                "transient": mapped.transient,
                "critical": mapped.critical,
            }
            return result
        finally:
            db.close()

    async def sync_observations(self, project: Project, force: bool = False) -> SyncResult:
        """Optional helper to sync only observations."""
        return await self._sync_single_safety_entity(project, "observations", force=force)

    async def sync_inspections(self, project: Project, force: bool = False) -> SyncResult:
        """Optional helper to sync only inspections."""
        return await self._sync_single_safety_entity(project, "inspections", force=force)

    async def sync_incidents(self, project: Project, force: bool = False) -> SyncResult:
        """Optional helper to sync only incidents."""
        return await self._sync_single_safety_entity(project, "incidents", force=force)

    async def sync_meetings(self, project: Project, force: bool = False) -> SyncResult:
        """Sync meetings/minutes as a standalone operation.

        Note: meetings are also part of `sync_safety()`. This method exists for
        explicit `ToolEnum.MEETINGS` runs.
        """
        slog = self._sync_logger(project, "sync_meetings", category="meetings")
        slog.info("HammerTech meetings sync start", force=force)

        storage = get_storage_manager()
        db = SessionLocal()

        result = SyncResult(
            status=SyncStatusEnum.SUCCESS,
            tool=ToolEnum.MEETINGS,
            items_synced=0,
            items_failed=0,
            files_downloaded=0,
            bytes_downloaded=0,
        )

        try:
            if not await self.authenticate(project):
                result.status = SyncStatusEnum.FAILED
                result.error_message = "HammerTech authentication failed"
                return result

            client = await self._get_http_client(project)
            tracking = db.query(SyncTrackingMetadata).filter(
                SyncTrackingMetadata.project_id == project.id
            ).first()
            if not tracking:
                tracking = SyncTrackingMetadata(id=str(uuid.uuid4()), project_id=project.id)
                db.add(tracking)
                db.flush()

            since = None if force else tracking.last_meetings_sync_at
            found, created, failed = await self._sync_entity(
                db=db,
                client=client,
                storage=storage,
                project=project,
                result=result,
                entity="meetings",
                since=since,
            )

            tracking.last_meetings_sync_at = datetime.now()
            db.commit()

            logger.info(
                "HammerTech meetings sync committed",
                project_id=project.id,
                found=found,
                created=created,
                failed=failed,
                last_meetings_sync_at=tracking.last_meetings_sync_at,
            )

            if result.items_failed > 0 and result.items_synced > 0:
                result.status = SyncStatusEnum.PARTIAL
            elif result.items_failed > 0 and result.items_synced == 0:
                result.status = SyncStatusEnum.FAILED
                result.error_message = "No meeting records synced"
            elif result.items_synced == 0:
                result.status = SyncStatusEnum.PARTIAL
                result.error_message = "No new meeting revisions found"

            logger.info(
                "HammerTech meetings sync complete",
                project_id=project.id,
                status=result.status,
                items_synced=result.items_synced,
                items_failed=result.items_failed,
            )
            return result

        except Exception as exc:
            db.rollback()
            logger.error(
                "HammerTech meetings sync failed",
                project_id=project.id,
                error=str(exc),
                error_type=type(exc).__name__,
            )
            result.status = SyncStatusEnum.FAILED
            result.error_message = str(exc)
            return result
        finally:
            db.close()

    async def _sync_single_safety_entity(self, project: Project, entity: str, force: bool = False) -> SyncResult:
        """Internal helper for single-entity safety sync operations."""
        logger.info(
            "HammerTech single safety entity sync start",
            project_id=project.id,
            entity=entity,
            force=force,
        )

        storage = get_storage_manager()
        db = SessionLocal()

        result = SyncResult(
            status=SyncStatusEnum.SUCCESS,
            tool=ToolEnum.SAFETY,
            items_synced=0,
            items_failed=0,
            files_downloaded=0,
            bytes_downloaded=0,
        )

        try:
            if not await self.authenticate(project):
                result.status = SyncStatusEnum.FAILED
                result.error_message = "HammerTech authentication failed"
                return result

            client = await self._get_http_client(project)
            tracking = db.query(SyncTrackingMetadata).filter(
                SyncTrackingMetadata.project_id == project.id
            ).first()
            if not tracking:
                tracking = SyncTrackingMetadata(id=str(uuid.uuid4()), project_id=project.id)
                db.add(tracking)
                db.flush()

            since = None if force else tracking.last_safety_sync_at
            found, created, failed = await self._sync_entity(
                db=db,
                client=client,
                storage=storage,
                project=project,
                result=result,
                entity=entity,
                since=since,
            )

            tracking.last_safety_sync_at = datetime.now()
            db.commit()

            logger.info(
                "HammerTech single safety entity committed",
                project_id=project.id,
                entity=entity,
                found=found,
                created=created,
                failed=failed,
            )

            if result.items_failed > 0 and result.items_synced > 0:
                result.status = SyncStatusEnum.PARTIAL
            elif result.items_failed > 0 and result.items_synced == 0:
                result.status = SyncStatusEnum.FAILED
                result.error_message = f"No records synced for {entity}"
            elif result.items_synced == 0:
                result.status = SyncStatusEnum.PARTIAL
                result.error_message = f"No new revisions found for {entity}"

            return result

        except Exception as exc:
            db.rollback()
            logger.error(
                "HammerTech single safety entity failed",
                project_id=project.id,
                entity=entity,
                error=str(exc),
                error_type=type(exc).__name__,
            )
            result.status = SyncStatusEnum.FAILED
            result.error_message = str(exc)
            return result
        finally:
            db.close()

    async def sync_drawings(self, project: Project) -> SyncResult:
        """HammerTech is safety-centric and does not provide full drawing workflows."""
        logger.info("HammerTech drawings sync requested but unsupported", project_id=project.id)
        return SyncResult(
            status=SyncStatusEnum.FAILED,
            tool=ToolEnum.DRAWINGS,
            error_message="HammerTech drawings sync not supported. Use Procore/ACC for drawing management.",
        )

    async def sync_specifications(self, project: Project) -> SyncResult:
        """HammerTech is safety-centric and does not provide full specs workflows."""
        logger.info("HammerTech specifications sync requested but unsupported", project_id=project.id)
        return SyncResult(
            status=SyncStatusEnum.FAILED,
            tool=ToolEnum.SPECIFICATIONS,
            error_message="HammerTech specifications sync not supported. Use Procore/ACC for specification management.",
        )

    async def sync_rfis(self, project: Project) -> SyncResult:
        """HammerTech is safety-centric and does not provide full RFI workflows."""
        logger.info("HammerTech RFIs sync requested but unsupported", project_id=project.id)
        return SyncResult(
            status=SyncStatusEnum.FAILED,
            tool=ToolEnum.RFIS,
            error_message="HammerTech RFI sync not supported. Use Procore/ACC for RFI management.",
        )

    async def sync_submittals(self, project: Project) -> SyncResult:
        """HammerTech is safety-centric and does not provide submittal workflows."""
        logger.info("HammerTech submittals sync requested but unsupported", project_id=project.id)
        return SyncResult(
            status=SyncStatusEnum.FAILED,
            tool=ToolEnum.SUBMITTALS,
            error_message="HammerTech submittals sync not supported. Use Procore/ACC for submittal management.",
        )
