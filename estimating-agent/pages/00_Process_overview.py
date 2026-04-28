"""
Process overview: one sheet of every pipeline step, each linked to its own detail page.

Open from the sidebar (Streamlit lists pages alphabetically — this page is named ``00_`` so it appears first)
or from **Estimating Agent** → Process guide.
"""

from __future__ import annotations

import streamlit as st

from ui.process_overview import render_process_overview_sheet

st.set_page_config(page_title="Process overview", layout="wide")

st.title("Estimating Agent — process overview")
st.caption(
    "Use the **sheet** below like a checklist: open a step to read what it does, which modules implement it, "
    "and where to adjust settings (especially **Configuration & tuning**)."
)

render_process_overview_sheet(show_home_link=True)
