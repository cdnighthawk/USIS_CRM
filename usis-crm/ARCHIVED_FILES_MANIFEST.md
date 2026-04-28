# Archived Files Manifest

**Date:** March 23, 2026  
**Purpose:** Clean up project by moving unused/test files to organized archive structure

## Archive Structure

```
archived/
├── buildingconnected-integration/  (31 files)
├── documentation/                   (10 files)
├── root-level/                      (14 files)
├── test-files/                      (3 files)
├── logs/                            (9 files)
├── integrations/                    (moved folder)
├── json-test-data/                  (moved folder)
└── [existing components/]           (39 frontend component files)
```

## What Was Archived

### BuildingConnected Integration (49 files)
**Reason:** BC API integration testing suite - no longer actively used

**Python Test Scripts (33):**
- `bc_api_*.py` - API testing and diagnostics
- `bc_oauth_*.py` - OAuth token exchange tests
- `bc_opportunities_*.py` - Data fetching and filtering
- `bc_patch_*.py` - PATCH request testing
- `bc_projects_*.py` - Project API testing
- `bc_submission_*.py` - Submission workflow testing
- `bc_token_*.py` - Token management
- `bc_write_*.py` - Write operation testing
- `bc_polling_service.py` - Background polling service
- `debug_bc_api.py`, `setup_bc_integration.py` - Setup and debugging

**Test Data (14):**
- 10 JSON files with dated opportunity/lead snapshots
- 4 other test data files

**Documentation (2):**
- `bc_success_logging_schema.sql` - Logging schema

### Old Documentation (10 files)
**Reason:** Superseded by current implementation

**Root Level:**
- `COMPONENT_FUNCTIONALITY_ANALYSIS.md`
- `CRM_ENHANCEMENT_PLAN.md`
- `FRONTEND_INTEGRATION_PLAN.md`
- `FRONTEND_BACKEND_INTEGRATION_COMPLETE.md`
- `USMA_COLOR_SCHEME_ANALYSIS.md`
- `USMA_IMPLEMENTATION_GUIDE.md`

**BuildingConnected Integration Docs:**
- `API_ACCESS_ISSUE_RESOLUTION.md`
- `BC_INTEGRATION_GUIDE.md`
- `BC_INTEGRATION_IMPLEMENTATION.md`
- `BC_PATCH_*.md` (4 files)
- `DEFAULT_CREDENTIALS.md`
- `REDIRECT_URI_GUIDE.md`

### Root-Level Test Files (14 files)
**Reason:** Old/duplicate sample data and test scripts

- `load-sample.js`, `load-sample.py` - Old data loading (replaced by `load_sample_projects.py`)
- `test_db_connection.py` - Database connection test
- `test_leads.csv` - Test data
- `test-server.js` - Old test server
- `projects_schema.csv` - Duplicate of SQL schema
- `leads_data.sql` - Old sample data
- `Get-CRMColumns.ps1` - Administrative script
- + 6 docs listed above

### Additional Test Files (3 files)
**Location:** `usis-crm/archived/test-files/`
- `all_74_opportunities.sql` - Old opportunity dump
- `generate_upsert_sql.py` - Old data generation script
- `lead project details.txt` - Text notes

### Logs Directory (9 files)
**Location:** `usis-crm/archived/logs/`
- BuildingConnected API logs
- Error and success logs
- Log backups

### Integrations Folder
**Location:** `usis-crm/archived/integrations/`
- Integration test/demo files

### JSON Test Data
**Location:** `usis-crm/archived/json-test-data/`
- Legacy JSON test data directory

## Current Active Files

### Root Level (`d:\CRM-New`)
✅ `.venv/` - Python virtual environment
✅ `.vite/` - Vite cache
✅ `node_modules/` - Node dependencies
✅ `package.json`, `package-lock.json` - Node package config
✅ `usma-theme.css` - Active design theme
✅ `migrations/` - Database migrations
✅ `usis-crm/` - Main project folder
✅ `load_sample_projects.py` - **Current** sample data loader

### Project Root (`d:\CRM-New\usis-crm`)
✅ `backend/` - Python Flask backend
✅ `frontend/` - React TypeScript frontend
✅ `.env` - Environment configuration
✅ `README.md` - Main documentation
✅ `DEVELOPMENT.md` - Development guide
✅ `PROJECT_SUMMARY.md` - Project overview
✅ `IMPLEMENTATION_COMPLETE.md` - Implementation notes
✅ `requirements.txt` - Python dependencies

### Frontend Components (39 files)
Located in `archived/` (old component versions):
- These are archived previous versions kept for reference

## How to Restore

If you need any archived files:
1. Navigate to `usis-crm/archived/`
2. Find the appropriate subfolder
3. Copy/move the file back to its original location

## Benefits

- **Cleaner workspace** - Removed ~80 test/old files from active directories
- **Organized archive** - Categorized by purpose for easy reference
- **Faster navigation** - Main project directories are less cluttered
- **Clear separation** - Test/deprecated code is clearly separated from active code

## Notes

- No active/production code was removed
- All BuildingConnected integration is preserved in case needed for reference
- Database migrations are preserved and unchanged
- All current project dependencies remain intact
