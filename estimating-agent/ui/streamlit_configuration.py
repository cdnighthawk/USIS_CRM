"""Full configuration editors (JSON under ``config/``). Used by ``pages/10_Configuration.py``."""

from __future__ import annotations

import pandas as pd
import streamlit as st


def render_configuration_page() -> None:
    """Editable JSON-backed lists (config/*.json); used on the next pipeline run."""
    from config import config_manager as cm

    cm.ensure_config_files()
    st.header("Configuration")
    st.caption(
        "Edit company defaults here or in `config/*.json`. **Save all changes** writes to disk; "
        "the next **Run estimation** on the home page picks them up automatically (no restart)."
    )
    st.info("These changes will be used on the **next** pipeline run.")

    st.subheader("Excluded CSI divisions (never bid)")
    st.caption(
        "Two-digit MasterFormat **division** codes (e.g. **20**) removed from **sections to bid** whether they "
        "come from bid-package detection or your preset list. Default excludes Division **20**."
    )
    excl = sorted(cm.load_excluded_bid_divisions())
    df_excl = pd.DataFrame({"Division (00–99)": excl if excl else [""]})
    edited_excl = st.data_editor(
        df_excl,
        num_rows="dynamic",
        column_config={
            "Division (00–99)": st.column_config.TextColumn(
                "Division (00–99)", help="e.g. 20 — all 20 xx xx sections are dropped", required=True
            ),
        },
        hide_index=True,
        key="cfg_editor_excl_div",
    )

    st.subheader("Specs we typically bid (preset fallback)")
    st.caption(
        "CSI sections used when bid-package detection is weak or recommends preset fallback. "
        "Add your company-specific finish-trade sections here (e.g. Division 09 resilient flooring)."
    )
    preset_rows = cm.load_preset_spec_sections()
    df_presets = pd.DataFrame(
        [{"Number": r["number"], "Title": r["title"], "Remove row": False} for r in preset_rows]
    )
    if df_presets.empty:
        df_presets = pd.DataFrame([{"Number": "", "Title": "", "Remove row": False}])
    edited_presets = st.data_editor(
        df_presets,
        num_rows="dynamic",
        column_config={
            "Number": st.column_config.TextColumn("Number", help="CSI format, e.g. 09 65 00", required=True),
            "Title": st.column_config.TextColumn("Title", required=True),
            "Remove row": st.column_config.CheckboxColumn("Remove row", help="Check to drop this row on save", default=False),
        },
        hide_index=True,
        key="cfg_editor_presets",
    )

    st.subheader("Bid package detection keywords")
    st.caption("Phrases in Division 00 / ITB text that suggest explicit bid or trade package tables.")
    bid_list = cm.load_bid_package_phrases()
    df_bid = pd.DataFrame({"Phrase": bid_list if bid_list else [""]})
    edited_bid = st.data_editor(
        df_bid,
        num_rows="dynamic",
        column_config={"Phrase": st.column_config.TextColumn("Phrase", required=True)},
        hide_index=True,
        key="cfg_editor_bid",
    )

    st.subheader("Go / no-go red flags (California / public work–style signals)")
    st.caption(
        "Extra phrase hits added to per-section go/no-go flags. Severity is shown in the flag text "
        "(built-in regex heuristics still run; this list is additive)."
    )
    gng = cm.load_go_no_go_red_flags()
    df_gng = pd.DataFrame(
        [{"Phrase": x["phrase"], "Severity": x.get("severity", "medium")} for x in gng]
        if gng
        else [{"Phrase": "", "Severity": "medium"}]
    )
    edited_gng = st.data_editor(
        df_gng,
        num_rows="dynamic",
        column_config={
            "Phrase": st.column_config.TextColumn("Phrase", required=True),
            "Severity": st.column_config.SelectboxColumn("Severity", options=["high", "medium"], required=True),
        },
        hide_index=True,
        key="cfg_editor_gng",
    )

    st.subheader("Submittal & QA keywords")
    st.caption("Extra substrings (case-insensitive) that flag lines for submittals / QA-style review.")
    sub_list = cm.load_submittal_keywords()
    df_sub = pd.DataFrame({"Phrase": sub_list if sub_list else [""]})
    edited_sub = st.data_editor(
        df_sub,
        num_rows="dynamic",
        column_config={"Phrase": st.column_config.TextColumn("Phrase", required=True)},
        hide_index=True,
        key="cfg_editor_sub",
    )

    st.subheader("Quantity flag units / triggers")
    st.caption(
        "Extra unit tokens merged into quantity scanning (e.g. metric or company abbreviations). "
        "Built-in SF, LF, EA, etc. always remain."
    )
    qty_list = cm.load_quantity_flag_words()
    df_qty = pd.DataFrame({"Unit or token": qty_list if qty_list else [""]})
    edited_qty = st.data_editor(
        df_qty,
        num_rows="dynamic",
        column_config={"Unit or token": st.column_config.TextColumn("Unit or token", required=True)},
        hide_index=True,
        key="cfg_editor_qty",
    )

    b1, b2, b3 = st.columns(3)
    with b1:
        save_clicked = st.button("Save all changes", type="primary", key="cfg_save_all")
    with b2:
        reload_clicked = st.button("Reload from disk", key="cfg_reload_disk")
    with b3:
        reset_clicked = st.button("Reset all to defaults", key="cfg_reset_defaults")

    if reload_clicked:
        st.toast("Reloaded configuration from disk.")
        st.rerun()

    if reset_clicked:
        cm.reset_all_to_defaults()
        st.toast("Reset all config JSON files to built-in defaults.")
        st.rerun()

    if save_clicked:
        out_presets: list[dict[str, str]] = []
        for _, row in edited_presets.iterrows():
            if bool(row.get("Remove row", False)):
                continue
            num = str(row.get("Number", "")).strip()
            title = str(row.get("Title", "")).strip()
            if not num and not title:
                continue
            out_presets.append({"number": num, "title": title})

        out_bid = [str(x).strip() for x in edited_bid["Phrase"].tolist() if str(x).strip()]
        out_gng: list[dict[str, str]] = []
        for _, row in edited_gng.iterrows():
            ph = str(row.get("Phrase", "")).strip()
            if not ph:
                continue
            sev = str(row.get("Severity", "medium")).strip().lower()
            out_gng.append({"phrase": ph, "severity": sev if sev in ("high", "medium") else "medium"})
        out_sub = [str(x).strip() for x in edited_sub["Phrase"].tolist() if str(x).strip()]
        out_qty = [str(x).strip() for x in edited_qty["Unit or token"].tolist() if str(x).strip()]
        out_excl = [str(x).strip() for x in edited_excl["Division (00–99)"].tolist() if str(x).strip()]

        errs = cm.save_all_from_ui(
            preset_rows=out_presets,
            bid_keywords=out_bid,
            go_no_go=out_gng,
            submittal=out_sub,
            quantity=out_qty,
            excluded_divisions=out_excl,
        )
        if errs:
            for e in errs:
                st.error(e)
        else:
            st.toast("Saved — configuration will be used on the next run.")
            st.rerun()
