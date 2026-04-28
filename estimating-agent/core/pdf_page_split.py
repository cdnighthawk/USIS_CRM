"""
Split multi-page PDFs into single-page PDFs with Revit/Bluebeam-friendly names.

Used by ``scripts/split_pdf_pages.py`` and the Streamlit **Split PDF pages** tool.
"""

from __future__ import annotations

import io
import re
from pathlib import Path
from typing import Any

# Title-block style labels (case-insensitive). Revit / Bluebeam / CAD exports vary.
_SHEET_PAIR_LABEL = re.compile(
    r"(?i)^\s*sheet\s*(?:name|title)\s*[:#.\-]?\s*$",
)
_SHEET_INLINE = re.compile(
    r"(?i)^\s*sheet\s*(?:name|title)\s*[:#.\-]+\s*(.+?)\s*$",
)
_SHEET_NUMBER_PAIR = re.compile(
    r"(?i)^\s*sheet\s*(?:number|no\.?|#)\s*[:#.\-]?\s*$",
)
_SHEET_NUMBER_INLINE = re.compile(
    r"(?i)^\s*sheet\s*(?:number|no\.?|#)\s*[:#.\-]+\s*(.+?)\s*$",
)
_DRAWING_TITLE_LABEL = re.compile(
    r"(?i)^\s*(?:drawing\s*)?title\s*[:#.\-]?\s*$",
)
# Revit "Drawing" line sometimes holds the sheet description
_DRAWING_PAIR_LABEL = re.compile(r"(?i)^\s*drawing\s*[:#.\-]?\s*$")


def _clean_sheet_name_candidate(name: str) -> str:
    """
    Normalize names from bookmarks or extracted title-block text.

    Bluebeam/Revit bookmarks sometimes pick up the literal label **SHEET TITLE**,
    or duplicate a phrase (e.g. ``BUILDING 1 BUILDING 1``).
    """
    s = (name or "").replace("\x00", "").strip()
    if not s:
        return s
    # Trailing "SHEET TITLE" / " - SHEET TITLE" from title blocks
    s = re.sub(r"(?i)(\s*[-–]\s*)?\s*SHEET\s+TITLE\s*$", "", s).strip()
    s = re.sub(r"(?i)\s+SHEET\s+TITLE\s*$", "", s).strip()
    # Repeated tail token pair: "… ROOF PLAN BUILDING 1 BUILDING 1" → "… ROOF PLAN BUILDING 1"
    words = s.split()
    changed = True
    while changed and len(words) >= 4:
        changed = False
        if words[-2:] == words[-4:-2]:
            words = words[:-2]
            changed = True
    s = " ".join(words)
    # Whole string is two identical halves: "BUILDING 1 BUILDING 1"
    words = s.split()
    if len(words) >= 4 and len(words) % 2 == 0:
        mid = len(words) // 2
        if words[:mid] == words[mid:]:
            s = " ".join(words[:mid])
    return s.strip()


def _sanitize_stem(name: str, *, max_len: int = 160) -> str:
    name = (name or "").replace("\x00", "").strip()
    for c in '<>:"/\\|?*':
        name = name.replace(c, "_")
    name = re.sub(r"\s+", " ", name).strip(". ")
    if not name:
        return "sheet"
    if name.upper() in {"CON", "PRN", "AUX", "NUL"} or re.match(r"COM\d$", name, re.I):
        name = f"_{name}"
    return name[:max_len]


def _toc_titles_by_page(doc: Any) -> dict[int, str]:
    try:
        toc = doc.get_toc(simple=True) or []
    except Exception:
        # Malformed outlines can crash or overflow MuPDF's stack on some PDFs.
        return {}
    best: dict[int, str] = {}
    for row in toc:
        if len(row) < 3:
            continue
        _lvl, title, page_1based = row[0], row[1], row[2]
        if not title or not str(title).strip():
            continue
        try:
            p1 = int(page_1based)
        except (TypeError, ValueError):
            continue
        if p1 < 1:
            continue
        idx = p1 - 1
        if idx >= doc.page_count:
            continue
        t = _clean_sheet_name_candidate(str(title).strip())
        prev = best.get(idx)
        if prev is None or len(t) > len(prev):
            best[idx] = t
    return best


def _metadata_title(doc: Any) -> str:
    try:
        meta = doc.metadata or {}
    except Exception:
        return ""
    for key in ("title", "subject"):
        v = meta.get(key)
        if v and str(v).strip():
            return str(v).strip()
    return ""


def _scan_title_block_lines(lines: list[str]) -> tuple[str | None, str | None]:
    """Return (sheet name / drawing title, sheet number) from extracted lines."""
    name: str | None = None
    number: str | None = None
    for i, ln in enumerate(lines):
        if _SHEET_PAIR_LABEL.match(ln) and i + 1 < len(lines):
            nxt = lines[i + 1]
            if len(nxt) > 1 and not _SHEET_PAIR_LABEL.match(nxt):
                name = nxt
        m = _SHEET_INLINE.match(ln)
        if m and m.group(1).strip():
            name = m.group(1).strip()
        if _DRAWING_TITLE_LABEL.match(ln) and i + 1 < len(lines):
            nxt = lines[i + 1]
            if 3 <= len(nxt) <= 200 and name is None:
                name = nxt
        if _DRAWING_PAIR_LABEL.match(ln) and i + 1 < len(lines):
            nxt = lines[i + 1]
            if 3 <= len(nxt) <= 200 and name is None:
                name = nxt
        if _SHEET_NUMBER_PAIR.match(ln) and i + 1 < len(lines):
            nxt = lines[i + 1]
            if len(nxt) > 0 and re.search(r"[A-Za-z0-9]", nxt):
                number = nxt.strip()
        m2 = _SHEET_NUMBER_INLINE.match(ln)
        if m2 and m2.group(1).strip():
            number = m2.group(1).strip()
    return name, number


def _name_from_page_text(page: Any) -> tuple[str | None, str | None]:
    """Extract (name_or_title, sheet_number) using sorted reading order and title-block clips."""
    import fitz

    def scan(text: str) -> tuple[str | None, str | None]:
        if not text or len(text.strip()) < 2:
            return None, None
        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
        return _scan_title_block_lines(lines)

    fallback_num: str | None = None
    try:
        r = page.rect
        clips: list[fitz.Rect | None] = [
            None,
            fitz.Rect(0, r.height * 0.50, r.width, r.height),
            fitz.Rect(r.width * 0.48, r.height * 0.48, r.width, r.height),
        ]
        for clip in clips:
            for sort_flag in (False, True):
                try:
                    if clip is None:
                        text = page.get_text("text", sort=sort_flag) or ""
                    else:
                        text = page.get_text("text", clip=clip, sort=sort_flag) or ""
                except Exception:
                    continue
                name, num = scan(text)
                if name:
                    return name, num
                if num and fallback_num is None:
                    fallback_num = num
    except Exception:
        pass
    return None, fallback_num


def _resolve_page_name(
    doc: Any,
    page_index: int,
    *,
    source: str,
    toc_map: dict[int, str],
    meta_title: str,
) -> tuple[str, str]:
    """
    Return (sanitized_stem_or_empty, source_tag).

    source_tag is one of: bookmark, title_block, page_label, metadata, fallback, sequential.
    """
    if source == "sequential":
        return "", "sequential"

    page = doc.load_page(page_index)
    try:
        if source in ("auto", "bookmark"):
            t = toc_map.get(page_index)
            if t:
                return _sanitize_stem(_clean_sheet_name_candidate(t)), "bookmark"
            if source == "bookmark":
                return "", "fallback"

        pdf_label = ""
        try:
            pdf_label = (page.get_label() or "").strip()
        except Exception:
            pdf_label = ""

        if source in ("auto", "text"):
            try:
                name_txt, num_txt = _name_from_page_text(page)
            except BaseException:
                name_txt, num_txt = None, None
            chosen = name_txt or num_txt
            if chosen:
                chosen = _clean_sheet_name_candidate(chosen)
                stem = _sanitize_stem(chosen)
                if (
                    pdf_label
                    and pdf_label.lower() not in stem.lower()
                    and stem.lower() not in pdf_label.lower()
                ):
                    stem = _sanitize_stem(_clean_sheet_name_candidate(f"{pdf_label} {chosen}"))
                return stem, "title_block"
            if pdf_label:
                return _sanitize_stem(pdf_label), "page_label"

        if source == "auto" and doc.page_count == 1 and meta_title:
            return _sanitize_stem(_clean_sheet_name_candidate(meta_title)), "metadata"
    finally:
        pass

    return "", "fallback"


def _unique_stem(desired: str, fallback: str, used_lower: set[str]) -> str:
    for candidate in (desired, fallback):
        if not candidate:
            continue
        base = _sanitize_stem(candidate)
        if base.lower() not in used_lower:
            used_lower.add(base.lower())
            return base
        extra = _sanitize_stem(f"{base}_{fallback}")
        if extra.lower() not in used_lower:
            used_lower.add(extra.lower())
            return extra
    fb = _sanitize_stem(fallback)
    n = 2
    while True:
        cand = _sanitize_stem(f"{fb}_{n}")
        if cand.lower() not in used_lower:
            used_lower.add(cand.lower())
            return cand
        n += 1


def _write_one_page_pdf_pypdf(pdf_bytes: bytes, page_index: int, dest: Path) -> None:
    """Last-resort writer using pypdf (avoids some MuPDF native stack overflows)."""
    from pypdf import PdfReader, PdfWriter

    reader = PdfReader(io.BytesIO(pdf_bytes))
    writer = PdfWriter()
    writer.add_page(reader.pages[page_index])
    with dest.open("wb") as f:
        writer.write(f)


def _write_one_page_pdf(pdf_bytes: bytes, page_index: int, dest: Path, *, dry_run: bool) -> None:
    """
    Write a single page to ``dest``. Prefer ``select()`` (often more stable than ``insert_pdf``
    on deeply nested drawing PDFs that can trigger MuPDF stack overflows).
    Falls back to ``pypdf`` if both PyMuPDF paths fail.
    """
    import fitz

    if dry_run:
        return
    try:
        d = fitz.open(stream=pdf_bytes, filetype="pdf")
    except BaseException:
        _write_one_page_pdf_pypdf(pdf_bytes, page_index, dest)
        return
    try:
        try:
            d.select([page_index])
            d.save(dest, garbage=4, deflate=True)
            return
        except BaseException:
            pass
    finally:
        d.close()

    out = fitz.open()
    src: Any = None
    try:
        src = fitz.open(stream=pdf_bytes, filetype="pdf")
        out.insert_pdf(src, from_page=page_index, to_page=page_index)
        out.save(dest, garbage=4, deflate=True)
        return
    except BaseException:
        pass
    finally:
        out.close()
        if src is not None:
            src.close()

    try:
        _write_one_page_pdf_pypdf(pdf_bytes, page_index, dest)
        return
    except Exception as e3:
        raise RuntimeError(
            "Could not extract this page (PyMuPDF select, insert_pdf, and pypdf all failed). "
            "Try re-exporting the PDF from Revu or split there."
        ) from e3


def _split_pdf_pypdf_reader_only(
    pdf_bytes: bytes,
    pdf_path: Path,
    out_dir: Path,
    *,
    prefix: str | None,
    name_source: str,
    dry_run: bool,
) -> list[dict[str, Any]]:
    """If PyMuPDF cannot open the file at all, split with pypdf (numbered names only)."""
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(pdf_bytes))
    n = len(reader.pages)
    file_base = prefix if prefix else pdf_path.stem
    file_base_safe = (
        "".join(c if c.isalnum() or c in " -_." else "_" for c in file_base).strip("._")
        or "pages"
    )
    manifest: list[dict[str, Any]] = []
    for i in range(n):
        fallback = f"{file_base_safe}_p{i + 1:04d}"
        stem = fallback
        src_label = "sequential" if name_source == "sequential" else "pypdf_reader_only"
        out_name = f"{stem}.pdf"
        dest = out_dir / out_name
        if not dry_run:
            _write_one_page_pdf_pypdf(pdf_bytes, i, dest)
        manifest.append(
            {
                "page": i + 1,
                "filename": out_name,
                "name_source": src_label,
                "path": None if dry_run else str(dest),
            }
        )
    return manifest


def split_pdf_to_directory(
    pdf_path: Path,
    out_dir: Path,
    *,
    prefix: str | None = None,
    name_source: str = "auto",
    dry_run: bool = False,
) -> list[dict[str, Any]]:
    """
    Split ``pdf_path`` into one PDF per page under ``out_dir``.

    Returns a manifest: each item has ``page`` (1-based), ``filename``, ``name_source``,
    and ``path`` (written file, or None if ``dry_run``).
    """
    import fitz

    out_dir.mkdir(parents=True, exist_ok=True)
    # Open from memory so Windows does not keep the temp path locked (WinError 32) while
    # PyMuPDF or another scanner holds a memory-mapped handle on the file.
    pdf_bytes = pdf_path.read_bytes()
    doc = None
    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    except BaseException:
        return _split_pdf_pypdf_reader_only(
            pdf_bytes, pdf_path, out_dir, prefix=prefix, name_source=name_source, dry_run=dry_run
        )

    manifest: list[dict[str, Any]] = []
    try:
        n = doc.page_count
        file_base = prefix if prefix else pdf_path.stem
        file_base_safe = (
            "".join(c if c.isalnum() or c in " -_." else "_" for c in file_base).strip("._")
            or "pages"
        )

        toc_map = _toc_titles_by_page(doc) if name_source != "sequential" else {}
        meta_title = _metadata_title(doc) if name_source == "auto" else ""

        used_stems: set[str] = set()
        for i in range(n):
            fallback = f"{file_base_safe}_p{i + 1:04d}"
            smart, src_detail = _resolve_page_name(
                doc,
                i,
                source=name_source,
                toc_map=toc_map,
                meta_title=meta_title,
            )
            if name_source == "sequential":
                stem = fallback
                src_label = "sequential"
            else:
                stem = _unique_stem(smart, fallback, used_stems)
                src_label = src_detail if smart else "fallback"

            out_name = f"{stem}.pdf"
            dest = out_dir / out_name
            _write_one_page_pdf(pdf_bytes, i, dest, dry_run=dry_run)
            manifest.append(
                {
                    "page": i + 1,
                    "filename": out_name,
                    "name_source": src_label,
                    "path": None if dry_run else str(dest),
                }
            )
        return manifest
    finally:
        doc.close()
