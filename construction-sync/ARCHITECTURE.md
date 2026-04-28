# Multi-Platform Construction Sync - Architecture

> Updated for Phase 2 completion (Tasks 1-7). See [PHASE2_COMPLETE.md](PHASE2_COMPLETE.md) for operational runbook.

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                      FastAPI Application                         │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  REST API Routes (FastAPI)                                       │
│  ├── POST /api/projects       [Create project]                  │
│  ├── GET /api/projects        [List projects]                   │
│  ├── POST /api/sync           [Trigger sync]                    │
│  ├── GET /api/sync/{id}       [Check status]                    │
│  └── GET /api/health          [Health check]                    │
│                                                                   │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  Service Registry & Factory                                      │
│  ├── PlatformSyncService (abstract)                              │
│  │   ├── authenticate()       → Get/refresh tokens               │
│  │   ├── sync_drawings()      → Download drawings                │
│  │   ├── sync_rfis()          → Download RFIs                    │
│  │   └── sync_submittals()    → Download submittals              │
│  │                                                                │
│  └── Platform Implementations                                    │
│      ├── ProcoreSyncService   → Procore API                      │
│      ├── AccSyncService       → Autodesk APS API                 │
│      └── HammertechSyncService→ HammerTech API                   │
│                                                                   │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  Authentication Managers                                         │
│  ├── ProcoreAuthManager       → OAuth2 Client Credentials        │
│  ├── AccAuthManager           → APS OAuth2 (2 & 3-legged)        │
│  └── HammertechAuthManager    → Bearer Token                     │
│                                                                   │
│  HTTP Client (PlatformHttpClient)                                │
│  ├── Pagination handling                                         │
│  ├── Automatic retries (core retry policy)                       │
│  ├── Rate limit awareness                                        │
│  └── Token management                                            │
│                                                                   │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  Storage Layer                                                   │
│  ├── StorageManager            → High-level API                  │
│  └── LocalWindowsStorageManager → Filesystem (D:\Website files) │
│                                                                   │
│      File Organization:                                          │
│      drawings/{project}/{number}_Rev{rev}.pdf                   │
│      rfis/{project}/RFI_{number}_{subject}.pdf                  │
│      submittals/{project}/{number}/{file}                       │
│                                                                   │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  Data Layer (SQLAlchemy ORM)                                     │
│  ├── Project                   → Project configuration            │
│  ├── SyncHistory               → Sync job tracking                │
│  ├── SyncedFile                → File tracking                    │
│  └── SyncTrackingMetadata      → Incremental sync cursors        │
│                                                                   │
└─────────────────────────────────────────────────────────────────┘
```

## Authentication Flow

### Procore: Client Credentials (Preferred)

```
┌──────────┐
│ Procore  │
│  OAuth   │
└────┬─────┘
     │
     │ POST /oauth/token
     │ {grant_type: client_credentials, client_id, client_secret}
     │
     ├─────────────────────────→ 
     │
     │ ← access_token (90 min expiry)
     │
     ├─ Stored in Project.access_token (encrypted)
     ├─ Expires after 90 minutes
     └─ Auto-refresh when < 5 min remaining
```

### Autodesk ACC: 2-Legged OAuth2

```
┌──────────┐
│ Autodesk │
│   APS    │
└────┬─────┘
     │
     │ POST /authentication/v2/token
     │ {grant_type: client_credentials, client_id, client_secret, scope}
     │
     ├─────────────────────────→ 
     │
     │ ← access_token (varies, typically 1 hour)
     │
     └─ Auto-refresh like Procore
```

### HammerTech: Static Bearer Token

```
┌─────────┐
│Hammer   │
│ Tech    │
└────┬────┘
     │
     │ No OAuth flow required
     │
     ├─ API key provided directly
     │ (obtain from customer success)
     │
     └─ Stored encrypted in Project.api_key
        Used as: Authorization: Bearer {api_key}
```

## Sync Flow

```
User Request (POST /api/sync)
    │
    ├─→ Create SyncHistory record (status: PENDING)
    │
    ├─→ Enqueue SyncJob in priority queue
    │
    └─→ Return sync_id immediately
        (user can poll GET /api/sync/{sync_id})

Background Task:
    │
    ├─→ Get project and service instance
    │
    ├─→ Set status: RUNNING
    │
    ├─→ For each requested tool:
    │   │
    │   ├─→ Call service.sync_{tool}(project)
    │   │
    │   ├─→ Returns SyncResult:
    │   │   {
    │   │     tool: "drawings",
    │   │     status: "success",
    │   │     items_synced: 42,
    │   │     files_downloaded: 42,
    │   │     bytes_downloaded: 1234567
    │   │   }
    │   │
    │   └─→ Continue on error (don't stop other tools)
    │
    ├─→ Update SyncHistory with results
    │   ├─ successful_tools: ["drawings", "rfis"]
    │   ├─ failed_tools: ["submittals"]
    │   ├─ status: PARTIAL (if some tools failed)
    │   └─ Set completed_at and duration_seconds
    │
    ├─→ Update Project.last_sync_at
    │
    └─→ Commit to database
```

## Drawing Sync (Procore Example)

```
sync_drawings(project):
    │
    ├─→ Authenticate (get/refresh access token)
    │
    ├─→ Fetch drawings from /rest/v1.0/projects/{id}/drawings
    │   (paginated, 100 items per page)
    │
    └─→ For each drawing:
        │
        ├─→ Get revisions: /rest/v1.0/drawings/{id}/revisions
        │
        ├─→ Select latest revision
        │
        ├─→ Download PDF from revision.pdf_url
        │   (using PlatformHttpClient.download_file)
        │
        ├─→ Calculate SHA-256 checksum
        │
        ├─→ Check if file already exists with same checksum
        │   (skip if unchanged)
        │
        ├─→ Save to storage:
        │   drawings/{project_name}/{drawing_number}_Rev{revision}.pdf
        │
        ├─→ Create SyncedFile record in database
        │
        └─→ Continue on error, track in failed_items
```

## Incremental Sync

```
SyncTrackingMetadata table:
┌──────────────────────────────────────┐
│ project_id                           │
│ last_drawings_sync_at: 2024-01-15    │
│ last_rfis_sync_at: 2024-01-14        │
│ drawings_cursor: "page:3,offset:50"  │  (if needed)
│ ...                                  │
└──────────────────────────────────────┘

On each sync:
    │
    ├─→ Fetch tracking metadata for project
    │
    ├─→ For drawings:
    │   │
    │   ├─→ Add parameter: updated_after={last_drawings_sync_at}
    │   │   to API call
    │   │
    │   ├─→ API returns only items modified since that time
    │   │
    │   └─→ Minimizes data transfer and API usage
    │
    └─→ Update last_drawings_sync_at = now()
        (only if sync successful)
```

## Error Handling & Retries

```
Retry Strategy (central async retry helper):
┌──────────────────────────┐
│ Attempt 1                │ Immediate
├──────────────────────────┤
│ Failed (e.g., timeout)   │
├──────────────────────────┤
│ Wait 2 seconds           │ Exponential backoff
│ Attempt 2                │
├──────────────────────────┤
│ Failed                   │
├──────────────────────────┤
│ Wait 5 seconds           │ min(2^attempt, max_wait)
│ Attempt 3                │
├──────────────────────────┤
│ Failed                   │
├──────────────────────────┤
│ Give up, return error    │ Max 3 attempts
└──────────────────────────┘

Per-Item Error Handling:
    │
    ├─→ Try to download drawing
    │
    ├─ On error:
    │  ├─ Log error with context
    │  ├─ Increment items_failed counter
    │  ├─ Continue to next item (don't stop sync)
    │  └─ Record error in failed_tools list
    │
    └─→ Sync completes with status PARTIAL
        (some items succeeded, some failed)
```

## Scheduler + Worker Runtime (Task 5)

- APScheduler interval trigger enqueues incremental sync jobs.
- In-process priority queue dispatches jobs to worker coroutines.
- `asyncio.Semaphore` controls max concurrent syncs.
- `SyncJob` + `SyncHistory` persist execution state and counters.

## Centralized Error Taxonomy (Task 6)

- Core errors in [app/core/errors.py](app/core/errors.py)
    - `SyncError`, `AuthError`, `PlatformError`, `StorageError`, `DiskSpaceError`, etc.
- Classifier maps raw exceptions to typed sync errors.
- Scheduler persists classified summaries in `SyncHistory.error_details`.

## Contextual Logging Model (Task 6)

- Context helper in [app/core/logging.py](app/core/logging.py)
- Standard fields include:
    - `project_id`, `project_slug`, `platform`
    - `sync_job_id`, `category`, `action`, `status`
- Summary logger emits final per-job counters and duration.

## Operational Health Surface

- `GET /api/health/sync-workers` includes:
    - queue/worker stats
    - running job IDs
    - rolling 24h failed jobs
    - disk utilization and warning threshold
- `GET /api/sync/jobs?limit=50` provides recent job-level operational history.

## Rate Limiting

```
Procore (API limits vary by endpoint):
├─ Typically 100 requests per minute
├─ Returned in response headers:
│  ├─ X-RateLimit-Limit: 100
│  ├─ X-RateLimit-Remaining: 87
│  └─ X-RateLimit-Reset: 1705318200
│
└─ Client handles:
   ├─ Tracks remaining quota
   ├─ If < 10 remaining, waits until reset
   └─ Uses exponential backoff

HammerTech:
├─ Check documentation for specific limits
└─ Uses same backoff strategy

Autodesk ACC:
├─ Varies by service
└─ Similar header-based throttling
```

## Database Schema

### Project Table
```sql
CREATE TABLE projects (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    platform ENUM('procore', 'acc', 'hammertech') NOT NULL,
    external_project_id VARCHAR(255) NOT NULL,
    company_id VARCHAR(255),              -- Procore
    account_id VARCHAR(255),              -- ACC/HammerTech
    hub_id VARCHAR(255),                  -- ACC
    auth_type ENUM('oauth2_client_credentials', ...),
    client_id BLOB,                       -- Encrypted
    client_secret BLOB,                   -- Encrypted
    api_key BLOB,                         -- Encrypted (HammerTech)
    access_token BLOB,                    -- Encrypted
    refresh_token BLOB,                   -- Encrypted
    token_expires_at TIMESTAMP,
    enabled_tools JSON,                   -- ["drawings", "rfis", ...]
    last_sync_at TIMESTAMP,
    enabled BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);
```

### SyncHistory Table
```sql
CREATE TABLE sync_history (
    id VARCHAR(36) PRIMARY KEY,
    project_id VARCHAR(36) FOREIGN KEY,
    status ENUM('pending', 'running', 'success', 'failed', 'partial'),
    requested_tools JSON,                 -- ["drawings", "rfis"]
    successful_tools JSON,
    failed_tools JSON,
    items_synced INTEGER,
    items_failed INTEGER,
    files_downloaded INTEGER,
    bytes_downloaded INTEGER,
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    duration_seconds FLOAT,
    error_message TEXT,
    error_details JSON,
    triggered_by VARCHAR(50),             -- "user", "schedule", "api"
    force_sync BOOLEAN,
    created_at TIMESTAMP DEFAULT NOW()
);
```

### SyncedFile Table
```sql
CREATE TABLE synced_files (
    id VARCHAR(36) PRIMARY KEY,
    project_id VARCHAR(36) FOREIGN KEY,
    sync_history_id VARCHAR(36) FOREIGN KEY,
    tool VARCHAR(50),                     -- "drawings", "rfis", etc.
    item_type VARCHAR(50),                -- "drawing", "rfi", etc.
    item_id VARCHAR(255),                 -- Platform-specific ID
    item_name VARCHAR(255),
    file_path VARCHAR(1024),              -- Local Windows relative path
    file_size INTEGER,
    file_name VARCHAR(255),
    file_checksum VARCHAR(64),            -- SHA-256
    platform_url VARCHAR(1024),           -- Original platform URL
    version VARCHAR(50),                  -- Revision number
    is_latest BOOLEAN,
    downloaded_at TIMESTAMP,
    platform_created_at TIMESTAMP,
    platform_updated_at TIMESTAMP,
    metadata JSON,                        -- Tool-specific
    created_at TIMESTAMP DEFAULT NOW()
);
```

## Platform-Specific Considerations

### Procore
- **Token Expiry:** 90 minutes
- **Pagination:** `per_page` and `page` parameters
- **Rate Limits:** 100-1000 req/min depending on endpoint
- **IDs:** Numeric (integers)
- **Filtering:** `updated_after` for incremental sync
- **Webhooks:** Supported for real-time updates
- **Special:** Requires `Procore-Company-Id` header

### Autodesk ACC
- **Token Expiry:** Typically 1 hour
- **Pagination:** Varies by service (offset, cursor, or page)
- **Rate Limits:** Service-dependent (usually 100-1000 req/min)
- **IDs:** UUIDs
- **Filtering:** `modifiedAfter`, `modified_after` depending on service
- **Webhooks:** Webhooks service available
- **Special:** Hub-based hierarchical organization

### HammerTech
- **Token:** Static API key (no refresh needed)
- **Pagination:** `skip` and `limit` parameters
- **Rate Limits:** Check documentation
- **IDs:** UUIDs
- **Filtering:** Query parameters with date ranges
- **Strength:** Safety and quality data (observations, incidents)
- **Limitation:** No drawing/document storage

## Scaling Considerations

**Vertical Scaling:**
- Increase `SYNC_MAX_CONCURRENT_PROJECTS` (default: 5)
- Increase database connection pool: `DATABASE_POOL_SIZE` (default: 20)
- Use PostgreSQL for production (better concurrency than SQLite)

**Horizontal Scaling:**
- Use multiple instances with shared database
- Background tasks can run on separate worker pool
- Use APScheduler with shared state

**Storage:**
- Local storage suitable for small deployments
- Use robust Windows local volume management + backups for deployment
- Implements automatic metadata sidecars for recovery

## Security

**Credential Storage:**
```
Project.client_id (BLOB) ← Encrypted with Fernet
Project.client_secret (BLOB) ← Encrypted
Project.api_key (BLOB) ← Encrypted
Project.access_token (BLOB) ← Encrypted
Project.refresh_token (BLOB) ← Encrypted

Encryption key: ENCRYPTION_KEY env variable (32+ bytes)
Algorithm: Fernet (AES-128 in CBC mode + HMAC)
```

**Token Management:**
- Tokens never logged (scrubbed from logs)
- Auto-refreshed before expiration
- 5-minute safety buffer
- Separate storage per project

**API Security:**
- Use HTTPS in production
- Enable CORS restrictions
- Rate limiting on routes
- Input validation (Pydantic)
- CSRF protection (if needed)

## Monitoring & Observability

**Structured Logging:**
```json
{
  "event": "Syncing Procore drawings",
  "project_id": "uuid",
  "tool": "drawings",
  "items_synced": 42,
  "timestamp": "2024-01-15T10:30:00Z",
  "level": "info"
}
```

**Metrics to Track:**
- Sync success rate per platform
- Average sync duration
- Files downloaded per day
- Storage usage
- API quota usage
- Error rates and types

**Health Checks:**
- Database connectivity
- Token freshness
- Storage backend availability
- External API reachability

## Extension Points

**Adding New Platform:**
1. Create `app/services/auth/{platform}.py`
2. Implement auth manager with token handling
3. Create `app/services/platforms/{platform}.py`
4. Implement `PlatformSyncService` abstract methods
5. Register in service registry

**Adding New Sync Tool:**
1. Add to `ToolEnum` in models
2. Implement `async def sync_tool()` in platform service
3. Add storage method in `StorageManager`
4. Update API schemas

**Custom Storage Backend:**
1. Implement `StorageBackend` abstract class
2. Implement `save_file()` and `download_from_url()`
3. Update `StorageManager.__init__()` to instantiate

---

**Version:** 1.0.0  
**Last Updated:** January 2024
