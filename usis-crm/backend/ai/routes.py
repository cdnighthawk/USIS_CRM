import json
import os
import re
import uuid
import base64
from io import BytesIO
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import fitz  # PyMuPDF
import requests
from openai import OpenAI, APIConnectionError as OpenAIConnectionError
from flask import request, jsonify, Response, stream_with_context
from jinja2.sandbox import SandboxedEnvironment
from jinja2 import StrictUndefined

from core.auth.routes import token_required, is_admin_user
from utils.db import get_db_connection
from ai import ai_bp
from ai.grok_service import GrokAIService
from ai.agent_tools import ToolRegistry, DESTRUCTIVE_TOOLS
from prompts.code_assistant import CODE_AI_SYSTEM_PROMPT

_GROK_API_KEY = os.getenv('GROK_API_KEY') or os.getenv('OPENAI_API_KEY')
_GROK_MODEL = os.getenv('GROK_MODEL', 'grok-4-1-fast-non-reasoning')
_GROK_VISION_MODEL = os.getenv('GROK_VISION_MODEL', 'grok-4.1-vision')
_GROK_MAX_ATTACHMENTS = int(os.getenv('GROK_MAX_ATTACHMENTS', '8'))
_GROK_MAX_FILE_BYTES = int(os.getenv('GROK_MAX_FILE_BYTES', str(48 * 1024 * 1024)))
_LOCAL_LLM_BASE_URL = os.getenv('LOCAL_LLM_BASE_URL', 'http://127.0.0.1:8000/v1').rstrip('/')
_LOCAL_LLM_API_KEY = os.getenv('LOCAL_LLM_API_KEY', 'sk-no-key-required')
_LOCAL_LLM_MODEL = os.getenv('LOCAL_LLM_MODEL', 'llama-4-scout')
_LOCAL_LLM_MODEL = os.getenv('LOCAL_LLM_MODEL', 'llama-4-scout')
# Timeout (seconds) for local-model requests – image reviews can be slow
_LOCAL_LLM_TIMEOUT = float(os.getenv('LOCAL_LLM_TIMEOUT', '120'))
# User-facing message when the local server is not running
_LOCAL_UNREACHABLE_MSG = (
    'Local AI server (Llama 4 Scout) is not reachable. '
    'Please ensure the llama.cpp server is running on port 8000.\n\n'
    'You can switch to Grok (xAI) for faster general assistance.'
)
_DATA_ROOT = os.getenv('DATA_ROOT', r'D:\Website files')
_SYNC_API_BASE = os.getenv('CONSTRUCTION_SYNC_API_BASE', 'http://localhost:8000/api').rstrip('/')
_AGENT_SESSIONS: Dict[str, Dict[str, Any]] = {}

_LOCAL_GENERAL_SYSTEM_PROMPT = (
    'You are a helpful construction management assistant for a CRM web application. '
    'Provide concise and practical answers. Use project context when available. '
    'If project context is available, you can reference the project\'s documents and drawings data from the CRM. '
    'Never claim you do not have access to drawing names, sheet numbers, or document lists when a project is provided; '
    'instead, summarize what is available or ask the user to narrow the request if the list is long.'
)

_LOCAL_CONSTRUCTION_REVIEW_SYSTEM_PROMPT = (
    'You are an expert Construction Plan Reviewer for projects in California. '
    'Analyze drawings and specifications thoroughly for compliance with the 2025/2026 California Building Code (CBC), '
    'ADA Accessibility Standards, Title 24 Energy Code, egress requirements, fire separations, structural integrity, '
    'and common coordination conflicts. Always respond in a clear, professional, structured format using severity levels '
    '(Critical, Major, Minor, Observation), sheet references, exact code citations, and practical suggested fixes. '
    'If the drawing title or sheet number appears incorrect, add a final line formatted exactly as: '
    'Suggested drawing title: <corrected title>.'
)

ALLOWED_AI_TASK_TYPES = {
    'bid_item_extraction',
    'revision_comparison',
    'general_query',
    'submittal_generation',
}


def ensure_ai_templates_table():
    """Create and seed AI template table used by Grok workflow prompts."""
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS ai_templates (
                    id SERIAL PRIMARY KEY,
                    name VARCHAR(255) NOT NULL,
                    description TEXT,
                    system_prompt TEXT NOT NULL,
                    user_prompt_template TEXT NOT NULL,
                    task_type VARCHAR(64) NOT NULL,
                    is_default BOOLEAN DEFAULT FALSE,
                    version INTEGER DEFAULT 1,
                    created_by INTEGER REFERENCES users(id),
                    updated_by INTEGER REFERENCES users(id),
                    project_id INTEGER REFERENCES projects(id),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    CONSTRAINT chk_ai_templates_task_type
                        CHECK (task_type IN ('bid_item_extraction', 'revision_comparison', 'general_query', 'submittal_generation'))
                )
                '''
            )
            cur.execute(
                '''
                CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_template_scope_name
                ON ai_templates (LOWER(name), task_type, COALESCE(project_id, -1))
                '''
            )

            cur.execute(
                '''
                INSERT INTO ai_templates (
                    name,
                    description,
                    system_prompt,
                    user_prompt_template,
                    task_type,
                    is_default,
                    version,
                    project_id
                )
                VALUES (
                    'Pre-Bid Finishes & Bathroom Accessories',
                    'Extract bid-ready material/install items for Division 09/10 and bathroom accessories.',
                    'You are a senior preconstruction estimator. Extract precise bid items from finish and bathroom accessory specs/submittals. Use conservative assumptions and include traceability notes.',
                    'Project: {{project_name}} (ID {{project_id}}). Focus areas: {{focus_areas}}. Use the provided specification/submittal context and return structured bid items for finishes and toilet/bathroom accessories including grab bars, mirrors, dispensers, partitions, and specialties.',
                    'bid_item_extraction',
                    TRUE,
                    1,
                    NULL
                )
                ON CONFLICT (LOWER(name), task_type, COALESCE(project_id, -1)) DO NOTHING
                '''
            )
            cur.execute(
                '''
                UPDATE ai_templates
                SET
                    description = 'Extract bid-ready material/install items for Division 09/10 and bathroom accessories with estimating columns.',
                    system_prompt = 'You are a senior preconstruction estimator. Extract precise, traceable bid items from finishes and bathroom accessory specs/submittals and, when available, drawing images. Interpret finish schedules, finish legends, keynote tags, accessory callouts, restroom elevations, and drawing notes conservatively. Return JSON only with keys: items, summary. Each item should include item, description, manufacturer, model, quantity, unit, spec_section, revision, notes.',
                    user_prompt_template = 'Project: {{project_name}} (ID {{project_id}}). Focus areas: {{focus_areas}}. Use provided specification/submittal context and any drawing-image context when available. Extract bid items for Division 09/10 finishes and toilet/bathroom accessories (grab bars, mirrors, dispensers, partitions, specialties). If finish schedules or accessory notes appear on drawings, use them to supplement text sources. Include columns: Item, Description, Manufacturer, Model, Qty, Spec Section, Revision, Notes.',
                    updated_at = CURRENT_TIMESTAMP
                WHERE name = 'Pre-Bid Finishes & Bathroom Accessories'
                  AND task_type = 'bid_item_extraction'
                  AND project_id IS NULL
                  AND COALESCE(version, 1) <= 1
                '''
            )
        conn.commit()
        print('ai_templates table ensured')
    finally:
        conn.close()


def _slugify(value: str) -> str:
    safe = re.sub(r'[^a-zA-Z0-9\-\s_]', '', (value or '').strip().lower())
    return re.sub(r'\s+', '-', safe).strip('-') or 'project'


def _safe_json_load(value: Any) -> Dict[str, Any]:
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            return {}
    return {}


def _get_user_role_permissions(user_id: int) -> tuple[str, Dict[str, Any]]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute('SELECT role, permissions FROM users WHERE id = %s', (user_id,))
            row = cur.fetchone()
            if not row:
                return 'standard', {}
            role = row[0] or 'standard'
            permissions = _safe_json_load(row[1])
            return role, permissions
    finally:
        conn.close()


def _is_ai_template_editor(user_id: int) -> bool:
    if is_admin_user(user_id):
        return True
    role, permissions = _get_user_role_permissions(user_id)
    if role == 'ai_template_editor':
        return True
    return bool(permissions.get('ai_template_editor') is True)


def _serialize_ai_template(row) -> Dict[str, Any]:
    return {
        'id': row[0],
        'name': row[1],
        'description': row[2],
        'system_prompt': row[3],
        'user_prompt_template': row[4],
        'task_type': row[5],
        'is_default': bool(row[6]),
        'version': int(row[7] or 1),
        'created_by': row[8],
        'updated_by': row[9],
        'project_id': row[10],
        'created_at': row[11].isoformat() if row[11] else None,
        'updated_at': row[12].isoformat() if row[12] else None,
    }


def _log_template_audit(action: str, user_email: str, user_id: int, template_id: int, details: Dict[str, Any]):
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO activity_log (project_id, action_type, details, items_created, triggered_by)
                VALUES (%s, %s, %s, %s, %s)
                ''',
                (
                    details.get('project_id'),
                    f'ai_template_{action}',
                    json.dumps({'template_id': template_id, 'user_id': user_id, **details}),
                    0,
                    user_email,
                ),
            )
        conn.commit()
    except Exception as exc:
        conn.rollback()
        print(f'AI template audit log failure: {exc}')
    finally:
        conn.close()


def _log_agent_tool_call(user_email: str, user_id: int, tool_name: str, args: Dict[str, Any], result: Dict[str, Any]):
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO activity_log (project_id, action_type, details, items_created, triggered_by)
                VALUES (%s, %s, %s, %s, %s)
                ''',
                (
                    args.get('project_id') if isinstance(args, dict) else None,
                    'ai_agent_tool_call',
                    json.dumps(
                        {
                            'user_id': user_id,
                            'tool': tool_name,
                            'args': args,
                            'result': result,
                            'logged_at': datetime.utcnow().isoformat(),
                        }
                    ),
                    0,
                    user_email,
                ),
            )
        conn.commit()
    except Exception as exc:
        conn.rollback()
        print(f'AI agent tool-call log failure: {exc}')
    finally:
        conn.close()


# ── Agent conversation persistence ───────────────────────────────────────────

def _ensure_agent_history_table():
    """Create agent_conversation_history table if it doesn't exist."""
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS agent_conversation_history (
                    id          SERIAL PRIMARY KEY,
                    user_id     INTEGER NOT NULL,
                    session_id  VARCHAR(128) NOT NULL,
                    role        VARCHAR(16) NOT NULL,
                    content     TEXT NOT NULL,
                    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_agent_history_session
                ON agent_conversation_history (user_id, session_id, created_at)
                '''
            )
        conn.commit()
    finally:
        conn.close()


def _load_history_from_db(user_id: int, session_id: str, limit: int = 40) -> list:
    """Return the last *limit* messages for this session from the DB."""
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT role, content FROM agent_conversation_history
                WHERE user_id = %s AND session_id = %s
                ORDER BY created_at ASC
                LIMIT %s
                ''',
                (user_id, session_id, limit),
            )
            return [{'role': r, 'content': c} for r, c in cur.fetchall()]
    finally:
        conn.close()


def _append_to_db_history(user_id: int, session_id: str, role: str, content: str):
    """Append one message to persistent history."""
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO agent_conversation_history (user_id, session_id, role, content)
                VALUES (%s, %s, %s, %s)
                ''',
                (user_id, session_id, role, content),
            )
        conn.commit()
    finally:
        conn.close()


def _list_sessions_from_db(user_id: int, limit: int = 20) -> list:
    """Return recent distinct sessions with their first user message as a title."""
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT DISTINCT ON (session_id)
                    session_id,
                    content,
                    created_at
                FROM agent_conversation_history
                WHERE user_id = %s AND role = 'user'
                ORDER BY session_id, created_at ASC
                ''',
                (user_id,),
            )
            rows = cur.fetchall()
        # Sort by most recent activity
        cur2_results = []
        conn2 = get_db_connection()
        try:
            with conn2.cursor() as cur2:
                cur2.execute(
                    '''
                    SELECT session_id, MAX(created_at) as last_at
                    FROM agent_conversation_history
                    WHERE user_id = %s
                    GROUP BY session_id
                    ORDER BY last_at DESC
                    LIMIT %s
                    ''',
                    (user_id, limit),
                )
                ordered = {r[0]: r[1] for r in cur2.fetchall()}
        finally:
            conn2.close()
        first_msg = {r[0]: (r[1], r[2]) for r in rows}
        sessions = []
        for sid, last_at in ordered.items():
            content, started_at = first_msg.get(sid, ('', last_at))
            sessions.append({
                'session_id': sid,
                'title': content[:80] if content else sid,
                'started_at': started_at.isoformat() if hasattr(started_at, 'isoformat') else str(started_at),
                'last_at': last_at.isoformat() if hasattr(last_at, 'isoformat') else str(last_at),
            })
        return sessions
    finally:
        conn.close()


def _agent_session_key(user_id: int, session_id: str) -> str:
    return f"{user_id}:{session_id}"


def _is_confirmation_message(text: str) -> bool:
    normalized = (text or '').strip().lower()
    return normalized in {'yes', 'y', 'confirm', 'proceed', 'approved'}


def _is_rejection_message(text: str) -> bool:
    normalized = (text or '').strip().lower()
    return normalized in {'no', 'n', 'cancel', 'stop', 'reject'}


def _get_template_by_id(template_id: int) -> Optional[Dict[str, Any]]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, name, description, system_prompt, user_prompt_template, task_type,
                       is_default, version, created_by, updated_by, project_id, created_at, updated_at
                FROM ai_templates
                WHERE id = %s
                ''',
                (template_id,),
            )
            row = cur.fetchone()
            if not row:
                return None
            return _serialize_ai_template(row)
    finally:
        conn.close()


def _list_templates_internal(project_id: Optional[int], task_type: Optional[str], can_edit: bool) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            where = []
            params: List[Any] = []

            if project_id is not None:
                where.append('(project_id IS NULL OR project_id = %s)')
                params.append(project_id)
            if task_type:
                where.append('task_type = %s')
                params.append(task_type)
            if not can_edit:
                where.append('is_default = TRUE')

            query = (
                'SELECT id, name, description, system_prompt, user_prompt_template, task_type, '
                'is_default, version, created_by, updated_by, project_id, created_at, updated_at '
                'FROM ai_templates '
            )
            if where:
                query += f"WHERE {' AND '.join(where)} "
            query += 'ORDER BY task_type, is_default DESC, updated_at DESC, id DESC'
            cur.execute(query, tuple(params))
            rows = cur.fetchall()
            return [_serialize_ai_template(r) for r in rows]
    finally:
        conn.close()


def _create_template_internal(payload: Dict[str, Any], current_user_id: int) -> Dict[str, Any]:
    name = (payload.get('name') or '').strip()
    system_prompt = (payload.get('system_prompt') or '').strip()
    user_prompt_template = (payload.get('user_prompt_template') or '').strip()
    task_type = (payload.get('task_type') or 'general_query').strip()
    description = (payload.get('description') or '').strip() or None
    project_id = payload.get('project_id')
    is_default = bool(payload.get('is_default', False))

    if not name or not system_prompt or not user_prompt_template:
        raise ValueError('name, system_prompt, and user_prompt_template are required')
    if task_type not in ALLOWED_AI_TASK_TYPES:
        raise ValueError('Invalid task_type')

    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            if is_default:
                cur.execute(
                    '''
                    UPDATE ai_templates
                    SET is_default = FALSE,
                        updated_at = CURRENT_TIMESTAMP,
                        updated_by = %s
                    WHERE task_type = %s
                      AND ((project_id IS NULL AND %s IS NULL) OR project_id = %s)
                    ''',
                    (current_user_id, task_type, project_id, project_id),
                )

            cur.execute(
                '''
                INSERT INTO ai_templates (
                    name, description, system_prompt, user_prompt_template,
                    task_type, is_default, version, created_by, updated_by, project_id
                )
                VALUES (%s, %s, %s, %s, %s, %s, 1, %s, %s, %s)
                RETURNING id, name, description, system_prompt, user_prompt_template, task_type,
                          is_default, version, created_by, updated_by, project_id, created_at, updated_at
                ''',
                (
                    name,
                    description,
                    system_prompt,
                    user_prompt_template,
                    task_type,
                    is_default,
                    current_user_id,
                    current_user_id,
                    project_id,
                ),
            )
            row = cur.fetchone()
        conn.commit()
        return _serialize_ai_template(row)
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _update_template_internal(template_id: int, payload: Dict[str, Any], current_user_id: int) -> Dict[str, Any]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, name, description, system_prompt, user_prompt_template, task_type,
                       is_default, version, created_by, updated_by, project_id, created_at, updated_at
                FROM ai_templates
                WHERE id = %s
                ''',
                (template_id,),
            )
            existing = cur.fetchone()
            if not existing:
                raise ValueError('Template not found')

            current = _serialize_ai_template(existing)
            task_type = (payload.get('task_type') or current['task_type']).strip()
            if task_type not in ALLOWED_AI_TASK_TYPES:
                raise ValueError('Invalid task_type')

            updated_name = (payload.get('name') or current['name']).strip()
            updated_description = payload.get('description', current['description'])
            updated_system_prompt = (payload.get('system_prompt') or current['system_prompt']).strip()
            updated_user_template = (payload.get('user_prompt_template') or current['user_prompt_template']).strip()
            updated_project_id = payload.get('project_id', current['project_id'])
            updated_is_default = bool(payload.get('is_default', current['is_default']))

            if updated_is_default:
                cur.execute(
                    '''
                    UPDATE ai_templates
                    SET is_default = FALSE,
                        updated_at = CURRENT_TIMESTAMP,
                        updated_by = %s
                    WHERE id <> %s
                      AND task_type = %s
                      AND ((project_id IS NULL AND %s IS NULL) OR project_id = %s)
                    ''',
                    (current_user_id, template_id, task_type, updated_project_id, updated_project_id),
                )

            cur.execute(
                '''
                UPDATE ai_templates
                SET name = %s,
                    description = %s,
                    system_prompt = %s,
                    user_prompt_template = %s,
                    task_type = %s,
                    is_default = %s,
                    version = COALESCE(version, 1) + 1,
                    updated_by = %s,
                    project_id = %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING id, name, description, system_prompt, user_prompt_template, task_type,
                          is_default, version, created_by, updated_by, project_id, created_at, updated_at
                ''',
                (
                    updated_name,
                    updated_description,
                    updated_system_prompt,
                    updated_user_template,
                    task_type,
                    updated_is_default,
                    current_user_id,
                    updated_project_id,
                    template_id,
                ),
            )
            row = cur.fetchone()
        conn.commit()
        return _serialize_ai_template(row)
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _delete_template_internal(template_id: int, current_user_id: int) -> Dict[str, Any]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                DELETE FROM ai_templates
                WHERE id = %s
                RETURNING id, name, description, system_prompt, user_prompt_template, task_type,
                          is_default, version, created_by, updated_by, project_id, created_at, updated_at
                ''',
                (template_id,),
            )
            row = cur.fetchone()
            if not row:
                raise ValueError('Template not found')
        conn.commit()
        deleted = _serialize_ai_template(row)
        deleted['deleted_by'] = current_user_id
        return deleted
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _run_template_internal(project_id: int, template_id: int, variables: Dict[str, Any], current_user_id: int, current_email: str) -> Dict[str, Any]:
    project_context = _get_project_minimal_context(int(project_id))
    if not project_context:
        raise ValueError('Project not found')

    template = _get_template_by_id(int(template_id))
    if not template:
        raise ValueError('Template not found')
    if template.get('project_id') and int(template['project_id']) != int(project_id):
        raise ValueError('Template is scoped to another project')

    safe_variables = {k: v for k, v in (variables or {}).items() if isinstance(v, (str, int, float, bool, list, dict))}
    merged_variables = {
        **safe_variables,
        'project_id': project_context['project_id'],
        'project_name': project_context['project_name'],
        'project_number': project_context['project_number'],
        'project_status': project_context['status'],
        'focus_areas': ', '.join(safe_variables.get('focus_areas', [])) if isinstance(safe_variables.get('focus_areas'), list) else (safe_variables.get('focus_areas') or 'finishes,toilet_accessories,bathroom_accessories'),
        'include_drawings': bool(safe_variables.get('include_drawings', False)),
    }

    grok_service = GrokAIService(api_key=_GROK_API_KEY, model=_GROK_MODEL)
    rendered_user_prompt = grok_service.render_template(template['user_prompt_template'], merged_variables)

    focus_areas = safe_variables.get('focus_areas') if isinstance(safe_variables.get('focus_areas'), list) else ['finishes', 'toilet_accessories', 'bathroom_accessories']
    include_drawings = bool(safe_variables.get('include_drawings', False))
    file_context = _collect_bid_item_context(project_context, focus_areas)
    context_text = '\n\n'.join(f"FILE: {entry['file']}\n{entry['excerpt']}" for entry in file_context)[:30000]

    schema_instruction = (
        'Return valid JSON only with this structure: '
        '{"items":[{"item":"string","description":"string","manufacturer":"string","model":"string","quantity":"string","unit":"string","spec_section":"string","revision":"string","notes":"string"}],'
        '"summary":"string"}'
    )

    if not grok_service.configured:
        return {
            'configured': False,
            'template': template,
            'rendered_prompt': rendered_user_prompt,
            'files_considered': [entry['file'] for entry in file_context],
            'vision_used': False,
            'markdown_table': '| Item | Spec/Source | Qty | Unit | Notes |\n|---|---|---:|---|---|\n| Grok not configured | - | - | - | Configure GROK_API_KEY |',
            'data': {'items': [], 'summary': _configuration_reply()},
        }

    messages = [
        {'role': 'system', 'content': template['system_prompt']},
        {'role': 'user', 'content': f"{rendered_user_prompt}\n\n{schema_instruction}\n\nRelevant project file context:\n{context_text}"},
    ]
    raw_content = grok_service.complete(messages, temperature=0.1, max_tokens=2200)
    parsed = _extract_json_payload(raw_content) or {'items': [], 'summary': raw_content[:1000]}
    items = parsed.get('items') if isinstance(parsed.get('items'), list) else []
    vision_result: Dict[str, Any] = {'vision_used': False, 'items': [], 'summary': ''}
    if include_drawings:
        try:
            drawing_assets = _collect_drawing_image_context(project_context, focus_areas, max_images=4)
            vision_result = _run_vision_bid_item_extract(
                template=template,
                project_context=project_context,
                rendered_user_prompt=rendered_user_prompt,
                text_context=context_text,
                drawing_assets=drawing_assets,
            )
            if vision_result.get('vision_used'):
                items = _merge_bid_items(items, vision_result.get('items') or [])
                parsed['items'] = items
                if vision_result.get('summary'):
                    parsed['summary'] = vision_result.get('summary')
        except Exception as exc:
            print(f'Vision bid-item extraction fallback to text-only: {exc}')
    markdown_table = _build_markdown_bid_table(items)

    _log_template_audit(
        'run',
        current_email,
        current_user_id,
        int(template_id),
        {
            'project_id': int(project_id),
            'task_type': template['task_type'],
            'files_used': len(file_context),
            'items_returned': len(items),
            'vision_used': bool(vision_result.get('vision_used')),
            'vision_model': vision_result.get('vision_model'),
            'vision_images_count': vision_result.get('vision_images_count', 0),
            'vision_usage': vision_result.get('vision_usage'),
            'run_at': datetime.utcnow().isoformat(),
        },
    )

    return {
        'configured': True,
        'template': {
            'id': template['id'],
            'name': template['name'],
            'task_type': template['task_type'],
            'version': template['version'],
        },
        'rendered_prompt': rendered_user_prompt,
        'files_considered': [entry['file'] for entry in file_context],
        'drawing_files_considered': vision_result.get('drawing_files_considered') or [],
        'vision_used': bool(vision_result.get('vision_used')),
        'vision_model': vision_result.get('vision_model'),
        'vision_images_count': vision_result.get('vision_images_count', 0),
        'vision_usage': vision_result.get('vision_usage'),
        'markdown_table': markdown_table,
        'data': parsed,
        'raw': raw_content,
    }


def _get_project_minimal_context(project_id: int) -> Optional[Dict[str, Any]]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, project_number, project_name, status
                FROM projects
                WHERE id = %s
                ''',
                (project_id,),
            )
            row = cur.fetchone()
            if not row:
                return None
            return {
                'project_id': row[0],
                'project_number': row[1],
                'project_name': row[2] or f'Project {row[0]}',
                'status': row[3] or 'unknown',
            }
    finally:
        conn.close()


def _render_template_text(template_str: str, variables: Dict[str, Any]) -> str:
    env = SandboxedEnvironment(undefined=StrictUndefined, autoescape=False, trim_blocks=True, lstrip_blocks=True)
    template = env.from_string(template_str)
    return template.render(**variables)


def _read_text_file(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix == '.pdf':
        return extract_text_from_pdf(str(path))
    if suffix in {'.txt', '.md', '.csv', '.json'}:
        return path.read_text(encoding='utf-8', errors='ignore')
    return ''


def _merge_bid_items(primary: List[Dict[str, Any]], secondary: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    merged: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for item in [*(primary or []), *(secondary or [])]:
        key = '|'.join(
            [
                str(item.get('item', '')).strip().lower(),
                str(item.get('description', '')).strip().lower(),
                str(item.get('model', '')).strip().lower(),
                str(item.get('spec_section', '')).strip().lower(),
            ]
        )
        if key in seen:
            continue
        seen.add(key)
        merged.append(item)
    return merged


def _to_data_url(content: bytes, mime_type: str) -> str:
    return f"data:{mime_type};base64,{base64.b64encode(content).decode('ascii')}"


def _collect_drawing_image_context(project_context: Dict[str, Any], focus_areas: List[str], max_images: int = 4) -> List[Dict[str, Any]]:
    project_slug = _slugify(project_context.get('project_name') or '')
    drawings_dir = Path(_DATA_ROOT) / 'projects' / project_slug / 'drawings'
    if not drawings_dir.exists():
        return []

    keywords = {
        'finish', 'schedule', 'architect', 'architectural', 'interior', 'bathroom',
        'toilet', 'accessory', 'accessories', 'restroom', 'legend', 'elevation', 'a-'
    }
    keywords.update(str(x).lower() for x in (focus_areas or []))

    candidates = [
        p for p in drawings_dir.rglob('*')
        if p.is_file() and p.suffix.lower() in {'.pdf', '.png', '.jpg', '.jpeg'}
    ]
    scored = []
    for path in candidates:
        name = path.name.lower()
        score = sum(4 for keyword in keywords if keyword in name)
        if path.suffix.lower() == '.pdf':
            score += 2
        scored.append((score, path.stat().st_mtime, path))
    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)

    selected_assets: List[Dict[str, Any]] = []
    for _, _, path in scored[:3]:
        if len(selected_assets) >= max_images:
            break

        suffix = path.suffix.lower()
        if suffix in {'.png', '.jpg', '.jpeg'}:
            raw = path.read_bytes()
            if len(raw) > 2_500_000:
                continue
            selected_assets.append(
                {
                    'file': str(path),
                    'page': 1,
                    'data_url': _to_data_url(raw, f"image/{'jpeg' if suffix in {'.jpg', '.jpeg'} else 'png'}"),
                }
            )
            continue

        try:
            document = fitz.open(str(path))
            for page_index in range(min(2, document.page_count)):
                if len(selected_assets) >= max_images:
                    break
                page = document.load_page(page_index)
                rect = page.rect
                scale = min(1400 / max(rect.width, 1), 1400 / max(rect.height, 1), 1.5)
                pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
                image_bytes = pix.tobytes('png')
                if len(image_bytes) > 3_000_000:
                    continue
                selected_assets.append(
                    {
                        'file': str(path),
                        'page': page_index + 1,
                        'data_url': _to_data_url(image_bytes, 'image/png'),
                    }
                )
        except Exception as exc:
            print(f'Drawing render failed for vision: {path} - {exc}')

    return selected_assets[:max_images]


def _run_vision_bid_item_extract(
    *,
    template: Dict[str, Any],
    project_context: Dict[str, Any],
    rendered_user_prompt: str,
    text_context: str,
    drawing_assets: List[Dict[str, Any]],
) -> Dict[str, Any]:
    if not _GROK_API_KEY or not drawing_assets:
        return {'vision_used': False, 'items': [], 'summary': 'Vision unavailable or no drawings selected.'}

    content: List[Dict[str, Any]] = [
        {
            'type': 'text',
            'text': (
                f"{rendered_user_prompt}\n\n"
                "Use drawing images to interpret finish schedules, legends, accessory callouts, restroom elevations, and notes. "
                "Return JSON only with keys: items, summary. "
                "Each item must include item, description, manufacturer, model, quantity, unit, spec_section, revision, notes.\n\n"
                f"Text context for cross-reference:\n{text_context[:12000]}"
            ),
        }
    ]
    for asset in drawing_assets[:6]:
        content.append({'type': 'image_url', 'image_url': {'url': asset['data_url']}})

    client = OpenAI(api_key=_GROK_API_KEY, base_url='https://api.x.ai/v1')
    response = client.chat.completions.create(
        model=_GROK_VISION_MODEL,
        temperature=0.1,
        max_tokens=1800,
        messages=[
            {'role': 'system', 'content': template['system_prompt']},
            {'role': 'user', 'content': content},
        ],
    )
    message = response.choices[0].message
    raw_content = message.content or ''
    parsed = _extract_json_payload(raw_content) or {}
    usage = getattr(response, 'usage', None)
    vision_usage = {
        'prompt_tokens': getattr(usage, 'prompt_tokens', None),
        'completion_tokens': getattr(usage, 'completion_tokens', None),
        'total_tokens': getattr(usage, 'total_tokens', None),
    }
    return {
        'vision_used': True,
        'vision_model': _GROK_VISION_MODEL,
        'vision_images_count': len(drawing_assets),
        'vision_usage': vision_usage,
        'items': parsed.get('items') if isinstance(parsed.get('items'), list) else [],
        'summary': parsed.get('summary') if isinstance(parsed.get('summary'), str) else raw_content[:1000],
        'drawing_files_considered': [asset['file'] for asset in drawing_assets],
    }


def _collect_bid_item_context(project_context: Dict[str, Any], focus_areas: List[str]) -> List[Dict[str, str]]:
    """Collect relevant local files for Division 09/10 and bathroom accessory keywords."""
    project_slug = _slugify(project_context.get('project_name') or '')
    base_dir = Path(_DATA_ROOT) / 'projects' / project_slug
    if not base_dir.exists():
        return []

    focus = [str(x).lower() for x in (focus_areas or [])]
    keywords = {
        'finish', 'finishes', 'division 09', 'division 10', 'toilet', 'bathroom',
        'accessory', 'accessories', 'grab bar', 'mirror', 'partition', 'dispenser',
        'specialties', 'spec', 'submittal'
    }
    keywords.update(focus)

    candidate_files: List[Path] = []

    specs_dir = base_dir / 'specifications'
    if specs_dir.exists():
        for section_dir in specs_dir.glob('*'):
            name = section_dir.name.lower()
            if name.startswith('09') or name.startswith('10'):
                candidate_files.extend([p for p in section_dir.rglob('*') if p.is_file()])

    submittals_dir = base_dir / 'submittals'
    if submittals_dir.exists():
        candidate_files.extend([p for p in submittals_dir.rglob('*') if p.is_file()])

    filtered: List[Dict[str, str]] = []
    seen: set[str] = set()
    for file_path in candidate_files:
        if len(filtered) >= 15:
            break
        file_name_l = file_path.name.lower()
        if not any(k in file_name_l for k in keywords):
            # keep Div 09/10 spec files even if keyword not in filename
            if 'specifications' not in str(file_path).lower():
                continue
        text = _read_text_file(file_path)
        if not text:
            continue
        key = str(file_path).lower()
        if key in seen:
            continue
        seen.add(key)
        filtered.append(
            {
                'file': str(file_path),
                'excerpt': text[:3000],
            }
        )

    return filtered


def _build_markdown_bid_table(items: List[Dict[str, Any]]) -> str:
    if not items:
        return '| Item | Description | Manufacturer | Model | Qty | Spec Section | Revision | Notes |\n|---|---|---|---|---:|---|---|---|\n| No bid items found | - | - | - | - | - | - | - |'

    lines = [
        '| Item | Description | Manufacturer | Model | Qty | Spec Section | Revision | Notes |',
        '|---|---|---|---|---:|---|---|---|',
    ]
    for item in items:
        item_name = str(item.get('item', '')).replace('|', '/')
        description = str(item.get('description', item.get('item', ''))).replace('|', '/')
        manufacturer = str(item.get('manufacturer', '')).replace('|', '/')
        model = str(item.get('model', '')).replace('|', '/')
        quantity = item.get('quantity', item.get('qty', ''))
        spec_section = str(item.get('spec_section', item.get('spec_source', ''))).replace('|', '/')
        revision = str(item.get('revision', '')).replace('|', '/')
        notes = str(item.get('notes', '')).replace('|', '/')
        lines.append(
            f"| {item_name} | {description} | {manufacturer} | {model} | {quantity} | {spec_section} | {revision} | {notes} |"
        )
    return '\n'.join(lines)


def _looks_like_bid_extraction_request(text: str) -> bool:
    normalized = (text or '').lower()
    triggers = [
        'extract bid items',
        'bid items for this project',
        'finishes and bathroom accessories table',
        'bathroom accessories table',
        'toilet accessories table',
        'pre-bid table',
    ]
    return any(t in normalized for t in triggers)


def _request_mentions_drawings(text: str) -> bool:
    normalized = (text or '').lower()
    triggers = [
        'include drawings',
        'look at the drawings',
        'use the drawings',
        'analyze drawing',
        'finish schedule on drawings',
        'drawing images',
    ]
    return any(t in normalized for t in triggers)


def _looks_like_batch_bid_request(text: str) -> bool:
    normalized = (text or '').lower()
    triggers = [
        'compare finishes across',
        'batch bid item extraction',
        'batch estimate',
        'compare bid items across',
        'run batch bid item extraction',
        'multi-project estimate',
        'multi project estimate',
    ]
    return any(trigger in normalized for trigger in triggers)


def _request_targets_all_active_projects(text: str) -> bool:
    normalized = (text or '').lower()
    return 'all active projects' in normalized or 'all enabled projects' in normalized


def _normalize_sync_url(url: Optional[str]) -> Optional[str]:
    if not isinstance(url, str) or not url:
        return None
    if url.startswith('http://') or url.startswith('https://'):
        return url
    if url.startswith('/'):
        return f"{_SYNC_API_BASE}{url.removeprefix('/api')}" if _SYNC_API_BASE.endswith('/api') else f"{_SYNC_API_BASE.rstrip('/')}{url}"
    return url


def _fetch_sync_projects(enabled_only: bool = True) -> List[Dict[str, Any]]:
    resp = requests.get(f'{_SYNC_API_BASE}/projects', params={'enabled_only': str(enabled_only).lower()}, timeout=15)
    payload = resp.json() if resp.content else []
    return payload if isinstance(payload, list) else []


def _fetch_recent_batch_reports(limit: int = 10) -> List[Dict[str, Any]]:
    resp = requests.get(f'{_SYNC_API_BASE}/reports', params={'report_type': 'batch', 'limit': limit}, timeout=15)
    payload = resp.json() if resp.content else []
    rows = payload if isinstance(payload, list) else []
    for row in rows:
        if isinstance(row, dict):
            row['view_url'] = _normalize_sync_url(row.get('view_url'))
            row['download_url'] = _normalize_sync_url(row.get('download_url'))
    return rows


def _resolve_batch_project_ids(message: str, selected_project_ids: List[str], registry: ToolRegistry) -> List[str]:
    normalized_selected = [str(project_id).strip() for project_id in (selected_project_ids or []) if str(project_id).strip()]
    if len(normalized_selected) >= 2:
        return normalized_selected

    try:
        sync_projects = registry.fetch_sync_projects(enabled_only=_request_targets_all_active_projects(message))
    except Exception:
        sync_projects = []

    if _request_targets_all_active_projects(message):
        active_ids = [str(project.get('id')).strip() for project in sync_projects if str(project.get('id')).strip()]
        return active_ids

    normalized_message = (message or '').lower()
    matches: List[str] = []
    for project in sync_projects:
        project_id = str(project.get('id') or '').strip()
        if not project_id:
            continue
        project_name = str(project.get('name') or '').strip().lower()
        external_project_id = str(project.get('external_project_id') or '').strip().lower()
        if project_name and project_name in normalized_message:
            matches.append(project_id)
            continue
        if external_project_id and external_project_id in normalized_message:
            matches.append(project_id)
    return list(dict.fromkeys(matches))


@ai_bp.route('/sync-projects', methods=['GET'])
@token_required
def list_sync_projects(current_user_id, current_email):
    if not _is_ai_template_editor(current_user_id):
        return jsonify({'success': False, 'message': 'Admin or AI Template Editor access required'}), 403
    enabled_only = request.args.get('enabled_only', 'true').strip().lower() != 'false'
    try:
        rows = _fetch_sync_projects(enabled_only=enabled_only)
        return jsonify({'success': True, 'data': rows, 'count': len(rows)}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': f'Failed to fetch sync projects: {exc}'}), 502


@ai_bp.route('/batch-reports/recent', methods=['GET'])
@token_required
def list_recent_batch_reports(current_user_id, current_email):
    if not _is_ai_template_editor(current_user_id):
        return jsonify({'success': False, 'message': 'Admin or AI Template Editor access required'}), 403
    limit = request.args.get('limit', 10, type=int)
    try:
        rows = _fetch_recent_batch_reports(limit=max(1, min(limit or 10, 20)))
        return jsonify({'success': True, 'data': rows, 'count': len(rows)}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': f'Failed to fetch batch reports: {exc}'}), 502


def _extract_json_payload(raw_content: str) -> Optional[Dict[str, Any]]:
    text = (raw_content or '').strip()
    if not text:
        return None
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass

    match = re.search(r'\{[\s\S]*\}', text)
    if not match:
        return None
    try:
        parsed = json.loads(match.group(0))
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        return None
    return None


@ai_bp.route('/templates', methods=['GET'])
@token_required
def list_ai_templates(current_user_id, current_email):
    project_id = request.args.get('project_id', type=int)
    task_type = request.args.get('task_type', type=str)
    can_edit = _is_ai_template_editor(current_user_id)
    rows = _list_templates_internal(project_id, task_type, can_edit)
    return jsonify({'success': True, 'data': rows, 'count': len(rows)}), 200


@ai_bp.route('/templates/<int:template_id>', methods=['GET'])
@token_required
def get_ai_template(current_user_id, current_email, template_id):
    can_edit = _is_ai_template_editor(current_user_id)
    template = _get_template_by_id(template_id)
    if not template:
        return jsonify({'success': False, 'message': 'Template not found'}), 404
    if not can_edit and not template.get('is_default'):
        return jsonify({'success': False, 'message': 'Access denied'}), 403
    return jsonify({'success': True, 'data': template}), 200


@ai_bp.route('/templates', methods=['POST'])
@token_required
def create_ai_template(current_user_id, current_email):
    if not _is_ai_template_editor(current_user_id):
        return jsonify({'success': False, 'message': 'Admin or AI Template Editor access required'}), 403

    try:
        payload = request.get_json() or {}
        template = _create_template_internal(payload, current_user_id)
        _log_template_audit('create', current_email, current_user_id, template['id'], {'project_id': template.get('project_id'), 'task_type': template.get('task_type')})
        return jsonify({'success': True, 'data': template}), 201
    except ValueError as exc:
        return jsonify({'success': False, 'message': str(exc)}), 400
    except Exception as exc:
        return jsonify({'success': False, 'message': f'Failed to create template: {exc}'}), 500


@ai_bp.route('/templates/<int:template_id>', methods=['PUT'])
@token_required
def update_ai_template(current_user_id, current_email, template_id):
    if not _is_ai_template_editor(current_user_id):
        return jsonify({'success': False, 'message': 'Admin or AI Template Editor access required'}), 403

    payload = request.get_json() or {}
    try:
        template = _update_template_internal(template_id, payload, current_user_id)
        _log_template_audit(
            'update',
            current_email,
            current_user_id,
            template_id,
            {
                'project_id': template.get('project_id'),
                'task_type': template.get('task_type'),
                'version': template.get('version'),
            },
        )
        return jsonify({'success': True, 'data': template}), 200
    except ValueError as exc:
        if 'not found' in str(exc).lower():
            return jsonify({'success': False, 'message': str(exc)}), 404
        return jsonify({'success': False, 'message': str(exc)}), 400
    except Exception as exc:
        return jsonify({'success': False, 'message': f'Failed to update template: {exc}'}), 500


@ai_bp.route('/templates/<int:template_id>', methods=['DELETE'])
@token_required
def delete_ai_template(current_user_id, current_email, template_id):
    if not _is_ai_template_editor(current_user_id):
        return jsonify({'success': False, 'message': 'Admin or AI Template Editor access required'}), 403

    try:
        deleted = _delete_template_internal(template_id, current_user_id)
        _log_template_audit('delete', current_email, current_user_id, template_id, {'after': deleted})
        return jsonify({'success': True, 'data': deleted}), 200
    except ValueError as exc:
        if 'not found' in str(exc).lower():
            return jsonify({'success': False, 'message': str(exc)}), 404
        return jsonify({'success': False, 'message': str(exc)}), 400
    except Exception as exc:
        return jsonify({'success': False, 'message': f'Failed to delete template: {exc}'}), 500


@ai_bp.route('/grok/use-template', methods=['POST'])
@token_required
def use_ai_template(current_user_id, current_email):
    payload = request.get_json() or {}
    project_id = payload.get('project_id')
    template_id = payload.get('template_id')
    variables = payload.get('variables') or {}

    if not project_id or not template_id:
        return jsonify({'success': False, 'message': 'project_id and template_id are required'}), 400

    try:
        result = _run_template_internal(int(project_id), int(template_id), variables, current_user_id, current_email)
        return jsonify({'success': True, **result}), 200
    except ValueError as exc:
        message = str(exc)
        status = 404 if 'not found' in message.lower() else 400
        return jsonify({'success': False, 'message': message}), status
    except Exception as exc:
        print(f'Grok template execution error: {exc}')
        return jsonify({'success': False, 'message': 'Failed to execute template with Grok'}), 500


@ai_bp.route('/grok/agent', methods=['POST'])
@token_required
def grok_agent(current_user_id, current_email):
    """Agentic Grok endpoint with controlled tool-calling and confirmation for writes."""
    if not _is_ai_template_editor(current_user_id):
        return jsonify({'success': False, 'message': 'Admin or AI Template Editor access required for agent mode'}), 403

    payload = request.get_json() or {}
    user_message = (payload.get('message') or '').strip()
    project_id = payload.get('project_id')
    project_ids = payload.get('project_ids') or []
    unit_prices = payload.get('unit_prices') or {}
    session_id = (payload.get('session_id') or str(uuid.uuid4())).strip()

    if not user_message:
        return jsonify({'success': False, 'message': 'message is required'}), 400

    session_key = _agent_session_key(current_user_id, session_id)
    # Load history from DB (persistent across restarts); also keep in-memory
    # cache for pending_action state which is transient by nature.
    db_history = _load_history_from_db(current_user_id, session_id, limit=40)
    mem_state = _AGENT_SESSIONS.get(session_key, {'pending_action': None})
    state = {'history': db_history, 'pending_action': mem_state.get('pending_action')}

    registry = ToolRegistry(
        user_id=current_user_id,
        user_email=current_email,
        can_edit_templates=_is_ai_template_editor(current_user_id),
        template_runner=lambda p, t, v: _run_template_internal(p, t, v, current_user_id, current_email),
        template_getter=_get_template_by_id,
        template_lister=_list_templates_internal,
        template_creator=_create_template_internal,
        template_updater=_update_template_internal,
        template_deleter=_delete_template_internal,
        audit_logger=lambda action, user_id, template_id, details: _log_template_audit(action, current_email, user_id, template_id, details),
        tool_call_logger=lambda tool_name, args, result: _log_agent_tool_call(current_email, current_user_id, tool_name, args, result),
    )

    if _looks_like_batch_bid_request(user_message):
        resolved_project_ids = _resolve_batch_project_ids(user_message, project_ids, registry)
        if len(resolved_project_ids) < 2:
            return jsonify({'success': False, 'message': 'At least two sync project ids are required for batch estimating'}), 400
        include_drawings = _request_mentions_drawings(user_message)
        direct_result = registry.execute(
            'extract_bid_items_batch',
            {
                'project_ids': resolved_project_ids,
                'focus_areas': ['finishes', 'toilet_accessories', 'bathroom_accessories'],
                'current_only': True,
                'include_drawings': include_drawings,
                'unit_prices': unit_prices,
            },
            confirmed=False,
        )
        reply = f"Generated batch bid comparison across {len(resolved_project_ids)} projects."
        if include_drawings:
            reply += ' Drawing images were included where available.'
        _append_to_db_history(current_user_id, session_id, 'user', user_message)
        _append_to_db_history(current_user_id, session_id, 'assistant', reply)
        _AGENT_SESSIONS[session_key] = state
        return jsonify(
            {
                'success': True,
                'mode': 'agent',
                'session_id': session_id,
                'reply': reply,
                'tool_events': [{'tool': 'extract_bid_items_batch', 'status': 'executed', 'args': {'project_ids': resolved_project_ids, 'include_drawings': include_drawings}, 'result': direct_result}],
                'confirmation_required': False,
            }
        ), 200

    if _looks_like_bid_extraction_request(user_message):
        if not project_id:
            return jsonify({'success': False, 'message': 'project_id is required for bid item extraction requests'}), 400
        include_drawings = _request_mentions_drawings(user_message)
        direct_result = registry.execute(
            'extract_bid_items',
            {
                'project_id': int(project_id),
                'focus_areas': ['finishes', 'toilet_accessories', 'bathroom_accessories'],
                'current_only': True,
                'include_drawings': include_drawings,
            },
            confirmed=False,
        )
        reply = 'Generated bid item extraction for finishes and bathroom/toilet accessories.'
        if include_drawings:
            reply += ' Drawing images were included for analysis.'
        _append_to_db_history(current_user_id, session_id, 'user', user_message)
        _append_to_db_history(current_user_id, session_id, 'assistant', reply)
        _AGENT_SESSIONS[session_key] = state
        return jsonify(
            {
                'success': True,
                'mode': 'agent',
                'session_id': session_id,
                'reply': reply,
                'tool_events': [{'tool': 'extract_bid_items', 'status': 'executed', 'args': {'project_id': int(project_id), 'include_drawings': include_drawings}, 'result': direct_result}],
                'confirmation_required': False,
            }
        ), 200

    if state.get('pending_action'):
        pending = state['pending_action']
        if _is_confirmation_message(user_message):
            confirmed_result = registry.execute(pending['tool'], pending['args'], confirmed=True)
            state['pending_action'] = None
            assistant_reply = f"Confirmed. Executed `{pending['tool']}` successfully."
            tool_events = [{'tool': pending['tool'], 'result': confirmed_result}]
            _append_to_db_history(current_user_id, session_id, 'user', user_message)
            _append_to_db_history(current_user_id, session_id, 'assistant', assistant_reply)
            _AGENT_SESSIONS[session_key] = state
            return jsonify({'success': True, 'mode': 'agent', 'session_id': session_id, 'reply': assistant_reply, 'tool_events': tool_events, 'confirmation_required': False}), 200
        if _is_rejection_message(user_message):
            state['pending_action'] = None
            assistant_reply = 'Cancelled pending action. No changes were made.'
            _append_to_db_history(current_user_id, session_id, 'user', user_message)
            _append_to_db_history(current_user_id, session_id, 'assistant', assistant_reply)
            _AGENT_SESSIONS[session_key] = state
            return jsonify({'success': True, 'mode': 'agent', 'session_id': session_id, 'reply': assistant_reply, 'confirmation_required': False}), 200

        return jsonify(
            {
                'success': True,
                'mode': 'agent',
                'session_id': session_id,
                'reply': f"Confirmation pending for `{pending['tool']}`. Reply 'yes' to proceed or 'no' to cancel.",
                'confirmation_required': True,
                'pending_action': pending,
            }
        ), 200

    system_instruction = (
        'You are a controlled CRM agent. Use tools to complete user requests. '
        'For write tools (create/update/delete template or rename drawings), request confirmation before execution. '
        'Use list_drawings first to find the correct drawing_id, then use rename_drawing to correct a drawing title, sheet number, revision, or discipline when the user asks to change drawing names.'
    )

    history = state.get('history', [])[-20:]
    messages: List[Dict[str, Any]] = [{'role': 'system', 'content': system_instruction}]
    if project_id:
        messages.append({'role': 'system', 'content': f'Current project context id: {project_id}'})
    if project_ids:
        messages.append({'role': 'system', 'content': f'Selected batch sync project ids: {json.dumps(project_ids)}'})
    if unit_prices:
        messages.append({'role': 'system', 'content': f'Optional unit price hints: {json.dumps(unit_prices)}'})
    messages.extend(history)
    messages.append({'role': 'user', 'content': user_message})

    tool_schemas = ToolRegistry.tool_schemas()
    tool_events: List[Dict[str, Any]] = []

    if not _GROK_API_KEY:
        assistant_reply = _configuration_reply()
        _append_to_db_history(current_user_id, session_id, 'user', user_message)
        _append_to_db_history(current_user_id, session_id, 'assistant', assistant_reply)
        _AGENT_SESSIONS[session_key] = state
        return jsonify({'success': True, 'mode': 'agent', 'session_id': session_id, 'reply': assistant_reply, 'configured': False}), 200

    try:
        client = OpenAI(api_key=_GROK_API_KEY, base_url='https://api.x.ai/v1')
        max_turns = 4
        assistant_reply = ''

        for _ in range(max_turns):
            response = client.chat.completions.create(
                model=_GROK_MODEL,
                messages=messages,
                tools=tool_schemas,
                tool_choice='auto',
                temperature=0.2,
                max_tokens=1200,
            )
            msg = response.choices[0].message

            if not msg.tool_calls:
                assistant_reply = msg.content or 'Done.'
                messages.append({'role': 'assistant', 'content': assistant_reply})
                break

            messages.append(
                {
                    'role': 'assistant',
                    'content': msg.content or '',
                    'tool_calls': [
                        {
                            'id': tc.id,
                            'type': 'function',
                            'function': {'name': tc.function.name, 'arguments': tc.function.arguments},
                        }
                        for tc in msg.tool_calls
                    ],
                }
            )

            confirmation_triggered = False
            for tc in msg.tool_calls:
                tool_name = tc.function.name
                args = json.loads(tc.function.arguments or '{}')
                result = registry.execute(tool_name, args, confirmed=False)

                if result.get('requires_confirmation'):
                    state['pending_action'] = {'tool': tool_name, 'args': args, 'requested_at': datetime.utcnow().isoformat()}
                    confirmation_triggered = True
                    tool_events.append({'tool': tool_name, 'status': 'confirmation_required', 'args': args})
                    messages.append(
                        {
                            'role': 'tool',
                            'tool_call_id': tc.id,
                            'name': tool_name,
                            'content': json.dumps({'confirmation_required': True, 'message': 'User confirmation required before execution.'}),
                        }
                    )
                    break

                tool_events.append({'tool': tool_name, 'status': 'executed', 'args': args, 'result': result})
                messages.append(
                    {
                        'role': 'tool',
                        'tool_call_id': tc.id,
                        'name': tool_name,
                        'content': json.dumps(result),
                    }
                )

            if confirmation_triggered:
                break

        if state.get('pending_action'):
            pending = state['pending_action']
            assistant_reply = f"I am ready to run `{pending['tool']}`. Reply 'yes' to confirm or 'no' to cancel."
            _append_to_db_history(current_user_id, session_id, 'user', user_message)
            _append_to_db_history(current_user_id, session_id, 'assistant', assistant_reply)
            _AGENT_SESSIONS[session_key] = state
            return jsonify({'success': True, 'mode': 'agent', 'session_id': session_id, 'reply': assistant_reply, 'tool_events': tool_events, 'confirmation_required': True, 'pending_action': pending}), 200

        if not assistant_reply:
            assistant_reply = 'Completed requested operations.'

        _append_to_db_history(current_user_id, session_id, 'user', user_message)
        _append_to_db_history(current_user_id, session_id, 'assistant', assistant_reply)
        _AGENT_SESSIONS[session_key] = state
        return jsonify({'success': True, 'mode': 'agent', 'session_id': session_id, 'reply': assistant_reply, 'tool_events': tool_events, 'confirmation_required': False}), 200
    except Exception as exc:
        print(f'Agent mode error: {exc}')
        return jsonify({'success': False, 'message': 'Agent mode failed'}), 500


def _configuration_reply() -> str:
    return (
        'Grok is not configured on this server yet. '
        'Add `GROK_API_KEY` or `OPENAI_API_KEY` in the backend environment to enable live AI responses.'
    )


@ai_bp.route('/grok/agent/sessions', methods=['GET'])
@token_required
def list_agent_sessions(current_user_id, current_email):
    """Return a list of past conversation sessions for the current user."""
    sessions = _list_sessions_from_db(current_user_id, limit=30)
    return jsonify({'success': True, 'data': sessions}), 200


@ai_bp.route('/grok/agent/sessions/<session_id>/history', methods=['GET'])
@token_required
def get_agent_session_history(current_user_id, current_email, session_id: str):
    """Return full message history for a specific session."""
    history = _load_history_from_db(current_user_id, session_id, limit=200)
    return jsonify({'success': True, 'data': history, 'session_id': session_id}), 200


@ai_bp.route('/grok/agent/sessions/<session_id>', methods=['DELETE'])
@token_required
def delete_agent_session(current_user_id, current_email, session_id: str):
    """Delete all history for a session."""
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                'DELETE FROM agent_conversation_history WHERE user_id = %s AND session_id = %s',
                (current_user_id, session_id),
            )
        conn.commit()
        key = _agent_session_key(current_user_id, session_id)
        _AGENT_SESSIONS.pop(key, None)
        return jsonify({'success': True}), 200
    finally:
        conn.close()


def _extract_project_id(data: dict, user_message: str):
    project_id = data.get('project_id')
    if isinstance(project_id, int):
        return project_id
    if isinstance(project_id, str) and project_id.isdigit():
        return int(project_id)

    match = re.search(r'\bproject\s+#?(\d+)\b', user_message, re.IGNORECASE)
    if match:
        return int(match.group(1))

    return None


def _get_project_snapshot(project_id: int):
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT project_number, project_name, client_name, status
                FROM projects
                WHERE id = %s
                ''',
                (project_id,),
            )
            project = cur.fetchone()
            if not project:
                return None

            cur.execute(
                'SELECT COUNT(*) FROM documents WHERE project_id = %s AND COALESCE(is_deleted, FALSE) = FALSE',
                (project_id,),
            )
            documents_count = cur.fetchone()[0]

            cur.execute('SELECT COUNT(*) FROM submittals WHERE project_id = %s', (project_id,))
            submittals_count = cur.fetchone()[0]

            cur.execute('SELECT COUNT(*) FROM rfis WHERE project_id = %s', (project_id,))
            rfis_count = cur.fetchone()[0]

            try:
                cur.execute('SELECT COUNT(*) FROM drawings WHERE project_id = %s', (project_id,))
                drawings_count = cur.fetchone()[0]
            except Exception:
                conn.rollback()
                drawings_count = 0

            try:
                cur.execute(
                    '''
                    SELECT COUNT(*)
                    FROM estimate_items ei
                    JOIN estimates e ON e.id = ei.estimate_id
                    WHERE e.project_id = %s
                    ''',
                    (project_id,),
                )
                estimate_items_count = cur.fetchone()[0]
            except Exception:
                conn.rollback()
                estimate_items_count = 0

            return {
                'id': project_id,
                'project_number': project[0],
                'project_name': project[1],
                'client_name': project[2],
                'status': project[3],
                'documents_count': documents_count,
                'submittals_count': submittals_count,
                'rfis_count': rfis_count,
                'drawings_count': drawings_count,
                'estimate_items_count': estimate_items_count,
            }
    except Exception as e:
        print(f'Local fallback project snapshot error: {e}')
        return None
    finally:
        conn.close()


def _format_project_context(snapshot: dict | None) -> str:
    if not snapshot:
        return 'No active project context is available for this request.'

    project_label = ' '.join(
        part for part in [snapshot.get('project_number'), snapshot.get('project_name')] if part
    ).strip() or f"Project {snapshot.get('id')}"

    lines = [
        f"Current project ID: {snapshot.get('id')}",
        f"Current project label: {project_label}",
        f"Current project status: {snapshot.get('status') or 'unknown'}",
        f"Current project client: {snapshot.get('client_name') or 'unknown'}",
        f"Current project documents count: {snapshot.get('documents_count', 0)}",
        f"Current project submittals count: {snapshot.get('submittals_count', 0)}",
        f"Current project RFIs count: {snapshot.get('rfis_count', 0)}",
        f"Current project drawings count: {snapshot.get('drawings_count', 0)}",
        f"Current project estimate items count: {snapshot.get('estimate_items_count', 0)}",
        'Drawing and document records can be referenced when the user asks about names, sheet numbers, titles, revisions, or files.',
        'Do not say you lack access to drawings or documents when project context is present.',
        'When the user refers to "this project", "current project", or asks without naming a project, use this project context automatically.',
        'Do not ask for a project ID if current project context is already available.',
    ]
    return '\n'.join(lines)


def _project_context_reply(snapshot: dict | None) -> str | None:
    if not snapshot:
        return None

    project_label = ' '.join(
        part for part in [snapshot.get('project_number'), snapshot.get('project_name')] if part
    ).strip() or f"Project {snapshot.get('id')}"
    client_line = f"Client: {snapshot.get('client_name')}\n" if snapshot.get('client_name') else ''
    return (
        f"You are currently working in project {snapshot.get('id')} – {project_label}.\n"
        f"Status: {snapshot.get('status') or 'unknown'}\n"
        f"{client_line}"
        f"Documents: {snapshot.get('documents_count', 0)}\n"
        f"Submittals: {snapshot.get('submittals_count', 0)}\n"
        f"RFIs: {snapshot.get('rfis_count', 0)}\n"
        f"Drawings: {snapshot.get('drawings_count', 0)}\n"
        f"Estimate items: {snapshot.get('estimate_items_count', 0)}"
    ).strip()


def _get_project_drawings_preview(project_id: int, limit: int = 20) -> dict[str, Any]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute('SELECT COUNT(*) FROM drawings WHERE project_id = %s', (project_id,))
            total = int(cur.fetchone()[0] or 0)
            cur.execute(
                '''
                SELECT sheet_number, title, revision, discipline
                FROM drawings
                WHERE project_id = %s
                ORDER BY UPPER(COALESCE(discipline, 'General')), UPPER(sheet_number), uploaded_at DESC
                LIMIT %s
                ''',
                (project_id, limit),
            )
            preview = [
                {
                    'sheet_number': row[0],
                    'title': row[1],
                    'revision': row[2],
                    'discipline': row[3],
                }
                for row in cur.fetchall()
            ]
        return {'total': total, 'preview': preview}
    except Exception as exc:
        print(f'Project drawings preview error: {exc}')
        return {'total': 0, 'preview': []}
    finally:
        conn.close()


def _is_project_drawings_question(user_message: str) -> bool:
    normalized = re.sub(r'\s+', ' ', (user_message or '').strip().lower())
    patterns = [
        'drawing name',
        'drawing names',
        'drawing title',
        'drawing titles',
        'list the drawings',
        'list drawings',
        'what drawings',
        'what sheets',
        'sheet numbers',
        'sheet titles',
        'drawing files',
        'file names',
        'can you see the drawings',
        'do you have access to the drawings',
        'what are the drawing names',
        'what are the sheet names',
    ]
    return any(pattern in normalized for pattern in patterns)


def _project_drawings_reply(snapshot: dict | None, drawings_preview: dict[str, Any]) -> str | None:
    if not snapshot:
        return None

    project_label = ' '.join(
        part for part in [snapshot.get('project_number'), snapshot.get('project_name')] if part
    ).strip() or f"Project {snapshot.get('id')}"

    total = int(drawings_preview.get('total') or 0)
    preview = drawings_preview.get('preview') or []
    if not preview:
        return f'I can access the drawing index for {project_label}, but no drawings were found in the database yet.'

    lines = [
        f'I can access the drawing list for {project_label}.',
        f'There are {total} drawings on file. Here are the first {len(preview)} by discipline and sheet number:',
    ]
    for row in preview:
        sheet_number = (row.get('sheet_number') or '').strip() or 'Untitled sheet'
        title = (row.get('title') or '').strip()
        discipline = (row.get('discipline') or '').strip()
        revision = (row.get('revision') or '').strip()
        label = sheet_number
        if title and title != sheet_number:
            label = f'{sheet_number} — {title}'
        meta_bits = [bit for bit in [discipline, f'Rev {revision}' if revision else ''] if bit]
        suffix = f" ({', '.join(meta_bits)})" if meta_bits else ''
        lines.append(f'- {label}{suffix}')
    if total > len(preview):
        lines.append('If you want, I can continue in smaller batches or narrow it by discipline or sheet range.')
    return '\n'.join(lines)


def _normalize_sheet_number(value: str) -> str:
    return re.sub(r'[^A-Z0-9]', '', (value or '').upper())


def _extract_candidate_sheet_numbers(text: str) -> list[str]:
    if not text:
        return []
    patterns = [
        r'\b[A-Z]{1,3}-?\d+[A-Z]?(?:-[A-Z0-9]+)*\b',
        r'\b[A-Z]{1,3}\d{1,4}(?:-[A-Z0-9]+)*\b',
    ]
    candidates: list[str] = []
    for pattern in patterns:
        for match in re.findall(pattern, text.upper()):
            sheet = re.sub(r'\s+', '', match.strip())
            if sheet and sheet not in candidates:
                candidates.append(sheet)
    return candidates


def _project_drawings_comparison_reply(project_id: int, requested_sheets: list[str]) -> str:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT sheet_number, title, revision, discipline, status
                FROM drawings
                WHERE project_id = %s
                ''',
                (project_id,),
            )
            rows = cur.fetchall()
    finally:
        conn.close()

    if not rows:
        return f'No drawings were found for project {project_id}.'

    actual_lookup: dict[str, dict[str, Any]] = {}
    for row in rows:
        sheet_number = (row[0] or '').strip()
        if not sheet_number:
            continue
        actual_lookup[_normalize_sheet_number(sheet_number)] = {
            'sheet_number': sheet_number,
            'title': (row[1] or '').strip(),
            'revision': (row[2] or '').strip(),
            'discipline': (row[3] or '').strip(),
            'status': (row[4] or '').strip(),
        }

    matches: list[dict[str, Any]] = []
    missing: list[str] = []
    for requested in requested_sheets:
        normalized = _normalize_sheet_number(requested)
        match = actual_lookup.get(normalized)
        if match:
            matches.append(match)
        else:
            missing.append(requested)

    lines = [f'Checked {len(requested_sheets)} drawing reference(s) against project {project_id}.']
    if matches:
        lines.append('Matched drawings:')
        for row in matches[:20]:
            meta_bits = [bit for bit in [row.get('discipline'), f"Rev {row.get('revision')}" if row.get('revision') else '', row.get('status')] if bit]
            suffix = f" ({', '.join(meta_bits)})" if meta_bits else ''
            title = row.get('title') or 'Untitled'
            lines.append(f"- {row.get('sheet_number')} — {title}{suffix}")
        if len(matches) > 20:
            lines.append(f'...and {len(matches) - 20} more.')
    if missing:
        lines.append('Not found in the drawing table: ' + ', '.join(missing[:20]))
        if len(missing) > 20:
            lines.append(f'...and {len(missing) - 20} more.')
    if not matches:
        lines.append('No submitted sheet numbers matched the actual project drawing records.')
    return '\n'.join(lines)


def _is_current_project_question(user_message: str) -> bool:
    normalized = re.sub(r'\s+', ' ', (user_message or '').strip().lower())
    patterns = [
        'what project are we working on',
        'what project am i working on',
        'what project is this',
        'which project is this',
        'what is the current project',
        'which project are we in',
        'which project am i in',
    ]
    return any(pattern in normalized for pattern in patterns)


def _local_fallback_reply(data: dict, user_message: str) -> str:
    lower_message = user_message.lower().strip()
    project_id = _extract_project_id(data, user_message)

    if any(greeting in lower_message for greeting in ['hi', 'hello', 'hey', 'good morning', 'good afternoon']):
        return (
            'Hi. I\'m your CRM assistant. Live Grok mode is unavailable right now, '
            'but I can still help with project summaries. Ask something like "summarize project 93".'
        )

    if project_id:
        snapshot = _get_project_snapshot(project_id)
        if snapshot:
            if _is_project_drawings_question(user_message):
                drawings_preview = _get_project_drawings_preview(project_id)
                drawing_reply = _project_drawings_reply(snapshot, drawings_preview)
                if drawing_reply:
                    return drawing_reply

            project_label = ' '.join(
                part for part in [snapshot['project_number'], snapshot['project_name']] if part
            ).strip() or f'Project {project_id}'
            client_line = f"Client: {snapshot['client_name']}\n" if snapshot['client_name'] else ''
            return (
                f"Project summary for {project_label}\n"
                f"Status: {snapshot['status'] or 'unknown'}\n"
                f"{client_line}"
                f"Documents: {snapshot['documents_count']}\n"
                f"Submittals: {snapshot['submittals_count']}\n"
                f"RFIs: {snapshot['rfis_count']}\n"
                f"Estimate items: {snapshot['estimate_items_count']}"
            ).strip()

        return f'I could not find project {project_id}. Try another project ID.'

    if any(keyword in lower_message for keyword in ['help', 'what can you do', 'capabilities']):
        return (
            'I can provide a quick local project summary when you include a project ID. '
            'Try: "summarize project 93", "show project 93 status", or "project 93 summary".'
        )

    return (
        'Live Grok mode is unavailable right now. For the moment, ask for a project summary '
        'with a project ID, such as "summarize project 93".'
    )

# Tools
TOOLS = [
    {
        'type': 'function',
        'function': {
            'name': 'get_project_documents',
            'description': 'Get list of documents for a project',
            'parameters': {'type': 'object', 'properties': {'project_id': {'type': 'integer'}}, 'required': ['project_id']}
        }
    },
    {
        'type': 'function',
        'function': {
            'name': 'get_document_text',
            'description': 'Read the full text of a document',
            'parameters': {'type': 'object', 'properties': {'document_id': {'type': 'string'}}, 'required': ['document_id']}
        }
    },
    {
        'type': 'function',
        'function': {
            'name': 'generate_submittals_from_document',
            'description': 'Analyze a specification document and automatically create the required submittals in the database',
            'parameters': {
                'type': 'object',
                'properties': {
                    'project_id': {'type': 'integer'},
                    'document_id': {'type': 'string'}
                },
                'required': ['project_id', 'document_id']
            }
        }
    }
]


def extract_text_from_pdf(file_path: str) -> str:
    try:
        doc = fitz.open(file_path)
        text = '\n'.join(page.get_text('text') for page in doc)
        doc.close()
        return text.strip()
    except Exception as e:
        print(f'PDF extraction error: {e}')
        return '[Error extracting text]'


def _map_submittal_type(raw_type: str) -> str:
    value = (raw_type or '').strip().lower()
    mapping = {
        'shop_drawing': 'shop_drawings',
        'shop_drawings': 'shop_drawings',
        'product_data': 'product_data',
        'sample': 'samples',
        'samples': 'samples',
        'test_report': 'test_reports',
        'test_reports': 'test_reports',
        'certificate': 'other',
        'manual': 'operations_manuals',
        'other': 'other',
    }
    return mapping.get(value, 'other')


def _chat_create(**kwargs):
    if not _GROK_API_KEY:
        raise RuntimeError('GROK_API_KEY is not configured')
    client = OpenAI(
        api_key=_GROK_API_KEY,
        base_url='https://api.x.ai/v1',
    )
    return client.chat.completions.create(**kwargs)


def _xai_client() -> OpenAI:
    if not _GROK_API_KEY:
        raise RuntimeError('GROK_API_KEY is not configured')
    return OpenAI(api_key=_GROK_API_KEY, base_url='https://api.x.ai/v1')


def _parse_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if value is None:
        return False
    return str(value).strip().lower() in {'1', 'true', 'yes', 'y', 'on'}


def _upload_grok_attachments(client: OpenAI, files) -> tuple[List[Dict[str, Any]], List[str]]:
    uploaded_refs: List[Dict[str, Any]] = []
    extracted_context_parts: List[str] = []

    def _extract_upload_text(raw: bytes, filename: str) -> str:
        suffix = Path(filename or '').suffix.lower()
        try:
            if suffix in {'.txt', '.md', '.csv', '.json'}:
                return raw.decode('utf-8', errors='ignore')[:12000]
            if suffix == '.pdf':
                doc = fitz.open(stream=raw, filetype='pdf')
                try:
                    snippets = []
                    for i in range(min(doc.page_count, 5)):
                        page_text = (doc.load_page(i).get_text('text') or '').strip()
                        if page_text:
                            snippets.append(f"[Page {i+1}]\n{page_text[:3000]}")
                    return '\n\n'.join(snippets)[:12000]
                finally:
                    doc.close()
        except Exception as exc:
            print(f'Attachment text-extract failed for {filename}: {exc}')
        return ''

    for file_storage in (files or [])[:_GROK_MAX_ATTACHMENTS]:
        filename = (getattr(file_storage, 'filename', '') or '').strip()
        if not filename:
            continue
        raw = file_storage.read()
        if not raw:
            continue
        if len(raw) > _GROK_MAX_FILE_BYTES:
            raise ValueError(f'File too large: {filename} exceeds 48 MB limit')
        safe_name = re.sub(r'[^\w.\- ]+', '_', filename)
        uploaded = client.files.create(
            file=(safe_name, BytesIO(raw)),
            purpose='assistants',
        )
        uploaded_refs.append({'file_id': uploaded.id, 'name': safe_name})
        extracted = _extract_upload_text(raw, safe_name)
        if extracted:
            extracted_context_parts.append(f"FILE: {safe_name}\n{extracted}")
    return uploaded_refs, extracted_context_parts


def _grok_reply_with_attachments(
    *,
    client: OpenAI,
    model: str,
    system_prompt: str,
    user_message: str,
    uploaded_refs: List[Dict[str, Any]],
) -> str:
    """
    Try xAI Responses API file inputs first, fallback to chat.completions attachment shape.
    """
    if not uploaded_refs:
        resp = client.chat.completions.create(
            model=model,
            messages=[
                {'role': 'system', 'content': system_prompt},
                {'role': 'user', 'content': user_message},
            ],
            temperature=0.3,
            max_tokens=1800,
        )
        return resp.choices[0].message.content or ''

    def _extract_responses_text(resp: Any) -> str:
        direct = getattr(resp, 'output_text', None)
        if isinstance(direct, str) and direct.strip():
            return direct.strip()

        output = getattr(resp, 'output', None)
        if not output and isinstance(resp, dict):
            output = resp.get('output')

        parts: List[str] = []
        for item in (output or []):
            content = getattr(item, 'content', None)
            if content is None and isinstance(item, dict):
                content = item.get('content')
            for c in (content or []):
                c_type = getattr(c, 'type', None)
                if c_type is None and isinstance(c, dict):
                    c_type = c.get('type')
                text_val = getattr(c, 'text', None)
                if text_val is None and isinstance(c, dict):
                    text_val = c.get('text')
                    if text_val is None and isinstance(c.get('text'), dict):
                        text_val = c.get('text', {}).get('value')
                if c_type in {'output_text', 'text', 'message_output_text'} and isinstance(text_val, str) and text_val.strip():
                    parts.append(text_val.strip())
        return '\n'.join(parts).strip()

    try:
        response_input: List[Dict[str, Any]] = [
            {
                'role': 'system',
                'content': [{'type': 'input_text', 'text': system_prompt}],
            },
            {
                'role': 'user',
                'content': [
                    {'type': 'input_text', 'text': user_message or 'Please analyze the attached files.'},
                    *[
                        {'type': 'input_file', 'file_id': ref['file_id']}
                        for ref in uploaded_refs
                    ],
                ],
            },
        ]
        response = client.responses.create(
            model=model,
            input=response_input,
        )
        output_text = _extract_responses_text(response)
        if output_text:
            return output_text
    except Exception as exc:
        print(f'Grok responses API attachment fallback: {exc}')

    try:
        chat_resp = client.chat.completions.create(
            model=model,
            messages=[
                {'role': 'system', 'content': system_prompt},
                {
                    'role': 'user',
                    'content': [
                        {'type': 'text', 'text': user_message or 'Please analyze the attached files.'},
                        *[
                            {'type': 'input_file', 'file_id': ref['file_id']}
                            for ref in uploaded_refs
                        ],
                    ],
                },
            ],
            temperature=0.3,
            max_tokens=1800,
        )
        chat_text = chat_resp.choices[0].message.content or ''
        if isinstance(chat_text, str) and chat_text.strip():
            return chat_text.strip()
    except Exception as exc:
        print(f'Grok chat multimodal file-content fallback: {exc}')

    chat_resp = client.chat.completions.create(
        model=model,
        messages=[
            {'role': 'system', 'content': system_prompt},
            {
                'role': 'user',
                'content': user_message or 'Please analyze the attached files.',
                'attachments': [
                    {'type': 'input_file', 'file_id': ref['file_id']}
                    for ref in uploaded_refs
                ],
            },
        ],
        temperature=0.3,
        max_tokens=1800,
    )
    chat_text = chat_resp.choices[0].message.content or ''
    if isinstance(chat_text, str) and chat_text.strip():
        return chat_text.strip()
    return 'I received your files, but Grok returned no textual output. Please retry with a more specific prompt (e.g., "summarize key requirements and risk items").'


def _is_generic_attachment_reply(reply: str) -> bool:
    text = (reply or '').strip().lower()
    if not text:
        return True
    generic_markers = [
        'construction management assistant',
        'how can i assist you today',
        'how can i help you today',
        'i can help with',
        'please provide more details',
        'cannot directly access or analyze attached files',
        "don't have the capability to directly access",
        'please provide the text content',
        'copy-pasting relevant text excerpts',
    ]
    return any(marker in text for marker in generic_markers)


def _flatten_image_url_format(messages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Flatten the nested OpenAI image_url format to a simpler form used by some llama.cpp builds.

    Standard: {"type": "image_url", "image_url": {"url": "..."}}
    Flat:     {"type": "image_url", "image_url": "..."}
    """
    result = []
    for msg in messages:
        content = msg.get('content')
        if not isinstance(content, list):
            result.append(msg)
            continue
        new_content = []
        for part in content:
            if (
                isinstance(part, dict)
                and part.get('type') == 'image_url'
                and isinstance(part.get('image_url'), dict)
            ):
                new_content.append({
                    'type': 'image_url',
                    'image_url': part['image_url'].get('url', ''),
                })
            else:
                new_content.append(part)
        result.append({**msg, 'content': new_content})
    return result


def _call_local_with_fallback(
    client,
    *,
    model: str,
    messages: List[Dict[str, Any]],
    temperature: float,
    max_tokens: int,
    stream: bool = False,
):
    """
    Call the local llama.cpp model with the standard OpenAI image format.
    On a schema/validation error (HTTP 400) retry with the flat image_url format.
    Logs which payload format succeeded so we can monitor compatibility.
    """
    try:
        result = client.chat.completions.create(
            model=model,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            stream=stream,
        )
        print('[local-llm] payload format: standard OpenAI (nested image_url)')
        return result
    except OpenAIConnectionError:
        # Don't retry on connection errors – let the caller handle these
        raise
    except Exception as exc:
        err_str = str(exc).lower()
        # Only attempt fallback for image-schema / validation / bad-request errors
        if not any(k in err_str for k in ('image', 'invalid', 'schema', 'validation', 'unsupported', 'bad request', '400')):
            raise
        print(f'[local-llm] standard format failed ({exc!r}), retrying with flat image_url…')
        flat_messages = _flatten_image_url_format(messages)
        result = client.chat.completions.create(
            model=model,
            messages=flat_messages,
            temperature=temperature,
            max_tokens=max_tokens,
            stream=stream,
        )
        print('[local-llm] payload format: flat image_url (fallback succeeded)')
        return result


def _normalize_chat_provider(value: Any) -> str:
    raw = (str(value or 'xai')).strip().lower()
    if raw in {'xai', 'grok'}:
        return 'xai'
    if raw in {'local', 'llama', 'llama.cpp', 'llamacpp'}:
        return 'local'
    return ''


def _normalize_chat_mode(value: Any) -> str:
    raw = (str(value or 'general')).strip().lower()
    if raw in {'general', 'construction_review', 'code_assistant'}:
        return raw
    return ''


def _normalize_chat_images(images: Any) -> List[Dict[str, Any]]:
    if not isinstance(images, list):
        return []

    normalized: List[Dict[str, Any]] = []
    for img in images[:6]:
        if isinstance(img, str) and img.strip():
            normalized.append({'data_url': img.strip(), 'name': 'uploaded-image'})
            continue
        if not isinstance(img, dict):
            continue
        data_url = (img.get('data_url') or img.get('url') or '').strip()
        if not data_url:
            continue
        normalized.append(
            {
                'data_url': data_url,
                'name': (img.get('name') or 'uploaded-image').strip(),
                'mime_type': (img.get('mime_type') or img.get('type') or '').strip(),
            }
        )
    return normalized


def _log_chat_provider_usage(
    *,
    user_email: str,
    user_id: int,
    project_id: Optional[int],
    provider: str,
    mode: str,
    image_count: int,
    streamed: bool,
) -> None:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO activity_log (project_id, action_type, details, items_created, triggered_by)
                VALUES (%s, %s, %s, %s, %s)
                ''',
                (
                    project_id,
                    'ai_chat_provider_usage',
                    json.dumps(
                        {
                            'user_id': user_id,
                            'provider': provider,
                            'mode': mode,
                            'image_count': image_count,
                            'streamed': streamed,
                            'logged_at': datetime.utcnow().isoformat(),
                        }
                    ),
                    0,
                    user_email,
                ),
            )
        conn.commit()
    except Exception as exc:
        conn.rollback()
        print(f'AI chat provider usage log failure: {exc}')
    finally:
        conn.close()


def _stream_chat_response(
    *,
    stream,
    on_done,
):
    def _generate():
        accumulated = ''
        try:
            for chunk in stream:
                if not getattr(chunk, 'choices', None):
                    continue
                choice = chunk.choices[0]
                delta_obj = getattr(choice, 'delta', None)
                if not delta_obj:
                    continue

                content = getattr(delta_obj, 'content', None)
                delta_text = ''
                if isinstance(content, str):
                    delta_text = content
                elif isinstance(content, list):
                    parts: List[str] = []
                    for part in content:
                        if isinstance(part, dict) and part.get('type') == 'text':
                            parts.append(str(part.get('text') or ''))
                    delta_text = ''.join(parts)

                if delta_text:
                    accumulated += delta_text
                    payload = {'type': 'chunk', 'delta': delta_text}
                    yield f"data: {json.dumps(payload)}\n\n"

            on_done(accumulated)
            yield f"data: {json.dumps({'type': 'done', 'reply': accumulated})}\n\n"
        except Exception as exc:
            print(f'AI stream error: {exc}')
            yield f"data: {json.dumps({'type': 'error', 'error': str(exc)})}\n\n"

    return _generate()


def _local_system_prompt(mode: str, lang_prompt: str, current_project_snapshot: dict | None) -> str:
    if mode == 'code_assistant':
        base_prompt = CODE_AI_SYSTEM_PROMPT
    elif mode == 'construction_review':
        base_prompt = _LOCAL_CONSTRUCTION_REVIEW_SYSTEM_PROMPT
    else:
        base_prompt = _LOCAL_GENERAL_SYSTEM_PROMPT
    return f"{base_prompt}\n\n{lang_prompt}\n\n{_format_project_context(current_project_snapshot)}"


def _local_user_content(user_message: str, images: List[Dict[str, Any]]):
    if not images:
        return user_message
    content: List[Dict[str, Any]] = [{'type': 'text', 'text': user_message}]
    for asset in images:
        content.append({'type': 'image_url', 'image_url': {'url': asset['data_url']}})
    return content


@ai_bp.route('/chat', methods=['POST'])
@token_required
def grok_chat(current_user_id, current_email):
    is_multipart = (request.content_type or '').lower().startswith('multipart/form-data')
    if not request.is_json:
        try:
            # Guard against legacy/indirect request.json access paths on multipart requests.
            request._cached_json = ({}, {})
        except Exception:
            pass
    if is_multipart:
        data = request.form.to_dict()
    elif request.is_json:
        data = request.get_json(silent=True) or {}
    else:
        data = request.values.to_dict()
    uploaded_files = request.files.getlist('files') if is_multipart else []
    try:
        print(
            'ai.chat request '
            f'content_type={request.content_type!r} '
            f'is_multipart={is_multipart} '
            f'files_count={len(uploaded_files)} '
            f'form_keys={list(request.form.keys()) if is_multipart else []}'
        )
    except Exception:
        pass

    user_message = (data.get('message') or '').strip()
    if not user_message and not uploaded_files:
        return jsonify({'error': 'No message provided'}), 400
    if not user_message and uploaded_files:
        user_message = 'Please analyze the attached files.'

    mentions_attachments = bool(
        re.search(r'\battached\s+file(s)?\b|\bupload(ed)?\b', user_message, flags=re.IGNORECASE)
    )
    if mentions_attachments and not uploaded_files:
        return jsonify(
            {
                'reply': (
                    'No files were received with this request. '
                    'Please attach the PDF (paperclip or drag/drop) and resend your question.'
                ),
                'requires_files': True,
            }
        ), 200

    provider = _normalize_chat_provider(data.get('provider') or 'xai')
    if not provider:
        return jsonify({'error': 'provider must be one of: xai, local'}), 400

    mode = _normalize_chat_mode(data.get('mode') or 'general')
    if not mode:
        return jsonify({'error': 'mode must be one of: general, construction_review, code_assistant'}), 400

    stream_requested = _parse_bool(data.get('stream'))
    images = _normalize_chat_images(data.get('images'))

    current_project_id = _extract_project_id(data, user_message)
    current_project_snapshot = _get_project_snapshot(current_project_id) if current_project_id else None

    if current_project_snapshot:
        requested_sheets = _extract_candidate_sheet_numbers(user_message)
        if requested_sheets:
            comparison_reply = _project_drawings_comparison_reply(current_project_snapshot['id'], requested_sheets)
            return jsonify({'reply': comparison_reply})

    if current_project_snapshot and _is_project_drawings_question(user_message):
        drawings_preview = _get_project_drawings_preview(current_project_snapshot['id'])
        drawing_reply = _project_drawings_reply(current_project_snapshot, drawings_preview)
        if drawing_reply:
            return jsonify({'reply': drawing_reply})

    if _is_current_project_question(user_message) and current_project_snapshot:
        return jsonify({'reply': _project_context_reply(current_project_snapshot)})

    is_spanish = any(word in user_message.lower() for word in ['proyecto', 'especificación', 'alcance', 'submittal', '¿', 'qué'])
    lang_prompt = 'Responde siempre en español claro y profesional.' if is_spanish else 'Respond in clear, professional English.'

    if mode == 'code_assistant':
        _xai_system_content = f"{CODE_AI_SYSTEM_PROMPT}\n\n{lang_prompt}\n\n{_format_project_context(current_project_snapshot)}"
    else:
        _xai_system_content = f'''You are a helpful construction management assistant. {lang_prompt}
When the user asks to generate submittals from a spec, use the generate_submittals_from_document tool.
{_format_project_context(current_project_snapshot)}'''

    messages = [
        {'role': 'system', 'content': _xai_system_content},
        {'role': 'user', 'content': user_message}
    ]

    if provider == 'local':
        local_messages = [
            {
                'role': 'system',
                'content': _local_system_prompt(mode, lang_prompt, current_project_snapshot),
            },
            {'role': 'user', 'content': _local_user_content(user_message, images)},
        ]

        try:
            temperature = 0.15 if mode in ('construction_review', 'code_assistant') else 0.35
            local_client = OpenAI(api_key=_LOCAL_LLM_API_KEY, base_url=_LOCAL_LLM_BASE_URL, timeout=_LOCAL_LLM_TIMEOUT)

            if stream_requested:
                stream = _call_local_with_fallback(
                    local_client,
                    model=_LOCAL_LLM_MODEL,
                    messages=local_messages,
                    temperature=temperature,
                    max_tokens=2200,
                    stream=True,
                )

                def _on_done(_: str):
                    _log_chat_provider_usage(
                        user_email=current_email,
                        user_id=current_user_id,
                        project_id=current_project_id,
                        provider='local',
                        mode=mode,
                        image_count=len(images),
                        streamed=True,
                    )

                return Response(
                    stream_with_context(_stream_chat_response(stream=stream, on_done=_on_done)),
                    mimetype='text/event-stream',
                    headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
                )

            response = _call_local_with_fallback(
                local_client,
                model=_LOCAL_LLM_MODEL,
                messages=local_messages,
                temperature=temperature,
                max_tokens=2200,
            )
            reply = response.choices[0].message.content or ''
            _log_chat_provider_usage(
                user_email=current_email,
                user_id=current_user_id,
                project_id=current_project_id,
                provider='local',
                mode=mode,
                image_count=len(images),
                streamed=False,
            )
            return jsonify({'reply': reply, 'provider': 'local', 'mode': mode, 'configured': True})
        except OpenAIConnectionError:
            return jsonify(
                {
                    'reply': _LOCAL_UNREACHABLE_MSG,
                    'error': 'connection_refused',
                    'provider': 'local',
                    'configured': True,
                }
            ), 200
        except Exception as e:
            print('Local Llama error:', str(e))
            return jsonify(
                {
                    'reply': 'Local Llama is currently unavailable. Please verify llama.cpp server on 127.0.0.1:8000.',
                    'error': str(e)[:300],
                    'provider': 'local',
                    'configured': True,
                }
            ), 200

    if not _GROK_API_KEY:
        _log_chat_provider_usage(
            user_email=current_email,
            user_id=current_user_id,
            project_id=current_project_id,
            provider='xai',
            mode=mode,
            image_count=0,
            streamed=stream_requested,
        )
        return jsonify(
            {
                'reply': _local_fallback_reply(data, user_message),
                'configured': False,
                'mode': 'local-fallback',
            }
        )

    try:
        if uploaded_files:
            if provider != 'xai':
                return jsonify({'error': 'File attachments are supported with Grok (xAI) provider only'}), 400

            xai = _xai_client()
            refs, extracted_context_parts = _upload_grok_attachments(xai, uploaded_files)

            file_names = [
                (getattr(file_obj, 'filename', '') or '').strip()
                for file_obj in uploaded_files
                if (getattr(file_obj, 'filename', '') or '').strip()
            ]
            attachment_user_message = (
                f"User question: {user_message or 'Please analyze the attached files.'}\n"
                f"Attached file(s): {', '.join(file_names) if file_names else 'Unknown file'}\n"
                "You MUST analyze the attached file content directly. Do not describe your capabilities. "
                "Return concrete findings from the file(s), and if readable include key sections/page references."
            )

            ai_reply = ''
            if extracted_context_parts:
                context_text = '\n\n'.join(extracted_context_parts)[:20000]
                fallback_resp = _chat_create(
                    model=_GROK_MODEL,
                    messages=[
                        {'role': 'system', 'content': messages[0]['content']},
                        {
                            'role': 'user',
                            'content': (
                                f"User request: {user_message or 'Summarize the attached files.'}\n"
                                f"Attached file(s): {', '.join(file_names) if file_names else 'Unknown file'}\n\n"
                                "Analyze this extracted document text directly. Do not claim you cannot access files. "
                                "Provide grounded findings, risks, and any code/compliance notes when present:\n\n"
                                f"{context_text}"
                            ),
                        },
                    ],
                    temperature=0.2,
                    max_tokens=1800,
                )
                ai_reply = fallback_resp.choices[0].message.content or ''

            if _is_generic_attachment_reply(ai_reply) or not (ai_reply or '').strip():
                ai_reply = _grok_reply_with_attachments(
                    client=xai,
                    model=_GROK_MODEL,
                    system_prompt=messages[0]['content'],
                    user_message=attachment_user_message,
                    uploaded_refs=refs,
                )

            if _is_generic_attachment_reply(ai_reply):
                ai_reply = ''

            if not (ai_reply or '').strip():
                ai_reply = (
                    'I received your file(s), but I could not produce a grounded document analysis from the attachment content. '
                    'This usually means the PDF is image-only/scanned or unreadable to text extraction. '
                    'Please upload a text-readable PDF or ask a specific question (for example: "List code-related notes on Sheet A1-1.2").'
                )

            _log_chat_provider_usage(
                user_email=current_email,
                user_id=current_user_id,
                project_id=current_project_id,
                provider='xai',
                mode=mode,
                image_count=len(refs),
                streamed=False,
            )
            return jsonify(
                {
                    'reply': ai_reply,
                    'provider': 'xai',
                    'mode': mode,
                    'attachments': [{'file_id': r['file_id'], 'name': r['name']} for r in refs],
                }
            )

        if stream_requested:
            stream = _chat_create(
                model=_GROK_MODEL,
                messages=messages,
                temperature=0.7,
                max_tokens=1500,
                stream=True,
            )

            def _on_done(_: str):
                _log_chat_provider_usage(
                    user_email=current_email,
                    user_id=current_user_id,
                    project_id=current_project_id,
                    provider='xai',
                    mode=mode,
                    image_count=0,
                    streamed=True,
                )

            return Response(
                stream_with_context(_stream_chat_response(stream=stream, on_done=_on_done)),
                mimetype='text/event-stream',
                headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
            )

        response = _chat_create(
            model=_GROK_MODEL,
            messages=messages,
            tools=TOOLS,
            tool_choice='auto',
            temperature=0.7,
            max_tokens=1500
        )

        message = response.choices[0].message

        if message.tool_calls:
            tool_call = message.tool_calls[0]
            function_name = tool_call.function.name
            arguments = json.loads(tool_call.function.arguments)

            if function_name == 'get_project_documents':
                project_id = arguments.get('project_id') or current_project_id
                conn = get_db_connection()
                try:
                    with conn.cursor() as cur:
                        cur.execute('SELECT id, original_filename, category FROM documents WHERE project_id = %s AND is_deleted = FALSE', (project_id,))
                        docs = cur.fetchall()
                    result = {
                        'project_id': project_id,
                        'documents': [{'id': str(d[0]), 'filename': d[1], 'category': d[2] or 'unknown'} for d in docs]
                    }
                finally:
                    conn.close()

            elif function_name == 'get_document_text':
                document_id = arguments.get('document_id')
                conn = get_db_connection()
                try:
                    with conn.cursor() as cur:
                        cur.execute('SELECT file_path FROM documents WHERE id = %s', (document_id,))
                        row = cur.fetchone()
                        text = extract_text_from_pdf(row[0]) if row and row[0] else '[Document not found]'
                    result = {'text': text[:10000]}
                finally:
                    conn.close()

            elif function_name == 'generate_submittals_from_document':
                project_id = arguments.get('project_id') or current_project_id
                document_id = arguments.get('document_id')
                created_count = generate_submittals_from_document(project_id, str(document_id))
                result = {'status': 'success', 'submittals_created': created_count}

            else:
                result = {'error': 'Unknown tool'}

            messages.append(message)
            messages.append({'role': 'tool', 'tool_call_id': tool_call.id, 'content': json.dumps(result)})

            final_response = _chat_create(
                model=_GROK_MODEL,
                messages=messages
            )
            ai_reply = final_response.choices[0].message.content
        else:
            ai_reply = message.content

        _log_chat_provider_usage(
            user_email=current_email,
            user_id=current_user_id,
            project_id=current_project_id,
            provider='xai',
            mode=mode,
            image_count=0,
            streamed=False,
        )

        return jsonify({'reply': ai_reply, 'provider': 'xai', 'mode': mode})

    except RuntimeError as e:
        print('Grok configuration error:', str(e))
        return jsonify(
            {
                'reply': _local_fallback_reply(data, user_message),
                'configured': False,
                'mode': 'local-fallback',
            }
        )

    except Exception as e:
        print('Grok error:', str(e))
        return jsonify(
            {
                'reply': 'Grok is currently unavailable. Please try again shortly.',
                'error': 'Failed to get response from Grok',
                'configured': bool(_GROK_API_KEY),
            }
        ), 200


# ---------------------------------------------------------------------------
# Drawing Review endpoint  (always routes to local Llama 4 Scout)
# ---------------------------------------------------------------------------

@ai_bp.route('/review-drawing', methods=['POST'])
@token_required
def review_drawing(current_user_id, current_email):
    """
    Dedicated endpoint for "Review This Drawing" quick action.

    Accepts:
        image_data_url  – base-64 PNG data URL captured from the viewer canvas (required)
        drawing_id      – integer drawing record id (optional, for audit log)
        drawing_label   – human-readable label, e.g. "A1.1 – Floor Plan" (optional)
        user_message    – custom question; a default code-review prompt is used if omitted
        stream          – boolean; if true returns SSE text/event-stream (default false)

    Always uses provider=local and mode=construction_review.
    Reuses all shared helpers from the dual-provider /chat route.
    """
    data = request.json or {}

    image_data_url = (data.get('image_data_url') or '').strip()
    if not image_data_url:
        return jsonify({'error': 'image_data_url is required'}), 400

    drawing_id: Optional[int] = None
    raw_drawing_id = data.get('drawing_id')
    if raw_drawing_id is not None:
        try:
            drawing_id = int(raw_drawing_id)
        except (TypeError, ValueError):
            pass

    drawing_label = (data.get('drawing_label') or 'this drawing').strip()
    stream_requested = bool(data.get('stream'))

    default_message = (
        f'Please review {drawing_label} for compliance with the 2025/2026 California Building Code (CBC), '
        'ADA Accessibility Standards, Title 24 Energy Code, egress requirements, fire separations, '
        'structural integrity, and common coordination conflicts. '
        'Categorize findings by severity (Critical, Major, Minor, Observation), include exact code '
        'citations, sheet references, and practical suggested fixes.'
    )
    user_message = (data.get('user_message') or '').strip() or default_message

    # Build multimodal message list for the local model
    local_messages = [
        {
            'role': 'system',
            'content': _LOCAL_CONSTRUCTION_REVIEW_SYSTEM_PROMPT,
        },
        {
            'role': 'user',
            'content': _local_user_content(user_message, [{'data_url': image_data_url, 'name': drawing_label}]),
        },
    ]

    # Audit log
    _log_chat_provider_usage(
        user_email=current_email,
        user_id=current_user_id,
        project_id=None,
        provider='local',
        mode='construction_review',
        image_count=1,
        streamed=stream_requested,
    )

    try:
        local_client = OpenAI(api_key=_LOCAL_LLM_API_KEY, base_url=_LOCAL_LLM_BASE_URL, timeout=_LOCAL_LLM_TIMEOUT)

        if stream_requested:
            stream = _call_local_with_fallback(
                local_client,
                model=_LOCAL_LLM_MODEL,
                messages=local_messages,
                temperature=0.15,
                max_tokens=2200,
                stream=True,
            )
            return Response(
                stream_with_context(_stream_chat_response(stream=stream, on_done=lambda _: None)),
                mimetype='text/event-stream',
                headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
            )

        response = _call_local_with_fallback(
            local_client,
            model=_LOCAL_LLM_MODEL,
            messages=local_messages,
            temperature=0.15,
            max_tokens=2200,
        )
        reply = response.choices[0].message.content or ''
        return jsonify({'reply': reply, 'provider': 'local', 'mode': 'construction_review', 'drawing_id': drawing_id})
    except OpenAIConnectionError:
        return jsonify(
            {
                'reply': _LOCAL_UNREACHABLE_MSG,
                'error': 'connection_refused',
                'provider': 'local',
                'configured': True,
            }
        ), 200
    except Exception as e:
        print('review_drawing local error:', str(e))
        return jsonify(
            {
                'reply': 'Local Llama is currently unavailable. Verify the llama.cpp server is running on 127.0.0.1:8000.',
                'error': str(e)[:300],
                'provider': 'local',
                'configured': True,
            }
        ), 200


def generate_submittals_from_document(project_id: int, document_id: str):
    """Core function: Read spec -> Ask Grok -> Create submittals in DB"""
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute('SELECT file_path, original_filename FROM documents WHERE id = %s', (document_id,))
            row = cur.fetchone()
            if not row or not row[0]:
                return 0
            spec_text = extract_text_from_pdf(row[0])
            document_name = row[1] or f'document {document_id}'
    finally:
        conn.close()

    prompt = f'''
You are a construction submittal expert.
From the following specification text, extract required submittals for project {project_id}.

Document: {document_name}
Text excerpt:
{spec_text[:70000]}

Return ONLY valid JSON:
{{
  "submittals": [
    {{
      "submittal_number": "string",
      "title": "string",
      "spec_section": "string",
      "description": "string",
      "submittal_type": "shop_drawing | product_data | sample | test_report | certificate | manual | other"
    }}
  ]
}}
'''

    response = _chat_create(
        model=_GROK_MODEL,
        messages=[{'role': 'user', 'content': prompt}],
        temperature=0.0,
        max_tokens=2000,
    )

    try:
        ai_data = json.loads(response.choices[0].message.content)
        conn = get_db_connection()
        try:
            with conn.cursor() as cur:
                for sub in ai_data.get('submittals', []):
                    description = sub.get('description') or sub.get('title') or 'Auto-generated submittal'
                    spec_section = sub.get('spec_section')
                    submittal_type = _map_submittal_type(sub.get('submittal_type'))
                    cur.execute(
                        '''
                        INSERT INTO submittals
                        (project_id, submittal_number, spec_section, description, submittal_type, status, revision, cost_code)
                        VALUES (%s, %s, %s, %s, %s, 'draft', '0', %s)
                        ''',
                        (
                            project_id,
                            sub.get('submittal_number'),
                            spec_section,
                            description,
                            submittal_type,
                            spec_section,
                        ),
                    )
            conn.commit()
            created_count = len(ai_data.get('submittals', []))
            if created_count > 0:
                log_llm_action(
                    project_id,
                    'generate_submittals',
                    created_count,
                    f'Generated submittals from {document_name} (document ID {document_id})',
                )
            print(f'Created {created_count} submittals from document {document_id}')
            return created_count
        finally:
            conn.close()
    except Exception as e:
        print(f'Failed to parse Grok response: {e}')
        return 0


# ---------------------------------------------------------------------------
# Local AI status check  (no auth – called from the UI before user actions)
# ---------------------------------------------------------------------------

@ai_bp.route('/status', methods=['GET'])
def ai_status():
    """
    Lightweight health check for the local llama.cpp server.
    Returns JSON: { local_ai: { status: 'running'|'unreachable'|'error', message, model } }
    No authentication required – used by the frontend to show/disable the AI review button.
    """
    model_name = _LOCAL_LLM_MODEL
    try:
        client = OpenAI(api_key=_LOCAL_LLM_API_KEY, base_url=_LOCAL_LLM_BASE_URL, timeout=5.0)
        client.models.list()
        return jsonify({
            'local_ai': {
                'status': 'running',
                'message': 'Local AI server is online.',
                'model': model_name,
            }
        })
    except OpenAIConnectionError:
        return jsonify({
            'local_ai': {
                'status': 'unreachable',
                'message': 'Local AI server is not reachable. Ensure llama.cpp is running on port 8000.',
                'model': model_name,
            }
        })
    except Exception as exc:
        return jsonify({
            'local_ai': {
                'status': 'error',
                'message': str(exc)[:200],
                'model': model_name,
            }
        })


# ---------------------------------------------------------------------------
# Save AI review as a drawing annotation
# ---------------------------------------------------------------------------

@ai_bp.route('/save-review', methods=['POST'])
@token_required
def save_ai_review(current_user_id, current_email):
    """
    Persist an AI-generated construction review as a drawing_annotations row
    (type='ai_review') linked to the given drawing_id.
    """
    data = request.json or {}
    drawing_id_raw = data.get('drawing_id')
    review_text = (data.get('review_text') or '').strip()
    drawing_label = (data.get('drawing_label') or 'Drawing').strip()

    if not drawing_id_raw or not review_text:
        return jsonify({'error': 'drawing_id and review_text are required'}), 400

    try:
        drawing_id = int(drawing_id_raw)
    except (TypeError, ValueError):
        return jsonify({'error': 'drawing_id must be an integer'}), 400

    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO drawing_annotations (drawing_id, user_id, page, type, data, is_published)
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING id
                ''',
                (
                    drawing_id,
                    current_user_id,
                    1,
                    'ai_review',
                    json.dumps({
                        'drawing_label': drawing_label,
                        'review_text': review_text,
                        'model': _LOCAL_LLM_MODEL,
                        'saved_at': datetime.utcnow().isoformat(),
                        'saved_by': current_email,
                    }),
                    False,
                ),
            )
            annotation_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({'success': True, 'annotation_id': annotation_id}), 201
    except Exception as exc:
        conn.rollback()
        print(f'Save AI review error: {exc}')
        return jsonify({'error': f'Failed to save review: {exc}'}), 500
    finally:
        conn.close()


def run_workflow_actions(project_id: int, new_status: str):
    """Run workflow rules and return notification info."""
    notifications = []
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT action_type
                FROM workflow_rules
                WHERE trigger_status = %s AND enabled = TRUE
                ''',
                (new_status.lower(),),
            )
            actions = [row[0] for row in cur.fetchall()]

        if not actions:
            return notifications

        print(f'Running {len(actions)} workflow action(s) for project {project_id} (status: {new_status})')

        for action in actions:
            if action == 'generate_submittals':
                count = generate_submittals_from_specs(project_id)
                if count > 0:
                    notifications.append(
                        {
                            'type': 'success',
                            'message': f'{count} submittals were automatically created from specs',
                        }
                    )
            elif action == 'generate_estimates':
                count = generate_estimates_from_specs(project_id)
                if count > 0:
                    notifications.append(
                        {
                            'type': 'success',
                            'message': f'{count} estimate line items were automatically generated',
                        }
                    )

    finally:
        conn.close()

    return notifications


def generate_submittals_from_specs(project_id: int):
    """Generate submittals from all project spec documents."""
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            # Find all specification/contract documents for this project
            cur.execute(
                '''
                SELECT id, original_filename
                FROM documents
                WHERE project_id = %s
                  AND is_deleted = FALSE
                  AND (category ILIKE '%%spec%%' OR category ILIKE '%%contract%%' OR original_filename ILIKE '%%spec%%')
                ''',
                (project_id,),
            )
            spec_docs = cur.fetchall()

        if not spec_docs:
            print(f'No spec documents found for project {project_id}')
            return 0

        print(f'Found {len(spec_docs)} spec document(s) - generating submittals...')
        total_created = 0

        for doc_id, filename in spec_docs:
            try:
                print(f'   Processing document: {filename}')
                total_created += int(generate_submittals_from_document(project_id, str(doc_id)) or 0)
            except Exception as e:
                print(f'   Failed on {filename}: {e}')

        return total_created

    finally:
        conn.close()


def generate_estimates_from_specs(project_id: int):
    """Automatically generate estimate line items from spec documents when project moves to Estimating."""
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            # Find spec documents
            cur.execute(
                '''
                SELECT id, original_filename
                FROM documents
                WHERE project_id = %s
                  AND is_deleted = FALSE
                  AND (category ILIKE '%%spec%%' OR category ILIKE '%%contract%%' OR original_filename ILIKE '%%spec%%')
                ''',
                (project_id,),
            )
            spec_docs = cur.fetchall()

        if not spec_docs:
            print(f'No spec documents found for project {project_id}')
            return 0

        print(f'Generating estimates from {len(spec_docs)} spec document(s) for project {project_id}')

        total_created = 0
        for doc_id, filename in spec_docs:
            try:
                # Extract text
                doc_conn = get_db_connection()
                try:
                    with doc_conn.cursor() as cur:
                        cur.execute('SELECT file_path FROM documents WHERE id = %s', (doc_id,))
                        row = cur.fetchone()
                        if not row or not row[0]:
                            continue
                        spec_text = extract_text_from_pdf(row[0])
                finally:
                    doc_conn.close()

                if not spec_text:
                    continue

                # Ask Grok to extract estimate line items
                prompt = f'''
You are an expert construction estimator.
From the following specification, extract all required materials, labor, and installation items as estimate line items.

SPEC TEXT:
{spec_text[:10000]}

Return ONLY valid JSON in this exact format:
{{
  "estimate_items": [
    {{
      "description": "string",
      "quantity": number,
      "unit": "EA | LF | SF | CY | etc",
      "unit_cost": number,
      "cost_code": "string",
      "estimated_install_hours": number,
      "notes": "string"
    }}
  ]
}}
'''

                response = _chat_create(
                    model=_GROK_MODEL,
                    messages=[{'role': 'user', 'content': prompt}],
                    temperature=0.0,
                    max_tokens=2000
                )

                ai_data = json.loads(response.choices[0].message.content)

                # Insert into estimates / estimate_items
                insert_conn = get_db_connection()
                try:
                    with insert_conn.cursor() as cur:
                        # Create or get estimate for this project
                        cur.execute('SELECT id FROM estimates WHERE project_id = %s LIMIT 1', (project_id,))
                        estimate_row = cur.fetchone()
                        if not estimate_row:
                            cur.execute(
                                'SELECT COALESCE(MAX(id), 0) + 1 AS next_no FROM estimates WHERE project_id = %s',
                                (project_id,),
                            )
                            next_no = int(cur.fetchone()[0])
                            estimate_number = str(next_no).zfill(3)
                            cur.execute(
                                '''
                                INSERT INTO estimates (project_id, estimate_number, estimate_date, overall_markup_percent)
                                VALUES (%s, %s, CURRENT_DATE, 15.0) RETURNING id
                                ''',
                                (project_id, estimate_number),
                            )
                            estimate_id = cur.fetchone()[0]
                        else:
                            estimate_id = estimate_row[0]

                        # Insert line items
                        for item in ai_data.get('estimate_items', []):
                            cur.execute(
                                '''
                                INSERT INTO estimate_items
                                (estimate_id, description, quantity, unit, unit_cost, cost_code, hours, notes)
                                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                                ''',
                                (
                                    estimate_id,
                                    item.get('description'),
                                    item.get('quantity', 1),
                                    item.get('unit', 'EA'),
                                    item.get('unit_cost', 0),
                                    item.get('cost_code'),
                                    item.get('estimated_install_hours', 0),
                                    item.get('notes'),
                                ),
                            )
                            total_created += 1
                    insert_conn.commit()
                finally:
                    insert_conn.close()

                created_for_document = len(ai_data.get('estimate_items', []))
                if created_for_document > 0:
                    log_llm_action(
                        project_id,
                        'generate_estimates',
                        created_for_document,
                        f'Generated estimate items from {filename} (document ID {doc_id})',
                    )

                print(f'Created estimate items from document {filename}')

            except Exception as e:
                print(f'Failed to generate estimate from {filename}: {e}')

        return total_created

    finally:
        conn.close()


def log_llm_action(project_id: int, action_type: str, items_created: int = 0, details: str = ''):
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO activity_log (project_id, action_type, items_created, details)
                VALUES (%s, %s, %s, %s)
                ''',
                (project_id, action_type, items_created, details),
            )
        conn.commit()
    except Exception as e:
        conn.rollback()
        print(f'Failed to log LLM action: {e}')
    finally:
        conn.close()


ensure_ai_templates_table()
_ensure_agent_history_table()
