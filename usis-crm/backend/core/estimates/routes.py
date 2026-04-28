"""Estimates module routes"""

from datetime import datetime
import csv
import io
import json
import os
import re
import urllib.error
import urllib.request

from flask import Blueprint, request, jsonify
from flask_cors import cross_origin
import psycopg2
from psycopg2.extras import RealDictCursor, Json
from core.auth.routes import token_required
from core.change_orders.routes import (
    ensure_change_order_tables,
    hydrate_change_order,
    compute_financials,
    recalculate_project_prime_co_total,
)

# Database configuration
DB_CONFIG = {
    "dbname": os.getenv("DB_NAME", "CRM"),
    "user": os.getenv("DB_USER", "postgres"),
    "password": os.getenv("DB_PASSWORD", "Cosette1!2"),
    "host": os.getenv("DB_HOST", "localhost"),
    "port": os.getenv("DB_PORT", "5432"),
}

estimates = Blueprint("estimates", __name__, url_prefix="/api/estimates")


def get_db_connection():
    """Create and return a database connection."""
    return psycopg2.connect(**DB_CONFIG)


def parse_decimal(value):
    try:
        if value is None or value == "":
            return 0.0
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def parse_date(value):
    if not value:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, str):
        return value[:10]
    return value


def resolve_item_markup(
    item,
    overall_markup,
    material_markup,
    labor_markup,
    subcontractor_markup,
    equipment_markup,
    other_markup,
):
    """Resolve line-item markup with estimate-level fallbacks by resource type."""
    line_markup = parse_decimal(item.get("markup_percent"))
    if line_markup != 0:
        return line_markup

    resource_type = normalize_text(item.get("resource_type") or "other").lower()
    if resource_type == "material":
        typed = parse_decimal(material_markup)
        return typed if typed != 0 else parse_decimal(overall_markup)
    if resource_type == "labor":
        typed = parse_decimal(labor_markup)
        return typed if typed != 0 else parse_decimal(overall_markup)
    if resource_type == "subcontractor":
        typed = parse_decimal(subcontractor_markup)
        return typed if typed != 0 else parse_decimal(overall_markup)
    if resource_type == "equipment":
        typed = parse_decimal(equipment_markup)
        return typed if typed != 0 else parse_decimal(overall_markup)
    typed = parse_decimal(other_markup)
    return typed if typed != 0 else parse_decimal(overall_markup)


def ensure_estimate_tables(cur):
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS estimates (
            id SERIAL PRIMARY KEY,
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            estimate_number VARCHAR(50) NULL,
            revision_number INTEGER NOT NULL DEFAULT 1,
            title VARCHAR(255) NULL,
            estimated_value NUMERIC(14,2) NOT NULL DEFAULT 0,
            due_date DATE NULL,
            submission_state VARCHAR(50) NOT NULL DEFAULT 'DRAFT',
            outcome_state VARCHAR(50) NOT NULL DEFAULT 'PENDING',
            submission_date DATE NULL,
            estimator VARCHAR(120) NULL,
            estimate_date DATE NULL,
            overall_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            material_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            labor_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            subcontractor_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            equipment_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            other_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            contingency_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            overhead_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            profit_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            tax_rate_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            tax_area_name VARCHAR(120) NULL,
            tax_apply_material BOOLEAN NOT NULL DEFAULT TRUE,
            tax_apply_labor BOOLEAN NOT NULL DEFAULT FALSE,
            tax_apply_subcontractor BOOLEAN NOT NULL DEFAULT FALSE,
            tax_apply_equipment BOOLEAN NOT NULL DEFAULT FALSE,
            tax_apply_other BOOLEAN NOT NULL DEFAULT FALSE,
            total_with_markup NUMERIC(14,2) NOT NULL DEFAULT 0,
            scope_of_work TEXT NULL,
            exclusions TEXT NULL,
            assumptions TEXT NULL,
            notes TEXT NULL,
            attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
            approved_at TIMESTAMP WITHOUT TIME ZONE NULL,
            approved_by INTEGER NULL REFERENCES users(id),
            rejected_at TIMESTAMP WITHOUT TIME ZONE NULL,
            rejected_by INTEGER NULL REFERENCES users(id),
            approval_notes TEXT NULL,
            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    cur.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_estimates_project_id
        ON estimates(project_id)
        """
    )

    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS estimate_number VARCHAR(50)
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS revision_number INTEGER NOT NULL DEFAULT 1
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS title VARCHAR(255)
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS submission_date DATE
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS estimator VARCHAR(120)
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS estimate_date DATE
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS overall_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS material_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS labor_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS subcontractor_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS equipment_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS other_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS contingency_percent NUMERIC(8,2) NOT NULL DEFAULT 0
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS overhead_percent NUMERIC(8,2) NOT NULL DEFAULT 0
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS profit_percent NUMERIC(8,2) NOT NULL DEFAULT 0
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS tax_rate_percent NUMERIC(8,2) NOT NULL DEFAULT 0
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS tax_area_name VARCHAR(120)
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS tax_apply_material BOOLEAN NOT NULL DEFAULT TRUE
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS tax_apply_labor BOOLEAN NOT NULL DEFAULT FALSE
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS tax_apply_subcontractor BOOLEAN NOT NULL DEFAULT FALSE
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS tax_apply_equipment BOOLEAN NOT NULL DEFAULT FALSE
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS tax_apply_other BOOLEAN NOT NULL DEFAULT FALSE
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS total_with_markup NUMERIC(14,2) NOT NULL DEFAULT 0
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS scope_of_work TEXT
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS exclusions TEXT
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS assumptions TEXT
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS notes TEXT
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP WITHOUT TIME ZONE
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS approved_by INTEGER REFERENCES users(id)
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMP WITHOUT TIME ZONE
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS rejected_by INTEGER REFERENCES users(id)
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS approval_notes TEXT
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS install_location VARCHAR(120)
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS install_year INTEGER
        """
    )
    cur.execute(
        """
        ALTER TABLE estimates ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT FALSE
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS estimate_items (
            id SERIAL PRIMARY KEY,
            estimate_id INTEGER NOT NULL REFERENCES estimates(id) ON DELETE CASCADE,
            project_id INTEGER NULL REFERENCES projects(id) ON DELETE CASCADE,
            item_number VARCHAR(50) NULL,
            description VARCHAR(255) NULL,
            quantity NUMERIC(14,4) NOT NULL DEFAULT 0,
            hours NUMERIC(14,2) NOT NULL DEFAULT 0,
            uom VARCHAR(30) NULL,
            unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
            extended_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
            markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            unit_sell NUMERIC(14,2) NOT NULL DEFAULT 0,
            extended_sell NUMERIC(14,2) NOT NULL DEFAULT 0,
            job_cost_code_id INTEGER NULL REFERENCES job_cost_codes(id),
            resource_type VARCHAR(30) NULL,
            planswift_type VARCHAR(60) NULL,
            planswift_name TEXT NULL,
            planswift_location VARCHAR(120) NULL,
            drawing_label VARCHAR(80) NULL,
            source_item VARCHAR(120) NULL,
            product_number VARCHAR(120) NULL,
            division VARCHAR(50) NULL,
            labor_per NUMERIC(14,4) NULL,
            labor_calc TEXT NULL,
            notes TEXT NULL,
            order_index INTEGER NOT NULL DEFAULT 0
        )
        """
    )

    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS project_id INTEGER NULL REFERENCES projects(id) ON DELETE CASCADE")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS hours NUMERIC(14,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS unit_sell NUMERIC(14,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS extended_sell NUMERIC(14,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS planswift_type VARCHAR(60)")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS planswift_name TEXT")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS planswift_location VARCHAR(120)")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS drawing_label VARCHAR(80)")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS source_item VARCHAR(120)")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS product_number VARCHAR(120)")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS division VARCHAR(50)")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS labor_per NUMERIC(14,4)")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS labor_calc TEXT")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS notes TEXT")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS labor_cost NUMERIC(14,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS material_cost NUMERIC(14,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS created_by_user_id INTEGER REFERENCES users(id)")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS updated_by_user_id INTEGER REFERENCES users(id)")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS created_by_email VARCHAR(255)")
    cur.execute("ALTER TABLE estimate_items ADD COLUMN IF NOT EXISTS updated_by_email VARCHAR(255)")

    cur.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_estimate_items_estimate_id
        ON estimate_items(estimate_id)
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS estimate_item_changes (
            id SERIAL PRIMARY KEY,
            estimate_id INTEGER NOT NULL REFERENCES estimates(id) ON DELETE CASCADE,
            estimate_item_id INTEGER NULL,
            action VARCHAR(20) NOT NULL,
            changed_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
            changed_by_user_id INTEGER NULL REFERENCES users(id),
            changed_by_email VARCHAR(255) NULL,
            snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb
        )
        """
    )
    cur.execute("CREATE INDEX IF NOT EXISTS idx_estimate_item_changes_estimate_id ON estimate_item_changes(estimate_id, changed_at DESC)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_estimate_item_changes_item_id ON estimate_item_changes(estimate_item_id)")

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
    cur.execute("CREATE INDEX IF NOT EXISTS idx_union_wage_rates_loc_year ON union_wage_rates(location, wage_year)")

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS estimate_revisions (
            id SERIAL PRIMARY KEY,
            estimate_id INTEGER NOT NULL REFERENCES estimates(id) ON DELETE CASCADE,
            revision_number INTEGER NOT NULL,
            import_source VARCHAR(60) NOT NULL DEFAULT 'manual',
            imported_rows INTEGER NOT NULL DEFAULT 0,
            imported_by VARCHAR(80),
            notes TEXT,
            snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    cur.execute("CREATE INDEX IF NOT EXISTS idx_estimate_revisions_estimate_id ON estimate_revisions(estimate_id, created_at DESC)")


def ensure_burden_config_table(cur):
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS burden_config (
            id               SERIAL PRIMARY KEY,
            region           VARCHAR(120) NULL,
            fica_pct         NUMERIC(10,6) NOT NULL DEFAULT 0.0765,
            sdi_pct          NUMERIC(10,6) NOT NULL DEFAULT 0.0128,
            workman_comp_pct NUMERIC(10,6) NOT NULL DEFAULT 0.0650,
            ui_pct           NUMERIC(10,6) NOT NULL DEFAULT 0.0340,
            futa_pct         NUMERIC(10,6) NOT NULL DEFAULT 0.0060,
            is_active        BOOLEAN NOT NULL DEFAULT TRUE,
            created_at       TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at       TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    # Seed the global default row if nothing exists yet
    cur.execute("SELECT id FROM burden_config WHERE region IS NULL AND is_active = TRUE LIMIT 1")
    if not cur.fetchone():
        cur.execute(
            """
            INSERT INTO burden_config (region, fica_pct, sdi_pct, workman_comp_pct, ui_pct, futa_pct, is_active)
            VALUES (NULL, 0.0765, 0.0128, 0.0650, 0.0340, 0.0060, TRUE)
            """
        )


def ensure_wage_rates_table(cur):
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


def ensure_county_wage_mapping_table(cur):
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


def ensure_zip_wage_mapping_table(cur):
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS zip_wage_mapping (
            id              SERIAL PRIMARY KEY,
            zip_code        CHAR(5)      NOT NULL,
            county_name     VARCHAR(120) NOT NULL,
            wage_code       VARCHAR(32)  NOT NULL,
            state_abbrev    CHAR(2)      NOT NULL DEFAULT 'CA',
            effective_year  INTEGER      NOT NULL DEFAULT 2026,
            created_at      TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at      TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(zip_code, state_abbrev, effective_year)
        )
        """
    )
    cur.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_zwm_zip_state
        ON zip_wage_mapping(zip_code, state_abbrev, effective_year)
        """
    )


def map_wage_code_to_region_sub(wage_code: str):
    """
    Map external wage-code labels to wage_rates(region, sub_area).

        Expected codes from CSV examples:
            - SOCAL / Socal -> CA / SOCAL
            - SD            -> CA / SD
            - NORCAL1..4    -> CA / NORCAL1..4
            - NORCAL 3      -> CA / NORCAL3
    """
    raw = (wage_code or "").strip().upper()
    normalized = raw.replace(" ", "")

    if normalized == "SD":
        return "CA", "SD"
    if normalized == "SOCAL":
        return "CA", "SOCAL"
    if normalized.startswith("NORCAL") and normalized[-1:] in {"1", "2", "3", "4"}:
        return "CA", f"NORCAL{normalized[-1]}"

    # Unknown code: return none to avoid bad mappings
    return None, None


def resolve_zip_to_region(cur, zip_code: str, wage_year: int, state_abbrev: str = "CA"):
    """Resolve ZIP code to (region, sub_area, county_name, wage_code)."""
    if not zip_code:
        return None, None, None, None

    z = re.sub(r"\D", "", str(zip_code))[:5]
    if len(z) != 5:
        return None, None, None, None

    st = (state_abbrev or "CA").strip().upper() or "CA"
    cur.execute(
        """
        SELECT county_name, wage_code
        FROM zip_wage_mapping
        WHERE zip_code = %s
          AND state_abbrev = %s
          AND effective_year <= %s
        ORDER BY effective_year DESC
        LIMIT 1
        """,
        (z, st, wage_year),
    )
    row = cur.fetchone()
    if not row:
        return None, None, None, None

    region, sub_area = map_wage_code_to_region_sub(row.get("wage_code"))
    return region, sub_area, row.get("county_name"), row.get("wage_code")


def normalize_ca_wage_dimensions(cur):
    """
    Normalize California wage dimensions to:
      - region   => 'CA'
      - sub_area => 'SOCAL' | 'SD' | 'NORCAL1..4'

    Also normalizes county_wage_mapping and zip_wage_mapping wage_code values.
    """
    ensure_wage_rates_table(cur)
    ensure_county_wage_mapping_table(cur)
    ensure_zip_wage_mapping_table(cur)

    # Normalize ZIP wage codes
    cur.execute(
        """
        UPDATE zip_wage_mapping
        SET wage_code = CASE
            WHEN UPPER(REPLACE(wage_code, ' ', '')) = 'SOCAL' THEN 'SOCAL'
            WHEN UPPER(REPLACE(wage_code, ' ', '')) = 'SD' THEN 'SD'
            WHEN UPPER(REPLACE(wage_code, ' ', '')) LIKE 'NORCAL_' THEN
                'NORCAL' || RIGHT(UPPER(REPLACE(wage_code, ' ', '')), 1)
            WHEN UPPER(REPLACE(wage_code, ' ', '')) LIKE 'NORCAL%' AND RIGHT(UPPER(REPLACE(wage_code, ' ', '')), 1) IN ('1','2','3','4') THEN
                'NORCAL' || RIGHT(UPPER(REPLACE(wage_code, ' ', '')), 1)
            ELSE UPPER(REPLACE(wage_code, ' ', ''))
        END,
        updated_at = NOW()
        WHERE state_abbrev = 'CA'
        """
    )

    # Normalize wage_rates CA regions/sub-areas (collision-safe)
    cur.execute(
        """
        INSERT INTO wage_rates (
            region, sub_area, wage_year, trade,
            basic_hourly_rate, health_welfare, pension, vacation_holiday,
            other_payments, training, increase,
            fringes_subtotal, subtotal_straight_ot,
            fica, sdi, workman_comp, ui, futa,
            total_burden, total_billable_rate,
            comments, created_at, updated_at
        )
        SELECT
            'CA' AS region,
            CASE
                WHEN LOWER(region) = 'lariverside' THEN 'SOCAL'
                WHEN LOWER(region) = 'san diego' THEN 'SD'
                WHEN LOWER(region) = 'norcal' THEN
                    CASE
                        WHEN REGEXP_REPLACE(COALESCE(sub_area, ''), '[^0-9]', '', 'g') IN ('1','2','3','4')
                            THEN 'NORCAL' || REGEXP_REPLACE(COALESCE(sub_area, ''), '[^0-9]', '', 'g')
                        ELSE 'NORCAL'
                    END
                ELSE sub_area
            END AS sub_area,
            wage_year, trade,
            basic_hourly_rate, health_welfare, pension, vacation_holiday,
            other_payments, training, increase,
            fringes_subtotal, subtotal_straight_ot,
            fica, sdi, workman_comp, ui, futa,
            total_burden, total_billable_rate,
            comments, created_at, NOW()
        FROM wage_rates
        WHERE LOWER(region) IN ('lariverside', 'san diego', 'norcal')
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
            updated_at = NOW()
        """
    )
    cur.execute(
        """
        DELETE FROM wage_rates
        WHERE LOWER(region) IN ('lariverside', 'san diego', 'norcal')
        """
    )

    # Normalize county_wage_mapping CA rows
    cur.execute(
        """
        UPDATE county_wage_mapping
        SET region = 'CA',
            sub_area = CASE
                WHEN LOWER(region) = 'lariverside' THEN 'SOCAL'
                WHEN LOWER(region) = 'san diego' THEN 'SD'
                WHEN LOWER(region) = 'norcal' THEN
                    CASE
                        WHEN REGEXP_REPLACE(COALESCE(sub_area, ''), '[^0-9]', '', 'g') IN ('1','2','3','4')
                            THEN 'NORCAL' || REGEXP_REPLACE(COALESCE(sub_area, ''), '[^0-9]', '', 'g')
                        ELSE 'NORCAL'
                    END
                ELSE sub_area
            END,
            updated_at = NOW()
        WHERE state_abbrev = 'CA'
          AND LOWER(region) IN ('lariverside', 'san diego', 'norcal')
        """
    )


def resolve_location_alias_to_region_sub(location_input: str):
    """Map legacy/freeform CA location names to normalized (region, sub_area)."""
    raw = (location_input or "").strip().upper()
    norm = raw.replace(" ", "")
    if norm in {"SOCAL", "LARIVERSIDE"}:
        return "CA", "SOCAL"
    if norm in {"SD", "SANDIEGO"}:
        return "CA", "SD"
    if norm.startswith("NORCAL") and norm[-1:] in {"1", "2", "3", "4"}:
        return "CA", f"NORCAL{norm[-1]}"
    return None, None


def recalculate_wage_rates_from_burden_config(cur, region=None):
    """
    Recalculate stored burden amounts in wage_rates from burden_config percentages.

    Rules:
    - FICA/SDI/UI/FUTA base: subtotal_straight_ot
    - Workman's Comp base: basic_hourly_rate + vacation_holiday
    - Region-specific burden config overrides global default
    """
    ensure_wage_rates_table(cur)
    ensure_burden_config_table(cur)

    cur.execute(
        """
        WITH global_cfg AS (
            SELECT
                COALESCE((SELECT b.fica_pct         FROM burden_config b WHERE b.is_active = TRUE AND b.region IS NULL ORDER BY b.updated_at DESC LIMIT 1), 0.0765) AS fica_pct,
                COALESCE((SELECT b.sdi_pct          FROM burden_config b WHERE b.is_active = TRUE AND b.region IS NULL ORDER BY b.updated_at DESC LIMIT 1), 0.0128) AS sdi_pct,
                COALESCE((SELECT b.workman_comp_pct FROM burden_config b WHERE b.is_active = TRUE AND b.region IS NULL ORDER BY b.updated_at DESC LIMIT 1), 0.0650) AS workman_comp_pct,
                COALESCE((SELECT b.ui_pct           FROM burden_config b WHERE b.is_active = TRUE AND b.region IS NULL ORDER BY b.updated_at DESC LIMIT 1), 0.0340) AS ui_pct,
                COALESCE((SELECT b.futa_pct         FROM burden_config b WHERE b.is_active = TRUE AND b.region IS NULL ORDER BY b.updated_at DESC LIMIT 1), 0.0060) AS futa_pct
        ),
        row_cfg AS (
            SELECT
                w.id,
                COALESCE(r.fica_pct,         g.fica_pct)         AS fica_pct,
                COALESCE(r.sdi_pct,          g.sdi_pct)          AS sdi_pct,
                COALESCE(r.workman_comp_pct, g.workman_comp_pct) AS workman_comp_pct,
                COALESCE(r.ui_pct,           g.ui_pct)           AS ui_pct,
                COALESCE(r.futa_pct,         g.futa_pct)         AS futa_pct
            FROM wage_rates w
            CROSS JOIN global_cfg g
            LEFT JOIN LATERAL (
                SELECT b.fica_pct, b.sdi_pct, b.workman_comp_pct, b.ui_pct, b.futa_pct
                FROM burden_config b
                WHERE b.is_active = TRUE AND b.region = w.region
                ORDER BY b.updated_at DESC
                LIMIT 1
            ) r ON TRUE
            WHERE (%s IS NULL OR w.region = %s)
        )
        UPDATE wage_rates w
        SET
            fringes_subtotal = ROUND((COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0))::numeric, 2),
            subtotal_straight_ot = ROUND((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0))::numeric, 2),
            fica = ROUND(((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.fica_pct)::numeric, 2),
            sdi = ROUND(((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.sdi_pct)::numeric, 2),
            workman_comp = ROUND(((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.vacation_holiday,0)) * cfg.workman_comp_pct)::numeric, 2),
            ui = ROUND(((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.ui_pct)::numeric, 2),
            futa = ROUND(((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.futa_pct)::numeric, 2),
            total_burden = ROUND((
                ((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.fica_pct)
              + ((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.sdi_pct)
              + ((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.vacation_holiday,0)) * cfg.workman_comp_pct)
              + ((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.ui_pct)
              + ((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.futa_pct)
            )::numeric, 2),
            total_billable_rate = ROUND((
                (COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0))
              + ((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.fica_pct)
              + ((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.sdi_pct)
              + ((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.vacation_holiday,0)) * cfg.workman_comp_pct)
              + ((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.ui_pct)
              + ((COALESCE(w.basic_hourly_rate,0) + COALESCE(w.health_welfare,0) + COALESCE(w.pension,0) + COALESCE(w.vacation_holiday,0) + COALESCE(w.other_payments,0) + COALESCE(w.training,0) + COALESCE(w.increase,0)) * cfg.futa_pct)
            )::numeric, 2),
            updated_at = CURRENT_TIMESTAMP
        FROM row_cfg cfg
        WHERE w.id = cfg.id
        """,
        (region, region),
    )
    recalculated_count = cur.rowcount

    # Keep the import-time lookup table in sync with recalculated billable rates
    cur.execute(
        """
        INSERT INTO union_wage_rates(location, wage_year, classification, hourly_rate, updated_at)
        SELECT
            s.region,
            s.wage_year,
            s.classification,
            s.hourly_rate,
            CURRENT_TIMESTAMP
        FROM (
            SELECT DISTINCT ON (w.region, w.wage_year, COALESCE(NULLIF(TRIM(w.sub_area), ''), 'default'))
                w.region,
                w.wage_year,
                COALESCE(NULLIF(TRIM(w.sub_area), ''), 'default') AS classification,
                w.total_billable_rate AS hourly_rate,
                w.updated_at,
                w.id
            FROM wage_rates w
            WHERE (%s IS NULL OR w.region = %s)
            ORDER BY w.region, w.wage_year, COALESCE(NULLIF(TRIM(w.sub_area), ''), 'default'), w.updated_at DESC, w.id DESC
        ) s
        ON CONFLICT (location, wage_year, classification)
        DO UPDATE SET
            hourly_rate = EXCLUDED.hourly_rate,
            updated_at = CURRENT_TIMESTAMP
        """,
        (region, region),
    )

    return recalculated_count


def estimate_items_for(cur, estimate_id):
    cur.execute(
        """
        SELECT ei.id, ei.estimate_id, ei.item_number, ei.description,
               ei.quantity, ei.hours, ei.uom, ei.unit_cost, ei.extended_cost,
               ei.markup_percent, ei.unit_sell, ei.extended_sell,
               ei.job_cost_code_id, jcc.code AS job_cost_code, jcc.title AS job_cost_code_title,
               ei.resource_type, ei.planswift_type, ei.planswift_name, ei.planswift_location,
                         ei.drawing_label, ei.source_item, ei.product_number, ei.division,
               ei.labor_per, ei.labor_calc,
             ei.notes, ei.order_index, ei.labor_cost, ei.material_cost,
             ei.created_at, ei.updated_at, ei.created_by_user_id, ei.updated_by_user_id,
             ei.created_by_email, ei.updated_by_email
        FROM estimate_items ei
        LEFT JOIN job_cost_codes jcc ON jcc.id = ei.job_cost_code_id
        WHERE ei.estimate_id = %s
        ORDER BY ei.order_index ASC, ei.id ASC
        """,
        (estimate_id,),
    )
    return [dict(row) for row in cur.fetchall()]


def compute_resource_summary(items):
    summary = {
        "material": {"cost": 0.0, "sell": 0.0, "hours": 0.0},
        "labor": {"cost": 0.0, "sell": 0.0, "hours": 0.0},
        "equipment": {"cost": 0.0, "sell": 0.0, "hours": 0.0},
        "subcontractor": {"cost": 0.0, "sell": 0.0, "hours": 0.0},
        "other": {"cost": 0.0, "sell": 0.0, "hours": 0.0},
    }

    for item in items:
        key = (item.get("resource_type") or "other").lower()
        if key not in summary:
            key = "other"
        summary[key]["cost"] += parse_decimal(item.get("extended_cost"))
        summary[key]["sell"] += parse_decimal(item.get("extended_sell"))
        if key in {"labor", "equipment"}:
            summary[key]["hours"] += parse_decimal(item.get("hours"))

    totals = {
        "grand_total_cost": round(sum(v["cost"] for v in summary.values()), 2),
        "grand_total_sell": round(sum(v["sell"] for v in summary.values()), 2),
        "total_hours": round(summary["labor"]["hours"] + summary["equipment"]["hours"], 2),
    }
    return {"by_resource_type": summary, "totals": totals}


def consolidate_duplicate_items(items):
    """Consolidate duplicate line items by combining quantities and costs.
    
    Groups items by description and key attributes, summing quantities and
    extended costs for identical items. This reduces visual clutter when the
    same item appears multiple times in an estimate.
    
    Args:
        items: List of estimate item dictionaries
        
    Returns:
        List of consolidated items with combined quantities
    """
    if not items:
        return items
    
    # Create a grouping key based on important fields
    def get_consolidation_key(item):
        return (
            normalize_text(item.get("description", "")),
            normalize_text(item.get("unit_cost", "")),
            normalize_text(item.get("resource_type", "")),
            normalize_text(item.get("job_cost_code_id", "")),
            normalize_text(item.get("uom", "")),
        )
    
    # Group items by their key
    groups = {}
    for item in items:
        key = get_consolidation_key(item)
        if key not in groups:
            groups[key] = []
        groups[key].append(item)
    
    # Consolidate each group
    consolidated = []
    for key, group in groups.items():
        if len(group) == 1:
            # No duplicates, keep as is
            consolidated.append(group[0])
        else:
            # Combine quantities and costs
            first_item = dict(group[0])  # Make a copy
            
            total_qty = sum(parse_decimal(item.get("quantity", 0)) for item in group)
            total_cost = sum(parse_decimal(item.get("extended_cost", 0)) for item in group)
            total_sell = sum(parse_decimal(item.get("extended_sell", 0)) for item in group)
            total_hours = sum(parse_decimal(item.get("hours", 0)) for item in group)
            total_labor_cost = sum(parse_decimal(item.get("labor_cost", 0)) for item in group)
            total_material_cost = sum(parse_decimal(item.get("material_cost", 0)) for item in group)
            
            first_item["quantity"] = total_qty
            first_item["extended_cost"] = round(total_cost, 2)
            first_item["extended_sell"] = round(total_sell, 2)
            first_item["hours"] = round(total_hours, 2)
            first_item["labor_cost"] = round(total_labor_cost, 2)
            first_item["material_cost"] = round(total_material_cost, 2)
            
            # Add a note that this item was consolidated
            if len(group) > 1:
                note = f"Consolidated from {len(group)} identical items"
                if first_item.get("notes"):
                    first_item["notes"] = f"{first_item['notes']} | {note}"
                else:
                    first_item["notes"] = note
            
            consolidated.append(first_item)
    
    # Sort by original order_index
    consolidated.sort(key=lambda x: (x.get("order_index", 0), x.get("id", 0)))
    
    return consolidated


def hydrate_estimate(cur, estimate_id):
    cur.execute(
        """
        SELECT *
        FROM estimates
        WHERE id = %s
        """,
        (estimate_id,),
    )
    row = cur.fetchone()
    if not row:
        return None
    data = dict(row)
    data = _apply_default_estimate_markups(data, _get_markup_defaults(cur))
    items = [_hydrate_item_markup(item, data) for item in estimate_items_for(cur, estimate_id)]
    # Consolidate duplicate items before returning
    data["items"] = consolidate_duplicate_items(items)
    data["revisions"] = estimate_revisions_for(cur, estimate_id)
    data["resource_summary"] = compute_resource_summary(data["items"])
    return data


def estimate_revisions_for(cur, estimate_id):
    cur.execute(
        """
        SELECT id, estimate_id, revision_number, import_source, imported_rows,
               imported_by, notes, snapshot_json, created_at
        FROM estimate_revisions
        WHERE estimate_id = %s
        ORDER BY created_at DESC, id DESC
        """,
        (estimate_id,),
    )
    return [dict(row) for row in cur.fetchall()]


def log_estimate_item_change(cur, estimate_id, estimate_item_id, action, user_id=None, user_email=None, snapshot=None):
    cur.execute(
        """
        INSERT INTO estimate_item_changes (
            estimate_id,
            estimate_item_id,
            action,
            changed_by_user_id,
            changed_by_email,
            snapshot_json
        )
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (
            int(estimate_id),
            int(estimate_item_id) if estimate_item_id not in (None, "") else None,
            normalize_text(action).lower() or "updated",
            int(user_id) if user_id not in (None, "") else None,
            normalize_text(user_email) or None,
            Json(snapshot or {}),
        ),
    )


def normalize_text(value):
    if value is None:
        return ""
    return str(value).strip()


def _r2(value):
    return round(parse_decimal(value), 2)


def get_active_burden_rates(cur, region):
    """Return active burden percentages for region, fallback to global defaults."""
    ensure_burden_config_table(cur)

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
            "fica": parse_decimal(row["fica_pct"]),
            "sdi": parse_decimal(row["sdi_pct"]),
            "workman_comp": parse_decimal(row["workman_comp_pct"]),
            "ui": parse_decimal(row["ui_pct"]),
            "futa": parse_decimal(row["futa_pct"]),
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
            "fica": parse_decimal(row["fica_pct"]),
            "sdi": parse_decimal(row["sdi_pct"]),
            "workman_comp": parse_decimal(row["workman_comp_pct"]),
            "ui": parse_decimal(row["ui_pct"]),
            "futa": parse_decimal(row["futa_pct"]),
        }

    return {
        "fica": 0.0765,
        "sdi": 0.0128,
        "workman_comp": 0.0650,
        "ui": 0.0340,
        "futa": 0.0060,
    }


def calculate_wage_rate_fields(base_row, burden_pcts):
    """Calculate all derived wage fields from input-only values + burden config."""
    basic = parse_decimal(base_row.get("basic_hourly_rate"))
    health = parse_decimal(base_row.get("health_welfare"))
    pension = parse_decimal(base_row.get("pension"))
    vacation = parse_decimal(base_row.get("vacation_holiday"))
    other = parse_decimal(base_row.get("other_payments"))
    training = parse_decimal(base_row.get("training"))
    increase = parse_decimal(base_row.get("increase"))

    fringes_subtotal = health + pension + vacation + other + training
    subtotal_straight_ot = basic + fringes_subtotal + increase

    fica = subtotal_straight_ot * burden_pcts["fica"]
    sdi = subtotal_straight_ot * burden_pcts["sdi"]
    # Workers' comp requested base: basic + vacation
    workman_comp = (basic + vacation) * burden_pcts["workman_comp"]
    ui = subtotal_straight_ot * burden_pcts["ui"]
    futa = subtotal_straight_ot * burden_pcts["futa"]

    total_burden = fica + sdi + workman_comp + ui + futa
    total_billable_rate = subtotal_straight_ot + total_burden

    return {
        "fringes_subtotal": _r2(fringes_subtotal),
        "subtotal_straight_ot": _r2(subtotal_straight_ot),
        "fica": _r2(fica),
        "sdi": _r2(sdi),
        "workman_comp": _r2(workman_comp),
        "ui": _r2(ui),
        "futa": _r2(futa),
        "total_burden": _r2(total_burden),
        "total_billable_rate": _r2(total_billable_rate),
    }


def parse_projection_instructions(instructions, defaults):
    """
    Rule-based instruction parser for AI-assist projection.

    Supports patterns like:
    - "4% overall increase"
    - "add $4 to wages and $1.50 to fringes"
    - "same $5.32 predetermined increase"
    """
    text = (instructions or "").strip().lower()

    cfg = {
        "percent_wage": parse_decimal(defaults.get("percent_wage", 0.04)),
        "percent_fringe": parse_decimal(defaults.get("percent_fringe", 0.04)),
        "fixed_wage": parse_decimal(defaults.get("fixed_wage", 0.0)),
        "fixed_fringe_total": parse_decimal(defaults.get("fixed_fringe_total", 0.0)),
        "apply_to_increase": bool(defaults.get("apply_to_increase", True)),
    }

    if not text:
        return cfg

    m_pct = re.search(r"(\d+(?:\.\d+)?)\s*%", text)
    if m_pct:
        pct = parse_decimal(m_pct.group(1)) / 100.0
        if "overall" in text or "all" in text:
            cfg["percent_wage"] = pct
            cfg["percent_fringe"] = pct
        elif "wage" in text or "basic" in text:
            cfg["percent_wage"] = pct
        elif "fringe" in text:
            cfg["percent_fringe"] = pct

    m_fixed_wage = re.search(r"\$\s*(\d+(?:\.\d+)?)\s*(?:to\s*)?(?:wage|wages|basic)", text)
    if m_fixed_wage:
        cfg["fixed_wage"] = parse_decimal(m_fixed_wage.group(1))

    m_fixed_fringe = re.search(r"\$\s*(\d+(?:\.\d+)?)\s*(?:to\s*)?(?:fringe|fringes)", text)
    if m_fixed_fringe:
        cfg["fixed_fringe_total"] = parse_decimal(m_fixed_fringe.group(1))

    m_predetermined = re.search(r"same\s*\$\s*(\d+(?:\.\d+)?)\s*(?:predetermined\s*)?increase", text)
    if m_predetermined:
        cfg["fixed_wage"] = parse_decimal(m_predetermined.group(1))

    return cfg


def _distribute_fringe_delta(base_parts, total_delta):
    keys = ["health_welfare", "pension", "vacation_holiday", "other_payments", "training"]
    values = [parse_decimal(base_parts.get(k)) for k in keys]
    subtotal = sum(values)
    if subtotal <= 0:
        each = total_delta / len(keys)
        return {k: each for k in keys}
    return {k: total_delta * (parse_decimal(base_parts.get(k)) / subtotal) for k in keys}


def project_next_year_row(base_row, cfg):
    basic = parse_decimal(base_row.get("basic_hourly_rate"))
    health = parse_decimal(base_row.get("health_welfare"))
    pension = parse_decimal(base_row.get("pension"))
    vacation = parse_decimal(base_row.get("vacation_holiday"))
    other = parse_decimal(base_row.get("other_payments"))
    training = parse_decimal(base_row.get("training"))
    increase = parse_decimal(base_row.get("increase"))

    # Percentage projection + fixed deltas
    basic_new = basic * (1 + cfg["percent_wage"]) + cfg["fixed_wage"]

    fringe_parts = {
        "health_welfare": health * (1 + cfg["percent_fringe"]),
        "pension": pension * (1 + cfg["percent_fringe"]),
        "vacation_holiday": vacation * (1 + cfg["percent_fringe"]),
        "other_payments": other * (1 + cfg["percent_fringe"]),
        "training": training * (1 + cfg["percent_fringe"]),
    }
    if cfg["fixed_fringe_total"] != 0:
        deltas = _distribute_fringe_delta(
            {
                "health_welfare": health,
                "pension": pension,
                "vacation_holiday": vacation,
                "other_payments": other,
                "training": training,
            },
            cfg["fixed_fringe_total"],
        )
        for k, v in deltas.items():
            fringe_parts[k] += v

    increase_new = increase * (1 + cfg["percent_wage"]) if cfg["apply_to_increase"] else increase

    return {
        "region": normalize_text(base_row.get("region")),
        "sub_area": normalize_text(base_row.get("sub_area")) or None,
        "year": int(parse_decimal(base_row.get("year") or datetime.utcnow().year) + 1),
        "trade": normalize_text(base_row.get("trade") or "Carpenter") or "Carpenter",
        "basic_hourly_rate": _r2(basic_new),
        "health_welfare": _r2(fringe_parts["health_welfare"]),
        "pension": _r2(fringe_parts["pension"]),
        "vacation_holiday": _r2(fringe_parts["vacation_holiday"]),
        "other_payments": _r2(fringe_parts["other_payments"]),
        "training": _r2(fringe_parts["training"]),
        "increase": _r2(increase_new),
    }


def upsert_wage_rate_record(cur, row):
    region = normalize_text(row.get("region"))
    sub_area = normalize_text(row.get("sub_area")) or None
    year = int(parse_decimal(row.get("year") or datetime.utcnow().year))
    trade = normalize_text(row.get("trade") or "Carpenter") or "Carpenter"
    comments = normalize_text(row.get("comments")) or None

    burden = get_active_burden_rates(cur, region)
    calc = calculate_wage_rate_fields(row, burden)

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
        RETURNING id
        """,
        (
            region,
            sub_area,
            year,
            trade,
            _r2(row.get("basic_hourly_rate")),
            _r2(row.get("health_welfare")),
            _r2(row.get("pension")),
            _r2(row.get("vacation_holiday")),
            _r2(row.get("other_payments")),
            _r2(row.get("training")),
            _r2(row.get("increase")),
            calc["fringes_subtotal"],
            calc["subtotal_straight_ot"],
            calc["fica"],
            calc["sdi"],
            calc["workman_comp"],
            calc["ui"],
            calc["futa"],
            calc["total_burden"],
            calc["total_billable_rate"],
            comments,
        ),
    )
    rate_id = int(cur.fetchone()["id"])

    classification = sub_area if sub_area else "default"
    cur.execute(
        """
        INSERT INTO union_wage_rates(location, wage_year, classification, hourly_rate, updated_at)
        VALUES (%s, %s, %s, %s, CURRENT_TIMESTAMP)
        ON CONFLICT (location, wage_year, classification)
        DO UPDATE SET hourly_rate = EXCLUDED.hourly_rate, updated_at = CURRENT_TIMESTAMP
        """,
        (region, year, classification, calc["total_billable_rate"]),
    )

    out = dict(row)
    out.update(calc)
    out["id"] = rate_id
    out["region"] = region
    out["sub_area"] = sub_area
    out["year"] = year
    out["trade"] = trade
    return out


def insert_activity_log(cur, action_type, details, items_created=0, triggered_by="wage-rate-projector"):
    try:
        cur.execute(
            """
            INSERT INTO activity_log (project_id, action_type, details, items_created, triggered_by)
            VALUES (NULL, %s, %s, %s, %s)
            """,
            (action_type, details, int(items_created or 0), triggered_by),
        )
    except Exception:
        # Keep feature non-blocking if activity log insert fails for any reason.
        pass


# ---------------------------------------------------------------------------
# Projection Jobs audit table
# ---------------------------------------------------------------------------

def ensure_projection_jobs_table(cur):
    """Create the projection_jobs audit table if it does not exist."""
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS projection_jobs (
            id              SERIAL PRIMARY KEY,
            triggered_by    VARCHAR(120),
            instructions    TEXT,
            source_ids      JSONB    DEFAULT '[]'::jsonb,
            result_ids      JSONB    DEFAULT '[]'::jsonb,
            row_count       INTEGER  DEFAULT 0,
            status          VARCHAR(20) NOT NULL DEFAULT 'completed',
            error_message   TEXT,
            projection_config JSONB,
            llm_used        BOOLEAN  DEFAULT FALSE,
            llm_explanation TEXT,
            created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """
    )


# ---------------------------------------------------------------------------
# LLM Config table & helpers
# ---------------------------------------------------------------------------

def ensure_llm_config_table(cur):
    """Create the llm_config table if it does not exist."""
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS llm_config (
            id          SERIAL PRIMARY KEY,
            provider    VARCHAR(50)  NOT NULL DEFAULT 'openai',
            api_key     TEXT,
            model       VARCHAR(100) DEFAULT 'gpt-4o-mini',
            base_url    TEXT,
            is_active   BOOLEAN      DEFAULT TRUE,
            created_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
            updated_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
        )
        """
    )


def get_llm_config(cur):
    """Return active LLM config from DB, falling back to environment variables."""
    ensure_llm_config_table(cur)
    cur.execute(
        """
        SELECT provider, api_key, model, base_url
        FROM llm_config
        WHERE is_active = TRUE
        ORDER BY updated_at DESC
        LIMIT 1
        """
    )
    row = cur.fetchone()
    if row and row["api_key"]:
        cfg = dict(row)
        if cfg["provider"] == "grok" and not cfg.get("base_url"):
            cfg["base_url"] = "https://api.x.ai/v1"
        return cfg
    # Fall back to environment variables
    provider = os.getenv("LLM_PROVIDER", "openai")
    api_key = (
        os.getenv("LLM_API_KEY", "")
        or os.getenv("OPENAI_API_KEY", "")
        or os.getenv("GROK_API_KEY", "")
    )
    model = os.getenv("LLM_MODEL", "gpt-4o-mini")
    base_url = os.getenv("LLM_BASE_URL")
    if provider == "grok" and not base_url:
        base_url = "https://api.x.ai/v1"
    return {"provider": provider, "api_key": api_key, "model": model, "base_url": base_url}


def call_llm_for_projection(instructions, base_rows, llm_cfg):
    """
    Call an OpenAI-compatible LLM to parse instructions into a projection_config.
    Works with OpenAI (gpt-4o-mini, gpt-4o, …) and Grok/xAI (grok-beta).
    Returns (cfg_dict, explanation_str).  Raises on any failure.
    """
    if not llm_cfg or not llm_cfg.get("api_key"):
        raise ValueError("LLM API key not configured")
    base_url = (llm_cfg.get("base_url") or "https://api.openai.com/v1").rstrip("/")
    model = llm_cfg.get("model") or "gpt-4o-mini"

    sample = base_rows[:3] if base_rows else []
    sample_text = "\n".join(
        f"  - {r.get('region')}/{r.get('sub_area') or 'default'}/{r.get('trade')}: "
        f"basic=${r.get('basic_hourly_rate')}, total=${r.get('total_billable_rate', '?')}"
        for r in sample
    )

    system_prompt = (
        "You are a wage rate projection assistant for a construction CRM. "
        "Parse the user's instruction about projecting next-year wage rates "
        "and return a structured JSON configuration object with ONLY these fields:\n"
        "{\n"
        '  "percent_wage": <float 0-1, e.g. 0.04 for 4%>,\n'
        '  "percent_fringe": <float 0-1>,\n'
        '  "fixed_wage": <float, dollar amount to add to basic hourly rate>,\n'
        '  "fixed_fringe_total": <float, dollar amount distributed across fringes>,\n'
        '  "apply_to_increase": <boolean>,\n'
        '  "explanation": <string, 1 sentence describing interpretation>\n'
        "}\n"
        "Rules: percent values are 0-1 decimals. "
        "If 'overall' or 'all' is mentioned, set both percent fields the same. "
        "Default unmentioned numeric fields to 0, booleans to true. "
        "Return only valid JSON — no markdown fences."
    )
    user_prompt = (
        f"Instruction: {instructions}\n\n"
        f"Current rate samples:\n{sample_text or '(none)'}\n\n"
        "Return only the JSON object."
    )

    payload_bytes = json.dumps(
        {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0.1,
            "max_tokens": 400,
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        f"{base_url}/chat/completions",
        data=payload_bytes,
        headers={
            "Authorization": f"Bearer {llm_cfg['api_key']}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise ValueError(
            f"LLM API error {exc.code}: {exc.read().decode('utf-8', errors='replace')[:300]}"
        )

    content = body["choices"][0]["message"]["content"].strip()
    content = re.sub(r"^```(?:json)?\s*", "", content)
    content = re.sub(r"\s*```$", "", content.strip())

    parsed = json.loads(content)
    cfg = {
        "percent_wage": float(parsed.get("percent_wage", 0.04)),
        "percent_fringe": float(parsed.get("percent_fringe", 0.04)),
        "fixed_wage": float(parsed.get("fixed_wage", 0.0)),
        "fixed_fringe_total": float(parsed.get("fixed_fringe_total", 0.0)),
        "apply_to_increase": bool(parsed.get("apply_to_increase", True)),
    }
    explanation = str(parsed.get("explanation", ""))
    return cfg, explanation


def resolve_projection_config(instructions, defaults, llm_cfg=None, base_rows=None):
    """
    Resolve projection config from instructions.
    Tries LLM first if configured; silently falls back to rule-based regex on any LLM failure.
    Returns (cfg, llm_used_bool, llm_explanation_str).
    """
    text = (instructions or "").strip()
    if llm_cfg and llm_cfg.get("api_key") and text:
        try:
            cfg, explanation = call_llm_for_projection(text, base_rows or [], llm_cfg)
            return cfg, True, explanation
        except Exception:
            pass  # Fall through to rule-based
    cfg = parse_projection_instructions(text, defaults)
    return cfg, False, ""


def validate_csv_rows(parsed_rows):
    """
    Validate parsed CSV rows.
    Returns a list of dicts: {row: int, field: str, error: str}.
    """
    errors = []
    for i, row in enumerate(parsed_rows):
        row_num = i + 2  # +1 for 1-based, +1 for header
        if not normalize_text(row.get("region")):
            errors.append({"row": row_num, "field": "region", "error": "region is required"})
        bhr = row.get("basic_hourly_rate")
        try:
            v = float(str(bhr or "0").replace(",", ""))
            if v < 0:
                errors.append({"row": row_num, "field": "basic_hourly_rate",
                               "error": f"basic_hourly_rate must be >= 0, got {v}"})
        except (TypeError, ValueError):
            errors.append({"row": row_num, "field": "basic_hourly_rate",
                           "error": f"basic_hourly_rate must be a number, got '{bhr}'"})
        yr = row.get("year")
        try:
            y = int(float(str(yr or datetime.utcnow().year)))
            if not (2000 <= y <= 2100):
                errors.append({"row": row_num, "field": "year",
                               "error": f"year {y} seems out of range (2000-2100)"})
        except (TypeError, ValueError):
            errors.append({"row": row_num, "field": "year",
                           "error": f"year must be a 4-digit integer, got '{yr}'"})
    return errors


# ---------------------------------------------------------------------------
# County → wage-rate region resolver
# ---------------------------------------------------------------------------

def _normalize_county(raw: str) -> str:
    """Lowercase, strip whitespace, drop trailing 'county' suffix."""
    s = raw.lower().strip()
    s = re.sub(r'\s+county\s*$', '', s).strip()
    return s


def resolve_county_to_region(cur, county_input: str, wage_year: int):
    """
    Resolve a county name (any case, with or without ' County') to
    (region, sub_area) using the county_wage_mapping table.

    Returns (region, sub_area) if found, else (None, None).
    Falls back to the most recent mapping when an exact year match
    is not present (handles forward-year look-ups).
    """
    if not county_input:
        return None, None

    normalized = _normalize_county(county_input)

    # Try exact year first, then the closest earlier year
    cur.execute(
        """
        SELECT region, sub_area
        FROM county_wage_mapping
        WHERE LOWER(county_name) = %s
          AND state_abbrev = 'CA'
          AND effective_year <= %s
        ORDER BY effective_year DESC
        LIMIT 1
        """,
        (normalized, wage_year),
    )
    row = cur.fetchone()
    if row:
        return row["region"], row["sub_area"]
    return None, None


def find_job_cost_code_id(cur, code_or_title):
    value = normalize_text(code_or_title)
    if not value:
        return None

    cur.execute(
        """
        SELECT id
        FROM job_cost_codes
        WHERE LOWER(code) = LOWER(%s)
           OR LOWER(title) = LOWER(%s)
        LIMIT 1
        """,
        (value, value),
    )
    found = cur.fetchone()
    return int(found["id"]) if found else None


def get_union_wage_rate(cur, location, year, classification="default"):
    loc = normalize_text(location)
    wage_year = int(year or datetime.utcnow().year)
    class_name = normalize_text(classification).lower() or "default"

    # ── Step 1: county-name resolution ──────────────────────────────────
    # If the caller passes a county name (e.g. "Los Angeles", "Sacramento"),
    # map it to the correct region + sub_area before looking up the rate.
    if loc:
        try:
            ensure_county_wage_mapping_table(cur)
            c_region, c_sub = resolve_county_to_region(cur, loc, wage_year)
        except Exception:
            c_region, c_sub = None, None

        if c_region:
            c_class = (c_sub or "default").lower()
            cur.execute(
                """
                SELECT hourly_rate
                FROM union_wage_rates
                WHERE LOWER(location) = LOWER(%s)
                                    AND wage_year <= %s
                  AND LOWER(classification) = %s
                                ORDER BY wage_year DESC
                LIMIT 1
                """,
                (c_region, wage_year, c_class),
            )
            row = cur.fetchone()
            if row:
                return parse_decimal(row["hourly_rate"]), None

            # county resolved but no rate stored yet – fall through to direct

    # ── Step 2: direct region/location lookup (original logic) ──────────
    if loc:
        cur.execute(
            """
            SELECT hourly_rate
            FROM union_wage_rates
            WHERE LOWER(location) = LOWER(%s)
                            AND wage_year <= %s
              AND LOWER(classification) = LOWER(%s)
                        ORDER BY wage_year DESC
            LIMIT 1
            """,
            (loc, wage_year, class_name),
        )
        row = cur.fetchone()
        if row:
            return parse_decimal(row["hourly_rate"]), None

        cur.execute(
            """
            SELECT hourly_rate
            FROM union_wage_rates
            WHERE LOWER(location) = LOWER(%s)
                            AND wage_year <= %s
              AND LOWER(classification) = 'default'
                        ORDER BY wage_year DESC
            LIMIT 1
            """,
            (loc, wage_year),
        )
        row = cur.fetchone()
        if row:
            return parse_decimal(row["hourly_rate"]), f"No '{class_name}' wage found; used default for {loc} {wage_year}."

    # ── Step 3: state-based fallback (e.g. "Seattle, WA" → "Washington") ──────
    extracted = _extract_state_abbrev(loc or "") if loc else None
    if extracted and extracted in _STATE_TO_REGION:
        fb_region = _STATE_TO_REGION[extracted]
        cur.execute(
            """
            SELECT hourly_rate
            FROM union_wage_rates
            WHERE LOWER(location) = LOWER(%s)
              AND wage_year <= %s
              AND LOWER(classification) = 'default'
            ORDER BY wage_year DESC
            LIMIT 1
            """,
            (fb_region, wage_year),
        )
        row = cur.fetchone()
        if row:
            return parse_decimal(row["hourly_rate"]), f"Resolved '{loc}' via state {extracted} → {fb_region}."

    cur.execute(
        """
        SELECT hourly_rate, location, wage_year
        FROM union_wage_rates
                WHERE wage_year <= %s
          AND LOWER(classification) = 'default'
                ORDER BY wage_year DESC, location ASC
        LIMIT 1
        """,
        (wage_year,),
    )
    row = cur.fetchone()
    if row:
        return parse_decimal(row["hourly_rate"]), f"No wage found for {loc or 'location not provided'}; used {row['location']} {row['wage_year']} default."

    return 0.0, f"No union wage configured for {loc or 'unknown location'} {wage_year}; labor cost defaulted to 0."


def get_internal_material_pricing(cur, description, cost_code=None, product_number=None):
    """Return internal pricing match with unit_cost and labor-per (hrs per unit)."""
    desc = normalize_text(description)
    code = normalize_text(cost_code)
    prod = normalize_text(product_number)
    if not desc and not code and not prod:
        return None

    # 1) Product-number exact match (best signal for takeoffs)
    if prod:
        prod_compact = re.sub(r"[^a-z0-9]", "", prod.lower())
        prod_tail = re.sub(r"^[a-z]+", "", prod_compact)
        if not prod_tail:
            prod_tail = prod_compact
        cur.execute(
            """
            SELECT unit_cost, estimated_install_time_hours
            FROM materials
            WHERE is_active = TRUE
              AND (
                   LOWER(COALESCE(manufacturer_part_number, '')) = LOWER(%s)
                OR LOWER(COALESCE(item_code, '')) = LOWER(%s)
                OR LOWER(COALESCE(item_code, '')) LIKE LOWER(%s)
                                OR LOWER(REGEXP_REPLACE(COALESCE(manufacturer_part_number, ''), '[^a-z0-9]', '', 'g')) = %s
                                OR LOWER(REGEXP_REPLACE(COALESCE(item_code, ''), '[^a-z0-9]', '', 'g')) = %s
                                OR LOWER(COALESCE(manufacturer_part_number, '')) LIKE LOWER(%s)
              )
            ORDER BY unit_cost DESC
            LIMIT 1
            """,
            (prod, prod, f"%-{prod}", prod_compact, prod_compact, f"%{prod_tail}%"),
        )
        row = cur.fetchone()
        if row:
            return {
                "unit_cost": parse_decimal(row["unit_cost"]),
                "labor_per": parse_decimal(row.get("estimated_install_time_hours")),
            }

    if code:
        cur.execute(
            """
            SELECT unit_cost, estimated_install_time_hours
            FROM materials
            WHERE is_active = TRUE
              AND COALESCE(cost_code, '') ILIKE %s
              AND (
                COALESCE(item_name, '') ILIKE %s
                OR COALESCE(description, '') ILIKE %s
              )
            ORDER BY unit_cost DESC
            LIMIT 1
            """,
            (code, f"%{desc}%", f"%{desc}%"),
        )
        row = cur.fetchone()
        if row:
            return {
                "unit_cost": parse_decimal(row["unit_cost"]),
                "labor_per": parse_decimal(row.get("estimated_install_time_hours")),
            }

    cur.execute(
        """
        SELECT unit_cost, estimated_install_time_hours
        FROM materials
        WHERE is_active = TRUE
          AND (
            COALESCE(item_name, '') ILIKE %s
            OR COALESCE(description, '') ILIKE %s
          )
        ORDER BY unit_cost DESC
        LIMIT 1
        """,
        (f"%{desc}%", f"%{desc}%"),
    )
    row = cur.fetchone()
    if row:
        return {
            "unit_cost": parse_decimal(row["unit_cost"]),
            "labor_per": parse_decimal(row.get("estimated_install_time_hours")),
        }
    return None


def get_internal_material_cost(cur, description, cost_code=None):
    """Backward-compatible wrapper returning only unit cost."""
    found = get_internal_material_pricing(cur, description, cost_code=cost_code, product_number=None)
    if found:
        return parse_decimal(found.get("unit_cost"))
    return None


def merge_duplicate_import_rows(rows):
    merged = {}
    for row in rows:
        key = (
            normalize_text(row.get("description")).lower(),
            normalize_text(row.get("resource_type") or "other").lower(),
            normalize_text(row.get("uom") or "EA").upper(),
            int(row.get("job_cost_code_id") or 0),
        )
        if key not in merged:
            merged[key] = dict(row)
            continue

        target = merged[key]
        target["quantity"] = parse_decimal(target.get("quantity")) + parse_decimal(row.get("quantity"))
        target["hours"] = parse_decimal(target.get("hours")) + parse_decimal(row.get("hours"))
        target["extended_cost"] = parse_decimal(target.get("extended_cost")) + parse_decimal(row.get("extended_cost"))
        target["extended_sell"] = parse_decimal(target.get("extended_sell")) + parse_decimal(row.get("extended_sell"))
        target["labor_cost"] = parse_decimal(target.get("labor_cost")) + parse_decimal(row.get("labor_cost"))
        target["material_cost"] = parse_decimal(target.get("material_cost")) + parse_decimal(row.get("material_cost"))
        if target.get("labor_per") in (None, "") and row.get("labor_per") not in (None, ""):
            target["labor_per"] = row.get("labor_per")

    normalized = []
    for idx, row in enumerate(merged.values()):
        qty = parse_decimal(row.get("quantity"))
        ext_cost = parse_decimal(row.get("extended_cost"))
        ext_sell = parse_decimal(row.get("extended_sell"))
        row["unit_cost"] = round((ext_cost / qty), 2) if qty > 0 else parse_decimal(row.get("unit_cost"))
        row["unit_sell"] = round((ext_sell / qty), 2) if qty > 0 else parse_decimal(row.get("unit_sell"))
        labor_per = parse_decimal(row.get("labor_per"))
        if labor_per > 0:
            row["labor_calc"] = f"{round(qty, 4)} x {round(labor_per, 4)} = {round(qty * labor_per, 2)}"
        row["order_index"] = idx
        normalized.append(row)

    return normalized


def compute_total(base_amount, contingency_percent, overhead_percent, profit_percent):
    base = parse_decimal(base_amount)
    contingency = parse_decimal(contingency_percent)
    overhead = parse_decimal(overhead_percent)
    profit = parse_decimal(profit_percent)

    return round(base * (1 + contingency / 100 + overhead / 100 + profit / 100), 2)


def normalize_estimate_payload_for_compare(estimate, items_override=None):
    """Build a stable subset used to detect meaningful estimate changes."""
    items_source = items_override if items_override is not None else (estimate.get("items") or [])
    normalized_items = []
    for idx, item in enumerate(items_source):
        normalized_items.append(
            {
                "item_number": normalize_text(item.get("item_number")),
                "description": normalize_text(item.get("description")),
                "quantity": round(parse_decimal(item.get("quantity")), 4),
                "hours": round(parse_decimal(item.get("hours")), 2),
                "uom": normalize_text(item.get("uom") or "EA"),
                "unit_cost": round(parse_decimal(item.get("unit_cost")), 2),
                "markup_percent": round(parse_decimal(item.get("markup_percent")), 2),
                "job_cost_code_id": int(item.get("job_cost_code_id")) if item.get("job_cost_code_id") not in (None, "") else None,
                "resource_type": normalize_text(item.get("resource_type") or "other").lower(),
                "planswift_type": normalize_text(item.get("planswift_type")),
                "planswift_name": normalize_text(item.get("planswift_name")),
                "planswift_location": normalize_text(item.get("planswift_location")),
                "drawing_label": normalize_text(item.get("drawing_label")),
                "source_item": normalize_text(item.get("source_item")),
                "product_number": normalize_text(item.get("product_number")),
                "division": normalize_text(item.get("division")),
                "notes": normalize_text(item.get("notes")),
                "order_index": int(item.get("order_index")) if item.get("order_index") not in (None, "") else idx,
            }
        )

    return {
        "estimate_number": normalize_text(estimate.get("estimate_number")),
        "title": normalize_text(estimate.get("title")),
        "due_date": normalize_text(parse_date(estimate.get("due_date")) or ""),
        "submission_state": normalize_text(estimate.get("submission_state") or "DRAFT").upper(),
        "outcome_state": normalize_text(estimate.get("outcome_state") or "PENDING").upper(),
        "submission_date": normalize_text(parse_date(estimate.get("submission_date")) or ""),
        "estimator": normalize_text(estimate.get("estimator")),
        "estimate_date": normalize_text(parse_date(estimate.get("estimate_date")) or ""),
        "overall_markup_percent": round(parse_decimal(estimate.get("overall_markup_percent")), 2),
        "material_markup_percent": round(parse_decimal(estimate.get("material_markup_percent")), 2),
        "labor_markup_percent": round(parse_decimal(estimate.get("labor_markup_percent")), 2),
        "subcontractor_markup_percent": round(parse_decimal(estimate.get("subcontractor_markup_percent")), 2),
        "equipment_markup_percent": round(parse_decimal(estimate.get("equipment_markup_percent")), 2),
        "other_markup_percent": round(parse_decimal(estimate.get("other_markup_percent")), 2),
        "contingency_percent": round(parse_decimal(estimate.get("contingency_percent")), 2),
        "overhead_percent": round(parse_decimal(estimate.get("overhead_percent")), 2),
        "profit_percent": round(parse_decimal(estimate.get("profit_percent")), 2),
        "tax_rate_percent": round(parse_decimal(estimate.get("tax_rate_percent")), 2),
        "tax_area_name": normalize_text(estimate.get("tax_area_name")),
        "tax_apply_material": 1 if parse_decimal(estimate.get("tax_apply_material")) > 0 else 0,
        "tax_apply_labor": 1 if parse_decimal(estimate.get("tax_apply_labor")) > 0 else 0,
        "tax_apply_subcontractor": 1 if parse_decimal(estimate.get("tax_apply_subcontractor")) > 0 else 0,
        "tax_apply_equipment": 1 if parse_decimal(estimate.get("tax_apply_equipment")) > 0 else 0,
        "tax_apply_other": 1 if parse_decimal(estimate.get("tax_apply_other")) > 0 else 0,
        "scope_of_work": normalize_text(estimate.get("scope_of_work")),
        "exclusions": normalize_text(estimate.get("exclusions")),
        "assumptions": normalize_text(estimate.get("assumptions")),
        "notes": normalize_text(estimate.get("notes")),
        "install_location": normalize_text(estimate.get("install_location")),
        "install_year": int(estimate.get("install_year") or datetime.utcnow().year),
        "items": normalized_items,
    }


@estimates.route("", methods=["GET"])
@cross_origin()
def list_estimates():
    """Get all estimates with optional filtering."""
    try:
        submission_state = request.args.get("submission_state")
        project_id = request.args.get("project_id")

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        query = "SELECT * FROM estimates WHERE 1=1"
        params = []

        if submission_state:
            query += " AND submission_state = %s"
            params.append(submission_state)
        if project_id:
            query += " AND project_id = %s"
            params.append(project_id)

        query += " ORDER BY created_at DESC"

        cursor.execute(query, params)
        estimates_list = [dict(row) for row in cursor.fetchall()]

        cursor.close()
        conn.close()

        return jsonify({"success": True, "data": estimates_list, "count": len(estimates_list)}), 200

    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


# ---------------------------------------------------------------------------
# Markup Defaults  (Tools / Resources → Markups page)
# ---------------------------------------------------------------------------

_MARKUP_KEYS = [
    "overall_markup_percent",
    "material_markup_percent",
    "labor_markup_percent",
    "subcontractor_markup_percent",
    "equipment_markup_percent",
    "other_markup_percent",
    "contingency_percent",
    "overhead_percent",
    "profit_percent",
    "tax_rate_percent",
    "tax_apply_material",
    "tax_apply_labor",
    "tax_apply_subcontractor",
    "tax_apply_equipment",
    "tax_apply_other",
]
_MARKUP_TEXT_KEYS = [
    "tax_area_name",
]
_MARKUP_DEFAULT_VALUE = 30.0
_MARKUP_DEFAULTS = {
    "overall_markup_percent": 30.0,
    "material_markup_percent": 30.0,
    "labor_markup_percent": 30.0,
    "subcontractor_markup_percent": 30.0,
    "equipment_markup_percent": 30.0,
    "other_markup_percent": 30.0,
    "contingency_percent": 0.0,
    "overhead_percent": 0.0,
    "profit_percent": 0.0,
    "tax_rate_percent": 0.0,
    "tax_apply_material": 1.0,
    "tax_apply_labor": 0.0,
    "tax_apply_subcontractor": 0.0,
    "tax_apply_equipment": 0.0,
    "tax_apply_other": 0.0,
}
_MARKUP_TEXT_DEFAULTS = {
    "tax_area_name": "",
}
_ITEM_MARKUP_KEYS = [
    "overall_markup_percent",
    "material_markup_percent",
    "labor_markup_percent",
    "subcontractor_markup_percent",
    "equipment_markup_percent",
    "other_markup_percent",
]


def _tax_flag(estimate, key):
    return parse_decimal((estimate or {}).get(key)) > 0


def _tax_applies(estimate, resource_type):
    rt = normalize_text(resource_type or "other").lower()
    if rt == "material":
        return _tax_flag(estimate, "tax_apply_material")
    if rt == "labor":
        return _tax_flag(estimate, "tax_apply_labor")
    if rt == "subcontractor":
        return _tax_flag(estimate, "tax_apply_subcontractor")
    if rt == "equipment":
        return _tax_flag(estimate, "tax_apply_equipment")
    return _tax_flag(estimate, "tax_apply_other")


def calculate_tax_amount_for_items(items, estimate):
    rate = parse_decimal((estimate or {}).get("tax_rate_percent"))
    if rate <= 0:
        return 0.0
    taxable_subtotal = 0.0
    for item in items or []:
        if not _tax_applies(estimate, item.get("resource_type")):
            continue
        taxable_subtotal += parse_decimal(item.get("extended_sell"))
    return round(taxable_subtotal * (rate / 100), 2)


def _ensure_markup_defaults_table(cursor):
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS markup_defaults (
            key   TEXT PRIMARY KEY,
            value NUMERIC(8,2) NOT NULL DEFAULT 0,
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )
        """
    )
    # Seed any missing keys with 30%
    for k in _MARKUP_KEYS:
        cursor.execute(
            """
            INSERT INTO markup_defaults (key, value)
            VALUES (%s, %s)
            ON CONFLICT (key) DO NOTHING
            """,
            (k, _MARKUP_DEFAULTS.get(k, _MARKUP_DEFAULT_VALUE)),
        )


def _ensure_markup_text_defaults_table(cursor):
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS markup_text_defaults (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL DEFAULT '',
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )
        """
    )
    for k in _MARKUP_TEXT_KEYS:
        cursor.execute(
            """
            INSERT INTO markup_text_defaults (key, value)
            VALUES (%s, %s)
            ON CONFLICT (key) DO NOTHING
            """,
            (k, _MARKUP_TEXT_DEFAULTS.get(k, "")),
        )


def _get_markup_defaults(cursor):
    _ensure_markup_defaults_table(cursor)
    _ensure_markup_text_defaults_table(cursor)
    cursor.execute("SELECT key, value FROM markup_defaults WHERE key = ANY(%s)", (_MARKUP_KEYS,))
    rows = cursor.fetchall()
    data = {row["key"]: float(row["value"]) for row in rows}
    for key in _MARKUP_KEYS:
        data.setdefault(key, _MARKUP_DEFAULTS.get(key, _MARKUP_DEFAULT_VALUE))
    cursor.execute("SELECT key, value FROM markup_text_defaults WHERE key = ANY(%s)", (_MARKUP_TEXT_KEYS,))
    text_rows = cursor.fetchall()
    text_data = {row["key"]: normalize_text(row["value"]) for row in text_rows}
    for key in _MARKUP_TEXT_KEYS:
        data[key] = text_data.get(key, _MARKUP_TEXT_DEFAULTS.get(key, ""))
    return data


def _apply_default_estimate_markups(record, defaults):
    next_record = dict(record or {})
    for key in _MARKUP_KEYS:
        if next_record.get(key) is None:
            next_record[key] = defaults.get(key, _MARKUP_DEFAULTS.get(key, _MARKUP_DEFAULT_VALUE))
    for key in _MARKUP_TEXT_KEYS:
        if next_record.get(key) is None:
            next_record[key] = defaults.get(key, _MARKUP_TEXT_DEFAULTS.get(key, ""))
    if all(parse_decimal(next_record.get(key)) == 0 for key in _ITEM_MARKUP_KEYS):
        for key in _ITEM_MARKUP_KEYS:
            next_record[key] = defaults.get(key, _MARKUP_DEFAULT_VALUE)
    return next_record


def _hydrate_item_markup(item, estimate):
    next_item = dict(item or {})
    qty = parse_decimal(next_item.get("quantity"))
    unit_cost = parse_decimal(next_item.get("unit_cost"))
    line_markup = resolve_item_markup(
        next_item,
        estimate.get("overall_markup_percent"),
        estimate.get("material_markup_percent"),
        estimate.get("labor_markup_percent"),
        estimate.get("subcontractor_markup_percent"),
        estimate.get("equipment_markup_percent"),
        estimate.get("other_markup_percent"),
    )
    unit_sell = unit_cost * (1 + (line_markup / 100))
    next_item["extended_cost"] = round(qty * unit_cost, 2)
    next_item["markup_percent"] = round(line_markup, 2)
    next_item["unit_sell"] = round(unit_sell, 2)
    next_item["extended_sell"] = round(qty * unit_sell, 2)
    return next_item


@estimates.route("/markup-defaults", methods=["GET"])
@cross_origin()
def get_markup_defaults():
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_markup_defaults_table(cursor)
        _ensure_markup_text_defaults_table(cursor)
        conn.commit()
        data = _get_markup_defaults(cursor)
        return jsonify({"success": True, "data": data})
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "error": str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@estimates.route("/markup-defaults", methods=["PUT"])
@cross_origin()
def save_markup_defaults():
    conn = None
    cursor = None
    try:
        payload = request.json or {}
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_markup_defaults_table(cursor)
        _ensure_markup_text_defaults_table(cursor)
        for k in _MARKUP_KEYS:
            if k in payload:
                val = float(payload[k]) if payload[k] not in (None, "") else 0.0
                cursor.execute(
                    """
                    INSERT INTO markup_defaults (key, value, updated_at)
                    VALUES (%s, %s, NOW())
                    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                    """,
                    (k, val),
                )
        for k in _MARKUP_TEXT_KEYS:
            if k in payload:
                val = normalize_text(payload.get(k))
                cursor.execute(
                    """
                    INSERT INTO markup_text_defaults (key, value, updated_at)
                    VALUES (%s, %s, NOW())
                    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                    """,
                    (k, val),
                )
        conn.commit()
        data = _get_markup_defaults(cursor)
        return jsonify({"success": True, "data": data, "message": "Markup defaults saved."})
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "error": str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@estimates.route("/wage-rates", methods=["GET"])
@cross_origin()
def list_wage_rates():
    try:
        region = (request.args.get("region") or "").strip()
        wage_year = request.args.get("year")
        trade = (request.args.get("trade") or "").strip()

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_wage_rates_table(cursor)

        params = []
        query = """
            SELECT id, region, sub_area, wage_year AS year, trade,
                   basic_hourly_rate, health_welfare, pension, vacation_holiday,
                   other_payments, training, increase, fringes_subtotal,
                   subtotal_straight_ot, fica, sdi, workman_comp, ui, futa,
                   total_burden, total_billable_rate, comments, created_at, updated_at
            FROM wage_rates
            WHERE 1=1
        """

        if region:
            query += " AND region ILIKE %s"
            params.append(region)
        if wage_year:
            query += " AND wage_year = %s"
            params.append(int(wage_year))
        if trade:
            query += " AND trade ILIKE %s"
            params.append(trade)

        query += " ORDER BY region ASC, sub_area ASC NULLS FIRST, wage_year DESC"

        cursor.execute(query, params)
        rows = [dict(row) for row in cursor.fetchall()]

        cursor.close()
        conn.close()

        return jsonify({"success": True, "data": rows, "count": len(rows)}), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/wage-rates/project-next-year", methods=["POST"])
@cross_origin()
def project_next_year_wage_rates():
    """
    Preview projected next-year wage rates.

    Accepts:
      - base_records: [rows]
      - or source_ids: [wage_rate_ids]
      - or csv_text: simplified CSV (input-only fields)

    Optional:
      - instructions: natural language rule text
      - projection_config: {
            percent_wage, percent_fringe, fixed_wage, fixed_fringe_total, apply_to_increase
        }

    Returns projected rows with old/new diff payloads. No DB writes.
    """
    conn = None
    cursor = None
    try:
        payload = request.json or {}
        base_records = payload.get("base_records") or []
        source_ids = payload.get("source_ids") or []
        csv_text = payload.get("csv_text") or ""
        instructions = payload.get("instructions") or ""
        projection_config = payload.get("projection_config") or {}

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_wage_rates_table(cursor)
        ensure_burden_config_table(cursor)

        # Build base record list from IDs
        if (not base_records) and source_ids:
            cursor.execute(
                """
                SELECT id, region, sub_area, wage_year AS year, trade,
                       basic_hourly_rate, health_welfare, pension, vacation_holiday,
                       other_payments, training, increase,
                       comments
                FROM wage_rates
                WHERE id = ANY(%s)
                ORDER BY region, sub_area NULLS FIRST, wage_year DESC
                """,
                (source_ids,),
            )
            base_records = [dict(r) for r in cursor.fetchall()]

        # Build base records from CSV text if provided
        csv_validation_errors: list = []
        if csv_text and not base_records:
            # Validate required headers first
            try:
                header_reader = csv.reader(io.StringIO(csv_text))
                headers = [h.strip().lower() for h in next(header_reader)]
                missing = [c for c in ("region", "basic_hourly_rate") if c not in headers]
                if missing:
                    return jsonify({
                        "success": False,
                        "error": f"CSV missing required column(s): {', '.join(missing)}",
                        "validation_errors": [
                            {"row": 1, "field": c, "error": f"Column '{c}' is required"} for c in missing
                        ],
                    }), 400
            except StopIteration:
                return jsonify({"success": False, "error": "CSV is empty"}), 400

            reader = csv.DictReader(io.StringIO(csv_text))
            parsed = []
            for row in reader:
                parsed.append(
                    {
                        "region": normalize_text(row.get("region")),
                        "sub_area": normalize_text(row.get("sub_area")) or None,
                        "year": int(parse_decimal(row.get("year") or datetime.utcnow().year)),
                        "trade": normalize_text(row.get("trade") or "Carpenter") or "Carpenter",
                        "basic_hourly_rate": parse_decimal(row.get("basic_hourly_rate")),
                        "health_welfare": parse_decimal(row.get("health_welfare")),
                        "pension": parse_decimal(row.get("pension")),
                        "vacation_holiday": parse_decimal(row.get("vacation_holiday")),
                        "other_payments": parse_decimal(row.get("other_payments")),
                        "training": parse_decimal(row.get("training")),
                        "increase": parse_decimal(row.get("increase")),
                        "comments": normalize_text(row.get("comments")) or None,
                    }
                )
            csv_validation_errors = validate_csv_rows(parsed)
            hard_errors = [e for e in csv_validation_errors if e["field"] in ("region", "basic_hourly_rate")]
            if hard_errors:
                return jsonify({
                    "success": False,
                    "error": "CSV validation failed — fix the highlighted errors and re-upload.",
                    "validation_errors": csv_validation_errors,
                }), 400
            base_records = [r for r in parsed if normalize_text(r.get("region"))]

        if not base_records:
            return jsonify({"success": False, "error": "Provide base_records, source_ids, or csv_text"}), 400

        # Resolve projection config via LLM (if configured) or rule-based fallback
        llm_cfg_val = get_llm_config(cursor)
        cfg, llm_used, llm_explanation = resolve_projection_config(
            instructions, projection_config, llm_cfg_val, base_records
        )

        projected = []
        for base in base_records:
            p = project_next_year_row(base, cfg)
            burden = get_active_burden_rates(cursor, p["region"])
            calc = calculate_wage_rate_fields(p, burden)

            old_calc = calculate_wage_rate_fields(base, get_active_burden_rates(cursor, normalize_text(base.get("region"))))
            audit_note = (
                f"Projected from {int(parse_decimal(base.get('year') or datetime.utcnow().year))} "
                f"using AI assist. instructions='{instructions or 'default projection'}'"
            )

            preview_row = {
                **p,
                **calc,
                "audit_note": audit_note,
                "projected_from": {
                    "id": base.get("id"),
                    "year": int(parse_decimal(base.get("year") or datetime.utcnow().year)),
                    "region": normalize_text(base.get("region")),
                    "sub_area": normalize_text(base.get("sub_area")) or None,
                    "trade": normalize_text(base.get("trade") or "Carpenter") or "Carpenter",
                    "basic_hourly_rate": _r2(base.get("basic_hourly_rate")),
                    "health_welfare": _r2(base.get("health_welfare")),
                    "pension": _r2(base.get("pension")),
                    "vacation_holiday": _r2(base.get("vacation_holiday")),
                    "other_payments": _r2(base.get("other_payments")),
                    "training": _r2(base.get("training")),
                    "increase": _r2(base.get("increase")),
                    **old_calc,
                },
            }
            projected.append(preview_row)

        return jsonify(
            {
                "success": True,
                "count": len(projected),
                "projection_config": cfg,
                "llm_used": llm_used,
                "llm_explanation": llm_explanation,
                "validation_errors": csv_validation_errors,
                "data": projected,
            }
        ), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@estimates.route("/wage-rates/bulk-upsert-projected", methods=["POST"])
@cross_origin()
def bulk_upsert_projected_wage_rates():
    """Persist projected rows after user confirmation from preview."""
    conn = None
    cursor = None
    try:
        payload = request.json or {}
        rows = payload.get("rows") or []
        triggered_by = normalize_text(payload.get("triggered_by") or "wage-rate-projector")
        instructions = normalize_text(payload.get("instructions"))
        source_ids = payload.get("source_ids") or []
        llm_used = bool(payload.get("llm_used", False))
        llm_explanation = normalize_text(payload.get("llm_explanation") or "")
        projection_config_payload = payload.get("projection_config") or {}

        if not isinstance(rows, list) or not rows:
            return jsonify({"success": False, "error": "rows is required and must be a non-empty list"}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_wage_rates_table(cursor)
        ensure_estimate_tables(cursor)
        ensure_burden_config_table(cursor)
        ensure_projection_jobs_table(cursor)

        saved = []
        for row in rows:
            comments = normalize_text(row.get("comments"))
            audit_note = normalize_text(row.get("audit_note"))
            row["comments"] = (comments + " | " + audit_note).strip(" |") if audit_note else (comments or None)
            saved.append(upsert_wage_rate_record(cursor, row))

        result_ids = [int(r.get("id", 0)) for r in saved if r.get("id")]

        # Write projection_jobs audit record
        cursor.execute(
            """
            INSERT INTO projection_jobs (
                triggered_by, instructions, source_ids, result_ids,
                row_count, status, projection_config, llm_used, llm_explanation
            ) VALUES (%s, %s, %s::jsonb, %s::jsonb, %s, 'completed', %s::jsonb, %s, %s)
            RETURNING id
            """,
            (
                triggered_by,
                instructions or None,
                json.dumps(source_ids),
                json.dumps(result_ids),
                len(saved),
                json.dumps(projection_config_payload),
                llm_used,
                llm_explanation or None,
            ),
        )
        projection_job_id = int(cursor.fetchone()["id"])

        insert_activity_log(
            cursor,
            action_type="wage_rate_projection",
            details=f"Projected and saved {len(saved)} wage rate rows. instructions='{instructions or 'default'}'",
            items_created=len(saved),
            triggered_by=triggered_by,
        )

        conn.commit()
        return jsonify({"success": True, "count": len(saved), "projection_job_id": projection_job_id, "data": saved}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "error": str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@estimates.route("/wage-rates/csv-template", methods=["GET"])
@cross_origin()
def download_csv_template():
    """Return a ready-to-fill CSV template for wage rate projection uploads."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "region", "sub_area", "year", "trade",
        "basic_hourly_rate", "health_welfare", "pension", "vacation_holiday",
        "other_payments", "training", "increase", "comments",
    ])
    writer.writerow([
        "LARiverside", "", 2026, "Carpenter",
        55.00, 18.50, 14.00, 8.00, 1.00, 0.60, 0.00, "Sample row – replace with actual values",
    ])
    writer.writerow([
        "San Diego", "SD-sub1", 2026, "Foreman",
        62.00, 20.00, 16.00, 9.00, 1.50, 0.75, 0.00, "",
    ])
    from flask import Response
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=wage_rates_template.csv"},
    )


@estimates.route("/wage-rates/projection-jobs", methods=["GET"])
@cross_origin()
def list_projection_jobs():
    """List recent projection job runs for audit and history."""
    try:
        limit = min(int(request.args.get("limit") or 20), 100)
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_projection_jobs_table(cursor)
        cursor.execute(
            """
            SELECT id, triggered_by, instructions, row_count, status,
                   llm_used, llm_explanation, projection_config, created_at
            FROM projection_jobs
            ORDER BY created_at DESC
            LIMIT %s
            """,
            (limit,),
        )
        rows = [dict(r) for r in cursor.fetchall()]
        cursor.close()
        conn.close()
        return jsonify({"success": True, "data": rows, "count": len(rows)}), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/llm-config", methods=["GET"])
@cross_origin()
def get_llm_config_route():
    """Return the active LLM configuration (API key masked)."""
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_llm_config_table(cursor)
        cursor.execute(
            """
            SELECT id, provider, model, base_url, is_active, created_at, updated_at
            FROM llm_config
            WHERE is_active = TRUE
            ORDER BY updated_at DESC
            LIMIT 1
            """
        )
        row = cursor.fetchone()
        env_key = bool(
            os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY") or os.getenv("GROK_API_KEY")
        )
        cursor.close()
        conn.close()
        if row:
            d = dict(row)
            d["api_key_set"] = True
            d["env_key_available"] = env_key
            return jsonify({"success": True, "data": d}), 200
        return jsonify({
            "success": True,
            "data": {
                "id": None,
                "provider": os.getenv("LLM_PROVIDER", "openai"),
                "model": os.getenv("LLM_MODEL", "gpt-4o-mini"),
                "base_url": os.getenv("LLM_BASE_URL"),
                "is_active": False,
                "api_key_set": env_key,
                "env_key_available": env_key,
            },
        }), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/llm-config", methods=["POST"])
@cross_origin()
def save_llm_config_route():
    """Save or replace the active LLM provider configuration."""
    try:
        data = request.json or {}
        provider = normalize_text(data.get("provider") or "openai")
        api_key = normalize_text(data.get("api_key") or "")
        model = normalize_text(data.get("model") or "gpt-4o-mini")
        base_url = normalize_text(data.get("base_url") or "") or None
        if provider == "grok" and not base_url:
            base_url = "https://api.x.ai/v1"
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_llm_config_table(cursor)
        # Deactivate all existing rows (one active config at a time)
        cursor.execute(
            "UPDATE llm_config SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP"
        )
        cursor.execute(
            """
            INSERT INTO llm_config (provider, api_key, model, base_url, is_active)
            VALUES (%s, %s, %s, %s, TRUE)
            RETURNING id, provider, model, base_url, is_active, created_at, updated_at
            """,
            (provider, api_key or None, model, base_url),
        )
        row = dict(cursor.fetchone())
        row["api_key_set"] = bool(api_key)
        conn.commit()
        cursor.close()
        conn.close()
        return jsonify({"success": True, "data": row}), 201
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/wage-rates/applicable", methods=["GET"])
@cross_origin()
def get_applicable_wage_rate():
    """
    Resolve the correct union wage rate for a given project location.

    Query params:
      location  – county name or region name  (e.g. "Los Angeles", "Norcal")
      year      – install year as integer      (defaults to current year)
      trade     – trade name                   (defaults to "Carpenter")

    Returns the matching wage_rates row with full burden breakdown plus
    the determination number and the county resolution path used.
    """
    try:
        raw_location = (request.args.get("location") or "").strip()
        raw_zip      = (request.args.get("zip") or "").strip()
        state_abbrev = (request.args.get("state") or "CA").strip().upper() or "CA"
        wage_year    = int(request.args.get("year") or datetime.utcnow().year)
        trade        = (request.args.get("trade") or "Carpenter").strip() or "Carpenter"

        if not raw_location and not raw_zip:
            return jsonify({"success": False, "error": "location or zip is required"}), 400

        conn   = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_wage_rates_table(cursor)
        ensure_county_wage_mapping_table(cursor)
        ensure_zip_wage_mapping_table(cursor)

        # ── Resolve county → region/sub_area ──────────────────────────────
        resolution_path   = "direct"
        determination     = None

        # 0) Try ZIP-based resolution first (explicit param or embedded in location text)
        zip_match = re.search(r"\b(\d{5})(?:-\d{4})?\b", raw_location or "")
        zip_code = re.sub(r"\D", "", raw_zip)[:5] if raw_zip else (zip_match.group(1) if zip_match else "")
        z_region = z_sub = z_county = z_wage_code = None
        if zip_code:
            z_region, z_sub, z_county, z_wage_code = resolve_zip_to_region(
                cursor,
                zip_code,
                wage_year,
                state_abbrev,
            )

        c_region, c_sub = resolve_county_to_region(cursor, raw_location, wage_year) if raw_location else (None, None)

        if z_region:
            region = z_region
            sub = z_sub
            resolution_path = f"zip:{zip_code} → {z_county or 'county?'} → {region}" + (f" / {sub}" if sub else "")
            # determination by county if available
            if z_county:
                cursor.execute(
                    """
                    SELECT determination
                    FROM county_wage_mapping
                    WHERE LOWER(county_name) = LOWER(%s)
                      AND state_abbrev = %s
                      AND effective_year <= %s
                    ORDER BY effective_year DESC
                    LIMIT 1
                    """,
                    (_normalize_county(z_county), state_abbrev, wage_year),
                )
                det_row = cursor.fetchone()
                determination = det_row["determination"] if det_row else None

        elif c_region:
            resolution_path = f"county → {c_region}" + (f" / {c_sub}" if c_sub else "")
            # Fetch determination number for this county
            cursor.execute(
                """
                SELECT determination
                FROM county_wage_mapping
                WHERE LOWER(county_name) = LOWER(%s)
                  AND state_abbrev = %s
                  AND effective_year <= %s
                ORDER BY effective_year DESC
                LIMIT 1
                """,
                (_normalize_county(raw_location), state_abbrev, wage_year),
            )
            det_row = cursor.fetchone()
            determination = det_row["determination"] if det_row else None
            region  = c_region
            sub     = c_sub
        else:
            a_region, a_sub = resolve_location_alias_to_region_sub(raw_location)
            region = a_region or (raw_location or state_abbrev)
            sub    = a_sub
            if a_region:
                resolution_path = f"alias → {region}" + (f" / {sub}" if sub else "")

        # ── Fetch the wage_rates row ───────────────────────────────────────
        params = [region, trade]
        sub_clause = "IS NULL" if sub is None else "= %s"
        if sub is not None:
            query = """
                SELECT *
                FROM wage_rates
                WHERE LOWER(region) = LOWER(%s)
                  AND LOWER(trade)  = LOWER(%s)
                  AND sub_area      = %s
                  AND wage_year     <= %s
                ORDER BY wage_year DESC
                LIMIT 1
            """
            params = [region, trade, sub, wage_year]
        else:
            query = """
                SELECT *
                FROM wage_rates
                WHERE LOWER(region) = LOWER(%s)
                  AND LOWER(trade)  = LOWER(%s)
                  AND sub_area      IS NULL
                  AND wage_year     <= %s
                ORDER BY wage_year DESC
                LIMIT 1
            """
            params = [region, trade, wage_year]

        cursor.execute(query, params)
        rate_row = cursor.fetchone()

        # If no match with IS NULL sub_area, try any sub_area (e.g. LARiverside/Area 3)
        if not rate_row and sub is None:
            cursor.execute(
                """
                SELECT *
                FROM wage_rates
                WHERE LOWER(region) = LOWER(%s)
                  AND LOWER(trade)  = LOWER(%s)
                  AND wage_year     <= %s
                ORDER BY wage_year DESC
                LIMIT 1
                """,
                [region, trade, wage_year],
            )
            rate_row = cursor.fetchone()

        # State-based fallback: extract state from location text or use the state param
        if not rate_row:
            extracted_state = _extract_state_abbrev(raw_location) or state_abbrev
            if extracted_state and extracted_state in _STATE_TO_REGION:
                fb_region = _STATE_TO_REGION[extracted_state]
                if fb_region.lower() != (region or "").lower():
                    cursor.execute(
                        """
                        SELECT *
                        FROM wage_rates
                        WHERE LOWER(region) = LOWER(%s)
                          AND LOWER(trade)  = LOWER(%s)
                          AND wage_year     <= %s
                        ORDER BY wage_year DESC
                        LIMIT 1
                        """,
                        [fb_region, trade, wage_year],
                    )
                    rate_row = cursor.fetchone()
                    if rate_row:
                        resolution_path = f"state:{extracted_state} → {fb_region}"

        cursor.close()
        conn.close()

        if not rate_row:
            return jsonify({
                "success":        False,
                "error":          f"No wage rate found for '{raw_location}' ({trade} {wage_year})",
                "resolution_path": resolution_path,
                "determination":  determination,
            }), 404

        result = dict(rate_row)
        # Convert Decimal → float for JSON
        for k, v in result.items():
            try:
                result[k] = float(v)
            except (TypeError, ValueError):
                pass
        result["determination"]   = determination
        result["resolution_path"] = resolution_path
        result["queried_location"] = raw_location
        result["queried_zip"]      = zip_code or None
        result["queried_year"]     = wage_year

        return jsonify({"success": True, "data": result}), 200

    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


# ---------------------------------------------------------------------------
# State abbreviation → default wage rate region fallback
# Maps to the region name as stored in the wage_rates table.
# ---------------------------------------------------------------------------
_STATE_TO_REGION = {
    "AK": "Alaska",        # sub-areas: Northern / Southern
    "AZ": "Arizona",
    "CA": "California",    # CA sub-area handled separately (SOCAL/SD/NORCALx)
    "CO": "Colorado",
    "MT": "Montana",
    "NM": "New Mexico",
    "NV": "Nevada",        # sub-areas: Southern / Northern
    "OR": "Oregon",
    "UT": "Utah",
    "WA": "Washington",
    "WY": "Wyoming",
}

# All recognised US state abbreviations (for state extraction from free-text)
_ALL_US_STATES = {
    "AK","AL","AR","AZ","CA","CO","CT","DE","FL","GA","HI","IA","ID",
    "IL","IN","KS","KY","LA","MA","MD","ME","MI","MN","MO","MS","MT",
    "NC","ND","NE","NH","NJ","NM","NV","NY","OH","OK","OR","PA","RI",
    "SC","SD","TN","TX","UT","VA","VT","WA","WI","WV","WY",
}


def _extract_state_abbrev(text: str) -> str | None:
    """Extract a 2-letter US state code from free-text like 'Seattle, WA' or 'Portland OR 97201'."""
    if not text:
        return None
    for token in re.findall(r'\b([A-Za-z]{2})\b', text):
        if token.upper() in _ALL_US_STATES:
            return token.upper()
    return None


def _geocode_county(address: str) -> dict:
    """
    Use OpenStreetMap Nominatim to resolve a free-text address to
    county + state.  Returns dict with keys:
      county, county_clean, state_abbrev, state_name, display_name
    or empty dict on failure.
    """
    import urllib.parse, urllib.request, json as _json
    try:
        params = urllib.parse.urlencode({
            "q": address,
            "format": "json",
            "addressdetails": "1",
            "limit": "1",
        })
        url = f"https://nominatim.openstreetmap.org/search?{params}"
        req = urllib.request.Request(url, headers={"User-Agent": "USIS-CRM/1.0"})
        with urllib.request.urlopen(req, timeout=6) as resp:
            data = _json.loads(resp.read())
        if not data:
            return {}
        addr = data[0].get("address", {})
        county_raw = (
            addr.get("county")
            or addr.get("city_county")
            or addr.get("state_district")
            or ""
        )
        # Strip " County" suffix → "San Bernardino County" → "San Bernardino"
        county_clean = re.sub(r'\s+county$', '', county_raw, flags=re.IGNORECASE).strip()
        # OSM uses state_code for US state abbrevs
        state_abbrev = (addr.get("ISO3166-2-lvl4") or "").replace("US-", "").upper()
        if not state_abbrev:
            state_abbrev = (addr.get("state_code") or "").upper()
        return {
            "county": county_raw,
            "county_clean": county_clean,
            "state_abbrev": state_abbrev,
            "state_name": addr.get("state", ""),
            "display_name": data[0].get("display_name", ""),
        }
    except Exception:
        return {}


@estimates.route("/resolve-location", methods=["GET"])
@cross_origin()
def resolve_install_location():
    """
    Given a free-text address (or city + state), determine:
      1. The county (via Nominatim geocoding)
      2. The matching wage-rate region from county_wage_mapping
      3. Fallback to state-level region if no county mapping exists

    Query params:
      address      – full address string  (preferred)
      city         – city name            (fallback)
      state        – state abbreviation   (fallback)
      year         – install year (default current year)

    Returns: { install_location, region, sub_area, county, state_abbrev,
               resolution, wage_rate }
    """
    try:
        address    = (request.args.get("address") or "").strip()
        city       = (request.args.get("city") or "").strip()
        state      = (request.args.get("state") or "").strip().upper()
        wage_year  = int(request.args.get("year") or datetime.utcnow().year)

        # Build the query string for Nominatim
        query = address or ", ".join(filter(None, [city, state]))
        if not query:
            return jsonify({"success": False, "error": "address or city+state required"}), 400

        # ── 1. Geocode → county ───────────────────────────────────────────
        geo = _geocode_county(query)
        county_clean = geo.get("county_clean", "")
        state_abbrev = geo.get("state_abbrev", "") or state

        conn   = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_county_wage_mapping_table(cursor)

        # ── 2. Try county → region via county_wage_mapping ───────────────
        region, sub_area = None, None
        resolution = "none"

        if county_clean:
            region, sub_area = resolve_county_to_region(cursor, county_clean, wage_year)
            if region:
                resolution = f"geocode → {county_clean} → {region}"

        # ── 3. State fallback ─────────────────────────────────────────────
        if not region and state_abbrev and state_abbrev in _STATE_TO_REGION:
            region = _STATE_TO_REGION[state_abbrev]
            resolution = f"state fallback → {state_abbrev} → {region}"

        install_location = county_clean or city or query

        # ── 4. Fetch the actual wage rate for the resolved region ─────────
        wage_rate = None
        if region:
            if sub_area:
                cursor.execute(
                    """
                    SELECT total_billable_rate, sub_area
                    FROM wage_rates
                    WHERE LOWER(region) = LOWER(%s)
                      AND LOWER(trade)  = 'carpenter'
                      AND LOWER(sub_area) = LOWER(%s)
                      AND wage_year    <= %s
                    ORDER BY wage_year DESC
                    LIMIT 1
                    """,
                    (region, sub_area, wage_year),
                )
            else:
                cursor.execute(
                    """
                    SELECT total_billable_rate, sub_area
                    FROM wage_rates
                    WHERE LOWER(region) = LOWER(%s)
                      AND LOWER(trade)  = 'carpenter'
                      AND wage_year    <= %s
                    ORDER BY wage_year DESC
                    LIMIT 1
                    """,
                    (region, wage_year),
                )
            rate_row = cursor.fetchone()
            if rate_row:
                wage_rate = float(rate_row["total_billable_rate"] or 0)
                if rate_row["sub_area"] and not sub_area:
                    sub_area = rate_row["sub_area"]

        cursor.close()
        conn.close()

        return jsonify({
            "success": True,
            "data": {
                "install_location": install_location,
                "region": region,
                "sub_area": sub_area,
                "county": geo.get("county", ""),
                "state_abbrev": state_abbrev,
                "resolution": resolution,
                "wage_rate": wage_rate,
                "geocoded_display": geo.get("display_name", ""),
            },
        }), 200

    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/wage-rates/zip-mapping", methods=["GET"])
@cross_origin()
def list_zip_wage_mapping():
    """List ZIP → county → wage-code mappings with optional filters."""
    try:
        state_abbrev = (request.args.get("state") or "CA").strip().upper() or "CA"
        county = (request.args.get("county") or "").strip()
        zip_code = re.sub(r"\D", "", request.args.get("zip") or "")[:5]
        year = request.args.get("year")

        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        ensure_zip_wage_mapping_table(cur)

        params = [state_abbrev]
        q = """
            SELECT id, zip_code, county_name, wage_code, state_abbrev, effective_year, updated_at
            FROM zip_wage_mapping
            WHERE state_abbrev = %s
        """
        if zip_code:
            q += " AND zip_code = %s"; params.append(zip_code)
        if county:
            q += " AND LOWER(county_name) ILIKE %s"; params.append(f"%{county.lower()}%")
        if year:
            q += " AND effective_year = %s"; params.append(int(year))
        q += " ORDER BY county_name ASC, zip_code ASC"

        cur.execute(q, params)
        rows = [dict(r) for r in cur.fetchall()]
        cur.close(); conn.close()
        return jsonify({"success": True, "data": rows, "count": len(rows)}), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/wage-rates/county-mapping", methods=["GET"])
@cross_origin()
def list_county_wage_mapping():
    """List county → region/sub_area mappings with optional filters."""
    try:
        state_abbrev = (request.args.get("state") or "CA").strip().upper() or "CA"
        county = (request.args.get("county") or "").strip()
        year = request.args.get("year")

        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        ensure_county_wage_mapping_table(cur)

        params = [state_abbrev]
        q = """
            SELECT id, county_name, state_abbrev, region, sub_area, determination, effective_year, updated_at
            FROM county_wage_mapping
            WHERE state_abbrev = %s
        """
        if county:
            q += " AND LOWER(county_name) ILIKE %s"; params.append(f"%{county.lower()}%")
        if year:
            q += " AND effective_year = %s"; params.append(int(year))
        q += " ORDER BY county_name ASC"

        cur.execute(q, params)
        rows = [dict(r) for r in cur.fetchall()]
        cur.close(); conn.close()
        return jsonify({"success": True, "data": rows, "count": len(rows)}), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/wage-rates/zip-mapping/import", methods=["POST"])
@cross_origin()
def import_zip_wage_mapping():
    """
    Import CA ZIP→County→WageCode CSV and upsert records.

    Input JSON:
      {
        "file_path": "C:/.../CA Wage rates by County.csv",
        "effective_year": 2026,
        "state_abbrev": "CA"
      }
    """
    try:
        payload = request.get_json(silent=True) or {}
        file_path = (payload.get("file_path") or "").strip()
        effective_year = int(payload.get("effective_year") or datetime.utcnow().year)
        state_abbrev = (payload.get("state_abbrev") or "CA").strip().upper() or "CA"

        if not file_path:
            return jsonify({"success": False, "error": "file_path is required"}), 400
        if not os.path.exists(file_path):
            return jsonify({"success": False, "error": f"file not found: {file_path}"}), 404

        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        ensure_zip_wage_mapping_table(cur)
        ensure_county_wage_mapping_table(cur)

        inserted = 0
        updated = 0
        skipped = 0
        touched_counties = {}

        with open(file_path, "r", encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            for row in reader:
                zip_raw = (row.get("Zip Code") or row.get("zip") or row.get("zipcode") or "").strip()
                county_raw = (row.get("County") or row.get("county") or "").strip()
                wage_code_raw = (row.get("Wage Rate") or row.get("wage_rate") or row.get("wage_code") or "").strip()

                zip_code = re.sub(r"\D", "", zip_raw)[:5]
                if len(zip_code) != 5 or not county_raw or not wage_code_raw:
                    skipped += 1
                    continue

                # Upsert zip mapping
                cur.execute(
                    """
                    INSERT INTO zip_wage_mapping (zip_code, county_name, wage_code, state_abbrev, effective_year)
                    VALUES (%s, %s, %s, %s, %s)
                    ON CONFLICT (zip_code, state_abbrev, effective_year)
                    DO UPDATE SET
                        county_name = EXCLUDED.county_name,
                        wage_code = EXCLUDED.wage_code,
                        updated_at = NOW()
                    RETURNING (xmax = 0) AS inserted
                    """,
                    (zip_code, county_raw, wage_code_raw, state_abbrev, effective_year),
                )
                row_state = cur.fetchone()
                if row_state and row_state.get("inserted"):
                    inserted += 1
                else:
                    updated += 1

                # Also keep county->region mapping in sync
                region, sub_area = map_wage_code_to_region_sub(wage_code_raw)
                if region:
                    county_key = _normalize_county(county_raw)
                    if county_key not in touched_counties:
                        cur.execute(
                            """
                            INSERT INTO county_wage_mapping (county_name, state_abbrev, region, sub_area, determination, effective_year)
                            VALUES (%s, %s, %s, %s, NULL, %s)
                            ON CONFLICT (county_name, state_abbrev, effective_year)
                            DO UPDATE SET
                                region = EXCLUDED.region,
                                sub_area = EXCLUDED.sub_area,
                                updated_at = NOW()
                            """,
                            (county_key, state_abbrev, region, sub_area, effective_year),
                        )
                        touched_counties[county_key] = True

        # Normalize CA dimension model after import
        if state_abbrev == "CA":
            normalize_ca_wage_dimensions(cur)

        conn.commit()
        cur.close()
        conn.close()

        return jsonify({
            "success": True,
            "data": {
                "file_path": file_path,
                "effective_year": effective_year,
                "state_abbrev": state_abbrev,
                "inserted": inserted,
                "updated": updated,
                "skipped": skipped,
                "counties_synced": len(touched_counties),
            },
        }), 200

    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/material-pricing/applicable", methods=["GET"])
@cross_origin()
def get_applicable_material_pricing():
    """
    Resolve internal material pricing for a line item.

    Query params:
      description    - item description/name
      cost_code      - optional division/cost code
      product_number - optional manufacturer/item code
    """
    try:
        description = normalize_text(request.args.get("description"))
        cost_code = normalize_text(request.args.get("cost_code"))
        product_number = normalize_text(request.args.get("product_number"))

        if not description and not cost_code and not product_number:
            return jsonify({"success": False, "error": "description, cost_code, or product_number is required"}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        found = get_internal_material_pricing(
            cursor,
            description,
            cost_code=cost_code,
            product_number=product_number,
        )

        cursor.close()
        conn.close()

        if not found:
            return jsonify({"success": False, "error": "No internal material pricing match found"}), 404

        return jsonify(
            {
                "success": True,
                "data": {
                    "unit_cost": round(parse_decimal(found.get("unit_cost")), 2),
                    "labor_per": round(parse_decimal(found.get("labor_per")), 4),
                },
            }
        ), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


# ---------------------------------------------------------------------------
# Burden Config endpoints
# ---------------------------------------------------------------------------

@estimates.route("/burden-config", methods=["GET"])
@cross_origin()
def list_burden_configs():
    """Return all active burden-config rows, global default first."""
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_burden_config_table(cursor)
        cursor.execute(
            """
            SELECT id, region, fica_pct, sdi_pct, workman_comp_pct, ui_pct, futa_pct,
                   is_active, created_at, updated_at
            FROM burden_config
            WHERE is_active = TRUE
            ORDER BY region ASC NULLS FIRST, updated_at DESC
            """
        )
        rows = [dict(r) for r in cursor.fetchall()]
        for r in rows:
            for k in ("fica_pct", "sdi_pct", "workman_comp_pct", "ui_pct", "futa_pct"):
                try:
                    r[k] = float(r[k])
                except (TypeError, ValueError):
                    pass
        cursor.close()
        conn.close()
        return jsonify({"success": True, "data": rows}), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/burden-config", methods=["POST"])
@cross_origin()
def create_burden_config():
    """Create a new region-specific burden config row."""
    try:
        data = request.json or {}
        region = (data.get("region") or "").strip() or None

        def pct(key, default):
            v = data.get(key)
            return float(v) if v not in (None, "") else default

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_burden_config_table(cursor)

        # Deactivate any existing row for this region so there's only one active
        cursor.execute(
            "UPDATE burden_config SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP "
            "WHERE is_active = TRUE AND (region = %s OR (region IS NULL AND %s IS NULL))",
            (region, region),
        )

        cursor.execute(
            """
            INSERT INTO burden_config
                (region, fica_pct, sdi_pct, workman_comp_pct, ui_pct, futa_pct, is_active)
            VALUES (%s, %s, %s, %s, %s, %s, TRUE)
            RETURNING id, region, fica_pct, sdi_pct, workman_comp_pct, ui_pct, futa_pct, is_active
            """,
            (
                region,
                pct("fica_pct", 0.0765),
                pct("sdi_pct", 0.0128),
                pct("workman_comp_pct", 0.0650),
                pct("ui_pct", 0.0340),
                pct("futa_pct", 0.0060),
            ),
        )
        row = dict(cursor.fetchone())

        # Recalculate burdens from the active burden rates for this region.
        # If global default changed (region is NULL), recalculate all regions.
        recalculated_count = recalculate_wage_rates_from_burden_config(cursor, region=region)

        conn.commit()
        cursor.close()
        conn.close()

        for k in ("fica_pct", "sdi_pct", "workman_comp_pct", "ui_pct", "futa_pct"):
            try:
                row[k] = float(row[k])
            except (TypeError, ValueError):
                pass

        return jsonify({"success": True, "data": row, "recalculated_count": recalculated_count}), 201
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/burden-config/<int:config_id>", methods=["PUT"])
@cross_origin()
def update_burden_config(config_id):
    """Update rates on an existing burden-config row (creates a new versioned row)."""
    try:
        data = request.json or {}

        def pct(key, current):
            v = data.get(key)
            return float(v) if v not in (None, "") else current

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_burden_config_table(cursor)

        cursor.execute(
            "SELECT * FROM burden_config WHERE id = %s AND is_active = TRUE",
            (config_id,),
        )
        existing = cursor.fetchone()
        if not existing:
            conn.close()
            return jsonify({"success": False, "error": "Burden config not found or inactive"}), 404

        region = existing["region"]

        # Deactivate old row (version history)
        cursor.execute(
            "UPDATE burden_config SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = %s",
            (config_id,),
        )

        cursor.execute(
            """
            INSERT INTO burden_config
                (region, fica_pct, sdi_pct, workman_comp_pct, ui_pct, futa_pct, is_active)
            VALUES (%s, %s, %s, %s, %s, %s, TRUE)
            RETURNING id, region, fica_pct, sdi_pct, workman_comp_pct, ui_pct, futa_pct, is_active
            """,
            (
                region,
                pct("fica_pct",         float(existing["fica_pct"])),
                pct("sdi_pct",          float(existing["sdi_pct"])),
                pct("workman_comp_pct", float(existing["workman_comp_pct"])),
                pct("ui_pct",           float(existing["ui_pct"])),
                pct("futa_pct",         float(existing["futa_pct"])),
            ),
        )
        row = dict(cursor.fetchone())

        # Recalculate burdens from the active burden rates for this region.
        # If global default changed (region is NULL), recalculate all regions.
        recalculated_count = recalculate_wage_rates_from_burden_config(cursor, region=region)

        conn.commit()
        cursor.close()
        conn.close()

        for k in ("fica_pct", "sdi_pct", "workman_comp_pct", "ui_pct", "futa_pct"):
            try:
                row[k] = float(row[k])
            except (TypeError, ValueError):
                pass

        return jsonify({"success": True, "data": row, "recalculated_count": recalculated_count}), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/project/<int:project_id>", methods=["GET"])
@cross_origin()
def list_estimates_by_project(project_id):
    try:
        submission_state = request.args.get("submission_state")

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        params = [project_id]
        query = "SELECT * FROM estimates WHERE project_id = %s"
        if submission_state:
            query += " AND submission_state = %s"
            params.append(submission_state)
        query += " ORDER BY due_date NULLS LAST, created_at DESC"

        cursor.execute(query, params)
        rows = [dict(row) for row in cursor.fetchall()]

        cursor.close()
        conn.close()

        return jsonify({"success": True, "data": rows, "count": len(rows)}), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/<int:estimate_id>/detail", methods=["GET"])
@cross_origin()
def get_estimate_detail(estimate_id):
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        data = hydrate_estimate(cursor, estimate_id)
        cursor.close()
        conn.close()

        if not data:
            return jsonify({"success": False, "error": "Estimate not found"}), 404

        return jsonify({"success": True, "data": data}), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/project/<int:project_id>", methods=["POST"])
@token_required
@cross_origin()
def create_project_estimate(current_user_id, current_email, project_id):
    conn = None
    cursor = None
    try:
        data = request.json or {}

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)
        data = _apply_default_estimate_markups(data, _get_markup_defaults(cursor))

        cursor.execute("SELECT id FROM projects WHERE id = %s", (project_id,))
        if not cursor.fetchone():
            conn.rollback()
            return jsonify({"success": False, "error": "Project not found"}), 404

        cursor.execute(
            "SELECT COALESCE(MAX(id), 0) + 1 AS next_no FROM estimates WHERE project_id = %s",
            (project_id,),
        )
        next_no = int(cursor.fetchone()["next_no"])

        estimate_number = (data.get("estimate_number") or str(next_no).zfill(3)).strip()
        title = data.get("title") or "Estimate"
        estimated_value = parse_decimal(data.get("estimated_value"))
        overall_markup_percent = parse_decimal(data.get("overall_markup_percent"))
        material_markup_percent = parse_decimal(data.get("material_markup_percent"))
        labor_markup_percent = parse_decimal(data.get("labor_markup_percent"))
        subcontractor_markup_percent = parse_decimal(data.get("subcontractor_markup_percent"))
        equipment_markup_percent = parse_decimal(data.get("equipment_markup_percent"))
        other_markup_percent = parse_decimal(data.get("other_markup_percent"))
        contingency_percent = parse_decimal(data.get("contingency_percent"))
        overhead_percent = parse_decimal(data.get("overhead_percent"))
        profit_percent = parse_decimal(data.get("profit_percent"))
        tax_rate_percent = parse_decimal(data.get("tax_rate_percent"))
        tax_area_name = normalize_text(data.get("tax_area_name"))
        tax_apply_material = 1 if parse_decimal(data.get("tax_apply_material")) > 0 else 0
        tax_apply_labor = 1 if parse_decimal(data.get("tax_apply_labor")) > 0 else 0
        tax_apply_subcontractor = 1 if parse_decimal(data.get("tax_apply_subcontractor")) > 0 else 0
        tax_apply_equipment = 1 if parse_decimal(data.get("tax_apply_equipment")) > 0 else 0
        tax_apply_other = 1 if parse_decimal(data.get("tax_apply_other")) > 0 else 0
        items = data.get("items") or []

        items_total = 0.0
        items_sell_total = 0.0
        for item in items:
            qty = parse_decimal(item.get("quantity"))
            unit_cost = parse_decimal(item.get("unit_cost"))
            line_markup = resolve_item_markup(
                item,
                overall_markup_percent,
                material_markup_percent,
                labor_markup_percent,
                subcontractor_markup_percent,
                equipment_markup_percent,
                other_markup_percent,
            )
            extended_cost = qty * unit_cost
            unit_sell = unit_cost * (1 + (line_markup / 100))
            extended_sell = qty * unit_sell
            items_total += extended_cost
            items_sell_total += extended_sell

        estimate_for_tax = {
            "tax_rate_percent": tax_rate_percent,
            "tax_apply_material": tax_apply_material,
            "tax_apply_labor": tax_apply_labor,
            "tax_apply_subcontractor": tax_apply_subcontractor,
            "tax_apply_equipment": tax_apply_equipment,
            "tax_apply_other": tax_apply_other,
        }
        tax_amount = calculate_tax_amount_for_items(items, estimate_for_tax)
        base_amount = estimated_value if estimated_value > 0 else items_total
        pre_tax_total = items_sell_total if items_sell_total > 0 else compute_total(base_amount, contingency_percent, overhead_percent, profit_percent)
        total_with_markup = pre_tax_total + tax_amount

        cursor.execute(
            """
            INSERT INTO estimates (
                project_id, estimate_number, revision_number, title,
                estimated_value, due_date, submission_state, outcome_state,
                submission_date, estimator, estimate_date, overall_markup_percent,
                material_markup_percent, labor_markup_percent,
                subcontractor_markup_percent, equipment_markup_percent, other_markup_percent,
                contingency_percent, overhead_percent, profit_percent,
                tax_rate_percent, tax_area_name, tax_apply_material, tax_apply_labor, tax_apply_subcontractor, tax_apply_equipment, tax_apply_other,
                total_with_markup,
                scope_of_work, exclusions, assumptions, notes, attachments, install_location, install_year
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                project_id,
                estimate_number,
                1,
                title,
                round(base_amount, 2),
                parse_date(data.get("due_date")),
                (data.get("submission_state") or "DRAFT").upper(),
                (data.get("outcome_state") or "PENDING").upper(),
                parse_date(data.get("submission_date")),
                data.get("estimator"),
                parse_date(data.get("estimate_date")),
                round(overall_markup_percent, 2),
                round(material_markup_percent, 2),
                round(labor_markup_percent, 2),
                round(subcontractor_markup_percent, 2),
                round(equipment_markup_percent, 2),
                round(other_markup_percent, 2),
                round(contingency_percent, 2),
                round(overhead_percent, 2),
                round(profit_percent, 2),
                round(tax_rate_percent, 2),
                tax_area_name or None,
                bool(tax_apply_material),
                bool(tax_apply_labor),
                bool(tax_apply_subcontractor),
                bool(tax_apply_equipment),
                bool(tax_apply_other),
                round(total_with_markup, 2),
                data.get("scope_of_work"),
                data.get("exclusions"),
                data.get("assumptions"),
                data.get("notes"),
                data.get("attachments") or [],
                normalize_text(data.get("install_location")) or None,
                int(data.get("install_year") or datetime.utcnow().year),
            ),
        )
        estimate_id = int(cursor.fetchone()["id"])

        for index, item in enumerate(items):
            qty = parse_decimal(item.get("quantity"))
            hours = parse_decimal(item.get("hours"))
            unit_cost = parse_decimal(item.get("unit_cost"))
            raw_job_cost_code_id = item.get("job_cost_code_id")
            job_cost_code_id = int(raw_job_cost_code_id) if raw_job_cost_code_id not in (None, "") else None
            division_text = normalize_text(item.get("division") or item.get("job_cost_code"))
            if job_cost_code_id is None and division_text:
                cursor.execute("SELECT id FROM job_cost_codes WHERE code = %s LIMIT 1", (division_text,))
                matched_jcc = cursor.fetchone()
                if matched_jcc:
                    job_cost_code_id = int(matched_jcc["id"])
            extended = qty * unit_cost
            line_markup = resolve_item_markup(
                item,
                overall_markup_percent,
                material_markup_percent,
                labor_markup_percent,
                subcontractor_markup_percent,
                equipment_markup_percent,
                other_markup_percent,
            )
            unit_sell = unit_cost * (1 + (line_markup / 100))
            extended_sell = qty * unit_sell
            cursor.execute(
                """
                INSERT INTO estimate_items (
                    estimate_id, project_id, item_number, description, quantity, hours, uom,
                    unit_cost, extended_cost, markup_percent, unit_sell, extended_sell,
                    job_cost_code_id, resource_type, planswift_type, planswift_name,
                    planswift_location, drawing_label, source_item, product_number, division,
                    labor_per, labor_calc, notes, order_index,
                    created_at, updated_at, created_by_user_id, updated_by_user_id,
                    created_by_email, updated_by_email
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW(), %s, %s, %s, %s)
                RETURNING id
                """,
                (
                    estimate_id,
                    project_id,
                    item.get("item_number"),
                    item.get("description"),
                    qty,
                    hours,
                    item.get("uom"),
                    round(unit_cost, 2),
                    round(extended, 2),
                    round(line_markup, 2),
                    round(unit_sell, 2),
                    round(extended_sell, 2),
                    job_cost_code_id,
                    (item.get("resource_type") or "other").lower(),
                    normalize_text(item.get("planswift_type")),
                    normalize_text(item.get("planswift_name")),
                    normalize_text(item.get("planswift_location")),
                    normalize_text(item.get("drawing_label")),
                    normalize_text(item.get("source_item")),
                    normalize_text(item.get("product_number")),
                    division_text,
                    round(parse_decimal(item.get("labor_per")), 4) if item.get("labor_per") not in (None, "") else None,
                    normalize_text(item.get("labor_calc")),
                    item.get("notes"),
                    int(item.get("order_index") or index),
                    current_user_id,
                    current_user_id,
                    current_email,
                    current_email,
                ),
            )
            inserted_item_id = int(cursor.fetchone()["id"])
            log_estimate_item_change(
                cursor,
                estimate_id,
                inserted_item_id,
                "created",
                user_id=current_user_id,
                user_email=current_email,
                snapshot={
                    "item_number": item.get("item_number"),
                    "description": item.get("description"),
                    "quantity": round(qty, 4),
                    "hours": round(hours, 2),
                    "uom": item.get("uom"),
                    "unit_cost": round(unit_cost, 2),
                    "extended_cost": round(extended, 2),
                    "markup_percent": round(line_markup, 2),
                    "unit_sell": round(unit_sell, 2),
                    "extended_sell": round(extended_sell, 2),
                    "job_cost_code_id": item.get("job_cost_code_id"),
                    "resource_type": (item.get("resource_type") or "other").lower(),
                    "order_index": int(item.get("order_index") or index),
                },
            )

        hydrated = hydrate_estimate(cursor, estimate_id)
        conn.commit()
        cursor.close()
        conn.close()

        return jsonify({"success": True, "data": hydrated}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        if cursor:
            cursor.close()
        if conn:
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("", methods=["POST"])
@token_required
@cross_origin()
def create_estimate(current_user_id, current_email):
    """Legacy endpoint compatibility for creating an estimate."""
    data = request.json or {}
    project_id = data.get("project_id")
    if not project_id:
        return jsonify({"success": False, "error": "project_id is required"}), 400
    return create_project_estimate(current_user_id, current_email, project_id)


@estimates.route("/<int:estimate_id>", methods=["PUT"])
@token_required
@cross_origin()
def update_estimate_full(current_user_id, current_email, estimate_id):
    conn = None
    cursor = None
    try:
        data = request.json or {}

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        existing = hydrate_estimate(cursor, estimate_id)
        if not existing:
            conn.rollback()
            return jsonify({"success": False, "error": "Estimate not found"}), 404

        requested_submission_state = (data.get("submission_state") or existing.get("submission_state") or "DRAFT").upper()
        existing_submission_state = (existing.get("submission_state") or "DRAFT").upper()

        incoming_for_compare = {
            "estimate_number": data.get("estimate_number") if data.get("estimate_number") is not None else existing.get("estimate_number"),
            "title": data.get("title") if data.get("title") is not None else existing.get("title"),
            "due_date": data.get("due_date") if data.get("due_date") is not None else existing.get("due_date"),
            "submission_state": requested_submission_state,
            "outcome_state": data.get("outcome_state") if data.get("outcome_state") is not None else existing.get("outcome_state"),
            "submission_date": data.get("submission_date") if data.get("submission_date") is not None else existing.get("submission_date"),
            "estimator": data.get("estimator") if data.get("estimator") is not None else existing.get("estimator"),
            "estimate_date": data.get("estimate_date") if data.get("estimate_date") is not None else existing.get("estimate_date"),
            "overall_markup_percent": data.get("overall_markup_percent") if data.get("overall_markup_percent") is not None else existing.get("overall_markup_percent"),
            "material_markup_percent": data.get("material_markup_percent") if data.get("material_markup_percent") is not None else existing.get("material_markup_percent"),
            "labor_markup_percent": data.get("labor_markup_percent") if data.get("labor_markup_percent") is not None else existing.get("labor_markup_percent"),
            "subcontractor_markup_percent": data.get("subcontractor_markup_percent") if data.get("subcontractor_markup_percent") is not None else existing.get("subcontractor_markup_percent"),
            "equipment_markup_percent": data.get("equipment_markup_percent") if data.get("equipment_markup_percent") is not None else existing.get("equipment_markup_percent"),
            "other_markup_percent": data.get("other_markup_percent") if data.get("other_markup_percent") is not None else existing.get("other_markup_percent"),
            "contingency_percent": data.get("contingency_percent") if data.get("contingency_percent") is not None else existing.get("contingency_percent"),
            "overhead_percent": data.get("overhead_percent") if data.get("overhead_percent") is not None else existing.get("overhead_percent"),
            "profit_percent": data.get("profit_percent") if data.get("profit_percent") is not None else existing.get("profit_percent"),
            "tax_rate_percent": data.get("tax_rate_percent") if data.get("tax_rate_percent") is not None else existing.get("tax_rate_percent"),
            "tax_area_name": data.get("tax_area_name") if data.get("tax_area_name") is not None else existing.get("tax_area_name"),
            "tax_apply_material": data.get("tax_apply_material") if data.get("tax_apply_material") is not None else existing.get("tax_apply_material"),
            "tax_apply_labor": data.get("tax_apply_labor") if data.get("tax_apply_labor") is not None else existing.get("tax_apply_labor"),
            "tax_apply_subcontractor": data.get("tax_apply_subcontractor") if data.get("tax_apply_subcontractor") is not None else existing.get("tax_apply_subcontractor"),
            "tax_apply_equipment": data.get("tax_apply_equipment") if data.get("tax_apply_equipment") is not None else existing.get("tax_apply_equipment"),
            "tax_apply_other": data.get("tax_apply_other") if data.get("tax_apply_other") is not None else existing.get("tax_apply_other"),
            "scope_of_work": data.get("scope_of_work") if data.get("scope_of_work") is not None else existing.get("scope_of_work"),
            "exclusions": data.get("exclusions") if data.get("exclusions") is not None else existing.get("exclusions"),
            "assumptions": data.get("assumptions") if data.get("assumptions") is not None else existing.get("assumptions"),
            "notes": data.get("notes") if data.get("notes") is not None else existing.get("notes"),
            "install_location": data.get("install_location") if data.get("install_location") is not None else existing.get("install_location"),
            "install_year": data.get("install_year") if data.get("install_year") is not None else existing.get("install_year"),
        }

        existing_norm = normalize_estimate_payload_for_compare(existing)
        incoming_norm = normalize_estimate_payload_for_compare(incoming_for_compare, items_override=(data.get("items") or []))
        has_changes = incoming_norm != existing_norm

        next_revision_number = int(existing.get("revision_number") or 1)
        revision_created = existing_submission_state == "APPROVED" and has_changes
        if revision_created:
            next_revision_number += 1
            # Approved revisions are immutable. Any change becomes a new working revision.
            requested_submission_state = "IN_PROGRESS"

            cursor.execute(
                """
                INSERT INTO estimate_revisions (
                    estimate_id,
                    revision_number,
                    import_source,
                    imported_rows,
                    imported_by,
                    notes,
                    snapshot_json
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    estimate_id,
                    int(existing.get("revision_number") or 1),
                    "manual_edit_from_approved",
                    len(existing.get("items") or []),
                    normalize_text(existing.get("estimator")) or None,
                    "Auto snapshot created before new revision from approved estimate",
                    Json(existing),
                ),
            )

        data = _apply_default_estimate_markups(data, _get_markup_defaults(cursor))

        estimated_value = parse_decimal(data.get("estimated_value"))
        overall_markup_percent = parse_decimal(data.get("overall_markup_percent"))
        material_markup_percent = parse_decimal(data.get("material_markup_percent"))
        labor_markup_percent = parse_decimal(data.get("labor_markup_percent"))
        subcontractor_markup_percent = parse_decimal(data.get("subcontractor_markup_percent"))
        equipment_markup_percent = parse_decimal(data.get("equipment_markup_percent"))
        other_markup_percent = parse_decimal(data.get("other_markup_percent"))
        contingency_percent = parse_decimal(data.get("contingency_percent"))
        overhead_percent = parse_decimal(data.get("overhead_percent"))
        profit_percent = parse_decimal(data.get("profit_percent"))
        tax_rate_percent = parse_decimal(data.get("tax_rate_percent"))
        tax_area_name = normalize_text(data.get("tax_area_name"))
        tax_apply_material = 1 if parse_decimal(data.get("tax_apply_material")) > 0 else 0
        tax_apply_labor = 1 if parse_decimal(data.get("tax_apply_labor")) > 0 else 0
        tax_apply_subcontractor = 1 if parse_decimal(data.get("tax_apply_subcontractor")) > 0 else 0
        tax_apply_equipment = 1 if parse_decimal(data.get("tax_apply_equipment")) > 0 else 0
        tax_apply_other = 1 if parse_decimal(data.get("tax_apply_other")) > 0 else 0
        items = data.get("items") or []

        items_total = 0.0
        items_sell_total = 0.0
        for item in items:
            qty = parse_decimal(item.get("quantity"))
            unit_cost = parse_decimal(item.get("unit_cost"))
            line_markup = resolve_item_markup(
                item,
                overall_markup_percent,
                material_markup_percent,
                labor_markup_percent,
                subcontractor_markup_percent,
                equipment_markup_percent,
                other_markup_percent,
            )
            extended_cost = qty * unit_cost
            unit_sell = unit_cost * (1 + (line_markup / 100))
            extended_sell = qty * unit_sell
            items_total += extended_cost
            items_sell_total += extended_sell

        estimate_for_tax = {
            "tax_rate_percent": tax_rate_percent,
            "tax_apply_material": tax_apply_material,
            "tax_apply_labor": tax_apply_labor,
            "tax_apply_subcontractor": tax_apply_subcontractor,
            "tax_apply_equipment": tax_apply_equipment,
            "tax_apply_other": tax_apply_other,
        }
        tax_amount = calculate_tax_amount_for_items(items, estimate_for_tax)
        base_amount = estimated_value if estimated_value > 0 else items_total
        pre_tax_total = items_sell_total if items_sell_total > 0 else compute_total(base_amount, contingency_percent, overhead_percent, profit_percent)
        total_with_markup = pre_tax_total + tax_amount

        cursor.execute(
            """
            UPDATE estimates
            SET estimate_number = %s,
                revision_number = %s,
                title = %s,
                estimated_value = %s,
                due_date = %s,
                submission_state = %s,
                outcome_state = %s,
                submission_date = %s,
                estimator = %s,
                estimate_date = %s,
                overall_markup_percent = %s,
                material_markup_percent = %s,
                labor_markup_percent = %s,
                subcontractor_markup_percent = %s,
                equipment_markup_percent = %s,
                other_markup_percent = %s,
                contingency_percent = %s,
                overhead_percent = %s,
                profit_percent = %s,
                tax_rate_percent = %s,
                tax_area_name = %s,
                tax_apply_material = %s,
                tax_apply_labor = %s,
                tax_apply_subcontractor = %s,
                tax_apply_equipment = %s,
                tax_apply_other = %s,
                total_with_markup = %s,
                scope_of_work = %s,
                exclusions = %s,
                assumptions = %s,
                notes = %s,
                attachments = %s,
                approved_at = CASE WHEN %s THEN NULL ELSE approved_at END,
                approved_by = CASE WHEN %s THEN NULL ELSE approved_by END,
                rejected_at = CASE WHEN %s THEN NULL ELSE rejected_at END,
                rejected_by = CASE WHEN %s THEN NULL ELSE rejected_by END,
                approval_notes = CASE WHEN %s THEN NULL ELSE approval_notes END,
                install_location = %s,
                install_year = %s,
                updated_at = NOW()
            WHERE id = %s
            """,
            (
                data.get("estimate_number"),
                next_revision_number,
                data.get("title") or "Estimate",
                round(base_amount, 2),
                parse_date(data.get("due_date")),
                requested_submission_state,
                (data.get("outcome_state") or "PENDING").upper(),
                parse_date(data.get("submission_date")),
                data.get("estimator"),
                parse_date(data.get("estimate_date")),
                round(overall_markup_percent, 2),
                round(material_markup_percent, 2),
                round(labor_markup_percent, 2),
                round(subcontractor_markup_percent, 2),
                round(equipment_markup_percent, 2),
                round(other_markup_percent, 2),
                round(contingency_percent, 2),
                round(overhead_percent, 2),
                round(profit_percent, 2),
                round(tax_rate_percent, 2),
                tax_area_name or None,
                bool(tax_apply_material),
                bool(tax_apply_labor),
                bool(tax_apply_subcontractor),
                bool(tax_apply_equipment),
                bool(tax_apply_other),
                round(total_with_markup, 2),
                data.get("scope_of_work"),
                data.get("exclusions"),
                data.get("assumptions"),
                data.get("notes"),
                data.get("attachments") or [],
                revision_created,
                revision_created,
                revision_created,
                revision_created,
                revision_created,
                normalize_text(data.get("install_location")) or None,
                int(data.get("install_year") or datetime.utcnow().year),
                estimate_id,
            ),
        )

        cursor.execute("SELECT id FROM estimate_items WHERE estimate_id = %s", (estimate_id,))
        existing_item_ids = {int(row["id"]) for row in cursor.fetchall()}
        cursor.execute("SELECT id, job_cost_code_id, division FROM estimate_items WHERE estimate_id = %s", (estimate_id,))
        existing_item_rows = {int(row["id"]): dict(row) for row in cursor.fetchall()}
        retained_item_ids = set()

        for index, item in enumerate(items):
            qty = parse_decimal(item.get("quantity"))
            hours = parse_decimal(item.get("hours"))
            unit_cost = parse_decimal(item.get("unit_cost"))
            extended = qty * unit_cost
            line_markup = resolve_item_markup(
                item,
                overall_markup_percent,
                material_markup_percent,
                labor_markup_percent,
                subcontractor_markup_percent,
                equipment_markup_percent,
                other_markup_percent,
            )
            unit_sell = unit_cost * (1 + (line_markup / 100))
            extended_sell = qty * unit_sell
            incoming_item_id = int(item.get("id")) if item.get("id") not in (None, "") else None
            existing_item_row = existing_item_rows.get(incoming_item_id) if incoming_item_id else None

            raw_job_cost_code_id = item.get("job_cost_code_id")
            parsed_job_cost_code_id = int(raw_job_cost_code_id) if raw_job_cost_code_id not in (None, "") else None
            division_text = normalize_text(item.get("division") or item.get("job_cost_code"))
            if parsed_job_cost_code_id is None and not division_text and existing_item_row:
                parsed_job_cost_code_id = existing_item_row.get("job_cost_code_id")
                division_text = normalize_text(existing_item_row.get("division"))
            elif parsed_job_cost_code_id is None and division_text:
                cursor.execute("SELECT id FROM job_cost_codes WHERE code = %s LIMIT 1", (division_text,))
                matched_jcc = cursor.fetchone()
                if matched_jcc:
                    parsed_job_cost_code_id = int(matched_jcc["id"])

            if incoming_item_id and incoming_item_id in existing_item_ids:
                retained_item_ids.add(incoming_item_id)
                cursor.execute(
                    """
                    UPDATE estimate_items
                    SET item_number = %s,
                        description = %s,
                        quantity = %s,
                        hours = %s,
                        uom = %s,
                        unit_cost = %s,
                        extended_cost = %s,
                        markup_percent = %s,
                        unit_sell = %s,
                        extended_sell = %s,
                        job_cost_code_id = %s,
                        resource_type = %s,
                        planswift_type = %s,
                        planswift_name = %s,
                        planswift_location = %s,
                        drawing_label = %s,
                        source_item = %s,
                        product_number = %s,
                        division = %s,
                        labor_per = %s,
                        labor_calc = %s,
                        notes = %s,
                        order_index = %s,
                        updated_at = NOW(),
                        updated_by_user_id = %s,
                        updated_by_email = %s
                    WHERE id = %s AND estimate_id = %s
                    """,
                    (
                        item.get("item_number"),
                        item.get("description"),
                        round(qty, 4),
                        round(hours, 2),
                        item.get("uom"),
                        round(unit_cost, 2),
                        round(extended, 2),
                        round(line_markup, 2),
                        round(unit_sell, 2),
                        round(extended_sell, 2),
                        parsed_job_cost_code_id,
                        (item.get("resource_type") or "other").lower(),
                        normalize_text(item.get("planswift_type")),
                        normalize_text(item.get("planswift_name")),
                        normalize_text(item.get("planswift_location")),
                        normalize_text(item.get("drawing_label")),
                        normalize_text(item.get("source_item")),
                        normalize_text(item.get("product_number")),
                        division_text,
                        round(parse_decimal(item.get("labor_per")), 4) if item.get("labor_per") not in (None, "") else None,
                        normalize_text(item.get("labor_calc")),
                        item.get("notes"),
                        int(item.get("order_index") or index),
                        current_user_id,
                        current_email,
                        incoming_item_id,
                        estimate_id,
                    ),
                )
                log_estimate_item_change(
                    cursor,
                    estimate_id,
                    incoming_item_id,
                    "updated",
                    user_id=current_user_id,
                    user_email=current_email,
                    snapshot={
                        "item_number": item.get("item_number"),
                        "description": item.get("description"),
                        "quantity": round(qty, 4),
                        "hours": round(hours, 2),
                        "uom": item.get("uom"),
                        "unit_cost": round(unit_cost, 2),
                        "extended_cost": round(extended, 2),
                        "markup_percent": round(line_markup, 2),
                        "unit_sell": round(unit_sell, 2),
                        "extended_sell": round(extended_sell, 2),
                        "job_cost_code_id": parsed_job_cost_code_id,
                        "resource_type": (item.get("resource_type") or "other").lower(),
                        "order_index": int(item.get("order_index") or index),
                    },
                )
                continue

            cursor.execute(
                """
                INSERT INTO estimate_items (
                    estimate_id, project_id, item_number, description, quantity, hours, uom,
                    unit_cost, extended_cost, markup_percent, unit_sell, extended_sell,
                    job_cost_code_id, resource_type, planswift_type, planswift_name,
                    planswift_location, drawing_label, source_item, product_number, division,
                    labor_per, labor_calc, notes, order_index,
                    created_at, updated_at, created_by_user_id, updated_by_user_id,
                    created_by_email, updated_by_email
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW(), %s, %s, %s, %s)
                RETURNING id
                """,
                (
                    estimate_id,
                    int(existing["project_id"]),
                    item.get("item_number"),
                    item.get("description"),
                    round(qty, 4),
                    round(hours, 2),
                    item.get("uom"),
                    round(unit_cost, 2),
                    round(extended, 2),
                    round(line_markup, 2),
                    round(unit_sell, 2),
                    round(extended_sell, 2),
                    parsed_job_cost_code_id,
                    (item.get("resource_type") or "other").lower(),
                    normalize_text(item.get("planswift_type")),
                    normalize_text(item.get("planswift_name")),
                    normalize_text(item.get("planswift_location")),
                    normalize_text(item.get("drawing_label")),
                    normalize_text(item.get("source_item")),
                    normalize_text(item.get("product_number")),
                    division_text,
                    round(parse_decimal(item.get("labor_per")), 4) if item.get("labor_per") not in (None, "") else None,
                    normalize_text(item.get("labor_calc")),
                    item.get("notes"),
                    int(item.get("order_index") or index),
                    current_user_id,
                    current_user_id,
                    current_email,
                    current_email,
                ),
            )
            inserted_item_id = int(cursor.fetchone()["id"])
            retained_item_ids.add(inserted_item_id)
            log_estimate_item_change(
                cursor,
                estimate_id,
                inserted_item_id,
                "created",
                user_id=current_user_id,
                user_email=current_email,
                snapshot={
                    "item_number": item.get("item_number"),
                    "description": item.get("description"),
                    "quantity": round(qty, 4),
                    "hours": round(hours, 2),
                    "uom": item.get("uom"),
                    "unit_cost": round(unit_cost, 2),
                    "extended_cost": round(extended, 2),
                    "markup_percent": round(line_markup, 2),
                    "unit_sell": round(unit_sell, 2),
                    "extended_sell": round(extended_sell, 2),
                    "job_cost_code_id": parsed_job_cost_code_id,
                    "resource_type": (item.get("resource_type") or "other").lower(),
                    "order_index": int(item.get("order_index") or index),
                },
            )

        removed_item_ids = sorted(existing_item_ids - retained_item_ids)
        if removed_item_ids:
            cursor.execute(
                """
                SELECT id, item_number, description, quantity, hours, uom,
                       unit_cost, extended_cost, markup_percent, unit_sell, extended_sell,
                       job_cost_code_id, resource_type, order_index
                FROM estimate_items
                WHERE estimate_id = %s AND id = ANY(%s)
                """,
                (estimate_id, removed_item_ids),
            )
            removed_rows = [dict(row) for row in cursor.fetchall()]
            for removed in removed_rows:
                log_estimate_item_change(
                    cursor,
                    estimate_id,
                    removed.get("id"),
                    "deleted",
                    user_id=current_user_id,
                    user_email=current_email,
                    snapshot=removed,
                )
            cursor.execute("DELETE FROM estimate_items WHERE estimate_id = %s AND id = ANY(%s)", (estimate_id, removed_item_ids))

        hydrated = hydrate_estimate(cursor, estimate_id)
        conn.commit()
        cursor.close()
        conn.close()

        return jsonify(
            {
                "success": True,
                "data": hydrated,
                "message": "Approved estimate updated as a new revision." if revision_created else "Estimate updated.",
                "revision_created": revision_created,
            }
        ), 200
    except Exception as e:
        if conn:
            conn.rollback()
        if cursor:
            cursor.close()
        if conn:
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/<int:estimate_id>", methods=["DELETE"])
@cross_origin()
def delete_estimate(estimate_id):
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        cursor.execute("DELETE FROM estimates WHERE id = %s RETURNING id", (estimate_id,))
        deleted = cursor.fetchone()
        if not deleted:
            conn.rollback()
            return jsonify({"success": False, "error": "Estimate not found"}), 404

        conn.commit()
        cursor.close()
        conn.close()
        return jsonify({"success": True, "message": "Estimate deleted"}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        if cursor:
            cursor.close()
        if conn:
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/<int:estimate_id>", methods=["PATCH"])
@cross_origin()
def update_estimate(estimate_id):
    """Update a subset of estimate fields (legacy compatibility)."""
    try:
        data = request.json

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        allowed_fields = ["estimated_value", "due_date", "submission_state", "outcome_state", "title", "estimator"]

        updates = []
        values = []
        for field in allowed_fields:
            if field in data:
                updates.append(f"{field} = %s")
                values.append(data[field])

        if not updates:
            cursor.close()
            conn.close()
            return jsonify({"success": False, "error": "No fields to update"}), 400

        values.append(estimate_id)

        query = f"UPDATE estimates SET {', '.join(updates)}, updated_at = NOW() WHERE id = %s RETURNING *"
        cursor.execute(query, values)
        estimate = cursor.fetchone()
        conn.commit()
        cursor.close()
        conn.close()

        if not estimate:
            return jsonify({"success": False, "error": "Estimate not found"}), 404

        return jsonify({"success": True, "data": estimate}), 200

    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/<int:estimate_id>/approval", methods=["POST"])
@token_required
@cross_origin()
def update_estimate_approval(current_user_id, current_email, estimate_id):
    """Approve or reject an estimate with actor and timestamp tracking and authority validation."""
    conn = None
    cursor = None
    try:
        payload = request.json or {}
        action = normalize_text(payload.get("action") or payload.get("status")).lower()
        notes = normalize_text(payload.get("notes")) or None

        if action not in {"approve", "approved", "reject", "rejected"}:
            return jsonify({"success": False, "error": "action must be approve or reject"}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        # Fetch estimate details
        cursor.execute(
            """
            SELECT id, estimated_value, approval_category FROM estimates WHERE id = %s
            """,
            (estimate_id,)
        )
        estimate_row = cursor.fetchone()
        if not estimate_row:
            conn.rollback()
            return jsonify({"success": False, "error": "Estimate not found"}), 404
        
        estimated_value = float(estimate_row[1]) if estimate_row[1] else 0
        approval_category = estimate_row[2] or "STANDARD"

        approving = action in {"approve", "approved"}

        # If approving, check user authority
        if approving:
            from core.approval_authority.routes import ensure_approval_authority_tables
            
            ensure_approval_authority_tables(cursor)
            
            # Check if user has authority for this category and value
            cursor.execute(
                """
                SELECT approval_limit, is_unlimited
                FROM user_approval_authorities
                WHERE user_id = %s AND approval_category = %s
                """,
                (current_user_id, approval_category)
            )
            
            auth_row = cursor.fetchone()
            
            if not auth_row:
                conn.rollback()
                return jsonify({
                    "success": False,
                    "error": f"User has no approval authority for {approval_category} estimates"
                }), 403
            
            approval_limit = float(auth_row[0]) if auth_row[0] else 0
            is_unlimited = bool(auth_row[1])
            
            # Check if user's limit is sufficient
            if not is_unlimited and estimated_value > approval_limit:
                conn.rollback()
                return jsonify({
                    "success": False,
                    "error": f"Estimate value (${estimated_value:,.2f}) exceeds your approval limit of ${approval_limit:,.2f} for {approval_category}",
                    "exceed_authority": True,
                    "user_limit": approval_limit,
                    "estimate_value": estimated_value
                }), 403

        cursor.execute(
            """
            UPDATE estimates
            SET submission_state = %s,
                submission_date = CASE WHEN %s THEN CURRENT_DATE ELSE submission_date END,
                approved_at = CASE WHEN %s THEN NOW() ELSE approved_at END,
                approved_by = CASE WHEN %s THEN %s ELSE approved_by END,
                rejected_at = CASE WHEN %s THEN NOW() ELSE NULL END,
                rejected_by = CASE WHEN %s THEN %s ELSE NULL END,
                approval_notes = COALESCE(%s, approval_notes),
                updated_at = NOW()
            WHERE id = %s
            """,
            (
                "APPROVED" if approving else "REJECTED",
                approving,
                approving,
                approving,
                current_user_id,
                not approving,
                not approving,
                current_user_id,
                notes,
                estimate_id,
            ),
        )

        hydrated = hydrate_estimate(cursor, estimate_id)
        conn.commit()

        return jsonify(
            {
                "success": True,
                "data": hydrated,
                "message": "Estimate approved" if approving else "Estimate rejected",
            }
        ), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "error": str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()



@estimates.route("/<int:estimate_id>/lock", methods=["POST"])
@token_required
@cross_origin()
def toggle_estimate_lock(current_user_id, current_email, estimate_id):
    """Toggle the locked state of an estimate. Locked estimates cannot have takeoffs changed."""
    conn = None
    cursor = None
    try:
        payload = request.json or {}
        is_locked = payload.get('is_locked')
        
        if is_locked is None:
            return jsonify({"success": False, "error": "is_locked must be provided"}), 400
        
        is_locked = bool(is_locked)
        
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)
        
        cursor.execute("SELECT id FROM estimates WHERE id = %s", (estimate_id,))
        if not cursor.fetchone():
            conn.rollback()
            return jsonify({"success": False, "error": "Estimate not found"}), 404
        
        cursor.execute(
            "UPDATE estimates SET is_locked = %s, updated_at = NOW() WHERE id = %s",
            (is_locked, estimate_id),
        )
        
        hydrated = hydrate_estimate(cursor, estimate_id)
        conn.commit()
        
        return jsonify({
            "success": True,
            "data": hydrated,
            "message": f"Estimate {'locked' if is_locked else 'unlocked'}",
        }), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "error": str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@estimates.route("/<int:estimate_id>/revisions", methods=["GET"])
@cross_origin()
def list_estimate_revisions(estimate_id):
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        cursor.execute("SELECT id FROM estimates WHERE id = %s", (estimate_id,))
        if not cursor.fetchone():
            cursor.close()
            conn.close()
            return jsonify({"success": False, "error": "Estimate not found"}), 404

        revisions = estimate_revisions_for(cursor, estimate_id)
        cursor.close()
        conn.close()
        return jsonify({"success": True, "data": revisions, "count": len(revisions)}), 200
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/<int:estimate_id>/item-changes", methods=["GET"])
@cross_origin()
def list_estimate_item_changes(estimate_id):
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        cursor.execute(
            """
            SELECT id, estimate_id, estimate_item_id, action, changed_at,
                   changed_by_user_id, changed_by_email, snapshot_json
            FROM estimate_item_changes
            WHERE estimate_id = %s
            ORDER BY changed_at DESC, id DESC
            LIMIT 1000
            """,
            (estimate_id,),
        )
        rows = [dict(row) for row in cursor.fetchall()]
        cursor.close()
        conn.close()
        return jsonify({"success": True, "data": rows, "count": len(rows)}), 200
    except Exception as e:
        if cursor:
            cursor.close()
        if conn:
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/<int:estimate_id>/planswift-import", methods=["POST"])
@token_required
@cross_origin()
def import_planswift_takeoff(current_user_id, current_email, estimate_id):
    conn = None
    cursor = None
    try:
        payload = request.json or {}
        options = payload.get("options") or {}
        rows = payload.get("rows") or []

        if not isinstance(rows, list) or len(rows) == 0:
            return jsonify({"success": False, "error": "rows is required and must contain at least one mapped row"}), 400

        pricing_mode = (options.get("pricing_mode") or "internal").lower()
        sum_duplicates = bool(options.get("sum_duplicates", True))
        replace_existing = bool(options.get("replace_existing", False))
        install_location = normalize_text(options.get("install_location") or payload.get("install_location"))
        install_year = int(options.get("install_year") or payload.get("install_year") or datetime.utcnow().year)
        revision_notes = normalize_text(options.get("revision_notes") or payload.get("revision_notes"))
        imported_by = normalize_text(options.get("imported_by") or payload.get("imported_by") or "planswift")

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        cursor.execute(
            """
             SELECT id, project_id, revision_number, overall_markup_percent,
                 material_markup_percent, labor_markup_percent,
                 subcontractor_markup_percent, equipment_markup_percent, other_markup_percent,
                                     contingency_percent, overhead_percent, profit_percent,
                                     tax_rate_percent, tax_apply_material, tax_apply_labor,
                                     tax_apply_subcontractor, tax_apply_equipment, tax_apply_other
            FROM estimates
            WHERE id = %s
            """,
            (estimate_id,),
        )
        estimate = cursor.fetchone()
        if not estimate:
            conn.rollback()
            return jsonify({"success": False, "error": "Estimate not found"}), 404
        estimate = _apply_default_estimate_markups(estimate, _get_markup_defaults(cursor))

        prepared_rows = []
        warnings = []
        item_count_start = 0

        cursor.execute("SELECT COUNT(*) AS count FROM estimate_items WHERE estimate_id = %s", (estimate_id,))
        count_row = cursor.fetchone()
        item_count_start = int(count_row["count"] or 0)

        if replace_existing:
            cursor.execute(
                """
                SELECT id, item_number, description, quantity, hours, uom,
                       unit_cost, extended_cost, markup_percent, unit_sell, extended_sell,
                       job_cost_code_id, resource_type, order_index
                FROM estimate_items
                WHERE estimate_id = %s
                """,
                (estimate_id,),
            )
            existing_rows = [dict(row) for row in cursor.fetchall()]
            for existing_item in existing_rows:
                log_estimate_item_change(
                    cursor,
                    estimate_id,
                    existing_item.get("id"),
                    "deleted",
                    user_id=current_user_id,
                    user_email=current_email,
                    snapshot=existing_item,
                )
            cursor.execute("DELETE FROM estimate_items WHERE estimate_id = %s", (estimate_id,))
            item_count_start = 0

        for idx, row in enumerate(rows):
            description = normalize_text(row.get("description")) or f"PlanSwift Item {idx + 1}"
            planswift_type = normalize_text(row.get("planswift_type") or row.get("type")) or "Takeoff"
            planswift_name = normalize_text(row.get("planswift_name") or row.get("name"))
            planswift_location = normalize_text(row.get("planswift_location") or row.get("location"))
            drawing_label = normalize_text(row.get("drawing_label"))
            source_item = normalize_text(row.get("source_item") or row.get("item"))
            product_number = normalize_text(row.get("product_number") or source_item)
            division = normalize_text(row.get("division"))
            resource_type = normalize_text(row.get("resource_type") or "material").lower()
            if resource_type not in {"material", "labor", "equipment", "subcontractor", "other"}:
                resource_type = "other"

            quantity = parse_decimal(row.get("quantity"))
            if quantity <= 0:
                quantity = 1

            hours = parse_decimal(row.get("hours"))
            if resource_type == "labor" and hours <= 0:
                hours = quantity

            markup_percent = parse_decimal(row.get("markup_percent"))
            if markup_percent == 0:
                markup_percent = resolve_item_markup(
                    {"resource_type": resource_type, "markup_percent": markup_percent},
                    estimate.get("overall_markup_percent"),
                    estimate.get("material_markup_percent"),
                    estimate.get("labor_markup_percent"),
                    estimate.get("subcontractor_markup_percent"),
                    estimate.get("equipment_markup_percent"),
                    estimate.get("other_markup_percent"),
                )

            input_unit_cost = parse_decimal(row.get("unit_cost"))
            labor_cost = 0.0
            material_cost = 0.0
            unit_cost = input_unit_cost
            labor_per = parse_decimal(row.get("labor_per")) if row.get("labor_per") not in (None, "") else 0.0
            labor_calc = normalize_text(row.get("labor_calc"))

            cost_code_text = normalize_text(row.get("cost_code") or division)
            raw_job_cost_code_id = row.get("job_cost_code_id")
            job_cost_code_id = int(raw_job_cost_code_id) if raw_job_cost_code_id not in (None, "") else None

            if pricing_mode == "internal":
                if resource_type == "labor":
                    labor_classification = normalize_text(row.get("labor_classification") or row.get("classification") or "default")
                    rate, warn = get_union_wage_rate(cursor, install_location, install_year, labor_classification)
                    unit_cost = rate
                    labor_cost = round(hours * rate, 2)
                    if warn:
                        warnings.append(f"Row {idx + 1}: {warn}")
                elif resource_type == "material":
                    matched = get_internal_material_pricing(
                        cursor,
                        description,
                        cost_code=cost_code_text,
                        product_number=product_number,
                    )
                    if matched is not None:
                        unit_cost = parse_decimal(matched.get("unit_cost"))
                        labor_per = parse_decimal(matched.get("labor_per"))
                        if hours <= 0 and labor_per > 0:
                            hours = round(quantity * labor_per, 2)
                    material_cost = round(quantity * unit_cost, 2)

            if resource_type == "material" and labor_per > 0:
                calc_hours = round(quantity * labor_per, 2)
                labor_calc = f"{round(quantity, 4)} x {round(labor_per, 4)} = {calc_hours}"

            extended_cost = round(quantity * unit_cost, 2)
            unit_sell = round(unit_cost * (1 + (markup_percent / 100)), 2)
            extended_sell = round(quantity * unit_sell, 2)

            if resource_type == "labor" and labor_cost == 0:
                labor_cost = round(hours * unit_cost, 2)
            if resource_type == "material" and material_cost == 0:
                material_cost = round(quantity * unit_cost, 2)

            prepared_rows.append(
                {
                    "item_number": normalize_text(row.get("item_number")) or str(item_count_start + idx + 1),
                    "description": description,
                    "resource_type": resource_type,
                    "planswift_type": planswift_type,
                    "planswift_name": planswift_name,
                    "planswift_location": planswift_location,
                    "drawing_label": drawing_label,
                    "source_item": source_item,
                    "product_number": product_number,
                    "division": division,
                    "quantity": quantity,
                    "hours": hours,
                    "uom": normalize_text(row.get("uom")) or ("HR" if resource_type == "labor" else "EA"),
                    "unit_cost": round(unit_cost, 2),
                    "extended_cost": extended_cost,
                    "markup_percent": round(markup_percent, 2),
                    "unit_sell": unit_sell,
                    "extended_sell": extended_sell,
                    "job_cost_code_id": int(job_cost_code_id) if job_cost_code_id else None,
                    "notes": normalize_text(row.get("notes")),
                    "labor_cost": round(labor_cost, 2),
                    "material_cost": round(material_cost, 2),
                    "labor_per": round(labor_per, 4) if labor_per > 0 else None,
                    "labor_calc": labor_calc,
                }
            )

        if sum_duplicates:
            prepared_rows = merge_duplicate_import_rows(prepared_rows)
        else:
            for idx, row in enumerate(prepared_rows):
                row["order_index"] = idx

        for idx, item in enumerate(prepared_rows):
            cursor.execute(
                """
                INSERT INTO estimate_items (
                    estimate_id, project_id, item_number, description, quantity, hours, uom,
                    unit_cost, extended_cost, markup_percent, unit_sell, extended_sell,
                    job_cost_code_id, resource_type, planswift_type, planswift_name,
                    planswift_location, drawing_label, source_item, product_number, division,
                    labor_per, labor_calc, notes, order_index, labor_cost, material_cost,
                    created_at, updated_at, created_by_user_id, updated_by_user_id,
                    created_by_email, updated_by_email
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW(), %s, %s, %s, %s)
                RETURNING id
                """,
                (
                    estimate_id,
                    int(estimate["project_id"]),
                    item.get("item_number") or str(item_count_start + idx + 1),
                    item.get("description"),
                    round(parse_decimal(item.get("quantity")), 4),
                    round(parse_decimal(item.get("hours")), 2),
                    item.get("uom"),
                    round(parse_decimal(item.get("unit_cost")), 2),
                    round(parse_decimal(item.get("extended_cost")), 2),
                    round(parse_decimal(item.get("markup_percent")), 2),
                    round(parse_decimal(item.get("unit_sell")), 2),
                    round(parse_decimal(item.get("extended_sell")), 2),
                    item.get("job_cost_code_id"),
                    item.get("resource_type"),
                    normalize_text(item.get("planswift_type")),
                    normalize_text(item.get("planswift_name")),
                    normalize_text(item.get("planswift_location")),
                    normalize_text(item.get("drawing_label")),
                    normalize_text(item.get("source_item")),
                    normalize_text(item.get("product_number")),
                    normalize_text(item.get("division")),
                    round(parse_decimal(item.get("labor_per")), 4) if item.get("labor_per") not in (None, "") else None,
                    normalize_text(item.get("labor_calc")),
                    item.get("notes"),
                    idx,
                    round(parse_decimal(item.get("labor_cost")), 2),
                    round(parse_decimal(item.get("material_cost")), 2),
                    current_user_id,
                    current_user_id,
                    current_email,
                    current_email,
                ),
            )
            inserted_item_id = int(cursor.fetchone()["id"])
            log_estimate_item_change(
                cursor,
                estimate_id,
                inserted_item_id,
                "created",
                user_id=current_user_id,
                user_email=current_email,
                snapshot=item,
            )

        cursor.execute(
            """
            SELECT COALESCE(SUM(extended_cost), 0) AS est_total,
                   COALESCE(SUM(extended_sell), 0) AS sell_total
            FROM estimate_items
            WHERE estimate_id = %s
            """,
            (estimate_id,),
        )
        totals = cursor.fetchone()
        estimated_value = round(parse_decimal(totals.get("est_total")), 2)
        sell_total = round(parse_decimal(totals.get("sell_total")), 2)

        contingency = parse_decimal(estimate.get("contingency_percent"))
        overhead = parse_decimal(estimate.get("overhead_percent"))
        profit = parse_decimal(estimate.get("profit_percent"))
        tax_amount = calculate_tax_amount_for_items(prepared_rows, estimate)
        pre_tax_total = sell_total if sell_total > 0 else compute_total(estimated_value, contingency, overhead, profit)
        total_with_markup = pre_tax_total + tax_amount
        next_revision = int(parse_decimal(estimate.get("revision_number"))) + 1

        cursor.execute(
            """
            UPDATE estimates
            SET revision_number = %s,
                install_location = %s,
                install_year = %s,
                estimated_value = %s,
                total_with_markup = %s,
                updated_at = NOW()
            WHERE id = %s
            """,
            (next_revision, install_location or None, install_year, estimated_value, round(total_with_markup, 2), estimate_id),
        )

        snapshot = {
            "pricing_mode": pricing_mode,
            "sum_duplicates": sum_duplicates,
            "replace_existing": replace_existing,
            "install_location": install_location,
            "install_year": install_year,
            "imported_rows": len(prepared_rows),
            "warnings": warnings,
        }

        cursor.execute(
            """
            INSERT INTO estimate_revisions (
                estimate_id, revision_number, import_source, imported_rows,
                imported_by, notes, snapshot_json
            ) VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)
            """,
            (
                estimate_id,
                next_revision,
                "planswift",
                len(prepared_rows),
                imported_by or "planswift",
                revision_notes or "PlanSwift import",
                json.dumps(snapshot),
            ),
        )

        cursor.execute(
            """
            INSERT INTO activity_log (project_id, action_type, details, items_created, triggered_by)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (
                int(estimate["project_id"]),
                "PLAN_SWIFT_IMPORT",
                f"Estimate {estimate_id} imported from PlanSwift (rev {next_revision}, {len(prepared_rows)} items)",
                len(prepared_rows),
                imported_by or "planswift",
            ),
        )

        hydrated = hydrate_estimate(cursor, estimate_id)
        conn.commit()
        cursor.close()
        conn.close()

        return jsonify(
            {
                "success": True,
                "data": {
                    "estimate": hydrated,
                    "imported_rows": len(prepared_rows),
                    "revision_number": next_revision,
                    "warnings": warnings,
                },
            }
        ), 200
    except Exception as e:
        if conn:
            conn.rollback()
        if cursor:
            cursor.close()
        if conn:
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/<int:estimate_id>/drawing-takeoffs-import", methods=["POST"])
@token_required
@cross_origin()
def import_drawing_takeoffs(current_user_id, current_email, estimate_id):
    conn = None
    cursor = None
    try:
        payload = request.json or {}
        replace_existing = bool(payload.get("replace_existing", False))
        sync_existing = bool(payload.get("sync_existing", True))

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)

        cursor.execute(
            """
            SELECT id, project_id, is_locked,
                   overall_markup_percent, material_markup_percent, labor_markup_percent,
                   subcontractor_markup_percent, equipment_markup_percent, other_markup_percent
            FROM estimates
            WHERE id = %s
            """,
            (estimate_id,),
        )
        estimate = cursor.fetchone()
        if not estimate:
            conn.rollback()
            return jsonify({"success": False, "error": "Estimate not found"}), 404
        if bool(estimate.get("is_locked")):
            conn.rollback()
            return jsonify({"success": False, "error": "Estimate is locked. Changes are not permitted."}), 400

        estimate = _apply_default_estimate_markups(estimate, _get_markup_defaults(cursor))

        cursor.execute(
            """
            SELECT
                ti.id AS takeoff_id,
                ti.type,
                ti.quantity,
                ti.unit,
                ti.description,
                ti.geometry,
                ti.job_cost_code_id,
                ti.page_number,
                d.sheet_number,
                d.title AS drawing_title,
                jcc.code AS job_cost_code,
                jcc.title AS job_cost_code_title
            FROM takeoff_items ti
            LEFT JOIN drawings d ON d.id = ti.drawing_id
            LEFT JOIN job_cost_codes jcc ON jcc.id = ti.job_cost_code_id
                        WHERE (
                                        ti.project_id = %s
                                        OR (ti.project_id IS NULL AND d.project_id = %s)
                                    )
            ORDER BY COALESCE(d.sheet_number, ''), ti.page_number, ti.id
            """,
                        (int(estimate.get("project_id")), int(estimate.get("project_id"))),
        )
        takeoff_rows = [dict(row) for row in cursor.fetchall()]

        if not takeoff_rows:
            conn.commit()
            return jsonify({"success": True, "data": hydrate_estimate(cursor, estimate_id), "imported_rows": 0, "created": 0, "updated": 0}), 200

        cursor.execute(
            """
            SELECT id, source_item, item_number, description, quantity, hours, uom,
                   unit_cost, extended_cost, markup_percent, unit_sell, extended_sell,
                   job_cost_code_id, resource_type, planswift_type, planswift_name,
                   planswift_location, drawing_label, product_number, division,
                   labor_per, labor_calc, notes, order_index
            FROM estimate_items
            WHERE estimate_id = %s
                            AND source_item LIKE %s
            """,
                        (estimate_id, "DRAWING_TAKEOFF:%"),
        )
        existing_takeoff_items = [dict(row) for row in cursor.fetchall()]
        existing_by_source = {normalize_text(row.get("source_item")): row for row in existing_takeoff_items}

        if replace_existing and existing_takeoff_items:
            for row in existing_takeoff_items:
                log_estimate_item_change(
                    cursor,
                    estimate_id,
                    row.get("id"),
                    "deleted",
                    user_id=current_user_id,
                    user_email=current_email,
                    snapshot=row,
                )
            cursor.execute(
                "DELETE FROM estimate_items WHERE estimate_id = %s AND source_item LIKE %s",
                (estimate_id, "DRAWING_TAKEOFF:%"),
            )
            existing_by_source = {}

        cursor.execute("SELECT COALESCE(MAX(order_index), -1) AS max_order FROM estimate_items WHERE estimate_id = %s", (estimate_id,))
        max_order = int((cursor.fetchone() or {}).get("max_order") or -1)

        created_count = 0
        updated_count = 0

        for row in takeoff_rows:
            source_item = f"DRAWING_TAKEOFF:{int(row.get('takeoff_id'))}"
            existing_item = existing_by_source.get(source_item)

            takeoff_type = normalize_text(row.get("type") or "count").lower()
            quantity = parse_decimal(row.get("quantity"))
            if quantity <= 0:
                quantity = 1
            uom = normalize_text(row.get("unit")) or ("EA" if takeoff_type == "count" else "")

            geometry = row.get("geometry") or {}
            location = normalize_text((geometry or {}).get("location")) if isinstance(geometry, dict) else ""
            label_from_geo = normalize_text((geometry or {}).get("label")) if isinstance(geometry, dict) else ""

            description = normalize_text(row.get("description")) or label_from_geo or f"{takeoff_type.title()} takeoff"
            sheet = normalize_text(row.get("sheet_number"))
            drawing_title = normalize_text(row.get("drawing_title"))
            drawing_label = sheet or drawing_title
            division = normalize_text(row.get("job_cost_code"))
            job_cost_code_id = int(row.get("job_cost_code_id")) if row.get("job_cost_code_id") not in (None, "") else None

            item_number = normalize_text(existing_item.get("item_number") if existing_item else "")
            if not item_number:
                max_order += 1
                item_number = str(max_order + 1)

            order_index = int(existing_item.get("order_index") if existing_item and existing_item.get("order_index") not in (None, "") else max_order + 1)
            if not existing_item:
                max_order = max(max_order, order_index)

            unit_cost = parse_decimal(existing_item.get("unit_cost") if existing_item else 0)
            resource_type = normalize_text((existing_item or {}).get("resource_type") or "material").lower() or "material"
            if resource_type not in {"material", "labor", "equipment", "subcontractor", "other"}:
                resource_type = "material"

            markup_percent = parse_decimal((existing_item or {}).get("markup_percent"))
            if markup_percent == 0:
                markup_percent = resolve_item_markup(
                    {"resource_type": resource_type, "markup_percent": 0},
                    estimate.get("overall_markup_percent"),
                    estimate.get("material_markup_percent"),
                    estimate.get("labor_markup_percent"),
                    estimate.get("subcontractor_markup_percent"),
                    estimate.get("equipment_markup_percent"),
                    estimate.get("other_markup_percent"),
                )

            hours = parse_decimal((existing_item or {}).get("hours"))
            labor_per = parse_decimal((existing_item or {}).get("labor_per")) if (existing_item or {}).get("labor_per") not in (None, "") else None
            labor_calc = normalize_text((existing_item or {}).get("labor_calc"))
            notes = (existing_item or {}).get("notes")

            extended_cost = round(quantity * unit_cost, 2)
            unit_sell = round(unit_cost * (1 + (markup_percent / 100)), 2)
            extended_sell = round(quantity * unit_sell, 2)

            if existing_item and not sync_existing:
                continue

            if existing_item:
                cursor.execute(
                    """
                    UPDATE estimate_items
                    SET description = %s,
                        quantity = %s,
                        hours = %s,
                        uom = %s,
                        unit_cost = %s,
                        extended_cost = %s,
                        markup_percent = %s,
                        unit_sell = %s,
                        extended_sell = %s,
                        job_cost_code_id = %s,
                        resource_type = %s,
                        planswift_type = %s,
                        planswift_name = %s,
                        planswift_location = %s,
                        drawing_label = %s,
                        source_item = %s,
                        division = %s,
                        labor_per = %s,
                        labor_calc = %s,
                        notes = %s,
                        order_index = %s,
                        updated_at = NOW(),
                        updated_by_user_id = %s,
                        updated_by_email = %s
                    WHERE id = %s AND estimate_id = %s
                    """,
                    (
                        description,
                        round(quantity, 4),
                        round(hours, 2),
                        uom,
                        round(unit_cost, 2),
                        round(extended_cost, 2),
                        round(markup_percent, 2),
                        round(unit_sell, 2),
                        round(extended_sell, 2),
                        job_cost_code_id,
                        resource_type,
                        takeoff_type,
                        label_from_geo or description,
                        location or None,
                        drawing_label or None,
                        source_item,
                        division or None,
                        round(parse_decimal(labor_per), 4) if labor_per not in (None, "") else None,
                        labor_calc or None,
                        notes,
                        order_index,
                        current_user_id,
                        current_email,
                        int(existing_item.get("id")),
                        estimate_id,
                    ),
                )
                updated_count += 1
                log_estimate_item_change(
                    cursor,
                    estimate_id,
                    existing_item.get("id"),
                    "updated",
                    user_id=current_user_id,
                    user_email=current_email,
                    snapshot={
                        "source_item": source_item,
                        "description": description,
                        "quantity": round(quantity, 4),
                        "uom": uom,
                        "job_cost_code_id": job_cost_code_id,
                        "division": division,
                        "planswift_type": takeoff_type,
                        "drawing_label": drawing_label,
                    },
                )
            else:
                cursor.execute(
                    """
                    INSERT INTO estimate_items (
                        estimate_id, project_id, item_number, description, quantity, hours, uom,
                        unit_cost, extended_cost, markup_percent, unit_sell, extended_sell,
                        job_cost_code_id, resource_type, planswift_type, planswift_name,
                        planswift_location, drawing_label, source_item, product_number, division,
                        labor_per, labor_calc, notes, order_index,
                        created_at, updated_at, created_by_user_id, updated_by_user_id,
                        created_by_email, updated_by_email
                    ) VALUES (
                        %s, %s, %s, %s, %s, %s, %s,
                        %s, %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        NOW(), NOW(), %s, %s, %s, %s
                    )
                    RETURNING id
                    """,
                    (
                        estimate_id,
                        int(estimate.get("project_id")),
                        item_number,
                        description,
                        round(quantity, 4),
                        round(hours, 2),
                        uom,
                        round(unit_cost, 2),
                        round(extended_cost, 2),
                        round(markup_percent, 2),
                        round(unit_sell, 2),
                        round(extended_sell, 2),
                        job_cost_code_id,
                        resource_type,
                        takeoff_type,
                        label_from_geo or description,
                        location or None,
                        drawing_label or None,
                        source_item,
                        None,
                        division or None,
                        round(parse_decimal(labor_per), 4) if labor_per not in (None, "") else None,
                        labor_calc or None,
                        notes,
                        order_index,
                        current_user_id,
                        current_user_id,
                        current_email,
                        current_email,
                    ),
                )
                inserted_id = int(cursor.fetchone()["id"])
                created_count += 1
                log_estimate_item_change(
                    cursor,
                    estimate_id,
                    inserted_id,
                    "created",
                    user_id=current_user_id,
                    user_email=current_email,
                    snapshot={
                        "source_item": source_item,
                        "description": description,
                        "quantity": round(quantity, 4),
                        "uom": uom,
                        "job_cost_code_id": job_cost_code_id,
                        "division": division,
                        "planswift_type": takeoff_type,
                        "drawing_label": drawing_label,
                    },
                )

        hydrated = hydrate_estimate(cursor, estimate_id)
        conn.commit()
        cursor.close()
        conn.close()

        return jsonify(
            {
                "success": True,
                "data": hydrated,
                "imported_rows": len(takeoff_rows),
                "created": created_count,
                "updated": updated_count,
                "message": "Drawing takeoffs imported into estimate line items.",
            }
        ), 200
    except Exception as e:
        if conn:
            conn.rollback()
        if cursor:
            cursor.close()
        if conn:
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/<int:estimate_id>/convert-to-change-order", methods=["POST"])
@cross_origin()
def convert_estimate_to_change_order(estimate_id):
    """Convert an estimate record into a draft change order with copied line items."""
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        ensure_estimate_tables(cursor)
        ensure_change_order_tables(cursor)

        estimate = hydrate_estimate(cursor, estimate_id)
        if not estimate:
            conn.rollback()
            return jsonify({"success": False, "error": "Estimate not found"}), 404

        project_id = int(estimate["project_id"])
        items = estimate.get("items") or []

        cursor.execute(
            "SELECT COALESCE(MAX(co_order_number), 0) + 1 AS next_order FROM change_orders WHERE project_id = %s",
            (project_id,),
        )
        next_order = int(cursor.fetchone()["next_order"])

        estimate_number = estimate.get("estimate_number") or str(estimate_id)
        co_number = f"CO-{str(next_order).zfill(3)}"
        description = f"Converted from Estimate {estimate_number}: {estimate.get('title') or 'Estimate'}"

        base_estimate_value = parse_decimal(estimate.get("estimated_value"))
        contingency_pct = parse_decimal(estimate.get("contingency_percent"))
        overhead_pct = parse_decimal(estimate.get("overhead_percent"))
        profit_pct = parse_decimal(estimate.get("profit_percent"))

        estimate_with_contingency = base_estimate_value * (1 + contingency_pct / 100)
        approved_amount, net_change = compute_financials(
            0,
            estimate_with_contingency,
            overhead_pct,
            profit_pct,
        )

        cursor.execute(
            """
            INSERT INTO change_orders (
                project_id, co_number, co_order_number, description,
                status, status_date, date_issued, cpr_reference, source_estimate_id,
                original_amount, approved_amount, overhead_percent, profit_percent, net_change,
                scope_of_work, notes, attachments, created_by, updated_by
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                project_id,
                co_number,
                next_order,
                description,
                "draft",
                None,
                datetime.utcnow().date(),
                f"Estimate {estimate_number}",
                estimate_id,
                0,
                round(approved_amount, 2),
                round(overhead_pct, 2),
                round(profit_pct, 2),
                round(net_change, 2),
                estimate.get("scope_of_work"),
                f"Auto-converted from Estimate {estimate_number}.\n\n{estimate.get('notes') or ''}".strip(),
                estimate.get("attachments") or [],
                None,
                None,
            ),
        )
        change_order_id = int(cursor.fetchone()["id"])

        for index, item in enumerate(items):
            qty = parse_decimal(item.get("quantity"))
            unit_cost = parse_decimal(item.get("unit_cost"))
            extended = parse_decimal(item.get("extended_cost")) if item.get("extended_cost") not in (None, "") else qty * unit_cost
            cursor.execute(
                """
                INSERT INTO change_order_items (
                    change_order_id, item_number, description, quantity, uom,
                    unit_price, extended_amount, job_cost_code_id,
                    resource_type, tax_code, order_index
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    change_order_id,
                    item.get("item_number"),
                    item.get("description"),
                    qty,
                    item.get("uom"),
                    round(unit_cost, 2),
                    round(extended, 2),
                    item.get("job_cost_code_id"),
                    (item.get("resource_type") or "other").lower(),
                    None,
                    int(item.get("order_index") or index),
                ),
            )

        updated_project_total = recalculate_project_prime_co_total(cursor, project_id)
        change_order_data = hydrate_change_order(cursor, change_order_id)

        conn.commit()
        cursor.close()
        conn.close()
        
        return jsonify({"success": True, "data": change_order_data}), 200
    except Exception as e:
        if conn:
            conn.rollback()
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route('/<int:primary_id>/consolidate', methods=['POST'])
@token_required
@cross_origin()
def consolidate_estimates(current_user_id, current_email, primary_id):
    """Consolidate multiple duplicate estimates into one primary estimate.
    
    This endpoint merges duplicate estimates for the same project. It combines
    all line items from secondary estimates into the primary estimate and
    optionally deletes the secondary estimates.
    
    Request body:
    {
        "secondary_ids": [list of estimate IDs to merge into primary],
        "delete_secondary": true/false,  // Default: true
        "primary_data": {  // Fields to set on primary estimate
            "title": "...",
            "estimated_value": ...,
            ...
        }
    }
    
    Returns: {success, primary_estimate, moved_items_count, deleted_estimates_count}
    """
    try:
        data = request.json or {}
        secondary_ids = data.get('secondary_ids', [])
        delete_secondary = data.get('delete_secondary', True)
        primary_data = data.get('primary_data', {})
        
        if not secondary_ids:
            return jsonify({'success': False, 'error': 'No secondary_ids provided'}), 400
        
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        ensure_estimate_tables(cursor)
        
        # Verify primary estimate exists and get its project_id
        cursor.execute('SELECT id, project_id FROM estimates WHERE id = %s', (primary_id,))
        primary_row = cursor.fetchone()
        if not primary_row:
            conn.close()
            return jsonify({'success': False, 'error': f'Primary estimate {primary_id} not found'}), 404
        
        primary_project_id = primary_row['project_id']
        
        # Verify all secondary estimates exist and are for the same project
        for sec_id in secondary_ids:
            cursor.execute('SELECT id, project_id FROM estimates WHERE id = %s', (sec_id,))
            sec_row = cursor.fetchone()
            if not sec_row:
                conn.close()
                return jsonify({'success': False, 'error': f'Secondary estimate {sec_id} not found'}), 404
            
            if sec_row['project_id'] != primary_project_id:
                conn.close()
                return jsonify({
                    'success': False,
                    'error': f'Estimate {sec_id} belongs to different project'
                }), 400
        
        # Move all line items from secondary estimates to primary
        total_moved = 0
        for sec_id in secondary_ids:
            # Get all items from secondary estimate
            cursor.execute(
                'SELECT * FROM estimate_items WHERE estimate_id = %s ORDER BY order_index ASC, id ASC',
                (sec_id,)
            )
            sec_items = cursor.fetchall()
            
            # Find max order_index in primary estimate
            cursor.execute(
                'SELECT COALESCE(MAX(order_index), 0) as max_idx FROM estimate_items WHERE estimate_id = %s',
                (primary_id,)
            )
            max_idx_row = cursor.fetchone()
            next_idx = int(max_idx_row['max_idx'] or 0) + 1
            
            # Move each item
            for idx, item in enumerate(sec_items):
                cursor.execute(
                    '''UPDATE estimate_items 
                       SET estimate_id = %s, order_index = %s, updated_at = NOW()
                       WHERE id = %s''',
                    (primary_id, next_idx + idx, item['id'])
                )
                total_moved += cursor.rowcount
        
        # Update primary estimate with provided data
        if primary_data:
            set_clauses = []
            values = []
            for key, value in primary_data.items():
                if key in ['title', 'estimated_value', 'submission_state', 'outcome_state', 'notes']:
                    set_clauses.append(f'{key} = %s')
                    values.append(value)
            
            if set_clauses:
                values.append(primary_id)
                cursor.execute(
                    f'UPDATE estimates SET {", ".join(set_clauses)}, updated_at = NOW() WHERE id = %s',
                    tuple(values)
                )
        
        # Delete secondary estimates if requested
        deleted_count = 0
        if delete_secondary:
            for sec_id in secondary_ids:
                cursor.execute('DELETE FROM estimates WHERE id = %s', (sec_id,))
                deleted_count += cursor.rowcount
        
        conn.commit()
        
        # Get updated primary estimate
        primary = hydrate_estimate(cursor, primary_id)
        
        cursor.close()
        conn.close()
        
        return jsonify({
            'success': True,
            'primary_estimate': primary,
            'moved_items_count': total_moved,
            'deleted_estimates_count': deleted_count
        }), 200
        
    except Exception as e:
        if conn:
            conn.rollback()
            conn.close()
        return jsonify({'success': False, 'error': str(e)}), 500

        return jsonify({
            "success": True,
            "message": "Estimate converted to Change Order",
            "data": {
                "estimate_id": estimate_id,
                "change_order": change_order_data,
            },
            "project_prime_contract_change_order_total": updated_project_total,
        }), 201

    except Exception as e:
        if conn:
            conn.rollback()
        if cursor:
            cursor.close()
        if conn:
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500


@estimates.route("/<int:estimate_id>/convert-to-prime-contract", methods=["POST"])
@cross_origin()
def convert_estimate_to_prime_contract(estimate_id):
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        ensure_estimate_tables(cursor)
        estimate = hydrate_estimate(cursor, estimate_id)
        if not estimate:
            conn.rollback()
            return jsonify({"success": False, "error": "Estimate not found"}), 404

        project_id = int(estimate["project_id"])
        estimated_value = parse_decimal(estimate.get("total_with_markup") or estimate.get("estimated_value"))

        cursor.execute(
            """
            UPDATE projects
            SET prime_contract_amount = %s,
                prime_contract_billing_type = COALESCE(prime_contract_billing_type, 'Lump Sum'),
                revised_contract_amount = COALESCE(%s + COALESCE(prime_contract_change_order_total, 0), %s),
                updated_at = NOW()
            WHERE id = %s
            RETURNING id, project_number, project_name, prime_contract_amount,
                      prime_contract_billing_type, prime_contract_change_order_total,
                      revised_contract_amount
            """,
            (estimated_value, estimated_value, estimated_value, project_id),
        )
        project_row = cursor.fetchone()

        conn.commit()
        cursor.close()
        conn.close()

        return jsonify({
            "success": True,
            "message": "Estimate converted to Prime Contract",
            "data": {
                "estimate_id": estimate_id,
                "project": dict(project_row) if project_row else None,
            },
        }), 200

    except Exception as e:
        if conn:
            conn.rollback()
        if cursor:
            cursor.close()
        if conn:
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500
