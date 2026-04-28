"""
Shared helpers: logging, CSI section parsing, safe paths.
"""

from __future__ import annotations

import logging
import re
import sys
from pathlib import Path

# File handler from last ``attach_processing_log_file`` (CLI run); replaced on each attach.
_processing_file_handler: logging.Handler | None = None


def log_formatter() -> logging.Formatter:
    """Shared format: timestamp, level, logger name, message."""
    return logging.Formatter(
        "%(asctime)s %(levelname)s [%(name)s] %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )


def setup_logging(level: int = logging.INFO) -> None:
    """Configure root logger with a console handler (Streamlit / early CLI bootstrap)."""
    root = logging.getLogger()
    if root.handlers:
        root.setLevel(level)
        for h in root.handlers:
            if isinstance(h, logging.StreamHandler) and not isinstance(h, logging.FileHandler):
                h.setLevel(level)
        return
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(log_formatter())
    handler.setLevel(level)
    root.addHandler(handler)
    root.setLevel(level)


def attach_processing_log_file(path: Path, level: int = logging.INFO) -> Path:
    """
    Append a UTF-8 file handler for ``processing.log`` (or any path) to the root logger.

    Removes any previous Estimating Agent run file handler so re-runs in the same process
    do not duplicate files. Console logging is unchanged; call ``setup_logging`` first.
    """
    global _processing_file_handler
    root = logging.getLogger()
    path = path.resolve()
    path.parent.mkdir(parents=True, exist_ok=True)

    if _processing_file_handler is not None:
        root.removeHandler(_processing_file_handler)
        _processing_file_handler.close()
        _processing_file_handler = None

    fh = logging.FileHandler(path, encoding="utf-8", mode="w")
    fh.setFormatter(log_formatter())
    fh.setLevel(level)
    root.addHandler(fh)
    _processing_file_handler = fh

    log = logging.getLogger(__name__)
    log.info("Processing log file: %s (level=%s)", path, logging.getLevelName(level))
    return path


# CSI MasterFormat-style: 03 30 00, 03-30-00, 033000, optional 4th pair for some refs
_SECTION_PATTERN = re.compile(
    r"\b(\d{2})\s*[-–—]?\s*(\d{2})\s*[-–—]?\s*(\d{2})(?:\s*[-–—]?\s*(\d{2}))?\b"
)


def normalize_section_number(match_groups: tuple[str, ...]) -> str:
    """Format as 'XX XX XX' (drop optional 4th group for preset consistency)."""
    a, b, c = match_groups[0], match_groups[1], match_groups[2]
    return f"{a} {b} {c}"


def find_section_numbers_in_text(text: str) -> list[str]:
    """Return unique section numbers in canonical form, in order of first appearance."""
    seen: set[str] = set()
    out: list[str] = []
    for m in _SECTION_PATTERN.finditer(text):
        g = m.groups()
        key = normalize_section_number((g[0], g[1], g[2]))
        if key not in seen:
            seen.add(key)
            out.append(key)
    return out


def canonicalize_section_number(section: str) -> str:
    """Normalize user or spec text to 'XX XX XX' (first three CSI groups)."""
    m = _SECTION_PATTERN.search(section)
    if m:
        g = m.groups()
        return normalize_section_number((g[0], g[1], g[2]))
    parts = section.replace("–", "-").split()
    digits = "".join(ch for ch in section if ch.isdigit())
    if len(digits) >= 6:
        return f"{digits[0:2]} {digits[2:4]} {digits[4:6]}"
    return " ".join(parts)


def csi_section_division(section_number: str) -> str | None:
    """First CSI division number (``'20'`` from ``'20 26 20'``), or ``None`` if not parseable."""
    c = canonicalize_section_number(section_number)
    parts = c.split()
    if not parts:
        return None
    head = parts[0]
    return head if len(head) == 2 and head.isdigit() else None


# Title on same line as section: "03 30 00 – Cast-in-Place Concrete", SECTION 033000, etc.
_TITLE_AFTER_SECTION = re.compile(
    r"(?:^|\s)(\d{2}\s*[-–—]?\s*\d{2}\s*[-–—]?\s*\d{2})\s*[-–—:\.]\s*(.{1,180}?)(?:\s*$|\s{2,})",
    re.MULTILINE,
)


def guess_section_title_line(full_text: str, section_number: str) -> str:
    """
    Best-effort title from a line containing the CSI section (handles en-dash, SECTION03 30 00).
    """
    compact = section_number.replace(" ", "")
    for line in full_text.splitlines():
        if len(line) > 300:
            continue
        line_norm = line.replace("\u00a0", " ")
        if section_number not in line_norm and compact not in line_norm.replace(" ", ""):
            continue
        # Explicit "03 30 00 – Title"
        m = _TITLE_AFTER_SECTION.search(line_norm)
        if m:
            cand = m.group(1).replace(" ", "")
            if cand.replace("-", "").replace("–", "") == compact.replace("-", ""):
                return m.group(2).strip(" \t-–—:")[:180]
        tail = line_norm.split(section_number, 1)[-1].strip(" \t-–—:.]")
        if tail and len(tail) > 2:
            return tail[:180]
    return ""


def sanitize_filename(name: str, max_len: int = 120) -> str:
    """Make a string safe for output filenames."""
    cleaned = re.sub(r'[<>:"/\\|?*]', "_", name)
    cleaned = cleaned.strip() or "output"
    return cleaned[:max_len]


def ensure_dir(path: Path) -> Path:
    path.mkdir(parents=True, exist_ok=True)
    return path


def open_path(path: Path) -> None:
    """Open a file or folder with the OS default handler (manual testing helper)."""
    import os
    import subprocess
    import sys

    path = path.resolve()
    if not path.exists():
        return
    if sys.platform == "win32":
        os.startfile(path)  # type: ignore[attr-defined]
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(path)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        subprocess.Popen(["xdg-open", str(path)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
