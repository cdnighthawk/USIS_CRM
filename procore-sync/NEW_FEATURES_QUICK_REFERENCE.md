# Procore Auto-Downloader v2 - New Features Quick Reference

## 🎉 Latest Improvements (v2.1 Polish Release)

### 1. Force Re-Authorization

**Use Case:** Need to switch accounts or re-authorize after token expiry

```bash
python procore_auto_downloader.py authorize --force
```

**What it does:**
- Deletes existing token store (if present)
- Starts fresh authorization flow
- No manual file cleanup needed

---

### 2. Quickstart Mode for First-Time Users

**Use Case:** First-time setup with automatic next steps

#### Step 1: Start quickstart
```bash
python procore_auto_downloader.py authorize --quickstart
```

#### Step 2: Copy code from browser and continue
```bash
python procore_auto_downloader.py authorize --code <YOUR_CODE> --quickstart
```

**What it does:**
1. Generates authorization URL
2. After code exchange, automatically runs connectivity test (bootstrap)
3. Shows readiness confirmation
4. Suggests next command: `python procore_auto_downloader.py projects`

**Time-to-first-sync:** ~5 minutes (vs ~15 minutes manual)

---

### 3. Enhanced Authorization Code Parsing

**You can now paste any of these:**

```bash
# Option 1: Raw code
python procore_auto_downloader.py authorize --code abc123xyz

# Option 2: Full redirect URL
python procore_auto_downloader.py authorize --code 'http://localhost:8080/callback?code=abc123xyz&state=procore-sync'

# Option 3: Encoded or partial URL
python procore_auto_downloader.py authorize --code 'code=abc123xyz&state=...'
```

All three will work correctly!

---

### 4. Better Success Messages

After successful authorization:

```
================================================================================
✅ Successfully exchanged code for tokens!
================================================================================
Access token expires: 2024-01-15 14:30:00 UTC
Refresh token stored: True
Token store: ./sync_state/procore_oauth_tokens.json

📋 Next steps:
  1. List your projects:  python procore_auto_downloader.py projects
  2. Test connectivity:   python procore_auto_downloader.py bootstrap --project-id <ID>
  3. Start syncing:       python procore_auto_downloader.py sync --project-id <ID>
================================================================================
```

**Key Info:**
- ✅ When your token expires (expires_at)
- ✅ Confirmation that refresh_token is saved
- ✅ Exact location of token file
- ✅ Suggested next commands

---

### 5. Clear Error Messages with Actionable Fixes

#### Error: Invalid Authorization Code
```
❌ Authorization code invalid or expired: The code has already been used or is invalid.
   → Generate a new authorization URL and try again
```

**Fix:** Run `authorize` again to get a new URL

#### Error: Redirect URI Mismatch
```
❌ Redirect URI mismatch: The redirect_uri in the request does not match registered redirect_uri
   → Expected: http://localhost:8080/callback
   → Check PROCORE_REDIRECT_URI in .env
```

**Fix:** Update `.env` and make sure `PROCORE_REDIRECT_URI` matches

#### Error: Invalid Client Credentials
```
❌ Invalid client credentials: Client authentication failed (e.g., invalid client id, no client authentication included, or unsupported authentication method)
   → Check PROCORE_CLIENT_ID and PROCORE_CLIENT_SECRET in .env
```

**Fix:** Verify client ID and secret in `.env`

---

### 6. Sync Summaries with Per-Tool Counts

After running sync:

```
📊 Sync Summary:
  Drawings:       12 new, 3 skipped, 0 failed
  Submittals:     5 new, 0 skipped, 0 failed
  RFIs:           2 new, 0 skipped, 0 failed
  Specifications: 8 new, 0 skipped, 0 failed
  
  Total Downloaded: 27 new files
```

**Shows:**
- ✅ How many new files per tool
- ✅ How many were skipped (already up-to-date)
- ✅ How many failed to download (if any)
- ✅ Total files downloaded

---

### 7. Token Expiry Safety Checks

**Automatic Warnings:**

```
⚠️  Access token expiring soon, refreshing now...
```

**When tokens are missing:**
```
❌ No refresh token available. Authorization required.
   → Run: python procore_auto_downloader.py authorize --force
   → Or visit: https://sandbox.procore.com/oauth/authorize?...
```

---

### 8. Enhanced Drawings Download Reliability

**Fallback Logic:**
1. Try: `drawing_sets → current_revisions → pdf_url` (primary)
2. Try: Check revision attachments for PDFs (fallback 1)
3. Try: Alternate drawings endpoint (fallback 2)
4. Log which source was used for each file

**Result:** Higher success rate on diverse Procore setups

**Log output shows:**
```
Found 5 drawing sets
Found 3 current revisions in SetA
Using pdf_url for revision 1: https://sandbox.procore.com/api/...pdf
Downloaded drawing: SetA_Rev1.pdf
Using attachment PDF for revision 2: https://sandbox.procore.com/api/...attachment
Downloaded drawing: SetA_Rev2_marked.pdf
```

---

## Common Workflows

### Scenario 1: First-Time Setup

```bash
# 1. Start quickstart mode
python procore_auto_downloader.py authorize --quickstart

# 2. Open URL in browser, approve, copy code
# 3. Continue with code
python procore_auto_downloader.py authorize --code <YOUR_CODE> --quickstart

# 4. (Automatic) Bootstrap test runs and confirms readiness
# 5. Check available projects
python procore_auto_downloader.py projects

# 6. Start syncing
python procore_auto_downloader.py sync --project-id 12345
```

**Total time:** ~5 minutes

### Scenario 2: Token Expired, Need to Re-Authorize

```bash
# Your sync suddenly fails with "No refresh token available"
# Solution: Force re-authorization
python procore_auto_downloader.py authorize --force
python procore_auto_downloader.py authorize --code <NEW_CODE>

# Then sync again
python procore_auto_downloader.py sync --project-id 12345
```

### Scenario 3: Switching Accounts

```bash
# Need to sync from a different Procore account
python procore_auto_downloader.py authorize --force
python procore_auto_downloader.py authorize --code <NEW_ACCOUNT_CODE>
python procore_auto_downloader.py sync --project-id 99999
```

### Scenario 4: Check Token Status

```bash
# Want to see when your token expires
python procore_auto_downloader.py token-status
```

**Output:**
```
================================================================================
Token Status
================================================================================
Access Token Valid: Yes
Expires At: 2024-01-15 14:30:00 UTC
Time Until Expiry: 23 hours 45 minutes
Refresh Token Available: Yes
Company ID: 67890
Token Store: ./sync_state/procore_oauth_tokens.json
================================================================================
```

---

## All Commands Reference

### Authorize Command

```bash
# Generate authorization URL
python procore_auto_downloader.py authorize

# Exchange code for tokens (basic)
python procore_auto_downloader.py authorize --code <CODE>

# Exchange code with quickstart (automatic bootstrap)
python procore_auto_downloader.py authorize --code <CODE> --quickstart

# Force re-authorization (clear old tokens)
python procore_auto_downloader.py authorize --force

# Quickstart mode (generates URL then continues after code)
python procore_auto_downloader.py authorize --quickstart
```

### Sync Command

```bash
# Sync all tools for a project
python procore_auto_downloader.py sync --project-id 12345

# Sync only drawings
python procore_auto_downloader.py sync --project-id 12345 --tool drawings

# Sync with specific company ID
python procore_auto_downloader.py sync --project-id 12345 --company-id 67890

# Continuous sync (every 30 minutes)
python procore_auto_downloader.py sync --project-id 12345 --once false --interval-minutes 30
```

### Other Commands

```bash
# List projects
python procore_auto_downloader.py projects

# List projects for specific company
python procore_auto_downloader.py projects --company-id 67890

# Check token status and expiry
python procore_auto_downloader.py token-status

# Test connectivity and download first drawing
python procore_auto_downloader.py bootstrap --project-id 12345
```

---

## Environment Variables (.env)

```bash
# Required for OAuth
PROCORE_CLIENT_ID=SnLR1fgS8PlTs-nVTn2ISx5ZqKiEjtFb7RwbHfDdRWY
PROCORE_CLIENT_SECRET=your_secret_here
PROCORE_REDIRECT_URI=http://localhost:8080/callback

# Optional
PROCORE_PROJECT_ID=12345          # Avoid --project-id flag
PROCORE_COMPANY_ID=67890          # Auto-detect company if known
PROCORE_LOG_LEVEL=INFO            # DEBUG, INFO, WARNING, ERROR
PROCORE_STORAGE_ROOT=./procore    # Download location
```

---

## Troubleshooting

### "Authorization code invalid or expired"

```bash
# Solution: Generate fresh URL and re-authorize
python procore_auto_downloader.py authorize
```

### "No refresh token available"

```bash
# Solution: Force re-authorization
python procore_auto_downloader.py authorize --force
python procore_auto_downloader.py authorize --code <CODE>
```

### "Redirect URI mismatch"

```bash
# Check your .env
cat .env | grep REDIRECT_URI

# If wrong, update and re-authorize
python procore_auto_downloader.py authorize --force
```

### "Drawings not downloading"

```bash
# Check logs with debug level
PROCORE_LOG_LEVEL=DEBUG python procore_auto_downloader.py sync --project-id 12345

# This shows which PDF source was used for each file
```

---

## Security Notes

⚠️ **Token Storage:**
- Tokens are stored in `./sync_state/procore_oauth_tokens.json`
- This file contains your refresh_token (do not commit to git!)
- Keep this file secure, similar to API keys
- Recommended: Add to `.gitignore`

```bash
# Add to .gitignore
echo "sync_state/procore_oauth_tokens.json" >> .gitignore
```

---

## Version Info

- **Version:** 2.1 (Polish Release)
- **Status:** Production-ready
- **Last Updated:** January 2024

---

**Need help?** Check POLISH_IMPROVEMENTS_COMPLETE.md for detailed technical improvements.
