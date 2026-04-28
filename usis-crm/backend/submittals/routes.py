import datetime
import json
import re

from flask import request, jsonify

from core.auth.routes import token_required
from submittals import submittals_bp
from utils.db import get_db_connection


VALID_STATUSES = {
    'draft',
    'submitted',
    'under_review',
    'approved',
    'rejected',
    'revised',
    'closed',
}

SUBMITTAL_TYPE_PHRASES = {
    'shop_drawings': 'shop drawings',
    'product_data': 'product data',
    'samples': 'samples',
    'test_reports': 'test reports',
    'operations_manuals': 'operations and maintenance manuals',
    'warranties': 'warranty documentation',
    'closeout_docs': 'closeout documents',
    'as_builts': 'as-built documentation',
    'other': 'submittal package',
}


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


def _parse_date(value):
    if value in (None, ''):
        return None
    if isinstance(value, datetime.date):
        return value
    return value


def _parse_json_array(value):
    if value is None:
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        value = value.strip()
        if not value:
            return []
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, list) else []
        except Exception:
            return []
    return []


def _display_contact_name(first_name, last_name):
    full_name = ' '.join([part for part in [first_name, last_name] if part]).strip()
    return full_name or None


def _normalize_text(value):
    if value is None:
        return ''
    return str(value).strip()


def _get_selected_project_job_cost_codes(cur, project_id):
    cur.execute(
        '''
        SELECT jcc.id, jcc.code, jcc.title, jcc.level
        FROM project_job_cost_codes pjcc
        JOIN job_cost_codes jcc ON jcc.id = pjcc.job_cost_code_id
        WHERE pjcc.project_id = %s
        ORDER BY jcc.level ASC, jcc.code ASC
        ''',
        (project_id,),
    )
    rows = cur.fetchall() or []
    return [
        {
            'id': row[0],
            'code': row[1],
            'title': row[2],
            'level': row[3],
        }
        for row in rows
    ]


def _is_valid_spec_section(spec_section, selected_codes):
    normalized_spec = _normalize_text(spec_section)
    if not selected_codes:
        return True
    if not normalized_spec:
        return False
    selected_code_values = {_normalize_text(item.get('code')) for item in selected_codes}
    return normalized_spec in selected_code_values


def _infer_submittal_types(code, title, spec_context_text, limit_per_code=2):
    text = f"{_normalize_text(code)} {_normalize_text(title)} {_normalize_text(spec_context_text)}".lower()

    inferred = ['shop_drawings']

    keyword_rules = [
        ('product_data', ['product', 'manufacturer', 'catalog', 'data sheet', 'datasheet']),
        ('samples', ['sample', 'mockup', 'mock-up']),
        ('test_reports', ['test', 'inspection', 'commission', 'startup']),
        ('operations_manuals', ['manual', 'o&m', 'operation and maintenance', 'operations and maintenance']),
        ('warranties', ['warranty', 'guarantee']),
        ('as_builts', ['as-built', 'record drawing', 'record drawings']),
        ('closeout_docs', ['closeout', 'close-out']),
    ]

    for submittal_type, keywords in keyword_rules:
        if any(keyword in text for keyword in keywords):
            inferred.append(submittal_type)

    deduped = []
    for item in inferred:
        if item not in deduped:
            deduped.append(item)

    bounded_limit = max(1, min(int(limit_per_code or 2), 4))
    return deduped[:bounded_limit]


def _next_submittal_sequence(project_id, existing_numbers):
    max_sequence = 0
    strict_pattern = re.compile(rf'^SUB-{project_id}-(\d+)$', re.IGNORECASE)
    loose_pattern = re.compile(r'(\d+)$')

    for submittal_number in existing_numbers:
        value = _normalize_text(submittal_number)
        if not value:
            continue
        strict_match = strict_pattern.match(value)
        if strict_match:
            max_sequence = max(max_sequence, int(strict_match.group(1)))
            continue
        loose_match = loose_pattern.search(value)
        if loose_match:
            max_sequence = max(max_sequence, int(loose_match.group(1)))

    return max_sequence + 1


def _serialize_submittal_row(row):
    return {
        'id': row[0],
        'project_id': row[1],
        'submittal_number': row[2],
        'spec_section': row[3],
        'description': row[4],
        'submittal_type': row[5],
        'status': row[6],
        'revision': row[7],
        'responsible_contractor_id': row[8],
        'received_from_id': row[9],
        'due_from_originator': row[10].isoformat() if row[10] else None,
        'received_from_originator': row[11].isoformat() if row[11] else None,
        'required_on_site_date': row[12].isoformat() if row[12] else None,
        'response_sent_date': row[13].isoformat() if row[13] else None,
        'final_due_date': row[14].isoformat() if row[14] else None,
        'cost_code': row[15],
        'location': row[16],
        'notes': row[17],
        'linked_documents': _parse_json_array(row[18]),
        'created_by': row[19],
        'created_at': row[20].isoformat() if row[20] else None,
        'updated_at': row[21].isoformat() if row[21] else None,
        'responsible_contractor_name': _display_contact_name(row[22], row[23]),
        'responsible_contractor_company': row[24],
        'received_from_name': _display_contact_name(row[25], row[26]),
        'received_from_company': row[27],
    }


def _submittal_select_base():
    return '''
        SELECT
            s.id,
            s.project_id,
            s.submittal_number,
            s.spec_section,
            s.description,
            s.submittal_type,
            s.status,
            s.revision,
            s.responsible_contractor_id,
            s.received_from_id,
            s.due_from_originator,
            s.received_from_originator,
            s.required_on_site_date,
            s.response_sent_date,
            s.final_due_date,
            s.cost_code,
            s.location,
            s.notes,
            s.linked_documents,
            s.created_by,
            s.created_at,
            s.updated_at,
            rc.first_name,
            rc.last_name,
            rc_company.company_name,
            rf.first_name,
            rf.last_name,
            rf_company.company_name
        FROM submittals s
        LEFT JOIN contacts rc ON rc.id = s.responsible_contractor_id
        LEFT JOIN companies rc_company ON rc_company.id = rc.company_id
        LEFT JOIN contacts rf ON rf.id = s.received_from_id
        LEFT JOIN companies rf_company ON rf_company.id = rf.company_id
    '''


def ensure_submittals_table():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS submittals (
                    id SERIAL PRIMARY KEY,
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    submittal_number VARCHAR(50) UNIQUE NOT NULL,
                    spec_section VARCHAR(50),
                    description TEXT NOT NULL,
                    submittal_type VARCHAR(50),
                    status VARCHAR(30) DEFAULT 'draft',
                    revision VARCHAR(10) DEFAULT '0',
                    responsible_contractor_id INTEGER REFERENCES contacts(id),
                    received_from_id INTEGER REFERENCES contacts(id),
                    due_from_originator DATE,
                    received_from_originator DATE,
                    required_on_site_date DATE,
                    response_sent_date DATE,
                    final_due_date DATE,
                    cost_code VARCHAR(50),
                    location TEXT,
                    notes TEXT,
                    linked_documents JSONB DEFAULT '[]'::jsonb,
                    created_by INTEGER REFERENCES users(id),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )

            additive_columns = [
                ('spec_section', 'ALTER TABLE submittals ADD COLUMN spec_section VARCHAR(50)'),
                ('submittal_type', 'ALTER TABLE submittals ADD COLUMN submittal_type VARCHAR(50)'),
                ('status', "ALTER TABLE submittals ADD COLUMN status VARCHAR(30) DEFAULT 'draft'"),
                ('revision', "ALTER TABLE submittals ADD COLUMN revision VARCHAR(10) DEFAULT '0'"),
                ('responsible_contractor_id', 'ALTER TABLE submittals ADD COLUMN responsible_contractor_id INTEGER REFERENCES contacts(id)'),
                ('received_from_id', 'ALTER TABLE submittals ADD COLUMN received_from_id INTEGER REFERENCES contacts(id)'),
                ('due_from_originator', 'ALTER TABLE submittals ADD COLUMN due_from_originator DATE'),
                ('received_from_originator', 'ALTER TABLE submittals ADD COLUMN received_from_originator DATE'),
                ('required_on_site_date', 'ALTER TABLE submittals ADD COLUMN required_on_site_date DATE'),
                ('response_sent_date', 'ALTER TABLE submittals ADD COLUMN response_sent_date DATE'),
                ('final_due_date', 'ALTER TABLE submittals ADD COLUMN final_due_date DATE'),
                ('cost_code', 'ALTER TABLE submittals ADD COLUMN cost_code VARCHAR(50)'),
                ('location', 'ALTER TABLE submittals ADD COLUMN location TEXT'),
                ('linked_documents', "ALTER TABLE submittals ADD COLUMN linked_documents JSONB DEFAULT '[]'::jsonb"),
                ('created_by', 'ALTER TABLE submittals ADD COLUMN created_by INTEGER REFERENCES users(id)'),
            ]

            for column_name, statement in additive_columns:
                if not _column_exists(cur, 'submittals', column_name):
                    cur.execute(statement)

            # Legacy compatibility fields from earlier implementation
            if _column_exists(cur, 'submittals', 'due_date') and not _column_exists(cur, 'submittals', 'due_from_originator'):
                cur.execute('UPDATE submittals SET due_from_originator = due_date WHERE due_from_originator IS NULL')
            if _column_exists(cur, 'submittals', 'submitted_date') and not _column_exists(cur, 'submittals', 'received_from_originator'):
                cur.execute('UPDATE submittals SET received_from_originator = submitted_date WHERE received_from_originator IS NULL')
            if _column_exists(cur, 'submittals', 'approved_date') and not _column_exists(cur, 'submittals', 'response_sent_date'):
                cur.execute('UPDATE submittals SET response_sent_date = approved_date WHERE response_sent_date IS NULL')
            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_submittals_project_id
                ON submittals(project_id)
                '''
            )
            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_submittals_status
                ON submittals(status)
                '''
            )
            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_submittals_responsible
                ON submittals(responsible_contractor_id)
                '''
            )
            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_submittals_received_from
                ON submittals(received_from_id)
                '''
            )
        conn.commit()
        print('submittals table ensured')
    except Exception as e:
        print(f'Error ensuring submittals table: {e}')
    finally:
        if conn:
            conn.close()


@submittals_bp.route('/projects/<int:project_id>', methods=['GET'])
@token_required
def get_submittals(current_user_id, current_email, project_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            status = request.args.get('status')
            query = _submittal_select_base() + '\nWHERE s.project_id = %s\n'
            params = [project_id]

            if status:
                query += ' AND s.status = %s'
                params.append(status)

            query += ' ORDER BY s.submittal_number ASC, s.created_at DESC'

            cur.execute(query, tuple(params))
            rows = cur.fetchall()

            data = [_serialize_submittal_row(row) for row in rows]

            return jsonify({'success': True, 'data': data}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching submittals', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@submittals_bp.route('/projects/<int:project_id>/<int:submittal_id>', methods=['GET'])
@token_required
def get_submittal(current_user_id, current_email, project_id, submittal_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(_submittal_select_base() + '\nWHERE s.id = %s AND s.project_id = %s', (submittal_id, project_id))
            row = cur.fetchone()

            if not row:
                return jsonify({'success': False, 'message': 'Submittal not found'}), 404

            data = _serialize_submittal_row(row)

            return jsonify({'success': True, 'data': data}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching submittal', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@submittals_bp.route('/projects/<int:project_id>', methods=['POST'])
@token_required
def create_submittal(current_user_id, current_email, project_id):
    conn = None
    try:
        payload = request.get_json() or {}

        submittal_number = _normalize_text(payload.get('submittal_number'))
        description = _normalize_text(payload.get('description'))
        spec_section = _normalize_text(payload.get('spec_section'))
        submittal_type = payload.get('submittal_type')
        status = payload.get('status', 'draft')
        revision = payload.get('revision', '0')
        responsible_contractor_id = payload.get('responsible_contractor_id')
        received_from_id = payload.get('received_from_id')
        due_from_originator = _parse_date(payload.get('due_from_originator'))
        received_from_originator = _parse_date(payload.get('received_from_originator'))
        required_on_site_date = _parse_date(payload.get('required_on_site_date'))
        response_sent_date = _parse_date(payload.get('response_sent_date'))
        final_due_date = _parse_date(payload.get('final_due_date'))
        cost_code = _normalize_text(payload.get('cost_code')) or spec_section
        location = payload.get('location')
        notes = payload.get('notes')
        linked_documents = _parse_json_array(payload.get('linked_documents'))

        if not submittal_number:
            return jsonify({'success': False, 'message': 'submittal_number is required'}), 400
        if not description:
            return jsonify({'success': False, 'message': 'description is required'}), 400
        if status and status not in VALID_STATUSES:
            return jsonify({'success': False, 'message': 'Invalid status'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            selected_codes = _get_selected_project_job_cost_codes(cur, project_id)
            if selected_codes and not _is_valid_spec_section(spec_section, selected_codes):
                return jsonify(
                    {
                        'success': False,
                        'message': 'spec_section must be one of the selected project job cost codes',
                        'allowed_spec_sections': [item['code'] for item in selected_codes],
                    }
                ), 400

            cur.execute(
                '''
                INSERT INTO submittals (
                    project_id, submittal_number, spec_section, description, submittal_type,
                    status, revision, responsible_contractor_id, received_from_id,
                    due_from_originator, received_from_originator, required_on_site_date,
                    response_sent_date, final_due_date, cost_code, location, notes,
                    linked_documents, created_by, created_at, updated_at
                )
                VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s,
                    %s, %s, %s,
                    %s, %s, %s, %s, %s,
                    %s::jsonb, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
                )
                RETURNING id
                ''',
                (
                    project_id,
                    submittal_number,
                    spec_section,
                    description,
                    submittal_type,
                    status,
                    revision,
                    responsible_contractor_id,
                    received_from_id,
                    due_from_originator,
                    received_from_originator,
                    required_on_site_date,
                    response_sent_date,
                    final_due_date,
                    cost_code,
                    location,
                    notes,
                    json.dumps(linked_documents),
                    current_user_id,
                ),
            )
            inserted_id = cur.fetchone()[0]

            cur.execute(_submittal_select_base() + '\nWHERE s.id = %s', (inserted_id,))
            row = cur.fetchone()
            conn.commit()

            data = _serialize_submittal_row(row)

            return jsonify({'success': True, 'data': data, 'message': 'Submittal created successfully'}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error creating submittal', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@submittals_bp.route('/projects/<int:project_id>/<int:submittal_id>', methods=['PUT'])
@token_required
def update_submittal(current_user_id, current_email, project_id, submittal_id):
    conn = None
    try:
        payload = request.get_json() or {}

        submittal_number = _normalize_text(payload.get('submittal_number')) if 'submittal_number' in payload else None
        description = _normalize_text(payload.get('description')) if 'description' in payload else None
        spec_section = _normalize_text(payload.get('spec_section')) if 'spec_section' in payload else None
        submittal_type = payload.get('submittal_type')
        status = payload.get('status')
        revision = payload.get('revision')
        responsible_contractor_id = payload.get('responsible_contractor_id')
        received_from_id = payload.get('received_from_id')
        due_from_originator = _parse_date(payload.get('due_from_originator'))
        received_from_originator = _parse_date(payload.get('received_from_originator'))
        required_on_site_date = _parse_date(payload.get('required_on_site_date'))
        response_sent_date = _parse_date(payload.get('response_sent_date'))
        final_due_date = _parse_date(payload.get('final_due_date'))
        cost_code = _normalize_text(payload.get('cost_code')) if 'cost_code' in payload else None
        location = payload.get('location')
        notes = payload.get('notes')
        linked_documents = payload.get('linked_documents')

        if status and status not in VALID_STATUSES:
            return jsonify({'success': False, 'message': 'Invalid status'}), 400

        linked_documents_json = None
        if linked_documents is not None:
            linked_documents_json = json.dumps(_parse_json_array(linked_documents))

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                'SELECT spec_section, cost_code FROM submittals WHERE id = %s AND project_id = %s',
                (submittal_id, project_id),
            )
            existing_row = cur.fetchone()
            if not existing_row:
                return jsonify({'success': False, 'message': 'Submittal not found'}), 404

            selected_codes = _get_selected_project_job_cost_codes(cur, project_id)
            effective_spec_section = spec_section if spec_section is not None else _normalize_text(existing_row[0])
            if selected_codes and not _is_valid_spec_section(effective_spec_section, selected_codes):
                return jsonify(
                    {
                        'success': False,
                        'message': 'spec_section must be one of the selected project job cost codes',
                        'allowed_spec_sections': [item['code'] for item in selected_codes],
                    }
                ), 400

            if spec_section is not None and (cost_code is None or cost_code == ''):
                cost_code = spec_section

            cur.execute(
                '''
                UPDATE submittals
                SET submittal_number = COALESCE(%s, submittal_number),
                    spec_section = COALESCE(%s, spec_section),
                    description = COALESCE(%s, description),
                    submittal_type = COALESCE(%s, submittal_type),
                    status = COALESCE(%s, status),
                    revision = COALESCE(%s, revision),
                    responsible_contractor_id = COALESCE(%s, responsible_contractor_id),
                    received_from_id = COALESCE(%s, received_from_id),
                    due_from_originator = COALESCE(%s, due_from_originator),
                    received_from_originator = COALESCE(%s, received_from_originator),
                    required_on_site_date = COALESCE(%s, required_on_site_date),
                    response_sent_date = COALESCE(%s, response_sent_date),
                    final_due_date = COALESCE(%s, final_due_date),
                    cost_code = COALESCE(%s, cost_code),
                    location = COALESCE(%s, location),
                    notes = COALESCE(%s, notes),
                    linked_documents = COALESCE(%s::jsonb, linked_documents),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s AND project_id = %s
                RETURNING id
                ''',
                (
                    submittal_number,
                    spec_section,
                    description,
                    submittal_type,
                    status,
                    revision,
                    responsible_contractor_id,
                    received_from_id,
                    due_from_originator,
                    received_from_originator,
                    required_on_site_date,
                    response_sent_date,
                    final_due_date,
                    cost_code,
                    location,
                    notes,
                    linked_documents_json,
                    submittal_id,
                    project_id,
                ),
            )
            row = cur.fetchone()

            if not row:
                return jsonify({'success': False, 'message': 'Submittal not found'}), 404

            conn.commit()

            cur.execute(_submittal_select_base() + '\nWHERE s.id = %s AND s.project_id = %s', (row[0], project_id))
            full_row = cur.fetchone()
            data = _serialize_submittal_row(full_row)

            return jsonify({'success': True, 'data': data, 'message': 'Submittal updated successfully'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error updating submittal', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@submittals_bp.route('/projects/<int:project_id>/<int:submittal_id>', methods=['DELETE'])
@token_required
def delete_submittal(current_user_id, current_email, project_id, submittal_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                'DELETE FROM submittals WHERE id = %s AND project_id = %s RETURNING id',
                (submittal_id, project_id),
            )
            row = cur.fetchone()

            if not row:
                return jsonify({'success': False, 'message': 'Submittal not found'}), 404

            conn.commit()
            return jsonify({'success': True, 'message': 'Submittal deleted successfully', 'data': {'id': submittal_id}}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error deleting submittal', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@submittals_bp.route('/projects/<int:project_id>/auto-generate', methods=['POST'])
@token_required
def auto_generate_submittals(current_user_id, current_email, project_id):
    conn = None
    try:
        payload = request.get_json(silent=True) or {}
        preview_only = bool(payload.get('preview_only', False))
        limit_per_code = payload.get('limit_per_code', 2)

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT id FROM projects WHERE id = %s', (project_id,))
            project_row = cur.fetchone()
            if not project_row:
                return jsonify({'success': False, 'message': 'Project not found'}), 404

            selected_codes = _get_selected_project_job_cost_codes(cur, project_id)
            if not selected_codes:
                return jsonify(
                    {
                        'success': False,
                        'message': 'No selected project job cost codes found. Select job cost codes first.',
                    }
                ), 400

            cur.execute(
                '''
                SELECT original_filename, COALESCE(description, ''), COALESCE(category, '')
                FROM documents
                WHERE project_id = %s
                  AND is_deleted = FALSE
                  AND (
                      LOWER(COALESCE(category, '')) LIKE '%%spec%%'
                      OR LOWER(COALESCE(original_filename, '')) LIKE '%%spec%%'
                      OR LOWER(COALESCE(description, '')) LIKE '%%spec%%'
                  )
                ORDER BY uploaded_at DESC
                ''',
                (project_id,),
            )
            document_rows = cur.fetchall() or []

            spec_context_text = ' '.join(
                [f"{row[0] or ''} {row[1] or ''} {row[2] or ''}" for row in document_rows]
            )

            cur.execute(
                'SELECT spec_section, submittal_type, submittal_number FROM submittals WHERE project_id = %s',
                (project_id,),
            )
            existing_rows = cur.fetchall() or []

            existing_pairs = {
                (_normalize_text(row[0]).lower(), _normalize_text(row[1]).lower()) for row in existing_rows
            }
            existing_numbers = [_normalize_text(row[2]) for row in existing_rows]

            next_sequence = _next_submittal_sequence(project_id, existing_numbers)
            candidates = []
            skipped_existing = 0

            for item in selected_codes:
                code = _normalize_text(item.get('code'))
                title = _normalize_text(item.get('title'))
                inferred_types = _infer_submittal_types(code, title, spec_context_text, limit_per_code)

                for submittal_type in inferred_types:
                    pair_key = (code.lower(), submittal_type.lower())
                    if pair_key in existing_pairs:
                        skipped_existing += 1
                        continue

                    submittal_number = f'SUB-{project_id}-{next_sequence:04d}'
                    next_sequence += 1
                    phrase = SUBMITTAL_TYPE_PHRASES.get(submittal_type, 'submittal package')
                    description = f"Provide {phrase} for specification {code}{f' - {title}' if title else ''}."

                    candidate = {
                        'project_id': project_id,
                        'submittal_number': submittal_number,
                        'spec_section': code,
                        'description': description,
                        'submittal_type': submittal_type,
                        'status': 'draft',
                        'revision': '0',
                        'cost_code': code,
                        'notes': 'Auto-generated from selected job cost codes and available specification documents.',
                    }
                    candidates.append(candidate)
                    existing_pairs.add(pair_key)

            created = []
            if not preview_only and candidates:
                for item in candidates:
                    cur.execute(
                        '''
                        INSERT INTO submittals (
                            project_id,
                            submittal_number,
                            spec_section,
                            description,
                            submittal_type,
                            status,
                            revision,
                            cost_code,
                            notes,
                            linked_documents,
                            created_by,
                            created_at,
                            updated_at
                        )
                        VALUES (
                            %s, %s, %s, %s, %s,
                            %s, %s, %s, %s,
                            '[]'::jsonb, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
                        )
                        RETURNING id
                        ''',
                        (
                            project_id,
                            item['submittal_number'],
                            item['spec_section'],
                            item['description'],
                            item['submittal_type'],
                            item['status'],
                            item['revision'],
                            item['cost_code'],
                            item['notes'],
                            current_user_id,
                        ),
                    )
                    inserted_id = cur.fetchone()[0]
                    created.append({**item, 'id': inserted_id})

                conn.commit()

            return jsonify(
                {
                    'success': True,
                    'data': {
                        'preview': candidates,
                        'preview_count': len(candidates),
                        'created': created,
                        'created_count': len(created),
                        'skipped_existing': skipped_existing,
                        'used_spec_documents': len(document_rows),
                    },
                    'message': 'Submittal auto-generation complete',
                }
            ), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error auto-generating submittals', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()
