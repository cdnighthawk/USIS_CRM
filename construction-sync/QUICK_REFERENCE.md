# Quick Reference Guide

## Installation

```bash
# Setup
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env

# Edit .env with your credentials
# Then run:
python -c "from app.db.session import init_db; init_db()"

# Start
python main.py
```

## API Endpoints

### Projects

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/projects` | Create project |
| GET | `/api/projects` | List projects |
| GET | `/api/projects/{id}` | Get project |
| PUT | `/api/projects/{id}` | Update project |
| DELETE | `/api/projects/{id}` | Delete project |

### Sync

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/sync` | Trigger sync (background) |
| GET | `/api/sync/{sync_id}` | Get sync status |
| GET | `/api/projects/{id}/sync-status` | Project sync history |

### System

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/info` | API info |
| GET | `/docs` | Swagger UI |

## Common Tasks

### Create Project (Procore)

```bash
PROJECT_ID=$(uuidgen)

curl -X POST http://localhost:8000/api/projects \
  -H "Content-Type: application/json" \
  -d "{
    \"id\": \"$PROJECT_ID\",
    \"name\": \"Downtown Tower\",
    \"platform\": \"procore\",
    \"external_project_id\": \"12345\",
    \"company_id\": \"98765\",
    \"client_id\": \"your_procore_client_id\",
    \"client_secret\": \"your_procore_client_secret\",
    \"enabled_tools\": [\"drawings\", \"rfis\", \"submittals\"]
  }"
```

### Create Project (Autodesk ACC)

```bash
curl -X POST http://localhost:8000/api/projects \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Modern Residential",
    "platform": "acc",
    "external_project_id": "urn:adsk:acc:hub:id",
    "account_id": "acc_account_id",
    "hub_id": "acc_hub_id",
    "client_id": "autodesk_client_id",
    "client_secret": "autodesk_client_secret",
    "enabled_tools": ["drawings", "rfis"]
  }'
```

### Create Project (HammerTech)

```bash
curl -X POST http://localhost:8000/api/projects \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Safety First Project",
    "platform": "hammertech",
    "external_project_id": "project-uuid",
    "account_id": "account-uuid",
    "api_key": "your_hammertech_api_key",
    "enabled_tools": ["safety", "meetings"]
  }'
```

### Trigger Sync

```bash
SYNC_ID=$(curl -s -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "project-uuid",
    "tools": ["drawings", "rfis"],
    "force": false
  }' | jq -r '.sync_id')

echo "Sync ID: $SYNC_ID"
```

### Check Sync Status

```bash
# Poll until complete
while true; do
  STATUS=$(curl -s http://localhost:8000/api/sync/$SYNC_ID | jq '.status')
  echo "Status: $STATUS"
  
  if [ "$STATUS" = '"success"' ] || [ "$STATUS" = '"failed"' ]; then
    break
  fi
  
  sleep 5
done

# Get full details
curl http://localhost:8000/api/sync/$SYNC_ID | jq .
```

### View Project History

```bash
curl "http://localhost:8000/api/projects/PROJECT_UUID/sync-status?limit=20" | jq .
```

### List All Projects

```bash
curl http://localhost:8000/api/projects | jq .

# Filter by platform
curl "http://localhost:8000/api/projects?platform=procore" | jq .

# Disabled projects
curl "http://localhost:8000/api/projects?enabled_only=false" | jq .
```

### Update Project Tools

```bash
curl -X PUT http://localhost:8000/api/projects/PROJECT_UUID \
  -H "Content-Type: application/json" \
  -d '{"enabled_tools": ["drawings", "rfis", "submittals", "safety"]}'
```

### Disable Project

```bash
curl -X PUT http://localhost:8000/api/projects/PROJECT_UUID \
  -H "Content-Type: application/json" \
  -d '{"enabled": false}'
```

### Delete Project

```bash
curl -X DELETE http://localhost:8000/api/projects/PROJECT_UUID
```

## Environment Variables

### Required

```env
ENCRYPTION_KEY=your-base64-encoded-32-byte-key
SECRET_KEY=your-secret-key-32-chars-minimum
```

### Procore (optional, for Procore projects)

```env
PROCORE_CLIENT_ID=your_client_id
PROCORE_CLIENT_SECRET=your_client_secret
PROCORE_REDIRECT_URI=http://localhost:8000/api/auth/procore/callback
```

### Autodesk ACC (optional, for ACC projects)

```env
AUTODESK_CLIENT_ID=your_client_id
AUTODESK_CLIENT_SECRET=your_client_secret
AUTODESK_REDIRECT_URI=http://localhost:8000/api/auth/acc/callback
```

### HammerTech (optional, for HammerTech projects)

```env
HAMMERTECH_API_KEY=your_api_key
HAMMERTECH_ACCOUNT_ID=your_account_id
```

### Optional

```env
DATABASE_URL=postgresql://user:pass@host/db  # PostgreSQL (or sqlite)
STORAGE_BACKEND=s3                           # s3 or local
STORAGE_LOCAL_PATH=./downloads
SYNC_PAGE_SIZE=100
SYNC_RETRY_ATTEMPTS=3
LOG_LEVEL=INFO
```

## Database Commands

### Connect to SQLite

```bash
sqlite3 construction_sync.db

# View tables
.tables

# Check projects
SELECT id, name, platform, last_sync_at FROM projects;

# View recent syncs
SELECT id, project_id, status, items_synced FROM sync_history ORDER BY started_at DESC LIMIT 10;

# Exit
.exit
```

### Connect to PostgreSQL

```bash
psql postgresql://user:password@localhost:5432/construction_sync

-- List tables
\dt

-- View projects
SELECT id, name, platform, last_sync_at FROM projects;

-- View recent syncs
SELECT id, project_id, status, items_synced FROM sync_history ORDER BY started_at DESC LIMIT 10;

-- Exit
\q
```

## Troubleshooting

### Generate Encryption Key

```bash
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

### Test Procore Credentials

```bash
python << 'EOF'
import asyncio
from app.services.auth.procore import ProcoreAuthManager

async def test():
    auth = ProcoreAuthManager()
    try:
        token = await auth.get_client_credentials_token(company_id="12345")
        print("✓ Procore auth successful")
    except Exception as e:
        print(f"✗ Procore auth failed: {e}")

asyncio.run(test())
EOF
```

### Test Autodesk Credentials

```bash
python << 'EOF'
import asyncio
from app.services.auth.acc import AccAuthManager

async def test():
    auth = AccAuthManager()
    try:
        token = await auth.get_two_legged_token()
        print("✓ Autodesk auth successful")
    except Exception as e:
        print(f"✗ Autodesk auth failed: {e}")

asyncio.run(test())
EOF
```

### Check Database

```bash
python -c "
from app.db.session import SessionLocal
db = SessionLocal()
count = db.query(__import__('app.db.models', fromlist=['Project']).Project).count()
print(f'Projects in database: {count}')
db.close()
"
```

### Enable Debug Logging

```bash
# In .env
LOG_LEVEL=DEBUG

# Or via environment
LOG_LEVEL=DEBUG python main.py
```

### View Logs (If JSON Formatted)

```bash
tail -f construction_sync.log | jq .

# Filter by level
tail -f construction_sync.log | jq 'select(.level == "error")'

# Filter by project
tail -f construction_sync.log | jq 'select(.project_id == "PROJECT_UUID")'
```

## Performance Tips

1. **Incremental Sync:** First sync is slowest. Subsequent syncs fetch only changes.

2. **Rate Limiting:** Procore allows ~100 req/min. Service respects this automatically.

3. **Concurrent Syncs:** Default max 5 projects at once. Increase if load testing:
   ```env
   SYNC_MAX_CONCURRENT_PROJECTS=10
   ```

4. **Page Size:** For large projects, adjust:
   ```env
   SYNC_PAGE_SIZE=200  # Default is 100
   ```

5. **Storage:** Use S3 for multi-instance deployments. LocalStorage fine for single instance.

6. **Database:** PostgreSQL recommended for production. SQLite fine for development.

## File Locations

```
construction-sync/
├── app/
│   ├── api/          # REST routes
│   ├── core/         # Config, logging, HTTP client
│   ├── db/           # SQLAlchemy models
│   ├── services/     # Business logic
│   │   ├── auth/     # OAuth & token managers
│   │   └── platforms/# Platform-specific sync
│   ├── storage/      # File storage backends
│   └── jobs/         # Scheduled jobs
├── downloads/        # Downloaded files (default storage)
├── logs/             # Log files
├── main.py           # FastAPI app entry
├── requirements.txt
├── .env              # Configuration (create from .env.example)
└── README.md
```

## Docker Deployment

```dockerfile
FROM python:3.11-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

CMD ["python", "main.py"]
```

```bash
docker build -t construction-sync .
docker run -p 8000:8000 --env-file .env construction-sync
```

## Useful Utilities

### UUID Generator

```bash
python -c "import uuid; print(uuid.uuid4())"
```

### Base64 Encode String

```bash
echo -n "your_string" | base64
```

### Parse JSON Response

```bash
curl http://localhost:8000/api/health | jq '.database'
```

### Pretty Print JSON

```bash
curl http://localhost:8000/api/projects | jq '.[0]'
```

---

**Version:** 1.0.0
