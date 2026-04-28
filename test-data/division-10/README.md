# Division 10 Test Data Guide

## Purpose
This folder documents the recommended seed data for Division 10 focused beta testing. The goal is to make the beta pass/fail checks repeatable across the DrawingViewer, ChatBot, RFP flow, dashboard, and lead/bid workflows.

## Recommended Test Drawing Set
Use at least one drawing in each of these categories:

| Drawing Type | Suggested Sheet Label | Why It Matters |
| --- | --- | --- |
| Toilet accessories / grab bars | A-601 or A-602 | Verifies ADA and Title 24 compliance review paths |
| Toilet partitions | A-603 | Exercises finish-work scope and alternate materials |
| Signage / wayfinding | A-604 | Validates door signs, room IDs, tactile signage references |
| Wall protection | A-605 | Checks corner guards, wall panels, crash rails, and protection notes |
| Toilet rooms with all Division 10 scopes | A-606 | Best single sheet for end-to-end review coverage |
| Exterior or special specialty scope | A-607 | Useful for non-standard review conditions and edge cases |

## Minimum Drawing Conditions
To support the smoke test and manual beta checks, the test set should include:

- A PDF with at least one calibrated scale line or a clear scale reference.
- A drawing with existing takeoffs so the viewer can export Excel successfully.
- At least one drawing with annotations already saved.
- At least one drawing that is suitable for AI review of compliance items:
  - grab bar heights and clearances
  - toilet accessory placement
  - ADA mounting heights
  - Title 24 signage requirements
  - wall protection extents
  - restroom partition hardware and clearances

## Suggested Division 10 Cost Library Seed Data
Seed the job cost code / material library with representative Division 10 items so estimate and RFP workflows have realistic options.

| Category | Suggested Item | Notes |
| --- | --- | --- |
| 10 28 00 | Toilet Accessories | Grab bars, toilet tissue dispensers, mirrors, accessories |
| 10 21 13 | Toilet Compartments | Powder-coated steel, plastic laminate, solid phenolic |
| 10 14 00 | Signage | Room signs, tactile signs, braille, directional signage |
| 10 26 00 | Wall and Door Protection | Corner guards, wall guards, crash rails, end caps |
| 10 44 00 | Fire Protection Specialties | Cabinets and specialty enclosures where applicable |
| 10 51 13 | Lockers | Optional for project type coverage |
| 10 56 00 | Storage Specialties | Shelving, bins, specialty storage |
| 10 73 00 | Protective Covers and Enclosures | Specialty protection and access covers |

## Cost Coding Recommendations
- Use consistent Division 10 CSI codes on all seed items.
- Include room-level notes such as restroom, corridor, lobby, nurse station, and office.
- Include finish options where relevant:
  - satin stainless steel
  - powder coat
  - brushed anodized aluminum
  - plastic laminate
  - solid phenolic
- Keep at least one item for each category with a known quantity and unit.

## Suggested Test Accounts and Roles
Use separate accounts if possible:

- Estimator
- Project Manager
- Field Foreman / Mobile
- Admin / Compliance
- Beta Coordinator

## Recommended RFP Seed Data
Create at least one RFP with:

- 3 to 5 vendors
- 3 to 6 Division 10 line items
- one vendor response with the lowest total price
- one vendor response with a partial or missing quote
- one attachment per vendor if possible

## Recommended Dashboard and Lead Data
Seed the following so dashboard widgets have visible content:

- at least 1 project in Leads
- at least 1 submitted job
- at least 1 active contract
- at least 1 due item within 7 days
- at least 1 recently submitted estimate

## Smoke Test Environment Notes
- Store the auth token in the `E2E_AUTH_TOKEN` environment variable.
- Use `E2E_PROJECT_ID`, `E2E_DRAWING_ID`, and `E2E_RFP_ID` to target stable records.
- If the local AI server is part of the test, confirm the Llama 4 Scout endpoint is reachable at `http://127.0.0.1:8000`.
- Keep test data stable; avoid deleting the seed project or drawings while beta testing is active.
