from __future__ import annotations

import os
import logging
from typing import Any, Dict
from urllib.parse import urlencode

from flask import Blueprint, jsonify, redirect, request

from activity.routes import log_activity_event
from app.services.autodesk_service import AutodeskService
from core.auth.routes import token_required

webhooks_bp = Blueprint('webhooks', __name__, url_prefix='/api/webhooks')
logger = logging.getLogger(__name__)


def _extract_event_payload(payload: Dict[str, Any]) -> Dict[str, Any]:
    data = payload.get('payload') or payload.get('data') or payload
    if isinstance(data, list):
        return data[0] if data else {}
    return data if isinstance(data, dict) else {}


def _extract_submission_state(data: Dict[str, Any]) -> str:
    return str(
        data.get('submissionState')
        or (data.get('opportunity') or {}).get('submissionState')
        or ((data.get('status') or {}).get('submissionState') if isinstance(data.get('status'), dict) else '')
        or ''
    ).strip().upper()


def _extract_opportunity_id(data: Dict[str, Any]) -> str:
    return str(
        data.get('opportunityId')
        or data.get('opportunity_id')
        or (data.get('opportunity') or {}).get('id')
        or data.get('id')
        or ''
    ).strip()


@webhooks_bp.route('/autodesk/bc-status', methods=['POST'])
def autodesk_bc_status_webhook():
    """Official Autodesk BC webhook entrypoint for WILL_SUBMIT transitions.

    Reuses the same background-task pattern already used for async RFP email sending,
    while keeping existing manual document upload flows fully intact.
    """
    raw_body = request.get_data() or b''
    if not AutodeskService.validate_webhook_signature(raw_body, request.headers):
        return jsonify({'success': False, 'message': 'Invalid Autodesk webhook signature'}), 401

    payload = request.get_json(silent=True) or {}
    event_type = str(payload.get('event') or payload.get('eventType') or payload.get('type') or '').strip()
    data = _extract_event_payload(payload)
    submission_state = _extract_submission_state(data)
    opportunity_id = _extract_opportunity_id(data)

    if event_type != 'opportunity.status.updated':
        return jsonify({'success': True, 'message': 'Ignored Autodesk event', 'event_type': event_type}), 202

    if submission_state != 'WILL_SUBMIT':
        return jsonify({'success': True, 'message': 'Ignored Autodesk submission state', 'submission_state': submission_state}), 202

    bid = AutodeskService.find_bid_by_opportunity(opportunity_id)
    if not bid:
        return jsonify({'success': True, 'message': 'No linked bid found for Autodesk opportunity', 'opportunity_id': opportunity_id}), 202

    from app.tasks import auto_estimate_bid

    try:
        auto_estimate_bid.delay(int(bid['bid_id']))
    except Exception:
        logger.exception('Celery queue unavailable for Autodesk auto-estimate; running inline for bid_id=%s', bid['bid_id'])
        auto_estimate_bid(int(bid['bid_id']))
    log_activity_event(
        'autodesk_will_submit_received',
        entity_type=bid.get('entity_type') or 'lead',
        entity_id=int(bid['bid_id']),
        description='Autodesk WILL_SUBMIT webhook received; auto-estimate queued',
        metadata={
            'event_type': event_type,
            'submission_state': submission_state,
            'autodesk_opportunity_id': opportunity_id,
        },
        triggered_by='autodesk-webhook',
    )

    return jsonify(
        {
            'success': True,
            'message': 'Autodesk WILL_SUBMIT webhook accepted',
            'bid_id': int(bid['bid_id']),
            'entity_type': bid.get('entity_type'),
        }
    ), 202


@webhooks_bp.route('/autodesk/settings', methods=['GET'])
@token_required
def get_autodesk_settings(current_user_id, current_email):
    return jsonify({'success': True, 'data': AutodeskService.get_settings(current_user_id)}), 200


@webhooks_bp.route('/autodesk/settings', methods=['POST'])
@token_required
def save_autodesk_settings(current_user_id, current_email):
    payload = request.get_json(silent=True) or {}
    client_id = str(payload.get('client_id') or '').strip()
    client_secret = str(payload.get('client_secret') or '').strip()
    scopes = str(payload.get('scopes') or AutodeskService.DEFAULT_SCOPES).strip()

    if not client_id:
        return jsonify({'success': False, 'message': 'client_id is required'}), 400

    existing = AutodeskService.get_settings(current_user_id)
    if not client_secret and not existing.get('client_secret_configured'):
        return jsonify({'success': False, 'message': 'client_secret is required'}), 400

    saved = AutodeskService.save_settings(
        current_user_id,
        client_id=client_id,
        client_secret=client_secret,
        scopes=scopes,
    )
    return jsonify({'success': True, 'data': saved, 'message': 'Autodesk settings saved'}), 200


@webhooks_bp.route('/autodesk/oauth/start', methods=['POST'])
@token_required
def start_autodesk_oauth(current_user_id, current_email):
    payload = request.get_json(silent=True) or {}
    redirect_uri = payload.get('redirect_uri')
    try:
        auth_url = AutodeskService.build_authorization_url(current_user_id, redirect_uri=redirect_uri)
    except ValueError as exc:
        return jsonify({'success': False, 'message': str(exc)}), 400
    except Exception:
        logger.exception('Unexpected error building Autodesk authorization URL for user_id=%s', current_user_id)
        return jsonify({'success': False, 'message': 'Internal error building Autodesk authorization URL'}), 500
    return jsonify({'success': True, 'data': {'auth_url': auth_url}}), 200


@webhooks_bp.route('/autodesk/oauth/callback', methods=['GET'])
def autodesk_oauth_callback():
    state = str(request.args.get('state') or '')
    code = str(request.args.get('code') or '')
    error = str(request.args.get('error') or '').strip()

    frontend_url = os.getenv('AUTODESK_SETTINGS_RETURN_URL', 'http://localhost:3000/admin/bc-settings')
    if error:
        query = urlencode({'autodesk': 'error', 'message': error})
        return redirect(f'{frontend_url}?{query}')

    if not state or not code:
        query = urlencode({'autodesk': 'error', 'message': 'Missing OAuth state or code'})
        return redirect(f'{frontend_url}?{query}')

    try:
        state_payload = AutodeskService.verify_state(state)
        user_id = int(state_payload['user_id'])
        AutodeskService.exchange_code(user_id, code, redirect_uri=state_payload.get('redirect_uri'))
        query = urlencode({'autodesk': 'connected'})
        return redirect(f'{frontend_url}?{query}')
    except Exception as exc:
        query = urlencode({'autodesk': 'error', 'message': str(exc)})
        return redirect(f'{frontend_url}?{query}')


@webhooks_bp.route('/autodesk/bids/<int:bid_id>', methods=['PUT'])
@token_required
def update_autodesk_bid_link(current_user_id, current_email, bid_id: int):
    payload = request.get_json(silent=True) or {}
    updated = AutodeskService.update_bid_link(
        bid_id,
        autodesk_opportunity_id=payload.get('autodesk_opportunity_id'),
        autodesk_project_id=payload.get('autodesk_project_id'),
        context=payload.get('context'),
        user_id=current_user_id,
    )
    return jsonify({'success': True, 'data': updated, 'message': 'Autodesk bid linkage saved'}), 200


@webhooks_bp.route('/autodesk/auto-download/start', methods=['POST'])
@token_required
def start_autodesk_auto_download(current_user_id, current_email):
    """Start bulk Autodesk file ingestion into the CRM Document Hub."""
    payload = request.get_json(silent=True) or {}
    run_async = bool(payload.get('async', True))
    limit = int(payload.get('limit', 25) or 25)
    include_leads = bool(payload.get('include_leads', True))
    backfill_links = bool(payload.get('backfill_links', True))

    if run_async:
        from app.tasks import bulk_auto_download_documents

        try:
            task = bulk_auto_download_documents.delay(limit, include_leads, backfill_links)
            return jsonify(
                {
                    'success': True,
                    'message': 'Autodesk bulk auto-download queued',
                    'task_id': str(getattr(task, 'id', '') or ''),
                    'mode': 'async',
                    'params': {
                        'limit': limit,
                        'include_leads': include_leads,
                        'backfill_links': backfill_links,
                    },
                }
            ), 202
        except Exception:
            logger.exception('Celery unavailable for Autodesk bulk auto-download; running inline')

    result = AutodeskService.bulk_auto_download_documents(
        limit=limit,
        include_leads=include_leads,
        backfill_links=backfill_links,
    )
    return jsonify(
        {
            'success': True,
            'message': 'Autodesk bulk auto-download completed',
            'mode': 'inline',
            'data': result,
        }
    ), 200
