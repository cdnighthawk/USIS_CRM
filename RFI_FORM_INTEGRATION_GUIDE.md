# RFI Creation Form - Integration Guide

## Overview
This guide shows how to integrate the new Procore-like RFI creation form components into your CRM application.

## Components Created

### 1. **RFICreationForm.tsx** (`src/components/`)
Main form component for creating RFIs with all specified fields.

**Features:**
- 4-tab interface (General Info, Question & Details, Impacts & Distribution, Attachments)
- Field validation
- File upload with drag-and-drop
- Cost/Schedule impact conditional fields
- Responsive Material-UI design
- API integration with `/api/projects/:projectId/rfis`

**Props:**
```typescript
interface RFICreationFormProps {
  projectId: number;        // Project ID for API calls
  onSuccess?: () => void;   // Callback after successful RFI creation
}
```

**Usage:**
```jsx
import RFICreationForm from '../components/RFICreationForm';

<RFICreationForm projectId={1} onSuccess={() => navigate('/rfis')} />
```

---

### 2. **RFICreatePage.tsx** (`src/pages/`)
Page wrapper for the RFI creation form with routing support.

**Features:**
- Breadcrumbs navigation
- Automatic redirect to RFI list on success
- Project context from URL params

**Route Integration:**
```jsx
import RFICreatePage from './pages/RFICreatePage';

<Route path="/projects/:projectId/rfis/create" element={<RFICreatePage />} />
```

---

### 3. **RFIList.tsx** (`src/components/`)
Component for displaying all RFIs for a project with filtering and search.

**Features:**
- Sortable/searchable RFI table
- Filter by status (Open, Answered, Clarified, Closed, Draft)
- View RFI details modal
- Delete RFI functionality
- Status color coding
- Priority indicators

**Props:**
```typescript
interface RFIListProps {
  projectId: number;
  onAddNew?: () => void;  // Callback for "Create RFI" button
}
```

**Usage:**
```jsx
import RFIList from '../components/RFIList';

<RFIList projectId={1} onAddNew={() => setShowForm(true)} />
```

---

### 4. **RFIDashboardPage.tsx** (`src/pages/`)
Full page dashboard combining RFI list and creation form in tabs.

**Features:**
- Tabbed interface (View List / Create New)
- Quick statistics cards (Total, Open, Answered, Overdue)
- Breadcrumb navigation
- Single page for all RFI operations

**Route Integration:**
```jsx
import RFIDashboardPage from './pages/RFIDashboardPage';

<Route path="/projects/:projectId/rfis" element={<RFIDashboardPage />} />
```

---

### 5. **MultiSelectTeam.tsx** (`src/components/`)
Reusable multi-select component for user/team selection.

**Features:**
- Searchable autocomplete with team members
- Avatar + name display
- Chip-based selection UI
- Configurable team member list
- Email and role display

**Props:**
```typescript
interface MultiSelectTeamProps {
  label: string;
  helperText?: string;
  teamMembers?: TeamMember[];
  error?: boolean;
  // ... standard Autocomplete props
}
```

**Usage:**
```jsx
import MultiSelectTeam from '../components/MultiSelectTeam';

const [assignees, setAssignees] = useState<TeamMember[]>([]);

<MultiSelectTeam
  label="Assignees"
  value={assignees}
  onChange={(_, value) => setAssignees(value)}
/>
```

---

## Integration Steps

### Step 1: Update React Router Configuration
Add the new routes to your main routing file (typically `App.tsx` or `router.tsx`):

```jsx
import RFIDashboardPage from './pages/RFIDashboardPage';
import RFICreatePage from './pages/RFICreatePage';

const router = createBrowserRouter([
  // ... existing routes ...
  {
    path: '/projects/:projectId/rfis',
    element: <RFIDashboardPage />
  },
  {
    path: '/projects/:projectId/rfis/create',
    element: <RFICreatePage />
  },
  // ... more routes ...
]);
```

### Step 2: Add Navigation Link to Project Dashboard
In your Project Details page, add a link to access the RFI dashboard:

```jsx
import { Button } from '@mui/material';
import FileDocumentIcon from '@mui/icons-material/FileDocument';

// In your Project Details component:
<Button
  variant="outlined"
  startIcon={<FileDocumentIcon />}
  onClick={() => navigate(`/projects/${projectId}/rfis`)}
>
  Manage RFIs
</Button>
```

### Step 3: Add RFI Card to Project Dashboard
In your Project Tracking Dashboard, add an RFI summary card:

```jsx
import RFIList from '../components/RFIList';

<Grid item xs={12}>
  <RFIList projectId={projectId} />
</Grid>
```

### Step 4: Create Navigation Menu Item
Add RFI to your project tracking navigation:

```jsx
const projectNavigation = [
  { label: 'Dashboard', path: `/projects/${projectId}` },
  { label: 'Submittals', path: `/projects/${projectId}/submittals` },
  { label: 'RFIs', path: `/projects/${projectId}/rfis` },
  { label: 'Invoices', path: `/projects/${projectId}/invoices` },
  { label: 'Safety Data', path: `/projects/${projectId}/safety-data` },
];
```

---

## Backend API Integration

The form integrates with these backend endpoints:

### Create RFI
```
POST /api/projects/:projectId/rfis
Content-Type: application/json
Authorization: Bearer {token}

Body: {
  rfi_number: string,
  question: string,
  assigned_to: string,
  response_due_date: string,
  status: 'open' | 'draft',
  received_from?: string,
  location?: string,
  drawing_reference?: string,
  spec_section?: string,
  cost_impact?: 'yes' | 'no' | 'unknown',
  estimated_cost?: number,
  schedule_impact?: 'yes' | 'no' | 'unknown',
  estimated_days?: number,
  proposed_solution?: string,
  priority?: 'low' | 'medium' | 'high' | 'urgent',
  is_private?: boolean,
  responsible_contractor?: string,
  cost_code?: string
}

Response: 201 Created
{
  "success": true,
  "data": {
    "id": 1,
    "rfi_number": "RFI-001",
    "question": "...",
    "status": "open",
    ...
  }
}
```

### List RFIs
```
GET /api/projects/:projectId/rfis?limit=20&offset=0&status=open
Authorization: Bearer {token}

Response: 200 OK
{
  "success": true,
  "data": [
    { id: 1, rfi_number: "RFI-001", ... },
    ...
  ],
  "pagination": { "limit": 20, "offset": 0, "total": 45 }
}
```

### Get Single RFI
```
GET /api/projects/:projectId/rfis/:rfiId
Authorization: Bearer {token}

Response: 200 OK
{
  "success": true,
  "data": { ... RFI object ... }
}
```

### Update RFI
```
PUT /api/projects/:projectId/rfis/:rfiId
Content-Type: application/json
Authorization: Bearer {token}

Body: { any fields to update }

Response: 200 OK
```

### Delete RFI
```
DELETE /api/projects/:projectId/rfis/:rfiId
Authorization: Bearer {token}

Response: 200 OK
```

### Upload Attachments (Future)
```
POST /api/projects/:projectId/rfis/:rfiId/attachments
Content-Type: multipart/form-data
Authorization: Bearer {token}

Body: FormData with 'files' field

Response: 201 Created
```

---

## Customization Guide

### Change Default Assignees
Edit `MultiSelectTeam.tsx`:

```jsx
const DEFAULT_TEAM_MEMBERS: TeamMember[] = [
  {
    id: 'user_id',
    name: 'User Name',
    email: 'user@company.com',
    role: 'Role Title',
    avatar: 'Initials'
  },
  // ... more team members
];
```

### Modify Form Fields
Edit `RFICreationForm.tsx` formData state:

```jsx
const [formData, setFormData] = useState<RFIFormData>({
  // Add custom fields here
  custom_field_1: '',
  custom_field_2: '',
  // ...
});
```

### Change Validation Rules
In `RFICreationForm.tsx`, update `validateForm()`:

```jsx
const validateForm = (): boolean => {
  const newErrors: Partial<Record<keyof RFIFormData, string>> = {};
  
  // Add custom validation logic
  if (custom_condition) {
    newErrors.field_name = 'Error message';
  }
  
  setErrors(newErrors);
  return Object.keys(newErrors).length === 0;
};
```

### Add Custom Styling
Use Material-UI's `sx` prop for styling:

```jsx
<Box sx={{
  backgroundColor: 'primary.light',
  p: 2,
  borderRadius: 1,
  '&:hover': { backgroundColor: 'primary.main' }
}}>
  Content
</Box>
```

---

## Testing Checklist

- [ ] Create RFI form loads without errors
- [ ] All required fields show validation on empty submit
- [ ] File upload works with drag-and-drop
- [ ] Cost/Schedule conditional fields show/hide properly
- [ ] Form submits successfully to backend
- [ ] Success dialog appears after creation
- [ ] RFI list displays all created RFIs
- [ ] Filter by status works correctly
- [ ] Search functionality finds RFIs
- [ ] Delete RFI removes from list
- [ ] View details modal shows full RFI info
- [ ] Navigation between tabs works
- [ ] Breadcrumbs navigate correctly
- [ ] Mobile responsive layout works

---

## Common Issues & Solutions

### Issue: Form not submitting
**Solution:** Check browser console for validation errors. Ensure token is in localStorage.

### Issue: Attachments not uploading
**Solution:** Implement attachment endpoint on backend. Currently form has UI but backend endpoint not created.

### Issue: Assignees dropdown empty
**Solution:** Update DEFAULT_TEAM_MEMBERS in MultiSelectTeam.tsx with your actual team.

### Issue: CORS errors
**Solution:** Backend server-new.js already has CORS configured. Verify token is being sent in Authorization header.

---

## Next Steps

1. **Integrate with Project Dashboard**: Link RFI management from project details
2. **Add Attachment Upload**: Create `/api/projects/:projectId/rfis/:rfiId/attachments` backend endpoint
3. **Email Notifications**: Implement email alerts when RFI is assigned or answered
4. **RFI Analytics**: Add charts showing RFI trends and response times
5. **RFI Templating**: Create RFI templates for common questions
6. **Related Items**: Link RFIs to submittals, change orders, and drawings
7. **Custom Workflows**: Add approval workflows for RFI responses

---

## File Locations Summary

```
src/
  components/
    RFICreationForm.tsx          # Main form component
    RFIList.tsx                  # RFI list/table view
    MultiSelectTeam.tsx          # Team member multi-select
  pages/
    RFICreatePage.tsx            # Form page wrapper
    RFIDashboardPage.tsx         # Dashboard with tabs
```

---

## API Integration Checklist

Backend endpoints (already created):
- [x] POST /api/projects/:projectId/rfis (create)
- [x] GET /api/projects/:projectId/rfis (list)
- [x] GET /api/projects/:projectId/rfis/:rfiId (single)
- [x] PUT /api/projects/:projectId/rfis/:rfiId (update)
- [x] DELETE /api/projects/:projectId/rfis/:rfiId (delete)

Backend endpoints (to create):
- [ ] POST /api/projects/:projectId/rfis/:rfiId/attachments (upload files)
- [ ] GET /api/projects/:projectId/rfis/:rfiId/attachments (list files)
- [ ] DELETE /api/projects/:projectId/rfis/:rfiId/attachments/:attachmentId (delete file)

---

## Support & Documentation

For Material-UI components reference: https://mui.com
For React Router documentation: https://reactrouter.com
For Axios documentation: https://axios-http.com
