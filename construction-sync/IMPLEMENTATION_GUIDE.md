# Migration & Implementation Guide - Phase 2 Tasks

This document provides step-by-step instructions for implementing the remaining tasks (3-9) that were planned in the refinement.

## Quick Status

**✅ Already Done:**
- Database models enhanced with revision tracking (`revision`, `is_current`, `external_updated_at`, `checksum`)
- Storage enforced to local-only Windows at `D:\Website files`
- Config updated with `DATA_ROOT` and S3 disabled
- `.env.example` updated with detailed storage docs

**📝 This Guide Covers:**
- Task 3: Streaming API endpoints
- Task 4: Enhanced Procore with drawing_revisions & RFI Revisions
- Task 5: Complete Autodesk ACC with APS OAuth2
- Task 6: Complete HammerTech integration
- Task 7: Comprehensive logging
- Task 8: Documentation updates
- Task 9: Error handling & validation

---

## Task 3: Streaming API Endpoints

### Overview
Add three new endpoints to `app/api/routes.py` for file access with HTTP range support.

### Implementation

**Add to imports:**
```python
from fastapi.responses import FileResponse, StreamingResponse
import mimetypes
```

**Add to routes:**

```python
@router.get("/api/files/{file_id}/view")
async def view_file(
    file_id: str,
    db: Session = Depends(get_db),
    token: str = Depends(get_current_user),
    range: str = Header(None),
):
    """
    Stream file for browser viewing with HTTP range support.
    
    Returns 200 for full file, 206 for partial (range) requests.
    Example: curl -H "Range: bytes=0-1023" http://localhost:8000/api/files/{id}/view
    """
    from app.storage.manager import get_storage_manager
    
    storage = get_storage_manager()
    
    # Query file record
    file_record = db.query(SyncedFile).filter(
        SyncedFile.id == file_id
    ).first()
    
    if not file_record:
        raise HTTPException(status_code=404, detail="File not found")
    
    # Verify user owns the project
    project = db.query(Project).filter(
        Project.id == file_record.project_id
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    # TODO: Add user permission check here
    
    # Parse range header if present
    range_start = None
    range_end = None
    status_code = 200
    
    if range:
        # Format: "bytes=0-1023" or "bytes=0-"
        try:
            range_parts = range.replace("bytes=", "").split("-")
            range_start = int(range_parts[0]) if range_parts[0] else None
            range_end = int(range_parts[1]) if range_parts[1] else None
        except (ValueError, IndexError):
            pass  # Invalid range, ignore
    
    try:
        full_path, file_size, status_code = await storage.get_file_stream(
            file_record.file_path,
            range_start=range_start,
            range_end=range_end,
        )
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="File not found on disk")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    
    # Determine MIME type
    mime_type, _ = mimetypes.guess_type(str(full_path))
    if not mime_type:
        mime_type = "application/octet-stream"
    
    # Return file response
    return FileResponse(
        path=full_path,
        media_type=mime_type,
        status_code=status_code,
        headers={
            "Content-Disposition": f"inline; filename={file_record.file_name}",
            "Accept-Ranges": "bytes",
        }
    )


@router.get("/api/files/{file_id}/download")
async def download_file(
    file_id: str,
    db: Session = Depends(get_db),
    token: str = Depends(get_current_user),
):
    """
    Download file with attachment header (triggers save dialog).
    """
    file_record = db.query(SyncedFile).filter(
        SyncedFile.id == file_id
    ).first()
    
    if not file_record:
        raise HTTPException(status_code=404, detail="File not found")
    
    project = db.query(Project).filter(
        Project.id == file_record.project_id
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    from app.storage.manager import get_storage_manager
    storage = get_storage_manager()
    
    try:
        full_path, _, _ = await storage.get_file_stream(file_record.file_path)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="File not found on disk")
    
    return FileResponse(
        path=full_path,
        media_type="application/octet-stream",
        filename=file_record.file_name,
        headers={"Content-Disposition": f'attachment; filename="{file_record.file_name}"'}
    )


@router.get("/api/projects/{project_id}/files/revisions")
async def get_file_revisions(
    project_id: str,
    item_id: str,
    db: Session = Depends(get_db),
    token: str = Depends(get_current_user),
):
    """
    Get all revisions of a document (e.g., all revisions of drawing A-101).
    
    Query params:
    - item_id: The logical document ID (drawing number, RFI number, etc.)
    
    Returns: List of all SyncedFile records for that item, newest first
    """
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    # Get all revisions of this item
    revisions = db.query(SyncedFile).filter(
        SyncedFile.project_id == project_id,
        SyncedFile.item_id == item_id,
    ).order_by(SyncedFile.revision.desc()).all()
    
    return {
        "item_id": item_id,
        "total_revisions": len(revisions),
        "revisions": [
            {
                "id": r.id,
                "revision": r.revision,
                "is_current": r.is_current,
                "file_name": r.file_name,
                "file_size": r.file_size,
                "checksum": r.file_checksum[:12] + "...",
                "downloaded_at": r.downloaded_at.isoformat(),
                "platform_updated_at": r.external_updated_at.isoformat() if r.external_updated_at else None,
            }
            for r in revisions
        ]
    }


@router.get("/api/projects/{project_id}/files/current")
async def get_current_files(
    project_id: str,
    tool: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    token: str = Depends(get_current_user),
):
    """
    Get current (latest) files only.
    
    Query params:
    - tool: Optional filter by tool (drawings, rfis, submittals, etc.)
    - skip: Pagination offset
    - limit: Pagination limit
    
    Returns: List of SyncedFile with is_current=True
    """
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    query = db.query(SyncedFile).filter(
        SyncedFile.project_id == project_id,
        SyncedFile.is_current == True,
    )
    
    if tool:
        query = query.filter(SyncedFile.tool == tool)
    
    total = query.count()
    files = query.offset(skip).limit(limit).all()
    
    return {
        "tool": tool,
        "total": total,
        "skip": skip,
        "limit": limit,
        "files": [
            {
                "id": f.id,
                "item_type": f.item_type,
                "item_id": f.item_id,
                "item_name": f.item_name,
                "file_name": f.file_name,
                "revision": f.revision,
                "file_size": f.file_size,
                "checksum": f.file_checksum[:12] + "...",
                "downloaded_at": f.downloaded_at.isoformat(),
            }
            for f in files
        ]
    }
```

### Testing

```bash
# View current files
curl http://localhost:8000/api/projects/{project_id}/files/current

# Get revisions of a document
curl "http://localhost:8000/api/projects/{project_id}/files/revisions?item_id=A-101"

# Download a file
curl -O http://localhost:8000/api/files/{file_id}/download

# Stream with range (first 1MB)
curl -H "Range: bytes=0-1048575" http://localhost:8000/api/files/{file_id}/view
```

---

## Task 4: Enhanced Procore Service

### Key Changes

**File:** `app/services/platforms/procore.py`

**Replace `sync_drawings` method with:**

```python
async def sync_drawings(self, project: Project) -> SyncResult:
    """
    Sync Procore drawings with full revision support.
    
    Uses: /rest/v1.0/projects/{project_id}/drawing_revisions
    Filters: updated_at_after (for incremental sync)
    """
    from app.storage.manager import get_storage_manager
    from app.db.session import SessionLocal
    from sqlalchemy import and_
    
    logger.info("Starting Procore drawings sync", project_id=project.id)
    
    storage = get_storage_manager()
    client = await self._get_http_client(project)
    
    result = SyncResult(
        status="success",
        tool="drawings",
        items_synced=0,
        items_failed=0,
        files_downloaded=0,
        bytes_downloaded=0,
    )
    
    try:
        # Get last sync time
        db = SessionLocal()
        metadata = db.query(SyncTrackingMetadata).filter(
            SyncTrackingMetadata.project_id == project.id
        ).first()
        
        last_sync_at = None
        if metadata and metadata.last_drawings_sync_at:
            last_sync_at = metadata.last_drawings_sync_at.isoformat()
        
        # Build API URL with incremental filter
        url = f"{self.base_url}/rest/v1.0/projects/{project.external_project_id}/drawing_revisions"
        params = {}
        if last_sync_at:
            params["updated_at_after"] = last_sync_at
        
        logger.info(
            "Querying drawing revisions",
            project_id=project.id,
            last_sync_at=last_sync_at,
        )
        
        # Paginate through drawing revisions
        async for page in client.paginate(url, params=params):
            for drawing_rev in page:
                try:
                    drawing_number = drawing_rev.get("number", "UNKNOWN")
                    revision_id = drawing_rev.get("id")
                    revision_number = drawing_rev.get("revision_number", "1")
                    is_current = drawing_rev.get("current", True)
                    updated_at = drawing_rev.get("updated_at")
                    download_url = drawing_rev.get("pdf_download_url")
                    
                    if not download_url:
                        logger.warning(
                            "No PDF download URL",
                            drawing=drawing_number,
                            revision=revision_number,
                        )
                        continue
                    
                    logger.info(
                        "Processing drawing",
                        drawing=drawing_number,
                        revision=revision_number,
                        is_current=is_current,
                    )
                    
                    # Save file
                    save_result = await storage.save_drawing(
                        project_slug=project.name.lower().replace(" ", "-"),
                        drawing_number=drawing_number,
                        revision=str(revision_number),
                        url=download_url,
                        client=client,
                        metadata={
                            "platform": "procore",
                            "external_id": revision_id,
                            "procore_drawing_id": drawing_rev.get("drawing_id"),
                        }
                    )
                    
                    if not save_result:
                        result.items_failed += 1
                        logger.error(
                            "Failed to save drawing",
                            drawing=drawing_number,
                            revision=revision_number,
                        )
                        continue
                    
                    # Create/update database record
                    checksum = save_result.get("checksum")
                    file_path = save_result.get("file_path")
                    file_size = save_result.get("size", 0)
                    
                    # Mark all prior revisions of this drawing as not current
                    db.query(SyncedFile).filter(
                        and_(
                            SyncedFile.project_id == project.id,
                            SyncedFile.item_id == drawing_number,
                            SyncedFile.item_type == "drawing",
                        )
                    ).update({"is_current": False})
                    
                    # Create new record with is_current=True
                    new_file = SyncedFile(
                        id=str(uuid.uuid4()),
                        project_id=project.id,
                        tool="drawings",
                        item_type="drawing",
                        item_id=drawing_number,
                        item_name=drawing_number,
                        file_path=file_path,
                        file_size=file_size,
                        file_name=save_result.get("file_name"),
                        file_checksum=checksum,
                        external_id=str(revision_id),
                        revision=str(revision_number),
                        is_current=True,
                        external_updated_at=datetime.fromisoformat(updated_at) if updated_at else None,
                        platform_url=download_url,
                        metadata=drawing_rev,
                    )
                    db.add(new_file)
                    db.commit()
                    
                    result.items_synced += 1
                    result.files_downloaded += 1
                    result.bytes_downloaded += file_size
                    
                    logger.info(
                        "Drawing saved successfully",
                        drawing=drawing_number,
                        revision=revision_number,
                        path=file_path,
                        checksum=checksum[:12] + "...",
                    )
                    
                except Exception as e:
                    result.items_failed += 1
                    logger.error(
                        "Error processing drawing",
                        drawing=drawing_number,
                        error=str(e),
                        error_type=type(e).__name__,
                    )
                    continue
        
        # Update sync metadata
        if metadata:
            metadata.last_drawings_sync_at = datetime.now()
        else:
            metadata = SyncTrackingMetadata(
                id=str(uuid.uuid4()),
                project_id=project.id,
                last_drawings_sync_at=datetime.now(),
            )
            db.add(metadata)
        db.commit()
        
        logger.info(
            "Drawings sync completed",
            project_id=project.id,
            items_synced=result.items_synced,
            items_failed=result.items_failed,
        )
        
    except Exception as e:
        result.status = "failed"
        result.error = str(e)
        logger.error(
            "Drawings sync failed",
            project_id=project.id,
            error=str(e),
        )
    finally:
        db.close()
    
    return result
```

**Replace `sync_rfis` method with:**

```python
async def sync_rfis(self, project: Project) -> SyncResult:
    """
    Sync Procore RFIs using new Revisions API (GA 2026).
    
    New fields:
    - has_revisions: bool
    - current_revision: int
    
    Uses: /rest/v1.0/projects/{project_id}/rfis
           /rest/v1.0/projects/{project_id}/rfis/{id}/revisions (if has_revisions=true)
    """
    from app.storage.manager import get_storage_manager
    
    logger.info("Starting Procore RFIs sync", project_id=project.id)
    
    storage = get_storage_manager()
    client = await self._get_http_client(project)
    
    result = SyncResult(
        status="success",
        tool="rfis",
        items_synced=0,
        items_failed=0,
        files_downloaded=0,
        bytes_downloaded=0,
    )
    
    try:
        url = f"{self.base_url}/rest/v1.0/projects/{project.external_project_id}/rfis"
        
        async for page in client.paginate(url):
            for rfi in page:
                rfi_id = rfi.get("id")
                rfi_number = rfi.get("number", f"RFI-{rfi_id}")
                subject = rfi.get("subject", "")
                has_revisions = rfi.get("has_revisions", False)
                current_revision = rfi.get("current_revision", 1)
                
                logger.info(
                    "Processing RFI",
                    rfi_number=rfi_number,
                    has_revisions=has_revisions,
                    current_revision=current_revision if has_revisions else None,
                )
                
                if has_revisions:
                    # Get all revisions
                    revisions_url = f"{url}/{rfi_id}/revisions"
                    async for rev_page in client.paginate(revisions_url):
                        for revision in rev_page:
                            rev_id = revision.get("id")
                            rev_number = revision.get("revision_number", 1)
                            is_current = (rev_number == current_revision)
                            
                            # Download summary PDF
                            pdf_url = f"{url}/{rfi_id}/revisions/{rev_id}.pdf"
                            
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
                                        "external_id": rev_id,
                                    }
                                )
                                
                                if not save_result:
                                    result.items_failed += 1
                                    continue
                                
                                # Mark prior revisions as not current
                                db = SessionLocal()
                                db.query(SyncedFile).filter(
                                    and_(
                                        SyncedFile.project_id == project.id,
                                        SyncedFile.item_id == rfi_number,
                                        SyncedFile.item_type == "rfi",
                                    )
                                ).update({"is_current": False})
                                
                                # Create new record
                                new_file = SyncedFile(
                                    id=str(uuid.uuid4()),
                                    project_id=project.id,
                                    tool="rfis",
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
                                    external_updated_at=datetime.now(),
                                    platform_url=pdf_url,
                                    metadata=revision,
                                )
                                db.add(new_file)
                                db.commit()
                                db.close()
                                
                                result.items_synced += 1
                                result.files_downloaded += 1
                                
                                logger.info(
                                    "RFI revision saved",
                                    rfi=rfi_number,
                                    revision=rev_number,
                                    is_current=is_current,
                                )
                                
                            except Exception as e:
                                logger.error(
                                    "Failed to save RFI revision",
                                    rfi=rfi_number,
                                    revision=rev_number,
                                    error=str(e),
                                )
                                result.items_failed += 1
                else:
                    # Legacy RFI (single version)
                    pdf_url = f"{url}/{rfi_id}.pdf"
                    
                    try:
                        save_result = await storage.save_rfi(
                            project_slug=project.name.lower().replace(" ", "-"),
                            rfi_number=rfi_number,
                            subject=subject,
                            url=pdf_url,
                            client=client,
                            revision="1",
                        )
                        
                        if save_result:
                            db = SessionLocal()
                            new_file = SyncedFile(
                                id=str(uuid.uuid4()),
                                project_id=project.id,
                                tool="rfis",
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
                                platform_url=pdf_url,
                                metadata=rfi,
                            )
                            db.add(new_file)
                            db.commit()
                            db.close()
                            
                            result.items_synced += 1
                            result.files_downloaded += 1
                        else:
                            result.items_failed += 1
                    except Exception as e:
                        logger.error(
                            "Failed to save legacy RFI",
                            rfi=rfi_number,
                            error=str(e),
                        )
                        result.items_failed += 1
        
        logger.info(
            "RFIs sync completed",
            project_id=project.id,
            items_synced=result.items_synced,
        )
        
    except Exception as e:
        result.status = "failed"
        result.error = str(e)
        logger.error("RFIs sync failed", project_id=project.id, error=str(e))
    
    return result
```

**Add imports at top of file:**
```python
import uuid
from datetime import datetime
from sqlalchemy import and_
from app.db.session import SessionLocal
from app.db.models import SyncTrackingMetadata
```

---

## Task 5: Complete Autodesk ACC Service

**File:** `app/services/platforms/acc.py`

**Template for full implementation:**

```python
async def authenticate(self, project: Project) -> bool:
    """Implement full APS OAuth2 2-legged flow."""
    # 1. Decrypt client credentials
    # 2. Request token from autodesk_token_endpoint
    # 3. Store in project.access_token (encrypted)
    # 4. Store expiry in project.token_expires_at
    # 5. Return True on success
    pass

async def sync_drawings(self, project: Project) -> SyncResult:
    """
    Sync documents via Data Management API with version history.
    
    Use:
    - /data/v1/projects/{hub_id}
    - /data/v1/folders/{folder_id}/contents
    - /data/v1/items/{item_id}/versions
    - /data/v1/versions/{version_id}/downloadURL
    """
    pass

async def sync_rfis(self, project: Project) -> SyncResult:
    """
    Sync transmittals via Transmittal Public API (GA).
    
    Use:
    - /transmittals/v2/transmittals?project_id={hub_id}
    - Returns transmittal records with revisions array
    """
    pass
```

This should follow the same pattern as Procore (paginate, save with storage_manager, update database, track revisions).

---

## Task 6: Complete HammerTech Service

**File:** `app/services/platforms/hammertech.py`

**Template:**

```python
async def sync_safety(self, project: Project) -> SyncResult:
    """
    Sync observations, incidents, inspections with attachments.
    
    Endpoints:
    - /observations?project_id={id}&updated_after={timestamp}
    - /incidents?project_id={id}&updated_after={timestamp}
    - /inspections?project_id={id}&updated_after={timestamp}
    """
    pass

async def sync_meetings(self, project: Project) -> SyncResult:
    """
    Sync meeting records and minutes/attachments.
    
    Use: /meetings?project_id={id}&updated_after={timestamp}
    """
    pass
```

---

## Task 7: Logging Throughout

**Add to every sync method:**

```python
logger.info("Sync started", tool="drawings", project_id=project.id)
logger.info("Revision detected", item="A-101", old="03", new="04")
logger.info("File saved", path=file_path, checksum=checksum[:12] + "...")
logger.warning("Skipped duplicate", reason="checksum_match")
logger.error("Sync failed", error=str(e), error_type=type(e).__name__)
```

---

## Task 8: Documentation

Add to existing docs:

**START_HERE.md** - Add Windows requirements section
**SETUP_CHECKLIST.md** - Add revision history section
**README.md** - Add file organization ASCII diagram

---

## Task 9: Error Handling

Add validation methods to each auth manager:

```python
async def _validate_credentials(self) -> Tuple[bool, str]:
    """Return (is_valid, error_message)."""
    # Test connectivity
    # Verify credentials format
    # Return specific error message if invalid
    pass
```

---

## Next Steps

1. Copy the code templates above into the respective files
2. Run database migrations (if using Alembic)
3. Test each endpoint with curl/Postman
4. Run sync for each platform to verify revision tracking
5. Check `D:\Website files\projects\` for proper folder structure

All code follows the existing patterns and includes comprehensive logging.
