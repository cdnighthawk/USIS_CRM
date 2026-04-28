import csv
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

from utils.db import get_db_connection


DEFAULT_PCTS = {
    "fica": Decimal("0.0765"),
    "sdi": Decimal("0.0128"),
    "workman_comp": Decimal("0.0650"),
    "ui": Decimal("0.0340"),
    "futa": Decimal("0.0060"),
}


def q2(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def d(value) -> Decimal:
    if value is None:
        return Decimal("0")
    text = str(value).strip()
    if not text:
        return Decimal("0")
    return Decimal(text)


def ensure_tables(cur):
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS burden_config (
            id SERIAL PRIMARY KEY,
            region VARCHAR(120) NULL,
            fica_pct NUMERIC(10,6) NOT NULL DEFAULT 0.0765,
            sdi_pct NUMERIC(10,6) NOT NULL DEFAULT 0.0128,
            workman_comp_pct NUMERIC(10,6) NOT NULL DEFAULT 0.0650,
            ui_pct NUMERIC(10,6) NOT NULL DEFAULT 0.0340,
            futa_pct NUMERIC(10,6) NOT NULL DEFAULT 0.0060,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS wage_rates (
            id SERIAL PRIMARY KEY,
            region VARCHAR(120) NOT NULL,
            sub_area VARCHAR(80) NULL,
            wage_year INTEGER NOT NULL,
            trade VARCHAR(80) NOT NULL DEFAULT 'Carpenter',
            basic_hourly_rate NUMERIC(12,4) NOT NULL DEFAULT 0,
            health_welfare NUMERIC(12,4) NOT NULL DEFAULT 0,
            pension NUMERIC(12,4) NOT NULL DEFAULT 0,
            vacation_holiday NUMERIC(12,4) NOT NULL DEFAULT 0,
            other_payments NUMERIC(12,4) NOT NULL DEFAULT 0,
            training NUMERIC(12,4) NOT NULL DEFAULT 0,
            increase NUMERIC(12,4) NOT NULL DEFAULT 0,
            fringes_subtotal NUMERIC(12,4) NOT NULL DEFAULT 0,
            subtotal_straight_ot NUMERIC(12,4) NOT NULL DEFAULT 0,
            fica NUMERIC(12,4) NOT NULL DEFAULT 0,
            sdi NUMERIC(12,4) NOT NULL DEFAULT 0,
            workman_comp NUMERIC(12,4) NOT NULL DEFAULT 0,
            ui NUMERIC(12,4) NOT NULL DEFAULT 0,
            futa NUMERIC(12,4) NOT NULL DEFAULT 0,
            total_burden NUMERIC(12,4) NOT NULL DEFAULT 0,
            total_billable_rate NUMERIC(12,4) NOT NULL DEFAULT 0,
            comments TEXT NULL,
            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(region, sub_area, wage_year, trade)
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS union_wage_rates (
            id SERIAL PRIMARY KEY,
            location VARCHAR(120) NOT NULL,
            wage_year INTEGER NOT NULL,
            classification VARCHAR(80) NOT NULL DEFAULT 'default',
            hourly_rate NUMERIC(10,2) NOT NULL DEFAULT 0,
            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(location, wage_year, classification)
        )
        """
    )

    cur.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_union_wage_rates_loc_year
        ON union_wage_rates(location, wage_year)
        """
    )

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


def get_burden_pcts(cur, region: str):
    cur.execute(
        """
        SELECT fica_pct, sdi_pct, workman_comp_pct, ui_pct, futa_pct
        FROM burden_config
        WHERE is_active = TRUE
          AND region = %s
        ORDER BY updated_at DESC
        LIMIT 1
        """,
        (region,),
    )
    row = cur.fetchone()
    if row:
        return {
            "fica": d(row[0]),
            "sdi": d(row[1]),
            "workman_comp": d(row[2]),
            "ui": d(row[3]),
            "futa": d(row[4]),
        }

    cur.execute(
        """
        SELECT fica_pct, sdi_pct, workman_comp_pct, ui_pct, futa_pct
        FROM burden_config
        WHERE is_active = TRUE
          AND region IS NULL
        ORDER BY updated_at DESC
        LIMIT 1
        """
    )
    row = cur.fetchone()
    if row:
        return {
            "fica": d(row[0]),
            "sdi": d(row[1]),
            "workman_comp": d(row[2]),
            "ui": d(row[3]),
            "futa": d(row[4]),
        }

    return DEFAULT_PCTS


def ensure_default_burden_config(cur):
    cur.execute("SELECT id FROM burden_config WHERE region IS NULL LIMIT 1")
    if cur.fetchone():
        return
    cur.execute(
        """
        INSERT INTO burden_config (
            region, fica_pct, sdi_pct, workman_comp_pct, ui_pct, futa_pct, is_active
        ) VALUES (NULL, %s, %s, %s, %s, %s, TRUE)
        """,
        (
            DEFAULT_PCTS["fica"],
            DEFAULT_PCTS["sdi"],
            DEFAULT_PCTS["workman_comp"],
            DEFAULT_PCTS["ui"],
            DEFAULT_PCTS["futa"],
        ),
    )


def calculate_fields(row, pcts):
    basic = d(row.get("basic_hourly_rate"))
    health = d(row.get("health_welfare"))
    pension = d(row.get("pension"))
    vacation = d(row.get("vacation_holiday"))
    other = d(row.get("other_payments"))
    training = d(row.get("training"))
    increase = d(row.get("increase"))

    fringes_subtotal = health + pension + vacation + other + training
    subtotal_straight_ot = basic + fringes_subtotal + increase

    fica = subtotal_straight_ot * pcts["fica"]
    sdi = subtotal_straight_ot * pcts["sdi"]
    # Workers' Comp is calculated from Basic Pay + Vacation/Holiday only.
    workman_comp_base = basic + vacation
    workman_comp = workman_comp_base * pcts["workman_comp"]
    ui = subtotal_straight_ot * pcts["ui"]
    futa = subtotal_straight_ot * pcts["futa"]

    total_burden = fica + sdi + workman_comp + ui + futa
    total_billable_rate = subtotal_straight_ot + total_burden

    return {
        "basic": q2(basic),
        "health": q2(health),
        "pension": q2(pension),
        "vacation": q2(vacation),
        "other": q2(other),
        "training": q2(training),
        "increase": q2(increase),
        "fringes_subtotal": q2(fringes_subtotal),
        "subtotal_straight_ot": q2(subtotal_straight_ot),
        "fica": q2(fica),
        "sdi": q2(sdi),
        "workman_comp": q2(workman_comp),
        "ui": q2(ui),
        "futa": q2(futa),
        "total_burden": q2(total_burden),
        "total_billable_rate": q2(total_billable_rate),
    }


def upsert_row(cur, row):
    region = (row.get("region") or "").strip()
    if not region:
        return False

    sub_area_raw = (row.get("sub_area") or "").strip()
    sub_area = sub_area_raw if sub_area_raw else None
    year = int(d(row.get("year")))
    trade = (row.get("trade") or "Carpenter").strip() or "Carpenter"
    comments = (row.get("comments") or "").strip() or None

    pcts = get_burden_pcts(cur, region)
    c = calculate_fields(row, pcts)

    cur.execute(
        """
        INSERT INTO wage_rates (
            region, sub_area, wage_year, trade,
            basic_hourly_rate, health_welfare, pension, vacation_holiday,
            other_payments, training, increase,
            fringes_subtotal, subtotal_straight_ot,
            fica, sdi, workman_comp, ui, futa,
            total_burden, total_billable_rate, comments, updated_at
        ) VALUES (
            %s, %s, %s, %s,
            %s, %s, %s, %s,
            %s, %s, %s,
            %s, %s,
            %s, %s, %s, %s, %s,
            %s, %s, %s, CURRENT_TIMESTAMP
        )
        ON CONFLICT (region, sub_area, wage_year, trade)
        DO UPDATE SET
            basic_hourly_rate = EXCLUDED.basic_hourly_rate,
            health_welfare = EXCLUDED.health_welfare,
            pension = EXCLUDED.pension,
            vacation_holiday = EXCLUDED.vacation_holiday,
            other_payments = EXCLUDED.other_payments,
            training = EXCLUDED.training,
            increase = EXCLUDED.increase,
            fringes_subtotal = EXCLUDED.fringes_subtotal,
            subtotal_straight_ot = EXCLUDED.subtotal_straight_ot,
            fica = EXCLUDED.fica,
            sdi = EXCLUDED.sdi,
            workman_comp = EXCLUDED.workman_comp,
            ui = EXCLUDED.ui,
            futa = EXCLUDED.futa,
            total_burden = EXCLUDED.total_burden,
            total_billable_rate = EXCLUDED.total_billable_rate,
            comments = EXCLUDED.comments,
            updated_at = CURRENT_TIMESTAMP
        """,
        (
            region,
            sub_area,
            year,
            trade,
            c["basic"],
            c["health"],
            c["pension"],
            c["vacation"],
            c["other"],
            c["training"],
            c["increase"],
            c["fringes_subtotal"],
            c["subtotal_straight_ot"],
            c["fica"],
            c["sdi"],
            c["workman_comp"],
            c["ui"],
            c["futa"],
            c["total_burden"],
            c["total_billable_rate"],
            comments,
        ),
    )

    classification = sub_area if sub_area else "default"
    cur.execute(
        """
        INSERT INTO union_wage_rates (location, wage_year, classification, hourly_rate, updated_at)
        VALUES (%s, %s, %s, %s, CURRENT_TIMESTAMP)
        ON CONFLICT (location, wage_year, classification)
        DO UPDATE SET hourly_rate = EXCLUDED.hourly_rate, updated_at = CURRENT_TIMESTAMP
        """,
        (region, year, classification, c["total_billable_rate"]),
    )

    return True


def import_csv(csv_path: Path):
    conn = get_db_connection()
    inserted = 0
    with conn:
        with conn.cursor() as cur:
            ensure_tables(cur)
            ensure_default_burden_config(cur)
            with csv_path.open("r", newline="", encoding="utf-8-sig") as f:
                reader = csv.DictReader(f)
                for row in reader:
                    if upsert_row(cur, row):
                        inserted += 1

    conn.close()
    return inserted


if __name__ == "__main__":
    default_path = Path(__file__).resolve().parent / "data" / "all_wage_rates.csv"
    count = import_csv(default_path)
    print(f"Imported/updated {count} wage rate rows from {default_path}")
