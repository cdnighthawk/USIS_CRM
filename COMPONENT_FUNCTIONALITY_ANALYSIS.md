# CRM Components Functionality Analysis

Based on the code analysis of the .tsx files in the components folder, here is what each component is designed to do:

## Core Navigation & Management Components

### **DashboardHome.tsx**
**Purpose**: Executive dashboard providing comprehensive business overview
**Functionality**:
- Display key performance metrics (total projects, active estimates, pending approvals)
- Show dashboard cards with color-coded status indicators using USIS colors (Gold #B8860B, Black #1C1C1C)
- Present recent projects list with clickable project navigation
- Provide quick access to critical business functions
- Calculate and display project statistics and trends
- Support project hyperlinking through onProjectClick prop interface

### **ActiveProjects.tsx**
**Purpose**: Manage ongoing construction projects with full project lifecycle tools
**Functionality**:
- Display active projects in paginated table format
- Enable project assignment dialogs and status tracking
- Support project hyperlinking through onProjectClick prop
- Provide project management features like assignment and status updates
- Show project details with client information and progress tracking
- Handle project lifecycle operations

### **AllProjects.tsx**
**Purpose**: Comprehensive project repository with advanced filtering and analytics
**Functionality**:
- Display all projects with paginated data from backend API
- Provide advanced filtering capabilities (status, client, date ranges)
- Support custom column management and dynamic column selection
- Enable project hyperlinking through onProjectClick prop
- Offer comprehensive project search and sorting
- Connect to backend database for real-time project data

### **Leads.tsx**
**Purpose**: Lead management system for potential business opportunities
**Functionality**:
- Manage potential customer leads and opportunities
- Track lead status and progression through sales funnel
- Support project selection and lead conversion processes
- Provide lead qualification and scoring capabilities
- Enable lead assignment and follow-up tracking
- Support conversion of leads to active projects

### **Estimates.tsx**
**Purpose**: Cost estimation and takeoff creation system
**Functionality**:
- Create and manage project cost estimates
- Support detailed takeoff calculations and material quantities
- Provide cost analysis and pricing tools
- Enable estimate review and approval workflows
- Support estimate versioning and comparison
- Integration with materials pricing and labor costs

## Communication & Collaboration Components

### **Communications.tsx**
**Purpose**: Comprehensive communication management system
**Functionality**:
- Handle multiple communication types (email, phone, meetings, video calls, RFIs, submittals)
- Manage communication status tracking (draft, sent, delivered, read, replied)
- Support priority levels (low, medium, high, urgent)
- Enable project-specific communication linking
- Provide communication filtering by type and status
- Support attachment management and communication threading
- Track scheduled communications and follow-ups

### **SubmittalsPage.tsx**
**Purpose**: Construction submittal coordination hub
**Functionality**:
- Coordinate submittal processes for construction projects
- Integrate SubmittalForm, SubmittalLog, and SubmittalDetail components
- Provide submittal creation, tracking, and review workflows
- Support drawer-based submittal detail viewing
- Enable project-specific submittal management
- Track submittal approval status and timelines

### **TakeoffTab.tsx**
**Purpose**: Detailed material quantity takeoff system
**Functionality**:
- Create detailed material takeoffs from construction drawings
- Support multiple unit types (EA, LF, SF, CY, SY, LB, TON, GAL, HR, LS)
- Enable manufacturer and product specification tracking
- Calculate unit costs and total costs automatically
- Provide takeoff item editing and deletion capabilities
- Support takeoff export and reporting
- Integration with estimate systems

## Administrative & Analytics Components

### **UserManagement.tsx**
**Purpose**: User administration and access control system
**Functionality**:
- Manage employee accounts and roles (admin, manager, estimator)
- Control project access permissions per user
- Enable user creation, editing, and deletion
- Support role-based authentication and authorization
- Manage user credentials and password administration
- Provide admin-only access controls with role verification

### **Analytics.tsx**
**Purpose**: Business intelligence and performance analytics dashboard
**Functionality**:
- Provide comprehensive business analytics with visual charts
- Support multiple chart types (line, area, bar, pie charts using Recharts)
- Enable time range filtering (7d, 30d, etc.)
- Display project performance metrics and trends
- Show revenue, cost, and profitability analytics
- Support tabbed analytics views with different data perspectives
- Use USMA color scheme for consistent branding

### **Approvals.tsx**
**Purpose**: Approval workflow management system
**Functionality**:
- Manage approval requests across different entity types
- Track approval status (pending, approved, rejected)
- Support approval statistics and performance metrics
- Enable approval comments and decision tracking
- Provide priority and urgency status management
- Show business justification and estimated values
- Support approval assignment and due date tracking
- Display approval performance analytics

## Utility & Helper Components

### **SearchBar.tsx**
**Purpose**: Global project search functionality
**Functionality**:
- Provide debounced search across projects
- Search multiple project fields (name, number, client, location, trade)
- Display search results in popover with limited results (top 5)
- Support project selection through search results
- Enable project navigation from search
- Use USMA color scheme for consistent styling

### **Materials.tsx**
**Purpose**: Materials inventory and supplier management system
**Functionality**:
- Manage materials inventory with categories and specifications
- Track supplier information and contact details
- Monitor stock levels with minimum/maximum quantities
- Support material cost tracking and lead time management
- Provide material status management (active/inactive)
- Enable material search and filtering capabilities
- Support tabbed interface for different material views

### **ColumnSelector.tsx**
**Purpose**: Dynamic column management for data tables
**Functionality**:
- Enable users to select which columns to display in tables
- Provide column visibility controls
- Support customizable data views
- Enable column ordering and arrangement
- Persist user column preferences

## Component Integration Architecture

### Navigation Flow:
1. **App.tsx** → Central navigation hub with 8-page menu system
2. **Project Hyperlinking** → DashboardHome, ActiveProjects, AllProjects all support project navigation
3. **Communication Integration** → Communications, SubmittalsPage, Approvals all link to projects
4. **Data Management** → UserManagement, Materials, Analytics provide administrative functions

### Technical Integration:
- **Authentication**: JWT tokens with role-based permissions
- **API Communication**: Axios with Bearer token authentication
- **Theming**: USIS/USMA color scheme (Gold #B8860B/#D4BF91, Black #1C1C1C/#1C2526)
- **State Management**: useCrmStore for global state
- **Database**: PostgreSQL integration through backend APIs
- **UI Framework**: Material-UI with custom USIS styling

### Missing Components (Referenced but not found):
- **HumanResources.tsx** - Not found in filesystem
- **Safety.tsx** - Not found in filesystem
- **ProjectDetail.tsx** - Not found in filesystem
- **ProjectManagement.tsx** - Not found in filesystem

These components appear to be referenced in navigation but have not been implemented yet.

## Summary

The CRM system is designed as a comprehensive construction management platform with:
- **Project Management**: Full lifecycle project tracking from leads to completion
- **Financial Management**: Estimates, takeoffs, materials costing, approval workflows
- **Communication**: Multi-channel communication tracking and coordination
- **Analytics**: Business intelligence and performance monitoring
- **Administration**: User management, access controls, system configuration

Each component follows Material-UI design patterns with USIS branding and integrates through a central navigation system with project hyperlinking capabilities throughout the application.
