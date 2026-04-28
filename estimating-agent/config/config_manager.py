"""
Load/save modular JSON configuration under config/.

Single source of truth for preset spec sections, bid-package keywords, and
section-processor heuristics (editable from Streamlit or by hand).
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

CONFIG_DIR = Path(__file__).resolve().parent

PRESET_SPEC_SECTIONS_PATH = CONFIG_DIR / "preset_spec_sections.json"
BID_PACKAGE_KEYWORDS_PATH = CONFIG_DIR / "bid_package_keywords.json"
GO_NO_GO_RED_FLAGS_PATH = CONFIG_DIR / "go_no_go_red_flags.json"
SUBMITTAL_KEYWORDS_PATH = CONFIG_DIR / "submittal_keywords.json"
QUANTITY_FLAG_WORDS_PATH = CONFIG_DIR / "quantity_flag_words.json"
EXCLUDED_BID_DIVISIONS_PATH = CONFIG_DIR / "excluded_bid_divisions.json"

_CSI_COMPACT_RE = re.compile(r"^(\d{2})(\d{2})(\d{2})$")
_CSI_SPACED_RE = re.compile(r"^(\d{2})\s+(\d{2})\s+(\d{2})$")


def default_preset_spec_sections() -> list[dict[str, str]]:
    return [
        {"number": "06 40 00", "title": "Architectural Woodwork"},
        {"number": "06 41 00", "title": "Architectural Wood Casework"},
        {"number": "06 42 00", "title": "Wood Veneer Paneling"},
        {"number": "08 11 00", "title": "Steel Doors and Frames"},
        {"number": "08 14 00", "title": "Wood Doors"},
        {"number": "08 34 00", "title": "Specialty Doors and Frames"},
        {"number": "08 71 00", "title": "Door Hardware"},
        {"number": "10 11 00", "title": "Visual Display Surfaces"},
        {"number": "10 14 00", "title": "Signage"},
        {"number": "10 21 00", "title": "Compartments and Cubicles"},
        {"number": "10 26 00", "title": "Wall and Door Protection"},
        {"number": "10 28 00", "title": "Toilet, Bath, and Laundry Accessories"},
        {"number": "10 44 00", "title": "Fire Protection Specialties"},
        {"number": "10 51 00", "title": "Lockers"},
        {"number": "12 50 00", "title": "Furniture"},
        {"number": "12 51 00", "title": "Office Furniture"},
        {"number": "12 52 00", "title": "Seating"},
        {"number": "12 56 00", "title": "Institutional Furniture"},
    ]


def default_bid_package_keywords() -> list[str]:
    return [
        "bid package",
        "bid packages",
        "scope of work",
        "scope of work assignment",
        "trade package",
        "trade packages",
        "bid form",
        "package summary",
        "bid group",
        "bid groups",
        "scope-specific bid packages",
        "bid packages summary",
        "invitation to bid",
        "package a",
        "package a –",
        "package a-",
        "package b",
        "package c",
        "trade scope",
        "scope assignment",
        "work assignment",
        "bid item",
        "bid schedule",
        "separate package",
        "multiple contracts",
    ]


def default_go_no_go_red_flags() -> list[dict[str, Any]]:
    return [
        {"phrase": "prevailing wage", "severity": "high"},
        {"phrase": "Davis-Bacon", "severity": "high"},
        {"phrase": "DBRA", "severity": "high"},
        {"phrase": "project labor agreement", "severity": "high"},
        {"phrase": "PLA", "severity": "medium"},
        {"phrase": "union labor", "severity": "medium"},
        {"phrase": "night work", "severity": "medium"},
        {"phrase": "weekend work", "severity": "medium"},
        {"phrase": "asbestos abatement", "severity": "high"},
        {"phrase": "lead abatement", "severity": "high"},
        {"phrase": "hazardous materials abatement", "severity": "high"},
        {"phrase": "NIC certified", "severity": "medium"},
        {"phrase": "factory certified installer", "severity": "medium"},
        {"phrase": "manufacturer trained", "severity": "medium"},
    ]


def default_submittal_keywords() -> list[str]:
    return [
        "submittal",
        "shop drawing",
        "product data",
        "quality assurance",
        "QA/QC",
        "special inspector",
        "ASTM",
        "testing laboratory",
        "LEED",
        "mock-up",
        "mockup",
    ]


def default_quantity_flag_words() -> list[str]:
    """Extra unit tokens merged into the quantity scanner (beyond built-in SF, LF, EA, …)."""
    return ["M2", "SQM", "LM", "SM"]


def default_excluded_bid_divisions() -> list[str]:
    """CSI division codes (first two digits) never included in sections-to-bid from packages or presets."""
    return ["20"]


_DIV_CODE_RE = re.compile(r"^\d{2}$")


def validate_excluded_bid_divisions(items: list[Any]) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    out: list[str] = []
    seen: set[str] = set()
    for i, item in enumerate(items):
        s = str(item).strip() if item is not None else ""
        if not s:
            continue
        digits = re.sub(r"\D", "", s)
        if len(digits) >= 2:
            s = digits[:2]
        if not _DIV_CODE_RE.match(s):
            errors.append(f"Excluded division {i + 1}: must be a two-digit code (00–99), got {item!r}")
            continue
        if s in seen:
            errors.append(f"Duplicate excluded division: {s}")
            continue
        seen.add(s)
        out.append(s)
    return out, errors


def normalize_csi_number(raw: str) -> str | None:
    s = (raw or "").strip()
    if not s:
        return None
    compact = re.sub(r"\D", "", s)
    if len(compact) == 6 and compact.isdigit():
        return f"{compact[:2]} {compact[2:4]} {compact[4:6]}"
    m = _CSI_SPACED_RE.match(re.sub(r"\s+", "  ", s.strip()))
    if m:
        return f"{m.group(1)} {m.group(2)} {m.group(3)}"
    m2 = _CSI_COMPACT_RE.match(compact)
    if m2:
        return f"{m2.group(1)} {m2.group(2)} {m2.group(3)}"
    return None


def validate_csi_number(raw: str) -> tuple[str | None, str | None]:
    """Returns (normalized, error_message)."""
    n = normalize_csi_number(raw)
    if n is None:
        return None, f"Invalid CSI section number: {raw!r} (expect e.g. 06 40 00)"
    return n, None


def _dedupe_strings_ci(phrases: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for p in phrases:
        t = (p or "").strip()
        if not t:
            continue
        k = t.lower()
        if k in seen:
            continue
        seen.add(k)
        out.append(t)
    return out


def validate_preset_spec_sections(rows: list[dict[str, Any]]) -> tuple[list[dict[str, str]], list[str]]:
    errors: list[str] = []
    out: list[dict[str, str]] = []
    seen_nums: set[str] = set()
    for i, row in enumerate(rows):
        if not isinstance(row, dict):
            errors.append(f"Row {i + 1}: expected object, got {type(row).__name__}")
            continue
        num_raw = str(row.get("number", "")).strip()
        title = str(row.get("title", "")).strip()
        n, err = validate_csi_number(num_raw)
        if err:
            errors.append(f"Row {i + 1}: {err}")
            continue
        if not title:
            errors.append(f"Row {i + 1}: title is required for section {n}")
            continue
        assert n is not None
        if n in seen_nums:
            errors.append(f"Duplicate section number: {n}")
            continue
        seen_nums.add(n)
        out.append({"number": n, "title": title})
    return out, errors


def validate_bid_keywords(phrases: list[Any]) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    out: list[str] = []
    for i, p in enumerate(phrases):
        if not isinstance(p, str):
            errors.append(f"Keyword {i + 1}: must be a string")
            continue
        t = p.strip()
        if not t:
            continue
        out.append(t)
    out = _dedupe_strings_ci(out)
    if not out:
        errors.append("At least one bid-package keyword is required.")
    return out, errors


def validate_simple_phrases(phrases: list[Any], *, label: str) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    out: list[str] = []
    for i, p in enumerate(phrases):
        if not isinstance(p, str):
            errors.append(f"{label} {i + 1}: must be a string")
            continue
        t = p.strip()
        if t:
            out.append(t)
    return _dedupe_strings_ci(out), errors


def validate_go_no_go_flags(items: list[Any]) -> tuple[list[dict[str, str]], list[str]]:
    errors: list[str] = []
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for i, item in enumerate(items):
        if isinstance(item, str):
            phrase = item.strip()
            sev = "medium"
        elif isinstance(item, dict):
            phrase = str(item.get("phrase", "")).strip()
            sev = str(item.get("severity", "medium")).strip().lower()
        else:
            errors.append(f"Go/no-go row {i + 1}: expected string or object")
            continue
        if not phrase:
            continue
        if sev not in ("high", "medium"):
            errors.append(f"Go/no-go row {i + 1}: severity must be high or medium (got {sev!r})")
            continue
        k = phrase.lower()
        if k in seen:
            errors.append(f"Duplicate go/no-go phrase: {phrase}")
            continue
        seen.add(k)
        out.append({"phrase": phrase, "severity": sev})
    return out, errors


def _read_json_list(path: Path) -> list[Any] | None:
    if not path.exists():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None
    return raw if isinstance(raw, list) else None


def _write_json(path: Path, data: Any) -> None:
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def ensure_config_files() -> None:
    """Create JSON files with defaults if missing."""
    if not PRESET_SPEC_SECTIONS_PATH.exists():
        _write_json(PRESET_SPEC_SECTIONS_PATH, default_preset_spec_sections())
    if not BID_PACKAGE_KEYWORDS_PATH.exists():
        _write_json(BID_PACKAGE_KEYWORDS_PATH, default_bid_package_keywords())
    if not GO_NO_GO_RED_FLAGS_PATH.exists():
        _write_json(GO_NO_GO_RED_FLAGS_PATH, default_go_no_go_red_flags())
    if not SUBMITTAL_KEYWORDS_PATH.exists():
        _write_json(SUBMITTAL_KEYWORDS_PATH, default_submittal_keywords())
    if not QUANTITY_FLAG_WORDS_PATH.exists():
        _write_json(QUANTITY_FLAG_WORDS_PATH, default_quantity_flag_words())
    if not EXCLUDED_BID_DIVISIONS_PATH.exists():
        _write_json(EXCLUDED_BID_DIVISIONS_PATH, default_excluded_bid_divisions())


def load_preset_spec_sections() -> list[dict[str, str]]:
    ensure_config_files()
    raw = _read_json_list(PRESET_SPEC_SECTIONS_PATH)
    if raw is None:
        return list(default_preset_spec_sections())
    rows, errs = validate_preset_spec_sections(raw)
    if errs or not rows:
        return list(default_preset_spec_sections())
    return rows


def load_bid_package_phrases() -> list[str]:
    ensure_config_files()
    raw = _read_json_list(BID_PACKAGE_KEYWORDS_PATH)
    if raw is None:
        return list(default_bid_package_keywords())
    phrases, errs = validate_bid_keywords(raw)
    if errs or not phrases:
        return list(default_bid_package_keywords())
    return phrases


def load_go_no_go_red_flags() -> list[dict[str, str]]:
    ensure_config_files()
    raw = _read_json_list(GO_NO_GO_RED_FLAGS_PATH)
    if raw is None:
        return [dict(x) for x in default_go_no_go_red_flags()]
    items, errs = validate_go_no_go_flags(raw)
    if errs or not items:
        return [dict(x) for x in default_go_no_go_red_flags()]
    return items


def load_submittal_keywords() -> list[str]:
    ensure_config_files()
    raw = _read_json_list(SUBMITTAL_KEYWORDS_PATH)
    if raw is None:
        return list(default_submittal_keywords())
    phrases, errs = validate_simple_phrases(raw, label="Submittal keyword")
    if errs:
        return list(default_submittal_keywords())
    return phrases


def load_quantity_flag_words() -> list[str]:
    ensure_config_files()
    raw = _read_json_list(QUANTITY_FLAG_WORDS_PATH)
    if raw is None:
        return list(default_quantity_flag_words())
    phrases, errs = validate_simple_phrases(raw, label="Quantity flag")
    if errs:
        return list(default_quantity_flag_words())
    return phrases


def load_excluded_bid_divisions() -> frozenset[str]:
    """Divisions (e.g. ``20``) dropped when building sections to bid."""
    ensure_config_files()
    raw = _read_json_list(EXCLUDED_BID_DIVISIONS_PATH)
    if raw is None:
        return frozenset(default_excluded_bid_divisions())
    codes, errs = validate_excluded_bid_divisions(raw)
    if errs:
        return frozenset(default_excluded_bid_divisions())
    return frozenset(codes)


@dataclass(frozen=True)
class SectionHeuristicsRuntime:
    submittal_phrases: tuple[str, ...]
    quantity_units: tuple[str, ...]
    go_no_go_flags: tuple[tuple[str, str], ...]  # phrase, severity


def get_section_heuristics() -> SectionHeuristicsRuntime:
    gng = load_go_no_go_red_flags()
    return SectionHeuristicsRuntime(
        submittal_phrases=tuple(load_submittal_keywords()),
        quantity_units=tuple(load_quantity_flag_words()),
        go_no_go_flags=tuple((x["phrase"], x["severity"]) for x in gng),
    )


def get_config_summary() -> dict[str, int]:
    ensure_config_files()
    return {
        "preset_spec_sections": len(load_preset_spec_sections()),
        "bid_package_keywords": len(load_bid_package_phrases()),
        "go_no_go_red_flags": len(load_go_no_go_red_flags()),
        "submittal_keywords": len(load_submittal_keywords()),
        "quantity_flag_words": len(load_quantity_flag_words()),
        "excluded_bid_divisions": len(load_excluded_bid_divisions()),
    }


def save_preset_spec_sections(rows: list[dict[str, str]]) -> list[str]:
    _, errors = validate_preset_spec_sections(rows)
    if errors:
        return errors
    valid, _ = validate_preset_spec_sections(rows)
    _write_json(PRESET_SPEC_SECTIONS_PATH, valid)
    return []


def save_bid_package_keywords(phrases: list[str]) -> list[str]:
    _, errors = validate_bid_keywords(phrases)
    if errors:
        return errors
    valid, _ = validate_bid_keywords(phrases)
    _write_json(BID_PACKAGE_KEYWORDS_PATH, valid)
    return []


def save_go_no_go_red_flags(items: list[dict[str, str]]) -> list[str]:
    _, errors = validate_go_no_go_flags(items)
    if errors:
        return errors
    valid, _ = validate_go_no_go_flags(items)
    _write_json(GO_NO_GO_RED_FLAGS_PATH, valid)
    return []


def save_submittal_keywords(phrases: list[str]) -> list[str]:
    errs = validate_simple_phrases(phrases, label="Submittal keyword")[1]
    if errs:
        return errs
    valid, _ = validate_simple_phrases(phrases, label="Submittal keyword")
    _write_json(SUBMITTAL_KEYWORDS_PATH, valid)
    return []


def save_quantity_flag_words(phrases: list[str]) -> list[str]:
    errs = validate_simple_phrases(phrases, label="Quantity flag")[1]
    if errs:
        return errs
    valid, _ = validate_simple_phrases(phrases, label="Quantity flag")
    _write_json(QUANTITY_FLAG_WORDS_PATH, valid)
    return []


def save_excluded_bid_divisions(codes: list[str]) -> list[str]:
    codes2, errs = validate_excluded_bid_divisions(codes)
    if errs:
        return errs
    _write_json(EXCLUDED_BID_DIVISIONS_PATH, codes2)
    return []


def save_all_from_ui(
    *,
    preset_rows: list[dict[str, Any]],
    bid_keywords: list[str],
    go_no_go: list[dict[str, Any]],
    submittal: list[str],
    quantity: list[str],
    excluded_divisions: list[str],
) -> list[str]:
    """Validate and save every config file; returns combined error strings (empty if ok)."""
    all_errs: list[str] = []

    pr, e1 = validate_preset_spec_sections(preset_rows)
    if e1:
        all_errs.extend([f"Preset sections: {e}" for e in e1])
    bk, e2 = validate_bid_keywords(bid_keywords)
    if e2:
        all_errs.extend([f"Bid keywords: {e}" for e in e2])
    gg, e3 = validate_go_no_go_flags(go_no_go)
    if e3:
        all_errs.extend([f"Go/no-go: {e}" for e in e3])
    sub, e4 = validate_simple_phrases(submittal, label="Submittal keyword")
    if e4:
        all_errs.extend([f"Submittals: {e}" for e in e4])
    qty, e5 = validate_simple_phrases(quantity, label="Quantity flag")
    if e5:
        all_errs.extend([f"Quantity flags: {e}" for e in e5])
    excl, e6 = validate_excluded_bid_divisions(excluded_divisions)
    if e6:
        all_errs.extend([f"Excluded divisions: {e}" for e in e6])

    if all_errs:
        return all_errs

    _write_json(PRESET_SPEC_SECTIONS_PATH, pr)
    _write_json(BID_PACKAGE_KEYWORDS_PATH, bk)
    _write_json(GO_NO_GO_RED_FLAGS_PATH, gg)
    _write_json(SUBMITTAL_KEYWORDS_PATH, sub)
    _write_json(QUANTITY_FLAG_WORDS_PATH, qty)
    _write_json(EXCLUDED_BID_DIVISIONS_PATH, excl)
    return []


def reset_all_to_defaults() -> None:
    """Overwrite all modular JSON files with built-in defaults."""
    _write_json(PRESET_SPEC_SECTIONS_PATH, default_preset_spec_sections())
    _write_json(BID_PACKAGE_KEYWORDS_PATH, default_bid_package_keywords())
    _write_json(GO_NO_GO_RED_FLAGS_PATH, default_go_no_go_red_flags())
    _write_json(SUBMITTAL_KEYWORDS_PATH, default_submittal_keywords())
    _write_json(QUANTITY_FLAG_WORDS_PATH, default_quantity_flag_words())
    _write_json(EXCLUDED_BID_DIVISIONS_PATH, default_excluded_bid_divisions())
