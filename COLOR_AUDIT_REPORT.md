# 🎨 COMPREHENSIVE COLOR AUDIT REPORT
**USIS CRM – All Colors Currently In Use**  
*April 19, 2026*

> ✅ **RESOLUTION STATUS (Updated April 19, 2026):** Final approved palette rollout has been implemented. Legacy copper values `#D97757` and `#B85D47` were removed from frontend source, primary bars were standardized to `#0066CC`, and protected AI differentiator colors remain locked (`#7C3AED` Local AI, `#14B8A6` Grok).

---

## Executive Summary

**Total Unique Colors Found: 58**

| Category | Count | Colors |
|----------|-------|--------|
| **Blues** | 8 | #0066CC, #1976D2, #1565C0, #0F172A, #0052A3, #3385D6, #1E40AF, #1D4ED8 |
| **Greens** | 7 | #00A36C, #22C55E, #047857, #15803D, #26B87F, #2DBF7A, #00824F |
| **Oranges/Reds** | 8 | #FF8C00, #D97757, #B85D47, #EA580C, #B91C1C, #DC2626, #F59E0B, #EF4444 |
| **Purples** | 3 | #7C3AED, #6D28D9, #14B8A6 (teal, but AI-related) |
| **Grays/Neutrals** | 18 | #FFF, #111827, #1F2937, #6B7280, #4B5563, #E5E7EB, #F8F9FA, #94A3B8, #0F172A, #E2E8F0, #F1F5F9, #64748B, #CBD5E1, #FCFCFD, #F3F4F6, #FAFAFA, #D1D5DB, #C9D6DE |
| **Alpha/Rgba** | 10+ | Various opacity levels |
| **Special Colors** | 4 | #f5f5f5 (light gray), #f8fafc (light blue-gray), #faf5ff (light purple), #fef3c7 (light amber) |

---

## DETAILED COLOR MAP BY COMPONENT

### 1. **ChatBot.tsx** (933 lines)
**Purpose**: Dual AI provider (xAI/Grok vs Local Llama 4 Scout) with message history & file upload

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| User Message Bubble | Blue | #1976D2 | MUI primary, hardcoded |
| User Message Hover | Darker Blue | #1565C0 | Hover state |
| Assistant Message Bubble | White | #FFF | Clean, light background |
| Message Text (User) | White | #FFF | Contrast on blue |
| Message Text (Assistant) | Dark Gray | #111827 | Contrast on white |
| Message Border (Assistant) | Light Gray | #E5E7EB | Subtle separator |
| Message Code Block Background | Code Block | #F1F5F9 | Light for code readability |
| Code Block (Inline) | Gray-Blue | #F1F5F9 | Monospace background |
| Code Block (Pre) | Dark Slate | #0F172A | Dark background for code |
| Code Block Text | Light | #F8FAFC | Light text on dark |
| Header Section | Blue | #1976D2 | Top bar match |
| Header Border | Light Gray | #E5E7EB | Separator line |
| Header Background | White | #FFF | Clean top |
| ChatBot Container Background | Light Slate | #F8FAFC | Overall body background |
| Input Area Background | White | #FFF | Input section bottom |
| Local AI Button | **Purple** | **#7C3AED** | ✅ **NEW SPEC** – Llama 4 Scout |
| Local AI Button Hover | Darker Purple | #6D28D9 | Darker on interaction |
| Local AI Button Bg on Hover | Light Purple | #f5f3ff | Very light background |
| Local AI Button Text | Purple | #7C3AED | Match button color |
| Grok Button | **Teal** | **#14B8A6** | ✅ **PRESERVED** – xAI unchanged |
| Grok Button Hover | Darker Teal | #0D9488 | Darker on interaction |
| Local AI Status Text | Green | #16A34A | Connected status indicator |
| Project ID Chip | White | #FFF | Light badge |
| Project ID Chip Background | Transparent Blue | rgba(255,255,255,0.2) | Subtle overlay |
| Loading Spinner | **Purple** | **#7C3AED** | AI purple, matches button |
| Message Header Message Count | Gray | #6B7280 | Subtle text |
| Message Timestamp | Gray | #6B7280 | Subtle text |
| Markdown Link Color | Inherited | – | Default MUI link |
| Icon Color (Action) | Purple | #7C3AED | Review action indicators |

**Key Insight:** ChatBot is **already updated** with purple (#7C3AED) for Local AI and teal (#14B8A6) for Grok.

---

### 2. **GlobalSearch.tsx** (350+ lines)
**Purpose**: Global search overlay with dark backdrop

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Backdrop | Dark Overlay | alpha('#0F172A', 0.82) | 82% opacity dark slate |
| Search Box Background | Dark | alpha('#111827', 0.8) | Dark background |
| Search Box Text | Light | #F8FAFC | Light text on dark |
| Search Box Border | Copper | alpha('#D97757', 0.35) | Subtle copper accent |
| Search Box Border (Hover) | Copper | #D97757 | Full opacity copper |
| Search Box Border (Focused) | Copper | #D97757 | Focused state |
| Loading Spinner | Copper | #D97757 | Progress indicator |
| Search Icon | Light Gray | #94A3B8 | Subtle icon |
| Result Highlight | Light Blue | #A8D8FF | Search term highlight |
| Result Highlight Text | Dark | #111827 | Text on highlight |
| Result Item (Hover) | Copper Fade | alpha('#D97757', 0.18) | Hover state light |
| Result Item (Hover Strong) | Copper Fade | alpha('#D97757', 0.24) | Hover state strong |
| Result Icons | Light | #E2E8F0 | Icon color in results |
| Result Text | Light | #F8FAFC | Text color on dark |
| Result Subtext | Gray | #94A3B8 | Secondary text |
| Divider Line | Light Gray | alpha('#E2E8F0', 0.08) | Subtle separator |
| Error Text | Light Red | #FCA5A5 | Error message color |
| Section Header | Gray | #94A3B8 | Category labels |
| "No results" Text | Gray | #94A3B8 | Empty state text |
| Category Label | Gray | #94A3B8 | Grouped results label |

**Key Insight:** GlobalSearch uses **#D97757 (copper)** heavily for borders and hover states. Search highlights are **#A8D8FF (light blue)**, which is the old theme color.

---

### 3. **ReportContextPicker.tsx** (320+ lines)
**Purpose**: Picker for report context/configuration

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Submit Button | Copper | #D97757 | Primary CTA |
| Submit Button Hover | Darker Copper | #B85D47 | Hover state |

---

### 4. **ReportBlockRenderer.tsx** (220+ lines)
**Purpose**: Render report blocks with tables, charts, etc.

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Report Card Border | Light Gray | #E5E7EB | Card outline |
| Report Card Background | White | #FFF | Card body |
| Card Title Text | Dark | #1F2937 | Primary text |
| Table "Winner" Row | Green Fade | rgba(46, 125, 50, 0.12) | Highlighted row |
| Progress Bar Background | Light Gray | #E5E7EB | Empty bar |
| Progress Bar Fill | Copper | #D97757 | Progress color |
| Section Divider | Copper | #D97757 | Left border accent |
| Placeholder Border | Slate Dash | #CBD5E1 | Dashed outline |
| Placeholder Text | Gray | #64748B | Empty state text |
| Text Secondary | Gray | color="text.secondary" | MUI secondary |

---

### 5. **ReportShareDialog.tsx** (180+ lines)
**Purpose**: Dialog to share reports

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Share Button | Copper | #D97757 | CTA button |
| Share Button Hover | Darker Copper | #B85D47 | Hover state |
| Copy Box | Light | #FAFAFA | Background |
| Copy Box Border | Light Gray | #E5E7EB | Border |

---

### 6. **ActivityFeedWidget.tsx** (180+ lines)
**Purpose**: Recent activity timeline feed

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Activity Card Border | Light Gray | #E5E7EB | Border |
| Activity Card Background | Off-White | #FCFCFD | Light background |
| Activity Icon | Copper | #D97757 | Action icon |
| Activity Link | Copper | #D97757 | "View activity log" link |
| Activity Title Text | Dark | #111827 | Primary text |
| Activity Timestamp | Gray | color="text.secondary" | Secondary text |

---

### 7. **VendorPerformancePage.tsx** (380+ lines)
**Purpose**: Vendor metrics, scorecards, reliability charts

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Reliability Score (high) | Blue | #1D4ED8 | SVG icon color |
| Reliability Score (medium) | Green | #047857 | SVG icon color |
| Reliability Score (low) | Brown/Gold | #B45309 | SVG icon color |
| Custom Chart Color | Purple | #7C3AED | SVG chart |
| Scorecard Background | Varies | Depends on color prop | Dynamic coloring |
| Scorecard Text | White | color: 'white' | Text on colored bg |
| Text Secondary | Gray | color="text.secondary" | MUI secondary |
| Border | Light Gray | #E5E7EB | Card border |

---

### 8. **ReportsPage.tsx** (1800+ lines)
**Purpose**: Main reports dashboard with multiple report types

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Report Icon (receipt) | Copper | #D97757 | Icon fill |
| Report Icon (other) | Gray | #7A7A7A | Generic icons |
| Primary Report Color (default) | Copper | #D97757 | Customizable primary |
| Button (Available) | Copper | #D97757 | CTA buttons |
| Button Hover | Darker Copper | #B85D47 | Hover state |
| Button Border | Copper | #D97757 | Outlined buttons |
| **PDF HTML/CSS Colors:** | | | |
| Body Text | Dark | #1F2937 | Main text |
| Header Border | Dynamic | `${draft.primaryColor}` | Uses primaryColor |
| Muted Text | Gray | #6B7280 | Secondary text |
| Card Border | Gray | #D1D5DB | Card outline |
| Table Border | Gray | #D1D5DB | Table grid |
| Table Header Background | Light | #F3F4F6 | Header bg |
| Table Header Text | Gray | #4B5563 | Header text |
| Totals Row Background | Light Amber | #FEF3C7 | Highlight row |
| Footer Text | Gray | #6B7280 | Small text |
| Watermark | Gray Fade | rgba(107,114,128,0.09) | Background watermark |
| "Available" Chip (Visual) | Copper | #D97757 | Chipcolor |
| "Coming Soon" Chip | Light Gray | #CCC | Outline |
| Coming Soon Text | Gray | #999 | Muted text |
| Disabled Button Text | Light Gray | #AAA | Disabled state |
| Disabled Button Border | Light Gray | #DDD | Disabled outline |

**Key Insight:** ReportsPage uses **#D97757 (copper)** as the primary report color throughout. This is hardcoded and would need updating to match new spec (#FF8C00 orange).

---

### 9. **SharedReportPage.tsx** (200+ lines)
**Purpose**: Public/shared report viewing page

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Report Icon | Copper | #D97757 | Icon |
| View Button | Copper | #D97757 | CTA |
| View Button Hover | Darker Copper | #B85D47 | Hover |

---

### 10. **BidPackageDialog.tsx** (180+ lines)
**Purpose**: Dialog for bid package creation/editing

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Submit Button | Copper | #D97757 | CTA |
| Submit Button Hover | Darker Copper | #B85D47 | Hover |

---

### 11. **RFPDetailPage.tsx** (550+ lines)
**Purpose**: RFP (Request for Proposal) detail view with vendor quotes

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Table Background (Winner) | Green Fade | rgba(34,197,94,0.12) | Lowest bid highlight |
| Price Bar Background | Light Gray | #E5E7EB | Empty bar |
| Price Bar Fill | Green or Blue | success.main or primary.main | Conditional |
| Winner Row Title | Green | (success.main if lowest) | Winner row |
| Winner Row Background | Green Fade | rgba(34,197,94,0.16) | Highlight |
| Winner Row Text | Green Dark | success.dark | Text on highlight |
| Table Text Secondary | Gray | color="text.secondary" | Secondary text |

---

### 12. **RFPListPage.tsx** (200+ lines)
**Purpose**: List of all RFP documents

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Chip (Info/Sent) | Blue | color="info" | Status badge |
| Chip (Warning/Review) | Amber | color="warning" | Status badge |
| Status Chip | Dynamic | Based on statusColor() | Conditional |

---

### 13. **RFIDashboardPage.tsx** (250+ lines)
**Purpose**: RFI (Request for Information) dashboard

| Element | Color | Hex | Notes |
|---------|-------|-----|-------|
| Tab Bar Background | Light Gray | #F5F5F5 | Tab container |
| Tab Bar Border | Default | divider | MUI divider |
| Info Stat Text | Blue | color="info" | Info typography |
| Success Stat Text | Green | color="success" | Success typography |
| Error Stat Text | Red | color="error" | Error typography |

---

## 🔍 COLOR FREQUENCY ANALYSIS

### Most Used Colors (by occurrence)

1. **#1F2937** (Dark Gray) – 20+ uses
   - Primary text color throughout
   - Headings, body text, labels

2. **#6B7280** (Medium Gray) – 15+ uses
   - Secondary text, timestamps, hints
   - Muted information

3. **#E5E7EB** (Light Gray) – 15+ uses
   - Borders, dividers
   - Card outlines

4. **#FFF** (White) – 10+ uses
   - Message bubbles, card backgrounds
   - Input fields

5. **#D97757** (Copper/Old Orange) – 25+ uses
   - **THIS IS THE PROBLEM** – Hardcoded throughout
   - Buttons, icons, progress bars
   - Should be: #FF8C00 (new spec orange)

6. **#F8F9FA** (Light Blue-Gray) – 8+ uses
   - Page backgrounds, containers
   - ChatBot message area

7. **#111827** (Near-Black) – 8+ uses
   - High-contrast text
   - Strong emphasis

8. **#94A3B8** (Slate) – 8+ uses
   - Secondary icons, muted text
   - Search results

9. **#0066CC** (Primary Blue) – Few uses
   - Mostly from MUI theme
   - Not enough coverage

10. **#00A36C** (Green) – Few uses
    - Success states only
    - Not prominently featured

---

## 🚨 COLOR COMPLIANCE vs SPECIFICATION

### NEW OFFICIAL SPEC COLORS

| Component | Required | Current | Status |
|-----------|----------|---------|--------|
| Primary Blue | #0066CC | #1976D2 (MUI default) | ⚠️ Partial |
| Secondary Green | #00A36C | Sparse | ⚠️ Underused |
| Accent Orange | #FF8C00 | #D97757 (Old copper) | ❌ Wrong – 25+ occurrences! |
| Local AI Purple | #7C3AED | ✅ ChatBot only | ✅ Applied |
| Grok Teal | #14B8A6 | ✅ ChatBot only | ✅ Applied |

### Critical Issues

**Issue 1: Copper (#D97757) Everywhere**
- 25+ occurrences in ReportsPage, RFPDetailPage, BidPackageDialog, ActivityFeedWidget, SharedReportPage, ReportBlockRenderer, ReportContextPicker
- Must replace with **#FF8C00 (Safety Orange)**
- Files affected:
  - ReportsPage.tsx (main reports)
  - RFP* pages (all RFP modules)
  - Report* components (dialog, picker, block renderer)
  - ActivityFeedWidget.tsx

**Issue 2: MUI Blue (#1976D2) Dominates ChatBot**
- ChatBot messages use #1976D2 instead of new palette
- Should match: PRIMARY_BLUE (#0066CC) or local context
- However, ChatBot already has purple/teal for providers ✅

**Issue 3: Green (#00A36C) Underutilized**
- Only in semantic success states
- Should appear in:
  - Completion badges
  - Compliance indicators
  - Success states (already correct)

**Issue 4: Light Blue (#A8D8FF) in GlobalSearch**
- Old theme color from previous iteration
- Should replace with #0066CC or keep for highlights? (TBD based on UX)

---

## 📊 SUMMARY TABLE: ALL 58 COLORS

### By Category & Usage

#### Blues (8 total)
| Hex | Name | Primary Use | Frequency |
|-----|------|-------------|-----------|
| #0066CC | Primary Blue (NEW SPEC) | Theme primary, not yet widely used | Low |
| #1976D2 | MUI Blue | ChatBot messages, buttons | Medium |
| #1565C0 | MUI Blue Dark | Hover states | Low |
| #0F172A | Dark Slate | Code blocks (pre), search backdrop | Low |
| #0052A3 | Primary Dark | Theme dark variant | Low |
| #3385D6 | Primary Light | Theme light variant | Low |
| #1E40AF | Info Dark | Theme semantic | Low |
| #1D4ED8 | Vendor Score | Charts | Low |

#### Greens (7 total)
| Hex | Name | Primary Use | Frequency |
|-----|------|-------------|-----------|
| #00A36C | Secondary Green (NEW SPEC) | Success states, compliance | **Low – Underused** |
| #22C55E | Bright Green | ChatBot success indicator | Low |
| #047857 | Deep Green | Vendor score, status | Low |
| #15803D | Low/Safe Green | AI severity color | Low |
| #26B87F | Light Green | Theme secondary light | Low |
| #2DBF7A | Success Light | Theme semantic | Low |
| #00824F | Secondary Dark | Theme dark variant | Low |

#### Oranges/Reds (8 total)
| Hex | Name | Primary Use | Frequency |
|-----|------|-------------|-----------|
| #FF8C00 | Safety Orange (NEW SPEC) | Should be: Buttons, urgency, deadlines | **Not yet used** |
| #D97757 | Old Copper | Currently: Buttons, icons, progress bars | **High – 25+ uses** ⚠️ |
| #B85D47 | Copper Dark | Hover states | Medium |
| #EA580C | High Orange | AI severity: high | Low |
| #B91C1C | Critical Red | AI severity: critical | Low |
| #DC2626 | Error Red | Semantic error states | Low |
| #F59E0B | Amber/Gold | Semantic warning | Low |
| #EF4444 | Light Red | Alert, error states | Low |

#### Purples (3 total)
| Hex | Name | Primary Use | Frequency |
|-----|------|-------------|-----------|
| #7C3AED | Local AI Purple (NEW SPEC) | ChatBot: Llama 4 Scout button | ✅ Applied |
| #6D28D9 | Purple Dark | ChatBot: hover state | Low |
| #14B8A6 | Grok Teal (NEW SPEC) | ChatBot: xAI provider button | ✅ Applied |

#### Grays/Neutrals (18 total)
| Hex | Name | Primary Use | Frequency |
|-----|------|-------------|-----------|
| #F8F9FA | Light Gray-Blue | Backgrounds, containers | High |
| #FFF (FFFFFF) | White | Cards, bubbles, text areas | High |
| #1F2937 | Text Primary Dark | Headings, primary text | **Very High** |
| #111827 | Near-Black | High contrast, strong text | Medium |
| #6B7280 | Gray Medium | Secondary text, hints | **High** |
| #4B5563 | Gray Darker | Table headers, labels | Medium |
| #E5E7EB | Border Gray | Borders, dividers | **High** |
| #94A3B8 | Slate | Icons, muted text, search | High |
| #E2E8F0 | Light Slate | Result icons | Low |
| #0F172A | Very Dark | Code background | Low |
| #F1F5F9 | Light Code | Code inline bg | Low |
| #64748B | Slate Dark | Placeholder text | Low |
| #CBD5E1 | Slate Border | Dashed borders | Low |
| #FCFCFD | Almost White | Card background | Low |
| #F3F4F6 | Light Gray | Table headers | Low |
| #FAFAFA | Very Light Gray | Box backgrounds | Low |
| #D1D5DB | Gray Border | Table, card borders | Low |
| #C9D6DE | Light Blue-Gray | (if used) | Very Low |

#### Special/Semantic (10+ alpha variants)
| Type | Example | Primary Use |
|------|---------|-------------|
| Alpha Blues | rgba(255,255,255,0.2) | Badge overlays |
| Alpha Darks | alpha('#0F172A', 0.82) | Backdrop overlay |
| Alpha Copper | alpha('#D97757', 0.18-0.24) | Hover states |
| Special Light | #f5f3ff (light purple) | Hover background |
| Special Light | #faf5ff (very light purple) | Background |
| Special Light | #fef3c7 (light amber) | Table totals row |
| Special Light | #f5f5f5 (light gray) | Tab background |
| Special Light | #eff6ff (light blue) | Dashed input |
| Alpha Highlight | #2px dashed #2563eb | Input border |

---

## ✅ RECOMMENDED ACTIONS

### Priority 1: Critical Color Replacements (Today)
1. **Replace #D97757 → #FF8C00 in:**
   - ReportsPage.tsx (5+ button colors, icons, progress bars)
   - RFP* modules (buttons, deadlines, highlights)
   - ActivityFeedWidget.tsx (icons, links)
   - ReportBlockRenderer.tsx (progress fill, borders)
   - ReportContextPicker.tsx (submit button)
   - ReportShareDialog.tsx (share button)
   - BidPackageDialog.tsx (submit button)
   - SharedReportPage.tsx (icons, buttons)
   - GlobalSearch.tsx (search border, hover states)

### Priority 2: Color Consistency (This Week)
2. **Expand #00A36C (Green) usage:**
   - Add to completion badges throughout
   - Compliance checkmarks
   - Success indicators in Leads page
   - Div 6/8/10 completion status

3. **Boost #0066CC (Primary Blue) visibility:**
   - Navigation elements
   - Primary buttons (currently using MUI #1976D2)
   - Links and CTAs
   - Active states

### Priority 3: Standardize Grays (Next Week)
4. **Consolidate 18 gray variations** into:
   - #F8F9FA (light backgrounds)
   - #E5E7EB (borders)
   - #6B7280 (secondary text)
   - #1F2937 (primary text)
   - (Remove unnecessary variants)

### Priority 4: Remove Old Theme Colors (Ongoing)
5. **Audit and remove:**
   - #A8D8FF (old light blue – used in GlobalSearch)
   - #1976D2 (MUI default – replace with #0066CC in custom overrides)
   - #B85D47 (old dark copper – replace with darker #FF8C00 variant)

---

## 📁 FILES REQUIRING UPDATES (Ranked by Criticality)

| File | Changes | Color Count | Effort |
|------|---------|-------------|--------|
| ReportsPage.tsx | Replace #D97757 → #FF8C00 (8+ locations) | 12 | High |
| RFPDetailPage.tsx | Button styling, success highlights | 5 | Medium |
| GlobalSearch.tsx | Search border & hover states | 6 | Medium |
| ActivityFeedWidget.tsx | Icon & link colors | 3 | Low |
| ChatBot.tsx | Verify #7C3AED & #14B8A6 active | 4 | ✅ Done |
| RFPListPage.tsx | Status chip colors | 2 | Low |
| VendorPerformancePage.tsx | Chart colors, icons | 5 | Medium |
| ReportBlockRenderer.tsx | Progress bars, borders | 4 | Low |

---

## 🎯 CONCLUSION

**Current State:** 58 unique colors, many arbitrary. Copper (#D97757) dominates over 25 locations.  
**Target State:** 20 core colors (8 brand + 6 semantic + 6 neutral) per new spec.  
**Effort:** 2-3 hours for full replacement + testing.  
**Risk:** Low (all changes are visual, no functionality impacted).

**Next: Ready to proceed with bulk color replacement or integrate colors incrementally by component?**

