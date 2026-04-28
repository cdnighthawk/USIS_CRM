"""
Import material pricing data from 'uPDATED PRICING.CSV' into the materials table.

CSV columns:  Manufacturer, Item, Category, Cost, Description, Mounting Type, Labor Per

Mapping:
  item_code                  → Manufacturer + "-" + Item  (unique key)
  manufacturer_part_number   → Item
  manufacturer               → Manufacturer
  item_name                  → Description (fallback: Item)
  description                → Description
  category                   → Category
  unit_cost                  → Cost  (numeric, already net cost)
  unit_sell_price            → Cost * 1.30  (30% default markup — adjust as needed)
  markup_percent             → 30.0
  estimated_install_time_hours → Labor Per
  mounting_type              → Mounting Type  (new column — added if missing)
  unit_of_measure            → 'EA'
  is_active                  → TRUE
"""

import csv
import os
import psycopg2
from psycopg2.extras import RealDictCursor

DB_CONFIG = dict(dbname="CRM", user="postgres", password="Cosette1!2", host="localhost", port=5432)
CSV_PATH  = r"C:\Users\Administrator\Desktop\uPDATED PRICING.CSV"
DEFAULT_MARKUP = 30.0

def parse_float(v, default=0.0):
    try:
        return float(str(v or "").replace(",", "").strip()) if v else default
    except ValueError:
        return default


def main():
    conn = psycopg2.connect(**DB_CONFIG)
    cur  = conn.cursor(cursor_factory=RealDictCursor)

    # ── Ensure mounting_type column exists ────────────────────────────────────
    cur.execute("""
        ALTER TABLE materials
        ADD COLUMN IF NOT EXISTS mounting_type VARCHAR(100)
    """)
    conn.commit()
    print("Schema ready (mounting_type column ensured)")

    # ── Read CSV ──────────────────────────────────────────────────────────────
    with open(CSV_PATH, encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        rows = list(reader)

    print(f"CSV rows to import: {len(rows)}")

    inserted = updated = skipped = 0

    for row in rows:
        manufacturer = (row.get("Manufacturer") or "").strip()
        item_code_raw = (row.get("Item") or "").strip()
        category     = (row.get("Category") or "").strip()
        cost_raw     = (row.get("Cost") or "0").strip()
        description  = (row.get("Description") or "").strip()
        mounting_type = (row.get("Mounting Type") or "").strip() or None
        labor_per    = (row.get("Labor Per") or "0").strip()

        if not item_code_raw:
            skipped += 1
            continue

        item_code = f"{manufacturer}-{item_code_raw}" if manufacturer else item_code_raw
        item_name = description or item_code_raw

        unit_cost  = parse_float(cost_raw)
        unit_sell  = round(unit_cost * (1 + DEFAULT_MARKUP / 100), 4)
        labor_hrs  = parse_float(labor_per)

        cur.execute("""
            INSERT INTO materials (
                item_code, manufacturer_part_number, item_name, description,
                manufacturer, category, unit_cost, unit_sell_price, markup_percent,
                estimated_install_time_hours, unit_of_measure,
                mounting_type, is_active, last_updated_at, created_at
            ) VALUES (
                %s, %s, %s, %s,
                %s, %s, %s, %s, %s,
                %s, 'EA',
                %s, TRUE, NOW(), NOW()
            )
            ON CONFLICT (item_code)
            DO UPDATE SET
                manufacturer_part_number    = EXCLUDED.manufacturer_part_number,
                item_name                   = EXCLUDED.item_name,
                description                 = EXCLUDED.description,
                manufacturer                = EXCLUDED.manufacturer,
                category                    = EXCLUDED.category,
                unit_cost                   = EXCLUDED.unit_cost,
                unit_sell_price             = EXCLUDED.unit_sell_price,
                markup_percent              = EXCLUDED.markup_percent,
                estimated_install_time_hours = EXCLUDED.estimated_install_time_hours,
                mounting_type               = EXCLUDED.mounting_type,
                is_active                   = TRUE,
                last_updated_at             = NOW()
        """, (
            item_code, item_code_raw, item_name, description,
            manufacturer or None, category or None, unit_cost, unit_sell, DEFAULT_MARKUP,
            labor_hrs,
            mounting_type,
        ))

        if cur.rowcount == 1:
            inserted += 1
        else:
            updated += 1

    conn.commit()
    cur.close()
    conn.close()

    print(f"\nDone — inserted: {inserted} | updated: {updated} | skipped (blank item): {skipped}")
    print(f"Total rows in materials table:")

    conn2 = psycopg2.connect(**DB_CONFIG)
    cur2  = conn2.cursor()
    cur2.execute("SELECT COUNT(*) FROM materials")
    print(f"  {cur2.fetchone()[0]} rows")
    cur2.execute("SELECT category, COUNT(*) FROM materials GROUP BY category ORDER BY COUNT(*) DESC LIMIT 10")
    print("Top 10 categories:")
    for r in cur2.fetchall():
        print(f"  {r[0]}: {r[1]}")
    cur2.close()
    conn2.close()


if __name__ == "__main__":
    main()
