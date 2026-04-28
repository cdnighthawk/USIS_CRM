import datetime

from flask import jsonify, request
from psycopg2.extras import Json

from core.auth.routes import token_required
from subcontracts import subcontracts_bp
from utils.db import get_db_connection


SUBCONTRACT_SELECT = '''
    SELECT id, project_id, subcontract_number, vendor_name, description, status,
           amount, contract_type, co_adjustment, retainage_percent, retainage_amount,
           gmp_amount, compliance_status, insurance_expiry_date, bond_amount,
           lien_waiver_required, payment_terms, schedule_of_values, scope_of_work,
           inclusions, exclusions, start_date, end_date, created_by, created_at, updated_at
    FROM subcontracts
'''


def _parse_date(value):
    if value in (None, ''):
        return None
    if isinstance(value, datetime.date):
        return value
    return value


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


def _normalize_sov(value):
    if isinstance(value, list):
        return value
    if value in (None, ''):
        return []
    return []


def ensure_subcontracts_table():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS subcontracts (
                    id SERIAL PRIMARY KEY,
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    subcontract_number VARCHAR(50) UNIQUE NOT NULL,
                    vendor_name VARCHAR(255) NOT NULL,
                    description TEXT,
                    status VARCHAR(30) DEFAULT 'draft',
                    amount NUMERIC(14, 2) DEFAULT 0,
                    start_date DATE,
                    end_date DATE,
                    created_by INTEGER REFERENCES users(id),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )

            additive_columns = [
                ('schedule_of_values', "ALTER TABLE subcontracts ADD COLUMN schedule_of_values JSONB DEFAULT '[]'::jsonb"),
                ('gmp_amount', "ALTER TABLE subcontracts ADD COLUMN gmp_amount NUMERIC(14,2) DEFAULT 0.00"),
                ('retainage_amount', "ALTER TABLE subcontracts ADD COLUMN retainage_amount NUMERIC(14,2) DEFAULT 0.00"),
                ('compliance_status', "ALTER TABLE subcontracts ADD COLUMN compliance_status VARCHAR(20) DEFAULT 'pending'"),
                ('insurance_expiry_date', "ALTER TABLE subcontracts ADD COLUMN insurance_expiry_date DATE"),
                ('bond_amount', "ALTER TABLE subcontracts ADD COLUMN bond_amount NUMERIC(14,2) DEFAULT 0.00"),
                ('lien_waiver_required', "ALTER TABLE subcontracts ADD COLUMN lien_waiver_required BOOLEAN DEFAULT TRUE"),
                ('payment_terms', "ALTER TABLE subcontracts ADD COLUMN payment_terms VARCHAR(100)"),
                ('contract_type', "ALTER TABLE subcontracts ADD COLUMN contract_type VARCHAR(50) DEFAULT 'Lump Sum'"),
                ('co_adjustment', "ALTER TABLE subcontracts ADD COLUMN co_adjustment NUMERIC(14,2) DEFAULT 0.00"),
                ('retainage_percent', "ALTER TABLE subcontracts ADD COLUMN retainage_percent NUMERIC(6,2) DEFAULT 0.00"),
                ('scope_of_work', "ALTER TABLE subcontracts ADD COLUMN scope_of_work TEXT"),
                ('inclusions', "ALTER TABLE subcontracts ADD COLUMN inclusions TEXT"),
                ('exclusions', "ALTER TABLE subcontracts ADD COLUMN exclusions TEXT"),
            ]

            for column_name, statement in additive_columns:
                if not _column_exists(cur, 'subcontracts', column_name):
                    cur.execute(statement)

            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_subcontracts_project_id
                ON subcontracts(project_id)
                '''
            )
            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_subcontracts_status
                ON subcontracts(status)
                '''
            )
            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_subcontracts_compliance_status
                ON subcontracts(compliance_status)
                '''
            )
        conn.commit()
        print('subcontracts table ensured')
    except Exception as e:
        print(f'Error ensuring subcontracts table: {e}')
    finally:
        if conn:
            conn.close()


def _serialize_subcontract(row):
    schedule_of_values = _normalize_sov(row[17])
    original_amount = float(row[6] or 0)
    co_adjustment = float(row[8] or 0)
    revised_amount = original_amount + co_adjustment
    invoiced_amount = 0.0
    remaining_amount = revised_amount - invoiced_amount

    return {
        'id': row[0],
        'project_id': row[1],
        'subcontract_number': row[2],
        'vendor_name': row[3],
        'description': row[4],
        'status': row[5],
        'amount': original_amount,
        'contract_type': row[7] or 'Lump Sum',
        'co_adjustment': co_adjustment,
        'retainage_percent': float(row[9] or 0),
        'retainage_amount': float(row[10] or 0),
        'gmp_amount': float(row[11] or 0),
        'compliance_status': row[12] or 'pending',
        'insurance_expiry_date': row[13].isoformat() if row[13] else None,
        'bond_amount': float(row[14] or 0),
        'lien_waiver_required': bool(row[15]) if row[15] is not None else True,
        'payment_terms': row[16],
        'schedule_of_values': schedule_of_values,
        'scope_of_work': row[18],
        'inclusions': row[19],
        'exclusions': row[20],
        'start_date': row[21].isoformat() if row[21] else None,
        'end_date': row[22].isoformat() if row[22] else None,
        'created_by': row[23],
        'created_at': row[24].isoformat() if row[24] else None,
        'updated_at': row[25].isoformat() if row[25] else None,
        'revised_amount': revised_amount,
        'invoiced_amount': invoiced_amount,
        'remaining_amount': remaining_amount,
    }


@subcontracts_bp.route('/projects/<int:project_id>', methods=['GET'])
@token_required
def get_subcontracts(current_user_id, current_email, project_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            status = request.args.get('status')
            query = SUBCONTRACT_SELECT + '\nWHERE project_id = %s'
            params = [project_id]

            if status:
                query += ' AND status = %s'
                params.append(status)

            query += ' ORDER BY created_at DESC'

            cur.execute(query, tuple(params))
            rows = cur.fetchall()
            data = [_serialize_subcontract(row) for row in rows]
            return jsonify({'success': True, 'data': data}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching subcontracts', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@subcontracts_bp.route('/projects/<int:project_id>/<int:subcontract_id>', methods=['GET'])
@token_required
def get_subcontract(current_user_id, current_email, project_id, subcontract_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                SUBCONTRACT_SELECT + '\nWHERE id = %s AND project_id = %s',
                (subcontract_id, project_id),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Subcontract not found'}), 404
            return jsonify({'success': True, 'data': _serialize_subcontract(row)}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching subcontract', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@subcontracts_bp.route('/projects/<int:project_id>/<int:subcontract_id>/sov', methods=['GET'])
@token_required
def get_subcontract_sov(current_user_id, current_email, project_id, subcontract_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT schedule_of_values
                FROM subcontracts
                WHERE id = %s AND project_id = %s
                ''',
                (subcontract_id, project_id),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Subcontract not found'}), 404
            return jsonify({'success': True, 'data': _normalize_sov(row[0])}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching schedule of values', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@subcontracts_bp.route('/projects/<int:project_id>', methods=['POST'])
@token_required
def create_subcontract(current_user_id, current_email, project_id):
    conn = None
    try:
        payload = request.get_json() or {}

        subcontract_number = payload.get('subcontract_number')
        vendor_name = payload.get('vendor_name')
        description = payload.get('description')
        status = payload.get('status', 'draft')
        amount = payload.get('amount', 0)
        contract_type = payload.get('contract_type', 'Lump Sum')
        co_adjustment = payload.get('co_adjustment', 0)
        retainage_percent = payload.get('retainage_percent', 0)
        retainage_amount = payload.get('retainage_amount', 0)
        gmp_amount = payload.get('gmp_amount', 0)
        compliance_status = payload.get('compliance_status', 'pending')
        insurance_expiry_date = _parse_date(payload.get('insurance_expiry_date'))
        bond_amount = payload.get('bond_amount', 0)
        lien_waiver_required = payload.get('lien_waiver_required', True)
        payment_terms = payload.get('payment_terms')
        schedule_of_values = _normalize_sov(payload.get('schedule_of_values'))
        scope_of_work = payload.get('scope_of_work')
        inclusions = payload.get('inclusions')
        exclusions = payload.get('exclusions')
        start_date = _parse_date(payload.get('start_date'))
        end_date = _parse_date(payload.get('end_date'))

        if not subcontract_number:
            return jsonify({'success': False, 'message': 'subcontract_number is required'}), 400
        if not vendor_name:
            return jsonify({'success': False, 'message': 'vendor_name is required'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO subcontracts (
                    project_id, subcontract_number, vendor_name, description, status,
                    amount, contract_type, co_adjustment, retainage_percent, retainage_amount,
                    gmp_amount, compliance_status, insurance_expiry_date, bond_amount,
                    lien_waiver_required, payment_terms, schedule_of_values, scope_of_work,
                    inclusions, exclusions, start_date, end_date, created_by, created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING id, project_id, subcontract_number, vendor_name, description, status,
                          amount, contract_type, co_adjustment, retainage_percent, retainage_amount,
                          gmp_amount, compliance_status, insurance_expiry_date, bond_amount,
                          lien_waiver_required, payment_terms, schedule_of_values, scope_of_work,
                          inclusions, exclusions, start_date, end_date, created_by, created_at, updated_at
                ''',
                (
                    project_id,
                    subcontract_number,
                    vendor_name,
                    description,
                    status,
                    amount,
                    contract_type,
                    co_adjustment,
                    retainage_percent,
                    retainage_amount,
                    gmp_amount,
                    compliance_status,
                    insurance_expiry_date,
                    bond_amount,
                    lien_waiver_required,
                    payment_terms,
                    Json(schedule_of_values),
                    scope_of_work,
                    inclusions,
                    exclusions,
                    start_date,
                    end_date,
                    current_user_id,
                ),
            )
            row = cur.fetchone()
            conn.commit()
            return jsonify({'success': True, 'data': _serialize_subcontract(row), 'message': 'Subcontract created successfully'}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error creating subcontract', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@subcontracts_bp.route('/projects/<int:project_id>/<int:subcontract_id>', methods=['PUT'])
@token_required
def update_subcontract(current_user_id, current_email, project_id, subcontract_id):
    conn = None
    try:
        payload = request.get_json() or {}

        vendor_name = payload.get('vendor_name')
        description = payload.get('description')
        status = payload.get('status')
        amount = payload.get('amount')
        contract_type = payload.get('contract_type')
        co_adjustment = payload.get('co_adjustment')
        retainage_percent = payload.get('retainage_percent')
        retainage_amount = payload.get('retainage_amount')
        gmp_amount = payload.get('gmp_amount')
        compliance_status = payload.get('compliance_status')
        insurance_expiry_date = _parse_date(payload.get('insurance_expiry_date'))
        bond_amount = payload.get('bond_amount')
        lien_waiver_required = payload.get('lien_waiver_required')
        payment_terms = payload.get('payment_terms')
        schedule_of_values = payload.get('schedule_of_values')
        scope_of_work = payload.get('scope_of_work')
        inclusions = payload.get('inclusions')
        exclusions = payload.get('exclusions')
        start_date = _parse_date(payload.get('start_date'))
        end_date = _parse_date(payload.get('end_date'))

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE subcontracts
                SET vendor_name = COALESCE(%s, vendor_name),
                    description = COALESCE(%s, description),
                    status = COALESCE(%s, status),
                    amount = COALESCE(%s, amount),
                    contract_type = COALESCE(%s, contract_type),
                    co_adjustment = COALESCE(%s, co_adjustment),
                    retainage_percent = COALESCE(%s, retainage_percent),
                    retainage_amount = COALESCE(%s, retainage_amount),
                    gmp_amount = COALESCE(%s, gmp_amount),
                    compliance_status = COALESCE(%s, compliance_status),
                    insurance_expiry_date = COALESCE(%s, insurance_expiry_date),
                    bond_amount = COALESCE(%s, bond_amount),
                    lien_waiver_required = COALESCE(%s, lien_waiver_required),
                    payment_terms = COALESCE(%s, payment_terms),
                    schedule_of_values = COALESCE(%s, schedule_of_values),
                    scope_of_work = COALESCE(%s, scope_of_work),
                    inclusions = COALESCE(%s, inclusions),
                    exclusions = COALESCE(%s, exclusions),
                    start_date = COALESCE(%s, start_date),
                    end_date = COALESCE(%s, end_date),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s AND project_id = %s
                RETURNING id, project_id, subcontract_number, vendor_name, description, status,
                          amount, contract_type, co_adjustment, retainage_percent, retainage_amount,
                          gmp_amount, compliance_status, insurance_expiry_date, bond_amount,
                          lien_waiver_required, payment_terms, schedule_of_values, scope_of_work,
                          inclusions, exclusions, start_date, end_date, created_by, created_at, updated_at
                ''',
                (
                    vendor_name,
                    description,
                    status,
                    amount,
                    contract_type,
                    co_adjustment,
                    retainage_percent,
                    retainage_amount,
                    gmp_amount,
                    compliance_status,
                    insurance_expiry_date,
                    bond_amount,
                    lien_waiver_required,
                    payment_terms,
                    Json(_normalize_sov(schedule_of_values)) if schedule_of_values is not None else None,
                    scope_of_work,
                    inclusions,
                    exclusions,
                    start_date,
                    end_date,
                    subcontract_id,
                    project_id,
                ),
            )
            row = cur.fetchone()
            if not row:
                conn.rollback()
                return jsonify({'success': False, 'message': 'Subcontract not found'}), 404
            conn.commit()
            return jsonify({'success': True, 'data': _serialize_subcontract(row), 'message': 'Subcontract updated successfully'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error updating subcontract', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@subcontracts_bp.route('/projects/<int:project_id>/<int:subcontract_id>', methods=['DELETE'])
@token_required
def delete_subcontract(current_user_id, current_email, project_id, subcontract_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                'DELETE FROM subcontracts WHERE id = %s AND project_id = %s RETURNING id',
                (subcontract_id, project_id),
            )
            row = cur.fetchone()
            if not row:
                conn.rollback()
                return jsonify({'success': False, 'message': 'Subcontract not found'}), 404
            conn.commit()
            return jsonify({'success': True, 'message': 'Subcontract deleted successfully', 'data': {'id': subcontract_id}}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error deleting subcontract', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()
