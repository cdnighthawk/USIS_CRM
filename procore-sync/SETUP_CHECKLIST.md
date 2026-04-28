# Procore Sync Service - Setup Checklist

## ✅ Pre-Installation

- [ ] Python 3.10+ installed (`python --version`)
- [ ] Procore Developer Account created
- [ ] Project ID ready
- [ ] Company ID ready
- [ ] Have credentials ready or know where to get them

## ✅ Installation Steps

### Step 1: Clone/Download
- [ ] Project files downloaded to local directory
- [ ] Navigate to project root: `cd procore-sync`

### Step 2: Python Environment
- [ ] Create virtual environment: `python -m venv venv`
- [ ] Activate venv:
  - Windows: `venv\Scripts\activate`
  - Mac/Linux: `source venv/bin/activate`
- [ ] Verify (should see `(venv)` in prompt)

### Step 3: Dependencies
- [ ] Run: `pip install -r requirements.txt`
- [ ] Verify: `pip list` (should show fastapi, uvicorn, sqlalchemy, etc.)

### Step 4: Configuration
- [ ] Copy: `cp .env.example .env`
- [ ] Edit `.env` file with text editor
- [ ] Add Procore credentials:
  - [ ] `PROCORE_CLIENT_ID`
  - [ ] `PROCORE_CLIENT_SECRET`
  - [ ] `PROCORE_COMPANY_ID`
  - [ ] `PROCORE_REDIRECT_URI` (keep default for local testing)

### Step 5: Database Setup
- [ ] Database will auto-initialize on first run
- [ ] Or run manually: `python -c "from app.db import init_db; init_db()"`

## ✅ First Run

### Step 1: Start Server
- [ ] Run: `python main.py`
- [ ] Should see: `Uvicorn running on http://0.0.0.0:8000`
- [ ] Keep terminal open (don't close)

### Step 2: Verify Connectivity
- [ ] Open new terminal/command prompt
- [ ] Run: `curl http://localhost:8000/api/health`
- [ ] Should get: `{"status":"healthy",...}`

### Step 3: Get Authorization
- [ ] Run: `curl http://localhost:8000/api/auth/authorize`
- [ ] Copy the `authorization_url`
- [ ] Paste into browser and visit
- [ ] Click "Approve" in Procore
- [ ] You'll be redirected back (tokens saved automatically)

## ✅ Test Sync

### Step 1: Trigger Sync
```bash
curl -X POST http://localhost:8000/api/sync/procore \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": YOUR_PROJECT_ID,
    "tools": ["drawings"],
    "force": false
  }'
```

### Step 2: Check Status
- [ ] Note the `sync_id` from response
- [ ] Run: `curl http://localhost:8000/api/sync/jobs/SYNC_ID`
- [ ] Watch for `status: "in_progress"` → `"completed"`

### Step 3: Verify Files
- [ ] Check `./downloads/` folder
- [ ] Should see files in subfolders:
  - [ ] `drawings/`
  - [ ] `specifications/`
  - [ ] `rfis/`
  - [ ] `submittals/`

## ✅ Production Checklist

### Security
- [ ] Change `DEBUG=false` in `.env`
- [ ] Set `LOG_LEVEL=WARNING` (don't expose details)
- [ ] Use strong `PROCORE_CLIENT_SECRET`
- [ ] Store credentials in secrets manager (not .env file)
- [ ] Enable HTTPS (reverse proxy or load balancer)
- [ ] Restrict API access with authentication/API keys

### Database
- [ ] For production: Switch to PostgreSQL
  - [ ] Create database
  - [ ] Set `DATABASE_URL=postgresql://...`
  - [ ] Run migrations
- [ ] Setup automated backups
- [ ] Monitor database size

### Storage
- [ ] If using S3:
  - [ ] Create S3 bucket
  - [ ] Configure bucket policy
  - [ ] Set `STORAGE_BACKEND=s3`
  - [ ] Add AWS credentials to `.env`
- [ ] Setup cleanup policy (archive old files)
- [ ] Monitor storage usage and costs

### Monitoring
- [ ] Setup log aggregation (CloudWatch, DataDog, etc.)
- [ ] Setup alerts for sync failures
- [ ] Monitor API response times
- [ ] Setup health check monitoring
- [ ] Monitor database performance

### Deployment
- [ ] Choose hosting (AWS, Heroku, DigitalOcean, etc.)
- [ ] Setup CI/CD pipeline
- [ ] Document deployment process
- [ ] Setup staging environment
- [ ] Test disaster recovery

### Operations
- [ ] Document how to restart service
- [ ] Document how to troubleshoot common issues
- [ ] Setup on-call rotation
- [ ] Document rollback procedure
- [ ] Setup change log

## ✅ Customization Options

### Add More Procore Tools
- [ ] Create new sync module in `app/sync/`
- [ ] Implement tool-specific logic
- [ ] Add to router endpoints
- [ ] Update database schema if needed

### Change Storage Backend
- [ ] Edit `app/storage/manager.py`
- [ ] Choose backend: local, S3, Azure
- [ ] Set configuration in `.env`
- [ ] Test file operations

### Add Authentication/Authorization
- [ ] Add API key or token authentication
- [ ] Restrict endpoints to authorized users
- [ ] Add role-based access control

### Add Webhooks
- [ ] Create webhook handler in `app/api/routes.py`
- [ ] Setup webhook signature validation
- [ ] Add database tables for webhook log
- [ ] Configure Procore webhooks

### Add Email Notifications
- [ ] Enable SMTP settings in `.env`
- [ ] Create notification module
- [ ] Send alerts on sync completion/failure
- [ ] Support email preferences

## ✅ Troubleshooting

### Server Won't Start
- [ ] Check Python version: `python --version`
- [ ] Verify venv activated (see `(venv)` in prompt)
- [ ] Check if port 8000 is available: `netstat -ano | findstr 8000`
- [ ] Try different port: `python main.py --port 8001`

### Cannot Connect to Procore
- [ ] Verify credentials in `.env` are correct
- [ ] Check internet connection
- [ ] Try health check: `curl https://api.procore.com/health`
- [ ] Check firewall isn't blocking port 443

### Sync Fails
- [ ] Check `PROCORE_COMPANY_ID` is correct
- [ ] Verify project exists: Visit Procore → Projects
- [ ] Check token is valid: `curl http://localhost:8000/api/auth/authorize`
- [ ] Review logs for error details

### Files Not Downloading
- [ ] Check `STORAGE_PATH` permissions (readable/writable)
- [ ] Verify disk space available
- [ ] Check Procore OAuth token has correct permissions
- [ ] Try `force=true` to retry

### Database Errors
- [ ] Delete `procore_sync.db` to reset (loses history)
- [ ] Check database file isn't locked
- [ ] For PostgreSQL, verify connection string format
- [ ] Check database user has CREATE TABLE permissions

## 📞 Support Resources

- **Procore API Docs**: https://developers.procore.com/reference/rest
- **FastAPI Help**: https://fastapi.tiangolo.com/
- **Python Docs**: https://docs.python.org/3/
- **SQLAlchemy Docs**: https://docs.sqlalchemy.org/
- **GitHub Issues**: Create issue in project repo

## 🎯 Common Tasks

### View All Downloads
```bash
ls -la ./downloads/
# or on Windows:
dir .\downloads\
```

### Check Database
```bash
# SQLite
sqlite3 procore_sync.db ".tables"

# PostgreSQL
psql -h localhost -U postgres -d procore_sync -c "SELECT * FROM procore_projects;"
```

### View Logs
```bash
tail -f app.log | jq .
```

### Restart Service
```bash
# Kill existing process
Ctrl+C

# Start again
python main.py
```

### Reset Everything
```bash
# Delete database (WARNING: loses history)
rm procore_sync.db

# Delete downloads (WARNING: loses files)
rm -r downloads/

# Restart
python main.py
```

## 📊 Success Indicators

Once running correctly, you should see:

✅ API responds to health check
✅ Can authenticate with Procore
✅ Sync completes without errors
✅ Files appear in `downloads/` folder
✅ Database has sync records
✅ API documentation available at `/docs`

## 🎉 You're Done!

Congratulations! Your Procore Sync service is ready to use.

Next steps:
1. Customize for your use case
2. Deploy to production
3. Setup monitoring
4. Integrate with your CRM
5. Schedule regular syncs

Happy syncing! 🚀
