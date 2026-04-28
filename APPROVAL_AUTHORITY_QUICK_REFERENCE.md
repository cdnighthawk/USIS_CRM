# Approval Authority System - Quick Reference

## What Was Implemented

A complete **approval authority management system** that assigns approval categories and dollar limits to team members. Different users can approve different types and values of estimates.

## Key Features

✅ **5 Approval Categories**
- STANDARD: Normal estimate approvals
- BUDGET: Budget override approvals  
- TECHNICAL: Technical review approvals
- SCHEDULE: Schedule impact approvals
- HIGH_VALUE: High value estimate (>$100K) approvals

✅ **Admin Control Panel**
- Manage user approval authorities
- Set approval limits per category per user
- Option for unlimited authority
- Add notes/restrictions for each authority

✅ **Automatic Validation**
- When approving an estimate, system validates:
  - User has authority for that approval category
  - Estimate value does not exceed user's limit
- Rejects approval with detailed error message if limits exceeded

✅ **Estimate Categorization**
- Each estimate gets an approval category
- Default: STANDARD
- Editable in Properties tab
- Shown with category chip in status display

## Backend Files Created

```
usis-crm/backend/core/approval_authority/
├── __init__.py (Blueprint export)
└── routes.py (CRUD endpoints + validation logic)
```

## Frontend Files Created

```
usis-crm/frontend/src/components/
└── ApprovalAuthorityManagement.tsx (Admin UI for managing authorities)
```

## Modified Files

- `usis-crm/backend/app.py` - Registered new blueprint
- `usis-crm/backend/core/estimates/routes.py` - Added authority checks to approval endpoint
- `usis-crm/frontend/src/components/EstimateTab.tsx` - Added approval_category field + UI

## API Endpoints

### List Authorities
```
GET /api/approval-authority
Admin only - Lists all configured authorities
```

### Get User Authorities
```
GET /api/approval-authority/user/<user_id>
Lists authorities for a specific user
```

### Get Categories
```
GET /api/approval-authority/categories
Returns available approval categories
```

### Create/Update Authority
```
POST /api/approval-authority
{
  "user_id": 2,
  "approval_category": "HIGH_VALUE",
  "approval_limit": 500000,
  "is_unlimited": false,
  "notes": "Optional notes"
}
```

### Check Authority
```
GET /api/approval-authority/check-authority/<user_id>/<category>/<value>
Returns: {authorized: true/false, message, limit}
```

### Delete Authority
```
DELETE /api/approval-authority/<authority_id>
Admin only
```

## Workflow

### Setup Phase (Admin)
1. Open Approval Authority Management
2. Click "Add Authority"
3. Select user → category → limit
4. Save

### Estimate Phase (Estimator)
1. Create estimate
2. Set value and category in Properties
3. Save estimate

### Approval Phase (Approver)
1. Review estimate
2. Click "Approve" button
3. System checks:
   - Do I have authority for this category?
   - Is the value ≤ my limit?
4. If yes → Approve
5. If no → Get error with limit details

## Database

### New Table
```sql
user_approval_authorities
├── id (primary key)
├── user_id → users(id)
├── approval_category (STANDARD|BUDGET|TECHNICAL|SCHEDULE|HIGH_VALUE)
├── approval_limit ($ amount)
├── is_unlimited (boolean)
├── notes (text)
├── created_at
└── updated_at

Unique: (user_id, approval_category)
```

### Updated Table
```sql
estimates
└── added: approval_category VARCHAR(50) DEFAULT 'STANDARD'
```

## Example Scenarios

### Scenario 1: Standard Approval
```
Estimate: $50,000 (STANDARD)
User: John (authority: STANDARD, limit: $100,000)
Result: ✅ APPROVED (within limit)
```

### Scenario 2: Authority Exceeded
```
Estimate: $600,000 (HIGH_VALUE)
User: Sarah (authority: HIGH_VALUE, limit: $500,000)
Result: ❌ REJECTED
Error: "Exceeds approval limit of $500,000"
```

### Scenario 3: Wrong Category
```
Estimate: $150,000 (BUDGET)
User: Mike (authority: STANDARD only, no BUDGET)
Result: ❌ REJECTED
Error: "No approval authority for BUDGET"
```

### Scenario 4: Unlimited Authority
```
Estimate: $10,000,000 (HIGH_VALUE)
User: CEO (authority: HIGH_VALUE, unlimited)
Result: ✅ APPROVED (unlimited authority)
```

## How to Integrate ApprovalAuthorityManagement Component

The component is ready to use. Add to your admin dashboard or settings page:

```tsx
import ApprovalAuthorityManagement from './components/ApprovalAuthorityManagement';

// In your admin page:
<ApprovalAuthorityManagement />
```

## Security

- All endpoints require authentication (token_required)
- Authority management is admin-only
- User cannot approve outside their authorized categories/limits
- Validation happens on backend (not just frontend)
- Unique constraint prevents duplicate authorities

## Troubleshooting

### "User has no approval authority for X"
- User doesn't have an authority record for that category
- Admin needs to create authority in ApprovalAuthorityManagement

### "Estimate value exceeds your approval limit"
- User's limit is too low for this estimate
- Either increase user's limit or escalate to different approver

### Approval category not showing up
- Make sure backend restarted (tables auto-created on startup)
- Check that estimate has approval_category column

## Next Steps (Optional)

Consider adding:
1. **Multi-level approvals**: Chain of approval (Manager → Director → VP)
2. **Time-based authority**: Validity periods for approvals
3. **Project-specific limits**: Different limits per project
4. **Approval history**: Log all approval checks
5. **Auto-escalation**: Alert when limit exceeded
6. **Delegation**: Temporary authority transfer
