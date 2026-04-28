"""
Seed California county → wage-rate mappings into the county_wage_mapping table.

Source determinations (CA DIR prevailing wage, Carpenters – 2026):
  SD-23-31-4-2026-1  :  San Diego County
  SC-23-31-2-2026-1  :  Southern California (LARiverside / Area 3)
  NC-23-31-1-2026-1  :  Norcal Area 1  (9 Bay Area / Wine Country counties)
  NC-23-31-1-2026-2  :  Norcal Area 2  (Monterey Bay counties)
  NC-23-31-1-2026-3  :  Norcal Area 3  (Sacramento Valley counties)
  NC-23-31-1-2026-4  :  Norcal Area 4  (All remaining northern/central counties)

All 58 California counties are mapped.  Re-running is safe (UPSERT).
"""

import sys
from pathlib import Path

# Allow running from any directory
sys.path.insert(0, str(Path(__file__).resolve().parent))

from utils.db import get_db_connection  # noqa: E402

# ---------------------------------------------------------------------------
# (county_name_lowercase, state, region, sub_area, determination, eff_year)
# ---------------------------------------------------------------------------
CA_COUNTY_MAPPINGS = [
    # ── San Diego ──────────────────────────────────────────────────────────
    # SD-23-31-4-2026-1  (San Diego County only)
    ("san diego",        "CA", "San Diego",   None,     "SD-23-31-4-2026-1", 2026),

    # ── Southern California / LARiverside – Area 3 ────────────────────────
    # SC-23-31-2-2026-1
    ("imperial",         "CA", "LARiverside", "Area 3", "SC-23-31-2-2026-1", 2026),
    ("inyo",             "CA", "LARiverside", "Area 3", "SC-23-31-2-2026-1", 2026),
    ("kern",             "CA", "LARiverside", "Area 3", "SC-23-31-2-2026-1", 2026),
    ("los angeles",      "CA", "LARiverside", "Area 3", "SC-23-31-2-2026-1", 2026),
    ("mono",             "CA", "LARiverside", "Area 3", "SC-23-31-2-2026-1", 2026),
    ("orange",           "CA", "LARiverside", "Area 3", "SC-23-31-2-2026-1", 2026),
    ("riverside",        "CA", "LARiverside", "Area 3", "SC-23-31-2-2026-1", 2026),
    ("san bernardino",   "CA", "LARiverside", "Area 3", "SC-23-31-2-2026-1", 2026),
    ("san luis obispo",  "CA", "LARiverside", "Area 3", "SC-23-31-2-2026-1", 2026),
    ("santa barbara",    "CA", "LARiverside", "Area 3", "SC-23-31-2-2026-1", 2026),
    ("ventura",          "CA", "LARiverside", "Area 3", "SC-23-31-2-2026-1", 2026),

    # ── Northern California Area 1 ─────────────────────────────────────────
    # NC-23-31-1-2026-1  (Bay Area + Wine Country)
    ("alameda",          "CA", "Norcal", "1", "NC-23-31-1-2026-1", 2026),
    ("contra costa",     "CA", "Norcal", "1", "NC-23-31-1-2026-1", 2026),
    ("marin",            "CA", "Norcal", "1", "NC-23-31-1-2026-1", 2026),
    ("napa",             "CA", "Norcal", "1", "NC-23-31-1-2026-1", 2026),
    ("san francisco",    "CA", "Norcal", "1", "NC-23-31-1-2026-1", 2026),
    ("san mateo",        "CA", "Norcal", "1", "NC-23-31-1-2026-1", 2026),
    ("santa clara",      "CA", "Norcal", "1", "NC-23-31-1-2026-1", 2026),
    ("solano",           "CA", "Norcal", "1", "NC-23-31-1-2026-1", 2026),
    ("sonoma",           "CA", "Norcal", "1", "NC-23-31-1-2026-1", 2026),

    # ── Northern California Area 2 ─────────────────────────────────────────
    # NC-23-31-1-2026-2  (Monterey Bay)
    ("monterey",         "CA", "Norcal", "2", "NC-23-31-1-2026-2", 2026),
    ("san benito",       "CA", "Norcal", "2", "NC-23-31-1-2026-2", 2026),
    ("santa cruz",       "CA", "Norcal", "2", "NC-23-31-1-2026-2", 2026),

    # ── Northern California Area 3 ─────────────────────────────────────────
    # NC-23-31-1-2026-3  (Sacramento Valley / Sierra Foothills)
    ("el dorado",        "CA", "Norcal", "3", "NC-23-31-1-2026-3", 2026),
    ("placer",           "CA", "Norcal", "3", "NC-23-31-1-2026-3", 2026),
    ("sacramento",       "CA", "Norcal", "3", "NC-23-31-1-2026-3", 2026),
    ("san joaquin",      "CA", "Norcal", "3", "NC-23-31-1-2026-3", 2026),
    ("yolo",             "CA", "Norcal", "3", "NC-23-31-1-2026-3", 2026),

    # ── Northern California Area 4 ─────────────────────────────────────────
    # NC-23-31-1-2026-4  (Remaining northern/central counties – 29 counties)
    ("alpine",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("amador",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("butte",            "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("calaveras",        "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("colusa",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("del norte",        "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("fresno",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("glenn",            "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("humboldt",         "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("kings",            "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("lake",             "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("lassen",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("madera",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("mariposa",         "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("mendocino",        "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("merced",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("modoc",            "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("nevada",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("plumas",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("shasta",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("sierra",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("siskiyou",         "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("stanislaus",       "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("sutter",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("tehama",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("trinity",          "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("tulare",           "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("tuolumne",         "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
    ("yuba",             "CA", "Norcal", "4", "NC-23-31-1-2026-4", 2026),
]


def ensure_table(cur):
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS county_wage_mapping (
            id              SERIAL PRIMARY KEY,
            county_name     VARCHAR(120) NOT NULL,
            state_abbrev    CHAR(2)      NOT NULL DEFAULT 'CA',
            region          VARCHAR(120) NOT NULL,
            sub_area        VARCHAR(80)  NULL,
            determination   VARCHAR(120) NULL,
            effective_year  INTEGER      NOT NULL DEFAULT 2026,
            created_at      TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at      TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(county_name, state_abbrev, effective_year)
        )
        """
    )
    cur.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_cwm_county_state
        ON county_wage_mapping(LOWER(county_name), state_abbrev)
        """
    )


def seed(conn):
    inserted = updated = 0
    with conn.cursor() as cur:
        ensure_table(cur)

        for (county, state, region, sub_area, determination, eff_year) in CA_COUNTY_MAPPINGS:
            cur.execute(
                """
                INSERT INTO county_wage_mapping
                    (county_name, state_abbrev, region, sub_area, determination, effective_year)
                VALUES (%s, %s, %s, %s, %s, %s)
                ON CONFLICT (county_name, state_abbrev, effective_year)
                DO UPDATE SET
                    region        = EXCLUDED.region,
                    sub_area      = EXCLUDED.sub_area,
                    determination = EXCLUDED.determination,
                    updated_at    = CURRENT_TIMESTAMP
                RETURNING (xmax = 0) AS was_inserted
                """,
                (county, state, region, sub_area, determination, eff_year),
            )
            row = cur.fetchone()
            if row and row[0]:
                inserted += 1
            else:
                updated += 1

    conn.commit()
    return inserted, updated


if __name__ == "__main__":
    conn = get_db_connection()
    ins, upd = seed(conn)
    conn.close()
    total = ins + upd
    print(f"county_wage_mapping: {ins} inserted, {upd} updated  ({total} total CA counties)")
