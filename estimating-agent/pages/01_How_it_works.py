"""
Legacy entry: the full process sheet now lives on **Process overview**.

This page stays so old bookmarks still work.
"""

from __future__ import annotations

import streamlit as st

st.set_page_config(page_title="How it works", layout="wide")

st.info(
    "The **interactive process sheet** (every step, each with its own detail page) is now on **Process overview**."
)
st.page_link("pages/00_Process_overview.py", label="Open Process overview (recommended)", use_container_width=True)
st.divider()
st.page_link("streamlit_app.py", label="Estimating Agent — run package & view results")
