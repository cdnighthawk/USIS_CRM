# Beta Tester Quick Start — Division 10

## 1) Purpose
Use this guide to run focused beta testing for Division 10 workflows in the CRM platform.

## 2) Who Should Use This
- Estimators
- Project Managers
- Field Foremen / Mobile users
- Admin / Compliance users
- Beta Coordinators

## 3) Before You Start
- Confirm you can sign in to the CRM.
- Confirm the test project has Division 10 drawings and seed data loaded.
- Confirm the local AI service is available if you are testing the Local Llama 4 Scout path.
- Open the latest beta checklist for your role.

## 4) What to Test First
1. Dashboard home loads correctly.
2. Drawings list opens.
3. A Division 10 drawing opens in DrawingViewer.
4. Auto-scale / calibration controls are visible.
5. The purple **Review with Local AI** action works.
6. ChatBot switches between Grok and Local Llama 4 Scout.
7. RFP comparison and CSV export work.

When possible, use one restroom accessory drawing and one partition/signage sheet so the review covers grab bars, toilet compartments, wall protection, and tactile signage.

## 5) How to Report a Bug
For every issue, capture:
- exact page name
- button or field clicked
- expected result
- actual result
- screenshot or screen recording
- user role
- project / drawing / RFP identifier
- browser and device used

### Preferred bug format
- **Title:** short summary
- **Severity:** blocker / high / medium / low
- **Steps to Reproduce:** numbered steps
- **Expected:** what should happen
- **Actual:** what happened instead
- **Evidence:** screenshot, export, console log, or video

## 6) Daily Stand-Up Format
Each tester should report:
- what they tested yesterday
- what passed
- what failed
- what they will test next
- any data or environment blockers

## 7) Best Practices
- Test on both desktop and mobile when possible.
- Do not delete shared seed data unless instructed.
- Re-test fixes immediately after deployment.
- Focus on Division 10 details:
  - ADA grab bars
  - Title 24 mounting heights
  - partitions
  - signage
  - wall protection
  - restroom accessories
  - toilet compartments
  - corner guards

## 8) Quick Environment Reminders
- Auth token for automated testing: `E2E_AUTH_TOKEN`
- Project ID: `E2E_PROJECT_ID`
- Drawing ID: `E2E_DRAWING_ID`
- RFP ID: `E2E_RFP_ID`

## 9) Exit Criteria for a Daily Beta Session
- All assigned checklist items are marked pass/fail.
- Screenshots are attached for defects.
- Any blocker is escalated before the end of the day.
- The beta coordinator has a clear list of open issues.
