"""
Company-specific defaults: preset spec sections, bid-package keywords, and task toggles.

**Live lists** are read from JSON under ``config/`` (see ``config.config_manager``).
Use the Streamlit **Configuration** tab or edit those files directly.

``PRESET_SPEC_SECTIONS`` mirrors the built-in default template (same as fresh JSON);
``get_preset_sections()`` loads from ``preset_spec_sections.json``.

Task flags: edit config/task_settings.json (human-editable). Missing keys fall back to defaults.

Vision / OCR / LLM: bid-package tables are often rasterized — detection may miss rows until
you add OCR or an LLM/vision pass over table images (see core/bid_package_detector.py).
"""

from __future__ import annotations

import json
from pathlib import Path

from pydantic import BaseModel, Field

from .config_manager import (
    default_bid_package_keywords,
    default_preset_spec_sections,
    load_bid_package_phrases,
    load_preset_spec_sections,
)


class PresetSpecSection(BaseModel):
    """Normalized preset row (built from PRESET_SPEC_SECTIONS dicts)."""

    section_number: str = Field(..., description="CSI-style section, e.g. '03 30 00'")
    title: str = Field(..., description="Short trade / scope title")
    notes: str = Field(default="", description="Optional internal notes")


# Built-in template (matches ``config/preset_spec_sections.json`` on first install).
# Runtime fallback list comes from ``get_preset_sections()`` → JSON on disk.
PRESET_SPEC_SECTIONS: list[dict[str, str]] = default_preset_spec_sections()


def _bid_phrases_factory() -> list[str]:
    try:
        return load_bid_package_phrases()
    except OSError:
        return default_bid_package_keywords()


class BidPackageKeywords(BaseModel):
    """
    Phrases suggesting explicit bid / trade package tables (Division 00, ITB, etc.).

    Default phrases load from ``config/bid_package_keywords.json``.

    Future: pair with OCR on scanned pages or LLM structured extraction for irregular layouts.
    """

    phrases: list[str] = Field(default_factory=_bid_phrases_factory)


class TaskPipelineSettings(BaseModel):
    """
    Per-section task toggles. Field names match config/task_settings.json keys.
    """

    extract_text_and_tables: bool = Field(default=True)
    identify_drawing_refs: bool = Field(default=True)
    flag_quantities: bool = Field(default=True)
    flag_ambiguities: bool = Field(default=True)
    extract_submittals_qa: bool = Field(default=True)
    check_alternates_allowances: bool = Field(default=True)
    check_bonding_schedule: bool = Field(default=True)
    identify_cost_drivers: bool = Field(default=True)
    generate_summary: bool = Field(default=True)
    unit_price_placeholders: bool = Field(default=True)
    evaluate_go_no_go: bool = Field(default=True, description="Heuristic red-flag scan for estimators")


class SpecBookFilenameHints(BaseModel):
    """Substrings (lowercase) that suggest the main specification PDF."""

    hints: list[str] = Field(
        default_factory=lambda: [
            "spec",
            "specs",
            "specification",
            "project manual",
            "projectmanual",
            "div 00",
            "division 00",
            "0000 00",
            "technical specs",
        ]
    )


class DrawingFilenameHints(BaseModel):
    """Substrings suggesting drawing sets (not authoritative — used with size/heuristics)."""

    hints: list[str] = Field(
        default_factory=lambda: [
            "drawing",
            "drawings",
            "dwg",
            "plans",
            "arch",
            "struct",
            "mep",
            "civil",
            "sheet",
        ]
    )


class AddendaFilenameHints(BaseModel):
    """Substrings suggesting addenda or bulletins."""

    hints: list[str] = Field(
        default_factory=lambda: [
            "addendum",
            "addenda",
            "bulletin",
            "asi",
            "pco",
            "sk",
        ]
    )


_DEFAULT_TASK_SETTINGS_PATH = Path(__file__).resolve().parent / "task_settings.json"


def get_default_keywords() -> BidPackageKeywords:
    """Bid keyword model with phrases read from ``bid_package_keywords.json``."""
    return BidPackageKeywords()


def get_default_task_settings() -> TaskPipelineSettings:
    """In-memory defaults (all tasks on). Prefer load_task_settings() for file-driven config."""
    return TaskPipelineSettings()


def load_task_settings(path: Path | None = None) -> TaskPipelineSettings:
    """
    Load TaskPipelineSettings from JSON if the file exists; otherwise return defaults.

    Unknown keys in JSON are ignored. Missing keys use model defaults.
    """
    p = path or _DEFAULT_TASK_SETTINGS_PATH
    base = get_default_task_settings().model_dump()
    if not p.exists():
        return TaskPipelineSettings(**base)
    try:
        raw = json.loads(p.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return TaskPipelineSettings(**base)
    if not isinstance(raw, dict):
        return TaskPipelineSettings(**base)
    allowed = set(TaskPipelineSettings.model_fields.keys())
    for k, v in raw.items():
        if k in allowed and isinstance(v, bool):
            base[k] = v
    return TaskPipelineSettings(**base)


def get_preset_sections() -> list[PresetSpecSection]:
    out: list[PresetSpecSection] = []
    try:
        rows = load_preset_spec_sections()
    except OSError:
        rows = default_preset_spec_sections()
    for row in rows:
        num = row.get("number", "").strip()
        title = row.get("title", "").strip()
        if not num or not title:
            continue
        out.append(PresetSpecSection(section_number=num, title=title, notes=""))
    return out
