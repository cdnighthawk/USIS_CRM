# Setup Checklist - Multi-Platform Construction Sync

> Finalized for Phase 2 completion. For release runbook, see [PHASE2_COMPLETE.md](PHASE2_COMPLETE.md).

## Pre-Installation

- [ ] Python 3.8+ installed (`python --version`)
- [ ] pip installed
- [ ] Git installed (if cloning repo)
- [ ] PostgreSQL installed (for production) OR using SQLite
- [ ] Procore, Autodesk, and/or HammerTech API access
- [ ] 4+ GB disk space for downloaded files
- [ ] Internet connectivity for API calls

## Installation Steps

### Step 1: Clone/Create Project

```bash
# Option A: Clone repository
git clone <repo-url> construction-sync
cd construction-sync

# Option B: Or create from files
mkdir construction-sync
cd construction-sync
# Copy all files from source
```

- [ ] Project directory created

### Step 2: Create Virtual Environment

```bash
python -m venv venv
```

**Windows:**
```bash
venv\Scripts\activate
```

**macOS/Linux:**
```bash
source venv/bin/activate
```

- [ ] Virtual environment created and activated
- [ ] Prompt shows `(venv)` prefix

### Step 3: Install Dependencies

```bash
pip install -r requirements.txt
```

Should see:
```
Successfully installed fastapi-0.104.1 uvicorn-0.24.0 sqlalchemy-2.0.23 ...
```

- [ ] All dependencies installed
- [ ] No errors during installation

### Step 4: Generate Encryption Keys

```bash
# Generate ENCRYPTION_KEY
python -c "from cryptography.fernet import Fernet; print('ENCRYPTION_KEY=' + Fernet.generate_key().decode())"

# Generate SECRET_KEY (at least 32 chars, can use any random string)
python -c "import secrets; print('SECRET_KEY=' + secrets.token_urlsafe(32))"
```

Save these values - you'll need them for `.env`.

- [ ] ENCRYPTION_KEY generated
- [ ] SECRET_KEY generated

### Step 5: Create .env File

```bash
cp .env.example .env
```

Edit `.env` with your values:

```env
# Encryption (REQUIRED)
ENCRYPTION_KEY=<paste-from-step-4>
SECRET_KEY=<paste-from-step-4>

# Database (optional, default is SQLite)
DATABASE_URL=sqlite:///./construction_sync.db
# OR for PostgreSQL:
# DATABASE_URL=postgresql://user:password@localhost:5432/construction_sync

# Procore (if using Procore)
PROCORE_CLIENT_ID=your_procore_client_id
PROCORE_CLIENT_SECRET=your_procore_client_secret

# Autodesk ACC (if using ACC)
AUTODESK_CLIENT_ID=your_autodesk_client_id
AUTODESK_CLIENT_SECRET=your_autodesk_client_secret

# HammerTech (if using HammerTech)
HAMMERTECH_API_KEY=your_api_key

# Storage (Windows local-only)
DATA_ROOT=D:\Website files
STORAGE_BACKEND=local
STORAGE_S3_ENABLED=False

# Scheduler
ENABLE_BACKGROUND_SCHEDULER=true
SYNC_INTERVAL_MINUTES=60
MAX_CONCURRENT_SYNCS=3
```

- [ ] `.env` file created
- [ ] All required fields filled
- [ ] File not committed to git

### Step 6: Initialize Database

```bash
python -c "from app.db.session import init_db; init_db(); print('✓ Database initialized')"
```

Should see:
```
✓ Database initialized
```

Database files created:
- SQLite: `construction_sync.db`
- PostgreSQL: Tables created in specified database

- [ ] Database initialized successfully
- [ ] Database file/tables visible

### Step 7: Test Database Connection

```bash
python << 'EOF'
from app.db.session import SessionLocal
from app.db.models import Project

db = SessionLocal()
count = db.query(Project).count()
db.close()
print(f'✓ Database connection OK - {count} projects')
EOF
```

Should see:
```
✓ Database connection OK - 0 projects
```

- [ ] Database connection successful

### Step 8: Start API Server

```bash
python main.py
```

Should see:
```
INFO:     Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)
INFO:     Application startup complete
```

- [ ] Server started
- [ ] No errors in startup

### Step 9: Test API

In another terminal (keep first running):

```bash
# Health check
curl http://localhost:8000/api/health

# Should return:
# {"status":"healthy","timestamp":"2024-01-15T10:30:00Z","database":"connected","available_platforms":["procore","acc","hammertech"]}
```

- [ ] API responding
- [ ] Health check shows "healthy"

### Step 10: Access Swagger UI

Open browser to:
```
http://localhost:8000/docs
```

You should see interactive API documentation with all endpoints.

- [ ] Swagger UI loads
- [ ] Can see all endpoints listed

## Configuration

### Procore Setup

1. Get credentials from https://www.procore.com/developer
   - App ID = `PROCORE_CLIENT_ID`
   - App Secret = `PROCORE_CLIENT_SECRET`

2. Set redirect URI in Procore app settings:
   ```
   http://localhost:8000/api/auth/procore/callback
   ```

3. Get company ID from Procore (admin area)

4. Update `.env`:
   ```env
   PROCORE_CLIENT_ID=your_id
   PROCORE_CLIENT_SECRET=your_secret
   ```

- [ ] Procore credentials obtained
- [ ] Redirect URI configured
- [ ] `.env` updated

### Autodesk ACC Setup

1. Get credentials from https://forge.autodesk.com
   - App ID = `AUTODESK_CLIENT_ID`
   - App Secret = `AUTODESK_CLIENT_SECRET`

2. Set redirect URI:
   ```
   http://localhost:8000/api/auth/acc/callback
   ```

3. Create a hub/project in ACC to get hub ID

4. Update `.env`:
   ```env
   AUTODESK_CLIENT_ID=your_id
   AUTODESK_CLIENT_SECRET=your_secret
   ```

- [ ] Autodesk credentials obtained
- [ ] Redirect URI configured
- [ ] Hub ID available
- [ ] `.env` updated

### HammerTech Setup

1. Contact HammerTech customer success for API key
   - API Key = `HAMMERTECH_API_KEY`

2. Get account ID from HammerTech

3. Update `.env`:
   ```env
   HAMMERTECH_API_KEY=your_key
   HAMMERTECH_ACCOUNT_ID=your_account
   ```

- [ ] HammerTech API key obtained
- [ ] Account ID available

---

## Final Windows Production Checks

- [ ] `D:\Website files` exists and is writable by service account
- [ ] Long paths enabled (`LongPathsEnabled=1`)
- [ ] `.env` contains scheduler variables (`ENABLE_BACKGROUND_SCHEDULER`, `SYNC_INTERVAL_MINUTES`, `MAX_CONCURRENT_SYNCS`)
- [ ] Startup confirms scheduler workers are active
- [ ] `GET /api/health/sync-workers` returns `scheduler_running=true`
- [ ] `disk_warning=false` under normal load

## Backup Recommendations

- [ ] Daily backup of `D:\Website files` (robocopy or Veeam)
- [ ] Daily DB backup and weekly restore drill
- [ ] Backup logs retained and reviewed
- [ ] `.env` updated

## First Run

### Create First Project

```bash
curl -X POST http://localhost:8000/api/projects \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test Project",
    "platform": "procore",
    "external_project_id": "123456",
    "company_id": "654321",
    "client_id": "your_procore_client_id",
    "client_secret": "your_procore_client_secret",
    "enabled_tools": ["drawings"]
  }' | jq .
```

Response should include `id` field.

- [ ] Project created successfully
- [ ] Received project ID

### Trigger First Sync

```bash
# Replace with actual project ID from above
PROJECT_ID="<project-id-from-above>"

curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d "{
    \"project_id\": \"$PROJECT_ID\",
    \"tools\": [\"drawings\"],
    \"force\": false
  }" | jq .
```

Response should show sync_id and status: "pending"

- [ ] Sync triggered
- [ ] Received sync_id

### Monitor Sync Progress

```bash
# Replace with sync_id from above
SYNC_ID="<sync-id>"

# Check status (may take several minutes for first sync)
curl http://localhost:8000/api/sync/$SYNC_ID | jq '.status'

# Keep checking until status is "success", "failed", or "partial"
```

- [ ] Sync completed
- [ ] Check `D:\Website files\projects` for downloaded files

## Production Deployment

### Pre-Production Checklist

- [ ] Use PostgreSQL instead of SQLite
- [ ] Generate new encryption keys (don't reuse dev keys)
- [ ] Configure HTTPS with valid certificate
- [ ] Set DEBUG=False in `.env`
- [ ] Restrict CORS origins in code
- [ ] Set up log aggregation (Sentry, Datadog, etc.)
- [ ] Validate local storage path and permissions on `D:\Website files`
- [ ] Set up automated backups for database
- [ ] Set up automated backups for `D:\Website files`
- [ ] Test with actual production credentials (in sandbox first)
- [ ] Create non-admin user for API access
- [ ] Set up monitoring and alerting
- [ ] Configure rate limiting and authentication
- [ ] Test failover and recovery procedures

### Service Deployment (Windows)

```powershell
# Recommended: run under Windows service wrapper (e.g., NSSM)
# Program: D:\path\to\.venv\Scripts\python.exe
# Args: main.py
# Startup folder: D:\CRM-New\construction-sync
```

- [ ] Service starts on boot
- [ ] Health endpoint responds after reboot

### API Runtime Validation

- [ ] `GET /api/health` is healthy
- [ ] `GET /api/health/sync-workers` shows scheduler running
- [ ] `GET /api/sync/jobs?limit=50` returns job history

## Troubleshooting

### Server won't start

1. Check port 8000 is available:
   ```bash
   lsof -i :8000  # macOS/Linux
   netstat -ano | findstr 8000  # Windows
   ```

2. Check `.env` is valid:
   ```bash
   python -c "from app.core.config import settings; print('OK')"
   ```

3. Check database connection:
   ```bash
   sqlite3 construction_sync.db ".tables"
   ```

### API returns 401/403

1. Check encryption key is set:
   ```bash
   python -c "from app.core.config import settings; print(len(settings.encryption_key))"
   ```

2. Check database has projects:
   ```bash
   python -c "from app.db.session import SessionLocal; from app.db.models import Project; db = SessionLocal(); print(db.query(Project).count())"
   ```

### Sync fails immediately

1. Check credentials in `.env` are correct
2. Test platform authentication:
   ```bash
   python test_procore_auth.py  # Or similar for your platform
   ```

3. Check network connectivity:
   ```bash
   curl https://api.procore.com/health
   ```

4. Check logs:
   ```bash
   tail -f construction_sync.log | jq 'select(.level == "error")'
   ```

### Files not downloading

1. Check storage path exists and is writable:
   ```powershell
   Get-ChildItem "D:\Website files\projects" -Force
   ```

2. Check file URLs are accessible:
   ```bash
   curl -I "https://file.url/from/platform"
   ```

## Verification Checklist

After completing all setup:

- [ ] Server starts without errors
- [ ] Health check returns "healthy"
- [ ] Can create projects via API
- [ ] Can trigger syncs
- [ ] Syncs complete (even if they fail due to credentials)
- [ ] Downloaded files appear in `D:\Website files\projects` (with actual credentials)
- [ ] Database persists data across restarts
- [ ] Logs are being written
- [ ] API docs accessible at `/docs`

## Next Steps

1. Read `README.md` for complete documentation
2. Check `ARCHITECTURE.md` for design details
3. Review `QUICK_REFERENCE.md` for common tasks
4. Run `examples.sh` to see all API endpoints in action
5. Set up monitoring and alerting for production
6. Configure automated scheduled syncs (using APScheduler or cron)

## Support

- Check `README.md` FAQ section
- Review log files for error messages
- Test with sandbox/demo projects first
- Verify API credentials are correct
- Contact platform support if API-related issues

---

**Last Updated:** January 2024  
**Version:** 1.0.0
