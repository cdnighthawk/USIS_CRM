"""
Configuration: edit JSON-backed presets and heuristics (separate page from the main run UI).

Linked from **Process overview** as step 0.
"""

from __future__ import annotations

import streamlit as st

from ui.streamlit_configuration import render_configuration_page

st.set_page_config(page_title="Configuration", layout="wide")

st.page_link("pages/00_Process_overview.py", label="← Process overview (sheet)")
st.page_link("streamlit_app.py", label="Estimating Agent (run)")

st.divider()
render_configuration_page()
