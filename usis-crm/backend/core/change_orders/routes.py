"""Change Orders API Routes"""

from datetime import datetime
import logging
import os

import psycopg2
from psycopg2.extras import Json, RealDictCursor
from flask import Blueprint, jsonify, request

from activity.routes import log_activity_event
from core.auth.routes import token_required

change_orders = Blueprint("change_orders", __name__, url_prefix="/api")
logger = logging.getLogger(__name__)


DB_CONFIG = {
    "dbname": os.getenv("DB_NAME", "CRM"),
    "user": os.getenv("DB_USER", "postgres"),
    "password": os.getenv("DB_PASSWORD", "Cosette1!2"),
    "host": os.getenv("DB_HOST", "localhost"),
    "port": os.getenv("DB_PORT", "5432"),
}


def get_db_connection():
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
                    lead_bid_id INTEGER NULL REFERENCES leads(id) ON DELETE SET NULL,
    if isinstance(value, datetime):
        return value.date()
                    title VARCHAR(255) NULL,
    if isinstance(value, str):
        return value[:10]
    return value


def parse_timestamp(value):
    if not value:
        return None
                    revised_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
                    ai_trigger_id INTEGER NULL REFERENCES drawing_annotations(id) ON DELETE SET NULL,
    if isinstance(value, datetime):
        return value
    if isinstance(value, str):
                    reason JSONB NOT NULL DEFAULT '{}'::jsonb,
                    line_item_changes JSONB NOT NULL DEFAULT '[]'::jsonb,
        value = value.strip()
        if not value:
            return None
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    return value


def compute_financials(original_amount, approved_amount, overhead_percent, profit_percent):
    base_approved = parse_decimal(approved_amount)
    overhead_pct = parse_decimal(overhead_percent)
    profit_pct = parse_decimal(profit_percent)
    original = parse_decimal(original_amount)

    approved_with_markup = base_approved * (1 + overhead_pct / 100 + profit_pct / 100)
    net_change = approved_with_markup - original

            cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS lead_bid_id INTEGER NULL REFERENCES leads(id) ON DELETE SET NULL")
            cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS title VARCHAR(255) NULL")
            cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS ai_trigger_id INTEGER NULL REFERENCES drawing_annotations(id) ON DELETE SET NULL")
            cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS revised_amount NUMERIC(14,2) NOT NULL DEFAULT 0")
            cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS reason JSONB NOT NULL DEFAULT '{}'::jsonb")
            cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS line_item_changes JSONB NOT NULL DEFAULT '[]'::jsonb")

    return base_approved, round(net_change, 2)


def normalize_change_order_status(value):
    normalized = str(value or 'draft').strip().lower()
    mapping = {
        'draft': 'draft',
        'pending': 'submitted',
        'submitted': 'submitted',
        'approved': 'approved',
        'rejected': 'draft',
    }
    return mapping.get(normalized, 'draft')


def _safe_json_dict(value):
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, dict) else {}
        except Exception:
            return {}
    return {}


def _safe_json_list(value):
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, list) else []
        except Exception:
            return []
    return []


def _extract_annotation_summary(annotation_row):
    data = annotation_row.get('data') if annotation_row else None
    meta = annotation_row.get('metadata') if annotation_row else None
    combined = {}
    if isinstance(data, dict):
        combined.update(data)
    if isinstance(meta, dict):
        combined.update(meta)
    return combined


def _coalesce_first(*values):
    for value in values:
        if value in (None, '', [], {}):
            continue
        return value
    return None


def _derive_amount_from_line_items(line_item_changes):
    total = 0.0
    for item in line_item_changes or []:
        if not isinstance(item, dict):
            continue
        qty = parse_decimal(item.get('quantity'))
        unit_price = parse_decimal(item.get('unit_price') or item.get('cost'))
        extended = item.get('extended_amount')
        total += parse_decimal(extended) if extended not in (None, '') else qty * unit_price
    return round(total, 2)


def _get_change_order_context_from_annotation(cur, annotation_id, payload=None):
    payload = payload or {}
    cur.execute('SELECT * FROM drawing_annotations WHERE id = %s', (annotation_id,))
    annotation = cur.fetchone()
    if not annotation:
        return None, None, None, None

    annotation = dict(annotation)
    summary = _extract_annotation_summary(annotation)
    drawing_id = annotation.get('drawing_id') or summary.get('drawing_id')
    lead_bid_id = annotation.get('lead_id') or summary.get('lead_id') or payload.get('lead_bid_id')

    project_id = annotation.get('project_id') or summary.get('project_id')
    if not project_id and drawing_id:
        cur.execute('SELECT project_id FROM drawings WHERE id = %s', (drawing_id,))
        drawing = cur.fetchone()
        if drawing:
            project_id = drawing['project_id'] if isinstance(drawing, dict) else drawing[0]

    if not project_id and lead_bid_id:
        cur.execute('SELECT project_id FROM leads WHERE id = %s', (lead_bid_id,))
        lead_row = cur.fetchone()
        if lead_row and (lead_row['project_id'] if isinstance(lead_row, dict) else lead_row[0]):
            project_id = lead_row['project_id'] if isinstance(lead_row, dict) else lead_row[0]

    reason = _coalesce_first(payload.get('reason'), summary.get('reason'), summary, {})
    if not isinstance(reason, dict):
        reason = {'summary': reason}

    line_item_changes = _coalesce_first(payload.get('line_item_changes'), summary.get('line_item_changes'), summary.get('line_items'), [])
    if not isinstance(line_item_changes, list):
        line_item_changes = []

    title = _coalesce_first(payload.get('title'), summary.get('title'), summary.get('issue'), summary.get('summary')) or f'Change Order from AI Review #{annotation_id}'
    scope_of_work = _coalesce_first(payload.get('scope_of_work'), summary.get('scope_of_work'), summary.get('summary'), reason.get('scope_of_work'))
    notes = _coalesce_first(payload.get('notes'), summary.get('notes'), reason.get('notes'))

    original_amount = parse_decimal(_coalesce_first(payload.get('original_amount'), summary.get('original_amount'), reason.get('original_amount')))
    revised_amount = parse_decimal(_coalesce_first(payload.get('revised_amount'), payload.get('approved_amount'), summary.get('revised_amount'), reason.get('revised_amount')))
    if revised_amount == 0:
        revised_amount = _derive_amount_from_line_items(line_item_changes)

    if original_amount == 0 and 'original_total' in summary:
        original_amount = parse_decimal(summary.get('original_total'))

    if revised_amount == 0:
        revised_amount = original_amount

    return {
        'project_id': int(project_id) if project_id else None,
        'lead_bid_id': int(lead_bid_id) if lead_bid_id else None,
        'title': str(title).strip(),
        'reason': reason,
        'line_item_changes': line_item_changes,
        'original_amount': round(original_amount, 2),
        'revised_amount': round(revised_amount, 2),
        'status': normalize_change_order_status(payload.get('status') or 'draft'),
        'ai_trigger_id': int(annotation_id),
        'annotation': annotation,
        'summary': summary,
        'scope_of_work': scope_of_work,
        'notes': notes,
    }


def ensure_change_order_tables(cur):
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS change_orders (
            id SERIAL PRIMARY KEY,
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            lead_bid_id INTEGER NULL REFERENCES leads(id) ON DELETE SET NULL,
            co_number VARCHAR(50) NOT NULL,
            co_order_number INTEGER NOT NULL,
            title VARCHAR(255) NULL,
            description VARCHAR(255) NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'draft',
            status_date TIMESTAMP WITHOUT TIME ZONE NULL,
            date_issued DATE NULL,
            cpr_reference VARCHAR(100) NULL,
            source_estimate_id INTEGER NULL REFERENCES estimates(id) ON DELETE SET NULL,
            original_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
            approved_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
            revised_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
            ai_trigger_id INTEGER NULL REFERENCES drawing_annotations(id) ON DELETE SET NULL,
            overhead_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            profit_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            net_change NUMERIC(14,2) NOT NULL DEFAULT 0,
            reason JSONB NOT NULL DEFAULT '{}'::jsonb,
            line_item_changes JSONB NOT NULL DEFAULT '[]'::jsonb,
            scope_of_work TEXT NULL,
            notes TEXT NULL,
            attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
            created_by INTEGER NULL,
            updated_by INTEGER NULL,
            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(project_id, co_number),
            UNIQUE(project_id, co_order_number)
        )
        """
    )

    cur.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_change_orders_project_id
        ON change_orders(project_id)
        """
    )

    cur.execute("CREATE INDEX IF NOT EXISTS idx_change_orders_lead_bid_id ON change_orders(lead_bid_id)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_change_orders_ai_trigger_id ON change_orders(ai_trigger_id)")

    cur.execute(
        """
        ALTER TABLE change_orders
        ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb
        """
    )

    cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS lead_bid_id INTEGER NULL REFERENCES leads(id) ON DELETE SET NULL")
    cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS title VARCHAR(255) NULL")
    cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS revised_amount NUMERIC(14,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS ai_trigger_id INTEGER NULL REFERENCES drawing_annotations(id) ON DELETE SET NULL")
    cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS reason JSONB NOT NULL DEFAULT '{}'::jsonb")
    cur.execute("ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS line_item_changes JSONB NOT NULL DEFAULT '[]'::jsonb")

    cur.execute(
        """
        ALTER TABLE change_orders
        ADD COLUMN IF NOT EXISTS source_estimate_id INTEGER NULL REFERENCES estimates(id) ON DELETE SET NULL
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS change_order_items (
            id SERIAL PRIMARY KEY,
            change_order_id INTEGER NOT NULL REFERENCES change_orders(id) ON DELETE CASCADE,
            item_number VARCHAR(50) NULL,
            description VARCHAR(255) NULL,
            quantity NUMERIC(14,4) NOT NULL DEFAULT 0,
            uom VARCHAR(30) NULL,
            unit_price NUMERIC(14,2) NOT NULL DEFAULT 0,
            extended_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
            job_cost_code_id INTEGER NULL REFERENCES job_cost_codes(id),
            resource_type VARCHAR(30) NULL,
            tax_code VARCHAR(50) NULL,
            order_index INTEGER NOT NULL DEFAULT 0
        )
        """
    )

    cur.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_change_order_items_change_order_id
        ON change_order_items(change_order_id)
        """
    )


def get_change_order_items(cur, change_order_id):
    cur.execute(
        """
        SELECT coi.id, coi.change_order_id, coi.item_number, coi.description,
               coi.quantity, coi.uom, coi.unit_price, coi.extended_amount,
               coi.job_cost_code_id, jcc.code AS job_cost_code, jcc.title AS job_cost_code_title,
               coi.resource_type, coi.tax_code, coi.order_index
        FROM change_order_items coi
        LEFT JOIN job_cost_codes jcc ON jcc.id = coi.job_cost_code_id
        WHERE coi.change_order_id = %s
        ORDER BY coi.order_index ASC, coi.id ASC
        """,
        (change_order_id,)
    )
    return [dict(row) for row in cur.fetchall()]


def recalculate_project_prime_co_total(cur, project_id):
    cur.execute(
        """
        SELECT COALESCE(SUM(approved_amount), 0) AS total
        FROM change_orders
        WHERE project_id = %s
          AND status = 'approved'
          AND status_date IS NOT NULL
        """,
        (project_id,)
    )
    total = parse_decimal(cur.fetchone()["total"])

    cur.execute(
        """
        UPDATE projects
        SET prime_contract_change_order_total = %s,
            updated_at = NOW()
        WHERE id = %s
        """,
        (total, project_id)
    )

    cur.execute(
        """
        SELECT EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'projects'
              AND column_name = 'revised_contract_amount'
        ) AS has_column
        """
    )
    has_revised_contract_amount = bool(cur.fetchone()["has_column"])

    if has_revised_contract_amount:
        cur.execute(
            """
            UPDATE projects
            SET revised_contract_amount = COALESCE(prime_contract_amount, estimated_value, 0) + %s,
                updated_at = NOW()
            WHERE id = %s
            """,
            (total, project_id)
        )

    return round(total, 2)


def hydrate_change_order(cur, change_order_id):
    cur.execute(
        """
                SELECT id, project_id, lead_bid_id, co_number, co_order_number,
                         COALESCE(title, description) AS title, description, status,
                         status_date, date_issued, cpr_reference, source_estimate_id,
                             original_amount, approved_amount, revised_amount, ai_trigger_id, overhead_percent, profit_percent,
                         net_change, reason, line_item_changes, scope_of_work, notes, attachments,
                             created_by, updated_by, created_at, updated_at
        FROM change_orders
        WHERE id = %s
        """,
        (change_order_id,)
    )
    row = cur.fetchone()
    if not row:
        return None

    data = dict(row)
    data["items"] = get_change_order_items(cur, change_order_id)
    return data


@change_orders.route("/change-orders/project/<int:project_id>", methods=["GET"])
def list_project_change_orders(project_id):
    try:
        status_filter = request.args.get("status")

        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        ensure_change_order_tables(cur)

        cur.execute("SELECT id FROM projects WHERE id = %s", (project_id,))
        if not cur.fetchone():
            cur.close()
            conn.close()
            return jsonify({"success": False, "error": "Project not found"}), 404

        params = [project_id]
        query = (
            """
                        SELECT id, project_id, lead_bid_id, co_number, co_order_number, title, description, status,
                                         status_date, date_issued, cpr_reference, source_estimate_id,
                                     original_amount, approved_amount, revised_amount, ai_trigger_id, overhead_percent, profit_percent,
                                         net_change, reason, line_item_changes, scope_of_work, notes, attachments,
                                     created_by, updated_by, created_at, updated_at
            FROM change_orders
            WHERE project_id = %s
            """
        )
        if status_filter:
            query += " AND status = %s"
            params.append(status_filter.lower())

        query += " ORDER BY co_order_number ASC, id ASC"

        cur.execute(query, params)
        rows = [dict(row) for row in cur.fetchall()]

        cur.close()
        conn.close()

        return jsonify({"success": True, "data": rows, "count": len(rows)}), 200

    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@change_orders.route("/change-orders/<int:change_order_id>", methods=["GET"])
def get_change_order(change_order_id):
    try:
        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        ensure_change_order_tables(cur)

        data = hydrate_change_order(cur, change_order_id)
        cur.close()
        conn.close()

        if not data:
            return jsonify({"success": False, "error": "Change Order not found"}), 404

        return jsonify({"success": True, "data": data}), 200

    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@change_orders.route("/change-orders/project/<int:project_id>", methods=["POST"])
def create_change_order(project_id):
    conn = None
    cur = None
    try:
        payload = request.get_json() or {}

        conn = get_db_connection()
            try:
                from schedule.routes import refresh_project_schedule_from_context

                refresh_project_schedule_from_context(project_id, current_user_id=current_user_id, current_email=current_email, reason='change-order-created')
            except Exception:
                pass
        cur = conn.cursor(cursor_factory=RealDictCursor)
        ensure_change_order_tables(cur)

        cur.execute("SELECT id FROM projects WHERE id = %s", (project_id,))
        if not cur.fetchone():
            conn.rollback()
            return jsonify({"success": False, "error": "Project not found"}), 404

        cur.execute(
            "SELECT COALESCE(MAX(co_order_number), 0) + 1 AS next_order FROM change_orders WHERE project_id = %s",
            (project_id,)
        )
        next_order = int(cur.fetchone()["next_order"])

        co_order_number = int(payload.get("co_order_number") or next_order)
        co_number = (payload.get("co_number") or f"CO-{str(co_order_number).zfill(3)}").strip()
        description = (payload.get("description") or "").strip()

        if not description:
            conn.rollback()
            return jsonify({"success": False, "error": "description is required"}), 400

        status = normalize_change_order_status(payload.get("status"))
        if status not in {"draft", "submitted", "approved"}:
            conn.rollback()
            return jsonify({"success": False, "error": "Invalid status"}), 400

        original_amount = parse_decimal(payload.get("original_amount"))
        overhead_percent = parse_decimal(payload.get("overhead_percent"))
        profit_percent = parse_decimal(payload.get("profit_percent"))
        revised_amount = payload.get("revised_amount") or payload.get("approved_amount")

        items = payload.get("items") or []
        items_subtotal = 0.0
        for item in items:
            qty = parse_decimal(item.get("quantity"))
            unit_price = parse_decimal(item.get("unit_price"))
            items_subtotal += qty * unit_price

        base_revised_amount = parse_decimal(revised_amount) if revised_amount not in (None, "") else items_subtotal
        base_revised_amount, net_change = compute_financials(
            original_amount,
            base_revised_amount,
            overhead_percent,
            profit_percent,
        )

        status_date = parse_timestamp(payload.get("status_date"))
        if status == "approved" and status_date is None:
            status_date = datetime.utcnow()

        title = (payload.get("title") or payload.get("description") or "").strip()
        reason = payload.get("reason") or {}
        line_item_changes = payload.get("line_item_changes") or payload.get("items") or []

        cur.execute(
            """
            INSERT INTO change_orders (
                project_id, lead_bid_id, co_number, co_order_number, title, description, status, status_date,
                date_issued, cpr_reference, source_estimate_id, original_amount, approved_amount,
                revised_amount, ai_trigger_id, overhead_percent, profit_percent, net_change,
                reason, line_item_changes,
                scope_of_work, notes, attachments, created_by, updated_by
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                project_id,
                payload.get("lead_bid_id"),
                co_number,
                co_order_number,
                title or description,
                description,
                status,
                status_date,
                parse_date(payload.get("date_issued")),
                payload.get("cpr_reference"),
                payload.get("source_estimate_id"),
                round(original_amount, 2),
                round(base_revised_amount, 2),
                round(base_revised_amount, 2),
                payload.get("ai_trigger_id"),
                round(overhead_percent, 2),
                round(profit_percent, 2),
                round(net_change, 2),
                Json(reason or {}),
                Json(line_item_changes or []),
                payload.get("scope_of_work"),
                payload.get("notes"),
                payload.get("attachments") or [],
                payload.get("created_by"),
                payload.get("updated_by"),
            ),
        )
        change_order_id = int(cur.fetchone()["id"])

        for index, item in enumerate(items):
            qty = parse_decimal(item.get("quantity"))
            unit_price = parse_decimal(item.get("unit_price"))
            extended = parse_decimal(item.get("extended_amount")) if item.get("extended_amount") not in (None, "") else qty * unit_price

            cur.execute(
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
                    round(unit_price, 2),
                    round(extended, 2),
                    item.get("job_cost_code_id"),
                    (item.get("resource_type") or "other").lower(),
                    item.get("tax_code"),
                    int(item.get("order_index") or index),
                ),
            )

        updated_project_total = recalculate_project_prime_co_total(cur, project_id)
        data = hydrate_change_order(cur, change_order_id)

        conn.commit()
        cur.close()
        conn.close()

        return jsonify({
            "success": True,
            "data": data,
            "project_prime_contract_change_order_total": updated_project_total,
        }), 201

    except Exception as e:
        if conn:
            conn.rollback()
        if cur:
            cur.close()
        if conn:
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500


@change_orders.route("/change-orders/<int:change_order_id>", methods=["PUT"])
def update_change_order(change_order_id):
    conn = None
    cur = None
    try:
        payload = request.get_json() or {}

        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        ensure_change_order_tables(cur)

        cur.execute("SELECT project_id FROM change_orders WHERE id = %s", (change_order_id,))
        existing = cur.fetchone()
        if not existing:
            conn.rollback()
            return jsonify({"success": False, "error": "Change Order not found"}), 404

        project_id = int(existing["project_id"])

        cur.execute(
            "SELECT COALESCE(MAX(co_order_number), 0) + 1 AS next_order FROM change_orders WHERE project_id = %s",
            (project_id,)
        )
        next_order = int(cur.fetchone()["next_order"])

        co_order_number = int(payload.get("co_order_number") or next_order)
        co_number = (payload.get("co_number") or f"CO-{str(co_order_number).zfill(3)}").strip()
        description = (payload.get("description") or "").strip()

        if not description:
            conn.rollback()
            return jsonify({"success": False, "error": "description is required"}), 400

        status = normalize_change_order_status(payload.get("status"))
        if status not in {"draft", "submitted", "approved"}:
            conn.rollback()
            return jsonify({"success": False, "error": "Invalid status"}), 400

        original_amount = parse_decimal(payload.get("original_amount"))
        overhead_percent = parse_decimal(payload.get("overhead_percent"))
        profit_percent = parse_decimal(payload.get("profit_percent"))
        revised_amount = payload.get("revised_amount") or payload.get("approved_amount")

        items = payload.get("items") or []
        items_subtotal = 0.0
        for item in items:
            qty = parse_decimal(item.get("quantity"))
            unit_price = parse_decimal(item.get("unit_price"))
            items_subtotal += qty * unit_price

        base_revised_amount = parse_decimal(revised_amount) if revised_amount not in (None, "") else items_subtotal
        base_revised_amount, net_change = compute_financials(
            original_amount,
            base_revised_amount,
            overhead_percent,
            profit_percent,
        )

        status_date = parse_timestamp(payload.get("status_date"))
        if status == "approved" and status_date is None:
            status_date = datetime.utcnow()

        title = (payload.get("title") or payload.get("description") or "").strip()
        reason = payload.get("reason") or {}
        line_item_changes = payload.get("line_item_changes") or payload.get("items") or []

        cur.execute(
            """
            UPDATE change_orders
            SET co_number = %s,
                co_order_number = %s,
                title = %s,
                description = %s,
                status = %s,
                status_date = %s,
                date_issued = %s,
                cpr_reference = %s,
                source_estimate_id = %s,
                original_amount = %s,
                approved_amount = %s,
                revised_amount = %s,
                ai_trigger_id = %s,
                overhead_percent = %s,
                profit_percent = %s,
                net_change = %s,
                reason = %s,
                line_item_changes = %s,
                scope_of_work = %s,
                notes = %s,
                attachments = %s,
                updated_by = %s,
                updated_at = NOW()
            WHERE id = %s
            """,
            (
                co_number,
                co_order_number,
                title or description,
                description,
                status,
                status_date,
                parse_date(payload.get("date_issued")),
                payload.get("cpr_reference"),
                payload.get("source_estimate_id"),
                round(original_amount, 2),
                round(base_revised_amount, 2),
                round(base_revised_amount, 2),
                payload.get("ai_trigger_id"),
                round(overhead_percent, 2),
                round(profit_percent, 2),
                round(net_change, 2),
                Json(reason or {}),
                Json(line_item_changes or []),
                payload.get("scope_of_work"),
                payload.get("notes"),
                payload.get("attachments") or [],
                payload.get("updated_by"),
                change_order_id,
            ),
        )

        cur.execute("DELETE FROM change_order_items WHERE change_order_id = %s", (change_order_id,))

        for index, item in enumerate(items):
            qty = parse_decimal(item.get("quantity"))
            unit_price = parse_decimal(item.get("unit_price"))
            extended = parse_decimal(item.get("extended_amount")) if item.get("extended_amount") not in (None, "") else qty * unit_price

            cur.execute(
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
                    round(unit_price, 2),
                    round(extended, 2),
                    item.get("job_cost_code_id"),
                    (item.get("resource_type") or "other").lower(),
                    item.get("tax_code"),
                    int(item.get("order_index") or index),
                ),
            )

        updated_project_total = recalculate_project_prime_co_total(cur, project_id)
        data = hydrate_change_order(cur, change_order_id)

        conn.commit()
        cur.close()
        conn.close()

        return jsonify({
            "success": True,
            "data": data,
            "project_prime_contract_change_order_total": updated_project_total,
        }), 200

    except Exception as e:
        if conn:
            conn.rollback()
        if cur:
            cur.close()
        if conn:
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500


@change_orders.route("/change-orders/<int:change_order_id>", methods=["DELETE"])
def delete_change_order(change_order_id):
    conn = None
    cur = None
    try:
        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        ensure_change_order_tables(cur)

        cur.execute("SELECT project_id FROM change_orders WHERE id = %s", (change_order_id,))
        existing = cur.fetchone()
        if not existing:
            conn.rollback()
            return jsonify({"success": False, "error": "Change Order not found"}), 404

        project_id = int(existing["project_id"])

        cur.execute("DELETE FROM change_orders WHERE id = %s", (change_order_id,))
        updated_project_total = recalculate_project_prime_co_total(cur, project_id)

        conn.commit()
        cur.close()
        conn.close()

        return jsonify({
            "success": True,
            "message": "Change Order deleted",
            "project_prime_contract_change_order_total": updated_project_total,
        }), 200

    except Exception as e:
        if conn:
            conn.rollback()
        if cur:
            cur.close()
        if conn:
            conn.close()
        return jsonify({"success": False, "error": str(e)}), 500


@change_orders.route("/change-orders/from-ai-review", methods=["POST"])
@change_orders.route("/change-orders/<int:change_order_id>/from-ai-review", methods=["POST"])
@cross_origin()
@token_required
def create_change_order_from_ai_review(current_user_id, current_email, change_order_id=None):
    conn = None
    cur = None
    try:
        payload = request.get_json(silent=True) or {}
        annotation_id = payload.get('annotation_id')
        if not annotation_id:
            return jsonify({'success': False, 'error': 'annotation_id is required'}), 400

        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        ensure_change_order_tables(cur)

        context = _get_change_order_context_from_annotation(cur, int(annotation_id), payload)
        if not context:
            return jsonify({'success': False, 'error': 'AI review annotation not found'}), 404

        if change_order_id:
            cur.execute('SELECT * FROM change_orders WHERE id = %s', (change_order_id,))
            existing = cur.fetchone()
            if not existing:
                return jsonify({'success': False, 'error': 'Change Order not found'}), 404

            project_id = int(existing['project_id'])
            lead_bid_id = existing.get('lead_bid_id')
            co_number = existing['co_number']
            co_order_number = int(existing['co_order_number'])
        else:
            project_id = context['project_id']
            lead_bid_id = context['lead_bid_id']
            cur.execute('SELECT COALESCE(MAX(co_order_number), 0) + 1 AS next_order FROM change_orders WHERE project_id = %s', (project_id,))
            co_order_number = int(cur.fetchone()['next_order'])
            co_number = f"CO-{str(co_order_number).zfill(3)}"

        title = context['title']
        description = context['scope_of_work'] or context['title']
        status = context['status']
        original_amount = context['original_amount']
        revised_amount = context['revised_amount']
        line_item_changes = context['line_item_changes'] or []
        reason = context['reason'] or {}
        if not line_item_changes:
            line_item_changes = [{
                'description': title,
                'quantity': 1,
                'unit_price': revised_amount,
                'extended_amount': revised_amount,
                'resource_type': 'ai_recommendation',
                'notes': 'Generated from AI review',
            }]

        if change_order_id:
            cur.execute(
                """
                UPDATE change_orders
                SET project_id = %s,
                    lead_bid_id = %s,
                    title = %s,
                    description = %s,
                    status = %s,
                    ai_trigger_id = %s,
                    original_amount = %s,
                    approved_amount = %s,
                    revised_amount = %s,
                    reason = %s,
                    line_item_changes = %s,
                    scope_of_work = %s,
                    notes = %s,
                    updated_by = %s,
                    updated_at = NOW()
                WHERE id = %s
                RETURNING id
                """,
                (
                    project_id,
                    lead_bid_id,
                    title,
                    description,
                    status,
                    context['ai_trigger_id'],
                    round(original_amount, 2),
                    round(revised_amount, 2),
                    round(revised_amount, 2),
                    Json(reason),
                    Json(line_item_changes),
                    context['scope_of_work'],
                    context['notes'],
                    current_user_id,
                    change_order_id,
                ),
            )
            saved_change_order_id = int(cur.fetchone()['id'])
            cur.execute('DELETE FROM change_order_items WHERE change_order_id = %s', (saved_change_order_id,))
        else:
            cur.execute(
                """
                INSERT INTO change_orders (
                    project_id, lead_bid_id, co_number, co_order_number, title, description, status,
                    ai_trigger_id, original_amount, approved_amount, revised_amount,
                    reason, line_item_changes, scope_of_work, notes, created_by, updated_by
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id
                """,
                (
                    project_id,
                    lead_bid_id,
                    co_number,
                    co_order_number,
                    title,
                    description,
                    status,
                    context['ai_trigger_id'],
                    round(original_amount, 2),
                    round(revised_amount, 2),
                    round(revised_amount, 2),
                    Json(reason),
                    Json(line_item_changes),
                    context['scope_of_work'],
                    context['notes'],
                    current_user_id,
                    current_user_id,
                ),
            )
            saved_change_order_id = int(cur.fetchone()['id'])

        for index, item in enumerate(line_item_changes):
            if not isinstance(item, dict):
                continue
            qty = parse_decimal(item.get('quantity') or 1)
            unit_price = parse_decimal(item.get('unit_price') or item.get('cost') or item.get('extended_amount'))
            extended = parse_decimal(item.get('extended_amount')) if item.get('extended_amount') not in (None, '') else qty * unit_price
            cur.execute(
                """
                INSERT INTO change_order_items (
                    change_order_id, item_number, description, quantity, uom,
                    unit_price, extended_amount, job_cost_code_id, resource_type, tax_code, order_index
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    saved_change_order_id,
                    item.get('item_number'),
                    item.get('description') or item.get('title'),
                    qty,
                    item.get('uom') or item.get('unit'),
                    round(unit_price, 2),
                    round(extended, 2),
                    item.get('job_cost_code_id'),
                    (item.get('resource_type') or 'ai_review').lower(),
                    item.get('tax_code'),
                    int(item.get('order_index') or index),
                ),
            )

        if status == 'approved':
            status_date = datetime.utcnow()
            cur.execute('UPDATE change_orders SET status_date = %s WHERE id = %s', (status_date, saved_change_order_id))

        updated_project_total = recalculate_project_prime_co_total(cur, project_id)
        data = hydrate_change_order(cur, saved_change_order_id)

        conn.commit()
        log_activity_event(
            'change_order_from_ai_review',
            entity_type='change_order',
            entity_id=saved_change_order_id,
            project_id=project_id,
            description=f'Change Order generated from AI review #{annotation_id}',
            metadata={
                'annotation_id': int(annotation_id),
                'lead_bid_id': lead_bid_id,
                'project_id': project_id,
                'change_order_id': saved_change_order_id,
                'revised_amount': revised_amount,
                'original_amount': original_amount,
                'title': title,
            },
            triggered_by='change-order-ai-review',
        )
        return jsonify({
            'success': True,
            'data': data,
            'project_prime_contract_change_order_total': updated_project_total,
            'message': 'Change Order generated from AI review',
        }), 201 if not change_order_id else 200

    except Exception as e:
        if conn:
            conn.rollback()
        logger.exception('Failed to create change order from AI review')
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()
