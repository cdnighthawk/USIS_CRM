# USISPDF / DPF Viewer

Professional PDF drawing viewer and digital takeoff workspace for estimating teams.

## Key Features

- Fast page rendering with calibrated zoom/pan workflow
- Linear, area, and count takeoffs linked to estimate items
- Drawing-level labels, locations, and material assignment
- Digital signature workflow with optional audit trail output
- Save / Save As support with persisted takeoff data
- Keyboard-first operation for production speed
- License status support (trial, licensed, expired)

## Screenshots

Add production screenshots before public release:

- `docs/screenshots/dashboard-overview.png`
- `docs/screenshots/drawing-viewer-main.png`
- `docs/screenshots/takeoff-setup-dialog.png`
- `docs/screenshots/signature-audit-trail.png`
- `docs/screenshots/license-settings.png`

## Installation

### Web development mode

1. Install dependencies:
   - `npm install`
2. Start local dev server:
   - `npm run dev`
3. Open `http://localhost:3000`

### Desktop installer (Tauri)

Release packaging config is in `src-tauri/tauri.conf.json`.

Planned targets:
- Windows: NSIS + MSI
- macOS: DMG
- Linux: AppImage + `.deb`

## Takeoff Database Setup

Configure the app to connect to your takeoff backend:

1. API base URL (example):
   - `VITE_API_BASE_URL=http://localhost:5000/api`
2. Auth token:
   - Provide valid bearer token via login flow.
3. Profile selection:
   - Use project profile / estimate profile before creating takeoffs.

Recommended environment variables:

- `VITE_API_BASE_URL` — base API URL
- `VITE_LICENSE_API_URL` — optional license validation endpoint

## Digital Signature Usage

1. Open drawing and complete edits/takeoffs.
2. Apply signature in signature flow.
3. Choose whether to include audit trail page.
4. Save or Save As.
5. Reopen output and verify signer metadata.

Audit trail should include:

- signer name
- timestamp
- signing reason
- document context

## Keyboard Shortcuts

- `L` — Linear takeoff
- `A` — Area takeoff
- `C` — Count takeoff
- `N` — Annotation mode
- `Space` — Pan/hand tool
- `←` / `→` — Previous/next drawing
- `↑` / `↓` — Previous/next page
- `Esc` — Exit active interactions

## Licensing (Placeholder Foundation)

Settings path: `Settings → License` (`/settings/license`)

Current implementation:

- Local trial tracking (14-day placeholder)
- Placeholder key format check (`USISPDF-XXXX-XXXX-XXXX`)
- Optional server validation if `VITE_LICENSE_API_URL` is configured
- Status visible in:
  - License Settings page
  - About dialog
  - Viewer status bar

## Known Limitations

- PAdES-LTV compliance is planned; current signing flow is not full PAdES.
- Placeholder icon set is not final branding.
- Auto-update endpoint and signing keys are placeholders.
- Offline license verification hardening is pending.

## Reporting Issues

Please include:

- app version
- OS + architecture
- reproduction steps
- expected vs actual behavior
- screenshot/video if possible
- console logs and backend logs (when available)

Use your project issue tracker or internal release channel to report defects.
