import csv
import io
import json
import os
import secrets
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from uuid import uuid4

from flask import jsonify, request, send_file
from psycopg2.extras import Json
from werkzeug.utils import secure_filename

from core.auth.routes import token_required
from rfps import rfps_bp
from rfps.services import dispatch_rfp_email_batch, render_rfp_invitation_email_html
from utils.db import get_db_connection


UPLOAD_ROOT = Path(__file__).resolve().parent.parent / 'uploads' / 'rfp_attachments'

ALLOWED_VENDOR_TYPES = ('vendor', 'subcontractor', 'supplier', 'other')


RFP_STATUS_VALUES = {'DRAFT', 'SENT', 'IN_REVIEW', 'AWARDED', 'CLOSED'}
VENDOR_STATUS_VALUES = {'not_sent', 'sent', 'responded'}
RETRY_STATUS_VALUES = {'pending', 'processing', 'sent', 'failed'}
PROJECT_SPEC_VENDOR_STATUS_VALUES = {'approved', 'preferred', 'disqualified'}


def _column_exists(cursor, table_name: str, column_name: str) -> bool:
    cursor.execute(
        '''
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = %s AND column_name = %s
        ''',
        (table_name, column_name),
    )
    return cursor.fetchone() is not None


def ensure_rfps_tables() -> None:
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS rfps (
                    id SERIAL PRIMARY KEY,
                    project_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
                    title VARCHAR(255) NOT NULL,
                    description TEXT,
                    due_date TIMESTAMP NOT NULL,
                    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
                    internal_notes TEXT,
                    created_by INTEGER REFERENCES users(id),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            if not _column_exists(cur, 'rfps', 'internal_notes'):
                cur.execute('ALTER TABLE rfps ADD COLUMN internal_notes TEXT')
            if not _column_exists(cur, 'rfps', 'project_id'):
                cur.execute('ALTER TABLE rfps ADD COLUMN project_id INTEGER REFERENCES leads(id) ON DELETE SET NULL')

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS rfp_line_items (
                    id SERIAL PRIMARY KEY,
                    rfp_id INTEGER NOT NULL REFERENCES rfps(id) ON DELETE CASCADE,
                    description TEXT NOT NULL,
                    quantity NUMERIC(14, 3) NOT NULL DEFAULT 0,
                    specifications TEXT,
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS rfp_vendors (
                    id SERIAL PRIMARY KEY,
                    rfp_id INTEGER NOT NULL REFERENCES rfps(id) ON DELETE CASCADE,
                    vendor_company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
                    contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
                    token VARCHAR(255) NOT NULL UNIQUE,
                    status VARCHAR(20) NOT NULL DEFAULT 'not_sent',
                    sent_at TIMESTAMP,
                    responded_at TIMESTAMP,
                    contact_email VARCHAR(255),
                    last_email_error TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(rfp_id, vendor_company_id)
                )
                '''
            )
            if not _column_exists(cur, 'rfp_vendors', 'contact_id'):
                cur.execute('ALTER TABLE rfp_vendors ADD COLUMN contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL')

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS vendor_quotes (
                    id SERIAL PRIMARY KEY,
                    rfp_id INTEGER NOT NULL REFERENCES rfps(id) ON DELETE CASCADE,
                    rfp_vendor_id INTEGER NOT NULL REFERENCES rfp_vendors(id) ON DELETE CASCADE,
                    total_price NUMERIC(14, 2) NOT NULL DEFAULT 0,
                    lead_time VARCHAR(100),
                    notes TEXT,
                    attachment_url TEXT,
                    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(rfp_vendor_id)
                )
                '''
            )

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS vendor_quote_items (
                    id SERIAL PRIMARY KEY,
                    vendor_quote_id INTEGER NOT NULL REFERENCES vendor_quotes(id) ON DELETE CASCADE,
                    rfp_line_item_id INTEGER NOT NULL REFERENCES rfp_line_items(id) ON DELETE CASCADE,
                    unit_price NUMERIC(14, 4) NOT NULL DEFAULT 0,
                    total_price NUMERIC(14, 2) NOT NULL DEFAULT 0,
                    lead_time VARCHAR(100),
                    notes TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(vendor_quote_id, rfp_line_item_id)
                )
                '''
            )

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS rfp_audit_logs (
                    id SERIAL PRIMARY KEY,
                    rfp_id INTEGER REFERENCES rfps(id) ON DELETE CASCADE,
                    actor_user_id INTEGER REFERENCES users(id),
                    actor_email VARCHAR(255),
                    action VARCHAR(80) NOT NULL,
                    metadata JSONB,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS rfp_email_retry_queue (
                    id SERIAL PRIMARY KEY,
                    rfp_id INTEGER NOT NULL REFERENCES rfps(id) ON DELETE CASCADE,
                    rfp_vendor_id INTEGER NOT NULL REFERENCES rfp_vendors(id) ON DELETE CASCADE,
                    to_email VARCHAR(255) NOT NULL,
                    subject VARCHAR(255) NOT NULL,
                    html_body TEXT NOT NULL,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    last_error TEXT,
                    status VARCHAR(20) NOT NULL DEFAULT 'pending',
                    next_retry_at TIMESTAMP,
                    last_attempt_at TIMESTAMP,
                    sent_at TIMESTAMP,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(rfp_vendor_id)
                )
                '''
            )

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS project_spec_vendors (
                    id SERIAL PRIMARY KEY,
                    project_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
                    project_job_cost_code_id INTEGER NOT NULL REFERENCES project_job_cost_codes(id) ON DELETE CASCADE,
                    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
                    approved_at TIMESTAMPTZ DEFAULT NOW(),
                    status VARCHAR(20) DEFAULT 'approved' CHECK (status IN ('approved', 'preferred', 'disqualified')),
                    notes TEXT,
                    created_by INTEGER REFERENCES users(id),
                    UNIQUE(project_job_cost_code_id, contact_id)
                )
                '''
            )

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS rfp_vendor_quote_items (
                    id SERIAL PRIMARY KEY,
                    rfp_id INTEGER NOT NULL REFERENCES rfps(id) ON DELETE CASCADE,
                    rfp_line_item_id INTEGER NOT NULL REFERENCES rfp_line_items(id) ON DELETE CASCADE,
                    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
                    unit_price NUMERIC(14,4),
                    quantity NUMERIC(14,4) DEFAULT 1,
                    total_price NUMERIC(14,4) GENERATED ALWAYS AS (COALESCE(unit_price, 0) * COALESCE(quantity, 0)) STORED,
                    lead_time_days INTEGER,
                    notes TEXT,
                    is_no_bid BOOLEAN DEFAULT FALSE,
                    received_at TIMESTAMPTZ DEFAULT NOW(),
                    entered_by INTEGER REFERENCES users(id),
                    UNIQUE(rfp_line_item_id, contact_id)
                )
                '''
            )

            cur.execute('CREATE INDEX IF NOT EXISTS idx_rfps_status ON rfps(status)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_rfps_due_date ON rfps(due_date)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_rfps_project_id ON rfps(project_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_rfp_line_items_rfp_id ON rfp_line_items(rfp_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_rfp_vendors_rfp_id ON rfp_vendors(rfp_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_rfp_vendors_status ON rfp_vendors(status)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_vendor_quotes_rfp_id ON vendor_quotes(rfp_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_vendor_quote_items_quote_id ON vendor_quote_items(vendor_quote_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_rfp_audit_logs_rfp_id ON rfp_audit_logs(rfp_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_rfp_retry_queue_status ON rfp_email_retry_queue(status)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_rfp_retry_queue_next_retry_at ON rfp_email_retry_queue(next_retry_at)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_project_spec_vendors_project ON project_spec_vendors(project_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_rfp_vendor_quote_items_rfp ON rfp_vendor_quote_items(rfp_id)')

        conn.commit()
        print('rfp tables ensured')
    except Exception as exc:
        print(f'Error ensuring rfp tables: {exc}')
    finally:
        if conn:
            conn.close()


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _parse_due_date(value: Any) -> Optional[datetime]:
    if not value:
        return None
    if isinstance(value, datetime):
        return value
    if isinstance(value, date):
        return datetime.combine(value, datetime.min.time())
    text = str(value).strip()
    if not text:
        return None
    if text.endswith('Z'):
        text = text[:-1] + '+00:00'
    try:
        parsed = datetime.fromisoformat(text)
        return parsed
    except Exception:
        return None


def _serialize_rfp(row) -> Dict[str, Any]:
    return {
        'id': row[0],
        'title': row[1],
        'description': row[2],
        'due_date': row[3].isoformat() if row[3] else None,
        'status': row[4],
        'internal_notes': row[5],
        'created_by': row[6],
        'created_at': row[7].isoformat() if row[7] else None,
        'updated_at': row[8].isoformat() if row[8] else None,
        'responses_count': int(row[9] or 0),
        'vendors_count': int(row[10] or 0),
        'project_id': row[11] if len(row) > 11 else None,
    }


def _coerce_status(value: Any, fallback: str = 'DRAFT') -> str:
    status = str(value or fallback).strip().upper()
    return status if status in RFP_STATUS_VALUES else fallback


def _coerce_vendor_status(value: Any, fallback: str = 'not_sent') -> str:
    status = str(value or fallback).strip().lower()
    return status if status in VENDOR_STATUS_VALUES else fallback


def _normalize_line_items(payload_items: Any) -> List[Dict[str, Any]]:
    if not isinstance(payload_items, list):
        return []

    cleaned: List[Dict[str, Any]] = []
    for idx, raw in enumerate(payload_items):
        if not isinstance(raw, dict):
            continue
        desc = str(raw.get('description') or '').strip()
        if not desc:
            continue
        try:
            qty = float(raw.get('quantity') or 0)
        except Exception:
            qty = 0
        cleaned.append(
            {
                'description': desc,
                'quantity': max(qty, 0),
                'specifications': (raw.get('specifications') or raw.get('specs') or '').strip() or None,
                'sort_order': idx,
            }
        )
    return cleaned


def _normalize_text(value: Any) -> str:
    if value is None:
        return ''
    return str(value).strip()


def _to_float(value: Any, default: float = 0.0) -> float:
    try:
        return float(value)
    except Exception:
        return default


def _to_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except Exception:
        return default


def _to_optional_int(value: Any) -> Optional[int]:
    if value is None or value == '':
        return None
    try:
        parsed = int(value)
    except Exception:
        return None
    return parsed


def _to_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    text = str(value or '').strip().lower()
    return text in {'1', 'true', 'yes', 'y', 'on'}


def _coerce_project_spec_vendor_status(value: Any, fallback: str = 'approved') -> str:
    status = str(value or fallback).strip().lower()
    return status if status in PROJECT_SPEC_VENDOR_STATUS_VALUES else fallback


def _get_selected_project_job_cost_codes(cur, project_id: int) -> List[Dict[str, Any]]:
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


def _validate_line_item_specifications_for_project(cur, project_id: Optional[int], line_items: List[Dict[str, Any]]) -> Optional[str]:
    if not project_id:
        return None

    selected_codes = _get_selected_project_job_cost_codes(cur, project_id)
    if not selected_codes:
        return 'No selected project job cost codes found. Select project job cost codes first.'

    valid_codes = {_normalize_text(item.get('code')) for item in selected_codes if _normalize_text(item.get('code'))}
    if not valid_codes:
        return 'No valid job cost code values found for project.'

    for idx, item in enumerate(line_items):
        spec = _normalize_text(item.get('specifications'))
        if not spec:
            return f'Line item #{idx + 1} specification is required and must be a selected project job cost code.'
        if spec not in valid_codes:
            return f'Line item #{idx + 1} specification must match a selected project job cost code.'

    return None


def _normalize_vendor_ids(value: Any) -> List[int]:
    if not isinstance(value, list):
        return []
    ids: List[int] = []
    for raw in value:
        try:
            v = int(raw)
        except Exception:
            continue
        if v > 0 and v not in ids:
            ids.append(v)
    return ids


def _normalize_vendor_recipients(value: Any) -> Dict[int, Dict[str, Any]]:
    recipients: Dict[int, Dict[str, Any]] = {}

    def _add(vendor_id_raw: Any, raw: Any) -> None:
        try:
            vendor_id = int(vendor_id_raw)
        except Exception:
            return
        if vendor_id <= 0 or not isinstance(raw, dict):
            return

        contact_id = raw.get('contact_id') or raw.get('contactId')
        try:
            parsed_contact_id = int(contact_id) if contact_id is not None else None
        except Exception:
            parsed_contact_id = None

        recipients[vendor_id] = {
            'contact_id': parsed_contact_id if parsed_contact_id and parsed_contact_id > 0 else None,
            'email': (raw.get('email') or raw.get('contact_email') or '').strip() or None,
            'name': (raw.get('name') or raw.get('contact_name') or '').strip() or None,
        }

    if isinstance(value, dict):
        for k, v in value.items():
            _add(k, v)
    elif isinstance(value, list):
        for item in value:
            if not isinstance(item, dict):
                continue
            _add(item.get('vendor_id') or item.get('vendorId'), item)

    return recipients


def _full_name(first_name: Any, last_name: Any) -> str:
    first = (first_name or '').strip()
    last = (last_name or '').strip()
    return f'{first} {last}'.strip()


def _resolve_vendor_recipient(cur, vendor_company_id: int, recipient: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    cur.execute('SELECT email FROM companies WHERE id = %s', (vendor_company_id,))
    company_row = cur.fetchone()
    company_email = (company_row[0] if company_row else None)

    selected_contact_id = recipient.get('contact_id') if recipient else None
    selected_email = (recipient.get('email') or '').strip() if recipient else ''
    selected_name = (recipient.get('name') or '').strip() if recipient else ''

    if selected_contact_id:
        cur.execute(
            '''
            SELECT id, first_name, last_name, email
            FROM contacts
            WHERE id = %s
              AND company_id = %s
              AND is_active = TRUE
            LIMIT 1
            ''',
            (selected_contact_id, vendor_company_id),
        )
        contact = cur.fetchone()
        if contact and (contact[3] or '').strip():
            return {
                'contact_id': int(contact[0]),
                'contact_email': (contact[3] or '').strip(),
                'contact_name': _full_name(contact[1], contact[2]) or selected_name or None,
            }

    if selected_email:
        cur.execute(
            '''
            SELECT id, first_name, last_name, email
            FROM contacts
            WHERE company_id = %s
              AND is_active = TRUE
              AND LOWER(COALESCE(email, '')) = LOWER(%s)
            ORDER BY is_employee DESC, updated_at DESC, id DESC
            LIMIT 1
            ''',
            (vendor_company_id, selected_email),
        )
        by_email = cur.fetchone()
        if by_email:
            return {
                'contact_id': int(by_email[0]),
                'contact_email': (by_email[3] or '').strip(),
                'contact_name': _full_name(by_email[1], by_email[2]) or selected_name or None,
            }
        return {
            'contact_id': None,
            'contact_email': selected_email,
            'contact_name': selected_name or None,
        }

    cur.execute(
        '''
        SELECT id, first_name, last_name, email
        FROM contacts
        WHERE company_id = %s
          AND is_active = TRUE
          AND COALESCE(email, '') <> ''
        ORDER BY is_employee DESC, updated_at DESC, id DESC
        LIMIT 1
        ''',
        (vendor_company_id,),
    )
    preferred = cur.fetchone()
    if preferred:
        return {
            'contact_id': int(preferred[0]),
            'contact_email': (preferred[3] or '').strip(),
            'contact_name': _full_name(preferred[1], preferred[2]) or None,
        }

    return {
        'contact_id': None,
        'contact_email': (company_email or '').strip() or None,
        'contact_name': None,
    }


def _filter_allowed_vendor_ids(cur, vendor_ids: List[int]) -> List[int]:
    if not vendor_ids:
        return []
    cur.execute(
        '''
        SELECT id
        FROM companies
        WHERE id = ANY(%s)
          AND is_active = TRUE
          AND company_type = ANY(%s)
        ''',
        (vendor_ids, list(ALLOWED_VENDOR_TYPES)),
    )
    rows = cur.fetchall()
    allowed = {int(r[0]) for r in rows}
    return [vendor_id for vendor_id in vendor_ids if vendor_id in allowed]


def _generate_unique_vendor_token(cur) -> str:
    """Generate a token guaranteed not to collide with existing vendor links."""
    attempts = 0
    while attempts < 10:
        attempts += 1
        token = secrets.token_urlsafe(32)
        cur.execute('SELECT 1 FROM rfp_vendors WHERE token = %s LIMIT 1', (token,))
        if not cur.fetchone():
            return token
    raise RuntimeError('Unable to generate unique RFP vendor token after multiple attempts')


def _build_public_link(token: str) -> str:
    base = os.getenv('FRONTEND_BASE_URL', 'http://localhost:3000').rstrip('/')
    return f'{base}/rfp/submit/{token}'


def _company_profile() -> Dict[str, str]:
    return {
        'name': os.getenv('COMPANY_NAME', 'USIS CRM'),
        'address_line1': os.getenv('COMPANY_ADDRESS_LINE1', '123 Construction Way'),
        'address_line2': os.getenv('COMPANY_ADDRESS_LINE2', 'Modesto, CA 95350'),
        'phone': os.getenv('COMPANY_PHONE', '(209) 555-0100'),
        'email': os.getenv('COMPANY_EMAIL', 'info@usiscrm.com'),
        'website': os.getenv('COMPANY_WEBSITE', 'www.usiscrm.com'),
        'brand_primary': os.getenv('COMPANY_BRAND_PRIMARY', '#111827'),
        'brand_accent': os.getenv('COMPANY_BRAND_ACCENT', '#B8860B'),
    }


def _log_audit(conn, rfp_id: Optional[int], actor_user_id: Optional[int], actor_email: Optional[str], action: str, metadata: Optional[Dict[str, Any]] = None) -> None:
    with conn.cursor() as cur:
        cur.execute(
            '''
            INSERT INTO rfp_audit_logs (rfp_id, actor_user_id, actor_email, action, metadata)
            VALUES (%s, %s, %s, %s, %s)
            ''',
            (rfp_id, actor_user_id, actor_email, action, Json(metadata or {})),
        )


def _enqueue_retry_email(
    cur,
    *,
    rfp_id: int,
    rfp_vendor_id: int,
    to_email: str,
    subject: str,
    html_body: str,
    last_error: Optional[str],
    attempts_increment: bool = True,
) -> None:
    cur.execute(
        '''
        INSERT INTO rfp_email_retry_queue (
            rfp_id, rfp_vendor_id, to_email, subject, html_body,
            attempts, last_error, status, next_retry_at,
            last_attempt_at, updated_at
        )
        VALUES (
            %s, %s, %s, %s, %s,
            %s, %s, 'pending', CURRENT_TIMESTAMP + INTERVAL '5 minutes',
            CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        )
        ON CONFLICT (rfp_vendor_id)
        DO UPDATE SET
            to_email = EXCLUDED.to_email,
            subject = EXCLUDED.subject,
            html_body = EXCLUDED.html_body,
            attempts = CASE WHEN %s THEN rfp_email_retry_queue.attempts + 1 ELSE rfp_email_retry_queue.attempts END,
            last_error = EXCLUDED.last_error,
            status = 'pending',
            next_retry_at = CURRENT_TIMESTAMP + INTERVAL '5 minutes',
            last_attempt_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        ''',
        (
            rfp_id,
            rfp_vendor_id,
            to_email,
            subject,
            html_body,
            1 if attempts_increment else 0,
            last_error,
            attempts_increment,
        ),
    )


def _mark_retry_sent(cur, rfp_vendor_id: int) -> None:
    cur.execute(
        '''
        UPDATE rfp_email_retry_queue
        SET status = 'sent',
            last_error = NULL,
            sent_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE rfp_vendor_id = %s
        ''',
        (rfp_vendor_id,),
    )


def _collect_retry_candidates(cur, rfp_id: Optional[int] = None, failed_only: bool = False) -> List[Dict[str, Any]]:
    cur.execute(
        '''
        SELECT
            rv.id,
            rv.rfp_id,
            rv.vendor_company_id,
            rv.token,
            COALESCE(rv.contact_email, c.email) AS to_email,
            c.company_name,
            q.subject,
            q.html_body,
            q.status,
            q.next_retry_at,
            q.last_error,
            q.attempts,
            r.title,
            r.due_date
        FROM rfp_vendors rv
        JOIN rfps r ON r.id = rv.rfp_id
        JOIN companies c ON c.id = rv.vendor_company_id
        LEFT JOIN rfp_email_retry_queue q ON q.rfp_vendor_id = rv.id
        WHERE (%s IS NULL OR rv.rfp_id = %s)
          AND (
            (%s = TRUE AND rv.status = 'not_sent' AND COALESCE(rv.last_email_error, '') <> '')
            OR
            (q.status = 'pending' AND (q.next_retry_at IS NULL OR q.next_retry_at <= CURRENT_TIMESTAMP))
          )
        ORDER BY rv.id ASC
        ''',
        (rfp_id, rfp_id, failed_only),
    )

    rows = cur.fetchall()
    candidates: List[Dict[str, Any]] = []
    for row in rows:
        due_date = row[13]
        if due_date and _now_utc().replace(tzinfo=None) > due_date:
            continue
        candidates.append(
            {
                'rfp_vendor_id': int(row[0]),
                'rfp_id': int(row[1]),
                'vendor_id': int(row[2]),
                'token': row[3] or secrets.token_urlsafe(32),
                'to_email': (row[4] or '').strip(),
                'company_name': row[5],
                'subject': row[6],
                'html_body': row[7],
                'queue_status': row[8],
                'queue_last_error': row[10],
                'queue_attempts': int(row[11] or 0),
                'rfp_title': row[12],
            }
        )
    return candidates


def _fetch_rfp_quote_items(cur, rfp_id: int) -> List[Dict[str, Any]]:
    cur.execute(
        '''
        SELECT
            rqi.id,
            rqi.rfp_line_item_id,
            li.description,
            li.quantity AS line_item_quantity,
            li.specifications,
            li.sort_order,
            rqi.contact_id,
            ct.first_name,
            ct.last_name,
            ct.email,
            ct.company_id,
            c.company_name,
            rqi.unit_price,
            rqi.quantity,
            rqi.total_price,
            rqi.lead_time_days,
            rqi.notes,
            rqi.is_no_bid,
            rqi.received_at
        FROM rfp_vendor_quote_items rqi
        JOIN rfp_line_items li ON li.id = rqi.rfp_line_item_id
        JOIN contacts ct ON ct.id = rqi.contact_id
        LEFT JOIN companies c ON c.id = ct.company_id
        WHERE rqi.rfp_id = %s
        ORDER BY li.sort_order ASC, li.id ASC, c.company_name ASC, ct.last_name ASC, ct.first_name ASC
        ''',
        (rfp_id,),
    )
    rows = cur.fetchall() or []
    results: List[Dict[str, Any]] = []
    for row in rows:
        results.append(
            {
                'id': int(row[0]),
                'rfp_line_item_id': int(row[1]),
                'line_item_description': row[2],
                'line_item_quantity': _to_float(row[3]),
                'line_item_specifications': row[4],
                'line_item_sort_order': _to_int(row[5]),
                'contact_id': int(row[6]),
                'contact_name': _full_name(row[7], row[8]) or row[9] or 'Unknown Contact',
                'contact_email': row[9],
                'vendor_company_id': _to_optional_int(row[10]),
                'vendor_company_name': row[11],
                'unit_price': _to_float(row[12]),
                'quantity': _to_float(row[13]),
                'total_price': _to_float(row[14]),
                'lead_time_days': _to_optional_int(row[15]),
                'notes': row[16],
                'is_no_bid': bool(row[17]),
                'received_at': row[18].isoformat() if row[18] else None,
            }
        )
    return results


def _build_rfp_comparison_from_quote_items(detail: Dict[str, Any], quote_items: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not quote_items:
        return None

    line_items = detail.get('line_items') or []
    line_sort: Dict[int, int] = {int(li.get('id')): idx for idx, li in enumerate(line_items)}

    vendor_map: Dict[int, Dict[str, Any]] = {}
    line_map: Dict[int, Dict[str, Any]] = {}

    for qi in quote_items:
        company_id = _to_optional_int(qi.get('vendor_company_id'))
        if not company_id:
            company_id = -1 * int(qi['contact_id'])
        vendor_name = qi.get('vendor_company_name') or qi.get('contact_name') or 'Vendor'

        vendor_map.setdefault(
            company_id,
            {
                'vendor_id': company_id,
                'vendor_name': vendor_name,
                'total_price': 0.0,
                'quote_count': 0,
                'no_bid_count': 0,
            },
        )

        line_id = int(qi['rfp_line_item_id'])
        line_entry = line_map.setdefault(
            line_id,
            {
                'line_item_id': line_id,
                'description': qi.get('line_item_description') or '',
                'quantity': _to_float(qi.get('line_item_quantity')),
                'specifications': qi.get('line_item_specifications'),
                'quotes': [],
            },
        )

        total = _to_float(qi.get('total_price'))
        is_no_bid = bool(qi.get('is_no_bid'))
        quote_payload = {
            'vendor_id': company_id,
            'vendor_name': vendor_name,
            'contact_id': int(qi['contact_id']),
            'contact_name': qi.get('contact_name'),
            'unit_price': _to_float(qi.get('unit_price')),
            'quantity': _to_float(qi.get('quantity')),
            'total_price': total,
            'lead_time_days': qi.get('lead_time_days'),
            'notes': qi.get('notes'),
            'is_no_bid': is_no_bid,
            'received_at': qi.get('received_at'),
            'status': 'responded',
        }
        line_entry['quotes'].append(quote_payload)

        vendor_agg = vendor_map[company_id]
        vendor_agg['quote_count'] += 1
        if is_no_bid:
            vendor_agg['no_bid_count'] += 1
        else:
            vendor_agg['total_price'] += total

    sorted_line_items = sorted(
        line_map.values(),
        key=lambda x: (line_sort.get(int(x['line_item_id']), 10_000), int(x['line_item_id'])),
    )

    for line in sorted_line_items:
        priced = [
            _to_float(q.get('total_price'))
            for q in line['quotes']
            if not q.get('is_no_bid') and _to_float(q.get('total_price')) > 0
        ]
        line['lowest_total_price'] = min(priced) if priced else None
        line['highest_total_price'] = max(priced) if priced else None

    summary = sorted(vendor_map.values(), key=lambda x: x['total_price'] if x['total_price'] > 0 else float('inf'))
    totals = [v['total_price'] for v in summary if v['total_price'] > 0]
    stats = {
        'quotes_received': len(quote_items),
        'vendors_quoted': len(summary),
        'average_total': round(sum(totals) / len(totals), 2) if totals else 0,
        'min_total': round(min(totals), 2) if totals else 0,
        'max_total': round(max(totals), 2) if totals else 0,
    }

    return {
        'rfp': detail,
        'summary': summary,
        'line_items': sorted_line_items,
        'statistics': stats,
    }


@rfps_bp.route('/vendors/search', methods=['GET'])
@token_required
def search_vendors(current_user_id, current_email):
    conn = None
    try:
        q = (request.args.get('q') or '').strip().lower()
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, company_name, company_type, email, phone
                FROM companies
                WHERE is_active = TRUE
                                    AND company_type = ANY(%s)
                  AND (%s = '' OR LOWER(company_name) LIKE %s OR LOWER(COALESCE(email, '')) LIKE %s)
                ORDER BY company_name ASC
                LIMIT 100
                ''',
                                (list(ALLOWED_VENDOR_TYPES), q, f'%{q}%', f'%{q}%'),
            )
            rows = cur.fetchall()

            vendor_ids = [int(row[0]) for row in rows]
            contacts_by_company: Dict[int, List[Dict[str, Any]]] = {}
            if vendor_ids:
                cur.execute(
                    '''
                    SELECT id, company_id, first_name, last_name, email, job_title, is_employee
                    FROM contacts
                    WHERE company_id = ANY(%s)
                      AND is_active = TRUE
                      AND COALESCE(email, '') <> ''
                    ORDER BY company_id ASC, is_employee DESC, first_name ASC, last_name ASC, id ASC
                    ''',
                    (vendor_ids,),
                )
                for c in cur.fetchall():
                    company_id = int(c[1])
                    contacts_by_company.setdefault(company_id, []).append(
                        {
                            'id': int(c[0]),
                            'name': _full_name(c[2], c[3]) or (c[4] or ''),
                            'email': c[4],
                            'job_title': c[5],
                            'is_employee': bool(c[6]),
                        }
                    )

        vendors = [
            {
                'id': row[0],
                'company_name': row[1],
                'company_type': row[2],
                'email': row[3],
                'phone': row[4],
                'contacts': contacts_by_company.get(int(row[0]), []),
            }
            for row in rows
        ]
        return jsonify({'success': True, 'data': vendors}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error searching vendors', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@rfps_bp.route('', methods=['GET'])
@token_required
def list_rfps(current_user_id, current_email):
    conn = None
    try:
        status = (request.args.get('status') or '').strip().upper()
        search = (request.args.get('q') or '').strip().lower()
        project_id_raw = request.args.get('project_id')
        project_id = int(project_id_raw) if project_id_raw and project_id_raw.isdigit() else None
        conn = get_db_connection()

        sql = '''
            SELECT
                r.id,
                r.title,
                r.description,
                r.due_date,
                r.status,
                r.internal_notes,
                r.created_by,
                r.created_at,
                r.updated_at,
                COALESCE(vc.responded_count, 0) AS responses_count,
                COALESCE(vc.vendor_count, 0) AS vendors_count,
                r.project_id
            FROM rfps r
            LEFT JOIN (
                SELECT
                    rv.rfp_id,
                    COUNT(*) AS vendor_count,
                    COUNT(*) FILTER (WHERE rv.status = 'responded') AS responded_count
                FROM rfp_vendors rv
                GROUP BY rv.rfp_id
            ) vc ON vc.rfp_id = r.id
            WHERE (%s = '' OR r.status = %s)
              AND (%s = '' OR LOWER(r.title) LIKE %s OR LOWER(COALESCE(r.description, '')) LIKE %s)
              AND (%s IS NULL OR r.project_id = %s)
            ORDER BY r.created_at DESC
        '''

        with conn.cursor() as cur:
            cur.execute(sql, (status, status, search, f'%{search}%', f'%{search}%', project_id, project_id))
            rows = cur.fetchall()

        return jsonify({'success': True, 'data': [_serialize_rfp(row) for row in rows]}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error fetching RFP list', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@rfps_bp.route('/projects/<int:project_id>/takeoffs', methods=['GET'])
@token_required
def list_project_takeoffs_for_rfp(current_user_id, current_email, project_id: int):
    conn = None
    try:
        estimate_id_raw = request.args.get('estimate_id')
        estimate_id = int(estimate_id_raw) if estimate_id_raw and str(estimate_id_raw).isdigit() else None
        search = (request.args.get('q') or '').strip().lower()

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id
                FROM (
                    SELECT id FROM projects WHERE id = %s
                    UNION
                    SELECT id FROM leads WHERE id = %s
                ) known_projects
                LIMIT 1
                ''',
                (project_id, project_id),
            )
            if not cur.fetchone():
                return jsonify({'success': False, 'message': 'Project not found'}), 404

            params: List[Any] = [project_id, project_id, estimate_id, estimate_id, search, f'%{search}%']
            cur.execute(
                '''
                SELECT
                    ti.id,
                    ti.drawing_id,
                    d.sheet_number,
                    d.title,
                    ti.estimate_id,
                    e.estimate_number,
                    COALESCE(NULLIF(e.title, ''), '') AS estimate_title,
                    ti.type,
                    ti.quantity,
                    ti.unit,
                    ti.description,
                    ti.page_number,
                    jcc.code AS specification_code,
                    jcc.title AS specification_title
                FROM takeoff_items ti
                JOIN drawings d ON d.id = ti.drawing_id
                LEFT JOIN estimates e ON e.id = ti.estimate_id
                LEFT JOIN project_job_cost_codes pjcc ON pjcc.id = ti.job_cost_code_id
                LEFT JOIN job_cost_codes jcc ON jcc.id = pjcc.job_cost_code_id
                                WHERE (
                                                ti.project_id = %s
                                                OR (ti.project_id IS NULL AND d.project_id = %s)
                                            )
                                    AND (%s IS NULL OR ti.estimate_id = %s)
                  AND (
                        %s = ''
                        OR LOWER(COALESCE(ti.description, '')) LIKE %s
                        OR LOWER(COALESCE(d.sheet_number, '')) LIKE %s
                        OR LOWER(COALESCE(d.title, '')) LIKE %s
                                                OR LOWER(COALESCE(jcc.code, '')) LIKE %s
                      )
                ORDER BY COALESCE(d.sheet_number, ''), ti.page_number, ti.id
                ''',
                params + [f'%{search}%', f'%{search}%', f'%{search}%'],
            )
            rows = cur.fetchall()

        data = []
        for row in rows:
            estimate_number = row[5]
            estimate_title = row[6]
            estimate_label = None
            if row[4]:
                estimate_label = f"{estimate_number or row[4]}"
                if estimate_title:
                    estimate_label = f"{estimate_label} — {estimate_title}"

            spec_code = row[12]
            spec_title = row[13]

            data.append(
                {
                    'id': int(row[0]),
                    'drawing_id': int(row[1]),
                    'drawing_sheet_number': row[2],
                    'drawing_title': row[3],
                    'estimate_id': int(row[4]) if row[4] else None,
                    'estimate_label': estimate_label,
                    'type': row[7],
                    'quantity': float(row[8] or 0),
                    'unit': row[9],
                    'description': row[10],
                    'page_number': int(row[11] or 1),
                    'specifications': spec_code,
                    'specifications_label': f"{spec_code} — {spec_title}" if spec_code and spec_title else spec_code,
                }
            )

        return jsonify({'success': True, 'data': data, 'count': len(data)}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading project takeoffs', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


def _get_rfp_detail(cur, rfp_id: int) -> Optional[Dict[str, Any]]:
    cur.execute(
        '''
        SELECT
            r.id,
            r.title,
            r.description,
            r.due_date,
            r.status,
            r.internal_notes,
            r.created_by,
            r.created_at,
            r.updated_at,
            COALESCE(vc.responded_count, 0) AS responses_count,
            COALESCE(vc.vendor_count, 0) AS vendors_count,
            r.project_id
        FROM rfps r
        LEFT JOIN (
            SELECT
                rv.rfp_id,
                COUNT(*) AS vendor_count,
                COUNT(*) FILTER (WHERE rv.status = 'responded') AS responded_count
            FROM rfp_vendors rv
            GROUP BY rv.rfp_id
        ) vc ON vc.rfp_id = r.id
        WHERE r.id = %s
        ''',
        (rfp_id,),
    )
    row = cur.fetchone()
    if not row:
        return None

    detail = _serialize_rfp(row)

    cur.execute(
        '''
        SELECT id, description, quantity, specifications, sort_order
        FROM rfp_line_items
        WHERE rfp_id = %s
        ORDER BY sort_order ASC, id ASC
        ''',
        (rfp_id,),
    )
    detail['line_items'] = [
        {
            'id': li[0],
            'description': li[1],
            'quantity': float(li[2] or 0),
            'specifications': li[3],
            'sort_order': li[4],
        }
        for li in cur.fetchall()
    ]

    cur.execute(
        '''
        SELECT
            rv.id,
            rv.vendor_company_id,
            rv.contact_id,
            rv.status,
            rv.sent_at,
            rv.responded_at,
            rv.contact_email,
            rv.token,
            c.company_name,
            c.company_type,
            c.email,
            ct.first_name,
            ct.last_name,
            vq.total_price,
            vq.lead_time,
            vq.notes,
            vq.attachment_url,
            vq.submitted_at
        FROM rfp_vendors rv
        JOIN companies c ON c.id = rv.vendor_company_id
        LEFT JOIN contacts ct ON ct.id = rv.contact_id
        LEFT JOIN vendor_quotes vq ON vq.rfp_vendor_id = rv.id
        WHERE rv.rfp_id = %s
        ORDER BY c.company_name ASC
        ''',
        (rfp_id,),
    )
    detail['vendors'] = [
        {
            'rfp_vendor_id': v[0],
            'vendor_id': v[1],
            'contact_id': v[2],
            'status': v[3],
            'sent_at': v[4].isoformat() if v[4] else None,
            'responded_at': v[5].isoformat() if v[5] else None,
            'contact_email': v[6] or v[10],
            'token': v[7],
            'company_name': v[8],
            'company_type': v[9],
            'contact_name': _full_name(v[11], v[12]) or None,
            'total_price': float(v[13] or 0),
            'lead_time': v[14],
            'notes': v[15],
            'attachment_url': v[16],
            'submitted_at': v[17].isoformat() if v[17] else None,
        }
        for v in cur.fetchall()
    ]

    return detail


@rfps_bp.route('/<int:rfp_id>', methods=['GET'])
@token_required
def get_rfp(current_user_id, current_email, rfp_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            detail = _get_rfp_detail(cur, rfp_id)
            if not detail:
                return jsonify({'success': False, 'message': 'RFP not found'}), 404

        return jsonify({'success': True, 'data': detail}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error fetching RFP', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@rfps_bp.route('', methods=['POST'])
@token_required
def create_rfp(current_user_id, current_email):
    conn = None
    try:
        payload = request.get_json() or {}
        title = (payload.get('title') or '').strip()
        due_date = _parse_due_date(payload.get('due_date') or payload.get('dueDate'))

        if not title:
            return jsonify({'success': False, 'message': 'Title is required'}), 400
        if not due_date:
            return jsonify({'success': False, 'message': 'Due date is required'}), 400

        line_items = _normalize_line_items(payload.get('line_items') or payload.get('lineItems'))
        requested_vendor_ids = _normalize_vendor_ids(payload.get('vendor_ids') or payload.get('vendorIds'))
        vendor_recipients = _normalize_vendor_recipients(payload.get('vendor_recipients') or payload.get('vendorRecipients'))
        project_id_raw = payload.get('project_id') or payload.get('projectId')
        project_id = int(project_id_raw) if project_id_raw and str(project_id_raw).isdigit() else None

        conn = get_db_connection()
        with conn.cursor() as cur:
            vendor_ids = _filter_allowed_vendor_ids(cur, requested_vendor_ids)

            spec_error = _validate_line_item_specifications_for_project(cur, project_id, line_items)
            if spec_error:
                return jsonify({'success': False, 'message': spec_error}), 400

            cur.execute(
                '''
                INSERT INTO rfps (project_id, title, description, due_date, status, internal_notes, created_by, created_at, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING id
                ''',
                (
                    project_id,
                    title,
                    (payload.get('description') or '').strip() or None,
                    due_date,
                    _coerce_status(payload.get('status'), 'DRAFT'),
                    (payload.get('internal_notes') or payload.get('internalNotes') or '').strip() or None,
                    current_user_id,
                ),
            )
            rfp_id = int(cur.fetchone()[0])

            for item in line_items:
                cur.execute(
                    '''
                    INSERT INTO rfp_line_items (rfp_id, description, quantity, specifications, sort_order, created_at, updated_at)
                    VALUES (%s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                    ''',
                    (rfp_id, item['description'], item['quantity'], item['specifications'], item['sort_order']),
                )

            for vendor_id in vendor_ids:
                recipient = _resolve_vendor_recipient(cur, vendor_id, vendor_recipients.get(vendor_id))
                cur.execute(
                    '''
                    INSERT INTO rfp_vendors (rfp_id, vendor_company_id, contact_id, token, status, contact_email, created_at, updated_at)
                    VALUES (%s, %s, %s, %s, 'not_sent', %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                    ON CONFLICT (rfp_id, vendor_company_id)
                    DO NOTHING
                    ''',
                    (rfp_id, vendor_id, recipient.get('contact_id'), secrets.token_urlsafe(32), recipient.get('contact_email')),
                )

            _log_audit(
                conn,
                rfp_id,
                current_user_id,
                current_email,
                'rfp.created',
                {
                    'line_items_count': len(line_items),
                    'vendors_count': len(vendor_ids),
                    'vendors_filtered_out': max(0, len(requested_vendor_ids) - len(vendor_ids)),
                },
            )

        conn.commit()

        with conn.cursor() as cur:
            detail = _get_rfp_detail(cur, rfp_id)

        return jsonify({'success': True, 'data': detail, 'message': 'RFP created'}), 201
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error creating RFP', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@rfps_bp.route('/<int:rfp_id>', methods=['PUT'])
@token_required
def update_rfp(current_user_id, current_email, rfp_id: int):
    conn = None
    try:
        payload = request.get_json() or {}
        conn = get_db_connection()

        with conn.cursor() as cur:
            cur.execute('SELECT id, status, project_id FROM rfps WHERE id = %s', (rfp_id,))
            rfp_row = cur.fetchone()
            if not rfp_row:
                return jsonify({'success': False, 'message': 'RFP not found'}), 404

            existing_status = _coerce_status(rfp_row[1], 'DRAFT')
            existing_project_id = int(rfp_row[2]) if rfp_row[2] else None

            title = payload.get('title')
            due_date_raw = payload.get('due_date') or payload.get('dueDate')
            due_date = _parse_due_date(due_date_raw) if due_date_raw is not None else None
            next_status = _coerce_status(payload.get('status'), existing_status)
            vendor_recipients = _normalize_vendor_recipients(payload.get('vendor_recipients') or payload.get('vendorRecipients'))
            project_id_raw = payload.get('project_id') or payload.get('projectId')
            new_project_id = int(project_id_raw) if project_id_raw and str(project_id_raw).isdigit() else None

            cur.execute(
                '''
                UPDATE rfps
                SET title = COALESCE(%s, title),
                    description = COALESCE(%s, description),
                    due_date = COALESCE(%s, due_date),
                    status = %s,
                    internal_notes = COALESCE(%s, internal_notes),
                    project_id = CASE WHEN %s IS NOT NULL THEN %s ELSE project_id END,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                ''',
                (
                    (str(title).strip() if title is not None else None),
                    ((payload.get('description') or '').strip() if payload.get('description') is not None else None),
                    due_date,
                    next_status,
                    ((payload.get('internal_notes') or payload.get('internalNotes') or '').strip() if (payload.get('internal_notes') is not None or payload.get('internalNotes') is not None) else None),
                    new_project_id,
                    new_project_id,
                    rfp_id,
                ),
            )

            can_mutate_structure = existing_status == 'DRAFT'

            if can_mutate_structure:
                if 'line_items' in payload or 'lineItems' in payload:
                    line_items = _normalize_line_items(payload.get('line_items') or payload.get('lineItems'))
                    effective_project_id = new_project_id if new_project_id is not None else existing_project_id
                    spec_error = _validate_line_item_specifications_for_project(cur, effective_project_id, line_items)
                    if spec_error:
                        return jsonify({'success': False, 'message': spec_error}), 400

                    cur.execute('DELETE FROM rfp_line_items WHERE rfp_id = %s', (rfp_id,))
                    for item in line_items:
                        cur.execute(
                            '''
                            INSERT INTO rfp_line_items (rfp_id, description, quantity, specifications, sort_order, created_at, updated_at)
                            VALUES (%s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                            ''',
                            (rfp_id, item['description'], item['quantity'], item['specifications'], item['sort_order']),
                        )

                if 'vendor_ids' in payload or 'vendorIds' in payload:
                    requested_vendor_ids = _normalize_vendor_ids(payload.get('vendor_ids') or payload.get('vendorIds'))
                    vendor_ids = _filter_allowed_vendor_ids(cur, requested_vendor_ids)
                    cur.execute(
                        '''
                        DELETE FROM rfp_vendors
                        WHERE rfp_id = %s
                        ''',
                        (rfp_id,),
                    )
                    for vendor_id in vendor_ids:
                        recipient = _resolve_vendor_recipient(cur, vendor_id, vendor_recipients.get(vendor_id))
                        cur.execute(
                            '''
                            INSERT INTO rfp_vendors (rfp_id, vendor_company_id, contact_id, token, status, contact_email, created_at, updated_at)
                            VALUES (%s, %s, %s, %s, 'not_sent', %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                            ON CONFLICT (rfp_id, vendor_company_id)
                            DO UPDATE SET contact_id = EXCLUDED.contact_id,
                                          contact_email = EXCLUDED.contact_email,
                                          updated_at = CURRENT_TIMESTAMP
                            ''',
                            (rfp_id, vendor_id, recipient.get('contact_id'), secrets.token_urlsafe(32), recipient.get('contact_email')),
                        )

            _log_audit(
                conn,
                rfp_id,
                current_user_id,
                current_email,
                'rfp.updated',
                {
                    'can_mutate_structure': can_mutate_structure,
                    'status': next_status,
                },
            )

        conn.commit()
        with conn.cursor() as cur:
            detail = _get_rfp_detail(cur, rfp_id)

        return jsonify({'success': True, 'data': detail, 'message': 'RFP updated'}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error updating RFP', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


def _render_email_html(rfp: Dict[str, Any], vendor_name: str, submit_link: str) -> str:
    return render_rfp_invitation_email_html(
    rfp,
    vendor_name,
    submit_link,
    _company_profile(),
    )


@rfps_bp.route('/<int:rfp_id>/send', methods=['POST'])
@token_required
def send_rfp(current_user_id, current_email, rfp_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            detail = _get_rfp_detail(cur, rfp_id)
            if not detail:
                return jsonify({'success': False, 'message': 'RFP not found'}), 404

            if not detail['line_items']:
                return jsonify({'success': False, 'message': 'Add at least one line item before sending'}), 400
            if not detail['vendors']:
                return jsonify({'success': False, 'message': 'Select at least one vendor before sending'}), 400

            prepared: List[Dict[str, Any]] = []
            send_results = []
            for vendor in detail['vendors']:
                vendor_email = (vendor.get('contact_email') or '').strip()
                if not vendor_email:
                    send_results.append(
                        {
                            'vendor_id': vendor.get('vendor_id'),
                            'company_name': vendor.get('company_name'),
                            'status': 'skipped',
                            'reason': 'missing email',
                        }
                    )
                    continue

                # Always issue a fresh, unique token when dispatching to avoid stale links.
                token = _generate_unique_vendor_token(cur)
                submit_link = _build_public_link(token)
                html = _render_email_html(
                    detail,
                    vendor.get('contact_name') or vendor.get('company_name') or 'Vendor',
                    submit_link,
                )
                prepared.append(
                    {
                        'rfp_vendor_id': vendor['rfp_vendor_id'],
                        'vendor_id': vendor.get('vendor_id'),
                        'company_name': vendor.get('company_name'),
                        'vendor_email': vendor_email,
                        'token': token,
                        'subject': f"RFP Invitation: {detail.get('title')}",
                        'html': html,
                    }
                )

            if prepared:
                dispatch_errors = dispatch_rfp_email_batch(prepared)
                for payload, err in zip(prepared, dispatch_errors):
                    status_after = 'sent' if err is None else 'not_sent'
                    cur.execute(
                        '''
                        UPDATE rfp_vendors
                        SET token = %s,
                            status = %s,
                            sent_at = CASE WHEN %s IS NULL THEN CURRENT_TIMESTAMP ELSE sent_at END,
                            contact_email = %s,
                            last_email_error = %s,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = %s
                        ''',
                        (
                            payload['token'],
                            status_after,
                            err,
                            payload['vendor_email'],
                            err,
                            payload['rfp_vendor_id'],
                        ),
                    )
                    if err is None:
                        _mark_retry_sent(cur, payload['rfp_vendor_id'])
                    else:
                        _enqueue_retry_email(
                            cur,
                            rfp_id=rfp_id,
                            rfp_vendor_id=payload['rfp_vendor_id'],
                            to_email=payload['vendor_email'],
                            subject=payload['subject'],
                            html_body=payload['html'],
                            last_error=err,
                            attempts_increment=True,
                        )
                    send_results.append(
                        {
                            'vendor_id': payload['vendor_id'],
                            'company_name': payload['company_name'],
                            'status': 'sent' if err is None else 'error',
                            'error': err,
                        }
                    )

            cur.execute(
                '''
                UPDATE rfps
                SET status = CASE WHEN status = 'DRAFT' THEN 'SENT' ELSE status END,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                ''',
                (rfp_id,),
            )

            _log_audit(
                conn,
                rfp_id,
                current_user_id,
                current_email,
                'rfp.sent',
                {
                    'results': send_results,
                },
            )

        conn.commit()
        return jsonify({'success': True, 'data': send_results, 'message': 'RFP send processing completed'}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error sending RFP emails', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@rfps_bp.route('/<int:rfp_id>/resend-failed', methods=['POST'])
@token_required
def resend_failed_rfp_emails(current_user_id, current_email, rfp_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT id, title FROM rfps WHERE id = %s', (rfp_id,))
            rfp_row = cur.fetchone()
            if not rfp_row:
                return jsonify({'success': False, 'message': 'RFP not found'}), 404

            candidates = _collect_retry_candidates(cur, rfp_id=rfp_id, failed_only=True)
            if not candidates:
                return jsonify({'success': True, 'data': [], 'message': 'No failed vendor emails to resend'}), 200

            prepared: List[Dict[str, Any]] = []
            skipped: List[Dict[str, Any]] = []
            for candidate in candidates:
                to_email = (candidate.get('to_email') or '').strip()
                if not to_email:
                    skipped.append(
                        {
                            'vendor_id': candidate['vendor_id'],
                            'company_name': candidate['company_name'],
                            'status': 'skipped',
                            'reason': 'missing email',
                        }
                    )
                    continue

                next_token = _generate_unique_vendor_token(cur)
                submit_link = _build_public_link(next_token)
                # Always regenerate to embed the latest unique token in the submit link.
                rfp_detail = _get_rfp_detail(cur, rfp_id)
                html = _render_email_html(rfp_detail or {'title': rfp_row[1], 'line_items': []}, candidate['company_name'] or 'Vendor', submit_link)

                prepared.append(
                    {
                        **candidate,
                        'token': next_token,
                        'vendor_email': to_email,
                        'subject': candidate.get('subject') or f"RFP Invitation: {rfp_row[1]}",
                        'html': html,
                    }
                )

            results: List[Dict[str, Any]] = []
            if prepared:
                dispatch_errors = dispatch_rfp_email_batch(prepared)
                for payload, err in zip(prepared, dispatch_errors):
                    status_after = 'sent' if err is None else 'not_sent'

                    cur.execute(
                        '''
                        UPDATE rfp_vendors
                        SET token = %s,
                            status = %s,
                            sent_at = CASE WHEN %s IS NULL THEN CURRENT_TIMESTAMP ELSE sent_at END,
                            contact_email = %s,
                            last_email_error = %s,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = %s
                        ''',
                        (
                            payload['token'],
                            status_after,
                            err,
                            payload['vendor_email'],
                            err,
                            payload['rfp_vendor_id'],
                        ),
                    )

                    if err is None:
                        _mark_retry_sent(cur, payload['rfp_vendor_id'])
                    else:
                        _enqueue_retry_email(
                            cur,
                            rfp_id=rfp_id,
                            rfp_vendor_id=payload['rfp_vendor_id'],
                            to_email=payload['vendor_email'],
                            subject=payload['subject'],
                            html_body=payload['html'],
                            last_error=err,
                            attempts_increment=True,
                        )

                    results.append(
                        {
                            'vendor_id': payload['vendor_id'],
                            'company_name': payload['company_name'],
                            'status': 'sent' if err is None else 'error',
                            'error': err,
                        }
                    )

            results.extend(skipped)

            _log_audit(
                conn,
                rfp_id,
                current_user_id,
                current_email,
                'rfp.resend_failed',
                {'results': results},
            )

        conn.commit()
        return jsonify({'success': True, 'data': results, 'message': 'Resend-to-failed completed'}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error resending failed RFP emails', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@rfps_bp.route('/retry-queue/process', methods=['POST'])
@token_required
def process_retry_queue(current_user_id, current_email):
    conn = None
    try:
        payload = request.get_json(silent=True) or {}
        target_rfp_id = payload.get('rfp_id')
        max_items = min(max(int(payload.get('limit', 20)), 1), 100)

        conn = get_db_connection()
        with conn.cursor() as cur:
            candidates = _collect_retry_candidates(cur, rfp_id=target_rfp_id, failed_only=False)
            candidates = candidates[:max_items]

            prepared = []
            skipped = []
            for candidate in candidates:
                to_email = (candidate.get('to_email') or '').strip()
                if not to_email:
                    skipped.append(
                        {
                            'rfp_id': candidate['rfp_id'],
                            'vendor_id': candidate['vendor_id'],
                            'status': 'skipped',
                            'reason': 'missing email',
                        }
                    )
                    continue

                next_token = _generate_unique_vendor_token(cur)
                subject = candidate.get('subject') or f"RFP Invitation: {candidate.get('rfp_title') or 'RFP'}"
                # Rehydrate detail and render with fresh tokenized link.
                detail = _get_rfp_detail(cur, int(candidate['rfp_id']))
                html = _render_email_html(detail or {'title': candidate.get('rfp_title'), 'line_items': []}, candidate['company_name'] or 'Vendor', _build_public_link(next_token))

                prepared.append(
                    {
                        **candidate,
                        'token': next_token,
                        'subject': subject,
                        'html': html,
                        'vendor_email': to_email,
                    }
                )

            results: List[Dict[str, Any]] = []
            if prepared:
                dispatch_errors = dispatch_rfp_email_batch(prepared)
                for p, err in zip(prepared, dispatch_errors):
                    status_after = 'sent' if err is None else 'not_sent'
                    cur.execute(
                        '''
                        UPDATE rfp_vendors
                        SET token = %s,
                            status = %s,
                            sent_at = CASE WHEN %s IS NULL THEN CURRENT_TIMESTAMP ELSE sent_at END,
                            contact_email = %s,
                            last_email_error = %s,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = %s
                        ''',
                        (p['token'], status_after, err, p['vendor_email'], err, p['rfp_vendor_id']),
                    )

                    if err is None:
                        _mark_retry_sent(cur, p['rfp_vendor_id'])
                    else:
                        _enqueue_retry_email(
                            cur,
                            rfp_id=p['rfp_id'],
                            rfp_vendor_id=p['rfp_vendor_id'],
                            to_email=p['vendor_email'],
                            subject=p['subject'],
                            html_body=p['html'],
                            last_error=err,
                            attempts_increment=True,
                        )

                    results.append(
                        {
                            'rfp_id': p['rfp_id'],
                            'vendor_id': p['vendor_id'],
                            'company_name': p['company_name'],
                            'status': 'sent' if err is None else 'error',
                            'error': err,
                        }
                    )

            results.extend(skipped)

            _log_audit(
                conn,
                int(target_rfp_id) if target_rfp_id else None,
                current_user_id,
                current_email,
                'rfp.retry_queue.processed',
                {'results': results, 'limit': max_items, 'rfp_id': target_rfp_id},
            )

        conn.commit()
        return jsonify({'success': True, 'data': results, 'message': 'Retry queue processed'}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error processing retry queue', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@rfps_bp.route('/<int:rfp_id>/quotes', methods=['GET'])
@token_required
def get_rfp_quotes(current_user_id, current_email, rfp_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            detail = _get_rfp_detail(cur, rfp_id)
            if not detail:
                return jsonify({'success': False, 'message': 'RFP not found'}), 404

            quote_items = _fetch_rfp_quote_items(cur, rfp_id)

        return jsonify({'success': True, 'data': {'rfp': detail, 'quote_items': quote_items}}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error fetching quote items', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@rfps_bp.route('/<int:rfp_id>/quotes', methods=['POST'])
@token_required
def save_rfp_quotes(current_user_id, current_email, rfp_id: int):
    conn = None
    try:
        payload = request.get_json() or {}
        quote_items_raw = payload.get('quote_items') or payload.get('quoteItems') or []
        if not isinstance(quote_items_raw, list):
            return jsonify({'success': False, 'message': 'quote_items must be an array'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT id FROM rfps WHERE id = %s', (rfp_id,))
            if not cur.fetchone():
                return jsonify({'success': False, 'message': 'RFP not found'}), 404

            cur.execute(
                '''
                SELECT id, quantity
                FROM rfp_line_items
                WHERE rfp_id = %s
                ''',
                (rfp_id,),
            )
            line_rows = cur.fetchall() or []
            line_item_qty_map: Dict[int, float] = {int(row[0]): _to_float(row[1], 1.0) for row in line_rows}
            if not line_item_qty_map:
                return jsonify({'success': False, 'message': 'RFP has no line items'}), 400

            normalized_items: List[Dict[str, Any]] = []
            contact_ids: List[int] = []
            for idx, raw in enumerate(quote_items_raw):
                if not isinstance(raw, dict):
                    continue

                line_item_id = _to_int(raw.get('rfp_line_item_id') or raw.get('rfpLineItemId') or raw.get('line_item_id'))
                contact_id = _to_int(raw.get('contact_id') or raw.get('contactId'))
                if line_item_id <= 0 or line_item_id not in line_item_qty_map:
                    return jsonify({'success': False, 'message': f'Invalid rfp_line_item_id at row {idx + 1}'}), 400
                if contact_id <= 0:
                    return jsonify({'success': False, 'message': f'contact_id is required at row {idx + 1}'}), 400

                default_qty = line_item_qty_map.get(line_item_id, 1.0)
                qty = _to_float(raw.get('quantity'), default_qty)
                qty = qty if qty > 0 else default_qty

                unit_price_raw = raw.get('unit_price') or raw.get('unitPrice')
                unit_price = None if unit_price_raw in (None, '') else round(max(_to_float(unit_price_raw), 0), 4)

                lead_time_days = _to_optional_int(raw.get('lead_time_days') or raw.get('leadTimeDays'))
                notes = _normalize_text(raw.get('notes')) or None
                is_no_bid = _to_bool(raw.get('is_no_bid') or raw.get('isNoBid'))

                normalized_items.append(
                    {
                        'rfp_line_item_id': line_item_id,
                        'contact_id': contact_id,
                        'unit_price': unit_price,
                        'quantity': round(max(qty, 0), 4),
                        'lead_time_days': lead_time_days,
                        'notes': notes,
                        'is_no_bid': is_no_bid,
                    }
                )
                if contact_id not in contact_ids:
                    contact_ids.append(contact_id)

            if not normalized_items:
                return jsonify({'success': False, 'message': 'No quote items to save'}), 400

            cur.execute(
                '''
                SELECT id
                FROM contacts
                WHERE id = ANY(%s)
                  AND is_active = TRUE
                ''',
                (contact_ids,),
            )
            active_contacts = {int(row[0]) for row in (cur.fetchall() or [])}
            missing = [cid for cid in contact_ids if cid not in active_contacts]
            if missing:
                return jsonify({'success': False, 'message': f'Invalid/inactive contact ids: {missing}'}), 400

            for item in normalized_items:
                cur.execute(
                    '''
                    INSERT INTO rfp_vendor_quote_items (
                        rfp_id,
                        rfp_line_item_id,
                        contact_id,
                        unit_price,
                        quantity,
                        lead_time_days,
                        notes,
                        is_no_bid,
                        received_at,
                        entered_by
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, %s)
                    ON CONFLICT (rfp_line_item_id, contact_id)
                    DO UPDATE SET
                        unit_price = EXCLUDED.unit_price,
                        quantity = EXCLUDED.quantity,
                        lead_time_days = EXCLUDED.lead_time_days,
                        notes = EXCLUDED.notes,
                        is_no_bid = EXCLUDED.is_no_bid,
                        received_at = CURRENT_TIMESTAMP,
                        entered_by = EXCLUDED.entered_by
                    ''',
                    (
                        rfp_id,
                        item['rfp_line_item_id'],
                        item['contact_id'],
                        item['unit_price'],
                        item['quantity'],
                        item['lead_time_days'],
                        item['notes'],
                        item['is_no_bid'],
                        current_user_id,
                    ),
                )

            # Mark matching invited vendors as responded where possible.
            cur.execute(
                '''
                UPDATE rfp_vendors rv
                SET status = 'responded',
                    responded_at = COALESCE(rv.responded_at, CURRENT_TIMESTAMP),
                    updated_at = CURRENT_TIMESTAMP
                FROM contacts ct
                WHERE rv.rfp_id = %s
                  AND ct.id = ANY(%s)
                  AND rv.vendor_company_id = ct.company_id
                ''',
                (rfp_id, contact_ids),
            )

            _log_audit(
                conn,
                rfp_id,
                current_user_id,
                current_email,
                'rfp.quotes.saved',
                {
                    'quote_items_count': len(normalized_items),
                    'contacts_count': len(contact_ids),
                },
            )

        conn.commit()
        with conn.cursor() as cur:
            quote_items = _fetch_rfp_quote_items(cur, rfp_id)
        return jsonify({'success': True, 'data': {'quote_items': quote_items}, 'message': 'Quote items saved'}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error saving quote items', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@rfps_bp.route('/<int:rfp_id>/comparison', methods=['GET'])
@token_required
def get_rfp_comparison(current_user_id, current_email, rfp_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            detail = _get_rfp_detail(cur, rfp_id)
            if not detail:
                return jsonify({'success': False, 'message': 'RFP not found'}), 404

            quote_items = _fetch_rfp_quote_items(cur, rfp_id)
            comparison_payload = _build_rfp_comparison_from_quote_items(detail, quote_items)
            if comparison_payload is not None:
                return jsonify({'success': True, 'data': comparison_payload}), 200

            cur.execute(
                '''
                SELECT
                    li.id,
                    li.description,
                    li.quantity,
                    li.specifications,
                    rv.vendor_company_id,
                    c.company_name,
                    vqi.unit_price,
                    vqi.total_price,
                    COALESCE(vqi.lead_time, vq.lead_time) AS lead_time,
                    COALESCE(vqi.notes, vq.notes) AS notes,
                    vq.attachment_url,
                    rv.status
                FROM rfp_line_items li
                CROSS JOIN rfp_vendors rv
                JOIN companies c ON c.id = rv.vendor_company_id
                LEFT JOIN vendor_quotes vq ON vq.rfp_vendor_id = rv.id
                LEFT JOIN vendor_quote_items vqi ON vqi.vendor_quote_id = vq.id AND vqi.rfp_line_item_id = li.id
                WHERE li.rfp_id = %s AND rv.rfp_id = %s
                ORDER BY li.sort_order ASC, c.company_name ASC
                ''',
                (rfp_id, rfp_id),
            )
            rows = cur.fetchall()

        line_items_map: Dict[int, Dict[str, Any]] = {}
        vendor_totals: Dict[int, Dict[str, Any]] = {}

        for row in rows:
            line_item_id = int(row[0])
            vendor_id = int(row[4])
            vendor_name = row[5]
            qty = float(row[2] or 0)
            unit_price = float(row[6] or 0)
            raw_total_price = float(row[7] or 0)
            total_price = raw_total_price if raw_total_price > 0 else round(unit_price * qty, 2)

            li = line_items_map.setdefault(
                line_item_id,
                {
                    'line_item_id': line_item_id,
                    'description': row[1],
                    'quantity': qty,
                    'specifications': row[3],
                    'quotes': [],
                },
            )
            li['quotes'].append(
                {
                    'vendor_id': vendor_id,
                    'vendor_name': vendor_name,
                    'unit_price': unit_price,
                    'total_price': total_price,
                    'lead_time': row[8],
                    'notes': row[9],
                    'attachment_url': row[10],
                    'status': _coerce_vendor_status(row[11]),
                }
            )

            agg = vendor_totals.setdefault(
                vendor_id,
                {
                    'vendor_id': vendor_id,
                    'vendor_name': vendor_name,
                    'total_price': 0.0,
                    'status': _coerce_vendor_status(row[11]),
                },
            )
            agg['total_price'] += total_price

        summary = sorted(vendor_totals.values(), key=lambda x: x['total_price'] if x['total_price'] > 0 else float('inf'))

        return (
            jsonify(
                {
                    'success': True,
                    'data': {
                        'rfp': detail,
                        'summary': summary,
                        'line_items': list(line_items_map.values()),
                    },
                }
            ),
            200,
        )
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error building comparison', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@rfps_bp.route('/<int:rfp_id>/export.csv', methods=['GET'])
@token_required
def export_rfp_csv(current_user_id, current_email, rfp_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT
                    li.id,
                    li.description,
                    li.quantity,
                    li.specifications,
                    rv.id AS rfp_vendor_id,
                    rv.vendor_company_id,
                    c.company_name,
                    rv.status,
                    COALESCE(vqi.unit_price, 0) AS unit_price,
                    COALESCE(vqi.total_price, 0) AS line_total,
                    COALESCE(vqi.lead_time, vq.lead_time) AS lead_time,
                    COALESCE(vqi.notes, vq.notes) AS notes,
                    vq.attachment_url,
                    vq.submitted_at,
                    COALESCE(vq.total_price, 0) AS vendor_total
                FROM rfp_line_items li
                CROSS JOIN rfp_vendors rv
                JOIN companies c ON c.id = rv.vendor_company_id
                LEFT JOIN vendor_quotes vq ON vq.rfp_vendor_id = rv.id
                LEFT JOIN vendor_quote_items vqi ON vqi.vendor_quote_id = vq.id AND vqi.rfp_line_item_id = li.id
                WHERE li.rfp_id = %s
                  AND rv.rfp_id = %s
                ORDER BY li.sort_order ASC, c.company_name ASC
                ''',
                (rfp_id, rfp_id),
            )
            line_rows = cur.fetchall()

            cur.execute(
                '''
                SELECT
                    c.company_name,
                    rv.status,
                    COALESCE(vq.total_price, 0),
                    vq.lead_time,
                    vq.notes,
                    vq.attachment_url,
                    vq.submitted_at
                FROM rfp_vendors rv
                JOIN companies c ON c.id = rv.vendor_company_id
                LEFT JOIN vendor_quotes vq ON vq.rfp_vendor_id = rv.id
                WHERE rv.rfp_id = %s
                ORDER BY c.company_name ASC
                ''',
                (rfp_id,),
            )
            summary_rows = cur.fetchall()

        output = io.StringIO()
        writer = csv.writer(output)

        writer.writerow([
            'Row Type',
            'Line Item ID',
            'Line Item Description',
            'Quantity',
            'Specifications',
            'Vendor Name',
            'Vendor Status',
            'Unit Price',
            'Line Total',
            'Vendor Grand Total',
            'Lead Time',
            'Notes',
            'Attachment',
            'Submitted At',
        ])

        for row in line_rows:
            qty = float(row[2] or 0)
            unit_price = float(row[8] or 0)
            line_total_raw = float(row[9] or 0)
            line_total = line_total_raw if line_total_raw > 0 else round(qty * unit_price, 2)
            writer.writerow([
                'LINE_ITEM',
                int(row[0]),
                row[1],
                qty,
                row[3] or '',
                row[6],
                row[7],
                unit_price,
                line_total,
                float(row[14] or 0),
                row[10] or '',
                row[11] or '',
                row[12] or '',
                row[13].isoformat() if row[13] else '',
            ])

        writer.writerow([])
        writer.writerow(['SUMMARY'])
        writer.writerow(['Vendor Name', 'Status', 'Total Price', 'Lead Time', 'Notes', 'Attachment', 'Submitted At'])
        for row in summary_rows:
            writer.writerow([
                row[0],
                row[1],
                float(row[2] or 0),
                row[3] or '',
                row[4] or '',
                row[5] or '',
                row[6].isoformat() if row[6] else '',
            ])

        bytes_io = io.BytesIO(output.getvalue().encode('utf-8'))
        bytes_io.seek(0)
        return send_file(
            bytes_io,
            mimetype='text/csv',
            as_attachment=True,
            download_name=f'rfp_{rfp_id}_comparison.csv',
        )
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error exporting CSV', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


def _load_public_token(cur, token: str):
    cur.execute(
        '''
        SELECT
            rv.id,
            rv.rfp_id,
            rv.vendor_company_id,
            rv.status,
            rv.contact_email,
            rv.responded_at,
            r.title,
            r.description,
            r.due_date,
            r.status,
            c.company_name
        FROM rfp_vendors rv
        JOIN rfps r ON r.id = rv.rfp_id
        JOIN companies c ON c.id = rv.vendor_company_id
        WHERE rv.token = %s
        ''',
        (token,),
    )
    return cur.fetchone()


@rfps_bp.route('/public/token/<string:token>', methods=['GET'])
def get_public_rfp(token: str):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            row = _load_public_token(cur, token)
            if not row:
                return jsonify({'success': False, 'message': 'Invalid submission token'}), 404

            due_date = row[8]
            is_expired = bool(due_date and _now_utc().replace(tzinfo=None) > due_date)

            cur.execute(
                '''
                SELECT id, description, quantity, specifications, sort_order
                FROM rfp_line_items
                WHERE rfp_id = %s
                ORDER BY sort_order ASC, id ASC
                ''',
                (row[1],),
            )
            line_items = [
                {
                    'id': li[0],
                    'description': li[1],
                    'quantity': float(li[2] or 0),
                    'specifications': li[3],
                    'sort_order': li[4],
                }
                for li in cur.fetchall()
            ]

            cur.execute(
                '''
                SELECT id, total_price, lead_time, notes, attachment_url, submitted_at
                FROM vendor_quotes
                WHERE rfp_vendor_id = %s
                ''',
                (row[0],),
            )
            existing_quote = cur.fetchone()
            quote_payload = None
            if existing_quote:
                cur.execute(
                    '''
                    SELECT rfp_line_item_id, unit_price, total_price, lead_time, notes
                    FROM vendor_quote_items
                    WHERE vendor_quote_id = %s
                    ''',
                    (existing_quote[0],),
                )
                quote_items = [
                    {
                        'rfp_line_item_id': q[0],
                        'unit_price': float(q[1] or 0),
                        'total_price': float(q[2] or 0),
                        'lead_time': q[3],
                        'notes': q[4],
                    }
                    for q in cur.fetchall()
                ]
                quote_payload = {
                    'id': existing_quote[0],
                    'total_price': float(existing_quote[1] or 0),
                    'lead_time': existing_quote[2],
                    'notes': existing_quote[3],
                    'attachment_url': existing_quote[4],
                    'submitted_at': existing_quote[5].isoformat() if existing_quote[5] else None,
                    'items': quote_items,
                }

        return jsonify(
            {
                'success': True,
                'data': {
                    'rfp_vendor_id': row[0],
                    'rfp_id': row[1],
                    'vendor_id': row[2],
                    'vendor_status': row[3],
                    'contact_email': row[4],
                    'responded_at': row[5].isoformat() if row[5] else None,
                    'title': row[6],
                    'description': row[7],
                    'due_date': row[8].isoformat() if row[8] else None,
                    'rfp_status': row[9],
                    'vendor_name': row[10],
                    'is_expired': is_expired,
                    'line_items': line_items,
                    'existing_quote': quote_payload,
                },
            }
        ), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading public RFP', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


def _save_attachment(file_obj, token: str, rfp_id: int, rfp_vendor_id: int) -> Optional[str]:
    if not file_obj:
        return None
    folder = UPLOAD_ROOT / str(rfp_id)
    folder.mkdir(parents=True, exist_ok=True)

    original_name = secure_filename(file_obj.filename or '')
    ext = Path(original_name).suffix.lower() if original_name else ''
    if ext not in {'.pdf', '.doc', '.docx', '.xls', '.xlsx', '.zip', '.png', '.jpg', '.jpeg'}:
        ext = '.bin'

    filename = f'{token}_{uuid4().hex}{ext}'
    target = folder / filename
    file_obj.save(target)
    relative_path = target.relative_to(Path(__file__).resolve().parent.parent)
    return f'/api/rfps/attachments/{rfp_vendor_id}/{relative_path.as_posix()}'


@rfps_bp.route('/attachments/<int:rfp_vendor_id>/<path:relative_path>', methods=['GET'])
@token_required
def get_protected_attachment(current_user_id, current_email, rfp_vendor_id: int, relative_path: str):
    conn = None
    try:
        token = (request.args.get('token') or '').strip()
        if not token:
            return jsonify({'success': False, 'message': 'Token is required'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT rv.id, rv.token, vq.attachment_url
                FROM rfp_vendors rv
                LEFT JOIN vendor_quotes vq ON vq.rfp_vendor_id = rv.id
                WHERE rv.id = %s
                ''',
                (rfp_vendor_id,),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Attachment not found'}), 404

            expected_token = str(row[1] or '')
            if token != expected_token:
                return jsonify({'success': False, 'message': 'Invalid token for attachment'}), 403

            attachment_url = str(row[2] or '')
            expected_ref = f'/api/rfps/attachments/{rfp_vendor_id}/{relative_path}'
            if attachment_url != expected_ref:
                return jsonify({'success': False, 'message': 'Attachment reference mismatch'}), 403

        backend_root = Path(__file__).resolve().parent.parent
        target = (backend_root / relative_path).resolve()
        if not str(target).startswith(str(UPLOAD_ROOT.resolve())):
            return jsonify({'success': False, 'message': 'Invalid path'}), 400
        if not target.exists():
            return jsonify({'success': False, 'message': 'Attachment not found'}), 404
        return send_file(target)
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading attachment', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@rfps_bp.route('/public/token/<string:token>/submit', methods=['POST'])
def submit_public_quote(token: str):
    conn = None
    try:
        if request.content_type and 'multipart/form-data' in request.content_type:
            payload_raw = request.form.get('payload') or '{}'
            payload = json.loads(payload_raw)
            attachment_file = request.files.get('attachment')
        else:
            payload = request.get_json() or {}
            attachment_file = None

        conn = get_db_connection()
        with conn.cursor() as cur:
            token_row = _load_public_token(cur, token)
            if not token_row:
                return jsonify({'success': False, 'message': 'Invalid submission token'}), 404

            due_date = token_row[8]
            if due_date and _now_utc().replace(tzinfo=None) > due_date:
                return jsonify({'success': False, 'message': 'Submission window is closed'}), 410

            cur.execute(
                '''
                SELECT id, quantity
                FROM rfp_line_items
                WHERE rfp_id = %s
                ORDER BY sort_order ASC, id ASC
                ''',
                (token_row[1],),
            )
            line_items = cur.fetchall()
            qty_map = {int(li[0]): float(li[1] or 0) for li in line_items}

            quote_items_in = payload.get('items') if isinstance(payload.get('items'), list) else []
            normalized_items = []
            total_price_sum = 0.0
            for raw in quote_items_in:
                if not isinstance(raw, dict):
                    continue
                try:
                    line_item_id = int(raw.get('rfp_line_item_id') or raw.get('line_item_id') or raw.get('id'))
                except Exception:
                    continue
                if line_item_id not in qty_map:
                    continue
                try:
                    unit_price = float(raw.get('unit_price') or 0)
                except Exception:
                    unit_price = 0.0

                item_total = float(raw.get('total_price') or (unit_price * qty_map[line_item_id]))
                item_total = round(max(item_total, 0), 2)
                unit_price = round(max(unit_price, 0), 4)
                total_price_sum += item_total

                normalized_items.append(
                    {
                        'rfp_line_item_id': line_item_id,
                        'unit_price': unit_price,
                        'total_price': item_total,
                        'lead_time': (raw.get('lead_time') or '').strip() or None,
                        'notes': (raw.get('notes') or '').strip() or None,
                    }
                )

            if not normalized_items:
                return jsonify({'success': False, 'message': 'At least one priced line item is required'}), 400

            attachment_url = _save_attachment(attachment_file, token, int(token_row[1]), int(token_row[0]))
            quote_notes = (payload.get('notes') or '').strip() or None
            quote_lead_time = (payload.get('lead_time') or '').strip() or None

            cur.execute(
                '''
                INSERT INTO vendor_quotes (rfp_id, rfp_vendor_id, total_price, lead_time, notes, attachment_url, submitted_at, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                ON CONFLICT (rfp_vendor_id)
                DO UPDATE SET
                    total_price = EXCLUDED.total_price,
                    lead_time = EXCLUDED.lead_time,
                    notes = EXCLUDED.notes,
                    attachment_url = COALESCE(EXCLUDED.attachment_url, vendor_quotes.attachment_url),
                    updated_at = CURRENT_TIMESTAMP,
                    submitted_at = CURRENT_TIMESTAMP
                RETURNING id
                ''',
                (
                    token_row[1],
                    token_row[0],
                    round(total_price_sum, 2),
                    quote_lead_time,
                    quote_notes,
                    attachment_url,
                ),
            )
            vendor_quote_id = int(cur.fetchone()[0])

            cur.execute('DELETE FROM vendor_quote_items WHERE vendor_quote_id = %s', (vendor_quote_id,))
            for item in normalized_items:
                cur.execute(
                    '''
                    INSERT INTO vendor_quote_items (vendor_quote_id, rfp_line_item_id, unit_price, total_price, lead_time, notes, created_at, updated_at)
                    VALUES (%s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                    ''',
                    (
                        vendor_quote_id,
                        item['rfp_line_item_id'],
                        item['unit_price'],
                        item['total_price'],
                        item['lead_time'],
                        item['notes'],
                    ),
                )

            cur.execute(
                '''
                UPDATE rfp_vendors
                SET status = 'responded',
                    responded_at = CURRENT_TIMESTAMP,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                ''',
                (token_row[0],),
            )

            cur.execute(
                '''
                UPDATE rfps
                SET status = CASE WHEN status IN ('DRAFT', 'SENT') THEN 'IN_REVIEW' ELSE status END,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                ''',
                (token_row[1],),
            )

            _log_audit(
                conn,
                token_row[1],
                None,
                token_row[4],
                'rfp.vendor_submitted',
                {
                    'rfp_vendor_id': token_row[0],
                    'items_count': len(normalized_items),
                    'total_price': round(total_price_sum, 2),
                },
            )

        conn.commit()
        return jsonify({'success': True, 'message': 'Quote submitted successfully'}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error submitting quote', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()
