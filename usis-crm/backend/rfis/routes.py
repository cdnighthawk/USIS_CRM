import os
import datetime

from flask import request, jsonify

from core.auth.routes import token_required
from rfis import rfis_bp
from utils.db import get_db_connection


def _parse_date(value):
    if value in (None, ''):
        return None
    if isinstance(value, datetime.date):
        return value
    return value


def ensure_rfis_table():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS rfis (
                    id SERIAL PRIMARY KEY,
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    rfi_number VARCHAR(50) UNIQUE NOT NULL,
                    question TEXT NOT NULL,
                    answer TEXT,
                    status VARCHAR(20) DEFAULT 'draft',
                    assigned_to INTEGER REFERENCES users(id),
                    response_due_date DATE,
                    response_date DATE,
                    created_by INTEGER REFERENCES users(id),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_rfis_project_id
                ON rfis(project_id)
                '''
            )
            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_rfis_status
                ON rfis(status)
                '''
            )
        conn.commit()
        print('rfis table ensured')
    except Exception as e:
        print(f'Error ensuring rfis table: {e}')
    finally:
        if conn:
            conn.close()


@rfis_bp.route('/projects/<int:project_id>', methods=['GET'])
@token_required
def get_rfis(current_user_id, current_email, project_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            status = request.args.get('status')
            query = '''
                SELECT id, project_id, rfi_number, question, answer, status, assigned_to,
                       response_due_date, response_date, created_by, created_at, updated_at
                FROM rfis
                WHERE project_id = %s
            '''
            params = [project_id]

            if status:
                query += ' AND status = %s'
                params.append(status)

            query += ' ORDER BY response_due_date DESC NULLS LAST, created_at DESC'

            cur.execute(query, tuple(params))
            rows = cur.fetchall()

            data = []
            for row in rows:
                data.append({
                    'id': row[0],
                    'project_id': row[1],
                    'rfi_number': row[2],
                    'question': row[3],
                    'answer': row[4],
                    'status': row[5],
                    'assigned_to': row[6],
                    'response_due_date': row[7].isoformat() if row[7] else None,
                    'response_date': row[8].isoformat() if row[8] else None,
                    'created_by': row[9],
                    'created_at': row[10].isoformat() if row[10] else None,
                    'updated_at': row[11].isoformat() if row[11] else None,
                })

            return jsonify({'success': True, 'data': data}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching RFIs', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@rfis_bp.route('/projects/<int:project_id>/<int:rfi_id>', methods=['GET'])
@token_required
def get_rfi(current_user_id, current_email, project_id, rfi_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, project_id, rfi_number, question, answer, status, assigned_to,
                       response_due_date, response_date, created_by, created_at, updated_at
                FROM rfis
                WHERE id = %s AND project_id = %s
                ''',
                (rfi_id, project_id),
            )
            row = cur.fetchone()

            if not row:
                return jsonify({'success': False, 'message': 'RFI not found'}), 404

            data = {
                'id': row[0],
                'project_id': row[1],
                'rfi_number': row[2],
                'question': row[3],
                'answer': row[4],
                'status': row[5],
                'assigned_to': row[6],
                'response_due_date': row[7].isoformat() if row[7] else None,
                'response_date': row[8].isoformat() if row[8] else None,
                'created_by': row[9],
                'created_at': row[10].isoformat() if row[10] else None,
                'updated_at': row[11].isoformat() if row[11] else None,
            }

            return jsonify({'success': True, 'data': data}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching RFI', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@rfis_bp.route('/projects/<int:project_id>', methods=['POST'])
@token_required
def create_rfi(current_user_id, current_email, project_id):
    conn = None
    try:
        payload = request.get_json() or {}

        rfi_number = payload.get('rfi_number')
        question = payload.get('question')
        answer = payload.get('answer')
        status = payload.get('status', 'draft')
        assigned_to = payload.get('assigned_to')
        response_due_date = _parse_date(payload.get('response_due_date'))
        response_date = _parse_date(payload.get('response_date'))

        if not question:
            return jsonify({'success': False, 'message': 'question is required'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            if not rfi_number:
                cur.execute(
                    '''
                    SELECT rfi_number
                    FROM rfis
                    WHERE rfi_number ~ '^RFI-[0-9]+$'
                    ORDER BY CAST(SUBSTRING(rfi_number FROM 5) AS INTEGER) DESC
                    LIMIT 1
                    '''
                )
                last = cur.fetchone()
                next_number = 1
                if last and last[0]:
                    next_number = int(last[0].split('-')[1]) + 1
                rfi_number = f'RFI-{next_number:03d}'

            cur.execute(
                '''
                INSERT INTO rfis (
                    project_id, rfi_number, question, answer, status, assigned_to,
                    response_due_date, response_date, created_by, created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING id, project_id, rfi_number, question, answer, status, assigned_to,
                          response_due_date, response_date, created_by, created_at, updated_at
                ''',
                (
                    project_id,
                    rfi_number,
                    question,
                    answer,
                    status,
                    assigned_to,
                    response_due_date,
                    response_date,
                    current_user_id,
                ),
            )
            row = cur.fetchone()
            conn.commit()

            data = {
                'id': row[0],
                'project_id': row[1],
                'rfi_number': row[2],
                'question': row[3],
                'answer': row[4],
                'status': row[5],
                'assigned_to': row[6],
                'response_due_date': row[7].isoformat() if row[7] else None,
                'response_date': row[8].isoformat() if row[8] else None,
                'created_by': row[9],
                'created_at': row[10].isoformat() if row[10] else None,
                'updated_at': row[11].isoformat() if row[11] else None,
            }

            return jsonify({'success': True, 'data': data, 'message': 'RFI created successfully'}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error creating RFI', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@rfis_bp.route('/projects/<int:project_id>/<int:rfi_id>', methods=['PUT'])
@token_required
def update_rfi(current_user_id, current_email, project_id, rfi_id):
    conn = None
    try:
        payload = request.get_json() or {}

        question = payload.get('question')
        answer = payload.get('answer')
        status = payload.get('status')
        assigned_to = payload.get('assigned_to')
        response_due_date = _parse_date(payload.get('response_due_date'))
        response_date = _parse_date(payload.get('response_date'))

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE rfis
                SET question = COALESCE(%s, question),
                    answer = COALESCE(%s, answer),
                    status = COALESCE(%s, status),
                    assigned_to = COALESCE(%s, assigned_to),
                    response_due_date = COALESCE(%s, response_due_date),
                    response_date = COALESCE(%s, response_date),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s AND project_id = %s
                RETURNING id, project_id, rfi_number, question, answer, status, assigned_to,
                          response_due_date, response_date, created_by, created_at, updated_at
                ''',
                (
                    question,
                    answer,
                    status,
                    assigned_to,
                    response_due_date,
                    response_date,
                    rfi_id,
                    project_id,
                ),
            )
            row = cur.fetchone()

            if not row:
                return jsonify({'success': False, 'message': 'RFI not found'}), 404

            conn.commit()

            data = {
                'id': row[0],
                'project_id': row[1],
                'rfi_number': row[2],
                'question': row[3],
                'answer': row[4],
                'status': row[5],
                'assigned_to': row[6],
                'response_due_date': row[7].isoformat() if row[7] else None,
                'response_date': row[8].isoformat() if row[8] else None,
                'created_by': row[9],
                'created_at': row[10].isoformat() if row[10] else None,
                'updated_at': row[11].isoformat() if row[11] else None,
            }

            return jsonify({'success': True, 'data': data, 'message': 'RFI updated successfully'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error updating RFI', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@rfis_bp.route('/projects/<int:project_id>/<int:rfi_id>', methods=['DELETE'])
@token_required
def delete_rfi(current_user_id, current_email, project_id, rfi_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                'DELETE FROM rfis WHERE id = %s AND project_id = %s RETURNING id',
                (rfi_id, project_id),
            )
            row = cur.fetchone()

            if not row:
                return jsonify({'success': False, 'message': 'RFI not found'}), 404

            conn.commit()
            return jsonify({'success': True, 'message': 'RFI deleted successfully', 'data': {'id': rfi_id}}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error deleting RFI', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()
