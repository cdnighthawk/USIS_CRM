# Procore Sync API - Production-Ready Backend Service

A complete, production-grade Python/FastAPI service for automatically syncing and downloading Procore project data including drawings, specifications, RFIs, and submittals.

## Features

✅ **OAuth 2.0 Authentication**
- Authorization Code Grant flow for user approval
- Client Credentials flow for service-to-service auth
- Automatic token refresh with secure storage
- Session persistence across restarts

✅ **Incremental Sync**
- Track last sync time per project and tool
- Only download updated items since last sync
- Checksum-based change detection
- Avoid re-downloading unchanged files

✅ **Multi-Tool Support**
- **Drawings**: Latest revisions as PDFs
- **Specifications**: Divisions/sections with PDF downloads
- **RFIs**: Summary PDFs + attachments
- **Submittals**: Attachments with markup support

✅ **File Management**
- Organized storage with clear naming conventions
- Local filesystem or AWS S3 backend
- Metadata tracking (JSON sidecars)
- Configurable download locations

✅ **API Endpoints**
- `POST /api/sync/procore` - Trigger sync (background task)
- `GET /api/sync/status` - View sync history and statistics
- `GET /api/sync/jobs/{sync_id}` - Track sync progress
- `GET /api/auth/authorize` - OAuth flow initiation
- `POST /api/auth/callback` - OAuth callback handler

✅ **Production Features**
- Pagination handling for all endpoints
- Rate limiting awareness with exponential backoff
- Structured JSON logging
- Comprehensive error handling
- Database persistence with SQLAlchemy
- Async/await throughout for performance

## Project Structure

```
procore-sync/
├── app/
│   ├── core/                    # Core modules
│   │   ├── config.py           # Settings from .env
│   │   ├── logging_config.py   # Structured logging
│   │   ├── auth.py             # OAuth 2.0 token management
│   │   └── api_client.py       # Procore API wrapper
│   ├── db/
│   │   ├── models.py           # SQLAlchemy models
│   │   ├── session.py          # Database session
│   │   └── __init__.py
│   ├── sync/
│   │   ├── drawings.py         # Drawings sync
│   │   ├── specifications.py   # Specs sync
│   │   ├── rfis.py             # RFIs sync
│   │   ├── submittals.py       # Submittals sync
│   │   └── __init__.py
│   ├── storage/
│   │   ├── manager.py          # File storage abstraction
│   │   └── __init__.py
│   ├── api/
│   │   ├── routes.py           # FastAPI endpoints
│   │   ├── schemas.py          # Pydantic models
│   │   └── __init__.py
│   └── __init__.py
├── downloads/                   # Default storage location
├── main.py                     # FastAPI app entry point
├── requirements.txt            # Python dependencies
├── .env.example               # Environment template
└── README.md                  # This file
```

## Installation

### Prerequisites
- Python 3.10+
- pip or poetry
- Procore account with API access

### 1. Clone/Setup Repository

```bash
cd procore-sync
python -m venv venv

# On Windows:
venv\Scripts\activate

# On macOS/Linux:
source venv/bin/activate
```

### 2. Install Dependencies

```bash
pip install -r requirements.txt
```

### 3. Configure Environment

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Edit `.env` with your Procore credentials:

```env
# Procore OAuth Settings
PROCORE_CLIENT_ID=your_client_id_from_procore
PROCORE_CLIENT_SECRET=your_secret_from_procore
PROCORE_COMPANY_ID=123456  # Your Procore company ID
PROCORE_BASE_URL=https://api.procore.com

# Storage
STORAGE_BACKEND=local
STORAGE_PATH=./downloads

# Database
DATABASE_URL=sqlite:///./procore_sync.db

# API
API_HOST=0.0.0.0
API_PORT=8000
DEBUG=true
LOG_LEVEL=INFO
```

### 4. Setup Procore OAuth

1. Log into [Procore Developer Console](https://developers.procore.com)
2. Create a new app with OAuth 2.0
3. Set Redirect URI to: `http://localhost:8000/api/auth/callback`
4. Copy Client ID and Secret into `.env`

## Getting Started

### Start the Server

```bash
python main.py
```

Or with Uvicorn directly:

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### Authenticate with Procore

```bash
# Get authorization URL
curl http://localhost:8000/api/auth/authorize

# Output:
{
  "authorization_url": "https://api.procore.com/oauth/authorize?response_type=code&client_id=...",
  "instructions": "Visit this URL to authorize Procore access"
}

# Visit the URL in browser, approve, and you'll be redirected back
# Tokens are automatically saved
```

### Check API Health

```bash
curl http://localhost:8000/api/health
```

### Trigger a Sync

```bash
curl -X POST http://localhost:8000/api/sync/procore \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": 123456,
    "tools": ["drawings", "specifications", "rfis", "submittals"],
    "force": false
  }'

# Response:
{
  "success": true,
  "sync_id": "abc-def-ghi",
  "project_id": 123456,
  "tools": ["drawings", "specifications", "rfis", "submittals"],
  "started_at": "2024-01-15T10:30:00",
  "status": "pending"
}
```

### Check Sync Status

```bash
# Check overall project sync history
curl "http://localhost:8000/api/sync/status?project_id=123456"

# Response:
{
  "project_id": 123456,
  "last_full_sync": "2024-01-15T10:30:00",
  "syncs": [
    {
      "tool": "drawings",
      "last_sync": "2024-01-15T10:35:00",
      "items_found": 45,
      "items_processed": 45,
      "items_failed": 0,
      "status": "success"
    },
    ...
  ]
}

# Check specific sync job
curl http://localhost:8000/api/sync/jobs/abc-def-ghi
```

## Detailed API Reference

### POST /api/sync/procore

Trigger a background sync of Procore tools.

**Request:**
```json
{
  "project_id": 123456,
  "tools": ["drawings", "specifications", "rfis", "submittals"],
  "since": "2024-01-01T00:00:00Z",
  "force": false
}
```

**Parameters:**
- `project_id` (required): Procore project ID
- `tools` (optional): Array of tools to sync. Default: all tools
  - `drawings` - Download latest drawing revisions
  - `specifications` - Download spec sections/divisions
  - `rfis` - Download RFI summaries and attachments
  - `submittals` - Download submittal attachments with markup
- `since` (optional): ISO timestamp to only sync items updated after this time
- `force` (optional): Boolean to force re-download (default: false)

**Response:**
```json
{
  "success": true,
  "sync_id": "uuid",
  "project_id": 123456,
  "tools": ["drawings", "specifications", "rfis", "submittals"],
  "started_at": "2024-01-15T10:30:00",
  "status": "pending"
}
```

### GET /api/sync/status

Get sync history and current status for a project.

**Query Parameters:**
- `project_id` (required): Procore project ID

**Response:**
```json
{
  "project_id": 123456,
  "last_full_sync": "2024-01-15T10:30:00",
  "syncs": [
    {
      "tool": "drawings",
      "last_sync": "2024-01-15T10:35:00",
      "items_found": 45,
      "items_processed": 45,
      "items_failed": 0,
      "status": "success"
    }
  ]
}
```

### GET /api/sync/jobs/{sync_id}

Get status of a specific sync job.

**Path Parameters:**
- `sync_id`: Sync job UUID from POST /api/sync/procore

**Response:**
```json
{
  "success": true,
  "sync_id": "abc-def",
  "project_id": 123456,
  "tools": ["drawings"],
  "started_at": "2024-01-15T10:30:00",
  "status": "completed",
  "results": {
    "drawings": {
      "success": true,
      "items_found": 45,
      "items_processed": 45,
      "items_failed": 0
    }
  }
}
```

### GET /api/auth/authorize

Get OAuth authorization URL.

**Response:**
```json
{
  "authorization_url": "https://api.procore.com/oauth/authorize?...",
  "instructions": "Visit this URL to authorize Procore access"
}
```

### POST /api/auth/callback

Handle OAuth callback (called automatically after user approval).

**Request:**
```json
{
  "code": "authorization_code_from_procore",
  "state": "optional_state_param"
}
```

### POST /api/auth/client-credentials

Get access token using Client Credentials grant (service-to-service).

**Response:**
```json
{
  "success": true,
  "access_token": "token",
  "expires_in": 3600,
  "token_type": "Bearer"
}
```

## File Storage

Downloaded files are organized by tool type with clear naming:

```
downloads/
├── drawings/
│   ├── DRAWING_001_Rev1.pdf
│   ├── DRAWING_001_Rev1.pdf.json    # Metadata
│   └── DRAWING_002_Rev2_SetA.pdf
├── specifications/
│   ├── 01_General/
│   │   ├── 01010_General Requirements.pdf
│   │   └── 01010_General Requirements.pdf.json
│   └── 02_Site_Work/
├── rfis/
│   ├── 0001_Access_Modifications/
│   │   ├── RFI_0001_Summary.pdf
│   │   ├── attachment_1.pdf
│   │   └── attachment_2.png
│   └── 0002_Window_Changes/
└── submittals/
    ├── 0001_Structural_Steel/
    │   ├── submittal_1.pdf
    │   ├── submittal_1.pdf.marked    # Marked-up version
    │   └── submittal_2.pdf
    └── 0002_HVAC/
```

## Database Schema

SQLite database tracks:
- **ProcoreProjects**: Indexed project records
- **SyncHistory**: Per-tool sync attempts and status
- **Drawings**: Drawing revisions with checksums
- **Specifications**: Spec sections organized by division
- **RFIs**: RFI records with attachments
- **Submittals**: Submittal records with attachments and markups
- **SyncTrackingMetadata**: Last sync timestamp per project/tool

All records include:
- Procore IDs and URLs
- Local file paths
- SHA-256 checksums
- Download timestamps
- Status tracking

## Authentication Details

### Authorization Code Grant (User Approval)

For interactive applications:

```python
from app.core.auth import token_manager

# 1. Get authorization URL
auth_url = token_manager.get_authorization_url()
# User visits URL and approves

# 2. Exchange code for tokens
tokens = await token_manager.exchange_code_for_token(code)
# Tokens automatically saved and refreshed
```

### Client Credentials (Service-to-Service)

For background services:

```python
from app.core.auth import token_manager

# Get access token without user interaction
tokens = await token_manager.get_client_credentials_token()
```

### Token Management

Tokens are automatically:
- Refreshed before expiration (5-minute buffer)
- Cached in `.procore_tokens.json` for persistence
- Sent with all Procore API requests
- Validated before each request

## Configuration Options

See `.env.example` for all options:

```env
# Procore OAuth
PROCORE_CLIENT_ID=xxx
PROCORE_CLIENT_SECRET=xxx
PROCORE_COMPANY_ID=123456
PROCORE_REDIRECT_URI=http://localhost:8000/api/auth/callback

# Storage Backend (local, s3, azure)
STORAGE_BACKEND=local
STORAGE_PATH=./downloads

# AWS S3 (if using S3)
AWS_S3_BUCKET=my-bucket
AWS_S3_REGION=us-east-1
AWS_ACCESS_KEY_ID=xxx
AWS_SECRET_ACCESS_KEY=xxx

# Database
DATABASE_URL=sqlite:///./procore_sync.db
# Or PostgreSQL: postgresql://user:pass@localhost/procore_sync

# Sync Settings
SYNC_BATCH_SIZE=50              # Items per page
SYNC_RETRY_ATTEMPTS=3           # Retry failed requests
SYNC_RETRY_BACKOFF=2.0          # Exponential backoff factor
SYNC_REQUEST_TIMEOUT=30         # Request timeout (seconds)

# API
API_HOST=0.0.0.0
API_PORT=8000
API_WORKERS=4
DEBUG=true
LOG_LEVEL=INFO
```

## Performance Tuning

### For Large Projects

```env
SYNC_BATCH_SIZE=100             # Increase page size
SYNC_REQUEST_TIMEOUT=60         # Longer timeout for large files
API_WORKERS=8                   # More worker processes
```

### For Slow Networks

```env
SYNC_RETRY_ATTEMPTS=5           # More retries
SYNC_RETRY_BACKOFF=3.0          # Longer backoff
SYNC_REQUEST_TIMEOUT=120        # Longer timeout
```

## Error Handling

The service includes comprehensive error handling:

- **API Errors**: Automatic retry with exponential backoff
- **Network Errors**: Graceful timeout and retry
- **Authentication**: Token refresh on 401 responses
- **File Errors**: Logged but continue processing
- **Database**: Transaction rollback on errors

Check logs for detailed error information:

```bash
# View recent errors
tail -f logs/app.log | grep ERROR

# Filter by tool
tail -f logs/app.log | grep "rfis"
```

## Security Considerations

✅ **Token Security:**
- Tokens stored locally in JSON (use environment variables in production)
- Refresh token used to obtain new access tokens
- Automatic refresh before expiration

✅ **API Security:**
- HTTPS recommended for production (reverse proxy)
- CORS should be restricted to known origins
- API key authentication can be added easily

✅ **File Security:**
- Files saved with restricted permissions (local storage)
- S3 bucket policies enforce access controls
- Metadata includes download timestamps and checksums

## Troubleshooting

### Issue: "No valid access token"

**Solution**: Run OAuth flow again:
```bash
curl http://localhost:8000/api/auth/authorize
# Visit URL, approve, wait for redirect
```

### Issue: "Rate limit exceeded"

**Solution**: Reduce `SYNC_BATCH_SIZE` and increase `SYNC_RETRY_BACKOFF`:
```env
SYNC_BATCH_SIZE=30
SYNC_RETRY_BACKOFF=5.0
```

### Issue: "Large files timeout"

**Solution**: Increase timeout:
```env
SYNC_REQUEST_TIMEOUT=120
```

### Issue: "Database locked"

**Solution**: If using SQLite, increase timeout:
```python
# In app/db/session.py, update engine:
engine = create_engine(
    settings.database_url,
    connect_args={"timeout": 10},
)
```

## Production Deployment

### Using Gunicorn (Recommended)

```bash
pip install gunicorn

gunicorn -w 4 -k uvicorn.workers.UvicornWorker \
  -b 0.0.0.0:8000 \
  --access-logfile - \
  --error-logfile - \
  main:app
```

### Using Docker

```dockerfile
FROM python:3.11-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### Environment Variables

Set these in production:

```bash
export PROCORE_CLIENT_ID="prod_client_id"
export PROCORE_CLIENT_SECRET="prod_secret"
export PROCORE_COMPANY_ID="prod_company_id"
export DATABASE_URL="postgresql://user:pass@prod-db:5432/procore_sync"
export STORAGE_BACKEND="s3"
export AWS_S3_BUCKET="prod-procore-bucket"
export API_WORKERS=8
export DEBUG=false
export LOG_LEVEL=WARNING
```

### Database Migration

For PostgreSQL:

```bash
# Install alembic
pip install alembic

# Create migration
alembic revision --autogenerate -m "Initial schema"

# Apply migration
alembic upgrade head
```

## Testing

### Example: Sync a Project

```bash
#!/bin/bash

PROJECT_ID=12345

# Authenticate first
curl http://localhost:8000/api/auth/authorize

# Trigger sync
SYNC_ID=$(curl -s -X POST http://localhost:8000/api/sync/procore \
  -H "Content-Type: application/json" \
  -d "{\"project_id\": $PROJECT_ID}" | jq -r '.sync_id')

echo "Sync ID: $SYNC_ID"

# Monitor progress
while true; do
  STATUS=$(curl -s http://localhost:8000/api/sync/jobs/$SYNC_ID | jq -r '.status')
  echo "Status: $STATUS"
  
  if [ "$STATUS" = "completed" ] || [ "$STATUS" = "failed" ]; then
    break
  fi
  
  sleep 5
done

# View final results
curl -s http://localhost:8000/api/sync/jobs/$SYNC_ID | jq '.results'
```

## Support & Documentation

- **Procore API Docs**: https://developers.procore.com/reference/rest
- **FastAPI Docs**: http://localhost:8000/docs (interactive Swagger UI)
- **ReDoc**: http://localhost:8000/redoc

## License

Provided as-is for your CRM project.

## Changelog

### v1.0.0 (Initial Release)
- OAuth 2.0 authentication
- Drawings, Specifications, RFIs, Submittals sync
- Local and S3 storage backends
- Incremental sync with change detection
- REST API with background tasks
- Comprehensive logging and error handling
- Production-ready code structure
