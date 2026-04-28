"""Detail: bid package detection and section shortlist."""

from __future__ import annotations

import streamlit as st

from ui.process_overview import render_step_navigation_footer

st.set_page_config(page_title="Step 3: Bid packages", layout="wide")

st.page_link("pages/00_Process_overview.py", label="← Process overview (sheet)")
st.title("3. Bid package detection and section shortlist")
st.markdown(
    """
### What it does
- Gathers text from **classified bid/ITB PDFs** (first chunk of pages) and from **spec samples** (early pages).
- If needed, can pull a **much larger slice** or full spec text via a callback (slower) to find Division 00-style tables.
- **Regex / window heuristics** look for bid keywords and structures that tie **package names** to **CSI section numbers**.
- Produces a **confidence** level, **ambiguity notes**, and whether **preset fallback** is recommended (use company default section list instead of detected packages).
- **Decides `final_sections`**: the CSI sections the agent will extract and analyze in later steps.

### Why it matters
This is the main **scope gate**: which sections appear in **Sections to bid** and get full spec slices. Low confidence or `preset_fallback` means you should sanity-check against the real ITB.

### Where in the code
| Area | Module |
|------|--------|
| Detection and scan result model | `core/bid_package_detector.py` |
| Orchestration and section decision | `core/pipeline.py` — `_decide_sections` |
| Step-through | `core/pipeline_stepped.py` — phase 2 |

### What to check
- **Bid package detection** tab: list of **detected packages**, keyword hits, confidence, and warnings.
- If **Preset fallback** is Yes, sections may come from `config` presets — not from the job's package table.

### Outputs
- `bid_package_scan` on the pipeline result (packages, notes, `recommend_preset_fallback`, etc.).
- `final_sections` — list of `FinalSectionToBid` driving the rest of the run.
"""
)

render_step_navigation_footer(
    hint="Edit **preset CSI sections** and **bid-package keywords** on the **Configuration & tuning** page "
    "(or the JSON files under `config/`).",
)
