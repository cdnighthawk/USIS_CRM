# RFI Form - Quick Reference Guide

## 🚀 Quick Start (5 Minutes)

### Step 1: Copy Files
Copy these files to your project:
```
frontend/src/components/
  └─ RFICreationForm.tsx
  └─ RFIList.tsx
  └─ MultiSelectTeam.tsx

frontend/src/pages/
  └─ RFICreatePage.tsx
  └─ RFIDashboardPage.tsx
```

### Step 2: Update Routes
Add to your router configuration:
```jsx
import RFIDashboardPage from './pages/RFIDashboardPage';
import RFICreatePage from './pages/RFICreatePage';

routes: [
  { path: '/projects/:projectId/rfis', element: <RFIDashboardPage /> },
  { path: '/projects/:projectId/rfis/create', element: <RFICreatePage /> },
]
```

### Step 3: Add Navigation Link
In your project dashboard:
```jsx
<Button onClick={() => navigate(`/projects/${projectId}/rfis`)}>
  Manage RFIs
</Button>
```

### Step 4: Test
- Open http://localhost:3000/projects/1/rfis
- Click "Create New RFI"
- Fill out form and submit

---

## 📝 API Endpoints

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/projects/{projectId}/rfis` | List all RFIs |
| POST | `/api/projects/{projectId}/rfis` | Create RFI |
| GET | `/api/projects/{projectId}/rfis/{rfiId}` | Get single RFI |
| PUT | `/api/projects/{projectId}/rfis/{rfiId}` | Update RFI |
| DELETE | `/api/projects/{projectId}/rfis/{rfiId}` | Delete RFI |

---

## 🎨 Component Props

### RFICreationForm
```jsx
<RFICreationForm 
  projectId={1}
  onSuccess={() => console.log('Created!')}
/>
```

### RFIList
```jsx
<RFIList 
  projectId={1}
  onAddNew={() => setShowForm(true)}
/>
```

### MultiSelectTeam
```jsx
<MultiSelectTeam
  label="Assignees"
  value={selected}
  onChange={(e, value) => setSelected(value)}
  error={hasError}
/>
```

---

## 🔍 Component Hierarchy

```
RFIDashboardPage (Full page with both tabs)
├── Tabs
├── TabPanel 1: RFIList
│   ├── Search/Filter
│   ├── Table
│   └── View Modal
└── TabPanel 2: RFICreationForm
    ├── Tabs (4)
    ├── Tab 1: General Info
    ├── Tab 2: Question & Details
    ├── Tab 3: Impacts & Distribution
    └── Tab 4: Attachments
```

---

## ✅ Required Form Fields

- RFI #
- Subject
- Assignee (required)
- Due Date (required)
- Question (required)

## 📋 Optional Form Fields

- Received From
- Location
- Drawing Reference
- Spec Section
- Cost Impact + Amount
- Schedule Impact + Days
- Proposed Solution
- Priority
- Private RFI
- Responsible Contractor
- Cost Code
- Attachments
- Distribution List

---

## 🎯 Common Tasks

### Add Team Member
Edit `MultiSelectTeam.tsx`:
```jsx
const DEFAULT_TEAM_MEMBERS = [
  { id: 'id', name: 'Name', email: 'email', role: 'Role', avatar: 'AB' },
  // Add more...
];
```

### Change Validation
Edit `RFICreationForm.tsx` `validateForm()` function

### Customize Colors
Use MUI theme or sx props:
```jsx
sx={{ color: 'primary.main', backgroundColor: 'primary.light' }}
```

### Add New Field
1. Add to RFIFormData interface
2. Add to form JSX
3. Add to validation (if required)
4. Send in API payload

---

## 🐛 Troubleshooting

| Issue | Solution |
|-------|----------|
| Form not submitting | Check browser console, verify token in localStorage |
| Attachments not uploading | Backend endpoint not implemented yet |
| Dropdown empty | Update DEFAULT_TEAM_MEMBERS in MultiSelectTeam.tsx |
| CORS errors | Verify backend CORS config (already done) |
| Routes not working | Check React Router setup, use correct paths |
| API errors | Check backend is running on port 3001 |

---

## 📱 Responsive Breakpoints

- xs: 0-600px (Mobile)
- sm: 600-960px (Tablet)
- md: 960-1264px (Laptop)
- lg: 1264px+ (Desktop)

Form uses `xs` and `sm` for responsive grid layout.

---

## 🔐 Authentication

Token required in localStorage:
```js
localStorage.getItem('token')
// Sent as: Authorization: Bearer {token}
```

---

## 📊 Status Options

| Status | Color | Icon | Meaning |
|--------|-------|------|---------|
| open | info | 🔵 | Waiting for answer |
| answered | success | ✅ | Answer provided |
| clarified | success | ✅ | Additional clarification done |
| closed | default | ⭕ | Complete |
| draft | warning | 📝 | Not yet submitted |

---

## ⚡ Performance Tips

- Form auto-generates RFI number (no server call)
- Validation happens on client
- File upload has progress tracking
- List uses pagination (default 20 per page)
- Search is client-side filtered
- Icons use lazy loading

---

## 🎓 Learning Resources

- Material-UI Docs: https://mui.com
- React Router: https://reactrouter.com
- TypeScript: https://www.typescriptlang.org
- Axios: https://axios-http.com

---

## 📞 Quick Help

**Need to customize the form?**
Edit `RFICreationForm.tsx` line ~60 where formData is initialized

**Want to add more team members?**
Edit `MultiSelectTeam.tsx` line ~80 DEFAULT_TEAM_MEMBERS array

**How to change colors?**
Use `sx` prop or update MUI theme in App.tsx

**Where's the database?**
PostgreSQL, table: `rfis` in `crm_active` database

**Is authentication required?**
Yes, token needed in localStorage. Login first at `/login`

---

## 📋 Checklist Before Launch

- [ ] Components copied to project
- [ ] Routes added to router
- [ ] Navigation links added
- [ ] Backend running (port 3001)
- [ ] Frontend running (port 3000)
- [ ] Logged in with valid token
- [ ] Test RFI created successfully
- [ ] RFI appears in list
- [ ] Form validation working
- [ ] Mobile responsive tested

---

## Version Info

- **Created**: 2024
- **React Version**: 18+
- **Material-UI Version**: 5+
- **TypeScript**: Yes
- **Responsive**: Yes
- **Mobile Ready**: Yes

---

**Ready to integrate? Start with Step 1 above!** 🚀
