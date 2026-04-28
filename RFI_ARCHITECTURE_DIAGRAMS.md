# RFI Form - Architecture & Flow Diagrams

## 🏗️ System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     FRONTEND (React + TypeScript)               │
│                                                                   │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │            RFIDashboardPage (/projects/:id/rfis)         │  │
│  │                                                          │  │
│  │  ┌─────────────────────────────────────────────────┐   │  │
│  │  │  Tab 1: RFIList Component                       │   │  │
│  │  │  - Table view of all RFIs                       │   │  │
│  │  │  - Search & Filter functionality               │   │  │
│  │  │  - View/Delete actions                         │   │  │
│  │  └─────────────────────────────────────────────────┘   │  │
│  │                                                          │  │
│  │  ┌─────────────────────────────────────────────────┐   │  │
│  │  │  Tab 2: RFICreationForm Component              │   │  │
│  │  │  ┌──────────────────────────────────────────┐  │   │  │
│  │  │  │ Tab 1: General Information               │  │   │  │
│  │  │  │ - RFI #, Subject, Assignee, etc.        │  │   │  │
│  │  │  └──────────────────────────────────────────┘  │   │  │
│  │  │  ┌──────────────────────────────────────────┐  │   │  │
│  │  │  │ Tab 2: Question & Details                │  │   │  │
│  │  │  │ - Main question, proposed solution       │  │   │  │
│  │  │  └──────────────────────────────────────────┘  │   │  │
│  │  │  ┌──────────────────────────────────────────┐  │   │  │
│  │  │  │ Tab 3: Impacts & Distribution            │  │   │  │
│  │  │  │ - Cost/Schedule impact, distribution     │  │   │  │
│  │  │  └──────────────────────────────────────────┘  │   │  │
│  │  │  ┌──────────────────────────────────────────┐  │   │  │
│  │  │  │ Tab 4: Attachments                       │  │   │  │
│  │  │  │ - Drag & drop file upload                │  │   │  │
│  │  │  └──────────────────────────────────────────┘  │   │  │
│  │  └─────────────────────────────────────────────────┘   │  │
│  │                                                          │  │
│  │  MultiSelectTeam Component (Reusable)                   │  │
│  │  - Avatar + name display                               │  │
│  │  - Searchable dropdown                                 │  │
│  └──────────────────────────────────────────────────────────┘  │
│                                                                   │
│                      Material-UI Components                      │
│               (TextField, Select, Chip, Button, etc.)            │
│                                                                   │
└─────────────────────────────────────────────────────────────────┘
                              ↓ (API Calls)
┌─────────────────────────────────────────────────────────────────┐
│                    BACKEND (Node.js + Express)                   │
│                      (Port 3001)                                 │
│                                                                   │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │            RFI Routes (/api/projects/:id/rfis)           │  │
│  │                                                          │  │
│  │  POST /rfis              → Create new RFI              │  │
│  │  GET  /rfis              → List all RFIs               │  │
│  │  GET  /rfis/:id          → Get single RFI              │  │
│  │  PUT  /rfis/:id          → Update RFI                  │  │
│  │  DELETE /rfis/:id        → Delete RFI                  │  │
│  │                                                          │  │
│  │  [Authentication Middleware]                           │  │
│  │  - Verify Bearer token                                 │  │
│  │  - Check user permissions                              │  │
│  └──────────────────────────────────────────────────────────┘  │
│                              ↓                                     │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │              Database Layer (PostgreSQL)                 │  │
│  │              Database: crm_active                        │  │
│  │              Table: rfis                                │  │
│  └──────────────────────────────────────────────────────────┘  │
│                                                                   │
└─────────────────────────────────────────────────────────────────┘
```

---

## 🔄 Data Flow - Create RFI

```
┌──────────────────────────────────────────────────────────────────┐
│                    USER INTERACTION                              │
│                                                                   │
│  1. User navigates to /projects/1/rfis                           │
│  2. Clicks "Create New RFI" tab                                  │
│  3. Fills out form fields                                        │
│  4. Clicks "Create RFI" button                                   │
└─────────────────────────────────────────────────────────────────┬┘
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│              RFICreationForm Component                           │
│                                                                   │
│  validateForm() → Check required fields                          │
│  ├─ question: required ✓                                         │
│  ├─ assigned_to: required ✓                                      │
│  └─ response_due_date: required ✓                                │
└─────────────────────────────────────────────────────────────────┬┘
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│              API Call via Axios                                  │
│                                                                   │
│  POST /api/projects/1/rfis                                       │
│  Headers: { Authorization: "Bearer {token}" }                   │
│  Body: {                                                         │
│    rfi_number: "RFI-123456",                                     │
│    question: "...",                                              │
│    assigned_to: "john_smith",                                    │
│    response_due_date: "2024-04-15",                              │
│    ... other fields ...                                          │
│  }                                                               │
└─────────────────────────────────────────────────────────────────┬┘
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│              Backend Processing                                  │
│                                                                   │
│  1. authenticateToken middleware → Verify JWT                   │
│  2. rfis route handler → Create RFI function                     │
│  3. Validate input data                                          │
│  4. Insert into PostgreSQL rfis table                            │
│  5. Return created RFI object (201 status)                       │
└─────────────────────────────────────────────────────────────────┬┘
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│              PostgreSQL Database                                 │
│                                                                   │
│  INSERT INTO rfis (                                              │
│    project_id, rfi_number, question, assigned_to,               │
│    response_due_date, status, created_at, ...                   │
│  ) VALUES (1, 'RFI-123456', '...', 'john_smith',                │
│    '2024-04-15', 'open', NOW(), ...)                             │
│                                                                   │
│  RETURNING * → Return complete record                            │
└─────────────────────────────────────────────────────────────────┬┘
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│              Success Handling                                    │
│                                                                   │
│  1. Frontend receives 201 with RFI data                          │
│  2. Show success dialog with RFI details                         │
│  3. Update RFIList component                                     │
│  4. Auto-redirect to RFI list after 1.5s                         │
│  5. Display "RFI Created Successfully" message                   │
└─────────────────────────────────────────────────────────────────┘
```

---

## 📊 RFI Form State Management

```
RFICreationForm State Variables:
│
├─ formData: RFIFormData
│  ├─ rfi_number: string
│  ├─ question: string
│  ├─ assigned_to: string
│  ├─ response_due_date: string
│  ├─ created_by: string
│  ├─ received_from: string
│  ├─ location: string
│  ├─ drawing_reference: string
│  ├─ spec_section: string
│  ├─ cost_impact: 'yes' | 'no' | 'unknown'
│  ├─ estimated_cost: number | null
│  ├─ schedule_impact: 'yes' | 'no' | 'unknown'
│  ├─ estimated_days: number | null
│  ├─ proposed_solution: string
│  ├─ priority: 'low' | 'medium' | 'high' | 'urgent'
│  ├─ is_private: boolean
│  ├─ responsible_contractor: string
│  └─ cost_code: string
│
├─ attachments: AttachmentFile[]
│  ├─ file: File
│  ├─ preview: string (URL)
│  └─ uploaded: boolean
│
├─ errors: Partial<Record<keyof RFIFormData, string>>
│  └─ field_name: "Error message"
│
├─ loading: boolean
├─ error: string | null
├─ successDialog: boolean
├─ showCostAmount: boolean
└─ showScheduleDays: boolean
```

---

## 🔍 Component Interaction Flow

```
User opens /projects/1/rfis
           ↓
    RFIDashboardPage
           ↓
    ┌─────┴─────┐
    ↓           ↓
 RFIList    RFICreationForm
    │
    ├─ GET /rfis → Fetch list
    │
    ├─ Render Table
    │
    ├─ Show Filters
    │
    └─ View/Delete actions


User clicks "Create RFI" on RFIList
           ↓
    Switch to Form Tab
           ↓
    RFICreationForm (4 tabs)
    ├─ Tab 1: General Info
    ├─ Tab 2: Question & Details
    ├─ Tab 3: Impacts & Distribution
    └─ Tab 4: Attachments
           ↓
    User fills form & clicks submit
           ↓
    validateForm()
           ↓
    POST /api/projects/1/rfis
           ↓
    Success Dialog
           ↓
    Auto-switch to RFIList tab
           ↓
    List refreshes with new RFI
```

---

## 📱 Component Render Tree

```
RFIDashboardPage
├─ Container (MUI)
├─ Breadcrumbs
│  ├─ Link: Projects
│  ├─ Link: Project Details
│  └─ Span: RFIs
│
├─ Typography (Header)
├─ Card
│  ├─ Tabs
│  │  ├─ Tab: "RFI List"
│  │  └─ Tab: "Create New RFI"
│  │
│  └─ CardContent
│     ├─ TabPanel (index=0)
│     │  └─ RFIList
│     │     ├─ Box (Header with button)
│     │     ├─ Box (Search/Filter)
│     │     │  ├─ TextField (Search)
│     │     │  └─ TextField (Status filter)
│     │     │
│     │     ├─ TableContainer
│     │     │  └─ Table
│     │     │     ├─ TableHead
│     │     │     └─ TableBody
│     │     │        ├─ TableRow (for each RFI)
│     │     │        │  ├─ TableCell (RFI #)
│     │     │        │  ├─ TableCell (Question)
│     │     │        │  ├─ TableCell (Priority)
│     │     │        │  ├─ TableCell (Status - Chip)
│     │     │        │  ├─ TableCell (Assigned To)
│     │     │        │  ├─ TableCell (Due Date)
│     │     │        │  └─ TableCell (Actions)
│     │     │        │     ├─ IconButton (View)
│     │     │        │     └─ IconButton (Delete)
│     │     │        └─ Dialog (View Details)
│     │     │
│     │     └─ Card (Empty state)
│     │
│     └─ TabPanel (index=1)
│        └─ RFICreationForm
│           ├─ Box (Header with info)
│           ├─ HelpBox (Best practices)
│           ├─ Card
│           │  ├─ Tabs (4 tabs)
│           │  │  ├─ Tab: "General Information"
│           │  │  ├─ Tab: "Question & Details"
│           │  │  ├─ Tab: "Impacts & Distribution"
│           │  │  └─ Tab: "Attachments"
│           │  │
│           │  ├─ TabPanel (General)
│           │  │  └─ Grid (2 columns)
│           │  │     ├─ TextField (RFI Number)
│           │  │     ├─ TextField (Subject)
│           │  │     ├─ Select (Assignee)
│           │  │     ├─ TextField (Due Date)
│           │  │     ├─ TextField (Received From)
│           │  │     ├─ TextField (Location)
│           │  │     ├─ TextField (Drawing)
│           │  │     ├─ TextField (Spec Section)
│           │  │     ├─ Select (Priority)
│           │  │     ├─ Select (Contractor)
│           │  │     ├─ TextField (Cost Code)
│           │  │     └─ Switch (Private)
│           │  │
│           │  ├─ TabPanel (Question)
│           │  │  └─ Grid
│           │  │     ├─ TextField (Detailed Question)
│           │  │     └─ TextField (Proposed Solution)
│           │  │
│           │  ├─ TabPanel (Impacts)
│           │  │  └─ Grid
│           │  │     ├─ Select (Cost Impact)
│           │  │     ├─ TextField (Estimated Cost)
│           │  │     ├─ Select (Schedule Impact)
│           │  │     ├─ TextField (Estimated Days)
│           │  │     └─ TextField (Distribution List)
│           │  │
│           │  └─ TabPanel (Attachments)
│           │     └─ Grid
│           │        ├─ UploadArea (Drag & drop)
│           │        └─ Box (File list)
│           │           └─ Paper (for each file)
│           │              ├─ Avatar
│           │              ├─ Filename
│           │              └─ DeleteButton
│           │
│           └─ Box (Action buttons)
│              ├─ Button (Save as Draft)
│              └─ Button (Create RFI)
│
└─ Box (Stats cards)
   ├─ Card (Total RFIs)
   ├─ Card (Open)
   ├─ Card (Answered)
   └─ Card (Overdue)
```

---

## 🔐 Authentication & Authorization Flow

```
User Login
    ↓
Store JWT token in localStorage
    ↓
Make API Request with Authorization header:
    ├─ POST /api/projects/1/rfis
    ├─ Headers: {
    │    Authorization: "Bearer {jwt_token}"
    │  }
    ↓
Backend authenticateToken Middleware
    ├─ Extract token from header
    ├─ Verify JWT signature
    ├─ Check token expiration
    ├─ Validate user permissions
    ├─ Attach user to request object
    └─ If invalid → Return 401 Unauthorized
    ↓
RFI Route Handler
    ├─ Access user from request object
    ├─ Validate request body
    ├─ Check permissions (can user create RFI?)
    ├─ Insert into database with user context
    └─ Return success or error
```

---

## 💾 Database Schema

```
rfis Table
├─ id (INT PRIMARY KEY)
├─ project_id (INT FOREIGN KEY → projects.project_id)
├─ rfi_number (VARCHAR UNIQUE)
├─ question (TEXT)
├─ answer (TEXT)
├─ assigned_to (VARCHAR)
├─ status (VARCHAR) - 'open', 'answered', 'clarified', 'closed', 'draft'
├─ response_due_date (DATE)
├─ response_date (DATE)
├─ created_by (VARCHAR)
├─ created_at (TIMESTAMP)
├─ updated_at (TIMESTAMP)
├─ received_from (VARCHAR)
├─ location (VARCHAR)
├─ drawing_reference (VARCHAR)
├─ spec_section (VARCHAR)
├─ cost_impact (VARCHAR) - 'yes', 'no', 'unknown'
├─ estimated_cost (NUMERIC)
├─ schedule_impact (VARCHAR) - 'yes', 'no', 'unknown'
├─ estimated_days (INT)
├─ proposed_solution (TEXT)
├─ priority (VARCHAR) - 'low', 'medium', 'high', 'urgent'
├─ is_private (BOOLEAN)
├─ responsible_contractor (VARCHAR)
└─ cost_code (VARCHAR)

Indexes
├─ ON project_id (for filtering by project)
├─ ON status (for filtering by status)
└─ ON created_at (for sorting by date)

Foreign Keys
└─ project_id → projects(project_id) ON DELETE CASCADE
```

---

## 🚀 Performance Considerations

```
Frontend Optimization:
├─ Component code splitting (lazy loading)
├─ Memoization of expensive computations
├─ Pagination in list view (20 per page)
├─ Client-side filtering (search, status)
└─ Debounced API calls

Backend Optimization:
├─ Database indexes on frequently queried columns
├─ Parameterized queries (prevent SQL injection)
├─ Connection pooling
├─ Query optimization for list endpoint
└─ Caching strategies for read-heavy operations

File Upload:
├─ Client-side file size validation
├─ Progress tracking UI
├─ Large file handling
└─ Background upload support (future)
```

---

## 📚 Technology Stack Summary

```
Frontend:
├─ React 18 (UI framework)
├─ TypeScript (type safety)
├─ Material-UI (component library)
├─ React Router v6 (routing)
├─ Axios (HTTP client)
└─ Vite (build tool)

Backend:
├─ Node.js (runtime)
├─ Express (web framework)
├─ PostgreSQL (database)
├─ JWT (authentication)
├─ Helmet (security)
├─ Morgan (logging)
└─ CORS middleware

Development:
├─ ESLint (code quality)
├─ TypeScript Compiler
├─ Webpack/Vite bundler
└─ REST API architecture
```

---

End of Architecture Documentation
