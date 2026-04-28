import base64
import json
import os
import re
from datetime import date, datetime, timedelta
from io import BytesIO
from pathlib import Path
from typing import Any, Dict, List, Optional
from uuid import uuid4

from flask import jsonify, request
from openai import OpenAI, APIConnectionError as OpenAIConnectionError
from werkzeug.utils import secure_filename

from activity.routes import log_activity_event
from core.auth.routes import token_required
from quality import quality_bp
from utils.db import get_db_connection
from ai import routes as ai_routes

UPLOAD_ROOT = Path(__file__).resolve().parent.parent / 'uploads' / 'quality'
PHOTO_ROOT = UPLOAD_ROOT / 'punch_photos'
ALLOWED_PHOTO_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.webp', '.gif'}

_LOCAL_LLM_BASE_URL = getattr(ai_routes, '_LOCAL_LLM_BASE_URL', 'http://127.0.0.1:8000/v1')
_LOCAL_LLM_API_KEY = getattr(ai_routes, '_LOCAL_LLM_API_KEY', 'sk-no-key-required')
_LOCAL_LLM_MODEL = getattr(ai_routes, '_LOCAL_LLM_MODEL', 'llama-4-scout')
_LOCAL_LLM_TIMEOUT = float(getattr(ai_routes, '_LOCAL_LLM_TIMEOUT', 120))
_LOCAL_USER_CONTENT = getattr(ai_routes, '_local_user_content', None)


def _now_iso(value):
    return value.isoformat() if value else None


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


def _parse_json_dict(value):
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


def _parse_json_list(value):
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


def _to_bool(value) -> bool:
    if isinstance(value, bool):
        return value
    if value in (None, ''):
        return False
    return str(value).strip().lower() in {'1', 'true', 'yes', 'on'}


def _to_int(value, default: Optional[int] = None) -> Optional[int]:
    try:
        if value in (None, ''):
            return default
        return int(value)
    except Exception:
        return default


def _to_text(value) -> Optional[str]:
    if value in (None, ''):
        return None
    text = str(value).strip()
    return text or None


def _serialize_punch_item(row):
    return {
        'id': row[0],
        'punch_number': row[1],
        'project_id': row[2],
        'lead_bid_id': row[3],
        'change_order_id': row[4],
        'ai_review_id': row[5],
        'source_type': row[6],
        'title': row[7],
        'status': row[8],
        'severity': row[9],
        'trade_type': row[10],
        'trade_name': row[11],
        'location': row[12],
        'sheet_number': row[13],
        'description': row[14],
        'assigned_company_id': row[15],
        'assigned_contact_id': row[16],
        'due_date': row[17].isoformat() if row[17] else None,
        'resolved_at': row[18].isoformat() if row[18] else None,
        'resolution_notes': row[19],
        'photos': _parse_json_list(row[20]),
        'ai_summary': _parse_json_dict(row[21]),
        'created_from_ai': bool(row[22]),
        'vendor_visible': bool(row[23]),
        'created_by': row[24],
        'updated_by': row[25],
        'created_at': row[26].isoformat() if row[26] else None,
        'updated_at': row[27].isoformat() if row[27] else None,
        'is_deleted': bool(row[28]),
    }


def _serialize_safety_log(row):
    return {
        'id': row[0],
        'project_id': row[1],
        'log_date': row[2].isoformat() if row[2] else None,
        'weather': row[3],
        'crew_count': row[4],
        'notes': row[5],
        'ai_summary': _parse_json_dict(row[6]),
        'created_by': row[7],
        'created_at': row[8].isoformat() if row[8] else None,
        'updated_at': row[9].isoformat() if row[9] else None,
    }


def _log_punch_event(conn, punch_item_id: int, actor_user_id: Optional[int], actor_email: Optional[str], action: str, metadata: Optional[Dict[str, Any]] = None):
    with conn.cursor() as cur:
        cur.execute(
            '''
            INSERT INTO punch_item_audit_logs (punch_item_id, actor_user_id, actor_email, action, metadata)
            VALUES (%s, %s, %s, %s, %s)
            ''',
            (punch_item_id, actor_user_id, actor_email, action, json.dumps(metadata or {})),
        )


def _ensure_dirs():
    PHOTO_ROOT.mkdir(parents=True, exist_ok=True)


def _save_photos(project_id: int, photos) -> List[Dict[str, Any]]:
    _ensure_dirs()
    saved: List[Dict[str, Any]] = []
    if not photos:
        return saved

    project_dir = PHOTO_ROOT / str(project_id)
    project_dir.mkdir(parents=True, exist_ok=True)

    for photo in photos:
        if not photo:
            continue
        original_name = secure_filename(getattr(photo, 'filename', '') or '')
        ext = Path(original_name).suffix.lower() if original_name else ''
        if ext not in ALLOWED_PHOTO_EXTENSIONS:
            ext = '.bin'
        filename = f'{uuid4().hex}{ext}'
        target = project_dir / filename
        photo.save(target)
        relative_path = target.relative_to(UPLOAD_ROOT)
        saved.append(
            {
                'filename': filename,
                'original_filename': original_name or filename,
                'path': f'/api/quality/photos/{relative_path.as_posix()}',
                'content_type': getattr(photo, 'content_type', None),
            }
        )
    return saved


def _save_encoded_photos(project_id: int, photos: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    _ensure_dirs()
    saved: List[Dict[str, Any]] = []
    if not photos:
        return saved

    project_dir = PHOTO_ROOT / str(project_id)
    project_dir.mkdir(parents=True, exist_ok=True)
    mime_ext_map = {
        'image/jpeg': '.jpg',
        'image/jpg': '.jpg',
        'image/png': '.png',
        'image/webp': '.webp',
        'image/gif': '.gif',
    }

    for photo in photos:
        if not isinstance(photo, dict):
            continue
        data_url = _to_text(photo.get('data_url') or photo.get('dataUrl') or photo.get('base64'))
        if not data_url or ',' not in data_url:
            continue
        header, encoded = data_url.split(',', 1)
        content_type = 'image/jpeg'
        ext = '.jpg'
        if header.startswith('data:') and ';base64' in header:
            content_type = header[5:header.index(';base64')] or content_type
            ext = mime_ext_map.get(content_type.lower(), '.jpg')
        filename = f'{uuid4().hex}{ext if ext.startswith(".") else ".jpg"}'
        target = project_dir / filename
        target.write_bytes(base64.b64decode(encoded))
        relative_path = target.relative_to(UPLOAD_ROOT)
        saved.append(
            {
                'filename': filename,
                'original_filename': _to_text(photo.get('name') or photo.get('filename') or photo.get('original_filename')) or filename,
                'path': f'/api/quality/photos/{relative_path.as_posix()}',
                'content_type': content_type,
            }
        )
    return saved


def _photo_file_to_data_url(photo) -> str:
    content_type = getattr(photo, 'content_type', None) or 'image/jpeg'
    file_bytes = photo.read()
    try:
        photo.seek(0)
    except Exception:
        pass
    encoded = base64.b64encode(file_bytes).decode('utf-8')
    return f'data:{content_type};base64,{encoded}'


def _extract_json_payload(text: str) -> Dict[str, Any]:
    if not text:
        return {}
    candidates = [text]
    fenced = re.search(r'```(?:json)?\s*(\{.*?\}|\[.*?\])\s*```', text, re.S)
    if fenced:
        candidates.insert(0, fenced.group(1))
    for candidate in candidates:
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
            if isinstance(parsed, list):
                return {'findings': parsed}
        except Exception:
            continue
    return {'raw': text}


def _project_context(project_id: Optional[int]) -> Dict[str, Any]:
    if not project_id:
        return {}
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            # Prefer the canonical project record, but keep the legacy lead fallback
            # so the photo-review flow still works for lead-linked punch items.
            cur.execute(
                '''
                SELECT id, project_number, project_name, client_name, status, trade, market_sector, location, due_date, is_government_project, is_prevailing_wage
                FROM projects
                WHERE id = %s
                ''',
                (project_id,),
            )
            row = cur.fetchone()
            if row:
                return {
                    'project_id': row[0],
                    'project_number': row[1],
                    'project_name': row[2],
                    'client_name': row[3],
                    'status': row[4],
                    'trade': row[5],
                    'market_sector': row[6],
                    'location': row[7],
                    'due_date': row[8].isoformat() if row[8] else None,
                    'is_government_project': bool(row[9]),
                    'is_prevailing_wage': bool(row[10]),
                }

            cur.execute(
                '''
                SELECT id, project_number, project_name, client_name, status, trade, market_sector, location, due_date, is_government_project, is_prevailing_wage
                FROM leads
                WHERE id = %s
                ''',
                (project_id,),
            )
            row = cur.fetchone()
            if not row:
                return {'project_id': project_id}
            return {
                'project_id': row[0],
                'project_number': row[1],
                'project_name': row[2],
                'client_name': row[3],
                'status': row[4],
                'trade': row[5],
                'market_sector': row[6],
                'location': row[7],
                'due_date': row[8].isoformat() if row[8] else None,
                'is_government_project': bool(row[9]),
                'is_prevailing_wage': bool(row[10]),
            }
    finally:
        conn.close()


def _build_ai_messages(project_context: Dict[str, Any], user_message: str, images: List[Dict[str, Any]]):
    system_prompt = (
        'You are an expert construction safety and quality compliance inspector for California commercial and government projects. '
        'Analyze photos for CBC, Title 24, ADA, fire protection, egress, housekeeping, fall protection, finish workmanship, '
        'and general punch-list defects. Return ONLY valid JSON. '
        'The JSON object must contain: summary (string), overall_severity (critical|major|minor|observation), '
        'and findings (array). Each finding must include title, description, severity, trade_name, trade_type, location, '
        'sheet_number, due_days, assigned_trade, code_citations, suggested_fix, photo_notes. '
        'Prefer concise, actionable findings suitable for creating punch list items that can be inserted directly into the '
        'PunchListItem workflow.'
    )
    if project_context:
        system_prompt += f"\n\nProject context: {json.dumps(project_context)}"
    user_prompt = user_message.strip() or 'Please inspect the attached photos and identify punch list items.'
    if callable(_LOCAL_USER_CONTENT):
        return [
            {'role': 'system', 'content': system_prompt},
            {'role': 'user', 'content': _LOCAL_USER_CONTENT(user_prompt, images)},
        ]
    content: List[Dict[str, Any]] = [{'type': 'text', 'text': user_prompt}]
    for image in images:
        content.append({'type': 'image_url', 'image_url': {'url': image['data_url']}})
    return [
        {'role': 'system', 'content': system_prompt},
        {'role': 'user', 'content': content},
    ]


def _run_local_photo_review(project_id: Optional[int], user_message: str, images: List[Dict[str, Any]]):
    project_context = _project_context(project_id)
    messages = _build_ai_messages(project_context, user_message, images)
    client = OpenAI(api_key=_LOCAL_LLM_API_KEY, base_url=_LOCAL_LLM_BASE_URL, timeout=_LOCAL_LLM_TIMEOUT)
    response = client.chat.completions.create(
        model=_LOCAL_LLM_MODEL,
        messages=messages,
        temperature=0.15,
        max_tokens=2200,
    )
    return response.choices[0].message.content or ''


def _normalize_findings(ai_payload: Dict[str, Any], project_id: Optional[int], ai_review_id: Optional[int], source_type: str):
    findings = ai_payload.get('findings') if isinstance(ai_payload.get('findings'), list) else []
    if not findings:
        findings = [{
            'title': ai_payload.get('summary') or 'Punch item',
            'description': ai_payload.get('summary') or ai_payload.get('raw') or 'Review result requires follow-up.',
            'severity': ai_payload.get('overall_severity') or 'minor',
            'trade_name': None,
            'trade_type': None,
            'location': None,
            'sheet_number': None,
            'due_days': 3,
            'assigned_trade': None,
            'code_citations': ai_payload.get('code_citations') or [],
            'suggested_fix': ai_payload.get('suggested_fix') or None,
            'photo_notes': ai_payload.get('photo_notes') or None,
        }]

    normalized = []
    for item in findings:
        if not isinstance(item, dict):
            continue
        severity = _to_text(item.get('severity')) or 'minor'
        due_days = _to_int(item.get('due_days') or item.get('dueDays') or 0, 0) or 0
        normalized.append(
            {
                'project_id': project_id,
                'ai_review_id': ai_review_id,
                'source_type': source_type,
                'title': _to_text(item.get('title')) or _to_text(item.get('finding_title')) or _to_text(item.get('summary')),
                'severity': severity.lower(),
                'trade_type': _to_text(item.get('trade_type') or item.get('tradeType') or item.get('assigned_trade') or item.get('assignedTrade')),
                'trade_name': _to_text(item.get('trade_name') or item.get('assigned_trade')),
                'location': _to_text(item.get('location')),
                'sheet_number': _to_text(item.get('sheet_number')),
                'description': _to_text(item.get('description') or item.get('title') or item.get('suggested_fix')) or 'Punch item',
                'due_date': (datetime.utcnow() + timedelta(days=due_days)).date().isoformat() if due_days else None,
                'assigned_company_id': None,
                'assigned_contact_id': None,
                'photos': item.get('photos') if isinstance(item.get('photos'), list) else [],
                'ai_summary': ai_payload,
                'created_from_ai': True,
                'vendor_visible': True,
                'resolution_notes': None,
            }
        )
    return normalized


def ensure_quality_tables():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS punch_items (
                    id SERIAL PRIMARY KEY,
                    punch_number VARCHAR(32),
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    lead_bid_id INTEGER NULL REFERENCES leads(id) ON DELETE SET NULL,
                    change_order_id INTEGER NULL REFERENCES change_orders(id) ON DELETE SET NULL,
                    ai_review_id INTEGER NULL REFERENCES drawing_annotations(id) ON DELETE SET NULL,
                    source_type VARCHAR(40) NOT NULL DEFAULT 'manual',
                    title VARCHAR(255),
                    status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
                    severity VARCHAR(20) NOT NULL DEFAULT 'minor',
                    trade_type VARCHAR(120),
                    trade_name VARCHAR(120),
                    location VARCHAR(255),
                    sheet_number VARCHAR(80),
                    description TEXT NOT NULL,
                    assigned_company_id INTEGER NULL REFERENCES companies(id) ON DELETE SET NULL,
                    assigned_contact_id INTEGER NULL REFERENCES contacts(id) ON DELETE SET NULL,
                    due_date TIMESTAMP,
                    resolved_at TIMESTAMP,
                    resolution_notes TEXT,
                    photos JSONB NOT NULL DEFAULT '[]'::jsonb,
                    ai_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_from_ai BOOLEAN NOT NULL DEFAULT FALSE,
                    vendor_visible BOOLEAN NOT NULL DEFAULT TRUE,
                    created_by INTEGER NULL REFERENCES users(id),
                    updated_by INTEGER NULL REFERENCES users(id),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    is_deleted BOOLEAN NOT NULL DEFAULT FALSE
                )
                '''
            )
            cur.execute('CREATE SEQUENCE IF NOT EXISTS punch_item_number_seq START 1')
            cur.execute("ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS lead_bid_id INTEGER NULL REFERENCES leads(id) ON DELETE SET NULL")
            cur.execute("ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS change_order_id INTEGER NULL REFERENCES change_orders(id) ON DELETE SET NULL")
            cur.execute("ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS ai_review_id INTEGER NULL REFERENCES drawing_annotations(id) ON DELETE SET NULL")
            cur.execute("ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS title VARCHAR(255)")
            cur.execute("ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS vendor_visible BOOLEAN NOT NULL DEFAULT TRUE")
            cur.execute("ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE")
            cur.execute("ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS photos JSONB NOT NULL DEFAULT '[]'::jsonb")
            cur.execute("ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS ai_summary JSONB NOT NULL DEFAULT '{}'::jsonb")
            cur.execute("ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS trade_type VARCHAR(120)")
            cur.execute("ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS created_from_ai BOOLEAN NOT NULL DEFAULT FALSE")

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS punch_item_audit_logs (
                    id SERIAL PRIMARY KEY,
                    punch_item_id INTEGER NOT NULL REFERENCES punch_items(id) ON DELETE CASCADE,
                    actor_user_id INTEGER REFERENCES users(id),
                    actor_email VARCHAR(255),
                    action VARCHAR(80) NOT NULL,
                    metadata JSONB DEFAULT '{}'::jsonb,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS daily_safety_logs (
                    id SERIAL PRIMARY KEY,
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    log_date DATE NOT NULL,
                    weather VARCHAR(120),
                    crew_count INTEGER,
                    notes TEXT,
                    ai_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_by INTEGER REFERENCES users(id),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(project_id, log_date)
                )
                '''
            )

            if not _column_exists(cur, 'punch_items', 'punch_number'):
                cur.execute('ALTER TABLE punch_items ADD COLUMN punch_number VARCHAR(32)')

            cur.execute('CREATE INDEX IF NOT EXISTS idx_punch_items_project_id ON punch_items(project_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_punch_items_status ON punch_items(status)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_punch_items_severity ON punch_items(severity)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_punch_items_trade_type ON punch_items(trade_type)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_punch_items_assigned_company_id ON punch_items(assigned_company_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_punch_items_lead_bid_id ON punch_items(lead_bid_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_punch_items_change_order_id ON punch_items(change_order_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_punch_items_ai_review_id ON punch_items(ai_review_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_punch_item_audit_logs_punch_item_id ON punch_item_audit_logs(punch_item_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_daily_safety_logs_project_id ON daily_safety_logs(project_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_daily_safety_logs_log_date ON daily_safety_logs(log_date)')

            cur.execute(
                '''
                WITH missing AS (
                    SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
                    FROM punch_items
                    WHERE punch_number IS NULL OR punch_number = ''
                )
                UPDATE punch_items p
                SET punch_number = 'PN-' || LPAD(missing.rn::text, 6, '0')
                FROM missing
                WHERE p.id = missing.id
                '''
            )
            cur.execute("ALTER TABLE punch_items ALTER COLUMN punch_number SET DEFAULT ('PN-' || LPAD(nextval('punch_item_number_seq')::text, 6, '0'))")
            cur.execute("ALTER TABLE punch_items ALTER COLUMN punch_number SET NOT NULL")
        conn.commit()
        print('quality tables ensured')
    except Exception as exc:
        print(f'Error ensuring quality tables: {exc}')
    finally:
        if conn:
            conn.close()


def _ensure_punch_number(cur, punch_item_id: int):
    cur.execute(
        '''
        SELECT punch_number
        FROM punch_items
        WHERE id = %s
        ''',
        (punch_item_id,),
    )
    row = cur.fetchone()
    if not row or row[0]:
        return
    cur.execute('SELECT nextval(\'punch_item_number_seq\')')
    next_number = int(cur.fetchone()[0])
    punch_number = f'PN-{next_number:06d}'
    cur.execute('UPDATE punch_items SET punch_number = %s WHERE id = %s', (punch_number, punch_item_id))


def _insert_punch_item(cur, *, item: Dict[str, Any], user_id: Optional[int], email: Optional[str]) -> int:
    cur.execute(
        '''
        INSERT INTO punch_items (
            project_id, lead_bid_id, change_order_id, ai_review_id, source_type,
            title, status, severity, trade_type, trade_name, location, sheet_number, description,
            assigned_company_id, assigned_contact_id, due_date, photos, ai_summary,
            created_from_ai, vendor_visible, created_by, updated_by, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        RETURNING id
        ''',
        (
            item['project_id'],
            item.get('lead_bid_id'),
            item.get('change_order_id'),
            item.get('ai_review_id'),
            item.get('source_type') or 'manual',
            item.get('title'),
            (item.get('status') or 'OPEN').upper(),
            (item.get('severity') or 'minor').lower(),
            item.get('trade_type') or item.get('trade_name'),
            item.get('trade_name'),
            item.get('location'),
            item.get('sheet_number'),
            item.get('description'),
            item.get('assigned_company_id'),
            item.get('assigned_contact_id'),
            item.get('due_date'),
            json.dumps(item.get('photos') or []),
            json.dumps(item.get('ai_summary') or {}),
            bool(item.get('created_from_ai', False)),
            bool(item.get('vendor_visible', True)),
            user_id,
            user_id,
        ),
    )
    punch_item_id = int(cur.fetchone()[0])
    _ensure_punch_number(cur, punch_item_id)
    _log_punch_event(
        cur.connection,
        punch_item_id,
        user_id,
        email,
        'punch_item.created',
        {'source_type': item.get('source_type') or 'manual'},
    )
    return punch_item_id


@quality_bp.route('/projects/<int:project_id>/punch-items', methods=['POST'])
@token_required
def create_project_punch_items(current_user_id, current_email, project_id: int):
    conn = None
    try:
        payload = request.get_json(silent=True) or {}
        items = payload.get('items') if isinstance(payload.get('items'), list) else [payload]
        if not items:
            return jsonify({'success': False, 'message': 'At least one punch item is required'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT id FROM projects WHERE id = %s', (project_id,))
            if not cur.fetchone():
                return jsonify({'success': False, 'message': 'Project not found'}), 404

            created_ids = []
            for raw in items:
                if not isinstance(raw, dict):
                    continue
                description = _to_text(raw.get('description'))
                if not description:
                    return jsonify({'success': False, 'message': 'description is required'}), 400
                item = {
                    'project_id': project_id,
                    'lead_bid_id': _to_int(raw.get('lead_bid_id') or raw.get('leadBidId')),
                    'change_order_id': _to_int(raw.get('change_order_id') or raw.get('changeOrderId')),
                    'ai_review_id': _to_int(raw.get('ai_review_id') or raw.get('aiReviewId')),
                    'source_type': _to_text(raw.get('source_type') or raw.get('sourceType')) or 'manual',
                    'title': _to_text(raw.get('title')),
                    'status': _to_text(raw.get('status')) or 'OPEN',
                    'severity': (_to_text(raw.get('severity')) or 'minor').lower(),
                    'trade_type': _to_text(raw.get('trade_type') or raw.get('tradeType')),
                    'trade_name': _to_text(raw.get('trade_name') or raw.get('tradeName')),
                    'location': _to_text(raw.get('location')),
                    'sheet_number': _to_text(raw.get('sheet_number') or raw.get('sheetNumber')),
                    'description': description,
                    'assigned_company_id': _to_int(raw.get('assigned_company_id') or raw.get('assignedCompanyId')),
                    'assigned_contact_id': _to_int(raw.get('assigned_contact_id') or raw.get('assignedContactId')),
                    'due_date': raw.get('due_date') or raw.get('dueDate'),
                    'photos': raw.get('photos') if isinstance(raw.get('photos'), list) else [],
                    'ai_summary': raw.get('ai_summary') if isinstance(raw.get('ai_summary'), dict) else {},
                    'created_from_ai': _to_bool(raw.get('created_from_ai') or raw.get('createdFromAi')),
                    'vendor_visible': _to_bool(raw.get('vendor_visible', True)),
                }
                created_ids.append(_insert_punch_item(cur, item=item, user_id=current_user_id, email=current_email))
            conn.commit()
        try:
            from schedule.routes import refresh_project_schedule_from_context

            refresh_project_schedule_from_context(project_id, current_user_id=current_user_id, current_email=current_email, reason='punch-created')
        except Exception:
            pass
        return jsonify({'success': True, 'message': 'Punch items created successfully', 'data': {'created_ids': created_ids}}), 201
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error creating punch items', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@quality_bp.route('/projects/<int:project_id>/punch-list', methods=['GET'])
@token_required
def get_project_punch_list(current_user_id, current_email, project_id: int):
    conn = None
    try:
        status_filter = request.args.get('status')
        severity_filter = request.args.get('severity')
        trade_filter = request.args.get('trade')
        assigned_company_id = _to_int(request.args.get('assigned_company_id') or request.args.get('assignedCompanyId'))
        include_deleted = _to_bool(request.args.get('include_deleted'))

        conn = get_db_connection()
        with conn.cursor() as cur:
            query = '''
                  SELECT id, punch_number, project_id, lead_bid_id, change_order_id, ai_review_id,
                      source_type, title, status, severity, trade_type, trade_name, location, sheet_number, description,
                      assigned_company_id, assigned_contact_id, due_date, resolved_at, resolution_notes,
                      photos, ai_summary, created_from_ai, vendor_visible, created_by, updated_by, created_at, updated_at, is_deleted
                FROM punch_items
                WHERE project_id = %s
            '''
            params: List[Any] = [project_id]
            if not include_deleted:
                query += ' AND is_deleted = FALSE'
            if status_filter:
                query += ' AND LOWER(status) = LOWER(%s)'
                params.append(status_filter)
            if severity_filter:
                query += ' AND LOWER(severity) = LOWER(%s)'
                params.append(severity_filter)
            if trade_filter:
                query += ' AND LOWER(COALESCE(trade_name, \'\')) = LOWER(%s)'
                params.append(trade_filter)
            if assigned_company_id:
                query += ' AND assigned_company_id = %s'
                params.append(assigned_company_id)
            query += ' ORDER BY due_date ASC NULLS LAST, severity ASC, created_at DESC'
            cur.execute(query, tuple(params))
            rows = [_serialize_punch_item(row) for row in cur.fetchall()]

            stats = {
                'open_count': sum(1 for row in rows if str(row['status']).upper() == 'OPEN'),
                'resolved_count': sum(1 for row in rows if str(row['status']).upper() == 'RESOLVED'),
                'critical_count': sum(1 for row in rows if str(row['severity']).lower() == 'critical'),
            }

        return jsonify({'success': True, 'data': {'items': rows, 'stats': stats}}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading punch list', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@quality_bp.route('/punch-items/<int:punch_item_id>', methods=['PATCH'])
@token_required
def update_punch_item(current_user_id, current_email, punch_item_id: int):
    conn = None
    try:
        payload = request.get_json(silent=True) or {}
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT id FROM punch_items WHERE id = %s AND is_deleted = FALSE', (punch_item_id,))
            if not cur.fetchone():
                return jsonify({'success': False, 'message': 'Punch item not found'}), 404

            fields = []
            values: List[Any] = []
            for column, keys in [
                ('status', ['status']),
                ('severity', ['severity']),
                ('title', ['title']),
                ('trade_type', ['trade_type', 'tradeType']),
                ('trade_name', ['trade_name', 'tradeName']),
                ('location', ['location']),
                ('sheet_number', ['sheet_number', 'sheetNumber']),
                ('description', ['description']),
                ('assigned_company_id', ['assigned_company_id', 'assignedCompanyId']),
                ('assigned_contact_id', ['assigned_contact_id', 'assignedContactId']),
                ('due_date', ['due_date', 'dueDate']),
                ('resolution_notes', ['resolution_notes', 'resolutionNotes']),
                ('vendor_visible', ['vendor_visible', 'vendorVisible']),
                ('photos', ['photos']),
                ('ai_summary', ['ai_summary', 'aiSummary']),
            ]:
                for key in keys:
                    if key in payload:
                        value = payload.get(key)
                        if column in {'assigned_company_id', 'assigned_contact_id'}:
                            value = _to_int(value)
                        elif column == 'vendor_visible':
                            value = _to_bool(value)
                        elif column in {'photos', 'ai_summary'}:
                            value = json.dumps(value if isinstance(value, (list, dict)) else [] if column == 'photos' else {})
                        fields.append(f'{column} = %s')
                        values.append(value)
                        break
            if 'status' in payload and str(payload.get('status')).upper() == 'RESOLVED':
                fields.append('resolved_at = CURRENT_TIMESTAMP')
            fields.append('updated_by = %s')
            values.append(current_user_id)
            fields.append('updated_at = CURRENT_TIMESTAMP')
            if not fields:
                return jsonify({'success': False, 'message': 'No updatable fields provided'}), 400

            values.append(punch_item_id)
            cur.execute(f'UPDATE punch_items SET {", ".join(fields)} WHERE id = %s', tuple(values))
            _log_punch_event(cur.connection, punch_item_id, current_user_id, current_email, 'punch_item.updated', {'fields': list(payload.keys())})
            conn.commit()
        return jsonify({'success': True, 'message': 'Punch item updated successfully'}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error updating punch item', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@quality_bp.route('/punch-items/<int:punch_item_id>/resolve', methods=['POST'])
@token_required
def resolve_punch_item(current_user_id, current_email, punch_item_id: int):
    conn = None
    try:
        if request.content_type and 'multipart/form-data' in request.content_type:
            payload_raw = request.form.get('payload') or '{}'
            payload = json.loads(payload_raw)
            proof_files = request.files.getlist('photos') or request.files.getlist('proof_photos')
        else:
            payload = request.get_json(silent=True) or {}
            proof_files = []

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT project_id, photos
                FROM punch_items
                WHERE id = %s AND is_deleted = FALSE
                ''',
                (punch_item_id,),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Punch item not found'}), 404

            project_id = int(row[0])
            existing_photos = _parse_json_list(row[1])
            saved_photos = _save_photos(project_id, proof_files) if proof_files else []
            combined_photos = existing_photos + saved_photos

            updates = ["status = 'RESOLVED'", 'resolved_at = CURRENT_TIMESTAMP', 'updated_by = %s', 'updated_at = CURRENT_TIMESTAMP']
            values: List[Any] = [current_user_id]

            resolution_notes = _to_text(payload.get('resolution_notes') or payload.get('resolutionNotes'))
            if resolution_notes is not None:
                updates.append('resolution_notes = %s')
                values.append(resolution_notes)

            if combined_photos:
                updates.append('photos = %s::jsonb')
                values.append(json.dumps(combined_photos))

            cur.execute(f'UPDATE punch_items SET {", ".join(updates)} WHERE id = %s', (*values, punch_item_id))
            _log_punch_event(
                cur.connection,
                punch_item_id,
                current_user_id,
                current_email,
                'punch_item.resolved',
                {'photo_proof_count': len(saved_photos), 'photo_count': len(combined_photos)},
            )
            conn.commit()
        return jsonify({'success': True, 'message': 'Punch item resolved'}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error resolving punch item', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@quality_bp.route('/punch-items/from-photo', methods=['POST'])
@token_required
def create_punch_items_from_photo(current_user_id, current_email):
    conn = None
    try:
        if request.content_type and 'multipart/form-data' in request.content_type:
            payload_raw = request.form.get('payload') or '{}'
            payload = json.loads(payload_raw)
            photo_files = request.files.getlist('photos') or request.files.getlist('photo')
        else:
            payload = request.get_json(silent=True) or {}
            photo_files = []

        project_id = _to_int(payload.get('project_id') or payload.get('projectId'))
        if not project_id:
            return jsonify({'success': False, 'message': 'project_id is required'}), 400

        prompt = _to_text(payload.get('prompt')) or (
            'Inspect the photo for safety, quality, CBC, ADA, Title 24, fire, and egress issues. '
            'Return JSON with summary, overall_severity, and findings.'
        )
        photos = _save_photos(project_id, photo_files)
        encoded_photos = _parse_json_list(payload.get('photos') or payload.get('images') or payload.get('blobs'))
        if encoded_photos:
            photos.extend(_save_encoded_photos(project_id, [photo for photo in encoded_photos if isinstance(photo, dict)]))
        images = []
        for photo in photo_files:
            images.append({'data_url': _photo_file_to_data_url(photo), 'name': getattr(photo, 'filename', None)})

        if encoded_photos:
            for photo in encoded_photos:
                if not isinstance(photo, dict):
                    continue
                data_url = _to_text(photo.get('data_url') or photo.get('dataUrl') or photo.get('base64'))
                if data_url:
                    images.append({'data_url': data_url if data_url.startswith('data:') else f"data:{_to_text(photo.get('mime_type') or photo.get('content_type')) or 'image/jpeg'};base64,{data_url}", 'name': _to_text(photo.get('name') or photo.get('filename')) or 'offline-photo'})

        if not images:
            image_data_url = _to_text(payload.get('image_data_url') or payload.get('imageDataUrl'))
            if image_data_url:
                images.append({'data_url': image_data_url, 'name': 'uploaded-photo'})

        if not images:
            return jsonify({'success': False, 'message': 'At least one photo is required'}), 400

        try:
            reply = _run_local_photo_review(project_id, prompt, images)
        except OpenAIConnectionError:
            return jsonify({'success': False, 'message': 'Local AI server is unavailable', 'error': 'connection_refused'}), 200
        ai_payload = _extract_json_payload(reply)
        ai_payload.setdefault('summary', ai_payload.get('raw') or 'Photo review complete')
        normalized_items = _normalize_findings(ai_payload, project_id, None, 'photo')

        create_items = _to_bool(payload.get('create_items', True))
        created_ids: List[int] = []
        conn = get_db_connection()
        with conn.cursor() as cur:
            if create_items:
                for item in normalized_items:
                    item['photos'] = photos
                    item['ai_summary'] = ai_payload
                    item['source_type'] = 'photo_ai'
                    item['due_date'] = None
                    created_ids.append(_insert_punch_item(cur, item=item, user_id=current_user_id, email=current_email))
                conn.commit()

        return jsonify(
            {
                'success': True,
                'data': {
                    'ai_review': ai_payload,
                    'generated_items': normalized_items,
                    'created_ids': created_ids,
                    'photos': photos,
                },
                'message': 'Punch items generated from photo',
            }
        ), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error generating punch items from photo', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@quality_bp.route('/punch-items/from-ai-review', methods=['POST'])
@token_required
def create_punch_items_from_ai_review(current_user_id, current_email):
    conn = None
    try:
        payload = request.get_json(silent=True) or {}
        ai_review_id = _to_int(payload.get('ai_review_id') or payload.get('aiReviewId'))
        project_id = _to_int(payload.get('project_id') or payload.get('projectId'))
        lead_bid_id = _to_int(payload.get('lead_bid_id') or payload.get('leadBidId'))
        change_order_id = _to_int(payload.get('change_order_id') or payload.get('changeOrderId'))
        if not ai_review_id:
            return jsonify({'success': False, 'message': 'ai_review_id is required'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, drawing_id, user_id, page, type, data, is_published, created_at
                FROM drawing_annotations
                WHERE id = %s
                ''',
                (ai_review_id,),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'AI review annotation not found'}), 404

            annotation_data = _parse_json_dict(row[5])
            if not project_id:
                cur.execute('SELECT lead_id FROM drawing_annotations WHERE id = %s', (ai_review_id,))
                lead_row = cur.fetchone()
                lead_id = lead_row[0] if lead_row else None
                if lead_id:
                    cur.execute('SELECT project_id FROM leads WHERE id = %s', (lead_id,))
                    project_row = cur.fetchone()
                    if project_row:
                        project_id = int(project_row[0])
                if not project_id:
                    return jsonify({'success': False, 'message': 'project_id is required or must be derivable from the AI review'}), 400

            ai_payload = {
                'summary': annotation_data.get('review_text') or annotation_data.get('summary') or 'AI review findings',
                'overall_severity': annotation_data.get('severity') or annotation_data.get('overall_severity') or 'minor',
                'findings': annotation_data.get('findings') if isinstance(annotation_data.get('findings'), list) else [],
                'code_citations': annotation_data.get('citations') if isinstance(annotation_data.get('citations'), list) else [],
                'photo_notes': annotation_data.get('photo_notes'),
                'raw': annotation_data,
            }
            normalized_items = _normalize_findings(ai_payload, project_id, ai_review_id, 'ai_review')

            create_items = _to_bool(payload.get('create_items', True))
            created_ids: List[int] = []
            if create_items:
                for item in normalized_items:
                    item['lead_bid_id'] = lead_bid_id
                    item['change_order_id'] = change_order_id
                    item['ai_review_id'] = ai_review_id
                    item['source_type'] = 'ai_review'
                    created_ids.append(_insert_punch_item(cur, item=item, user_id=current_user_id, email=current_email))
                conn.commit()

        return jsonify(
            {
                'success': True,
                'data': {
                    'ai_review': ai_payload,
                    'generated_items': normalized_items,
                    'created_ids': created_ids,
                },
                'message': 'Punch items generated from AI review',
            }
        ), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error generating punch items from AI review', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@quality_bp.route('/vendor-portal/token/<string:token>/punch-items', methods=['GET'])
def vendor_portal_punch_items(token: str):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id
                FROM companies
                WHERE portal_token = %s AND portal_access_enabled = TRUE
                ''',
                (token,),
            )
            company_row = cur.fetchone()
            if not company_row:
                return jsonify({'success': False, 'message': 'Invalid or disabled portal token'}), 404
            company_id = int(company_row[0])
            cur.execute(
                '''
                  SELECT id, punch_number, project_id, lead_bid_id, change_order_id, ai_review_id,
                      source_type, title, status, severity, trade_type, trade_name, location, sheet_number, description,
                      assigned_company_id, assigned_contact_id, due_date, resolved_at, resolution_notes,
                      photos, ai_summary, created_from_ai, vendor_visible, created_by, updated_by, created_at, updated_at, is_deleted
                FROM punch_items
                WHERE assigned_company_id = %s AND vendor_visible = TRUE AND is_deleted = FALSE
                ORDER BY due_date ASC NULLS LAST, created_at DESC
                ''',
                (company_id,),
            )
            rows = [_serialize_punch_item(row) for row in cur.fetchall()]
        return jsonify({'success': True, 'data': rows}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading vendor punch items', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@quality_bp.route('/portal/punch-items', methods=['GET'])
def portal_punch_items_alias():
    # Matches the token-based public portal pattern used elsewhere in the app.
    token = _to_text(request.args.get('token') or request.headers.get('X-Portal-Token'))
    if not token:
        return jsonify({'success': False, 'message': 'Portal token is required'}), 400
    return vendor_portal_punch_items(token)


@quality_bp.route('/vendor-portal/token/<string:token>/punch-items/<int:punch_item_id>', methods=['PATCH'])
def vendor_portal_resolve_punch_item(token: str, punch_item_id: int):
    conn = None
    try:
        if request.content_type and 'multipart/form-data' in request.content_type:
            payload_raw = request.form.get('payload') or '{}'
            payload = json.loads(payload_raw)
            proof_files = request.files.getlist('photos') or request.files.getlist('proof_photos')
        else:
            payload = request.get_json(silent=True) or {}
            proof_files = []
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id
                FROM companies
                WHERE portal_token = %s AND portal_access_enabled = TRUE
                ''',
                (token,),
            )
            company_row = cur.fetchone()
            if not company_row:
                return jsonify({'success': False, 'message': 'Invalid or disabled portal token'}), 404
            company_id = int(company_row[0])
            cur.execute(
                '''
                SELECT id, project_id, assigned_company_id
                FROM punch_items
                WHERE id = %s AND is_deleted = FALSE
                ''',
                (punch_item_id,),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Punch item not found'}), 404
            if row[2] != company_id:
                return jsonify({'success': False, 'message': 'Punch item is not assigned to this vendor'}), 403

            proof_photos = []
            if proof_files:
                proof_photos = _save_photos(int(row[1] or 0) or company_id, proof_files)

            updates = []
            values: List[Any] = []
            if 'status' in payload:
                updates.append('status = %s')
                values.append(str(payload.get('status') or 'RESOLVED').upper())
            else:
                updates.append("status = 'RESOLVED'")
            if 'resolution_notes' in payload or 'resolutionNotes' in payload:
                updates.append('resolution_notes = %s')
                values.append(_to_text(payload.get('resolution_notes') or payload.get('resolutionNotes')))
            if 'photos' in payload and isinstance(payload.get('photos'), list):
                updates.append('photos = %s::jsonb')
                values.append(json.dumps(payload.get('photos')))
            if proof_photos:
                updates.append('photos = %s::jsonb')
                values.append(json.dumps(proof_photos))
            updates.append('resolved_at = CURRENT_TIMESTAMP')
            updates.append('updated_at = CURRENT_TIMESTAMP')
            updates.append('vendor_visible = TRUE')
            values.append(punch_item_id)
            cur.execute(f'UPDATE punch_items SET {", ".join(updates)} WHERE id = %s', tuple(values))
            _log_punch_event(cur.connection, punch_item_id, None, None, 'vendor_portal.resolved', {'company_id': company_id})
            conn.commit()
        return jsonify({'success': True, 'message': 'Punch item resolved'}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error resolving punch item', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@quality_bp.route('/portal/punch-items/<int:punch_item_id>/resolve', methods=['POST'])
def portal_resolve_punch_item_alias(punch_item_id: int):
    # Matches the token-based public portal pattern used elsewhere in the app.
    token = _to_text(request.args.get('token') or request.headers.get('X-Portal-Token'))
    if not token:
        return jsonify({'success': False, 'message': 'Portal token is required'}), 400
    return vendor_portal_resolve_punch_item(token, punch_item_id)


@quality_bp.route('/photos/<path:relative_path>', methods=['GET'])
def get_quality_photo(relative_path: str):
    target = (UPLOAD_ROOT / relative_path).resolve()
    if not str(target).startswith(str(UPLOAD_ROOT.resolve())):
        return jsonify({'success': False, 'message': 'Invalid path'}), 400
    if not target.exists():
        return jsonify({'success': False, 'message': 'Photo not found'}), 404
    from flask import send_file
    return send_file(target)
