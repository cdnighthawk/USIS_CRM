"""Detail: drawing inventory and spec ref matching."""

from __future__ import annotations

import streamlit as st

from ui.process_overview import render_step_navigation_footer

st.set_page_config(page_title="Step 6: Drawing review", layout="wide")

st.page_link("pages/00_Process_overview.py", label="← Process overview (sheet)")
st.title("6. Drawing set review")
st.markdown(
    """
### What it does
- Collects all PDFs classified as **drawing sets** (up to an inventory scan cap).
- For each file: **page count**, **first-page text sample**, and **discipline_guess** from filename plus text heuristics.
- Reads **drawing references** collected from each spec section report and tries to **match** them to inventoried PDF paths / samples.
- Builds **heuristic checklists** (finish plans, door schedules, etc.) and optional **building scope** hints for multi-building jobs.

### Why it matters
Helps you see whether the **drawing package** lines up with **spec callouts** before deep estimating.

### Where in the code
| Area | Module |
|------|--------|
| Inventory, matching, checklists | `core/drawing_review.py` |
| Orchestration | `core/pipeline.py` — after section reports exist |
| Step-through | `core/pipeline_stepped.py` — phase 5 (final assembly includes drawing review) |

### What to check
- **Drawing review** tab: inventory table, **matched vs unmatched** spec refs, arch/interior filter.
- **Unmatched** callouts may need manual sheet lookup (different sheet numbering, combined PDFs, raster title blocks).

### Outputs
- `drawing_review` on `PipelineResult`: `drawing_files`, `ref_matches`, `unmatched_refs`, `key_schedule_checklist`, etc.
"""
)

render_step_navigation_footer(
    hint="Drawing classification uses the same filename hints as ingest (`config/presets.py`). Matching logic is in `core/drawing_review.py`.",
)
