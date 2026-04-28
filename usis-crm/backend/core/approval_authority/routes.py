"""Approval authority management routes"""
import os
import json
from flask import request, jsonify, Blueprint
from flask_cors import cross_origin
import psycopg2
from psycopg2.extras import RealDictCursor
from core.auth.routes import token_required, get_db_connection, is_admin_user

approval_authority = Blueprint('approval_authority', __name__, url_prefix='/api/approval-authority')

# Approval categories
APPROVAL_CATEGORIES = {
    'STANDARD': 'Standard Estimate',
    'BUDGET': 'Budget/Contract Override',
    'TECHNICAL': 'Technical/Scope Review',
    'SCHEDULE': 'Schedule Impact',
    'HIGH_VALUE': 'High Value (>$100K)',
}

def _column_exists(cursor, table_name, column_name):
    """Check if a column exists in a table"""
    cursor.execute(
        '''
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = %s AND column_name = %s
        ''',
        (table_name, column_name),
    )
    return cursor.fetchone() is not None


def ensure_approval_authority_tables(cursor):
    """Create approval authority related tables"""
    
    # Create user_approval_authorities table
    cursor.execute(
        '''
        CREATE TABLE IF NOT EXISTS user_approval_authorities (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            approval_category VARCHAR(50) NOT NULL,
            approval_limit NUMERIC(14,2) NOT NULL DEFAULT 0,
            is_unlimited BOOLEAN NOT NULL DEFAULT FALSE,
            notes TEXT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(user_id, approval_category)
        )
        '''
    )
    
    cursor.execute(
        '''
        CREATE INDEX IF NOT EXISTS idx_user_approval_authorities_user_id
        ON user_approval_authorities(user_id)
        '''
    )
    
    cursor.execute(
        '''
        CREATE INDEX IF NOT EXISTS idx_user_approval_authorities_category
        ON user_approval_authorities(approval_category)
        '''
    )
    
    # Add approval_category column to estimates if not exists
    if not _column_exists(cursor, 'estimates', 'approval_category'):
        cursor.execute(
            '''
            ALTER TABLE estimates
            ADD COLUMN approval_category VARCHAR(50) NOT NULL DEFAULT 'STANDARD'
            '''
        )


def normalize_text(value):
    """Normalize text input"""
    if not value:
        return None
    if isinstance(value, str):
        return value.strip()
    return str(value).strip() if value else None


def _require_admin(user_id):
    """Require admin role"""
    if not is_admin_user(user_id):
        return jsonify({'success': False, 'message': 'Admin access required'}), 403
    return None


def _serialize_authority(row):
    """Serialize approval authority record"""
    return {
        'id': row[0],
        'user_id': row[1],
        'approval_category': row[2],
        'approval_limit': float(row[3]) if row[3] else 0,
        'is_unlimited': bool(row[4]),
        'notes': row[5],
        'created_at': row[6].isoformat() if row[6] else None,
        'updated_at': row[7].isoformat() if row[7] else None,
    }


# Routes

@approval_authority.route('', methods=['GET'])
@token_required
@cross_origin()
def list_approval_authorities(current_user_id, current_email):
    """List all approval authorities"""
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error
    
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            ensure_approval_authority_tables(cur)
            
            cur.execute(
                '''
                SELECT id, user_id, approval_category, approval_limit, is_unlimited, notes, created_at, updated_at
                FROM user_approval_authorities
                ORDER BY user_id, approval_category
                '''
            )
            rows = cur.fetchall()
        
        return jsonify({
            'success': True,
            'data': [_serialize_authority(row) for row in rows]
        }), 200
    
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    
    finally:
        if conn:
            conn.close()


@approval_authority.route('/user/<int:user_id>', methods=['GET'])
@token_required
@cross_origin()
def get_user_authorities(current_user_id, current_email, user_id):
    """Get approval authorities for a specific user"""
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            ensure_approval_authority_tables(cur)
            
            cur.execute(
                '''
                SELECT id, user_id, approval_category, approval_limit, is_unlimited, notes, created_at, updated_at
                FROM user_approval_authorities
                WHERE user_id = %s
                ORDER BY approval_category
                ''',
                (user_id,)
            )
            rows = cur.fetchall()
        
        return jsonify({
            'success': True,
            'data': [_serialize_authority(row) for row in rows]
        }), 200
    
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    
    finally:
        if conn:
            conn.close()


@approval_authority.route('', methods=['POST'])
@token_required
@cross_origin()
def create_approval_authority(current_user_id, current_email):
    """Create a new approval authority for a user"""
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error
    
    payload = request.json or {}
    user_id = payload.get('user_id')
    category = normalize_text(payload.get('approval_category', '')).upper()
    approval_limit = payload.get('approval_limit', 0)
    is_unlimited = bool(payload.get('is_unlimited', False))
    notes = normalize_text(payload.get('notes'))
    
    # Validation
    if not user_id:
        return jsonify({'success': False, 'message': 'user_id is required'}), 400
    
    if category not in APPROVAL_CATEGORIES:
        return jsonify({
            'success': False,
            'message': f'Invalid approval_category. Must be one of: {", ".join(APPROVAL_CATEGORIES.keys())}'
        }), 400
    
    try:
        approval_limit = float(approval_limit) if not is_unlimited else 999999999
    except (ValueError, TypeError):
        return jsonify({'success': False, 'message': 'approval_limit must be a number'}), 400
    
    if approval_limit < 0:
        return jsonify({'success': False, 'message': 'approval_limit must be >= 0'}), 400
    
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            ensure_approval_authority_tables(cur)
            
            # Check user exists
            cur.execute('SELECT id FROM users WHERE id = %s', (user_id,))
            if not cur.fetchone():
                return jsonify({'success': False, 'message': 'User not found'}), 404
            
            # Insert or update authority
            cur.execute(
                '''
                INSERT INTO user_approval_authorities 
                (user_id, approval_category, approval_limit, is_unlimited, notes, created_at, updated_at)
                VALUES (%s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                ON CONFLICT (user_id, approval_category) DO UPDATE
                SET approval_limit = %s, is_unlimited = %s, notes = %s, updated_at = CURRENT_TIMESTAMP
                RETURNING id, user_id, approval_category, approval_limit, is_unlimited, notes, created_at, updated_at
                ''',
                (user_id, category, approval_limit, is_unlimited, notes, approval_limit, is_unlimited, notes)
            )
            
            row = cur.fetchone()
        
        conn.commit()
        return jsonify({
            'success': True,
            'message': 'Approval authority created/updated successfully',
            'data': _serialize_authority(row)
        }), 201
    
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500
    
    finally:
        if conn:
            conn.close()


@approval_authority.route('/<int:authority_id>', methods=['PUT'])
@token_required
@cross_origin()
def update_approval_authority(current_user_id, current_email, authority_id):
    """Update an approval authority"""
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error
    
    payload = request.json or {}
    approval_limit = payload.get('approval_limit')
    is_unlimited = payload.get('is_unlimited')
    notes = payload.get('notes')
    
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            ensure_approval_authority_tables(cur)
            
            # Check authority exists
            cur.execute('SELECT id FROM user_approval_authorities WHERE id = %s', (authority_id,))
            if not cur.fetchone():
                return jsonify({'success': False, 'message': 'Approval authority not found'}), 404
            
            # Build update statement
            updates = []
            values = []
            
            if approval_limit is not None and not bool(is_unlimited):
                try:
                    approval_limit = float(approval_limit)
                    if approval_limit < 0:
                        return jsonify({'success': False, 'message': 'approval_limit must be >= 0'}), 400
                    updates.append('approval_limit = %s')
                    values.append(approval_limit)
                except (ValueError, TypeError):
                    return jsonify({'success': False, 'message': 'approval_limit must be a number'}), 400
            
            if is_unlimited is not None:
                updates.append('is_unlimited = %s')
                values.append(bool(is_unlimited))
                if bool(is_unlimited):
                    updates.append('approval_limit = %s')
                    values.append(999999999)
            
            if notes is not None:
                updates.append('notes = %s')
                values.append(normalize_text(notes))
            
            if not updates:
                return jsonify({'success': False, 'message': 'No fields to update'}), 400
            
            updates.append('updated_at = CURRENT_TIMESTAMP')
            values.append(authority_id)
            
            query = f'''
                UPDATE user_approval_authorities
                SET {', '.join(updates)}
                WHERE id = %s
                RETURNING id, user_id, approval_category, approval_limit, is_unlimited, notes, created_at, updated_at
            '''
            
            cur.execute(query, values)
            row = cur.fetchone()
        
        conn.commit()
        return jsonify({
            'success': True,
            'message': 'Approval authority updated successfully',
            'data': _serialize_authority(row)
        }), 200
    
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500
    
    finally:
        if conn:
            conn.close()


@approval_authority.route('/<int:authority_id>', methods=['DELETE'])
@token_required
@cross_origin()
def delete_approval_authority(current_user_id, current_email, authority_id):
    """Delete an approval authority"""
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error
    
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            ensure_approval_authority_tables(cur)
            
            cur.execute(
                'DELETE FROM user_approval_authorities WHERE id = %s',
                (authority_id,)
            )
            
            if cur.rowcount == 0:
                return jsonify({'success': False, 'message': 'Approval authority not found'}), 404
        
        conn.commit()
        return jsonify({'success': True, 'message': 'Approval authority deleted successfully'}), 200
    
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500
    
    finally:
        if conn:
            conn.close()


@approval_authority.route('/categories', methods=['GET'])
@token_required
@cross_origin()
def get_approval_categories(current_user_id, current_email):
    """Get list of all available approval categories"""
    return jsonify({
        'success': True,
        'data': [
            {'key': key, 'label': label}
            for key, label in APPROVAL_CATEGORIES.items()
        ]
    }), 200


@approval_authority.route('/check-authority/<int:user_id>/<category>/<float:value>', methods=['GET'])
@token_required
@cross_origin()
def check_approval_authority(current_user_id, current_email, user_id, category, value):
    """Check if a user has authority to approve an estimate"""
    category = normalize_text(category).upper()
    
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            ensure_approval_authority_tables(cur)
            
            cur.execute(
                '''
                SELECT approval_limit, is_unlimited
                FROM user_approval_authorities
                WHERE user_id = %s AND approval_category = %s
                ''',
                (user_id, category)
            )
            
            row = cur.fetchone()
            
            if not row:
                return jsonify({
                    'success': False,
                    'authorized': False,
                    'message': f'User has no authority for {category}'
                }), 200
            
            limit, is_unlimited = row
            authorized = is_unlimited or (float(limit) >= float(value))
            
            return jsonify({
                'success': True,
                'authorized': authorized,
                'user_id': user_id,
                'category': category,
                'value': float(value),
                'limit': float(limit),
                'is_unlimited': bool(is_unlimited),
                'message': 'Authorized' if authorized else f'Value exceeds approval limit of ${float(limit):,.2f}'
            }), 200
    
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    
    finally:
        if conn:
            conn.close()
