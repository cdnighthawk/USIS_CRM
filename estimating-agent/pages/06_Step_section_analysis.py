"""Detail: per-section extraction and task pipeline."""

from __future__ import annotations

import streamlit as st

from ui.process_overview import render_step_navigation_footer

st.set_page_config(page_title="Step 5: Section analysis", layout="wide")

st.page_link("pages/00_Process_overview.py", label="← Process overview (sheet)")
st.title("5. Per-section extract and analyze")
st.markdown(
    """
### What it does
For **each section** in `final_sections`:
1. **Extract** the spec PDF text for that section's page range (with `---PAGE n---` markers).
2. Run the **task pipeline** (`core/section_processor.py`): configurable steps such as:
   - Text / table sampling
   - Drawing reference harvesting
   - Quantity / alternates / submittal heuristics
   - Structured **mini summary** and **go / no-go** style flags
3. Attach **preset metadata** when the section came from your company preset list (titles, hints).

### Why it matters
This is the core **estimating read**: what the spec appears to require per CSI section, in one place.

### Where in the code
| Area | Module |
|------|--------|
| Task definitions and runner | `core/section_processor.py` — `build_section_report`, tasks |
| Enable/disable tasks | `config/task_settings.json` / `TaskPipelineSettings` |
| Orchestration | `core/pipeline.py` — loop over `final_sections` |
| Step-through | `core/pipeline_stepped.py` — phase 4 |

### What to check
- **Sections to bid** tab: **review table** (pages, excerpt size, counts).
- **Quick review**: key takeaways and flags per section.
- Very small **Extracted (chars)** may mean raster spec, wrong range, or sparse section.

### Outputs
- `section_reports`: list of `SectionTaskReport` (summaries, lists, `extracted_text_sample`, etc.).
- Excel **per-section sheets** in the full workbook export.
"""
)

render_step_navigation_footer(
    hint="**Submittal / go-no-go / quantity** phrase lists live on **Configuration & tuning**. "
    "Enable/disable individual tasks via the home sidebar or `config/task_settings.json`.",
)
