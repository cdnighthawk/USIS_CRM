"""
Scan specification book text for explicit bid / trade packages and linked CSI sections.

Heuristic, regex-first approach. Future: LLM-assisted parsing for messy GC layouts(plug-in point noted in detect_bid_packages).
"""

from __future__ import annotations

import logging
import re
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from core.utils import canonicalize_section_number, find_section_numbers_in_text

logger = logging.getLogger(__name__)


class DetectedBidPackage(BaseModel):
    """One interpreted bid/trade package with assigned spec sections."""

    name: str
    section_numbers: list[str] = Field(default_factory=list)
    excerpt: str = Field(default="", description="Short text window supporting this detection")


ConfidenceLevel = Literal["high", "medium", "low"]


class BidPackageScanResult(BaseModel):
    """Outcome of scanning the spec book for package tables or scope lists."""

    found_clear_packages: bool
    packages: list[DetectedBidPackage] = Field(default_factory=list)
    ambiguity_notes: list[str] = Field(default_factory=list)
    keyword_hits: int = 0
    confidence_level: ConfidenceLevel = "low"
    confidence_notes: list[str] = Field(
        default_factory=list,
        description="Why confidence was set (e.g. duplicate sections across packages).",
    )
    recommend_preset_fallback: bool = Field(
        default=False,
        description="If true, pipeline should use company preset list instead of detected sections.",
    )
    general_bid_language_detected: bool = Field(
        default=False,
        description="True when spec reads like a general / all-trades invitation without discrete packages.",
    )
    primary_source: str | None = Field(
        default=None,
        description="Standalone bid PDF name, or spec_book_sample / spec_book_full.",
    )
    source_confidence_score: float | None = Field(
        default=None,
        description="Heuristic 0–1 strength of the chosen scan source.",
    )


@dataclass
class _Window:
    start: int
    end: int
    keyword: str


def _collect_keyword_windows(text: str, keywords: list[str], after: int = 3200, before: int = 400) -> list[_Window]:
    """Non-overlapping windows around keyword hits (first pass: greedy merge)."""
    windows: list[tuple[int, int, str]] = []
    lower = text.lower()
    for kw in keywords:
        k = kw.lower().strip()
        if not k:
            continue
        start = 0
        while True:
            idx = lower.find(k, start)
            if idx == -1:
                break
            a = max(0, idx - before)
            b = min(len(text), idx + len(k) + after)
            windows.append((a, b, kw))
            start = idx + len(k)

    if not windows:
        return []

    windows.sort(key=lambda x: x[0])
    merged: list[_Window] = []
    cur_a, cur_b, cur_kw = windows[0]
    for a, b, kw in windows[1:]:
        if a <= cur_b:
            cur_b = max(cur_b, b)
        else:
            merged.append(_Window(cur_a, cur_b, cur_kw))
            cur_a, cur_b, cur_kw = a, b, kw
    merged.append(_Window(cur_a, cur_b, cur_kw))
    return merged


_PACKAGE_NAME_PATTERNS = [
    re.compile(
        r"(?:bid|trade|scope)[\s\-]*package\s*(?:#|no\.?|number)?\s*[:\-]?\s*([^\n]{1,120})",
        re.IGNORECASE,
    ),
    re.compile(r"package\s+(?:name|title)\s*[:\-]\s*([^\n]{1,120})", re.IGNORECASE),
    re.compile(r"^([A-Z][^\n]{3,80})\s+(?:package|scope)\b", re.IGNORECASE | re.MULTILINE),
]


def _detect_general_bid_language(text: str, max_chars: int = 150_000) -> bool:
    """Front-matter style phrases that often mean no discrete trade package table."""
    sample = text[:max_chars].lower()
    phrases = (
        "all trades",
        "general bid",
        "entire work",
        "complete bid",
        "single prime",
        "all work scopes",
        "bid entire",
        "one contract",
    )
    return any(p in sample for p in phrases)


def _canonicalize_section_list(raw: list[str]) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for s in raw:
        c = canonicalize_section_number(s)
        if c and c not in seen:
            seen.add(c)
            out.append(c)
    return out


def _guess_package_name(excerpt: str) -> str:
    for pat in _PACKAGE_NAME_PATTERNS:
        m = pat.search(excerpt)
        if m:
            return m.group(1).strip(" \t:-•")[:200]
    lines = [ln.strip() for ln in excerpt.splitlines() if ln.strip()]
    for ln in lines[:8]:
        if len(ln) > 3 and not ln.lower().startswith("section"):
            return ln[:200]
    return "Bid package (unspecified label)"


def _evaluate_confidence(
    packages: list[DetectedBidPackage],
    keyword_hits: int,
    ambiguity_notes: list[str],
) -> tuple[ConfidenceLevel, list[str], bool]:
    """
    Classify detection reliability. ``recommend_preset_fallback`` is True when results
    are too unreliable to drive bid scope (e.g. conflicting section assignments).
    """
    notes: list[str] = []
    recommend_preset = False

    if not packages:
        notes.append("No bid packages with extractable CSI sections.")
        return "low", notes, True

    all_secs: list[str] = []
    for p in packages:
        all_secs.extend(p.section_numbers)
    unique = set(all_secs)
    if len(all_secs) != len(unique):
        notes.append("Duplicate section numbers appear across multiple package windows (conflicting assignment).")
        recommend_preset = True

    if ambiguity_notes:
        notes.extend(ambiguity_notes)

    if recommend_preset:
        return "low", notes, True

    if keyword_hits == 0 and packages:
        notes.append("Packages inferred without keyword hits — verify against source.")

    if len(packages) == 1 and len(unique) <= 2:
        notes.append("Single small package — confirm this is the complete bid scope.")
        return "medium", notes, False

    if keyword_hits >= 3 and len(unique) >= 3:
        return "high", notes, False

    if keyword_hits >= 1 and len(unique) >= 1:
        return "medium", notes, False

    return "low", notes, True


def detect_bid_packages(text: str, keywords: list[str]) -> BidPackageScanResult:
    """
    Detect bid packages from raw spec text.

    Future LLM hook: replace or augment `_guess_package_name` / window parsing when
    tables are too irregular for regex (e.g. pass `excerpt` to an LLM structured output).
    """
    if not text.strip():
        return BidPackageScanResult(
            found_clear_packages=False,
            ambiguity_notes=["Spec book text empty or not extracted."],
            keyword_hits=0,
            confidence_level="low",
            confidence_notes=["Empty spec text."],
            recommend_preset_fallback=True,
            general_bid_language_detected=False,
        )

    windows = _collect_keyword_windows(text, keywords)
    keyword_hits = sum(text.lower().count(k.lower()) for k in keywords if k.strip())

    packages: list[DetectedBidPackage] = []
    ambiguity_notes: list[str] = []

    seen_section_sets: set[frozenset[str]] = set()

    for w in windows:
        excerpt = text[w.start : w.end]
        sections = _canonicalize_section_list(find_section_numbers_in_text(excerpt))
        if not sections:
            continue
        name = _guess_package_name(excerpt)
        fs = frozenset(sections)
        if fs in seen_section_sets:
            continue
        seen_section_sets.add(fs)
        packages.append(
            DetectedBidPackage(
                name=name,
                section_numbers=sections,
                excerpt=excerpt[:800].replace("\n", " "),
            )
        )

    # Heuristics for "clear" vs fallback
    if not packages and keyword_hits > 0:
        ambiguity_notes.append(
            "Found bid-package keywords but no CSI section numbers in nearby text; "
            "tables may be images — consider OCR or manual review."
        )

    if len(packages) > 1:
        # Overlapping section assignments between packages → flag
        all_secs: list[str] = []
        for p in packages:
            all_secs.extend(p.section_numbers)
        if len(all_secs) != len(set(all_secs)):
            ambiguity_notes.append(
                "Some section numbers appear under multiple package windows; "
                "verify against the source table."
            )

    found_clear = bool(packages) and (
        (keyword_hits > 0 and any(len(p.section_numbers) >= 1 for p in packages))
        or any(len(p.section_numbers) >= 2 for p in packages)
    )

    if packages and not found_clear:
        found_clear = True  # we have structured packages with sections

    conf_level, conf_notes, preset_fallback = _evaluate_confidence(
        packages, keyword_hits, list(ambiguity_notes)
    )
    if preset_fallback and packages:
        found_clear = False

    general_bid = _detect_general_bid_language(text)
    general_bid_language_detected = general_bid
    unique_section_count = len({s for p in packages for s in p.section_numbers})

    if general_bid:
        if not packages:
            ambiguity_notes.append(
                "Spec language suggests a general or all-trades bid without discrete, "
                "CSI-linked trade packages in extracted text."
            )
            preset_fallback = True
            found_clear = False
            conf_notes.append(
                "General bid / all-trades language detected with no extractable package-section assignments."
            )
        elif unique_section_count < 2:
            ambiguity_notes.append(
                "Spec mentions general bid or all-trades scope; package-to-section mapping is sparse — "
                "preset fallback recommended."
            )
            preset_fallback = True
            found_clear = False
            conf_notes.append(
                "General bid language with fewer than two distinct CSI sections across detected packages."
            )

    if preset_fallback:
        logger.warning(
            "Bid package scan: preset fallback recommended (confidence=%s, packages=%d, general_bid=%s)",
            conf_level,
            len(packages),
            general_bid_language_detected,
        )

    logger.info(
        "Bid package scan: %d window(s), %d package(s), keyword_hits=%d, confidence=%s, general_bid_lang=%s",
        len(windows),
        len(packages),
        keyword_hits,
        conf_level,
        general_bid_language_detected,
    )

    return BidPackageScanResult(
        found_clear_packages=found_clear,
        packages=packages,
        ambiguity_notes=ambiguity_notes,
        keyword_hits=keyword_hits,
        confidence_level=conf_level,
        confidence_notes=conf_notes,
        recommend_preset_fallback=preset_fallback,
        general_bid_language_detected=general_bid_language_detected,
    )


def _source_strength_score(r: BidPackageScanResult) -> float:
    """Higher = more useful for driving section selection (heuristic)."""
    if r.recommend_preset_fallback:
        return -5.0 + 0.5 * len(r.packages) + 0.01 * min(r.keyword_hits, 50)
    w = {"high": 6.0, "medium": 4.0, "low": 2.0}.get(r.confidence_level, 1.0)
    nsec = len({canonicalize_section_number(s) for p in r.packages for s in p.section_numbers})
    return w + 0.35 * min(nsec, 12) + 0.04 * min(r.keyword_hits, 40)


def _confidence_scalar(r: BidPackageScanResult) -> float:
    if r.recommend_preset_fallback:
        return min(
            0.48,
            {"high": 0.52, "medium": 0.42, "low": 0.32}.get(r.confidence_level, 0.28),
        )
    base = {"high": 0.9, "medium": 0.75, "low": 0.55}.get(r.confidence_level, 0.45)
    nsec = len({canonicalize_section_number(s) for p in r.packages for s in p.section_numbers})
    return min(0.97, base + 0.02 * min(nsec, 6))


def _tag_source(r: BidPackageScanResult, label: str) -> BidPackageScanResult:
    conf = _confidence_scalar(r)
    return r.model_copy(update={"primary_source": label, "source_confidence_score": round(conf, 3)})


def detect_bid_packages_from_classified_sources(
    bid_doc_paths: list[Path],
    spec_pdf: Path,
    keywords: list[str],
    *,
    spec_sample_pages: int = 420,
    bid_file_sample_pages: int = 55,
    full_spec_text_provider: Callable[[], str] | None = None,
) -> BidPackageScanResult:
    """
    Prefer standalone ``bid_package_doc`` PDFs (first pages), then an early slice of the spec book,
    then optionally a full spec text provider (expensive).
    """
    from core.extractor import build_marked_pages, extract_bid_sample_text

    candidates: list[tuple[BidPackageScanResult, str, float]] = []

    sorted_bid = sorted(
        [p.resolve() for p in bid_doc_paths if p.exists()],
        key=lambda p: (p.stat().st_size if p.exists() else 0),
    )
    for path in sorted_bid:
        try:
            blob = extract_bid_sample_text(path, max_pages=bid_file_sample_pages)
        except Exception:
            logger.exception("Failed to read bid candidate %s", path)
            continue
        tagged = f"\n--- SOURCE FILE: {path.name} ---\n{blob}"
        r = detect_bid_packages(tagged, keywords)
        sc = _source_strength_score(r)
        candidates.append((_tag_source(r, path.name), path.name, sc))
        if not r.recommend_preset_fallback and r.found_clear_packages and r.confidence_level == "high":
            logger.info(
                "Found separate bid package document: %s (confidence %.2f)",
                path.name,
                _confidence_scalar(r),
            )
            return _tag_source(r, path.name)

    try:
        doc_marked, doc_n = build_marked_pages(spec_pdf, 0, max(0, min(spec_sample_pages, 10_000) - 1))
    except Exception:
        logger.exception("Spec sample extraction failed for %s", spec_pdf)
        doc_marked, doc_n = "", 0

    if doc_marked.strip():
        r_spec = detect_bid_packages(doc_marked, keywords)
        candidates.append((_tag_source(r_spec, "spec_book_sample"), "spec_book_sample", _source_strength_score(r_spec)))

    if not candidates:
        return detect_bid_packages("", keywords)

    best_r, best_label, best_sc = max(candidates, key=lambda x: x[2])
    separate = [x for x in candidates if x[1] != "spec_book_sample" and x[1] in {p.name for p in sorted_bid}]
    if separate:
        sep_r, sep_label, sep_sc = max(separate, key=lambda x: x[2])
        if sep_sc >= max(4.5, best_sc - 0.25) and not sep_r.recommend_preset_fallback:
            logger.info(
                "Found separate bid package document: %s (confidence %.2f)",
                sep_label,
                sep_r.source_confidence_score or _confidence_scalar(sep_r),
            )
            return sep_r

    if best_sc < 3.5 and full_spec_text_provider is not None:
        try:
            full_t = full_spec_text_provider()
        except Exception:
            logger.exception("Full spec text provider failed")
        else:
            r_full = detect_bid_packages(full_t, keywords)
            if _source_strength_score(r_full) > best_sc:
                logger.info(
                    "Bid package scan falling back to full spec book text (confidence %.2f)",
                    _confidence_scalar(r_full),
                )
                return _tag_source(r_full, "spec_book_full")

    if best_label != "spec_book_sample" and best_label in {p.name for p in sorted_bid}:
        logger.info(
            "Found separate bid package document: %s (confidence %.2f)",
            best_label,
            best_r.source_confidence_score or _confidence_scalar(best_r),
        )
    else:
        logger.info(
            "Bid package scan using spec book sample (first %d pages, confidence %.2f)",
            min(spec_sample_pages, doc_n or spec_sample_pages),
            best_r.source_confidence_score or _confidence_scalar(best_r),
        )
    return best_r


def sections_from_packages(packages: list[DetectedBidPackage]) -> list[str]:
    """Flatten section numbers from detected packages, preserving order (canonical form)."""
    out: list[str] = []
    seen: set[str] = set()
    for p in packages:
        for s in p.section_numbers:
            c = canonicalize_section_number(s)
            if c not in seen:
                seen.add(c)
                out.append(c)
    return out
