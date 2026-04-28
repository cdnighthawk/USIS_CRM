"""In-app beta feedback logging routes."""

from __future__ import annotations

import os
from datetime import datetime

from flask import Blueprint, jsonify, request

from core.auth.routes import get_db_connection, token_required

beta_feedback_bp = Blueprint('beta_feedback', __name__, url_prefix='/api/beta-feedback')


def ensure_beta_feedback_table() -> None:
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS beta_feedback (
                    id SERIAL PRIMARY KEY,
                    user_id INTEGER,
                    user_email TEXT,
                    severity VARCHAR(20) NOT NULL DEFAULT 'info',
                    subject TEXT,
                    message TEXT NOT NULL,
                    page_url TEXT,
                    project_id INTEGER,
                    environment TEXT,
                    app_mode TEXT,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute('CREATE INDEX IF NOT EXISTS idx_beta_feedback_created_at ON beta_feedback(created_at DESC)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_beta_feedback_user_id ON beta_feedback(user_id)')
    except Exception:
        # Beta feedback is optional; startup should not fail if the table cannot be created.
        pass
    finally:
        if conn:
            conn.close()


@beta_feedback_bp.route('', methods=['POST'])
@token_required
def create_feedback(current_user_id, current_email):
    payload = request.get_json(silent=True) or {}
    message = (payload.get('message') or '').strip()
    subject = (payload.get('subject') or '').strip() or None
    severity = (payload.get('severity') or 'info').strip().lower()
    page_url = (payload.get('page_url') or request.referrer or '').strip() or None
    project_id = payload.get('project_id')
    environment = (payload.get('environment') or os.getenv('FLASK_ENV') or os.getenv('NODE_ENV') or 'production').strip()
    app_mode = (payload.get('app_mode') or os.getenv('VITE_APP_ENV') or os.getenv('FLASK_ENV') or 'production').strip()

    if not message:
        return jsonify({'success': False, 'message': 'Feedback message is required.'}), 400

    if severity not in {'info', 'minor', 'major', 'critical'}:
        severity = 'info'

    try:
        project_id_value = int(project_id) if project_id not in (None, '') else None
    except (TypeError, ValueError):
        project_id_value = None

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO beta_feedback (
                    user_id,
                    user_email,
                    severity,
                    subject,
                    message,
                    page_url,
                    project_id,
                    environment,
                    app_mode,
                    created_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id, created_at
                ''',
                (
                    current_user_id,
                    current_email,
                    severity,
                    subject,
                    message,
                    page_url,
                    project_id_value,
                    environment,
                    app_mode,
                    datetime.utcnow(),
                ),
            )
            row = cur.fetchone()
        conn.commit()
        return jsonify({
            'success': True,
            'message': 'Feedback received. Thank you for the beta report.',
            'data': {
                'id': row[0],
                'created_at': row[1].isoformat() if hasattr(row[1], 'isoformat') else row[1],
            },
        }), 201
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to save feedback.', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()
