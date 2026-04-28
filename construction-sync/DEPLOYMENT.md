# Deployment Guide (Production)

## Runtime model

Deploy as a single FastAPI process with integrated scheduler workers.

Recommended:
- `uvicorn` process manager (NSSM or Windows Service wrapper)
- Dedicated Windows service account
- Local storage root on resilient volume: `D:\Website files`

## 1) Service setup (Windows)

1. Create virtual environment and install dependencies.
2. Configure `.env` securely.
3. Set service account permissions:
   - read/write on app folder
   - read/write/modify on `D:\Website files`
4. Register process as Windows service (NSSM recommended):
   - executable: Python in venv
   - args: `main.py`
   - working dir: repo root

## 2) Required environment values

- `DATABASE_URL`
- `ENCRYPTION_KEY`
- `SECRET_KEY`
- `DATA_ROOT=D:\Website files`
- `ENABLE_BACKGROUND_SCHEDULER=true`
- `SYNC_INTERVAL_MINUTES`
- `MAX_CONCURRENT_SYNCS`

## 3) Monitoring

Poll:
- `GET /api/health`
- `GET /api/health/sync-workers`
- `GET /api/sync/jobs?limit=50`

Alert when:
- `status=degraded`
- `disk_warning=true`
- `recent_errors_24h` exceeds threshold
- scheduler not running

## 4) Backups

- Daily backup of `D:\Website files`
- Daily DB backup + restore tests
- Recommended tools: `robocopy` schedule or Veeam

## 5) Hardening recommendations

- Restrict CORS origins
- Put behind reverse proxy with TLS
- Rotate API credentials and encryption material under policy
- Centralize logs (JSON) to SIEM/observability platform
