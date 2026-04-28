"""
Package ingestion: zip or folder → extracted files, classify PDFs (spec / drawings / addenda).

PDF text extraction uses PyMuPDF (fitz). Table extraction can use pdfplumber when available.
"""

from __future__ import annotations

import logging
import zipfile
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Callable

from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)


class PdfCategory(str, Enum):
    SPEC_BOOK = "spec_book"
    DRAWING = "drawing"
    ADDENDA = "addenda"
    OTHER = "other"


class PdfFileType(str, Enum):
    """High-level role for estimating workflow (GUI + bid detection ordering)."""

    SPEC_BOOK = "spec_book"
    DRAWING_SET = "drawing_set"
    BID_PACKAGE_DOC = "bid_package_doc"
    ADDENDA = "addenda"
    OTHER = "other"


BID_DOC_FILENAME_HINTS: tuple[str, ...] = (
    "bid",
    "itb",
    "invitation",
    "scope",
    "package",
    "00 ",
    "division 00",
    "div 00",
    "instruction to bidders",
    "instruction-to-bidders",
    "proposal form",
    "bid form",
    "work assignment",
    "trade package",
    "scope of work",
    "formal bid",
    "addendum",
)


def filename_bid_package_hint(filename: str) -> tuple[bool, str]:
    lower = filename.lower()
    hits = [h for h in BID_DOC_FILENAME_HINTS if h in lower]
    if not hits:
        return False, ""
    return True, "filename keywords: " + ", ".join(sorted(set(hits))[:8])


def quick_scan_for_bid_keywords(
    pdf_path: Path,
    keywords: list[str],
    *,
    max_pages: int = 5,
) -> tuple[int, str]:
    """
    Count bid/ITB keyword hits in the first ``max_pages`` (plain text).

    Returns ``(hit_count, short reason)``.
    """
    if not pdf_path.is_file() or not keywords:
        return 0, "no keywords or missing file"
    try:
        import fitz
    except ImportError:
        return 0, "PyMuPDF unavailable"

    doc = fitz.open(pdf_path.resolve())
    try:
        n = min(doc.page_count, max(1, max_pages))
        chunks: list[str] = []
        for i in range(n):
            chunks.append(doc.load_page(i).get_text("text") or "")
        blob = "\n".join(chunks).lower()
    finally:
        doc.close()

    total = 0
    matched: list[str] = []
    for kw in keywords:
        k = kw.lower().strip()
        if not k:
            continue
        c = blob.count(k)
        if c:
            total += c
            if k not in matched:
                matched.append(k)
    if total == 0:
        return 0, f"no hits in first {n} page(s)"
    return total, f"keyword hits={total} in first {n} page(s): " + ", ".join(matched[:12])


class ClassifiedPdf(BaseModel):
    path: Path
    category: PdfCategory
    score_detail: str = Field(default="", description="Why this category was chosen")
    file_type: PdfFileType = Field(default=PdfFileType.OTHER)
    likely_bid_package: bool = Field(default=False)
    likely_bid_package_reason: str = Field(default="")


@dataclass
class IngestResult:
    root_dir: Path
    all_files: list[Path] = field(default_factory=list)
    pdfs: list[ClassifiedPdf] = field(default_factory=list)
    spec_book: ClassifiedPdf | None = None
    errors: list[str] = field(default_factory=list)


def _score_spec_hints(name_lower: str, hints: list[str]) -> int:
    return sum(1 for h in hints if h in name_lower)


def classify_pdf_path(
    pdf_path: Path,
    *,
    spec_hints: list[str],
    drawing_hints: list[str],
    addenda_hints: list[str],
    file_size: int | None = None,
) -> ClassifiedPdf:
    """
    Heuristic classification. Spec book often has 'spec' in name and may be large.
    """
    name_lower = pdf_path.name.lower()
    spec_s = _score_spec_hints(name_lower, spec_hints)
    draw_s = _score_spec_hints(name_lower, drawing_hints)
    add_s = _score_spec_hints(name_lower, addenda_hints)

    parts: list[str] = []
    if add_s > 0:
        parts.append(f"addenda_hints={add_s}")
    if spec_s > 0:
        parts.append(f"spec_hints={spec_s}")
    if draw_s > 0:
        parts.append(f"drawing_hints={draw_s}")
    detail = ", ".join(parts) if parts else "no filename hints"

    # Strong addenda signal
    if add_s >= 1 and spec_s == 0:
        return ClassifiedPdf(path=pdf_path, category=PdfCategory.ADDENDA, score_detail=detail)

    # Spec book: strong spec keywords
    if spec_s >= 1:
        return ClassifiedPdf(path=pdf_path, category=PdfCategory.SPEC_BOOK, score_detail=detail)

    # Drawings: common naming
    if draw_s >= 1:
        return ClassifiedPdf(path=pdf_path, category=PdfCategory.DRAWING, score_detail=detail)

    # Large unnamed PDF → often spec book in BC downloads
    if file_size is not None and file_size > 5_000_000 and draw_s == 0:
        return ClassifiedPdf(
            path=pdf_path,
            category=PdfCategory.SPEC_BOOK,
            score_detail=f"large file ({file_size} bytes), tentative spec",
        )

    return ClassifiedPdf(path=pdf_path, category=PdfCategory.OTHER, score_detail=detail)


def _derive_file_type_and_bid(
    base: ClassifiedPdf,
    *,
    file_size: int | None,
    scan_hits: int,
    scan_reason: str,
    fn_bid: bool,
    fn_reason: str,
    bid_hit_threshold: int = 2,
) -> tuple[PdfFileType, bool, str]:
    del file_size  # reserved for future tie-breakers
    likely = fn_bid or scan_hits >= bid_hit_threshold
    reason_parts: list[str] = []
    if fn_bid and fn_reason:
        reason_parts.append(fn_reason)
    if scan_hits:
        reason_parts.append(scan_reason)
    if not reason_parts:
        reason_parts.append("no bid signals")
    joined = "; ".join(reason_parts)

    if base.category == PdfCategory.DRAWING:
        return PdfFileType.DRAWING_SET, False, "drawing set filename hints"

    # Standalone ITB / scope PDFs (never re-label a filename-classified spec book)
    if likely and base.category == PdfCategory.ADDENDA:
        return PdfFileType.BID_PACKAGE_DOC, True, joined

    if likely and base.category == PdfCategory.OTHER:
        return PdfFileType.BID_PACKAGE_DOC, True, joined

    if base.category == PdfCategory.SPEC_BOOK:
        return PdfFileType.SPEC_BOOK, likely, joined

    if base.category == PdfCategory.ADDENDA:
        return PdfFileType.ADDENDA, likely, joined

    return PdfFileType.OTHER, likely, joined


def enrich_classified_pdf(
    base: ClassifiedPdf,
    *,
    file_size: int | None,
    bid_keywords: list[str],
) -> ClassifiedPdf:
    fn_bid, fn_reason = filename_bid_package_hint(base.path.name)
    scan_hits, scan_reason = quick_scan_for_bid_keywords(base.path, bid_keywords)
    ftype, likely, reason = _derive_file_type_and_bid(
        base,
        file_size=file_size,
        scan_hits=scan_hits,
        scan_reason=scan_reason,
        fn_bid=fn_bid,
        fn_reason=fn_reason,
    )
    return base.model_copy(
        update={
            "file_type": ftype,
            "likely_bid_package": likely,
            "likely_bid_package_reason": reason,
        }
    )


def _spec_filename_priority(name: str) -> int:
    """Higher = more likely the project spec book (vs geotech, reports, etc.)."""
    lower = name.lower()
    if any(
        x in lower
        for x in (
            "project manual",
            "tech spec",
            "specification",
            "spec book",
            "specifications",
        )
    ):
        return 4
    if "_spc" in lower or "spc_" in lower or lower.startswith("spc"):
        return 3
    if " spec" in lower or "spec." in lower or "spec_" in lower:
        return 2
    if "spec" in lower or "spc" in lower:
        return 1
    return 0


def pick_primary_spec_book(classified: list[ClassifiedPdf]) -> ClassifiedPdf | None:
    """Choose the best candidate spec book (prefer spec-like filenames, then largest file)."""
    candidates = [c for c in classified if c.file_type == PdfFileType.SPEC_BOOK]
    if not candidates:
        return None

    def sort_key(c: ClassifiedPdf) -> tuple[int, int]:
        try:
            sz = c.path.stat().st_size
        except OSError:
            sz = 0
        return (_spec_filename_priority(c.path.name), sz)

    try:
        return max(candidates, key=sort_key)
    except OSError:
        return candidates[0]


def extract_zip(zip_path: Path, dest_dir: Path) -> Path:
    dest_dir = dest_dir.resolve()
    dest_dir.mkdir(parents=True, exist_ok=True)
    logger.info("Zip extract starting: %s -> %s", zip_path.name, dest_dir)
    with zipfile.ZipFile(zip_path, "r") as zf:
        members = zf.namelist()
        zf.extractall(dest_dir)
    logger.info("Zip extract finished: %d member path(s)", len(members))
    return dest_dir


def collect_files(root: Path) -> list[Path]:
    out: list[Path] = []
    for p in root.rglob("*"):
        if p.is_file():
            out.append(p)
    return sorted(out)


def ingest_package(
    source: Path,
    work_dir: Path,
    *,
    spec_hints: list[str],
    drawing_hints: list[str],
    addenda_hints: list[str],
    bid_keywords: list[str] | None = None,
    extract_zip_fn: Callable[[Path, Path], Path] = extract_zip,
) -> IngestResult:
    """
    If source is a .zip, extract to work_dir/<stem>. Otherwise treat source as folder root.
    Classify all PDFs under the ingestion root.
    """
    errors: list[str] = []
    root: Path
    kw = list(bid_keywords or [])

    source = source.resolve()
    if source.suffix.lower() == ".zip":
        target = work_dir / sanitize_stem(source.stem)
        try:
            root = extract_zip_fn(source, target)
        except zipfile.BadZipFile as e:
            errors.append(f"Bad zip: {e}")
            return IngestResult(root=work_dir, errors=errors)
    elif source.is_dir():
        root = source
        logger.info("Ingest folder (no zip): %s", root)
    else:
        errors.append(f"Source must be .zip or directory: {source}")
        return IngestResult(root=work_dir, errors=errors)

    all_files = collect_files(root)
    pdfs: list[ClassifiedPdf] = []
    for f in all_files:
        if f.suffix.lower() != ".pdf":
            continue
        try:
            size = f.stat().st_size
        except OSError:
            size = None
        base = classify_pdf_path(
            f,
            spec_hints=[h.lower() for h in spec_hints],
            drawing_hints=[h.lower() for h in drawing_hints],
            addenda_hints=[h.lower() for h in addenda_hints],
            file_size=size,
        )
        pdfs.append(enrich_classified_pdf(base, file_size=size, bid_keywords=kw))

    spec = pick_primary_spec_book(pdfs)
    logger.info(
        "PDF classification: total=%d spec_book=%d bid_package_doc=%d drawing=%d addenda=%d other=%d chosen_spec=%s",
        len(pdfs),
        sum(1 for x in pdfs if x.file_type == PdfFileType.SPEC_BOOK),
        sum(1 for x in pdfs if x.file_type == PdfFileType.BID_PACKAGE_DOC),
        sum(1 for x in pdfs if x.file_type == PdfFileType.DRAWING_SET),
        sum(1 for x in pdfs if x.file_type == PdfFileType.ADDENDA),
        sum(1 for x in pdfs if x.file_type == PdfFileType.OTHER),
        spec.path.name if spec else None,
    )
    return IngestResult(root_dir=root, all_files=all_files, pdfs=pdfs, spec_book=spec, errors=errors)


def sanitize_stem(stem: str) -> str:
    from core.utils import sanitize_filename

    return sanitize_filename(stem, max_len=80)


def extract_pdf_text_pymupdf(
    pdf_path: Path,
    page_from: int | None = None,
    page_to: int | None = None,
) -> tuple[str, int]:
    """
    Extract plain text with PyMuPDF. page_from/page_to are 0-based inclusive indices.
    Returns (full_text, page_count).
    """
    try:
        import fitz  # PyMuPDF
    except ImportError as e:
        raise RuntimeError("PyMuPDF (pymupdf) is required for PDF text extraction.") from e

    doc = fitz.open(pdf_path)
    try:
        n = doc.page_count
        start = page_from if page_from is not None else 0
        end = page_to if page_to is not None else n - 1
        start = max(0, min(start, n - 1))
        end = max(start, min(end, n - 1))
        chunks: list[str] = []
        for i in range(start, end + 1):
            page = doc.load_page(i)
            chunks.append(page.get_text("text") or "")
        return "\n".join(chunks), n
    finally:
        doc.close()


def build_marked_pages(pdf_path: Path, page_from: int, page_to: int) -> tuple[str, int]:
    """Extract ``---PAGE n---`` marked text for an inclusive page range. Returns (text, doc_page_count)."""
    try:
        import fitz
    except ImportError as e:
        raise RuntimeError("PyMuPDF required.") from e

    doc = fitz.open(pdf_path.resolve())
    try:
        n = doc.page_count
        a = max(0, min(page_from, n - 1))
        b = max(a, min(page_to, n - 1))
        parts: list[str] = []
        for i in range(a, b + 1):
            page = doc.load_page(i)
            parts.append(f"---PAGE {i}---\n{page.get_text('text') or ''}")
        return "\n".join(parts), n
    finally:
        doc.close()


def extract_bid_sample_text(
    pdf_path: Path,
    *,
    max_pages: int = 55,
) -> str:
    """First ``max_pages`` of a PDF as plain text (for bid-package detection on standalone ITB PDFs)."""
    try:
        import fitz
    except ImportError as e:
        raise RuntimeError("PyMuPDF required.") from e

    doc = fitz.open(pdf_path.resolve())
    try:
        limit = min(doc.page_count, max(1, max_pages))
        parts: list[str] = []
        for i in range(limit):
            parts.append(doc.load_page(i).get_text("text") or "")
        return "\n".join(parts)
    finally:
        doc.close()


def extract_tables_pdfplumber(pdf_path: Path, page_index: int) -> list[list[list[str | None]]]:
    """
    Extract tables from one page (0-based). Returns list of tables; each table is rows of cells.
    Empty if pdfplumber missing or no tables.
    """
    try:
        import pdfplumber
    except ImportError:
        logger.warning("pdfplumber not installed; skipping table extraction for %s", pdf_path)
        return []

    out: list[list[list[str | None]]] = []
    with pdfplumber.open(pdf_path) as pdf:
        if page_index < 0 or page_index >= len(pdf.pages):
            return out
        page = pdf.pages[page_index]
        tables = page.extract_tables() or []
        for t in tables:
            out.append([[cell if cell is not None else "" for cell in row] for row in t])
    return out
