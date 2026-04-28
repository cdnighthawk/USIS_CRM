"""BC Filter Settings routes"""
from flask import Blueprint, jsonify, request
from core.auth.routes import get_db_connection, token_required

bc_settings_bp = Blueprint('bc_settings', __name__, url_prefix='/api/bc-settings')

VALID_TYPES = {'auto_accept_gcs', 'auto_decline_gcs', 'no_work_states'}


def ensure_bc_filter_settings_table():
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS bc_filter_settings (
                    id SERIAL PRIMARY KEY,
                    setting_type VARCHAR(50) NOT NULL,
                    value VARCHAR(255) NOT NULL,
                    created_at TIMESTAMPTZ DEFAULT NOW(),
                    updated_at TIMESTAMPTZ DEFAULT NOW(),
                    UNIQUE (setting_type, value)
                )
                '''
            )
        conn.commit()
    finally:
        conn.close()


@bc_settings_bp.route('', methods=['GET'])
@token_required
def get_bc_settings(current_user_id, current_email):
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, setting_type, value, created_at, updated_at
                FROM bc_filter_settings
                ORDER BY setting_type, value
                '''
            )
            rows = cur.fetchall()
    finally:
        conn.close()

    settings = {t: [] for t in VALID_TYPES}
    for row in rows:
        id_, setting_type, value, created_at, updated_at = row
        if setting_type in settings:
            settings[setting_type].append({
                'id': id_,
                'value': value,
                'createdAt': created_at.isoformat() if created_at else None,
                'updatedAt': updated_at.isoformat() if updated_at else None,
            })

    return jsonify({'success': True, 'data': settings}), 200


@bc_settings_bp.route('', methods=['POST'])
@token_required
def create_bc_setting(current_user_id, current_email):
    payload = request.get_json(silent=True) or {}
    setting_type = (payload.get('setting_type') or '').strip()
    value = (payload.get('value') or '').strip()

    if not setting_type or not value:
        return jsonify({'success': False, 'message': 'setting_type and value are required'}), 400
    if setting_type not in VALID_TYPES:
        return jsonify({'success': False, 'message': f'Invalid setting_type. Must be one of: {", ".join(VALID_TYPES)}'}), 400

    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                'SELECT id FROM bc_filter_settings WHERE setting_type = %s AND value = %s',
                (setting_type, value)
            )
            if cur.fetchone():
                return jsonify({'success': False, 'message': 'Setting already exists'}), 409

            cur.execute(
                '''
                INSERT INTO bc_filter_settings (setting_type, value)
                VALUES (%s, %s)
                RETURNING id, setting_type, value, created_at, updated_at
                ''',
                (setting_type, value)
            )
            row = cur.fetchone()
        conn.commit()
    finally:
        conn.close()

    return jsonify({
        'success': True,
        'data': {
            'id': row[0],
            'settingType': row[1],
            'value': row[2],
            'createdAt': row[3].isoformat() if row[3] else None,
            'updatedAt': row[4].isoformat() if row[4] else None,
        }
    }), 201


@bc_settings_bp.route('/<int:setting_id>', methods=['PUT'])
@token_required
def update_bc_setting(current_user_id, current_email, setting_id):
    payload = request.get_json(silent=True) or {}
    value = (payload.get('value') or '').strip()

    if not value:
        return jsonify({'success': False, 'message': 'value is required'}), 400

    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE bc_filter_settings
                SET value = %s, updated_at = NOW()
                WHERE id = %s
                RETURNING id, setting_type, value, created_at, updated_at
                ''',
                (value, setting_id)
            )
            row = cur.fetchone()
        conn.commit()
    finally:
        conn.close()

    if not row:
        return jsonify({'success': False, 'message': 'Setting not found'}), 404

    return jsonify({
        'success': True,
        'data': {
            'id': row[0],
            'settingType': row[1],
            'value': row[2],
            'createdAt': row[3].isoformat() if row[3] else None,
            'updatedAt': row[4].isoformat() if row[4] else None,
        }
    }), 200


@bc_settings_bp.route('/<int:setting_id>', methods=['DELETE'])
@token_required
def delete_bc_setting(current_user_id, current_email, setting_id):
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                'DELETE FROM bc_filter_settings WHERE id = %s RETURNING id',
                (setting_id,)
            )
            row = cur.fetchone()
        conn.commit()
    finally:
        conn.close()

    if not row:
        return jsonify({'success': False, 'message': 'Setting not found'}), 404

    return jsonify({'success': True, 'message': 'Setting deleted successfully'}), 200
