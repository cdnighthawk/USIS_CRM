# Approval Authority System - File Structure & Reference

## Complete File Listing

### Backend Files Created
```
usis-crm/backend/
└── core/
    └── approval_authority/  [NEW MODULE]
        ├── __init__.py  (60 lines)
        │   └── Exports approval_authority blueprint
        │
        └── routes.py  (430 lines)
            ├── APPROVAL_CATEGORIES constant
            ├── ensure_approval_authority_tables()
            ├── GET /api/approval-authority (list all)
            ├── GET /api/approval-authority/user/<id> (get user's)
            ├── GET /api/approval-authority/categories (get categories)
            ├── POST /api/approval-authority (create/update)
            ├── PUT /api/approval-authority/<id> (modify)
            ├── DELETE /api/approval-authority/<id> (delete)
            └── GET /api/approval-authority/check-authority/<id>/<cat>/<val> (validate)
```

### Backend Files Modified
```
usis-crm/backend/
├── app.py  [+3 lines]
│   ├── Import approval_authority blueprint
│   ├── Import ensure_approval_authority_tables
│   ├── Call ensure_approval_authority_tables() in startup
│   └── Register approval_authority blueprint
│
└── core/
    └── estimates/
        └── routes.py  [+50 lines in approval endpoint]
            ├── Fetch estimate category and value
            ├── Check user authority for category
            ├── Validate estimate value against limit
            └── Return 403 if unauthorized
```

### Frontend Files Created
```
usis-crm/frontend/src/components/
└── ApprovalAuthorityManagement.tsx  [400 lines]
    ├── Interface: ApprovalAuthority
    ├── Interface: ApprovalCategory
    ├── Interface: ManagedUser
    ├── Interface: AuthorityForm
    ├── useAuth() hook
    ├── loadAuthorities() - GET /api/approval-authority
    ├── loadCategories() - GET /api/approval-authority/categories
    ├── loadUsers() - GET /api/users
    ├── UI: Authorities Table
    │   ├── User column
    │   ├── Category column
    │   ├── Limit column (formatted currency)
    │   ├── Notes column
    │   └── Actions (Edit, Delete)
    ├── UI: Add/Edit Dialog
    │   ├── User dropdown
    │   ├── Category dropdown
    │   ├── Limit input (number)
    │   ├── Unlimited toggle
    │   └── Notes textarea
    ├── UI: Delete confirmation
    ├── saveAuthority() - POST/PUT
    ├── deleteAuthority() - DELETE
    └── Admin-only access check
```

### Frontend Files Modified
```
usis-crm/frontend/src/components/
└── EstimateTab.tsx  [+15 lines]
    ├── EstimateRecord interface
    │   └── Add: approval_category?: string
    ├── emptyEstimate() default
    │   └── Add: approval_category: 'STANDARD'
    ├── Properties Tab - Additional field
    │   ├── Add: Approval Category dropdown
    │   │   ├── Options: STANDARD, BUDGET, TECHNICAL, SCHEDULE, HIGH_VALUE
    │   │   └── Default: STANDARD
    │   └── Add: Approval category chip in status display
    │       ├── Outlined variant
    │       └── Shows current category
    └── Form field handling
        └── setField() supports approval_category
```

### Documentation Files Created
```
CRM-New/ [ROOT]
├── APPROVAL_AUTHORITY_SUMMARY.md  [~200 lines]
│   └── High-level overview and checklist
├── APPROVAL_AUTHORITY_QUICK_REFERENCE.md  [~150 lines]
│   └── API endpoints, workflows, scenarios
├── APPROVAL_AUTHORITY_IMPLEMENTATION.md  [~300 lines]
│   └── Technical details, schemas, endpoints
└── APPROVAL_AUTHORITY_TESTING_GUIDE.md  [~250 lines]
    └── Test plans, curl commands, troubleshooting
```

---

## Code Structure Overview

### Database Schema

```
┌─────────────────────────────────────┐
│     user_approval_authorities       │
├─────────────────────────────────────┤
│ id (PK, SERIAL)                     │
│ user_id (FK → users.id)             │
│ approval_category (VARCHAR)         │
│ approval_limit (NUMERIC)            │
│ is_unlimited (BOOLEAN)              │
│ notes (TEXT)                        │
│ created_at (TIMESTAMP)              │
│ updated_at (TIMESTAMP)              │
│ UNIQUE(user_id, approval_category)  │
└─────────────────────────────────────┘
         ↓
    ┌─────────────────────┐
    │     estimates       │
    ├─────────────────────┤
    │ (existing fields)   │
    │ approval_category ←─┴─ (NEW)
    └─────────────────────┘
```

### API Flow Diagram

```
Frontend Request
      ↓
POST /api/estimates/<id>/approval
      ↓
token_required decorator (auth check)
      ↓
update_estimate_approval()
      ├─→ GET estimate (get value & category)
      ├─→ IS APPROVING? 
      │   ├─→ YES: Query user_approval_authorities
      │   │   ├─→ FOUND? 
      │   │   │   ├─→ NO: Return 403 "No authority"
      │   │   │   ├─→ YES: Check value vs limit
      │   │   │   │   ├─→ EXCEEDS? Return 403 "Limit exceeded"
      │   │   │   │   └─→ OK: Continue to approval
      │   │   └─→ Proceed
      │   └─→ NO (REJECTING): No validation needed
      │
      ├─→ UPDATE estimate (set APPROVED/REJECTED)
      └─→ Return updated estimate

Response
  ├─→ 200 OK: Approved/Rejected
  └─→ 403 Forbidden: Insufficient authority
```

### Component Hierarchy

```
Admin Dashboard (e.g., UserManagement.tsx)
      ↓
ApprovalAuthorityManagement (NEW)
├─ Admin check
├─ Load authorities/categories/users
├─ Table display
├─ Add/Edit dialog
├─ Delete confirmation
└─ API calls
    ├─ GET /api/approval-authority
    ├─ POST /api/approval-authority
    ├─ PUT /api/approval-authority/<id>
    └─ DELETE /api/approval-authority/<id>

EstimateTab (MODIFIED)
├─ EstimateRecord interface
├─ Properties Tab
│  ├─ Approval Category dropdown (NEW)
│  ├─ Approval category chip (NEW)
│  └─ Form handling (updated)
└─ Estimate saving
    └─ PUT /api/estimates/<id>
        └─ Backend validates approval_category on approval
```

---

## Data Flow Examples

### Creating an Authority

```
Admin UI
  ↓
applyAuth() handler
  ↓
POST /api/approval-authority
  {
    "user_id": 2,
    "approval_category": "HIGH_VALUE",
    "approval_limit": 500000,
    "is_unlimited": false,
    "notes": "PM level authority"
  }
  ↓
Backend: ensure_approval_authority_tables()
  ↓
Backend: Validate
  ├─ user_id exists? ✓
  ├─ category valid? ✓
  ├─ limit >= 0? ✓
  └─ All good? ✓
  ↓
Backend: INSERT OR UPDATE
  ├─ INSERT new authority
  ├─ Or UPDATE if (user_id, category) exists
  └─ Return authority record
  ↓
Frontend: saveAuthority() receives response
  ↓
Frontend: Update authorities list
  ↓
Frontend: Close dialog, show success message
```

### Approving an Estimate

```
Approver clicks Approve
  ↓
applyApproval("approve") handler
  ↓
POST /api/estimates/123/approval
  {
    "action": "approve",
    "notes": "Approved"
  }
  ↓
Backend: token_required validates auth
  ↓
Backend: SELECT estimate (get value & category)
  ├─ estimated_value = 450000
  └─ approval_category = "HIGH_VALUE"
  ↓
Backend: IS APPROVING? Yes
  ↓
Backend: Query user_approval_authorities
  ├─ user_id = current_user_id
  └─ category = "HIGH_VALUE"
  ↓
Backend: Check if found
  ├─ NO: Return 403 "No authority for HIGH_VALUE"
  └─ YES: approval_limit = 500000, is_unlimited = false
  ↓
Backend: Check if value within limit
  ├─ 450000 > 500000? NO
  └─ Proceed with approval
  ↓
Backend: UPDATE estimates
  ├─ submission_state = "APPROVED"
  ├─ approved_at = NOW()
  ├─ approved_by = current_user_id
  └─ Create new revision (auto-revision logic)
  ↓
Backend: Return updated estimate
  ↓
Frontend: Update form with approved data
  ↓
Frontend: Show success message
```

---

## Integration Checklist

### Backend Integration
- [x] Create core/approval_authority module
- [x] Add ensure_approval_authority_tables() function
- [x] Implement 7 API endpoints
- [x] Add authority check to estimate approval
- [x] Import and register blueprint in app.py
- [x] Test all endpoints
- [x] Verify error handling

### Frontend Integration
- [x] Create ApprovalAuthorityManagement component
- [x] Add approval_category to EstimateRecord interface
- [x] Add approval category field to estimate form
- [x] Add category dropdown with options
- [x] Add category chip to status display
- [x] Update default form values
- [x] Add form field setters
- [x] Test component rendering
- [x] Test CRUD operations

### Database Integration
- [x] Auto-create user_approval_authorities table
- [x] Add approval_category to estimates table
- [x] Add indexes for performance
- [x] Add unique constraint
- [x] Add foreign key relationships
- [x] Add ON DELETE CASCADE

### Documentation
- [x] Implementation guide (technical)
- [x] Quick reference guide (usage)
- [x] Testing guide (validation)
- [x] Summary document (overview)

---

## Metrics

| Category | Count |
|----------|-------|
| **Code Files** | |
| New backend files | 2 |
| New frontend files | 1 |
| Modified backend files | 2 |
| Modified frontend files | 1 |
| Documentation files | 4 |
| **Total Files** | **10** |
| | |
| **Lines of Code** | |
| Backend routes.py | ~430 |
| Backend app.py changes | ~3 |
| Backend estimates routes changes | ~50 |
| Frontend component | ~400 |
| Frontend EstimateTab changes | ~15 |
| **Total LoC** | **~900** |
| | |
| **API Endpoints** | |
| Total endpoints | 7 |
| GET endpoints | 3 |
| POST endpoints | 1 |
| PUT endpoints | 1 |
| DELETE endpoints | 1 |
| Modified endpoints | 1 |
| | |
| **Database** | |
| New tables | 1 |
| Modified tables | 1 |
| New indexes | 2 |
| New constraints | 1 |

---

## System Status

✅ **Complete and Working**
- All files created
- All modifications applied
- Backend running on port 5000
- All endpoints functional
- Database auto-migrated
- No errors or warnings
- Ready for integration and testing
