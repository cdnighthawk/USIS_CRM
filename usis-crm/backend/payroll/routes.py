"""Certified Payroll module – Davis-Bacon / California DIR eCPR compliance.

Tables managed here:
  payroll_employees        – employees linked to a project
  payroll_periods          – one row per weekly payroll period
  payroll_entries          – one row per employee per payroll period
  payroll_prevailing_rates – prevailing-wage lookup by classification

PDF generation uses ReportLab (reportlab package).
CSV/Excel export is plain CSV text.
"""
from __future__ import annotations

import csv
import io
import json
import os
import xml.etree.ElementTree as ET
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple

from flask import Response, jsonify, request, send_file

from core.auth.routes import token_required
from payroll import payroll_bp
from utils.db import get_db_connection

# ---------------------------------------------------------------------------
# DB bootstrap
# ---------------------------------------------------------------------------

SKILL_LEVEL_VALUES = {'apprentice', 'journeyman'}


def _column_exists(cur, table_name: str, column_name: str) -> bool:
    cur.execute(
        """
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = %s AND column_name = %s
        """,
        (table_name, column_name),
    )
    return cur.fetchone() is not None

def ensure_payroll_tables() -> None:
    """Create payroll tables if they don't exist."""
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            # Employees ----------------------------------------------------------
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS payroll_employees (
                    id              SERIAL PRIMARY KEY,
                    project_id      INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    name            VARCHAR(150) NOT NULL,
                    ssn_last4       VARCHAR(4),
                    address         VARCHAR(300),
                    union_affiliation VARCHAR(100),
                    classifications JSONB DEFAULT '[]'::jsonb,
                    is_active       BOOLEAN DEFAULT TRUE,
                    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_pe_project ON payroll_employees(project_id)"
            )

            # Payroll periods ----------------------------------------------------
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS payroll_periods (
                    id              SERIAL PRIMARY KEY,
                    project_id      INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    payroll_number  INTEGER,
                    week_ending     DATE NOT NULL,
                    status          VARCHAR(20) DEFAULT 'Draft',
                    certified_by    INTEGER REFERENCES users(id),
                    certified_at    TIMESTAMP,
                    notes           TEXT,
                    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_pp_project ON payroll_periods(project_id)"
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_pp_status  ON payroll_periods(status)"
            )

            # Payroll entries ----------------------------------------------------
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS payroll_entries (
                    id                SERIAL PRIMARY KEY,
                    payroll_period_id INTEGER NOT NULL REFERENCES payroll_periods(id) ON DELETE CASCADE,
                    employee_id       INTEGER NOT NULL REFERENCES payroll_employees(id),
                    classification    VARCHAR(100),
                    skill_level       VARCHAR(20) DEFAULT 'journeyman' CHECK (skill_level IN ('apprentice', 'journeyman')),
                    hours             JSONB DEFAULT '{}'::jsonb,
                    straight_hours    NUMERIC(6,2) DEFAULT 0,
                    ot_hours          NUMERIC(6,2) DEFAULT 0,
                    hourly_rate       NUMERIC(10,2) DEFAULT 0,
                    ot_rate           NUMERIC(10,2) DEFAULT 0,
                    fringe_rate       NUMERIC(10,2) DEFAULT 0,
                    gross_pay         NUMERIC(12,2) DEFAULT 0,
                    fringe_amount     NUMERIC(12,2) DEFAULT 0,
                    deductions        NUMERIC(12,2) DEFAULT 0,
                    net_pay           NUMERIC(12,2) DEFAULT 0,
                    withholding_exemptions INTEGER DEFAULT 0,
                    notes             TEXT,
                    updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            if not _column_exists(cur, 'payroll_entries', 'skill_level'):
                cur.execute(
                    """
                    ALTER TABLE payroll_entries
                    ADD COLUMN skill_level VARCHAR(20) DEFAULT 'journeyman'
                    CHECK (skill_level IN ('apprentice', 'journeyman'))
                    """
                )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_pentry_period ON payroll_entries(payroll_period_id)"
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_pentry_emp ON payroll_entries(employee_id)"
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_pentry_class_level ON payroll_entries(classification, skill_level)"
            )
            cur.execute(
                """
                CREATE UNIQUE INDEX IF NOT EXISTS uq_pentry_period_emp
                ON payroll_entries(payroll_period_id, employee_id)
                """
            )

            # Prevailing-wage rates ----------------------------------------------
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS payroll_prevailing_rates (
                    id               SERIAL PRIMARY KEY,
                    project_id       INTEGER REFERENCES projects(id) ON DELETE CASCADE,
                    classification   VARCHAR(100) NOT NULL,
                    skill_level      VARCHAR(20) NOT NULL DEFAULT 'journeyman' CHECK (skill_level IN ('apprentice', 'journeyman')),
                    straight_rate    NUMERIC(10,2) NOT NULL,
                    ot_rate          NUMERIC(10,2),
                    fringe_rate      NUMERIC(10,2) DEFAULT 0,
                    effective_date   DATE,
                    notes            TEXT,
                    created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            if not _column_exists(cur, 'payroll_prevailing_rates', 'skill_level'):
                cur.execute(
                    """
                    ALTER TABLE payroll_prevailing_rates
                    ADD COLUMN skill_level VARCHAR(20) NOT NULL DEFAULT 'journeyman'
                    CHECK (skill_level IN ('apprentice', 'journeyman'))
                    """
                )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_pwr_project ON payroll_prevailing_rates(project_id)"
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_pwr_class ON payroll_prevailing_rates(classification)"
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_pwr_class_level ON payroll_prevailing_rates(classification, skill_level)"
            )

            # Audit trail -------------------------------------------------------
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS payroll_audit_log (
                    id               SERIAL PRIMARY KEY,
                    payroll_period_id INTEGER,
                    employee_id      INTEGER,
                    action           VARCHAR(50) NOT NULL,
                    entity_type      VARCHAR(50) NOT NULL,
                    entity_id        INTEGER,
                    performed_by     INTEGER,
                    details          JSONB,
                    created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_pal_period ON payroll_audit_log(payroll_period_id)"
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_pal_employee ON payroll_audit_log(employee_id)"
            )

        conn.commit()
        print("✅ Payroll tables ready")
    except Exception as exc:
        if conn:
            conn.rollback()
        print(f"⚠️  Payroll table setup error: {exc}")
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# Helper utilities
# ---------------------------------------------------------------------------

DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def _normalize_skill_level(value: Any) -> str:
    level = str(value or 'journeyman').strip().lower()
    return level if level in SKILL_LEVEL_VALUES else 'journeyman'


def _normalize_classifications(raw: Any) -> List[Dict[str, Any]]:
    normalized: List[Dict[str, Any]] = []
    if not isinstance(raw, list):
        return normalized
    for item in raw:
        if not isinstance(item, dict):
            continue
        code = str(item.get('code') or '').strip()
        if not code:
            continue
        rate = float(item.get('rate') or 0)
        fringe_rate = float(item.get('fringe_rate') or 0)
        skill_level = _normalize_skill_level(item.get('skill_level') or item.get('level'))
        normalized.append(
            {
                'code': code,
                'skill_level': skill_level,
                'rate': rate,
                'fringe_rate': fringe_rate,
            }
        )
    return normalized


def _sum_hours(hours: Dict[str, Any]) -> Tuple[float, float]:
    """Return (straight_hours, ot_hours) from a hours-JSON dict.

    The dict may contain keys like:
      mon_st / mon_ot  (explicit ST/OT per day)
    or plain:
      mon, tue, ...    (daily totals – OT computed as hours > 8 per day)
    """
    st = 0.0
    ot = 0.0
    if not hours:
        return 0.0, 0.0

    # Explicit ST / OT keys take priority
    if any(f"{d}_st" in hours or f"{d}_ot" in hours for d in DAYS):
        for d in DAYS:
            st += float(hours.get(f"{d}_st") or 0)
            ot += float(hours.get(f"{d}_ot") or 0)
    else:
        # Infer OT as hours > 8 per day
        for d in DAYS:
            daily = float(hours.get(d) or 0)
            if daily > 8:
                st += 8.0
                ot += daily - 8.0
            else:
                st += daily
    return round(st, 2), round(ot, 2)


def _calc_entry(
    hours: Dict[str, Any],
    hourly_rate: float,
    fringe_rate: float,
    deductions: float,
) -> Dict[str, float]:
    """Compute straight_hours, ot_hours, gross_pay, fringe_amount, net_pay."""
    st, ot = _sum_hours(hours)
    ot_rate = round(hourly_rate * 1.5, 4)
    total_hours = st + ot
    gross = round(st * hourly_rate + ot * ot_rate, 2)
    fringe = round(total_hours * fringe_rate, 2)
    net = round(gross - deductions, 2)
    return {
        "straight_hours": st,
        "ot_hours": ot,
        "ot_rate": ot_rate,
        "gross_pay": gross,
        "fringe_amount": fringe,
        "net_pay": net,
    }


def _row_to_dict(cur, row) -> Dict[str, Any]:
    """Convert a psycopg2 row tuple to a dict using cursor description."""
    return {desc[0]: row[i] for i, desc in enumerate(cur.description)}


def _jsonify_row(cur, row) -> Any:
    """Return a single psycopg2 row as a JSON-serialisable dict."""
    d = _row_to_dict(cur, row)
    # Convert date/datetime to ISO strings
    for k, v in d.items():
        if isinstance(v, (date, datetime)):
            d[k] = v.isoformat()
    return d


def _jsonify_rows(cur, rows) -> List[Dict[str, Any]]:
    return [_jsonify_row(cur, r) for r in rows]


def _row_with_columns(columns: List[str], row: Any) -> Dict[str, Any]:
    """Build a JSON-safe dict from an explicit column list and tuple row."""
    if not row:
        return {}
    data = {columns[i]: row[i] for i in range(len(columns))}
    for k, v in data.items():
        if isinstance(v, (date, datetime)):
            data[k] = v.isoformat()
    return data


def _log_audit(
    conn,
    *,
    action: str,
    entity_type: str,
    entity_id: Optional[int],
    performed_by: Optional[int],
    payroll_period_id: Optional[int] = None,
    employee_id: Optional[int] = None,
    details: Optional[Dict[str, Any]] = None,
) -> None:
    """Write a payroll audit-log row."""
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO payroll_audit_log (
                payroll_period_id, employee_id, action, entity_type,
                entity_id, performed_by, details
            ) VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)
            """,
            (
                payroll_period_id,
                employee_id,
                action,
                entity_type,
                entity_id,
                performed_by,
                json.dumps(details or {}),
            ),
        )


# ---------------------------------------------------------------------------
# Dashboard / Summary
# ---------------------------------------------------------------------------

@payroll_bp.route("/api/payroll/projects/<int:project_id>/summary", methods=["GET"])
@token_required
def get_payroll_summary(current_user_id, current_email, project_id: int):
    """Summary cards for the dashboard – current period, totals, compliance."""
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            # Latest period
            cur.execute(
                """
                SELECT id, payroll_number, week_ending, status
                FROM payroll_periods
                WHERE project_id = %s
                ORDER BY week_ending DESC
                LIMIT 1
                """,
                (project_id,),
            )
            latest = cur.fetchone()
            latest_columns = ['id', 'payroll_number', 'week_ending', 'status']

            # Active employees
            cur.execute(
                "SELECT COUNT(*) FROM payroll_employees WHERE project_id = %s AND is_active = TRUE",
                (project_id,),
            )
            emp_count = cur.fetchone()[0]

            # Open (Draft) periods
            cur.execute(
                "SELECT COUNT(*) FROM payroll_periods WHERE project_id = %s AND status = 'Draft'",
                (project_id,),
            )
            draft_count = cur.fetchone()[0]

            # Last period totals
            period_totals = {"total_hours": 0, "total_gross": 0, "employee_count": 0}
            if latest:
                cur.execute(
                    """
                    SELECT
                        COALESCE(SUM(straight_hours + ot_hours), 0) AS total_hours,
                        COALESCE(SUM(gross_pay), 0) AS total_gross,
                        COUNT(*) AS emp_count
                    FROM payroll_entries
                    WHERE payroll_period_id = %s
                    """,
                    (latest[0],),
                )
                row = cur.fetchone()
                if row:
                    period_totals = {
                        "total_hours": float(row[0]),
                        "total_gross": float(row[1]),
                        "employee_count": int(row[2]),
                    }

            # Compliance – check any entry below prevailing rate
            cur.execute(
                """
                SELECT COUNT(*) FROM payroll_entries pe
                JOIN payroll_periods pp ON pp.id = pe.payroll_period_id
                JOIN payroll_prevailing_rates pr
                    ON pr.classification = pe.classification
                    AND COALESCE(pr.skill_level, 'journeyman') = COALESCE(pe.skill_level, 'journeyman')
                    AND (pr.project_id = pp.project_id OR pr.project_id IS NULL)
                WHERE pp.project_id = %s
                  AND pe.hourly_rate < pr.straight_rate
                """,
                (project_id,),
            )
            violations = cur.fetchone()[0]

        return jsonify(
            {
                "success": True,
                "summary": {
                    "current_period": _row_with_columns(latest_columns, latest) if latest else None,
                    "active_employees": emp_count,
                    "draft_periods": draft_count,
                    "compliance_violations": violations,
                    **period_totals,
                },
            }
        )
    except Exception as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# Payroll Periods
# ---------------------------------------------------------------------------

@payroll_bp.route("/api/payroll/projects/<int:project_id>/periods", methods=["GET"])
@token_required
def list_payroll_periods(current_user_id, current_email, project_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    pp.*,
                    COALESCE(SUM(pe.straight_hours + pe.ot_hours), 0) AS total_hours,
                    COALESCE(SUM(pe.gross_pay), 0) AS total_gross,
                    COUNT(pe.id) AS entry_count
                FROM payroll_periods pp
                LEFT JOIN payroll_entries pe ON pe.payroll_period_id = pp.id
                WHERE pp.project_id = %s
                GROUP BY pp.id
                ORDER BY pp.week_ending DESC
                """,
                (project_id,),
            )
            rows = cur.fetchall()
            return jsonify({"success": True, "periods": _jsonify_rows(cur, rows)})
    except Exception as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/projects/<int:project_id>/payroll-periods", methods=["GET"])
@token_required
def list_project_payroll_periods_alias(current_user_id, current_email, project_id: int):
    return list_payroll_periods(current_user_id, current_email, project_id)


@payroll_bp.route("/api/payroll/projects/<int:project_id>/periods", methods=["POST"])
@token_required
def create_payroll_period(current_user_id, current_email, project_id: int):
    data = request.get_json() or {}
    week_ending = data.get("week_ending")
    if not week_ending:
        return jsonify({"success": False, "message": "week_ending is required"}), 400

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            # Auto-increment payroll number for this project
            cur.execute(
                "SELECT COALESCE(MAX(payroll_number), 0) + 1 FROM payroll_periods WHERE project_id = %s",
                (project_id,),
            )
            next_num = cur.fetchone()[0]

            cur.execute(
                """
                INSERT INTO payroll_periods (project_id, payroll_number, week_ending, status, notes)
                VALUES (%s, %s, %s, 'Draft', %s)
                RETURNING *
                """,
                (project_id, next_num, week_ending, data.get("notes")),
            )
            row = cur.fetchone()
            row_json = _jsonify_row(cur, row)
            _log_audit(
                conn,
                action='created',
                entity_type='payroll_period',
                entity_id=row_json['id'],
                payroll_period_id=row_json['id'],
                performed_by=current_user_id,
                details={'project_id': project_id, 'week_ending': week_ending},
            )
            conn.commit()
            return jsonify({"success": True, "period": row_json}), 201
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/projects/<int:project_id>/payroll-periods", methods=["POST"])
@token_required
def create_project_payroll_period_alias(current_user_id, current_email, project_id: int):
    return create_payroll_period(current_user_id, current_email, project_id)


@payroll_bp.route("/api/payroll/periods/<int:period_id>", methods=["GET"])
@token_required
def get_payroll_period(current_user_id, current_email, period_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM payroll_periods WHERE id = %s",
                (period_id,),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({"success": False, "message": "Period not found"}), 404
            return jsonify({"success": True, "period": _jsonify_row(cur, row)})
    except Exception as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/payroll/periods/<int:period_id>", methods=["PATCH"])
@token_required
def update_payroll_period(current_user_id, current_email, period_id: int):
    data = request.get_json() or {}
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            # Build dynamic SET clause
            allowed = {"status", "notes", "week_ending", "payroll_number"}
            sets, vals = [], []
            for field in allowed:
                if field in data:
                    sets.append(f"{field} = %s")
                    vals.append(data[field])

            # Handle certification
            if data.get("status") == "Certified":
                sets.append("certified_by = %s")
                vals.append(current_user_id)
                sets.append("certified_at = NOW()")

            if not sets:
                return jsonify({"success": False, "message": "No fields to update"}), 400

            vals.append(period_id)
            cur.execute(
                f"UPDATE payroll_periods SET {', '.join(sets)} WHERE id = %s RETURNING *",
                vals,
            )
            row = cur.fetchone()
            if not row:
                return jsonify({"success": False, "message": "Period not found"}), 404
            row_json = _jsonify_row(cur, row)
            _log_audit(
                conn,
                action='updated' if data.get('status') != 'Certified' else 'certified',
                entity_type='payroll_period',
                entity_id=period_id,
                payroll_period_id=period_id,
                performed_by=current_user_id,
                details=data,
            )
            conn.commit()
            return jsonify({"success": True, "period": row_json})
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/payroll/periods/<int:period_id>", methods=["DELETE"])
@token_required
def delete_payroll_period(current_user_id, current_email, period_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM payroll_periods WHERE id = %s RETURNING id",
                (period_id,),
            )
            if not cur.fetchone():
                return jsonify({"success": False, "message": "Period not found"}), 404
            _log_audit(
                conn,
                action='deleted',
                entity_type='payroll_period',
                entity_id=period_id,
                payroll_period_id=period_id,
                performed_by=current_user_id,
                details={},
            )
        conn.commit()
        return jsonify({"success": True})
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# Payroll Entries
# ---------------------------------------------------------------------------

@payroll_bp.route("/api/payroll/periods/<int:period_id>/entries", methods=["GET"])
@token_required
def list_entries(current_user_id, current_email, period_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT pe.*,
                       emp.name AS employee_name,
                       emp.ssn_last4,
                       emp.address,
                       emp.union_affiliation,
                       emp.classifications AS employee_classifications
                FROM payroll_entries pe
                JOIN payroll_employees emp ON emp.id = pe.employee_id
                WHERE pe.payroll_period_id = %s
                ORDER BY emp.name
                """,
                (period_id,),
            )
            rows = cur.fetchall()
            return jsonify({"success": True, "entries": _jsonify_rows(cur, rows)})
    except Exception as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/payroll-periods/<int:period_id>/entries", methods=["GET"])
@token_required
def list_entries_alias(current_user_id, current_email, period_id: int):
    return list_entries(current_user_id, current_email, period_id)


@payroll_bp.route("/api/payroll/periods/<int:period_id>/entries", methods=["POST"])
@token_required
def upsert_entries(current_user_id, current_email, period_id: int):
    """Bulk upsert entries.  Body: { entries: [...] } or a single entry object."""
    body = request.get_json() or {}
    items: List[Dict] = body.get("entries", [body] if body.get("employee_id") else [])
    if not items:
        return jsonify({"success": False, "message": "No entries provided"}), 400

    conn = None
    try:
        conn = get_db_connection()
        saved = []
        with conn.cursor() as cur:
            for item in items:
                emp_id = item.get("employee_id")
                if not emp_id:
                    continue
                hours = item.get("hours") or {}
                hourly_rate = float(item.get("hourly_rate") or 0)
                fringe_rate = float(item.get("fringe_rate") or 0)
                deductions = float(item.get("deductions") or 0)
                classification = item.get("classification") or ""
                skill_level = _normalize_skill_level(item.get("skill_level"))
                withholding = int(item.get("withholding_exemptions") or 0)
                notes = item.get("notes") or ""

                calc = _calc_entry(hours, hourly_rate, fringe_rate, deductions)

                cur.execute(
                    """
                    INSERT INTO payroll_entries (
                        payroll_period_id, employee_id, classification, skill_level,
                        hours, straight_hours, ot_hours,
                        hourly_rate, ot_rate, fringe_rate,
                        gross_pay, fringe_amount, deductions, net_pay,
                        withholding_exemptions, notes, updated_at
                    ) VALUES (%s,%s,%s,%s, %s::jsonb,%s,%s, %s,%s,%s, %s,%s,%s,%s, %s,%s,NOW())
                    ON CONFLICT (payroll_period_id, employee_id)
                    DO UPDATE SET
                        classification = EXCLUDED.classification,
                        skill_level    = EXCLUDED.skill_level,
                        hours          = EXCLUDED.hours,
                        straight_hours = EXCLUDED.straight_hours,
                        ot_hours       = EXCLUDED.ot_hours,
                        hourly_rate    = EXCLUDED.hourly_rate,
                        ot_rate        = EXCLUDED.ot_rate,
                        fringe_rate    = EXCLUDED.fringe_rate,
                        gross_pay      = EXCLUDED.gross_pay,
                        fringe_amount  = EXCLUDED.fringe_amount,
                        deductions     = EXCLUDED.deductions,
                        net_pay        = EXCLUDED.net_pay,
                        withholding_exemptions = EXCLUDED.withholding_exemptions,
                        notes          = EXCLUDED.notes,
                        updated_at     = NOW()
                    RETURNING *
                    """,
                    (
                        period_id, emp_id, classification, skill_level,
                        json.dumps(hours), calc["straight_hours"], calc["ot_hours"],
                        hourly_rate, calc["ot_rate"], fringe_rate,
                        calc["gross_pay"], calc["fringe_amount"], deductions, calc["net_pay"],
                        withholding, notes,
                    ),
                )
                row = cur.fetchone()
                row_json = _jsonify_row(cur, row)
                saved.append(row_json)
                _log_audit(
                    conn,
                    action='upserted',
                    entity_type='payroll_entry',
                    entity_id=row_json['id'],
                    payroll_period_id=period_id,
                    employee_id=emp_id,
                    performed_by=current_user_id,
                    details={
                        'classification': classification,
                        'skill_level': skill_level,
                        'hourly_rate': hourly_rate,
                        'fringe_rate': fringe_rate,
                    },
                )

        conn.commit()
        return jsonify({"success": True, "entries": saved})
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/payroll-periods/<int:period_id>/entries", methods=["POST"])
@token_required
def upsert_entries_alias(current_user_id, current_email, period_id: int):
    return upsert_entries(current_user_id, current_email, period_id)


@payroll_bp.route("/api/payroll/entries/<int:entry_id>", methods=["PATCH"])
@token_required
def update_entry(current_user_id, current_email, entry_id: int):
    data = request.get_json() or {}
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            # Fetch existing to recalc
            cur.execute("SELECT * FROM payroll_entries WHERE id = %s", (entry_id,))
            existing = _jsonify_row(cur, cur.fetchone()) if cur.rowcount else {}

            hours = data.get("hours", existing.get("hours") or {})
            hourly_rate = float(data.get("hourly_rate", existing.get("hourly_rate") or 0))
            fringe_rate = float(data.get("fringe_rate", existing.get("fringe_rate") or 0))
            deductions = float(data.get("deductions", existing.get("deductions") or 0))
            classification = data.get("classification", existing.get("classification") or "")
            skill_level = _normalize_skill_level(data.get("skill_level", existing.get("skill_level") or 'journeyman'))
            withholding = int(data.get("withholding_exemptions", existing.get("withholding_exemptions") or 0))
            notes = data.get("notes", existing.get("notes") or "")

            calc = _calc_entry(hours, hourly_rate, fringe_rate, deductions)

            cur.execute(
                """
                UPDATE payroll_entries SET
                    classification = %s,
                    skill_level    = %s,
                    hours          = %s::jsonb,
                    straight_hours = %s,
                    ot_hours       = %s,
                    hourly_rate    = %s,
                    ot_rate        = %s,
                    fringe_rate    = %s,
                    gross_pay      = %s,
                    fringe_amount  = %s,
                    deductions     = %s,
                    net_pay        = %s,
                    withholding_exemptions = %s,
                    notes          = %s,
                    updated_at     = NOW()
                WHERE id = %s
                RETURNING *
                """,
                (
                    classification,
                    skill_level,
                    json.dumps(hours),
                    calc["straight_hours"], calc["ot_hours"],
                    hourly_rate, calc["ot_rate"], fringe_rate,
                    calc["gross_pay"], calc["fringe_amount"], deductions, calc["net_pay"],
                    withholding, notes,
                    entry_id,
                ),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({"success": False, "message": "Entry not found"}), 404
            row_json = _jsonify_row(cur, row)
            _log_audit(
                conn,
                action='updated',
                entity_type='payroll_entry',
                entity_id=entry_id,
                payroll_period_id=row_json.get('payroll_period_id'),
                employee_id=row_json.get('employee_id'),
                performed_by=current_user_id,
                details=data,
            )
            conn.commit()
            return jsonify({"success": True, "entry": row_json})
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/payroll/entries/<int:entry_id>", methods=["DELETE"])
@token_required
def delete_entry(current_user_id, current_email, entry_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM payroll_entries WHERE id = %s RETURNING id, payroll_period_id, employee_id",
                (entry_id,),
            )
            deleted = cur.fetchone()
            if not deleted:
                return jsonify({"success": False, "message": "Entry not found"}), 404
            _log_audit(
                conn,
                action='deleted',
                entity_type='payroll_entry',
                entity_id=deleted[0],
                payroll_period_id=deleted[1],
                employee_id=deleted[2],
                performed_by=current_user_id,
                details={},
            )
        conn.commit()
        return jsonify({"success": True})
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# Employees
# ---------------------------------------------------------------------------

@payroll_bp.route("/api/payroll/projects/<int:project_id>/employees", methods=["GET"])
@token_required
def list_employees(current_user_id, current_email, project_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM payroll_employees WHERE project_id = %s AND is_active = TRUE ORDER BY name",
                (project_id,),
            )
            rows = cur.fetchall()
            return jsonify({"success": True, "employees": _jsonify_rows(cur, rows)})
    except Exception as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/employees", methods=["GET"])
@token_required
def list_employees_global(current_user_id, current_email):
    project_id = request.args.get('projectId', type=int)
    if project_id:
        return list_employees(current_user_id, current_email, project_id)

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM payroll_employees WHERE is_active = TRUE ORDER BY name"
            )
            rows = cur.fetchall()
            return jsonify({"success": True, "employees": _jsonify_rows(cur, rows)})
    except Exception as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/payroll/projects/<int:project_id>/employees", methods=["POST"])
@token_required
def create_employee(current_user_id, current_email, project_id: int):
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"success": False, "message": "name is required"}), 400

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO payroll_employees
                    (project_id, name, ssn_last4, address, union_affiliation, classifications)
                VALUES (%s,%s,%s,%s,%s,%s::jsonb)
                RETURNING *
                """,
                (
                    project_id,
                    name,
                    data.get("ssn_last4"),
                    data.get("address"),
                    data.get("union_affiliation"),
                    json.dumps(_normalize_classifications(data.get("classifications") or [])),
                ),
            )
            row = cur.fetchone()
            row_json = _jsonify_row(cur, row)
            _log_audit(
                conn,
                action='created',
                entity_type='employee',
                entity_id=row_json['id'],
                employee_id=row_json['id'],
                performed_by=current_user_id,
                details={'project_id': project_id, 'name': name},
            )
            conn.commit()
            return jsonify({"success": True, "employee": row_json}), 201
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/payroll/employees/<int:employee_id>", methods=["PATCH"])
@token_required
def update_employee(current_user_id, current_email, employee_id: int):
    data = request.get_json() or {}
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            allowed_str = {"name", "ssn_last4", "address", "union_affiliation"}
            sets, vals = [], []
            for f in allowed_str:
                if f in data:
                    sets.append(f"{f} = %s")
                    vals.append(data[f])
            if "classifications" in data:
                sets.append("classifications = %s::jsonb")
                vals.append(json.dumps(_normalize_classifications(data["classifications"])))
            if "is_active" in data:
                sets.append("is_active = %s")
                vals.append(bool(data["is_active"]))

            if not sets:
                return jsonify({"success": False, "message": "No fields to update"}), 400

            vals.append(employee_id)
            cur.execute(
                f"UPDATE payroll_employees SET {', '.join(sets)} WHERE id = %s RETURNING *",
                vals,
            )
            row = cur.fetchone()
            if not row:
                return jsonify({"success": False, "message": "Employee not found"}), 404
            row_json = _jsonify_row(cur, row)
            _log_audit(
                conn,
                action='updated',
                entity_type='employee',
                entity_id=employee_id,
                employee_id=employee_id,
                performed_by=current_user_id,
                details=data,
            )
            conn.commit()
            return jsonify({"success": True, "employee": row_json})
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/payroll/employees/<int:employee_id>", methods=["DELETE"])
@token_required
def delete_employee(current_user_id, current_email, employee_id: int):
    """Soft-delete (marks is_active = FALSE)."""
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE payroll_employees SET is_active = FALSE WHERE id = %s RETURNING id",
                (employee_id,),
            )
            if not cur.fetchone():
                return jsonify({"success": False, "message": "Employee not found"}), 404
            _log_audit(
                conn,
                action='deactivated',
                entity_type='employee',
                entity_id=employee_id,
                employee_id=employee_id,
                performed_by=current_user_id,
                details={},
            )
        conn.commit()
        return jsonify({"success": True})
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# Prevailing Wage Rates
# ---------------------------------------------------------------------------

@payroll_bp.route("/api/payroll/prevailing-rates", methods=["GET"])
@token_required
def list_prevailing_rates(current_user_id, current_email):
    project_id = request.args.get("projectId")
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            if project_id:
                cur.execute(
                    """
                    SELECT * FROM payroll_prevailing_rates
                    WHERE project_id = %s OR project_id IS NULL
                    ORDER BY classification, skill_level, effective_date DESC NULLS LAST
                    """,
                    (project_id,),
                )
            else:
                cur.execute(
                    "SELECT * FROM payroll_prevailing_rates ORDER BY classification, skill_level"
                )
            rows = cur.fetchall()
            return jsonify({"success": True, "rates": _jsonify_rows(cur, rows)})
    except Exception as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/payroll/prevailing-rates", methods=["POST"])
@token_required
def create_prevailing_rate(current_user_id, current_email):
    data = request.get_json() or {}
    classification = (data.get("classification") or "").strip()
    skill_level = _normalize_skill_level(data.get("skill_level"))
    straight_rate = data.get("straight_rate")
    if not classification or straight_rate is None:
        return jsonify({"success": False, "message": "classification and straight_rate required"}), 400

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO payroll_prevailing_rates
                    (project_id, classification, skill_level, straight_rate, ot_rate, fringe_rate, effective_date, notes)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
                RETURNING *
                """,
                (
                    data.get("project_id"),
                    classification,
                    skill_level,
                    float(straight_rate),
                    float(data.get("ot_rate") or float(straight_rate) * 1.5),
                    float(data.get("fringe_rate") or 0),
                    data.get("effective_date"),
                    data.get("notes"),
                ),
            )
            row = cur.fetchone()
            row_json = _jsonify_row(cur, row)
            _log_audit(
                conn,
                action='created',
                entity_type='prevailing_rate',
                entity_id=row_json['id'],
                performed_by=current_user_id,
                details={'classification': classification, 'skill_level': skill_level},
            )
            conn.commit()
            return jsonify({"success": True, "rate": row_json}), 201
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/payroll/prevailing-rates/<int:rate_id>", methods=["PATCH", "DELETE"])
@token_required
def manage_prevailing_rate(current_user_id, current_email, rate_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            if request.method == "DELETE":
                cur.execute(
                    "DELETE FROM payroll_prevailing_rates WHERE id = %s RETURNING id", (rate_id,)
                )
                if not cur.fetchone():
                    return jsonify({"success": False, "message": "Rate not found"}), 404
                _log_audit(
                    conn,
                    action='deleted',
                    entity_type='prevailing_rate',
                    entity_id=rate_id,
                    performed_by=current_user_id,
                    details={},
                )
                conn.commit()
                return jsonify({"success": True})

            data = request.get_json() or {}
            allowed = {"classification", "skill_level", "straight_rate", "ot_rate", "fringe_rate", "effective_date", "notes"}
            sets, vals = [], []
            for f in allowed:
                if f in data:
                    sets.append(f"{f} = %s")
                    vals.append(_normalize_skill_level(data[f]) if f == 'skill_level' else data[f])
            if not sets:
                return jsonify({"success": False, "message": "Nothing to update"}), 400
            vals.append(rate_id)
            cur.execute(
                f"UPDATE payroll_prevailing_rates SET {', '.join(sets)} WHERE id = %s RETURNING *", vals
            )
            row = cur.fetchone()
            if not row:
                return jsonify({"success": False, "message": "Rate not found"}), 404
            row_json = _jsonify_row(cur, row)
            _log_audit(
                conn,
                action='updated',
                entity_type='prevailing_rate',
                entity_id=rate_id,
                performed_by=current_user_id,
                details=data,
            )
            conn.commit()
            return jsonify({"success": True, "rate": row_json})
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


@payroll_bp.route("/api/payroll/periods/<int:period_id>/audit", methods=["GET"])
@token_required
def get_period_audit_log(current_user_id, current_email, period_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT *
                FROM payroll_audit_log
                WHERE payroll_period_id = %s
                ORDER BY created_at DESC, id DESC
                """,
                (period_id,),
            )
            rows = cur.fetchall()
            return jsonify({"success": True, "audit": _jsonify_rows(cur, rows)})
    except Exception as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# WH-347 PDF Report
# ---------------------------------------------------------------------------

def _load_period_data(conn, period_id: int):
    """Load period + project info + entries for PDF/CSV generation."""
    with conn.cursor() as cur:
        # Period + project
        cur.execute(
            """
            SELECT pp.*, p.project_name, p.location AS project_address,
                   p.project_number AS contract_number
            FROM payroll_periods pp
            JOIN projects p ON p.id = pp.project_id
            WHERE pp.id = %s
            """,
            (period_id,),
        )
        row = cur.fetchone()
        if not row:
            return None, []
        period = _jsonify_row(cur, row)

        # Entries with employee details
        cur.execute(
            """
            SELECT pe.*,
                   emp.name AS employee_name,
                   emp.ssn_last4,
                   emp.address AS employee_address,
                   emp.union_affiliation
            FROM payroll_entries pe
            JOIN payroll_employees emp ON emp.id = pe.employee_id
            WHERE pe.payroll_period_id = %s
            ORDER BY emp.name
            """,
            (period_id,),
        )
        entries = _jsonify_rows(cur, cur.fetchall())

    return period, entries


@payroll_bp.route("/api/payroll/periods/<int:period_id>/wh347.pdf", methods=["GET"])
@token_required
def generate_wh347(current_user_id, current_email, period_id: int):
    """Generate a WH-347 compliant payroll PDF using ReportLab."""
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import landscape, letter
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib.units import inch
        from reportlab.platypus import (
            Paragraph,
            SimpleDocTemplate,
            Spacer,
            Table,
            TableStyle,
        )
    except ImportError:
        return jsonify({"success": False, "message": "reportlab not installed. Run: pip install reportlab"}), 500

    conn = None
    try:
        conn = get_db_connection()
        period, entries = _load_period_data(conn, period_id)
        if not period:
            return jsonify({"success": False, "message": "Period not found"}), 404
    finally:
        if conn:
            conn.close()

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(letter),
        leftMargin=0.4 * inch,
        rightMargin=0.4 * inch,
        topMargin=0.4 * inch,
        bottomMargin=0.4 * inch,
        title=f"WH-347 Payroll – Week Ending {period.get('week_ending', '')}",
    )

    styles = getSampleStyleSheet()
    small = ParagraphStyle("small", parent=styles["Normal"], fontSize=7, leading=9)
    bold_small = ParagraphStyle("bold_small", parent=small, fontName="Helvetica-Bold")
    center_small = ParagraphStyle(
        "center_small", parent=small, alignment=1
    )  # 1 = TA_CENTER

    story = []

    # ── Header ─────────────────────────────────────────────────────────────
    header_data = [
        [
            Paragraph("<b>U.S. Department of Labor – Employment Standards Administration</b>", small),
            "",
            Paragraph("<b>PAYROLL</b>", ParagraphStyle("title", parent=bold_small, fontSize=14, alignment=1)),
            Paragraph("Form WH-347 (Rev. Jan. 2004)<br/>OMB No.: 1215-0149", small),
        ],
        [
            Paragraph(
                f"<b>Contractor:</b> {period.get('project_name', 'N/A')}<br/>"
                f"<b>Address:</b> {period.get('project_address', '')}",
                small,
            ),
            "",
            Paragraph(
                f"<b>Payroll No.:</b> {period.get('payroll_number', '')}<br/>"
                f"<b>Week Ending:</b> {period.get('week_ending', '')}",
                small,
            ),
            Paragraph(
                f"<b>Project/Contract No.:</b> {period.get('contract_number', 'N/A')}<br/>"
                f"<b>Status:</b> {period.get('status', '')}",
                small,
            ),
        ],
    ]
    header_table = Table(header_data, colWidths=[2.8 * inch, 0.1 * inch, 2.0 * inch, 2.8 * inch])
    header_table.setStyle(
        TableStyle([
            ("SPAN", (0, 0), (1, 0)),
            ("SPAN", (0, 1), (1, 1)),
            ("BOX", (0, 0), (-1, -1), 0.5, colors.black),
            ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.grey),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A5F")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("BACKGROUND", (0, 1), (-1, 1), colors.HexColor("#EBF3FB")),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ])
    )
    story.append(header_table)
    story.append(Spacer(1, 0.1 * inch))

    # ── Column headers ──────────────────────────────────────────────────────
    col_hdr = [
        Paragraph("<b>(1)\nEmployee Name &amp; Address</b>", center_small),
        Paragraph("<b>(2)\nSSN\n(last 4)</b>", center_small),
        Paragraph("<b>(3)\nWork\nClassification</b>", center_small),
        Paragraph("<b>Mon</b>", center_small),
        Paragraph("<b>Tue</b>", center_small),
        Paragraph("<b>Wed</b>", center_small),
        Paragraph("<b>Thu</b>", center_small),
        Paragraph("<b>Fri</b>", center_small),
        Paragraph("<b>Sat</b>", center_small),
        Paragraph("<b>Sun</b>", center_small),
        Paragraph("<b>(5)\nST\nHrs</b>", center_small),
        Paragraph("<b>OT\nHrs</b>", center_small),
        Paragraph("<b>(6)\nST\nRate</b>", center_small),
        Paragraph("<b>OT\nRate</b>", center_small),
        Paragraph("<b>(7)\nGross\nPay</b>", center_small),
        Paragraph("<b>Fringes</b>", center_small),
        Paragraph("<b>(8)\nDeduc-\ntions</b>", center_small),
        Paragraph("<b>(9)\nNet\nPay</b>", center_small),
    ]

    col_widths = [
        1.80 * inch,  # name
        0.45 * inch,  # SSN
        1.00 * inch,  # classification
        0.32 * inch,  # Mon-Sun (7 cols)
        0.32 * inch,
        0.32 * inch,
        0.32 * inch,
        0.32 * inch,
        0.32 * inch,
        0.32 * inch,
        0.40 * inch,  # ST hrs
        0.40 * inch,  # OT hrs
        0.48 * inch,  # ST rate
        0.48 * inch,  # OT rate
        0.55 * inch,  # gross
        0.50 * inch,  # fringes
        0.50 * inch,  # deductions
        0.55 * inch,  # net
    ]

    table_data = [col_hdr]

    # ── Data rows ───────────────────────────────────────────────────────────
    alt = False
    for entry in entries:
        hours = entry.get("hours") or {}
        name_addr = f"{entry.get('employee_name', '')}"
        if entry.get("employee_address"):
            name_addr += f"\n{entry['employee_address']}"
        if entry.get("union_affiliation"):
            name_addr += f"\n[{entry['union_affiliation']}]"

        def _h(day: str) -> str:
            v = hours.get(day) or hours.get(f"{day}_st") or ""
            ot = hours.get(f"{day}_ot") or ""
            if ot:
                return f"{v}\n({ot})"
            return str(v) if v else "–"

        row = [
            Paragraph(name_addr, small),
            Paragraph(f"***{entry.get('ssn_last4') or '??'}", small),
            Paragraph(entry.get("classification") or "", small),
            Paragraph(_h("mon"), center_small),
            Paragraph(_h("tue"), center_small),
            Paragraph(_h("wed"), center_small),
            Paragraph(_h("thu"), center_small),
            Paragraph(_h("fri"), center_small),
            Paragraph(_h("sat"), center_small),
            Paragraph(_h("sun"), center_small),
            Paragraph(str(entry.get("straight_hours") or ""), center_small),
            Paragraph(str(entry.get("ot_hours") or ""), center_small),
            Paragraph(f"${float(entry.get('hourly_rate') or 0):.2f}", center_small),
            Paragraph(f"${float(entry.get('ot_rate') or 0):.2f}", center_small),
            Paragraph(f"${float(entry.get('gross_pay') or 0):,.2f}", center_small),
            Paragraph(f"${float(entry.get('fringe_amount') or 0):,.2f}", center_small),
            Paragraph(f"${float(entry.get('deductions') or 0):,.2f}", center_small),
            Paragraph(f"${float(entry.get('net_pay') or 0):,.2f}", center_small),
        ]
        table_data.append(row)
        alt = not alt

    # Totals row
    if entries:
        total_st = sum(float(e.get("straight_hours") or 0) for e in entries)
        total_ot = sum(float(e.get("ot_hours") or 0) for e in entries)
        total_gross = sum(float(e.get("gross_pay") or 0) for e in entries)
        total_fringe = sum(float(e.get("fringe_amount") or 0) for e in entries)
        total_ded = sum(float(e.get("deductions") or 0) for e in entries)
        total_net = sum(float(e.get("net_pay") or 0) for e in entries)

        table_data.append([
            Paragraph("<b>TOTALS</b>", bold_small), "", "", "", "", "", "", "", "", "",
            Paragraph(f"<b>{total_st:.1f}</b>", center_small),
            Paragraph(f"<b>{total_ot:.1f}</b>", center_small),
            "", "",
            Paragraph(f"<b>${total_gross:,.2f}</b>", center_small),
            Paragraph(f"<b>${total_fringe:,.2f}</b>", center_small),
            Paragraph(f"<b>${total_ded:,.2f}</b>", center_small),
            Paragraph(f"<b>${total_net:,.2f}</b>", center_small),
        ])

    main_table = Table(table_data, colWidths=col_widths, repeatRows=1)
    main_table.setStyle(
        TableStyle([
            # Header row
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A5F")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, 0), 7),
            ("ALIGN", (0, 0), (-1, 0), "CENTER"),
            ("VALIGN", (0, 0), (-1, 0), "MIDDLE"),
            # Data rows
            ("FONTSIZE", (0, 1), (-1, -1), 7),
            ("VALIGN", (0, 1), (-1, -1), "TOP"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -2), [colors.white, colors.HexColor("#F0F7FF")]),
            # Totals row
            ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#E8F5E9")),
            ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
            # Grid
            ("BOX", (0, 0), (-1, -1), 0.5, colors.black),
            ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.grey),
            # Padding
            ("TOPPADDING", (0, 0), (-1, -1), 2),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ("LEFTPADDING", (0, 0), (-1, -1), 2),
            ("RIGHTPADDING", (0, 0), (-1, -1), 2),
        ])
    )
    story.append(main_table)
    story.append(Spacer(1, 0.15 * inch))

    # ── Statement of Compliance ────────────────────────────────────────────
    compliance_text = (
        "<b>STATEMENT OF COMPLIANCE</b><br/><br/>"
        "I, the undersigned, do hereby state: (1) That the payroll information above is correct "
        "and complete, that the wage rates contained therein are not less than those determined by "
        "the Secretary of Labor or by the applicable state wage determination, as applicable; "
        "(2) That any payrolls otherwise under this contract required to be submitted for the "
        "above period are correct and complete; (3) That each laborer or mechanic employed on "
        "said contract during the payroll period has been paid the full weekly wages earned; "
        "(4) That no rebates have been or will be made from the wages paid to any employee.<br/><br/>"
        f"<b>Period:</b> Week Ending {period.get('week_ending', '')} &nbsp;&nbsp; "
        f"<b>Project:</b> {period.get('project_name', '')} &nbsp;&nbsp; "
        f"<b>Status:</b> {period.get('status', '')}<br/><br/>"
        "Signature: _______________________________ &nbsp;&nbsp; "
        "Title: ___________________ &nbsp;&nbsp; "
        "Date: ___________________"
    )
    story.append(
        Table(
            [[Paragraph(compliance_text, small)]],
            colWidths=[10.5 * inch],
            style=TableStyle([
                ("BOX", (0, 0), (-1, -1), 0.5, colors.black),
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FFFDE7")),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ]),
        )
    )

    doc.build(story)
    buf.seek(0)
    filename = f"WH347_Payroll_{period_id}_WeekEnding_{period.get('week_ending', 'unknown')}.pdf"
    return send_file(
        buf,
        mimetype="application/pdf",
        as_attachment=True,
        download_name=filename,
    )


@payroll_bp.route("/api/payroll/generate-wh347/<int:period_id>", methods=["POST", "GET"])
@token_required
def generate_wh347_alias(current_user_id, current_email, period_id: int):
    return generate_wh347(current_user_id, current_email, period_id)


# ---------------------------------------------------------------------------
# CSV Export
# ---------------------------------------------------------------------------

@payroll_bp.route("/api/payroll/periods/<int:period_id>/export.csv", methods=["GET"])
@token_required
def export_payroll_csv(current_user_id, current_email, period_id: int):
    """Download payroll data as CSV (unions, workers' comp, DIR eCPR-ready)."""
    conn = None
    try:
        conn = get_db_connection()
        period, entries = _load_period_data(conn, period_id)
        if not period:
            return jsonify({"success": False, "message": "Period not found"}), 404
    finally:
        if conn:
            conn.close()

    output = io.StringIO()
    writer = csv.writer(output)

    # Header row
    writer.writerow([
        "Employee Name", "SSN (last 4)", "Address", "Union",
        "Classification", "Week Ending",
        "Mon ST", "Mon OT", "Tue ST", "Tue OT", "Wed ST", "Wed OT",
        "Thu ST", "Thu OT", "Fri ST", "Fri OT", "Sat ST", "Sat OT", "Sun ST", "Sun OT",
        "Total Straight Hours", "Total OT Hours",
        "ST Rate", "OT Rate", "Fringe Rate",
        "Gross Pay", "Fringe Amount", "Deductions", "Net Pay",
        "Withholding Exemptions", "Notes",
    ])

    for e in entries:
        h = e.get("hours") or {}
        writer.writerow([
            e.get("employee_name", ""),
            e.get("ssn_last4", ""),
            e.get("employee_address", ""),
            e.get("union_affiliation", ""),
            e.get("classification", ""),
            period.get("week_ending", ""),
            h.get("mon_st", h.get("mon", "")), h.get("mon_ot", ""),
            h.get("tue_st", h.get("tue", "")), h.get("tue_ot", ""),
            h.get("wed_st", h.get("wed", "")), h.get("wed_ot", ""),
            h.get("thu_st", h.get("thu", "")), h.get("thu_ot", ""),
            h.get("fri_st", h.get("fri", "")), h.get("fri_ot", ""),
            h.get("sat_st", h.get("sat", "")), h.get("sat_ot", ""),
            h.get("sun_st", h.get("sun", "")), h.get("sun_ot", ""),
            e.get("straight_hours", 0),
            e.get("ot_hours", 0),
            e.get("hourly_rate", 0),
            e.get("ot_rate", 0),
            e.get("fringe_rate", 0),
            e.get("gross_pay", 0),
            e.get("fringe_amount", 0),
            e.get("deductions", 0),
            e.get("net_pay", 0),
            e.get("withholding_exemptions", 0),
            e.get("notes", ""),
        ])

    csv_bytes = output.getvalue().encode("utf-8-sig")  # BOM for Excel
    filename = f"Payroll_{period_id}_WeekEnding_{period.get('week_ending', 'unknown')}.csv"
    return Response(
        csv_bytes,
        mimetype="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@payroll_bp.route("/api/payroll/periods/<int:period_id>/export.xml", methods=["GET"])
@token_required
def export_payroll_xml(current_user_id, current_email, period_id: int):
    """Download payroll data as XML for DIR eCPR-style / union integrations."""
    conn = None
    try:
        conn = get_db_connection()
        period, entries = _load_period_data(conn, period_id)
        if not period:
            return jsonify({"success": False, "message": "Period not found"}), 404
    finally:
        if conn:
            conn.close()

    root = ET.Element('CertifiedPayrollExport')
    root.set('format', 'DIR-eCPR-compatible')
    root.set('generatedAt', datetime.utcnow().isoformat())

    period_el = ET.SubElement(root, 'PayrollPeriod')
    for key in ('id', 'project_id', 'project_name', 'contract_number', 'week_ending', 'status', 'payroll_number'):
        child = ET.SubElement(period_el, key)
        child.text = '' if period.get(key) is None else str(period.get(key))

    employees_el = ET.SubElement(root, 'Employees')
    for entry in entries:
        emp_el = ET.SubElement(employees_el, 'Employee')
        for key in (
            'employee_id', 'employee_name', 'ssn_last4', 'employee_address', 'union_affiliation',
            'classification', 'straight_hours', 'ot_hours', 'hourly_rate', 'ot_rate',
            'fringe_rate', 'gross_pay', 'fringe_amount', 'deductions', 'net_pay',
            'withholding_exemptions', 'notes'
        ):
            child = ET.SubElement(emp_el, key)
            child.text = '' if entry.get(key) is None else str(entry.get(key))

        hours_el = ET.SubElement(emp_el, 'DailyHours')
        hours = entry.get('hours') or {}
        for key, value in hours.items():
            h = ET.SubElement(hours_el, key)
            h.text = str(value)

    xml_bytes = ET.tostring(root, encoding='utf-8', xml_declaration=True)
    filename = f"Payroll_{period_id}_WeekEnding_{period.get('week_ending', 'unknown')}.xml"
    return Response(
        xml_bytes,
        mimetype='application/xml',
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
