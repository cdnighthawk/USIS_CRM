"""
Streamlit page: split a multi-page PDF into single-page files (Revit/Bluebeam-style names).

Run the app from the project root: ``streamlit run streamlit_app.py``
"""

from __future__ import annotations

import io
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

import pandas as pd
import streamlit as st

from core.pdf_page_split import split_pdf_to_directory
from core.utils import sanitize_filename

st.title("Split PDF pages")
st.caption(
    "Upload a drawing PDF. Each page is saved as its own file, named from **PDF bookmarks**, "
    "**title-block text** (Sheet Name / Sheet Title), or **metadata** when available — same logic as the CLI."
)

uploaded = st.file_uploader(
    "Drop a PDF",
    type=["pdf"],
    accept_multiple_files=False,
    help="Uses server upload size limits from `.streamlit/config.toml`. Very large sets use a lot of RAM when building the ZIP.",
    max_upload_size=None,
)

name_source = st.selectbox(
    "How to name each page file",
    options=["auto", "bookmark", "text", "sequential"],
    index=0,
    format_func=lambda x: {
        "auto": "Auto — bookmarks, then title block, then metadata, then numbered fallback",
        "bookmark": "PDF bookmarks / outline only",
        "text": "Title block text only (no bookmarks)",
        "sequential": "Numbered only (YourFile_p0001.pdf)",
    }[x],
)

prefix = st.text_input(
    "Optional fallback prefix",
    value="",
    help="Replaces the uploaded filename stem for **numbered** fallback names only (e.g. project code).",
)

if st.button("Split into pages", type="primary"):
    if uploaded is None:
        st.warning("Upload a PDF first.")
    else:
        try:
            import fitz  # noqa: F401
        except ImportError:
            st.error("PyMuPDF is not installed. Run: `pip install pymupdf`")
            st.stop()

        with st.spinner("Splitting PDF…"):
            try:
                with TemporaryDirectory(prefix="split_pdf_") as td:
                    tdp = Path(td)
                    safe_name = sanitize_filename(uploaded.name)
                    src = tdp / safe_name
                    src.write_bytes(uploaded.getvalue())
                    out_dir = tdp / "pages"
                    manifest = split_pdf_to_directory(
                        src,
                        out_dir,
                        prefix=prefix.strip() or None,
                        name_source=name_source,
                        dry_run=False,
                    )
                    if not manifest:
                        st.warning("No pages were produced (empty PDF?).")
                        st.stop()

                    label_map = {
                        "sequential": "Sequential",
                        "bookmark": "PDF bookmark / outline",
                        "title_block": "Title block text (or sheet no. in text)",
                        "page_label": "PDF page label (often Revit sheet number)",
                        "metadata": "Document metadata",
                        "fallback": "Numbered fallback",
                        "pypdf_reader_only": "pypdf engine (PyMuPDF could not open file — names not inferred)",
                    }
                    rows = [
                        {
                            "Page": m["page"],
                            "Output file": m["filename"],
                            "Name source": label_map.get(m["name_source"], m["name_source"]),
                        }
                        for m in manifest
                    ]
                    buf = io.BytesIO()
                    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
                        for m in manifest:
                            p = Path(m["path"])
                            if p.is_file():
                                zf.write(p, arcname=m["filename"])

                    st.session_state["split_pdf_rows"] = rows
                    st.session_state["split_pdf_zip"] = buf.getvalue()
                    st.session_state["split_pdf_zip_name"] = f"{Path(safe_name).stem}_pages.zip"
            except Exception as e:
                st.error(f"Split failed: {e}")
                st.stop()

rows = st.session_state.get("split_pdf_rows")
if rows:
    st.success(f"Last split: **{len(rows)}** page PDF(s).")
    st.dataframe(pd.DataFrame(rows), use_container_width=True, hide_index=True)

zip_bytes = st.session_state.get("split_pdf_zip")
if zip_bytes:
    st.download_button(
        label="Download all pages (ZIP)",
        data=zip_bytes,
        file_name=st.session_state.get("split_pdf_zip_name") or "split_pages.zip",
        mime="application/zip",
        key="dl_split_zip",
    )
    if st.button("Clear results", key="clear_split"):
        for k in ("split_pdf_rows", "split_pdf_zip", "split_pdf_zip_name"):
            st.session_state.pop(k, None)
        st.rerun()
