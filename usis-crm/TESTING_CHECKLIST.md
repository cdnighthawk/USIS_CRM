# USISPDF / DPF Viewer — Release Testing Checklist

## Build & Install Smoke Tests

- [ ] Build frontend production bundle completes with no TypeScript errors.
- [ ] Tauri desktop bundle builds for target platform.
- [ ] Windows installer runs (NSIS/MSI), app launches, no crash on first open.
- [ ] Start Menu shortcut created and opens app.
- [ ] Desktop shortcut created and opens app.
- [ ] App uninstall removes binaries cleanly.

## Core Workflow: Takeoff Creation → Push → Sync

- [ ] Open drawing from project context.
- [ ] Create linear, area, and count takeoffs on at least two pages.
- [ ] Assign estimate, spec, and material items.
- [ ] Confirm autosave/saving indicator behaves correctly.
- [ ] Reopen drawing from Job Items and verify takeoffs persist.
- [ ] Modify takeoff, save, refresh, verify latest values appear.

## Digital Signature + Audit Trail

- [ ] Apply signature on signed PDF with audit page ON.
- [ ] Save and reopen: signature visible and placement preserved.
- [ ] Export with audit page: signer, timestamp, and reason shown.
- [ ] Apply signature with audit page OFF.
- [ ] Save As preserves both document and signature metadata.

## Viewer UX & Controls

- [ ] Toolbar customization options apply and persist.
- [ ] Right-side toolbar placement renders correctly on standard and high-DPI displays.
- [ ] Full-screen mode toggles without clipping controls.
- [ ] Keyboard shortcuts work: L/A/C/N, Space, arrow navigation.
- [ ] About dialog displays version + license status.
- [ ] Status bar displays calibration + license state.

## Performance / Scale

- [ ] Open a large drawing set (250+ pages or equivalent heavy pages).
- [ ] Initial load under acceptable threshold for target hardware.
- [ ] Page switch latency acceptable (< 300 ms typical after cache warm-up).
- [ ] Zoom and pan remain responsive during markup-heavy pages.
- [ ] No memory growth leak after 20+ minutes of active navigation.

## Save / Save As + Data Integrity

- [ ] Save commits current takeoffs and signature state.
- [ ] Save As creates a distinct artifact and keeps source unchanged.
- [ ] Reopen both original and Save As files; verify expected divergence.
- [ ] Validate takeoff totals match before/after reopen.

## Licensing / Activation

- [ ] Trial starts correctly on first launch.
- [ ] Trial countdown decrements based on date.
- [ ] Invalid key is rejected with clear feedback.
- [ ] Valid placeholder key switches status to Licensed.
- [ ] License status shown in Settings, About dialog, and status bar.

## Regression Checks

- [ ] Existing CRM navigation and authenticated routes still load.
- [ ] Drawing viewer opens from project workflows without console errors.
- [ ] No breakage in BC ingestion flow due to release prep changes.

## Release Readiness Sign-off

- [ ] Icons replaced with production set.
- [ ] Updater endpoint tested from a private release.
- [ ] Code signing identities configured for Windows/macOS.
- [ ] Beta installer validated by at least 3 internal users.
- [ ] Known limitations documented in README.
