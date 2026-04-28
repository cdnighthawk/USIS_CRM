"""
Extract a searchable table-of-contents style index from specification PDFs.

Combines:
- PDF **bookmarks / outline** (when present)
- **Text parsing** of early pages for CSI-style lines with trailing page numbers (dot leaders, tabs, spaces)
"""

from __future__ import annotations

import logging
import re
import time
from pathlib import Path
from typing import Any

from core.utils import canonicalize_section_number, normalize_section_number

logger = logging.getLogger(__name__)

# CSI at line start + title + leaders/spaces + page (print or PDF page index)
_TOC_LINE_WITH_LEADERS = re.compile(
    r"^\s*(\d{2})\s+(\d{2})\s+(\d{2})\b\s*(.+?)\s*(?:\.{2,}|·{2,}|…{2,}|\u2024{2,}|\s{3,})(\d{1,5})\s*$",
)
# Same without dot leaders (title then whitespace then page)
_TOC_LINE_TAIL_PAGE = re.compile(
    r"^\s*(\d{2})\s+(\d{2})\s+(\d{2})\b\s*(.+?)\s+(\d{1,5})\s*$",
)
_CSI_LEADING = re.compile(r"^\s*(\d{2})\s+(\d{2})\s+(\d{2})\b\s*(.*)$")


def _parse_csi_from_title(title: str) -> tuple[str, str]:
    """Return (canonical_section_or_empty, remainder_title)."""
    t = (title or "").strip()
    if not t:
        return "", ""
    m = _CSI_LEADING.match(t)
    if not m:
        return "", t
    canon = normalize_section_number((m.group(1), m.group(2), m.group(3)))
    rest = (m.group(4) or "").strip()
    return canon, rest or t


def extract_bookmark_toc(pdf_path: Path) -> list[dict[str, Any]]:
    """Entries from PDF outline; ``page_1based`` is the viewer page (1-based),0 if unknown."""
    try:
        import fitz
    except ImportError as e:
        raise RuntimeError("PyMuPDF required.") from e

    path = pdf_path.resolve()
    doc = fitz.open(path)
    try:
        try:
            raw = doc.get_toc(simple=True) or []
        except Exception:
            logger.debug("spec_toc: get_toc failed for %s", path.name, exc_info=True)
            raw = []
    finally:
        doc.close()

    out: list[dict[str, Any]] = []
    for row in raw:
        if len(row) < 3:
            continue
        level, title, page_1 = int(row[0]), str(row[1]).strip(), row[2]
        if not title:
            continue
        try:
            p1 = int(page_1)
        except (TypeError, ValueError):
            p1 = 0
        sec, title_rest = _parse_csi_from_title(title)
        display_title = (title_rest or title).strip()[:240]
        out.append(
            {
                "section_number": sec,
                "title": display_title,
                "full_outline_title": title[:300],
                "page_1based": max(0, p1),
                "page_index_0based": max(0, p1 - 1) if p1 > 0 else -1,
                "depth": level,
                "source": "pdf_bookmark",
            }
        )
    return out


def parse_text_toc_pages(
    pdf_path: Path,
    *,
    max_page_index: int,
    doc_page_count: int,
) -> list[dict[str, Any]]:
    """
    Scan pages ``0 .. max_page_index`` for TOC-style lines.

    ``max_page_index`` is inclusive, 0-based.
    """
    try:
        import fitz
    except ImportError as e:
        raise RuntimeError("PyMuPDF required.") from e

    path = pdf_path.resolve()
    doc = fitz.open(path)
    out: list[dict[str, Any]] = []
    try:
        last = min(max_page_index, doc.page_count - 1)
        for i in range(max(0, last) + 1):
            text = doc.load_page(i).get_text("text") or ""
            for line in text.splitlines():
                ln = line.strip()
                if len(ln) < 12 or len(ln) > 280:
                    continue
                m = _TOC_LINE_WITH_LEADERS.match(ln)
                if not m:
                    m = _TOC_LINE_TAIL_PAGE.match(ln)
                if not m:
                    continue
                a, b, c = m.group(1), m.group(2), m.group(3)
                title_bit = (m.group(4) or "").strip()
                title_bit = re.sub(r"\s*\.{2,}\s*$", "", title_bit).strip(" \t-–—:.")[:220]
                try:
                    page_guess = int(m.group(5))
                except ValueError:
                    continue
                if page_guess < 1 or page_guess > max(doc_page_count + 200, 1):
                    continue
                canon = normalize_section_number((a, b, c))
                out.append(
                    {
                        "section_number": canon,
                        "title": title_bit,
                        "full_outline_title": "",
                        "page_1based": page_guess,
                        "page_index_0based": max(0, page_guess - 1),
                        "toc_scan_page_index": i,
                        "source": "text_toc",
                    }
                )
    finally:
        doc.close()
    return out


def _dedupe_entries(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Keep one row per CSI section; prefer pdf_bookmark over text_toc."""
    priority = {"pdf_bookmark": 0, "text_toc": 1}
    best: dict[str, dict[str, Any]] = {}
    order: list[str] = []

    for idx, e in enumerate(entries):
        sec = (e.get("section_number") or "").strip()
        key = canonicalize_section_number(sec) if sec else ""
        if not key:
            key = f"__nosec_{idx}"
        pr = priority.get(e.get("source") or "", 9)
        cur = best.get(key)
        if cur is None:
            best[key] = dict(e)
            order.append(key)
            continue
        cur_pr = priority.get(cur.get("source") or "", 9)
        if pr < cur_pr:
            best[key] = dict(e)
        elif pr == cur_pr and (e.get("page_1based") or 0) > 0 and (cur.get("page_1based") or 0) <= 0:
            best[key] = dict(e)

    return [best[k] for k in order if k in best]


def build_spec_toc_payload(
    pdf_path: Path,
    *,
    doc_page_count: int,
    max_text_scan_pages: int = 140,
) -> dict[str, Any]:
    """
    Build JSON-serializable TOC payload for UI / export.

    ``max_text_scan_pages``: number of **first** PDF pages (0-based count, i.e. scan pages 0..N-1).
    """
    t0 = time.perf_counter()
    notes: list[str] = []
    path = pdf_path.resolve()

    scan_n = min(max(1, max_text_scan_pages), max(1, doc_page_count))
    scan_last_index = scan_n - 1

    bm = extract_bookmark_toc(path)
    tx = parse_text_toc_pages(path, max_page_index=scan_last_index, doc_page_count=doc_page_count)

    if not bm and not tx:
        notes.append(
            "No bookmarks and no CSI + page lines found on early pages — TOC may be scanned images "
            "or use nonstandard formatting."
        )
    elif not bm:
        notes.append("PDF has no usable bookmark outline; entries come from text parsing of early pages only.")
    elif not tx:
        notes.append("No CSI-style TOC lines parsed on early pages; bookmark outline used as primary index.")

    merged = _dedupe_entries(bm + tx)

    logger.info(
        "spec_toc: %s bookmarks=%d text_hits=%d merged=%d (%.2fs)",
        path.name,
        len(bm),
        len(tx),
        len(merged),
        time.perf_counter() - t0,
    )

    return {
        "spec_pdf": str(path),
        "doc_page_count": doc_page_count,
        "text_scan_pages": scan_n,
        "bookmark_row_count": len(bm),
        "text_parsed_row_count": len(tx),
        "entry_count": len(merged),
        "entries": merged,
        "notes": notes,
        "timing_seconds": round(time.perf_counter() - t0, 4),
    }
