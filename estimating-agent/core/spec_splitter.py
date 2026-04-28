"""
CSI section boundaries in spec PDFs and targeted text extraction (per-section slices).

Uses PyMuPDF page text; markers match ``locate_section_pages`` in section_processor.
"""

from __future__ import annotations

import logging
import re
import time
from pathlib import Path

from core.utils import canonicalize_section_number, normalize_section_number

logger = logging.getLogger(__name__)

# Line-start CSI section (MasterFormat-style); optional SECTION / DIVISION prefix.
_SECTION_HEAD = re.compile(
    r"(?mi)^\s*(?:SECTION|DIVISION\s+\d{1,2})?\s*(\d{2})\s*[-–—.]?\s*(\d{2})\s*[-–—.]?\s*(\d{2})\b(?:\s+[-–—:\.]\s*(.{1,160}?))?\s*$"
)

def find_csi_section_starts(
    pdf_path: Path,
    *,
    max_pages: int | None = None,
    min_body_page: int | None = None,
) -> list[tuple[str, str, int]]:
    """
    Scan PDF pages for CSI section headers.

    Returns a list of ``(section_number, title, start_page)`` with0-based page indices,
    sorted by ``start_page``. The first row per canonical section prefers the first
    match at or after ``min_body_page`` (skips most TOCs).
    """
    try:
        import fitz
    except ImportError as e:
        raise RuntimeError("PyMuPDF required.") from e

    path = pdf_path.resolve()
    doc = fitz.open(path)
    try:
        doc_n = doc.page_count
        limit = doc_n if max_pages is None else min(doc_n, max_pages)
        if min_body_page is None:
            min_body_page = 30 if doc_n > 120 else 4

        # Collect (canon, title, page) candidates from "strong" line-start matches.
        raw: list[tuple[str, str, int]] = []
        t0 = time.perf_counter()
        for i in range(limit):
            page = doc.load_page(i)
            text = page.get_text("text") or ""
            for line in text.splitlines():
                ln = line.strip()
                if not ln or len(ln) > 220:
                    continue
                m = _SECTION_HEAD.match(ln)
                if m:
                    canon = normalize_section_number((m.group(1), m.group(2), m.group(3)))
                    title = (m.group(4) or "").strip(" \t-–—:.")[:160]
                    raw.append((canon, title, i))

        # First strong hit per section at or after min_body_page; else earliest strong.
        by_sec: dict[str, tuple[str, str, int]] = {}
        for canon, title, page in raw:
            if page < min_body_page:
                continue
            if canon not in by_sec:
                by_sec[canon] = (canon, title, page)
        # Backfill sections only seen in front matter (rare)
        for canon, title, page in raw:
            if canon not in by_sec:
                by_sec[canon] = (canon, title, page)

        out = sorted(by_sec.values(), key=lambda x: x[2])
        logger.info(
            "CSI section starts: %s unique section(s) from %d page(s) in %.2fs",
            len(out),
            limit,
            time.perf_counter() - t0,
        )
        return out
    finally:
        doc.close()


def _find_page_range_fallback(pdf_path: Path, section_number: str, doc_n: int) -> tuple[int, int]:
    """When boundary table misses, find min/max pages containing the section label."""
    try:
        import fitz
    except ImportError as e:
        raise RuntimeError("PyMuPDF required.") from e

    compact = section_number.replace(" ", "")
    doc = fitz.open(pdf_path.resolve())
    try:
        hits: list[int] = []
        for i in range(doc_n):
            t = doc.load_page(i).get_text("text") or ""
            if section_number in t or compact in t.replace(" ", "").replace("\u00a0", ""):
                hits.append(i)
        if not hits:
            cap_to = min(200, doc_n) - 1
            logger.warning(
                "Section %s not found in PDF text; using pages 0–%d (avoid full %d-page pull).",
                section_number,
                max(0, cap_to),
                doc_n,
            )
            return 0, max(0, cap_to)
        return min(hits), max(hits)
    finally:
        doc.close()


def extract_section_text(
    pdf_path: Path,
    section_number: str,
    starts: list[tuple[str, str, int]],
    doc_page_count: int,
    *,
    max_pages_per_section: int = 450,
) -> tuple[str, int, int, bool]:
    """
    Extract text for one CSI section with ``---PAGE n---`` markers (0-based page indices).

    Returns ``(marked_text, page_from, page_to, used_fallback)``.
    """
    canon = canonicalize_section_number(section_number)
    start_page: int | None = None
    title_guess = ""
    for c, title, p in starts:
        if c == canon:
            start_page = p
            title_guess = title
            break

    used_fallback = False
    if start_page is None:
        used_fallback = True
        start_page, end_page = _find_page_range_fallback(pdf_path, section_number, doc_page_count)
    else:
        # Next section start after this one
        end_page = doc_page_count - 1
        for c, _t, p in starts:
            if p > start_page:
                end_page = p - 1
                break

    if end_page - start_page + 1 > max_pages_per_section:
        logger.warning(
            "Section %s span %d–%d (%d pages) exceeds cap %d; truncating.",
            section_number,
            start_page,
            end_page,
            max_pages_per_section,
        )
        end_page = start_page + max_pages_per_section - 1

    try:
        import fitz
    except ImportError as e:
        raise RuntimeError("PyMuPDF required.") from e

    parts: list[str] = []
    doc = fitz.open(pdf_path.resolve())
    try:
        end_page = min(end_page, doc.page_count - 1)
        start_page = max(0, min(start_page, doc.page_count - 1))
        for i in range(start_page, end_page + 1):
            page = doc.load_page(i)
            t = page.get_text("text") or ""
            parts.append(f"---PAGE {i}---\n{t}")
    finally:
        doc.close()

    text = "\n".join(parts)
    if title_guess and title_guess not in text:
        text = f"---SECTION_TITLE_HINT---\n{canon} — {title_guess}\n\n" + text
    return text, start_page, end_page, used_fallback
