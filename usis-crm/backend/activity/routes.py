import json

from flask import jsonify, request
from psycopg2.extras import RealDictCursor

from activity import activity_bp
from core.auth.routes import token_required
from utils.db import get_db_connection


def ensure_activity_log_table():
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS activity_log (
                    id SERIAL PRIMARY KEY,
                    project_id INTEGER REFERENCES projects(id),
                    user_id INTEGER REFERENCES users(id),
                    action_type VARCHAR(100) NOT NULL,
                    entity_type VARCHAR(30),
                    entity_id INTEGER,
                    description TEXT,
                    metadata JSONB DEFAULT '{}'::jsonb,
                    details TEXT,
                    items_created INTEGER DEFAULT 0,
                    triggered_by VARCHAR(255) DEFAULT 'workflow',
                    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute('ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id)')
            cur.execute('ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS entity_type VARCHAR(30)')
            cur.execute('ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS entity_id INTEGER')
            cur.execute('ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS description TEXT')
            cur.execute("ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb")
            cur.execute('ALTER TABLE activity_log ALTER COLUMN triggered_by TYPE VARCHAR(255)')
            cur.execute(
                '''
                UPDATE activity_log
                SET description = COALESCE(description, details)
                WHERE description IS NULL AND details IS NOT NULL
                '''
            )
            cur.execute('CREATE INDEX IF NOT EXISTS idx_activity_log_created ON activity_log(created_at DESC)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_activity_log_user ON activity_log(user_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_activity_log_entity ON activity_log(entity_type, entity_id, created_at DESC)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_activity_log_action_type ON activity_log(action_type, created_at DESC)')
        conn.commit()
        print('activity_log table ensured')
    finally:
        conn.close()


def log_activity_event(
    action_type,
    *,
    user_id=None,
    entity_type=None,
    entity_id=None,
    description=None,
    metadata=None,
    project_id=None,
    triggered_by=None,
    items_created=0,
):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO activity_log (
                    project_id,
                    user_id,
                    action_type,
                    entity_type,
                    entity_id,
                    description,
                    metadata,
                    details,
                    items_created,
                    triggered_by
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s)
                ''',
                (
                    project_id,
                    user_id,
                    action_type,
                    entity_type,
                    entity_id,
                    description,
                    json.dumps(metadata or {}),
                    description,
                    int(items_created or 0),
                    triggered_by or 'system',
                ),
            )
        conn.commit()
    except Exception as exc:
        if conn:
            conn.rollback()
        print(f'activity log insert failed: {exc}')
    finally:
        if conn:
            conn.close()


def _serialize_activity_entry(row):
    metadata = row.get('metadata') if isinstance(row.get('metadata'), dict) else {}
    title = row.get('description') or row.get('details') or row.get('action_type')
    project_name = row.get('project_name') or metadata.get('project_name')
    entity_name = row.get('entity_name') or metadata.get('title') or metadata.get('name')
    subtitle_parts = [part for part in [project_name, entity_name, row.get('user_name') or row.get('triggered_by')] if part]
    return {
        'id': row.get('id'),
        'user_id': row.get('user_id'),
        'user_name': row.get('user_name') or row.get('triggered_by'),
        'project_id': row.get('project_id'),
        'project_name': project_name,
        'action_type': row.get('action_type'),
        'entity_type': row.get('entity_type'),
        'entity_id': row.get('entity_id'),
        'description': title,
        'details': row.get('details') or title,
        'subtitle': ' • '.join(str(part) for part in subtitle_parts if str(part).strip()),
        'items_created': int(row.get('items_created') or 0),
        'triggered_by': row.get('triggered_by'),
        'metadata': metadata,
        'created_at': row.get('created_at').isoformat() if row.get('created_at') else None,
    }


@activity_bp.route('', methods=['GET'])
@token_required
def get_activity_log(current_user_id, current_email):
    limit = request.args.get('limit', 50, type=int)
    project_id = request.args.get('project_id', type=int)
    entity_type = (request.args.get('entity_type') or '').strip().lower()
    action_type = (request.args.get('action_type') or '').strip().lower()

    conn = get_db_connection()
    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            query = '''
                SELECT
                    a.*,
                    p.project_name,
                    COALESCE(u.full_name, u.email, a.triggered_by) AS user_name,
                    CASE
                        WHEN a.entity_type = 'rfp' THEN r.title
                        WHEN a.entity_type = 'drawing' THEN d.sheet_number
                        WHEN a.entity_type = 'report' THEN COALESCE(rt.metadata->>'name', rt.template_id)
                        WHEN a.entity_type = 'employee' THEN c.first_name || ' ' || c.last_name
                        ELSE NULL
                    END AS entity_name
                FROM activity_log a
                LEFT JOIN projects p ON p.id = a.project_id
                LEFT JOIN users u ON u.id = a.user_id
                LEFT JOIN rfps r ON a.entity_type = 'rfp' AND r.id = a.entity_id
                LEFT JOIN drawings d ON a.entity_type = 'drawing' AND d.id = a.entity_id
                LEFT JOIN report_templates rt ON a.entity_type = 'report' AND rt.template_id = CAST(a.entity_id AS TEXT)
                LEFT JOIN contacts c ON a.entity_type = 'employee' AND c.id = a.entity_id
                WHERE 1 = 1
            '''
            params = []
            if project_id:
                query += ' AND a.project_id = %s'
                params.append(project_id)
            if entity_type:
                query += ' AND LOWER(COALESCE(a.entity_type, \'\')) = %s'
                params.append(entity_type)
            if action_type:
                query += ' AND LOWER(COALESCE(a.action_type, \'\')) = %s'
                params.append(action_type)
            query += ' ORDER BY a.created_at DESC LIMIT %s'
            params.append(max(1, min(limit, 200)))

            cur.execute(query, tuple(params))
            rows = cur.fetchall() or []
            activity = [_serialize_activity_entry(row) for row in rows]

        return jsonify({'success': True, 'data': activity, 'count': len(activity)}), 200
    finally:
        conn.close()


ensure_activity_log_table()