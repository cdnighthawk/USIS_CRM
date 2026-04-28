import json
import os
from datetime import datetime
from pathlib import Path
from uuid import uuid4

from flask import jsonify, request, send_file
from werkzeug.utils import secure_filename

from activity.routes import log_activity_event
from utils.db import get_db_connection
from vendor_portal import vendor_portal_bp

UPLOAD_ROOT = Path(__file__).resolve().parent.parent / 'uploads' / 'vendor_portal'
RFP_UPLOAD_ROOT = Path(__file__).resolve().parent.parent / 'uploads' / 'rfp_attachments'
ALLOWED_ATTACHMENT_EXTENSIONS = {'.pdf', '.doc', '.docx', '.xls', '.xlsx', '.png', '.jpg', '.jpeg', '.gif', '.zip'}


def _now_iso(value):
    return value.isoformat() if value else None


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


def ensure_vendor_portal_tables():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS vendor_portal_messages (
                    id SERIAL PRIMARY KEY,
                    company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
                    rfp_id INTEGER REFERENCES rfps(id) ON DELETE CASCADE,
                    rfp_vendor_id INTEGER REFERENCES rfp_vendors(id) ON DELETE SET NULL,
                    message_type VARCHAR(40) NOT NULL DEFAULT 'rfi',
                    subject VARCHAR(255),
                    message TEXT NOT NULL,
                    status VARCHAR(20) NOT NULL DEFAULT 'open',
                    attachments JSONB DEFAULT '[]',
                    response_message TEXT,
                    responded_by INTEGER REFERENCES users(id),
                    responded_at TIMESTAMP,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS vendor_portal_access_logs (
                    id SERIAL PRIMARY KEY,
                    company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
                    portal_token VARCHAR(255),
                    action VARCHAR(100) NOT NULL,
                    ip_address VARCHAR(64),
                    user_agent TEXT,
                    metadata JSONB DEFAULT '{}',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute('CREATE INDEX IF NOT EXISTS idx_vendor_portal_messages_company ON vendor_portal_messages(company_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_vendor_portal_messages_rfp ON vendor_portal_messages(rfp_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_vendor_portal_access_logs_company ON vendor_portal_access_logs(company_id)')
        conn.commit()
        print('vendor portal tables ensured')
    except Exception as exc:
        print(f'Error ensuring vendor portal tables: {exc}')
    finally:
        if conn:
            conn.close()


def _generate_public_attachment_path(*, rfp_id: int, token: str, rfp_vendor_id: int, file_obj) -> str | None:
    if not file_obj:
        return None
    folder = RFP_UPLOAD_ROOT / str(rfp_id)
    folder.mkdir(parents=True, exist_ok=True)

    original_name = secure_filename(file_obj.filename or '')
    ext = Path(original_name).suffix.lower() if original_name else ''
    if ext not in ALLOWED_ATTACHMENT_EXTENSIONS:
        ext = '.bin'

    filename = f'{token}_{uuid4().hex}{ext}'
    target = folder / filename
    file_obj.save(target)
    relative_path = target.relative_to(Path(__file__).resolve().parent.parent)
    return f'/api/rfps/attachments/{rfp_vendor_id}/{relative_path.as_posix()}'


def _load_portal_company(cur, token: str):
    cur.execute(
        '''
        SELECT id, company_name, company_type, email, phone, website, notes,
               portal_access_enabled, portal_token, portal_invited_at, portal_last_accessed_at
        FROM companies
        WHERE portal_token = %s
        ''',
        (token,),
    )
    row = cur.fetchone()
    if not row or not row[7]:
        return None
    return row


def _record_access(cur, company_id: int, token: str, action: str) -> None:
    cur.execute(
        '''
        INSERT INTO vendor_portal_access_logs (company_id, portal_token, action, ip_address, user_agent, metadata)
        VALUES (%s, %s, %s, %s, %s, %s::jsonb)
        ''',
        (
            company_id,
            token,
            action,
            request.headers.get('X-Forwarded-For') or request.remote_addr,
            request.headers.get('User-Agent'),
            json.dumps({'path': request.path}),
        ),
    )


def _build_portal_url(token: str) -> str:
    base = os.getenv('FRONTEND_BASE_URL', 'http://localhost:3000').rstrip('/')
    return f'{base}/vendor-portal/{token}'


def _serialize_company(row):
    return {
        'id': row[0],
        'company_name': row[1],
        'company_type': row[2],
        'email': row[3],
        'phone': row[4],
        'website': row[5],
        'notes': row[6],
        'portal_access_enabled': bool(row[7]),
        'portal_token': row[8],
        'portal_invited_at': _now_iso(row[9]),
        'portal_last_accessed_at': _now_iso(row[10]),
    }


def _fetch_rfp_rows(cur, company_id: int):
    cur.execute(
        '''
        SELECT rv.id, rv.rfp_id, rv.status, rv.token, rv.sent_at, rv.responded_at, rv.contact_email,
               r.title, r.description, r.due_date, r.status,
               COALESCE(vq.total_price, 0) AS quote_total,
               vq.submitted_at,
               vq.notes,
               vq.attachment_url
        FROM rfp_vendors rv
        JOIN rfps r ON r.id = rv.rfp_id
        LEFT JOIN vendor_quotes vq ON vq.rfp_vendor_id = rv.id
        WHERE rv.vendor_company_id = %s
        ORDER BY r.due_date DESC NULLS LAST, rv.created_at DESC
        ''',
        (company_id,),
    )
    rows = []
    for row in cur.fetchall():
        rows.append(
            {
                'rfp_vendor_id': row[0],
                'rfp_id': row[1],
                'vendor_status': row[2],
                'vendor_token': row[3],
                'sent_at': _now_iso(row[4]),
                'responded_at': _now_iso(row[5]),
                'contact_email': row[6],
                'title': row[7],
                'description': row[8],
                'due_date': _now_iso(row[9]),
                'rfp_status': row[10],
                'quote_total': float(row[11] or 0),
                'quote_submitted_at': _now_iso(row[12]),
                'quote_notes': row[13],
                'attachment_url': row[14],
            }
        )
    return rows


def _fetch_shared_documents(cur, company_id: int, rfp_vendor_ids: list[int]):
    params = [company_id]
    query = [
        '''
        SELECT id, project_id, original_filename, file_path, file_size, content_type, category,
               description, version, uploaded_at, metadata, linked_entity_type, linked_entity_id
        FROM documents
        WHERE linked_entity_type = 'company' AND linked_entity_id = %s
        '''
    ]
    if rfp_vendor_ids:
        query.append('UNION ALL')
        query.append(
            '''
            SELECT id, project_id, original_filename, file_path, file_size, content_type, category,
                   description, version, uploaded_at, metadata, linked_entity_type, linked_entity_id
            FROM documents
            WHERE linked_entity_type = 'rfp_vendor' AND linked_entity_id = ANY(%s)
            '''
        )
        params.append(rfp_vendor_ids)
    query.append('ORDER BY uploaded_at DESC')
    cur.execute('\n'.join(query), tuple(params))
    docs = []
    for row in cur.fetchall():
        docs.append(
            {
                'id': row[0],
                'project_id': row[1],
                'original_filename': row[2],
                'file_path': row[3],
                'file_size': row[4],
                'content_type': row[5],
                'category': row[6],
                'description': row[7],
                'version': row[8],
                'uploaded_at': _now_iso(row[9]),
                'metadata': row[10] or {},
                'linked_entity_type': row[11],
                'linked_entity_id': row[12],
            }
        )
    return docs


@vendor_portal_bp.route('/token/<string:token>', methods=['GET'])
def get_vendor_portal_dashboard(token: str):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            company_row = _load_portal_company(cur, token)
            if not company_row:
                return jsonify({'success': False, 'message': 'Invalid or disabled portal token'}), 404

            company_id = int(company_row[0])
            cur.execute('UPDATE companies SET portal_last_accessed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = %s', (company_id,))
            _record_access(cur, company_id, token, 'dashboard.viewed')

            rfp_rows = _fetch_rfp_rows(cur, company_id)
            rfp_vendor_ids = [int(row['rfp_vendor_id']) for row in rfp_rows]
            documents = _fetch_shared_documents(cur, company_id, rfp_vendor_ids)

            cur.execute(
                '''
                SELECT id, message_type, subject, message, status, created_at, responded_at
                FROM vendor_portal_messages
                WHERE company_id = %s
                ORDER BY created_at DESC
                LIMIT 25
                ''',
                (company_id,),
            )
            messages = [
                {
                    'id': row[0],
                    'message_type': row[1],
                    'subject': row[2],
                    'message': row[3],
                    'status': row[4],
                    'created_at': _now_iso(row[5]),
                    'responded_at': _now_iso(row[6]),
                }
                for row in cur.fetchall()
            ]

        return jsonify(
            {
                'success': True,
                'data': {
                    'company': _serialize_company(company_row),
                    'portal_url': _build_portal_url(token),
                    'rfps': rfp_rows,
                    'documents': documents,
                    'messages': messages,
                },
            }
        ), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading vendor portal', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@vendor_portal_bp.route('/token/<string:token>/rfps/<int:rfp_vendor_id>', methods=['GET'])
def get_vendor_portal_rfp(token: str, rfp_vendor_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            company_row = _load_portal_company(cur, token)
            if not company_row:
                return jsonify({'success': False, 'message': 'Invalid or disabled portal token'}), 404

            cur.execute(
                '''
                SELECT rv.id, rv.rfp_id, rv.vendor_company_id, rv.status, rv.token, rv.contact_email,
                       r.title, r.description, r.due_date, r.status
                FROM rfp_vendors rv
                JOIN rfps r ON r.id = rv.rfp_id
                WHERE rv.id = %s AND rv.vendor_company_id = %s
                ''',
                (rfp_vendor_id, company_row[0]),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'RFP not found for this vendor'}), 404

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
                (rfp_vendor_id,),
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
                quote_payload = {
                    'id': existing_quote[0],
                    'total_price': float(existing_quote[1] or 0),
                    'lead_time': existing_quote[2],
                    'notes': existing_quote[3],
                    'attachment_url': existing_quote[4],
                    'submitted_at': _now_iso(existing_quote[5]),
                    'items': [
                        {
                            'rfp_line_item_id': q[0],
                            'unit_price': float(q[1] or 0),
                            'total_price': float(q[2] or 0),
                            'lead_time': q[3],
                            'notes': q[4],
                        }
                        for q in cur.fetchall()
                    ],
                }

            cur.execute('UPDATE companies SET portal_last_accessed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = %s', (company_row[0],))
            _record_access(cur, int(company_row[0]), token, 'rfp.viewed')

        return jsonify(
            {
                'success': True,
                'data': {
                    'rfp_vendor_id': row[0],
                    'rfp_id': row[1],
                    'vendor_company_id': row[2],
                    'vendor_status': row[3],
                    'vendor_token': row[4],
                    'contact_email': row[5],
                    'title': row[6],
                    'description': row[7],
                    'due_date': _now_iso(row[8]),
                    'rfp_status': row[9],
                    'line_items': line_items,
                    'existing_quote': quote_payload,
                },
            }
        ), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading vendor RFP', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@vendor_portal_bp.route('/token/<string:token>/rfps/<int:rfp_vendor_id>/quote', methods=['POST'])
def submit_vendor_portal_quote(token: str, rfp_vendor_id: int):
    conn = None
    try:
        if request.content_type and 'multipart/form-data' in request.content_type:
            payload_raw = request.form.get('payload') or '{}'
            payload = json.loads(payload_raw)
            attachment_file = request.files.get('attachment')
        else:
            payload = request.get_json(silent=True) or {}
            attachment_file = None

        conn = get_db_connection()
        with conn.cursor() as cur:
            company_row = _load_portal_company(cur, token)
            if not company_row:
                return jsonify({'success': False, 'message': 'Invalid or disabled portal token'}), 404

            cur.execute(
                '''
                SELECT rv.id, rv.rfp_id, rv.vendor_company_id, rv.token, rv.status, r.due_date
                FROM rfp_vendors rv
                JOIN rfps r ON r.id = rv.rfp_id
                WHERE rv.id = %s AND rv.vendor_company_id = %s
                ''',
                (rfp_vendor_id, company_row[0]),
            )
            token_row = cur.fetchone()
            if not token_row:
                return jsonify({'success': False, 'message': 'RFP not found for this vendor'}), 404

            due_date = token_row[5]
            if due_date and datetime.utcnow() > due_date:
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

            attachment_url = _generate_public_attachment_path(
                rfp_id=int(token_row[1]),
                token=token,
                rfp_vendor_id=rfp_vendor_id,
                file_obj=attachment_file,
            )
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
                    rfp_vendor_id,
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
                (rfp_vendor_id,),
            )
            cur.execute('UPDATE companies SET portal_last_accessed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = %s', (company_row[0],))
            _record_access(cur, int(company_row[0]), token, 'quote.submitted')
            log_activity_event(
                'vendor_portal.quote_submitted',
                user_id=None,
                entity_type='rfp_vendor',
                entity_id=int(rfp_vendor_id),
                description='Vendor quote submitted from portal',
                metadata={
                    'company_id': int(company_row[0]),
                    'rfp_id': int(token_row[1]),
                    'total_price': round(total_price_sum, 2),
                    'line_items': len(normalized_items),
                },
                triggered_by='vendor_portal',
            )
            conn.commit()

        return jsonify(
            {
                'success': True,
                'message': 'Quote submitted successfully',
                'data': {
                    'rfp_vendor_id': rfp_vendor_id,
                    'total_price': round(total_price_sum, 2),
                    'items': normalized_items,
                    'attachment_url': attachment_url,
                },
            }
        ), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error submitting quote', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@vendor_portal_bp.route('/token/<string:token>/documents', methods=['GET'])
def list_vendor_portal_documents(token: str):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            company_row = _load_portal_company(cur, token)
            if not company_row:
                return jsonify({'success': False, 'message': 'Invalid or disabled portal token'}), 404

            cur.execute(
                '''
                SELECT rv.id
                FROM rfp_vendors rv
                WHERE rv.vendor_company_id = %s
                ORDER BY rv.created_at DESC
                ''',
                (company_row[0],),
            )
            rfp_vendor_ids = [int(row[0]) for row in cur.fetchall()]
            documents = _fetch_shared_documents(cur, int(company_row[0]), rfp_vendor_ids)
            cur.execute('UPDATE companies SET portal_last_accessed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = %s', (company_row[0],))
            _record_access(cur, int(company_row[0]), token, 'documents.viewed')

        return jsonify({'success': True, 'data': documents}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading vendor documents', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@vendor_portal_bp.route('/token/<string:token>/messages', methods=['GET'])
def list_vendor_portal_messages(token: str):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            company_row = _load_portal_company(cur, token)
            if not company_row:
                return jsonify({'success': False, 'message': 'Invalid or disabled portal token'}), 404

            cur.execute(
                '''
                SELECT id, message_type, subject, message, status, attachments, response_message, created_at, responded_at, rfp_id, rfp_vendor_id
                FROM vendor_portal_messages
                WHERE company_id = %s
                ORDER BY created_at DESC
                ''',
                (company_row[0],),
            )
            messages = [
                {
                    'id': row[0],
                    'message_type': row[1],
                    'subject': row[2],
                    'message': row[3],
                    'status': row[4],
                    'attachments': row[5] or [],
                    'response_message': row[6],
                    'created_at': _now_iso(row[7]),
                    'responded_at': _now_iso(row[8]),
                    'rfp_id': row[9],
                    'rfp_vendor_id': row[10],
                }
                for row in cur.fetchall()
            ]
            cur.execute('UPDATE companies SET portal_last_accessed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = %s', (company_row[0],))
            _record_access(cur, int(company_row[0]), token, 'messages.viewed')

        return jsonify({'success': True, 'data': messages}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading vendor messages', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@vendor_portal_bp.route('/token/<string:token>/messages', methods=['POST'])
def create_vendor_portal_message(token: str):
    conn = None
    try:
        payload = request.get_json(silent=True) or {}
        attachments = payload.get('attachments') if isinstance(payload.get('attachments'), list) else []
        subject = (payload.get('subject') or '').strip() or None
        message = (payload.get('message') or payload.get('question') or '').strip()
        message_type = (payload.get('message_type') or payload.get('type') or 'rfi').strip().lower()
        rfp_vendor_id = payload.get('rfp_vendor_id')
        rfp_id = payload.get('rfp_id')

        if not message:
            return jsonify({'success': False, 'message': 'message is required'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            company_row = _load_portal_company(cur, token)
            if not company_row:
                return jsonify({'success': False, 'message': 'Invalid or disabled portal token'}), 404

            cur.execute(
                '''
                INSERT INTO vendor_portal_messages (
                    company_id, rfp_id, rfp_vendor_id, message_type, subject, message, attachments, created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING id
                ''',
                (
                    company_row[0],
                    rfp_id,
                    rfp_vendor_id,
                    message_type,
                    subject,
                    message,
                    json.dumps(attachments),
                ),
            )
            message_id = int(cur.fetchone()[0])
            cur.execute('UPDATE companies SET portal_last_accessed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = %s', (company_row[0],))
            _record_access(cur, int(company_row[0]), token, f'message.created:{message_type}')
            conn.commit()

        return jsonify({'success': True, 'message': 'Message sent successfully', 'data': {'id': message_id}}), 201
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error sending portal message', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@vendor_portal_bp.route('/token/<string:token>/rfp-vendors/<int:rfp_vendor_id>/attachments', methods=['GET'])
def list_vendor_portal_attachments(token: str, rfp_vendor_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            company_row = _load_portal_company(cur, token)
            if not company_row:
                return jsonify({'success': False, 'message': 'Invalid or disabled portal token'}), 404

            cur.execute(
                '''
                SELECT id, attachment_url, submitted_at
                FROM vendor_quotes
                WHERE rfp_vendor_id = %s
                ''',
                (rfp_vendor_id,),
            )
            quote_row = cur.fetchone()
            attachments = []
            if quote_row and quote_row[1]:
                attachments.append(
                    {
                        'type': 'quote_attachment',
                        'url': quote_row[1],
                        'submitted_at': _now_iso(quote_row[2]),
                    }
                )

        return jsonify({'success': True, 'data': attachments}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading attachments', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@vendor_portal_bp.route('/attachments/<int:rfp_vendor_id>/<path:relative_path>', methods=['GET'])
def get_vendor_portal_attachment(rfp_vendor_id: int, relative_path: str):
    conn = None
    try:
        token = (request.args.get('token') or '').strip()
        if not token:
            return jsonify({'success': False, 'message': 'Token is required'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT rv.id, rv.token, rv.vendor_company_id, vq.attachment_url
                FROM rfp_vendors rv
                LEFT JOIN vendor_quotes vq ON vq.rfp_vendor_id = rv.id
                WHERE rv.id = %s
                ''',
                (rfp_vendor_id,),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Attachment not found'}), 404

            company_row = _load_portal_company(cur, token)
            if not company_row or int(company_row[0]) != int(row[2]):
                return jsonify({'success': False, 'message': 'Invalid token for attachment'}), 403

            expected_ref = f'/api/rfps/attachments/{rfp_vendor_id}/{relative_path}'
            if (row[3] or '') != expected_ref:
                return jsonify({'success': False, 'message': 'Attachment reference mismatch'}), 403

        backend_root = Path(__file__).resolve().parent.parent
        target = (backend_root / relative_path).resolve()
        if not str(target).startswith(str(RFP_UPLOAD_ROOT.resolve())):
            return jsonify({'success': False, 'message': 'Invalid path'}), 400
        if not target.exists():
            return jsonify({'success': False, 'message': 'Attachment not found'}), 404
        return send_file(target)
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading attachment', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()
