# Approval Authority System - Visual Guide

## The Big Picture

```
                    ┌─────────────────────────────────┐
                    │    APPROVAL AUTHORITY SYSTEM    │
                    └─────────────────────────────────┘
                                    │
                    ┌───────────────┼───────────────┐
                    │               │               │
                ┌───▼────┐     ┌───▼────┐     ┌───▼────┐
                │ BACKEND │     │DATABASE│     │FRONTEND│
                └────┬────┘     └────┬────┘     └────┬────┘
                     │               │               │
         ┌───────────┼───────────┐   │   ┌───────────┼──────────────┐
         │           │           │   │   │           │              │
      Routes     Blueprint   Validation │  UI      Interfaces   Components
      └─────┬──────────┬──────────┘   │  └──────┬──────────┬──────────┘
            │          │              │         │          │
         7 APIs    Register       Check limit  Category   Authority
      in module    in app.py      on approval  dropdown   Management
                                                 &chip     component
```

## User Journeys

### Journey 1: Admin Setting Up Approval Authority

```
┌──────────────┐
│ Admin Login  │
└──────┬───────┘
       │
       ▼
┌────────────────────────────────────┐
│ Open Approval Authority Management │  ← ApprovalAuthorityManagement.tsx
└────────────┬───────────────────────┘
             │
             ▼
    ┌────────────────┐
    │ Click "Add"    │
    └────────┬───────┘
             │
             ▼
    ┌─────────────────────┐
    │ Select User: John   │
    └────────┬────────────┘
             │
             ▼
    ┌────────────────────────┐
    │ Select: HIGH_VALUE     │
    └────────┬───────────────┘
             │
             ▼
    ┌───────────────────────────────┐
    │ Set Limit: $250,000           │
    └────────┬──────────────────────┘
             │
             ▼
    ┌─────────────────────┐
    │ Click Save          │
    └────────┬────────────┘
             │
             ▼
┌────────────────────────────────────┐
│ POST /api/approval-authority       │
│ {                                  │
│   user_id: 2,                      │
│   approval_category: "HIGH_VALUE", │
│   approval_limit: 250000,          │
│   is_unlimited: false,             │
│   notes: "..."                     │
│ }                                  │
└────────┬───────────────────────────┘
         │
         ▼
┌────────────────────────────┐
│ Database Insert/Update     │
│ user_approval_authorities  │
└────────┬───────────────────┘
         │
         ▼
┌───────────────────────────┐
│ Authority created! ✓      │
│ Appears in table          │
└───────────────────────────┘
```

### Journey 2: Creating & Setting Category on Estimate

```
┌──────────────────┐
│ Estimator Login  │
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│ Create Estimate  │
└────────┬─────────┘
         │
         ▼
┌────────────────────────────┐
│ Go to Properties Tab       │
└────────┬───────────────────┘
         │
         ▼
┌──────────────────────────────────┐
│ Set: Title, Value ($150,000)     │
└────────┬─────────────────────────┘
         │
         ▼
┌──────────────────────────────────┐
│ Set: Approval Category Dropdown  │  ← NEW FIELD
│                                  │
│ ┌──────────────────────────────┐ │
│ │ ▼ Approval Category          │ │
│ ├──────────────────────────────┤ │
│ │ ◉ STANDARD                   │ │
│ │ ○ BUDGET                     │ │
│ │ ○ TECHNICAL                  │ │
│ │ ○ SCHEDULE                   │ │
│ │ ○ HIGH_VALUE                 │ │
│ └──────────────────────────────┘ │
│                                  │
│ (Select HIGH_VALUE)              │
└────────┬──────────────────────────┘
         │
         ▼
┌──────────────────┐
│ Click Save       │
└────────┬─────────┘
         │
         ▼
┌──────────────────────────┐
│ Estimate Saved with:     │
│ ├─ Value: $150,000       │
│ ├─ Category: HIGH_VALUE  │ ← Locked in
│ └─ Status: DRAFT         │
└──────────────────────────┘
```

### Journey 3: Approving an Estimate

```
┌──────────────────┐
│ Approver Login   │
│ (John, limit     │
│  $250K HIGH_VALUE)
└────────┬─────────┘
         │
         ▼
┌──────────────────────────┐
│ Open Estimate to Review  │
│ ├─ Value: $150,000       │
│ ├─ Category: HIGH_VALUE  │
│ └─ Status: SUBMITTED     │
└────────┬─────────────────┘
         │
         ▼
┌──────────────────┐
│ Click Approve    │
└────────┬─────────┘
         │
         ▼
┌────────────────────────────────┐
│ POST /api/estimates/123/approval│
│ {                              │
│   action: "approve",           │
│   notes: "..."                 │
│ }                              │
└────────┬───────────────────────┘
         │
         ▼
┌───────────────────────────────────┐
│ BACKEND VALIDATION               │
├───────────────────────────────────┤
│                                   │
│ 1. Get estimate data              │
│    ├─ value: 150000              │
│    └─ category: HIGH_VALUE        │
│                                   │
│ 2. Query user_approval_authorities│
│    WHERE user_id = John AND       │
│    category = "HIGH_VALUE"        │
│    → Found! limit: 250000         │
│                                   │
│ 3. Check: 150000 ≤ 250000?       │
│    → YES! ✓                       │
│                                   │
│ 4. Proceed with approval          │
│    UPDATE estimates SET:          │
│    ├─ submission_state = APPROVED │
│    ├─ approved_by = John's ID     │
│    ├─ approved_at = NOW()         │
│    └─ create new revision         │
│                                   │
└────────┬────────────────────────┘
         │
         ▼
┌────────────────────────────┐
│ 200 OK                     │
│ Estimate APPROVED! ✓       │
│ Status changes to APPROVED │
│ Estimate is now LOCKED     │
│ (Changes create revisions) │
└────────────────────────────┘
```

### Journey 4: Approval Denied (Over Limit)

```
┌──────────────────┐
│ Approver Login   │
│ (Sarah, limit    │
│  $100K HIGH_VALUE)
└────────┬─────────┘
         │
         ▼
┌──────────────────────────┐
│ Open Estimate to Review  │
│ ├─ Value: $200,000       │
│ ├─ Category: HIGH_VALUE  │
│ └─ Status: SUBMITTED     │
└────────┬─────────────────┘
         │
         ▼
┌──────────────────┐
│ Click Approve    │
└────────┬─────────┘
         │
         ▼
┌────────────────────────────────┐
│ POST /api/estimates/456/approval│
│ {                              │
│   action: "approve",           │
│   notes: "..."                 │
│ }                              │
└────────┬───────────────────────┘
         │
         ▼
┌───────────────────────────────────┐
│ BACKEND VALIDATION               │
├───────────────────────────────────┤
│                                   │
│ 1. Get estimate data              │
│    ├─ value: 200000              │
│    └─ category: HIGH_VALUE        │
│                                   │
│ 2. Query user_approval_authorities│
│    WHERE user_id = Sarah AND      │
│    category = "HIGH_VALUE"        │
│    → Found! limit: 100000         │
│                                   │
│ 3. Check: 200000 ≤ 100000?       │
│    → NO! ✗ Over limit            │
│                                   │
│ 4. REJECT approval               │
│    Return 403 Forbidden with msg  │
│                                   │
└────────┬────────────────────────┘
         │
         ▼
┌──────────────────────────────────┐
│ 403 FORBIDDEN                    │
│                                  │
│ ERROR MESSAGE:                   │
│ ───────────────────────────────  │
│ "Estimate value ($200,000.00)   │
│  exceeds your approval limit     │
│  of $100,000.00 for HIGH_VALUE"  │
│                                  │
│ [Suggest escalation to John]     │
└──────────────────────────────────┘
```

## Database Relationships

```
                        ┌──────────────┐
                        │    users     │
                        ├──────────────┤
                        │ id (PK)      │
                        │ email        │
                        │ full_name    │
                        │ role         │
                        └──────┬───────┘
                               │ (1:N)
                               │ [ON DELETE CASCADE]
                               │
                    ┌──────────▼──────────────┐
                    │ user_approval_          │
                    │ authorities            │
                    ├────────────────────────┤
                    │ id (PK)                │
                    │ user_id (FK) ◄─────────┤
                    │ approval_category      │
                    │ approval_limit ($)     │
                    │ is_unlimited (bool)    │
                    │ notes                  │
                    │ created_at             │
                    │ updated_at             │
                    │ UNIQUE(user_id,        │
                    │        category)       │
                    └────────────────────────┘
```

## State Machine

```
Estimate States with Approval Authority

                    ┌─────────────────────────────────┐
                    │ DRAFT                           │
                    │ (No approval needed)            │
                    └────────────┬────────────────────┘
                                 │
                         (Save as SUBMITTED)
                                 │
                    ┌────────────▼────────────────────┐
                    │ SUBMITTED                       │
                    │ (Awaiting approval)             │
                    │ ┌─────────────────────────────┐ │
                    │ │ Approval Authority Check:   │ │
                    │ │ • User authority exists?    │ │
                    │ │ • Value ≤ limit?            │ │
                    │ └─────────────────────────────┘ │
                    └───────┬──────────────┬───────────┘
                            │              │
                  (Approve) │              │ (Reject)
                            │              │
                ┌───────────▼──┐  ┌───────▼──────────┐
                │ APPROVED      │  │ REJECTED         │
                │ • Locked      │  │ • Can resubmit   │
                │ • If edited   │  │ • Can revise     │
                │   → new rev   │  └──────────────────┘
                │ • Auto-rev    │
                │   snapshot    │
                └───────────────┘
```

## Component Tree

```
App
├── EstimateTab
│   ├── Properties Tab (MODIFIED)
│   │   ├── Approval Category Dropdown (NEW)
│   │   │   └── Options: STANDARD, BUDGET, TECHNICAL, SCHEDULE, HIGH_VALUE
│   │   └── Approval Category Chip (NEW)
│   ├── Approve/Reject Buttons
│   └── Approval Notes Field
│
└── ApprovalAuthorityManagement (NEW)
    ├── Admin Check
    ├── Authorities Table
    │   ├── User column
    │   ├── Category column
    │   ├── Limit column
    │   ├── Notes column
    │   └── Actions (Edit, Delete)
    ├── Add Button
    ├── Add/Edit Dialog
    │   ├── User Dropdown
    │   ├── Category Dropdown
    │   ├── Limit Input
    │   ├── Unlimited Toggle
    │   └── Notes Field
    └── Delete Confirmation
```

## Data Flow

```
┌─────────────────────────────────────────┐
│         FRONTEND (React/TypeScript)      │
├─────────────────────────────────────────┤
│                                         │
│ ApprovalAuthorityManagement.tsx ◄──┐   │
│                                    │   │
│ Form Data:                         │   │
│ • user_id                          │   │
│ • approval_category                │   │
│ • approval_limit                   │   │
│ • is_unlimited                     │   │
│ • notes                            │   │
│                                    │   │
└────────────────┬────────────────────────┘
                 │
        HTTP Requests (JSON)
                 │
    ┌────────────▼─────────────────────┐
    │  API ENDPOINTS                   │
    ├──────────────────────────────────┤
    │                                  │
    │ POST /api/approval-authority     │
    │ PUT /api/approval-authority/<id> │
    │ GET /api/approval-authority      │
    │ DELETE /api/approval-authority   │
    │ GET /api/approval-authority/...  │
    │                                  │
    └────────────┬──────────────────────┘
                 │
        ┌────────▼────────────────────┐
        │  BACKEND (Python/Flask)     │
        ├─────────────────────────────┤
        │                             │
        │ routes.py                   │
        │ ├─ Validation               │
        │ ├─ DB Operations            │
        │ └─ Error Handling           │
        │                             │
        └────────┬────────────────────┘
                 │
        ┌────────▼───────────────────┐
        │   DATABASE (PostgreSQL)    │
        ├────────────────────────────┤
        │                            │
        │ user_approval_authorities  │
        │ • Lookup by user+category  │
        │ • Check limits             │
        │ • Validate values          │
        │                            │
        └────────────────────────────┘
```

---

This system ensures that:
✅ Only authorized users can approve specific categories
✅ Users can't exceed their dollar limits
✅ Everything is validated on the backend
✅ Clear error messages guide users
✅ Full audit trail via timestamps
