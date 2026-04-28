"""
Convert BuildingConnected JSON export to CSV for Excel.

Usage:
  python bc_json_to_csv.py --input bc_projects_20260419_161452.json
  python bc_json_to_csv.py --input bc_projects_20260419_161452.json --output bc_projects.csv
"""

import argparse
import csv
import json
import os
import sys
from datetime import datetime


def stringify(value):
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return value


def main():
    parser = argparse.ArgumentParser(description="Convert BC JSON export to CSV")
    parser.add_argument("--input", "-i", required=True, help="Path to BC JSON file")
    parser.add_argument("--output", "-o", default="", help="Path to output CSV file")
    args = parser.parse_args()

    input_path = args.input
    if not os.path.exists(input_path):
        print(f"❌ Input file not found: {input_path}")
        sys.exit(1)

    output_path = args.output or f"{os.path.splitext(input_path)[0]}.csv"

    print(f"📥 Reading JSON: {input_path}")
    with open(input_path, "r", encoding="utf-8") as f:
        payload = json.load(f)

    opportunities = payload.get("opportunities", [])
    if not isinstance(opportunities, list):
        print("❌ Invalid JSON format: expected 'opportunities' to be a list")
        sys.exit(1)

    if not opportunities:
        print("⚠️ No opportunities found in JSON")
        with open(output_path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f)
            writer.writerow(["No data"])
        print(f"💾 Wrote empty CSV: {output_path}")
        return

    # Collect top-level headers from all records
    headers = set()
    for row in opportunities:
        if isinstance(row, dict):
            headers.update(row.keys())

    # Stable ordering: common keys first, then alphabetical remainder
    preferred = [
        "id", "name", "number", "client", "tradeName", "submissionState", "outcome",
        "dueAt", "updatedAt", "createdAt", "isArchived", "value", "finalValue",
    ]
    ordered_headers = [h for h in preferred if h in headers] + sorted(h for h in headers if h not in preferred)

    print(f"🧾 Writing CSV with {len(ordered_headers)} columns and {len(opportunities)} rows...")
    with open(output_path, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=ordered_headers, extrasaction="ignore")
        writer.writeheader()
        for row in opportunities:
            if not isinstance(row, dict):
                continue
            cleaned = {k: stringify(row.get(k)) for k in ordered_headers}
            writer.writerow(cleaned)

    size_mb = os.path.getsize(output_path) / (1024 * 1024)
    print(f"✅ Done. CSV saved: {output_path} ({size_mb:.1f} MB)")


if __name__ == "__main__":
    main()
