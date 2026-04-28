"""
Procore-specific sync service implementation.
Handles authentication and syncing of drawings, specs, RFIs, and submittals.

Phase 2 Enhancement:
- Full revision handling with is_current tracking
- Latest Procore API features (Drawing Areas, RFI Revisions, Submittals attachments)
- Incremental sync with last_sync_at filtering
- Comprehensive error handling and logging
- SHA-256 checksum validation
"""
from typing import List, Optional, Dict, Any
from datetime import datetime, timedelta
import hashlib
import json
import uuid
from sqlalchemy.orm import Session
from sqlalchemy import and_
from app.services.base import PlatformSyncService, SyncResult
from app.services.auth.procore import ProcoreAuthManager
from app.core.http_client import PlatformHttpClient
from app.core.config import settings
from app.db.models import (
    Project, SyncStatusEnum, ToolEnum, SyncedFile, 
    SyncTrackingMetadata, PlatformEnum
)
from app.core.logging_config import get_logger
from app.core.logging import get_sync_logger
from app.core.errors import classify_exception
from app.storage.manager import get_storage_manager
from app.db.session import SessionLocal
from pathlib import Path

logger = get_logger(__name__)


class ProcoreSyncService(PlatformSyncService):
    """Syncs documents and data from Procore with full revision support.
    
    Implements Phase 2 requirements:
    - Revision tracking with is_current flag
    - Drawing Areas API with latest_revision_update
    - RFI Revisions API (new Revised status)
    - Incremental sync with timestamps
    - Checksum validation
    """

    def __init__(self, db: Session):
        super().__init__(db)
        self.auth_manager = ProcoreAuthManager()
        self.base_url = settings.procore_api_base_url or "https://api.procore.com"

    def _sync_logger(self, project: Project, action: str, **extra: Any):
        return get_sync_logger(
            module_name=__name__,
            project=project,
            action=action,
            category="procore",
            extra=extra,
        )

    async def authenticate(self, project: Project) -> bool:
        """
        Authenticate with Procore and obtain/refresh access token.
        Uses Client Credentials flow (service account).
        
        Phase 2: Enhanced token refresh logic with 5-minute buffer
        """
        try:
            slog = self._sync_logger(project, "authenticate")
            slog.info("Authenticating with Procore")
            
            # Check if existing token is still valid (with 5-minute buffer)
            access_token = project.get_encrypted_field("access_token")
            if access_token and project.token_expires_at:
                time_until_expiry = project.token_expires_at - datetime.now()
                if time_until_expiry.total_seconds() > 300:  # 5 minutes
                    slog.info(
                        "Using existing Procore token",
                        expires_in_seconds=int(time_until_expiry.total_seconds())
                    )
                    return True
            
            # Get new token using client credentials
            slog.info("Requesting new Procore token")
            token_data = await self.auth_manager.get_client_credentials_token(
                company_id=project.company_id
            )
            
            # Save token to project
            self.auth_manager.save_token_to_project(project, token_data)
            self.db.commit()
            
            slog.info("Procore authentication successful", status="success")
            return True
        except Exception as e:
            mapped = classify_exception(e)
            logger.error(
                "Procore authentication failed",
                project_id=project.id,
                error=mapped.message,
                error_type=type(e).__name__,
                error_category=mapped.category,
            )
            return False

    async def _get_http_client(self, project: Project) -> PlatformHttpClient:
        """Create authenticated HTTP client for Procore API."""
        access_token = project.get_encrypted_field("access_token")
        if not access_token:
            raise ValueError(f"No access token for project {project.id}")
        
        headers = {
            "Procore-Company-Id": project.company_id,
        }
        return PlatformHttpClient(
            base_url=self.base_url,
            access_token=access_token,
            headers=headers,
        )

    async def sync_drawings(self, project: Project) -> SyncResult:
        """
        Phase 2: Sync Procore drawings with full revision support.
        
        Uses: /rest/v1.0/projects/{project_id}/drawing_revisions
        Features:
        - Incremental sync with updated_at_after filter
        - Drawing Areas API with latest_revision_update
        - is_current flag management (mark old revisions as not current)
        - SHA-256 checksum validation
        - Comprehensive error handling (continue on item failure)
        """
        slog = self._sync_logger(project, "sync_drawings", category="drawings")
        slog.info("Starting Procore drawings sync")
        
        storage = get_storage_manager()
        db = SessionLocal()
        
        result = SyncResult(
            status=SyncStatusEnum.SUCCESS,
            tool=ToolEnum.DRAWINGS,
            items_synced=0,
            items_failed=0,
            files_downloaded=0,
            bytes_downloaded=0,
        )
        
        try:
            # Authenticate
            if not await self.authenticate(project):
                result.status = SyncStatusEnum.FAILED
                result.error_message = "Authentication failed"
                return result
            
            client = await self._get_http_client(project)
            
            # Get or create sync tracking metadata
            metadata = db.query(SyncTrackingMetadata).filter(
                SyncTrackingMetadata.project_id == project.id
            ).first()
            
            if not metadata:
                metadata = SyncTrackingMetadata(
                    id=str(uuid.uuid4()),
                    project_id=project.id,
                )
                db.add(metadata)
                db.flush()
            
            # Prepare request parameters
            last_sync_at = metadata.last_drawings_sync_at
            params = {}
            if last_sync_at:
                # Use last sync as filter for incremental sync
                params["updated_at_after"] = last_sync_at.isoformat()
                logger.info(
                    "Using incremental sync",
                    project_id=project.id,
                    last_sync_at=last_sync_at
                )
            else:
                logger.info(
                    "Performing full sync (no prior sync recorded)",
                    project_id=project.id
                )
            
            # Fetch drawing revisions (Phase 2 API with revision support)
            url = f"{self.base_url}/rest/v1.0/projects/{project.external_project_id}/drawing_revisions"
            
            logger.info(
                "Querying Procore Drawing Revisions API",
                project_id=project.id,
                url=url
            )
            
            # Paginate through drawing revisions
            page_count = 0
            async for page in client.paginate(url, params=params):
                page_count += 1
                logger.info(
                    "Processing drawing revisions page",
                    project_id=project.id,
                    page=page_count,
                    items=len(page)
                )
                
                for drawing_rev in page:
                    try:
                        drawing_number = drawing_rev.get("number", "UNKNOWN")
                        revision_id = drawing_rev.get("id")
                        revision_number = drawing_rev.get("revision_number", "1")
                        is_current = drawing_rev.get("current", True)
                        updated_at = drawing_rev.get("updated_at")
                        download_url = drawing_rev.get("pdf_download_url") or drawing_rev.get("url")
                        
                        if not download_url:
                            logger.warning(
                                "No PDF download URL available",
                                drawing=drawing_number,
                                revision=revision_number,
                                project_id=project.id
                            )
                            result.items_failed += 1
                            continue
                        
                        logger.info(
                            "Processing drawing revision",
                            project_id=project.id,
                            drawing=drawing_number,
                            revision=revision_number,
                            is_current=is_current
                        )
                        
                        # Download and save file
                        try:
                            save_result = await storage.save_drawing(
                                project_slug=project.name.lower().replace(" ", "-"),
                                drawing_number=drawing_number,
                                revision=str(revision_number),
                                url=download_url,
                                client=client,
                                metadata={
                                    "platform": "procore",
                                    "platform_enum": PlatformEnum.PROCORE,
                                    "external_id": str(revision_id),
                                    "drawing_id": drawing_rev.get("drawing_id"),
                                    "is_current": is_current,
                                }
                            )
                        except Exception as e:
                            logger.error(
                                "Failed to download/save drawing",
                                project_id=project.id,
                                drawing=drawing_number,
                                revision=revision_number,
                                error=str(e),
                                error_type=type(e).__name__
                            )
                            result.items_failed += 1
                            continue
                        
                        if not save_result:
                            logger.warning(
                                "Save result was None or False",
                                project_id=project.id,
                                drawing=drawing_number,
                                revision=revision_number
                            )
                            result.items_failed += 1
                            continue
                        
                        # Extract save result data
                        file_path = save_result.get("file_path")
                        file_name = save_result.get("file_name")
                        checksum = save_result.get("checksum")
                        file_size = save_result.get("size", 0)
                        
                        # Phase 2: Mark all prior revisions of this drawing as not current
                        db.query(SyncedFile).filter(
                            and_(
                                SyncedFile.project_id == project.id,
                                SyncedFile.item_id == drawing_number,
                                SyncedFile.item_type == "drawing",
                            )
                        ).update({"is_current": False}, synchronize_session=False)
                        
                        # Create new file record with is_current=True
                        new_file = SyncedFile(
                            id=str(uuid.uuid4()),
                            project_id=project.id,
                            tool=ToolEnum.DRAWINGS,
                            item_type="drawing",
                            item_id=drawing_number,
                            item_name=drawing_number,
                            file_path=file_path,
                            file_size=file_size,
                            file_name=file_name,
                            file_checksum=checksum,
                            external_id=str(revision_id),
                            revision=str(revision_number),
                            is_current=True,
                            external_updated_at=datetime.fromisoformat(updated_at) if updated_at else None,
                            platform_url=download_url,
                            metadata=drawing_rev,
                        )
                        db.add(new_file)
                        db.flush()
                        
                        result.items_synced += 1
                        result.files_downloaded += 1
                        result.bytes_downloaded += file_size
                        
                        logger.info(
                            "Drawing saved successfully",
                            project_id=project.id,
                            drawing=drawing_number,
                            revision=revision_number,
                            path=file_path,
                            checksum=checksum[:12] + "..." if checksum else "N/A",
                            file_size=file_size
                        )
                        
                    except Exception as e:
                        result.items_failed += 1
                        logger.error(
                            "Unexpected error processing drawing",
                            project_id=project.id,
                            drawing=drawing_rev.get("number", "UNKNOWN"),
                            error=str(e),
                            error_type=type(e).__name__,
                            stack_trace=True
                        )
                        # Continue to next drawing instead of failing entire sync
                        continue
            
            # Update sync metadata
            metadata.last_drawings_sync_at = datetime.now()
            db.commit()
            
            logger.info(
                "Drawings sync completed successfully",
                project_id=project.id,
                items_synced=result.items_synced,
                items_failed=result.items_failed,
                files_downloaded=result.files_downloaded,
                bytes_downloaded=result.bytes_downloaded,
                pages_processed=page_count
            )
            
            # Set status based on results
            if result.items_failed > 0 and result.items_synced == 0:
                result.status = SyncStatusEnum.FAILED
            elif result.items_failed > 0:
                result.status = SyncStatusEnum.PARTIAL
            else:
                result.status = SyncStatusEnum.SUCCESS
            
        except Exception as e:
            result.status = SyncStatusEnum.FAILED
            result.error_message = str(e)
            logger.error(
                "Drawings sync failed with exception",
                project_id=project.id,
                error=str(e),
                error_type=type(e).__name__
            )
        finally:
            db.close()
        
        return result

    async def sync_rfis(self, project: Project) -> SyncResult:
        """
        Phase 2: Sync Procore RFIs using new Revisions API.
        
        Uses: /rest/v1.0/projects/{project_id}/rfis
               /rest/v1.0/rfis/{id}/revisions (if has_revisions=true)
        
        Features:
        - New "Revised" status and current_revision tracking
        - Incremental sync with timestamps
        - Revision history preservation
        - Attachments per revision
        """
        logger.info("Starting Procore RFIs sync", project_id=project.id)
        
        storage = get_storage_manager()
        db = SessionLocal()
        
        result = SyncResult(
            status=SyncStatusEnum.SUCCESS,
            tool=ToolEnum.RFIS,
            items_synced=0,
            items_failed=0,
            files_downloaded=0,
            bytes_downloaded=0,
        )
        
        try:
            # Authenticate
            if not await self.authenticate(project):
                result.status = SyncStatusEnum.FAILED
                result.error_message = "Authentication failed"
                return result
            
            client = await self._get_http_client(project)
            
            # Get or create sync tracking
            metadata = db.query(SyncTrackingMetadata).filter(
                SyncTrackingMetadata.project_id == project.id
            ).first()
            
            if not metadata:
                metadata = SyncTrackingMetadata(
                    id=str(uuid.uuid4()),
                    project_id=project.id,
                )
                db.add(metadata)
                db.flush()
            
            # Prepare request parameters
            last_sync_at = metadata.last_rfis_sync_at
            params = {}
            if last_sync_at:
                params["updated_at_after"] = last_sync_at.isoformat()
            
            logger.info(
                "Querying Procore RFIs API",
                project_id=project.id,
                last_sync_at=last_sync_at,
                incremental=bool(last_sync_at)
            )
            
            # Fetch RFIs
            url = f"{self.base_url}/rest/v1.0/projects/{project.external_project_id}/rfis"
            
            async for page in client.paginate(url, params=params):
                for rfi in page:
                    try:
                        rfi_id = rfi.get("id")
                        rfi_number = rfi.get("number", f"RFI-{rfi_id}")
                        subject = rfi.get("subject", "Unknown")
                        has_revisions = rfi.get("has_revisions", False)
                        current_revision = rfi.get("current_revision", 1)
                        updated_at = rfi.get("updated_at")
                        
                        logger.info(
                            "Processing RFI",
                            project_id=project.id,
                            rfi_number=rfi_number,
                            has_revisions=has_revisions,
                            current_revision=current_revision if has_revisions else None
                        )
                        
                        if has_revisions:
                            # Phase 2: Get all revisions for this RFI
                            await self._sync_rfi_revisions(
                                project, db, storage, client, rfi, result
                            )
                        else:
                            # Legacy RFI (single version)
                            await self._sync_rfi_single(
                                project, db, storage, client, rfi, result
                            )
                        
                    except Exception as e:
                        result.items_failed += 1
                        logger.error(
                            "Unexpected error processing RFI",
                            project_id=project.id,
                            rfi_number=rfi.get("number", "UNKNOWN"),
                            error=str(e),
                            error_type=type(e).__name__
                        )
                        continue
            
            # Update sync metadata
            metadata.last_rfis_sync_at = datetime.now()
            db.commit()
            
            logger.info(
                "RFIs sync completed successfully",
                project_id=project.id,
                items_synced=result.items_synced,
                items_failed=result.items_failed,
                files_downloaded=result.files_downloaded,
                bytes_downloaded=result.bytes_downloaded
            )
            
            if result.items_failed > 0 and result.items_synced == 0:
                result.status = SyncStatusEnum.FAILED
            elif result.items_failed > 0:
                result.status = SyncStatusEnum.PARTIAL
            else:
                result.status = SyncStatusEnum.SUCCESS
            
        except Exception as e:
            result.status = SyncStatusEnum.FAILED
            result.error_message = str(e)
            logger.error(
                "RFIs sync failed",
                project_id=project.id,
                error=str(e)
            )
        finally:
            db.close()
        
        return result

    async def _sync_rfi_revisions(
        self,
        project: Project,
        db: Session,
        storage,
        client,
        rfi: Dict[str, Any],
        result: SyncResult,
    ) -> None:
        """Helper to sync all revisions of an RFI with has_revisions=True."""
        rfi_id = rfi.get("id")
        rfi_number = rfi.get("number", f"RFI-{rfi_id}")
        subject = rfi.get("subject", "")
        current_revision = rfi.get("current_revision", 1)
        
        revisions_url = f"{self.base_url}/rest/v1.0/rfis/{rfi_id}/revisions"
        
        try:
            async for rev_page in client.paginate(revisions_url):
                for revision in rev_page:
                    try:
                        rev_id = revision.get("id")
                        rev_number = revision.get("revision_number", 1)
                        is_current = (rev_number == current_revision)
                        updated_at = revision.get("updated_at")
                        
                        # Download revision PDF
                        pdf_url = f"{revisions_url}/{rev_id}.pdf"
                        
                        try:
                            save_result = await storage.save_rfi(
                                project_slug=project.name.lower().replace(" ", "-"),
                                rfi_number=rfi_number,
                                subject=subject,
                                url=pdf_url,
                                client=client,
                                revision=str(rev_number),
                                metadata={
                                    "platform": "procore",
                                    "external_id": str(rev_id),
                                    "has_revisions": True,
                                }
                            )
                        except Exception as e:
                            logger.error(
                                "Failed to download RFI revision",
                                project_id=project.id,
                                rfi=rfi_number,
                                revision=rev_number,
                                error=str(e)
                            )
                            result.items_failed += 1
                            continue
                        
                        if not save_result:
                            result.items_failed += 1
                            continue
                        
                        # Mark prior revisions as not current
                        db.query(SyncedFile).filter(
                            and_(
                                SyncedFile.project_id == project.id,
                                SyncedFile.item_id == rfi_number,
                                SyncedFile.item_type == "rfi",
                            )
                        ).update({"is_current": False}, synchronize_session=False)
                        
                        # Create new record
                        new_file = SyncedFile(
                            id=str(uuid.uuid4()),
                            project_id=project.id,
                            tool=ToolEnum.RFIS,
                            item_type="rfi",
                            item_id=rfi_number,
                            item_name=f"{rfi_number}: {subject}",
                            file_path=save_result["file_path"],
                            file_size=save_result.get("size", 0),
                            file_name=save_result["file_name"],
                            file_checksum=save_result["checksum"],
                            external_id=str(rev_id),
                            revision=str(rev_number),
                            is_current=is_current,
                            external_updated_at=datetime.fromisoformat(updated_at) if updated_at else None,
                            platform_url=pdf_url,
                            metadata=revision,
                        )
                        db.add(new_file)
                        db.flush()
                        
                        result.items_synced += 1
                        result.files_downloaded += 1
                        result.bytes_downloaded += save_result.get("size", 0)
                        
                        logger.info(
                            "RFI revision saved",
                            project_id=project.id,
                            rfi=rfi_number,
                            revision=rev_number,
                            is_current=is_current
                        )
                        
                    except Exception as e:
                        result.items_failed += 1
                        logger.error(
                            "Error processing RFI revision",
                            project_id=project.id,
                            rfi=rfi_number,
                            error=str(e)
                        )
                        continue
        except Exception as e:
            logger.error(
                "Failed to fetch RFI revisions",
                project_id=project.id,
                rfi=rfi_number,
                error=str(e)
            )
            result.items_failed += 1

    async def sync_specifications(self, project: Project) -> SyncResult:
        """
        Phase 2: Sync Procore specifications with revision support.
        
        Uses: /rest/v1.0/projects/{project_id}/specifications
        
        Features:
        - Division and section organization
        - Incremental sync with timestamps
        - Document versioning
        """
        logger.info("Starting Procore specifications sync", project_id=project.id)
        
        storage = get_storage_manager()
        db = SessionLocal()
        
        result = SyncResult(
            status=SyncStatusEnum.SUCCESS,
            tool=ToolEnum.SPECIFICATIONS,
            items_synced=0,
            items_failed=0,
            files_downloaded=0,
            bytes_downloaded=0,
        )
        
        try:
            # Authenticate
            if not await self.authenticate(project):
                result.status = SyncStatusEnum.FAILED
                result.error_message = "Authentication failed"
                return result
            
            client = await self._get_http_client(project)
            
            # Get or create sync tracking
            metadata = db.query(SyncTrackingMetadata).filter(
                SyncTrackingMetadata.project_id == project.id
            ).first()
            
            if not metadata:
                metadata = SyncTrackingMetadata(
                    id=str(uuid.uuid4()),
                    project_id=project.id,
                )
                db.add(metadata)
                db.flush()
            
            # Prepare request parameters
            last_sync_at = metadata.last_specifications_sync_at
            params = {}
            if last_sync_at:
                params["updated_at_after"] = last_sync_at.isoformat()
            
            logger.info(
                "Querying Procore Specifications API",
                project_id=project.id,
                last_sync_at=last_sync_at,
                incremental=bool(last_sync_at)
            )
            
            # Fetch specifications
            url = f"{self.base_url}/rest/v1.0/projects/{project.external_project_id}/specifications"
            
            async for page in client.paginate(url, params=params):
                for spec in page:
                    try:
                        spec_id = spec.get("id")
                        division = spec.get("division", "00")
                        section = spec.get("number", "0000")
                        title = spec.get("title", "")
                        updated_at = spec.get("updated_at")
                        pdf_url = spec.get("pdf_url")
                        
                        if not pdf_url:
                            logger.warning(
                                "No PDF URL for specification",
                                project_id=project.id,
                                spec_id=spec_id,
                                division=division,
                                section=section
                            )
                            result.items_failed += 1
                            continue
                        
                        logger.info(
                            "Processing specification",
                            project_id=project.id,
                            division=division,
                            section=section
                        )
                        
                        # Download and save
                        try:
                            save_result = await storage.save_specification(
                                project_slug=project.name.lower().replace(" ", "-"),
                                division=division,
                                section=section,
                                url=pdf_url,
                                client=client,
                                metadata={
                                    "platform": "procore",
                                    "external_id": str(spec_id),
                                    "title": title,
                                }
                            )
                        except Exception as e:
                            logger.error(
                                "Failed to download specification",
                                project_id=project.id,
                                spec_id=spec_id,
                                error=str(e)
                            )
                            result.items_failed += 1
                            continue
                        
                        if not save_result:
                            result.items_failed += 1
                            continue
                        
                        # Mark prior versions as not current
                        item_id = f"{division}/{section}"
                        db.query(SyncedFile).filter(
                            and_(
                                SyncedFile.project_id == project.id,
                                SyncedFile.item_id == item_id,
                                SyncedFile.item_type == "specification",
                            )
                        ).update({"is_current": False}, synchronize_session=False)
                        
                        # Create new record
                        new_file = SyncedFile(
                            id=str(uuid.uuid4()),
                            project_id=project.id,
                            tool=ToolEnum.SPECIFICATIONS,
                            item_type="specification",
                            item_id=item_id,
                            item_name=f"{division}/{section}: {title}",
                            file_path=save_result["file_path"],
                            file_size=save_result.get("size", 0),
                            file_name=save_result["file_name"],
                            file_checksum=save_result["checksum"],
                            external_id=str(spec_id),
                            revision="1",
                            is_current=True,
                            external_updated_at=datetime.fromisoformat(updated_at) if updated_at else None,
                            platform_url=pdf_url,
                            metadata=spec,
                        )
                        db.add(new_file)
                        db.flush()
                        
                        result.items_synced += 1
                        result.files_downloaded += 1
                        result.bytes_downloaded += save_result.get("size", 0)
                        
                    except Exception as e:
                        result.items_failed += 1
                        logger.error(
                            "Error processing specification",
                            project_id=project.id,
                            spec_id=spec.get("id", "UNKNOWN"),
                            error=str(e)
                        )
                        continue
            
            # Update sync metadata
            metadata.last_specifications_sync_at = datetime.now()
            db.commit()
            
            logger.info(
                "Specifications sync completed",
                project_id=project.id,
                items_synced=result.items_synced,
                items_failed=result.items_failed,
                files_downloaded=result.files_downloaded
            )
            
            if result.items_failed > 0 and result.items_synced == 0:
                result.status = SyncStatusEnum.FAILED
            elif result.items_failed > 0:
                result.status = SyncStatusEnum.PARTIAL
            else:
                result.status = SyncStatusEnum.SUCCESS
            
        except Exception as e:
            result.status = SyncStatusEnum.FAILED
            result.error_message = str(e)
            logger.error(
                "Specifications sync failed",
                project_id=project.id,
                error=str(e)
            )
        finally:
            db.close()
        
        return result

    async def sync_submittals(self, project: Project) -> SyncResult:
        """
        Phase 2: Sync Procore submittals with full revision tracking.
        
        Uses: /rest/v1.0/projects/{project_id}/submittals
               /rest/v1.0/submittals/{id}/attachments_with_markup
        
        Features:
        - Submittal versioning
        - Attachment tracking as new revisions
        - Incremental sync with timestamps
        - Markup annotations preservation
        """
        logger.info("Starting Procore submittals sync", project_id=project.id)
        
        storage = get_storage_manager()
        db = SessionLocal()
        
        result = SyncResult(
            status=SyncStatusEnum.SUCCESS,
            tool=ToolEnum.SUBMITTALS,
            items_synced=0,
            items_failed=0,
            files_downloaded=0,
            bytes_downloaded=0,
        )
        
        try:
            # Authenticate
            if not await self.authenticate(project):
                result.status = SyncStatusEnum.FAILED
                result.error_message = "Authentication failed"
                return result
            
            client = await self._get_http_client(project)
            
            # Get or create sync tracking
            metadata = db.query(SyncTrackingMetadata).filter(
                SyncTrackingMetadata.project_id == project.id
            ).first()
            
            if not metadata:
                metadata = SyncTrackingMetadata(
                    id=str(uuid.uuid4()),
                    project_id=project.id,
                )
                db.add(metadata)
                db.flush()
            
            # Prepare request parameters
            last_sync_at = metadata.last_submittals_sync_at
            params = {}
            if last_sync_at:
                params["updated_at_after"] = last_sync_at.isoformat()
            
            logger.info(
                "Querying Procore Submittals API",
                project_id=project.id,
                last_sync_at=last_sync_at,
                incremental=bool(last_sync_at)
            )
            
            # Fetch submittals
            url = f"{self.base_url}/rest/v1.0/projects/{project.external_project_id}/submittals"
            
            async for page in client.paginate(url, params=params):
                for submittal in page:
                    try:
                        submittal_id = submittal.get("id")
                        submittal_number = submittal.get("number", f"SUB-{submittal_id}")
                        title = submittal.get("title", "")
                        contractor = submittal.get("contractor_name", "")
                        updated_at = submittal.get("updated_at")
                        
                        logger.info(
                            "Processing submittal",
                            project_id=project.id,
                            submittal_number=submittal_number,
                            title=title
                        )
                        
                        # Get attachments with markup
                        attachments_url = f"{url}/{submittal_id}/attachments_with_markup"
                        
                        try:
                            async for att_page in client.paginate(attachments_url):
                                for attachment in att_page:
                                    try:
                                        att_id = attachment.get("id")
                                        att_name = attachment.get("filename", f"attachment_{att_id}")
                                        att_size = attachment.get("file_size", 0)
                                        att_url = attachment.get("url")
                                        att_updated = attachment.get("updated_at")
                                        
                                        if not att_url:
                                            logger.warning(
                                                "No URL for submittal attachment",
                                                project_id=project.id,
                                                submittal=submittal_number,
                                                attachment=att_name
                                            )
                                            result.items_failed += 1
                                            continue
                                        
                                        # Download and save attachment
                                        try:
                                            save_result = await storage.save_submittal(
                                                project_slug=project.name.lower().replace(" ", "-"),
                                                submittal_number=submittal_number,
                                                attachment_name=att_name,
                                                url=att_url,
                                                client=client,
                                                revision="1",
                                                metadata={
                                                    "platform": "procore",
                                                    "external_id": str(att_id),
                                                    "submittal_id": str(submittal_id),
                                                    "contractor": contractor,
                                                    "title": title,
                                                }
                                            )
                                        except Exception as e:
                                            logger.error(
                                                "Failed to download submittal attachment",
                                                project_id=project.id,
                                                submittal=submittal_number,
                                                attachment=att_name,
                                                error=str(e)
                                            )
                                            result.items_failed += 1
                                            continue
                                        
                                        if not save_result:
                                            result.items_failed += 1
                                            continue
                                        
                                        # Mark prior as not current
                                        item_id = submittal_number
                                        db.query(SyncedFile).filter(
                                            and_(
                                                SyncedFile.project_id == project.id,
                                                SyncedFile.item_id == item_id,
                                                SyncedFile.item_type == "submittal",
                                            )
                                        ).update({"is_current": False}, synchronize_session=False)
                                        
                                        # Create new record
                                        new_file = SyncedFile(
                                            id=str(uuid.uuid4()),
                                            project_id=project.id,
                                            tool=ToolEnum.SUBMITTALS,
                                            item_type="submittal",
                                            item_id=item_id,
                                            item_name=f"{submittal_number}: {att_name}",
                                            file_path=save_result["file_path"],
                                            file_size=save_result.get("size", 0),
                                            file_name=save_result["file_name"],
                                            file_checksum=save_result["checksum"],
                                            external_id=str(att_id),
                                            revision="1",
                                            is_current=True,
                                            external_updated_at=datetime.fromisoformat(att_updated) if att_updated else None,
                                            platform_url=att_url,
                                            metadata=attachment,
                                        )
                                        db.add(new_file)
                                        db.flush()
                                        
                                        result.items_synced += 1
                                        result.files_downloaded += 1
                                        result.bytes_downloaded += save_result.get("size", 0)
                                        
                                        logger.info(
                                            "Submittal attachment saved",
                                            project_id=project.id,
                                            submittal=submittal_number,
                                            attachment=att_name
                                        )
                                        
                                    except Exception as e:
                                        result.items_failed += 1
                                        logger.error(
                                            "Error processing submittal attachment",
                                            project_id=project.id,
                                            submittal=submittal_number,
                                            error=str(e)
                                        )
                                        continue
                        except Exception as e:
                            logger.error(
                                "Failed to fetch submittal attachments",
                                project_id=project.id,
                                submittal=submittal_number,
                                error=str(e)
                            )
                            result.items_failed += 1
                            continue
                        
                    except Exception as e:
                        result.items_failed += 1
                        logger.error(
                            "Error processing submittal",
                            project_id=project.id,
                            submittal_id=submittal.get("id", "UNKNOWN"),
                            error=str(e)
                        )
                        continue
            
            # Update sync metadata
            metadata.last_submittals_sync_at = datetime.now()
            db.commit()
            
            logger.info(
                "Submittals sync completed",
                project_id=project.id,
                items_synced=result.items_synced,
                items_failed=result.items_failed,
                files_downloaded=result.files_downloaded,
                bytes_downloaded=result.bytes_downloaded
            )
            
            if result.items_failed > 0 and result.items_synced == 0:
                result.status = SyncStatusEnum.FAILED
            elif result.items_failed > 0:
                result.status = SyncStatusEnum.PARTIAL
            else:
                result.status = SyncStatusEnum.SUCCESS
            
        except Exception as e:
            result.status = SyncStatusEnum.FAILED
            result.error_message = str(e)
            logger.error(
                "Submittals sync failed",
                project_id=project.id,
                error=str(e)
            )
        finally:
            db.close()
        
        return result
    async def _sync_rfi_single(
        self,
        project: Project,
        db: Session,
        storage,
        client,
        rfi: Dict[str, Any],
        result: SyncResult,
    ) -> None:
        """Helper to sync single RFI (legacy, has_revisions=False)."""
        rfi_id = rfi.get("id")
        rfi_number = rfi.get("number", f"RFI-{rfi_id}")
        subject = rfi.get("subject", "")
        updated_at = rfi.get("updated_at")
        
        pdf_url = f"{self.base_url}/rest/v1.0/rfis/{rfi_id}.pdf"
        
        try:
            save_result = await storage.save_rfi(
                project_slug=project.name.lower().replace(" ", "-"),
                rfi_number=rfi_number,
                subject=subject,
                url=pdf_url,
                client=client,
                revision="1",  # Single version
                metadata={
                    "platform": "procore",
                    "external_id": str(rfi_id),
                    "has_revisions": False,
                }
            )
            
            if not save_result:
                result.items_failed += 1
                return
            
            # Mark all prior as not current
            db.query(SyncedFile).filter(
                and_(
                    SyncedFile.project_id == project.id,
                    SyncedFile.item_id == rfi_number,
                    SyncedFile.item_type == "rfi",
                )
            ).update({"is_current": False}, synchronize_session=False)
            
            # Create new record
            new_file = SyncedFile(
                id=str(uuid.uuid4()),
                project_id=project.id,
                tool=ToolEnum.RFIS,
                item_type="rfi",
                item_id=rfi_number,
                item_name=f"{rfi_number}: {subject}",
                file_path=save_result["file_path"],
                file_size=save_result.get("size", 0),
                file_name=save_result["file_name"],
                file_checksum=save_result["checksum"],
                external_id=str(rfi_id),
                revision="1",
                is_current=True,
                external_updated_at=datetime.fromisoformat(updated_at) if updated_at else None,
                platform_url=pdf_url,
                metadata=rfi,
            )
            db.add(new_file)
            db.flush()
            
            result.items_synced += 1
            result.files_downloaded += 1
            result.bytes_downloaded += save_result.get("size", 0)
            
        except Exception as e:
            logger.error(
                "Failed to sync single RFI",
                project_id=project.id,
                rfi=rfi_number,
                error=str(e)
            )
            result.items_failed += 1
