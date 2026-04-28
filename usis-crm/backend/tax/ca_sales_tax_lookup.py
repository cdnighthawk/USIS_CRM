"""California CDTFA sales tax lookup utilities.

This module is designed for estimating/quoting workflows.

Important note:
- CDTFA rates in this dataset are city/county level.
- ZIP codes can span multiple tax jurisdictions, so city/county matching
  is the most accurate method when using this official file.
"""

from __future__ import annotations

from dataclasses import dataclass
import json
from pathlib import Path
from typing import Any, Dict, Optional

DATA_DIR = Path(__file__).resolve().parent / "data"
DEFAULT_JSON_PATH = DATA_DIR / "ca_sales_tax_rates_2026-04-01.json"


class TaxLookupError(ValueError):
    """Raised when a requested location cannot be resolved."""


@dataclass(frozen=True)
class TaxEntry:
    location: str
    rate: float
    county: str
    type: str
    notes: str


class CASalesTaxLookup:
    """Fast, reusable tax lookup backed by prebuilt JSON."""

    def __init__(self, json_path: Path | str = DEFAULT_JSON_PATH) -> None:
        self.json_path = Path(json_path)
        self._locations: Dict[str, TaxEntry] = {}
        self._lookup: Dict[str, float] = {}
        self._load()

    @staticmethod
    def _normalize_key(value: str) -> str:
        return " ".join((value or "").strip().lower().split())

    def _load(self) -> None:
        if not self.json_path.exists():
            raise FileNotFoundError(
                f"Tax lookup file not found: {self.json_path}. "
                "Run build_ca_sales_tax_lookup.py first."
            )

        payload = json.loads(self.json_path.read_text(encoding="utf-8"))

        locations = payload.get("locations") or {}
        lookup = payload.get("lookup") or {}

        parsed_locations: Dict[str, TaxEntry] = {}
        for location_name, entry in locations.items():
            parsed_locations[location_name] = TaxEntry(
                location=entry["location"],
                rate=float(entry["rate"]),
                county=entry.get("county", ""),
                type=entry.get("type", ""),
                notes=entry.get("notes", ""),
            )

        self._locations = parsed_locations
        self._lookup = {self._normalize_key(k): float(v) for k, v in lookup.items()}

    def get_rate(self, location: str, *, raise_if_missing: bool = False) -> Optional[float]:
        """Get tax rate as decimal (e.g. 0.0875 for 8.75%).

        This method performs normalized exact matching against precomputed keys,
        including aliases for county and unincorporated-area entries.
        """
        key = self._normalize_key(location)
        rate = self._lookup.get(key)

        if rate is None and raise_if_missing:
            raise TaxLookupError(
                f"No California CDTFA tax rate found for location '{location}'. "
                "Use a valid city/county name from the official file."
            )
        return rate

    def get_entry(self, location: str, *, raise_if_missing: bool = False) -> Optional[TaxEntry]:
        """Return the full tax row for an exact location match in `locations`.

        This does not use alias keys. Use `get_rate()` for robust user-input lookup.
        """
        for original_location, entry in self._locations.items():
            if self._normalize_key(original_location) == self._normalize_key(location):
                return entry

        if raise_if_missing:
            raise TaxLookupError(f"No tax entry found for '{location}'.")
        return None


# Lazy singleton for easy drop-in function use
_LOOKUP_SINGLETON: Optional[CASalesTaxLookup] = None


def _get_singleton() -> CASalesTaxLookup:
    global _LOOKUP_SINGLETON
    if _LOOKUP_SINGLETON is None:
        _LOOKUP_SINGLETON = CASalesTaxLookup()
    return _LOOKUP_SINGLETON


def get_ca_sales_tax_rate(location: str) -> Optional[float]:
    """Required helper function.

    Returns:
      - float decimal tax rate when found (e.g. 0.0875)
      - None when not found

    Raise a clear error instead:
      get_ca_sales_tax_rate_or_error(location)
    """
    return _get_singleton().get_rate(location, raise_if_missing=False)


def get_ca_sales_tax_rate_or_error(location: str) -> float:
    """Same as `get_ca_sales_tax_rate` but raises `TaxLookupError` if missing."""
    rate = _get_singleton().get_rate(location, raise_if_missing=True)
    assert rate is not None
    return rate


def get_ca_sales_tax_locations() -> list[str]:
    """Return sorted official location names available in the lookup file."""
    lookup = _get_singleton()
    return sorted(lookup._locations.keys(), key=lambda s: s.lower())


def get_ca_sales_tax_table() -> list[dict[str, Any]]:
    """Return sorted tax table rows for UI display/export."""
    lookup = _get_singleton()
    rows: list[dict[str, Any]] = []
    for location_name in sorted(lookup._locations.keys(), key=lambda s: s.lower()):
        entry = lookup._locations[location_name]
        rows.append(
            {
                "location": entry.location,
                "rate": entry.rate,
                "rate_percent": round(entry.rate * 100, 4),
                "county": entry.county,
                "type": entry.type,
                "notes": entry.notes,
            }
        )
    return rows


def apply_tax_to_quote(subtotal: float, location: str) -> Dict[str, Any]:
    """Example estimating integration.

    Given a quote subtotal and city/county location, returns tax breakdown.
    """
    rate = get_ca_sales_tax_rate_or_error(location)
    tax_amount = round(subtotal * rate, 2)
    total = round(subtotal + tax_amount, 2)
    return {
        "location": location,
        "subtotal": round(float(subtotal), 2),
        "tax_rate": rate,
        "tax_percent": round(rate * 100, 4),
        "tax_amount": tax_amount,
        "total": total,
    }


if __name__ == "__main__":
    # Tiny CLI demo
    import argparse

    parser = argparse.ArgumentParser(description="CA CDTFA sales tax lookup")
    parser.add_argument("location", help="City/county text, e.g. 'Adelanto' or 'Unincorporated Area - Alameda'")
    parser.add_argument("--subtotal", type=float, default=None, help="Optional subtotal to compute total with tax")
    args = parser.parse_args()

    if args.subtotal is None:
        print(get_ca_sales_tax_rate(args.location))
    else:
        print(apply_tax_to_quote(args.subtotal, args.location))
