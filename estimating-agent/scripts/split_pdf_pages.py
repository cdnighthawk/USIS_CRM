#!/usr/bin/env python3
"""
Split one or more PDFs into single-page PDFs (useful for large drawing sets).

CLI wrapper around ``core.pdf_page_split``. See that module for naming rules.

Examples:
  python scripts/split_pdf_pages.py "D:\\Drawings\\Set_A.pdf" -o "D:\\Drawings\\Set_A_pages"
  python scripts/split_pdf_pages.py big.pdf --name-source bookmark
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parent.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from core.pdf_page_split import split_pdf_to_directory


def _collect_inputs(args: argparse.Namespace) -> list[Path]:
    paths: list[Path] = []
    for p in args.inputs:
        p = Path(p).expanduser().resolve()
        if p.is_file():
            if p.suffix.lower() == ".pdf":
                paths.append(p)
            else:
                print(f"Skip (not PDF): {p}", file=sys.stderr)
        elif p.is_dir():
            globber = p.rglob if args.recursive else p.glob
            for f in sorted(globber(args.glob)):
                if f.is_file() and f.suffix.lower() == ".pdf":
                    paths.append(f.resolve())
        else:
            print(f"Not found: {p}", file=sys.stderr)
    seen: set[Path] = set()
    out: list[Path] = []
    for x in paths:
        if x not in seen:
            seen.add(x)
            out.append(x)
    return out


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Split PDF drawing files into one PDF per page (Revit/Bluebeam-friendly names).",
    )
    parser.add_argument(
        "inputs",
        nargs="+",
        help="PDF file(s) and/or folder(s) containing PDFs",
    )
    parser.add_argument(
        "-o",
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for split pages (default: <pdf_stem>_pages next to each file)",
    )
    parser.add_argument(
        "--glob",
        default="*.pdf",
        help="When input is a folder, glob pattern (default: *.pdf)",
    )
    parser.add_argument(
        "-r",
        "--recursive",
        action="store_true",
        help="Recurse into subfolders when input is a directory",
    )
    parser.add_argument(
        "--prefix",
        default=None,
        help="Fallback prefix for sequential names (one input PDF recommended)",
    )
    parser.add_argument(
        "--name-source",
        choices=("auto", "bookmark", "text", "sequential"),
        default="auto",
        help=(
            "How to name files: auto = bookmarks then title-block text then metadata; "
            "bookmark = PDF outline/TOC only; text = parse page text only; "
            "sequential = original p0001 style"
        ),
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print planned output filenames only",
    )
    args = parser.parse_args()

    try:
        import fitz  # noqa: F401
    except ImportError:
        print("Install PyMuPDF: pip install pymupdf", file=sys.stderr)
        return 1

    pdfs = _collect_inputs(args)
    if not pdfs:
        print("No PDF files found.", file=sys.stderr)
        return 1

    if args.prefix and len(pdfs) > 1:
        print("--prefix applies to all files; use one input PDF or omit --prefix.", file=sys.stderr)
        return 1

    total_pages = 0
    for pdf in pdfs:
        if args.output_dir is not None:
            out_dir = Path(args.output_dir).expanduser().resolve()
            if len(pdfs) == 1:
                target = out_dir
            else:
                target = out_dir / pdf.stem
        else:
            if pdf.parent.is_dir():
                target = pdf.parent / f"{pdf.stem}_pages"
            else:
                target = Path.cwd() / f"{pdf.stem}_pages"

        print(f"{pdf.name} -> {target}{' (dry-run)' if args.dry_run else ''}")
        manifest = split_pdf_to_directory(
            pdf,
            target,
            prefix=args.prefix,
            name_source=args.name_source,
            dry_run=args.dry_run,
        )
        if args.dry_run:
            for item in manifest:
                print(f"  page {item['page']}: {item['filename']}  ({item['name_source']})")
        print(f"  pages: {len(manifest)}")
        total_pages += len(manifest)

    print(f"Done. Total page files: {total_pages}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
