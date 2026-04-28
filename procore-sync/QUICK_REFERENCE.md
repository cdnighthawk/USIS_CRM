# Procore Sync Service - QUICK REFERENCE

## 🚀 Start Service
```bash
python main.py
```
Server runs on: http://localhost:8000

## 📚 Key URLs
- **API Docs**: http://localhost:8000/docs
- **Health**: http://localhost:8000/api/health
- **ReDoc**: http://localhost:8000/redoc

## 🔐 Authenticate
```bash
# Get authorization URL
curl http://localhost:8000/api/auth/authorize

# Visit URL, approve, tokens save automatically
```

## 🔄 Trigger Sync
```bash
# Full sync all tools
curl -X POST http://localhost:8000/api/sync/procore \
  -H "Content-Type: application/json" \
  -d '{"project_id": 123456}'

# Sync specific tools
curl -X POST http://localhost:8000/api/sync/procore \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": 123456,
    "tools": ["drawings", "rfis"]
  }'

# Force re-download
curl -X POST http://localhost:8000/api/sync/procore \
  -H "Content-Type: application/json" \
  -d '{"project_id": 123456, "force": true}'

# Incremental (last 7 days)
curl -X POST http://localhost:8000/api/sync/procore \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": 123456,
    "since": "2024-01-08T00:00:00Z"
  }'
```

## 📊 Check Status
```bash
# Project sync history
curl "http://localhost:8000/api/sync/status?project_id=123456"

# Specific sync job (use sync_id from response)
curl "http://localhost:8000/api/sync/jobs/sync-uuid"
```

## 🗂️ File Locations
```
./downloads/
├── drawings/          # Drawing PDFs
├── specifications/    # Spec PDFs
├── rfis/             # RFI files
└── submittals/       # Submittal files

./procore_sync.db     # SQLite database
.env                  # Configuration
```

## ⚙️ Configure
Edit `.env`:
```
PROCORE_CLIENT_ID=xxx
PROCORE_CLIENT_SECRET=xxx
PROCORE_COMPANY_ID=123456
STORAGE_BACKEND=local
STORAGE_PATH=./downloads
```

## 🔧 Troubleshoot
```bash
# Test connection
curl http://localhost:8000/api/health

# View logs
tail -f logs/*.log

# Check database
sqlite3 procore_sync.db ".tables"

# Reset database
rm procore_sync.db

# Stop server
Ctrl+C
```

## 📦 Install
```bash
python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
```

## 🧪 Test Examples
```bash
python quick_start.py              # Interactive demo
bash examples.sh                   # Full test suite
```

## 📖 Documentation
- **README.md** - Complete guide
- **ARCHITECTURE.md** - Technical details
- **SETUP_CHECKLIST.md** - Step-by-step
- **INSTALL_WINDOWS.md** - Windows setup

## 🔑 API Quick Reference

### Endpoints
| Method | Path | Purpose |
|--------|------|---------|
| POST | /api/sync/procore | Trigger sync |
| GET | /api/sync/status | View history |
| GET | /api/sync/jobs/{id} | Track job |
| GET | /api/auth/authorize | Get auth URL |
| POST | /api/auth/callback | OAuth callback |
| GET | /api/health | Health check |

### Request Body (Sync)
```json
{
  "project_id": 123456,
  "tools": ["drawings", "specifications", "rfis", "submittals"],
  "since": "2024-01-01T00:00:00Z",
  "force": false
}
```

### Response (Sync Started)
```json
{
  "success": true,
  "sync_id": "abc-def-ghi",
  "project_id": 123456,
  "status": "pending",
  "started_at": "2024-01-15T10:30:00"
}
```

## 🎯 Common Commands

```bash
# Setup (first time)
python -m venv venv && source venv/bin/activate && pip install -r requirements.txt

# Configure (first time)
cp .env.example .env && nano .env

# Run server
python main.py

# Test (new terminal)
curl http://localhost:8000/api/health

# Sync (after auth)
curl -X POST http://localhost:8000/api/sync/procore \
  -H "Content-Type: application/json" \
  -d '{"project_id": YOUR_ID}'

# Check results
curl "http://localhost:8000/api/sync/status?project_id=YOUR_ID"
```

## ⏱️ Typical Timeline
- Installation: 5 minutes
- Configuration: 2 minutes
- Authentication: 2 minutes
- First sync: 5-30 minutes (depends on data)
- Status check: 1 minute

## 🎓 Learning Path
1. Read README.md (overview)
2. Run install.sh or follow INSTALL_WINDOWS.md
3. Start server: python main.py
4. Get auth URL
5. Trigger sync
6. Check results
7. Read ARCHITECTURE.md (deep dive)

## 💡 Tips
- Docs auto-update at /docs as code changes
- All logs are JSON (parse with jq)
- Database auto-initializes
- Tokens auto-save and auto-refresh
- Force sync to re-download everything
- Use incremental sync for faster syncs

## ❓ FAQ
**Q: Where are files saved?**
A: In `./downloads/` folder (configurable)

**Q: How often should I sync?**
A: As needed - daily, hourly, or on-demand

**Q: Do I need to authenticate again?**
A: No, tokens auto-refresh for 30 days+

**Q: What if sync fails?**
A: Check logs, verify credentials, retry

**Q: Can I sync multiple projects?**
A: Yes, just change project_id

**Q: How big can projects be?**
A: No limit - paginated and retried

## 🔗 Links
- Procore Docs: https://developers.procore.com
- FastAPI Docs: https://fastapi.tiangolo.com
- SQLAlchemy: https://sqlalchemy.org
- Python: https://python.org

## 📞 Need Help?
1. Check README.md
2. Check ARCHITECTURE.md
3. View code comments
4. Check API docs at /docs
5. Review examples.sh

---

**Version**: 1.0.0
**Status**: Production Ready
**Last Updated**: January 2024
