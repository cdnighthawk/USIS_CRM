"""Detail: written artifacts and UI."""

from __future__ import annotations

import streamlit as st

from ui.process_overview import render_step_navigation_footer

st.set_page_config(page_title="Step 7: Outputs", layout="wide")

st.page_link("pages/00_Process_overview.py", label="← Process overview (sheet)")
st.title("7. Reports and downloads")
st.markdown(
    """
### What it does
After analysis completes, the app **writes run artifacts** to a timestamped folder under `outputs/` (path also shown on the home page):
- **`summary.md`** — human-readable full report (project summary, drawing review, sections, excerpts).
- **`pipeline_result.json`** — complete structured result for tools / debugging.
- **`full_report.xlsx`** — overview sheets plus one sheet per section (when not skipped).
- **`raw_bid_package_scan.txt`** — bid detector debug dump.
- **`processing.log`** — logging from the run.

The **Streamlit home page** mirrors much of this in tabs: classification, bid scan, spec TOC, sections table, drawing review, quick flags, downloads.

### Where in the code
| Area | Module |
|------|--------|
| Markdown / Excel writers | `core/report_export.py` |
| Run folder naming and artifact bundle | `core/run_output.py` — `write_run_artifacts`, `make_run_output_dir` |
| UI | `streamlit_app.py` |

### Optional modes
- **Step-through (temporary)** — pauses between major phases with dialogs; workspace under `outputs/stepped_runs/`.
- **Skip Excel** — faster run; Markdown and JSON still written.

### What to check
- **Full reports** tab: open folder, download zip, or pull Markdown/Excel buttons.
- Compare **Sections** review table on the home page to your own bid scope list.
"""
)

render_step_navigation_footer(
    hint="Output formats are controlled from the home run (e.g. **Skip Excel**). File writers live in `core/run_output.py` and `core/report_export.py`.",
)
