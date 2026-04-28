# Admin / Compliance Beta Checklist — Division 10

## Scope
Use this checklist to validate access control, auditability, compliance review, and data integrity for Division 10 beta workflows.

| Step # | Action / Button Click | Expected Result | Pass/Fail | Notes / Division 10 Specific | Screenshot Placeholder |
| --- | --- | --- | --- | --- | --- |
| 1 | Sign in with an admin or compliance role | Admin navigation and controls load |  | Confirm only permitted tabs are visible |  |
| 2 | Open users or permissions management | Access control page opens |  | Verify role-based access is correct |  |
| 3 | Open the dashboard | Summary widgets display current metrics |  | Confirm operational visibility for beta oversight |  |
| 4 | Open a Division 10 project | Project loads with the correct tab access |  | Use a known beta project only |  |
| 5 | Open Drawings | Drawing list loads |  | Validate document access and sheet visibility |  |
| 6 | Open a compliance-sensitive drawing | DrawingViewer opens |  | Choose grab bars, signage, or restroom partition sheets |  |
| 7 | Click Review with Local AI | ChatBot receives the review request |  | This is the compliance review handoff path |  |
| 8 | Confirm local review mode | Local Llama 4 Scout is active |  | Verify the compliance review is routed correctly |  |
| 9 | Save the review to the drawing | Saved review appears in the record |  | Important for audit trail and sign-off |  |
| 10 | Open RFP detail and comparison | Comparison data loads |  | Ensure vendor totals and bid history are preserved |  |
| 11 | Click Export CSV | CSV exports successfully |  | Export should match compliance archive expectations |  |
| 12 | Open lead / bid surfaces | Lead and bid data are visible |  | Verify no sensitive data is exposed to the wrong role |  |
| 13 | Check dashboard widgets and filters | Widgets and filters respond correctly |  | Confirm admin can monitor beta activities |  |
| 14 | Review audit trail or activity log | Activity items are visible |  | Verify key actions are logged with timestamps |  |
| 15 | Confirm error handling | No hidden failures or blank states appear |  | Any missing data should show a clear message |  |
| 16 | Log out and confirm session end | User is signed out cleanly |  | Verify token/session cleanup works as expected |  |

## Admin / Compliance Exit Notes
- Compliance-focused roles should be able to validate the full review trail.
- Any data integrity issue, permissions mismatch, or missing audit record should be escalated immediately.
