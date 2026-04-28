# Approval Categories & User Authority Assignment System

## Overview
Implemented a complete approval authority management system that allows administrators to assign approval categories and dollar value limits to individual users. This enables hierarchical approval workflows where different team members have different approval authority based on estimate category and value.

## Components Created

### 1. Backend Module: `core/approval_authority`

**File**: `usis-crm/backend/core/approval_authority/routes.py`

#### Database Table: `user_approval_authorities`
- **user_id** (FK to users): The user being granted authority
- **approval_category** (VARCHAR): Type of approval (STANDARD, BUDGET, TECHNICAL, SCHEDULE, HIGH_VALUE)
- **approval_limit** (NUMERIC): Maximum dollar value user can approve (0 = unlimited)
- **is_unlimited** (BOOLEAN): Flag for unlimited authority
- **notes** (TEXT): Optional notes about the authority
- **Unique Constraint**: (user_id, approval_category) - each user can only have one authority level per category

#### Approval Categories
- **STANDARD**: Standard estimate approvals
- **BUDGET**: Budget/contract override approvals
- **TECHNICAL**: Technical/scope review approvals
- **SCHEDULE**: Schedule impact approvals
- **HIGH_VALUE**: High value estimates (>$100K)

#### API Endpoints

**GET `/api/approval-authority`** (Admin only)
- List all approval authorities configured in the system
- Returns: Array of authority records with user, category, limit, and notes

**GET `/api/approval-authority/user/<user_id>`** (Any authenticated user)
- Get approval authorities for a specific user
- Returns: Array of user's authority records

**GET `/api/approval-authority/categories`** (Any authenticated user)
- Get list of available approval categories
- Returns: Array of `{key, label}` objects

**POST `/api/approval-authority`** (Admin only)
- Create new approval authority for a user
- Body: `{user_id, approval_category, approval_limit, is_unlimited, notes}`
- Supports upsert (creates or updates if category already exists)

**PUT `/api/approval-authority/<authority_id>`** (Admin only)
- Update an existing approval authority
- Body: `{approval_limit, is_unlimited, notes}`
- Returns: Updated authority record

**DELETE `/api/approval-authority/<authority_id>`** (Admin only)
- Delete an approval authority

**GET `/api/approval-authority/check-authority/<user_id>/<category>/<value>`** (Any authenticated user)
- Check if a specific user has authority to approve an estimate
- Returns: `{authorized, category, value, limit, is_unlimited, message}`

### 2. Enhanced Estimate Approval Endpoint

**File**: `usis-crm/backend/core/estimates/routes.py`

**POST `/api/estimates/<estimate_id>/approval`** (Updated)

#### New Validation Logic
When a user attempts to approve an estimate:
1. **Fetch Estimate**: Get estimated_value and approval_category
2. **Check Authority**: Query user_approval_authorities table
3. **Validate Limit**: 
   - If user has no authority for that category → **403 Forbidden**
   - If estimate value exceeds user's limit → **403 Forbidden** with details about the limit
4. **Allow or Deny**: Only approve if user is authorized

#### Response Format on Authority Violation
```json
{
  "success": false,
  "error": "Estimate value ($150,000.00) exceeds your approval limit of $100,000.00 for HIGH_VALUE",
  "exceed_authority": true,
  "user_limit": 100000,
  "estimate_value": 150000
}
```

### 3. Estimate Tab Enhancement

**File**: `usis-crm/frontend/src/components/EstimateTab.tsx`

#### New Field in EstimateRecord Interface
```typescript
approval_category?: string;
```

#### Default Value
All new estimates default to `'STANDARD'` category.

#### UI Elements Added
1. **Approval Category Dropdown** in Properties tab
   - Located next to "Outcome State" field
   - Options: STANDARD, BUDGET, TECHNICAL, SCHEDULE, HIGH_VALUE
   - Editable before submission

2. **Approval Category Chip** in Status Display
   - Shows current category inline with submission state
   - Uses outlined variant to differentiate from status chip

### 4. Approval Authority Management UI

**File**: `usis-crm/frontend/src/components/ApprovalAuthorityManagement.tsx` (New Component)

#### Features
- **Admin-Only Access**: Only administrators can see and modify approval authorities
- **User List**: View all configured approval authorities across the system
- **Add Authority**: Create new approval authority for a user
- **Edit Authority**: Modify approval limits and notes
- **Delete Authority**: Remove user authority
- **Unlimited Option**: Allow users to have unlimited approval authority

#### UI Components
1. **Authorities Table**
   - Shows User (email + name), Category, Limit, Notes
   - Shows "Unlimited" badge for unlimited authorities
   - Format: `$X,XXX.XX` for numeric limits

2. **Add/Edit Dialog**
   - User selector (dropdown of all users)
   - Category selector (from approval categories)
   - Limit input (numeric, disabled if unlimited)
   - Unlimited toggle switch
   - Notes field (multi-line)
   - Auto-formats limits as currency

3. **Delete Confirmation**
   - Confirms deletion with warning about approval impacts

#### Integration Points
- Uses existing `usersApi.list()` for user data
- Calls `/api/approval-authority` endpoints
- Respects Bearer token authentication
- Provides success/error feedback

## Database Schema Changes

### Estimates Table
Added column:
```sql
ALTER TABLE estimates
ADD COLUMN approval_category VARCHAR(50) NOT NULL DEFAULT 'STANDARD'
```

### New Table
```sql
CREATE TABLE user_approval_authorities (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    approval_category VARCHAR(50) NOT NULL,
    approval_limit NUMERIC(14,2) NOT NULL DEFAULT 0,
    is_unlimited BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, approval_category)
)
```

## Backend Integration

### app.py Updates
- Imports approval_authority blueprint from `core.approval_authority`
- Registers blueprint with Flask app
- Calls `ensure_approval_authority_tables()` during startup

### Approval Endpoint Logic
```python
# When POST /api/estimates/<id>/approval with action="approve":
1. Fetch estimate (get estimated_value and approval_category)
2. If action == "approve":
   - Ensure approval authority tables exist
   - Query user_approval_authorities for user + category
   - If no record found → return 403 error
   - If estimate_value > approval_limit (and not unlimited) → return 403 error
   - Otherwise → proceed with approval
3. Update estimate with approval metadata
4. Return updated estimate
```

## Usage Workflow

### 1. Administrator Sets Up Approval Authorities
1. Navigate to Approval Authority Management (new component)
2. Click "Add Authority"
3. Select user
4. Select approval category
5. Enter approval limit ($) or enable "Unlimited Authority"
6. Save

### 2. Creating Estimates with Categories
1. Create estimate in EstimateTab
2. Set Approval Category in Properties tab
3. Set estimated value
4. Save estimate

### 3. Requesting Approval
1. User submits estimate for approval
2. Estimate locked to revision once approved (auto-revision on edit)

### 4. Approving Estimates
1. Approver clicks "Approve" button
2. Backend validates:
   - User has authority for this category
   - Estimate value ≤ user's approval limit
3. If validation passes → Approve
4. If validation fails → Show error message with limit details

## Error Handling

### Authority Check Failures
```json
{
  "success": false,
  "error": "User has no approval authority for BUDGET estimates",
  "authorized": false
}
```

### Value Exceeded
```json
{
  "success": false,
  "error": "Estimate value ($500,000.00) exceeds your approval limit of $250,000.00 for HIGH_VALUE",
  "exceed_authority": true,
  "user_limit": 250000,
  "estimate_value": 500000
}
```

## Security & Validation

- ✅ Admin-only endpoint access (token_required + _require_admin)
- ✅ User ID validation (checks user exists before creating authority)
- ✅ Category validation (must be valid approval category)
- ✅ Limit validation (must be >= 0)
- ✅ Unique constraint on user + category combination
- ✅ Authority check on estimate approval (prevents unauthorized approvals)
- ✅ Auto-migration: Tables created on backend startup

## Testing Endpoints

### Create Approval Authority
```bash
curl -X POST http://localhost:5000/api/approval-authority \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": 2,
    "approval_category": "HIGH_VALUE",
    "approval_limit": 500000,
    "is_unlimited": false,
    "notes": "Project manager - high value estimates"
  }'
```

### Check Authority Before Approval
```bash
curl http://localhost:5000/api/approval-authority/check-authority/2/HIGH_VALUE/450000 \
  -H "Authorization: Bearer <token>"
```

### List All Authorities
```bash
curl http://localhost:5000/api/approval-authority \
  -H "Authorization: Bearer <token>"
```

## Frontend Integration Notes

- ApprovalAuthorityManagement component is standalone and can be added to any admin dashboard
- Uses Material-UI components matching existing design system
- Follows USIS color scheme (Gold #B8860B, Black #1C1C1C)
- Supports inline editing and immediate feedback
- Properly handles loading, saving, and error states

## Future Enhancements

1. **Approval Workflows**: Define multi-level approval chains (e.g., Manager → Director → VP)
2. **Time-Based Limits**: Approval authority valid only during certain dates
3. **Project-Specific Authority**: Limit authority to specific projects
4. **Department-Based Authority**: Assign authority by department
5. **Approval Audit Trail**: Log all approval decisions with authority validation results
6. **Notifications**: Alert when estimate exceeds user's authority
7. **Delegation**: Allow temporary delegation of approval authority
8. **Request for Higher Authority**: Automated escalation when limit exceeded

## Summary

The approval authority system provides:
- **Granular Control**: Different users can approve different types/amounts of estimates
- **Security**: Prevents unauthorized approvals
- **Scalability**: Easy to add new categories or adjust limits
- **Auditability**: Clear record of who approved what
- **Flexibility**: Unlimited or capped authorities per user and category
