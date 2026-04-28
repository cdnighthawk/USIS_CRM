# Procore Sync API - Complete Implementation Guide

## 📋 Overview

This is a **production-ready, enterprise-grade** Procore synchronization service built with Python and FastAPI. It automatically syncs and downloads:

- **Drawings** (latest revisions as PDFs)
- **Specifications** (sections/divisions with PDFs)
- **RFIs** (summary PDFs + all attachments)
- **Submittals** (attachments with markup versions)

## 🎯 Key Features

### ✅ Authentication
- **OAuth 2.0 with Authorization Code Grant** (user approval)
- **Client Credentials Grant** (service-to-service)
- Automatic token refresh with 5-min expiration buffer
- Persistent token caching (``.procore_tokens.json`)
- Secure header management (``Procore-Company-Id``)

### ✅ Incremental Sync
- **Last-sync tracking** per project and tool
- **Timestamp-based filters** (``updated_at_after``)
- **SHA-256 checksums** to detect file changes
- Skip already-synced items (configurable ``force`` override)

### ✅ Robust File Handling
- **Organized storage** with naming conventions:
  - Drawings: `drawings/{number}_Rev{revision}_{set}.pdf`
  - Specs: `specifications/{division}/{section}.pdf`
  - RFIs: `rfis/{number}_{subject}/{filename}`
  - Submittals: `submittals/{number}_{title}/{filename}`
- **Metadata sidecars** (JSON files with timestamps, URLs, checksums)
- **Multiple backends**: Local filesystem + AWS S3 + extensible

### ✅ Production API
- **Async/await throughout** for performance
- **Background sync tasks** with job tracking
- **Pagination** for large datasets (handles 1000+ items)
- **Rate limiting awareness** with exponential backoff
- **Structured JSON logging** for monitoring

### ✅ Database Persistence
- **SQLAlchemy ORM** with all model relationships
- **SQLite default** + PostgreSQL support
- **Full sync history** with item counts and errors
- **Attachment tracking** with download status

## 📁 Project Structure

```
procore-sync/
├── app/                          # Application package
│   ├── core/
│   │   ├── config.py            # Settings from .env (Pydantic)
│   │   ├── logging_config.py    # Structured logging (structlog)
│   │   ├── auth.py              # OAuth 2.0 token manager
│   │   └── api_client.py        # Procore API client (httpx async)
│   ├── db/
│   │   ├── models.py            # SQLAlchemy ORM models
│   │   ├── session.py           # Database connection
│   │   └── __init__.py
│   ├── sync/
│   │   ├── drawings.py          # Drawings sync (latest revisions)
│   │   ├── specifications.py    # Specs sync (divisions/sections)
│   │   ├── rfis.py              # RFI sync (summaries + attachments)
│   │   ├── submittals.py        # Submittal sync (with markup)
│   │   └── __init__.py
│   ├── storage/
│   │   ├── manager.py           # File storage abstraction
│   │   └── __init__.py
│   ├── api/
│   │   ├── routes.py            # FastAPI endpoints
│   │   ├── schemas.py           # Pydantic request/response models
│   │   └── __init__.py
│   └── __init__.py
├── main.py                       # FastAPI app entry point
├── requirements.txt              # Python dependencies
├── .env.example                  # Environment template
├── README.md                     # Full documentation
├── ARCHITECTURE.md              # This file
├── INSTALL_WINDOWS.md           # Windows setup guide
├── quick_start.py               # Interactive demo
├── examples.sh                  # Bash script examples
├── examples.http                # HTTP file (VS Code REST)
└── downloads/                   # Default file storage
    ├── drawings/
    ├── specifications/
    ├── rfis/
    └── submittals/
```

## 🔐 Authentication Flow

### OAuth 2.0 (User Approval)

```
1. GET /api/auth/authorize
   → Returns authorization URL
   
2. User visits URL in browser
   → Approves access in Procore
   → Redirected back with authorization code
   
3. POST /api/auth/callback?code=xxx
   → Exchange code for access/refresh tokens
   → Tokens saved locally in .procore_tokens.json
   
4. Token automatically used for all API requests
   → Auto-refreshed before expiration
   → 5-minute buffer before actual expiration
```

### Client Credentials (Service-to-Service)

```
1. POST /api/auth/client-credentials
   → Direct token request without user
   → Returns access token
```

## 🔄 Sync Architecture

### Per-Tool Sync Modules

Each tool (Drawings, Specs, RFIs, Submittals) has:

```python
class ToolSync:
    async def sync(since: datetime, force: bool) -> Dict:
        # 1. Get last sync timestamp from DB
        # 2. List items from Procore API (paginated)
        # 3. Filter by updated_at_after if incremental
        # 4. Process each item:
        #    a. Check if already downloaded (checksum match)
        #    b. Download file(s)
        #    c. Save with metadata
        #    d. Update database record
        # 5. Handle errors gracefully (skip, log, continue)
        # 6. Return stats (processed, failed, found)
```

### API Request Flow

```
REST Endpoint
    ↓
FastAPI Route
    ↓
Background Task (asyncio)
    ↓
Tool Sync Module
    ↓
Procore API Client
    ├─ Ensure valid token (refresh if needed)
    ├─ Add Procore-Company-Id header
    ├─ Paginate results (per_page=100)
    ├─ Retry on network errors (exponential backoff)
    └─ Parse JSON response
    ↓
Storage Manager
    ├─ Calculate checksum (SHA-256)
    ├─ Save file (local/S3)
    └─ Save metadata JSON sidecar
    ↓
Database
    ├─ Update item record
    ├─ Log attachment records
    └─ Update sync tracking metadata
```

## 📊 Database Schema

### Core Models

**ProcoreProject**
- Tracks projects being synced
- One record per project
- Links to all sync history and items

**SyncHistory**
- Log of every sync attempt
- Per-tool per-project
- Tracks start/end time, items processed, errors

**SyncTrackingMetadata**
- One record per project
- Stores last sync timestamp for each tool
- Used for incremental sync

### Item Models

**Drawing, Specification, RFI, Submittal**
- One record per item
- Procore ID + local path + checksum
- Download status and timestamp
- Metadata JSON with Procore details

**RFIAttachment, SubmittalAttachment**
- One record per attachment
- Parent relationship to RFI/Submittal
- Separate status tracking
- Markup URL support (for submittals)

## 🌐 API Endpoints

### Sync Endpoints

**POST /api/sync/procore**
- Trigger background sync
- Accepts project_id, tools, since, force
- Returns sync_id for tracking
- Background task runs independently

**GET /api/sync/status?project_id=123**
- View sync history per project
- Last sync time for each tool
- Item counts (found, processed, failed)

**GET /api/sync/jobs/{sync_id}**
- Track specific sync job
- Returns current status (pending/in_progress/completed/failed)
- Full results when complete

### Auth Endpoints

**GET /api/auth/authorize**
- Returns OAuth authorization URL
- User must visit and approve

**POST /api/auth/callback**
- Called after user approval
- Exchange auth code for tokens

**POST /api/auth/client-credentials**
- Get token for service auth
- No user interaction needed

### Health Endpoints

**GET /api/health**
- Simple health check
- Returns status and timestamp

**GET /api/info**
- API metadata
- Environment, storage, database info

## 🔧 Configuration

All settings from `.env` file:

```env
# Procore OAuth
PROCORE_CLIENT_ID=xxx                   # From Procore Developer Console
PROCORE_CLIENT_SECRET=xxx               # Keep secret!
PROCORE_COMPANY_ID=123456               # Your Procore company
PROCORE_REDIRECT_URI=http://localhost:8000/api/auth/callback
PROCORE_BASE_URL=https://api.procore.com

# Storage
STORAGE_BACKEND=local                   # or: s3, azure
STORAGE_PATH=./downloads                # Local folder
AWS_S3_BUCKET=procore-bucket            # If using S3
AWS_S3_REGION=us-east-1                # If using S3
AWS_ACCESS_KEY_ID=xxx                   # If using S3
AWS_SECRET_ACCESS_KEY=xxx               # If using S3

# Database
DATABASE_URL=sqlite:///./procore_sync.db
# Or PostgreSQL: postgresql://user:pass@localhost/procore_sync

# Sync Tuning
SYNC_BATCH_SIZE=50                      # Items per page
SYNC_RETRY_ATTEMPTS=3                   # Retry failed requests
SYNC_RETRY_BACKOFF=2.0                  # Exponential backoff multiplier
SYNC_REQUEST_TIMEOUT=30                 # Request timeout (seconds)

# API
API_HOST=0.0.0.0
API_PORT=8000
API_WORKERS=4                           # For production
DEBUG=true                              # Set to false in production
LOG_LEVEL=INFO                          # or: DEBUG, WARNING, ERROR
```

## 🚀 Quick Start

### 1. Install

```bash
python -m venv venv
source venv/bin/activate    # or: venv\Scripts\activate on Windows
pip install -r requirements.txt
```

### 2. Configure

```bash
cp .env.example .env
# Edit .env with your Procore credentials
```

### 3. Run

```bash
python main.py
```

### 4. Authenticate

```bash
# Visit http://localhost:8000 or:
curl http://localhost:8000/api/auth/authorize
# Open the authorization URL in browser
```

### 5. Sync

```bash
curl -X POST http://localhost:8000/api/sync/procore \
  -H "Content-Type: application/json" \
  -d '{"project_id": 123456}'
```

## 🧪 Testing

### Unit Test Example

```python
import pytest
from app.core.api_client import ProcoreClient
from unittest.mock import AsyncMock

@pytest.mark.asyncio
async def test_api_client_pagination():
    client = ProcoreClient()
    
    # Mock Procore response
    items = [{'id': i} for i in range(50)]
    
    # Test pagination
    all_items = []
    async for item in client.get_paginated("/projects/123/drawings", page_size=10):
        all_items.append(item)
    
    assert len(all_items) == 50
```

### Integration Test Example

```python
@pytest.mark.asyncio
async def test_full_sync(db_session):
    from app.sync import DrawingsSync
    
    sync = DrawingsSync(project_id=123, db=db_session)
    result = await sync.sync(force=False)
    
    assert result['success'] is True
    assert result['items_processed'] > 0
```

## 📈 Performance Tuning

### For Large Projects (1000+ items)

```env
SYNC_BATCH_SIZE=100                # Increase page size
API_WORKERS=8                      # More concurrent workers
SYNC_RETRY_BACKOFF=3.0             # Longer backoff
```

### For Slow Networks

```env
SYNC_REQUEST_TIMEOUT=120           # Longer timeout
SYNC_RETRY_ATTEMPTS=5              # More retries
SYNC_RETRY_BACKOFF=4.0             # Longer backoff
```

### For High-Frequency Sync

```env
DATABASE_URL=postgresql://...      # Switch to PostgreSQL
API_WORKERS=16                     # More workers
STORAGE_BACKEND=s3                 # Use S3 for scalability
```

## 🔍 Monitoring & Logging

### Structured Logging

All logs are JSON for easy parsing:

```json
{
  "event": "API GET /rest/v1.0/projects/123/drawings",
  "params": null,
  "timestamp": "2024-01-15T10:30:00.123456Z",
  "logger": "app.core.api_client"
}
```

### View Logs

```bash
# Follow logs (requires tail)
tail -f app.log | jq .

# Filter by level
grep ERROR app.log
grep "drawings" app.log
```

### Health Monitoring

```bash
# Check service health
curl http://localhost:8000/api/health

# Check recent sync status
curl "http://localhost:8000/api/sync/status?project_id=123456"
```

## 🐛 Troubleshooting

### "No valid access token and no refresh token"

**Cause**: Authentication not completed

**Solution**:
```bash
curl http://localhost:8000/api/auth/authorize
# Visit URL, approve access
```

### "Rate limit exceeded"

**Cause**: Making too many requests too fast

**Solution**:
```env
SYNC_BATCH_SIZE=30
SYNC_RETRY_BACKOFF=5.0
```

### "Connection timeout"

**Cause**: Network issues or Procore server slow

**Solution**:
```env
SYNC_REQUEST_TIMEOUT=120
SYNC_RETRY_ATTEMPTS=5
```

### "Database locked" (SQLite only)

**Cause**: Multiple processes accessing SQLite simultaneously

**Solution**: Switch to PostgreSQL or increase timeout:
```python
engine = create_engine(
    settings.database_url,
    connect_args={"timeout": 30}
)
```

## 📦 Deployment

### Docker

```dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
ENV PYTHONUNBUFFERED=1
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

```bash
docker build -t procore-sync .
docker run -p 8000:8000 --env-file .env procore-sync
```

### Heroku

```bash
heroku create procore-sync-myapp
heroku config:set PROCORE_CLIENT_ID=xxx
git push heroku main
```

### AWS EC2

```bash
# Install
sudo apt update && sudo apt install python3-pip
git clone <repo>
cd procore-sync
pip3 install -r requirements.txt

# Configure
cp .env.example .env
# Edit .env with credentials

# Run with systemd
sudo systemctl start procore-sync
```

## 🔗 Integration Points

### With CRM System

```python
# In your CRM backend:
from app.core.api_client import get_client

async def get_drawing_from_sync(drawing_id: int):
    db = get_session()
    drawing = db.query(Drawing).filter_by(
        procore_drawing_id=drawing_id
    ).first()
    
    if drawing:
        return {
            'id': drawing.procore_drawing_id,
            'number': drawing.number,
            'local_path': drawing.local_path,
            'checksum': drawing.checksum,
        }
```

### With Document Management

```python
# Upload synced files to your DMS:
import boto3

async def upload_to_dms(local_path: str, dms_path: str):
    s3 = boto3.client('s3')
    s3.upload_file(local_path, 'dms-bucket', dms_path)
```

### With Notifications

```python
# Send alerts on sync completion:
from app.api.routes import sync_jobs

async def send_sync_notification(sync_id: str):
    job = sync_jobs[sync_id]
    results = job['results']
    
    email_body = f"""
    Sync Complete
    Project: {job['project_id']}
    Status: {job['status']}
    
    Results:
    {json.dumps(results, indent=2)}
    """
    send_email(email_body)
```

## 📚 Further Reading

- [Procore API Documentation](https://developers.procore.com/reference/rest)
- [FastAPI Documentation](https://fastapi.tiangolo.com/)
- [SQLAlchemy ORM Tutorial](https://docs.sqlalchemy.org/en/20/orm/)
- [OAuth 2.0 Flow](https://tools.ietf.org/html/rfc6749)

## 📝 License

Provided for your CRM project.

## ✨ Next Steps

1. **Test the API**: Run `python quick_start.py`
2. **Review the code**: Read through module comments
3. **Customize**: Adapt storage backend, add webhooks, extend models
4. **Deploy**: Use Docker or cloud platform
5. **Monitor**: Set up logging aggregation and alerting
