import json
import os
import secrets
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from werkzeug.utils import secure_filename

from flask import jsonify, request, send_file
from psycopg2.extras import RealDictCursor

from activity.routes import log_activity_event
from contacts import contacts_bp
from core.auth.routes import token_required
from utils.db import get_db_connection

# Storage root for HR employee documents
HR_DOCS_ROOT = Path(os.getenv('HR_DOCS_DIR', Path(__file__).resolve().parents[1] / 'storage' / 'hr_documents'))
HR_ALLOWED_EXTENSIONS = {'.pdf', '.doc', '.docx', '.xls', '.xlsx', '.png', '.jpg', '.jpeg', '.gif', '.txt', '.csv'}


COMPANY_SELECT = '''
    SELECT id, company_type, company_name, address_line1, address_line2, city, state, zip_code,
           phone, email, website, tax_id, notes, is_active,
           portal_access_enabled, portal_token, portal_invited_at, portal_last_accessed_at,
           created_at, updated_at
    FROM companies
'''

CONTACT_SELECT = '''
    SELECT c.id, c.company_id, c.contact_type, c.first_name, c.last_name, c.job_title,
           c.email, c.phone, c.mobile, c.is_employee, c.employee_id, c.department,
           c.notes, c.is_active, c.created_at, c.updated_at,
           co.company_name, co.company_type
    FROM contacts c
    LEFT JOIN companies co ON co.id = c.company_id
'''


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


def _parse_types(param_name='type'):
    values = request.args.getlist(param_name)
    if len(values) == 1 and ',' in values[0]:
        values = [item.strip() for item in values[0].split(',') if item.strip()]
    return values


def _serialize_company(row):
    return {
        'id': row[0],
        'company_type': row[1],
        'company_name': row[2],
        'address_line1': row[3],
        'address_line2': row[4],
        'city': row[5],
        'state': row[6],
        'zip_code': row[7],
        'phone': row[8],
        'email': row[9],
        'website': row[10],
        'tax_id': row[11],
        'notes': row[12],
        'is_active': bool(row[13]),
        'portal_access_enabled': bool(row[14]),
        'portal_token': row[15],
        'portal_invited_at': row[16].isoformat() if row[16] else None,
        'portal_last_accessed_at': row[17].isoformat() if row[17] else None,
        'created_at': row[18].isoformat() if row[18] else None,
        'updated_at': row[19].isoformat() if row[19] else None,
    }


def _serialize_contact(row):
    full_name = ' '.join([part for part in [row[3], row[4]] if part]).strip()
    return {
        'id': row[0],
        'company_id': row[1],
        'contact_type': row[2],
        'first_name': row[3],
        'last_name': row[4],
        'name': full_name,
        'job_title': row[5],
        'email': row[6],
        'phone': row[7],
        'mobile': row[8],
        'is_employee': bool(row[9]),
        'employee_id': row[10],
        'department': row[11],
        'notes': row[12],
        'is_active': bool(row[13]),
        'created_at': row[14].isoformat() if row[14] else None,
        'updated_at': row[15].isoformat() if row[15] else None,
        'company_name': row[16],
        'company_type': row[17],
    }


def _safe_json_dict(value):
    if value in (None, '', {}):
        return {}
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, dict) else {}
        except Exception:
            return {}
    return {}


def _safe_json_list(value):
    if value in (None, '', []):
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, list) else []
        except Exception:
            return []
    return []


def _generate_portal_token() -> str:
    return secrets.token_urlsafe(32)


def _portal_dashboard_url(token: str) -> str:
    base = os.getenv('FRONTEND_BASE_URL', 'http://localhost:3000').rstrip('/')
    return f'{base}/vendor-portal/{token}'


def _serialize_dt(value):
    if value is None:
        return None
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value)


def _parse_iso_date(value):
    if value in (None, ''):
        return None
    if isinstance(value, date):
        return value
    text = str(value).strip()
    if not text:
        return None
    try:
        return datetime.fromisoformat(text[:10]).date()
    except Exception:
        return None


def ensure_companies_table():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS companies (
                    id SERIAL PRIMARY KEY,
                    company_type VARCHAR(50) DEFAULT 'vendor',
                    company_name VARCHAR(255) NOT NULL UNIQUE,
                    address_line1 TEXT,
                    address_line2 TEXT,
                    city VARCHAR(100),
                    state VARCHAR(50),
                    zip_code VARCHAR(20),
                    phone VARCHAR(50),
                    email VARCHAR(255),
                    website VARCHAR(255),
                    tax_id VARCHAR(50),
                    notes TEXT,
                    is_active BOOLEAN DEFAULT TRUE,
                    portal_access_enabled BOOLEAN DEFAULT FALSE,
                    portal_token VARCHAR(255),
                    portal_invited_at TIMESTAMP,
                    portal_last_accessed_at TIMESTAMP,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )

            additive_columns = [
                ('portal_access_enabled', 'ALTER TABLE companies ADD COLUMN portal_access_enabled BOOLEAN DEFAULT FALSE'),
                ('portal_token', 'ALTER TABLE companies ADD COLUMN portal_token VARCHAR(255)'),
                ('portal_invited_at', 'ALTER TABLE companies ADD COLUMN portal_invited_at TIMESTAMP'),
                ('portal_last_accessed_at', 'ALTER TABLE companies ADD COLUMN portal_last_accessed_at TIMESTAMP'),
            ]
            for column_name, statement in additive_columns:
                if not _column_exists(cur, 'companies', column_name):
                    cur.execute(statement)

            cur.execute('CREATE INDEX IF NOT EXISTS idx_companies_company_name ON companies(company_name)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_companies_company_type ON companies(company_type)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_companies_email ON companies(email)')
            cur.execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_companies_portal_token ON companies(portal_token) WHERE portal_token IS NOT NULL')

        conn.commit()
        print('companies table ensured (Sage-style companies management)')
    except Exception as e:
        print(f'Error ensuring companies table: {e}')
    finally:
        if conn:
            conn.close()


def ensure_contacts_table():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS contacts (
                    id SERIAL PRIMARY KEY,
                    company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL,
                    contact_type VARCHAR(30) DEFAULT 'person',
                    first_name VARCHAR(100),
                    last_name VARCHAR(100),
                    job_title VARCHAR(100),
                    email VARCHAR(255),
                    phone VARCHAR(50),
                    mobile VARCHAR(50),
                    is_employee BOOLEAN DEFAULT FALSE,
                    employee_id VARCHAR(50),
                    department VARCHAR(100),
                    notes TEXT,
                    is_active BOOLEAN DEFAULT TRUE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )

            additive_columns = [
                ('company_id', 'ALTER TABLE contacts ADD COLUMN company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL'),
                ('job_title', 'ALTER TABLE contacts ADD COLUMN job_title VARCHAR(100)'),
                ('is_employee', 'ALTER TABLE contacts ADD COLUMN is_employee BOOLEAN DEFAULT FALSE'),
                ('employee_id', 'ALTER TABLE contacts ADD COLUMN employee_id VARCHAR(50)'),
                ('department', 'ALTER TABLE contacts ADD COLUMN department VARCHAR(100)'),
            ]

            for column_name, statement in additive_columns:
                if not _column_exists(cur, 'contacts', column_name):
                    cur.execute(statement)

            if _column_exists(cur, 'contacts', 'company_name') and _column_exists(cur, 'contacts', 'company_id'):
                cur.execute(
                    '''
                    INSERT INTO companies (company_type, company_name, is_active, created_at, updated_at)
                    SELECT DISTINCT
                        CASE
                            WHEN contact_type IN ('vendor', 'subcontractor', 'client', 'architect', 'engineer', 'owner') THEN contact_type
                            ELSE 'other'
                        END,
                        company_name,
                        TRUE,
                        CURRENT_TIMESTAMP,
                        CURRENT_TIMESTAMP
                    FROM contacts
                    WHERE company_name IS NOT NULL
                      AND TRIM(company_name) <> ''
                    ON CONFLICT (company_name) DO NOTHING
                    '''
                )

                cur.execute(
                    '''
                    UPDATE contacts c
                    SET company_id = co.id
                    FROM companies co
                    WHERE c.company_id IS NULL
                      AND c.company_name IS NOT NULL
                      AND TRIM(c.company_name) <> ''
                      AND co.company_name = c.company_name
                    '''
                )

            cur.execute('CREATE INDEX IF NOT EXISTS idx_contacts_company_id ON contacts(company_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_contacts_contact_type ON contacts(contact_type)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email)')

        conn.commit()
        print('contacts table ensured (Sage-style contacts people management)')
    except Exception as e:
        print(f'Error ensuring contacts table: {e}')
    finally:
        if conn:
            conn.close()


def ensure_employee_profile_tables():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS employee_profiles (
                    id SERIAL PRIMARY KEY,
                    contact_id INTEGER NOT NULL UNIQUE REFERENCES contacts(id) ON DELETE CASCADE,
                    personal_info JSONB DEFAULT '{}'::jsonb,
                    employment_details JSONB DEFAULT '{}'::jsonb,
                    payroll_info JSONB DEFAULT '{}'::jsonb,
                    tax_withholding JSONB DEFAULT '{}'::jsonb,
                    notes TEXT,
                    attachments JSONB DEFAULT '[]'::jsonb,
                    updated_by INTEGER REFERENCES users(id),
                    created_at TIMESTAMPTZ DEFAULT NOW(),
                    updated_at TIMESTAMPTZ DEFAULT NOW()
                )
                '''
            )

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS employee_history (
                    id SERIAL PRIMARY KEY,
                    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
                    actor_user_id INTEGER REFERENCES users(id),
                    actor_email VARCHAR(255),
                    action VARCHAR(80) NOT NULL,
                    changes JSONB,
                    created_at TIMESTAMPTZ DEFAULT NOW()
                )
                '''
            )

            cur.execute('CREATE INDEX IF NOT EXISTS idx_employee_profiles_contact_id ON employee_profiles(contact_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_employee_history_contact_id ON employee_history(contact_id, created_at DESC)')

        conn.commit()
        print('employee profile/history tables ensured')
    except Exception as e:
        print(f'Error ensuring employee profile tables: {e}')
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/companies', methods=['GET'])
@token_required
def list_companies(current_user_id, current_email):
    conn = None
    try:
        company_types = _parse_types('type')
        include_inactive = request.args.get('include_inactive', 'false').lower() == 'true'

        query = COMPANY_SELECT + '\nWHERE 1=1'
        params = []

        if not include_inactive:
            query += ' AND is_active = TRUE'

        if company_types:
            query += ' AND company_type = ANY(%s)'
            params.append(company_types)

        query += ' ORDER BY company_name ASC'

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(query, tuple(params))
            rows = [_serialize_company(row) for row in cur.fetchall()]

            company_ids = [row['id'] for row in rows]
            counts = {}
            if company_ids:
                cur.execute(
                    '''
                    SELECT company_id, COUNT(*)
                    FROM contacts
                    WHERE is_active = TRUE AND company_id = ANY(%s)
                    GROUP BY company_id
                    ''',
                    (company_ids,),
                )
                counts = {company_id: count for company_id, count in cur.fetchall()}

            for row in rows:
                row['contacts_count'] = int(counts.get(row['id'], 0))

        return jsonify({'success': True, 'data': rows}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching companies', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/companies/<int:company_id>', methods=['GET'])
@token_required
def get_company(current_user_id, current_email, company_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(COMPANY_SELECT + '\nWHERE id = %s', (company_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Company not found'}), 404
            return jsonify({'success': True, 'data': _serialize_company(row)}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching company', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/companies', methods=['POST'])
@token_required
def create_company(current_user_id, current_email):
    conn = None
    try:
        payload = request.get_json() or {}
        company_name = (payload.get('company_name') or '').strip()
        if not company_name:
            return jsonify({'success': False, 'message': 'company_name is required'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO companies (
                    company_type, company_name, address_line1, address_line2, city, state,
                    zip_code, phone, email, website, tax_id, notes, is_active,
                    portal_access_enabled, portal_token, portal_invited_at, portal_last_accessed_at,
                    created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING id, company_type, company_name, address_line1, address_line2, city, state,
                          zip_code, phone, email, website, tax_id, notes, is_active,
                          portal_access_enabled, portal_token, portal_invited_at, portal_last_accessed_at,
                          created_at, updated_at
                ''',
                (
                    payload.get('company_type', 'vendor'),
                    company_name,
                    payload.get('address_line1'),
                    payload.get('address_line2'),
                    payload.get('city'),
                    payload.get('state'),
                    payload.get('zip_code'),
                    payload.get('phone'),
                    payload.get('email'),
                    payload.get('website'),
                    payload.get('tax_id'),
                    payload.get('notes'),
                    payload.get('is_active', True),
                    bool(payload.get('portal_access_enabled', False)),
                    payload.get('portal_token'),
                    payload.get('portal_invited_at'),
                    payload.get('portal_last_accessed_at'),
                ),
            )
            row = cur.fetchone()
            conn.commit()
            return jsonify({'success': True, 'data': _serialize_company(row), 'message': 'Company created successfully'}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error creating company', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/companies/<int:company_id>', methods=['PUT'])
@token_required
def update_company(current_user_id, current_email, company_id):
    conn = None
    try:
        payload = request.get_json() or {}

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE companies
                SET company_type = COALESCE(%s, company_type),
                    company_name = COALESCE(%s, company_name),
                    address_line1 = COALESCE(%s, address_line1),
                    address_line2 = COALESCE(%s, address_line2),
                    city = COALESCE(%s, city),
                    state = COALESCE(%s, state),
                    zip_code = COALESCE(%s, zip_code),
                    phone = COALESCE(%s, phone),
                    email = COALESCE(%s, email),
                    website = COALESCE(%s, website),
                    tax_id = COALESCE(%s, tax_id),
                    notes = COALESCE(%s, notes),
                    is_active = COALESCE(%s, is_active),
                    portal_access_enabled = COALESCE(%s, portal_access_enabled),
                    portal_token = COALESCE(%s, portal_token),
                    portal_invited_at = COALESCE(%s, portal_invited_at),
                    portal_last_accessed_at = COALESCE(%s, portal_last_accessed_at),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING id, company_type, company_name, address_line1, address_line2, city, state,
                          zip_code, phone, email, website, tax_id, notes, is_active,
                          portal_access_enabled, portal_token, portal_invited_at, portal_last_accessed_at,
                          created_at, updated_at
                ''',
                (
                    payload.get('company_type'),
                    payload.get('company_name'),
                    payload.get('address_line1'),
                    payload.get('address_line2'),
                    payload.get('city'),
                    payload.get('state'),
                    payload.get('zip_code'),
                    payload.get('phone'),
                    payload.get('email'),
                    payload.get('website'),
                    payload.get('tax_id'),
                    payload.get('notes'),
                    payload.get('is_active'),
                    payload.get('portal_access_enabled'),
                    payload.get('portal_token'),
                    payload.get('portal_invited_at'),
                    payload.get('portal_last_accessed_at'),
                    company_id,
                ),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Company not found'}), 404
            conn.commit()
            return jsonify({'success': True, 'data': _serialize_company(row), 'message': 'Company updated successfully'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error updating company', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/companies/<int:company_id>/portal', methods=['GET'])
@token_required
def get_company_portal(current_user_id, current_email, company_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(COMPANY_SELECT + '\nWHERE id = %s', (company_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Company not found'}), 404

            company = _serialize_company(row)
            portal_token = company.get('portal_token')
            portal_url = _portal_dashboard_url(portal_token) if portal_token else None

            cur.execute(
                '''
                SELECT rv.id, rv.rfp_id, rv.status, rv.token, rv.sent_at, rv.responded_at,
                       r.title, r.due_date, r.status,
                       COALESCE(vq.total_price, 0) AS quote_total,
                       vq.submitted_at,
                       vq.notes
                FROM rfp_vendors rv
                JOIN rfps r ON r.id = rv.rfp_id
                LEFT JOIN vendor_quotes vq ON vq.rfp_vendor_id = rv.id
                WHERE rv.vendor_company_id = %s
                ORDER BY r.due_date DESC NULLS LAST, rv.created_at DESC
                ''',
                (company_id,),
            )
            rfps = []
            for vendor_row in cur.fetchall():
                rfps.append(
                    {
                        'rfp_vendor_id': vendor_row[0],
                        'rfp_id': vendor_row[1],
                        'vendor_status': vendor_row[2],
                        'vendor_token': vendor_row[3],
                        'sent_at': vendor_row[4].isoformat() if vendor_row[4] else None,
                        'responded_at': vendor_row[5].isoformat() if vendor_row[5] else None,
                        'title': vendor_row[6],
                        'due_date': vendor_row[7].isoformat() if vendor_row[7] else None,
                        'rfp_status': vendor_row[8],
                        'quote_total': float(vendor_row[9] or 0),
                        'quote_submitted_at': vendor_row[10].isoformat() if vendor_row[10] else None,
                        'quote_notes': vendor_row[11],
                    }
                )

            cur.execute(
                '''
                SELECT c.id, c.first_name, c.last_name, c.email, c.phone, c.mobile, c.job_title, c.is_active
                FROM contacts c
                WHERE c.company_id = %s
                ORDER BY c.last_name NULLS LAST, c.first_name NULLS LAST, c.created_at DESC
                ''',
                (company_id,),
            )
            contacts = [
                {
                    'id': r[0],
                    'first_name': r[1],
                    'last_name': r[2],
                    'email': r[3],
                    'phone': r[4],
                    'mobile': r[5],
                    'job_title': r[6],
                    'is_active': bool(r[7]),
                }
                for r in cur.fetchall()
            ]

        return jsonify(
            {
                'success': True,
                'data': {
                    'company': company,
                    'portal_url': portal_url,
                    'rfps': rfps,
                    'contacts': contacts,
                },
            }
        ), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error loading company portal', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/companies/<int:company_id>/portal/invite', methods=['POST'])
@token_required
def invite_company_to_portal(current_user_id, current_email, company_id):
    conn = None
    try:
        payload = request.get_json(silent=True) or {}
        regenerate = bool(payload.get('regenerate_token', False))
        invite_note = (payload.get('note') or '').strip() or None

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT id, company_name, portal_token FROM companies WHERE id = %s', (company_id,))
            company_row = cur.fetchone()
            if not company_row:
                return jsonify({'success': False, 'message': 'Company not found'}), 404

            token = company_row[2] or _generate_portal_token()
            if regenerate or not company_row[2]:
                token = _generate_portal_token()

            cur.execute(
                '''
                UPDATE companies
                SET portal_access_enabled = TRUE,
                    portal_token = %s,
                    portal_invited_at = CURRENT_TIMESTAMP,
                    portal_last_accessed_at = COALESCE(portal_last_accessed_at, CURRENT_TIMESTAMP),
                    notes = CASE WHEN %s IS NOT NULL THEN COALESCE(notes, '') || CASE WHEN notes IS NULL OR notes = '' THEN '' ELSE E'\n' END || %s ELSE notes END,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING id
                ''',
                (token, invite_note, f'Portal invite: {invite_note}' if invite_note else None, company_id),
            )
            if not cur.fetchone():
                return jsonify({'success': False, 'message': 'Company not found'}), 404

            conn.commit()

        return jsonify(
            {
                'success': True,
                'data': {
                    'company_id': company_id,
                    'company_name': company_row[1],
                    'portal_token': token,
                    'portal_url': _portal_dashboard_url(token),
                    'portal_access_enabled': True,
                },
                'message': 'Vendor portal invite prepared successfully',
            }
        ), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error creating portal invite', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/companies/<int:company_id>/portal/disable', methods=['POST'])
@token_required
def disable_company_portal(current_user_id, current_email, company_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE companies
                SET portal_access_enabled = FALSE,
                    portal_token = NULL,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING id
                ''',
                (company_id,),
            )
            if not cur.fetchone():
                return jsonify({'success': False, 'message': 'Company not found'}), 404
            conn.commit()

        return jsonify({'success': True, 'message': 'Vendor portal disabled'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error disabling portal access', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/companies/<int:company_id>', methods=['DELETE'])
@token_required
def delete_company(current_user_id, current_email, company_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE companies
                SET is_active = FALSE,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING id
                ''',
                (company_id,),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Company not found'}), 404
            conn.commit()
            return jsonify({'success': True, 'message': 'Company archived successfully'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error deleting company', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/contacts', methods=['GET'])
@token_required
def list_contacts(current_user_id, current_email):
    conn = None
    try:
        company_id = request.args.get('company_id', type=int)
        contact_types = _parse_types('type')
        include_inactive = request.args.get('include_inactive', 'false').lower() == 'true'

        query = CONTACT_SELECT + '\nWHERE 1=1'
        params = []

        if not include_inactive:
            query += ' AND c.is_active = TRUE'

        if company_id is not None:
            query += ' AND c.company_id = %s'
            params.append(company_id)

        if contact_types:
            query += ' AND c.contact_type = ANY(%s)'
            params.append(contact_types)

        query += ' ORDER BY co.company_name NULLS LAST, c.last_name NULLS LAST, c.first_name NULLS LAST, c.created_at DESC'

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(query, tuple(params))
            rows = [_serialize_contact(row) for row in cur.fetchall()]

        return jsonify({'success': True, 'data': rows}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching contacts', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/contacts/<int:contact_id>', methods=['GET'])
@token_required
def get_contact(current_user_id, current_email, contact_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(CONTACT_SELECT + '\nWHERE c.id = %s', (contact_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Contact not found'}), 404
            return jsonify({'success': True, 'data': _serialize_contact(row)}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching contact', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/contacts', methods=['POST'])
@token_required
def create_contact(current_user_id, current_email):
    conn = None
    try:
        payload = request.get_json() or {}

        first_name = (payload.get('first_name') or '').strip()
        last_name = (payload.get('last_name') or '').strip()
        email = (payload.get('email') or '').strip()
        company_id = payload.get('company_id')

        if not any([first_name, last_name, email]):
            return jsonify({'success': False, 'message': 'At least one identifying field is required'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO contacts (
                    company_id, contact_type, first_name, last_name, job_title,
                    email, phone, mobile, is_employee, employee_id, department,
                    notes, is_active, created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING id, company_id, contact_type, first_name, last_name, job_title,
                          email, phone, mobile, is_employee, employee_id, department,
                          notes, is_active, created_at, updated_at,
                          (SELECT company_name FROM companies WHERE id = company_id),
                          (SELECT company_type FROM companies WHERE id = company_id)
                ''',
                (
                    company_id,
                    payload.get('contact_type', 'person'),
                    payload.get('first_name'),
                    payload.get('last_name'),
                    payload.get('job_title'),
                    payload.get('email'),
                    payload.get('phone'),
                    payload.get('mobile'),
                    payload.get('is_employee', False),
                    payload.get('employee_id'),
                    payload.get('department'),
                    payload.get('notes'),
                    payload.get('is_active', True),
                ),
            )
            row = cur.fetchone()
            conn.commit()
            return jsonify({'success': True, 'data': _serialize_contact(row), 'message': 'Contact created successfully'}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error creating contact', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/contacts/<int:contact_id>', methods=['PUT'])
@token_required
def update_contact(current_user_id, current_email, contact_id):
    conn = None
    try:
        payload = request.get_json() or {}

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE contacts
                SET company_id = COALESCE(%s, company_id),
                    contact_type = COALESCE(%s, contact_type),
                    first_name = COALESCE(%s, first_name),
                    last_name = COALESCE(%s, last_name),
                    job_title = COALESCE(%s, job_title),
                    email = COALESCE(%s, email),
                    phone = COALESCE(%s, phone),
                    mobile = COALESCE(%s, mobile),
                    is_employee = COALESCE(%s, is_employee),
                    employee_id = COALESCE(%s, employee_id),
                    department = COALESCE(%s, department),
                    notes = COALESCE(%s, notes),
                    is_active = COALESCE(%s, is_active),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING id, company_id, contact_type, first_name, last_name, job_title,
                          email, phone, mobile, is_employee, employee_id, department,
                          notes, is_active, created_at, updated_at,
                          (SELECT company_name FROM companies WHERE id = company_id),
                          (SELECT company_type FROM companies WHERE id = company_id)
                ''',
                (
                    payload.get('company_id'),
                    payload.get('contact_type'),
                    payload.get('first_name'),
                    payload.get('last_name'),
                    payload.get('job_title'),
                    payload.get('email'),
                    payload.get('phone'),
                    payload.get('mobile'),
                    payload.get('is_employee'),
                    payload.get('employee_id'),
                    payload.get('department'),
                    payload.get('notes'),
                    payload.get('is_active'),
                    contact_id,
                ),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Contact not found'}), 404
            conn.commit()
            return jsonify({'success': True, 'data': _serialize_contact(row), 'message': 'Contact updated successfully'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error updating contact', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/contacts/<int:contact_id>', methods=['DELETE'])
@token_required
def delete_contact(current_user_id, current_email, contact_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE contacts
                SET is_active = FALSE,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING id
                ''',
                (contact_id,),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Contact not found'}), 404
            conn.commit()
            return jsonify({'success': True, 'message': 'Contact archived successfully'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error deleting contact', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


def _serialize_hr_employee_row(row):
    employment_details = _safe_json_dict(row.get('employment_details'))
    payroll_info = _safe_json_dict(row.get('payroll_info'))
    full_name = ' '.join([part for part in [row.get('first_name'), row.get('last_name')] if part]).strip() or '—'
    status = employment_details.get('employment_status') or ('Active' if row.get('is_active') else 'Terminated')
    return {
        'id': row.get('id'),
        'name': full_name,
        'first_name': row.get('first_name'),
        'last_name': row.get('last_name'),
        'job_title': row.get('job_title') or employment_details.get('position_title'),
        'department': row.get('department') or employment_details.get('department'),
        'hire_date': _serialize_dt(employment_details.get('hire_date') or row.get('onboarding_hire_date')),
        'status': status,
        'pay_type': payroll_info.get('pay_type'),
        'pay_rate': payroll_info.get('base_pay_rate'),
        'supervisor': employment_details.get('supervisor_name'),
        'location': employment_details.get('work_location') or employment_details.get('site_assignment'),
        'email': row.get('email'),
        'phone': row.get('phone') or row.get('mobile'),
        'employee_id': row.get('employee_id'),
        'is_active': bool(row.get('is_active')),
        'onboarding_status': row.get('onboarding_status') or 'not_started',
        'onboarding_id': row.get('onboarding_id'),
        'updated_at': _serialize_dt(row.get('updated_at')),
    }


def _fetch_hr_employee_detail(cursor, contact_id):
    cursor.execute(
        '''
        SELECT
            c.id,
            c.company_id,
            c.contact_type,
            c.first_name,
            c.last_name,
            c.job_title,
            c.email,
            c.phone,
            c.mobile,
            c.is_employee,
            c.employee_id,
            c.department,
            c.notes,
            c.is_active,
            c.created_at,
            c.updated_at,
            co.company_name,
            co.company_type,
            ep.personal_info,
            ep.employment_details,
            ep.payroll_info,
            ep.tax_withholding,
            ep.notes AS profile_notes,
            ep.attachments
        FROM contacts c
        LEFT JOIN companies co ON co.id = c.company_id
        LEFT JOIN employee_profiles ep ON ep.contact_id = c.id
        WHERE c.id = %s
        ''',
        (contact_id,),
    )
    row = cursor.fetchone()
    if not row:
        return None

    contact = {
        'id': row.get('id'),
        'company_id': row.get('company_id'),
        'contact_type': row.get('contact_type'),
        'first_name': row.get('first_name'),
        'last_name': row.get('last_name'),
        'name': ' '.join([part for part in [row.get('first_name'), row.get('last_name')] if part]).strip() or '—',
        'job_title': row.get('job_title'),
        'email': row.get('email'),
        'phone': row.get('phone'),
        'mobile': row.get('mobile'),
        'is_employee': bool(row.get('is_employee')),
        'employee_id': row.get('employee_id'),
        'department': row.get('department'),
        'notes': row.get('notes'),
        'is_active': bool(row.get('is_active')),
        'created_at': _serialize_dt(row.get('created_at')),
        'updated_at': _serialize_dt(row.get('updated_at')),
        'company_name': row.get('company_name'),
        'company_type': row.get('company_type'),
    }

    profile = {
        'personal_info': _safe_json_dict(row.get('personal_info')),
        'employment_details': _safe_json_dict(row.get('employment_details')),
        'payroll_info': _safe_json_dict(row.get('payroll_info')),
        'tax_withholding': _safe_json_dict(row.get('tax_withholding')),
        'notes': row.get('profile_notes') or '',
        'attachments': _safe_json_list(row.get('attachments')),
    }

    cursor.execute(
        '''
        SELECT
            eo.id,
            eo.status,
            eo.hire_date,
            eo.start_date,
            eo.position_title,
            eo.department,
            eo.project_id,
            l.project_name,
            eo.updated_at,
            COUNT(od.id) AS total_documents,
            COUNT(od.id) FILTER (WHERE od.status IN ('completed', 'verified')) AS completed_documents,
            COUNT(od.id) FILTER (WHERE od.status = 'verified') AS verified_documents
        FROM employee_onboardings eo
        LEFT JOIN leads l ON l.id = eo.project_id
        LEFT JOIN onboarding_documents od ON od.onboarding_id = eo.id
        WHERE eo.contact_id = %s
        GROUP BY eo.id, l.project_name
        ORDER BY eo.updated_at DESC, eo.id DESC
        ''',
        (contact_id,),
    )
    onboarding_rows = cursor.fetchall() or []
    onboardings = []
    for item in onboarding_rows:
        total_docs = int(item.get('total_documents') or 0)
        completed_docs = int(item.get('completed_documents') or 0)
        onboardings.append(
            {
                'id': item.get('id'),
                'status': item.get('status'),
                'hire_date': _serialize_dt(item.get('hire_date')),
                'start_date': _serialize_dt(item.get('start_date')),
                'position_title': item.get('position_title'),
                'department': item.get('department'),
                'project_id': item.get('project_id'),
                'project_name': item.get('project_name'),
                'updated_at': _serialize_dt(item.get('updated_at')),
                'checklist': {
                    'total_documents': total_docs,
                    'completed_documents': completed_docs,
                    'verified_documents': int(item.get('verified_documents') or 0),
                    'completion_percent': int(round((completed_docs / total_docs) * 100)) if total_docs else 0,
                },
            }
        )

    cursor.execute(
        '''
        SELECT id, actor_user_id, actor_email, action, changes, created_at
        FROM employee_history
        WHERE contact_id = %s
        ORDER BY created_at DESC, id DESC
        LIMIT 200
        ''',
        (contact_id,),
    )
    history_rows = cursor.fetchall() or []
    history = [
        {
            'id': item.get('id'),
            'actor_user_id': item.get('actor_user_id'),
            'actor_email': item.get('actor_email'),
            'action': item.get('action'),
            'changes': item.get('changes') or {},
            'created_at': _serialize_dt(item.get('created_at')),
        }
        for item in history_rows
    ]

    latest_onboarding = onboardings[0] if onboardings else None

    return {
        'contact': contact,
        'profile': profile,
        'onboardings': onboardings,
        'latest_onboarding': latest_onboarding,
        'history': history,
    }


@contacts_bp.route('/vendors/performance', methods=['GET'])
@token_required
def get_vendor_performance(current_user_id, current_email):
    conn = None
    cursor = None
    try:
        days = request.args.get('days', default=90, type=int) or 90
        days = max(1, min(days, 3650))

        project_id = request.args.get('project_id', type=int)
        cutoff_at = datetime.utcnow() - timedelta(days=days)

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        filter_sql = ''
        filter_params = [cutoff_at]
        if project_id:
            filter_sql += ' AND r.project_id = %s'
            filter_params.append(project_id)

        base_cte = f'''
            WITH vendor_invites AS (
                SELECT
                    rv.id AS rfp_vendor_id,
                    rv.rfp_id,
                    r.project_id,
                    rv.vendor_company_id,
                    rv.contact_id,
                    c.company_name,
                    COALESCE(NULLIF(ct.department, ''), NULLIF(ct.job_title, ''), INITCAP(COALESCE(c.company_type, 'vendor'))) AS trade_name,
                    rv.status,
                    rv.sent_at,
                    rv.responded_at,
                    COALESCE(rv.responded_at, vq.submitted_at, qi.last_received_at) AS last_response_at,
                    CASE
                        WHEN COALESCE(rv.status, '') = 'responded'
                          OR rv.responded_at IS NOT NULL
                          OR vq.submitted_at IS NOT NULL
                          OR qi.last_received_at IS NOT NULL
                        THEN 1 ELSE 0
                    END AS responded_flag,
                    CASE
                        WHEN rv.sent_at IS NOT NULL
                         AND COALESCE(rv.responded_at, vq.submitted_at, qi.last_received_at) IS NOT NULL
                         AND COALESCE(rv.responded_at, vq.submitted_at, qi.last_received_at) >= rv.sent_at
                        THEN EXTRACT(EPOCH FROM (COALESCE(rv.responded_at, vq.submitted_at, qi.last_received_at) - rv.sent_at)) / 86400.0
                        ELSE NULL
                    END AS response_time_days,
                    COALESCE(vq.total_price, qi.total_quote_value) AS quote_total
                FROM rfp_vendors rv
                JOIN rfps r ON r.id = rv.rfp_id
                JOIN companies c ON c.id = rv.vendor_company_id
                LEFT JOIN contacts ct ON ct.id = rv.contact_id
                LEFT JOIN LATERAL (
                    SELECT vq.total_price, vq.submitted_at
                    FROM vendor_quotes vq
                    WHERE vq.rfp_vendor_id = rv.id
                    ORDER BY vq.submitted_at DESC NULLS LAST, vq.id DESC
                    LIMIT 1
                ) vq ON TRUE
                LEFT JOIN LATERAL (
                    SELECT
                        SUM(CASE WHEN COALESCE(rqi.is_no_bid, FALSE) THEN 0 ELSE COALESCE(rqi.total_price, 0) END) AS total_quote_value,
                        MAX(rqi.received_at) AS last_received_at
                    FROM rfp_vendor_quote_items rqi
                    JOIN contacts qct ON qct.id = rqi.contact_id
                    WHERE rqi.rfp_id = rv.rfp_id
                      AND qct.company_id = rv.vendor_company_id
                ) qi ON TRUE
                WHERE rv.sent_at IS NOT NULL
                  AND rv.sent_at >= %s
                  {filter_sql}
            ),
            vendor_ranked AS (
                SELECT
                    vi.*,
                    CASE
                        WHEN vi.responded_flag = 1 AND vi.quote_total IS NOT NULL AND vi.quote_total > 0
                        THEN DENSE_RANK() OVER (PARTITION BY vi.rfp_id ORDER BY vi.quote_total ASC)
                        ELSE NULL
                    END AS price_rank
                FROM vendor_invites vi
            )
        '''

        cursor.execute(
            base_cte
            + '''
            SELECT
                COUNT(*) AS total_rfps_sent,
                COALESCE(SUM(responded_flag), 0) AS total_responses,
                ROUND(COALESCE(SUM(responded_flag), 0)::numeric * 100.0 / NULLIF(COUNT(*), 0), 1) AS avg_response_rate,
                ROUND(AVG(response_time_days)::numeric, 1) AS avg_response_time_days
            FROM vendor_ranked
            ''',
            tuple(filter_params),
        )
        overall_row = cursor.fetchone() or {}

        cursor.execute(
            base_cte
            + '''
            SELECT
                MAX(contact_id) FILTER (WHERE contact_id IS NOT NULL) AS contact_id,
                vendor_company_id,
                company_name,
                COALESCE(NULLIF(MAX(trade_name), ''), 'General') AS trade_name,
                COUNT(*) AS total_rfps,
                COALESCE(SUM(responded_flag), 0) AS responses,
                ROUND(COALESCE(SUM(responded_flag), 0)::numeric * 100.0 / NULLIF(COUNT(*), 0), 1) AS response_rate,
                ROUND(AVG(response_time_days)::numeric, 1) AS avg_response_time_days,
                COALESCE(SUM(CASE WHEN price_rank = 1 THEN 1 ELSE 0 END), 0) AS total_wins,
                ROUND(COALESCE(SUM(CASE WHEN price_rank = 1 THEN 1 ELSE 0 END), 0)::numeric * 100.0 / NULLIF(COALESCE(SUM(responded_flag), 0), 0), 1) AS win_rate,
                MAX(last_response_at) AS last_response_at
            FROM vendor_ranked
            GROUP BY vendor_company_id, company_name
            ORDER BY response_rate DESC NULLS LAST, responses DESC, company_name ASC
            ''',
            tuple(filter_params),
        )
        vendor_rows = cursor.fetchall() or []

        cursor.execute(
            base_cte
            + '''
            SELECT
                COALESCE(NULLIF(trade_name, ''), 'General') AS trade_name,
                COUNT(DISTINCT vendor_company_id) AS vendor_count,
                COUNT(*) AS total_rfps,
                COALESCE(SUM(responded_flag), 0) AS responses,
                ROUND(COALESCE(SUM(responded_flag), 0)::numeric * 100.0 / NULLIF(COUNT(*), 0), 1) AS response_rate,
                ROUND(AVG(response_time_days)::numeric, 1) AS avg_response_time_days,
                COALESCE(SUM(CASE WHEN price_rank = 1 THEN 1 ELSE 0 END), 0) AS total_wins,
                ROUND(COALESCE(SUM(CASE WHEN price_rank = 1 THEN 1 ELSE 0 END), 0)::numeric * 100.0 / NULLIF(COALESCE(SUM(responded_flag), 0), 0), 1) AS win_rate
            FROM vendor_ranked
            GROUP BY COALESCE(NULLIF(trade_name, ''), 'General')
            ORDER BY response_rate DESC NULLS LAST, responses DESC, trade_name ASC
            ''',
            tuple(filter_params),
        )
        trade_rows = cursor.fetchall() or []

        overall = {
            'total_rfps_sent': int(overall_row.get('total_rfps_sent') or 0),
            'total_responses': int(overall_row.get('total_responses') or 0),
            'avg_response_rate': float(overall_row.get('avg_response_rate') or 0),
            'avg_response_time_days': float(overall_row.get('avg_response_time_days') or 0),
        }

        vendors = [
            {
                'contact_id': int(row.get('contact_id')) if row.get('contact_id') is not None else None,
                'vendor_company_id': int(row.get('vendor_company_id')) if row.get('vendor_company_id') is not None else None,
                'company_name': row.get('company_name') or 'Vendor',
                'trade_name': row.get('trade_name') or 'General',
                'total_rfps': int(row.get('total_rfps') or 0),
                'responses': int(row.get('responses') or 0),
                'response_rate': float(row.get('response_rate') or 0),
                'avg_response_time_days': float(row.get('avg_response_time_days') or 0),
                'win_rate': float(row.get('win_rate') or 0),
                'total_wins': int(row.get('total_wins') or 0),
                'last_response_at': row.get('last_response_at').isoformat() if row.get('last_response_at') else None,
            }
            for row in vendor_rows
        ]

        by_trade = [
            {
                'trade_name': row.get('trade_name') or 'General',
                'vendor_count': int(row.get('vendor_count') or 0),
                'total_rfps': int(row.get('total_rfps') or 0),
                'responses': int(row.get('responses') or 0),
                'response_rate': float(row.get('response_rate') or 0),
                'avg_response_time_days': float(row.get('avg_response_time_days') or 0),
                'total_wins': int(row.get('total_wins') or 0),
                'win_rate': float(row.get('win_rate') or 0),
            }
            for row in trade_rows
        ]

        return jsonify(
            {
                'success': True,
                'data': {
                    'overall': overall,
                    'vendors': vendors,
                    'by_trade': by_trade,
                    'filters': {
                        'days': days,
                        'project_id': project_id,
                        'cutoff_at': cutoff_at.isoformat(),
                    },
                },
            }
        ), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error loading vendor performance dashboard', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@contacts_bp.route('/hr/employees', methods=['GET'])
@token_required
def list_hr_employees(current_user_id, current_email):
    conn = None
    cursor = None
    try:
        q = (request.args.get('q') or '').strip()
        status_filter = (request.args.get('status') or '').strip().lower()
        department_filter = (request.args.get('department') or '').strip().lower()
        hire_from = _parse_iso_date(request.args.get('hire_date_from'))
        hire_to = _parse_iso_date(request.args.get('hire_date_to'))
        include_inactive = request.args.get('include_inactive', 'false').lower() == 'true'

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        query = '''
            SELECT
                c.id,
                c.first_name,
                c.last_name,
                c.job_title,
                c.department,
                c.email,
                c.phone,
                c.mobile,
                c.employee_id,
                c.is_active,
                c.updated_at,
                ep.employment_details,
                ep.payroll_info,
                ob.id AS onboarding_id,
                ob.status AS onboarding_status,
                ob.hire_date AS onboarding_hire_date
            FROM contacts c
            LEFT JOIN employee_profiles ep ON ep.contact_id = c.id
            LEFT JOIN LATERAL (
                SELECT eo.id, eo.status, eo.hire_date, eo.updated_at
                FROM employee_onboardings eo
                WHERE eo.contact_id = c.id
                ORDER BY eo.updated_at DESC NULLS LAST, eo.id DESC
                LIMIT 1
            ) ob ON TRUE
            WHERE c.is_employee = TRUE
        '''
        params = []
        if not include_inactive:
            query += ' AND c.is_active = TRUE'
        if q:
            like = f'%{q}%'
            query += ' AND (c.first_name ILIKE %s OR c.last_name ILIKE %s OR c.email ILIKE %s OR c.job_title ILIKE %s OR c.department ILIKE %s OR c.employee_id ILIKE %s)'
            params.extend([like, like, like, like, like, like])
        query += ' ORDER BY c.last_name NULLS LAST, c.first_name NULLS LAST, c.id DESC'

        cursor.execute(query, tuple(params))
        rows = cursor.fetchall() or []

        data = []
        for row in rows:
            item = _serialize_hr_employee_row(row)

            if status_filter and (item.get('status') or '').strip().lower() != status_filter:
                continue
            if department_filter and (item.get('department') or '').strip().lower() != department_filter:
                continue

            hire_date_value = _parse_iso_date(item.get('hire_date'))
            if hire_from and (not hire_date_value or hire_date_value < hire_from):
                continue
            if hire_to and (not hire_date_value or hire_date_value > hire_to):
                continue

            data.append(item)

        return jsonify({'success': True, 'data': data}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching HR employees', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@contacts_bp.route('/hr/employees/<int:contact_id>', methods=['GET'])
@token_required
def get_hr_employee(current_user_id, current_email, contact_id):
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        detail = _fetch_hr_employee_detail(cursor, contact_id)
        if not detail:
            return jsonify({'success': False, 'message': 'Employee not found'}), 404
        return jsonify({'success': True, 'data': detail}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching employee detail', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@contacts_bp.route('/hr/employees', methods=['POST'])
@token_required
def create_hr_employee(current_user_id, current_email):
    conn = None
    cursor = None
    try:
        payload = request.get_json() or {}
        contact_payload = payload.get('contact') or payload
        profile_payload = payload.get('profile') or {}

        first_name = (contact_payload.get('first_name') or '').strip()
        last_name = (contact_payload.get('last_name') or '').strip()
        email = (contact_payload.get('email') or '').strip()
        if not any([first_name, last_name, email]):
            return jsonify({'success': False, 'message': 'At least one identifying field is required'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        cursor.execute(
            '''
            INSERT INTO contacts (
                company_id, contact_type, first_name, last_name, job_title,
                email, phone, mobile, is_employee, employee_id, department,
                notes, is_active, created_at, updated_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, TRUE, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            RETURNING id
            ''',
            (
                contact_payload.get('company_id'),
                contact_payload.get('contact_type', 'employee'),
                contact_payload.get('first_name'),
                contact_payload.get('last_name'),
                contact_payload.get('job_title'),
                contact_payload.get('email'),
                contact_payload.get('phone'),
                contact_payload.get('mobile'),
                contact_payload.get('employee_id'),
                contact_payload.get('department'),
                contact_payload.get('notes'),
                contact_payload.get('is_active', True),
            ),
        )
        contact_id = int(cursor.fetchone().get('id'))

        cursor.execute(
            '''
            INSERT INTO employee_profiles (
                contact_id, personal_info, employment_details, payroll_info, tax_withholding,
                notes, attachments, updated_by, created_at, updated_at
            )
            VALUES (%s, %s::jsonb, %s::jsonb, %s::jsonb, %s::jsonb, %s, %s::jsonb, %s, NOW(), NOW())
            ON CONFLICT (contact_id)
            DO UPDATE SET
                personal_info = EXCLUDED.personal_info,
                employment_details = EXCLUDED.employment_details,
                payroll_info = EXCLUDED.payroll_info,
                tax_withholding = EXCLUDED.tax_withholding,
                notes = EXCLUDED.notes,
                attachments = EXCLUDED.attachments,
                updated_by = EXCLUDED.updated_by,
                updated_at = NOW()
            ''',
            (
                contact_id,
                json.dumps(_safe_json_dict(profile_payload.get('personal_info'))),
                json.dumps(_safe_json_dict(profile_payload.get('employment_details'))),
                json.dumps(_safe_json_dict(profile_payload.get('payroll_info'))),
                json.dumps(_safe_json_dict(profile_payload.get('tax_withholding'))),
                profile_payload.get('notes') or '',
                json.dumps(_safe_json_list(profile_payload.get('attachments'))),
                current_user_id,
            ),
        )

        cursor.execute(
            '''
            INSERT INTO employee_history (contact_id, actor_user_id, actor_email, action, changes)
            VALUES (%s, %s, %s, %s, %s::jsonb)
            ''',
            (
                contact_id,
                current_user_id,
                current_email,
                'employee_created',
                json.dumps({'contact_fields': list(contact_payload.keys()), 'profile_sections': list(profile_payload.keys())}),
            ),
        )

        conn.commit()
        detail = _fetch_hr_employee_detail(cursor, contact_id)
        return jsonify({'success': True, 'message': 'Employee created', 'data': detail}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error creating employee', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@contacts_bp.route('/hr/employees/quick-add', methods=['POST'])
@token_required
def quick_add_hr_employee(current_user_id, current_email):
    conn = None
    cursor = None
    try:
        payload = request.get_json() or {}

        first_name = (payload.get('first_name') or '').strip()
        last_name = (payload.get('last_name') or '').strip()
        email = (payload.get('email') or '').strip()
        phone = (payload.get('phone') or '').strip()
        employee_id = (payload.get('employee_id') or '').strip()
        position_title = (payload.get('position_title') or payload.get('job_title') or '').strip()
        department = (payload.get('department') or '').strip()
        employment_status = (payload.get('status') or 'Active').strip() or 'Active'
        hire_date_raw = payload.get('hire_date')
        hire_date = _parse_iso_date(hire_date_raw)
        start_onboarding = payload.get('start_onboarding', True)
        project_id = payload.get('project_id')

        if isinstance(start_onboarding, str):
            start_onboarding = start_onboarding.strip().lower() not in {'false', '0', 'no'}
        else:
            start_onboarding = bool(start_onboarding)

        if not any([first_name, last_name, email]):
            return jsonify({'success': False, 'message': 'At least one identifying field is required'}), 400

        if hire_date_raw not in (None, '') and hire_date is None:
            return jsonify({'success': False, 'message': 'Invalid hire_date. Use YYYY-MM-DD format.'}), 400

        if project_id in ('', None):
            project_id = None
        else:
            try:
                project_id = int(project_id)
            except (TypeError, ValueError):
                return jsonify({'success': False, 'message': 'project_id must be a number or null'}), 400

        from onboarding.routes import (
            _ensure_default_documents,
            _ensure_onboarding_tables,
            _ensure_project_exists,
            _fetch_onboarding_detail,
            _log_audit,
        )

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)

        if not _ensure_project_exists(cursor, project_id):
            return jsonify({'success': False, 'message': 'Project not found'}), 404

        cursor.execute(
            '''
            INSERT INTO contacts (
                company_id, contact_type, first_name, last_name, job_title,
                email, phone, mobile, is_employee, employee_id, department,
                notes, is_active, created_at, updated_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, TRUE, %s, %s, %s, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            RETURNING id
            ''',
            (
                payload.get('company_id'),
                'employee',
                first_name or None,
                last_name or None,
                position_title or None,
                email or None,
                phone or None,
                payload.get('mobile') or None,
                employee_id or None,
                department or None,
                payload.get('notes') or None,
            ),
        )
        contact_id = int(cursor.fetchone().get('id'))

        employment_details = {
            'employment_status': employment_status,
            'position_title': position_title or None,
            'department': department or None,
            'hire_date': hire_date.isoformat() if hire_date else None,
            'start_date': hire_date.isoformat() if hire_date else None,
            'work_location': payload.get('work_location') or None,
            'project_id': project_id,
        }
        payroll_info = {
            'pay_type': payload.get('pay_type') or None,
            'base_pay_rate': payload.get('pay_rate'),
        }

        cursor.execute(
            '''
            INSERT INTO employee_profiles (
                contact_id, personal_info, employment_details, payroll_info, tax_withholding,
                notes, attachments, updated_by, created_at, updated_at
            )
            VALUES (%s, %s::jsonb, %s::jsonb, %s::jsonb, %s::jsonb, %s, %s::jsonb, %s, NOW(), NOW())
            ON CONFLICT (contact_id)
            DO UPDATE SET
                personal_info = EXCLUDED.personal_info,
                employment_details = EXCLUDED.employment_details,
                payroll_info = EXCLUDED.payroll_info,
                tax_withholding = EXCLUDED.tax_withholding,
                notes = EXCLUDED.notes,
                attachments = EXCLUDED.attachments,
                updated_by = EXCLUDED.updated_by,
                updated_at = NOW()
            ''',
            (
                contact_id,
                json.dumps({}),
                json.dumps(employment_details),
                json.dumps(payroll_info),
                json.dumps({}),
                payload.get('profile_notes') or '',
                json.dumps([]),
                current_user_id,
            ),
        )

        cursor.execute(
            '''
            INSERT INTO employee_history (contact_id, actor_user_id, actor_email, action, changes)
            VALUES (%s, %s, %s, %s, %s::jsonb)
            ''',
            (
                contact_id,
                current_user_id,
                current_email,
                'employee_quick_added',
                json.dumps({
                    'position_title': position_title,
                    'department': department,
                    'employment_status': employment_status,
                    'hire_date': hire_date.isoformat() if hire_date else None,
                    'project_id': project_id,
                    'start_onboarding': start_onboarding,
                }),
            ),
        )

        onboarding_id = None
        onboarding_detail = None
        onboarding_token = None
        onboarding_url = None
        onboarding_expires_at = None

        if start_onboarding:
            onboarding_status = 'in_progress'
            cursor.execute(
                '''
                INSERT INTO employee_onboardings (
                    contact_id, project_id, status, hire_date, start_date, position_title,
                    department, supervisor_contact_id, notes, created_by
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id
                ''',
                (
                    contact_id,
                    project_id,
                    onboarding_status,
                    hire_date,
                    hire_date,
                    position_title or None,
                    department or None,
                    None,
                    'Quick add onboarding initiated from HR workspace',
                    current_user_id,
                ),
            )
            onboarding_id = int(cursor.fetchone().get('id'))
            _ensure_default_documents(cursor, onboarding_id)

            onboarding_token = str(uuid.uuid4())
            onboarding_expires_at = datetime.utcnow() + timedelta(days=30)
            cursor.execute(
                '''
                UPDATE employee_onboardings
                SET onboarding_token = %s::uuid,
                    token_expires_at = %s,
                    token_used = FALSE,
                    updated_at = NOW()
                WHERE id = %s
                ''',
                (onboarding_token, onboarding_expires_at, onboarding_id),
            )

            _log_audit(
                cursor,
                onboarding_id,
                current_user_id,
                current_email,
                'onboarding_created',
                'employee_onboarding',
                onboarding_id,
                {'status': onboarding_status, 'source': 'quick_add'},
            )
            _log_audit(
                cursor,
                onboarding_id,
                current_user_id,
                current_email,
                'token_generated',
                'employee_onboarding',
                onboarding_id,
                {'expires_at': onboarding_expires_at.isoformat(), 'days_valid': 30, 'source': 'quick_add'},
            )
            cursor.execute(
                '''
                INSERT INTO employee_history (contact_id, actor_user_id, actor_email, action, changes)
                VALUES (%s, %s, %s, %s, %s::jsonb)
                ''',
                (
                    contact_id,
                    current_user_id,
                    current_email,
                    'onboarding_started',
                    json.dumps({'onboarding_id': onboarding_id, 'project_id': project_id, 'expires_at': onboarding_expires_at.isoformat()}),
                ),
            )
            onboarding_detail = _fetch_onboarding_detail(cursor, onboarding_id)
            onboarding_url = f"{request.host_url.rstrip('/')}/onboard/{onboarding_token}"

        conn.commit()

        employee_detail = _fetch_hr_employee_detail(cursor, contact_id)
        employee_name = ' '.join(part for part in [first_name, last_name] if part).strip() or email or f'Employee #{contact_id}'

        log_activity_event(
            'employee_created',
            user_id=current_user_id,
            entity_type='employee',
            entity_id=contact_id,
            description=f'New employee added: {employee_name}',
            metadata={
                'name': employee_name,
                'email': email,
                'department': department,
                'position_title': position_title,
                'employment_status': employment_status,
                'quick_add': True,
                'project_id': project_id,
            },
            triggered_by=current_email,
        )

        if onboarding_id:
            log_activity_event(
                'onboarding_started',
                user_id=current_user_id,
                entity_type='employee',
                entity_id=contact_id,
                description=f'Onboarding started for {employee_name}',
                metadata={
                    'name': employee_name,
                    'onboarding_id': onboarding_id,
                    'onboarding_url': onboarding_url,
                    'expires_at': onboarding_expires_at.isoformat() if onboarding_expires_at else None,
                    'project_id': project_id,
                },
                triggered_by=current_email,
            )

        message = 'Employee added and onboarding started' if onboarding_id else 'Employee added'
        return jsonify(
            {
                'success': True,
                'message': message,
                'data': {
                    'contact_id': contact_id,
                    'employee': employee_detail,
                    'onboarding_id': onboarding_id,
                    'onboarding': onboarding_detail,
                    'onboarding_token': onboarding_token,
                    'onboarding_url': onboarding_url,
                    'onboarding_expires_at': onboarding_expires_at.isoformat() if onboarding_expires_at else None,
                },
            }
        ), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error quick-adding employee', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@contacts_bp.route('/hr/employees/<int:contact_id>', methods=['PUT'])
@token_required
def update_hr_employee(current_user_id, current_email, contact_id):
    conn = None
    cursor = None
    try:
        payload = request.get_json() or {}
        contact_payload = payload.get('contact') or {}
        profile_payload = payload.get('profile') or {}

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        cursor.execute('SELECT id FROM contacts WHERE id = %s', (contact_id,))
        if not cursor.fetchone():
            return jsonify({'success': False, 'message': 'Employee not found'}), 404

        cursor.execute(
            '''
            UPDATE contacts
            SET company_id = COALESCE(%s, company_id),
                contact_type = COALESCE(%s, contact_type),
                first_name = COALESCE(%s, first_name),
                last_name = COALESCE(%s, last_name),
                job_title = COALESCE(%s, job_title),
                email = COALESCE(%s, email),
                phone = COALESCE(%s, phone),
                mobile = COALESCE(%s, mobile),
                is_employee = TRUE,
                employee_id = COALESCE(%s, employee_id),
                department = COALESCE(%s, department),
                notes = COALESCE(%s, notes),
                is_active = COALESCE(%s, is_active),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            ''',
            (
                contact_payload.get('company_id'),
                contact_payload.get('contact_type'),
                contact_payload.get('first_name'),
                contact_payload.get('last_name'),
                contact_payload.get('job_title'),
                contact_payload.get('email'),
                contact_payload.get('phone'),
                contact_payload.get('mobile'),
                contact_payload.get('employee_id'),
                contact_payload.get('department'),
                contact_payload.get('notes'),
                contact_payload.get('is_active'),
                contact_id,
            ),
        )

        if profile_payload:
            cursor.execute(
                '''
                INSERT INTO employee_profiles (
                    contact_id, personal_info, employment_details, payroll_info, tax_withholding,
                    notes, attachments, updated_by, created_at, updated_at
                )
                VALUES (%s, %s::jsonb, %s::jsonb, %s::jsonb, %s::jsonb, %s, %s::jsonb, %s, NOW(), NOW())
                ON CONFLICT (contact_id)
                DO UPDATE SET
                    personal_info = COALESCE(EXCLUDED.personal_info, employee_profiles.personal_info),
                    employment_details = COALESCE(EXCLUDED.employment_details, employee_profiles.employment_details),
                    payroll_info = COALESCE(EXCLUDED.payroll_info, employee_profiles.payroll_info),
                    tax_withholding = COALESCE(EXCLUDED.tax_withholding, employee_profiles.tax_withholding),
                    notes = COALESCE(EXCLUDED.notes, employee_profiles.notes),
                    attachments = COALESCE(EXCLUDED.attachments, employee_profiles.attachments),
                    updated_by = EXCLUDED.updated_by,
                    updated_at = NOW()
                ''',
                (
                    contact_id,
                    json.dumps(_safe_json_dict(profile_payload.get('personal_info'))),
                    json.dumps(_safe_json_dict(profile_payload.get('employment_details'))),
                    json.dumps(_safe_json_dict(profile_payload.get('payroll_info'))),
                    json.dumps(_safe_json_dict(profile_payload.get('tax_withholding'))),
                    profile_payload.get('notes'),
                    json.dumps(_safe_json_list(profile_payload.get('attachments'))),
                    current_user_id,
                ),
            )

        cursor.execute(
            '''
            INSERT INTO employee_history (contact_id, actor_user_id, actor_email, action, changes)
            VALUES (%s, %s, %s, %s, %s::jsonb)
            ''',
            (
                contact_id,
                current_user_id,
                current_email,
                'employee_updated',
                json.dumps({'contact_fields': list(contact_payload.keys()), 'profile_sections': list(profile_payload.keys())}),
            ),
        )

        conn.commit()
        detail = _fetch_hr_employee_detail(cursor, contact_id)
        return jsonify({'success': True, 'message': 'Employee updated', 'data': detail}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error updating employee', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@contacts_bp.route('/hr/employees/<int:contact_id>/documents', methods=['POST'])
@token_required
def upload_hr_document(current_user_id, current_email, contact_id):
    """Upload a document/attachment for an employee and persist metadata in employee_profiles.attachments."""
    conn = None
    cursor = None
    try:
        f = request.files.get('file')
        if not f or not f.filename:
            return jsonify({'success': False, 'message': 'No file provided'}), 400

        ext = Path(secure_filename(f.filename)).suffix.lower()
        if ext not in HR_ALLOWED_EXTENSIONS:
            return jsonify({'success': False, 'message': f'File type {ext} is not allowed'}), 400

        # Build storage path  storage/hr_documents/<contact_id>/<uuid><ext>
        employee_dir = HR_DOCS_ROOT / str(contact_id)
        employee_dir.mkdir(parents=True, exist_ok=True)

        unique_name = f'{uuid.uuid4().hex}{ext}'
        dest = employee_dir / unique_name
        f.save(str(dest))

        original_name = secure_filename(f.filename)
        doc_meta = {
            'name': original_name,
            'file': unique_name,
            'url': f'/api/hr/employees/{contact_id}/documents/{unique_name}',
            'mime': f.mimetype or 'application/octet-stream',
            'added_at': datetime.utcnow().isoformat(),
            'added_by': current_email,
            'label': request.form.get('label', original_name),
            'category': request.form.get('category', 'general'),
        }

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        # Ensure profile row exists
        cursor.execute(
            '''
            INSERT INTO employee_profiles (contact_id, attachments, created_at, updated_at)
            VALUES (%s, '[]'::jsonb, NOW(), NOW())
            ON CONFLICT (contact_id) DO NOTHING
            ''',
            (contact_id,),
        )

        cursor.execute(
            '''
            UPDATE employee_profiles
            SET attachments = COALESCE(attachments, '[]'::jsonb) || %s::jsonb,
                updated_at = NOW(),
                updated_by = %s
            WHERE contact_id = %s
            ''',
            (json.dumps([doc_meta]), current_user_id, contact_id),
        )

        cursor.execute(
            '''
            INSERT INTO employee_history (contact_id, actor_user_id, actor_email, action, changes)
            VALUES (%s, %s, %s, %s, %s::jsonb)
            ''',
            (contact_id, current_user_id, current_email, 'document_uploaded',
             json.dumps({'filename': original_name, 'category': doc_meta['category']})),
        )

        conn.commit()
        return jsonify({'success': True, 'message': 'Document uploaded', 'data': doc_meta}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error uploading document', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@contacts_bp.route('/hr/employees/<int:contact_id>/documents/<string:filename>', methods=['GET'])
@token_required
def serve_hr_document(current_user_id, current_email, contact_id, filename):
    """Serve a stored HR employee document."""
    try:
        safe = secure_filename(filename)
        file_path = HR_DOCS_ROOT / str(contact_id) / safe
        if not file_path.exists():
            return jsonify({'success': False, 'message': 'File not found'}), 404
        return send_file(str(file_path), as_attachment=False)
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error serving document', 'error': str(e)}), 500


@contacts_bp.route('/hr/employees/<int:contact_id>/documents/<string:filename>', methods=['DELETE'])
@token_required
def delete_hr_document(current_user_id, current_email, contact_id, filename):
    """Remove a document from employee_profiles.attachments and delete the stored file."""
    conn = None
    cursor = None
    try:
        safe = secure_filename(filename)
        file_path = HR_DOCS_ROOT / str(contact_id) / safe

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        cursor.execute('SELECT attachments FROM employee_profiles WHERE contact_id = %s', (contact_id,))
        row = cursor.fetchone()
        if not row:
            return jsonify({'success': False, 'message': 'Employee profile not found'}), 404

        attachments = row['attachments'] or []
        new_attachments = [a for a in attachments if a.get('file') != safe]

        cursor.execute(
            '''
            UPDATE employee_profiles
            SET attachments = %s::jsonb, updated_at = NOW(), updated_by = %s
            WHERE contact_id = %s
            ''',
            (json.dumps(new_attachments), current_user_id, contact_id),
        )

        cursor.execute(
            '''
            INSERT INTO employee_history (contact_id, actor_user_id, actor_email, action, changes)
            VALUES (%s, %s, %s, %s, %s::jsonb)
            ''',
            (contact_id, current_user_id, current_email, 'document_deleted',
             json.dumps({'filename': safe})),
        )

        conn.commit()

        # Delete from disk after DB commit
        if file_path.exists():
            file_path.unlink(missing_ok=True)

        return jsonify({'success': True, 'message': 'Document deleted'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error deleting document', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# Project-scoped contacts  (junction table: project_contacts)
# ---------------------------------------------------------------------------

PROJECT_CONTACT_SELECT = '''
    SELECT
        pc.id            AS link_id,
        pc.project_id,
        pc.contact_id,
        pc.project_role,
        pc.is_primary,
        pc.notes         AS link_notes,
        pc.created_at    AS linked_at,
        c.company_id,
        c.contact_type,
        c.first_name,
        c.last_name,
        c.job_title,
        c.email,
        c.phone,
        c.mobile,
        c.is_employee,
        c.notes          AS contact_notes,
        co.company_name,
        co.company_type
    FROM project_contacts pc
    JOIN contacts c  ON c.id  = pc.contact_id
    LEFT JOIN companies co ON co.id = c.company_id
'''


def _serialize_project_contact(row):
    full_name = ' '.join([part for part in [row[9], row[10]] if part]).strip()
    return {
        'link_id':      row[0],
        'project_id':   row[1],
        'contact_id':   row[2],
        'project_role': row[3],
        'is_primary':   bool(row[4]),
        'link_notes':   row[5],
        'linked_at':    row[6].isoformat() if row[6] else None,
        'company_id':   row[7],
        'contact_type': row[8],
        'first_name':   row[9],
        'last_name':    row[10],
        'name':         full_name or '—',
        'job_title':    row[11],
        'email':        row[12],
        'phone':        row[13],
        'mobile':       row[14],
        'is_employee':  bool(row[15]),
        'contact_notes': row[16],
        'company_name': row[17],
        'company_type': row[18],
    }


def ensure_project_contacts_table():
    """Create the project_contacts junction table if it doesn't exist."""
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS project_contacts (
                    id           SERIAL PRIMARY KEY,
                    project_id   INTEGER NOT NULL,
                    contact_id   INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
                    project_role VARCHAR(100),
                    is_primary   BOOLEAN DEFAULT FALSE,
                    notes        TEXT,
                    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(project_id, contact_id)
                )
                '''
            )
            cur.execute(
                'CREATE INDEX IF NOT EXISTS idx_project_contacts_project_id ON project_contacts(project_id)'
            )
            cur.execute(
                'CREATE INDEX IF NOT EXISTS idx_project_contacts_contact_id ON project_contacts(contact_id)'
            )
        conn.commit()
        print('project_contacts junction table ensured')
    except Exception as e:
        print(f'Error ensuring project_contacts table: {e}')
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/contacts/projects/<int:project_id>/contacts', methods=['GET'])
@token_required
def list_project_contacts(current_user_id, current_email, project_id):
    """Return only the contacts linked to this project."""
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                PROJECT_CONTACT_SELECT + ' WHERE pc.project_id = %s AND c.is_active = TRUE ORDER BY pc.is_primary DESC, co.company_name NULLS LAST, c.last_name NULLS LAST, c.first_name NULLS LAST',
                (project_id,),
            )
            rows = [_serialize_project_contact(row) for row in cur.fetchall()]
        return jsonify({'success': True, 'data': rows}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching project contacts', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/contacts/projects/<int:project_id>/contacts', methods=['POST'])
@token_required
def add_contact_to_project(current_user_id, current_email, project_id):
    """Link an existing contact OR create a new one and link it to this project.

    To link existing:  { "contact_id": 42, "project_role": "Architect", "is_primary": false }
    To create + link:  { "first_name": "Jane", "last_name": "Doe", "email": "...", "project_role": "Owner", ... }
    """
    conn = None
    try:
        payload = request.get_json() or {}
        project_role = (payload.get('project_role') or '').strip() or None
        is_primary = bool(payload.get('is_primary', False))
        link_notes = (payload.get('link_notes') or payload.get('notes') or '').strip() or None

        contact_id = payload.get('contact_id')

        conn = get_db_connection()
        with conn.cursor() as cur:
            if contact_id:
                # Link existing contact
                cur.execute('SELECT id FROM contacts WHERE id = %s', (int(contact_id),))
                if not cur.fetchone():
                    return jsonify({'success': False, 'message': 'Contact not found'}), 404
            else:
                # Create a new contact first
                first_name = (payload.get('first_name') or '').strip()
                last_name  = (payload.get('last_name')  or '').strip()
                email      = (payload.get('email')      or '').strip()

                if not any([first_name, last_name, email]):
                    return jsonify({'success': False, 'message': 'Provide contact_id to link, or at least a name/email to create'}), 400

                cur.execute(
                    '''
                    INSERT INTO contacts (
                        company_id, contact_type, first_name, last_name, job_title,
                        email, phone, mobile, is_employee, employee_id, department,
                        notes, is_active, created_at, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                    RETURNING id
                    ''',
                    (
                        payload.get('company_id'),
                        payload.get('contact_type', 'person'),
                        first_name or None,
                        last_name or None,
                        payload.get('job_title'),
                        email or None,
                        payload.get('phone'),
                        payload.get('mobile'),
                        payload.get('is_employee', False),
                        payload.get('employee_id'),
                        payload.get('department'),
                        payload.get('contact_notes') or payload.get('notes'),
                    ),
                )
                contact_id = cur.fetchone()[0]

            # Upsert the junction row
            cur.execute(
                '''
                INSERT INTO project_contacts (project_id, contact_id, project_role, is_primary, notes, created_at, updated_at)
                VALUES (%s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                ON CONFLICT (project_id, contact_id)
                DO UPDATE SET
                    project_role = COALESCE(EXCLUDED.project_role, project_contacts.project_role),
                    is_primary   = EXCLUDED.is_primary,
                    notes        = COALESCE(EXCLUDED.notes, project_contacts.notes),
                    updated_at   = CURRENT_TIMESTAMP
                RETURNING id
                ''',
                (project_id, contact_id, project_role, is_primary, link_notes),
            )
            link_id = cur.fetchone()[0]

            # Return the full record
            cur.execute(
                PROJECT_CONTACT_SELECT + ' WHERE pc.id = %s',
                (link_id,),
            )
            row = cur.fetchone()
            conn.commit()
            return jsonify({'success': True, 'data': _serialize_project_contact(row), 'message': 'Contact linked to project'}), 201

    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error linking contact to project', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/contacts/projects/<int:project_id>/contacts/<int:contact_id>', methods=['PUT'])
@token_required
def update_project_contact(current_user_id, current_email, project_id, contact_id):
    """Update the role/notes for a contact's link to a project."""
    conn = None
    try:
        payload = request.get_json() or {}
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE project_contacts
                SET project_role = COALESCE(%s, project_role),
                    is_primary   = COALESCE(%s, is_primary),
                    notes        = COALESCE(%s, notes),
                    updated_at   = CURRENT_TIMESTAMP
                WHERE project_id = %s AND contact_id = %s
                RETURNING id
                ''',
                (
                    payload.get('project_role'),
                    payload.get('is_primary'),
                    payload.get('link_notes') or payload.get('notes'),
                    project_id,
                    contact_id,
                ),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Project contact link not found'}), 404

            link_id = row[0]
            cur.execute(PROJECT_CONTACT_SELECT + ' WHERE pc.id = %s', (link_id,))
            updated_row = cur.fetchone()
            conn.commit()
            return jsonify({'success': True, 'data': _serialize_project_contact(updated_row), 'message': 'Project contact updated'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error updating project contact', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/contacts/projects/<int:project_id>/contacts/<int:contact_id>', methods=['DELETE'])
@token_required
def remove_contact_from_project(current_user_id, current_email, project_id, contact_id):
    """Remove (unlink) a contact from a project without deleting the contact record."""
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                'DELETE FROM project_contacts WHERE project_id = %s AND contact_id = %s RETURNING id',
                (project_id, contact_id),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Project contact link not found'}), 404
            conn.commit()
            return jsonify({'success': True, 'message': 'Contact removed from project'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error removing contact from project', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@contacts_bp.route('/contacts/search', methods=['GET'])
@token_required
def search_contacts(current_user_id, current_email):
    """Search contacts by name or email (for the 'link existing' picker)."""
    conn = None
    try:
        q = (request.args.get('q') or '').strip()
        exclude_project = request.args.get('exclude_project', type=int)

        query = CONTACT_SELECT + '\nWHERE c.is_active = TRUE'
        params: list = []

        if q:
            query += ' AND (c.first_name ILIKE %s OR c.last_name ILIKE %s OR c.email ILIKE %s OR co.company_name ILIKE %s)'
            like = f'%{q}%'
            params.extend([like, like, like, like])

        if exclude_project:
            query += '''
              AND c.id NOT IN (
                SELECT contact_id FROM project_contacts WHERE project_id = %s
              )
            '''
            params.append(exclude_project)

        query += ' ORDER BY c.last_name NULLS LAST, c.first_name NULLS LAST LIMIT 50'

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(query, tuple(params))
            rows = [_serialize_contact(row) for row in cur.fetchall()]

        return jsonify({'success': True, 'data': rows}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error searching contacts', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()
