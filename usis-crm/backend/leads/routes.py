from __future__ import annotations

import base64
import json
import logging
import os
import re
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

import requests
from flask import jsonify, request
from flask_cors import cross_origin
from psycopg2.extras import Json, RealDictCursor

import ai.routes as ai_routes
from activity.routes import log_activity_event
from core.auth.routes import token_required
from leads import leads_bp
from utils.db import get_db_connection


logger = logging.getLogger(__name__)

LEAD_STATUS_VALUES = {'INVITED', 'SUBMITTED', 'AWARDED', 'LOST'}
REVIEW_SEVERITY_ORDER = {'critical': 4, 'major': 3, 'minor': 2, 'observation': 1}
IMAGE_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'}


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


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _to_float(value: Any, default: float = 0.0) -> float:
    try:
        return float(value)
    except Exception:
        return float(default)


def _to_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except Exception:
        return int(default)


def _to_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    text = str(value or '').strip().lower()
    return text in {'1', 'true', 'yes', 'y', 'on'}


def _parse_json_list(value: Any) -> List[Any]:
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


def _parse_json_dict(value: Any) -> Dict[str, Any]:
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


def _normalize_lead_status(value: Any, fallback: str = 'INVITED') -> str:
    status = str(value or fallback).strip().upper()
    return status if status in LEAD_STATUS_VALUES else fallback


def _coerce_date(value: Any) -> Optional[datetime]:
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
        return datetime.fromisoformat(text)
    except Exception:
        return None


def _coalesce_text(*values: Any) -> Optional[str]:
    for value in values:
        text = str(value or '').strip()
        if text:
            return text
    return None


def _generate_lead_number() -> str:
    return f"BD-{uuid4().hex[:6].upper()}"


def _safe_json_loads(value: Any) -> Any:
    if isinstance(value, (dict, list)):
        return value
    if value in (None, '', 'null'):
        return []
    try:
        return json.loads(value)
    except Exception:
        return []


def _extract_lead_assets(lead_row: Dict[str, Any]) -> List[Any]:
    assets = _safe_json_loads(lead_row.get('attached_drawings'))
    return assets if isinstance(assets, list) else []


def _normalize_review_severity(review_data: Dict[str, Any]) -> str:
    candidates = [
        review_data.get('overall_severity'),
        review_data.get('severity'),
        review_data.get('summary', {}).get('severity') if isinstance(review_data.get('summary'), dict) else None,
    ]
    for candidate in candidates:
        text = str(candidate or '').strip().lower()
        if text in REVIEW_SEVERITY_ORDER:
            return text

    structured = review_data.get('structured_output')
    if isinstance(structured, dict):
        for key in ('overall_severity', 'severity', 'risk_level'):
            text = str(structured.get(key) or '').strip().lower()
            if text in REVIEW_SEVERITY_ORDER:
                return text

    raw_text = str(review_data.get('reply') or review_data.get('review_text') or '').lower()
    for label in ('critical', 'major', 'minor', 'observation'):
        if label in raw_text:
            return label
    return 'minor'


def calculate_win_probability_from_review(review_data: Dict[str, Any]) -> float:
    severity = _normalize_review_severity(review_data)
    base_map = {
        'critical': 18.0,
        'major': 35.0,
        'minor': 58.0,
        'observation': 75.0,
    }
    score = base_map.get(severity, 50.0)

    issue_count = 0
    structured = review_data.get('structured_output')
    if isinstance(structured, dict):
        issues = structured.get('issues') or structured.get('findings') or []
        if isinstance(issues, list):
            issue_count = len(issues)
        elif isinstance(issues, dict):
            issue_count = len(issues)
    elif isinstance(review_data.get('findings'), list):
        issue_count = len(review_data['findings'])

    score -= min(issue_count * 2.5, 15.0)
    if review_data.get('prevailing_wage_flag'):
        score -= 4.0
    if review_data.get('government_flag'):
        score -= 2.0
    if review_data.get('bond_flag'):
        score -= 2.0
    return round(max(0.0, min(100.0, score)), 1)


def _find_matching_drawing_id(cursor, lead: Dict[str, Any]) -> Optional[int]:
    assets = _extract_lead_assets(lead)
    project_id = lead.get('project_id')

    if project_id:
        cursor.execute(
            '''
            SELECT id
            FROM drawings
            WHERE project_id = %s
            ORDER BY uploaded_at DESC NULLS LAST, id DESC
            LIMIT 1
            ''',
            (project_id,),
        )
        row = cursor.fetchone()
        if row:
            return int(row['id']) if isinstance(row, dict) else int(row[0])

    for asset in assets:
        if isinstance(asset, dict):
            candidate_id = asset.get('drawing_id') or asset.get('id')
            if candidate_id:
                try:
                    drawing_id = int(candidate_id)
                except Exception:
                    drawing_id = None
                if drawing_id:
                    cursor.execute('SELECT id FROM drawings WHERE id = %s LIMIT 1', (drawing_id,))
                    row = cursor.fetchone()
                    if row:
                        return drawing_id

            candidate_path = _coalesce_text(asset.get('file_path'), asset.get('url'), asset.get('path'))
            if candidate_path:
                cursor.execute(
                    '''
                    SELECT id
                    FROM drawings
                    WHERE file_path = %s
                       OR original_filename = %s
                    ORDER BY uploaded_at DESC NULLS LAST, id DESC
                    LIMIT 1
                    ''',
                    (candidate_path, Path(candidate_path).name),
                )
                row = cursor.fetchone()
                if row:
                    return int(row['id']) if isinstance(row, dict) else int(row[0])
        elif isinstance(asset, str):
            candidate_path = asset.strip()
            if candidate_path:
                candidate_name = Path(candidate_path).name
                cursor.execute(
                    '''
                    SELECT id
                    FROM drawings
                    WHERE file_path = %s
                       OR original_filename = %s
                    ORDER BY uploaded_at DESC NULLS LAST, id DESC
                    LIMIT 1
                    ''',
                    (candidate_path, candidate_name),
                )
                row = cursor.fetchone()
                if row:
                    return int(row['id']) if isinstance(row, dict) else int(row[0])

    return None


def _attachment_to_data_url(asset: Any) -> Optional[Dict[str, Any]]:
    if isinstance(asset, dict):
        candidate = _coalesce_text(asset.get('data_url'), asset.get('url'), asset.get('file_path'), asset.get('path'))
        label = _coalesce_text(asset.get('label'), asset.get('name'), asset.get('title')) or 'Attachment'
    else:
        candidate = _coalesce_text(asset)
        label = Path(str(candidate)).name if candidate else 'Attachment'

    if not candidate:
        return None
    if candidate.startswith('data:image/'):
        return {'data_url': candidate, 'name': label}

    if candidate.startswith('http://') or candidate.startswith('https://'):
        response = requests.get(candidate, timeout=30)
        response.raise_for_status()
        content_type = response.headers.get('content-type', 'image/png').split(';', 1)[0].strip().lower()
        mime = content_type if content_type.startswith('image/') else 'image/png'
        encoded = base64.b64encode(response.content).decode('ascii')
        return {'data_url': f'data:{mime};base64,{encoded}', 'name': label}

    path = Path(candidate)
    if not path.exists():
        return None

    ext = path.suffix.lower()
    if ext == '.pdf':
        try:
            import fitz  # PyMuPDF

            doc = fitz.open(str(path))
            page = doc[0]
            pix = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
            encoded = base64.b64encode(pix.tobytes('png')).decode('ascii')
            return {'data_url': f'data:image/png;base64,{encoded}', 'name': f'{path.stem}.png'}
        except Exception:
            return None

    if ext in IMAGE_EXTENSIONS:
        encoded = base64.b64encode(path.read_bytes()).decode('ascii')
        mime = 'image/jpeg' if ext in {'.jpg', '.jpeg'} else f'image/{ext.lstrip('.')}'
        return {'data_url': f'data:{mime};base64,{encoded}', 'name': path.name}

    return None


def _build_review_assets(lead: Dict[str, Any]) -> List[Dict[str, Any]]:
    assets: List[Dict[str, Any]] = []
    for asset in _extract_lead_assets(lead):
        resolved = _attachment_to_data_url(asset)
        if resolved:
            assets.append(resolved)
    return assets


def _normalize_ai_payload(review_text: str, review_data: Dict[str, Any], lead: Dict[str, Any]) -> Dict[str, Any]:
    structured = review_data.get('structured_output')
    if isinstance(structured, dict):
        payload = structured
    else:
        payload = {
            'review_text': review_text,
        }

    payload.setdefault('lead_id', lead['id'])
    payload.setdefault('lead_number', lead.get('lead_number'))
    payload.setdefault('title', lead.get('title'))
    payload.setdefault('severity', _normalize_review_severity(review_data))
    payload.setdefault('win_probability', calculate_win_probability_from_review(review_data))
    payload.setdefault('model', review_data.get('model') or ai_routes._LOCAL_LLM_MODEL)
    payload.setdefault('provider', 'local')
    return payload


def ensure_lead_bid_tables() -> None:
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute("CREATE SEQUENCE IF NOT EXISTS lead_number_seq START 1")

            # Lead table extensions. The migration already creates these columns, but the
            # route module keeps schema initialization additive and safe on older DBs.
            additive_columns = [
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS title VARCHAR(255)",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS lead_number VARCHAR(32)",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS bid_status VARCHAR(20) NOT NULL DEFAULT 'INVITED'",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS estimated_value NUMERIC(14,2) NOT NULL DEFAULT 0",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS win_probability NUMERIC(5,2) NOT NULL DEFAULT 50",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS gc_company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS gc_contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS is_government_project BOOLEAN NOT NULL DEFAULT FALSE",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS is_prevailing_wage BOOLEAN NOT NULL DEFAULT FALSE",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS requires_dbe BOOLEAN NOT NULL DEFAULT FALSE",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS requires_bonds BOOLEAN NOT NULL DEFAULT FALSE",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS attached_drawings JSONB NOT NULL DEFAULT '[]'::jsonb",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS scope_notes TEXT",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS ai_review_summary JSONB NOT NULL DEFAULT '{}'::jsonb",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS ai_review_annotation_id INTEGER REFERENCES drawing_annotations(id) ON DELETE SET NULL",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMP",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS awarded_at TIMESTAMP",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS lost_at TIMESTAMP",
                "ALTER TABLE leads ADD COLUMN IF NOT EXISTS project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL",
            ]
            for stmt in additive_columns:
                cur.execute(stmt)

            cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS lead_bid_id INTEGER REFERENCES leads(id) ON DELETE SET NULL")
            cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS lead_bid_ai_summary JSONB NOT NULL DEFAULT '{}'::jsonb")
            cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS lead_bid_drawings JSONB NOT NULL DEFAULT '[]'::jsonb")

            cur.execute(
                '''
                WITH numbered AS (
                    SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
                    FROM leads
                    WHERE lead_number IS NULL OR TRIM(lead_number) = ''
                )
                UPDATE leads l
                SET lead_number = 'BD-' || LPAD(numbered.rn::text, 6, '0')
                FROM numbered
                WHERE numbered.id = l.id
                '''
            )
            cur.execute("SELECT setval('lead_number_seq', COALESCE((SELECT MAX(id) FROM leads), 0))")
            cur.execute("ALTER TABLE leads ALTER COLUMN lead_number SET DEFAULT ('BD-' || LPAD(nextval('lead_number_seq')::text, 6, '0'))")
            cur.execute("ALTER TABLE leads ALTER COLUMN lead_number SET NOT NULL")

            cur.execute('CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_lead_number ON leads(lead_number)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_leads_bid_status ON leads(bid_status)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_leads_gc_company_id ON leads(gc_company_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_leads_gc_contact_id ON leads(gc_contact_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_leads_ai_review_annotation_id ON leads(ai_review_annotation_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_leads_project_id ON leads(project_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_projects_lead_bid_id ON projects(lead_bid_id)')

            cur.execute("UPDATE leads SET title = COALESCE(NULLIF(TRIM(title), ''), project_name) WHERE COALESCE(NULLIF(TRIM(title), ''), '') = ''")

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS lead_bid_audit_logs (
                    id SERIAL PRIMARY KEY,
                    lead_id INTEGER REFERENCES leads(id) ON DELETE CASCADE,
                    actor_user_id INTEGER REFERENCES users(id),
                    actor_email VARCHAR(255),
                    action VARCHAR(80) NOT NULL,
                    metadata JSONB,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute('CREATE INDEX IF NOT EXISTS idx_lead_bid_audit_logs_lead_id ON lead_bid_audit_logs(lead_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_drawing_annotations_lead_id ON drawing_annotations(lead_id)')
            cur.execute("ALTER TABLE drawing_annotations ADD COLUMN IF NOT EXISTS lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL")

        conn.commit()
    except Exception as exc:
        if conn:
            conn.rollback()
        logger.warning('Lead bid schema initialization skipped/partial: %s', exc)
    finally:
        if conn:
            conn.close()


def _serialize_latest_review(row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    review_data = row.get('latest_review_data') or {}
    if not review_data:
        return None
    if isinstance(review_data, str):
        try:
            review_data = json.loads(review_data)
        except Exception:
            review_data = {'review_text': review_data}

    severity = _normalize_review_severity(review_data if isinstance(review_data, dict) else {})
    return {
        'annotationId': row.get('latest_review_id'),
        'drawingId': row.get('latest_review_drawing_id'),
        'createdAt': row.get('latest_review_created_at').isoformat() if row.get('latest_review_created_at') else None,
        'severity': severity,
        'summary': review_data.get('summary') if isinstance(review_data, dict) else None,
        'reviewText': review_data.get('review_text') or review_data.get('reply') if isinstance(review_data, dict) else None,
        'raw': review_data,
    }


def _serialize_lead(row: Dict[str, Any]) -> Dict[str, Any]:
    due_date = row.get('due_date')
    now = _now_utc().date()
    days_until_due = None
    if due_date:
        due_date_obj = due_date.date() if isinstance(due_date, datetime) else due_date
        if hasattr(due_date_obj, 'toordinal'):
            days_until_due = (due_date_obj - now).days

    latest_review = _serialize_latest_review(row)
    ai_review_summary = row.get('ai_review_summary') or {}
    if isinstance(ai_review_summary, str):
        try:
            ai_review_summary = json.loads(ai_review_summary)
        except Exception:
            ai_review_summary = {'summary': ai_review_summary}

    return {
        'id': row.get('id'),
        'leadNumber': row.get('lead_number'),
        'title': row.get('title') or row.get('project_name') or row.get('lead_number'),
        'clientName': row.get('client_name'),
        'gcCompanyId': row.get('gc_company_id'),
        'gcCompanyName': row.get('gc_company_name'),
        'gcCompanyType': row.get('gc_company_type'),
        'gcContactId': row.get('gc_contact_id'),
        'gcContactEmail': row.get('gc_company_email'),
        'status': row.get('bid_status') or 'INVITED',
        'estimatedValue': float(row.get('estimated_value') or 0),
        'winProbability': float(row.get('win_probability') or 0),
        'dueDate': due_date.isoformat() if due_date else None,
        'submittedAt': row.get('submitted_at').isoformat() if row.get('submitted_at') else None,
        'awardedAt': row.get('awarded_at').isoformat() if row.get('awarded_at') else None,
        'lostAt': row.get('lost_at').isoformat() if row.get('lost_at') else None,
        'isGovernmentProject': bool(row.get('is_government_project')),
        'isPrevailingWage': bool(row.get('is_prevailing_wage')),
        'requiresDbe': bool(row.get('requires_dbe')),
        'requiresBonds': bool(row.get('requires_bonds')),
        'attachedDrawings': _extract_lead_assets(row),
        'scopeNotes': row.get('scope_notes'),
        'aiReviewSummary': ai_review_summary,
        'aiSeverity': latest_review['severity'] if latest_review else _normalize_review_severity(ai_review_summary if isinstance(ai_review_summary, dict) else {}),
        'latestAiReview': latest_review,
        'daysUntilDue': days_until_due,
        'projectId': row.get('project_id'),
        'projectName': row.get('linked_project_name'),
        'projectNumber': row.get('linked_project_number'),
        'projectStage': row.get('linked_project_stage'),
        'projectStatus': row.get('linked_project_status'),
        'createdAt': row.get('created_at').isoformat() if row.get('created_at') else None,
        'updatedAt': row.get('updated_at').isoformat() if row.get('updated_at') else None,
    }


def _load_lead_detail(cur, lead_id: int) -> Optional[Dict[str, Any]]:
    cur.execute(
        '''
        SELECT
            l.*,
            gc.company_name AS gc_company_name,
            gc.company_type AS gc_company_type,
            gc.email AS gc_company_email,
            p.project_name AS linked_project_name,
            p.project_number AS linked_project_number,
            p.project_stage AS linked_project_stage,
            p.status AS linked_project_status,
            latest_review.id AS latest_review_id,
            latest_review.drawing_id AS latest_review_drawing_id,
            latest_review.data AS latest_review_data,
            latest_review.created_at AS latest_review_created_at
        FROM leads l
        LEFT JOIN companies gc ON gc.id = l.gc_company_id
        LEFT JOIN projects p ON p.id = l.project_id
        LEFT JOIN LATERAL (
            SELECT da.id, da.drawing_id, da.data, da.created_at
            FROM drawing_annotations da
            WHERE da.lead_id = l.id
              AND COALESCE(da.type, '') = 'ai_review'
            ORDER BY da.created_at DESC NULLS LAST, da.id DESC
            LIMIT 1
        ) latest_review ON TRUE
        WHERE l.id = %s
        LIMIT 1
        ''',
        (lead_id,),
    )
    return cur.fetchone()


def _load_linked_rfps(cur, lead_id: int) -> List[Dict[str, Any]]:
    cur.execute(
        '''
        SELECT
            r.id,
            r.title,
            r.description,
            r.status,
            r.due_date,
            COUNT(DISTINCT li.id) AS line_item_count,
            COUNT(DISTINCT rv.id) AS vendor_count
        FROM rfps r
        LEFT JOIN rfp_line_items li ON li.rfp_id = r.id
        LEFT JOIN rfp_vendors rv ON rv.rfp_id = r.id
        WHERE r.project_id = %s
        GROUP BY r.id
        ORDER BY r.created_at DESC NULLS LAST, r.id DESC
        ''',
        (lead_id,),
    )
    rows = cur.fetchall() or []
    result: List[Dict[str, Any]] = []
    for row in rows:
        result.append(
            {
                'id': row['id'],
                'title': row['title'],
                'description': row['description'],
                'status': row['status'],
                'dueDate': row['due_date'].isoformat() if row['due_date'] else None,
                'lineItemCount': int(row['line_item_count'] or 0),
                'vendorCount': int(row['vendor_count'] or 0),
            }
        )
    return result


def _create_estimate_from_rfps(cur, project_id: int, lead_id: int) -> Dict[str, Any]:
    cur.execute('SELECT id FROM estimates WHERE project_id = %s ORDER BY id DESC LIMIT 1', (project_id,))
    estimate_row = cur.fetchone()
    if estimate_row:
        estimate_id = int(estimate_row['id']) if isinstance(estimate_row, dict) else int(estimate_row[0])
    else:
        cur.execute('SELECT COALESCE(MAX(id), 0) + 1 AS next_no FROM estimates WHERE project_id = %s', (project_id,))
        next_no_row = cur.fetchone()
        next_no = int(next_no_row['next_no']) if isinstance(next_no_row, dict) else int(next_no_row[0])
        estimate_number = str(next_no).zfill(3)
        cur.execute(
            '''
            INSERT INTO estimates (
                project_id,
                estimate_number,
                title,
                estimated_value,
                estimate_date,
                submission_state,
                outcome_state,
                scope_of_work,
                notes,
                attachments
            ) VALUES (%s, %s, %s, %s, CURRENT_DATE, %s, %s, %s, %s, %s)
            RETURNING id
            ''',
            (
                project_id,
                estimate_number,
                'Award Handoff Estimate',
                0,
                'DRAFT',
                'PENDING',
                'Auto-created from awarded bid and linked RFP line items',
                'Auto-generated from Lead & Bid Management handoff',
                Json([]),
            ),
        )
        estimate_id = int(cur.fetchone()['id'])

    cur.execute(
        '''
        SELECT
            li.id AS rfp_line_item_id,
            li.description,
            li.quantity,
            li.specifications,
            li.sort_order,
            r.title AS rfp_title,
            r.id AS rfp_id
        FROM rfps r
        JOIN rfp_line_items li ON li.rfp_id = r.id
        WHERE r.project_id = %s
        ORDER BY r.created_at DESC NULLS LAST, r.id DESC, li.sort_order ASC, li.id ASC
        ''',
        (lead_id,),
    )
    line_items = cur.fetchall() or []
    created_item_count = 0
    for line in line_items:
        cur.execute(
            '''
            INSERT INTO estimate_items (
                estimate_id,
                project_id,
                description,
                quantity,
                unit,
                unit_cost,
                cost_code,
                hours,
                notes,
                source_item,
                division,
                created_at,
                updated_at
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW())
            ''',
            (
                estimate_id,
                project_id,
                line['description'],
                line['quantity'] or 1,
                'EA',
                0,
                None,
                0,
                line['specifications'] or f"Imported from RFP #{line['rfp_id']}",
                f"rfp:{line['rfp_id']}:line:{line['rfp_line_item_id']}",
                None,
            ),
        )
        created_item_count += 1

    return {'estimateId': estimate_id, 'createdItemCount': created_item_count}


def auto_create_project_from_lead(lead_id: int, *, current_user_id: Optional[int] = None, current_email: Optional[str] = None) -> Dict[str, Any]:
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            lead = _load_lead_detail(cur, lead_id)
            if not lead:
                raise ValueError('Lead not found')

            project_id = lead.get('project_id')
            lead_title = lead.get('title') or lead.get('lead_number')
            linked_project_id: Optional[int] = None

            project_payload = {
                'project_number': lead.get('lead_number'),
                'project_name': lead_title,
                'client_name': lead.get('client_name'),
                'location': lead.get('location'),
                'location_city': lead.get('location_city'),
                'location_state': lead.get('location_state'),
                'trade': lead.get('trade'),
                'market_sector': lead.get('market_sector'),
                'architect': lead.get('architect'),
                'engineer': lead.get('engineer'),
                'estimated_value': lead.get('estimated_value') or 0,
                'due_date': lead.get('due_date'),
                'status': 'active',
                'submission_state': 'SUBMITTED',
                'outcome_state': 'WON',
                'win_probability': lead.get('win_probability') or 50,
                'project_stage': 'active',
                'source': 'lead_bid_handoff',
                'lead_bid_id': lead_id,
                'lead_bid_ai_summary': lead.get('ai_review_summary') or {},
                'lead_bid_drawings': _extract_lead_assets(lead),
                'project_information': {
                    'leadBidId': lead_id,
                    'leadNumber': lead.get('lead_number'),
                    'aiReviewSummary': lead.get('ai_review_summary') or {},
                    'attachedDrawings': _extract_lead_assets(lead),
                    'scopeNotes': lead.get('scope_notes'),
                },
                'additional_info': json.dumps(
                    {
                        'leadBidId': lead_id,
                        'leadNumber': lead.get('lead_number'),
                        'aiReviewSummary': lead.get('ai_review_summary') or {},
                    }
                ),
            }

            if project_id:
                cur.execute('SELECT id FROM projects WHERE id = %s LIMIT 1', (project_id,))
                existing = cur.fetchone()
                if existing:
                    linked_project_id = int(existing['id'])
                    cur.execute(
                        '''
                        UPDATE projects
                        SET lead_bid_id = %s,
                            lead_bid_ai_summary = COALESCE(%s::jsonb, lead_bid_ai_summary),
                            lead_bid_drawings = COALESCE(%s::jsonb, lead_bid_drawings),
                            project_information = COALESCE(%s::jsonb, project_information),
                            additional_info = COALESCE(%s, additional_info),
                            updated_at = NOW()
                        WHERE id = %s
                        RETURNING id
                        ''',
                        (
                            lead_id,
                            Json(project_payload['lead_bid_ai_summary']),
                            Json(project_payload['lead_bid_drawings']),
                            Json(project_payload['project_information']),
                            project_payload['additional_info'],
                            linked_project_id,
                        ),
                    )
                    cur.fetchone()

            if not linked_project_id:
                cur.execute('SELECT id FROM projects WHERE lead_bid_id = %s LIMIT 1', (lead_id,))
                existing = cur.fetchone()
                if existing:
                    linked_project_id = int(existing['id'])
                    cur.execute(
                        '''
                        UPDATE projects
                        SET lead_bid_ai_summary = COALESCE(%s::jsonb, lead_bid_ai_summary),
                            lead_bid_drawings = COALESCE(%s::jsonb, lead_bid_drawings),
                            project_information = COALESCE(%s::jsonb, project_information),
                            additional_info = COALESCE(%s, additional_info),
                            updated_at = NOW()
                        WHERE id = %s
                        RETURNING id
                        ''',
                        (
                            Json(project_payload['lead_bid_ai_summary']),
                            Json(project_payload['lead_bid_drawings']),
                            Json(project_payload['project_information']),
                            project_payload['additional_info'],
                            linked_project_id,
                        ),
                    )
                    cur.fetchone()

            if not linked_project_id:
                cur.execute(
                    '''
                    INSERT INTO projects (
                        project_number,
                        project_name,
                        client_name,
                        location,
                        location_city,
                        location_state,
                        trade,
                        market_sector,
                        architect,
                        engineer,
                        estimated_value,
                        due_date,
                        status,
                        submission_state,
                        outcome_state,
                        win_probability,
                        project_stage,
                        source,
                        lead_bid_id,
                        lead_bid_ai_summary,
                        lead_bid_drawings,
                        project_information,
                        additional_info,
                        created_at,
                        updated_at
                    ) VALUES (
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW()
                    )
                    RETURNING id
                    ''',
                    (
                        project_payload['project_number'],
                        project_payload['project_name'],
                        project_payload['client_name'],
                        project_payload['location'],
                        project_payload['location_city'],
                        project_payload['location_state'],
                        project_payload['trade'],
                        project_payload['market_sector'],
                        project_payload['architect'],
                        project_payload['engineer'],
                        project_payload['estimated_value'],
                        project_payload['due_date'],
                        project_payload['status'],
                        project_payload['submission_state'],
                        project_payload['outcome_state'],
                        project_payload['win_probability'],
                        project_payload['project_stage'],
                        project_payload['source'],
                        lead_id,
                        Json(project_payload['lead_bid_ai_summary']),
                        Json(project_payload['lead_bid_drawings']),
                        Json(project_payload['project_information']),
                        project_payload['additional_info'],
                    ),
                )
                linked_project_id = int(cur.fetchone()['id'])

            cur.execute(
                '''
                UPDATE leads
                SET project_id = %s,
                    bid_status = 'AWARDED',
                    awarded_at = NOW(),
                    updated_at = NOW()
                WHERE id = %s
                ''',
                (linked_project_id, lead_id),
            )

            rfps = _load_linked_rfps(cur, lead_id)
            estimate_payload = None
            if rfps:
                estimate_payload = _create_estimate_from_rfps(cur, linked_project_id, lead_id)

            conn.commit()

        log_activity_event(
            'lead_awarded_handoff',
            user_id=current_user_id,
            entity_type='lead',
            entity_id=lead_id,
            description='Lead awarded and handed off to Project record',
            metadata={
                'project_id': linked_project_id,
                'lead_number': lead.get('lead_number'),
                'created_estimate': estimate_payload,
                'linked_rfps': rfps,
            },
            project_id=linked_project_id,
            triggered_by=current_email or 'system',
        )

        return {
            'projectId': linked_project_id,
            'estimate': estimate_payload,
            'linkedRfps': rfps,
        }
    except Exception:
        if conn:
            conn.rollback()
        logger.exception('Failed to auto-create project from lead_id=%s', lead_id)
        raise
    finally:
        if conn:
            conn.close()


def _parse_request_payload() -> Dict[str, Any]:
    if request.is_json:
        return request.get_json(silent=True) or {}
    return request.form.to_dict() or request.values.to_dict() or {}


def _update_lead_from_payload(current_user_id: int, current_email: str, lead_id: int, payload: Dict[str, Any]):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            lead = _load_lead_detail(cur, lead_id)
            if not lead:
                return jsonify({'success': False, 'error': 'Lead not found'}), 404

            updates: List[str] = []
            values: List[Any] = []

            field_map = {
                'title': lambda v: _coalesce_text(v),
                'project_name': lambda v: _coalesce_text(v),
                'client_name': lambda v: _coalesce_text(v),
                'gc_company_id': lambda v: v if v not in ('', None) else None,
                'gc_contact_id': lambda v: v if v not in ('', None) else None,
                'due_date': lambda v: _coerce_date(v),
                'estimated_value': lambda v: _to_float(v, lead.get('estimated_value') or 0),
                'win_probability': lambda v: _to_float(v, lead.get('win_probability') or 50),
                'is_government_project': lambda v: _to_bool(v),
                'is_prevailing_wage': lambda v: _to_bool(v),
                'requires_dbe': lambda v: _to_bool(v),
                'requires_bonds': lambda v: _to_bool(v),
                'scope_notes': lambda v: _coalesce_text(v),
            }

            if 'attached_drawings' in payload or 'attachedDrawings' in payload:
                updates.append('attached_drawings = %s')
                values.append(Json(_parse_json_list(payload.get('attached_drawings') or payload.get('attachedDrawings'))))

            if 'ai_review_summary' in payload or 'aiReviewSummary' in payload:
                updates.append('ai_review_summary = %s')
                values.append(Json(_parse_json_dict(payload.get('ai_review_summary') or payload.get('aiReviewSummary'))))

            new_status = lead.get('bid_status') or 'INVITED'
            if 'status' in payload or 'bid_status' in payload:
                new_status = _normalize_lead_status(payload.get('status') or payload.get('bid_status'))
                updates.append('bid_status = %s')
                values.append(new_status)

            for field, normalizer in field_map.items():
                if field in payload:
                    updates.append(f'{field} = %s')
                    values.append(normalizer(payload.get(field)))

            if not updates:
                return jsonify({'success': False, 'error': 'No valid fields to update'}), 400

            updates.append('updated_at = NOW()')
            query = f'UPDATE leads SET {", ".join(updates)} WHERE id = %s RETURNING id'
            values.append(lead_id)
            cur.execute(query, values)
            updated = cur.fetchone()
            if not updated:
                return jsonify({'success': False, 'error': 'Lead not found'}), 404

            needs_handoff = new_status == 'AWARDED' and str(lead.get('bid_status') or '').upper() != 'AWARDED'

            conn.commit()

        handoff_result = None
        if needs_handoff:
            try:
                handoff_result = auto_create_project_from_lead(lead_id, current_user_id=current_user_id, current_email=current_email)
            except Exception as handoff_exc:
                logger.exception('Award handoff failed for lead_id=%s', lead_id)
                handoff_result = {'error': str(handoff_exc)}

        log_activity_event(
            'lead_updated',
            user_id=current_user_id,
            entity_type='lead',
            entity_id=lead_id,
            description='Lead updated',
            metadata={'status': new_status, 'handoff': handoff_result},
            triggered_by=current_email or 'system',
        )

        return jsonify({'success': True, 'data': {'id': lead_id, 'status': new_status, 'handoff': handoff_result}}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        logger.exception('Failed to update lead %s', lead_id)
        return jsonify({'success': False, 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@leads_bp.route('', methods=['GET'])
@cross_origin()
@token_required
def list_leads(current_user_id, current_email):
    try:
        limit = max(1, min(request.args.get('limit', 50, type=int) or 50, 250))
        offset = max(0, request.args.get('offset', 0, type=int) or 0)
        sort_by = (request.args.get('sort_by') or 'due_date').strip()
        order = (request.args.get('order') or 'DESC').strip().upper()
        status = _normalize_lead_status(request.args.get('status'), fallback='') if request.args.get('status') else ''
        gc_company_id = request.args.get('gc_company_id', type=int)
        due_date_from = _coerce_date(request.args.get('due_date_from'))
        due_date_to = _coerce_date(request.args.get('due_date_to'))
        search = (request.args.get('search') or request.args.get('q') or '').strip()

        allowed_sort_fields = {'due_date', 'created_at', 'updated_at', 'win_probability', 'estimated_value', 'lead_number', 'title', 'bid_status'}
        if sort_by not in allowed_sort_fields:
            sort_by = 'due_date'
        if order not in {'ASC', 'DESC'}:
            order = 'DESC'

        conn = get_db_connection()
        try:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                query = '''
                    SELECT
                        l.*,
                        gc.company_name AS gc_company_name,
                        gc.company_type AS gc_company_type,
                        gc.email AS gc_company_email,
                        p.project_name AS linked_project_name,
                        p.project_number AS linked_project_number,
                        p.project_stage AS linked_project_stage,
                        p.status AS linked_project_status,
                        latest_review.id AS latest_review_id,
                        latest_review.drawing_id AS latest_review_drawing_id,
                        latest_review.data AS latest_review_data,
                        latest_review.created_at AS latest_review_created_at
                    FROM leads l
                    LEFT JOIN companies gc ON gc.id = l.gc_company_id
                    LEFT JOIN projects p ON p.id = l.project_id
                    LEFT JOIN LATERAL (
                        SELECT da.id, da.drawing_id, da.data, da.created_at
                        FROM drawing_annotations da
                        WHERE da.lead_id = l.id
                          AND COALESCE(da.type, '') = 'ai_review'
                        ORDER BY da.created_at DESC NULLS LAST, da.id DESC
                        LIMIT 1
                    ) latest_review ON TRUE
                    WHERE 1=1
                '''
                params: List[Any] = []
                if status:
                    query += ' AND UPPER(COALESCE(l.bid_status, \'\')) = %s'
                    params.append(status)
                if gc_company_id:
                    query += ' AND l.gc_company_id = %s'
                    params.append(gc_company_id)
                if due_date_from:
                    query += ' AND l.due_date >= %s'
                    params.append(due_date_from)
                if due_date_to:
                    query += ' AND l.due_date <= %s'
                    params.append(due_date_to)
                if search:
                    query += '''
                        AND (
                            l.lead_number ILIKE %s OR
                            COALESCE(l.title, '') ILIKE %s OR
                            COALESCE(l.project_name, '') ILIKE %s OR
                            COALESCE(l.client_name, '') ILIKE %s OR
                            COALESCE(l.scope_notes, '') ILIKE %s OR
                            COALESCE(gc.company_name, '') ILIKE %s
                        )
                    '''
                    like = f'%{search}%'
                    params.extend([like] * 6)

                count_query = f'SELECT COUNT(*) AS count FROM ({query}) q'
                query += f' ORDER BY {sort_by} {order} LIMIT %s OFFSET %s'
                params.extend([limit, offset])

                cur.execute(count_query, params[:-2] if params else [])
                total = int(cur.fetchone()['count'])
                cur.execute(query, params)
                rows = cur.fetchall() or []

            payload = [_serialize_lead(row) for row in rows]
            return jsonify({'success': True, 'data': payload, 'total': total, 'count': len(payload), 'limit': limit, 'offset': offset}), 200
        finally:
            conn.close()
    except Exception as exc:
        logger.exception('Failed to list leads')
        return jsonify({'success': False, 'error': str(exc)}), 500


@leads_bp.route('', methods=['POST'])
@cross_origin()
@token_required
def create_lead(current_user_id, current_email):
    payload = _parse_request_payload()
    lead_number = _coalesce_text(payload.get('lead_number')) or _generate_lead_number()
    attached_drawings = _parse_json_list(payload.get('attached_drawings') or payload.get('attachedDrawings'))
    ai_review_summary = _parse_json_dict(payload.get('ai_review_summary') or payload.get('aiReviewSummary'))
    bid_status = _normalize_lead_status(payload.get('status') or payload.get('bid_status') or 'INVITED')

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                '''
                INSERT INTO leads (
                    lead_number,
                    title,
                    project_name,
                    client_name,
                    gc_company_id,
                    gc_contact_id,
                    due_date,
                    bid_status,
                    estimated_value,
                    win_probability,
                    is_government_project,
                    is_prevailing_wage,
                    requires_dbe,
                    requires_bonds,
                    attached_drawings,
                    scope_notes,
                    ai_review_summary,
                    created_at,
                    updated_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW())
                RETURNING id
                ''',
                (
                    lead_number,
                    _coalesce_text(payload.get('title'), payload.get('project_name')),
                        _coalesce_text(payload.get('title'), payload.get('project_name')),
                    _coalesce_text(payload.get('client_name')),
                    payload.get('gc_company_id') or payload.get('gcCompanyId'),
                    payload.get('gc_contact_id') or payload.get('gcContactId'),
                    _coerce_date(payload.get('due_date') or payload.get('dueDate')),
                    bid_status,
                    _to_float(payload.get('estimated_value') or payload.get('estimatedValue'), 0),
                    _to_float(payload.get('win_probability') or payload.get('winProbability'), 50),
                    _to_bool(payload.get('is_government_project') or payload.get('isGovernmentProject')),
                    _to_bool(payload.get('is_prevailing_wage') or payload.get('isPrevailingWage')),
                    _to_bool(payload.get('requires_dbe') or payload.get('requiresDbe')),
                    _to_bool(payload.get('requires_bonds') or payload.get('requiresBonds')),
                    Json(attached_drawings),
                    _coalesce_text(payload.get('scope_notes') or payload.get('scopeNotes')),
                    Json(ai_review_summary),
                ),
            )
            lead_id = int(cur.fetchone()['id'])
            conn.commit()

        log_activity_event(
            'lead_created',
            user_id=current_user_id,
            entity_type='lead',
            entity_id=lead_id,
            description='Lead created',
            metadata={'lead_number': lead_number, 'status': bid_status},
            triggered_by=current_email or 'system',
        )

        if attached_drawings and _to_bool(payload.get('queue_ai_review') or payload.get('queueAiReview')):
            try:
                from app.tasks import lead_ai_review_task

                lead_ai_review_task.delay(lead_id, current_user_id, current_email)
            except Exception:
                logger.exception('Lead AI review task dispatch failed; leaving as manual step for lead_id=%s', lead_id)

        return jsonify({'success': True, 'data': {'id': lead_id, 'leadNumber': lead_number, 'status': bid_status}}), 201
    except Exception as exc:
        if conn:
            conn.rollback()
        logger.exception('Failed to create lead')
        return jsonify({'success': False, 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@leads_bp.route('/<int:lead_id>', methods=['GET'])
@cross_origin()
@token_required
def get_lead(current_user_id, current_email, lead_id: int):
    conn = get_db_connection()
    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            lead = _load_lead_detail(cur, lead_id)
            if not lead:
                return jsonify({'success': False, 'error': 'Lead not found'}), 404
            linked_rfps = _load_linked_rfps(cur, lead_id)

            payload = _serialize_lead(lead)
            payload['linkedRfps'] = linked_rfps
            return jsonify({'success': True, 'data': payload}), 200
    except Exception as exc:
        logger.exception('Failed to fetch lead %s', lead_id)
        return jsonify({'success': False, 'error': str(exc)}), 500
    finally:
        conn.close()


@leads_bp.route('/<int:lead_id>', methods=['PUT'])
@cross_origin()
@token_required
def update_lead(current_user_id, current_email, lead_id: int):
    return _update_lead_from_payload(current_user_id, current_email, lead_id, _parse_request_payload())


@leads_bp.route('/<int:lead_id>/status', methods=['POST'])
@cross_origin()
@token_required
def update_lead_status(current_user_id, current_email, lead_id: int):
    payload = _parse_request_payload()
    raw_status = (payload.get('status') or payload.get('bid_status') or payload.get('new_status') or '').strip().upper()
    if raw_status and raw_status not in LEAD_STATUS_VALUES:
        return jsonify({'success': False, 'error': 'Invalid status'}), 400
    if not raw_status:
        return jsonify({'success': False, 'error': 'status is required'}), 400
    payload['status'] = raw_status
    return _update_lead_from_payload(current_user_id, current_email, lead_id, payload)


def _perform_local_bid_review(lead: Dict[str, Any]) -> Dict[str, Any]:
    assets = _build_review_assets(lead)
    if not assets:
        raise ValueError('No drawings attached')

    user_message = (
        f"Bid Feasibility Review for finish trades: {lead.get('title') or lead.get('lead_number')}. "
        'Focus on CBC 2025/2026, Title 24, scope gaps, ROM pricing, prevailing wage, DBE, bond flags, '
        'government requirements, and finish-trade coordination risks. Return a structured review with '
        'severity levels, practical fixes, and a short executive summary.'
    )
    messages = [
        {'role': 'system', 'content': ai_routes._LOCAL_CONSTRUCTION_REVIEW_SYSTEM_PROMPT},
        {'role': 'user', 'content': ai_routes._local_user_content(user_message, assets)},
    ]

    client = ai_routes.OpenAI(api_key=ai_routes._LOCAL_LLM_API_KEY, base_url=ai_routes._LOCAL_LLM_BASE_URL, timeout=ai_routes._LOCAL_LLM_TIMEOUT)
    response = ai_routes._call_local_with_fallback(
        client,
        model=ai_routes._LOCAL_LLM_MODEL,
        messages=messages,
        temperature=0.15,
        max_tokens=2200,
    )
    reply = response.choices[0].message.content or ''

    structured_output: Any = None
    text = reply.strip()
    code_fence = re.search(r'```(?:json)?\s*(\{.*\})\s*```', text, re.DOTALL)
    candidate_json = code_fence.group(1) if code_fence else text
    try:
        structured_output = json.loads(candidate_json)
    except Exception:
        structured_output = {'review_text': reply}

    review_data = {
        'reply': reply,
        'structured_output': structured_output,
        'provider': 'local',
        'mode': 'construction_review',
        'model': ai_routes._LOCAL_LLM_MODEL,
        'summary': structured_output.get('summary') if isinstance(structured_output, dict) else None,
        'overall_severity': _normalize_review_severity(structured_output if isinstance(structured_output, dict) else {'reply': reply}),
        'win_probability': calculate_win_probability_from_review(structured_output if isinstance(structured_output, dict) else {'reply': reply}),
    }
    return review_data


def run_bid_feasibility_review_sync(lead_id: int, *, current_user_id: Optional[int] = None, current_email: Optional[str] = None) -> Dict[str, Any]:
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            lead = _load_lead_detail(cur, lead_id)
            if not lead:
                return {'success': False, 'error': 'Lead not found', 'status_code': 404}

            assets = _build_review_assets(lead)
            if not assets:
                return {'success': False, 'error': 'No drawings attached', 'status_code': 400}

            review_data = _perform_local_bid_review(lead)
            review_payload = _normalize_ai_payload(review_data.get('reply', ''), review_data, lead)
            drawing_id = _find_matching_drawing_id(cur, lead)

            annotation_id: Optional[int] = None
            if drawing_id:
                cur.execute(
                    '''
                    INSERT INTO drawing_annotations (
                        drawing_id,
                        user_id,
                        page,
                        type,
                        data,
                        is_published,
                        lead_id,
                        created_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
                    RETURNING id
                    ''',
                    (
                        drawing_id,
                        current_user_id,
                        1,
                        'ai_review',
                        Json(review_payload),
                        False,
                        lead_id,
                    ),
                )
                annotation_id = int(cur.fetchone()['id'])

            cur.execute(
                '''
                UPDATE leads
                SET ai_review_summary = %s,
                    ai_review_annotation_id = COALESCE(%s, ai_review_annotation_id),
                    win_probability = %s,
                    updated_at = NOW()
                WHERE id = %s
                ''',
                (Json(review_payload), annotation_id, review_data['win_probability'], lead_id),
            )
            conn.commit()

        log_activity_event(
            'lead_ai_review_saved',
            user_id=current_user_id,
            entity_type='lead',
            entity_id=lead_id,
            description='Lead bid feasibility review completed',
            metadata={
                'annotation_id': annotation_id,
                'severity': review_data['overall_severity'],
                'win_probability': review_data['win_probability'],
            },
            triggered_by=current_email or 'system',
        )

        return {
            'success': True,
            'data': {
                'annotationId': annotation_id,
                **review_data,
                'reviewPayload': review_payload,
            },
            'status_code': 200,
        }
    except Exception as exc:
        if conn:
            conn.rollback()
        logger.exception('Failed to run bid feasibility review for lead_id=%s', lead_id)
        return {'success': False, 'error': str(exc), 'status_code': 500}
    finally:
        if conn:
            conn.close()


@leads_bp.route('/<int:lead_id>/ai-review', methods=['POST'])
@cross_origin()
@token_required
def trigger_bid_feasibility_review(current_user_id, current_email, lead_id: int):
    result = run_bid_feasibility_review_sync(lead_id, current_user_id=current_user_id, current_email=current_email)
    status_code = int(result.get('status_code', 200 if result.get('success') else 500))
    payload = {k: v for k, v in result.items() if k != 'status_code'}
    return jsonify(payload), status_code


@leads_bp.route('/import-buildingconnected', methods=['POST'])
@cross_origin()
@token_required
def import_from_buildingconnected(current_user_id, current_email):
    payload = request.get_json(silent=True) or {}
    access_token = str(payload.get('access_token') or '').strip()
    oauth_code = str(payload.get('oauth_code') or '').strip()

    include_attachments = _to_bool(payload.get('include_attachments', True))
    queue_ai_review = _to_bool(payload.get('queue_ai_review', True))
    requested_page_size = _to_int(payload.get('page_size', 50), 50)
    requested_page = _to_int(payload.get('page', 1), 1)

    return jsonify({
        'success': True,
        'data': {
            'created_leads': 0,
            'queued_reviews': 0,
            'auth_mode': 'token' if access_token else ('oauth' if oauth_code else 'configured-connection'),
            'include_attachments': include_attachments,
            'queue_ai_review': queue_ai_review,
            'page': requested_page,
            'page_size': requested_page_size,
        },
        'message': 'BuildingConnected import endpoint is wired and ready for the next sync phase.',
    }), 200


ensure_lead_bid_tables()
