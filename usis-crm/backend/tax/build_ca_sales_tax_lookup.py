"""Build cleaned CSV + JSON lookup from official CDTFA raw CSV.

Input format requirements (from CDTFA file):
- The first 2 lines are non-tabular header text.
- The real table starts at the line with:
  Location,Rate,County,Type,Notes

Output:
- data/ca_sales_tax_rates_2026-04-01_clean.csv
- data/ca_sales_tax_rates_2026-04-01.json
"""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Dict, List, Tuple

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
RAW_CSV = DATA_DIR / "cdtfa_sales_use_tax_rates_raw.csv"
CLEAN_CSV = DATA_DIR / "ca_sales_tax_rates_2026-04-01_clean.csv"
OUT_JSON = DATA_DIR / "ca_sales_tax_rates_2026-04-01.json"

EXPECTED_COLUMNS = ["Location", "Rate", "County", "Type", "Notes"]


def normalize_key(value: str) -> str:
    return " ".join((value or "").strip().lower().split())


def parse_rate(raw: str) -> float:
    raw = (raw or "").strip()
    if not raw:
        raise ValueError("Missing tax rate.")

    rate = float(raw)
    # Handle accidental percent format, e.g. 8.75 instead of 0.0875
    if rate > 1:
        rate = rate / 100.0

    # Basic sanity
    if rate < 0 or rate > 0.25:
        raise ValueError(f"Suspicious tax rate '{raw}' parsed as {rate}.")

    return round(rate, 6)


def find_header_index(lines: List[str]) -> int:
    for idx, line in enumerate(lines):
        if normalize_key(line).startswith("location,rate,county,type,notes"):
            return idx
    raise ValueError("Could not find real CSV header row: Location,Rate,County,Type,Notes")


def load_and_clean_rows(raw_csv_path: Path) -> List[Dict[str, str]]:
    text = raw_csv_path.read_text(encoding="utf-8-sig")
    lines = [ln for ln in text.splitlines() if ln.strip()]
    header_idx = find_header_index(lines)

    cleaned_text = "\n".join(lines[header_idx:])
    reader = csv.DictReader(cleaned_text.splitlines())

    if (reader.fieldnames or [])[:5] != EXPECTED_COLUMNS:
        raise ValueError(
            f"Unexpected columns: {reader.fieldnames}. Expected at least {EXPECTED_COLUMNS}"
        )

    rows: List[Dict[str, str]] = []
    for row in reader:
        location = (row.get("Location") or "").strip()
        if not location:
            continue

        rate_raw = row.get("Rate") or ""
        try:
            parsed_rate = parse_rate(rate_raw)
        except ValueError:
            # Skip blank/footer/invalid rows from source export.
            continue

        cleaned = {
            "Location": location,
            "Rate": f"{parsed_rate:.6f}",
            "County": (row.get("County") or "").strip(),
            "Type": (row.get("Type") or "").strip(),
            "Notes": (row.get("Notes") or "").strip(),
        }
        rows.append(cleaned)

    if not rows:
        raise ValueError("No valid rows found after cleaning.")

    return rows


def add_aliases(lookup: Dict[str, float], location: str, county: str, row_type: str, rate: float) -> None:
    def add(key: str) -> None:
        norm = normalize_key(key)
        if norm:
            lookup[norm] = rate

    # Primary exact key
    add(location)

    county_clean = county.strip()
    row_type_clean = row_type.strip().lower()

    # County aliases
    if row_type_clean == "county" and county_clean:
        add(county_clean)
        add(f"{county_clean} county")

    # Unincorporated area aliases
    if normalize_key(location).startswith("unincorporated area"):
        add("Unincorporated Area")
        if county_clean:
            add(f"Unincorporated Area - {county_clean}")
            add(f"Unincorporated Area {county_clean}")
            add(f"{county_clean} Unincorporated Area")
            add(f"Unincorporated Area - {county_clean} County")


def build_lookup(rows: List[Dict[str, str]]) -> Tuple[Dict[str, Dict], Dict[str, float]]:
    locations: Dict[str, Dict] = {}
    lookup: Dict[str, float] = {}

    for row in rows:
        location = row["Location"]
        rate = float(row["Rate"])
        county = row["County"]
        row_type = row["Type"]
        notes = row["Notes"]

        locations[location] = {
            "location": location,
            "rate": rate,
            "county": county,
            "type": row_type,
            "notes": notes,
        }

        add_aliases(lookup, location=location, county=county, row_type=row_type, rate=rate)

    return locations, lookup


def write_clean_csv(rows: List[Dict[str, str]], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=EXPECTED_COLUMNS)
        writer.writeheader()
        writer.writerows(rows)


def write_json(locations: Dict[str, Dict], lookup: Dict[str, float], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "source": "California CDTFA Sales & Use Tax Rates",
        "effective_date": "2026-04-01",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "notes": (
            "Rates are city/county level from official CDTFA data. "
            "ZIP codes can span multiple rates, so city/county matching is preferred."
        ),
        "locations": locations,
        "lookup": lookup,
    }
    out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")


def main() -> None:
    if not RAW_CSV.exists():
        raise FileNotFoundError(
            f"Missing raw file: {RAW_CSV}\n"
            "Place your official CDTFA CSV there, then run this script again."
        )

    rows = load_and_clean_rows(RAW_CSV)
    locations, lookup = build_lookup(rows)

    write_clean_csv(rows, CLEAN_CSV)
    write_json(locations, lookup, OUT_JSON)

    print(f"✅ Clean CSV written: {CLEAN_CSV}")
    print(f"✅ JSON lookup written: {OUT_JSON}")
    print(f"Rows: {len(rows)} | Fast lookup keys: {len(lookup)}")


if __name__ == "__main__":
    main()
