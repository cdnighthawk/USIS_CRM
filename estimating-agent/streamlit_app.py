"""
Streamlit UI: upload zip, run pipeline, view results, download Markdown / Excel.

Run from project root:
  streamlit run streamlit_app.py
"""

from __future__ import annotations

import html
import io
import json
import logging
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path

import pandas as pd
import streamlit as st

from config.presets import TaskPipelineSettings, get_default_task_settings, load_task_settings
from core.pipeline import EstimatingPipeline
from core.pipeline_stepped import LAST_PHASE, STEP_TITLES, SteppedRunContext, execute_stepped_phase
from core.report_export import write_excel_report, write_full_markdown
from core.run_output import make_run_output_dir, write_run_artifacts
from core.utils import attach_processing_log_file, canonicalize_section_number, open_path, sanitize_filename, setup_logging
from ui.stepped_step_display import render_stepped_step_details

OUTPUT_BASE = Path("outputs")
STEPPED_RUNS_DIR = OUTPUT_BASE / "stepped_runs"
# Intended per-file cap when project `.streamlit/config.toml` is loaded (megabytes).
_MAX_UPLOAD_MB = 20480


def _fmt_server_upload_limit() -> str:
    mb = int(st.get_option("server.maxUploadSize"))
    if mb >= 1024:
        return f"{mb // 1024} GB"
    return f"{mb} MB"


def _normalize_upload_rel_path(name: str) -> Path:
    return Path(str(name).replace("\\", "/"))


def _directory_upload_output_slug(files: list) -> str:
    if not files:
        return "UploadedFolder"
    first = _normalize_upload_rel_path(files[0].name)
    if len(first.parts) >= 2:
        return sanitize_filename(first.parts[0], max_len=50).strip("_") or "UploadedFolder"
    return "UploadedFolder"


def _looks_like_browser_url(s: str) -> bool:
    low = s.strip().lower()
    return low.startswith("http://") or low.startswith("https://") or low.startswith("localhost")


def _materialize_uploaded_folder(files: list, tmp_path: Path) -> Path:
    """Rebuild a folder tree from Streamlit ``accept_multiple_files='directory'`` uploads."""
    slug = _directory_upload_output_slug(files)
    root = tmp_path / slug
    root.mkdir(parents=True, exist_ok=True)
    rels = [_normalize_upload_rel_path(f.name) for f in files]
    common_top = rels[0].parts[0] if rels and rels[0].parts else ""
    uniform = bool(common_top) and all(len(r.parts) > 0 and r.parts[0] == common_top for r in rels)
    for f in files:
        rel = _normalize_upload_rel_path(f.name)
        if uniform and len(rel.parts) > 1:
            rel = Path(*rel.parts[1:])
        dest = root / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(f.getvalue())
    return root


_BID_DOC_NAME_HINTS = (
    "bid",
    "package",
    "itb",
    "invitation",
    "scope",
    "trade",
    "00 ",
    " 00 ",
    "division 00",
    "div 00",
    "instruction",
    "formal",
)

_STRONG_RISK_TERMS = (
    "prevailing wage",
    "prevailing",
    "project labor agreement",
    "union ",
    "hazmat",
    "hazardous",
    "asbestos",
    "lead-based",
    "silica",
    "off-hours",
    "off hours",
    "after hours",
    "night work",
    "weekend work",
    "ocip",
    "ccip",
    "wrap-up",
)

_MODERATE_RISK_TERMS = (
    "liquidated",
    "penalt",
    "retention",
    "performance bond",
    "payment bond",
    "weather delay",
    "acceleration",
    "consequential",
)


def _init_task_checkbox_state() -> None:
    defaults = load_task_settings().model_dump()
    for k, v in defaults.items():
        sk = f"task_cb_{k}"
        if sk not in st.session_state:
            st.session_state[sk] = v


def _task_settings_from_ui() -> TaskPipelineSettings:
    return TaskPipelineSettings(
        **{k: bool(st.session_state.get(f"task_cb_{k}", True)) for k in TaskPipelineSettings.model_fields}
    )


def _likely_bid_package_filename(name: str) -> bool:
    lower = name.lower()
    return any(h in lower for h in _BID_DOC_NAME_HINTS)


def _pdf_page_count(path: Path, max_pages_cap: int = 20_000) -> int | None:
    try:
        import fitz

        doc = fitz.open(path)
        try:
            return min(doc.page_count, max_pages_cap)
        finally:
            doc.close()
    except Exception:
        return None


def _classification_table(ingest: dict, *, page_limit: int = 100) -> pd.DataFrame:
    rows: list[dict] = []
    pdfs = ingest.get("pdfs") or []
    for i, p in enumerate(pdfs):
        path_str = p.get("path") or ""
        path = Path(path_str)
        name = path.name if path_str else "—"
        size_str = "—"
        pages: int | str = "—"
        if path_str and path.is_file():
            try:
                size_str = f"{path.stat().st_size / 1024 / 1024:.2f} MB"
            except OSError:
                size_str = "—"
            if i < page_limit:
                pc = _pdf_page_count(path)
                pages = pc if pc is not None else "—"
            else:
                pages = "(skipped)"
        likely = bool(p.get("likely_bid_package", False))
        rows.append(
            {
                "Filename": name,
                "File type": p.get("file_type", p.get("category", "—")),
                "Category": p.get("category", "—"),
                "Pages": pages,
                "Size": size_str,
                "Likely bid package": likely,
                "Bid / ITB signals": (p.get("likely_bid_package_reason") or "")[:220],
            }
        )
    if len(pdfs) > page_limit:
        rows.append(
            {
                "Filename": f"… {len(pdfs) - page_limit} more PDF(s) (page counts not loaded)",
                "File type": "",
                "Category": "",
                "Pages": "",
                "Size": "",
                "Likely bid package": False,
                "Bid / ITB signals": "",
            }
        )
    return pd.DataFrame(rows)


def _style_classification_df(df: pd.DataFrame):
    """Highlight rows where standalone bid / ITB heuristics fired."""

    def _row_style(row: pd.Series) -> list[str]:
        if bool(row.get("Likely bid package")):
            return ["background-color: #fef3c7"] * len(row)
        return [""] * len(row)

    return df.style.apply(_row_style, axis=1)


def _sections_table(result) -> pd.DataFrame:
    rows = []
    for s in result.final_sections:
        rows.append(
            {
                "Section Number": s.section_number,
                "Title": s.title,
                "Source": s.source,
                "Quick Notes": s.reasoning,
            }
        )
    return pd.DataFrame(rows)


def _spec_sections_review_table(result) -> pd.DataFrame:
    """
    One row per spec section to bid: page span, extraction size, counts, short summary preview.
    """
    by_sec: dict[str, object] = {}
    for r in result.section_reports:
        by_sec[canonicalize_section_number(r.section_number)] = r

    rows: list[dict] = []
    for s in result.final_sections:
        key = canonicalize_section_number(s.section_number)
        r = by_sec.get(key)
        if r is None:
            rows.append(
                {
                    "Section": s.section_number,
                    "Title": (s.title or "")[:120],
                    "Source": s.source,
                    "Spec pages": "—",
                    "Pages (count)": "—",
                    "Extracted (chars)": 0,
                    "Drawings": 0,
                    "Submittals": 0,
                    "Flags": 0,
                    "Takeaways": 0,
                    "Summary preview": (s.reasoning or "")[:280].replace("\n", " "),
                }
            )
            continue
        loc = r.location
        if loc:
            p0, p1 = loc.page_from + 1, loc.page_to + 1
            span = f"{p0}–{p1}" if p0 != p1 else str(p0)
            n_pages = loc.page_to - loc.page_from + 1
        else:
            span, n_pages = "—", None
        ss = r.structured_summary
        excerpt = (r.extracted_text_sample or "").strip()
        rows.append(
            {
                "Section": r.section_number,
                "Title": (r.title or s.title or "")[:120],
                "Source": (r.source_label or s.source or "")[:80],
                "Spec pages": span,
                "Pages (count)": n_pages if n_pages is not None else "—",
                "Extracted (chars)": len(excerpt),
                "Drawings": len(r.referenced_drawings or []),
                "Submittals": len(r.mandatory_submittals or []),
                "Flags": len(ss.go_no_go_flags or []),
                "Takeaways": len(ss.key_takeaways or []),
                "Summary preview": (r.mini_summary or "")[:280].replace("\n", " "),
            }
        )
    return pd.DataFrame(rows)


def _flat_export_table(result) -> pd.DataFrame:
    from core.report_export import _flatten_report_for_row

    return pd.DataFrame([_flatten_report_for_row(r) for r in result.section_reports])


def _markdown_quick(result) -> str:
    ps = result.project_summary
    lines: list[str] = ["# Estimating Agent — Summary\n\n"]
    lines.append("## Project summary\n\n")
    lines.append(f"- Spec PDF: {ps.get('spec_pdf_path', 'n/a')}\n")
    lines.append(f"- Bid source: {ps.get('bid_source_mode')} (confidence: {ps.get('bid_package_confidence')})\n")
    lines.append(f"- Total time: {ps.get('timing_seconds_total', 0):.2f}s\n\n")
    lines.append("## Warnings\n\n")
    for w in result.warnings:
        lines.append(f"- {w}\n")
    lines.append("\n## Sections\n\n")
    for s in result.final_sections:
        lines.append(f"- **{s.section_number}** ({s.source}): {s.title}\n")
    lines.append("\n## Per-section mini summaries\n\n")
    for r in result.section_reports:
        lines.append(f"### {r.section_number}\n\n{r.mini_summary}\n\n")
    return "".join(lines)


def _flag_severity(flag: str) -> str:
    low = flag.lower()
    if any(t in low for t in _STRONG_RISK_TERMS):
        return "strong"
    if any(t in low for t in _MODERATE_RISK_TERMS):
        return "moderate"
    return "default"


def _render_go_no_go_flags(flags: list[str]) -> None:
    if not flags:
        st.caption("No heuristic go/no-go flags for this section.")
        return
    st.markdown("**Go / No-Go flags** (strong risks in red, others in orange)")
    for flag in flags:
        safe = html.escape(flag[:500])
        sev = _flag_severity(flag)
        color = "#b91c1c" if sev == "strong" else "#c2410c" if sev == "moderate" else "#92400e"
        st.markdown(
            f'<p style="color:{color};margin:0.25em 0;line-height:1.35;">{safe}</p>',
            unsafe_allow_html=True,
        )


def _zip_run_folder(run_dir: Path) -> bytes:
    buf = io.BytesIO()
    names = ["summary.md", "pipeline_result.json", "full_report.xlsx", "raw_bid_package_scan.txt", "processing.log"]
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name in names:
            fp = run_dir / name
            if fp.is_file():
                zf.write(fp, arcname=name)
    buf.seek(0)
    return buf.read()


def _tail_log(path: Path, max_lines: int = 100) -> str:
    if not path.is_file():
        return ""
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""
    lines = text.splitlines()
    if len(lines) <= max_lines:
        return text
    return "\n".join(lines[-max_lines:]) + f"\n\n… ({len(lines) - max_lines} earlier lines omitted)"


def _clear_stepped_state(*, clear_log: bool = True) -> None:
    keys = [
        "stepped_active",
        "stepped_ctx",
        "stepped_phase",
        "stepped_do_step",
        "stepped_show_dialog",
        "stepped_pending_dialog",
        "stepped_persist_root",
        "stepped_final_ack",
        "stepped_run_output_dir",
    ]
    for k in keys:
        st.session_state.pop(k, None)
    if clear_log:
        st.session_state.pop("stepped_results_log", None)


def _append_stepped_log(entry: dict) -> None:
    log = st.session_state.setdefault("stepped_results_log", [])
    log.append(
        {
            "phase": entry.get("phase"),
            "title": entry.get("title"),
            "summary_md": entry.get("summary_md"),
            "details": entry.get("details"),
            "fatal": entry.get("fatal"),
        }
    )


st.set_page_config(page_title="Estimating Agent", layout="wide", initial_sidebar_state="expanded")

setup_logging()

st.title("Estimating Agent")
st.caption("BuildingConnected package → classification → bid detection → sections to bid → per-section reports")

_init_task_checkbox_state()

with st.sidebar:
    st.header("Run setup")
    _srv_ul_mb = int(st.get_option("server.maxUploadSize"))
    if _srv_ul_mb < _MAX_UPLOAD_MB:
        st.warning(
            f"The server upload limit is **{_srv_ul_mb} MB** (not {_MAX_UPLOAD_MB // 1024} GB). "
            "Run Streamlit from the **project root** (the folder that contains `.streamlit/config.toml`), "
            "e.g. `cd …\\estimating-agent` then `streamlit run streamlit_app.py`. "
            "For large drawing PDFs without HTTP upload, use **Local path on this PC** or the CLI."
        )
    st.markdown(
        """
**Finish-work workflow:** upload a **zip** or a whole **folder**, confirm classification, then scan **Quick Review** for go/no-go flags.
        """
    )
    uploaded_zip = None
    uploaded_folder = None
    local_path_input = ""
    pkg_source = st.radio(
        "Package source",
        ("Zip archive", "Folder upload", "Local path on this PC"),
        horizontal=True,
        help="**Local path** reads the zip or folder from disk where Streamlit is running (same machine as Downloads). No upload size limit.",
    )
    if pkg_source == "Zip archive":
        uploaded_zip = st.file_uploader(
            "Zip file",
            type=["zip"],
            help=(
                f"Up to {_fmt_server_upload_limit()} per file (server `maxUploadSize`). "
                "For a path under Downloads without uploading, choose **Local path on this PC**."
            ),
            max_upload_size=None,
            key="pkg_zip",
        )
    elif pkg_source == "Folder upload":
        st.caption(
            "**Why no .zip here?** Folder upload uses your browser’s **folder** picker: you choose an "
            "**extracted** project directory (a real folder on disk). A `.zip` is a **single file**, so it does "
            "not show up in that dialog. For a zip, use **Zip archive** above, or **Local path** with the path to the `.zip`."
        )
        uploaded_folder = st.file_uploader(
            "Project folder",
            type=None,
            accept_multiple_files="directory",
            help=(
                "Opens a **directory** chooser only — not a file list. Select the **unzipped** package root. "
                "For `.zip` files use **Zip archive** or **Local path**. "
                f"Per-file limit ~{_fmt_server_upload_limit()}; many files add up in RAM."
            ),
            max_upload_size=None,
            key="pkg_folder",
        )
    else:
        local_path_input = st.text_input(
            "Full path to .zip or extracted folder",
            key="local_pkg_path",
            help=(
                "Windows file path only — e.g. C:\\Users\\…\\Downloads\\project.zip. "
                "Do **not** paste http://localhost:8501 (that is the app URL in your browser, not a file)."
            ),
            placeholder=r"C:\Users\...\Downloads\project.zip",
        )
    verbose = st.checkbox("Verbose logging", value=False, key="verbose_logging", help="DEBUG in console and processing.log")
    skip_excel = st.checkbox(
        "Skip Excel on disk",
        value=False,
        key="skip_excel_disk",
        help="Faster run; summary.md and JSON still written",
    )
    step_through_mode = st.checkbox(
        "**Step-through mode** (temporary)",
        value=False,
        key="step_through_dev",
        help="After each pipeline stage, a popup shows results; click **Continue** to proceed. "
        "Uses a folder under outputs/stepped_runs/ (survives Streamlit reruns). Remove this when automation is ready.",
    )
    if st.session_state.get("stepped_active"):
        if st.button("Cancel stepped run", use_container_width=True):
            _clear_stepped_state(clear_log=False)
            st.rerun()

    st.divider()
    st.subheader("Task pipeline")
    st.caption("Keys match `config/task_settings.json`.")
    r1, r2 = st.columns(2)
    with r1:
        if st.button("Reload JSON", use_container_width=True):
            for k, v in load_task_settings().model_dump().items():
                st.session_state[f"task_cb_{k}"] = v
            st.rerun()
    with r2:
        if st.button("Reset defaults", use_container_width=True):
            for k, v in get_default_task_settings().model_dump().items():
                st.session_state[f"task_cb_{k}"] = v
            st.rerun()

    keys = sorted(TaskPipelineSettings.model_fields.keys())
    for k in keys:
        st.checkbox(k.replace("_", " ").title(), key=f"task_cb_{k}")

    from config import config_manager as cm_sidebar

    cm_sidebar.ensure_config_files()
    with st.expander("Current config", expanded=False):
        _s = cm_sidebar.get_config_summary()
        st.caption(
            f"Preset sections: **{_s['preset_spec_sections']}** · "
            f"Bid keywords: **{_s['bid_package_keywords']}** · "
            f"Go/no-go: **{_s['go_no_go_red_flags']}** · "
            f"Submittal: **{_s['submittal_keywords']}** · "
            f"Qty tokens: **{_s['quantity_flag_words']}** · "
            f"Excluded divs: **{_s['excluded_bid_divisions']}**"
        )

    st.divider()
    st.subheader("Process guide")
    st.page_link("pages/00_Process_overview.py", label="Process overview — all steps (sheet + links)")
    st.caption("Each step opens its own page: how it works, where to verify, and where to change settings.")

    run_clicked = st.button("Run estimation", type="primary", use_container_width=True)

main_placeholder = st.container()

if st.session_state.get("stepped_do_step") and st.session_state.get("stepped_active"):
    ctx = st.session_state["stepped_ctx"]
    ph = st.session_state["stepped_phase"]
    task_settings = _task_settings_from_ui()
    pipeline = EstimatingPipeline(work_dir=ctx.work_dir, task_settings=task_settings)
    prog = st.progress(0.0, text=STEP_TITLES[ph] if ph < len(STEP_TITLES) else "…")
    st.markdown("**Step-through run** — executing one stage, then a popup will appear.")
    try:

        def _on_stage(label: str, frac: float) -> None:
            prog.progress(min(frac, 0.995), text=label[:120])

        def _on_section(i: int, n: int, sec: str) -> None:
            st.caption(f"Section `{sec}` — {i + 1} / {n}")

        out = execute_stepped_phase(
            ph,
            pipeline,
            ctx,
            task_settings=task_settings,
            section_progress=_on_section,
            stage_callback=_on_stage,
        )
    except Exception as e:
        st.error(f"**Step-through failed:** {e}")
        _clear_stepped_state(clear_log=False)
        st.stop()
    _append_stepped_log(out)
    st.session_state["stepped_ctx"] = ctx
    st.session_state["stepped_pending_dialog"] = out
    st.session_state["stepped_do_step"] = False
    st.session_state["stepped_show_dialog"] = True
    if out.get("fatal") and out.get("early_pipeline_result") is not None:
        st.session_state["last_result"] = out["early_pipeline_result"]
    st.rerun()

if st.session_state.get("stepped_show_dialog") and st.session_state.get("stepped_pending_dialog"):
    pay = st.session_state["stepped_pending_dialog"]

    @st.dialog(pay.get("title", "Step finished"))
    def stepped_ack_dialog() -> None:
        st.markdown(pay.get("summary_md", ""))
        ph = int(pay.get("phase", -1))
        with st.expander("Step details (tables)", expanded=True):
            render_stepped_step_details(ph, pay.get("details") or {})
        with st.expander("Raw JSON (debug)", expanded=False):
            st.json(pay.get("details") or {})
        if pay.get("fatal"):
            st.warning("Cannot continue — fix the issue or choose another package.")
            if st.button("Dismiss", type="primary", key="stepped_dismiss_fatal"):
                st.session_state["stepped_show_dialog"] = False
                _clear_stepped_state(clear_log=False)
                st.rerun()
            return
        is_last = int(pay.get("phase", 0)) >= LAST_PHASE
        if is_last and pay.get("pipeline_result") is not None:
            if st.button("Finish — save reports & load results", type="primary", key="stepped_finish_run"):
                res = pay["pipeline_result"]
                run_dir = Path(st.session_state.get("stepped_run_output_dir") or "")
                if run_dir.is_dir():
                    res.project_summary["output_run_dir"] = str(run_dir.resolve())
                    log_level = logging.DEBUG if st.session_state.get("verbose_logging") else logging.INFO
                    attach_processing_log_file(run_dir / "processing.log", log_level)
                    write_run_artifacts(
                        res,
                        run_dir,
                        write_excel=not st.session_state.get("skip_excel_disk", False),
                        write_json=True,
                        write_raw_scan=True,
                    )
                st.session_state["last_result"] = res
                st.session_state["result_json"] = json.dumps(res.model_dump(mode="json"), indent=2)
                st.session_state["run_output_dir"] = st.session_state.get("stepped_run_output_dir", "")
                st.session_state["stepped_show_dialog"] = False
                _clear_stepped_state(clear_log=False)
                st.session_state.pop("last_run_error", None)
                st.rerun()
            return
        if st.button("Continue to next step", type="primary", key="stepped_continue"):
            st.session_state["stepped_show_dialog"] = False
            st.session_state["stepped_phase"] = int(pay.get("phase", 0)) + 1
            st.session_state["stepped_do_step"] = True
            st.rerun()

    stepped_ack_dialog()

if run_clicked:
    use_zip = pkg_source == "Zip archive"
    use_folder = pkg_source == "Folder upload"
    use_local = pkg_source == "Local path on this PC"

    local_resolved: Path | None = None
    local_ready = False

    if use_local:
        raw = (local_path_input or "").strip().strip('"')
        if not raw:
            st.warning("Enter the **full path** to your .zip or folder (on the PC where Streamlit runs).")
        elif _looks_like_browser_url(raw):
            st.error(
                "That looks like a **browser address** (e.g. http://localhost:8501), not a file path. "
                "Open File Explorer, go to your **Downloads** folder, **Shift+Right‑click** the `.zip` → **Copy as path**, and paste that here."
            )
        else:
            p = Path(raw).expanduser()
            try:
                p = p.resolve()
            except OSError:
                pass
            if not p.exists():
                st.error(f"Path not found (from Streamlit’s machine): `{p}`")
            elif p.is_file() and p.suffix.lower() != ".zip":
                st.error("File must be a **.zip** archive, or enter a **folder** path.")
            elif p.is_file() and not zipfile.is_zipfile(p):
                st.error("Not a valid zip file.")
            elif not p.is_dir() and not p.is_file():
                st.error("Path must be a file or directory.")
            else:
                local_resolved = p
                local_ready = True
    elif use_zip and uploaded_zip is None:
        st.warning("Upload a **zip** in the sidebar first.")
    elif use_folder and not uploaded_folder:
        st.warning("Use **Folder upload** and select a **folder** in the sidebar (or switch to Zip / Local path).")

    should_run = (
        (use_zip and uploaded_zip is not None)
        or (use_folder and bool(uploaded_folder))
        or (use_local and local_ready)
    )

    if should_run:
        log_level = logging.DEBUG if st.session_state.get("verbose_logging") else logging.INFO
        setup_logging(log_level)

        if st.session_state.get("step_through_dev"):
            STEPPED_RUNS_DIR.mkdir(parents=True, exist_ok=True)
            ts = datetime.now().strftime("%Y%m%d_%H%M%S")
            persist = STEPPED_RUNS_DIR / f"run_{ts}"
            persist.mkdir(parents=True)
            work_root = persist / "work"
            work_root.mkdir(parents=True)
            out_dir = persist / "pipeline_output"
            out_dir.mkdir(parents=True)
            attach_processing_log_file(out_dir / "processing.log", log_level)

            if use_local and local_resolved is not None:
                source_for_pipeline = local_resolved
            elif use_zip:
                zip_path = persist / sanitize_filename(uploaded_zip.name)
                zip_path.write_bytes(uploaded_zip.getvalue())
                if not zipfile.is_zipfile(zip_path):
                    st.error("Uploaded file is not a valid zip.")
                    st.stop()
                source_for_pipeline = zip_path
            else:
                source_for_pipeline = _materialize_uploaded_folder(uploaded_folder, persist / "_upload_staging")

            st.session_state["stepped_ctx"] = SteppedRunContext(
                source_path=source_for_pipeline,
                work_dir=work_root,
            )
            st.session_state["stepped_phase"] = 0
            st.session_state["stepped_do_step"] = True
            st.session_state["stepped_active"] = True
            st.session_state["stepped_persist_root"] = str(persist.resolve())
            st.session_state["stepped_run_output_dir"] = str(out_dir.resolve())
            st.session_state["stepped_show_dialog"] = False
            st.session_state["stepped_pending_dialog"] = None
            st.session_state["stepped_results_log"] = []
            st.session_state.pop("last_run_error", None)
            st.info(
                f"**Step-through started.** Workspace: `{persist}` — executing stage 1 after rerun."
            )
            st.rerun()

        progress = st.progress(0.0, text="Preparing…")
        st.markdown("**Tasks**")
        task_log = st.empty()
        active_step = st.empty()
        status = st.empty()
        err_box = st.empty()
        run_dir: Path | None = None
        task_steps: list[str] = ["Prepare temp workspace and output folder"]

        def _render_task_list() -> None:
            body = "\n\n".join(f"{i + 1}. {s}" for i, s in enumerate(task_steps))
            task_log.markdown(body if body else "—")

        _render_task_list()

        try:
            st.session_state.pop("stepped_results_log", None)
            with tempfile.TemporaryDirectory() as tmp:
                tmp_path = Path(tmp)
                if use_local and local_resolved is not None:
                    progress.progress(0.04, text=f"Using local path: {local_resolved.name}…")
                    source_for_pipeline = local_resolved
                elif use_zip:
                    zip_path = tmp_path / sanitize_filename(uploaded_zip.name)
                    zip_path.write_bytes(uploaded_zip.getvalue())
                    progress.progress(0.04, text="Saved upload — validating zip…")

                    if not zipfile.is_zipfile(zip_path):
                        err_box.error("Uploaded file is not a valid zip.")
                        st.stop()

                    source_for_pipeline = zip_path
                else:
                    progress.progress(0.04, text="Writing uploaded folder to temp workspace…")
                    source_for_pipeline = _materialize_uploaded_folder(uploaded_folder, tmp_path)

                OUTPUT_BASE.mkdir(parents=True, exist_ok=True)
                run_dir = make_run_output_dir(OUTPUT_BASE, source_for_pipeline, None)
                st.session_state["run_output_dir"] = str(run_dir.resolve())
                attach_processing_log_file(run_dir / "processing.log", log_level)

                work_root = tmp_path / "work"
                work_root.mkdir(parents=True, exist_ok=True)
                task_settings = _task_settings_from_ui()
                pipeline = EstimatingPipeline(work_dir=work_root, task_settings=task_settings)

                def on_stage(label: str, frac: float) -> None:
                    progress.progress(min(frac, 0.995), text=label[:140])
                    # High-frequency per-section updates: progress bar + line below, not the numbered list.
                    if "— extract & analyze" in label and label.startswith("Section "):
                        active_step.markdown(f"**Running:** {label}")
                        return
                    active_step.empty()
                    if not task_steps or task_steps[-1] != label:
                        task_steps.append(label)
                    _render_task_list()

                def on_section(i: int, n: int, sec: str) -> None:
                    status.markdown(f"**Section** `{sec}` — **{i + 1}** of **{n}**")

                result = pipeline.run(
                    source_for_pipeline,
                    section_progress=on_section,
                    stage_callback=on_stage,
                )

                active_step.empty()
                if not task_steps or task_steps[-1] != "Writing reports to disk (summary, JSON, logs)…":
                    task_steps.append("Writing reports to disk (summary, JSON, logs)…")
                _render_task_list()
                progress.progress(0.96, text="Writing reports…")
                result.project_summary["output_run_dir"] = str(run_dir.resolve())
                write_run_artifacts(
                    result,
                    run_dir,
                    write_excel=not st.session_state.get("skip_excel_disk", False),
                    write_json=True,
                    write_raw_scan=True,
                )

                progress.progress(1.0, text="Done")
                status.empty()
                err_box.empty()

                st.session_state["last_result"] = result
                st.session_state["result_json"] = json.dumps(result.model_dump(mode="json"), indent=2)
                st.session_state.pop("last_run_error", None)
                st.session_state.pop("show_full_log", None)
        except Exception as e:
            progress.progress(1.0, text="Failed")
            st.session_state["last_run_error"] = str(e)
            rd = str(run_dir.resolve()) if run_dir is not None else st.session_state.get("run_output_dir")
            if run_dir is not None:
                st.session_state["run_output_dir"] = rd
            with err_box:
                st.error(f"**Run failed:** {e}")
                if rd:
                    p = Path(rd) / "processing.log"
                    if p.is_file() and st.button("Show last 100 log lines"):
                        st.session_state["show_full_log"] = True
            st.session_state.pop("last_result", None)

if st.session_state.get("show_full_log") and st.session_state.get("run_output_dir"):
    with st.expander("processing.log (tail)", expanded=True):
        st.code(_tail_log(Path(st.session_state["run_output_dir"]) / "processing.log", 100), language="text")

if "last_result" in st.session_state:
    result = st.session_state["last_result"]
    ps = result.project_summary

    with main_placeholder:
        st.success(
            f"**{len(result.final_sections)}** section(s) to bid — "
            f"{ps.get('estimated_time_savings', 'Review key takeaways and flags below.')}"
        )

        m1, m2, m3, m4, m5 = st.columns(5)
        with m1:
            st.metric("Sections to bid", len(result.final_sections))
        with m2:
            st.metric("Processing time (s)", f"{ps.get('timing_seconds_total', 0):.1f}")
        with m3:
            st.metric("Spec pages (doc)", ps.get("spec_page_count", "—"))
        with m4:
            st.metric("Spec TOC rows", ps.get("spec_toc_entries", "—"))
        with m5:
            st.metric("Drawing PDFs", ps.get("drawing_pdf_count", "—"))

        run_dir_str = st.session_state.get("run_output_dir")
        run_dir = Path(run_dir_str) if run_dir_str else None

        tab_step, tab_class, tab_bid, tab_toc, tab_sec, tab_draw, tab_quick, tab_full, tab_logs = st.tabs(
            [
                "Step-through (dev)",
                "Upload & classification",
                "Bid package detection",
                "Spec contents",
                "Sections to bid",
                "Drawing review",
                "Quick review",
                "Full reports",
                "Logs",
            ]
        )

        with tab_step:
            st.markdown("### Step-through stage log")
            st.caption(
                "**Temporary:** each stage’s popup summary is also stored here for review. "
                "Disable **Step-through mode** in the sidebar for a normal one-shot run."
            )
            slog = list(st.session_state.get("stepped_results_log") or [])
            if not slog:
                st.info("No step-through stages recorded in this session yet.")
            else:
                for i, row in enumerate(slog):
                    title = row.get("title") or f"Stage {row.get('phase', i)}"
                    with st.expander(f"{title}", expanded=(i == len(slog) - 1)):
                        st.markdown(row.get("summary_md") or "—")
                        if row.get("fatal"):
                            st.error("This stage reported **fatal** — pipeline stopped.")
                        st.subheader("Stage results")
                        render_stepped_step_details(int(row.get("phase", -1)), row.get("details") or {})
                        with st.expander("Raw JSON (debug)", expanded=False):
                            st.json(row.get("details") or {})

        with tab_class:
            st.markdown("### PDF classification")
            if ps.get("per_section_extraction_used"):
                st.caption(
                    "Relevant CSI sections are extracted individually from the spec book (speed optimization active). "
                    "Bid-package detection may use separate ITB PDFs first, then an early spec slice, then a full-book fallback if needed."
                )
            else:
                st.caption("Filename, file role, size, page count (first 100 PDFs), and bid / ITB heuristics.")
            ctab = _classification_table(result.ingest)
            try:
                st.dataframe(_style_classification_df(ctab), use_container_width=True, hide_index=True)
            except Exception:
                st.dataframe(ctab, use_container_width=True, hide_index=True)
            with st.expander("Raw ingest JSON"):
                st.json(result.ingest)

        with tab_bid:
            st.markdown("### Bid package scan")
            scan = result.bid_package_scan or {}
            c1, c2, c3 = st.columns(3)
            with c1:
                st.metric("Confidence", str(scan.get("confidence_level", ps.get("bid_package_confidence", "—"))))
            with c2:
                n_pkg = len(scan.get("packages") or [])
                st.metric("Packages detected", n_pkg)
            with c3:
                fb = scan.get("recommend_preset_fallback", ps.get("bid_package_recommend_preset_fallback"))
                st.metric("Preset fallback?", "Yes" if fb else "No")
            src = scan.get("primary_source") or ps.get("bid_scan_primary_source")
            if src:
                st.caption(f"**Bid scan source:** `{src}` (score {scan.get('source_confidence_score', ps.get('bid_scan_source_confidence', '—'))})")

            if scan.get("recommend_preset_fallback"):
                st.warning(
                    "Detector recommends **preset fallback** — sections may come from your company preset list. "
                    "Check warnings and raw scan for reasons."
                )
            pkgs = scan.get("packages") or []
            if pkgs:
                st.markdown("#### Detected bid / trade packages")
                st.caption("Heuristic extractions from ITB / spec text — names and CSI links may need manual verification.")
                pkg_rows: list[dict] = []
                for i, p in enumerate(pkgs):
                    if isinstance(p, dict):
                        name = str(p.get("name") or "—")
                        secs = p.get("section_numbers") or []
                        excerpt = str(p.get("excerpt") or "")
                    else:
                        name = getattr(p, "name", "—") or "—"
                        secs = list(getattr(p, "section_numbers", None) or [])
                        excerpt = str(getattr(p, "excerpt", "") or "")
                    pkg_rows.append(
                        {
                            "#": i + 1,
                            "Package name": name[:500],
                            "CSI sections": ", ".join(str(s) for s in secs) if secs else "—",
                            "Section count": len(secs),
                        }
                    )
                pdf = pd.DataFrame(pkg_rows)
                st.dataframe(pdf, use_container_width=True, hide_index=True)
                with st.expander("Package detection excerpts (text windows)"):
                    for i, p in enumerate(pkgs):
                        if isinstance(p, dict):
                            name = str(p.get("name") or "—")
                            excerpt = str(p.get("excerpt") or "")
                        else:
                            name = getattr(p, "name", "—") or "—"
                            excerpt = str(getattr(p, "excerpt", "") or "")
                        st.markdown(f"**{i + 1}. {name}**")
                        st.text(excerpt[:2500] if excerpt else "—")
            st.markdown("**Keyword hits**")
            st.write(scan.get("keyword_hits", ps.get("keyword_hits", "—")))
            notes = list(scan.get("confidence_notes") or []) + list(scan.get("ambiguity_notes") or [])
            if notes:
                st.markdown("**Notes**")
                for n in notes:
                    st.markdown(f"- {n}")
            with st.expander("Full bid_package_scan JSON"):
                st.json(scan)

        with tab_toc:
            st.markdown("### Specification table of contents")
            st.caption(
                "Merged from **PDF bookmarks** (when present) and **text lines** on early pages "
                "that look like CSI numbers + title + page. Image-based TOCs are not extracted."
            )
            toc = result.spec_toc or {}
            entries = list(toc.get("entries") or [])
            c1, c2, c3 = st.columns(3)
            with c1:
                st.metric("TOC rows (merged)", toc.get("entry_count", len(entries)))
            with c2:
                st.metric("From bookmarks", toc.get("bookmark_row_count", 0))
            with c3:
                st.metric("From text parse", toc.get("text_parsed_row_count", 0))
            for n in toc.get("notes") or []:
                st.info(n)
            q = st.text_input(
                "Search (section, title, source, page)",
                value="",
                key="spec_toc_search",
                placeholder="e.g. 03 30 00, concrete, bookmark",
            )
            if entries:
                rows: list[dict] = []
                for e in entries:
                    rows.append(
                        {
                            "Section": e.get("section_number") or "",
                            "Title": (e.get("title") or "")[:300],
                            "Page (1-based)": e.get("page_1based", ""),
                            "Source": e.get("source", ""),
                            "Depth": e.get("depth", ""),
                        }
                    )
                df = pd.DataFrame(rows)
                ql = (q or "").strip().lower()
                if ql:
                    mask = (
                        df["Section"].str.lower().str.contains(ql, na=False)
                        | df["Title"].str.lower().str.contains(ql, na=False)
                        | df["Source"].str.lower().str.contains(ql, na=False)
                        | df["Page (1-based)"].astype(str).str.contains(ql, na=False)
                    )
                    df = df[mask]
                st.dataframe(df, use_container_width=True, hide_index=True, height=min(520, 28 * (len(df) + 1)))
                st.caption(f"Showing **{len(df)}** row(s) — full list in `pipeline_result.json` → `spec_toc`.")
            else:
                st.warning("No TOC rows extracted — spec may lack bookmarks and parseable text TOC, or TOC may be rasterized.")
            with st.expander("Raw spec_toc JSON"):
                st.json(toc)

        with tab_sec:
            st.markdown("### Specification sections — review table")
            st.caption(
                "Each row is one **CSI section** pulled from the spec book: PDF page span, how much text was captured, "
                "and quick counts. Open **Quick review** for bullets, or **Full reports** for Excel / full narrative."
            )
            spec_df = _spec_sections_review_table(result)
            qspec = st.text_input(
                "Filter table (section, title, source, preview)",
                value="",
                key="spec_review_filter",
                placeholder="e.g. 03 30, concrete, submittal",
            )
            ql = (qspec or "").strip().lower()
            if ql:
                mask = (
                    spec_df["Section"].astype(str).str.lower().str.contains(ql, na=False)
                    | spec_df["Title"].astype(str).str.lower().str.contains(ql, na=False)
                    | spec_df["Source"].astype(str).str.lower().str.contains(ql, na=False)
                    | spec_df["Summary preview"].astype(str).str.lower().str.contains(ql, na=False)
                )
                spec_df = spec_df[mask]
            st.dataframe(
                spec_df,
                use_container_width=True,
                hide_index=True,
                height=min(560, 36 * (len(spec_df) + 1)),
            )
            st.caption(f"Showing **{len(spec_df)}** row(s).")

            with st.expander("Shortlist only (section / title / source / notes)"):
                st.dataframe(_sections_table(result), use_container_width=True, hide_index=True)

        with tab_draw:
            dr = result.drawing_review or {}
            st.markdown("### Drawing set review (after spec)")
            st.caption(
                "All **drawing-set** PDFs can appear in the inventory (up to a scan cap). "
                "**Discipline** column is a rough guess from filename + first-page text — "
                "every architect labels differently; extend prefixes in `drawing_review.py` when needed."
            )
            c1, c2, c3, c4, c5 = st.columns(5)
            with c1:
                st.metric("In inventory", dr.get("drawing_pdf_total", "—"))
            with c2:
                st.metric("All drawing PDFs", dr.get("drawing_set_pdf_total", "—"))
            with c3:
                st.metric("Spec sheet callouts", dr.get("spec_drawing_refs_count", "—"))
            with c4:
                st.metric("Matched to files", len(dr.get("ref_matches") or []))
            with c5:
                st.metric("Unmatched callouts", len(dr.get("unmatched_refs") or []))
            ef = dr.get("estimate_focus_arch_interior") or {}
            bs = dr.get("building_scope") or {}
            if ef or bs:
                st.markdown("#### Arch / interior focus and building scope (heuristic)")
                c6, c7 = st.columns(2)
                with c6:
                    st.metric(
                        "Arch / interior PDFs (guess)",
                        ef.get("file_count", "—"),
                    )
                    st.caption(ef.get("description") or "")
                with c7:
                    mb = bs.get("multi_building_likely")
                    st.metric(
                        "Multi-building (from names)",
                        "Likely yes" if mb else "Unclear / no",
                        help="From BUILDING N, BLDG N, and A1-/M2-style sheet prefixes",
                    )
                    st.caption(
                        f"Confidence: **{bs.get('confidence', '—')}** — "
                        f"ids: `{bs.get('building_numbers_guess', [])}`"
                    )
            only_ai = st.checkbox(
                "Show only arch / interior rows (discipline guess)",
                value=False,
                key="draw_inv_arch_interior_only",
            )
            for n in dr.get("notes") or []:
                st.info(n)
            chk = dr.get("key_schedule_checklist") or []
            if chk:
                st.markdown("#### Finish & schedule checklist (heuristic)")
                st.dataframe(
                    pd.DataFrame(
                        [
                            {
                                "Item": x.get("label", ""),
                                "Status": x.get("status", ""),
                                "Likely files": "; ".join((x.get("likely_files") or [])[:8]),
                            }
                            for x in chk
                        ]
                    ),
                    use_container_width=True,
                    hide_index=True,
                )
            inv_rows = []
            for row in dr.get("drawing_files") or []:
                if not row.get("filename") and row.get("path", "").startswith("…"):
                    continue
                dg = row.get("discipline_guess") or []
                if only_ai and not ("arch" in dg or "interior" in dg):
                    continue
                inv_rows.append(
                    {
                        "File": row.get("filename") or "—",
                        "Discipline (guess)": ", ".join(dg) or "—",
                        "Path": row.get("path", "—"),
                        "Pages": row.get("page_count", "—"),
                        "First page sample": (row.get("first_page_text_sample") or "")[:180],
                    }
                )
            if inv_rows:
                st.markdown("#### Drawing PDF inventory")
                st.dataframe(pd.DataFrame(inv_rows), use_container_width=True, hide_index=True)
            else:
                st.warning(
                    "No drawing PDFs in inventory — check drawing-set classification, scan cap, or package contents."
                )
            if dr.get("ref_matches"):
                st.markdown("#### Spec callouts → likely drawing files")
                for m in dr["ref_matches"]:
                    with st.expander(f"**{m.get('ref', '')}**"):
                        for f in m.get("likely_files") or []:
                            st.markdown(f"- `{f}`")
            if dr.get("unmatched_refs"):
                st.markdown("#### Unmatched spec callouts (manual lookup)")
                st.write(dr["unmatched_refs"][:100])
            with st.expander("Raw drawing_review JSON"):
                st.json(dr)

        with tab_quick:
            st.markdown("### Key takeaways and go/no-go flags")
            for r in result.section_reports:
                with st.expander(f"**{r.section_number}** — {r.title}"):
                    st.markdown("**Key takeaways**")
                    for t in r.structured_summary.key_takeaways:
                        st.markdown(f"- {t}")
                    _render_go_no_go_flags(r.structured_summary.go_no_go_flags)

        with tab_full:
            st.markdown("### Artifacts on disk")
            if run_dir and run_dir.is_dir():
                b1, b2, b3 = st.columns(3)
                with b1:
                    if st.button("Open output folder", key="open_out"):
                        open_path(run_dir)
                with b2:
                    sm = run_dir / "summary.md"
                    if st.button("Open summary.md", key="open_sum"):
                        if sm.is_file():
                            open_path(sm)
                        else:
                            st.error("summary.md not found.")
                with b3:
                    xl = run_dir / "full_report.xlsx"
                    if xl.is_file():
                        if st.button("Open Excel report", key="open_xl"):
                            open_path(xl)
                    else:
                        st.caption("No full_report.xlsx (skipped or failed)")

                zdata = _zip_run_folder(run_dir)
                if zdata:
                    st.download_button(
                        "Download all artifacts (zip)",
                        zdata,
                        file_name="estimating_run_artifacts.zip",
                        mime="application/zip",
                        key="dl_zip",
                    )
            else:
                st.warning("Run folder path not available.")

            st.divider()
            st.markdown("### Session downloads")
            tmp_md = Path(tempfile.gettempdir()) / "ea_summary_streamlit.md"
            write_full_markdown(result, tmp_md)
            md_bytes = tmp_md.read_text(encoding="utf-8")
            tmp_md.unlink(missing_ok=True)

            st.download_button(
                "Download full Markdown",
                md_bytes,
                file_name="estimating_full_report.md",
                mime="text/markdown",
                key="dl_md_full",
            )
            st.download_button(
                "Download quick Markdown summary",
                _markdown_quick(result),
                file_name="estimating_quick_summary.md",
                mime="text/markdown",
                key="dl_md_quick",
            )

            xbuf = io.BytesIO()
            with pd.ExcelWriter(xbuf, engine="openpyxl") as writer:
                _spec_sections_review_table(result).to_excel(writer, index=False, sheet_name="SpecReview")
                _sections_table(result).to_excel(writer, index=False, sheet_name="SectionsShortlist")
                _flat_export_table(result).to_excel(writer, index=False, sheet_name="AllFlat")
            xbuf.seek(0)
            st.download_button(
                "Download Excel (overview + flat)",
                xbuf.read(),
                file_name="estimating_overview.xlsx",
                mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                key="dl_xl_overview",
            )

            tmp_x = Path(tempfile.gettempdir()) / "ea_full_streamlit.xlsx"
            write_excel_report(result, tmp_x)
            xfull = tmp_x.read_bytes()
            tmp_x.unlink(missing_ok=True)
            st.download_button(
                "Download Excel (full workbook)",
                xfull,
                file_name="estimating_full_report.xlsx",
                mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                key="dl_xl_full",
            )

            st.download_button(
                "Download JSON (pipeline_result)",
                st.session_state.get("result_json", "{}"),
                file_name="pipeline_result.json",
                mime="application/json",
                key="dl_json",
            )

            with st.expander("Detailed per-section task output (same as Excel depth)", expanded=False):
                for r in result.section_reports:
                    with st.expander(f"{r.section_number} — {r.title} ({r.source_label})"):
                        _render_go_no_go_flags(r.structured_summary.go_no_go_flags)
                        st.markdown(r.mini_summary)
                        c1, c2 = st.columns(2)
                        with c1:
                            st.caption("Submittals / samples / QA")
                            st.write(
                                {
                                    "mandatory_submittals": r.mandatory_submittals[:25],
                                    "samples_mockups": r.samples_mockups[:15],
                                    "qa": r.qa_requirements[:20],
                                }
                            )
                        with c2:
                            st.caption("Alternates / allowances / unit prices")
                            st.write(
                                {
                                    "alternates": r.alternates[:20],
                                    "allowances": r.allowances[:15],
                                    "unit_prices_options": r.unit_prices_bid_options[:15],
                                }
                            )
                        st.caption("Drawings / quantities / ambiguities")
                        st.write(
                            {
                                "drawings": r.referenced_drawings[:40],
                                "qty": r.quantity_flags[:40],
                                "ambiguity": r.ambiguities[:25],
                            }
                        )
                        st.caption("Bonding / warranty / schedule")
                        st.write(
                            {
                                "bonding_insurance": r.bonding_insurance[:20],
                                "warranty": r.warranty_requirements[:15],
                                "schedule": r.schedule_requirements[:20],
                            }
                        )
                        st.caption("Cost / exclusions / owner-furnished")
                        st.write(
                            {
                                "cost_drivers": r.cost_drivers[:20],
                                "special_conditions": r.special_conditions[:15],
                                "exclusions": r.exclusions[:15],
                                "owner_furnished": r.owner_furnished[:15],
                            }
                        )
                        st.caption("Go / No-Go considerations (narrative)")
                        st.write(r.structured_summary.go_no_go_considerations)
                        st.caption("Unit price placeholders")
                        st.json(r.unit_price_fields.model_dump())
                        st.caption("Task timings (seconds)")
                        st.json(r.task_timings_sec)
                        st.caption("Task log")
                        st.code("\n".join(r.task_log), language="text")

        with tab_logs:
            log_path = (run_dir / "processing.log") if run_dir else None
            if log_path and log_path.is_file():
                st.caption(str(log_path))
                body = log_path.read_text(encoding="utf-8", errors="replace")
                if len(body.splitlines()) > 100:
                    st.code(_tail_log(log_path, 100), language="text")
                    with st.expander("Full log"):
                        st.code(body, language="text")
                else:
                    st.code(body, language="text")
            else:
                st.info("No processing.log found for this run (or run folder missing).")

        if result.warnings:
            with st.expander("Pipeline warnings", expanded=False):
                for w in result.warnings:
                    st.warning(w)

elif st.session_state.get("last_run_error"):
    with main_placeholder:
        st.error(f"Last run failed: {st.session_state['last_run_error']}")
        rd = st.session_state.get("run_output_dir")
        if rd and (Path(rd) / "processing.log").is_file():
            st.caption(f"See **Logs** after a successful run, or open `{Path(rd) / 'processing.log'}` on disk.")
else:
    with main_placeholder:
        with st.expander("How to use (finish-work workflow)", expanded=True):
            st.markdown(
                """
1. **Package:** **Zip**, **Folder upload**, or **Local path on this PC** (paste `C:\\Users\\...\\file.zip` — no upload). Or **CLI**: `python main.py --input "C:\\path\\to\\file.zip"`.
2. Turn on **Verbose logging** when debugging classification or bid-package detection.
3. Optional: open **Process overview** in the sidebar to jump to any pipeline step; use **Configuration & tuning** (step 0) to edit JSON-backed lists — **Save all changes** before running.
4. Adjust **task toggles** or use **Reload JSON** / **Reset defaults** in the sidebar.
5. Click **Run estimation** — watch the **Tasks** list and progress bar (ingest → spec TOC → bid detection → CSI boundaries → per-section analysis → drawing review).
6. Review **Upload & classification**, then **Quick review** for **key takeaways** and **go/no-go** flags (red = strong risk heuristics).
7. Open **Full reports** to launch `summary.md` / Excel or download a zip of artifacts.
                """
            )
        st.info("Choose **Zip**, **Folder upload**, or **Local path** in the sidebar, then **Run estimation** — or scroll up if a run just finished.")
