# Phase 2, Task 3: HammertechSyncService - COMPLETE ✅

**Status:** Implemented and ready for integration testing  
**Date:** 2026-04-11  
**Primary File:** [app/services/platforms/hammertech.py](app/services/platforms/hammertech.py)

---

## Summary

Task 3 is complete. HammerTech now has a full production-grade sync service focused on safety/quality entities:

- Observations
- Inspections
- Incidents
- Meetings

The implementation follows the same Phase 2 patterns used in Procore and ACC:

- Bearer token authentication using project credentials
- Incremental sync with `SyncTrackingMetadata`
- Full revision history in `SyncedFile` (never overwrite)
- `is_current` management for latest logical item revision
- SHA-256 checksum verification and duplicate-content skip
- Continue-on-failure per item/attachment
- Structured logging at all major sync stages
- Retry + exponential backoff + HTTP 429 handling

---

## Implemented Methods

### Core
- `authenticate(project)`
- `sync_safety(project, force=False)`
- `sync_meetings(project, force=False)`

### Optional helper sync methods
- `sync_observations(project, force=False)`
- `sync_inspections(project, force=False)`
- `sync_incidents(project, force=False)`

### Internal helpers
- `_get_http_client()`
- `_request_json()` (retries, backoff, rate-limit awareness)
- `_iter_entity_pages()` (offset/cursor pagination tolerance)
- `_process_item_attachments()`
- `_sync_entity()`
- `_sync_single_safety_entity()`
- `_extract_items()`, `_extract_attachments()`, `_build_revision()`

---

## Data/Revision Logic Implemented

### Logical item key
For each entity item, logical item ID is persisted as:

- `item_id = "{entity}:{external_item_id}"`

Examples:
- `observations:12345`
- `incidents:abc-9988`

### New revision detection
A new row is created when:
- attachment changed,
- status/update changed (new timestamp/revision token),
- new attachment appears,
- or checksum differs from current record.

### Duplicate-content protection
If the current version for the same logical item already has the same checksum:
- file is treated as unchanged,
- no new `SyncedFile` revision record is inserted.

### `is_current` management
Before inserting new current revision:
- existing current rows for that logical item are set to `is_current=False`.
- new row is inserted with `is_current=True`.

---

## Incremental Sync Logic

Uses `SyncTrackingMetadata`:

- `last_safety_sync_at` for safety aggregate sync
- `last_meetings_sync_at` for standalone meetings sync

Behavior:
- If `force=False`: pass `updated_after=<timestamp>` where supported.
- If `force=True`: full sync scan.
- On completion, tracking timestamp is updated and committed.

---

## Storage & Paths

All files are stored via local storage manager under:

- `D:\Website files\projects\{project_slug}\safety\{entity}\...`

Example generated paths:

- `D:\Website files\projects\tower-a\safety\observations\OBS-100_photo_v20260411T123000Z.jpg`
- `D:\Website files\projects\tower-a\safety\incidents\INC-22_report_v4.pdf`
- `D:\Website files\projects\tower-a\safety\inspections\INS-9_checklist_v2.pdf`
- `D:\Website files\projects\tower-a\safety\meetings\M-88_minutes_v20260410T091500Z.pdf`

(Actual persisted DB path uses normalized relative path from storage root.)

---

## API Notes

- Base URL is configurable from project/base settings (tenant/region specific).
- Candidate endpoint patterns are attempted for compatibility:
  - `/projects/{project_id}/{entity}`
  - `/projects/{project_id}/safety/{entity}`
  - `/accounts/{account_id}/projects/{project_id}/{entity}`
- Attachment URL keys supported include:
  - `url`, `download_url`, `downloadUrl`, `href`, `signed_url`

Auth token source precedence:
1. `project.api_key`
2. `project.access_token`
3. `HAMMERTECH_API_KEY` (settings fallback)

When fallback token is used, it is persisted into encrypted `project.api_key`.

---

## Curl Examples (10+)

> Replace placeholders with real values.

### 1) Trigger full safety sync
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "hammertech-proj-001",
    "tools": ["safety"],
    "force": true
  }'
```

### 2) Trigger incremental safety sync
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "hammertech-proj-001",
    "tools": ["safety"],
    "force": false
  }'
```

### 3) Trigger standalone meetings sync
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "hammertech-proj-001",
    "tools": ["meetings"],
    "force": false
  }'
```

### 4) Trigger safety + meetings together
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "hammertech-proj-001",
    "tools": ["safety", "meetings"],
    "force": false
  }'
```

### 5) Get project synced files
```bash
curl -X GET "http://localhost:8000/api/projects/hammertech-proj-001/files?tool=safety"
```

### 6) Get history for one logical file item
```bash
curl -X GET "http://localhost:8000/api/projects/hammertech-proj-001/files/FILE_ID/history"
```

### 7) View one synced file (stream)
```bash
curl -X GET "http://localhost:8000/api/files/FILE_ID/view"
```

### 8) Download one synced file
```bash
curl -X GET "http://localhost:8000/api/files/FILE_ID/download" -o output.pdf
```

### 9) Check sync status by history id
```bash
curl -X GET "http://localhost:8000/api/sync/SYNC_HISTORY_ID/status"
```

### 10) Trigger full sync for all enabled tools
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "hammertech-proj-001",
    "force": true
  }'
```

### 11) (PowerShell) Safety sync with auth header
```powershell
$body = @{ project_id = "hammertech-proj-001"; tools = @("safety"); force = $false } | ConvertTo-Json
Invoke-WebRequest -Uri "http://localhost:8000/api/sync" -Method POST -ContentType "application/json" -Body $body
```

### 12) (PowerShell) Query only current safety revisions
```powershell
Invoke-WebRequest -Uri "http://localhost:8000/api/projects/hammertech-proj-001/files?tool=safety&is_current=true" -UseBasicParsing
```

---

## Integration Checklist

- ✅ Service implemented at [app/services/platforms/hammertech.py](app/services/platforms/hammertech.py)
- ✅ Existing registry already includes HammerTech registration in [app/api/routes.py](app/api/routes.py)
- ✅ Uses local storage manager only
- ✅ Uses existing models (`SyncedFile`, `SyncTrackingMetadata`)
- ✅ Uses existing auth manager pattern (`HammertechAuthManager`)

---

## Validation Notes

- Sync status returns `SUCCESS`, `PARTIAL`, or `FAILED` based on aggregate results.
- Failures on one item/attachment do not stop overall entity sync.
- Logs include project, entity, item id, attachment id, action, and status context.

---

## Completion

Task 3 (HammertechSyncService) is complete and aligned with the Phase 2 implementation standard used for Tasks 1 and 2.
