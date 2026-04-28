"""Detail: package ingest and PDF classification."""

from __future__ import annotations

import streamlit as st

from ui.process_overview import render_step_navigation_footer

st.set_page_config(page_title="Step1: Ingest", layout="wide")

st.page_link("pages/00_Process_overview.py", label="← Process overview (sheet)")
st.title("1. Ingest and classify the package")
st.markdown(
    """
### What it does
- Accepts a **zip archive** or a **folder** of project files (or a **local path** on the machine running Streamlit).
- **Extracts** the zip into a working directory (normal run) or uses a persistent folder (**step-through mode**).
- **Classifies every PDF** under the package root using filename hints and size heuristics:
  - **Spec book** — project manual / specifications (often large, "spec" in name).
  - **Drawing set** — sheet PDFs (drawing / sheet style names).
  - **Bid package / ITB** — invitation, Division 00, scope, bid forms (keyword hints).
  - **Addenda** — addendum naming patterns.
  - **Other** — everything else.

### Why it matters
Downstream steps need a reliable **primary spec PDF** and a list of **bid-related PDFs**. If the wrong file is chosen as the spec book, bid detection and section extraction target the wrong document.

### Where in the code
| Area | Module |
|------|--------|
| Zip / folder ingest, PDF classification | `core/extractor.py` — `ingest_package`, `classify_pdf_path`, `enrich_classified_pdf` |
| Filename hint presets | `config/presets.py` — `SpecBookFilenameHints`, `DrawingFilenameHints`, `AddendaFilenameHints` |
| Orchestration | `core/pipeline.py` — start of `EstimatingPipeline.run` |
| Step-through duplicate | `core/pipeline_stepped.py` — phase 0 |

### What to check
- **Upload and classification** tab on the home page: spec book path, drawing count, and any "likely bid package" flags.
- Warnings if **no spec book** was detected (fallback uses largest PDF — confirm that is correct).

### Outputs
- `IngestResult` in memory: root path, file lists, classified PDF list, chosen `spec_book`.
- Serialized in **`pipeline_result.json`** under `ingest` after a full run.
"""
)

render_step_navigation_footer(
    hint="Spec / drawing / addenda **filename hints** are still edited in `config/presets.py` "
    "(SpecBookFilenameHints, DrawingFilenameHints, AddendaFilenameHints). "
    "Turn per-section tasks on/off from the home sidebar or `config/task_settings.json`.",
)
