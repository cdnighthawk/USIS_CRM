from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import uuid4

from flask import Blueprint, jsonify, request
from psycopg2.extras import Json

from activity.routes import log_activity_event
from core.auth.routes import token_required
from leads import routes as leads_routes
from quality import routes as quality_routes
from utils.db import get_db_connection


offline_bp = Blueprint('offline', __name__, url_prefix='/api/offline')


def _to_int(value: Any, default: Optional[int] = None) -> Optional[int]:
    try:
        if value in (None, ''):
            return default
        return int(value)
    except Exception:
        return default


def _to_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    return str(value or '').strip().lower() in {'1', 'true', 'yes', 'on'}


def _to_text(value: Any) -> Optional[str]:
    if value in (None, ''):
        return None
    text = str(value).strip()
    return text or None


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


def ensure_offline_sync_tables() -> None:
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS offline_sync_queue (
                    id UUID PRIMARY KEY,
                    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                    action_type VARCHAR(60) NOT NULL,
                    status VARCHAR(20) NOT NULL DEFAULT 'queued',
                    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    error_message TEXT,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    synced_at TIMESTAMP
                )
                '''
            )
            cur.execute('CREATE INDEX IF NOT EXISTS idx_offline_sync_queue_status ON offline_sync_queue(status)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_offline_sync_queue_user_id ON offline_sync_queue(user_id)')
        conn.commit()
    except Exception:
        if conn:
            conn.rollback()
    finally:
        if conn:
            conn.close()


def _insert_queue_row(
    cur,
    *,
    user_id: Optional[int],
    action_type: str,
    payload: Dict[str, Any],
    status: str = 'queued',
    error_message: Optional[str] = None,
) -> str:
    queue_id = uuid4()
    cur.execute(
        '''
        INSERT INTO offline_sync_queue (id, user_id, action_type, status, payload, attempts, error_message, created_at, updated_at, synced_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, %s)
        ''',
        (queue_id, user_id, action_type, status, Json(payload or {}), 0, error_message, datetime.utcnow() if status == 'synced' else None),
    )
    return str(queue_id)


def _build_image_payloads(photos: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    images: List[Dict[str, Any]] = []
    for photo in photos:
        if not isinstance(photo, dict):
            continue
        data_url = _to_text(photo.get('data_url') or photo.get('dataUrl') or photo.get('base64') or photo.get('content'))
        if not data_url:
            continue
        if not data_url.startswith('data:') and photo.get('mime_type'):
            data_url = f"data:{_to_text(photo.get('mime_type')) or 'image/jpeg'};base64,{data_url}"
        images.append({
            'data_url': data_url,
            'name': _to_text(photo.get('name') or photo.get('filename') or photo.get('original_filename')) or 'offline-photo',
            'mime_type': _to_text(photo.get('mime_type') or photo.get('content_type')) or 'image/jpeg',
        })
    return images


def _process_photo_review(cur, *, user_id: Optional[int], email: Optional[str], payload: Dict[str, Any]):
    project_id = _to_int(payload.get('project_id') or payload.get('projectId'))
    if not project_id:
        return {'status': 'failed', 'error': 'project_id is required'}

    images = _build_image_payloads(_parse_json_list(payload.get('photos') or payload.get('images')))
    if not images:
        image_data_url = _to_text(payload.get('image_data_url') or payload.get('imageDataUrl'))
        if image_data_url:
            images = [{'data_url': image_data_url, 'name': 'offline-photo', 'mime_type': 'image/jpeg'}]
    if not images:
        return {'status': 'failed', 'error': 'At least one photo is required'}

    prompt = _to_text(payload.get('prompt')) or 'Inspect the photo for safety, quality, CBC, ADA, Title 24, fire, and egress issues. Return JSON with summary, overall_severity, and findings.'
    create_items = _to_bool(payload.get('create_items', True))

    reply = quality_routes._run_local_photo_review(project_id, prompt, images)
    ai_payload = quality_routes._extract_json_payload(reply)
    ai_payload.setdefault('summary', ai_payload.get('raw') or 'Photo review complete')
    normalized_items = quality_routes._normalize_findings(ai_payload, project_id, None, 'photo')

    created_ids: List[int] = []
    if create_items:
        for item in normalized_items:
            item['photos'] = []
            item['ai_summary'] = ai_payload
            item['source_type'] = 'photo_ai'
            item['due_date'] = None
            created_ids.append(quality_routes._insert_punch_item(cur, item=item, user_id=user_id, email=email))

    return {
        'status': 'synced',
        'data': {
            'ai_review': ai_payload,
            'generated_items': normalized_items,
            'created_ids': created_ids,
        },
    }


@offline_bp.route('/sync', methods=['POST'])
@token_required
def sync_offline_queue(current_user_id, current_email):
    payload = request.get_json(silent=True) or {}
    actions = payload.get('actions') if isinstance(payload.get('actions'), list) else []
    if not actions:
        return jsonify({'success': True, 'data': {'results': [], 'processed': 0, 'synced': 0, 'failed': 0}}), 200

    conn = None
    results: List[Dict[str, Any]] = []
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            for raw_action in actions:
                if not isinstance(raw_action, dict):
                    results.append({'id': None, 'status': 'failed', 'error': 'Invalid action payload'})
                    continue

                action_id = _to_text(raw_action.get('id')) or str(uuid4())
                action_type = _to_text(raw_action.get('type') or raw_action.get('action_type')) or 'unknown'
                action_payload = raw_action.get('payload') if isinstance(raw_action.get('payload'), dict) else raw_action.get('payload') or {}

                try:
                    queue_row_id = _insert_queue_row(cur, user_id=current_user_id, action_type=action_type, payload=action_payload, status='syncing')

                    if action_type == 'photo_review':
                        outcome = _process_photo_review(cur, user_id=current_user_id, email=current_email, payload=action_payload)
                    elif action_type == 'ai_review_request':
                        lead_id = _to_int(action_payload.get('lead_id') or action_payload.get('leadId'))
                        if lead_id:
                            outcome = leads_routes.run_bid_feasibility_review_sync(
                                lead_id,
                                current_user_id=current_user_id,
                                current_email=current_email,
                            )
                            if outcome.get('success'):
                                outcome = {'status': 'synced', 'data': outcome.get('data', {})}
                        else:
                            outcome = {'status': 'failed', 'error': 'lead_id is required'}
                    elif action_type == 'punch_item':
                        project_id = _to_int(action_payload.get('project_id') or action_payload.get('projectId'))
                        description = _to_text(action_payload.get('description'))
                        if not project_id or not description:
                            outcome = {'status': 'failed', 'error': 'project_id and description are required'}
                        else:
                            item = {
                                'project_id': project_id,
                                'lead_bid_id': _to_int(action_payload.get('lead_bid_id') or action_payload.get('leadBidId')),
                                'change_order_id': _to_int(action_payload.get('change_order_id') or action_payload.get('changeOrderId')),
                                'ai_review_id': _to_int(action_payload.get('ai_review_id') or action_payload.get('aiReviewId')),
                                'source_type': _to_text(action_payload.get('source_type') or action_payload.get('sourceType')) or 'offline',
                                'title': _to_text(action_payload.get('title')),
                                'status': _to_text(action_payload.get('status')) or 'OPEN',
                                'severity': (_to_text(action_payload.get('severity')) or 'minor').lower(),
                                'trade_type': _to_text(action_payload.get('trade_type') or action_payload.get('tradeType')),
                                'trade_name': _to_text(action_payload.get('trade_name') or action_payload.get('tradeName')),
                                'location': _to_text(action_payload.get('location')),
                                'sheet_number': _to_text(action_payload.get('sheet_number') or action_payload.get('sheetNumber')),
                                'description': description,
                                'assigned_company_id': _to_int(action_payload.get('assigned_company_id') or action_payload.get('assignedCompanyId')),
                                'assigned_contact_id': _to_int(action_payload.get('assigned_contact_id') or action_payload.get('assignedContactId')),
                                'due_date': action_payload.get('due_date') or action_payload.get('dueDate'),
                                'photos': action_payload.get('photos') if isinstance(action_payload.get('photos'), list) else [],
                                'ai_summary': action_payload.get('ai_summary') if isinstance(action_payload.get('ai_summary'), dict) else {},
                                'created_from_ai': _to_bool(action_payload.get('created_from_ai') or action_payload.get('createdFromAi')),
                                'vendor_visible': _to_bool(action_payload.get('vendor_visible', True)),
                                'resolution_notes': action_payload.get('resolution_notes') or action_payload.get('resolutionNotes'),
                            }
                            punch_item_id = quality_routes._insert_punch_item(cur, item=item, user_id=current_user_id, email=current_email)
                            outcome = {'status': 'synced', 'data': {'punch_item_id': punch_item_id}}
                    elif action_type == 'timesheet_entry':
                        outcome = {'status': 'synced', 'data': {'stored': True, 'queue_row_id': queue_row_id}}
                    elif action_type == 'quote_draft':
                        outcome = {'status': 'synced', 'data': {'stored': True, 'queue_row_id': queue_row_id}}
                    else:
                        outcome = {'status': 'failed', 'error': f'Unsupported action type: {action_type}'}

                    if outcome.get('status') == 'synced':
                        cur.execute(
                            '''
                            UPDATE offline_sync_queue
                            SET status = 'synced', error_message = NULL, synced_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                            WHERE id = %s
                            ''',
                            (queue_row_id,),
                        )
                        results.append({'id': action_id, 'status': 'synced', 'data': outcome.get('data')})
                    else:
                        cur.execute(
                            '''
                            UPDATE offline_sync_queue
                            SET status = 'failed', error_message = %s, updated_at = CURRENT_TIMESTAMP
                            WHERE id = %s
                            ''',
                            (outcome.get('error') or 'Sync failed', queue_row_id),
                        )
                        results.append({'id': action_id, 'status': 'failed', 'error': outcome.get('error') or 'Sync failed'})

                except Exception as exc:
                    queue_row_id = locals().get('queue_row_id')
                    if queue_row_id:
                        cur.execute(
                            '''
                            UPDATE offline_sync_queue
                            SET status = 'failed', error_message = %s, updated_at = CURRENT_TIMESTAMP
                            WHERE id = %s
                            ''',
                            (str(exc), queue_row_id),
                        )
                    results.append({'id': action_id, 'status': 'failed', 'error': str(exc)})

            conn.commit()

        synced = sum(1 for item in results if item.get('status') == 'synced')
        failed = sum(1 for item in results if item.get('status') == 'failed')
        log_activity_event(
            'offline_sync_batch',
            user_id=current_user_id,
            entity_type='offline_sync',
            entity_id=None,
            description='Offline sync batch processed',
            metadata={'processed': len(results), 'synced': synced, 'failed': failed},
            triggered_by=current_email or 'system',
        )
        return jsonify({'success': True, 'data': {'results': results, 'processed': len(results), 'synced': synced, 'failed': failed}}), 200
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Offline sync failed', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()
