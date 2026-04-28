"""
Markdown and Excel export for pipeline results (CLI + Streamlit).
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd

from core.pipeline import PipelineResult


def _excel_section_sheet_name(idx: int, section_number: str, title: str, used: set[str]) -> str:
    """31-char Excel-safe sheet name: number + short title slug."""
    bad = '[]:*?/\\'
    num = "".join(c for c in section_number if c.isalnum())[:8]
    slug = "".join(c if c.isalnum() or c in " -_" else "" for c in title)[:14].strip().replace("  ", " ")
    base = f"{idx + 1}_{num}"
    if slug:
        base = f"{base}_{slug}"
    base = "".join("_" if c in bad else c for c in base).strip("_")[:31] or f"Sec_{idx + 1}"
    if base in used:
        base = f"{idx + 1}_{num}"[:31]
    used.add(base)
    return base


def write_full_markdown(result: PipelineResult, path: Path) -> Path:
    ps = result.project_summary
    lines: list[str] = ["# Estimating Agent — Full Report\n\n"]

    lines.append("## Project summary\n\n")
    lines.append(f"- **Spec PDF:** {ps.get('spec_pdf_path', 'n/a')}\n")
    lines.append(f"- **Pages (document):** {ps.get('spec_page_count', 'n/a')}\n")
    if ps.get("spec_pages_extracted") is not None:
        lines.append(f"- **Pages extracted for text scan:** {ps.get('spec_pages_extracted')}\n")
    if ps.get("spec_text_truncated"):
        lines.append("- **Note:** Spec text extraction was capped (very large PDF); bid detection uses extracted pages only.\n")
    if ps.get("drawing_pdf_count") is not None:
        lines.append(f"- **Drawing PDFs classified:** {ps.get('drawing_pdf_count')}\n")
    lines.append(f"- **Sections to bid:** {ps.get('section_count', 0)}\n")
    if ps.get("spec_toc_entries") is not None:
        lines.append(
            f"- **Spec TOC rows (heuristic):** {ps.get('spec_toc_entries')} "
            f"(bookmarks {ps.get('spec_toc_bookmarks', 0)}, text-parsed {ps.get('spec_toc_text_parsed', 0)})\n"
        )
    lines.append(f"- **Bid source mode:** {ps.get('bid_source_mode', 'n/a')}\n")
    lines.append(f"- **Bid package confidence:** {ps.get('bid_package_confidence', 'n/a')}\n")
    lines.append(f"- **Detected packages (raw):** {ps.get('detected_packages_count', 0)}\n")
    lines.append(
        f"- **Timings (s):** ingest={ps.get('timing_seconds_ingest', 0):.2f}, "
        f"spec_extract={ps.get('timing_seconds_spec_extract', 0):.2f}, "
        f"sections={ps.get('timing_seconds_sections', 0):.2f}\n"
    )
    if ps.get("estimated_time_savings"):
        lines.append(f"- **Time savings note:** {ps.get('estimated_time_savings')}\n")
    lines.append("\n")

    stoc = result.spec_toc or {}
    entries = stoc.get("entries") or []
    if entries:
        lines.append("## Spec table of contents (searchable index)\n\n")
        lines.append(
            f"- **Rows:** {stoc.get('entry_count', len(entries))} — "
            f"PDF bookmarks: {stoc.get('bookmark_row_count', 0)} — "
            f"text-parsed (early pages): {stoc.get('text_parsed_row_count', 0)} — "
            f"pages scanned for text TOC: {stoc.get('text_scan_pages', '—')}\n"
        )
        ts = stoc.get("timing_seconds")
        if isinstance(ts, (int, float)):
            lines.append(f"- **TOC extraction time (s):** {float(ts):.2f}\n")
        for n in stoc.get("notes") or []:
            lines.append(f"- _Note:_ {n}\n")
        lines.append("\n| Section | Title | Page (1-based) | Source |\n")
        lines.append("|---|---|---:|---|\n")
        for e in entries[:500]:
            sec = (e.get("section_number") or "—").replace("|", "\\|")
            tit = (e.get("title") or "").replace("|", "\\|").replace("\n", " ")[:160]
            p = e.get("page_1based", "—")
            src = str(e.get("source", "")).replace("|", "\\|")
            lines.append(f"| {sec} | {tit} | {p} | {src} |\n")
        if len(entries) > 500:
            lines.append(
                f"\n_Table truncated to 500 rows; full data is in **pipeline_result.json** "
                f"under `spec_toc.entries` ({len(entries)} rows)._ \n"
            )
        lines.append("\n")

    lines.append("## Warnings\n\n")
    for w in result.warnings:
        lines.append(f"- {w}\n")
    dr = result.drawing_review or {}
    if dr.get("drawing_files") or dr.get("notes"):
        lines.append("## Drawing review\n\n")
        scope = dr.get("review_scope") or "all drawing-set PDFs (heuristic tags)"
        lines.append(f"- **Scope:** {scope}\n")
        dset = dr.get("drawing_set_pdf_total")
        inv = dr.get("drawing_pdf_total", 0)
        if isinstance(dset, int):
            lines.append(
                f"- **Drawing PDFs in package:** {dset} — **in this inventory (may be capped):** {inv}\n"
            )
        else:
            lines.append(f"- **Drawing PDFs in inventory:** {inv}\n")
        lines.append(
            f"- **Spec drawing callouts (unique):** {dr.get('spec_drawing_refs_count', 0)} — "
            f"matched to inventoried files: {len(dr.get('ref_matches') or [])}, "
            f"unmatched: {len(dr.get('unmatched_refs') or [])}\n"
        )
        ts = dr.get("timing_seconds")
        if isinstance(ts, (int, float)):
            lines.append(f"- **Drawing review time (s):** {float(ts):.2f}\n")
        ef = dr.get("estimate_focus_arch_interior") or {}
        bs = dr.get("building_scope") or {}
        if ef.get("file_count") is not None or bs:
            lines.append("\n### Estimate focus (arch / interior) and building scope\n\n")
            if ef:
                lines.append(
                    f"- **Arch / interior drawing PDFs (heuristic):** {ef.get('file_count', 0)} — "
                    f"{ef.get('description', '')}\n"
                )
            if bs:
                mb = bs.get("multi_building_likely")
                lines.append(
                    f"- **Multi-building (filename heuristic):** "
                    f"{'likely yes' if mb else 'not clearly indicated (or single building)'} "
                    f"— confidence **{bs.get('confidence', '—')}**, "
                    f"numeric hints **{bs.get('building_numbers_guess', [])}**\n"
                )
                br = bs.get("source_breakdown") or {}
                if br:
                    lines.append(
                        f"  - _Sources:_ explicit labels {br.get('from_explicit_label', [])}, "
                        f"sheet index {br.get('from_sheet_index_prefix', [])}\n"
                    )
        for n in dr.get("notes") or []:
            lines.append(f"- _Note:_ {n}\n")
        chk = dr.get("key_schedule_checklist") or []
        if chk:
            lines.append("\n### Key schedules & finish drawings (heuristic)\n\n")
            for row in chk:
                row_status = row.get("status", "")
                mark = "Found" if row_status == "found" else "Missing"
                files = ", ".join(f"`{x}`" for x in (row.get("likely_files") or [])[:6])
                lines.append(f"- **{mark}:** {row.get('label', '')} — {files or '—'}\n")
            lines.append("\n")
        lines.append("\n### Drawing PDF inventory (filename + first-page text sample)\n\n")
        for row in dr.get("drawing_files") or []:
            if not row.get("filename"):
                lines.append(f"- {row.get('path', '')}\n")
                continue
            dg = row.get("discipline_guess") or []
            dg_s = ", ".join(dg) if dg else "—"
            lines.append(
                f"- **{row.get('filename')}** — {row.get('page_count', 0)} p. — "
                f"`{row.get('path', '')}` — _tags:_ {dg_s}\n"
            )
            if row.get("first_page_text_sample"):
                samp = str(row["first_page_text_sample"])[:200].replace("\n", " ")
                lines.append(f"  - _First page:_ {samp}…\n")
        lines.append("\n### Spec callouts → likely drawing files\n\n")
        for m in dr.get("ref_matches") or []:
            files = ", ".join(f"`{x}`" for x in (m.get("likely_files") or [])[:8])
            lines.append(f"- **{m.get('ref', '')}** → {files or '—'}\n")
        if dr.get("unmatched_refs"):
            lines.append("\n### Unmatched spec drawing callouts\n\n")
            for u in dr["unmatched_refs"][:80]:
                lines.append(f"- {u}\n")
        lines.append("\n")

    lines.append("## Sections to bid\n\n")
    for s in result.final_sections:
        lines.append(
            f"- **{s.section_number}** — {s.title}  \n"
            f"  - **Source:** {s.source}  \n"
            f"  - {s.reasoning}\n\n"
        )

    for r in result.section_reports:
        lines.append(f"## Section {r.section_number} — {r.title}\n\n")
        lines.append(f"**Source:** {r.source_label}\n\n")
        lines.append(r.mini_summary + "\n\n")
        lines.append("### Extracted text (excerpt)\n\n")
        lines.append(f"```\n{r.extracted_text_sample[:4000]}\n```\n\n" if r.extracted_text_sample else "_None_\n\n")

        def _bullets(title: str, items: list[str]) -> None:
            lines.append(f"### {title}\n\n")
            for x in items[:60]:
                lines.append(f"- {x}\n")
            lines.append("\n")

        _bullets("Drawing references", r.referenced_drawings)
        _bullets("Quantity flags", r.quantity_flags)
        _bullets("Ambiguities / RFI", r.ambiguities)
        _bullets("Mandatory submittals", r.mandatory_submittals)
        _bullets("Product data", r.product_data)
        _bullets("Samples / mock-ups", r.samples_mockups)
        _bullets("QA / testing", r.qa_requirements)
        _bullets("Alternates", r.alternates)
        _bullets("Allowances", r.allowances)
        _bullets("Unit prices / bid options", r.unit_prices_bid_options)
        _bullets("Bonding / insurance", r.bonding_insurance)
        _bullets("Warranty", r.warranty_requirements)
        _bullets("Schedule", r.schedule_requirements)
        _bullets("Cost drivers", r.cost_drivers)
        _bullets("Special conditions", r.special_conditions)
        _bullets("Exclusions", r.exclusions)
        _bullets("Owner-furnished", r.owner_furnished)

        ss = r.structured_summary
        lines.append("### Key takeaways\n\n")
        for t in ss.key_takeaways:
            lines.append(f"- {t}\n")
        lines.append("\n### Go / No-Go flags\n\n")
        for t in ss.go_no_go_flags[:40]:
            lines.append(f"- {t}\n")
        lines.append("\n### Structured summary (JSON-friendly)\n\n")
        lines.append(f"- scope_overview: {ss.scope_overview}\n")
        lines.append(f"- go_no_go_considerations: {ss.go_no_go_considerations}\n\n")

        up = r.unit_price_fields
        lines.append("### Unit price placeholders\n\n")
        lines.append(
            f"labor={up.labor}, material={up.material}, equipment={up.equipment}, "
            f"sub={up.subcontractor}, OH={up.overhead}, profit={up.profit}\n\n"
        )
        lines.append("### Task timings (s)\n\n")
        for k, v in sorted(r.task_timings_sec.items()):
            lines.append(f"- {k}: {v}\n")
        lines.append("\n---\n\n")

    path.write_text("".join(lines), encoding="utf-8")
    return path


def _flatten_report_for_row(r: Any) -> dict[str, Any]:
    ss = r.structured_summary
    up = r.unit_price_fields
    return {
        "section_number": r.section_number,
        "title": r.title,
        "source_label": r.source_label,
        "reasoning": r.reasoning,
        "referenced_drawings": "; ".join(r.referenced_drawings[:80]),
        "quantity_flags": "; ".join(r.quantity_flags[:80]),
        "ambiguities": "; ".join(r.ambiguities[:40]),
        "mandatory_submittals": "; ".join(r.mandatory_submittals[:40]),
        "product_data": "; ".join(r.product_data[:30]),
        "samples_mockups": "; ".join(r.samples_mockups[:25]),
        "qa_requirements": "; ".join(r.qa_requirements[:30]),
        "alternates": "; ".join(r.alternates[:30]),
        "allowances": "; ".join(r.allowances[:20]),
        "unit_prices_bid_options": "; ".join(r.unit_prices_bid_options[:20]),
        "bonding_insurance": "; ".join(r.bonding_insurance[:25]),
        "warranty_requirements": "; ".join(r.warranty_requirements[:20]),
        "schedule_requirements": "; ".join(r.schedule_requirements[:25]),
        "cost_drivers": "; ".join(r.cost_drivers[:25]),
        "special_conditions": "; ".join(r.special_conditions[:25]),
        "exclusions": "; ".join(r.exclusions[:25]),
        "owner_furnished": "; ".join(r.owner_furnished[:20]),
        "scope_overview": ss.scope_overview,
        "key_takeaways": "; ".join(ss.key_takeaways),
        "go_no_go_flags": "; ".join(ss.go_no_go_flags[:40]),
        "go_no_go": "; ".join(ss.go_no_go_considerations),
        "mini_summary": r.mini_summary[:8000],
        "unit_labor": up.labor,
        "unit_material": up.material,
        "unit_equipment": up.equipment,
        "unit_subcontractor": up.subcontractor,
        "unit_overhead": up.overhead,
        "unit_profit": up.profit,
    }


def write_excel_report(result: PipelineResult, path: Path) -> Path:
    """Overview + Sections + one sheet per section (Excel name length limits)."""
    ps = result.project_summary
    overview = pd.DataFrame([ps])
    sections_rows = [
        {
            "section_number": s.section_number,
            "title": s.title,
            "source": s.source,
            "reasoning": s.reasoning,
        }
        for s in result.final_sections
    ]
    sections_df = pd.DataFrame(sections_rows)
    flat = pd.DataFrame([_flatten_report_for_row(r) for r in result.section_reports])

    path.parent.mkdir(parents=True, exist_ok=True)
    with pd.ExcelWriter(path, engine="openpyxl") as writer:
        overview.to_excel(writer, index=False, sheet_name="Overview")
        sections_df.to_excel(writer, index=False, sheet_name="Sections")
        flat.to_excel(writer, index=False, sheet_name="AllSectionsFlat")
        scan = result.bid_package_scan
        if scan:
            scalars = {k: v for k, v in scan.items() if not isinstance(v, (list, dict))}
            if scalars:
                pd.DataFrame([scalars]).to_excel(writer, index=False, sheet_name="BidScanScalars")
            pkgs = scan.get("packages") or []
            if pkgs and isinstance(pkgs, list):
                pd.DataFrame(pkgs).to_excel(writer, index=False, sheet_name="BidPackagesRaw")

        stoc = result.spec_toc or {}
        toc_entries = stoc.get("entries") or []
        if toc_entries:
            pd.DataFrame(toc_entries).to_excel(writer, index=False, sheet_name="SpecTOC")

        used_names: set[str] = set()
        for idx, r in enumerate(result.section_reports):
            sheet = _excel_section_sheet_name(idx, r.section_number, r.title, used_names)
            one = pd.DataFrame([_flatten_report_for_row(r)])
            one.to_excel(writer, index=False, sheet_name=sheet)
    return path
