# Beta Testing Document Package
## Division 10 Focused Beta Test Plan
**Version 1.4**

**Product:** USIS CRM for finish-work subcontractors (Division 9 + Division 10 Specialties)

**Primary focus:** ADA, Title 24, toilet accessories, grab bars, partitions, signage, wall protection, corner guards, fire accessories, and related finish-work coordination.

---

## 1. Executive Summary

This document defines the Division 10 beta test plan for the current USIS CRM release. The goal is to validate the highest-risk workflows used by estimators, project managers, field foremen, administrators, and beta coordinators while preserving all existing production features already built in the platform.

The beta is centered on the following core experiences:
- Drawing management and review in the Advanced DrawingViewer
- One-click AI review through the purple **Review This Drawing** workflow
- Annotation capture, calibration, auto-scale detection, and export
- ChatBot behavior across Grok (xAI) and Local Llama 4 Scout
- RFP creation, email delivery, public proposal submission, comparison, and CSV export
- Dashboard visibility, lead tracking, bid management, and project coordination
- Division 10 scope interpretation and field validation for ADA and Title 24 related products

Division 10 test drawings should specifically include restroom accessory sheets, toilet partition details, signage schedules, wall protection details, and grab bar layouts so the beta reflects real specialty scope behavior.

The expected beta outcome is confidence that the platform can support a finish-work subcontractor from early bid review through field coordination and procurement, with special attention to Division 10 work packages:
- toilet accessories
- grab bars
- toilet partitions and compartments
- surface- and floor-mounted accessories
- fire extinguisher cabinets and accessories
- wall protection, corner guards, bumpers, and handrails
- signage, plaques, room IDs, tactile/ADA signage
- access panels and specialty hardware
- code and compliance review for ADA and Title 24

---

## 2. Beta Objectives and Scope

### 2.1 Objectives
1. Verify that the platform supports a Division 10 subcontractor workflow end-to-end.
2. Confirm that drawing review and AI-assisted markups work on real project drawings.
3. Validate that RFP workflows support vendor outreach, public submissions, and comparison analysis.
4. Confirm that ChatBot behavior is stable when switching providers and modes.
5. Validate mobile-first field usability for foremen and project staff.
6. Confirm that imported finish schedule data is visible and usable for downstream takeoff preparation.

### 2.2 In Scope
- Dashboard widgets and project summary cards
- Lead and bid management
- Project pages and tab navigation
- Drawings page, DrawingViewer, calibration, export, and review
- ChatBot provider switching and construction review mode
- RFP list, edit, detail, email send, public submission, comparison table, CSV export
- Division 10-specific quantity validation and scope review
- Approval and compliance handoff points
- Beta bug logging and triage

### 2.3 Out of Scope
- Rewriting backend architecture
- Changing Grok integration behavior
- Introducing Jinja2 into TypeScript files
- Major schema redesigns during beta
- Nonessential theme changes unrelated to test usability

---

## 3. Test Environment and Readiness Requirements

### 3.1 Required Environment
- Frontend running in the React + TypeScript app
- Backend Flask API available and authenticated
- Local AI endpoint available at `http://127.0.0.1:8000` when testing Local Llama 4 Scout
- Test users created for each role
- Division 10 sample projects seeded with drawings, line items, and vendor records

### 3.2 Recommended Browsers and Devices
| Device | Purpose |
|---|---|
| Desktop Chrome | Primary beta validation |
| Desktop Edge | Windows compatibility |
| iPad/Tablet browser | Field-style review |
| Mobile browser | Foreman and superintendent validation |

### 3.3 Recommended Test Data
- One active Division 10 project with at least:
  - ADA restroom drawings
  - toilet accessory sheets
  - partition details
  - signage schedule
  - wall protection details
- One RFP with at least 3 vendors and line-item competition
- One project with AI-generated finish schedule CSV import data
- One drawing with at least one calibration candidate and one saved annotation set

### 3.4 Beta Entry Criteria
- User login works for all roles
- Sidebar navigation loads without console errors
- Drawings list loads at least one project
- RFP detail page loads vendor comparison data
- ChatBot opens from project context

---

## 4. Division 10 Beta Coverage Matrix

### 4.1 Drawing and Review Workflows
| Workflow | Expected Result | Division 10 Emphasis |
|---|---|---|
| Open drawing | PDF viewer loads from project list | Use restroom, toilet accessory, partition, signage, and wall protection sheets |
| Auto-scale / calibration | Scale is saved and visible | Check ADA grab bar spacing, partition clearances, and known dimensions |
| Purple AI review button | Canvas capture is sent to ChatBot | Use a compliance-heavy sheet with Title 24 notes and Division 10 accessories |
| Annotation capture | Markups save successfully | Highlight grab bars, signage, partitions, corner guards, and wall protection zones |
| Export | Drawing-related exports complete | Validate field-ready output for installation and procurement |

### 4.2 Chat and AI Workflows
| Workflow | Expected Result | Division 10 Emphasis |
|---|---|---|
| Provider switch | Grok and Local Llama toggle cleanly | No loss of message history or drawing context |
| construction_review mode | Local review mode activates | Ask about ADA grab bars, toilet partitions, signage, and wall protection |
| Streaming | Interim loading state appears | Validate visible progress feedback while the review is generated |
| Save review | Review is stored back to drawing | Confirm compliance note persistence for later field coordination |

### 4.3 RFP Workflows
| Workflow | Expected Result | Division 10 Emphasis |
|---|---|---|
| Create RFP | New bid package starts cleanly | Include toilet accessories, partitions, signage, and wall protection |
| Send email | Vendor email workflow completes | Confirm vendor contact data and recipient selection |
| Public submission | Vendor can submit quote without login | Validate attachment, lead time, and line-item pricing fields |
| Comparison table | Lowest pricing is highlighted | Check alternates for wall protection, grab bars, and specialty finishes |
| CSV export | Comparison data exports correctly | Use for procurement tracking and award review |

---

## 5. Role Coverage and Responsibilities

### 5.1 Estimator
- Review drawings and quantity takeoff output for grab bars, partitions, signage, and wall protection
- Confirm finish schedule imports appear in Job Items
- Validate Division 10 line items and alternates
- Confirm estimate/RFP linkage

### 5.2 Project Manager
- Review project dashboard, bid status, and vendor response data
- Confirm drawing and AI review comments are accessible
- Validate handoff from estimate to field execution and field coordination notes

### 5.3 Field Foreman / Mobile User
- Open drawings on mobile and tablet
- Zoom, pan, calibrate, and review drawings in the field
- Confirm review notes for ADA, Title 24, grab bars, and wall protection are readable on a small screen
- Validate save and revisit behavior

### 5.4 Admin / Compliance
- Confirm role permissions, user access, and compliance data access
- Review dashboard, approvals, and reports
- Validate settings, notification behavior, and auditability for compliance-sensitive Division 10 items

### 5.5 Beta Coordinator
- Run the test cadence
- Track defects and retest fixes
- Maintain signoff status
- Coordinate daily standup and release readiness
- Ensure all seed drawings, RFPs, and Division 10 examples remain stable for retesting

---

## 6. Defect Reporting and Triage Rules

### 6.1 Severity Levels
| Severity | Definition | Example |
|---|---|---|
| Critical | Blocks login, data loss, or core workflow | RFP cannot be sent |
| High | Breaks major feature with workaround limited | Drawing review does not save |
| Medium | Feature works partially or with UI issue | Comparison table highlight missing |
| Low | Cosmetic or minor copy issue | Button label inconsistency |

### 6.2 Required Bug Fields
- Role performing the test
- Browser and device
- Project / RFP / drawing ID
- Exact button clicked
- Expected result
- Actual result
- Screenshot or screen recording
- Whether the issue affects ADA / Title 24 / Division 10 accuracy

### 6.3 Beta Triage Rule
Any defect that affects the following must be treated as High or Critical:
- Drawing interpretation
- Local AI review accuracy
- RFP submission integrity
- Vendor comparison results
- Compliance-related Division 10 scope capture

---

## 7. Exit Criteria and Signoff

### 7.1 Exit Criteria
Beta may close when all of the following are true:
- All role-based checklists are completed
- No Critical defects remain open
- High defects have a documented workaround or fix plan
- DrawingViewer review and export work on desktop and mobile
- ChatBot provider switching is stable
- RFP send, public submission, comparison, and CSV export pass
- Division 10 sample data validates correctly
- Finish schedule import is visible in Job Items and usable for downstream takeoff preparation

### 7.2 Signoff Table
| Role | Name | Date | Status | Notes |
|---|---|---|---|---|
| Estimator |  |  |  |  |
| Project Manager |  |  |  |  |
| Field Foreman |  |  |  |  |
| Admin / Compliance |  |  |  |  |
| Beta Coordinator |  |  |  |  |

### 7.3 Final Beta Statement
This beta package is approved for focused Division 10 field testing once the above criteria are met and the required test data is available.
