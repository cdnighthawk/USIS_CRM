# Multi-Platform Construction Document & Data Sync Service

> Phase 2 is complete: see [PHASE2_COMPLETE.md](PHASE2_COMPLETE.md) for final rollout summary and runbook.

A production-ready Python/FastAPI backend that automatically syncs and downloads documents/data from three major construction platforms:

- **Procore** - Drawings, specifications, RFIs, submittals
- **Autodesk Construction Cloud (ACC)** - Documents, drawings, RFIs via APS OAuth2
- **HammerTech** - Safety observations, incidents, inspections, meetings

## 🎯 Key Features

✅ **Multi-Platform Support** - Unified API for Procore, ACC, and HammerTech  
✅ **Intelligent Routing** - Automatically routes projects to correct platform  
✅ **OAuth2 Authentication** - Secure token management with automatic refresh  
✅ **Incremental Sync** - Only fetches changed items since last sync  
✅ **Change Detection** - SHA-256 checksums to avoid re-downloading unchanged files  
✅ **Revision Tracking** - Never overwrites files; all revisions preserved with history  
✅ **Local Windows Storage** - Enforced D:\Website files root with auto-organization  
✅ **REST API** - Complete API for triggering syncs and monitoring  
✅ **Background Jobs** - Non-blocking sync operations with job tracking  
✅ **Structured Logging** - JSON logs with context preservation  
✅ **Error Resilience** - Automatic retries with exponential backoff  

## 📌 Phase 2 Final Docs (Start Here)

- [START_HERE.md](START_HERE.md) - 60-second quickstart
- [SETUP_CHECKLIST.md](SETUP_CHECKLIST.md) - Windows deployment checklist
- [TESTING_GUIDE.md](TESTING_GUIDE.md) - automated/manual testing flow
- [DEPLOYMENT.md](DEPLOYMENT.md) - production recommendations
- [PHASE2_COMPLETE.md](PHASE2_COMPLETE.md) - final task summary + runbook
- [CONTRIBUTING.md](CONTRIBUTING.md) - extension guide for a 4th platform

## 🪟 Windows-First Quick Setup

```powershell
cd construction-sync
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python -c "from app.db.session import init_db; init_db()"
python main.py
```

Open:
- `http://localhost:8000/docs`
- `http://localhost:8000/api/health/sync-workers`

## 🔁 Revision Model (Production Behavior)

- Never overwrite historical files.
- Every new platform revision is saved as a new file record.
- Previous current revision is demoted (`is_current=false`).
- Newest revision is promoted (`is_current=true`).
- Duplicate content is skipped using SHA-256 checksum checks.

## 🚢 Deployment Notes

- Use `DATA_ROOT=D:\Website files` on a dedicated volume.
- Run API + scheduler under a Windows service account with write permissions.
- Monitor `/api/health/sync-workers` for:
  - `scheduler_running`
  - `running_jobs`
  - `recent_errors_24h`
  - `disk_percent_used` / `disk_warning`

## 🏗️ Architecture

### Database Models

```
Project
├── Platform (enum: procore, acc, hammertech)
├── Credentials (encrypted: client_id, client_secret, api_key)
├── Auth Tokens (encrypted: access_token, refresh_token)
├── Enabled Tools (array of sync tools)
└── Tracking (last_sync_at, etc.)

SyncHistory
├── Status (pending, running, success, failed, partial)
├── Requested Tools
├── Results (successful/failed tools, stats)
└── Timing (started_at, completed_at, duration)

SyncedFile
├── Item tracking (drawing, RFI, submittal, etc.)
├── File path and metadata
└── Platform-specific IDs

SyncTrackingMetadata
└── Per-tool incremental sync cursors
```

### Service Registry & Factory Pattern

```python
services = {
    "procore": ProcoreSyncService(),
    "acc": AccSyncService(),
    "hammertech": HammertechSyncService(),
}

service = service_registry.get_service(project.platform, db)
await service.sync(project, tools=requested_tools)
```

## 🚀 Quick Start

### 1. Installation

```bash
# Clone repository
cd construction-sync

# Create virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Copy environment template
cp .env.example .env
```

### 2. Configuration

Edit `.env` with your credentials:

**Procore:**
```env
PROCORE_CLIENT_ID=your_client_id
PROCORE_CLIENT_SECRET=your_client_secret
PROCORE_REDIRECT_URI=http://localhost:8000/api/auth/procore/callback
```

**Autodesk ACC:**
```env
AUTODESK_CLIENT_ID=your_client_id
AUTODESK_CLIENT_SECRET=your_client_secret
AUTODESK_REDIRECT_URI=http://localhost:8000/api/auth/acc/callback
```

**HammerTech:**
```env
HAMMERTECH_API_KEY=your_api_key
HAMMERTECH_ACCOUNT_ID=your_account_id
```

**Encryption (IMPORTANT):**
```env
SECRET_KEY=your-secret-key-32-chars-minimum
ENCRYPTION_KEY=your-base64-encoded-32-byte-key  # Generate with: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

### 3. Initialize Database

```bash
python -c "from app.db.session import init_db; init_db()"
```

### 4. Start Server

```bash
python main.py
# Server runs at http://localhost:8000
# Swagger UI: http://localhost:8000/docs
```

## 📋 API Endpoints

### Project Management

```bash
# Create project
curl -X POST http://localhost:8000/api/projects \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Downtown Tower",
    "platform": "procore",
    "external_project_id": "12345",
    "company_id": "98765",
    "client_id": "your_client_id",
    "client_secret": "your_client_secret",
    "enabled_tools": ["drawings", "rfis", "submittals"]
  }'

# List projects
curl http://localhost:8000/api/projects

# Get project
curl http://localhost:8000/api/projects/{project_id}

# Update project
curl -X PUT http://localhost:8000/api/projects/{project_id} \
  -H "Content-Type: application/json" \
  -d '{"enabled_tools": ["drawings", "rfis", "submittals", "safety"]}'

# Delete project
curl -X DELETE http://localhost:8000/api/projects/{project_id}
```

### Triggering Syncs

```bash
# Trigger sync (runs in background, returns immediately)
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "project-uuid",
    "tools": ["drawings", "rfis", "submittals"],
    "force": false
  }'

# Response:
# {
#   "sync_id": "sync-uuid",
#   "status": "pending",
#   "started_at": "2024-01-15T10:30:00Z"
# }
```

### Monitoring Syncs

```bash
# Get sync status
curl http://localhost:8000/api/sync/{sync_id}

# Get project sync history
curl http://localhost:8000/api/projects/{project_id}/sync-status?limit=20
```

### Health & Info

```bash
# Health check
curl http://localhost:8000/api/health

# API info
curl http://localhost:8000/api/info
```

## 🔐 Security

**Credential Storage:**
- All credentials (client_id, client_secret, api_key, tokens) are encrypted at rest using Fernet
- Use strong encryption keys in production

**Token Management:**
- Tokens automatically refresh before expiration
- Different refresh strategies per platform (Procore: 90-min tokens, ACC: varies, HammerTech: persistent)
- 5-minute buffer before actual expiration to handle clock skew

**Best Practices:**
1. Set `ENCRYPTION_KEY` from environment, never hardcode
2. Use separate API keys/credentials per environment
3. Restrict CORS origins in production
4. Enable HTTPS for all deployments
5. Store `.env` securely; never commit to git

## 📁 File Organization

Files are organized hierarchically:

```
D:\Website files\
└── projects\{project_slug}\
  ├── drawings\{number}_Rev{revision}.pdf
  ├── specifications\{division}\{section}.pdf
  ├── rfis\RFI_{number}_{subject}.pdf
  ├── submittals\{submittal_number}\{attachment}
  ├── safety\{entity}\{item_id}_{filename}
  └── metadata\*.json
```

Each file has a `.json` metadata sidecar with:
- Original platform URL
- Download timestamp
- SHA-256 checksum
- Platform-specific IDs
- Version/revision info

## 🔄 Incremental Sync

Syncs automatically track `last_sync_at` per tool per project using `SyncTrackingMetadata`:

```python
# On first sync: fetches all items
# On subsequent syncs: fetches only items updated since last_sync_at

# For Procore: uses updated_after parameter
# For ACC: uses modified_after in APS endpoints
# For HammerTech: uses filters in API calls
```

This minimizes bandwidth and API quota usage.

## 🗄️ Database

**Default (Development):** SQLite (`construction_sync.db`)

**Production:** PostgreSQL

Switch in `.env`:
```env
DATABASE_URL=postgresql://user:password@localhost:5432/construction_sync
```

## 🛠️ Customization

### Adding a New Platform

1. Create `app/services/auth/{platform}.py` with auth manager
2. Create `app/services/platforms/{platform}.py` inheriting `PlatformSyncService`
3. Implement required methods: `authenticate()`, `sync_drawings()`, `sync_rfis()`, etc.
4. Register service in registry bootstrap
5. Add tests and docs updates

See full extension process in [CONTRIBUTING.md](CONTRIBUTING.md).

### Adding New Sync Tools

1. Add to `ToolEnum` in `app/db/models.py`
2. Implement in platform service: `async def sync_newtool(self, project) -> SyncResult`
3. Add to API schemas in `app/api/schemas.py`

### Storage Backend

Phase 2 standardizes on Windows local storage only:

```env
DATA_ROOT=D:\Website files
STORAGE_BACKEND=local
STORAGE_S3_ENABLED=False
```

## 📊 Performance Tuning

```env
# Pagination
SYNC_PAGE_SIZE=100          # Items per page (default: 100)
SYNC_CHUNK_SIZE=100         # Files downloaded concurrently (default: 100)

# Retry & Timeout
SYNC_RETRY_ATTEMPTS=3       # Max retries per item (default: 3)
SYNC_RETRY_BACKOFF_SECONDS=5 # Backoff multiplier (default: 5s)
SYNC_TIMEOUT_SECONDS=300    # HTTP request timeout (default: 300s)

# Concurrency
SYNC_MAX_CONCURRENT_PROJECTS=5  # Projects syncing simultaneously (default: 5)

# Rate Limiting
RATE_LIMIT_REQUESTS_PER_SECOND=10  # API requests/sec (default: 10)
RATE_LIMIT_BURST_SIZE=20           # Burst allowance (default: 20)
```

## 🧪 Testing

```bash
# Run health check
curl http://localhost:8000/api/health

# Create test project
python -c "
from app.db.session import SessionLocal, init_db
from app.db.models import Project, PlatformEnum, AuthTypeEnum
import uuid

init_db()
db = SessionLocal()

project = Project(
    id=str(uuid.uuid4()),
    name='Test Project',
    platform=PlatformEnum.PROCORE,
    external_project_id='123456',
    company_id='98765',
    auth_type=AuthTypeEnum.OAUTH2_CLIENT_CREDENTIALS,
    enabled_tools=['drawings', 'rfis'],
)
db.add(project)
db.commit()
print(f'Created project: {project.id}')
"

# Trigger sync
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{"project_id": "<project-id>", "tools": ["drawings"]}'
```

## 📚 Environment Variables Reference

See `.env.example` for all 50+ configuration options including:
- Database URL and pooling
- API host and port
- Security keys
- Platform-specific OAuth credentials
- Storage backend settings
- Sync tuning parameters
- Logging configuration
- External service integrations (Sentry, Datadog, etc.)

## 🚨 Error Handling

The service handles errors gracefully:
- **Authentication errors:** Logged and returned in sync status
- **Network errors:** Automatically retried with exponential backoff
- **Rate limiting:** Pauses and retries after reset
- **Malformed data:** Logged and skipped, sync continues
- **Storage errors:** Logged, file skipped, sync continues

Detailed error messages stored in `SyncHistory.error_details` for debugging.

## 📈 Monitoring

Access logs are structured JSON for easy parsing:

```json
{
  "event": "Syncing Procore drawings",
  "project_id": "uuid",
  "timestamp": "2024-01-15T10:30:00Z",
  "level": "info"
}
```

## 🤝 Contributing

To extend or modify:
1. Read `ARCHITECTURE.md` for design patterns
2. Follow existing code style (type hints, docstrings)
3. Add tests for new functionality
4. Update documentation

## 📄 License

[Your License]

## 📞 Support

- Issues: [GitHub Issues]
- Documentation: See `ARCHITECTURE.md` and `QUICK_REFERENCE.md`
- API Docs: http://localhost:8000/docs

---

**Version:** 1.0.0  
**Last Updated:** January 2024
