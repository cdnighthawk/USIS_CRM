#!/usr/bin/env python3
"""
BuildingConnected Automated Polling Service
Runs every 30 minutes to sync BC opportunities with the projects database
Includes comprehensive change tracking and management
"""

import base64
import json
import requests
import hashlib
import psycopg2
import psycopg2.extras
try:
    from cryptography.fernet import Fernet as _Fernet
except ImportError:
    _Fernet = None
try:
    import schedule
except ImportError:
    schedule = None
import time
import logging
import os
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Dict, List, Optional, Tuple
import signal
import sys
import io
from dotenv import load_dotenv

try:
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')
except Exception:
    pass

# Import our comprehensive error logging system
from bc_error_logger import (
    bc_error_logger, log_api_error, log_database_error, 
    log_sync_error, log_data_quality_issue, log_authentication_issue,
    get_error_summary, check_service_health,
    log_api_success, log_database_success, log_project_created, 
    log_project_updated, log_change_tracked, log_snapshot_saved,
    log_sync_completed, get_success_summary, get_session_summary
)

# Configure basic logging for backward compatibility
_console_stream = io.TextIOWrapper(
    os.fdopen(os.dup(sys.stdout.fileno()), 'wb', buffering=0),
    encoding='utf-8',
    errors='replace',
    line_buffering=True,
)
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    force=True,
    handlers=[
        logging.FileHandler(Path(__file__).resolve().parent / 'bc_polling_service.log'),
        logging.StreamHandler(_console_stream)
    ]
)

logger = logging.getLogger(__name__)

BASE_DIR = Path(__file__).resolve().parent

load_dotenv(BASE_DIR / '.env', override=True)

BC_API_URL = 'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities?limit=100'
TOKEN_URL = 'https://developer.api.autodesk.com/authentication/v2/token'
BC_CLIENT_ID = os.getenv('BC_CLIENT_ID')
BC_CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')
BC_SERVER_SCOPES = (os.getenv('BC_SERVER_SCOPES', 'data:read data:write') or 'data:read data:write').strip()
POLL_INTERVAL_MINUTES = int((os.getenv('BC_POLL_INTERVAL_MINUTES', '30') or '30').strip())
DELTA_SYNC_ENABLED = os.getenv('BC_DELTA_SYNC_ENABLED', 'true').strip().lower() != 'false'
DELTA_LOOKBACK_MINUTES = int((os.getenv('BC_DELTA_LOOKBACK_MINUTES', '90') or '90').strip())
BC_SYNC_ACTIVE_ONLY = os.getenv('BC_SYNC_ACTIVE_ONLY', 'false').strip().lower() == 'true'
BC_NIGHTLY_SYNC_AT = (os.getenv('BC_NIGHTLY_SYNC_AT', '00:00') or '00:00').strip() or '00:00'
BC_SYNC_BATCH_SIZE = int((os.getenv('BC_SYNC_BATCH_SIZE', '500') or '500').strip())
BC_API_MAX_RETRIES = int((os.getenv('BC_API_MAX_RETRIES', '5') or '5').strip())
BC_API_RETRY_BASE_DELAY_SECONDS = float((os.getenv('BC_API_RETRY_BASE_DELAY_SECONDS', '5') or '5').strip())
ACCEPTED_SUBMISSION_STATES = {
    state.strip().upper()
    for state in os.getenv('BC_ACCEPTED_STATES', 'WILL_SUBMIT,SUBMITTED,ACCEPTED').split(',')
    if state.strip()
}
UNDECIDED_LEAD_STATES = {
    state.strip().upper()
    for state in os.getenv('BC_UNDECIDED_LEAD_STATES', 'UNDECIDED,SUBMITTING,NOT_SUBMITTING').split(',')
    if state.strip()
}
SYNC_ACCEPTED_ONLY = os.getenv('BC_SYNC_ACCEPTED_ONLY', 'false').strip().lower() != 'false'
SYNC_UNDECIDED_TO_LEADS = os.getenv('BC_SYNC_UNDECIDED_TO_LEADS', 'true').strip().lower() != 'false'

# Database configuration
DB_CONFIG = {
    "host": os.getenv('DB_HOST', 'localhost'),
    "port": os.getenv('DB_PORT', 5432),
    "database": os.getenv('DB_NAME', 'CRM'),
    "user": os.getenv('DB_USER', 'postgres'),
    "password": os.getenv('DB_PASSWORD', 'password')
}

class BCPollingService:
    def __init__(self):
        self.is_running = True
        self.current_sync_id = None
        self.token_file = str(BASE_DIR / 'bc_token.json')
        self.last_fetch_truncated = False
        self.last_fetch_pages = 0
        self.last_fetch_error: Optional[Dict] = None
        self._projects_varchar_limits: Optional[Dict[str, int]] = None
        self.ensure_database_ready()

    def get_db_connection(self):
        return psycopg2.connect(**DB_CONFIG)

    def ensure_database_ready(self):
        """Ensure BC tracking tables and required project columns exist in the active CRM schema."""
        try:
            conn = self.get_db_connection()
            cursor = conn.cursor()

            cursor.execute(
                """
                ALTER TABLE projects
                ADD COLUMN IF NOT EXISTS bc_id VARCHAR(255),
                ADD COLUMN IF NOT EXISTS source VARCHAR(255),
                ADD COLUMN IF NOT EXISTS external_id VARCHAR(255),
                ADD COLUMN IF NOT EXISTS project_information TEXT,
                ADD COLUMN IF NOT EXISTS additional_info TEXT,
                ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT FALSE,
                ADD COLUMN IF NOT EXISTS bc_synced_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS invited_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS expected_start_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS expected_finish_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS job_walk_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS rfis_due_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS project_size NUMERIC(15,2),
                ADD COLUMN IF NOT EXISTS is_sealed_bidding BOOLEAN DEFAULT FALSE,
                ADD COLUMN IF NOT EXISTS proposal_bid_id VARCHAR(255),
                ADD COLUMN IF NOT EXISTS proposal_revision INTEGER,
                ADD COLUMN IF NOT EXISTS proposal_type VARCHAR(100),
                ADD COLUMN IF NOT EXISTS proposal_submitted_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS proposal_total NUMERIC(15,2),
                ADD COLUMN IF NOT EXISTS proposal_payload JSONB,
                ADD COLUMN IF NOT EXISTS gc_contacts JSONB DEFAULT '[]',
                ADD COLUMN IF NOT EXISTS trades JSONB DEFAULT '[]',
                ADD COLUMN IF NOT EXISTS win_probability INTEGER DEFAULT 0,
                ADD COLUMN IF NOT EXISTS outcome_state VARCHAR(50),
                ADD COLUMN IF NOT EXISTS bc_architect TEXT,
                ADD COLUMN IF NOT EXISTS bc_engineer TEXT,
                ADD COLUMN IF NOT EXISTS average_crew_size INTEGER,
                ADD COLUMN IF NOT EXISTS client_values JSONB,
                ADD COLUMN IF NOT EXISTS competitors JSONB DEFAULT '[]',
                ADD COLUMN IF NOT EXISTS contract_duration INTEGER,
                ADD COLUMN IF NOT EXISTS contract_start_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS custom_tags JSONB DEFAULT '[]',
                ADD COLUMN IF NOT EXISTS decline_reasons JSONB DEFAULT '[]',
                ADD COLUMN IF NOT EXISTS default_currency VARCHAR(10),
                ADD COLUMN IF NOT EXISTS estimating_hours NUMERIC(8,2),
                ADD COLUMN IF NOT EXISTS fee_percentage NUMERIC(5,2),
                ADD COLUMN IF NOT EXISTS follow_up_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS group_children JSONB DEFAULT '[]',
                ADD COLUMN IF NOT EXISTS is_nda_required BOOLEAN DEFAULT FALSE,
                ADD COLUMN IF NOT EXISTS is_parent BOOLEAN DEFAULT FALSE,
                ADD COLUMN IF NOT EXISTS bc_members JSONB DEFAULT '[]',
                ADD COLUMN IF NOT EXISTS bc_outcome JSONB,
                ADD COLUMN IF NOT EXISTS owning_office_id VARCHAR(255),
                ADD COLUMN IF NOT EXISTS parent_bc_id VARCHAR(255),
                ADD COLUMN IF NOT EXISTS profit_margin NUMERIC(5,2),
                ADD COLUMN IF NOT EXISTS project_is_public BOOLEAN DEFAULT FALSE,
                ADD COLUMN IF NOT EXISTS property_owner TEXT,
                ADD COLUMN IF NOT EXISTS property_tenant TEXT,
                ADD COLUMN IF NOT EXISTS request_type VARCHAR(100),
                ADD COLUMN IF NOT EXISTS rom NUMERIC(15,2),
                ADD COLUMN IF NOT EXISTS trade_specific_instructions TEXT
                """
            )

            cursor.execute(
                """
                ALTER TABLE leads
                ADD COLUMN IF NOT EXISTS bc_id VARCHAR(255),
                ADD COLUMN IF NOT EXISTS source VARCHAR(255),
                ADD COLUMN IF NOT EXISTS external_id VARCHAR(255),
                ADD COLUMN IF NOT EXISTS project_information TEXT,
                ADD COLUMN IF NOT EXISTS additional_info TEXT,
                ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT FALSE,
                ADD COLUMN IF NOT EXISTS bc_synced_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS project_size NUMERIC(15,2),
                ADD COLUMN IF NOT EXISTS invited_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS expected_start_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS expected_finish_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS job_walk_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS rfis_due_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS proposal_bid_id VARCHAR(255),
                ADD COLUMN IF NOT EXISTS proposal_revision INTEGER,
                ADD COLUMN IF NOT EXISTS proposal_type VARCHAR(100),
                ADD COLUMN IF NOT EXISTS proposal_submitted_at TIMESTAMP,
                ADD COLUMN IF NOT EXISTS proposal_total NUMERIC(15,2),
                ADD COLUMN IF NOT EXISTS proposal_payload JSONB,
                ADD COLUMN IF NOT EXISTS outcome_state VARCHAR(50),
                ADD COLUMN IF NOT EXISTS win_probability INTEGER DEFAULT 0
                """
            )

            cursor.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_bc_id_unique ON projects(bc_id) WHERE bc_id IS NOT NULL")
            cursor.execute("CREATE INDEX IF NOT EXISTS idx_projects_submission_state ON projects(submission_state)")
            cursor.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_bc_id_unique ON leads(bc_id) WHERE bc_id IS NOT NULL")
            cursor.execute("CREATE INDEX IF NOT EXISTS idx_leads_submission_state ON leads(submission_state)")

            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS bc_project_changes (
                    change_id SERIAL PRIMARY KEY,
                    bc_id VARCHAR NOT NULL,
                    project_id INTEGER REFERENCES projects(id),
                    change_type VARCHAR(50) NOT NULL,
                    field_name VARCHAR(100),
                    old_value TEXT,
                    new_value TEXT,
                    change_source VARCHAR(50) DEFAULT 'bc_api',
                    detected_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                    processed_at TIMESTAMP WITH TIME ZONE,
                    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
                )
                """
            )
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS bc_sync_log (
                    sync_id SERIAL PRIMARY KEY,
                    sync_type VARCHAR(50) NOT NULL,
                    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                    completed_at TIMESTAMP WITH TIME ZONE,
                    status VARCHAR(20) NOT NULL,
                    total_opportunities INTEGER DEFAULT 0,
                    new_projects INTEGER DEFAULT 0,
                    updated_projects INTEGER DEFAULT 0,
                    errors_count INTEGER DEFAULT 0,
                    error_details JSONB,
                    sync_duration_ms INTEGER,
                    api_response_time_ms INTEGER,
                    last_updated_bc_id VARCHAR,
                    notes TEXT
                )
                """
            )
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS bc_opportunity_snapshots (
                    snapshot_id SERIAL PRIMARY KEY,
                    bc_id VARCHAR NOT NULL,
                    opportunity_data JSONB NOT NULL,
                    data_hash VARCHAR(64) NOT NULL,
                    captured_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                    UNIQUE(bc_id, data_hash)
                )
                """
            )
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS bc_polling_config (
                    config_id SERIAL PRIMARY KEY,
                    is_enabled BOOLEAN DEFAULT TRUE,
                    poll_interval_hours INTEGER DEFAULT 2,
                    poll_interval_minutes INTEGER DEFAULT 30,
                    last_poll_at TIMESTAMP WITH TIME ZONE,
                    next_poll_at TIMESTAMP WITH TIME ZONE,
                    consecutive_failures INTEGER DEFAULT 0,
                    max_failures_before_disable INTEGER DEFAULT 5,
                    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
                )
                """
            )
            cursor.execute(
                """
                ALTER TABLE bc_polling_config
                ADD COLUMN IF NOT EXISTS poll_interval_minutes INTEGER DEFAULT 30
                """
            )
            cursor.execute(
                """
                INSERT INTO bc_polling_config (is_enabled, poll_interval_hours, poll_interval_minutes)
                SELECT TRUE, 2, %s
                WHERE NOT EXISTS (SELECT 1 FROM bc_polling_config)
                """,
                (POLL_INTERVAL_MINUTES,)
            )
            cursor.execute(
                """
                UPDATE bc_polling_config
                SET poll_interval_minutes = %s,
                    updated_at = NOW()
                """,
                (POLL_INTERVAL_MINUTES,)
            )

            conn.commit()
            conn.close()
            logger.info("BC integration schema verified")
        except Exception as e:
            logger.error(f"Failed to verify BC integration schema: {e}")
        
    def signal_handler(self, signum, frame):
        """Handle shutdown signals"""
        logger.info(f"Received signal {signum}, shutting down gracefully...")
        self.is_running = False
        if self.current_sync_id:
            self.mark_sync_failed(self.current_sync_id, "Service shutdown")
        sys.exit(0)
    
    # ------------------------------------------------------------------
    # 3-Legged OAuth token retrieval from the autodesk_integration table
    # ------------------------------------------------------------------

    def _fernet_instance(self):
        """Return a Fernet instance using the same key derivation as autodesk_service.py."""
        if _Fernet is None:
            return None
        secret = (
            os.getenv('AUTODESK_ENCRYPTION_KEY')
            or os.getenv('FERNET_SECRET_KEY')
            or os.getenv('JWT_SECRET_KEY')
            or 'change-me-in-production'
        )
        if secret.startswith('gAAAA'):
            key = secret.encode('utf-8')
        else:
            key_material = hashlib.sha256(secret.encode('utf-8')).digest()
            key = base64.urlsafe_b64encode(key_material)
        return _Fernet(key)

    def _decrypt(self, value: Optional[str]) -> Optional[str]:
        if not value:
            return None
        fernet = self._fernet_instance()
        if not fernet:
            return None
        try:
            return fernet.decrypt(value.encode('utf-8')).decode('utf-8')
        except Exception:
            return None

    def get_3legged_token_from_db(self) -> Optional[Dict]:
        """Return a valid 3-legged Autodesk access token from autodesk_integration DB table.

        Handles decryption and refresh automatically.
        Returns a dict with 'access_token' key, or None when no connected account exists.
        """
        try:
            conn = self.get_db_connection()
            try:
                with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                    cur.execute(
                        """
                        SELECT id, client_id, client_secret_encrypted,
                               access_token_encrypted, refresh_token_encrypted,
                               expires_at, scopes
                        FROM autodesk_integration
                        WHERE access_token_encrypted IS NOT NULL
                        ORDER BY updated_at DESC NULLS LAST, id DESC
                        LIMIT 1
                        """
                    )
                    row = cur.fetchone()
            finally:
                conn.close()

            if not row:
                logger.debug("No connected Autodesk account in DB; falling back to server-token.")
                return None

            access_token = self._decrypt(row.get('access_token_encrypted'))
            expires_at = row.get('expires_at')
            if not access_token:
                logger.debug("Could not decrypt stored Autodesk access token.")
                return None

            # Token still valid?
            if expires_at and expires_at > datetime.now(timezone.utc):
                return {'access_token': access_token, 'expires_at': expires_at.isoformat(), 'token_type': 'Bearer'}

            # Try to refresh
            refresh_token = self._decrypt(row.get('refresh_token_encrypted'))
            client_secret = self._decrypt(row.get('client_secret_encrypted'))
            if not refresh_token or not client_secret:
                logger.warning("Stored Autodesk token expired and no refresh token available.")
                return None

            logger.info("Refreshing stored Autodesk 3-legged token...")
            resp = requests.post(
                TOKEN_URL,
                data={
                    'grant_type': 'refresh_token',
                    'refresh_token': refresh_token,
                    'client_id': row['client_id'],
                    'client_secret': client_secret,
                    'scope': row.get('scopes') or 'data:read data:write',
                },
                headers={'Content-Type': 'application/x-www-form-urlencoded'},
                timeout=30,
            )
            resp.raise_for_status()
            payload = resp.json() or {}
            new_access = payload.get('access_token')
            if not new_access:
                logger.warning("Autodesk token refresh did not return access_token.")
                return None

            expires_in = int(payload.get('expires_in') or 3600)
            new_expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in - 60)
            fernet = self._fernet_instance()
            if fernet:
                new_refresh = payload.get('refresh_token') or refresh_token
                conn2 = self.get_db_connection()
                try:
                    with conn2.cursor() as cur2:
                        cur2.execute(
                            """
                            UPDATE autodesk_integration
                            SET access_token_encrypted = %s,
                                refresh_token_encrypted = %s,
                                expires_at = %s,
                                updated_at = NOW()
                            WHERE id = %s
                            """,
                            (
                                fernet.encrypt(new_access.encode()).decode(),
                                fernet.encrypt(new_refresh.encode()).decode(),
                                new_expires_at,
                                row['id'],
                            ),
                        )
                    conn2.commit()
                finally:
                    conn2.close()

            logger.info("Autodesk 3-legged token refreshed successfully.")
            return {'access_token': new_access, 'expires_at': new_expires_at.isoformat(), 'token_type': 'Bearer'}

        except Exception as exc:
            logger.warning(f"Could not get 3-legged token from DB: {exc}")
            return None

    def load_bc_token(self) -> Optional[Dict]:
        """Load BuildingConnected authentication token.

        Priority:
          1. 3-legged OAuth token stored in autodesk_integration DB table (required by BC API)
          2. Local token file (legacy / fallback)
        """
        # Always prefer the DB-stored 3-legged token – BC API requires it
        db_token = self.get_3legged_token_from_db()
        if db_token and db_token.get('access_token'):
            logger.info("Using stored 3-legged Autodesk token for BC API calls.")
            return db_token

        logger.warning("No valid 3-legged token in DB. BC API will likely reject with 401. "
                        "Please connect your Autodesk account via Admin → BuildingConnected Settings.")
        try:
            with open(self.token_file, 'r') as f:
                token_data = json.load(f)

            if BC_CLIENT_ID and not self._token_client_matches_environment(token_data):
                log_authentication_issue(
                    "token_client_mismatch",
                    token_info={
                        'expected_client_id': BC_CLIENT_ID[:10],
                        'token_file': self.token_file,
                    },
                )
                logger.warning(
                    "BC token file belongs to a different client ID; reauthorize to create a new token"
                )
                return self.request_server_token()
                
            # Check if token is expired
            if 'expires_at' in token_data:
                expires_at = datetime.fromisoformat(token_data['expires_at'].replace('Z', '+00:00'))
                if expires_at < datetime.now(timezone.utc):
                    log_authentication_issue("token_expired", token_info={'expires_at': token_data.get('expires_at')})
                    refreshed = self.refresh_bc_token(token_data)
                    if refreshed:
                        return refreshed
                    # Fallback to server-to-server client credentials when refresh is unavailable
                    server_token = self.request_server_token()
                    if server_token:
                        return server_token
                    return None
                    
            return token_data
            
        except FileNotFoundError:
            log_authentication_issue("token_file_not_found")
            logger.warning(f"BC token file not found: {self.token_file}; attempting server-to-server token")
            return self.request_server_token()
        except json.JSONDecodeError as e:
            log_authentication_issue("token_file_corrupt", token_info={'error': str(e)})
            logger.error(f"Failed to parse BC token file: {e}")
            return self.request_server_token()
        except Exception as e:
            log_authentication_issue("token_load_error", token_info={'error': str(e)})
            logger.error(f"Failed to load BC token: {e}")
            return self.request_server_token()

    def request_server_token(self) -> Optional[Dict]:
        """Request a server-to-server BC token via client_credentials grant."""
        if not BC_CLIENT_ID or not BC_CLIENT_SECRET:
            logger.error("Missing BC_CLIENT_ID/BC_CLIENT_SECRET for server-to-server login")
            return None

        try:
            response = requests.post(
                TOKEN_URL,
                data={
                    'grant_type': 'client_credentials',
                    'client_id': BC_CLIENT_ID,
                    'client_secret': BC_CLIENT_SECRET,
                    'scope': BC_SERVER_SCOPES,
                },
                headers={'Content-Type': 'application/x-www-form-urlencoded'},
                timeout=30,
            )
            response.raise_for_status()
            token_data = response.json() or {}

            expires_in = int(token_data.get('expires_in', 3600) or 3600)
            token_data['expires_at'] = (datetime.now(timezone.utc) + timedelta(seconds=expires_in)).isoformat()

            # Persist for reuse by sync jobs
            try:
                with open(self.token_file, 'w', encoding='utf-8') as handle:
                    json.dump(token_data, handle, indent=2)
            except Exception as write_err:
                logger.warning(f"Could not persist server token to {self.token_file}: {write_err}")

            logger.info("Acquired BC server-to-server token (client_credentials)")
            return token_data
        except Exception as e:
            log_authentication_issue("server_token_request_failed", token_info={'error': str(e)})
            logger.error(f"Failed to request BC server token: {e}")
            return None

    @staticmethod
    def _token_client_matches_environment(token_data: Dict) -> bool:
        """Return True when the saved JWT appears to belong to the configured BC client."""
        access_token = (token_data or {}).get('access_token')
        if not access_token or '.' not in access_token:
            return True

        try:
            payload_part = access_token.split('.')[1]
            payload_part += '=' * (-len(payload_part) % 4)
            payload = json.loads(base64.urlsafe_b64decode(payload_part).decode('utf-8'))
            token_client_id = payload.get('client_id')
            return not token_client_id or token_client_id == BC_CLIENT_ID
        except Exception:
            return True

    def refresh_bc_token(self, token_data: Dict) -> Optional[Dict]:
        """Refresh an expired BC access token when refresh credentials are available."""
        refresh_token = (token_data or {}).get('refresh_token')
        if not refresh_token or not BC_CLIENT_ID or not BC_CLIENT_SECRET:
            return None

        try:
            response = requests.post(
                TOKEN_URL,
                data={
                    'grant_type': 'refresh_token',
                    'refresh_token': refresh_token,
                    'client_id': BC_CLIENT_ID,
                    'client_secret': BC_CLIENT_SECRET,
                },
                headers={'Content-Type': 'application/x-www-form-urlencoded'},
                timeout=30,
            )
            response.raise_for_status()
            refreshed = response.json()
            expires_in = int(refreshed.get('expires_in', 3600) or 3600)
            refreshed['expires_at'] = (datetime.now(timezone.utc) + timedelta(seconds=expires_in)).isoformat()
            if 'refresh_token' not in refreshed:
                refreshed['refresh_token'] = refresh_token
            with open(self.token_file, 'w', encoding='utf-8') as handle:
                json.dump(refreshed, handle, indent=2)
            logger.info("BC token refreshed automatically")
            return refreshed
        except Exception as e:
            log_authentication_issue("token_refresh_failed", token_info={'error': str(e)})
            logger.error(f"Failed to refresh BC token: {e}")
            return None

    @staticmethod
    def _opportunity_attrs(opportunity: Dict) -> Dict:
        attrs = opportunity.get('attributes') if isinstance(opportunity, dict) else None
        return attrs if isinstance(attrs, dict) else opportunity

    def _submission_state(self, opportunity: Dict) -> str:
        attrs = self._opportunity_attrs(opportunity)
        return str(attrs.get('submissionState') or attrs.get('submission_state') or 'UNDECIDED').upper()

    def _is_accepted_opportunity(self, opportunity: Dict) -> bool:
        return self._submission_state(opportunity) in ACCEPTED_SUBMISSION_STATES

    def _is_undecided_opportunity(self, opportunity: Dict) -> bool:
        return self._submission_state(opportunity) in UNDECIDED_LEAD_STATES

    def _is_active_bc_opportunity(self, opportunity: Dict) -> bool:
        """True when BC still treats the opportunity as active/non-archived."""
        attrs = self._opportunity_attrs(opportunity)

        if bool(attrs.get('isArchived', False)):
            return False

        workflow_bucket = str(attrs.get('workflowBucket') or '').upper()
        if 'ARCHIVED' in workflow_bucket:
            return False

        return True
    
    def get_bc_headers(self) -> Optional[Dict]:
        """Get authentication headers for BC API"""
        token_data = self.load_bc_token()
        if not token_data:
            return None
        
        return {
            'Authorization': f"{token_data.get('token_type', 'Bearer')} {token_data.get('access_token')}",
            'Content-Type': 'application/json'
        }
    
    def fetch_bc_opportunities(self, force_full_sync: bool = False, max_records: Optional[int] = None) -> Optional[List[Dict]]:
        """Fetch opportunities from BuildingConnected API"""
        headers = self.get_bc_headers()
        if not headers:
            self.last_fetch_error = {
                'type': 'authentication',
                'message': 'No valid BuildingConnected authentication token was found.',
            }
            log_authentication_issue("no_valid_headers")
            logger.error("No valid BC authentication token")
            return None
        
        try:
            api_start = datetime.now()
            base_api_host = 'https://developer.api.autodesk.com'
            url = BC_API_URL
            all_opportunities: List[Dict] = []
            page_count = 0
            max_pages = 1000  # Fetch all pages (was 50, now unlimited to get all BC data)
            delta_params = None
            self.last_fetch_error = None

            if DELTA_SYNC_ENABLED and not force_full_sync:
                since_ts = self.get_delta_since_timestamp()
                if since_ts:
                    delta_params = {'updated_at_gte': since_ts}
                    logger.info(f"Delta sync enabled: pulling BC opportunities updated since {since_ts}")

            while url and page_count < max_pages:
                logger.info(f"Fetching opportunities page {page_count + 1} from: {url}")
                response = None
                last_request_error = None

                for attempt in range(1, max(1, BC_API_MAX_RETRIES) + 1):
                    try:
                        response = requests.get(
                            url,
                            headers=headers,
                            params=(delta_params if page_count == 0 else None),
                            timeout=30,
                        )

                        if response.status_code in {429} or response.status_code >= 500:
                            last_request_error = response
                            if attempt < max(1, BC_API_MAX_RETRIES):
                                delay = min(60.0, BC_API_RETRY_BASE_DELAY_SECONDS * (2 ** (attempt - 1)))
                                logger.warning(
                                    f"BC API returned {response.status_code} on page {page_count + 1}; "
                                    f"retrying in {delay:.1f}s (attempt {attempt}/{BC_API_MAX_RETRIES})"
                                )
                                time.sleep(delay)
                                continue
                        break

                    except (requests.exceptions.Timeout, requests.exceptions.ConnectionError) as exc:
                        last_request_error = exc
                        if attempt < max(1, BC_API_MAX_RETRIES):
                            delay = min(60.0, BC_API_RETRY_BASE_DELAY_SECONDS * (2 ** (attempt - 1)))
                            logger.warning(
                                f"BC API request failed on page {page_count + 1}: {exc}; "
                                f"retrying in {delay:.1f}s (attempt {attempt}/{BC_API_MAX_RETRIES})"
                            )
                            time.sleep(delay)
                            continue
                        raise

                if response is None:
                    raise last_request_error if isinstance(last_request_error, Exception) else RuntimeError(
                        f'BC API request failed on page {page_count + 1}'
                    )

                if response.status_code == 400 and page_count == 0 and delta_params is not None:
                    logger.warning("BC API rejected delta filter. Retrying full fetch without delta parameters.")
                    delta_params = None
                    continue

                if response.status_code == 200:
                    data = response.json()
                    raw_opportunities = data.get('data') or data.get('results') or []
                    opportunities_page = [item for item in raw_opportunities if isinstance(item, dict)]
                    all_opportunities.extend(opportunities_page)

                    pagination = data.get('pagination') or {}
                    next_url = pagination.get('nextUrl') if isinstance(pagination, dict) else None
                    if next_url:
                        url = next_url if str(next_url).startswith('http') else f"{base_api_host}{next_url}"
                    else:
                        url = None
                    page_count += 1
                    continue

                if response.status_code == 401:
                    self.last_fetch_error = {
                        'type': 'authentication_failed',
                        'status_code': 401,
                        'message': 'BuildingConnected API authentication failed (401). The token may be expired or invalid.',
                        'response_text': (response.text or '')[:500],
                    }
                    log_api_error("authentication_failed", url,
                                status_code=response.status_code,
                                response_text=response.text)
                    logger.error(f"BC API authentication failed: {response.status_code}")
                    return None

                if response.status_code == 403:
                    self.last_fetch_error = {
                        'type': 'access_forbidden',
                        'status_code': 403,
                        'message': 'BuildingConnected API access forbidden (403). Verify your Autodesk account subscription, app permissions, and token scopes for opportunities.',
                        'response_text': (response.text or '')[:500],
                    }
                    log_api_error("access_forbidden", url,
                                status_code=response.status_code,
                                response_text=response.text)
                    logger.error(f"BC API access forbidden: {response.status_code} - Check subscription level")
                    return None

                if response.status_code >= 500:
                    self.last_fetch_error = {
                        'type': 'server_error',
                        'status_code': response.status_code,
                        'message': f'BuildingConnected API server error ({response.status_code}).',
                        'response_text': (response.text or '')[:500],
                    }
                    log_api_error("server_error", url,
                                status_code=response.status_code,
                                response_text=response.text)
                    logger.error(f"BC API server error: {response.status_code}")
                    return None

                self.last_fetch_error = {
                    'type': 'unexpected_status',
                    'status_code': response.status_code,
                    'message': f'BuildingConnected API returned unexpected status {response.status_code}.',
                    'response_text': (response.text or '')[:500],
                }
                log_api_error("unexpected_status", url,
                            status_code=response.status_code,
                            response_text=response.text)
                logger.error(f"BC API unexpected status: {response.status_code} - {response.text}")
                return None

            self.last_fetch_truncated = bool(page_count >= max_pages and url)
            self.last_fetch_pages = page_count

            if self.last_fetch_truncated:
                logger.warning(f"Reached BC pagination safety limit ({max_pages} pages). Results may be truncated.")

            # Remove duplicates by BC id while preserving order
            deduped: List[Dict] = []
            seen_ids = set()
            for item in all_opportunities:
                item_id = item.get('id')
                if item_id and item_id in seen_ids:
                    continue
                if item_id:
                    seen_ids.add(item_id)
                deduped.append(item)

            opportunities = deduped

            if BC_SYNC_ACTIVE_ONLY:
                active_opportunities = [item for item in opportunities if self._is_active_bc_opportunity(item)]
                if len(active_opportunities) != len(opportunities):
                    logger.info(
                        f"Skipping {len(opportunities) - len(active_opportunities)} archived BC opportunities"
                    )
                opportunities = active_opportunities
            else:
                logger.info(f"Including archived and declined BC opportunities in sync: {len(opportunities)} records")

            if max_records and max_records > 0 and len(opportunities) > max_records:
                logger.info(
                    f"Limiting this sync run to the first {max_records} BC opportunities "
                    f"(of {len(opportunities)} available)"
                )
                opportunities = opportunities[:max_records]
                self.last_fetch_truncated = True

            if SYNC_ACCEPTED_ONLY and not SYNC_UNDECIDED_TO_LEADS:
                accepted = [item for item in opportunities if self._is_accepted_opportunity(item)]
                logger.info(f"Filtered {len(accepted)} accepted opportunities from {len(opportunities)} total BC records")
                opportunities = accepted

            api_duration = (datetime.now() - api_start).total_seconds() * 1000
            log_api_success(
                "fetch_opportunities",
                BC_API_URL,
                opportunities_count=len(opportunities),
                response_time_ms=int(api_duration)
            )

            logger.info(f"Fetched {len(opportunities)} opportunities from BC API across {page_count} page(s)")
            return opportunities
                
        except requests.exceptions.Timeout as e:
            self.last_fetch_error = {
                'type': 'timeout',
                'message': f'BuildingConnected API timeout: {e}',
            }
            log_api_error("timeout", url, exception=e)
            logger.error(f"BC API timeout: {e}")
            return None
        except requests.exceptions.ConnectionError as e:
            self.last_fetch_error = {
                'type': 'connection_error',
                'message': f'BuildingConnected API connection error: {e}',
            }
            log_api_error("connection_error", url, exception=e)
            logger.error(f"BC API connection error: {e}")
            return None
        except Exception as e:
            self.last_fetch_error = {
                'type': 'unexpected_error',
                'message': f'Unexpected BC API error: {e}',
            }
            log_api_error("unexpected_error", url, exception=e)
            logger.error(f"Error fetching BC opportunities: {e}")
            return None

    def get_delta_since_timestamp(self) -> Optional[str]:
        """Return ISO timestamp for delta sync based on last successful sync with overlap window."""
        try:
            conn = psycopg2.connect(**DB_CONFIG)
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT completed_at
                FROM bc_sync_log
                WHERE status = 'completed'
                ORDER BY completed_at DESC
                LIMIT 1
                """
            )
            row = cursor.fetchone()
            conn.close()

            if not row or not row[0]:
                return None

            last_completed = row[0]
            since = last_completed - timedelta(minutes=DELTA_LOOKBACK_MINUTES)
            return since.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')
        except Exception as e:
            logger.warning(f"Unable to determine delta sync timestamp, falling back to full fetch: {e}")
            return None
    
    def calculate_data_hash(self, opportunity: Dict) -> str:
        """Calculate SHA256 hash of opportunity data for change detection"""
        # Create a normalized version of the data for consistent hashing
        normalized_data = {
            'id': opportunity.get('id'),
            'attributes': opportunity.get('attributes', {})
        }
        
        # Convert to JSON string with sorted keys
        data_str = json.dumps(normalized_data, sort_keys=True, default=str)
        return hashlib.sha256(data_str.encode()).hexdigest()
    
    def start_sync_log(self, sync_type: str = 'scheduled') -> int:
        """Start a new sync operation and return sync_id"""
        try:
            conn = psycopg2.connect(**DB_CONFIG)
            cursor = conn.cursor()
            
            cursor.execute("""
                INSERT INTO bc_sync_log (sync_type, status, started_at)
                VALUES (%s, 'running', NOW())
                RETURNING sync_id
            """, (sync_type,))
            
            sync_id = cursor.fetchone()[0]
            conn.commit()
            conn.close()
            
            # Log successful database operation
            log_database_success("start_sync_log", table="bc_sync_log", record_id=sync_id)
            logger.info(f"Started sync operation: {sync_id}")
            return sync_id
            
        except psycopg2.OperationalError as e:
            log_database_error("start_sync_log_connection", table="bc_sync_log", exception=e)
            logger.error(f"Database connection failed in start_sync_log: {e}")
            return None
        except Exception as e:
            log_database_error("start_sync_log", table="bc_sync_log", exception=e)
            logger.error(f"Failed to start sync log: {e}")
            return None
    
    def update_sync_log(self, sync_id: int, **kwargs):
        """Update sync log with progress information"""
        try:
            conn = psycopg2.connect(**DB_CONFIG)
            cursor = conn.cursor()
            
            # Build dynamic update query
            set_clauses = []
            values = []
            
            for key, value in kwargs.items():
                set_clauses.append(f"{key} = %s")
                values.append(value)
            
            if set_clauses:
                values.append(sync_id)
                query = f"UPDATE bc_sync_log SET {', '.join(set_clauses)} WHERE sync_id = %s"
                cursor.execute(query, values)
                conn.commit()
            
            conn.close()
            
        except Exception as e:
            logger.error(f"Failed to update sync log: {e}")
    
    def complete_sync_log(self, sync_id: int, stats: Dict):
        """Mark sync as completed with statistics"""
        try:
            duration_ms = stats.get('duration_ms', 0)
            
            self.update_sync_log(
                sync_id,
                status='completed',
                completed_at=datetime.now(timezone.utc),
                total_opportunities=stats.get('total_opportunities', 0),
                new_projects=stats.get('new_projects', 0),
                updated_projects=stats.get('updated_projects', 0),
                errors_count=stats.get('errors_count', 0),
                sync_duration_ms=duration_ms,
                api_response_time_ms=stats.get('api_response_time_ms', 0)
            )
            
            logger.info(f"Completed sync {sync_id}: {stats}")
            
        except Exception as e:
            logger.error(f"Failed to complete sync log: {e}")
    
    def mark_sync_failed(self, sync_id: int, error_message: str):
        """Mark sync as failed"""
        try:
            self.update_sync_log(
                sync_id,
                status='failed',
                completed_at=datetime.now(timezone.utc),
                error_details=json.dumps({'error': error_message})
            )
            
            logger.error(f"Sync {sync_id} failed: {error_message}")
            
        except Exception as e:
            logger.error(f"Failed to mark sync as failed: {e}")
    
    def detect_opportunity_changes(self, bc_id: str, opportunity: Dict) -> Tuple[bool, Optional[Dict]]:
        """Detect if opportunity has changed since last snapshot"""
        try:
            conn = psycopg2.connect(**DB_CONFIG)
            cursor = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
            
            # Calculate current data hash
            current_hash = self.calculate_data_hash(opportunity)
            
            # Get latest snapshot for this opportunity
            cursor.execute("""
                SELECT data_hash, opportunity_data, captured_at
                FROM bc_opportunity_snapshots
                WHERE bc_id = %s
                ORDER BY captured_at DESC
                LIMIT 1
            """, (bc_id,))
            
            latest_snapshot = cursor.fetchone()
            
            if not latest_snapshot:
                # No previous snapshot - this is a new opportunity
                logger.info(f"🆕 New opportunity detected: {bc_id}")
                conn.close()
                return True, {'change_type': 'created', 'is_new': True}
            
            if latest_snapshot['data_hash'] != current_hash:
                # Data has changed - analyze what changed
                logger.info(f"Changes detected for opportunity: {bc_id}")
                
                old_data = latest_snapshot['opportunity_data']
                changes = self.analyze_opportunity_changes(old_data, opportunity)
                
                conn.close()
                return True, changes
            
            # No changes detected
            conn.close()
            return False, None
            
        except Exception as e:
            logger.error(f"Error detecting changes for {bc_id}: {e}")
            return False, None
    
    def analyze_opportunity_changes(self, old_data: Dict, new_data: Dict) -> Dict:
        """Analyze specific changes between old and new opportunity data"""
        changes = {
            'change_type': 'updated',
            'fields_changed': [],
            'significant_changes': []
        }
        
        old_attrs = old_data.get('attributes', {})
        new_attrs = new_data.get('attributes', {})
        
        # Check for significant changes
        significant_fields = [
            'submissionState', 'dueDate', 'status', 'name',
            'description', 'location', 'updatedAt'
        ]
        
        for field in significant_fields:
            old_value = old_attrs.get(field)
            new_value = new_attrs.get(field)
            
            if old_value != new_value:
                changes['fields_changed'].append({
                    'field': field,
                    'old_value': old_value,
                    'new_value': new_value
                })
                
                # Categorize significant changes
                if field == 'submissionState':
                    changes['significant_changes'].append('submission_state_change')
                elif field == 'dueDate':
                    changes['significant_changes'].append('due_date_change')
                elif field in ['description', 'name']:
                    changes['significant_changes'].append('content_change')
        
        return changes
    
    def save_opportunity_snapshot(self, bc_id: str, opportunity: Dict):
        """Save opportunity snapshot for change tracking"""
        try:
            conn = psycopg2.connect(**DB_CONFIG)
            cursor = conn.cursor()
            
            data_hash = self.calculate_data_hash(opportunity)
            
            cursor.execute("""
                INSERT INTO bc_opportunity_snapshots (bc_id, opportunity_data, data_hash, captured_at)
                VALUES (%s, %s, %s, NOW())
                ON CONFLICT (bc_id, data_hash) DO NOTHING
            """, (bc_id, json.dumps(opportunity), data_hash))
            
            conn.commit()
            conn.close()
            
        except Exception as e:
            logger.error(f"Failed to save snapshot for {bc_id}: {e}")
    
    def record_opportunity_change(self, bc_id: str, project_id: Optional[int], 
                                 change_info: Dict, change_source: str = 'bc_api'):
        """Record opportunity change in the database"""
        try:
            conn = psycopg2.connect(**DB_CONFIG)
            cursor = conn.cursor()
            
            change_type = change_info.get('change_type', 'updated')
            
            if change_info.get('is_new'):
                # Record as new project creation
                cursor.execute("""
                    INSERT INTO bc_project_changes (bc_id, project_id, change_type, change_source, detected_at)
                    VALUES (%s, %s, 'created', %s, NOW())
                """, (bc_id, project_id, change_source))
            else:
                # Record specific field changes
                for field_change in change_info.get('fields_changed', []):
                    cursor.execute("""
                        INSERT INTO bc_project_changes 
                        (bc_id, project_id, change_type, field_name, old_value, new_value, change_source, detected_at)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
                    """, (
                        bc_id, project_id, change_type,
                        field_change['field'],
                        json.dumps(field_change['old_value']) if field_change['old_value'] else None,
                        json.dumps(field_change['new_value']) if field_change['new_value'] else None,
                        change_source
                    ))
            
            conn.commit()
            conn.close()
            
            logger.info(f"📝 Recorded change for {bc_id}: {change_type}")
            
        except Exception as e:
            logger.error(f"Failed to record change for {bc_id}: {e}")
    
    def convert_bc_to_project(self, opportunity: Dict) -> Dict:
        """Convert BC opportunity to project database format"""
        attrs = self._opportunity_attrs(opportunity)
        bc_id = opportunity.get('id')

        bid_data = attrs.get('bid') if isinstance(attrs.get('bid'), dict) else {}
        proposal_bid_id = bid_data.get('id')
        proposal_revision = bid_data.get('revision')
        proposal_type = bid_data.get('type')
        proposal_submitted_at = bid_data.get('submittedAt') or attrs.get('submittedAt')

        proposal_total = None
        for amount_key in ('total', 'value', 'amount'):
            raw_amount = bid_data.get(amount_key)
            if raw_amount is None:
                continue
            try:
                proposal_total = float(raw_amount)
                break
            except Exception:
                continue
        
        # Validate required fields
        if not bc_id:
            log_data_quality_issue("unknown", "missing_bc_id", issue_details=opportunity)
            raise ValueError("BC ID is required")
        
        if not attrs.get('name'):
            log_data_quality_issue(bc_id, "missing_project_name", field_name="name")
            # Use BC ID as fallback name
            attrs['name'] = f"Project {bc_id}"
        
        # Parse location data with error handling
        location = attrs.get('location', {})
        try:
            if isinstance(location, dict):
                location_complete = location.get('complete', '')
                location_city = location.get('city', '')
                location_state = location.get('state', '')
                location_country = location.get('country', '')
                location_street_number = location.get('streetNumber', '')
                location_street_name = location.get('streetName', '')
                location_suite = location.get('suite', '')
                location_zip = location.get('zip', '')
                coords = location.get('coords', {})
                location_latitude = coords.get('lat') if coords else None
                location_longitude = coords.get('lng') if coords else None
            else:
                location_complete = str(location) if location else ''
                location_city = location_state = location_country = ''
                location_street_number = location_street_name = location_suite = location_zip = ''
                location_latitude = location_longitude = None
        except Exception as e:
            log_data_quality_issue(bc_id, "location_parsing_error", field_name="location", 
                                 issue_details={'error': str(e), 'location_data': location})
            # Use safe defaults
            location_complete = str(location) if location else ''
            location_city = location_state = location_country = ''
            location_street_number = location_street_name = location_suite = location_zip = ''
            location_latitude = location_longitude = None
        
        # Parse client data with error handling
        client_data = attrs.get('client', {})
        try:
            if isinstance(client_data, dict):
                client_name = (
                    client_data.get('name')
                    or (client_data.get('company') or {}).get('name')
                    or (client_data.get('office') or {}).get('name')
                    or ''
                )
            else:
                client_name = str(client_data or '')
        except Exception as e:
            log_data_quality_issue(bc_id, "client_parsing_error", field_name="client", 
                                 issue_details={'error': str(e), 'client_data': client_data})
            client_name = ''
        
        # Parse dates with validation
        # BC API may use either 'dueDate' or 'dueAt' field
        due_date = attrs.get('dueDate') or attrs.get('dueAt')
        created_at = attrs.get('createdAt')
        updated_at = attrs.get('updatedAt')
        
        # Validate date formats
        for date_field, date_value in [('dueDate', due_date), ('createdAt', created_at), ('updatedAt', updated_at)]:
            if date_value:
                try:
                    # Try to parse the date to ensure it's valid
                    datetime.fromisoformat(date_value.replace('Z', '+00:00'))
                except Exception as e:
                    log_data_quality_issue(bc_id, "invalid_date_format", field_name=date_field, 
                                         issue_details={'date_value': date_value, 'error': str(e)})
        
        # Convert submission state
        submission_state = attrs.get('submissionState', 'UNDECIDED').upper()
        valid_states = [
            'UNDECIDED',
            'SUBMITTING',
            'SUBMITTED',
            'NOT_SUBMITTING',
            'WILL_SUBMIT',
            'DECLINED',
            'ACCEPTED',
            'CONSIDERING',
        ]
        if submission_state not in valid_states:
            log_data_quality_issue(bc_id, "invalid_submission_state", field_name="submissionState", 
                                 issue_details={'value': submission_state, 'valid_values': valid_states})
            submission_state = 'UNDECIDED'
        
        due_date_value = None
        if due_date:
            try:
                due_date_value = datetime.fromisoformat(due_date.replace('Z', '+00:00')).date().isoformat()
            except Exception:
                due_date_value = None

        estimated_value = attrs.get('finalValue') or attrs.get('value') or attrs.get('estimatedValue')
        if proposal_total is not None:
            estimated_value = proposal_total

        if submission_state in ACCEPTED_SUBMISSION_STATES:
            project_stage = 'estimates'
        elif submission_state in UNDECIDED_LEAD_STATES:
            project_stage = 'leads'
        else:
            project_stage = 'active'

        project_data = {
            'bc_id': bc_id,
            'project_name': attrs.get('name', f'Project {bc_id}'),
            'project_number': attrs.get('number'),
            'client_name': client_name,
            'location': location_complete,
            'location_city': location_city,
            'location_state': location_state,
            'trade': attrs.get('tradeName') or attrs.get('type', ''),
            'market_sector': attrs.get('marketSector', ''),
            'estimated_value': estimated_value,
            'due_date': due_date_value,
            'status': 'active',
            'project_stage': project_stage,
            'submission_state': submission_state,
            'priority': (attrs.get('priority') or 'medium').lower() if isinstance(attrs.get('priority'), str) else 'medium',
            'source': 'building_connected',
            'project_information': attrs.get('description') or attrs.get('projectInformation', ''),
            'additional_info': attrs.get('additionalInfo', ''),
            'is_sealed_bidding': attrs.get('isSealedBidding', False),
            'created_at': created_at,
            'updated_at': updated_at or datetime.now(timezone.utc).isoformat(),
            'is_archived': bool(attrs.get('isArchived', False)),
            'external_id': bc_id,
            'bc_synced_at': datetime.now(timezone.utc).isoformat(),
            'job_walk_at': attrs.get('jobWalkAt'),
            'rfis_due_at': attrs.get('rfisDueAt'),
            'expected_start_at': attrs.get('expectedStartAt'),
            'expected_finish_at': attrs.get('expectedFinishAt'),
            'project_size': attrs.get('projectSize'),
            'proposal_bid_id': proposal_bid_id,
            'proposal_revision': proposal_revision,
            'proposal_type': proposal_type,
            'proposal_submitted_at': proposal_submitted_at,
            'proposal_total': proposal_total,
            'proposal_payload': psycopg2.extras.Json(bid_data) if bid_data else None,
            # --- Extended BC fields ---
            'win_probability': (
                int(attrs.get('winProbability')) if attrs.get('winProbability') is not None else
                (100 if submission_state in ACCEPTED_SUBMISSION_STATES else 50)
            ),
            'outcome_state': (
                (attrs.get('outcome') or {}).get('type')
                if isinstance(attrs.get('outcome'), dict)
                else attrs.get('outcome')
            ) or ('ACCEPTED' if submission_state in ACCEPTED_SUBMISSION_STATES else None),
            'bc_architect': (
                attrs.get('architect', {}).get('name')
                if isinstance(attrs.get('architect'), dict)
                else attrs.get('architect')
            ),
            'bc_engineer': (
                attrs.get('engineer', {}).get('name')
                if isinstance(attrs.get('engineer'), dict)
                else attrs.get('engineer')
            ),
            'average_crew_size': attrs.get('averageCrewSize'),
            'client_values': psycopg2.extras.Json(attrs.get('clientValues')) if attrs.get('clientValues') is not None else None,
            'competitors': psycopg2.extras.Json(attrs.get('competitors') or []),
            'contract_duration': attrs.get('contractDuration'),
            'contract_start_at': attrs.get('contractStartAt'),
            'custom_tags': psycopg2.extras.Json(attrs.get('customTags') or []),
            'decline_reasons': psycopg2.extras.Json(attrs.get('declineReasons') or []),
            'default_currency': attrs.get('defaultCurrency'),
            'estimating_hours': attrs.get('estimatingHours'),
            'fee_percentage': attrs.get('feePercentage'),
            'follow_up_at': attrs.get('followUpAt'),
            'group_children': psycopg2.extras.Json(attrs.get('groupChildren') or []),
            'is_nda_required': bool(attrs.get('isNdaRequired', False)),
            'is_parent': bool(attrs.get('isParent', False)),
            'bc_members': psycopg2.extras.Json(attrs.get('members') or []),
            'bc_outcome': psycopg2.extras.Json(attrs.get('outcome')) if isinstance(attrs.get('outcome'), dict) else None,
            'owning_office_id': attrs.get('owningOfficeId'),
            'parent_bc_id': attrs.get('parentId'),
            'profit_margin': attrs.get('profitMargin'),
            'project_is_public': bool(attrs.get('projectIsPublic', False)),
            'property_owner': (
                attrs.get('propertyOwner', {}).get('name')
                if isinstance(attrs.get('propertyOwner'), dict)
                else attrs.get('propertyOwner')
            ),
            'property_tenant': (
                attrs.get('propertyTenant', {}).get('name')
                if isinstance(attrs.get('propertyTenant'), dict)
                else attrs.get('propertyTenant')
            ),
            'request_type': attrs.get('requestType'),
            'rom': attrs.get('rom'),
            'trade_specific_instructions': attrs.get('tradeSpecificInstructions'),
        }
        
        return project_data
    
    def upsert_project(self, project_data: Dict) -> Tuple[int, bool]:
        """Insert or update project in database. Returns (project_id, was_created)"""
        try:
            conn = self.get_db_connection()
            cursor = conn.cursor()

            project_data = self._apply_projects_varchar_limits(project_data)
            
            # Check if project already exists by BC ID first
            cursor.execute("SELECT id, bc_id FROM projects WHERE bc_id = %s", (project_data['bc_id'],))
            existing = cursor.fetchone()

            # Fallback: reconcile by project number to avoid unique constraint conflicts
            if not existing and project_data.get('project_number'):
                cursor.execute(
                    """
                    SELECT id, bc_id
                    FROM projects
                    WHERE project_number = %s
                    ORDER BY CASE WHEN source = 'building_connected' THEN 0 ELSE 1 END, id
                    LIMIT 1
                    """,
                    (project_data['project_number'],),
                )
                existing = cursor.fetchone()
            
            if existing:
                # Update existing project
                project_id, existing_bc_id = existing
                
                # Build dynamic update query
                update_fields = []
                values = []
                
                for key, value in project_data.items():
                    if key == 'bc_id' and existing_bc_id and existing_bc_id != project_data['bc_id']:
                        # Preserve existing explicit BC link when it differs
                        continue
                    update_fields.append(f"{key} = %s")
                    values.append(value)
                
                values.append(project_id)
                
                query = f"""
                    UPDATE projects 
                    SET {', '.join(update_fields)}
                    WHERE id = %s
                    RETURNING id
                """
                
                cursor.execute(query, values)
                project_id = cursor.fetchone()[0]
                conn.commit()
                conn.close()
                
                # Log successful database operation
                log_database_success("update_project", table="projects", record_id=project_id)
                logger.info(f"Updated project {project_id} for BC ID: {project_data['bc_id']}")
                return project_id, False
                
            else:
                # Insert new project
                fields = list(project_data.keys())
                placeholders = ', '.join(['%s'] * len(fields))
                values = list(project_data.values())
                
                query = f"""
                    INSERT INTO projects ({', '.join(fields)})
                    VALUES ({placeholders})
                    RETURNING id
                """
                
                cursor.execute(query, values)
                project_id = cursor.fetchone()[0]
                conn.commit()
                conn.close()
                
                # Log successful database operation
                log_database_success("create_project", table="projects", record_id=project_id)
                logger.info(f"🆕 Created new project {project_id} for BC ID: {project_data['bc_id']}")
                return project_id, True
                
        except psycopg2.IntegrityError as e:
            log_database_error("upsert_project_integrity", table="projects", 
                             exception=e, data=project_data)
            logger.error(f"Data integrity error for BC ID {project_data['bc_id']}: {e}")
            return None, False
        except psycopg2.OperationalError as e:
            log_database_error("upsert_project_connection", table="projects", 
                             exception=e, data=project_data)
            logger.error(f"Database connection error for BC ID {project_data['bc_id']}: {e}")
            return None, False
        except Exception as e:
            log_database_error("upsert_project", table="projects", 
                             exception=e, data=project_data)
            logger.error(f"Failed to upsert project for BC ID {project_data['bc_id']}: {e}")
            return None, False

    def _get_projects_varchar_limits(self) -> Dict[str, int]:
        """Return varchar limits for projects table columns."""
        if self._projects_varchar_limits is not None:
            return self._projects_varchar_limits

        limits: Dict[str, int] = {}
        try:
            conn = self.get_db_connection()
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT column_name, character_maximum_length
                FROM information_schema.columns
                WHERE table_name = 'projects'
                  AND data_type = 'character varying'
                  AND character_maximum_length IS NOT NULL
                """
            )
            for column_name, max_len in cursor.fetchall():
                if column_name and max_len:
                    limits[str(column_name)] = int(max_len)
            conn.close()
        except Exception:
            limits = {}

        self._projects_varchar_limits = limits
        return limits

    def _apply_projects_varchar_limits(self, project_data: Dict) -> Dict:
        """Trim project string fields to DB varchar lengths to prevent truncation errors."""
        limits = self._get_projects_varchar_limits()
        if not limits:
            return project_data

        normalized = dict(project_data)
        for key, value in list(normalized.items()):
            if value is None:
                continue
            max_len = limits.get(key)
            if not max_len:
                continue
            if isinstance(value, str) and len(value) > max_len:
                normalized[key] = value[:max_len]
        return normalized

    def convert_bc_to_lead(self, opportunity: Dict) -> Dict:
        """Convert BC opportunity to lead database format."""
        project_data = self.convert_bc_to_project(opportunity)
        lead_status = 'new' if self._is_undecided_opportunity(opportunity) else 'active'

        return {
            'bc_id': project_data['bc_id'],
            'project_number': project_data.get('project_number'),
            'project_name': project_data.get('project_name'),
            'client_name': project_data.get('client_name'),
            'location': project_data.get('location'),
            'location_city': project_data.get('location_city'),
            'location_state': project_data.get('location_state'),
            'estimated_value': project_data.get('estimated_value'),
            'due_date': project_data.get('due_date'),
            'status': lead_status,
            'submission_state': project_data.get('submission_state'),
            'trade': project_data.get('trade'),
            'market_sector': project_data.get('market_sector'),
            'outcome_state': project_data.get('outcome_state'),
            'win_probability': project_data.get('win_probability'),
            'source': project_data.get('source'),
            'external_id': project_data.get('external_id'),
            'project_information': project_data.get('project_information'),
            'additional_info': project_data.get('additional_info'),
            'is_archived': project_data.get('is_archived'),
            'bc_synced_at': project_data.get('bc_synced_at'),
            'project_size': project_data.get('project_size'),
            'invited_at': project_data.get('invited_at'),
            'expected_start_at': project_data.get('expected_start_at'),
            'expected_finish_at': project_data.get('expected_finish_at'),
            'job_walk_at': project_data.get('job_walk_at'),
            'rfis_due_at': project_data.get('rfis_due_at'),
            'created_at': project_data.get('created_at'),
            'updated_at': project_data.get('updated_at'),
        }

    def upsert_lead(self, lead_data: Dict, project_id: Optional[int] = None) -> Tuple[Optional[int], bool]:
        """Insert or update lead in database. Returns (lead_id, was_created)."""
        try:
            conn = self.get_db_connection()
            cursor = conn.cursor()

            cursor.execute("SELECT id FROM leads WHERE bc_id = %s", (lead_data['bc_id'],))
            existing = cursor.fetchone()

            payload = dict(lead_data)
            payload['project_id'] = project_id

            if existing:
                lead_id = existing[0]
                update_fields = []
                values = []

                for key, value in payload.items():
                    if key != 'bc_id':
                        update_fields.append(f"{key} = %s")
                        values.append(value)

                values.append(payload['bc_id'])
                query = f"""
                    UPDATE leads
                    SET {', '.join(update_fields)}
                    WHERE bc_id = %s
                    RETURNING id
                """
                cursor.execute(query, values)
                lead_id = cursor.fetchone()[0]
                conn.commit()
                conn.close()
                logger.info(f"Updated lead {lead_id} for BC ID: {payload['bc_id']}")
                return lead_id, False

            fields = list(payload.keys())
            placeholders = ', '.join(['%s'] * len(fields))
            values = list(payload.values())
            query = f"""
                INSERT INTO leads ({', '.join(fields)})
                VALUES ({placeholders})
                RETURNING id
            """
            cursor.execute(query, values)
            lead_id = cursor.fetchone()[0]
            conn.commit()
            conn.close()
            logger.info(f"🆕 Created new lead {lead_id} for BC ID: {payload['bc_id']}")
            return lead_id, True

        except Exception as e:
            log_database_error("upsert_lead", table="leads", exception=e, data=lead_data)
            logger.error(f"Failed to upsert lead for BC ID {lead_data.get('bc_id')}: {e}")
            return None, False

    def archive_missing_bc_records(self, current_bc_ids: List[str]) -> Dict[str, int]:
        """Archive local BC-linked projects/leads that are no longer returned by BC API."""
        try:
            conn = self.get_db_connection()
            cursor = conn.cursor()

            cursor.execute(
                f"""
                UPDATE projects
                SET
                    is_archived = TRUE,
                    status = CASE WHEN LOWER(COALESCE(status, '')) = 'archived' THEN status ELSE 'archived' END,
                    bc_synced_at = NOW(),
                    updated_at = NOW()
                WHERE bc_id IS NOT NULL
                  AND COALESCE(is_archived, FALSE) = FALSE
                  AND NOT (bc_id = ANY(%s::text[]))
                RETURNING id
                """,
                (current_bc_ids,),
            )
            archived_projects = len(cursor.fetchall())

            cursor.execute(
                f"""
                UPDATE leads
                SET
                    is_archived = TRUE,
                    status = CASE WHEN LOWER(COALESCE(status, '')) = 'archived' THEN status ELSE 'archived' END,
                    bc_synced_at = NOW(),
                    updated_at = NOW()
                WHERE bc_id IS NOT NULL
                  AND COALESCE(is_archived, FALSE) = FALSE
                  AND NOT (bc_id = ANY(%s::text[]))
                RETURNING id
                """,
                (current_bc_ids,),
            )
            archived_leads = len(cursor.fetchall())

            conn.commit()
            conn.close()

            if archived_projects or archived_leads:
                logger.info(
                    f"🗄️ Archived missing BC records: projects={archived_projects}, leads={archived_leads}"
                )

            return {
                'archived_projects': archived_projects,
                'archived_leads': archived_leads,
            }
        except Exception as e:
            logger.error(f"Failed to archive missing BC records: {e}")
            return {
                'archived_projects': 0,
                'archived_leads': 0,
            }
    
    def consolidate_duplicate_projects(self) -> Dict:
        """
        After a BC sync, merge projects that share the same project_name (case-insensitive)
        and are in the 'estimates' stage.  The oldest record (lowest id) becomes the primary;
        all other records contribute their GC / trade info then are deleted.

        Returns a dict with stats: merged_groups, deleted_secondaries.
        """
        stats = {'merged_groups': 0, 'deleted_secondaries': 0}
        try:
            conn = self.get_db_connection()
            cursor = conn.cursor()

            # Find all estimates-stage project names that have more than one row
            cursor.execute(
                """
                SELECT LOWER(TRIM(project_name)) AS norm_name, COUNT(*) AS cnt
                FROM projects
                WHERE project_stage = 'estimates'
                  AND project_name IS NOT NULL
                  AND project_name != ''
                GROUP BY LOWER(TRIM(project_name))
                HAVING COUNT(*) > 1
                """
            )
            dup_names = [row[0] for row in cursor.fetchall()]

            for norm_name in dup_names:
                # Fetch all rows for this name ordered by id (oldest first = primary)
                cursor.execute(
                    """
                                        SELECT id, client_name, NULL::text AS gc_contact_name, trade,
                           gc_contacts, trades
                    FROM projects
                    WHERE LOWER(TRIM(project_name)) = %s
                      AND project_stage = 'estimates'
                    ORDER BY id
                    """,
                    (norm_name,),
                )
                rows = cursor.fetchall()
                if len(rows) < 2:
                    continue

                primary_id = rows[0][0]

                # Collect all GC / trade entries from every row (including primary)
                all_gc_contacts = []
                all_trades = []

                for row_id, client_name, gc_contact_name, trade, gc_contacts_json, trades_json in rows:
                    # Build a GC entry from scalar fields
                    gc_entry = {}
                    if client_name:
                        gc_entry['company'] = client_name
                    if gc_contact_name:
                        gc_entry['contact'] = gc_contact_name
                    if gc_entry:
                        # Avoid duplicates
                        if gc_entry not in all_gc_contacts:
                            all_gc_contacts.append(gc_entry)

                    # Include existing JSONB arrays
                    if gc_contacts_json:
                        existing = gc_contacts_json if isinstance(gc_contacts_json, list) else []
                        for e in existing:
                            if e and e not in all_gc_contacts:
                                all_gc_contacts.append(e)

                    if trade:
                        if trade not in all_trades:
                            all_trades.append(trade)
                    if trades_json:
                        existing_trades = trades_json if isinstance(trades_json, list) else []
                        for t in existing_trades:
                            if t and t not in all_trades:
                                all_trades.append(t)

                # Update primary with merged arrays
                cursor.execute(
                    """
                    UPDATE projects
                    SET gc_contacts = %s::jsonb,
                        trades = %s::jsonb
                    WHERE id = %s
                    """,
                    (json.dumps(all_gc_contacts), json.dumps(all_trades), primary_id),
                )

                # Delete secondaries (cascade handles child rows)
                secondary_ids = [r[0] for r in rows[1:]]
                for sec_id in secondary_ids:
                    # Reassign any child rows referencing secondary before deleting
                    for child_table, fk_col in [
                        ('bc_project_changes', 'project_id'),
                        ('estimates', 'project_id'),
                        ('rfis', 'project_id'),
                        ('submittals', 'project_id'),
                        ('drawings', 'project_id'),
                    ]:
                        try:
                            cursor.execute(
                                f"UPDATE {child_table} SET {fk_col} = %s WHERE {fk_col} = %s",
                                (primary_id, sec_id),
                            )
                        except Exception:
                            pass  # table may not exist – ignore

                    cursor.execute("DELETE FROM projects WHERE id = %s", (sec_id,))
                    stats['deleted_secondaries'] += 1

                stats['merged_groups'] += 1
                logger.info(
                    f"🔀 Consolidated '{norm_name}': primary={primary_id}, "
                    f"removed={secondary_ids}, GCs={all_gc_contacts}, trades={all_trades}"
                )

            conn.commit()
            conn.close()
            logger.info(f"Consolidation complete: {stats}")
        except Exception as e:
            logger.error(f"consolidate_duplicate_projects failed: {e}")

        return stats

    def sync_opportunities(self, sync_type: str = 'scheduled', force_full_sync: bool = False, max_records: Optional[int] = None):
        """Main sync operation"""
        start_time = datetime.now()
        sync_id = self.start_sync_log(sync_type)
        
        if not sync_id:
            logger.error("Failed to start sync operation")
            return {
                'success': False,
                'message': 'Failed to start sync operation',
            }
        
        self.current_sync_id = sync_id
        
        try:
            # Fetch opportunities from BC API
            api_start = datetime.now()
            opportunities = self.fetch_bc_opportunities(
                force_full_sync=force_full_sync or sync_type in {'nightly', 'startup'},
                max_records=max_records,
            )
            api_duration = (datetime.now() - api_start).total_seconds() * 1000
            
            if opportunities is None:
                detailed_message = (self.last_fetch_error or {}).get('message') or 'Failed to fetch opportunities from BC API'
                self.mark_sync_failed(sync_id, detailed_message)
                return {
                    'success': False,
                    'message': detailed_message,
                    'sync_id': sync_id,
                    'error': self.last_fetch_error,
                }

            if not opportunities:
                stats = {
                    'total_opportunities': 0,
                    'new_projects': 0,
                    'updated_projects': 0,
                    'new_leads': 0,
                    'updated_leads': 0,
                    'errors_count': 0,
                    'api_response_time_ms': int(api_duration),
                    'duration_ms': int((datetime.now() - start_time).total_seconds() * 1000),
                }
                self.complete_sync_log(sync_id, stats)
                logger.info("No BC opportunities returned by API")
                return {
                    'success': True,
                    'message': 'No BC opportunities returned by API',
                    'sync_id': sync_id,
                    'data': {
                        'stats': stats,
                    }
                }
            
            # Process each opportunity
            stats = {
                'total_opportunities': len(opportunities),
                'new_projects': 0,
                'updated_projects': 0,
                'new_leads': 0,
                'updated_leads': 0,
                'archived_projects': 0,
                'archived_leads': 0,
                'errors_count': 0,
                'api_response_time_ms': int(api_duration)
            }

            current_bc_ids = [
                str(item.get('id'))
                for item in opportunities
                if isinstance(item, dict) and item.get('id')
            ]
            current_active_bc_ids = [
                str(item.get('id'))
                for item in opportunities
                if isinstance(item, dict) and item.get('id') and self._is_active_bc_opportunity(item)
            ]

            stats['fetched_pages'] = int(getattr(self, 'last_fetch_pages', 0) or 0)
            stats['fetch_truncated'] = bool(getattr(self, 'last_fetch_truncated', False))
            stats['active_bc_ids'] = len(current_active_bc_ids)

            if SYNC_ACCEPTED_ONLY:
                logger.info(f"📥 Syncing accepted BC projects only: states={sorted(ACCEPTED_SUBMISSION_STATES)}")
            if SYNC_UNDECIDED_TO_LEADS:
                logger.info(f"Syncing undecided BC opportunities to leads: states={sorted(UNDECIDED_LEAD_STATES)}")
            
            for opportunity in opportunities:
                try:
                    bc_id = opportunity.get('id')
                    if not bc_id:
                        log_data_quality_issue("unknown", "missing_opportunity_id", issue_details=opportunity)
                        logger.warning("Opportunity missing ID, skipping")
                        stats['errors_count'] += 1
                        continue
                    
                    # Detect changes
                    has_changes, change_info = self.detect_opportunity_changes(bc_id, opportunity)
                    
                    is_accepted = self._is_accepted_opportunity(opportunity)
                    is_undecided = self._is_undecided_opportunity(opportunity)

                    project_id = None
                    if (not SYNC_ACCEPTED_ONLY) or is_accepted:
                        project_data = self.convert_bc_to_project(opportunity)
                        project_id, was_created = self.upsert_project(project_data)

                        if project_id:
                            if was_created:
                                stats['new_projects'] += 1
                                log_project_created(bc_id, project_id, project_data.get('project_name'))
                            else:
                                stats['updated_projects'] += 1
                                changes_count = len(change_info.get('fields_changed', [])) if change_info else 0
                                log_project_updated(bc_id, project_id, changes_count, project_data.get('project_name'))
                        else:
                            stats['errors_count'] += 1

                    if SYNC_UNDECIDED_TO_LEADS and is_undecided:
                        lead_data = self.convert_bc_to_lead(opportunity)
                        lead_id, lead_created = self.upsert_lead(lead_data, project_id=project_id)
                        if lead_id:
                            if lead_created:
                                stats['new_leads'] += 1
                            else:
                                stats['updated_leads'] += 1
                        else:
                            stats['errors_count'] += 1

                    if has_changes and change_info:
                        self.record_opportunity_change(bc_id, project_id, change_info)
                        log_change_tracked(bc_id, change_info.get('change_type', 'updated'), project_id=project_id)

                    data_hash = self.calculate_data_hash(opportunity)
                    self.save_opportunity_snapshot(bc_id, opportunity)
                    log_snapshot_saved(bc_id, data_hash)
                        
                except ValueError as e:
                    # Data validation errors
                    log_sync_error(sync_id, "data_validation", exception=e, 
                                 context={'bc_id': opportunity.get('id'), 'opportunity': opportunity})
                    logger.error(f"Data validation error for opportunity {opportunity.get('id', 'unknown')}: {e}")
                    stats['errors_count'] += 1
                except Exception as e:
                    log_sync_error(sync_id, "opportunity_processing", exception=e, 
                                 context={'bc_id': opportunity.get('id'), 'opportunity': opportunity})
                    logger.error(f"Error processing opportunity {opportunity.get('id', 'unknown')}: {e}")
                    stats['errors_count'] += 1

            # ── Archival reconciliation ─────────────────────────────────────
            # Only reconcile missing records when we fetched the full BC set.
            bc_state_map = {}
            for item in opportunities:
                bid = str(item.get('id') or '')
                if bid:
                    bc_state_map[bid] = self._submission_state(item).upper()

            archived_projects = 0
            archived_leads = 0

            should_reconcile_missing = bool(force_full_sync or sync_type in {'nightly', 'startup'} or not DELTA_SYNC_ENABLED)

            try:
                conn_r = get_db_connection()
                cur_r = conn_r.cursor()

                if should_reconcile_missing:
                    # --- Projects: find those whose bc_id is gone from BC OR whose
                    #     submission_state no longer matches what BC says ------------
                    cur_r.execute("""
                        SELECT id, bc_id, submission_state, project_stage
                        FROM projects
                        WHERE bc_id IS NOT NULL
                          AND is_archived = FALSE
                          AND project_stage = 'estimates'
                    """)
                    for row in cur_r.fetchall():
                        proj_id, bc_id, db_state, _ = row
                        bc_id_str = str(bc_id)
                        if bc_id_str not in bc_state_map:
                            # No longer returned by BC at all → archive it
                            cur_r.execute(
                                "UPDATE projects SET is_archived=TRUE, updated_at=NOW() WHERE id=%s",
                                (proj_id,)
                            )
                            archived_projects += 1
                        else:
                            new_state = bc_state_map[bc_id_str]
                            if new_state != (db_state or '').upper():
                                # State changed in BC → update submission_state and
                                # move to leads if now UNDECIDED, else keep in estimates
                                if new_state in UNDECIDED_LEAD_STATES:
                                    cur_r.execute(
                                        "UPDATE projects SET submission_state=%s, project_stage='leads', updated_at=NOW() WHERE id=%s",
                                        (new_state, proj_id)
                                    )
                                elif new_state not in ACCEPTED_SUBMISSION_STATES:
                                    # DECLINED or other → archive
                                    cur_r.execute(
                                        "UPDATE projects SET submission_state=%s, is_archived=TRUE, updated_at=NOW() WHERE id=%s",
                                        (new_state, proj_id)
                                    )
                                    archived_projects += 1
                                else:
                                    cur_r.execute(
                                        "UPDATE projects SET submission_state=%s, updated_at=NOW() WHERE id=%s",
                                        (new_state, proj_id)
                                    )

                    # --- Leads: find those whose bc_id is gone or state changed ----
                    cur_r.execute("""
                        SELECT id, bc_id, submission_state
                        FROM projects
                        WHERE bc_id IS NOT NULL
                          AND is_archived = FALSE
                          AND project_stage = 'leads'
                    """)
                    for row in cur_r.fetchall():
                        lead_id, bc_id, db_state = row
                        bc_id_str = str(bc_id)
                        if bc_id_str not in bc_state_map:
                            cur_r.execute(
                                "UPDATE projects SET is_archived=TRUE, updated_at=NOW() WHERE id=%s",
                                (lead_id,)
                            )
                            archived_leads += 1
                        else:
                            new_state = bc_state_map[bc_id_str]
                            if new_state != (db_state or '').upper():
                                if new_state in ACCEPTED_SUBMISSION_STATES:
                                    cur_r.execute(
                                        "UPDATE projects SET submission_state=%s, project_stage='estimates', updated_at=NOW() WHERE id=%s",
                                        (new_state, lead_id)
                                    )
                                elif new_state not in UNDECIDED_LEAD_STATES:
                                    cur_r.execute(
                                        "UPDATE projects SET submission_state=%s, is_archived=TRUE, updated_at=NOW() WHERE id=%s",
                                        (new_state, lead_id)
                                    )
                                    archived_leads += 1
                                else:
                                    cur_r.execute(
                                        "UPDATE projects SET submission_state=%s, updated_at=NOW() WHERE id=%s",
                                        (new_state, lead_id)
                                    )

                    conn_r.commit()
                    logger.info(f"Archival reconciliation: {archived_projects} projects archived/moved, {archived_leads} leads archived/moved")
                else:
                    logger.info("Archival reconciliation skipped for delta sync")
                cur_r.close()
                conn_r.close()
            except Exception as rec_err:
                logger.error(f"Archival reconciliation error: {rec_err}")

            stats['archived_projects'] = archived_projects
            stats['archived_leads'] = archived_leads

            # Auto-consolidate duplicate estimate projects created by multiple GC invitations
            consolidation_stats = self.consolidate_duplicate_projects()
            stats['consolidated_groups'] = consolidation_stats.get('merged_groups', 0)
            stats['deleted_duplicates'] = consolidation_stats.get('deleted_secondaries', 0)
            
            # Calculate total duration
            total_duration = (datetime.now() - start_time).total_seconds() * 1000
            stats['duration_ms'] = int(total_duration)
            
            # Complete sync log
            stats['notes'] = json.dumps({
                'new_leads': stats.get('new_leads', 0),
                'updated_leads': stats.get('updated_leads', 0),
                'archived_projects': stats.get('archived_projects', 0),
                'archived_leads': stats.get('archived_leads', 0),
                'sync_accepted_only': SYNC_ACCEPTED_ONLY,
                'sync_undecided_to_leads': SYNC_UNDECIDED_TO_LEADS,
                'fetched_pages': stats.get('fetched_pages', 0),
                'fetch_truncated': stats.get('fetch_truncated', False),
                'active_bc_ids': stats.get('active_bc_ids', 0),
                'archival_reconciliation_enabled': True,
            })
            self.complete_sync_log(sync_id, stats)
            
            # Log successful sync completion
            log_sync_completed(sync_id, stats)
            
            # Update polling config
            self.update_polling_status(True)
            
            logger.info(f"🎉 Sync completed successfully: {stats}")
            
            # Log session summary
            session_summary = get_session_summary()
            logger.info(f"📊 Session summary: {session_summary['session_counters']}")

            return {
                'success': True,
                'message': 'BuildingConnected sync completed',
                'sync_id': sync_id,
                'data': {
                    'stats': stats,
                }
            }
            
        except Exception as e:
            logger.error(f"Sync operation failed: {e}")
            self.mark_sync_failed(sync_id, str(e))
            self.update_polling_status(False)
            return {
                'success': False,
                'message': f'Sync operation failed: {str(e)}',
                'sync_id': sync_id,
            }
        
        finally:
            self.current_sync_id = None
    
    def update_polling_status(self, success: bool):
        """Update polling configuration status"""
        try:
            conn = psycopg2.connect(**DB_CONFIG)
            cursor = conn.cursor()
            
            if success:
                cursor.execute("""
                    UPDATE bc_polling_config 
                    SET last_poll_at = NOW(),
                        next_poll_at = NOW() + INTERVAL '1 minute' * COALESCE(poll_interval_minutes, poll_interval_hours * 60, %s),
                        consecutive_failures = 0,
                        updated_at = NOW()
                """, (POLL_INTERVAL_MINUTES,))
            else:
                cursor.execute("""
                    UPDATE bc_polling_config 
                    SET consecutive_failures = consecutive_failures + 1,
                        updated_at = NOW()
                """)
                
                # Check if we should disable polling due to too many failures
                cursor.execute("SELECT consecutive_failures, max_failures_before_disable FROM bc_polling_config")
                result = cursor.fetchone()
                if result and result[0] >= result[1]:
                    cursor.execute("UPDATE bc_polling_config SET is_enabled = false")
                    logger.warning(f"Polling disabled due to {result[0]} consecutive failures")
            
            conn.commit()
            conn.close()
            
        except Exception as e:
            logger.error(f"Failed to update polling status: {e}")
    
    def is_polling_enabled(self) -> bool:
        """Check if polling is enabled"""
        try:
            conn = psycopg2.connect(**DB_CONFIG)
            cursor = conn.cursor()
            
            cursor.execute("SELECT is_enabled FROM bc_polling_config LIMIT 1")
            result = cursor.fetchone()
            conn.close()
            
            return result[0] if result else False
            
        except Exception as e:
            logger.error(f"Failed to check polling status: {e}")
            return False
    
    def cleanup_old_data(self):
        """Clean up old tracking data"""
        try:
            conn = psycopg2.connect(**DB_CONFIG)
            cursor = conn.cursor()
            
            cursor.execute("SELECT cleanup_bc_old_data()")
            conn.commit()
            conn.close()
            
            logger.info("Cleaned up old BC tracking data")
            
        except Exception as e:
            logger.error(f"Failed to cleanup old data: {e}")
    
    def run_scheduler(self):
        """Run the polling scheduler"""
        logger.info("🚀 Starting BuildingConnected Polling Service")

        if schedule is None:
            raise RuntimeError(
                "The 'schedule' package is required only for the long-running polling service. "
                "Manual syncs can still run without it."
            )
        
        # Set up signal handlers
        signal.signal(signal.SIGINT, self.signal_handler)
        signal.signal(signal.SIGTERM, self.signal_handler)
        
        # Schedule the full sync nightly at midnight
        schedule.every().day.at(BC_NIGHTLY_SYNC_AT).do(self.sync_opportunities, 'nightly', True)
        
        # Schedule daily cleanup at 2 AM
        schedule.every().day.at("02:00").do(self.cleanup_old_data)
        
        # Run initial sync
        logger.info("Running initial sync...")
        self.sync_opportunities('startup', True)
        
        # Main scheduler loop
        while self.is_running:
            try:
                if self.is_polling_enabled():
                    schedule.run_pending()
                else:
                    logger.warning("Polling is disabled, skipping scheduled tasks")
                
                time.sleep(60)  # Check every minute
                
            except KeyboardInterrupt:
                logger.info("Received keyboard interrupt, shutting down...")
                break
            except Exception as e:
                logger.error(f"Error in scheduler loop: {e}")
                time.sleep(300)  # Wait 5 minutes before retrying
        
        logger.info("👋 BuildingConnected Polling Service stopped")

def main():
    """Main entry point"""
    service = BCPollingService()
    
    if len(sys.argv) > 1:
        command = sys.argv[1]
        
        if command == 'sync':
            # Run a single sync operation
            batch_arg = sys.argv[2] if len(sys.argv) > 2 else None
            if batch_arg and batch_arg.strip().lower() in {'all', 'full', 'unlimited'}:
                batch_size = None
            elif batch_arg:
                try:
                    batch_size = max(1, int(batch_arg))
                except ValueError:
                    logger.warning(f"Invalid batch size '{batch_arg}', defaulting to {BC_SYNC_BATCH_SIZE}")
                    batch_size = BC_SYNC_BATCH_SIZE if BC_SYNC_BATCH_SIZE > 0 else None
            else:
                batch_size = BC_SYNC_BATCH_SIZE if BC_SYNC_BATCH_SIZE > 0 else None

            if batch_size:
                logger.info(f"Running manual sync operation in batches of {batch_size} opportunities...")
            else:
                logger.info("Running manual sync operation without a batch limit...")
            service.sync_opportunities('manual', False, batch_size)
            
        elif command == 'cleanup':
            # Run cleanup only
            logger.info("Running data cleanup...")
            service.cleanup_old_data()
            
        elif command == 'status':
            # Show polling status
            enabled = service.is_polling_enabled()
            print(f"Polling enabled: {enabled}")
            
        elif command == 'health':
            # Comprehensive health check
            print("Running BC integration health check...")
            health = check_service_health()
            print(json.dumps(health, indent=2, default=str))
            
        elif command == 'errors':
            # Show recent errors
            hours = int(sys.argv[2]) if len(sys.argv) > 2 else 24
            print(f"� Error summary for last {hours} hours:")
            summary = get_error_summary(hours)
            print(json.dumps(summary, indent=2, default=str))
            
        elif command == 'success':
            # Show recent successes
            hours = int(sys.argv[2]) if len(sys.argv) > 2 else 24
            print(f"🟢 Success summary for last {hours} hours:")
            summary = get_success_summary(hours)
            print(json.dumps(summary, indent=2, default=str))
            
        elif command == 'report':
            # Combined operations report
            hours = int(sys.argv[2]) if len(sys.argv) > 2 else 24
            print(f"📊 Operations Report for last {hours} hours:")
            print("="*50)
            
            error_summary = get_error_summary(hours)
            success_summary = get_success_summary(hours)
            
            total_errors = error_summary.get('total_errors', 0)
            total_successes = success_summary.get('total_successes', 0)
            total_operations = total_errors + total_successes
            
            if total_operations > 0:
                success_rate = (total_successes / total_operations) * 100
                print(f"📈 Success Rate: {success_rate:.1f}%")
                print(f"Successful Operations: {total_successes}")
                print(f"Failed Operations: {total_errors}")
                print(f"📊 Total Operations: {total_operations}")
            else:
                print("No operations found in the specified time period")
            
            print("\n🟢 SUCCESS BREAKDOWN:")
            for success_type in success_summary.get('success_types', []):
                print(f"  {success_type['success_type']}: {success_type['count']}")
            
            print("\n🔴 ERROR BREAKDOWN:")
            for error_type in error_summary.get('error_types', []):
                print(f"  {error_type['error_type']}: {error_type['count']}")
            
            print("\nCURRENT SESSION:")
            session = get_session_summary()
            for key, value in session['session_counters'].items():
                print(f"  {key}: {value}")
        
        elif command == 'session':
            # Current session summary
            print("📊 Current Session Summary:")
            session = get_session_summary()
            print(json.dumps(session, indent=2, default=str))
            
        elif command == 'test-connection':
            # Test BC API connection
            print("🔌 Testing BuildingConnected API connection...")
            try:
                headers = service.get_bc_headers()
                if headers:
                    response = requests.get(
                        'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities',
                        headers=headers,
                        timeout=10
                    )
                    print(f"API Response: {response.status_code}")
                    if response.status_code == 200:
                        data = response.json()
                        print(f"Connection successful! Found {len(data.get('data', []))} opportunities")
                    else:
                        print(f"API Error: {response.text}")
                else:
                    print("No valid authentication token")
            except Exception as e:
                print(f"Connection test failed: {e}")
                
        elif command == 'logs':
            # Show recent log files
            logs_dir = Path("logs")
            if logs_dir.exists():
                print("📝 Available log files:")
                for log_file in logs_dir.glob("*.log"):
                    stat = log_file.stat()
                    size_mb = stat.st_size / (1024 * 1024)
                    modified = datetime.fromtimestamp(stat.st_mtime)
                    print(f"  {log_file.name} - {size_mb:.2f}MB - Modified: {modified}")
            else:
                print("No logs directory found")
                
        elif command == 'monitor':
            # Real-time monitoring mode
            print("👁️ Starting real-time monitoring (Ctrl+C to stop)...")
            try:
                while True:
                    health = check_service_health()
                    status = "🟢" if health['overall_status'] == 'healthy' else "🔴"
                    print(f"\r{status} {datetime.now().strftime('%H:%M:%S')} - Status: {health['overall_status']}", end="")
                    time.sleep(30)
            except KeyboardInterrupt:
                print("\n👋 Monitoring stopped")
                
        else:
            print("""
🔧 BuildingConnected Polling Service

Usage: python bc_polling_service.py [command] [options]

Commands:
  (no command)     Run the automated polling service
  sync            Run a single sync operation  
  cleanup         Clean up old tracking data
  status          Show polling enabled/disabled status
  health          Run comprehensive health check
  errors [hours]  Show error summary (default: 24 hours)
  success [hours] Show success summary (default: 24 hours)
  report [hours]  Show combined operations report (default: 24 hours)
  session         Show current session counters
  test-connection Test BC API connection
  logs            Show available log files
  monitor         Real-time status monitoring

Examples:
  python bc_polling_service.py               # Start service
  python bc_polling_service.py sync          # Manual sync
  python bc_polling_service.py health        # Health check
  python bc_polling_service.py report 48     # Operations report from last 48 hours
  python bc_polling_service.py success 12    # Success summary from last 12 hours
            """)
    else:
        # Run the scheduler
        logger.info("🚀 Starting BuildingConnected Polling Service...")
        logger.info("💡 Use 'python bc_polling_service.py health' to check system status")
        logger.info("💡 Use 'python bc_polling_service.py errors' to view recent errors")
        service.run_scheduler()

if __name__ == "__main__":
    main()
