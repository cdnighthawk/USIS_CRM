# Procore Auto-Downloader - Complete Usage Guide

## Overview

This is a production-ready Procore downloader supporting **Authorization Code OAuth Flow** with automatic refresh token management. It downloads:
- **Drawings** (via drawing_sets → current_revisions → pdf_url)
- **Submittals** (official PDF + attachments with markup)
- **RFIs** (attachments + Prostore files)
- **Specifications** (section PDFs)

Features:
- ✅ Authorization Code + Refresh Token (user-level auth)
- ✅ Automatic token refresh for background operation
- ✅ Smart skip logic (local mtime vs remote updated_at)
- ✅ Retry with exponential backoff (401, 429, 5xx)
- ✅ Pagination support (100 items per page)
- ✅ Graceful error handling with actionable messages
- ✅ Token persistence in JSON (with security warning)
- ✅ Organized file structure: `{project}/{tool}/{item}/file.pdf`

---

## Quick Start

### Step 1: Generate Authorization URL

```bash
python procore_auto_downloader.py authorize
```

Output:
```
================================================================================
STEP 1: Open this URL in your browser and approve access:
================================================================================
https://sandbox.procore.com/oauth/authorize?response_type=code&client_id=SnLR1fgS8PlTs-nVTn2ISx5ZqKiEjtFb7RwbHfDdRWY&redirect_uri=http%3A%2F%2Flocalhost%3A8080%2Fcallback&state=procore-sync

================================================================================
STEP 2: Copy the authorization code from the redirect URL
================================================================================
After approving, you'll be redirected to something like:
  http://localhost:8080/callback?code=<YOUR_CODE>&state=procore-sync

Then run:
  python procore_auto_downloader.py authorize --code <YOUR_CODE>

Or paste the full URL:
  python procore_auto_downloader.py authorize --code 'http://localhost:8080/callback?code=...'
================================================================================
```

### Step 2: Exchange Authorization Code for Tokens

Copy the authorization code from the redirect URL (the `code` parameter), then:

```bash
python procore_auto_downloader.py authorize --code "YOUR_CODE_HERE"
```

Or paste the full redirect URL:

```bash
python procore_auto_downloader.py authorize --code "http://localhost:8080/callback?code=YOUR_CODE&state=procore-sync"
```

Success output:
```
✓ Successfully exchanged code for tokens!
  Access token expires at: 2026-04-13T10:30:45+00:00
  Refresh token stored: True
  Token store: ./sync_state/procore_oauth_tokens.json
```

Tokens are now stored in `./sync_state/procore_oauth_tokens.json` (automatically created).

### Step 3: List Projects

```bash
python procore_auto_downloader.py projects
```

Output:
```
Found 5 projects:
--------------------------------------------------------------------------------
  ID:      1 | Test Project Alpha
  ID:      2 | Office Renovation 2026
  ID:      3 | Commercial Complex
  ID:      4 | Residential Phase 2
  ID:      5 | Infrastructure Upgrade
--------------------------------------------------------------------------------
```

### Step 4: Run Bootstrap Test (Connectivity Check)

```bash
python procore_auto_downloader.py bootstrap --project-id 1
```

This will:
1. Verify token is valid
2. Detect company ID
3. List companies and projects
4. Download first drawing PDF (tests permissions)

### Step 5: Full Sync

Download all tools (drawings, submittals, RFIs, specifications) for a project:

```bash
python procore_auto_downloader.py sync --project-id 1
```

Download only drawings:

```bash
python procore_auto_downloader.py sync --project-id 1 --tool drawings
```

Run in a loop every 30 minutes:

```bash
python procore_auto_downloader.py sync --project-id 1 --once false --interval-minutes 30
```

---

## Environment Setup

Create a `.env` file in the `procore-sync` directory:

```bash
# OAuth Credentials
PROCORE_CLIENT_ID=SnLR1fgS8PlTs-nVTn2ISx5ZqKiEjtFb7RwbHfDdRWY
PROCORE_CLIENT_SECRET=Hs2hTLuqCmcM1lE1XwtWBfRgd8pkxQgxeeRf5AxZjxk

# OAuth Settings
PROCORE_AUTH_FLOW=authorization_code
PROCORE_REDIRECT_URI=http://localhost:8080/callback

# API Endpoints
PROCORE_BASE_URL=https://sandbox.procore.com
PROCORE_TOKEN_URL=https://login.procore.com/oauth/token

# Default IDs (optional)
PROCORE_COMPANY_ID=123
PROCORE_PROJECT_ID=456

# Storage & State
PROCORE_SYNC_ROOT=./downloads/procore
PROCORE_SYNC_STATE_FILE=./sync_state/procore_sync_state.json
PROCORE_TOKEN_STORE_FILE=./sync_state/procore_oauth_tokens.json

# Timeout (seconds)
PROCORE_SYNC_TIMEOUT_SECONDS=60
PROCORE_SYNC_RETRIES=4
LOG_LEVEL=INFO
```

---

## All Commands

### `authorize` - OAuth Token Management

**Generate authorization URL:**
```bash
python procore_auto_downloader.py authorize
```

**Exchange code for tokens:**
```bash
python procore_auto_downloader.py authorize --code "<CODE>"
python procore_auto_downloader.py authorize --code "http://localhost:8080/callback?code=abc123"
```

### `bootstrap` - Connectivity Test

```bash
# Test default project (from PROCORE_PROJECT_ID env)
python procore_auto_downloader.py bootstrap

# Test specific project
python procore_auto_downloader.py bootstrap --project-id 123

# Override company ID
python procore_auto_downloader.py bootstrap --company-id 456
```

### `projects` - List Available Projects

```bash
# List all projects
python procore_auto_downloader.py projects

# List projects for specific company
python procore_auto_downloader.py projects --company-id 456
```

### `token-status` - Check Token Status

```bash
python procore_auto_downloader.py token-status
```

Output:
```
Token Status:
--------------------------------------------------------------------------------
Token store: ./sync_state/procore_oauth_tokens.json
Access token present: True
Refresh token present: True
Access token: expires in 0:59:15 (2026-04-13T10:30:45+00:00)
Company ID: 123
--------------------------------------------------------------------------------
```

### `sync` - Download Documents

**Sync all tools (recommended for first run):**
```bash
python procore_auto_downloader.py sync --project-id 123
```

**Sync specific tool:**
```bash
python procore_auto_downloader.py sync --project-id 123 --tool drawings
python procore_auto_downloader.py sync --project-id 123 --tool submittals
python procore_auto_downloader.py sync --project-id 123 --tool rfis
python procore_auto_downloader.py sync --project-id 123 --tool specifications
```

**Run once (default):**
```bash
python procore_auto_downloader.py sync --project-id 123 --once true
```

**Run in loop (every 60 minutes):**
```bash
python procore_auto_downloader.py sync --project-id 123 --once false
```

**Run in loop (every 30 minutes):**
```bash
python procore_auto_downloader.py sync --project-id 123 --once false --interval-minutes 30
```

**Sync and override company:**
```bash
python procore_auto_downloader.py sync --project-id 123 --company-id 456
```

---

## File Organization

Files are stored in this structure:

```
./downloads/procore/
├── Test Project Alpha/
│   ├── Drawings/
│   │   ├── Site Plans/
│   │   │   ├── A1-01_Rev0.pdf
│   │   │   ├── A1-02_Rev0.pdf
│   │   │   ├── A1-02_Rev1.pdf
│   │   └── Floor Plans/
│   │       ├── A2-01_Rev0.pdf
│   ├── Submittals/
│   │   ├── 001_HVAC Design/
│   │   │   ├── 001_Official.pdf
│   │   │   ├── hvac_schedule.xlsx
│   │   │   └── capacity_analysis.pdf
│   │   └── 002_Electrical/
│   │       ├── 002_Official.pdf
│   │       └── single_line_diagram.pdf
│   ├── RFIs/
│   │   ├── 0001_Framing Clarification/
│   │   │   ├── rfi_photo.jpg
│   │   │   └── meeting_notes.pdf
│   └── Specifications/
│       ├── Division 03/
│       │   └── 03_30_00_Cast in Place Concrete.pdf
│       └── Division 04/
│           └── 04_20_00_Unit Masonry.pdf
```

**Format:**
- Project folder: `{project_name_sanitized}`
- Tool folders: `Drawings`, `Submittals`, `RFIs`, `Specifications`
- Drawing folders: `{drawing_set_name}`
- Submittal folders: `{number}_{title}`
- RFI folders: `{number}_{subject}`
- Specification folders: `{division_number}`

---

## How Incremental Sync Works

The downloader tracks the last sync time per project/tool in `./sync_state/procore_sync_state.json`:

```json
{
  "projects": {
    "123": {
      "drawings": {
        "last_sync": "2026-04-13T10:00:00+00:00"
      },
      "submittals": {
        "last_sync": "2026-04-13T10:00:00+00:00"
      }
    }
  }
}
```

**On subsequent syncs:**
1. Check last sync time for that tool
2. Only fetch items updated after that time (`updated_at_after` parameter)
3. Compare local file mtime vs remote `updated_at` timestamp
4. Skip if local is newer or equal
5. Download if remote is newer
6. Update local mtime to match remote

This ensures:
- ✅ No re-downloading unchanged files
- ✅ Detecting and downloading revisions
- ✅ Fast incremental syncs
- ✅ Reliable sync across restarts

---

## Token Lifecycle

### Initial Authorization (First Time)

```
User runs: python procore_auto_downloader.py authorize
    ↓
Prints authorization URL
    ↓
User opens URL in browser → approves → gets redirected with code
    ↓
User runs: python procore_auto_downloader.py authorize --code "<CODE>"
    ↓
Code exchanged for tokens:
  - access_token (expires in ~1 hour)
  - refresh_token (long-lived, stored securely)
    ↓
Tokens saved to: ./sync_state/procore_oauth_tokens.json
```

### Automatic Token Refresh (Background Operation)

```
User runs: python procore_auto_downloader.py sync --project-id 123
    ↓
On first API request:
  - Check if access_token is expired
  - If expired, use refresh_token to get new access_token
  - API call succeeds with new token
    ↓
Token automatically updated in JSON
    ↓
Sync continues (no user interaction needed)
```

### Token Storage (Security Note)

⚠️ **Warning:** Refresh tokens are stored in plain JSON at `./sync_state/procore_oauth_tokens.json`.

In production, consider:
- Encrypting the token store file
- Using a secure key management service (AWS Secrets Manager, etc.)
- Running with restricted file permissions: `chmod 600 ./sync_state/procore_oauth_tokens.json`

---

## Error Messages & Troubleshooting

### "No refresh token available for Authorization Code flow"

**Cause:** You tried to sync without authorizing first.

**Solution:**
```bash
# Generate URL
python procore_auto_downloader.py authorize

# Open URL, approve, copy code
# Then exchange code
python procore_auto_downloader.py authorize --code "<YOUR_CODE>"

# Now try sync
python procore_auto_downloader.py sync --project-id 123
```

### "Authorization code invalid or expired"

**Cause:** The code was already used or expired (codes are single-use, 10-minute window).

**Solution:** Generate a new authorization URL:
```bash
python procore_auto_downloader.py authorize
# ... open URL, approve, copy NEW code
python procore_auto_downloader.py authorize --code "<NEW_CODE>"
```

### "Redirect URI mismatch"

**Cause:** The `redirect_uri` in your code doesn't match Procore's registration.

**Solution:** Check that `PROCORE_REDIRECT_URI` in `.env` matches exactly what's configured in Procore app settings. Default is `http://localhost:8080/callback`.

### "Invalid client credentials"

**Cause:** `PROCORE_CLIENT_ID` or `PROCORE_CLIENT_SECRET` are wrong or expired.

**Solution:**
1. Verify credentials in `.env`
2. Check Procore app settings
3. Regenerate credentials if needed

### "No companies available"

**Cause:** Your account has no companies assigned.

**Solution:**
1. Check Procore account permissions
2. Explicitly provide company ID: `--company-id 123`

### "Project {ID} not found"

**Cause:** Project doesn't exist or you don't have access.

**Solution:**
1. Verify project ID with: `python procore_auto_downloader.py projects`
2. Check permissions in Procore

### "Connection timeout"

**Cause:** Procore API is slow or unreachable.

**Solution:**
```bash
# Increase timeout
PROCORE_SYNC_TIMEOUT_SECONDS=120 python procore_auto_downloader.py sync --project-id 123
```

---

## Logging

By default, logs are printed to console with timestamps:

```
2026-04-13 10:00:15 | INFO | procore_auto_downloader | companies found | count: 1
2026-04-13 10:00:16 | INFO | procore_auto_downloader | projects found | count: 5
2026-04-13 10:00:20 | INFO | procore_auto_downloader | downloaded | tool: drawings | project_id: 1 | drawing: A1-01
2026-04-13 10:00:21 | INFO | procore_auto_downloader | sync summary: drawings: 3 new, 2 skipped, 0 failed
```

**Change log level:**

```bash
LOG_LEVEL=DEBUG python procore_auto_downloader.py sync --project-id 123
LOG_LEVEL=WARNING python procore_auto_downloader.py sync --project-id 123
```

---

## API Endpoints Used

### OAuth
- **Authorize:** `https://sandbox.procore.com/oauth/authorize` (GET)
- **Token:** `https://login.procore.com/oauth/token` (POST)

### Companies & Projects
- `GET /rest/v1.0/companies` - List companies
- `GET /rest/v1.0/projects` - List projects

### Drawings
- `GET /rest/v1.0/projects/{id}/drawing_sets` - List drawing sets
- `GET /rest/v1.0/projects/{id}/drawing_sets/{set_id}/current_revisions` - Get current revisions
- **Fallback:** `GET /rest/v1.0/projects/{id}/drawing_sets/{set_id}/drawings` - Get drawings with `current_revision` field

### Submittals
- `GET /rest/v1.0/projects/{id}/submittals` - List submittals
- `GET /rest/v1.1/projects/{id}/submittals/attachments_with_markup` - Get attachments with markup (optional)

### RFIs
- `GET /rest/v1.0/projects/{id}/rfis` - List RFIs
- `GET /rest/v1.0/projects/{id}/rfis/{rfi_id}` - Get RFI detail
- **Fallback:** `GET /rest/v1.0/files/{file_id}` - Resolve Prostore file URLs

### Specifications
- `GET /rest/v1.0/specification_sections` - List specification sections (preferred)
- **Fallback:** `GET /rest/v1.0/projects/{id}/specification_sets` - List specification sets
- **Fallback:** `GET /rest/v1.0/projects/{id}/specification_sets/{set_id}/sections` - List sections in set

**Headers (always included):**
```
Authorization: Bearer <access_token>
Procore-Company-Id: <company_id>  (if applicable)
Content-Type: application/json
Accept: application/json
```

---

## Advanced Usage

### Running as a Scheduled Service

**Windows (Task Scheduler):**
```batch
python D:\CRM-New\procore-sync\procore_auto_downloader.py sync --project-id 123 --once false --interval-minutes 30
```

**Linux/Mac (cron):**
```bash
# Every hour at :00
0 * * * * cd /path/to/procore-sync && python procore_auto_downloader.py sync --project-id 123

# Every 30 minutes
*/30 * * * * cd /path/to/procore-sync && python procore_auto_downloader.py sync --project-id 123 --once true
```

### Monitoring Multiple Projects

```bash
# Project 1
python procore_auto_downloader.py sync --project-id 1 --once false &

# Project 2
python procore_auto_downloader.py sync --project-id 2 --once false &

# Project 3
python procore_auto_downloader.py sync --project-id 3 --once false &
```

### Integration with External Tools

Sync outputs summary in logs:
```
sync summary: drawings: 12 new, 5 skipped, 0 failed | submittals: 3 new, 2 skipped, 0 failed
```

Parse logs for CI/CD pipelines, email notifications, dashboards, etc.

---

## Production Checklist

- [ ] Environment variables set securely (not in code)
- [ ] `.env` file has restrictive permissions: `chmod 600 .env`
- [ ] Token store has restrictive permissions: `chmod 600 ./sync_state/procore_oauth_tokens.json`
- [ ] Tested `bootstrap` command successfully
- [ ] Tested `sync` command with all tools
- [ ] Verified file organization matches your needs
- [ ] Set up scheduled sync with proper retry logic
- [ ] Configured log monitoring/alerts
- [ ] Tested token refresh (wait for token to expire, run sync again)
- [ ] Documented sync procedure for team

---

## Support & Debugging

**Enable debug logging:**
```bash
LOG_LEVEL=DEBUG python procore_auto_downloader.py sync --project-id 123
```

**Test token status:**
```bash
python procore_auto_downloader.py token-status
```

**Verify projects accessible:**
```bash
python procore_auto_downloader.py projects
```

**Run connectivity test:**
```bash
python procore_auto_downloader.py bootstrap --project-id 123
```

**Manual token refresh:**
```bash
# Just run any command; tokens auto-refresh if expired
python procore_auto_downloader.py projects
```
