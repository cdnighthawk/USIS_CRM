# Takeoff Database Integration Proposal

## Purpose

This document proposes a company-wide takeoff data model for USISPDF / DPF Viewer. It is based on the current drawing takeoff implementation and is intended to close the gaps between local drawing annotations, estimate assignment, and a centralized takeoff database.

## Current state

Today, takeoffs are saved as drawing-scoped records with fields such as:

- drawing and project identity
- estimate assignment
- job cost code
- takeoff type
- quantity and unit
- description and notes
- geometry JSON
- page number
- material item code
- created metadata

That is enough for viewer persistence and estimate import, but not enough for durable company database synchronization.

## Main gaps

Missing or incomplete fields for enterprise integration:

- databaseId
- sourceSystem
- sourceRecordId
- lastSyncedAt
- syncStatus
- syncError
- externalUpdatedAt
- version or revision tracking
- unified measurement identifiers across systems
- canonical estimate item mapping history
- soft-delete / archive state

## Proposed model

### 1) takeoff_sessions
A session is the container for one drawing / page / user takeoff workflow.

Recommended fields:

- id
- company_id
- project_id
- drawing_id
- page_number
- name
- scale_factor
- scale_unit
- status
- created_by
- created_at
- updated_at

Purpose:
- groups all measurements captured on one drawing page or takeoff session
- stores calibration and workflow context

### 2) takeoff_items
Each measured object on the drawing.

Recommended fields:

- id
- company_id
- project_id
- drawing_id
- takeoff_session_id
- database_id
- source_system
- source_record_id
- external_updated_at
- last_synced_at
- sync_status
- sync_error
- version_number
- estimate_id
- estimate_item_id
- job_cost_code_id
- material_item_code
- type
- quantity
- unit
- description
- notes
- geometry
- formula
- page_number
- label
- location
- color
- is_active
- is_deleted
- created_by
- created_at
- updated_by
- updated_at

Purpose:
- holds the canonical takeoff measurement record
- supports syncing with a company takeoff database
- supports estimate assignment and cost-code mapping

### 3) takeoff_measurement_points
Optional normalized child table for geometry if the company wants relational point storage instead of only JSON.

Recommended fields:

- id
- takeoff_item_id
- point_index
- x
- y
- point_type
- created_at

Purpose:
- supports geometry versioning, auditing, and downstream reprojection
- can be skipped if JSON geometry remains the only source of truth

### 4) takeoff_sync_log
Audit trail for synchronization events.

Recommended fields:

- id
- takeoff_item_id
- action
- source_system
- source_record_id
- sync_status
- request_payload
- response_payload
- error_message
- created_at
- created_by

Purpose:
- tracks every sync/import/export attempt
- helps diagnose integration issues

### 5) takeoff_estimate_mappings
A bridge table for many-to-many estimate usage.

Recommended fields:

- id
- takeoff_item_id
- estimate_id
- estimate_item_id
- quantity_used
- mapping_notes
- created_at

Purpose:
- supports partial allocation of one takeoff across multiple estimate items
- keeps estimate history traceable

## Recommended field behavior

### database_id
The authoritative company database identifier.

- required once the takeoff is synced to the company system
- null before first sync
- should never be reused for a different logical takeoff

### last_synced_at
Timestamp of the most recent successful sync.

- update only after a confirmed push/pull
- should be null for local-only takeoffs

### sync_status
Suggested values:

- local
- pending
- synced
- modified_local
- conflict
- error
- archived

### source_system
Suggested values:

- usispdf
- company_db
- procore
- planswift
- manual

### source_record_id
External system record key used by the source system.

## Mapping from current fields

Current field -> proposed field mapping:

- `estimate_id` -> keep as estimate link
- `job_cost_code_id` -> keep as company cost-code link
- `material_item_code` -> keep, but prefer a normalized material master ID later
- `quantity` -> keep
- `unit` -> keep
- `description` -> keep
- `notes` -> keep
- `geometry` -> keep, optionally normalize into point tables
- `page_number` -> keep
- `created_by` / `created_at` -> keep
- `formula` -> keep inside JSON unless formulas become reportable entities

## Suggested sync workflow

1. User creates or edits a takeoff in the viewer.
2. Local record is saved immediately.
3. Sync adapter marks the takeoff as pending.
4. Adapter pushes changes to company DB.
5. External database returns a stable databaseId.
6. Record is updated with lastSyncedAt, syncStatus = synced, and externalUpdatedAt.
7. If a conflict occurs, syncStatus = conflict and the record remains editable locally.

## Suggested API additions

To support the company database integration cleanly, the backend should eventually expose:

- GET /takeoffs/{id}/sync-status
- POST /takeoffs/{id}/sync
- POST /takeoffs/bulk-sync
- POST /takeoffs/{id}/link-estimate
- POST /takeoffs/{id}/unlink-estimate
- POST /takeoffs/{id}/archive

## Implementation guidance

Best path:

1. Keep the current viewer workflow unchanged.
2. Add database_id, sync_status, and last_synced_at to the takeoff table.
3. Add sync logging before adding more relational normalization.
4. Add estimate mapping history next.
5. Normalize geometry only if reporting or API portability requires it.

## Notes on the current app

The current viewer already captures the most important operational fields:

- drawing context
- estimate assignment
- job cost code
- takeoff type
- geometry
- quantity
- unit
- notes
- material item code

So the next step is not to redesign the entire viewer. It is to layer sync metadata and integration keys onto the existing model.

## Bottom line

The minimum viable company takeoff database integration should add:

- database_id
- source_system
- source_record_id
- last_synced_at
- sync_status
- sync_error
- external_updated_at
- estimate_item_id mapping

That is the smallest set needed to make takeoffs traceable across systems without breaking the current viewer workflow.
