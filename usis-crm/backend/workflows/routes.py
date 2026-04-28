from flask import jsonify, request

from core.auth.routes import token_required
from utils.db import get_db_connection
from workflows import workflows_bp


def ensure_workflows_table():
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS workflow_rules (
                    id SERIAL PRIMARY KEY,
                    trigger_status VARCHAR(50) NOT NULL,
                    action_type VARCHAR(50) NOT NULL,
                    enabled BOOLEAN DEFAULT TRUE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute(
                '''
                CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_rules_trigger_action
                ON workflow_rules (trigger_status, action_type)
                '''
            )
            cur.execute(
                '''
                INSERT INTO workflow_rules (trigger_status, action_type, enabled)
                VALUES
                    ('estimating', 'parse_specs', TRUE),
                    ('active', 'generate_submittals', TRUE),
                    ('estimating', 'generate_estimates', TRUE)
                ON CONFLICT (trigger_status, action_type) DO NOTHING
                '''
            )
        conn.commit()
        print('workflow_rules table ensured')
    finally:
        conn.close()


@workflows_bp.route('', methods=['GET'])
@token_required
def list_rules(current_user_id, current_email):
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute('SELECT * FROM workflow_rules ORDER BY trigger_status, action_type')
            rows = cur.fetchall()
            columns = [desc[0] for desc in cur.description]
            rules = [dict(zip(columns, row)) for row in rows]
        return jsonify(rules), 200
    finally:
        conn.close()


@workflows_bp.route('/<int:rule_id>', methods=['PUT'])
@token_required
def update_rule(current_user_id, current_email, rule_id):
    data = request.json or {}
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE workflow_rules
                SET enabled = %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING *
                ''',
                (bool(data.get('enabled')), rule_id),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'error': 'Rule not found'}), 404
            columns = [desc[0] for desc in cur.description]
            rule = dict(zip(columns, row))
        conn.commit()
        return jsonify({'success': True, 'rule': rule}), 200
    finally:
        conn.close()
