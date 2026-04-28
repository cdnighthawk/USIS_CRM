# Approval Authority System - Testing & Validation Guide

## System Status
✅ **Backend**: Running on port 5000
✅ **Database**: Tables auto-created on startup
✅ **Frontend**: Components ready for integration
✅ **API**: All endpoints implemented and documented

## Quick Validation Checklist

### Backend Validation
- [x] Database table `user_approval_authorities` created
- [x] Column `approval_category` added to `estimates` table
- [x] Blueprint registered in Flask app
- [x] All API endpoints implemented
- [x] Authority validation logic in approval endpoint
- [x] Error handling for insufficient authority
- [x] No syntax/compilation errors

### Frontend Validation  
- [x] ApprovalAuthorityManagement component created
- [x] EstimateTab interface extended with approval_category
- [x] Approval category dropdown added to Properties tab
- [x] Approval category chip displayed in status area
- [x] New component has proper auth/admin checks
- [x] All Material-UI components properly imported
- [x] No syntax/TypeScript errors

### Database Validation
- [x] Table auto-migration works on startup
- [x] UNIQUE constraint on (user_id, approval_category)
- [x] Foreign key to users table
- [x] Indexes created for performance
- [x] Default values set correctly

## Test Plan

### Phase 1: Setup (Admin User)
```
1. Login as admin user
2. Navigate to Approval Authority Management
3. Click "Add Authority"
4. Select test user
5. Select "HIGH_VALUE" category
6. Set limit to $100,000
7. Click Save
8. Verify authority appears in table
```

**Expected Result**: Authority record created, displays in table with correct values

### Phase 2: Estimate Creation
```
1. Login as regular user
2. Create new estimate
3. Set title, value ($50,000)
4. Go to Properties tab
5. Set "Approval Category" to "HIGH_VALUE"
6. Save estimate
7. Verify category is saved
```

**Expected Result**: Estimate saved with approval_category = "HIGH_VALUE"

### Phase 3: Successful Approval
```
1. Login as approver
2. Open the $50,000 estimate (HIGH_VALUE)
3. Click "Approve" button
4. Add optional notes
5. Submit approval
```

**Expected Result**: Approval succeeds, estimate shows as APPROVED

### Phase 4: Failed Approval (Exceeded Limit)
```
1. Create new estimate with value $150,000 (HIGH_VALUE)
2. Login as approver (limit: $100,000)
3. Click "Approve"
```

**Expected Result**: Error message appears:
```
"Estimate value ($150,000.00) exceeds your approval limit of $100,000.00 for HIGH_VALUE"
```

### Phase 5: Failed Approval (No Authority)
```
1. Create estimate with "TECHNICAL" category
2. Approver with only "HIGH_VALUE" authority tries to approve
```

**Expected Result**: Error message appears:
```
"User has no approval authority for TECHNICAL estimates"
```

## Curl Test Commands

### Get All Authorities
```bash
curl -X GET http://localhost:5000/api/approval-authority \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json"
```

### Create Authority for User 2 (HIGH_VALUE, $250K limit)
```bash
curl -X POST http://localhost:5000/api/approval-authority \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": 2,
    "approval_category": "HIGH_VALUE",
    "approval_limit": 250000,
    "is_unlimited": false,
    "notes": "Can approve high value estimates up to $250K"
  }'
```

### Check Authority (User 2, HIGH_VALUE, $200K estimate)
```bash
curl -X GET http://localhost:5000/api/approval-authority/check-authority/2/HIGH_VALUE/200000 \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Expected Response:
```json
{
  "success": true,
  "authorized": true,
  "user_id": 2,
  "category": "HIGH_VALUE",
  "value": 200000,
  "limit": 250000,
  "is_unlimited": false,
  "message": "Authorized"
}
```

### Check Authority (Exceeded Limit)
```bash
curl -X GET http://localhost:5000/api/approval-authority/check-authority/2/HIGH_VALUE/300000 \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Expected Response:
```json
{
  "success": true,
  "authorized": false,
  "user_id": 2,
  "category": "HIGH_VALUE",
  "value": 300000,
  "limit": 250000,
  "is_unlimited": false,
  "message": "Value exceeds approval limit of $250,000.00"
}
```

### Get User's Authorities
```bash
curl -X GET http://localhost:5000/api/approval-authority/user/2 \
  -H "Authorization: Bearer YOUR_TOKEN"
```

### Get Approval Categories
```bash
curl -X GET http://localhost:5000/api/approval-authority/categories \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Expected Response:
```json
{
  "success": true,
  "data": [
    {"key": "STANDARD", "label": "Standard Estimate"},
    {"key": "BUDGET", "label": "Budget/Contract Override"},
    {"key": "TECHNICAL", "label": "Technical/Scope Review"},
    {"key": "SCHEDULE", "label": "Schedule Impact"},
    {"key": "HIGH_VALUE", "label": "High Value (>$100K)"}
  ]
}
```

### Approve Estimate (with authority check)
```bash
curl -X POST http://localhost:5000/api/estimates/123/approval \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "approve",
    "notes": "Approved per authority check"
  }'
```

If authorized: Returns approved estimate
If not authorized: Returns 403 with error details

## Performance Notes

- Authority lookup: O(1) - indexed by user_id and category
- Approval check: Single database query + validation
- No N+1 queries
- UNIQUE constraint prevents duplicate authorities

## Integration Checklist

- [ ] ApprovalAuthorityManagement added to admin dashboard
- [ ] Approval authority setup completed for team members
- [ ] Test approvals with multiple authority levels
- [ ] Verify error messages display correctly
- [ ] Confirm locking of approved estimates (auto-revision)
- [ ] Test with edge cases (unlimited authority, zero limit, etc.)

## Known Behavior

1. **Unlimited Authority**: Setting is_unlimited=true overrides any limit value
2. **Default Category**: New estimates default to "STANDARD"
3. **Approval Category Immutable**: Cannot change category once submitted
4. **Auto-Migration**: Tables created on first backend startup
5. **Cascade Delete**: Deleting user deletes their authorities
6. **Unique Key**: Only one authority record per user+category combination

## Troubleshooting

### Issue: Getting 403 on all approvals
**Solution**: Check that user has authority record via:
```bash
curl http://localhost:5000/api/approval-authority/user/<user_id> \
  -H "Authorization: Bearer TOKEN"
```
If empty, create authority via POST endpoint.

### Issue: Authority table not in database
**Solution**: Restart backend - tables auto-created on startup
```bash
# Stop and restart backend task
```

### Issue: Can't see ApprovalAuthorityManagement component
**Solution**: Ensure admin check returns true:
```tsx
const isAdmin = useMemo(() => currentUser?.role === 'admin', [currentUser]);
```

### Issue: Frontend getting 401 on approval-authority endpoints
**Solution**: Check token is being passed in Authorization header:
```tsx
headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
```

## Success Criteria

✅ System can distinguish between users with different approval authorities
✅ Approvers cannot exceed their assigned limits
✅ Approvers cannot approve outside their assigned categories
✅ Detailed error messages guide users when limits exceeded
✅ Admin can manage all approval authorities via UI
✅ Backend validates on both approval check and actual approval
✅ No way to bypass authorization checks via API
✅ All data properly persisted to database

## Deployment Notes

1. Database migrations are automatic (ensure_approval_authority_tables)
2. No manual SQL scripts needed
3. All tests should pass before production deployment
4. Monitor approval.log for any 403 errors in production
5. Consider setting up alerts for frequent authorization failures
