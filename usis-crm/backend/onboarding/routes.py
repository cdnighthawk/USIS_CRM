import json
from datetime import date, datetime
from pathlib import Path
from typing import Any, Dict, Iterable, Optional
from uuid import uuid4

import secrets
from datetime import timedelta
from flask import jsonify, request, send_file
from psycopg2.extras import RealDictCursor
from werkzeug.utils import secure_filename

from core.auth.routes import token_required
from onboarding import onboarding_bp
from utils.db import get_db_connection


UPLOAD_ROOT = Path(__file__).resolve().parent.parent / 'uploads' / 'onboarding'

ONBOARDING_STATUS_VALUES = {'draft', 'in_progress', 'pending_review', 'completed', 'rejected'}
DOCUMENT_STATUS_VALUES = {'pending', 'completed', 'verified'}
QUESTION_TYPE_VALUES = {'text', 'yes_no', 'multiple_choice', 'date', 'number'}
DOCUMENT_TYPE_VALUES = {
    'i9',
    'w4',
    'ca_de4',
    'direct_deposit',
    'emergency_contact',
    'handbook_ack',
    'nda',
    'benefits_enrollment',
    'custom_questionnaire',
    'offer_letter',
    'other',
}
DEFAULT_DOCUMENT_TYPES = (
    'i9',
    'w4',
    'ca_de4',
    'direct_deposit',
    'emergency_contact',
    'handbook_ack',
    'offer_letter',
)

FORM_TYPE_VALUES = {'i9', 'w4', 'ca_de4'}

# CRM source key -> Fillable PDF field name
FORM_FIELD_MAPS = {
    'i9': {
        'last_name': 'i9_last_name',
        'first_name': 'i9_first_name',
        'middle_initial': 'i9_middle_initial',
        'other_last_names': 'i9_other_last_names',
        'address_street': 'i9_address_street',
        'address_apt': 'i9_address_apt',
        'address_city': 'i9_address_city',
        'address_state': 'i9_address_state',
        'address_zip': 'i9_address_zip',
        'date_of_birth': 'i9_dob',
        'ssn': 'i9_ssn',
        'email': 'i9_email',
        'phone': 'i9_phone',
        'citizenship_status': 'i9_citizenship_status',
        'signature_date': 'i9_signature_date',
    },
    'w4': {
        'first_name': 'w4_first_name',
        'last_name': 'w4_last_name',
        'address_street': 'w4_address_street',
        'address_city': 'w4_address_city',
        'address_state': 'w4_address_state',
        'address_zip': 'w4_address_zip',
        'ssn': 'w4_ssn',
        'filing_status': 'w4_filing_status',
        'multiple_jobs_amount': 'w4_multiple_jobs_amount',
        'dependents_amount': 'w4_dependents_amount',
        'other_income': 'w4_other_income',
        'deductions_amount': 'w4_deductions_amount',
        'additional_withholding': 'w4_additional_withholding',
        'exempt': 'w4_exempt',
        'signature_date': 'w4_signature_date',
    },
    'ca_de4': {
        'first_name': 'de4_first_name',
        'last_name': 'de4_last_name',
        'address_street': 'de4_address_street',
        'address_city': 'de4_address_city',
        'address_state': 'de4_address_state',
        'address_zip': 'de4_address_zip',
        'ssn': 'de4_ssn',
        'filing_status': 'de4_filing_status',
        'allowances': 'de4_allowances',
        'additional_withholding': 'de4_additional_withholding',
        'exempt': 'de4_exempt',
        'signature_date': 'de4_signature_date',
    },
}


def _ensure_onboarding_tables(cursor) -> None:
    cursor.execute(
        '''
        CREATE TABLE IF NOT EXISTS employee_onboardings (
            id SERIAL PRIMARY KEY,
            contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
            project_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
            status VARCHAR(30) DEFAULT 'draft' CHECK (status IN (
                'draft', 'in_progress', 'pending_review', 'completed', 'rejected'
            )),
            hire_date DATE,
            start_date DATE,
            position_title VARCHAR(255),
            department VARCHAR(100),
            supervisor_contact_id INTEGER REFERENCES contacts(id),
            i9_completed_at TIMESTAMPTZ,
            w4_completed_at TIMESTAMPTZ,
            state_tax_completed_at TIMESTAMPTZ,
            new_hire_reported_at TIMESTAMPTZ,
            notes TEXT,
            created_by INTEGER REFERENCES users(id),
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )
        '''
    )

    cursor.execute(
        '''
        CREATE TABLE IF NOT EXISTS onboarding_documents (
            id SERIAL PRIMARY KEY,
            onboarding_id INTEGER NOT NULL REFERENCES employee_onboardings(id) ON DELETE CASCADE,
            document_type VARCHAR(100) NOT NULL CHECK (document_type IN (
                'i9', 'w4', 'ca_de4', 'direct_deposit', 'emergency_contact',
                'handbook_ack', 'nda', 'benefits_enrollment', 'custom_questionnaire',
                'offer_letter', 'other'
            )),
            file_path TEXT,
            status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'verified')),
            completed_at TIMESTAMPTZ,
            verified_by INTEGER REFERENCES users(id),
            signature_data TEXT,
            metadata JSONB,
            notes TEXT,
            UNIQUE(onboarding_id, document_type)
        )
        '''
    )

    cursor.execute(
        '''
        CREATE TABLE IF NOT EXISTS onboarding_questions (
            id SERIAL PRIMARY KEY,
            question_text TEXT NOT NULL,
            question_type VARCHAR(50) DEFAULT 'text' CHECK (question_type IN ('text', 'yes_no', 'multiple_choice', 'date', 'number')),
            options JSONB,
            is_required BOOLEAN DEFAULT TRUE,
            sort_order INTEGER DEFAULT 0,
            active BOOLEAN DEFAULT TRUE
        )
        '''
    )

    cursor.execute(
        '''
        CREATE TABLE IF NOT EXISTS onboarding_answers (
            id SERIAL PRIMARY KEY,
            onboarding_id INTEGER NOT NULL REFERENCES employee_onboardings(id) ON DELETE CASCADE,
            question_id INTEGER NOT NULL REFERENCES onboarding_questions(id) ON DELETE CASCADE,
            answer_text TEXT,
            answer_value JSONB,
            answered_at TIMESTAMPTZ DEFAULT NOW()
        )
        '''
    )

    cursor.execute(
        '''
        CREATE TABLE IF NOT EXISTS onboarding_audit_logs (
            id SERIAL PRIMARY KEY,
            onboarding_id INTEGER NOT NULL REFERENCES employee_onboardings(id) ON DELETE CASCADE,
            actor_user_id INTEGER REFERENCES users(id),
            actor_email VARCHAR(255),
            action VARCHAR(80) NOT NULL,
            entity_type VARCHAR(50),
            entity_id INTEGER,
            metadata JSONB,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        '''
    )

    cursor.execute('CREATE INDEX IF NOT EXISTS idx_employee_onboardings_contact ON employee_onboardings(contact_id)')
    cursor.execute('CREATE INDEX IF NOT EXISTS idx_employee_onboardings_status ON employee_onboardings(status)')
    cursor.execute('CREATE INDEX IF NOT EXISTS idx_employee_onboardings_project ON employee_onboardings(project_id)')
    cursor.execute('CREATE INDEX IF NOT EXISTS idx_onboarding_documents_onboarding ON onboarding_documents(onboarding_id)')
    cursor.execute('CREATE INDEX IF NOT EXISTS idx_onboarding_answers_onboarding ON onboarding_answers(onboarding_id)')
    cursor.execute('CREATE INDEX IF NOT EXISTS idx_onboarding_questions_active ON onboarding_questions(active, sort_order, id)')
    cursor.execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_onboarding_answers_unique ON onboarding_answers(onboarding_id, question_id)')
    cursor.execute('CREATE INDEX IF NOT EXISTS idx_onboarding_audit_logs_onboarding ON onboarding_audit_logs(onboarding_id, created_at DESC)')

    # New-hire portal token columns (idempotent)
    token_columns = [
        ('onboarding_token',       'ALTER TABLE employee_onboardings ADD COLUMN onboarding_token       UUID UNIQUE'),
        ('token_expires_at',       'ALTER TABLE employee_onboardings ADD COLUMN token_expires_at       TIMESTAMPTZ'),
        ('token_used',             'ALTER TABLE employee_onboardings ADD COLUMN token_used             BOOLEAN DEFAULT FALSE'),
        ('completed_by_new_hire',  'ALTER TABLE employee_onboardings ADD COLUMN completed_by_new_hire  BOOLEAN DEFAULT FALSE'),
        ('new_hire_ip',            'ALTER TABLE employee_onboardings ADD COLUMN new_hire_ip            VARCHAR(100)'),
        ('new_hire_data',          "ALTER TABLE employee_onboardings ADD COLUMN new_hire_data          JSONB DEFAULT '{}'::jsonb"),
    ]
    for col_name, stmt in token_columns:
        cursor.execute(
            "SELECT 1 FROM information_schema.columns WHERE table_name='employee_onboardings' AND column_name=%s",
            (col_name,),
        )
        if not cursor.fetchone():
            cursor.execute(stmt)
    cursor.execute(
        'CREATE INDEX IF NOT EXISTS idx_employee_onboardings_token ON employee_onboardings(onboarding_token) WHERE onboarding_token IS NOT NULL'
    )


def ensure_onboarding_tables() -> None:
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            _ensure_onboarding_tables(cur)

        conn.commit()
        print('onboarding tables ensured')
    except Exception as e:
        print(f'Error ensuring onboarding tables: {e}')
    finally:
        if conn:
            conn.close()



def _normalize_text(value: Any) -> Optional[str]:
    if value is None:
        return None
    text = str(value).strip()
    return text or None



def _parse_date(value: Any):
    if value in (None, ''):
        return None
    if isinstance(value, date):
        return value
    if isinstance(value, datetime):
        return value.date()
    return str(value)[:10]



def _safe_json(value: Any) -> Optional[Dict[str, Any]]:
    if value in (None, '', {}):
        return None
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, dict) else {'value': parsed}
        except Exception:
            return {'value': value}
    return {'value': value}


def _pick(*values: Any) -> Any:
    for value in values:
        if value not in (None, '', {}):
            return value
    return None


def _to_text(value: Any) -> str:
    if value is None:
        return ''
    if isinstance(value, bool):
        return 'Yes' if value else 'No'
    return str(value)


def _extract_form_source(cursor, onboarding_id: int) -> Optional[Dict[str, Any]]:
    cursor.execute(
        '''
        SELECT eo.id, eo.contact_id, eo.start_date, eo.new_hire_data,
               c.first_name, c.last_name, c.email, c.phone, c.mobile,
               ep.personal_info, ep.tax_withholding
        FROM employee_onboardings eo
        JOIN contacts c ON c.id = eo.contact_id
        LEFT JOIN employee_profiles ep ON ep.contact_id = eo.contact_id
        WHERE eo.id = %s
        ''',
        (onboarding_id,),
    )
    return cursor.fetchone()


def _build_prefill_values(source: Dict[str, Any], form_type: str) -> Dict[str, Any]:
    personal_info = source.get('personal_info') or {}
    tax_withholding = source.get('tax_withholding') or {}
    new_hire_data = source.get('new_hire_data') or {}
    step_personal = (new_hire_data.get('personal_info') if isinstance(new_hire_data, dict) else {}) or {}
    step_tax = (new_hire_data.get('tax_withholding') if isinstance(new_hire_data, dict) else {}) or {}

    home_address = personal_info.get('home_address') if isinstance(personal_info.get('home_address'), dict) else {}
    signature_date = datetime.utcnow().date().isoformat()

    first_name = _pick(step_personal.get('first_name'), source.get('first_name'))
    last_name = _pick(step_personal.get('last_name'), source.get('last_name'))
    ssn_value = _pick(step_personal.get('ssn'), personal_info.get('ssn'), step_personal.get('ssn_last4'), personal_info.get('ssn_last4'))

    shared = {
        'first_name': first_name,
        'last_name': last_name,
        'address_street': _pick(step_personal.get('home_address_street'), home_address.get('street'), personal_info.get('home_address_street')),
        'address_apt': _pick(step_personal.get('home_address_apt'), home_address.get('apt')),
        'address_city': _pick(step_personal.get('home_address_city'), home_address.get('city'), personal_info.get('home_address_city')),
        'address_state': _pick(step_personal.get('home_address_state'), home_address.get('state'), personal_info.get('home_address_state')),
        'address_zip': _pick(step_personal.get('home_address_zip'), home_address.get('zip'), personal_info.get('home_address_zip')),
        'date_of_birth': _pick(step_personal.get('date_of_birth'), personal_info.get('date_of_birth')),
        'ssn': ssn_value,
        'email': _pick(step_personal.get('email'), source.get('email')),
        'phone': _pick(step_personal.get('mobile'), step_personal.get('phone'), source.get('mobile'), source.get('phone')),
        'signature_date': signature_date,
    }

    if form_type == 'i9':
        return {
            **shared,
            'middle_initial': _pick(step_personal.get('middle_initial'), personal_info.get('middle_initial')),
            'other_last_names': _pick(step_personal.get('other_last_names'), personal_info.get('other_last_names')),
            'citizenship_status': _pick(step_personal.get('citizenship_status'), personal_info.get('citizenship_status'), 'US Citizen'),
        }

    if form_type == 'w4':
        return {
            **shared,
            'filing_status': _pick(step_tax.get('federal_filing_status'), tax_withholding.get('federal_filing_status')),
            'multiple_jobs_amount': _pick(step_tax.get('multiple_jobs_amount'), tax_withholding.get('multiple_jobs_amount')),
            'dependents_amount': _pick(step_tax.get('dependents_amount'), tax_withholding.get('dependents_amount')),
            'other_income': _pick(step_tax.get('other_income'), tax_withholding.get('other_income')),
            'deductions_amount': _pick(step_tax.get('deductions_amount'), tax_withholding.get('deductions_amount')),
            'additional_withholding': _pick(step_tax.get('federal_additional_withholding'), tax_withholding.get('federal_additional_withholding')),
            'exempt': _pick(step_tax.get('federal_exempt'), tax_withholding.get('federal_exempt')),
        }

    # ca_de4
    return {
        **shared,
        'filing_status': _pick(step_tax.get('ca_filing_status'), tax_withholding.get('ca_filing_status')),
        'allowances': _pick(step_tax.get('ca_allowances'), tax_withholding.get('ca_allowances')),
        'additional_withholding': _pick(step_tax.get('ca_additional_withholding'), tax_withholding.get('ca_additional_withholding')),
        'exempt': _pick(step_tax.get('ca_exempt'), tax_withholding.get('ca_exempt')),
    }


def _generate_fillable_pdf(form_type: str, form_values: Dict[str, Any], output_path: Path) -> None:
    """Generate a fillable PDF with pre-populated values (AcroForm)."""
    try:
        from reportlab.lib.pagesizes import letter
        from reportlab.pdfgen import canvas
    except ImportError as exc:
        raise RuntimeError('reportlab not installed. Run: pip install reportlab') from exc

    output_path.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(output_path), pagesize=letter)
    width, height = letter

    title = {
        'i9': 'USIS Pre-Filled I-9 Section 1 Worksheet (Fillable)',
        'w4': 'USIS Pre-Filled W-4 Worksheet (Fillable)',
        'ca_de4': 'USIS Pre-Filled CA DE 4 Worksheet (Fillable)',
    }[form_type]

    c.setFont('Helvetica-Bold', 14)
    c.drawString(40, height - 42, title)
    c.setFont('Helvetica', 9)
    c.drawString(40, height - 58, 'Review each value carefully before signing and submitting.')

    labels = FORM_FIELD_MAPS[form_type]
    y = height - 95
    row_height = 24

    c.setFont('Helvetica', 10)
    for source_key, pdf_field_name in labels.items():
        if y < 72:
            c.showPage()
            y = height - 52
            c.setFont('Helvetica', 10)
        display_label = source_key.replace('_', ' ').title()
        c.drawString(40, y + 6, display_label)
        c.acroForm.textfield(
            name=pdf_field_name,
            tooltip=display_label,
            x=220,
            y=y,
            width=330,
            height=18,
            borderStyle='underlined',
            forceBorder=True,
            value=_to_text(form_values.get(source_key)),
        )
        y -= row_height

    c.save()



def _serialize_timestamp(value: Any) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value)



def _serialize_onboarding(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        'id': row.get('id'),
        'contact_id': row.get('contact_id'),
        'contact_name': row.get('contact_name'),
        'contact_email': row.get('contact_email'),
        'project_id': row.get('project_id'),
        'project_name': row.get('project_name'),
        'status': row.get('status') or 'draft',
        'hire_date': _serialize_timestamp(row.get('hire_date')),
        'start_date': _serialize_timestamp(row.get('start_date')),
        'position_title': row.get('position_title'),
        'department': row.get('department'),
        'supervisor_contact_id': row.get('supervisor_contact_id'),
        'supervisor_name': row.get('supervisor_name'),
        'i9_completed_at': _serialize_timestamp(row.get('i9_completed_at')),
        'w4_completed_at': _serialize_timestamp(row.get('w4_completed_at')),
        'state_tax_completed_at': _serialize_timestamp(row.get('state_tax_completed_at')),
        'new_hire_reported_at': _serialize_timestamp(row.get('new_hire_reported_at')),
        'notes': row.get('notes'),
        'created_by': row.get('created_by'),
        'created_at': _serialize_timestamp(row.get('created_at')),
        'updated_at': _serialize_timestamp(row.get('updated_at')),
    }



def _serialize_document(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        'id': row.get('id'),
        'onboarding_id': row.get('onboarding_id'),
        'document_type': row.get('document_type'),
        'file_path': row.get('file_path'),
        'status': row.get('status') or 'pending',
        'completed_at': _serialize_timestamp(row.get('completed_at')),
        'verified_by': row.get('verified_by'),
        'signature_data': row.get('signature_data'),
        'metadata': row.get('metadata'),
        'notes': row.get('notes'),
    }



def _serialize_question(row: Dict[str, Any]) -> Dict[str, Any]:
    options = row.get('options')
    if isinstance(options, str):
        try:
            options = json.loads(options)
        except Exception:
            options = None
    return {
        'id': row.get('id'),
        'question_text': row.get('question_text'),
        'question_type': row.get('question_type') or 'text',
        'options': options,
        'is_required': bool(row.get('is_required')),
        'sort_order': row.get('sort_order') or 0,
        'active': bool(row.get('active')),
    }



def _serialize_answer(row: Dict[str, Any]) -> Dict[str, Any]:
    answer = {
        'id': row.get('id'),
        'onboarding_id': row.get('onboarding_id'),
        'question_id': row.get('question_id'),
        'answer_text': row.get('answer_text'),
        'answer_value': row.get('answer_value'),
        'answered_at': _serialize_timestamp(row.get('answered_at')),
    }
    if row.get('question_text') is not None:
        answer['question'] = {
            'id': row.get('question_id'),
            'question_text': row.get('question_text'),
            'question_type': row.get('question_type') or 'text',
            'options': row.get('options'),
            'is_required': bool(row.get('is_required')),
            'sort_order': row.get('sort_order') or 0,
            'active': bool(row.get('active')),
        }
    return answer



def _serialize_audit_log(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        'id': row.get('id'),
        'onboarding_id': row.get('onboarding_id'),
        'actor_user_id': row.get('actor_user_id'),
        'actor_email': row.get('actor_email'),
        'action': row.get('action'),
        'entity_type': row.get('entity_type'),
        'entity_id': row.get('entity_id'),
        'metadata': row.get('metadata'),
        'created_at': _serialize_timestamp(row.get('created_at')),
    }



def _log_audit(cursor, onboarding_id: int, actor_user_id: int, actor_email: str, action: str, entity_type: Optional[str] = None, entity_id: Optional[int] = None, metadata: Optional[Dict[str, Any]] = None) -> None:
    cursor.execute(
        '''
        INSERT INTO onboarding_audit_logs (
            onboarding_id, actor_user_id, actor_email, action, entity_type, entity_id, metadata
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)
        ''',
        (onboarding_id, actor_user_id, actor_email, action, entity_type, entity_id, json.dumps(metadata or {})),
    )



def _ensure_default_documents(cursor, onboarding_id: int) -> None:
    for document_type in DEFAULT_DOCUMENT_TYPES:
        cursor.execute(
            '''
            INSERT INTO onboarding_documents (onboarding_id, document_type, status, metadata)
            VALUES (%s, %s, 'pending', '{}'::jsonb)
            ON CONFLICT (onboarding_id, document_type) DO NOTHING
            ''',
            (onboarding_id, document_type),
        )



def _ensure_onboarding_exists(cursor, onboarding_id: int) -> Optional[Dict[str, Any]]:
    cursor.execute('SELECT id, contact_id FROM employee_onboardings WHERE id = %s', (onboarding_id,))
    return cursor.fetchone()



def _ensure_contact_exists(cursor, contact_id: int) -> bool:
    cursor.execute('SELECT id FROM contacts WHERE id = %s', (contact_id,))
    return cursor.fetchone() is not None



def _ensure_project_exists(cursor, project_id: Optional[int]) -> bool:
    if project_id in (None, ''):
        return True
    cursor.execute('SELECT id FROM leads WHERE id = %s', (project_id,))
    return cursor.fetchone() is not None



def _checklist_summary(cursor, onboarding_id: int) -> Dict[str, Any]:
    cursor.execute(
        '''
        SELECT
            COUNT(*) AS total_documents,
            COUNT(*) FILTER (WHERE status IN ('completed', 'verified')) AS completed_documents,
            COUNT(*) FILTER (WHERE status = 'verified') AS verified_documents,
            COUNT(*) FILTER (WHERE status = 'pending') AS pending_documents
        FROM onboarding_documents
        WHERE onboarding_id = %s
        ''',
        (onboarding_id,),
    )
    row = cursor.fetchone() or {}
    total_documents = int(row.get('total_documents') or 0)
    completed_documents = int(row.get('completed_documents') or 0)
    verified_documents = int(row.get('verified_documents') or 0)
    pending_documents = int(row.get('pending_documents') or 0)
    completion_percent = int(round((completed_documents / total_documents) * 100)) if total_documents else 0
    return {
        'total_documents': total_documents,
        'completed_documents': completed_documents,
        'verified_documents': verified_documents,
        'pending_documents': pending_documents,
        'completion_percent': completion_percent,
    }



def _update_compliance_tracking(cursor, onboarding_id: int, document_type: str, status: str) -> None:
    if status not in {'completed', 'verified'}:
        return
    if document_type == 'i9':
        cursor.execute(
            'UPDATE employee_onboardings SET i9_completed_at = COALESCE(i9_completed_at, NOW()), updated_at = NOW() WHERE id = %s',
            (onboarding_id,),
        )
    elif document_type == 'w4':
        cursor.execute(
            'UPDATE employee_onboardings SET w4_completed_at = COALESCE(w4_completed_at, NOW()), updated_at = NOW() WHERE id = %s',
            (onboarding_id,),
        )
    elif document_type == 'ca_de4':
        cursor.execute(
            'UPDATE employee_onboardings SET state_tax_completed_at = COALESCE(state_tax_completed_at, NOW()), updated_at = NOW() WHERE id = %s',
            (onboarding_id,),
        )



def _fetch_onboarding_detail(cursor, onboarding_id: int) -> Optional[Dict[str, Any]]:
    cursor.execute(
        '''
        SELECT
            eo.*,
            TRIM(CONCAT(COALESCE(c.first_name, ''), ' ', COALESCE(c.last_name, ''))) AS contact_name,
            c.email AS contact_email,
            l.project_name,
            TRIM(CONCAT(COALESCE(sc.first_name, ''), ' ', COALESCE(sc.last_name, ''))) AS supervisor_name
        FROM employee_onboardings eo
        JOIN contacts c ON c.id = eo.contact_id
        LEFT JOIN leads l ON l.id = eo.project_id
        LEFT JOIN contacts sc ON sc.id = eo.supervisor_contact_id
        WHERE eo.id = %s
        ''',
        (onboarding_id,),
    )
    onboarding = cursor.fetchone()
    if not onboarding:
        return None

    cursor.execute(
        '''
        SELECT id, onboarding_id, document_type, file_path, status, completed_at,
               verified_by, signature_data, metadata, notes
        FROM onboarding_documents
        WHERE onboarding_id = %s
        ORDER BY document_type
        ''',
        (onboarding_id,),
    )
    documents = [_serialize_document(row) for row in cursor.fetchall()]

    cursor.execute(
        '''
        SELECT
            a.id, a.onboarding_id, a.question_id, a.answer_text, a.answer_value, a.answered_at,
            q.question_text, q.question_type, q.options, q.is_required, q.sort_order, q.active
        FROM onboarding_answers a
        JOIN onboarding_questions q ON q.id = a.question_id
        WHERE a.onboarding_id = %s
        ORDER BY q.sort_order, q.id
        ''',
        (onboarding_id,),
    )
    answers = [_serialize_answer(row) for row in cursor.fetchall()]

    cursor.execute(
        '''
        SELECT id, onboarding_id, actor_user_id, actor_email, action, entity_type, entity_id, metadata, created_at
        FROM onboarding_audit_logs
        WHERE onboarding_id = %s
        ORDER BY created_at DESC, id DESC
        ''',
        (onboarding_id,),
    )
    audit_logs = [_serialize_audit_log(row) for row in cursor.fetchall()]

    payload = _serialize_onboarding(onboarding)
    payload['documents'] = documents
    payload['answers'] = answers
    payload['audit_logs'] = audit_logs
    payload['checklist'] = _checklist_summary(cursor, onboarding_id)
    return payload


@onboarding_bp.route('/onboardings', methods=['GET'])
@token_required
def list_onboardings(current_user_id, current_email):
    conn = None
    cursor = None
    try:
        status = _normalize_text(request.args.get('status'))
        contact_id = request.args.get('contact_id', type=int)
        project_id = request.args.get('project_id', type=int)

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)

        where = []
        params = []
        if status:
            where.append('eo.status = %s')
            params.append(status)
        if contact_id:
            where.append('eo.contact_id = %s')
            params.append(contact_id)
        if project_id:
            where.append('eo.project_id = %s')
            params.append(project_id)

        query = '''
            SELECT
                eo.*,
                TRIM(CONCAT(COALESCE(c.first_name, ''), ' ', COALESCE(c.last_name, ''))) AS contact_name,
                c.email AS contact_email,
                l.project_name,
                TRIM(CONCAT(COALESCE(sc.first_name, ''), ' ', COALESCE(sc.last_name, ''))) AS supervisor_name,
                COUNT(od.id) AS total_documents,
                COUNT(od.id) FILTER (WHERE od.status IN ('completed', 'verified')) AS completed_documents,
                COUNT(od.id) FILTER (WHERE od.status = 'verified') AS verified_documents,
                COUNT(od.id) FILTER (WHERE od.status = 'pending') AS pending_documents
            FROM employee_onboardings eo
            JOIN contacts c ON c.id = eo.contact_id
            LEFT JOIN leads l ON l.id = eo.project_id
            LEFT JOIN contacts sc ON sc.id = eo.supervisor_contact_id
            LEFT JOIN onboarding_documents od ON od.onboarding_id = eo.id
        '''
        if where:
            query += ' WHERE ' + ' AND '.join(where)
        query += '''
            GROUP BY eo.id, c.first_name, c.last_name, c.email, l.project_name, sc.first_name, sc.last_name
            ORDER BY eo.updated_at DESC, eo.id DESC
        '''

        cursor.execute(query, params)
        rows = cursor.fetchall()
        data = []
        for row in rows:
            item = _serialize_onboarding(row)
            total_documents = int(row.get('total_documents') or 0)
            completed_documents = int(row.get('completed_documents') or 0)
            verified_documents = int(row.get('verified_documents') or 0)
            pending_documents = int(row.get('pending_documents') or 0)
            item['checklist'] = {
                'total_documents': total_documents,
                'completed_documents': completed_documents,
                'verified_documents': verified_documents,
                'pending_documents': pending_documents,
                'completion_percent': int(round((completed_documents / total_documents) * 100)) if total_documents else 0,
            }
            data.append(item)

        return jsonify({'success': True, 'message': 'Onboardings loaded', 'data': data}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Failed to load onboardings', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()

        # ─────────────────────────────────────────────────────────────────────────────
        # New-hire public portal  — token-based, no JWT required
        # ─────────────────────────────────────────────────────────────────────────────

        def _onboarding_by_token(cursor, token: str) -> Optional[Dict[str, Any]]:
            """Return onboarding row dict if token is valid, unexpired and not yet used."""
            cursor.execute(
                '''
                SELECT
                    eo.*,
                    TRIM(CONCAT(COALESCE(c.first_name, ''), ' ', COALESCE(c.last_name, ''))) AS contact_name,
                    c.email AS contact_email,
                    c.first_name, c.last_name, c.phone, c.mobile,
                    ep.personal_info, ep.employment_details, ep.tax_withholding, ep.payroll_info,
                    ep.notes AS profile_notes,
                    l.project_name
                FROM employee_onboardings eo
                JOIN contacts c ON c.id = eo.contact_id
                LEFT JOIN employee_profiles ep ON ep.contact_id = eo.contact_id
                LEFT JOIN leads l ON l.id = eo.project_id
                WHERE eo.onboarding_token = %s::uuid
                  AND eo.token_expires_at > NOW()
                  AND COALESCE(eo.token_used, FALSE) = FALSE
                ''',
                (token,),
            )
            return cursor.fetchone()


        def _public_onboarding_detail(cursor, onboarding_id: int) -> Dict[str, Any]:
            """Slim public payload: no sensitive HR fields, includes documents + questions + answers."""
            cursor.execute(
                '''
                SELECT eo.id, eo.contact_id, eo.status, eo.hire_date, eo.start_date,
                       eo.position_title, eo.department, eo.notes, eo.new_hire_data,
                       eo.completed_by_new_hire, eo.updated_at,
                       TRIM(CONCAT(COALESCE(c.first_name,''),' ',COALESCE(c.last_name,''))) AS contact_name,
                       c.email AS contact_email, c.first_name, c.last_name, c.phone, c.mobile,
                       ep.personal_info, ep.employment_details, ep.tax_withholding, ep.payroll_info,
                       l.project_name
                FROM employee_onboardings eo
                JOIN contacts c ON c.id = eo.contact_id
                LEFT JOIN employee_profiles ep ON ep.contact_id = eo.contact_id
                LEFT JOIN leads l ON l.id = eo.project_id
                WHERE eo.id = %s
                ''',
                (onboarding_id,),
            )
            row = cursor.fetchone()
            if not row:
                return {}

            # Documents
            cursor.execute(
                'SELECT id, document_type, status, completed_at, signature_data, metadata, notes FROM onboarding_documents WHERE onboarding_id = %s ORDER BY document_type',
                (onboarding_id,),
            )
            documents = [_serialize_document(r) for r in cursor.fetchall()]

            # Active questions
            cursor.execute(
                'SELECT id, question_text, question_type, options, is_required, sort_order FROM onboarding_questions WHERE active=TRUE ORDER BY sort_order, id',
                (),
            )
            questions = [_serialize_question(r) for r in cursor.fetchall()]

            # Existing answers
            cursor.execute(
                'SELECT id, onboarding_id, question_id, answer_text, answer_value, answered_at FROM onboarding_answers WHERE onboarding_id = %s',
                (onboarding_id,),
            )
            answers = [_serialize_answer(r) for r in cursor.fetchall()]

            # Strip sensitive payroll from profile (bank/pay rate)
            payroll_info = row.get('payroll_info') or {}
            if isinstance(payroll_info, str):
                try: payroll_info = json.loads(payroll_info)
                except Exception: payroll_info = {}
            safe_payroll = {k: v for k, v in payroll_info.items() if k not in ('base_pay_rate', 'annual_salary', 'direct_deposit')}

            return {
                'id': row.get('id'),
                'contact_id': row.get('contact_id'),
                'contact_name': row.get('contact_name'),
                'contact_email': row.get('contact_email'),
                'first_name': row.get('first_name'),
                'last_name': row.get('last_name'),
                'phone': row.get('phone'),
                'mobile': row.get('mobile'),
                'position_title': row.get('position_title'),
                'department': row.get('department'),
                'hire_date': _serialize_timestamp(row.get('hire_date')),
                'start_date': _serialize_timestamp(row.get('start_date')),
                'project_name': row.get('project_name'),
                'status': row.get('status'),
                'completed_by_new_hire': bool(row.get('completed_by_new_hire')),
                'new_hire_data': row.get('new_hire_data') or {},
                'personal_info': row.get('personal_info') or {},
                'employment_details': row.get('employment_details') or {},
                'tax_withholding': row.get('tax_withholding') or {},
                'payroll_info': safe_payroll,
                'documents': documents,
                'questions': questions,
                'answers': answers,
                'checklist': _checklist_summary(cursor, onboarding_id),
            }


        # ── Generate magic link ───────────────────────────────────────────────────────
        @onboarding_bp.route('/onboardings/<int:onboarding_id>/generate-link', methods=['POST'])
        @token_required
        def generate_onboarding_link(current_user_id, current_email, onboarding_id: int):
            """HR-only: generate or refresh a secure onboarding token for the new hire portal."""
            conn = None
            cursor = None
            try:
                payload = request.get_json() or {}
                days_valid = int(payload.get('days_valid') or 30)
                days_valid = max(1, min(days_valid, 90))
                expires_at = datetime.utcnow() + timedelta(days=days_valid)
                token = str(uuid4())

                conn = get_db_connection()
                cursor = conn.cursor(cursor_factory=RealDictCursor)
                _ensure_onboarding_tables(cursor)

                cursor.execute('SELECT id FROM employee_onboardings WHERE id = %s', (onboarding_id,))
                if not cursor.fetchone():
                    return jsonify({'success': False, 'message': 'Onboarding not found'}), 404

                cursor.execute(
                    '''
                    UPDATE employee_onboardings
                    SET onboarding_token = %s::uuid,
                        token_expires_at = %s,
                        token_used = FALSE,
                        status = CASE WHEN status = 'draft' THEN 'in_progress' ELSE status END,
                        updated_at = NOW()
                    WHERE id = %s
                    ''',
                    (token, expires_at, onboarding_id),
                )
                _log_audit(cursor, onboarding_id, current_user_id, current_email, 'token_generated', 'employee_onboarding', onboarding_id, {'expires_at': expires_at.isoformat(), 'days_valid': days_valid})
                conn.commit()
                return jsonify({
                    'success': True,
                    'message': 'Onboarding link generated',
                    'data': {
                        'token': token,
                        'expires_at': expires_at.isoformat(),
                        'days_valid': days_valid,
                    },
                }), 200
            except Exception as e:
                if conn: conn.rollback()
                return jsonify({'success': False, 'message': 'Failed to generate link', 'error': str(e)}), 500
            finally:
                if cursor: cursor.close()
                if conn: conn.close()


        # ── Public GET ────────────────────────────────────────────────────────────────
        @onboarding_bp.route('/onboarding/public/<string:token>', methods=['GET'])
        def get_public_onboarding(token: str):
            conn = None
            cursor = None
            try:
                conn = get_db_connection()
                cursor = conn.cursor(cursor_factory=RealDictCursor)
                row = _onboarding_by_token(cursor, token)
                if not row:
                    return jsonify({'success': False, 'message': 'Link is invalid or has expired.'}), 404
                detail = _public_onboarding_detail(cursor, row['id'])
                return jsonify({'success': True, 'data': detail}), 200
            except Exception as e:
                return jsonify({'success': False, 'message': 'Error loading onboarding', 'error': str(e)}), 500
            finally:
                if cursor: cursor.close()
                if conn: conn.close()


        @onboarding_bp.route('/onboarding/public/<string:token>/forms/mapping', methods=['GET'])
        def get_public_onboarding_form_mapping(token: str):
            conn = None
            cursor = None
            try:
                form_type = (_normalize_text(request.args.get('form_type')) or 'i9').lower()
                if form_type not in FORM_TYPE_VALUES:
                    return jsonify({'success': False, 'message': 'Invalid form_type'}), 400

                conn = get_db_connection()
                cursor = conn.cursor(cursor_factory=RealDictCursor)
                row = _onboarding_by_token(cursor, token)
                if not row:
                    return jsonify({'success': False, 'message': 'Link is invalid or has expired.'}), 404

                source = _extract_form_source(cursor, row['id'])
                if not source:
                    return jsonify({'success': False, 'message': 'Onboarding not found'}), 404

                prefill = _build_prefill_values(source, form_type)
                return jsonify({
                    'success': True,
                    'data': {
                        'form_type': form_type,
                        'field_map': FORM_FIELD_MAPS[form_type],
                        'prefill': prefill,
                    },
                }), 200
            except Exception as e:
                return jsonify({'success': False, 'message': 'Failed to load form mapping', 'error': str(e)}), 500
            finally:
                if cursor: cursor.close()
                if conn: conn.close()


        @onboarding_bp.route('/onboarding/public/<string:token>/forms/generate', methods=['POST'])
        def generate_public_onboarding_prefill_pdf(token: str):
            conn = None
            cursor = None
            try:
                payload = request.get_json() or {}
                form_type = (_normalize_text(payload.get('form_type')) or 'i9').lower()
                if form_type not in FORM_TYPE_VALUES:
                    return jsonify({'success': False, 'message': 'Invalid form_type'}), 400

                conn = get_db_connection()
                cursor = conn.cursor(cursor_factory=RealDictCursor)
                row = _onboarding_by_token(cursor, token)
                if not row:
                    return jsonify({'success': False, 'message': 'Link is invalid or has expired.'}), 404

                onboarding_id = row['id']
                source = _extract_form_source(cursor, onboarding_id)
                if not source:
                    return jsonify({'success': False, 'message': 'Onboarding not found'}), 404

                prefill = _build_prefill_values(source, form_type)
                generated_dir = UPLOAD_ROOT / str(onboarding_id) / 'generated_forms'
                file_name = f'{form_type}_prefill_public_{datetime.utcnow().strftime("%Y%m%d_%H%M%S")}.pdf'
                file_target = generated_dir / file_name
                _generate_fillable_pdf(form_type, prefill, file_target)
                file_path = str(file_target.relative_to(UPLOAD_ROOT.parent.parent)).replace('\\', '/')

                metadata = {
                    'generated_form': True,
                    'form_type': form_type,
                    'generated_at': datetime.utcnow().isoformat(),
                    'generated_by': 'new_hire',
                    'prefill': prefill,
                }
                cursor.execute(
                    '''
                    INSERT INTO onboarding_documents (onboarding_id, document_type, file_path, status, metadata, notes)
                    VALUES (%s, %s, %s, 'pending', %s::jsonb, %s)
                    ON CONFLICT (onboarding_id, document_type) DO UPDATE SET
                        file_path = EXCLUDED.file_path,
                        metadata = COALESCE(onboarding_documents.metadata, '{}'::jsonb) || EXCLUDED.metadata,
                        notes = COALESCE(EXCLUDED.notes, onboarding_documents.notes)
                    RETURNING id
                    ''',
                    (onboarding_id, form_type, file_path, json.dumps(metadata), f'Public prefilled {form_type.upper()} worksheet generated'),
                )
                doc_row = cursor.fetchone() or {}
                _log_audit(cursor, onboarding_id, None, 'new_hire', 'public_prefill_pdf_generated', 'onboarding_document', doc_row.get('id'), {'form_type': form_type, 'file_name': file_name})
                conn.commit()

                return jsonify({
                    'success': True,
                    'message': f'{form_type.upper()} worksheet generated',
                    'data': {
                        'form_type': form_type,
                        'file_name': file_name,
                        'download_endpoint': f'/api/onboarding/public/{token}/forms/download/{file_name}',
                    },
                }), 200
            except Exception as e:
                if conn:
                    conn.rollback()
                return jsonify({'success': False, 'message': 'Failed to generate prefill PDF', 'error': str(e)}), 500
            finally:
                if cursor: cursor.close()
                if conn: conn.close()


        @onboarding_bp.route('/onboarding/public/<string:token>/forms/download/<string:file_name>', methods=['GET'])
        def download_public_onboarding_generated_form(token: str, file_name: str):
            conn = None
            cursor = None
            try:
                safe_name = secure_filename(file_name)
                if not safe_name or not safe_name.lower().endswith('.pdf'):
                    return jsonify({'success': False, 'message': 'Invalid file name'}), 400

                conn = get_db_connection()
                cursor = conn.cursor(cursor_factory=RealDictCursor)
                row = _onboarding_by_token(cursor, token)
                if not row:
                    return jsonify({'success': False, 'message': 'Link is invalid or has expired.'}), 404

                onboarding_id = row['id']
                target = (UPLOAD_ROOT / str(onboarding_id) / 'generated_forms' / safe_name).resolve()
                expected_root = (UPLOAD_ROOT / str(onboarding_id) / 'generated_forms').resolve()
                if not str(target).startswith(str(expected_root)):
                    return jsonify({'success': False, 'message': 'Invalid file path'}), 400
                if not target.exists() or not target.is_file():
                    return jsonify({'success': False, 'message': 'File not found'}), 404

                return send_file(str(target), as_attachment=True, download_name=safe_name, mimetype='application/pdf')
            except Exception as e:
                return jsonify({'success': False, 'message': 'Failed to download file', 'error': str(e)}), 500
            finally:
                if cursor: cursor.close()
                if conn: conn.close()


        # ── Public save step ──────────────────────────────────────────────────────────
        @onboarding_bp.route('/onboarding/public/<string:token>/step', methods=['PUT'])
        def save_public_step(token: str):
            """Save partial data for one wizard step without completing the onboarding."""
            conn = None
            cursor = None
            try:
                payload = request.get_json() or {}
                step = payload.get('step')
                data = payload.get('data') or {}
                ip = request.headers.get('X-Forwarded-For', request.remote_addr)

                conn = get_db_connection()
                cursor = conn.cursor(cursor_factory=RealDictCursor)
                row = _onboarding_by_token(cursor, token)
                if not row:
                    return jsonify({'success': False, 'message': 'Link is invalid or has expired.'}), 404

                onboarding_id = row['id']
                contact_id = row['contact_id']

                # Merge step data into new_hire_data JSONB
                cursor.execute(
                    '''
                    UPDATE employee_onboardings
                    SET new_hire_data = COALESCE(new_hire_data, '{}'::jsonb) || %s::jsonb,
                        new_hire_ip = %s,
                        updated_at = NOW()
                    WHERE id = %s
                    ''',
                    (json.dumps({str(step): data}), ip, onboarding_id),
                )

                # Apply step-specific fields to proper tables
                if step == 'personal_info' and data:
                    pi_update = {}
                    if data.get('preferred_name') is not None: pi_update['preferred_name'] = data['preferred_name']
                    if data.get('date_of_birth') is not None: pi_update['date_of_birth'] = data['date_of_birth']
                    if data.get('home_address') is not None: pi_update['home_address'] = data['home_address']
                    if data.get('emergency_contact') is not None: pi_update['emergency_contact'] = data['emergency_contact']
                    if pi_update:
                        cursor.execute(
                            '''
                            INSERT INTO employee_profiles (contact_id, personal_info, created_at, updated_at)
                            VALUES (%s, %s::jsonb, NOW(), NOW())
                            ON CONFLICT (contact_id) DO UPDATE SET
                                personal_info = COALESCE(employee_profiles.personal_info, '{}'::jsonb) || %s::jsonb,
                                updated_at = NOW()
                            ''',
                            (contact_id, json.dumps(pi_update), json.dumps(pi_update)),
                        )
                    # Update contacts phone/mobile if supplied
                    for fld in ('phone', 'mobile', 'email'):
                        if data.get(fld):
                            cursor.execute(f'UPDATE contacts SET {fld} = %s, updated_at = CURRENT_TIMESTAMP WHERE id = %s', (data[fld], contact_id))

                elif step == 'tax_withholding' and data:
                    cursor.execute(
                        '''
                        INSERT INTO employee_profiles (contact_id, tax_withholding, created_at, updated_at)
                        VALUES (%s, %s::jsonb, NOW(), NOW())
                        ON CONFLICT (contact_id) DO UPDATE SET
                            tax_withholding = COALESCE(employee_profiles.tax_withholding, '{}'::jsonb) || %s::jsonb,
                            updated_at = NOW()
                        ''',
                        (contact_id, json.dumps(data), json.dumps(data)),
                    )

                elif step == 'direct_deposit' and data:
                    cursor.execute(
                        '''
                        INSERT INTO employee_profiles (contact_id, payroll_info, created_at, updated_at)
                        VALUES (%s, %s::jsonb, NOW(), NOW())
                        ON CONFLICT (contact_id) DO UPDATE SET
                            payroll_info = COALESCE(employee_profiles.payroll_info, '{}'::jsonb) || %s::jsonb,
                            updated_at = NOW()
                        ''',
                        (contact_id, json.dumps({'direct_deposit': data}), json.dumps({'direct_deposit': data})),
                    )

                elif step == 'answers' and isinstance(data.get('answers'), list):
                    answers = data['answers']
                    question_ids = [int(a['question_id']) for a in answers if a.get('question_id')]
                    if question_ids:
                        cursor.execute('DELETE FROM onboarding_answers WHERE onboarding_id=%s AND question_id=ANY(%s)', (onboarding_id, question_ids))
                    for item in answers:
                        cursor.execute(
                            'INSERT INTO onboarding_answers (onboarding_id, question_id, answer_text, answer_value, answered_at) VALUES (%s,%s,%s,%s::jsonb,NOW())',
                            (onboarding_id, item.get('question_id'), item.get('answer_text'), json.dumps(item.get('answer_value'))),
                        )

                _log_audit(cursor, onboarding_id, None, 'new_hire', f'step_saved:{step}', 'employee_onboarding', onboarding_id, {'step': step})
                conn.commit()
                return jsonify({'success': True, 'message': f'Step {step} saved'}), 200
            except Exception as e:
                if conn: conn.rollback()
                return jsonify({'success': False, 'message': 'Failed to save step', 'error': str(e)}), 500
            finally:
                if cursor: cursor.close()
                if conn: conn.close()


        # ── Public document upload ────────────────────────────────────────────────────
        @onboarding_bp.route('/onboarding/public/<string:token>/documents', methods=['POST'])
        def upload_public_document(token: str):
            conn = None
            cursor = None
            try:
                form_payload = request.form.to_dict() if request.form else {}
                document_type = (_normalize_text(form_payload.get('document_type')) or 'other').lower()
                status = 'completed'
                uploaded_file = request.files.get('file')
                metadata: Dict[str, Any] = {}

                conn = get_db_connection()
                cursor = conn.cursor(cursor_factory=RealDictCursor)
                row = _onboarding_by_token(cursor, token)
                if not row:
                    return jsonify({'success': False, 'message': 'Link is invalid or has expired.'}), 404

                onboarding_id = row['id']
                file_path = None

                if uploaded_file and uploaded_file.filename:
                    onboarding_folder = UPLOAD_ROOT / str(onboarding_id)
                    onboarding_folder.mkdir(parents=True, exist_ok=True)
                    file_name = f'{document_type}_{uuid4().hex}_{secure_filename(uploaded_file.filename)}'
                    target = onboarding_folder / file_name
                    uploaded_file.save(target)
                    file_path = str(target.relative_to(UPLOAD_ROOT.parent.parent)).replace('\\', '/')
                    metadata['original_filename'] = uploaded_file.filename

                if document_type not in DOCUMENT_TYPE_VALUES:
                    document_type = 'other'

                cursor.execute(
                    '''
                    INSERT INTO onboarding_documents (onboarding_id, document_type, file_path, status, completed_at, metadata)
                    VALUES (%s, %s, %s, 'completed', NOW(), %s::jsonb)
                    ON CONFLICT (onboarding_id, document_type) DO UPDATE SET
                        file_path = COALESCE(EXCLUDED.file_path, onboarding_documents.file_path),
                        status = 'completed',
                        completed_at = COALESCE(onboarding_documents.completed_at, NOW()),
                        metadata = COALESCE(onboarding_documents.metadata, '{}'::jsonb) || EXCLUDED.metadata
                    RETURNING id, onboarding_id, document_type, file_path, status, completed_at, verified_by, signature_data, metadata, notes
                    ''',
                    (onboarding_id, document_type, file_path, json.dumps(metadata)),
                )
                doc = cursor.fetchone()
                _update_compliance_tracking(cursor, onboarding_id, document_type, 'completed')
                cursor.execute('UPDATE employee_onboardings SET updated_at = NOW() WHERE id = %s', (onboarding_id,))
                _log_audit(cursor, onboarding_id, None, 'new_hire', 'document_uploaded_by_new_hire', 'onboarding_document', doc.get('id'), {'document_type': document_type})
                conn.commit()
                return jsonify({'success': True, 'message': 'Document uploaded', 'data': _serialize_document(doc)}), 200
            except Exception as e:
                if conn: conn.rollback()
                return jsonify({'success': False, 'message': 'Failed to upload document', 'error': str(e)}), 500
            finally:
                if cursor: cursor.close()
                if conn: conn.close()


        # ── Public sign ───────────────────────────────────────────────────────────────
        @onboarding_bp.route('/onboarding/public/<string:token>/sign', methods=['POST'])
        def public_sign_document(token: str):
            conn = None
            cursor = None
            try:
                payload = request.get_json() or {}
                document_type = (_normalize_text(payload.get('document_type')) or 'other').lower()
                signature_data = _normalize_text(payload.get('signature_data'))
                if not signature_data:
                    return jsonify({'success': False, 'message': 'signature_data is required'}), 400
                if document_type not in DOCUMENT_TYPE_VALUES:
                    document_type = 'other'

                conn = get_db_connection()
                cursor = conn.cursor(cursor_factory=RealDictCursor)
                row = _onboarding_by_token(cursor, token)
                if not row:
                    return jsonify({'success': False, 'message': 'Link is invalid or has expired.'}), 404

                onboarding_id = row['id']
                meta = {'signed_at': datetime.utcnow().isoformat(), 'signed_by_ip': request.headers.get('X-Forwarded-For', request.remote_addr)}

                cursor.execute(
                    '''
                    INSERT INTO onboarding_documents (onboarding_id, document_type, status, completed_at, signature_data, metadata)
                    VALUES (%s, %s, 'completed', NOW(), %s, %s::jsonb)
                    ON CONFLICT (onboarding_id, document_type) DO UPDATE SET
                        status = CASE WHEN onboarding_documents.status='verified' THEN onboarding_documents.status ELSE 'completed' END,
                        completed_at = COALESCE(onboarding_documents.completed_at, NOW()),
                        signature_data = EXCLUDED.signature_data,
                        metadata = COALESCE(onboarding_documents.metadata, '{}'::jsonb) || EXCLUDED.metadata
                    RETURNING id, onboarding_id, document_type, file_path, status, completed_at, verified_by, signature_data, metadata, notes
                    ''',
                    (onboarding_id, document_type, signature_data, json.dumps(meta)),
                )
                doc = cursor.fetchone()
                _update_compliance_tracking(cursor, onboarding_id, document_type, 'completed')
                cursor.execute('UPDATE employee_onboardings SET updated_at = NOW() WHERE id = %s', (onboarding_id,))
                _log_audit(cursor, onboarding_id, None, 'new_hire', 'document_signed_by_new_hire', 'onboarding_document', doc.get('id'), {'document_type': document_type})
                conn.commit()
                return jsonify({'success': True, 'message': 'Signature recorded', 'data': _serialize_document(doc)}), 200
            except Exception as e:
                if conn: conn.rollback()
                return jsonify({'success': False, 'message': 'Failed to record signature', 'error': str(e)}), 500
            finally:
                if cursor: cursor.close()
                if conn: conn.close()


        # ── Public complete ───────────────────────────────────────────────────────────
        @onboarding_bp.route('/onboarding/public/<string:token>/complete', methods=['POST'])
        def complete_public_onboarding(token: str):
            conn = None
            cursor = None
            try:
                payload = request.get_json() or {}
                ip = request.headers.get('X-Forwarded-For', request.remote_addr)

                conn = get_db_connection()
                cursor = conn.cursor(cursor_factory=RealDictCursor)
                row = _onboarding_by_token(cursor, token)
                if not row:
                    return jsonify({'success': False, 'message': 'Link is invalid or has expired.'}), 404

                onboarding_id = row['id']
                cursor.execute(
                    '''
                    UPDATE employee_onboardings
                    SET status = 'pending_review',
                        completed_by_new_hire = TRUE,
                        token_used = TRUE,
                        new_hire_ip = %s,
                        new_hire_data = COALESCE(new_hire_data, '{}'::jsonb) || %s::jsonb,
                        updated_at = NOW()
                    WHERE id = %s
                    ''',
                    (ip, json.dumps({'completed_at': datetime.utcnow().isoformat(), 'submitted_notes': payload.get('notes', '')}), onboarding_id),
                )
                _log_audit(cursor, onboarding_id, None, 'new_hire', 'onboarding_completed_by_new_hire', 'employee_onboarding', onboarding_id, {'ip': ip})
                conn.commit()
                detail = _public_onboarding_detail(cursor, onboarding_id)
                return jsonify({'success': True, 'message': 'Onboarding submitted for HR review.', 'data': detail}), 200
            except Exception as e:
                if conn: conn.rollback()
                return jsonify({'success': False, 'message': 'Failed to complete onboarding', 'error': str(e)}), 500
            finally:
                if cursor: cursor.close()
                if conn: conn.close()
        if conn:
            conn.close()


@onboarding_bp.route('/onboardings/<int:onboarding_id>', methods=['GET'])
@token_required
def get_onboarding_detail(current_user_id, current_email, onboarding_id: int):
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)
        detail = _fetch_onboarding_detail(cursor, onboarding_id)
        if not detail:
            return jsonify({'success': False, 'message': 'Onboarding not found'}), 404
        return jsonify({'success': True, 'message': 'Onboarding loaded', 'data': detail}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Failed to load onboarding', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@onboarding_bp.route('/onboardings', methods=['POST'])
@token_required
def create_onboarding(current_user_id, current_email):
    conn = None
    cursor = None
    try:
        payload = request.get_json() or {}
        contact_id = payload.get('contact_id')
        project_id = payload.get('project_id')
        status = (_normalize_text(payload.get('status')) or 'draft').lower()
        supervisor_contact_id = payload.get('supervisor_contact_id')

        if not contact_id:
            return jsonify({'success': False, 'message': 'contact_id is required'}), 400
        if status not in ONBOARDING_STATUS_VALUES:
            return jsonify({'success': False, 'message': 'Invalid onboarding status'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)

        if not _ensure_contact_exists(cursor, int(contact_id)):
            return jsonify({'success': False, 'message': 'Contact not found'}), 404
        if not _ensure_project_exists(cursor, project_id):
            return jsonify({'success': False, 'message': 'Project not found'}), 404
        if supervisor_contact_id and not _ensure_contact_exists(cursor, int(supervisor_contact_id)):
            return jsonify({'success': False, 'message': 'Supervisor contact not found'}), 404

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
                status,
                _parse_date(payload.get('hire_date')),
                _parse_date(payload.get('start_date')),
                _normalize_text(payload.get('position_title')),
                _normalize_text(payload.get('department')),
                supervisor_contact_id,
                _normalize_text(payload.get('notes')),
                current_user_id,
            ),
        )
        onboarding_id = cursor.fetchone().get('id')
        _ensure_default_documents(cursor, onboarding_id)
        _log_audit(cursor, onboarding_id, current_user_id, current_email, 'onboarding_created', 'employee_onboarding', onboarding_id, {'status': status})
        conn.commit()

        detail = _fetch_onboarding_detail(cursor, onboarding_id)
        return jsonify({'success': True, 'message': 'Onboarding created', 'data': detail}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to create onboarding', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@onboarding_bp.route('/onboardings/<int:onboarding_id>', methods=['PUT'])
@token_required
def update_onboarding(current_user_id, current_email, onboarding_id: int):
    conn = None
    cursor = None
    try:
        payload = request.get_json() or {}
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)

        existing = _ensure_onboarding_exists(cursor, onboarding_id)
        if not existing:
            return jsonify({'success': False, 'message': 'Onboarding not found'}), 404

        project_id = payload.get('project_id') if 'project_id' in payload else None
        supervisor_contact_id = payload.get('supervisor_contact_id') if 'supervisor_contact_id' in payload else None
        status = _normalize_text(payload.get('status'))
        if status and status.lower() not in ONBOARDING_STATUS_VALUES:
            return jsonify({'success': False, 'message': 'Invalid onboarding status'}), 400
        if 'project_id' in payload and not _ensure_project_exists(cursor, project_id):
            return jsonify({'success': False, 'message': 'Project not found'}), 404
        if 'supervisor_contact_id' in payload and supervisor_contact_id and not _ensure_contact_exists(cursor, int(supervisor_contact_id)):
            return jsonify({'success': False, 'message': 'Supervisor contact not found'}), 404

        updates = []
        params = []
        field_map = {
            'contact_id': payload.get('contact_id'),
            'project_id': payload.get('project_id'),
            'hire_date': _parse_date(payload.get('hire_date')) if 'hire_date' in payload else None,
            'start_date': _parse_date(payload.get('start_date')) if 'start_date' in payload else None,
            'position_title': _normalize_text(payload.get('position_title')) if 'position_title' in payload else None,
            'department': _normalize_text(payload.get('department')) if 'department' in payload else None,
            'supervisor_contact_id': payload.get('supervisor_contact_id'),
            'notes': _normalize_text(payload.get('notes')) if 'notes' in payload else None,
            'new_hire_reported_at': payload.get('new_hire_reported_at') if 'new_hire_reported_at' in payload else None,
        }
        for field_name, field_value in field_map.items():
            if field_name in payload:
                updates.append(f'{field_name} = %s')
                params.append(field_value)
        if status:
            updates.append('status = %s')
            params.append(status.lower())
        if not updates:
            return jsonify({'success': False, 'message': 'No onboarding fields to update'}), 400

        updates.append('updated_at = NOW()')
        params.append(onboarding_id)
        cursor.execute(
            f'''
            UPDATE employee_onboardings
            SET {', '.join(updates)}
            WHERE id = %s
            RETURNING id
            ''',
            params,
        )
        cursor.fetchone()
        _log_audit(cursor, onboarding_id, current_user_id, current_email, 'onboarding_updated', 'employee_onboarding', onboarding_id, {'fields': list(payload.keys())})
        conn.commit()

        detail = _fetch_onboarding_detail(cursor, onboarding_id)
        return jsonify({'success': True, 'message': 'Onboarding updated', 'data': detail}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to update onboarding', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@onboarding_bp.route('/onboardings/<int:onboarding_id>/documents', methods=['POST'])
@token_required
def upsert_onboarding_document(current_user_id, current_email, onboarding_id: int):
    conn = None
    cursor = None
    try:
        form_payload = request.form.to_dict() if request.form else {}
        json_payload = request.get_json(silent=True) or {}
        payload = {**json_payload, **form_payload}
        document_type = (_normalize_text(payload.get('document_type')) or '').lower()
        status = (_normalize_text(payload.get('status')) or 'pending').lower()
        metadata = _safe_json(payload.get('metadata')) or {}
        notes = _normalize_text(payload.get('notes'))
        signature_data = _normalize_text(payload.get('signature_data'))
        uploaded_file = request.files.get('file')

        if document_type not in DOCUMENT_TYPE_VALUES:
            return jsonify({'success': False, 'message': 'Invalid document_type'}), 400
        if status not in DOCUMENT_STATUS_VALUES:
            return jsonify({'success': False, 'message': 'Invalid document status'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)

        if not _ensure_onboarding_exists(cursor, onboarding_id):
            return jsonify({'success': False, 'message': 'Onboarding not found'}), 404

        file_path = None
        if uploaded_file and uploaded_file.filename:
            onboarding_folder = UPLOAD_ROOT / str(onboarding_id)
            onboarding_folder.mkdir(parents=True, exist_ok=True)
            file_name = f'{document_type}_{uuid4().hex}_{secure_filename(uploaded_file.filename)}'
            target = onboarding_folder / file_name
            uploaded_file.save(target)
            file_path = str(target.relative_to(UPLOAD_ROOT.parent.parent)).replace('\\', '/')
            metadata['original_filename'] = uploaded_file.filename

        completed_at_sql = 'NOW()' if status in {'completed', 'verified'} else 'NULL'
        verified_by = current_user_id if status == 'verified' else None

        cursor.execute(
            f'''
            INSERT INTO onboarding_documents (
                onboarding_id, document_type, file_path, status, completed_at,
                verified_by, signature_data, metadata, notes
            )
            VALUES (%s, %s, %s, %s, {completed_at_sql}, %s, %s, %s::jsonb, %s)
            ON CONFLICT (onboarding_id, document_type) DO UPDATE SET
                file_path = COALESCE(EXCLUDED.file_path, onboarding_documents.file_path),
                status = EXCLUDED.status,
                completed_at = CASE
                    WHEN EXCLUDED.status IN ('completed', 'verified') THEN COALESCE(onboarding_documents.completed_at, NOW())
                    ELSE onboarding_documents.completed_at
                END,
                verified_by = COALESCE(EXCLUDED.verified_by, onboarding_documents.verified_by),
                signature_data = COALESCE(EXCLUDED.signature_data, onboarding_documents.signature_data),
                metadata = COALESCE(onboarding_documents.metadata, '{{}}'::jsonb) || COALESCE(EXCLUDED.metadata, '{{}}'::jsonb),
                notes = COALESCE(EXCLUDED.notes, onboarding_documents.notes)
            RETURNING id, onboarding_id, document_type, file_path, status, completed_at, verified_by, signature_data, metadata, notes
            ''',
            (
                onboarding_id,
                document_type,
                file_path,
                status,
                verified_by,
                signature_data,
                json.dumps(metadata),
                notes,
            ),
        )
        document = cursor.fetchone()
        _update_compliance_tracking(cursor, onboarding_id, document_type, status)
        cursor.execute('UPDATE employee_onboardings SET updated_at = NOW() WHERE id = %s', (onboarding_id,))
        _log_audit(cursor, onboarding_id, current_user_id, current_email, 'document_upserted', 'onboarding_document', document.get('id'), {'document_type': document_type, 'status': status})
        conn.commit()

        return jsonify({'success': True, 'message': 'Onboarding document saved', 'data': _serialize_document(document)}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to save onboarding document', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@onboarding_bp.route('/onboardings/<int:onboarding_id>/documents/<string:doc_type>', methods=['GET'])
@token_required
def get_onboarding_document(current_user_id, current_email, onboarding_id: int, doc_type: str):
    conn = None
    cursor = None
    try:
        normalized_type = (_normalize_text(doc_type) or '').lower()
        if normalized_type not in DOCUMENT_TYPE_VALUES:
            return jsonify({'success': False, 'message': 'Invalid document_type'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)
        cursor.execute(
            '''
            SELECT id, onboarding_id, document_type, file_path, status, completed_at,
                   verified_by, signature_data, metadata, notes
            FROM onboarding_documents
            WHERE onboarding_id = %s AND document_type = %s
            ''',
            (onboarding_id, normalized_type),
        )
        document = cursor.fetchone()
        if not document:
            return jsonify({'success': False, 'message': 'Document not found'}), 404
        return jsonify({'success': True, 'message': 'Document loaded', 'data': _serialize_document(document)}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Failed to load onboarding document', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@onboarding_bp.route('/onboardings/<int:onboarding_id>/sign', methods=['POST'])
@token_required
def sign_onboarding_document(current_user_id, current_email, onboarding_id: int):
    conn = None
    cursor = None
    try:
        payload = request.get_json() or {}
        document_type = (_normalize_text(payload.get('document_type')) or '').lower()
        signature_data = _normalize_text(payload.get('signature_data'))
        metadata = _safe_json(payload.get('metadata')) or {}
        notes = _normalize_text(payload.get('notes'))

        if document_type not in DOCUMENT_TYPE_VALUES:
            return jsonify({'success': False, 'message': 'Invalid document_type'}), 400
        if not signature_data:
            return jsonify({'success': False, 'message': 'signature_data is required'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)

        if not _ensure_onboarding_exists(cursor, onboarding_id):
            return jsonify({'success': False, 'message': 'Onboarding not found'}), 404

        metadata.setdefault('signed_by_user_id', current_user_id)
        metadata.setdefault('signed_by_email', current_email)
        metadata.setdefault('signed_at', datetime.utcnow().isoformat())

        cursor.execute(
            '''
            INSERT INTO onboarding_documents (
                onboarding_id, document_type, status, completed_at,
                signature_data, metadata, notes
            )
            VALUES (%s, %s, 'completed', NOW(), %s, %s::jsonb, %s)
            ON CONFLICT (onboarding_id, document_type) DO UPDATE SET
                status = CASE WHEN onboarding_documents.status = 'verified' THEN onboarding_documents.status ELSE 'completed' END,
                completed_at = COALESCE(onboarding_documents.completed_at, NOW()),
                signature_data = EXCLUDED.signature_data,
                metadata = COALESCE(onboarding_documents.metadata, '{}'::jsonb) || EXCLUDED.metadata,
                notes = COALESCE(EXCLUDED.notes, onboarding_documents.notes)
            RETURNING id, onboarding_id, document_type, file_path, status, completed_at, verified_by, signature_data, metadata, notes
            ''',
            (onboarding_id, document_type, signature_data, json.dumps(metadata), notes),
        )
        document = cursor.fetchone()
        _update_compliance_tracking(cursor, onboarding_id, document_type, document.get('status') or 'completed')
        cursor.execute('UPDATE employee_onboardings SET updated_at = NOW() WHERE id = %s', (onboarding_id,))
        _log_audit(cursor, onboarding_id, current_user_id, current_email, 'document_signed', 'onboarding_document', document.get('id'), {'document_type': document_type})
        conn.commit()

        return jsonify({'success': True, 'message': 'Signature recorded', 'data': _serialize_document(document)}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to record signature', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@onboarding_bp.route('/onboardings/<int:onboarding_id>/forms/mapping', methods=['GET'])
@token_required
def get_onboarding_form_mapping(current_user_id, current_email, onboarding_id: int):
    """Return CRM->form field map and computed prefill values for I-9/W-4/CA DE4."""
    conn = None
    cursor = None
    try:
        form_type = (_normalize_text(request.args.get('form_type')) or 'i9').lower()
        if form_type not in FORM_TYPE_VALUES:
            return jsonify({'success': False, 'message': 'Invalid form_type'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)

        source = _extract_form_source(cursor, onboarding_id)
        if not source:
            return jsonify({'success': False, 'message': 'Onboarding not found'}), 404

        prefill = _build_prefill_values(source, form_type)
        return jsonify({
            'success': True,
            'message': 'Form mapping loaded',
            'data': {
                'form_type': form_type,
                'field_map': FORM_FIELD_MAPS[form_type],
                'prefill': prefill,
            },
        }), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Failed to load form mapping', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@onboarding_bp.route('/onboardings/<int:onboarding_id>/forms/generate', methods=['POST'])
@token_required
def generate_onboarding_prefill_pdf(current_user_id, current_email, onboarding_id: int):
    """Generate fillable PDF worksheet with prefilled values for I-9/W-4/CA DE4."""
    conn = None
    cursor = None
    try:
        payload = request.get_json() or {}
        form_type = (_normalize_text(payload.get('form_type')) or 'i9').lower()
        if form_type not in FORM_TYPE_VALUES:
            return jsonify({'success': False, 'message': 'Invalid form_type'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)

        source = _extract_form_source(cursor, onboarding_id)
        if not source:
            return jsonify({'success': False, 'message': 'Onboarding not found'}), 404

        prefill = _build_prefill_values(source, form_type)

        generated_dir = UPLOAD_ROOT / str(onboarding_id) / 'generated_forms'
        file_name = f'{form_type}_prefill_{datetime.utcnow().strftime("%Y%m%d_%H%M%S")}.pdf'
        file_target = generated_dir / file_name
        _generate_fillable_pdf(form_type, prefill, file_target)
        file_path = str(file_target.relative_to(UPLOAD_ROOT.parent.parent)).replace('\\', '/')

        document_metadata = {
            'generated_form': True,
            'form_type': form_type,
            'mapping_version': 'v1',
            'generated_at': datetime.utcnow().isoformat(),
            'generated_by_user_id': current_user_id,
            'generated_by_email': current_email,
            'field_count': len(FORM_FIELD_MAPS.get(form_type, {})),
            'prefill': prefill,
        }

        cursor.execute(
            '''
            INSERT INTO onboarding_documents (
                onboarding_id, document_type, file_path, status, metadata, notes
            )
            VALUES (%s, %s, %s, 'pending', %s::jsonb, %s)
            ON CONFLICT (onboarding_id, document_type) DO UPDATE SET
                file_path = EXCLUDED.file_path,
                metadata = COALESCE(onboarding_documents.metadata, '{}'::jsonb) || EXCLUDED.metadata,
                notes = COALESCE(EXCLUDED.notes, onboarding_documents.notes)
            RETURNING id, onboarding_id, document_type, file_path, status, completed_at, verified_by, signature_data, metadata, notes
            ''',
            (
                onboarding_id,
                form_type,
                file_path,
                json.dumps(document_metadata),
                f'Auto-generated prefilled {form_type.upper()} worksheet',
            ),
        )
        document = cursor.fetchone()
        cursor.execute('UPDATE employee_onboardings SET updated_at = NOW() WHERE id = %s', (onboarding_id,))
        _log_audit(
            cursor,
            onboarding_id,
            current_user_id,
            current_email,
            'prefill_pdf_generated',
            'onboarding_document',
            document.get('id'),
            {'form_type': form_type, 'file_name': file_name},
        )
        conn.commit()

        return jsonify({
            'success': True,
            'message': f'{form_type.upper()} prefill PDF generated',
            'data': {
                'form_type': form_type,
                'file_name': file_name,
                'download_endpoint': f'/api/onboardings/{onboarding_id}/forms/download/{file_name}',
                'document': _serialize_document(document),
            },
        }), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to generate prefill PDF', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@onboarding_bp.route('/onboardings/<int:onboarding_id>/forms/download/<string:file_name>', methods=['GET'])
@token_required
def download_onboarding_generated_form(current_user_id, current_email, onboarding_id: int, file_name: str):
    """Download a generated onboarding form PDF by filename."""
    safe_name = secure_filename(file_name)
    if not safe_name or not safe_name.lower().endswith('.pdf'):
        return jsonify({'success': False, 'message': 'Invalid file name'}), 400

    target = (UPLOAD_ROOT / str(onboarding_id) / 'generated_forms' / safe_name).resolve()
    expected_root = (UPLOAD_ROOT / str(onboarding_id) / 'generated_forms').resolve()
    if not str(target).startswith(str(expected_root)):
        return jsonify({'success': False, 'message': 'Invalid file path'}), 400
    if not target.exists() or not target.is_file():
        return jsonify({'success': False, 'message': 'File not found'}), 404

    return send_file(str(target), as_attachment=True, download_name=safe_name, mimetype='application/pdf')


@onboarding_bp.route('/onboarding-questions', methods=['GET'])
@token_required
def list_onboarding_questions(current_user_id, current_email):
    conn = None
    cursor = None
    try:
        include_inactive = request.args.get('include_inactive', '').lower() in {'1', 'true', 'yes'}
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)

        query = '''
            SELECT id, question_text, question_type, options, is_required, sort_order, active
            FROM onboarding_questions
        '''
        params: Iterable[Any] = ()
        if not include_inactive:
            query += ' WHERE active = TRUE'
        query += ' ORDER BY sort_order, id'
        cursor.execute(query, params)
        questions = [_serialize_question(row) for row in cursor.fetchall()]
        return jsonify({'success': True, 'message': 'Onboarding questions loaded', 'data': questions}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Failed to load onboarding questions', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@onboarding_bp.route('/onboardings/<int:onboarding_id>/answers', methods=['POST'])
@token_required
def save_onboarding_answers(current_user_id, current_email, onboarding_id: int):
    conn = None
    cursor = None
    try:
        payload = request.get_json() or {}
        answers = payload.get('answers') or []
        if not isinstance(answers, list):
            return jsonify({'success': False, 'message': 'answers must be an array'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        _ensure_onboarding_tables(cursor)

        if not _ensure_onboarding_exists(cursor, onboarding_id):
            return jsonify({'success': False, 'message': 'Onboarding not found'}), 404

        question_ids = []
        for item in answers:
            question_id = item.get('question_id')
            if not question_id:
                return jsonify({'success': False, 'message': 'Each answer requires question_id'}), 400
            question_ids.append(int(question_id))

        if question_ids:
            cursor.execute('SELECT id FROM onboarding_questions WHERE id = ANY(%s)', (question_ids,))
            found = {row.get('id') for row in cursor.fetchall()}
            missing = [question_id for question_id in question_ids if question_id not in found]
            if missing:
                return jsonify({'success': False, 'message': f'Invalid question ids: {missing}'}), 400

            cursor.execute(
                'DELETE FROM onboarding_answers WHERE onboarding_id = %s AND question_id = ANY(%s)',
                (onboarding_id, question_ids),
            )

        saved_rows = []
        for item in answers:
            cursor.execute(
                '''
                INSERT INTO onboarding_answers (
                    onboarding_id, question_id, answer_text, answer_value, answered_at
                )
                VALUES (%s, %s, %s, %s::jsonb, NOW())
                RETURNING id, onboarding_id, question_id, answer_text, answer_value, answered_at
                ''',
                (
                    onboarding_id,
                    item.get('question_id'),
                    _normalize_text(item.get('answer_text')),
                    json.dumps(item.get('answer_value')) if 'answer_value' in item else json.dumps(None),
                ),
            )
            saved_rows.append(_serialize_answer(cursor.fetchone()))

        cursor.execute('UPDATE employee_onboardings SET updated_at = NOW() WHERE id = %s', (onboarding_id,))
        _log_audit(cursor, onboarding_id, current_user_id, current_email, 'answers_saved', 'onboarding_answers', onboarding_id, {'count': len(saved_rows)})
        conn.commit()
        return jsonify({'success': True, 'message': 'Onboarding answers saved', 'data': saved_rows}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to save onboarding answers', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()
