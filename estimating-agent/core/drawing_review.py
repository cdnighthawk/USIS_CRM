"""
Post-spec drawing review: inventory drawing-set PDFs and relate spec callouts to files.

Contractors see **many architect labeling systems**; we inventory **all** PDFs classified
as drawing sets (up to a scan cap) and attach **heuristic discipline_guess tags** from the
filename and first-page text — not a single office's standard.

Heuristic only — sheet titles in raster title blocks need OCR/vision for full fidelity.
"""

from __future__ import annotations

import logging
import re
import time
from pathlib import Path
from typing import Any

from core.extractor import IngestResult, PdfFileType
from core.section_processor import SectionTaskReport

logger = logging.getLogger(__name__)

_MAX_DRAWING_FILES_FULL_SCAN = 120
_FIRST_PAGE_CHARS = 900

# Longer codes first: match "intd" before "int" before "i", "st" before "s", etc.
_SHEET_PREFIX_TAGS: list[tuple[str, tuple[str, ...]]] = [
    ("intd", ("interior",)),
    ("arch", ("arch",)),
    ("aid", ("arch", "interior")),
    ("int", ("interior",)),
    ("mep", ("mep",)),
    ("fp", ("fire_protection",)),
    ("ds", ("demolition",)),
    ("ls", ("landscape",)),
    ("pl", ("plumbing",)),
    ("ee", ("electrical",)),
    ("el", ("electrical",)),
    ("me", ("mechanical",)),
    ("st", ("structural",)),
    ("de", ("demolition",)),
    ("ad", ("arch",)),
    ("ab", ("arch",)),
    ("ae", ("arch",)),
    ("an", ("arch",)),
    ("af", ("arch",)),
    ("ar", ("arch",)),
    ("id", ("interior",)),
    ("i", ("interior",)),
    ("a", ("arch",)),
    ("s", ("structural",)),
    ("m", ("mechanical",)),
    ("e", ("electrical",)),
    ("p", ("plumbing",)),
    ("l", ("landscape",)),
    ("c", ("civil",)),
    ("g", ("general",)),
    ("t", ("telecom",)),
]

_TEXT_KEYWORD_TAGS: list[tuple[str, tuple[str, ...]]] = [
    ("architectural", ("arch",)),
    ("arch.", ("arch",)),
    ("interior", ("interior",)),
    ("finishes", ("interior",)),
    ("structural", ("structural",)),
    ("mechanical", ("mechanical",)),
    ("hvac", ("mechanical",)),
    ("electrical", ("electrical",)),
    ("plumbing", ("plumbing",)),
    ("civil", ("civil",)),
    ("landscape", ("landscape",)),
    ("geotechnical", ("civil",)),
    ("demolition", ("demolition",)),
    ("fire protection", ("fire_protection",)),
    ("telecom", ("telecom",)),
]


def _leading_sheet_prefix(stem: str) -> str:
    """First discipline-like token from a drawing filename stem (best effort)."""
    s = stem.strip().lower()
    m = re.match(r"^([a-z]{1,6})[-_.\s]?\d", s)
    if m and m.group(1):
        return m.group(1)
    parts = re.split(r"[-_.\s]+", s)
    if parts and re.match(r"^[a-z]{1,6}$", parts[0] or ""):
        return parts[0]
    return ""


def _discipline_hints(stem: str, sample: str) -> list[str]:
    """
    Coarse tags for how a sheet *might* be labeled — firms use different systems.

    Uses filename prefix heuristics plus keywords / A-/ID-/I- patterns in the first page.
    """
    tags: set[str] = set()
    prefix = _leading_sheet_prefix(stem)
    if prefix:
        for code, label_tuple in _SHEET_PREFIX_TAGS:
            if prefix == code:
                tags.update(label_tuple)
                break
    chunk = f"{stem}\n{(sample or '')[:_FIRST_PAGE_CHARS]}".lower()
    for word, label_tuple in _TEXT_KEYWORD_TAGS:
        if word in chunk:
            tags.update(label_tuple)
    if re.search(r"(?:^|[^a-z0-9])id[-_.\s]?\d", chunk):
        tags.add("interior")
    if re.search(r"(?:^|[^a-z0-9])a[-_.\s]?\d", chunk):
        tags.add("arch")
    if re.search(r"(?:^|[^a-z0-9])i[-_.\s]?\d", chunk):
        tags.add("interior")
    return sorted(tags)


def _norm_blob(name: str, sample: str) -> str:
    """Lowercase blob from filename + first-page text for keyword heuristics."""
    raw = f"{name}\n{sample}".lower()
    return raw.replace("_", " ").replace("-", " ")


def _match_finish_floor_plans(blob: str) -> bool:
    if all(t in blob for t in ("finish", "floor", "plan")):
        return True
    compact = blob.replace(" ", "")
    return "ffp" in compact or "finishfloorplan" in compact


def _match_finish_plans(blob: str) -> bool:
    """Finish plans (includes finish floor plans and other finish plan sheets)."""
    if _match_finish_floor_plans(blob):
        return True
    if all(t in blob for t in ("finish", "plan")):
        return True
    return "interior finish" in blob and "plan" in blob


def _match_door_frame_schedule(blob: str) -> bool:
    if "schedule" not in blob and "sched" not in blob:
        return False
    if "door" not in blob:
        return False
    if "frame" in blob or "frames" in blob or "frm" in blob:
        return True
    if "door frame" in blob:
        return True
    return "doors and frames" in blob or "door & frame" in blob


def _match_finish_schedule(blob: str) -> bool:
    if "schedule" not in blob and "sched" not in blob:
        return False
    if "finish" not in blob:
        return False
    # Prefer real finish schedules; allow common title variants.
    if "door" in blob and "finish" in blob and "schedule" in blob:
        return True
    if "finish" in blob and "schedule" in blob:
        return True
    return False


def _match_toilet_bath_accessory_schedule(blob: str) -> bool:
    if "schedule" not in blob and "sched" not in blob:
        return False
    acc = "accessory" in blob or "accessories" in blob or "fixture" in blob
    area = (
        "toilet" in blob
        or "bath" in blob
        or "restroom" in blob
        or "lav" in blob
        or "lavatory" in blob
        or "water closet" in blob
        or "wc " in blob
    )
    if acc and area:
        return True
    if "bathroom accessory" in blob or "restroom accessory" in blob:
        return True
    if "toilet" in blob and "bath" in blob and "accessory" in blob:
        return True
    compact = blob.replace(" ", "")
    return "tba" in compact and "schedule" in blob


def _build_key_schedule_checklist(
    scanned_meta: list[tuple[Path, int, str]], root: Path
) -> list[dict[str, Any]]:
    """Heuristic checklist: common finish / door / accessory schedules in drawing sets."""
    specs: list[tuple[str, str, Any]] = [
        ("finish_floor_plans", "Finish floor plans", _match_finish_floor_plans),
        ("finish_plans", "Finish plans", _match_finish_plans),
        ("door_frame_schedule", "Door frame schedule", _match_door_frame_schedule),
        ("finish_schedule", "Finish schedule", _match_finish_schedule),
        (
            "toilet_bath_accessory_schedule",
            "Toilet / bath accessory schedule",
            _match_toilet_bath_accessory_schedule,
        ),
    ]
    out: list[dict[str, Any]] = []
    for cid, label, matcher in specs:
        hits: list[str] = []
        for p, _pc, sample in scanned_meta:
            blob = _norm_blob(p.name, sample)
            if matcher(blob):
                hits.append(_relative_to_root(p, root))
        uniq = sorted(set(hits))
        out.append(
            {
                "id": cid,
                "label": label,
                "status": "found" if uniq else "not_found",
                "likely_files": uniq[:20],
                "match_count": len(uniq),
            }
        )
    return out


def _relative_to_root(path: Path, root: Path) -> str:
    try:
        return str(path.resolve().relative_to(root.resolve()))
    except ValueError:
        return path.name


def _estimate_focus_arch_interior(drawing_files: list[dict[str, Any]]) -> dict[str, Any]:
    """
    Subset of inventoried PDFs likely relevant to **architectural / interior** scope.

    Uses ``discipline_guess`` only (filename + first-page heuristics).
    """
    paths: list[str] = []
    for row in drawing_files:
        fn = (row.get("filename") or "").strip()
        if not fn:
            continue
        dg = row.get("discipline_guess") or []
        if "arch" in dg or "interior" in dg:
            p = (row.get("path") or "").strip() or fn
            paths.append(p)
    return {
        "description": "PDFs whose discipline_guess includes arch and/or interior",
        "file_count": len(paths),
        "paths": paths[:80],
        "paths_omitted": max(0, len(paths) - 80),
    }


def _infer_multi_building(drawing_files: list[dict[str, Any]]) -> dict[str, Any]:
    """
    Heuristic: multiple buildings / structures from sheet names and title text.

    Signals: explicit ``BUILDING N`` / ``BLDG N``, and common ``A1-…`` / ``M2-…`` index
    patterns (digit before the first hyphen in the stem).
    """
    explicit: set[int] = set()
    from_sheet_index: set[int] = set()
    wings_found: set[str] = set()

    for row in drawing_files:
        fn = (row.get("filename") or "").strip()
        sample = row.get("first_page_text_sample") or ""
        if not fn and not sample:
            continue
        blob = _norm_blob(fn, sample)
        for rx in (
            r"(?i)\bbuilding\s*#?\s*(\d+)\b",
            r"(?i)\bbldg\.?\s*#?\s*(\d+)\b",
            r"(?i)\bbld-(\d+)\b",
        ):
            for m in re.finditer(rx, blob):
                explicit.add(int(m.group(1)))
        for wm in re.finditer(r"(?i)\b(west|east|north|south)\s+wing\b", blob):
            wings_found.add(wm.group(1).lower())

        stem = Path(fn).stem.lower() if fn else ""
        if stem:
            m = re.match(r"^([a-z]{1,6})(\d{1,2})-", stem)
            if m:
                n = int(m.group(2))
                if n >= 1:
                    from_sheet_index.add(n)

    combined = explicit | from_sheet_index
    multi = len(combined) >= 2
    confidence = "unknown"
    if len(explicit) >= 2:
        confidence = "high"
    elif len(explicit) == 1 and multi:
        confidence = "medium"
    elif len(from_sheet_index) >= 2:
        confidence = "medium"
    elif multi:
        confidence = "medium"
    elif len(wings_found) >= 2:
        confidence = "low"
        multi = True

    notes: list[str] = []
    if not combined and not wings_found:
        notes.append(
            "No building numbers, A1-/M2-style index tokens, or wing labels found — "
            "cannot infer building count from names alone."
        )
    elif wings_found and not multi:
        notes.append(
            f"Wing label(s) seen: **{', '.join(sorted(wings_found))}** — may indicate a split floorplate; "
            "confirm whether this is one building or several."
        )

    return {
        "multi_building_likely": multi,
        "confidence": confidence,
        "building_numbers_guess": sorted(combined),
        "source_breakdown": {
            "from_explicit_label": sorted(explicit),
            "from_sheet_index_prefix": sorted(from_sheet_index),
        },
        "wings_hint": sorted(wings_found),
        "notes": notes,
    }


def _drawing_paths(ingest: IngestResult) -> list[Path]:
    out: list[Path] = []
    for p in ingest.pdfs:
        if p.file_type != PdfFileType.DRAWING_SET:
            continue
        if p.path.is_file():
            out.append(p.path)
    return sorted(out, key=lambda x: x.name.lower())


def _build_drawing_inventory_rows(
    all_drawing_paths: list[Path],
    root: Path,
    *,
    max_inventory: int,
) -> tuple[list[tuple[Path, int, str]], list[dict[str, Any]], bool]:
    """
    Build inventory rows for drawing-set PDFs (up to ``max_inventory`` files).

    All disciplines are included; ``discipline_guess`` captures common labeling hints only.
    """
    inventory_truncated = len(all_drawing_paths) > max_inventory
    scan_paths = all_drawing_paths[:max_inventory]

    scanned_meta: list[tuple[Path, int, str]] = []
    drawing_files: list[dict[str, Any]] = []
    for p in scan_paths:
        pc, sample = _page_count_and_sample(p)
        scanned_meta.append((p, pc, sample))
        drawing_files.append(
            {
                "path": _relative_to_root(p, root),
                "filename": p.name,
                "page_count": pc,
                "first_page_text_sample": sample.replace("\n", " ")[:400],
                "discipline_guess": _discipline_hints(p.stem, sample),
            }
        )
    if inventory_truncated:
        drawing_files.append(
            {
                "path": f"… {len(all_drawing_paths) - max_inventory} more drawing PDF(s) not listed (raise cap)",
                "filename": "",
                "page_count": 0,
                "first_page_text_sample": "",
                "discipline_guess": [],
            }
        )

    return scanned_meta, drawing_files, inventory_truncated


def _page_count_and_sample(pdf_path: Path) -> tuple[int, str]:
    try:
        import fitz
    except ImportError:
        return 0, ""
    try:
        doc = fitz.open(pdf_path.resolve())
        try:
            n = doc.page_count
            if n <= 0:
                return 0, ""
            t = doc.load_page(0).get_text("text") or ""
            return n, t[:_FIRST_PAGE_CHARS].strip()
        finally:
            doc.close()
    except Exception:
        logger.debug("drawing_review: could not open %s", pdf_path, exc_info=True)
        return 0, ""


def _normalize_ref_to_keys(ref: str) -> list[str]:
    """Build lowercase search keys for a spec drawing ref string."""
    ref = ref.strip()
    keys: list[str] = [ref.lower()]
    # "A 101" -> a-101, a101
    m = re.match(r"^([A-Za-z]{1,5})\s+(\d{1,4}(?:\.\d+)?)$", ref)
    if m:
        d, n = m.group(1).lower(), m.group(2)
        keys.extend([f"{d}-{n}", f"{d}{n}", f"{d}_{n}", f"sheet {d}-{n}"])
    if " on " in ref.lower():
        tail = ref.lower().split(" on ", 1)[-1].strip()
        keys.append(tail)
        m2 = re.match(r"^([a-z]{1,5})\s*[-.]?\s*(\d{1,4}(?:\.\d+)?)$", tail)
        if m2:
            d, n = m2.group(1), m2.group(2)
            keys.extend([f"{d}-{n}", f"{d}{n}"])
    seen: set[str] = set()
    out: list[str] = []
    for k in keys:
        k = k.strip()
        if k and k not in seen:
            seen.add(k)
            out.append(k)
    return out


def _file_matches_keys(name_lower: str, text_sample_lower: str, keys: list[str]) -> bool:
    blob = name_lower + "\n" + text_sample_lower
    for k in keys:
        if len(k) >= 3 and k in blob:
            return True
    for k in keys:
        if " " in k:
            compact = k.replace(" ", "")
            if len(compact) >= 3 and compact in blob.replace(" ", "").replace("-", ""):
                return True
    return False


def build_drawing_review_payload(
    ingest: IngestResult,
    section_reports: list[SectionTaskReport],
    *,
    max_files: int = _MAX_DRAWING_FILES_FULL_SCAN,
) -> dict[str, Any]:
    """
    Build drawing inventory + spec ref linkage for exports and UI.

    Returns a JSON-serializable dict.
    """
    t0 = time.perf_counter()
    root = ingest.root_dir
    all_drawing_paths = _drawing_paths(ingest)

    scanned_meta, drawing_files, truncated_inventory = _build_drawing_inventory_rows(
        all_drawing_paths,
        root,
        max_inventory=max_files,
    )
    key_schedule_checklist = _build_key_schedule_checklist(scanned_meta, root)

    refs_by_section: dict[str, list[str]] = {}
    all_refs: list[str] = []
    seen_r: set[str] = set()
    for r in section_reports:
        sec = r.section_number
        refs_by_section[sec] = list(r.referenced_drawings)
        for x in r.referenced_drawings:
            if x not in seen_r:
                seen_r.add(x)
                all_refs.append(x)

    ref_matches: list[dict[str, Any]] = []
    unmatched: list[str] = []

    for ref in all_refs:
        keys = _normalize_ref_to_keys(ref)
        hits: list[str] = []
        method = ""
        for p, _pc, sample in scanned_meta:
            name_lower = p.name.lower()
            if _file_matches_keys(name_lower, sample.lower(), keys):
                hits.append(_relative_to_root(p, root))
                method = "filename_or_first_page_text"
        if hits:
            ref_matches.append({"ref": ref, "likely_files": sorted(set(hits))[:15], "method": method})
        else:
            unmatched.append(ref)

    notes: list[str] = []
    notes.append(
        "**Discipline tags** on each row are guesses from filename + first-page text — "
        "architects use many labeling systems; extend `_SHEET_PREFIX_TAGS` in "
        "`drawing_review.py` when you see a repeat pattern."
    )
    if not all_drawing_paths:
        notes.append("No PDFs classified as drawing sets — check filename hints or add drawing PDFs.")
    if truncated_inventory:
        notes.append(
            f"Inventory listing capped at {max_files} drawing PDF(s); "
            f"{len(all_drawing_paths) - max_files} more in package — raise `_MAX_DRAWING_FILES_FULL_SCAN` if needed."
        )
    checklist_missing = [x["label"] for x in key_schedule_checklist if x["status"] == "not_found"]
    if checklist_missing and scanned_meta:
        notes.append(
            "Key finish / schedule checklist (heuristic) missing: " + "; ".join(checklist_missing)
        )
    if unmatched and scanned_meta:
        notes.append(
            f"{len(unmatched)} spec drawing callout(s) had no match in the scanned inventory — "
            "may be uncapped sheets, other disciplines, combined sheets, raster title blocks, or different naming."
        )

    estimate_focus_arch_interior = _estimate_focus_arch_interior(drawing_files)
    building_scope = _infer_multi_building(drawing_files)
    if building_scope.get("multi_building_likely"):
        notes.append(
            f"**Multi-building (filename heuristic):** likely yes — confidence **{building_scope.get('confidence')}**, "
            f"numeric hints **{building_scope.get('building_numbers_guess')}**. "
            "Confirm on cover sheet / site plan."
        )
    for bn in building_scope.get("notes") or []:
        if bn not in notes:
            notes.append(bn)

    logger.info(
        "Drawing review: %d/%d drawing PDFs in inventory, %d unique spec refs, "
        "%d matched, %d unmatched (%.2fs)",
        len(scanned_meta),
        len(all_drawing_paths),
        len(all_refs),
        len(ref_matches),
        len(unmatched),
        time.perf_counter() - t0,
    )

    return {
        "review_scope": "all drawing-set PDFs (discipline_guess tags are heuristic)",
        "estimate_focus_arch_interior": estimate_focus_arch_interior,
        "building_scope": building_scope,
        "drawing_set_pdf_total": len(all_drawing_paths),
        "drawing_pdf_total": len(scanned_meta),
        "drawing_files_scanned": len(scanned_meta),
        "inventory_truncated": truncated_inventory,
        "drawing_files": drawing_files,
        "key_schedule_checklist": key_schedule_checklist,
        "spec_drawing_refs_unique": all_refs,
        "spec_drawing_refs_count": len(all_refs),
        "refs_by_section": refs_by_section,
        "ref_matches": ref_matches,
        "unmatched_refs": unmatched,
        "notes": notes,
        "timing_seconds": round(time.perf_counter() - t0, 4),
    }
