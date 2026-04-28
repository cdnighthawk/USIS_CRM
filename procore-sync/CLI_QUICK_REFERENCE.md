# CLI Quick Reference - Procore Auto-Downloader v2

## One-Minute Start

```bash
# 1. Generate auth URL
python procore_auto_downloader.py authorize
# → Copy URL from output

# 2. Exchange code
python procore_auto_downloader.py authorize --code "YOUR_CODE_HERE"
# → Tokens saved automatically

# 3. List projects
python procore_auto_downloader.py projects

# 4. Download everything
python procore_auto_downloader.py sync --project-id 123
```

---

## Command Cheat Sheet

### Authorization
```bash
# Step 1: Generate URL
python procore_auto_downloader.py authorize

# Step 2: Exchange code (from redirect URL)
python procore_auto_downloader.py authorize --code "abc123xyz"

# Or paste full redirect URL
python procore_auto_downloader.py authorize --code "http://localhost:8080/callback?code=abc123xyz"
```

### Discovery
```bash
# List all projects
python procore_auto_downloader.py projects

# Check token status and expiry
python procore_auto_downloader.py token-status

# Test connectivity (downloads first drawing)
python procore_auto_downloader.py bootstrap --project-id 123
```

### Sync Downloads
```bash
# All tools (drawings + submittals + RFIs + specs)
python procore_auto_downloader.py sync --project-id 123

# Just drawings
python procore_auto_downloader.py sync --project-id 123 --tool drawings

# Just submittals
python procore_auto_downloader.py sync --project-id 123 --tool submittals

# Just RFIs
python procore_auto_downloader.py sync --project-id 123 --tool rfis

# Just specs
python procore_auto_downloader.py sync --project-id 123 --tool specifications

# Run once (default)
python procore_auto_downloader.py sync --project-id 123 --once true

# Run in loop (every 60 minutes)
python procore_auto_downloader.py sync --project-id 123 --once false

# Run in loop (every 30 minutes)
python procore_auto_downloader.py sync --project-id 123 --once false --interval-minutes 30

# Override company
python procore_auto_downloader.py sync --project-id 123 --company-id 456
```

### Debugging
```bash
# Verbose logging
LOG_LEVEL=DEBUG python procore_auto_downloader.py sync --project-id 123

# Just errors
LOG_LEVEL=ERROR python procore_auto_downloader.py sync --project-id 123

# Check if token expired
python procore_auto_downloader.py token-status

# Verify project accessible
python procore_auto_downloader.py bootstrap --project-id 123
```

---

## Environment Setup

### .env File
```bash
PROCORE_CLIENT_ID=SnLR1fgS8PlTs-nVTn2ISx5ZqKiEjtFb7RwbHfDdRWY
PROCORE_CLIENT_SECRET=Hs2hTLuqCmcM1lE1XwtWBfRgd8pkxQgxeeRf5AxZjxk
PROCORE_AUTH_FLOW=authorization_code
PROCORE_REDIRECT_URI=http://localhost:8080/callback
PROCORE_BASE_URL=https://sandbox.procore.com
PROCORE_TOKEN_URL=https://login.procore.com/oauth/token
PROCORE_SYNC_ROOT=./downloads/procore
LOG_LEVEL=INFO
```

### PowerShell (Windows)
```powershell
$env:PROCORE_CLIENT_ID = "..."
$env:PROCORE_CLIENT_SECRET = "..."
python procore_auto_downloader.py sync --project-id 123
```

### Bash (Linux/Mac)
```bash
export PROCORE_CLIENT_ID="..."
export PROCORE_CLIENT_SECRET="..."
python procore_auto_downloader.py sync --project-id 123
```

---

## Troubleshooting

### "No refresh token available"
```bash
python procore_auto_downloader.py authorize
# ... approve in browser
python procore_auto_downloader.py authorize --code "<CODE>"
```

### "Authorization code invalid or expired"
```bash
python procore_auto_downloader.py authorize
# ... get NEW code
python procore_auto_downloader.py authorize --code "<NEW_CODE>"
```

### "Project not found"
```bash
# List your projects first
python procore_auto_downloader.py projects

# Use a listed project ID
python procore_auto_downloader.py sync --project-id <VALID_ID>
```

### "Connection timeout"
```bash
PROCORE_SYNC_TIMEOUT_SECONDS=120 python procore_auto_downloader.py sync --project-id 123
```

---

## Common Workflows

### One-Time Download
```bash
python procore_auto_downloader.py sync --project-id 123
```

### Scheduled Background Sync
```bash
# Every 4 hours
0 0,4,8,12,16,20 * * * python /path/to/procore_auto_downloader.py sync --project-id 123
```

### Continuous Loop
```bash
python procore_auto_downloader.py sync --project-id 123 --once false --interval-minutes 30
```

---

## File Locations

- **Tokens:** `./sync_state/procore_oauth_tokens.json` (auto-created)
- **Sync State:** `./sync_state/procore_sync_state.json` (auto-created)
- **Downloads:** `./downloads/procore/` (configurable)
- **Documentation:** `USAGE_GUIDE.md`, `IMPROVEMENTS_SUMMARY.md`

---

## See Also

- `USAGE_GUIDE.md` - Full documentation with all details
- `IMPROVEMENTS_SUMMARY.md` - What's new in v2
- `python procore_auto_downloader.py --help` - CLI help
