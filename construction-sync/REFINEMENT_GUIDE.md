# Construction Sync Service - Refinement Implementation Guide

**Status:** Phase 1 Complete (Storage & Models) | Phase 2-5 Implementation Guide

## ✅ Completed (Tasks 1-2)

### Task 1: Database Models - COMPLETE
- Updated `SyncedFile` model in [app/db/models.py](app/db/models.py) with:
  - `revision` field (e.g., "Rev04", "v2")
  - `is_current` boolean for tracking latest revision
  - `external_id` and `external_updated_at` for platform sync tracking
  - `file_checksum` for deduplication safety net
  - Enhanced docstring explaining revision strategy

### Task 2: Storage Enforcement - COMPLETE
- Rewrote [app/storage/manager.py](app/storage/manager.py) with:
  - `LocalWindowsStorageManager` class (local-only, no S3)
  - Enforced `D:\Website files` root (configurable via `DATA_ROOT` env var)
  - Automatic folder structure creation
  - Aggressive Windows filename sanitization (removes `\ / : * ? " < > |`)
  - Methods for each document type with automatic revision naming
  - SHA-256 checksum calculation on every download
  - Metadata sidecars in JSON format
  - HTTP range request support for streaming

- Updated [app/core/config.py](app/core/config.py) with:
  - `data_root` field (defaults to `r"D:\Website files"`)
  - S3 support disabled by default (`storage_s3_enabled: bool = False`)
  - Deprecated old S3 fields

---

## 📋 Remaining Tasks (Implementation Guide)

### Task 3: Streaming API Endpoints ⚡

**File to modify:** `app/api/routes.py`

**Add these routes:**

```python
from fastapi import HTTPException, Header, Response, StreamingResponse
from fastapi.responses import FileResponse, RangeResponse
import asyncio

@router.get("/api/files/{file_id}/view")
async def view_file(
    file_id: str,
    db: Session = Depends(get_db),
    authorization: str = Header(None),
    range: str = Header(None),
):
    """Stream file for viewing with HTTP range support."""
    # 1. Validate token from authorization header
    # 2. Query SyncedFile by file_id from database
    # 3. Verify project access (user owns project)
    # 4. Use storage_manager.get_file_stream(file_record.file_path, range_start, range_end)
    # 5. Return FileResponse or RangeResponse (206 status for partial content)
    pass

@router.get("/api/files/{file_id}/download")
async def download_file(file_id: str, db: Session = Depends(get_db)):
    """Download file with Content-Disposition: attachment."""
    # Similar to /view but with attachment header
    # FileResponse(path, media_type="application/octet-stream", filename=...)
    pass

@router.get("/api/projects/{project_id}/files/revisions")
async def get_file_revisions(
    project_id: str,
    item_id: str,  # Query param: logical document ID
    db: Session = Depends(get_db),
):
    """
    List all revisions of a document.
    
    Query SyncedFile where:
    - project_id matches
    - item_id matches (same drawing/RFI/submittal number)
    Order by revision DESC
    """
    pass

@router.get("/api/projects/{project_id}/files/current")
async def get_current_files(
    project_id: str,
    tool: Optional[str] = None,  # Optional filter: "drawings", "rfis", etc.
    db: Session = Depends(get_db),
):
    """
    List current (latest) files only.
    
    Query SyncedFile where:
    - project_id matches
    - is_current = True
    - tool matches (if provided)
    """
    pass
```

---

### Task 4: Enhance ProcoreSyncService ⚡

**File to modify:** `app/services/platforms/procore.py`

**Key changes:**

```python
# 1. Import storage manager
from app.storage.manager import get_storage_manager

# 2. Implement sync_drawings with revision handling:

async def sync_drawings(self, project: Project) -> SyncResult:
    """
    Sync drawings using Procore drawing_revisions API.
    
    Use: /rest/v1.0/projects/{project_id}/drawing_revisions
    
    Procore latest API (2026):
    - Leverage 'current' attribute on drawing revisions
    - Use 'latest_revision_update' from Drawing Areas mfe view
    - Use 'updated_at_after' filter for incremental sync
    
    Algorithm:
    1. Get last_sync_at from SyncTrackingMetadata
    2. Query drawing_revisions with updated_at_after filter
    3. For each drawing:
        a. Detect new revision (check external_updated_at)
        b. Download PDF via /drawings/{id}.pdf
        c. Calculate SHA-256 checksum
        d. Call storage_manager.save_drawing(project_slug, drawing_number, revision, url, ...)
        e. Create SyncedFile with:
           - item_id = drawing_number
           - external_id = drawing revision ID from Procore
           - revision = revision from API (e.g., "04")
           - is_current = True
           - file_checksum = calculated SHA-256
           - external_updated_at = from API
        f. Set all prior revisions of same drawing: is_current = False
    4. Update SyncTrackingMetadata.last_drawings_sync_at = now()
    5. Log: "New revision detected", "File saved", "Prior revision marked old"
    """
    pass

# 3. Implement sync_rfis with new RFI Revisions feature:

async def sync_rfis(self, project: Project) -> SyncResult:
    """
    Sync RFIs using Procore RFI Revisions API (GA 2026).
    
    Use: /rest/v1.0/projects/{project_id}/rfis
    
    New fields:
    - has_revisions: bool (does this RFI have official revisions?)
    - current_revision: int (which revision is current?)
    
    Algorithm:
    1. Query /rfis with updated_at_after filter
    2. For each RFI:
        a. If has_revisions == True:
           - Query /rfis/{id}/revisions (new endpoint)
           - For each revision:
             * Download summary PDF via /rfis/{id}/revisions/{rev_id}.pdf
             * Download attachments with_markup
             * Call storage_manager.save_rfi(..., revision=str(rev_id), ...)
             * Create SyncedFile with is_current = (this == current_revision)
        b. Else (legacy RFI, single version):
           - Download /rfis/{id}.pdf
           - Create SyncedFile with revision = "1"
    3. Use Procore-Company-Id header (from project config)
    """
    pass

# 4. Enhanced token refresh (90-minute tokens):

async def _ensure_token_valid(self, project: Project) -> str:
    """
    Check token expiry with 5-minute safety buffer.
    If expired or about to expire, refresh.
    
    Procore tokens: 90-minute expiry
    Buffer: 5 minutes (refresh at 85 minutes)
    """
    pass

# 5. Strict validation:

async def authenticate(self, project: Project) -> bool:
    """
    Validate authentication with clear error messages.
    
    Check:
    - client_id and client_secret decrypted successfully
    - API connectivity (test GET /user)
    - Procore-Company-Id header can be set
    - Raise ValueError with specific reason if any fails
    """
    pass
```

---

### Task 5: Complete AutodeskAccSyncService ⚡

**File to modify:** `app/services/platforms/acc.py`

```python
# 1. Implement full APS OAuth2 (2-legged):

async def authenticate(self, project: Project) -> bool:
    """
    Complete APS OAuth2 implementation.
    
    Scope: data:read data:create bucket:read
    Endpoint: /authentication/v2/token
    Grant: client_credentials
    
    Get and store access token in project.access_token
    """
    pass

# 2. Implement document version history:

async def sync_drawings(self, project: Project) -> SyncResult:
    """
    Sync Autodesk drawings via Data Management API.
    
    Use: /data/v1/projects/{hub_id}/folders/{folder_id}/items
    Then: /data/v1/items/{item_id}/versions (get all versions)
    
    For each version:
    - Download via /data/v1/versions/{version_id}/downloadURL
    - Track version_number in filename
    - is_current = (this == latest version)
    """
    pass

# 3. Implement Transmittal Public API (GA):

async def sync_rfis(self, project: Project) -> SyncResult:
    """
    Sync transmittals (RFI equivalent) via Transmittal API.
    
    Use: /transmittals/v2/transmittals (new GA endpoint)
    
    Returns transmittal records with:
    - transmittal_number (like RFI number)
    - status (open, closed, etc.)
    - revisions array
    
    For each transmittal:
    - Check revisions array
    - Download transmittal summary PDF
    - Download associated attachments
    """
    pass
```

---

### Task 6: Complete HammertechSyncService ⚡

**File to modify:** `app/services/platforms/hammertech.py`

```python
# 1. Implement full REST API integration:

async def sync_safety(self, project: Project) -> SyncResult:
    """
    Sync HammerTech safety data (observations, incidents, inspections).
    
    Endpoints:
    - /observations?project_id={id}&updated_after={timestamp}
    - /incidents?project_id={id}&updated_after={timestamp}
    - /inspections?project_id={id}&updated_after={timestamp}
    
    For each record:
    - Check attachments array
    - Download each attachment
    - Prefix filename with item_id (ensures uniqueness)
    - Save via storage_manager.save_safety(...)
    - Track by attachment.timestamp or sequence number
    """
    pass

# 2. Implement meetings sync:

async def sync_meetings(self, project: Project) -> SyncResult:
    """
    Sync meeting records and associated files.
    
    Use: /meetings?project_id={id}&updated_after={timestamp}
    
    For each meeting:
    - Download meeting minutes PDF (if available)
    - Download attachments
    - No concept of revisions (meetings are timestamped events)
    """
    pass

# 3. Implement updated_at filtering:

async def _get_last_sync_timestamp(self, project: Project, tool: str) -> str:
    """
    Get ISO 8601 timestamp for API filters.
    
    From SyncTrackingMetadata.last_{tool}_sync_at
    Format: "2026-04-11T15:30:00Z" for HammerTech API
    """
    pass
```

---

### Task 7: Add Comprehensive Logging ⚡

**Logging template for all services:**

```python
from app.core.logging_config import get_logger

logger = get_logger(__name__)

# In sync methods:

logger.info(
    "Sync started",
    tool="drawings",
    project_id=project.id,
    external_project_id=project.external_project_id,
)

logger.info(
    "Revision detected",
    drawing_number="A-101",
    old_revision="03",
    new_revision="04",
    checksum_new="abc123...",
)

logger.info(
    "File saved",
    item_type="drawing",
    file_path="projects/downtown-tower/drawings/A-101_Rev04.pdf",
    size_bytes=2048576,
    checksum="abc123...",
    is_current=True,
)

logger.warning(
    "Skipped duplicate file",
    item_id="drawing-123",
    reason="checksum_match",
    existing_revision="02",
)

logger.error(
    "Sync error",
    tool="drawings",
    project_id=project.id,
    error=str(e),
    error_type=type(e).__name__,
)
```

---

### Task 8: Documentation Updates ⚡

**Files to update:**

1. **START_HERE.md** - Add section:
```markdown
## Windows Setup Requirements

### Enable Long Paths
Sync service requires Windows long paths enabled (260+ char filenames):

PowerShell (admin):
```powershell
New-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" -Name "LongPathsEnabled" -Value 1 -PropertyType DWORD -Force
```

### Storage Location
All files stored at: `D:\Website files\projects\{project_slug}\{tool}\`

Set `DATA_ROOT` environment variable to customize root path.
```

2. **SETUP_CHECKLIST.md** - Add section:
```markdown
## Revision History

### Understanding Revisions
- Every document version is saved separately (never overwritten)
- Filename includes revision: `A-101_Rev04.pdf`, `RFI_001_Rev02.pdf`
- Database tracks: `revision`, `is_current`, `external_updated_at`, `checksum`

### API Endpoints
- `GET /api/projects/{id}/files/current?tool=drawings` - Latest only
- `GET /api/projects/{id}/files/revisions?item_id=A-101` - Full history
```

3. **README.md** - Add section:
```markdown
## File Organization

```
D:\Website files\
├── projects\
│   └── downtown-tower\
│       ├── drawings\
│       │   ├── A-101_Rev01.pdf
│       │   ├── A-101_Rev02.pdf
│       │   └── A-101_Rev04.pdf (marked is_current=true)
│       ├── rfis\
│       │   └── RFI_001_Rev02_Structural_Details.pdf
│       ├── submittals\
│       │   └── SUB-001_Rev02\
│       │       ├── drawing.pdf
│       │       └── specification.pdf
│       └── safety\
│           ├── observations\
│           ├── incidents\
│           └── inspections\
```
```

---

### Task 9: Error Handling & Validation ⚡

**Add to all platform services:**

```python
# 1. Strict credential validation:

async def _validate_credentials(self, project: Project) -> Tuple[bool, str]:
    """
    Validate project credentials return (is_valid, error_message).
    
    Procore:
    - Decrypt client_id/client_secret
    - Verify format (non-empty)
    - Test API connectivity
    - Return: (True, "") or (False, "Invalid client_id" or specific error)
    """
    pass

# 2. Retry logic with exponential backoff:

async def _download_with_retry(
    self,
    url: str,
    max_attempts: int = 3,
    base_wait: int = 2,
):
    """
    Download with automatic retry on transient errors.
    
    Retry on:
    - 429 (Too Many Requests)
    - 503 (Service Unavailable)
    - Network timeouts
    
    Backoff: 2s, 4s, 8s (exponential)
    Don't retry:
    - 401 (Auth failed)
    - 403 (Forbidden)
    - 404 (Not found)
    """
    pass

# 3. Comprehensive error tracking:

try:
    result = await self.sync_drawings(project)
except AuthenticationError as e:
    sync_history.status = SyncStatusEnum.FAILED
    sync_history.error_message = f"Authentication failed: {str(e)}"
    sync_history.error_details = {
        "type": "authentication",
        "platform": project.platform,
        "reason": "invalid_credentials" or "token_expired",
    }
    logger.error("Auth error", project_id=project.id, error=str(e))
except Exception as e:
    sync_history.status = SyncStatusEnum.FAILED
    sync_history.error_message = str(e)
    sync_history.error_details = {
        "type": "sync_error",
        "traceback": traceback.format_exc(),
    }
    logger.error("Sync failed", project_id=project.id, error=str(e))
```

---

## 📊 Implementation Checklist

**Phase 1 (Complete):**
- [x] Database models with revision fields
- [x] Local-only Windows storage manager
- [x] Filename sanitization and folder structure

**Phase 2 (Ready to implement):**
- [ ] Streaming API endpoints (/view, /download, /revisions)
- [ ] Enhanced Procore service (drawing_revisions, RFI Revisions)
- [ ] Complete Autodesk ACC service (APS OAuth2, document versions)
- [ ] Complete HammerTech service (observations, incidents, meetings)
- [ ] Comprehensive logging throughout all services
- [ ] Documentation updates (START_HERE, SETUP, README)
- [ ] Error handling and validation improvements

**Time estimate:**
- Streaming endpoints: 30 min
- Procore enhancement: 60 min
- ACC completion: 45 min
- HammerTech completion: 45 min
- Logging: 20 min
- Documentation: 30 min
- Error handling: 20 min

**Total: ~4 hours for full implementation**

---

## 🔑 Key Files Reference

| File | Status | Purpose |
|------|--------|---------|
| `app/db/models.py` | ✅ Complete | Database schema with revision fields |
| `app/core/config.py` | ✅ Complete | Configuration with DATA_ROOT |
| `app/storage/manager.py` | ✅ Complete | Local-only Windows storage |
| `app/api/routes.py` | 📋 Ready | Add streaming endpoints |
| `app/services/platforms/procore.py` | 📋 Ready | Enhance with drawing_revisions API |
| `app/services/platforms/acc.py` | 📋 Ready | Complete with APS OAuth2 + versions |
| `app/services/platforms/hammertech.py` | 📋 Ready | Complete with observations/incidents |
| `START_HERE.md` | 📋 Ready | Add Windows setup section |
| `SETUP_CHECKLIST.md` | 📋 Ready | Add revision history section |
| `README.md` | 📋 Ready | Add file organization section |

---

## 💡 Pro Tips

1. **Testing revision detection:** Create a project, sync once, then update document on platform with new revision, sync again. Verify: old revision has `is_current=False`, new has `is_current=True`.

2. **Checksum validation:** Always verify checksums match after download to catch corruption.

3. **Windows path handling:** Use `pathlib.Path` throughout (handles backslashes correctly).

4. **HTTP ranges:** Implement range requests for large files (>100MB).

5. **Rate limiting:** Procore has 600 requests/minute; HammerTech varies. Check response headers and pause if needed.

---

This guide provides concrete implementation specifications for the remaining 5 tasks. Follow the code templates and you'll have a fully production-ready multi-platform construction document sync service.
