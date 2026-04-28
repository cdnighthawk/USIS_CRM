from flask import jsonify, request
from psycopg2.extras import Json

from core.auth.routes import token_required
from purchase_orders import purchase_orders_bp
from utils.db import get_db_connection


PURCHASE_ORDER_SELECT = '''
    SELECT po.id,
           po.project_id,
           po.po_number,
           po.vendor_name,
           po.vendor_company_id,
           po.vendor_contact_id,
           po.po_type,
           po.description,
           po.original_amount,
           po.tax_amount,
           po.shipping_address,
           po.payment_terms,
           po.approval_status,
           po.approved_by,
           po.approved_at,
           po.line_items,
           po.status,
           po.issue_date,
           po.delivery_date,
           po.notes,
           po.created_by,
           po.created_at,
           po.updated_at,
            co.company_name AS vendor_company,
           c.first_name AS vendor_first_name,
           c.last_name AS vendor_last_name,
           c.email AS vendor_email,
           c.phone AS vendor_phone,
           c.mobile AS vendor_mobile,
           c.contact_type AS contact_type
    FROM purchase_orders po
        LEFT JOIN companies co ON co.id = po.vendor_company_id
    LEFT JOIN contacts c ON c.id = po.vendor_contact_id
'''


def _column_exists(cursor, table_name, column_name):
    cursor.execute(
        '''
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = %s AND column_name = %s
        ''',
        (table_name, column_name),
    )
    return cursor.fetchone() is not None


def _to_float(value):
    try:
        return float(value or 0)
    except Exception:
        return 0.0


def _normalize_line_items(value):
    if isinstance(value, list):
        return value
    if value in (None, ''):
        return []
    return []


def _safe_isoformat(value):
    """Safely convert datetime to ISO format string, or return as-is if already string."""
    if not value:
        return None
    if isinstance(value, str):
        return value
    if hasattr(value, 'isoformat'):
        try:
            return value.isoformat()
        except Exception:
            return str(value)
    return str(value)


def _serialize_po(row):
    vendor_contact_name = ' '.join([part for part in [row[25], row[26]] if part]).strip() or None
    line_items = _normalize_line_items(row[15])
    first_cost_code = ''
    if line_items:
        first_cost_code = str(line_items[0].get('cost_code', '') or '')

    return {
        'id': row[0],
        'project_id': row[1],
        'po_number': row[2],
        'vendor_name': row[3],
        'vendor_company_id': row[4],
        'vendor_contact_id': row[5],
        'po_type': row[6],
        'description': row[7],
        'original_amount': _to_float(row[8]),
        'tax_amount': _to_float(row[9]),
        'shipping_address': row[10],
        'payment_terms': row[11],
        'approval_status': row[12] or 'pending',
        'approved_by': row[13],
        'approved_at': _safe_isoformat(row[14]),
        'line_items': line_items,
        'status': row[17],
        'issue_date': _safe_isoformat(row[18]),
        'delivery_date': _safe_isoformat(row[19]),
        'notes': row[20],
        'created_by': row[21],
        'created_at': _safe_isoformat(row[22]),
        'updated_at': _safe_isoformat(row[23]),
        'vendor_company': row[24],
        'vendor_contact_name': vendor_contact_name,
        'vendor_email': row[27],
        'vendor_phone': row[28] or row[29],
        'contact_type': row[30],
        'cost_code': first_cost_code,
        'contact_person': vendor_contact_name,
        'contact_email': row[26],
        'contact_phone': row[27] or row[28],
    }


def _get_vendor_name_from_contact(cursor, contact_id):
    if not contact_id:
        return None

    cursor.execute(
        '''
        SELECT company_name, first_name, last_name
        FROM contacts
        WHERE id = %s
        ''',
        (contact_id,),
    )
    row = cursor.fetchone()
    if not row:
        return None

    company_name, first_name, last_name = row
    if company_name and str(company_name).strip():
        return str(company_name).strip()

    full_name = ' '.join([part for part in [first_name, last_name] if part]).strip()
    return full_name or None


def _get_company_name(cursor, company_id):
    if not company_id:
        return None
    cursor.execute('SELECT company_name FROM companies WHERE id = %s', (company_id,))
    row = cursor.fetchone()
    return row[0] if row else None


def ensure_purchase_orders_table():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS purchase_orders (
                    id SERIAL PRIMARY KEY,
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    po_number VARCHAR(50) UNIQUE NOT NULL,
                    vendor_name VARCHAR(255),
                    vendor_company_id INTEGER REFERENCES companies(id),
                    vendor_contact_id INTEGER REFERENCES contacts(id),
                    po_type VARCHAR(50) DEFAULT 'material',
                    description TEXT,
                    original_amount NUMERIC(14,2) DEFAULT 0.00,
                    tax_amount NUMERIC(14,2) DEFAULT 0.00,
                    shipping_address TEXT,
                    payment_terms VARCHAR(100),
                    approval_status VARCHAR(20) DEFAULT 'pending',
                    approved_by INTEGER REFERENCES users(id),
                    approved_at TIMESTAMP,
                    line_items JSONB DEFAULT '[]'::jsonb,
                    status VARCHAR(30) DEFAULT 'draft',
                    issue_date DATE,
                    delivery_date DATE,
                    notes TEXT,
                    created_by INTEGER REFERENCES users(id),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )

            additive_columns = [
                ('vendor_company_id', 'ALTER TABLE purchase_orders ADD COLUMN vendor_company_id INTEGER REFERENCES companies(id)'),
                ('vendor_contact_id', 'ALTER TABLE purchase_orders ADD COLUMN vendor_contact_id INTEGER REFERENCES contacts(id)'),
                ('delivery_date', 'ALTER TABLE purchase_orders ADD COLUMN delivery_date DATE'),
                ('tax_amount', 'ALTER TABLE purchase_orders ADD COLUMN tax_amount NUMERIC(14,2) DEFAULT 0.00'),
                ('shipping_address', 'ALTER TABLE purchase_orders ADD COLUMN shipping_address TEXT'),
                ('payment_terms', 'ALTER TABLE purchase_orders ADD COLUMN payment_terms VARCHAR(100)'),
                ('approval_status', "ALTER TABLE purchase_orders ADD COLUMN approval_status VARCHAR(20) DEFAULT 'pending'"),
                ('approved_by', 'ALTER TABLE purchase_orders ADD COLUMN approved_by INTEGER REFERENCES users(id)'),
                ('approved_at', 'ALTER TABLE purchase_orders ADD COLUMN approved_at TIMESTAMP'),
                ('line_items', "ALTER TABLE purchase_orders ADD COLUMN line_items JSONB DEFAULT '[]'::jsonb"),
            ]

            for column_name, statement in additive_columns:
                if not _column_exists(cur, 'purchase_orders', column_name):
                    cur.execute(statement)

            cur.execute('CREATE INDEX IF NOT EXISTS idx_purchase_orders_project_id ON purchase_orders(project_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON purchase_orders(status)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_purchase_orders_vendor_contact_id ON purchase_orders(vendor_contact_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_purchase_orders_vendor_company_id ON purchase_orders(vendor_company_id)')

        conn.commit()
        print('purchase_orders table ensured')
    except Exception as e:
        print(f'Error ensuring purchase_orders table: {e}')
    finally:
        if conn:
            conn.close()


@purchase_orders_bp.route('/projects/<int:project_id>', methods=['GET'])
@token_required
def list_purchase_orders(current_user_id, current_email, project_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                PURCHASE_ORDER_SELECT + '\nWHERE po.project_id = %s ORDER BY po.created_at DESC',
                (project_id,),
            )
            rows = [_serialize_po(row) for row in cur.fetchall()]
            return jsonify({'success': True, 'data': rows}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching purchase orders', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@purchase_orders_bp.route('/projects/<int:project_id>/<int:po_id>', methods=['GET'])
@token_required
def get_purchase_order(current_user_id, current_email, project_id, po_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                PURCHASE_ORDER_SELECT + '\nWHERE po.project_id = %s AND po.id = %s',
                (project_id, po_id),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Purchase order not found'}), 404
            return jsonify({'success': True, 'data': _serialize_po(row)}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching purchase order', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@purchase_orders_bp.route('/projects/<int:project_id>', methods=['POST'])
@token_required
def create_purchase_order(current_user_id, current_email, project_id):
    conn = None
    try:
        payload = request.get_json() or {}

        po_number = payload.get('po_number')
        if not po_number:
            return jsonify({'success': False, 'message': 'po_number is required'}), 400

        vendor_contact_id = payload.get('vendor_contact_id')
        vendor_company_id = payload.get('vendor_company_id')
        manual_vendor_name = payload.get('vendor_name')
        line_items = _normalize_line_items(payload.get('line_items'))

        conn = get_db_connection()
        with conn.cursor() as cur:
            resolved_vendor_name = (
                _get_vendor_name_from_contact(cur, vendor_contact_id)
                or _get_company_name(cur, vendor_company_id)
                or manual_vendor_name
            )

            cur.execute(
                '''
                INSERT INTO purchase_orders (
                    project_id,
                    po_number,
                    vendor_name,
                    vendor_company_id,
                    vendor_contact_id,
                    po_type,
                    description,
                    original_amount,
                    tax_amount,
                    shipping_address,
                    payment_terms,
                    approval_status,
                    approved_by,
                    approved_at,
                    line_items,
                    status,
                    issue_date,
                    delivery_date,
                    notes,
                    created_by,
                    created_at,
                    updated_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING id
                ''',
                (
                    project_id,
                    po_number,
                    resolved_vendor_name,
                    vendor_company_id,
                    vendor_contact_id,
                    payload.get('po_type', 'material'),
                    payload.get('description'),
                    payload.get('original_amount', 0),
                    payload.get('tax_amount', 0),
                    payload.get('shipping_address'),
                    payload.get('payment_terms'),
                    payload.get('approval_status', 'pending'),
                    payload.get('approved_by'),
                    payload.get('approved_at'),
                    Json(line_items),
                    payload.get('status', 'draft'),
                    payload.get('issue_date'),
                    payload.get('delivery_date'),
                    payload.get('notes'),
                    current_user_id,
                ),
            )
            po_id = cur.fetchone()[0]

            cur.execute(
                PURCHASE_ORDER_SELECT + '\nWHERE po.project_id = %s AND po.id = %s',
                (project_id, po_id),
            )
            row = cur.fetchone()

        conn.commit()
        return jsonify({'success': True, 'data': _serialize_po(row), 'message': 'Purchase order created successfully'}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error creating purchase order', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@purchase_orders_bp.route('/projects/<int:project_id>/<int:po_id>', methods=['PUT'])
@token_required
def update_purchase_order(current_user_id, current_email, project_id, po_id):
    conn = None
    try:
        payload = request.get_json() or {}
        vendor_contact_id = payload.get('vendor_contact_id')
        vendor_company_id = payload.get('vendor_company_id')
        manual_vendor_name = payload.get('vendor_name')
        line_items = _normalize_line_items(payload.get('line_items')) if 'line_items' in payload else None

        conn = get_db_connection()
        with conn.cursor() as cur:
            resolved_vendor_name = _get_vendor_name_from_contact(cur, vendor_contact_id) if vendor_contact_id is not None else None
            if resolved_vendor_name is None and vendor_company_id is not None:
                resolved_vendor_name = _get_company_name(cur, vendor_company_id)
            if resolved_vendor_name is None:
                resolved_vendor_name = manual_vendor_name

            cur.execute(
                '''
                UPDATE purchase_orders
                SET po_number = COALESCE(%s, po_number),
                    vendor_name = COALESCE(%s, vendor_name),
                    vendor_company_id = COALESCE(%s, vendor_company_id),
                    vendor_contact_id = COALESCE(%s, vendor_contact_id),
                    po_type = COALESCE(%s, po_type),
                    description = COALESCE(%s, description),
                    original_amount = COALESCE(%s, original_amount),
                    tax_amount = COALESCE(%s, tax_amount),
                    shipping_address = COALESCE(%s, shipping_address),
                    payment_terms = COALESCE(%s, payment_terms),
                    approval_status = COALESCE(%s, approval_status),
                    approved_by = COALESCE(%s, approved_by),
                    approved_at = COALESCE(%s, approved_at),
                    line_items = COALESCE(%s, line_items),
                    status = COALESCE(%s, status),
                    issue_date = COALESCE(%s, issue_date),
                    delivery_date = COALESCE(%s, delivery_date),
                    notes = COALESCE(%s, notes),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s AND project_id = %s
                RETURNING id
                ''',
                (
                    payload.get('po_number'),
                    resolved_vendor_name,
                    vendor_company_id,
                    vendor_contact_id,
                    payload.get('po_type'),
                    payload.get('description'),
                    payload.get('original_amount'),
                    payload.get('tax_amount'),
                    payload.get('shipping_address'),
                    payload.get('payment_terms'),
                    payload.get('approval_status'),
                    payload.get('approved_by'),
                    payload.get('approved_at'),
                    Json(line_items) if line_items is not None else None,
                    payload.get('status'),
                    payload.get('issue_date'),
                    payload.get('delivery_date'),
                    payload.get('notes'),
                    po_id,
                    project_id,
                ),
            )
            updated = cur.fetchone()
            if not updated:
                return jsonify({'success': False, 'message': 'Purchase order not found'}), 404

            cur.execute(
                PURCHASE_ORDER_SELECT + '\nWHERE po.project_id = %s AND po.id = %s',
                (project_id, po_id),
            )
            row = cur.fetchone()

        conn.commit()
        return jsonify({'success': True, 'data': _serialize_po(row), 'message': 'Purchase order updated successfully'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error updating purchase order', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()
