from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional
from urllib.parse import urlencode

import requests
from cryptography.fernet import Fernet, InvalidToken
from psycopg2.extras import RealDictCursor

from activity.routes import log_activity_event
from documents.routes import save_project_document_bytes
from utils.db import get_db_connection

logger = logging.getLogger(__name__)


class AutodeskService:
    """Thin Autodesk/BuildingConnected integration service.

    Notes:
    - Reuses existing Document storage/versioning logic via `save_project_document_bytes()`.
    - Leaves the existing manual drag-and-drop / Upload Files flow untouched.
    - Mirrors the lightweight raw-SQL style already used throughout this Flask backend.
    """

    AUTH_BASE_URL = os.getenv('AUTODESK_AUTH_BASE_URL', 'https://developer.api.autodesk.com/authentication/v2')
    API_BASE_URL = os.getenv('AUTODESK_API_BASE_URL', 'https://developer.api.autodesk.com')
    DEFAULT_SCOPES = os.getenv('AUTODESK_SCOPES', 'data:read data:write offline_access').strip()
    MONITOR_INTERVAL_SECONDS = int(os.getenv('AUTODESK_MONITOR_INTERVAL_SECONDS', str(4 * 60 * 60)))
    SIGNATURE_HEADER_CANDIDATES = (
        'X-Adsk-Signature',
        'x-adsk-signature',
        'X-Autodesk-Signature',
        'x-autodesk-signature',
        'X-Webhook-Signature',
        'x-webhook-signature',
    )
    RELEVANT_EXTENSIONS = {'.pdf', '.dwg', '.dxf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.png', '.jpg', '.jpeg'}
    RELEVANT_KEYWORDS = (
        'finish', 'finish plan', 'finish schedule', 'floor', 'flooring', 'ceiling', 'drywall',
        'paint', 'painting', 'wall', 'trim', 'toilet', 'accessory', 'spec', 'schedule', 'elevation',
    )

    @classmethod
    def ensure_support_tables(cls) -> None:
        conn = None
        try:
            conn = get_db_connection()
            with conn.cursor() as cur:
                cur.execute(
                    '''
                    CREATE TABLE IF NOT EXISTS autodesk_integration (
                        id SERIAL PRIMARY KEY,
                        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        client_id VARCHAR(255) NOT NULL,
                        client_secret_encrypted TEXT NOT NULL,
                        access_token_encrypted TEXT,
                        refresh_token_encrypted TEXT,
                        expires_at TIMESTAMPTZ,
                        scopes VARCHAR(255) DEFAULT 'data:read data:write',
                        created_at TIMESTAMPTZ DEFAULT NOW(),
                        updated_at TIMESTAMPTZ DEFAULT NOW()
                    )
                    '''
                )
                cur.execute('CREATE UNIQUE INDEX IF NOT EXISTS uq_autodesk_integration_user ON autodesk_integration(user_id)')
                cur.execute('CREATE INDEX IF NOT EXISTS idx_autodesk_integration_expires ON autodesk_integration(expires_at)')

                for table_name in ('projects', 'leads'):
                    cur.execute(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS autodesk_opportunity_id VARCHAR(255)")
                    cur.execute(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS autodesk_project_id VARCHAR(255)")
                    cur.execute(f"CREATE INDEX IF NOT EXISTS idx_{table_name}_autodesk_opportunity_id ON {table_name}(autodesk_opportunity_id)")

                cur.execute('ALTER TABLE drawings ADD COLUMN IF NOT EXISTS last_revision_checked_at TIMESTAMPTZ')
                cur.execute("ALTER TABLE documents ADD COLUMN IF NOT EXISTS source VARCHAR(32) DEFAULT 'manual'")
            conn.commit()
        except Exception:
            if conn:
                conn.rollback()
            logger.exception('Failed to ensure Autodesk integration support tables')
            raise
        finally:
            if conn:
                conn.close()

    @classmethod
    def _fernet(cls) -> Fernet:
        secret = (
            os.getenv('AUTODESK_ENCRYPTION_KEY')
            or os.getenv('FERNET_SECRET_KEY')
            or os.getenv('JWT_SECRET_KEY')
            or 'change-me-in-production'
        )
        if secret.startswith('gAAAA'):
            return Fernet(secret.encode('utf-8'))

        key_material = hashlib.sha256(secret.encode('utf-8')).digest()
        key = base64.urlsafe_b64encode(key_material)
        return Fernet(key)

    @classmethod
    def encrypt_value(cls, value: Optional[str]) -> Optional[str]:
        if not value:
            return None
        return cls._fernet().encrypt(value.encode('utf-8')).decode('utf-8')

    @classmethod
    def decrypt_value(cls, value: Optional[str]) -> Optional[str]:
        if not value:
            return None
        try:
            return cls._fernet().decrypt(value.encode('utf-8')).decode('utf-8')
        except (InvalidToken, ValueError):
            logger.warning('Unable to decrypt Autodesk credential payload')
            return None

    @classmethod
    def _sign_state(cls, payload: Dict[str, Any]) -> str:
        raw = json.dumps(payload, separators=(',', ':'), sort_keys=True).encode('utf-8')
        encoded = base64.urlsafe_b64encode(raw).decode('utf-8')
        secret = (os.getenv('AUTODESK_STATE_SECRET') or os.getenv('JWT_SECRET_KEY') or 'autodesk-state').encode('utf-8')
        signature = hmac.new(secret, encoded.encode('utf-8'), hashlib.sha256).hexdigest()
        return f'{encoded}.{signature}'

    @classmethod
    def verify_state(cls, value: str) -> Dict[str, Any]:
        encoded, signature = value.split('.', 1)
        secret = (os.getenv('AUTODESK_STATE_SECRET') or os.getenv('JWT_SECRET_KEY') or 'autodesk-state').encode('utf-8')
        expected = hmac.new(secret, encoded.encode('utf-8'), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected):
            raise ValueError('Invalid Autodesk OAuth state signature')
        decoded = base64.urlsafe_b64decode(encoded.encode('utf-8')).decode('utf-8')
        return json.loads(decoded)

    @classmethod
    def get_settings(cls, user_id: Optional[int] = None) -> Dict[str, Any]:
        cls.ensure_support_tables()
        conn = get_db_connection()
        try:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                if user_id is not None:
                    cur.execute(
                        '''
                        SELECT *
                        FROM autodesk_integration
                        WHERE user_id = %s
                        ORDER BY updated_at DESC NULLS LAST, id DESC
                        LIMIT 1
                        ''',
                        (user_id,),
                    )
                    row = cur.fetchone()
                else:
                    cur.execute(
                        '''
                        SELECT *
                        FROM autodesk_integration
                        ORDER BY updated_at DESC NULLS LAST, id DESC
                        LIMIT 1
                        '''
                    )
                    row = cur.fetchone()
        finally:
            conn.close()

        redirect_uri = os.getenv('AUTODESK_REDIRECT_URI') or os.getenv('BC_REDIRECT_URI') or 'http://localhost:5000/api/webhooks/autodesk/oauth/callback'
        if not row:
            return {
                'connected': False,
                'client_id': '',
                'redirect_uri': redirect_uri,
                'expires_at': None,
                'scopes': cls.DEFAULT_SCOPES,
            }

        return {
            'id': row['id'],
            'user_id': row['user_id'],
            'connected': bool(cls.decrypt_value(row.get('access_token_encrypted'))),
            'client_id': row.get('client_id') or '',
            'redirect_uri': redirect_uri,
            'expires_at': row['expires_at'].isoformat() if row.get('expires_at') else None,
            'scopes': row.get('scopes') or cls.DEFAULT_SCOPES,
            'client_secret_configured': bool(row.get('client_secret_encrypted')),
        }

    @classmethod
    def save_settings(cls, user_id: int, client_id: str, client_secret: str, scopes: Optional[str] = None) -> Dict[str, Any]:
        cls.ensure_support_tables()
        conn = get_db_connection()
        encrypted_secret = cls.encrypt_value(client_secret) if client_secret else None
        try:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    '''
                    SELECT *
                    FROM autodesk_integration
                    WHERE user_id = %s
                    ORDER BY updated_at DESC NULLS LAST, id DESC
                    LIMIT 1
                    ''',
                    (user_id,),
                )
                existing = cur.fetchone()

                effective_secret = encrypted_secret or (existing.get('client_secret_encrypted') if existing else None)
                if not effective_secret:
                    raise ValueError('client_secret is required')

                if existing:
                    cur.execute(
                        '''
                        UPDATE autodesk_integration
                        SET client_id = %s,
                            client_secret_encrypted = %s,
                            scopes = %s,
                            updated_at = NOW()
                        WHERE id = %s
                        RETURNING *
                        ''',
                        (client_id.strip(), effective_secret, (scopes or cls.DEFAULT_SCOPES).strip(), existing['id']),
                    )
                else:
                    cur.execute(
                        '''
                        INSERT INTO autodesk_integration (
                            user_id,
                            client_id,
                            client_secret_encrypted,
                            scopes,
                            updated_at
                        )
                        VALUES (%s, %s, %s, %s, NOW())
                        RETURNING *
                        ''',
                        (user_id, client_id.strip(), effective_secret, (scopes or cls.DEFAULT_SCOPES).strip()),
                    )
                row = cur.fetchone()
            conn.commit()
        except Exception:
            conn.rollback()
            logger.exception('Failed to save Autodesk settings for user_id=%s', user_id)
            raise
        finally:
            conn.close()

        log_activity_event(
            'autodesk_settings_saved',
            user_id=user_id,
            entity_type='integration',
            description='Autodesk integration settings saved',
            metadata={'scopes': row.get('scopes')},
            triggered_by='autodesk-settings',
        )
        return cls.get_settings(user_id)

    @classmethod
    def build_authorization_url(cls, user_id: int, redirect_uri: Optional[str] = None) -> str:
        settings = cls.get_settings(user_id)
        client_id = settings.get('client_id')
        if not client_id:
            raise ValueError('Autodesk Client ID is not configured yet')

        redirect_uri = redirect_uri or settings.get('redirect_uri')
        state = cls._sign_state({
            'user_id': user_id,
            'redirect_uri': redirect_uri,
            'requested_at': datetime.now(timezone.utc).isoformat(),
        })
        query = urlencode(
            {
                'response_type': 'code',
                'client_id': client_id,
                'redirect_uri': redirect_uri,
                'scope': settings.get('scopes') or cls.DEFAULT_SCOPES,
                'state': state,
            }
        )
        return f'{cls.AUTH_BASE_URL}/authorize?{query}'

    @classmethod
    def exchange_code(cls, user_id: int, code: str, redirect_uri: Optional[str] = None) -> Dict[str, Any]:
        cls.ensure_support_tables()
        conn = get_db_connection()
        try:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute('SELECT * FROM autodesk_integration WHERE user_id = %s LIMIT 1', (user_id,))
                row = cur.fetchone()
                if not row:
                    raise ValueError('Autodesk integration settings not found for this user')

                client_secret = cls.decrypt_value(row.get('client_secret_encrypted'))
                if not client_secret:
                    raise ValueError('Autodesk Client Secret is not configured yet')

                token_response = requests.post(
                    f'{cls.AUTH_BASE_URL}/token',
                    data={
                        'grant_type': 'authorization_code',
                        'code': code,
                        'client_id': row['client_id'],
                        'client_secret': client_secret,
                        'redirect_uri': redirect_uri or cls.get_settings(user_id).get('redirect_uri'),
                    },
                    timeout=30,
                )
                token_response.raise_for_status()
                token_payload = token_response.json() or {}

                expires_in = int(token_payload.get('expires_in') or 3600)
                expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in - 60)

                cur.execute(
                    '''
                    UPDATE autodesk_integration
                    SET access_token_encrypted = %s,
                        refresh_token_encrypted = %s,
                        expires_at = %s,
                        updated_at = NOW()
                    WHERE user_id = %s
                    RETURNING *
                    ''',
                    (
                        cls.encrypt_value(token_payload.get('access_token')),
                        cls.encrypt_value(token_payload.get('refresh_token')),
                        expires_at,
                        user_id,
                    ),
                )
                cur.fetchone()
            conn.commit()
        except Exception:
            conn.rollback()
            logger.exception('Failed to exchange Autodesk OAuth code for user_id=%s', user_id)
            raise
        finally:
            conn.close()

        log_activity_event(
            'autodesk_oauth_connected',
            user_id=user_id,
            entity_type='integration',
            description='Autodesk account connected',
            metadata={'redirect_uri': redirect_uri},
            triggered_by='autodesk-oauth',
        )
        return cls.get_settings(user_id)

    @classmethod
    def _refresh_access_token(cls, row: Dict[str, Any]) -> str:
        refresh_token = cls.decrypt_value(row.get('refresh_token_encrypted'))
        client_secret = cls.decrypt_value(row.get('client_secret_encrypted'))
        if not refresh_token or not client_secret:
            raise ValueError('Autodesk refresh token is unavailable')

        response = requests.post(
            f'{cls.AUTH_BASE_URL}/token',
            data={
                'grant_type': 'refresh_token',
                'refresh_token': refresh_token,
                'client_id': row['client_id'],
                'client_secret': client_secret,
                'scope': row.get('scopes') or cls.DEFAULT_SCOPES,
            },
            timeout=30,
        )
        response.raise_for_status()
        payload = response.json() or {}
        access_token = payload.get('access_token')
        if not access_token:
            raise ValueError('Autodesk refresh response did not include access_token')

        expires_in = int(payload.get('expires_in') or 3600)
        expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in - 60)

        conn = get_db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    '''
                    UPDATE autodesk_integration
                    SET access_token_encrypted = %s,
                        refresh_token_encrypted = %s,
                        expires_at = %s,
                        updated_at = NOW()
                    WHERE id = %s
                    ''',
                    (
                        cls.encrypt_value(access_token),
                        cls.encrypt_value(payload.get('refresh_token') or refresh_token),
                        expires_at,
                        row['id'],
                    ),
                )
            conn.commit()
        finally:
            conn.close()

        return access_token

    @classmethod
    def get_access_token(cls) -> str:
        cls.ensure_support_tables()
        conn = get_db_connection()
        try:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    '''
                    SELECT *
                    FROM autodesk_integration
                    ORDER BY updated_at DESC NULLS LAST, id DESC
                    LIMIT 1
                    '''
                )
                row = cur.fetchone()
        finally:
            conn.close()

        if not row:
            raise ValueError('No Autodesk integration settings have been configured yet')

        access_token = cls.decrypt_value(row.get('access_token_encrypted'))
        expires_at = row.get('expires_at')
        if access_token and expires_at and expires_at > datetime.now(timezone.utc):
            return access_token
        return cls._refresh_access_token(row)

    @classmethod
    def validate_webhook_signature(cls, raw_body: bytes, headers: Dict[str, Any]) -> bool:
        secret = os.getenv('AUTODESK_WEBHOOK_SECRET', '').strip()
        if not secret:
            return True

        signature = None
        for header_name in cls.SIGNATURE_HEADER_CANDIDATES:
            if headers.get(header_name):
                signature = str(headers.get(header_name))
                break
        if not signature:
            return False

        digest = hmac.new(secret.encode('utf-8'), raw_body, hashlib.sha256).hexdigest()
        signature = signature.replace('sha256=', '').strip()
        return hmac.compare_digest(signature, digest)

    @classmethod
    def _request_json(cls, method: str, url: str, *, token: str, params: Optional[Dict[str, Any]] = None, json_body: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        response = requests.request(
            method,
            url,
            headers={
                'Authorization': f'Bearer {token}',
                'Accept': 'application/json',
                'Content-Type': 'application/json',
            },
            params=params,
            json=json_body,
            timeout=45,
        )
        response.raise_for_status()
        return response.json() if response.content else {}

    @classmethod
    def _iter_document_nodes(cls, payload: Any) -> Iterable[Dict[str, Any]]:
        if isinstance(payload, dict):
            for key in ('data', 'items', 'results', 'documents', 'included'):
                value = payload.get(key)
                if isinstance(value, list):
                    for item in value:
                        if isinstance(item, dict):
                            yield item
                elif isinstance(value, dict):
                    yield value
            if any(k in payload for k in ('attributes', 'name', 'displayName', 'fileName', 'filename')):
                yield payload
        elif isinstance(payload, list):
            for item in payload:
                if isinstance(item, dict):
                    yield item

    @classmethod
    def _document_name(cls, node: Dict[str, Any]) -> str:
        attrs = node.get('attributes') or {}
        return str(
            node.get('displayName')
            or node.get('fileName')
            or node.get('filename')
            or node.get('name')
            or attrs.get('displayName')
            or attrs.get('name')
            or attrs.get('fileName')
            or 'autodesk-document'
        )

    @classmethod
    def _looks_relevant(cls, node: Dict[str, Any]) -> bool:
        name = cls._document_name(node).lower()
        _, ext = os.path.splitext(name)
        if ext.lower() not in cls.RELEVANT_EXTENSIONS:
            return False
        if ext.lower() in {'.dwg', '.dxf'}:
            return True
        return any(keyword in name for keyword in cls.RELEVANT_KEYWORDS) or ext.lower() in {'.pdf', '.xls', '.xlsx'}

    @classmethod
    def _infer_category(cls, name: str) -> str:
        lower = name.lower()
        if 'spec' in lower:
            return 'specifications'
        if 'finish' in lower or 'schedule' in lower:
            return 'finish-schedule'
        if lower.endswith('.dwg') or 'drawing' in lower or 'plan' in lower:
            return 'drawing'
        if 'toilet' in lower or 'accessor' in lower:
            return 'fixtures'
        return 'general'

    @classmethod
    def _extract_download_url(cls, node: Dict[str, Any], token: str) -> Optional[str]:
        attrs = node.get('attributes') or {}
        links = node.get('links') or attrs.get('links') or {}
        candidates = [
            node.get('download_url'),
            node.get('downloadUrl'),
            node.get('signedUrl'),
            attrs.get('download_url'),
            attrs.get('downloadUrl'),
            attrs.get('signedUrl'),
            ((links.get('download') or {}).get('href') if isinstance(links.get('download'), dict) else None),
            ((links.get('self') or {}).get('href') if isinstance(links.get('self'), dict) else None),
        ]
        for candidate in candidates:
            if candidate:
                return str(candidate)

        document_id = node.get('id') or attrs.get('id')
        if document_id:
            try:
                signed = cls._request_json(
                    'GET',
                    f'{cls.API_BASE_URL}/oss/v2/signedresources/{document_id}',
                    token=token,
                    params={'minutesExpiration': 30},
                )
                signed_url = signed.get('signedUrl') or signed.get('url')
                if signed_url:
                    return str(signed_url)
            except Exception:
                logger.debug('Unable to obtain signed Autodesk download URL for %s', document_id, exc_info=True)
        return None

    @classmethod
    def _download_bytes(cls, url: str, token: str) -> bytes:
        headers = {'Authorization': f'Bearer {token}'} if 'developer.api.autodesk.com' in url else {}
        response = requests.get(url, headers=headers, timeout=90)
        response.raise_for_status()
        return response.content

    @classmethod
    def _upsert_project_from_lead(cls, lead: Dict[str, Any]) -> int:
        conn = get_db_connection()
        try:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                if lead.get('project_id'):
                    return int(lead['project_id'])

                if lead.get('bc_id'):
                    cur.execute('SELECT id FROM projects WHERE bc_id = %s LIMIT 1', (lead.get('bc_id'),))
                    existing = cur.fetchone()
                    if existing:
                        cur.execute('UPDATE leads SET project_id = %s, updated_at = NOW() WHERE id = %s', (existing['id'], lead['id']))
                        conn.commit()
                        return int(existing['id'])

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
                        bc_id,
                        source,
                        autodesk_opportunity_id,
                        autodesk_project_id,
                        created_at,
                        updated_at
                    ) VALUES (
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW()
                    )
                    RETURNING id
                    ''',
                    (
                        lead.get('project_number'),
                        lead.get('project_name'),
                        lead.get('client_name'),
                        lead.get('location'),
                        lead.get('location_city'),
                        lead.get('location_state'),
                        lead.get('trade'),
                        lead.get('market_sector'),
                        lead.get('architect'),
                        lead.get('engineer'),
                        lead.get('estimated_value') or 0,
                        lead.get('due_date'),
                        lead.get('status') or 'estimating',
                        lead.get('submission_state') or 'WILL_SUBMIT',
                        lead.get('outcome_state') or 'PENDING',
                        lead.get('win_probability') or 50,
                        'estimates',
                        lead.get('bc_id'),
                        'buildingconnected',
                        lead.get('autodesk_opportunity_id'),
                        lead.get('autodesk_project_id'),
                    ),
                )
                created = cur.fetchone()
                project_id = int(created['id'])
                cur.execute('UPDATE leads SET project_id = %s, updated_at = NOW() WHERE id = %s', (project_id, lead['id']))
            conn.commit()
            return project_id
        finally:
            conn.close()

    @classmethod
    def get_bid_context(cls, bid_id: int) -> Dict[str, Any]:
        cls.ensure_support_tables()
        conn = get_db_connection()
        try:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute('SELECT * FROM projects WHERE id = %s LIMIT 1', (bid_id,))
                project = cur.fetchone()
                if project:
                    return {
                        'bid_id': int(project['id']),
                        'entity_type': 'project',
                        'project_id': int(project['id']),
                        'lead_id': None,
                        'project_name': project.get('project_name'),
                        'autodesk_opportunity_id': project.get('autodesk_opportunity_id'),
                        'autodesk_project_id': project.get('autodesk_project_id'),
                    }

                cur.execute('SELECT * FROM leads WHERE id = %s LIMIT 1', (bid_id,))
                lead = cur.fetchone()
                if not lead:
                    raise ValueError(f'Bid {bid_id} was not found in projects or leads')
                project_id = cls._upsert_project_from_lead(lead)
                return {
                    'bid_id': int(lead['id']),
                    'entity_type': 'lead',
                    'project_id': project_id,
                    'lead_id': int(lead['id']),
                    'project_name': lead.get('project_name'),
                    'autodesk_opportunity_id': lead.get('autodesk_opportunity_id'),
                    'autodesk_project_id': lead.get('autodesk_project_id'),
                }
        finally:
            conn.close()

    @classmethod
    def find_bid_by_opportunity(cls, opportunity_id: str) -> Optional[Dict[str, Any]]:
        if not opportunity_id:
            return None
        conn = get_db_connection()
        try:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                for table_name in ('projects', 'leads'):
                    cur.execute(
                        f'''
                        SELECT id, project_name, autodesk_project_id
                        FROM {table_name}
                        WHERE autodesk_opportunity_id = %s
                        ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
                        LIMIT 1
                        ''',
                        (opportunity_id,),
                    )
                    row = cur.fetchone()
                    if row:
                        return {
                            'bid_id': int(row['id']),
                            'entity_type': 'project' if table_name == 'projects' else 'lead',
                            'project_name': row.get('project_name'),
                            'autodesk_project_id': row.get('autodesk_project_id'),
                        }
        finally:
            conn.close()
        return None

    @classmethod
    def update_bid_link(
        cls,
        bid_id: int,
        *,
        autodesk_opportunity_id: Optional[str],
        autodesk_project_id: Optional[str],
        context: Optional[str] = None,
        user_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        cls.ensure_support_tables()
        normalized_context = (context or '').strip().lower()
        conn = get_db_connection()
        updated_payload: Optional[Dict[str, Any]] = None
        try:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                table_candidates = ['projects', 'leads'] if normalized_context not in {'project', 'lead'} else [f'{normalized_context}s' if normalized_context == 'project' else 'leads']
                for table_name in table_candidates:
                    cur.execute(
                        f'''
                        UPDATE {table_name}
                        SET autodesk_opportunity_id = %s,
                            autodesk_project_id = %s,
                            updated_at = NOW()
                        WHERE id = %s
                        RETURNING id, project_name, autodesk_opportunity_id, autodesk_project_id
                        ''',
                        (
                            (autodesk_opportunity_id or '').strip() or None,
                            (autodesk_project_id or '').strip() or None,
                            bid_id,
                        ),
                    )
                    row = cur.fetchone()
                    if row:
                        updated_payload = dict(row)
                        updated_payload['context'] = 'project' if table_name == 'projects' else 'lead'
                        break
            if not updated_payload:
                raise ValueError(f'Bid {bid_id} could not be updated')
            conn.commit()
        except Exception:
            conn.rollback()
            logger.exception('Failed to update Autodesk link for bid_id=%s', bid_id)
            raise
        finally:
            conn.close()

        log_activity_event(
            'autodesk_bid_link_saved',
            user_id=user_id,
            entity_type='project' if updated_payload['context'] == 'project' else 'lead',
            entity_id=int(updated_payload['id']),
            description='Autodesk bid linkage updated',
            metadata={
                'autodesk_opportunity_id': updated_payload.get('autodesk_opportunity_id'),
                'autodesk_project_id': updated_payload.get('autodesk_project_id'),
            },
            project_id=int(updated_payload['id']) if updated_payload['context'] == 'project' else None,
            triggered_by='autodesk-link',
        )
        return updated_payload

    @classmethod
    def backfill_opportunity_links_from_bc_ids(cls) -> Dict[str, int]:
        """Backfill Autodesk opportunity linkage from existing BC IDs.

        This allows existing BuildingConnected records to immediately participate
        in the auto-download pipeline without manual per-record relinking.
        """
        cls.ensure_support_tables()
        conn = get_db_connection()
        stats = {'projects': 0, 'leads': 0, 'total': 0}
        try:
            with conn.cursor() as cur:
                cur.execute(
                    '''
                    UPDATE projects
                    SET autodesk_opportunity_id = bc_id,
                        updated_at = NOW()
                    WHERE COALESCE(autodesk_opportunity_id, '') = ''
                      AND COALESCE(bc_id, '') <> ''
                    '''
                )
                stats['projects'] = int(cur.rowcount or 0)

                cur.execute(
                    '''
                    UPDATE leads
                    SET autodesk_opportunity_id = bc_id,
                        updated_at = NOW()
                    WHERE COALESCE(autodesk_opportunity_id, '') = ''
                      AND COALESCE(bc_id, '') <> ''
                    '''
                )
                stats['leads'] = int(cur.rowcount or 0)
            conn.commit()
        except Exception:
            conn.rollback()
            logger.exception('Failed to backfill Autodesk opportunity links from BC IDs')
            raise
        finally:
            conn.close()

        stats['total'] = stats['projects'] + stats['leads']
        return stats

    @classmethod
    def _auto_download_candidates(cls, *, limit: int = 500, include_leads: bool = True) -> List[Dict[str, Any]]:
        limit = max(1, min(int(limit or 500), 2000))
        conn = get_db_connection()
        rows: List[Dict[str, Any]] = []
        try:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    '''
                    SELECT id AS bid_id,
                           'project' AS entity_type,
                           project_name,
                           COALESCE(autodesk_opportunity_id, bc_id) AS opportunity_id,
                           autodesk_project_id,
                           updated_at,
                           created_at
                    FROM projects
                    WHERE COALESCE(autodesk_opportunity_id, bc_id, '') <> ''
                      AND COALESCE(source, '') IN ('building_connected', 'buildingconnected')
                      AND COALESCE(submission_state, '') = 'WILL_SUBMIT'
                      AND COALESCE(is_archived, FALSE) = FALSE
                    ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
                    LIMIT %s
                    ''',
                    (limit,),
                )
                rows.extend(cur.fetchall() or [])

                if include_leads:
                    cur.execute(
                        '''
                        SELECT id AS bid_id,
                               'lead' AS entity_type,
                               project_name,
                               COALESCE(autodesk_opportunity_id, bc_id) AS opportunity_id,
                               autodesk_project_id,
                               updated_at,
                               created_at
                        FROM leads
                        WHERE COALESCE(autodesk_opportunity_id, bc_id, '') <> ''
                          AND COALESCE(source, '') IN ('building_connected', 'buildingconnected')
                          AND COALESCE(submission_state, '') = 'WILL_SUBMIT'
                        ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
                        LIMIT %s
                        ''',
                        (limit,),
                    )
                    rows.extend(cur.fetchall() or [])
        finally:
            conn.close()

        def _sort_ts(item: Dict[str, Any]) -> float:
            dt_val = item.get('updated_at') or item.get('created_at')
            if hasattr(dt_val, 'timestamp'):
                try:
                    return float(dt_val.timestamp())
                except Exception:
                    return 0.0
            return 0.0

        rows.sort(key=_sort_ts, reverse=True)
        return rows[:limit]

    @classmethod
    def bulk_auto_download_documents(
        cls,
        *,
        limit: int = 500,
        include_leads: bool = True,
        backfill_links: bool = True,
    ) -> Dict[str, Any]:
        if backfill_links:
            cls.backfill_opportunity_links_from_bc_ids()

        candidates = cls._auto_download_candidates(limit=limit, include_leads=include_leads)
        result: Dict[str, Any] = {
            'candidates': len(candidates),
            'processed': 0,
            'succeeded': 0,
            'failed': 0,
            'failed_bid_ids': [],
        }

        for row in candidates:
            bid_id = int(row['bid_id'])
            result['processed'] += 1
            try:
                if cls.auto_download_documents(bid_id):
                    result['succeeded'] += 1
                else:
                    result['failed'] += 1
                    result['failed_bid_ids'].append(bid_id)
            except Exception:
                logger.exception('Bulk Autodesk auto-download failed for bid_id=%s', bid_id)
                result['failed'] += 1
                result['failed_bid_ids'].append(bid_id)

        log_activity_event(
            'autodesk_bulk_auto_download_complete',
            entity_type='project',
            entity_id=0,
            description='Bulk Autodesk document auto-download finished',
            metadata={
                'candidates': result['candidates'],
                'processed': result['processed'],
                'succeeded': result['succeeded'],
                'failed': result['failed'],
                'failed_bid_ids': result['failed_bid_ids'][:25],
                'backfill_links': bool(backfill_links),
                'include_leads': bool(include_leads),
            },
            items_created=result['succeeded'],
            triggered_by='autodesk-bulk-auto-download',
        )
        return result

    @classmethod
    def _candidate_document_payloads(cls, token: str, autodesk_project_id: Optional[str], opportunity_id: Optional[str]) -> List[Dict[str, Any]]:
        endpoints: List[str] = []
        custom_template = os.getenv('AUTODESK_DOCUMENTS_ENDPOINT_TEMPLATE', '').strip()
        if custom_template and autodesk_project_id:
            endpoints.append(custom_template.format(project_id=autodesk_project_id, opportunity_id=opportunity_id or ''))
        if opportunity_id:
            endpoints.append(f'{cls.API_BASE_URL}/construction/bc/v1/opportunities/{opportunity_id}/documents')
        if autodesk_project_id:
            endpoints.extend(
                [
                    f'{cls.API_BASE_URL}/construction/v1/projects/{autodesk_project_id}/documents',
                    f'{cls.API_BASE_URL}/data/v1/projects/{autodesk_project_id}/contents',
                    f'{cls.API_BASE_URL}/construction/admin/v1/projects/{autodesk_project_id}/files',
                ]
            )

        payloads: List[Dict[str, Any]] = []
        for endpoint in endpoints:
            try:
                payloads.append(cls._request_json('GET', endpoint, token=token))
            except Exception:
                logger.debug('Autodesk documents endpoint failed: %s', endpoint, exc_info=True)
        return payloads

    @classmethod
    def _filtered_documents(cls, token: str, autodesk_project_id: Optional[str], opportunity_id: Optional[str]) -> List[Dict[str, Any]]:
        nodes: List[Dict[str, Any]] = []
        for payload in cls._candidate_document_payloads(token, autodesk_project_id, opportunity_id):
            for node in cls._iter_document_nodes(payload):
                if cls._looks_relevant(node):
                    nodes.append(node)

        deduped: Dict[str, Dict[str, Any]] = {}
        for node in nodes:
            name = cls._document_name(node)
            key = str(node.get('id') or name).lower()
            deduped[key] = node
        return list(deduped.values())

    @classmethod
    def _extract_revision(cls, node: Dict[str, Any]) -> Optional[str]:
        attrs = node.get('attributes') or {}
        for candidate in (
            attrs.get('versionNumber'),
            attrs.get('revision'),
            node.get('revision'),
            node.get('version'),
        ):
            if candidate not in (None, ''):
                return str(candidate)
        return None

    @classmethod
    def _extract_sheet_number(cls, name: str) -> Optional[str]:
        match = re.search(r'\b([A-Z]{1,3}-?\d{1,4}[A-Z]?)\b', name.upper())
        return match.group(1) if match else None

    @classmethod
    def auto_download_documents(cls, bid_id: int) -> bool:
        context = cls.get_bid_context(bid_id)
        token = cls.get_access_token()
        documents = cls._filtered_documents(token, context.get('autodesk_project_id'), context.get('autodesk_opportunity_id'))
        if not documents:
            logger.warning('No relevant Autodesk documents found for bid_id=%s', bid_id)
            return False

        saved_count = 0
        for node in documents:
            name = cls._document_name(node)
            download_url = cls._extract_download_url(node, token)
            if not download_url:
                logger.info('Skipping Autodesk document without download URL: %s', name)
                continue
            try:
                content = cls._download_bytes(download_url, token)
                if not content:
                    continue
                save_project_document_bytes(
                    project_id=int(context['project_id']),
                    original_filename=name,
                    file_bytes=content,
                    content_type=(node.get('mimeType') or (node.get('attributes') or {}).get('mimeType') or 'application/octet-stream'),
                    category=cls._infer_category(name),
                    description='Auto-downloaded from Autodesk Construction Cloud / BuildingConnected. Does not touch existing manual upload flow in Document Hub.',
                    revision=cls._extract_revision(node),
                    sheet_number=cls._extract_sheet_number(name),
                    discipline=(node.get('discipline') or (node.get('attributes') or {}).get('discipline')),
                    linked_entity_type='bid',
                    linked_entity_id=int(context['bid_id']),
                    uploaded_by=None,
                    source='autodesk',
                    metadata={
                        'source': 'autodesk',
                        'autodesk_document_id': node.get('id'),
                        'autodesk_project_id': context.get('autodesk_project_id'),
                        'autodesk_opportunity_id': context.get('autodesk_opportunity_id'),
                        'autodesk_revision': cls._extract_revision(node),
                        'autodesk_raw': {
                            'name': name,
                            'type': node.get('type'),
                        },
                    },
                )
                saved_count += 1
            except Exception:
                logger.exception('Failed to download/save Autodesk document %s for bid_id=%s', name, bid_id)

        if saved_count <= 0:
            return False

        cls._touch_drawings_revision_check(int(context['project_id']))
        log_activity_event(
            'autodesk_documents_ingested',
            entity_type='project',
            entity_id=int(context['project_id']),
            project_id=int(context['project_id']),
            description=f'Auto-downloaded {saved_count} Autodesk document(s) for estimating',
            metadata={
                'source': 'autodesk',
                'saved_count': saved_count,
                'bid_id': int(context['bid_id']),
                'autodesk_project_id': context.get('autodesk_project_id'),
                'autodesk_opportunity_id': context.get('autodesk_opportunity_id'),
            },
            items_created=saved_count,
            triggered_by='autodesk-auto-download',
        )
        return True

    @classmethod
    def _touch_drawings_revision_check(cls, project_id: int) -> None:
        conn = get_db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    '''
                    UPDATE drawings
                    SET last_revision_checked_at = NOW()
                    WHERE project_id = %s
                    ''',
                    (project_id,),
                )
            conn.commit()
        finally:
            conn.close()

    @classmethod
    def poll_rfis_and_revisions(cls, bid_id: int) -> Dict[str, Any]:
        """Background revision monitor that compares Autodesk docs to stored Autodesk docs.

        The monitor is additive only and never interferes with manual document ingestion.
        """
        context = cls.get_bid_context(bid_id)
        token = cls.get_access_token()
        current_documents = cls._filtered_documents(token, context.get('autodesk_project_id'), context.get('autodesk_opportunity_id'))
        project_id = int(context['project_id'])

        conn = get_db_connection()
        try:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    '''
                    SELECT id, original_filename, metadata
                    FROM documents
                    WHERE project_id = %s
                      AND COALESCE(source, 'manual') = 'autodesk'
                      AND is_deleted = FALSE
                    ORDER BY uploaded_at DESC
                    ''',
                    (project_id,),
                )
                existing = cur.fetchall() or []
        finally:
            conn.close()

        existing_map = {
            str(((row.get('metadata') or {}).get('autodesk_document_id')) or row.get('original_filename')).lower(): row
            for row in existing
        }

        changed_count = 0
        for node in current_documents:
            node_key = str(node.get('id') or cls._document_name(node)).lower()
            revision = cls._extract_revision(node)
            existing_row = existing_map.get(node_key)
            existing_revision = None
            if existing_row:
                metadata = existing_row.get('metadata') or {}
                existing_revision = metadata.get('autodesk_revision')
            if not existing_row or str(existing_revision or '') != str(revision or ''):
                download_url = cls._extract_download_url(node, token)
                if not download_url:
                    continue
                content = cls._download_bytes(download_url, token)
                save_project_document_bytes(
                    project_id=project_id,
                    original_filename=cls._document_name(node),
                    file_bytes=content,
                    content_type=(node.get('mimeType') or (node.get('attributes') or {}).get('mimeType') or 'application/octet-stream'),
                    category=cls._infer_category(cls._document_name(node)),
                    description='Updated from Autodesk revision monitor. Does not touch existing manual upload flow in Document Hub.',
                    revision=revision,
                    sheet_number=cls._extract_sheet_number(cls._document_name(node)),
                    discipline=(node.get('discipline') or (node.get('attributes') or {}).get('discipline')),
                    linked_entity_type='bid',
                    linked_entity_id=int(context['bid_id']),
                    uploaded_by=None,
                    source='autodesk',
                    metadata={
                        'source': 'autodesk',
                        'autodesk_document_id': node.get('id'),
                        'autodesk_revision': revision,
                        'autodesk_project_id': context.get('autodesk_project_id'),
                        'autodesk_opportunity_id': context.get('autodesk_opportunity_id'),
                    },
                )
                changed_count += 1

        cls._touch_drawings_revision_check(project_id)

        result = {
            'bid_id': int(context['bid_id']),
            'project_id': project_id,
            'changed_count': changed_count,
            'checked_at': datetime.now(timezone.utc).isoformat(),
        }
        if changed_count > 0:
            log_activity_event(
                'autodesk_revision_changes_detected',
                entity_type='project',
                entity_id=project_id,
                project_id=project_id,
                description=f'Autodesk revision monitor detected {changed_count} updated document(s)',
                metadata=result,
                items_created=changed_count,
                triggered_by='autodesk-revision-monitor',
            )
        return result
