"""Turn stepped-pipeline ``details`` payloads into Streamlit tables (not raw JSON)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd
import streamlit as st


def _safe_df(rows: list[dict[str, Any]], *, empty_msg: str) -> None:
    if not rows:
        st.caption(empty_msg)
        return
    st.dataframe(pd.DataFrame(rows), use_container_width=True, hide_index=True)


def render_stepped_step_details(phase: int, details: dict[str, Any]) -> None:
    """Render ``execute_stepped_phase`` ``details`` by phase: tables first, metrics where useful."""
    if not details:
        st.caption("No structured details for this step.")
        return

    if phase == 0:
        st.subheader("Package summary")
        m1, m2, m3 = st.columns(3)
        with m1:
            st.metric("Files", details.get("file_count", "—"))
        with m2:
            st.metric("PDFs", len(details.get("pdfs") or []))
        with m3:
            sb = details.get("spec_book")
            st.caption("Spec book (chosen)")
            st.text(str(sb) if sb else "—")

        st.subheader("PDF classification")
        pdfs = details.get("pdfs") or []
        rows: list[dict[str, Any]] = []
        for p in pdfs:
            if not isinstance(p, dict):
                continue
            path_str = str(p.get("path", ""))
            rows.append(
                {
                    "Filename": Path(path_str).name if path_str else "—",
                    "Category": p.get("category", ""),
                    "File type": p.get("file_type", ""),
                    "Likely bid package": p.get("likely_bid_package", False),
                    "Bid / ITB signals": (p.get("likely_bid_package_reason") or "")[:200],
                    "Score detail": (p.get("detail") or "")[:120],
                }
            )
        cap = 250
        if len(rows) > cap:
            st.caption(f"Showing first **{cap}** of **{len(rows)}** PDFs.")
            rows = rows[:cap]
        _safe_df(rows, empty_msg="No PDF rows in ingest summary.")
        st.caption(f"Root: `{details.get('root_dir', '')}`")

    elif phase == 1:
        st.subheader("Spec & TOC snapshot")
        counts = details.get("spec_toc_counts") or {}
        m1, m2, m3, m4 = st.columns(4)
        with m1:
            st.metric("TOC (bookmarks)", int(counts.get("bookmarks") or 0))
        with m2:
            st.metric("TOC (text parse)", int(counts.get("text_parsed") or 0))
        with m3:
            st.metric("Title context (chars)", int(details.get("title_context_chars") or 0))
        with m4:
            st.caption("Spec PDF")
            st.text(str(details.get("spec_pdf", ""))[:120])

    elif phase == 2:
        st.subheader("Bid scan snapshot")
        m1, m2 = st.columns(2)
        with m1:
            st.metric("Keyword hits (total)", int(details.get("keyword_hits") or 0))
        with m2:
            st.caption("Primary source")
            st.text(str(details.get("primary_source") or "—"))

        pkgs = details.get("packages_detected") or []
        st.subheader("Detected packages")
        pkg_rows: list[dict[str, Any]] = []
        for p in pkgs:
            if not isinstance(p, dict):
                continue
            secs = p.get("section_numbers") or []
            pkg_rows.append(
                {
                    "Package name": (p.get("name") or "")[:200],
                    "# sections": p.get("section_count", len(secs)),
                    "CSI sections": ", ".join(str(s) for s in secs)[:500],
                    "Excerpt": (p.get("excerpt") or "")[:280],
                }
            )
        _safe_df(pkg_rows, empty_msg="No packages in this scan.")

        st.subheader("Sections to bid (shortlist)")
        labels = details.get("sections_to_bid") or []
        sec_rows: list[dict[str, str]] = []
        for lab in labels:
            s = str(lab)
            if " — " in s:
                num, title = s.split(" — ", 1)
                sec_rows.append({"Section": num.strip(), "Title": title.strip()[:200]})
            else:
                sec_rows.append({"Section": s, "Title": ""})
        _safe_df(sec_rows, empty_msg="No sections in shortlist.")

    elif phase == 3:
        st.subheader("CSI section starts (sample)")
        samples = details.get("sample_starts") or []
        _safe_df(samples, empty_msg="No boundary samples.")

    elif phase == 4:
        st.subheader("Per-section reports (summary)")
        reps = details.get("reports") or []
        _safe_df(reps, empty_msg="No section report rows.")

    elif phase == 5:
        st.subheader("Warnings (first 15)")
        warns = details.get("warnings_head") or []
        if warns:
            st.dataframe(pd.DataFrame({"Warning": [str(w) for w in warns]}), use_container_width=True, hide_index=True)
        else:
            st.caption("No warnings in head list.")

        st.subheader("Drawing review notes")
        notes = details.get("drawing_review_notes") or []
        if notes:
            st.dataframe(pd.DataFrame({"Note": [str(n) for n in notes]}), use_container_width=True, hide_index=True)
        else:
            st.caption("No drawing-review notes in payload.")

    else:
        st.caption(f"Unknown phase {phase} — showing raw structure below.")
        st.json(details)
