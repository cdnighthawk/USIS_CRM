"""
CLI entry: run the estimating pipeline on a BuildingConnected zip or folder.

Usage (from project root):
  python main.py --input path/to/package.zip
  python main.py --input path/to/package.zip --verbose --open-report
  python main.py --input path/to/folder --no-excel
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

from config.presets import load_task_settings
from core.pipeline import EstimatingPipeline
from core.run_output import make_run_output_dir, write_run_artifacts
from core.utils import attach_processing_log_file, ensure_dir, open_path, setup_logging


def main() -> None:
    p = argparse.ArgumentParser(
        description=(
            "Estimating Agent - ingest a BuildingConnected zip, detect bid packages or use presets, "
            "and generate per-section reports (Markdown, JSON, Excel)."
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Outputs are written to a dated subfolder under --out-dir, e.g. "
            "outputs/MyProject_20260418_1430/ containing summary.md, pipeline_result.json, "
            "processing.log (timing + progress), full_report.xlsx (unless --no-excel), "
            "and raw_bid_package_scan.txt."
        ),
    )
    p.add_argument("--input", required=True, type=Path, help="Path to .zip or extracted folder")
    p.add_argument("--work-dir", type=Path, default=Path("outputs") / "work", help="Extract/work directory")
    p.add_argument(
        "--out-dir",
        type=Path,
        default=Path("outputs"),
        help="Base folder for run outputs (a ProjectName_YYYYMMDD_HHMM subfolder is created)",
    )
    p.add_argument(
        "--verbose",
        "-v",
        action="store_true",
        help="Verbose logging (DEBUG) during ingest, bid-package scan, and section tasks",
    )
    p.add_argument(
        "--no-excel",
        action="store_true",
        help="Skip full_report.xlsx (faster; still writes summary.md and pipeline_result.json)",
    )
    p.add_argument(
        "--open-report",
        action="store_true",
        help="Open summary.md in the default application after a successful run (Windows/macOS/Linux)",
    )
    args = p.parse_args()

    log_level = logging.DEBUG if args.verbose else logging.INFO
    setup_logging(log_level)

    ensure_dir(args.out_dir)
    # Run folder from input archive/folder name so we can open processing.log before the pipeline runs.
    run_dir = make_run_output_dir(args.out_dir, args.input.resolve(), None)
    attach_processing_log_file(run_dir / "processing.log", log_level)

    log = logging.getLogger(__name__)
    log.info("CLI starting: input=%s out_dir=%s verbose=%s", args.input.resolve(), run_dir, args.verbose)

    pipeline = EstimatingPipeline(work_dir=args.work_dir, task_settings=load_task_settings())
    result = pipeline.run(args.input.resolve())

    result.project_summary["output_run_dir"] = str(run_dir.resolve())
    paths = write_run_artifacts(
        result,
        run_dir,
        write_excel=not args.no_excel,
        write_json=True,
        write_raw_scan=True,
    )

    for label, path in paths.items():
        log.info("Wrote %s: %s", label, path)

    n_sections = len(result.final_sections)
    msg = (
        "\n[OK] Processing complete.\n"
        f"Sections to bid: {n_sections}\n"
        f"Reports saved to: {run_dir.resolve()}\n"
        "See processing.log for timestamps, levels, and where time was spent.\n"
        "Open summary.md to review key takeaways and go/no-go flags.\n"
    )
    try:
        print(msg, file=sys.stdout)
    except UnicodeEncodeError:
        print(msg.encode("ascii", errors="replace").decode("ascii"), file=sys.stdout)

    if args.open_report and paths.get("summary"):
        open_path(paths["summary"])


if __name__ == "__main__":
    main()
