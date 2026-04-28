# Procore Production Migration Guide

This guide moves the downloader from Sandbox to Production safely.

## 1) Prerequisites

- Production Procore app is approved and installed in the live company.
- Production OAuth credentials are available (`PROCORE_CLIENT_ID`, `PROCORE_CLIENT_SECRET`).
- Redirect URI configured in Procore app (recommended):
  - `http://localhost:8080/callback`
- Python environment is ready and dependencies are installed.

---

## 2) Update `.env` for Production

From `procore-sync`, create/update `.env` with:

```dotenv
# Required
PROCORE_ENVIRONMENT=production
PROCORE_CLIENT_ID=YOUR_PRODUCTION_CLIENT_ID
PROCORE_CLIENT_SECRET=YOUR_PRODUCTION_CLIENT_SECRET
PROCORE_REDIRECT_URI=http://localhost:8080/callback

# Production endpoints (explicit, recommended)
PROCORE_BASE_URL=https://api.procore.com
PROCORE_AUTHORIZE_URL=https://app.procore.com/oauth/authorize
PROCORE_TOKEN_URL=https://login.procore.com/oauth/token

# Optional defaults
PROCORE_COMPANY_ID=
PROCORE_PROJECT_ID=

# Optional CRM write-back for drawings
PROCORE_CRM_SYNC_ENABLED=true
PROCORE_CRM_PROJECT_ID=
PROCORE_CRM_DB_HOST=localhost
PROCORE_CRM_DB_PORT=5432
PROCORE_CRM_DB_NAME=CRM
PROCORE_CRM_DB_USER=postgres
PROCORE_CRM_DB_PASSWORD=***
```

Notes:
- `PROCORE_ENVIRONMENT` defaults to `sandbox` if not set.
- You can still override per command with `--environment production`.

---

## 3) Re-authorize in Production

Run a forced re-auth to avoid using old sandbox tokens:

```bash
python procore_auto_downloader_impl_v2.py authorize --force --environment production
```

The command prints the active environment and URLs.

After approval in browser, exchange the callback URL/code:

```bash
python procore_auto_downloader_impl_v2.py authorize --code "http://localhost:8080/callback?code=..." --environment production
```

---

## 4) Assign Permissions in Live Company

In Procore Production:
- Confirm the app is installed in the target company.
- Confirm user/app has access to:
  - Projects
  - Drawings
  - Submittals
  - RFIs
  - Specifications

If scopes/permissions are missing, sync will return 401/403/404 depending on endpoint.

---

## 5) First Live Validation (Safe)

List projects first:

```bash
python procore_auto_downloader_impl_v2.py projects --environment production
```

Then run a single-project drawing sync:

```bash
python procore_auto_downloader_impl_v2.py sync --environment production --project-id <PROCORE_PROJECT_ID> --tool drawings --once true
```

For CRM write-back:

```bash
python procore_auto_downloader_impl_v2.py sync --environment production --project-id <PROCORE_PROJECT_ID> --tool drawings --sync-to-crm --crm-project-id <CRM_PROJECT_ID> --once true
```

---

## 6) Project Alignment Strategy (BC → Active → Procore)

Recommended mapping flow:
1. BC creates/updates project in CRM.
2. Project becomes active in CRM.
3. Run first Procore sync with explicit mapping:
   - `--crm-project-id <CRM_PROJECT_ID>`
4. Sync persists linkage (`projects.procore_project_id`) for future automatic alignment.

Automatic alignment fallback order:
1. `projects.procore_project_id`
2. legacy `projects.external_id` where `source='procore'`
3. active project exact `project_number`
4. active project exact `project_name`

---

## 7) Built-in Safety Features

- Prominent production banner before commands.
- One-time confirmation prompt before first production sync:
  - `You are about to sync from LIVE Procore. Continue? y/N`
- Default environment remains sandbox.

---

## 8) Rollback to Sandbox

Either:
- Set `PROCORE_ENVIRONMENT=sandbox` in `.env`, or
- Run commands with `--environment sandbox`.

Example:

```bash
python procore_auto_downloader_impl_v2.py projects --environment sandbox
```

---

## 9) Troubleshooting

- `invalid_client`:
  - Verify production client id/secret.
  - Confirm token URL is `https://login.procore.com/oauth/token`.
- 401 after successful auth:
  - Token expired/revoked; run `authorize --force`.
- No drawing records synced:
  - Verify Procore project contains drawings and endpoint access is granted.
- CRM write-back not happening:
  - Verify DB credentials and `--sync-to-crm` / `PROCORE_CRM_SYNC_ENABLED=true`.
  - Verify project mapping (`--crm-project-id` for initial bind).
