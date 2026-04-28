# START HERE - Multi-Platform Construction Sync Service

> Phase 2 is fully complete (7/7). Primary summary: [PHASE2_COMPLETE.md](PHASE2_COMPLETE.md)

## 🎯 What This Is

A **production-ready Python backend** that automatically syncs and downloads construction documents from:
- **Procore** - Drawings, RFIs, submittals, specifications
- **Autodesk Construction Cloud (ACC)** - Documents, RFIs via OAuth2
- **HammerTech** - Safety data (observations, incidents, inspections)

## ⚡ 60-Second Quickstart

```powershell
# 1. Setup
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# 2. Configure
Copy-Item .env.example .env
# Edit .env with your API credentials

# 3. Initialize
python -c "from app.db.session import init_db; init_db()"

# 4. Run
python main.py

# 5. Use
# Browse to: http://localhost:8000/docs
# Or use curl/API client
```

Done! Server running at `http://localhost:8000`

Immediate checks:
- `http://localhost:8000/docs`
- `http://localhost:8000/api/health`
- `http://localhost:8000/api/health/sync-workers`

## 📚 Documentation Structure

| Document | Purpose |
|----------|---------|
| **README.md** | Complete guide - start here for detailed setup |
| **ARCHITECTURE.md** | Technical deep-dive - system design and patterns |
| **QUICK_REFERENCE.md** | Command cheat sheet - common tasks and examples |
| **SETUP_CHECKLIST.md** | Step-by-step setup - copy/paste friendly |
| **TESTING_GUIDE.md** | Automated + manual test validation |
| **DEPLOYMENT.md** | Production deployment recommendations |
| **PHASE2_COMPLETE.md** | Final implementation summary + runbook |
| **CONTRIBUTING.md** | Add a new platform extension guide |
| **examples.sh** | Working bash examples - all API endpoints |

## 🚀 Key Features

✅ **Multi-Platform Support** - Route projects to Procore, ACC, or HammerTech  
✅ **OAuth2 Authentication** - Secure token management with auto-refresh  
✅ **Incremental Sync** - Only fetch changed items (saves bandwidth)  
✅ **Change Detection** - SHA-256 checksums prevent re-downloads  
✅ **Background Jobs** - Non-blocking async syncs  
✅ **REST API** - Complete API with Swagger UI docs  
✅ **Windows Local Storage** - Enforced `D:\Website files` layout  
✅ **Error Resilient** - Automatic retries with exponential backoff  
✅ **Production Ready** - Type hints, logging, monitoring  

## 📋 Core Concepts

### Projects
Each project represents a construction project on a specific platform:
```json
{
  "id": "uuid",
  "name": "Downtown Tower",
  "platform": "procore",          // procore, acc, or hammertech
  "external_project_id": "12345", // ID on that platform
  "enabled_tools": ["drawings", "rfis", "submittals"],
  "last_sync_at": "2024-01-15T10:30:00Z"
}
```

### Syncs
Trigger a sync to download documents:
```bash
POST /api/sync {
  "project_id": "uuid",
  "tools": ["drawings", "rfis"],
  "force": false  // Skip incremental, re-download all
}
```

Returns immediately with `sync_id` - sync runs in background.

### Files
Downloaded files organized hierarchically:
```
D:\Website files\projects\{project_slug}\
├── drawings\A-101_Rev2.pdf
├── rfis\RFI_001_Subject.pdf
├── submittals\SUB-001\attachment.pdf
└── safety\observations\obs-001_photo.jpg
```

Each file has a `.json` sidecar with metadata.

## 🔐 Security

All credentials encrypted at rest:
- Client IDs and secrets
- OAuth tokens
- API keys

Generate encryption keys:
```bash
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Store in `.env` - never commit to git.

## 🌐 API Examples

### Create Project (Procore)
```bash
curl -X POST http://localhost:8000/api/projects \
  -H "Content-Type: application/json" \
  -d '{
    "name": "My Project",
    "platform": "procore",
    "external_project_id": "12345",
    "company_id": "98765",
    "client_id": "your_id",
    "client_secret": "your_secret",
    "enabled_tools": ["drawings", "rfis"]
  }'
```

### Trigger Sync
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "project-uuid",
    "tools": ["drawings"],
    "force": false
  }'
```

### Check Status
```bash
curl http://localhost:8000/api/sync/sync-uuid
```

### View History
```bash
curl http://localhost:8000/api/projects/project-uuid/sync-status
```

## 📊 Architecture Overview

```
REST API (FastAPI)
    ↓
Service Registry (routes to platform-specific service)
    ↓
Platform Service (Procore/ACC/HammerTech)
    ├─ Auth Manager (token management)
    ├─ HTTP Client (pagination, retries)
    └─ Platform API calls
    ↓
Storage Manager (Windows local filesystem)
    ↓
Database (SQLAlchemy ORM)
```

## 🗂️ Project Structure

```
construction-sync/
├── app/
│   ├── api/              REST endpoints
│   ├── core/             Config, logging, HTTP client
│   ├── db/               Database models
│   ├── services/
│   │   ├── auth/         OAuth & token managers
│   │   └── platforms/    Sync services (Procore, ACC, HammerTech)
│   ├── storage/          File storage (D:\Website files)
│   └── jobs/             Background tasks
├── main.py               FastAPI entry point
├── requirements.txt      Dependencies (25 packages)
├── .env.example          Configuration template
├── README.md             Complete guide
├── ARCHITECTURE.md       Design patterns
├── QUICK_REFERENCE.md    Command cheat sheet
└── SETUP_CHECKLIST.md    Step-by-step setup
```

## 🛠️ Quick Setup

### 1. Prerequisites
- Python 3.8+
- pip
- Virtual environment (optional but recommended)
- Procore/Autodesk/HammerTech API credentials (optional for testing)

### 2. Installation
```bash
# Clone/download files
cd construction-sync

# Create virtual environment
python -m venv venv
source venv/bin/activate

# Install dependencies (25 packages, ~200MB)
pip install -r requirements.txt
```

### 3. Configuration
```bash
# Copy template
cp .env.example .env

# Edit with your API keys (or leave as demo)
nano .env  # or: code .env
```

### 4. Initialize Database
```bash
python -c "from app.db.session import init_db; init_db()"
```

### 5. Start Server
```bash
python main.py
```

Server runs at `http://localhost:8000`

## 📖 Learning Path

1. **First Time?**
   - Start with `README.md` (15 min read)
   - Run `examples.sh` to see API in action
   - Create a test project and trigger a sync

2. **Want Details?**
   - Read `ARCHITECTURE.md` (30 min read)
   - Review database schema and service patterns
   - Understand authentication flows

3. **Ready to Deploy?**
   - Follow `SETUP_CHECKLIST.md` (copy/paste friendly)
   - Review security section in README
  - Configure backups and Windows service startup

4. **Need Commands?**
   - Use `QUICK_REFERENCE.md` for curl/bash examples
   - Look up your platform (Procore/ACC/HammerTech) section
   - Customize examples for your projects

## 🧪 Quick Test

```bash
# 1. Server running? 
curl http://localhost:8000/api/health

# 2. Create test project
PROJECT_ID=$(curl -s -X POST http://localhost:8000/api/projects \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test",
    "platform": "procore",
    "external_project_id": "123",
    "company_id": "456",
    "client_id": "test",
    "client_secret": "test"
  }' | jq -r '.id')

echo "Created project: $PROJECT_ID"

# 3. List projects
curl http://localhost:8000/api/projects | jq .

# 4. Check Swagger UI
# Open browser: http://localhost:8000/docs
```

## 🎓 Key Concepts

### Incremental Sync
- First sync: downloads all items
- Second sync: only downloads items changed since last sync
- Saves bandwidth and API quota usage
- Tracks last sync time per tool per project

### Change Detection
- Files checksummed with SHA-256
- Checksum compared before downloading
- If unchanged, file skip (saves storage and bandwidth)

### Service Registry Pattern
```python
services = {
    "procore": ProcoreSyncService(),
    "acc": AccSyncService(),
    "hammertech": HammertechSyncService()
}

service = services[project.platform]
await service.sync(project, tools=["drawings", "rfis"])
```

### Background Sync
- REST API returns immediately with `sync_id`
- Actual sync runs in background
- Client polls `/api/sync/{sync_id}` to check status
- Prevents long-running requests

## 🚨 Common Issues

| Issue | Solution |
|-------|----------|
| Port 8000 already in use | Kill existing process: `lsof -i :8000` and `kill <PID>` |
| `ENCRYPTION_KEY not configured` | Generate and add to `.env`: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` |
| Database connection error | Check SQLite file exists, or PostgreSQL is running |
| Sync fails immediately | Check API credentials in `.env` |
| No files downloaded | Enable actual credentials, not demo values |

## 📚 Deeper Reading

### Authentication
- **Procore:** OAuth2 Client Credentials (90-min tokens, auto-refresh)
- **Autodesk:** OAuth2 (2-legged and 3-legged flows supported)
- **HammerTech:** Bearer token (static API key, no refresh needed)

See `ARCHITECTURE.md` for detailed flows.

### Storage
- **Local Windows:** Files in `D:\Website files` (required)
- **Revision-aware:** new revisions are additive and history-preserving
- **Metadata:** sidecar JSON plus DB tracking

### Monitoring
- Structured JSON logging with context
- Sync history tracks all job details
- Health endpoint for uptime monitoring
- Error details preserved for debugging

## 🚀 Next Steps

1. **Understand the system**
   - Read `README.md` (comprehensive guide)
   - Skim `ARCHITECTURE.md` (15 min overview)

2. **Get it running**
   - Follow `SETUP_CHECKLIST.md` (copy/paste steps)
   - Run `examples.sh` (see all endpoints)

3. **Customize**
   - Add your projects and platforms
  - Configure platform credentials and scheduler settings
   - Set up monitoring (logs, metrics, alerts)

4. **Deploy**
   - Switch to PostgreSQL
   - Enable HTTPS
   - Configure Docker/Kubernetes
   - Set up automated backups

## 💡 Pro Tips

- Use `jq` to format API responses: `curl api | jq .`
- Keep `.env` secure - add to `.gitignore`
- Test with sandbox credentials first
- Monitor logs during first syncs: `tail -f construction_sync.log | jq`
- Use Swagger UI for testing: `http://localhost:8000/docs`

## 📞 Help

- **Setup Issues?** → See `SETUP_CHECKLIST.md` troubleshooting section
- **API Questions?** → Check `QUICK_REFERENCE.md` for curl examples
- **How It Works?** → Read `ARCHITECTURE.md` design section
- **All Docs?** → List below ↓

## 📄 Complete Documentation Index

| File | Purpose | Read Time |
|------|---------|-----------|
| `README.md` | Complete user guide | 15 min |
| `ARCHITECTURE.md` | Technical deep-dive | 30 min |
| `QUICK_REFERENCE.md` | Command cheat sheet | 5 min |
| `SETUP_CHECKLIST.md` | Step-by-step setup | Copy/paste |
| `examples.sh` | Working curl examples | Run & learn |
| This file | Overview | 10 min |

---

## 🎉 You're Ready!

Everything is set up and documented. Choose your next step:

**For immediate use:** 
→ Jump to "Quick Setup" section above and run the 5 steps

**For understanding:**
→ Read `README.md` (most comprehensive)

**For troubleshooting:**
→ Check `SETUP_CHECKLIST.md` troubleshooting section

**For API examples:**
→ Run `examples.sh` or visit `/docs`

Good luck! 🚀
