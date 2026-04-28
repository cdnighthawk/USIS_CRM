from __future__ import annotations

import json
import os
import re
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from flask import Blueprint, jsonify, request
from openai import OpenAI, APIConnectionError as OpenAIConnectionError
from psycopg2.extras import Json, RealDictCursor

from activity.routes import log_activity_event
from core.auth.routes import token_required
from models.schedule import ProjectSchedule, ScheduleTask, TaskTemplate
from utils.db import get_db_connection

schedule_bp = Blueprint('schedule', __name__, url_prefix='/api/projects')

_LOCAL_LLM_BASE_URL = os.getenv('LOCAL_LLM_BASE_URL', 'http://127.0.0.1:8000/v1').rstrip('/')
_LOCAL_LLM_API_KEY = os.getenv('LOCAL_LLM_API_KEY', 'sk-no-key-required')
_LOCAL_LLM_MODEL = os.getenv('LOCAL_LLM_MODEL', 'llama-4-scout')
_LOCAL_LLM_TIMEOUT = float(os.getenv('LOCAL_LLM_TIMEOUT', '120'))

DEFAULT_TEMPLATE_ROWS = [
    {'name': 'Mobilize / site coordination', 'trade_type': 'General', 'default_duration_days': 1, 'sequence_order': 1, 'is_critical': False},
    {'name': 'Review flagged substrate / coordination issues', 'trade_type': 'Coordination', 'default_duration_days': 2, 'sequence_order': 2, 'is_critical': True},
    {'name': 'Field verify dimensions and access', 'trade_type': 'General', 'default_duration_days': 1, 'sequence_order': 3, 'is_critical': False},
    {'name': 'Rough-in / install planning', 'trade_type': 'General', 'default_duration_days': 2, 'sequence_order': 4, 'is_critical': False},
    {'name': 'Finish trade execution', 'trade_type': 'Finishes', 'default_duration_days': 5, 'sequence_order': 5, 'is_critical': False},
    {'name': 'QC walk / punch closure', 'trade_type': 'Quality', 'default_duration_days': 2, 'sequence_order': 6, 'is_critical': False},
]


def _parse_json(value: Any, fallback: Any):
    if value in (None, '', []):
        return fallback
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, type(fallback)) else fallback
        except Exception:
            return fallback
    return fallback


def _parse_text(value: Any) -> str:
    return str(value or '').strip()


def _to_int(value: Any, default: int = 0) -> int:
    try:
        if value in (None, ''):
            return default
        return int(value)
    except Exception:
        return default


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


def ensure_schedule_tables() -> None:
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS project_schedules (
                    id SERIAL PRIMARY KEY,
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    summary TEXT NOT NULL DEFAULT '',
                    generated_from_ai BOOLEAN NOT NULL DEFAULT FALSE,
                    generated_at TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    delay_days INTEGER NOT NULL DEFAULT 0,
                    source_ai_review_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
                    schedule_json JSONB NOT NULL DEFAULT '[]'::jsonb
                )
                '''
            )
            cur.execute('CREATE UNIQUE INDEX IF NOT EXISTS uq_project_schedules_project_id ON project_schedules(project_id)')
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS schedule_task_templates (
                    id SERIAL PRIMARY KEY,
                    name VARCHAR(255) NOT NULL,
                    trade_type VARCHAR(120),
                    default_duration_days INTEGER NOT NULL DEFAULT 1,
                    sequence_order INTEGER NOT NULL DEFAULT 0,
                    is_critical BOOLEAN NOT NULL DEFAULT FALSE,
                    template_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS schedule_tasks (
                    id SERIAL PRIMARY KEY,
                    project_schedule_id INTEGER REFERENCES project_schedules(id) ON DELETE CASCADE,
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    task_template_id INTEGER NULL REFERENCES schedule_task_templates(id) ON DELETE SET NULL,
                    title VARCHAR(255) NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    trade_type VARCHAR(120),
                    status VARCHAR(24) NOT NULL DEFAULT 'planned',
                    sequence_order INTEGER NOT NULL DEFAULT 0,
                    duration_days INTEGER NOT NULL DEFAULT 1,
                    start_offset_days INTEGER NOT NULL DEFAULT 0,
                    start_date DATE,
                    end_date DATE,
                    source_type VARCHAR(40) NOT NULL DEFAULT 'ai',
                    source_ref_type VARCHAR(40),
                    source_ref_id INTEGER,
                    lead_bid_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
                    punch_item_id INTEGER REFERENCES punch_items(id) ON DELETE SET NULL,
                    change_order_id INTEGER REFERENCES change_orders(id) ON DELETE SET NULL,
                    dependency_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
                    task_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute('CREATE INDEX IF NOT EXISTS idx_schedule_tasks_project_id ON schedule_tasks(project_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_schedule_tasks_project_schedule_id ON schedule_tasks(project_schedule_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_schedule_tasks_due ON schedule_tasks(project_id, end_date)')

            cur.execute('ALTER TABLE projects ADD COLUMN IF NOT EXISTS schedule_summary TEXT')
            cur.execute('ALTER TABLE projects ADD COLUMN IF NOT EXISTS schedule_delay_days INTEGER NOT NULL DEFAULT 0')
            cur.execute('ALTER TABLE projects ADD COLUMN IF NOT EXISTS schedule_updated_at TIMESTAMP')
            cur.execute('ALTER TABLE leads ADD COLUMN IF NOT EXISTS schedule_delay_days INTEGER NOT NULL DEFAULT 0')
            cur.execute('ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS schedule_delay_days INTEGER NOT NULL DEFAULT 0')
            cur.execute('ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS schedule_delay_days INTEGER NOT NULL DEFAULT 0')

            cur.execute('SELECT COUNT(*) FROM schedule_task_templates')
            existing = cur.fetchone()[0]
            if not existing:
                for template in DEFAULT_TEMPLATE_ROWS:
                    cur.execute(
                        '''
                        INSERT INTO schedule_task_templates (name, trade_type, default_duration_days, sequence_order, is_critical, template_json)
                        VALUES (%s, %s, %s, %s, %s, %s)
                        ''',
                        (
                            template['name'],
                            template['trade_type'],
                            template['default_duration_days'],
                            template['sequence_order'],
                            template['is_critical'],
                            Json(template),
                        ),
                    )
        conn.commit()
    except Exception:
        if conn:
            conn.rollback()
    finally:
        if conn:
            conn.close()


def _serialize_row(row: Dict[str, Any]) -> Dict[str, Any]:
    output = dict(row)
    for key in ('generated_at', 'updated_at', 'created_at', 'start_date', 'end_date', 'schedule_updated_at'):
        value = output.get(key)
        if isinstance(value, (datetime, date)):
            output[key] = value.isoformat()
    if isinstance(output.get('dependency_ids'), str):
        output['dependency_ids'] = _parse_json(output.get('dependency_ids'), [])
    if isinstance(output.get('task_meta'), str):
        output['task_meta'] = _parse_json(output.get('task_meta'), {})
    if isinstance(output.get('source_ai_review_summary'), str):
        output['source_ai_review_summary'] = _parse_json(output.get('source_ai_review_summary'), {})
    if isinstance(output.get('schedule_json'), str):
        output['schedule_json'] = _parse_json(output.get('schedule_json'), [])
    return output


def _project_context(cur, project_id: int) -> Dict[str, Any]:
    cur.execute(
        '''
        SELECT id, project_number, project_name, client_name, trade, market_sector, location, due_date, status, schedule_summary, schedule_delay_days, schedule_updated_at
        FROM projects
        WHERE id = %s
        ''',
        (project_id,),
    )
    project = cur.fetchone()
    if not project:
        return {}

    cur.execute(
        '''
        SELECT id, lead_number, title, project_id, bid_status, ai_review_summary, ai_review_annotation_id, win_probability, updated_at
        FROM leads
        WHERE project_id = %s
        ORDER BY updated_at DESC NULLS LAST, id DESC
        ''',
        (project_id,),
    )
    leads = [dict(row) for row in cur.fetchall()]

    cur.execute(
        '''
        SELECT id, punch_number, title, description, severity, status, trade_type, trade_name, location, ai_summary, ai_review_id, due_date
        FROM punch_items
        WHERE project_id = %s AND is_deleted = FALSE
        ORDER BY created_at DESC NULLS LAST, id DESC
        ''',
        (project_id,),
    )
    punch_items = [dict(row) for row in cur.fetchall()]

    cur.execute(
        '''
        SELECT id, co_number, title, description, status, original_amount, approved_amount, revised_amount, reason
        FROM change_orders
        WHERE project_id = %s
        ORDER BY created_at DESC NULLS LAST, id DESC
        ''',
        (project_id,),
    )
    change_orders = [dict(row) for row in cur.fetchall()]

    return {
        'project': _serialize_row(dict(project)),
        'leads': [_serialize_row(row) for row in leads],
        'punch_items': [_serialize_row(row) for row in punch_items],
        'change_orders': [_serialize_row(row) for row in change_orders],
    }


def _risk_days_from_context(context: Dict[str, Any]) -> int:
    risk_days = 0
    for item in context.get('punch_items', []):
        severity = str(item.get('severity') or '').lower()
        if severity == 'critical':
            risk_days += 3
        elif severity == 'major':
            risk_days += 2
        elif severity == 'minor':
            risk_days += 1
    for co in context.get('change_orders', []):
        status = str(co.get('status') or '').lower()
        amount = float(co.get('revised_amount') or co.get('approved_amount') or 0 or 0)
        if status in {'draft', 'submitted'}:
            risk_days += 1
        if amount >= 25000:
            risk_days += 1
    for lead in context.get('leads', []):
        summary = lead.get('ai_review_summary') or {}
        if isinstance(summary, dict):
            sev = str(summary.get('overall_severity') or summary.get('severity') or '').lower()
            if sev == 'critical':
                risk_days += 2
            elif sev == 'major':
                risk_days += 1
    return max(risk_days, 0)


def _baseline_tasks(context: Dict[str, Any], delay_days: int) -> List[Dict[str, Any]]:
    project = context.get('project') or {}
    trade = str(project.get('trade') or 'Finishes').strip() or 'Finishes'
    punch_issues = context.get('punch_items', [])
    change_orders = context.get('change_orders', [])
    tasks: List[Dict[str, Any]] = []
    seq = 1
    tasks.append({'title': 'Mobilize / site coordination', 'description': 'Confirm access, crew plan, and field constraints.', 'duration_days': 1, 'sequence_order': seq, 'trade_type': 'General', 'source_type': 'baseline'})
    seq += 1

    for item in punch_issues[:6]:
        sev = str(item.get('severity') or 'minor').lower()
        title = item.get('title') or item.get('description') or 'Punch issue'
        duration = 3 if sev == 'critical' else 2 if sev == 'major' else 1
        tasks.append({
            'title': f'Coordinate punch item: {title[:60]}',
            'description': item.get('description') or title,
            'duration_days': duration,
            'sequence_order': seq,
            'trade_type': item.get('trade_type') or item.get('trade_name') or trade,
            'source_type': 'punch_item',
            'source_ref_type': 'punch_item',
            'source_ref_id': item.get('id'),
            'punch_item_id': item.get('id'),
            'task_meta': {'severity': sev, 'auto_added_delay_days': duration - 1},
        })
        seq += 1

    for co in change_orders[:4]:
        title = co.get('title') or co.get('co_number') or 'Change order'
        tasks.append({
            'title': f'Implement CO: {title[:60]}',
            'description': co.get('description') or title,
            'duration_days': 2,
            'sequence_order': seq,
            'trade_type': trade,
            'source_type': 'change_order',
            'source_ref_type': 'change_order',
            'source_ref_id': co.get('id'),
            'change_order_id': co.get('id'),
            'task_meta': {'status': co.get('status')},
        })
        seq += 1

    tasks.append({
        'title': 'Field verify and substrate review',
        'description': 'Confirm finish readiness, substrate conditions, and access clearances.',
        'duration_days': 2 + min(delay_days, 3),
        'sequence_order': seq,
        'trade_type': trade,
        'source_type': 'baseline',
        'task_meta': {'delay_days': delay_days},
    })
    seq += 1

    tasks.append({
        'title': 'Finish installation sequence',
        'description': 'Execute finish trade work according to the latest plan review.',
        'duration_days': 5 + min(delay_days, 2),
        'sequence_order': seq,
        'trade_type': trade,
        'source_type': 'baseline',
    })
    seq += 1

    tasks.append({
        'title': 'QC walk / punch closure',
        'description': 'Close any remaining issues and confirm vendor sign-off before handoff.',
        'duration_days': 2,
        'sequence_order': seq,
        'trade_type': 'Quality',
        'source_type': 'baseline',
    })
    return tasks


def _ai_prompt(context: Dict[str, Any], delay_days: int) -> List[Dict[str, Any]]:
    project = context.get('project') or {}
    lead_reviews = []
    for lead in context.get('leads', []):
        summary = lead.get('ai_review_summary') or {}
        if isinstance(summary, dict) and summary:
            lead_reviews.append({
                'lead_id': lead.get('id'),
                'lead_number': lead.get('lead_number'),
                'title': lead.get('title'),
                'severity': summary.get('overall_severity') or summary.get('severity'),
                'summary': summary.get('summary') or summary.get('review_text') or summary.get('reply'),
                'win_probability': lead.get('win_probability'),
            })
    payload = {
        'project': {
            'id': project.get('id'),
            'project_number': project.get('project_number'),
            'project_name': project.get('project_name'),
            'client_name': project.get('client_name'),
            'trade': project.get('trade'),
            'market_sector': project.get('market_sector'),
            'location': project.get('location'),
            'due_date': project.get('due_date').isoformat() if isinstance(project.get('due_date'), date) else project.get('due_date'),
        },
        'delay_days': delay_days,
        'lead_reviews': lead_reviews,
        'punch_items': context.get('punch_items', [])[:12],
        'change_orders': context.get('change_orders', [])[:12],
        'instructions': [
            'Generate a realistic finish-trade execution schedule for a California commercial construction project.',
            'Reuse AI review findings and add coordination days after critical substrate or scope risks.',
            'Keep tasks short, sequential, and field-crew-friendly.',
            'Return JSON only with keys: summary, delay_days, tasks.',
            'Each task should include title, description, duration_days, sequence_order, trade_type, source_type, source_ref_type, source_ref_id, lead_bid_id, punch_item_id, change_order_id, dependency_ids, task_meta.',
        ],
    }
    return [
        {'role': 'system', 'content': 'You are a construction schedule generator. Return valid JSON only.'},
        {'role': 'user', 'content': json.dumps(payload)},
    ]


def _generate_ai_schedule(context: Dict[str, Any], delay_days: int) -> Dict[str, Any]:
    client = OpenAI(api_key=_LOCAL_LLM_API_KEY, base_url=_LOCAL_LLM_BASE_URL, timeout=_LOCAL_LLM_TIMEOUT)
    reply = client.chat.completions.create(
        model=_LOCAL_LLM_MODEL,
        messages=_ai_prompt(context, delay_days),
        temperature=0.15,
        max_tokens=2400,
    )
    text = reply.choices[0].message.content or ''
    match = re.search(r'```(?:json)?\s*(\{.*\})\s*```', text, re.S)
    candidate = match.group(1) if match else text
    parsed = json.loads(candidate)
    if not isinstance(parsed, dict):
        raise ValueError('AI schedule response must be a JSON object')
    return parsed


def _normalize_tasks(tasks: List[Dict[str, Any]], project_id: int, schedule_id: Optional[int]) -> List[ScheduleTask]:
    normalized: List[ScheduleTask] = []
    current_offset = 0
    previous_task_id: Optional[int] = None
    for idx, task in enumerate(tasks, start=1):
        title = _parse_text(task.get('title')) or f'Task {idx}'
        duration = max(1, _to_int(task.get('duration_days') or task.get('durationDays') or 1, 1))
        task_id = None
        dep_ids: List[int] = []
        if previous_task_id is not None:
            dep_ids.append(previous_task_id)
        if task.get('dependency_ids'):
            dep_ids = [int(x) for x in _parse_json(task.get('dependency_ids'), []) if str(x).isdigit()]
        normalized.append(
            ScheduleTask(
                id=task_id,
                project_schedule_id=schedule_id,
                project_id=project_id,
                title=title,
                description=_parse_text(task.get('description') or task.get('notes')),
                trade_type=_parse_text(task.get('trade_type') or task.get('tradeType')) or None,
                status=_parse_text(task.get('status')) or 'planned',
                sequence_order=_to_int(task.get('sequence_order') or task.get('sequenceOrder') or idx, idx),
                duration_days=duration,
                start_offset_days=_to_int(task.get('start_offset_days') or task.get('startOffsetDays') or current_offset, current_offset),
                start_date=task.get('start_date'),
                end_date=task.get('end_date'),
                source_type=_parse_text(task.get('source_type') or task.get('sourceType')) or 'ai',
                source_ref_type=_parse_text(task.get('source_ref_type') or task.get('sourceRefType')) or None,
                source_ref_id=_to_int(task.get('source_ref_id') or task.get('sourceRefId')) or None,
                lead_bid_id=_to_int(task.get('lead_bid_id') or task.get('leadBidId')) or None,
                punch_item_id=_to_int(task.get('punch_item_id') or task.get('punchItemId')) or None,
                change_order_id=_to_int(task.get('change_order_id') or task.get('changeOrderId')) or None,
                dependency_ids=dep_ids,
                task_meta=_parse_json(task.get('task_meta') or task.get('taskMeta'), {}),
            )
        )
        current_offset += duration
        previous_task_id = idx
    return normalized


def _save_schedule(conn, project_id: int, summary: str, delay_days: int, source_ai_review_summary: Dict[str, Any], tasks: List[ScheduleTask], generated_from_ai: bool) -> ProjectSchedule:
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute('SELECT id FROM project_schedules WHERE project_id = %s', (project_id,))
        existing = cur.fetchone()
        if existing:
            schedule_id = int(existing['id'])
            cur.execute(
                '''
                UPDATE project_schedules
                SET summary = %s,
                    generated_from_ai = %s,
                    generated_at = CURRENT_TIMESTAMP,
                    updated_at = CURRENT_TIMESTAMP,
                    delay_days = %s,
                    source_ai_review_summary = %s,
                    schedule_json = %s
                WHERE id = %s
                ''',
                (summary, generated_from_ai, delay_days, Json(source_ai_review_summary), Json([task.to_dict() for task in tasks]), schedule_id),
            )
            cur.execute('DELETE FROM schedule_tasks WHERE project_schedule_id = %s', (schedule_id,))
        else:
            cur.execute(
                '''
                INSERT INTO project_schedules (project_id, summary, generated_from_ai, generated_at, updated_at, delay_days, source_ai_review_summary, schedule_json)
                VALUES (%s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, %s, %s, %s)
                RETURNING id
                ''',
                (project_id, summary, generated_from_ai, delay_days, Json(source_ai_review_summary), Json([task.to_dict() for task in tasks])),
            )
            schedule_id = int(cur.fetchone()['id'])

        schedule_tasks: List[ScheduleTask] = []
        start_date = None
        project_start = None
        cur.execute('SELECT due_date FROM projects WHERE id = %s', (project_id,))
        project_row = cur.fetchone()
        if project_row and project_row[0]:
            project_start = project_row[0] - timedelta(days=max(delay_days + sum(task.duration_days for task in tasks), 0))
        else:
            project_start = date.today()

        cursor_day = project_start
        for idx, task in enumerate(tasks, start=1):
            task_start = cursor_day + timedelta(days=task.start_offset_days)
            task_end = task_start + timedelta(days=max(task.duration_days - 1, 0))
            cur.execute(
                '''
                INSERT INTO schedule_tasks (
                    project_schedule_id, project_id, task_template_id, title, description, trade_type, status,
                    sequence_order, duration_days, start_offset_days, start_date, end_date, source_type,
                    source_ref_type, source_ref_id, lead_bid_id, punch_item_id, change_order_id, dependency_ids, task_meta
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id, created_at, updated_at
                ''',
                (
                    schedule_id,
                    project_id,
                    None,
                    task.title,
                    task.description,
                    task.trade_type,
                    task.status,
                    task.sequence_order,
                    task.duration_days,
                    task.start_offset_days,
                    task_start,
                    task_end,
                    task.source_type,
                    task.source_ref_type,
                    task.source_ref_id,
                    task.lead_bid_id,
                    task.punch_item_id,
                    task.change_order_id,
                    Json(task.dependency_ids),
                    Json(task.task_meta),
                ),
            )
            row = cur.fetchone()
            schedule_tasks.append(
                ScheduleTask(
                    id=int(row['id']),
                    project_schedule_id=schedule_id,
                    project_id=project_id,
                    title=task.title,
                    description=task.description,
                    trade_type=task.trade_type,
                    status=task.status,
                    sequence_order=task.sequence_order,
                    duration_days=task.duration_days,
                    start_offset_days=task.start_offset_days,
                    start_date=task_start.isoformat(),
                    end_date=task_end.isoformat(),
                    source_type=task.source_type,
                    source_ref_type=task.source_ref_type,
                    source_ref_id=task.source_ref_id,
                    lead_bid_id=task.lead_bid_id,
                    punch_item_id=task.punch_item_id,
                    change_order_id=task.change_order_id,
                    dependency_ids=task.dependency_ids,
                    task_meta=task.task_meta,
                    created_at=row['created_at'].isoformat() if row.get('created_at') else None,
                    updated_at=row['updated_at'].isoformat() if row.get('updated_at') else None,
                )
            )
            cursor_day = task_start

        cur.execute(
            '''
            UPDATE projects
            SET schedule_summary = %s,
                schedule_delay_days = %s,
                schedule_updated_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = %s
            ''',
            (summary, delay_days, project_id),
        )
        conn.commit()
        schedule_row = {
            'id': schedule_id,
            'project_id': project_id,
            'summary': summary,
            'generated_from_ai': generated_from_ai,
            'generated_at': datetime.utcnow(),
            'updated_at': datetime.utcnow(),
            'delay_days': delay_days,
            'source_ai_review_summary': source_ai_review_summary,
            'schedule_json': [task.to_dict() for task in schedule_tasks],
        }
        return ProjectSchedule.from_rows(schedule_row, [task.to_dict() for task in schedule_tasks])


def refresh_project_schedule_from_context(project_id: int, *, current_user_id: Optional[int] = None, current_email: Optional[str] = None, reason: str = 'auto-adjust') -> Dict[str, Any]:
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            context = _project_context(cur, project_id)
            if not context:
                return {'success': False, 'message': 'Project not found', 'status_code': 404}
            delay_days = _risk_days_from_context(context)
            try:
                ai_payload = _generate_ai_schedule(context, delay_days)
                tasks_payload = ai_payload.get('tasks') if isinstance(ai_payload.get('tasks'), list) else []
                summary = _parse_text(ai_payload.get('summary')) or f'Schedule updated with {len(tasks_payload)} tasks.'
                tasks = _normalize_tasks(tasks_payload or _baseline_tasks(context, delay_days), project_id, None)
                schedule = _save_schedule(conn, project_id, summary, _to_int(ai_payload.get('delay_days'), delay_days), _parse_json(ai_payload.get('source_ai_review_summary') or {}, {}), tasks, True)
            except Exception:
                baseline = _baseline_tasks(context, delay_days)
                summary = f'Schedule refreshed from project reviews with {len(baseline)} tasks and {delay_days} delay day(s).'
                tasks = _normalize_tasks(baseline, project_id, None)
                schedule = _save_schedule(conn, project_id, summary, delay_days, {}, tasks, False)
        log_activity_event(
            'project_schedule_refresh',
            user_id=current_user_id,
            entity_type='project',
            entity_id=project_id,
            description='Project schedule updated',
            metadata={'reason': reason, 'delay_days': delay_days, 'task_count': len(schedule.tasks)},
            triggered_by=current_email or 'system',
        )
        return {'success': True, 'data': schedule.to_dict(), 'status_code': 200}
    except Exception as exc:
        if conn:
            conn.rollback()
        return {'success': False, 'message': 'Unable to refresh schedule', 'error': str(exc), 'status_code': 500}
    finally:
        if conn:
            conn.close()


@schedule_bp.route('/<int:project_id>/schedule', methods=['GET'])
@token_required
def get_project_schedule(current_user_id, current_email, project_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute('SELECT * FROM project_schedules WHERE project_id = %s', (project_id,))
            schedule_row = cur.fetchone()
            if not schedule_row:
                return jsonify({'success': True, 'data': None}), 200
            cur.execute('SELECT * FROM schedule_tasks WHERE project_schedule_id = %s ORDER BY sequence_order ASC, id ASC', (schedule_row['id'],))
            task_rows = cur.fetchall()
        schedule = ProjectSchedule.from_rows(_serialize_row(dict(schedule_row)), [_serialize_row(dict(row)) for row in task_rows])
        return jsonify({'success': True, 'data': schedule.to_dict()}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Unable to load schedule', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@schedule_bp.route('/<int:project_id>/schedule/generate-from-ai', methods=['POST'])
@token_required
def generate_schedule_from_ai(current_user_id, current_email, project_id: int):
    result = refresh_project_schedule_from_context(project_id, current_user_id=current_user_id, current_email=current_email, reason='ai-generate')
    status_code = int(result.get('status_code', 200))
    payload = {k: v for k, v in result.items() if k != 'status_code'}
    return jsonify(payload), status_code


@schedule_bp.route('/<int:project_id>/schedule/export/json', methods=['GET'])
@token_required
def export_schedule_json(current_user_id, current_email, project_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute('SELECT * FROM project_schedules WHERE project_id = %s', (project_id,))
            schedule_row = cur.fetchone()
            if not schedule_row:
                return jsonify({'success': True, 'data': {'tasks': []}}), 200
            cur.execute('SELECT * FROM schedule_tasks WHERE project_schedule_id = %s ORDER BY sequence_order ASC, id ASC', (schedule_row['id'],))
            task_rows = cur.fetchall()
        schedule = ProjectSchedule.from_rows(_serialize_row(dict(schedule_row)), [_serialize_row(dict(row)) for row in task_rows])
        return jsonify({'success': True, 'data': schedule.to_dict()}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Unable to export schedule', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@schedule_bp.route('/schedule/overview', methods=['GET'])
@token_required
def schedule_overview(current_user_id, current_email):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                '''
                SELECT
                    t.id,
                    t.project_id,
                    p.project_number,
                    p.project_name,
                    t.title,
                    t.description,
                    t.status,
                    t.trade_type,
                    t.sequence_order,
                    t.duration_days,
                    t.start_date,
                    t.end_date,
                    t.source_type,
                    t.punch_item_id,
                    t.change_order_id,
                    p.schedule_delay_days
                FROM schedule_tasks t
                JOIN project_schedules s ON s.id = t.project_schedule_id
                JOIN projects p ON p.id = t.project_id
                WHERE COALESCE(t.end_date, CURRENT_DATE) <= CURRENT_DATE + INTERVAL '14 days'
                  AND LOWER(COALESCE(t.status, 'planned')) IN ('planned', 'in_progress')
                ORDER BY COALESCE(t.end_date, CURRENT_DATE) ASC, t.sequence_order ASC, t.id ASC
                LIMIT 12
                '''
            )
            upcoming = [_serialize_row(dict(row)) for row in cur.fetchall()]

            cur.execute(
                '''
                SELECT COUNT(*) AS count
                FROM projects
                WHERE COALESCE(schedule_delay_days, 0) > 0
                '''
            )
            delayed_count = int(cur.fetchone()['count'])

            cur.execute('SELECT COUNT(*) AS count FROM schedule_tasks WHERE COALESCE(end_date, CURRENT_DATE) <= CURRENT_DATE + INTERVAL \'14 days\' AND LOWER(COALESCE(status, \'planned\')) IN (\'planned\', \'in_progress\')')
            upcoming_count = int(cur.fetchone()['count'])

        return jsonify({'success': True, 'data': {'upcoming_tasks': upcoming, 'summary': {'upcoming_count': upcoming_count, 'delayed_project_count': delayed_count}}}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Unable to load schedule overview', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@schedule_bp.route('/<int:project_id>/schedule/tasks', methods=['GET', 'POST'])
@token_required
def schedule_tasks(current_user_id, current_email, project_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute('SELECT id FROM project_schedules WHERE project_id = %s', (project_id,))
            schedule_row = cur.fetchone()
            if not schedule_row:
                return jsonify({'success': True, 'data': []}), 200
            schedule_id = int(schedule_row['id'])
            if request.method == 'GET':
                cur.execute('SELECT * FROM schedule_tasks WHERE project_schedule_id = %s ORDER BY sequence_order ASC, id ASC', (schedule_id,))
                rows = [_serialize_row(dict(row)) for row in cur.fetchall()]
                return jsonify({'success': True, 'data': rows}), 200

            payload = request.get_json(silent=True) or {}
            title = _parse_text(payload.get('title'))
            if not title:
                return jsonify({'success': False, 'message': 'title is required'}), 400
            seq = _to_int(payload.get('sequence_order') or payload.get('sequenceOrder'))
            duration = max(1, _to_int(payload.get('duration_days') or payload.get('durationDays') or 1, 1))
            cur.execute(
                '''
                INSERT INTO schedule_tasks (
                    project_schedule_id, project_id, title, description, trade_type, status, sequence_order,
                    duration_days, start_offset_days, source_type, source_ref_type, source_ref_id,
                    lead_bid_id, punch_item_id, change_order_id, dependency_ids, task_meta
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING *
                ''',
                (
                    schedule_id,
                    project_id,
                    title,
                    _parse_text(payload.get('description')),
                    _parse_text(payload.get('trade_type') or payload.get('tradeType')) or None,
                    _parse_text(payload.get('status')) or 'planned',
                    seq,
                    duration,
                    _to_int(payload.get('start_offset_days') or payload.get('startOffsetDays')),
                    _parse_text(payload.get('source_type') or payload.get('sourceType')) or 'manual',
                    _parse_text(payload.get('source_ref_type') or payload.get('sourceRefType')) or None,
                    _to_int(payload.get('source_ref_id') or payload.get('sourceRefId')) or None,
                    _to_int(payload.get('lead_bid_id') or payload.get('leadBidId')) or None,
                    _to_int(payload.get('punch_item_id') or payload.get('punchItemId')) or None,
                    _to_int(payload.get('change_order_id') or payload.get('changeOrderId')) or None,
                    Json(_parse_json(payload.get('dependency_ids') or payload.get('dependencyIds'), [])),
                    Json(_parse_json(payload.get('task_meta') or payload.get('taskMeta'), {})),
                ),
            )
            row = _serialize_row(dict(cur.fetchone()))
            conn.commit()
            return jsonify({'success': True, 'data': row}), 201
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Unable to save task', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()


@schedule_bp.route('/<int:project_id>/schedule/tasks/<int:task_id>', methods=['PATCH', 'DELETE'])
@token_required
def schedule_task_detail(current_user_id, current_email, project_id: int, task_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute('SELECT id FROM project_schedules WHERE project_id = %s', (project_id,))
            schedule_row = cur.fetchone()
            if not schedule_row:
                return jsonify({'success': False, 'message': 'Schedule not found'}), 404
            schedule_id = int(schedule_row['id'])
            if request.method == 'DELETE':
                cur.execute('DELETE FROM schedule_tasks WHERE id = %s AND project_schedule_id = %s', (task_id, schedule_id))
                conn.commit()
                return jsonify({'success': True, 'message': 'Task deleted'}), 200

            payload = request.get_json(silent=True) or {}
            updates = []
            values: List[Any] = []
            mapping = {
                'title': 'title',
                'description': 'description',
                'trade_type': 'trade_type',
                'status': 'status',
                'sequence_order': 'sequence_order',
                'duration_days': 'duration_days',
                'start_offset_days': 'start_offset_days',
                'source_type': 'source_type',
                'source_ref_type': 'source_ref_type',
                'source_ref_id': 'source_ref_id',
                'lead_bid_id': 'lead_bid_id',
                'punch_item_id': 'punch_item_id',
                'change_order_id': 'change_order_id',
                'dependency_ids': 'dependency_ids',
                'task_meta': 'task_meta',
            }
            for key, column in mapping.items():
                if key in payload:
                    value = payload.get(key)
                    if column in {'sequence_order', 'duration_days', 'start_offset_days', 'source_ref_id', 'lead_bid_id', 'punch_item_id', 'change_order_id'}:
                        value = _to_int(value)
                    elif column in {'dependency_ids', 'task_meta'}:
                        value = Json(_parse_json(value, [] if column == 'dependency_ids' else {}))
                    updates.append(f'{column} = %s')
                    values.append(value)
            if not updates:
                return jsonify({'success': False, 'message': 'No updatable fields provided'}), 400
            values.extend([task_id, schedule_id])
            cur.execute(f'UPDATE schedule_tasks SET {", ".join(updates)}, updated_at = CURRENT_TIMESTAMP WHERE id = %s AND project_schedule_id = %s', tuple(values))
            conn.commit()
            cur.execute('SELECT * FROM schedule_tasks WHERE id = %s AND project_schedule_id = %s', (task_id, schedule_id))
            row = cur.fetchone()
            return jsonify({'success': True, 'data': _serialize_row(dict(row)) if row else None}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Unable to update task', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()
