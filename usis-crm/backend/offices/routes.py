"""
Company Offices API Routes
Global company office locations used for PO shipping addresses and other purposes.
"""

from flask import jsonify, request
from psycopg2.extras import RealDictCursor

from core.auth.routes import token_required
from offices import offices_bp
from utils.db import get_db_connection


def ensure_offices_table():
    """Create the company_offices table if it does not exist."""
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute(
        '''
        CREATE TABLE IF NOT EXISTS company_offices (
            id            SERIAL PRIMARY KEY,
            name          VARCHAR(100) NOT NULL,
            address_line1 VARCHAR(255),
            address_line2 VARCHAR(255),
            city          VARCHAR(100),
            state         VARCHAR(50),
            zip           VARCHAR(20),
            country       VARCHAR(50) DEFAULT 'USA',
            phone         VARCHAR(30),
            is_primary    BOOLEAN NOT NULL DEFAULT FALSE,
            notes         TEXT,
            created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        '''
    )
    conn.commit()
    cur.close()
    conn.close()
    try:
        print('[offices] company_offices table ready')
    except UnicodeEncodeError:
        print('[offices] company_offices table ready')


def _format_address(office: dict) -> str:
    """Build a single-line display address from an office record."""
    parts = []
    if office.get('address_line1'):
        parts.append(office['address_line1'])
    if office.get('address_line2'):
        parts.append(office['address_line2'])
    city_state = ', '.join(filter(None, [office.get('city'), office.get('state')]))
    if city_state:
        parts.append(city_state)
    if office.get('zip'):
        parts.append(office['zip'])
    return ', '.join(parts)


def _serialize(row: dict) -> dict:
    row = dict(row)
    row['formatted_address'] = _format_address(row)
    for key in ('created_at', 'updated_at'):
        if row.get(key):
            row[key] = row[key].isoformat()
    return row


# ---------------------------------------------------------------------------
# GET /api/offices
# ---------------------------------------------------------------------------
@offices_bp.route('', methods=['GET'])
@token_required
def list_offices(current_user_id, current_email):
    conn = get_db_connection()
    cur = conn.cursor(cursor_factory=RealDictCursor)
    cur.execute(
        'SELECT * FROM company_offices ORDER BY is_primary DESC, name ASC'
    )
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return jsonify({'success': True, 'data': [_serialize(r) for r in rows]}), 200


# ---------------------------------------------------------------------------
# POST /api/offices
# ---------------------------------------------------------------------------
@offices_bp.route('', methods=['POST'])
@token_required
def create_office(current_user_id, current_email):
    data = request.get_json() or {}
    name = (data.get('name') or '').strip()
    if not name:
        return jsonify({'success': False, 'message': 'Office name is required'}), 400

    conn = get_db_connection()
    cur = conn.cursor(cursor_factory=RealDictCursor)

    # Only one primary office at a time
    if data.get('is_primary'):
        cur.execute('UPDATE company_offices SET is_primary = FALSE')

    cur.execute(
        '''
        INSERT INTO company_offices
            (name, address_line1, address_line2, city, state, zip, country, phone, is_primary, notes)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING *
        ''',
        (
            name,
            (data.get('address_line1') or '').strip(),
            (data.get('address_line2') or '').strip(),
            (data.get('city') or '').strip(),
            (data.get('state') or '').strip(),
            (data.get('zip') or '').strip(),
            (data.get('country') or 'USA').strip(),
            (data.get('phone') or '').strip(),
            bool(data.get('is_primary', False)),
            (data.get('notes') or '').strip(),
        ),
    )
    row = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({'success': True, 'data': _serialize(row)}), 201


# ---------------------------------------------------------------------------
# PUT /api/offices/<id>
# ---------------------------------------------------------------------------
@offices_bp.route('/<int:office_id>', methods=['PUT'])
@token_required
def update_office(current_user_id, current_email, office_id):
    data = request.get_json() or {}
    name = (data.get('name') or '').strip()
    if not name:
        return jsonify({'success': False, 'message': 'Office name is required'}), 400

    conn = get_db_connection()
    cur = conn.cursor(cursor_factory=RealDictCursor)

    if data.get('is_primary'):
        cur.execute(
            'UPDATE company_offices SET is_primary = FALSE WHERE id != %s', (office_id,)
        )

    cur.execute(
        '''
        UPDATE company_offices
        SET name=%s, address_line1=%s, address_line2=%s, city=%s, state=%s,
            zip=%s, country=%s, phone=%s, is_primary=%s, notes=%s, updated_at=NOW()
        WHERE id=%s
        RETURNING *
        ''',
        (
            name,
            (data.get('address_line1') or '').strip(),
            (data.get('address_line2') or '').strip(),
            (data.get('city') or '').strip(),
            (data.get('state') or '').strip(),
            (data.get('zip') or '').strip(),
            (data.get('country') or 'USA').strip(),
            (data.get('phone') or '').strip(),
            bool(data.get('is_primary', False)),
            (data.get('notes') or '').strip(),
            office_id,
        ),
    )
    row = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()

    if not row:
        return jsonify({'success': False, 'message': 'Office not found'}), 404

    return jsonify({'success': True, 'data': _serialize(row)}), 200


# ---------------------------------------------------------------------------
# DELETE /api/offices/<id>
# ---------------------------------------------------------------------------
@offices_bp.route('/<int:office_id>', methods=['DELETE'])
@token_required
def delete_office(current_user_id, current_email, office_id):
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute('DELETE FROM company_offices WHERE id = %s', (office_id,))
    deleted = cur.rowcount
    conn.commit()
    cur.close()
    conn.close()

    if deleted == 0:
        return jsonify({'success': False, 'message': 'Office not found'}), 404

    return jsonify({'success': True}), 200
