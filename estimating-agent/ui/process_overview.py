"""Process step list for the Streamlit process overview sheet."""

from __future__ import annotations

from dataclasses import dataclass

import streamlit as st


@dataclass(frozen=True)
class ProcessStep:
    order: int
    title: str
    summary: str
    page: str


PROCESS_STEPS: tuple[ProcessStep, ...] = (
    ProcessStep(
        0,
        "Configuration & tuning",
        "Preset CSI sections, bid-package keywords, go/no-go phrases, submittal hints, quantity units (JSON under config/).",
        "pages/10_Configuration.py",
    ),
    ProcessStep(
        1,
        "Ingest and classify the package",
        "Unzip or read a folder, classify PDFs (spec book, drawings, bid/ITB, addenda).",
        "pages/02_Step_ingest_classify.py",
    ),
    ProcessStep(
        2,
        "Spec table of contents and front matter",
        "Bookmarks + text TOC; early pages for Division 00 / title context.",
        "pages/03_Step_spec_index.py",
    ),
    ProcessStep(
        3,
        "Bid package detection and section shortlist",
        "ITB + spec scan for trade packages and CSI numbers; preset fallback decision.",
        "pages/04_Step_bid_packages.py",
    ),
    ProcessStep(
        4,
        "CSI section boundaries in the spec",
        "Locate MasterFormat section starts for per-section text slices.",
        "pages/05_Step_CSI_boundaries.py",
    ),
    ProcessStep(
        5,
        "Per-section extract and analyze",
        "Task pipeline: drawings, quantities, submittals, go/no-go, summaries.",
        "pages/06_Step_section_analysis.py",
    ),
    ProcessStep(
        6,
        "Drawing set review",
        "Drawing PDF inventory and spec callout → filename matching.",
        "pages/07_Step_drawing_review.py",
    ),
    ProcessStep(
        7,
        "Reports and downloads",
        "Markdown, JSON, Excel, logs; review on the Estimating Agent home page.",
        "pages/08_Step_outputs.py",
    ),
)


def render_step_navigation_footer(*, hint: str | None = None) -> None:
    """Standard footer on each step detail page: back to sheet + configuration."""
    st.divider()
    st.markdown("### Customize & update")
    if hint:
        st.caption(hint)
    c1, c2, c3 = st.columns(3)
    with c1:
        st.page_link("pages/00_Process_overview.py", label="← Process overview (sheet)")
    with c2:
        st.page_link("pages/10_Configuration.py", label="Configuration & tuning")
    with c3:
        st.page_link("streamlit_app.py", label="Estimating Agent (run)")


def render_process_overview_sheet(*, show_home_link: bool = True) -> None:
    """Table-style layout: each row links to a dedicated step page."""
    st.markdown("### Pipeline process sheet")
    st.caption("Each **Open step** link opens a separate page with how the step works and where to change settings.")

    h0, h1, h2, h3 = st.columns([0.45, 2.0, 3.2, 1.35])
    h0.markdown("**#**")
    h1.markdown("**Step**")
    h2.markdown("**What happens**")
    h3.markdown("**Navigate**")

    st.divider()

    for step in PROCESS_STEPS:
        c0, c1, c2, c3 = st.columns([0.45, 2.0, 3.2, 1.35])
        with c0:
            st.markdown(f"**{step.order}**")
        with c1:
            st.markdown(f"**{step.title}**")
        with c2:
            st.caption(step.summary)
        with c3:
            st.page_link(step.page, label="Open step →")
        st.write("")

    st.divider()
    if show_home_link:
        st.page_link("streamlit_app.py", label="Estimating Agent — run package & view results")
