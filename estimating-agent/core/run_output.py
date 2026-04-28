"""
Per-run output folder naming and writing all artifacts for manual testing (CLI + Streamlit).
"""

from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path

from core.pipeline import PipelineResult
from core.utils import sanitize_filename


def make_run_output_dir(
    base_out: Path,
    source: Path,
    spec_pdf_path: Path | None,
) -> Path:
    """
    Create ``{ProjectSlug}_{YYYYMMDD_HHMM}`` under base_out.
    Prefer spec book filename stem; else zip/file stem; else ``Project``.
    """
    base_out = base_out.resolve()
    base_out.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M")
    if spec_pdf_path and spec_pdf_path.name:
        stem = spec_pdf_path.stem
    elif source.is_file():
        stem = source.stem
    else:
        stem = source.name or "Project"
    slug = sanitize_filename(stem, max_len=50).strip("_") or "Project"
    slug = re.sub(r"_+", "_", slug)
    folder = base_out / f"{slug}_{ts}"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def write_raw_bid_package_scan(result: PipelineResult, path: Path) -> Path:
    """Plain-text debug dump for bid-package tuning."""
    lines: list[str] = [
        "# Bid package scan (debug export)\n",
        f"Generated for manual review / heuristic tuning.\n\n",
        "## Scalar fields\n\n",
    ]
    scan = result.bid_package_scan
    if isinstance(scan, dict):
        for k, v in sorted(scan.items()):
            if isinstance(v, (list, dict)):
                continue
            lines.append(f"{k}: {v}\n")
        lines.append("\n## Packages (raw JSON)\n\n")
        lines.append(json.dumps(scan.get("packages", []), indent=2))
        lines.append("\n\n## Full scan JSON\n\n")
        lines.append(json.dumps(scan, indent=2, default=str))
    path.write_text("".join(lines), encoding="utf-8")
    return path


def write_run_artifacts(
    result: PipelineResult,
    run_dir: Path,
    *,
    write_excel: bool = True,
    write_json: bool = True,
    write_raw_scan: bool = True,
) -> dict[str, Path]:
    """Write summary.md, optional full_report.xlsx, pipeline_result.json, raw_bid_package_scan.txt."""
    from core.report_export import write_excel_report, write_full_markdown

    run_dir.mkdir(parents=True, exist_ok=True)
    paths: dict[str, Path] = {}
    paths["summary"] = write_full_markdown(result, run_dir / "summary.md")
    if write_excel:
        paths["excel"] = write_excel_report(result, run_dir / "full_report.xlsx")
    if write_json:
        p = run_dir / "pipeline_result.json"
        p.write_text(json.dumps(result.model_dump(mode="json"), indent=2), encoding="utf-8")
        paths["json"] = p
    if write_raw_scan:
        paths["raw_scan"] = write_raw_bid_package_scan(result, run_dir / "raw_bid_package_scan.txt")
    return paths
