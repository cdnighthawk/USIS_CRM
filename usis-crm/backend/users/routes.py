import json
import re
from datetime import datetime

from flask import jsonify, request
from werkzeug.security import generate_password_hash

from core.auth.routes import token_required, get_db_connection, default_permissions, is_admin_user
from users import users_bp


ALLOWED_ROLES = {'admin', 'standard', 'project_manager', 'estimator', 'field_technician', 'field_crew', 'accounting', 'ai_template_editor'}
USERNAME_PATTERN = re.compile(r'^[a-z0-9_.-]{3,50}$')


def _normalize_username(value):
    raw = (value or '').strip().lower()
    return re.sub(r'[^a-z0-9_.-]', '', raw)


def _validate_password_strength(password):
    password = password or ''
    if len(password) < 12:
        return 'Password must be at least 12 characters'
    if not any(ch.islower() for ch in password):
        return 'Password must include a lowercase letter'
    if not any(ch.isupper() for ch in password):
        return 'Password must include an uppercase letter'
    if not any(ch.isdigit() for ch in password):
        return 'Password must include a number'
    if not any(not ch.isalnum() for ch in password):
        return 'Password must include a special character'
    return None


def _normalize_permissions(value):
    if isinstance(value, dict):
        tabs = value.get('tabs')
        if isinstance(tabs, list):
            return {'tabs': [str(tab) for tab in tabs]}
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return _normalize_permissions(parsed)
        except Exception:
            pass
    return default_permissions()


def _serialize_user(row):
    return {
        'id': row[0],
        'email': row[1],
        'username': row[2],
        'full_name': row[3],
        'role': row[4] or 'standard',
        'permissions': _normalize_permissions(row[5]),
        'is_active': bool(row[6]) if row[6] is not None else True,
        'created_at': row[7].isoformat() if row[7] else None,
        'updated_at': row[8].isoformat() if row[8] else None,
    }


def _require_admin(user_id):
    if not is_admin_user(user_id):
        return jsonify({'success': False, 'message': 'Admin access required'}), 403
    return None


@users_bp.route('', methods=['GET'])
@token_required
def list_users(current_user_id, current_email):
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, email, username, full_name, role, permissions, COALESCE(is_active, TRUE), created_at, updated_at
                FROM users
                ORDER BY created_at DESC, id DESC
                '''
            )
            rows = cur.fetchall()

        data = [_serialize_user(row) for row in rows]
        return jsonify({'success': True, 'data': data, 'count': len(data)}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Failed to fetch users', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@users_bp.route('/<int:user_id>', methods=['GET'])
@token_required
def get_user(current_user_id, current_email, user_id):
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, email, username, full_name, role, permissions, COALESCE(is_active, TRUE), created_at, updated_at
                FROM users
                WHERE id = %s
                ''',
                (user_id,),
            )
            row = cur.fetchone()

        if not row:
            return jsonify({'success': False, 'message': 'User not found'}), 404

        return jsonify({'success': True, 'data': _serialize_user(row)}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Failed to fetch user', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@users_bp.route('/<int:user_id>/permissions', methods=['PUT'])
@token_required
def update_user_permissions(current_user_id, current_email, user_id):
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error

    payload = request.get_json() or {}
    permissions = _normalize_permissions(payload)

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE users
                SET permissions = %s::jsonb,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING id, email, full_name, role, permissions, COALESCE(is_active, TRUE), created_at, updated_at
                ''',
                (json.dumps(permissions), user_id),
            )
            row = cur.fetchone()

        if not row:
            return jsonify({'success': False, 'message': 'User not found'}), 404

        conn.commit()
        return jsonify({'success': True, 'message': 'Permissions updated successfully', 'data': _serialize_user(row)}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to update permissions', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@users_bp.route('', methods=['POST'])
@token_required
def create_user(current_user_id, current_email):
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error

    payload = request.get_json() or {}
    email = (payload.get('email') or '').strip().lower()
    username = _normalize_username(payload.get('username') or '')
    if not username and email:
        username = _normalize_username(email.split('@')[0])
    full_name = (payload.get('full_name') or '').strip()
    password = payload.get('password') or ''
    role = (payload.get('role') or 'standard').strip()
    permissions = _normalize_permissions(payload.get('permissions') or default_permissions())
    is_active = bool(payload.get('is_active', True))

    if not email or not username or not full_name or not password:
        return jsonify({'success': False, 'message': 'email, username, full_name, and password are required'}), 400
    if not USERNAME_PATTERN.match(username):
        return jsonify({'success': False, 'message': 'Username must be 3-50 chars and use only letters, numbers, ., _, -'}), 400
    password_error = _validate_password_strength(password)
    if password_error:
        return jsonify({'success': False, 'message': password_error}), 400
    if role not in ALLOWED_ROLES:
        return jsonify({'success': False, 'message': 'Invalid role'}), 400

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT id FROM users WHERE LOWER(email) = %s OR LOWER(username) = %s', (email, username))
            if cur.fetchone():
                return jsonify({'success': False, 'message': 'User already exists with that email or username'}), 409

            cur.execute(
                '''
                INSERT INTO users (email, username, password_hash, full_name, role, permissions, is_active, created_at, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s)
                RETURNING id, email, username, full_name, role, permissions, COALESCE(is_active, TRUE), created_at, updated_at
                ''',
                (
                    email,
                    username,
                    generate_password_hash(password),
                    full_name,
                    role,
                    json.dumps(permissions),
                    is_active,
                    datetime.utcnow(),
                    datetime.utcnow(),
                ),
            )
            row = cur.fetchone()

        conn.commit()
        return jsonify({'success': True, 'message': 'User created successfully', 'data': _serialize_user(row)}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to create user', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@users_bp.route('/<int:user_id>', methods=['PUT'])
@token_required
def update_user(current_user_id, current_email, user_id):
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error

    payload = request.get_json() or {}
    username = payload.get('username')
    full_name = payload.get('full_name')
    role = payload.get('role')
    is_active = payload.get('is_active')
    permissions = payload.get('permissions')

    if role is not None and role not in ALLOWED_ROLES:
        return jsonify({'success': False, 'message': 'Invalid role'}), 400

    normalized_username = None
    if username is not None:
        normalized_username = _normalize_username(username)
        if not USERNAME_PATTERN.match(normalized_username):
            return jsonify({'success': False, 'message': 'Username must be 3-50 chars and use only letters, numbers, ., _, -'}), 400

    permissions_json = None
    if permissions is not None:
        permissions_json = json.dumps(_normalize_permissions(permissions))

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE users
                SET username = COALESCE(%s, username),
                    full_name = COALESCE(%s, full_name),
                    role = COALESCE(%s, role),
                    is_active = COALESCE(%s, is_active),
                    permissions = COALESCE(%s::jsonb, permissions),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING id, email, username, full_name, role, permissions, COALESCE(is_active, TRUE), created_at, updated_at
                ''',
                (normalized_username, full_name, role, is_active, permissions_json, user_id),
            )
            row = cur.fetchone()

        if not row:
            return jsonify({'success': False, 'message': 'User not found'}), 404

        conn.commit()
        return jsonify({'success': True, 'message': 'User updated successfully', 'data': _serialize_user(row)}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to update user', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@users_bp.route('/<int:user_id>', methods=['DELETE'])
@token_required
def delete_user(current_user_id, current_email, user_id):
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error

    if current_user_id == user_id:
        return jsonify({'success': False, 'message': 'You cannot delete your own account'}), 400

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('DELETE FROM users WHERE id = %s RETURNING id', (user_id,))
            row = cur.fetchone()

        if not row:
            return jsonify({'success': False, 'message': 'User not found'}), 404

        conn.commit()
        return jsonify({'success': True, 'message': 'User deleted successfully', 'data': {'id': user_id}}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to delete user', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@users_bp.route('/<int:user_id>/reset-password', methods=['POST'])
@token_required
def reset_user_password(current_user_id, current_email, user_id):
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error

    payload = request.get_json() or {}
    new_password = (payload.get('new_password') or '').strip()
    if not new_password:
        return jsonify({'success': False, 'message': 'new_password is required'}), 400

    password_error = _validate_password_strength(new_password)
    if password_error:
        return jsonify({'success': False, 'message': password_error}), 400

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT id FROM users WHERE id = %s', (user_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'User not found'}), 404

            cur.execute(
                '''
                UPDATE users
                SET password_hash = %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                ''',
                (generate_password_hash(new_password), user_id),
            )

        conn.commit()
        return jsonify({'success': True, 'message': 'Password reset successfully', 'data': {'id': user_id}}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to reset password', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()
