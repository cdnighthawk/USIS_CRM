"""Detail: spec TOC and front matter."""

from __future__ import annotations

import streamlit as st

from ui.process_overview import render_step_navigation_footer

st.set_page_config(page_title="Step 2: Spec index", layout="wide")

st.page_link("pages/00_Process_overview.py", label="← Process overview (sheet)")
st.title("2. Spec table of contents and front matter")
st.markdown(
    """
### What it does
- Opens the **primary specification PDF** and reads its page count.
- **Table of contents (TOC)** — merges:
  - **PDF bookmarks / outline** (`get_toc`), and
  - **Text parsing** on the first ~140 pages for lines that look like **CSI number + title + page** (dot leaders optional).
- **Front matter** — extracts text from the **first up to 200 pages** for Division 00 / title / bidding context used when resolving section titles and bid language.

### Why it matters
The TOC powers the **Spec contents** searchable table on the home page. Front matter text supports **bid package** reasoning and **section titles** when packages only list numbers.

### Where in the code
| Area | Module |
|------|--------|
| TOC merge (bookmarks + text) | `core/spec_toc.py` — `build_spec_toc_payload` |
| Page-marked text slices | `core/extractor.py` — `build_marked_pages` |
| Orchestration | `core/pipeline.py` (after spec PDF resolved) |
| Step-through | `core/pipeline_stepped.py` — phase 1 |

### Limitations
- **Scanned / raster** TOC pages are not OCR'd — bookmarks may still work if the PDF author set them.

### Outputs
- `spec_toc` dict on `PipelineResult` (entries, counts, notes).
- **Spec contents** tab; also **`SpecTOC`** sheet in Excel when present.
"""
)

render_step_navigation_footer(
    hint="TOC extraction is code-driven (`core/spec_toc.py`). No JSON knobs yet beyond general configuration.",
)
