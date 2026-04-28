# Contributing / Platform Extension Guide

## Development workflow

1. Create feature branch
2. Add/adjust tests
3. Run `pytest -q`
4. Update docs for behavior changes
5. Open PR with clear migration and rollback notes

## Add a new platform

1. Extend enum in [app/db/models.py](app/db/models.py)
2. Add auth manager under [app/services/auth](app/services/auth)
3. Add platform service under [app/services/platforms](app/services/platforms)
4. Register platform in service registry bootstrap
5. Add API and docs examples
6. Add tests in [tests/test_sync_end_to_end.py](tests/test_sync_end_to_end.py)

## Coding standards

- Keep structured logs contextual and actionable
- Preserve per-item failure isolation for long-running syncs
- Use centralized sync error classes and retry helper
- Ensure local storage stays rooted under `DATA_ROOT`

## Documentation requirements

Any feature change must update:
- [README.md](README.md)
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [SETUP_CHECKLIST.md](SETUP_CHECKLIST.md)
- [PHASE2_COMPLETE.md](PHASE2_COMPLETE.md) when phase-level behavior changes
