# Testing Guide (Phase 2 Final)

This guide covers automated and manual validation for production readiness.

## 1) Automated tests

Run from project root:

```bash
pytest -q
```

Primary suite:
- [tests/test_sync_end_to_end.py](tests/test_sync_end_to_end.py)

Coverage includes:
- Full sync orchestration per platform (mocked service integrations)
- Revision `is_current` promotion/demotion
- Local file save structure + filename sanitization
- `/view` and `/download` range request behavior
- Scheduler job tracking and failure classification
- Disk warning signal in worker health
- Incremental vs force-sync timestamp reset

## 2) Manual validation (Windows)

## Prereqs
- `.env` configured from [.env.example](.env.example)
- `DATA_ROOT=D:\Website files`
- Service account has modify permissions on `D:\Website files`
- Long paths enabled:

```powershell
Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' | Select-Object LongPathsEnabled
```

Expect `LongPathsEnabled = 1`.

## Start service

```bash
python main.py
```

## API smoke checks

```bash
curl http://localhost:8000/api/health
curl http://localhost:8000/api/health/sync-workers
curl http://localhost:8000/api/sync/jobs?limit=10
```

## Project creation checks
1. Create one project for each platform.
2. Confirm in `GET /api/projects`.
3. Trigger one queued sync and one immediate sync.

## Revision checks
1. Run baseline sync.
2. Introduce new revision upstream.
3. Run incremental sync (`force=false`) and confirm only changed item downloads.
4. Fetch history endpoint and verify newest revision has `is_current=true` and older revisions are `false`.

## File endpoint checks
- `/view` full response
- `/view` with `Range` header (`206` expected)
- `/download` with `Range` header (`206` expected)
- invalid range (`416` expected)

## Scheduler checks
- Verify `scheduler_running=true`
- Verify `queue_size` decreases as jobs complete
- Check `/api/sync/jobs` for status and error summaries

## Error scenario checks
- Network failure simulation: block outbound API host and trigger sync
- Disk pressure simulation: temporarily constrain target volume and observe `disk_warning=true`
- Invalid revision/name chars: verify local filename sanitization

## 3) Exit criteria

Phase 2 testing passes when:
- Automated suite passes
- All manual checks above pass
- No unresolved critical failures in `/api/sync/jobs`
- Backups and monitoring are configured for production
