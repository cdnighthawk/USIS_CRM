# Procore Auto-Downloader (Client Credentials)

This script implements a scheduled, incremental Procore downloader for:
- Drawings
- Submittals
- RFIs
- Specifications

## File
- `procore_auto_downloader.py`

## 1) Environment
Set these variables in `.env`:

```env
PROCORE_CLIENT_ID=...
PROCORE_CLIENT_SECRET=...
PROCORE_BASE_URL=https://sandbox.procore.com
PROCORE_TOKEN_URL=https://login.procore.com/oauth/token
PROCORE_COMPANY_ID=12345
PROCORE_PROJECT_ID=67890

PROCORE_SYNC_ROOT=./downloads/procore
PROCORE_SYNC_STATE_FILE=./sync_state/procore_sync_state.json
PROCORE_SYNC_TIMEOUT_SECONDS=60
PROCORE_SYNC_RETRIES=3
```

## 2) Bootstrap test (start-with requirement)
This does:
1. Get access token
2. List companies
3. List projects
4. List drawings and download at least one PDF

```bash
python procore_auto_downloader.py bootstrap --project-id 67890
```

## 3) Full sync once
```bash
python procore_auto_downloader.py sync --project-id 67890 --once true
```

## 4) Scheduler mode (every hour)
```bash
python procore_auto_downloader.py sync --project-id 67890 --once false --interval-minutes 60
```

## 5) Incremental sync behavior
The script writes last successful sync timestamps to:
- `sync_state/procore_sync_state.json`

On next run it uses `updated_at_after` where available.

## 6) Scheduler sample
A GitHub Actions hourly scheduler is included:
- `.github/workflows/procore-sync.yml`
