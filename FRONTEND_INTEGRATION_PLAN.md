# Frontend to Backend Integration Plan

## Current State Analysis

### Mock Data Usage
- **ActiveProjects.tsx** (Lines 143-225): Mock fallback for 3 sample projects when API fails
- **ProjectDetails.tsx** (Lines 161-197): Mock fallback for 1 sample project when API fails
- **Estimates.tsx**: Has functional "New Estimate" form but needs real project data

### API Service Structure (api.ts)
- **Existing methods:**
  - `getProjects()` → `/api/projects` (General projects list)
  - `getLeads(filters)` → `/api/projects/leads` (Filtered projects with optional client/trade filters)
  - `getProjectDetails(id)` → `/api/projects/{id}` (Individual project details)
  - `getEstimates()` → `/api/estimates`
  - `createEstimate()` → `POST /api/estimates`

### Backend Status
- ✅ Flask server running on port 5000
- ✅ 74 real projects loaded in PostgreSQL
- ✅ New API endpoints created under `core.projects` and `core.estimates`
- ✅ Endpoints: `/api/projects`, `/api/projects/{id}`, `/api/projects/{id}/leads`

## Data Flow Mapping

### Current Mock Data Structure (WonProject interface in ActiveProjects.tsx)
```typescript
{
  id: number
  projectNumber: string
  projectName: string
  clientName: string
  submissionState: string
  status?: string
  priority: string
  dueDate: string
  estimatedValue: number
  winProbability: number
  location: string
  locationCity: string
  locationState: string
  trade: string
  marketSector: string
  architect: string
  engineer: string
  createdAt: string
  activeConstruction?: boolean
  assignedEstimator?: string
}
```

### Real Database Fields (from backend schema)
```
id, project_number, project_name, client_name, location, 
location_city, location_state, trade, market_sector, architect, 
engineer, estimated_value, due_date, status, submission_state, 
outcome_state, win_probability, assigned_estimator, priority,
created_at, updated_at
```

## Changes Required

### 1. ActiveProjects.tsx
- **Change:** Replace `api.getLeads()` call with `api.getProjects()` 
- **Map fields:** Convert snake_case database fields to camelCase for UI
- **Remove mock data** once backend connection verified
- **Update fetch logic** to handle the 74 real projects

### 2. ProjectDetails.tsx
- **Change:** Use real project ID from URL parameter to fetch via `api.getProjectDetails(id)`
- **Map fields:** Ensure database field names match component expectations
- **Remove mock data** once backend connection verified

### 3. Estimates.tsx (Component Review)
- **Review:** Check if it properly associates new estimates with selected project
- **Connect:** Ensure new estimates POST to real backend endpoint

### 4. API Service Enhancements (if needed)
- **Add field mapping utility:** Convert snake_case to camelCase for consistency
- **Add error handling:** Proper fallback vs permanent error distinction
- **Add loading states:** Ensure UI feedback during API calls

## Next Steps
1. Review and update ActiveProjects.tsx to use real project data
2. Review and update ProjectDetails.tsx for real project details
3. Test frontend-backend integration with actual data
4. Verify all 74 projects display correctly
5. Test estimate creation and persistence
6. Optimize filtering and pagination
