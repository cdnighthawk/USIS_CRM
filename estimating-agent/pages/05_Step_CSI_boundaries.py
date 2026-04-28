"""Detail: locating CSI section starts in the spec PDF."""

from __future__ import annotations

import streamlit as st

from ui.process_overview import render_step_navigation_footer

st.set_page_config(page_title="Step 4: CSI boundaries", layout="wide")

st.page_link("pages/00_Process_overview.py", label="← Process overview (sheet)")
st.title("4. CSI section boundaries in the specification")
st.markdown(
    """
### What it does
- Scans the spec PDF (up to a **page cap**, same as the rest of the pipeline) for **line-start patterns** that look like MasterFormat headers, e.g. `03 30 00` with an optional title on the same line.
- Builds a list of **`(section_number, title_guess, start_page_index)`** sorted by page.
- For each section you are bidding, the next step uses these starts to choose **page_from / page_to** for extraction (from this header until the next section header, with caps).

### Why it matters
Wrong boundaries mean **wrong spec text** in the section report (missing requirements or mixing in the next section).

### Where in the code
| Area | Module |
|------|--------|
| Header regex and scan | `core/spec_splitter.py` — `find_csi_section_starts` |
| Per-section slice | `core/spec_splitter.py` — `extract_section_text` |
| Orchestration | `core/pipeline.py` |
| Step-through | `core/pipeline_stepped.py` — phase 3 |

### Limitations
- Very early matches may be **table-of-contents lines**; the scanner skips most front matter by starting serious matches after a minimum page index when the document is large.
- If a section is never found as a header, extraction can **fall back** to searching for the section string in page text (wider, less precise).

### Outputs
- In-memory **starts** list used only during the run; indirectly reflected in each report's **`location`** (page_from / page_to).
"""
)

render_step_navigation_footer(
    hint="Section boundary detection is in `core/spec_splitter.py`. Which sections get analyzed depends on step 3 (bid packages / presets).",
)
