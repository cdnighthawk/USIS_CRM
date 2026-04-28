# Phase 2, Task 5: Background Jobs & Scheduling - COMPLETE ✅

**Status:** Implemented and integrated  
**Date:** 2026-04-11  
**Primary Files:**
- [app/jobs/scheduler.py](app/jobs/scheduler.py)
- [main.py](main.py)
- [app/api/routes.py](app/api/routes.py)
- [app/api/schemas.py](app/api/schemas.py)
- [app/db/models.py](app/db/models.py)
- [app/core/config.py](app/core/config.py)

---

## Scheduler Approach Chosen

✅ **APScheduler (AsyncIOScheduler) + in-process priority queue workers**

Reasoning:
- No Redis/Celery dependency required
- Fits current FastAPI single-process architecture
- Easy Windows compatibility
- Supports periodic schedule + queued/manual jobs
- Reliable concurrency control with `asyncio.Semaphore`

---

## What Was Implemented

## 1) Scheduled Incremental Syncs

Implemented in [app/jobs/scheduler.py](app/jobs/scheduler.py):

- `SyncSchedulerService.start()`
  - starts worker pool
  - starts APScheduler interval job (if enabled)
- `enqueue_scheduled_jobs()`
  - runs every configured interval (default 60 min)
  - loads active projects (`Project.enabled == True`)
  - enqueues sync jobs for `project.enabled_tools`
  - uses incremental mode (`force_sync=False`)

Logging includes:
- schedule start/end
- projects scanned
- each enqueued job id/project/tools/priority

---

## 2) Manual Background Sync Trigger

Updated [app/api/routes.py](app/api/routes.py):

- `POST /api/sync` now supports:
  - queued mode (default)
  - immediate mode (`sync_now=true` or `immediate=true`)
  - optional `priority` (0–10)

Behavior:
- default: `enqueue_sync()` → returns pending status immediately
- immediate: `run_sync_now()` → executes and returns completed/partial/failed status

---

## 3) Sync Tracking & Monitoring

Added new DB model in [app/db/models.py](app/db/models.py):

- `SyncJob`
  - `id` (job_id)
  - `project_id`
  - `sync_history_id`
  - `status`
  - `requested_tools`
  - `force_sync`
  - `priority`
  - `triggered_by`
  - `started_at`, `completed_at`
  - `new_revisions`, `files_saved`, `errors_count`
  - `error_message`

`SyncHistory` remains source-of-truth for detailed tool outcomes.

Exposed in API:
- `GET /api/projects/{project_id}/sync-status`
  - now includes `recent_jobs` along with `recent_syncs`
- `GET /api/health/sync-workers`
  - returns queue and worker runtime status

---

## 4) Graceful Shutdown & Concurrency

Implemented in [app/jobs/scheduler.py](app/jobs/scheduler.py):

- queue worker loop with cancellation support
- `asyncio.Semaphore` limit (max concurrent syncs)
- scheduler shutdown and worker cancellation in `shutdown()`

Integrated with app lifecycle in [main.py](main.py):
- startup: scheduler starts
- shutdown: scheduler stops cleanly and cancels workers

---

## 5) Configuration (Env Vars)

Added in [app/core/config.py](app/core/config.py):

- `ENABLE_BACKGROUND_SCHEDULER=true`
- `SYNC_INTERVAL_MINUTES=60`
- `MAX_CONCURRENT_SYNCS=3`

Compatibility properties:
- `scheduler_enabled`
- `scheduler_interval_minutes`
- `scheduler_max_concurrent_syncs`

Existing legacy sync settings remain compatible.

---

## Setup / Run Instructions

1. Ensure dependencies are installed:
   - APScheduler already included in [requirements.txt](requirements.txt)
2. Configure env vars (optional overrides):
   - `ENABLE_BACKGROUND_SCHEDULER=true`
   - `SYNC_INTERVAL_MINUTES=60`
   - `MAX_CONCURRENT_SYNCS=3`
3. Start app normally:
   - scheduler and workers start automatically via app lifespan

---

## Sample Scheduler Logs

```text
{"event":"Background scheduler started","interval_minutes":60,"max_concurrent_syncs":3,"workers":3}
{"event":"Scheduled sync scan started"}
{"event":"Scheduled sync projects discovered","count":4}
{"event":"Sync task enqueued","job_id":"...","project_id":"...","tools":["drawings","rfis"],"priority":5}
{"event":"Sync task execution started","job_id":"...","sync_id":"...","project_id":"..."}
{"event":"Sync task execution completed","job_id":"...","status":"success","new_revisions":14,"files_saved":14,"errors_count":0}
{"event":"Sync worker health checked","pending":2,"running":1,"queue_size":2,"worker_count":3,"status":"healthy"}
{"event":"Background scheduler stopped"}
```

---

## Curl Examples (8+)

> Replace placeholders with real IDs.

### 1) Queue default background sync
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{"project_id":"<PROJECT_ID>"}'
```

### 2) Queue background sync with selected tools
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{"project_id":"<PROJECT_ID>","tools":["drawings","rfis","submittals"]}'
```

### 3) Queue high-priority job
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{"project_id":"<PROJECT_ID>","priority":1}'
```

### 4) Queue force full sync
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{"project_id":"<PROJECT_ID>","tools":["safety"],"force":true}'
```

### 5) Immediate sync (`sync_now=true`)
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{"project_id":"<PROJECT_ID>","tools":["drawings"],"sync_now":true}'
```

### 6) Immediate sync (`immediate=true` alias)
```bash
curl -X POST http://localhost:8000/api/sync \
  -H "Content-Type: application/json" \
  -d '{"project_id":"<PROJECT_ID>","tools":["rfis"],"immediate":true}'
```

### 7) Poll sync status
```bash
curl http://localhost:8000/api/sync/<SYNC_ID>
```

### 8) Poll sync status alias
```bash
curl http://localhost:8000/api/sync/<SYNC_ID>/status
```

### 9) Project sync status with recent jobs
```bash
curl http://localhost:8000/api/projects/<PROJECT_ID>/sync-status
```

### 10) Worker health / queue stats
```bash
curl http://localhost:8000/api/health/sync-workers
```

---

## Result

Task 5 is complete with:
- scheduled incremental syncs
- queued manual syncs
- optional immediate sync mode
- concurrency limits
- graceful shutdown
- job tracking model and status exposure
- production-grade structured logging

Ready for Task 6 (error/security hardening).
