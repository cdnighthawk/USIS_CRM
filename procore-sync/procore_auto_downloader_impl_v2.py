"""
Robust Procore Auto-Downloader with Authorization Code OAuth Flow
Supports: Drawings, Submittals, RFIs, Specifications
"""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode, urlparse, parse_qs

import httpx
from dotenv import load_dotenv

load_dotenv()

CLI_SCRIPT = Path(__file__).name


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def utc_now_iso() -> str:
    return utc_now().isoformat()


def sanitize_name(value: Optional[str], fallback: str = "unknown") -> str:
    """Sanitize filenames/folder names."""
    if not value:
        return fallback
    clean = re.sub(r"[^a-zA-Z0-9._ -]+", "_", str(value)).strip()
    clean = re.sub(r"\s+", "_", clean)
    return clean[:180] if clean else fallback


def parse_iso(value: Optional[str]) -> Optional[datetime]:
    """Parse ISO 8601 datetime strings."""
    if not value:
        return None
    text = str(value).strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


@dataclass
class Config:
    """Configuration for Procore downloader."""
    client_id: str
    client_secret: str
    environment: str
    base_url: str
    token_url: str
    authorize_url: str
    company_id: Optional[int]
    project_id: Optional[int]
    storage_root: Path
    state_file: Path
    auth_flow: str = "authorization_code"
    redirect_uri: str = "http://localhost:8080/callback"
    token_store_file: Path = Path("./sync_state/procore_oauth_tokens.json")
    timeout_seconds: int = 60
    retries: int = 4
    log_level: str = "INFO"
    crm_sync_enabled: bool = False
    crm_project_id: Optional[int] = None
    crm_db_host: str = "localhost"
    crm_db_port: int = 5432
    crm_db_name: str = "CRM"
    crm_db_user: str = "postgres"
    crm_db_password: str = ""

    @staticmethod
    def from_env() -> "Config":
        """Load configuration from environment variables."""
        client_id = os.getenv("PROCORE_CLIENT_ID", "").strip()
        client_secret = os.getenv("PROCORE_CLIENT_SECRET", "").strip()

        token_store_file = Path(
            os.getenv("PROCORE_TOKEN_STORE_FILE", "./sync_state/procore_oauth_tokens.json")
        ).resolve()

        if (not client_id or not client_secret) and not token_store_file.exists():
            raise ValueError(
                "Missing PROCORE_CLIENT_ID or PROCORE_CLIENT_SECRET, and no token store file found."
            )

        raw_env = os.getenv("PROCORE_ENVIRONMENT", "sandbox").strip().lower()
        environment = "production" if raw_env in {"prod", "production", "live"} else "sandbox"

        default_base_url = "https://api.procore.com" if environment == "production" else "https://sandbox.procore.com"
        default_token_url = "https://login.procore.com/oauth/token" if environment == "production" else "https://sandbox.procore.com/oauth/token"
        default_authorize_url = "https://app.procore.com/oauth/authorize" if environment == "production" else "https://sandbox.procore.com/oauth/authorize"

        base_url = os.getenv("PROCORE_BASE_URL", default_base_url).rstrip("/")
        token_url = os.getenv("PROCORE_TOKEN_URL", default_token_url).strip()
        authorize_url = os.getenv("PROCORE_AUTHORIZE_URL", default_authorize_url).strip()
        if not authorize_url:
            if token_url.endswith("/oauth/token"):
                authorize_url = token_url[:-6] + "authorize"
            else:
                authorize_url = f"{base_url}/oauth/authorize"

        company_raw = os.getenv("PROCORE_COMPANY_ID", "").strip()
        project_raw = os.getenv("PROCORE_PROJECT_ID", "").strip()

        company_id = int(company_raw) if company_raw else None
        project_id = int(project_raw) if project_raw else None

        storage_root = Path(os.getenv("PROCORE_SYNC_ROOT", "./downloads/procore")).resolve()
        state_file = Path(
            os.getenv("PROCORE_SYNC_STATE_FILE", "./sync_state/procore_sync_state.json")
        ).resolve()
        auth_flow = os.getenv("PROCORE_AUTH_FLOW", "authorization_code").strip().lower()
        redirect_uri = os.getenv("PROCORE_REDIRECT_URI", "http://localhost:8080/callback").strip()
        crm_sync_enabled = parse_bool(os.getenv("PROCORE_CRM_SYNC_ENABLED", "false"))
        crm_project_raw = os.getenv("PROCORE_CRM_PROJECT_ID", "").strip()
        crm_project_id = int(crm_project_raw) if crm_project_raw else None
        crm_db_host = os.getenv("PROCORE_CRM_DB_HOST", os.getenv("DB_HOST", "localhost")).strip() or "localhost"
        crm_db_port = int(os.getenv("PROCORE_CRM_DB_PORT", os.getenv("DB_PORT", "5432")))
        crm_db_name = os.getenv("PROCORE_CRM_DB_NAME", os.getenv("DB_NAME", "CRM")).strip() or "CRM"
        crm_db_user = os.getenv("PROCORE_CRM_DB_USER", os.getenv("DB_USER", "postgres")).strip() or "postgres"
        crm_db_password = os.getenv("PROCORE_CRM_DB_PASSWORD", os.getenv("DB_PASSWORD", "Cosette1!2")).strip()

        return Config(
            client_id=client_id,
            client_secret=client_secret,
            environment=environment,
            base_url=base_url,
            token_url=token_url,
            authorize_url=authorize_url,
            company_id=company_id,
            project_id=project_id,
            storage_root=storage_root,
            state_file=state_file,
            auth_flow=auth_flow,
            redirect_uri=redirect_uri,
            token_store_file=token_store_file,
            timeout_seconds=int(os.getenv("PROCORE_SYNC_TIMEOUT_SECONDS", "60")),
            retries=int(os.getenv("PROCORE_SYNC_RETRIES", "4")),
            log_level=os.getenv("LOG_LEVEL", "INFO").upper(),
            crm_sync_enabled=crm_sync_enabled,
            crm_project_id=crm_project_id,
            crm_db_host=crm_db_host,
            crm_db_port=crm_db_port,
            crm_db_name=crm_db_name,
            crm_db_user=crm_db_user,
            crm_db_password=crm_db_password,
        )


class StateStore:
    """Manages incremental sync state per project/tool."""
    def __init__(self, state_file: Path):
        self.state_file = state_file
        self.state_file.parent.mkdir(parents=True, exist_ok=True)
        if not self.state_file.exists():
            self.save({"projects": {}})

    def load(self) -> Dict[str, Any]:
        try:
            return json.loads(self.state_file.read_text(encoding="utf-8"))
        except Exception:
            return {"projects": {}}

    def save(self, data: Dict[str, Any]) -> None:
        self.state_file.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def get_tool_since(self, project_id: int, tool: str) -> Optional[str]:
        data = self.load()
        return data.get("projects", {}).get(str(project_id), {}).get(tool, {}).get("last_sync")

    def set_tool_sync(self, project_id: int, tool: str, timestamp_iso: str) -> None:
        data = self.load()
        project_block = data.setdefault("projects", {}).setdefault(str(project_id), {})
        project_block.setdefault(tool, {})["last_sync"] = timestamp_iso
        self.save(data)

    def get_meta(self, key: str, default: Any = None) -> Any:
        data = self.load()
        return data.get("meta", {}).get(key, default)

    def set_meta(self, key: str, value: Any) -> None:
        data = self.load()
        data.setdefault("meta", {})[key] = value
        self.save(data)


class ProcoreAutoDownloader:
    """Main downloader managing OAuth tokens and syncing all tools."""
    def __init__(self, config: Config):
        self.cfg = config
        self.logger = logging.getLogger("procore_auto_downloader")
        self.token: Optional[str] = None
        self.refresh_token: Optional[str] = None
        self.token_expires_at: Optional[datetime] = None
        self.state = StateStore(config.state_file)

        self.company_id: Optional[int] = config.company_id
        self._company_header_enabled: bool = bool(config.company_id)
        self._project_cache: Dict[int, Dict[str, Any]] = {}
        self._crm_conn = None
        self._load_token_store()

    def _get_crm_connection(self):
        """Lazily open CRM PostgreSQL connection."""
        if self._crm_conn is not None:
            try:
                self._crm_conn.cursor().close()
                return self._crm_conn
            except Exception:
                self._crm_conn = None

        import psycopg2  # type: ignore

        self._crm_conn = psycopg2.connect(
            host=self.cfg.crm_db_host,
            port=self.cfg.crm_db_port,
            dbname=self.cfg.crm_db_name,
            user=self.cfg.crm_db_user,
            password=self.cfg.crm_db_password,
        )
        self._crm_conn.autocommit = False
        return self._crm_conn

    def _upsert_drawing_to_crm(
        self,
        crm_project_id: int,
        sheet_number: str,
        title: str,
        revision: str,
        discipline: str,
        drawing_set: str,
        file_path: Path,
        date_authorized: Optional[str] = None,
        date_received: Optional[str] = None,
    ) -> None:
        """Insert/update drawing row in CRM drawings table."""
        conn = self._get_crm_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO drawings (
                    project_id,
                    sheet_number,
                    title,
                    revision,
                    discipline,
                    drawing_set,
                    file_path,
                    status,
                    date_authorized,
                    date_received,
                    uploaded_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::timestamp, %s::timestamp, NOW())
                ON CONFLICT (project_id, sheet_number)
                DO UPDATE SET
                    title = EXCLUDED.title,
                    revision = EXCLUDED.revision,
                    discipline = EXCLUDED.discipline,
                    drawing_set = EXCLUDED.drawing_set,
                    file_path = EXCLUDED.file_path,
                    status = EXCLUDED.status,
                    date_authorized = COALESCE(EXCLUDED.date_authorized, drawings.date_authorized),
                    date_received = COALESCE(EXCLUDED.date_received, drawings.date_received),
                    uploaded_at = NOW()
                ''',
                (
                    crm_project_id,
                    sheet_number,
                    title,
                    revision,
                    discipline,
                    drawing_set,
                    str(file_path.resolve()),
                    "Published",
                    date_authorized,
                    date_received,
                ),
            )
        conn.commit()

    def _ensure_crm_project_mapping_columns(self) -> None:
        """Ensure columns/indexes used for Procore↔CRM project alignment exist."""
        conn = self._get_crm_connection()
        with conn.cursor() as cur:
            cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS procore_project_id BIGINT")
            cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS procore_company_id BIGINT")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_projects_procore_project_id ON projects(procore_project_id)")
        conn.commit()

    def _resolve_crm_project_id_for_procore(
        self,
        procore_project_id: int,
        project_name: Optional[str],
        project_number: Optional[str],
    ) -> Optional[int]:
        """Resolve CRM project using explicit persisted linkage first, then active-project fallbacks."""
        self._ensure_crm_project_mapping_columns()
        conn = self._get_crm_connection()
        with conn.cursor() as cur:
            # 1) Canonical persisted link
            cur.execute(
                "SELECT id FROM projects WHERE procore_project_id = %s ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
                (procore_project_id,),
            )
            row = cur.fetchone()
            if row:
                return int(row[0])

            # 2) Backward compatibility: old link in external_id for source=procore
            cur.execute(
                """
                SELECT id
                FROM projects
                WHERE external_id = %s
                  AND COALESCE(source, '') = 'procore'
                ORDER BY updated_at DESC NULLS LAST, id DESC
                LIMIT 1
                """,
                (str(procore_project_id),),
            )
            row = cur.fetchone()
            if row:
                return int(row[0])

            # 3) Active project fallback by project_number
            if project_number:
                cur.execute(
                    """
                    SELECT id
                    FROM projects
                    WHERE project_number = %s
                      AND COALESCE(project_stage, '') = 'active'
                    ORDER BY updated_at DESC NULLS LAST, id DESC
                    LIMIT 2
                    """,
                    (project_number,),
                )
                rows = cur.fetchall()
                if len(rows) == 1:
                    return int(rows[0][0])

            # 4) Active project fallback by exact project_name
            if project_name:
                cur.execute(
                    """
                    SELECT id
                    FROM projects
                    WHERE LOWER(TRIM(project_name)) = LOWER(TRIM(%s))
                      AND COALESCE(project_stage, '') = 'active'
                    ORDER BY updated_at DESC NULLS LAST, id DESC
                    LIMIT 2
                    """,
                    (project_name,),
                )
                rows = cur.fetchall()
                if len(rows) == 1:
                    return int(rows[0][0])

        return None

    def _link_procore_to_crm_project(self, procore_project_id: int, crm_project_id: int) -> None:
        """Persist canonical project linkage so future syncs don't rely on heuristics."""
        self._ensure_crm_project_mapping_columns()
        conn = self._get_crm_connection()
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE projects
                SET procore_project_id = %s,
                    procore_company_id = COALESCE(%s, procore_company_id),
                    updated_at = NOW()
                WHERE id = %s
                """,
                (procore_project_id, self.company_id, crm_project_id),
            )
        conn.commit()

    def close(self) -> None:
        """Cleanup resources."""
        if self._crm_conn is not None:
            try:
                self._crm_conn.close()
            except Exception:
                pass
            finally:
                self._crm_conn = None

    def _load_token_store(self) -> None:
        """Load cached tokens from disk."""
        path = self.cfg.token_store_file
        if not path.exists():
            return
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            self.token = data.get("access_token")
            self.refresh_token = data.get("refresh_token")
            self.token_expires_at = parse_iso(data.get("expires_at"))
            if data.get("company_id") and self.company_id is None:
                self.company_id = int(data["company_id"])
                self._company_header_enabled = True
        except Exception as exc:
            self.logger.warning("Could not read token store", extra={"path": str(path), "error": str(exc)})

    def _save_token_store(self) -> None:
        """Save tokens to disk with security warning."""
        path = self.cfg.token_store_file
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "access_token": self.token,
            "refresh_token": self.refresh_token,
            "expires_at": self.token_expires_at.isoformat() if self.token_expires_at else None,
            "company_id": self.company_id,
            "updated_at": utc_now_iso(),
        }
        path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        # Security notice
        if self.refresh_token:
            self.logger.warning(
                "Token store contains sensitive refresh_token in plain JSON. "
                "In production, encrypt this file or use a secure vault.",
                extra={"path": str(path)}
            )

    def build_authorization_url(self, state: str = "procore-sync") -> str:
        """Build OAuth authorization URL for user to visit."""
        auth_base = self.cfg.authorize_url
        query = urlencode(
            {
                "response_type": "code",
                "client_id": self.cfg.client_id,
                "redirect_uri": self.cfg.redirect_uri,
                "state": state,
            }
        )
        return f"{auth_base}?{query}"

    @staticmethod
    def extract_authorization_code(raw: str) -> str:
        """Extract authorization code from raw code or full redirect URL.
        
        Intelligently handles:
        - Raw code: "abc123xyz"
        - Full URL: "http://localhost:8080/callback?code=abc123xyz&state=..."
        - Encoded URL: "http://localhost:8080/callback?code=abc123xyz%26extra"
        """
        value = raw.strip()
        # Try parsing as URL first
        if "code=" in value:
            parsed = urlparse(value)
            code = parse_qs(parsed.query).get("code", [""])[0]
            if code:
                return code
        # If no URL query, check if it's a raw code or encoded code
        if "=" not in value and "&" not in value and "?" not in value:
            # Looks like raw code
            return value
        # Last resort: try regex to extract code
        match = re.search(r'code=([^&\s"\']+)', value)
        if match:
            return match.group(1)
        return value

    async def exchange_code_for_tokens(self, code_or_redirect_url: str, silent: bool = False) -> bool:
        """Exchange authorization code for access_token and refresh_token.
        
        Args:
            code_or_redirect_url: Raw code or full redirect URL
            silent: If False, print success/failure messages
            
        Returns:
            True if successful, False otherwise
            
        Raises:
            RuntimeError: if code is empty or exchange fails
        """
        code = self.extract_authorization_code(code_or_redirect_url)
        if not code:
            raise RuntimeError("Authorization code is empty.")

        async with httpx.AsyncClient(timeout=self.cfg.timeout_seconds) as client:
            try:
                response = await client.post(
                    self.cfg.token_url,
                    data={
                        "grant_type": "authorization_code",
                        "code": code,
                        "client_id": self.cfg.client_id,
                        "client_secret": self.cfg.client_secret,
                        "redirect_uri": self.cfg.redirect_uri,
                    },
                )
                response.raise_for_status()
                payload = response.json()
            except httpx.HTTPStatusError as e:
                # Parse OAuth error responses with helpful messages
                try:
                    error_data = e.response.json()
                    error = error_data.get("error", "unknown_error")
                    error_description = error_data.get("error_description", "No details")
                    if error == "invalid_grant":
                        msg = (
                            f"❌ Authorization code invalid or expired: {error_description}\n"
                            "   → Generate a new authorization URL and try again"
                        )
                    elif error == "redirect_uri_mismatch":
                        msg = (
                            f"❌ Redirect URI mismatch: {error_description}\n"
                            f"   → Expected: {self.cfg.redirect_uri}\n"
                            "   → Check PROCORE_REDIRECT_URI in .env"
                        )
                    elif error == "invalid_client":
                        msg = (
                            f"❌ Invalid client credentials: {error_description}\n"
                            "   → Check PROCORE_CLIENT_ID and PROCORE_CLIENT_SECRET in .env"
                        )
                    else:
                        msg = f"❌ OAuth error {error}: {error_description}"
                    if not silent:
                        print(f"\n{msg}\n")
                    raise RuntimeError(msg)
                except (json.JSONDecodeError, KeyError):
                    msg = f"❌ Token exchange failed: {e.response.status_code} {e.response.text}"
                    if not silent:
                        print(f"\n{msg}\n")
                    raise RuntimeError(msg)

        self.token = payload.get("access_token")
        self.refresh_token = payload.get("refresh_token")
        expires_in = int(payload.get("expires_in", 3600))
        self.token_expires_at = utc_now() + timedelta(seconds=max(60, expires_in - 120))
        self._save_token_store()
        
        if not silent:
            print("\n" + "="*80)
            print("✅ Successfully exchanged code for tokens!")
            print("="*80)
            print(f"Access token expires: {self.token_expires_at.strftime('%Y-%m-%d %H:%M:%S')} UTC")
            print(f"Refresh token stored: {self.refresh_token is not None}")
            print(f"Token store: {self.cfg.token_store_file}")
            print("\n📋 Next steps:")
            print(f"  1. List your projects:  python {CLI_SCRIPT} projects")
            print(f"  2. Test connectivity:   python {CLI_SCRIPT} bootstrap --project-id <ID>")
            print(f"  3. Start syncing:       python {CLI_SCRIPT} sync --project-id <ID>")
            print("="*80 + "\n")
        
        self.logger.info("Authorization code exchanged successfully")
        return True

    async def refresh_access_token(self) -> str:
        """Refresh access_token using refresh_token."""
        if not self.refresh_token:
            raise RuntimeError("Refresh token not available.")

        async with httpx.AsyncClient(timeout=self.cfg.timeout_seconds) as client:
            response = await client.post(
                self.cfg.token_url,
                data={
                    "grant_type": "refresh_token",
                    "refresh_token": self.refresh_token,
                    "client_id": self.cfg.client_id,
                    "client_secret": self.cfg.client_secret,
                },
            )
            response.raise_for_status()
            payload = response.json()

        self.token = payload.get("access_token")
        self.refresh_token = payload.get("refresh_token") or self.refresh_token
        expires_in = int(payload.get("expires_in", 3600))
        self.token_expires_at = utc_now() + timedelta(seconds=max(60, expires_in - 120))
        self._save_token_store()
        self.logger.debug("Access token refreshed")
        return self.token

    async def ensure_token(self, force_refresh: bool = False) -> str:
        """Ensure valid token is available; refresh if needed."""
        now = utc_now()
        if (
            not force_refresh
            and self.token
            and self.token_expires_at
            and now < self.token_expires_at
        ):
            return self.token

        if self.cfg.auth_flow == "authorization_code":
            if self.refresh_token:
                return await self.refresh_access_token()

            auth_url = self.build_authorization_url()
            error_msg = (
                "❌ No refresh token available. Authorization required.\n"
                f"   → Run: python {CLI_SCRIPT} authorize --force\n"
                f"   → Or visit: {auth_url}"
            )
            self.logger.error("No refresh token available")
            raise RuntimeError(error_msg)

        # Fallback: Client Credentials
        payload: Optional[Dict[str, Any]] = None
        async with httpx.AsyncClient(timeout=self.cfg.timeout_seconds) as client:
            # Try body-param first
            response = await client.post(
                self.cfg.token_url,
                data={
                    "grant_type": "client_credentials",
                    "client_id": self.cfg.client_id,
                    "client_secret": self.cfg.client_secret,
                },
            )

            if response.status_code == 401:
                # Try HTTP Basic Auth
                response = await client.post(
                    self.cfg.token_url,
                    data={"grant_type": "client_credentials"},
                    auth=(self.cfg.client_id, self.cfg.client_secret),
                )

            response.raise_for_status()
            payload = response.json()

        self.token = payload["access_token"]
        expires_in = int(payload.get("expires_in", 3600))
        self.token_expires_at = utc_now() + timedelta(seconds=max(60, expires_in - 120))
        self._save_token_store()
        self.logger.info("Token acquired", extra={"expires_in": expires_in})
        return self.token

    def _build_headers(self, token: str) -> Dict[str, str]:
        """Build HTTP headers with Authorization and Company ID."""
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        if self.company_id is not None:
            headers["Procore-Company-Id"] = str(self.company_id)
        return headers

    async def _request(
        self,
        method: str,
        path_or_url: str,
        *,
        params: Optional[Dict[str, Any]] = None,
        is_absolute_url: bool = False,
        stream_to_file: Optional[Path] = None,
        include_company_header: bool = True,
    ) -> Any:
        """Make HTTP request with retry logic and auto-refresh."""
        url = path_or_url if is_absolute_url else f"{self.cfg.base_url}{path_or_url}"

        for attempt in range(1, self.cfg.retries + 2):
            token = await self.ensure_token(force_refresh=False)
            headers = self._build_headers(token)
            if not include_company_header:
                headers.pop("Procore-Company-Id", None)

            try:
                async with httpx.AsyncClient(timeout=self.cfg.timeout_seconds, follow_redirects=True) as client:
                    if stream_to_file:
                        async with client.stream(method, url, headers=headers, params=params) as response:
                            if response.status_code == 401 and attempt < self.cfg.retries + 1:
                                await self.ensure_token(force_refresh=True)
                                continue

                            if response.status_code in {429, 500, 502, 503, 504} and attempt < self.cfg.retries + 1:
                                retry_after = response.headers.get("Retry-After")
                                wait_s = int(retry_after) if retry_after and retry_after.isdigit() else (2**attempt)
                                self.logger.debug("Retryable status", extra={"status": response.status_code, "wait": wait_s})
                                await asyncio.sleep(wait_s)
                                continue

                            response.raise_for_status()
                            stream_to_file.parent.mkdir(parents=True, exist_ok=True)
                            with stream_to_file.open("wb") as f:
                                async for chunk in response.aiter_bytes():
                                    f.write(chunk)
                            return {"ok": True, "path": str(stream_to_file)}

                    response = await client.request(method, url, headers=headers, params=params)
                    if response.status_code == 401 and attempt < self.cfg.retries + 1:
                        await self.ensure_token(force_refresh=True)
                        continue

                    if response.status_code in {429, 500, 502, 503, 504} and attempt < self.cfg.retries + 1:
                        retry_after = response.headers.get("Retry-After")
                        wait_s = int(retry_after) if retry_after and retry_after.isdigit() else (2**attempt)
                        self.logger.debug("Retryable status", extra={"status": response.status_code, "wait": wait_s})
                        await asyncio.sleep(wait_s)
                        continue

                    response.raise_for_status()
                    if "application/json" in response.headers.get("content-type", ""):
                        return response.json()
                    return response.content

            except httpx.HTTPError as exc:
                if isinstance(exc, httpx.HTTPStatusError):
                    status_code = exc.response.status_code
                    # Do not retry non-retryable client errors (e.g., 400/403/404)
                    if status_code not in {401, 429} and 400 <= status_code < 500:
                        raise RuntimeError(f"Request failed ({method} {url}): {exc}") from exc
                if attempt >= self.cfg.retries + 1:
                    raise RuntimeError(f"Request failed ({method} {url}): {exc}") from exc
                await asyncio.sleep(2**attempt)

        raise RuntimeError(f"Request failed after retries: {method} {url}")

    async def get_paginated(self, endpoint: str, params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        """Get paginated results (100 per page)."""
        merged = dict(params or {})
        records: List[Dict[str, Any]] = []
        page = 1
        while True:
            merged["page"] = page
            merged["per_page"] = 100
            data = await self._request("GET", endpoint, params=merged, include_company_header=self._company_header_enabled)
            if isinstance(data, dict) and isinstance(data.get("data"), list):
                data = data["data"]
            elif isinstance(data, dict):
                data = [data]
            elif not isinstance(data, list):
                data = []
            if not data:
                break
            records.extend(data)
            if len(data) < 100:
                break
            page += 1
        return records

    async def get_paginated_no_company(self, endpoint: str, params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        """Get paginated results without company header."""
        merged = dict(params or {})
        records: List[Dict[str, Any]] = []
        page = 1
        while True:
            merged["page"] = page
            merged["per_page"] = 100
            data = await self._request("GET", endpoint, params=merged, include_company_header=False)
            if isinstance(data, dict) and isinstance(data.get("data"), list):
                data = data["data"]
            elif isinstance(data, dict):
                data = [data]
            elif not isinstance(data, list):
                data = []
            if not data:
                break
            records.extend(data)
            if len(data) < 100:
                break
            page += 1
        return records

    async def ensure_company_id(self) -> int:
        """Auto-detect company ID from first available company."""
        if self.company_id is not None:
            self._company_header_enabled = True
            return self.company_id

        companies = await self.get_paginated_no_company("/rest/v1.0/companies")
        if not companies:
            raise RuntimeError("No companies available.")
        self.company_id = int(companies[0]["id"])
        self._company_header_enabled = True
        return self.company_id

    async def list_companies(self) -> List[Dict[str, Any]]:
        """List available companies."""
        if self.company_id is None:
            return await self.get_paginated_no_company("/rest/v1.0/companies")
        return await self.get_paginated("/rest/v1.0/companies")

    async def list_projects(self, company_id: Optional[int] = None) -> List[Dict[str, Any]]:
        """List projects in company."""
        cid = company_id or await self.ensure_company_id()
        projects = await self.get_paginated("/rest/v1.0/projects", params={"company_id": cid})
        for project in projects:
            pid = project.get("id")
            if isinstance(pid, int):
                self._project_cache[pid] = project
        return projects

    async def get_project(self, project_id: int) -> Dict[str, Any]:
        """Get single project by ID."""
        if project_id in self._project_cache:
            return self._project_cache[project_id]
        for project in await self.list_projects():
            if project.get("id") == project_id:
                self._project_cache[project_id] = project
                return project
        detail = await self._request("GET", f"/rest/v1.0/projects/{project_id}", include_company_header=True)
        if isinstance(detail, dict):
            self._project_cache[project_id] = detail
            return detail
        raise RuntimeError(f"Project {project_id} not found")

    def tool_root(self, project_name: str, tool_name: str) -> Path:
        """Get storage path for tool."""
        return self.cfg.storage_root / sanitize_name(project_name, "project") / tool_name

    @staticmethod
    def is_up_to_date(path: Path, remote_dt: Optional[datetime]) -> bool:
        """Check if local file is newer than or equal to remote."""
        if not path.exists():
            return False
        if remote_dt is None:
            return True
        local_dt = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc)
        return local_dt >= remote_dt

    @staticmethod
    def set_mtime(path: Path, remote_dt: Optional[datetime]) -> None:
        """Set file mtime to match remote."""
        if not path.exists() or remote_dt is None:
            return
        ts = remote_dt.timestamp()
        os.utime(path, (ts, ts))

    async def download_file(self, url: str, destination: Path, remote_dt: Optional[datetime], ctx: Dict[str, Any]) -> str:
        """Download file with smart skip and auth headers."""
        if self.is_up_to_date(destination, remote_dt):
            self.logger.debug("skip", extra={**ctx, "path": str(destination)})
            return "skipped"
        try:
            await self._request("GET", url, is_absolute_url=True, stream_to_file=destination, include_company_header=True)
            self.set_mtime(destination, remote_dt)
            self.logger.info("downloaded", extra={**ctx, "path": str(destination)})
            return "downloaded"
        except Exception as exc:
            self.logger.error("download failed", extra={**ctx, "error": str(exc), "url": url})
            return "failed"

    async def bootstrap_test(self, project_id: Optional[int]) -> None:
        """Test connectivity and download first drawing."""
        await self.ensure_token()
        await self.ensure_company_id()

        companies = await self.list_companies()
        self.logger.info("companies found", extra={"count": len(companies)})
        projects = await self.list_projects(self.company_id)
        self.logger.info("projects found", extra={"count": len(projects)})

        chosen = project_id or self.cfg.project_id or (projects[0].get("id") if projects else None)
        if chosen:
            await self.sync_drawings(int(chosen), only_first_pdf=True)

    async def sync_drawings(
        self,
        project_id: int,
        only_first_pdf: bool = False,
        crm_project_id: Optional[int] = None,
    ) -> Dict[str, int]:
        """Sync drawings: drawing_sets → current_revisions → pdf_url."""
        tool = "drawings"
        since_iso = self.state.get_tool_since(project_id, tool)
        since_dt = parse_iso(since_iso)
        effective_crm_project_id = crm_project_id or self.cfg.crm_project_id

        await self.ensure_company_id()
        project = await self.get_project(project_id)
        project_name = project.get("name") or str(project_id)
        project_number = str(project.get("project_number") or project.get("number") or "").strip() or None

        if self.cfg.crm_sync_enabled and not effective_crm_project_id:
            try:
                effective_crm_project_id = self._resolve_crm_project_id_for_procore(
                    project_id,
                    project_name,
                    project_number,
                )
                if effective_crm_project_id:
                    self.logger.info(
                        "resolved CRM project mapping",
                        extra={
                            "procore_project_id": project_id,
                            "crm_project_id": effective_crm_project_id,
                            "project_name": project_name,
                            "project_number": project_number,
                        },
                    )
            except Exception as map_exc:
                self.logger.warning(
                    "failed to resolve CRM project mapping",
                    extra={"procore_project_id": project_id, "error": str(map_exc)},
                )

        if self.cfg.crm_sync_enabled and effective_crm_project_id:
            try:
                self._link_procore_to_crm_project(project_id, effective_crm_project_id)
            except Exception as link_exc:
                self.logger.warning(
                    "failed to persist Procore↔CRM project mapping",
                    extra={
                        "procore_project_id": project_id,
                        "crm_project_id": effective_crm_project_id,
                        "error": str(link_exc),
                    },
                )
        elif self.cfg.crm_sync_enabled:
            self.logger.warning(
                "CRM sync enabled but no CRM project mapping resolved; pass --crm-project-id or set PROCORE_CRM_PROJECT_ID",
                extra={"procore_project_id": project_id, "project_name": project_name, "project_number": project_number},
            )

        found = downloaded = skipped = failed = 0

        params = {"updated_at_after": since_iso} if since_iso else {}
        sets = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/drawing_sets", params=params)

        for drawing_set in sets:
            set_id = drawing_set.get("id")
            set_name_raw = drawing_set.get("name") or "Drawing Set"
            set_name = sanitize_name(set_name_raw, "DrawingSet")
            if not set_id:
                continue

            try:
                # Primary: current_revisions endpoint
                revisions = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/drawing_sets/{set_id}/current_revisions")
            except Exception as e:
                # Fallback: drawings endpoint with current_revision
                self.logger.debug("current_revisions failed, falling back", extra={"error": str(e)})
                revisions = []
                try:
                    drawings = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/drawing_sets/{set_id}/drawings", params=params)
                    for drawing in drawings:
                        cur = drawing.get("current_revision") or {}
                        merged = {**drawing, **cur}
                        merged["drawing_number"] = drawing.get("number")
                        revisions.append(merged)
                except Exception as e2:
                    self.logger.warning(
                        "drawings fallback endpoint unavailable; skipping drawing set",
                        extra={"set_id": set_id, "error": str(e2)}
                    )
                    continue

            for rev in revisions:
                found += 1
                # Try pdf_url first, fallback to attachments
                pdf_url = rev.get("pdf_url")
                if not pdf_url:
                    attachments = rev.get("attachments") or []
                    for att in attachments:
                        if att.get("content_type") == "application/pdf":
                            pdf_url = att.get("url") or att.get("download_url")
                            break
                if not pdf_url:
                    self.logger.debug("no pdf found", extra={"set_id": set_id, "rev_id": rev.get("id")})
                    continue

                drawing_number = sanitize_name(rev.get("drawing_number") or rev.get("number"), "Drawing")
                revision_number = sanitize_name(str(rev.get("revision_number") or rev.get("revision") or "0"), "0")
                updated = parse_iso(rev.get("updated_at") or rev.get("created_at")) or since_dt
                file_name = f"{drawing_number}_Rev{revision_number}.pdf"
                target = self.tool_root(project_name, "Drawings") / set_name / file_name

                status = await self.download_file(
                    pdf_url, target, updated,
                    {"tool": tool, "project_id": project_id, "drawing": drawing_number}
                )

                if (
                    self.cfg.crm_sync_enabled
                    and effective_crm_project_id
                    and status in {"downloaded", "skipped"}
                    and target.exists()
                ):
                    try:
                        self._upsert_drawing_to_crm(
                            crm_project_id=effective_crm_project_id,
                            sheet_number=drawing_number,
                            title=(rev.get("title") or rev.get("name") or drawing_number),
                            revision=revision_number,
                            discipline=(rev.get("discipline") or "General"),
                            drawing_set=set_name_raw,
                            file_path=target,
                            date_authorized=rev.get("date_authorized") or rev.get("authorized_at"),
                            date_received=rev.get("date_received") or rev.get("received_at"),
                        )
                    except Exception as crm_exc:
                        self.logger.warning(
                            "CRM upsert failed for drawing",
                            extra={
                                "project_id": project_id,
                                "crm_project_id": effective_crm_project_id,
                                "drawing": drawing_number,
                                "error": str(crm_exc),
                            },
                        )

                if status == "downloaded":
                    downloaded += 1
                elif status == "skipped":
                    skipped += 1
                else:
                    failed += 1

                if only_first_pdf and status in {"downloaded", "skipped"}:
                    self.state.set_tool_sync(project_id, tool, utc_now_iso())
                    return {"found": found, "downloaded": downloaded, "skipped": skipped, "failed": failed}

        self.state.set_tool_sync(project_id, tool, utc_now_iso())
        return {"found": found, "downloaded": downloaded, "skipped": skipped, "failed": failed}

    async def sync_submittals(self, project_id: int) -> Dict[str, int]:
        """Sync submittals with official PDF and attachments."""
        tool = "submittals"
        since_iso = self.state.get_tool_since(project_id, tool)

        await self.ensure_company_id()
        project = await self.get_project(project_id)
        project_name = project.get("name") or str(project_id)

        found = downloaded = skipped = failed = 0
        params = {"updated_at_after": since_iso} if since_iso else {}
        submittals = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/submittals", params=params)

        # Get attachments with markup if available
        markup_by_submittal: Dict[str, List[Dict[str, Any]]] = {}
        try:
            markup_items = await self.get_paginated(
                f"/rest/v1.1/projects/{project_id}/submittals/attachments_with_markup",
                params=params
            )
            for item in markup_items:
                sid = str(item.get("submittal_id") or item.get("submittal", {}).get("id") or "")
                if sid:
                    markup_by_submittal.setdefault(sid, []).append(item)
        except Exception as exc:
            self.logger.debug("attachments_with_markup unavailable", extra={"error": str(exc)})

        for sub in submittals:
            found += 1
            sub_id = sub.get("id")
            sub_no = sanitize_name(str(sub.get("number") or sub_id), "Submittal")
            sub_title = sanitize_name(sub.get("title"), "Untitled")
            sub_dt = parse_iso(sub.get("updated_at") or sub.get("created_at"))
            folder = self.tool_root(project_name, "Submittals") / f"{sub_no}_{sub_title}"

            # Download official PDF if available
            official_pdf = sub.get("pdf_url")
            if official_pdf:
                status = await self.download_file(
                    official_pdf, folder / f"{sub_no}_Official.pdf", sub_dt,
                    {"tool": tool, "project_id": project_id, "submittal_id": sub_id, "type": "official_pdf"}
                )
                if status == "downloaded":
                    downloaded += 1
                elif status == "skipped":
                    skipped += 1
                else:
                    failed += 1

            # Download attachments
            attachments = [*(sub.get("attachments") or []), *markup_by_submittal.get(str(sub_id), [])]
            for att in attachments:
                url = att.get("url") or att.get("download_url") or att.get("pdf_url")
                if not url:
                    continue
                filename = sanitize_name(att.get("filename") or f"attachment_{att.get('id', 'x')}")
                att_dt = parse_iso(att.get("updated_at") or att.get("created_at")) or sub_dt
                status = await self.download_file(
                    url, folder / filename, att_dt,
                    {"tool": tool, "project_id": project_id, "submittal_id": sub_id, "attachment": filename}
                )
                if status == "downloaded":
                    downloaded += 1
                elif status == "skipped":
                    skipped += 1
                else:
                    failed += 1

        self.state.set_tool_sync(project_id, tool, utc_now_iso())
        return {"found": found, "downloaded": downloaded, "skipped": skipped, "failed": failed}

    async def _rfi_detail(self, project_id: int, rfi_id: int) -> Dict[str, Any]:
        """Get RFI detail."""
        return await self._request("GET", f"/rest/v1.0/projects/{project_id}/rfis/{rfi_id}", include_company_header=True)

    async def _resolve_prostore_url(self, project_id: int, file_id: Any) -> Optional[str]:
        """Resolve Prostore file URL."""
        for endpoint in [f"/rest/v1.0/projects/{project_id}/files/{file_id}", f"/rest/v1.0/files/{file_id}"]:
            try:
                payload = await self._request("GET", endpoint, include_company_header=True)
                if isinstance(payload, dict):
                    return payload.get("url") or payload.get("download_url") or payload.get("pdf_url")
            except Exception:
                continue
        return None

    async def sync_rfis(self, project_id: int) -> Dict[str, int]:
        """Sync RFIs with attachments and Prostore files."""
        tool = "rfis"
        since_iso = self.state.get_tool_since(project_id, tool)

        await self.ensure_company_id()
        project = await self.get_project(project_id)
        project_name = project.get("name") or str(project_id)

        found = downloaded = skipped = failed = 0
        params = {"updated_at_after": since_iso} if since_iso else {}

        rfis = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/rfis", params=params)
        for rfi_base in rfis:
            found += 1
            rfi_id = rfi_base.get("id")
            if not rfi_id:
                continue
            try:
                rfi = await self._rfi_detail(project_id, int(rfi_id))
            except Exception:
                rfi = rfi_base

            rfi_no = sanitize_name(str(rfi.get("number") or rfi_id), "RFI")
            subject = sanitize_name(rfi.get("subject"), "NoSubject")
            rfi_dt = parse_iso(rfi.get("updated_at") or rfi.get("created_at"))
            folder = self.tool_root(project_name, "RFIs") / f"{rfi_no}_{subject}"

            # Download attachments
            for att in rfi.get("attachments") or []:
                url = att.get("url") or att.get("download_url") or att.get("pdf_url")
                if not url:
                    continue
                name = sanitize_name(att.get("filename") or f"attachment_{att.get('id', 'x')}")
                att_dt = parse_iso(att.get("updated_at") or att.get("created_at")) or rfi_dt
                status = await self.download_file(
                    url, folder / name, att_dt,
                    {"tool": tool, "project_id": project_id, "rfi_id": rfi_id, "attachment": name}
                )
                if status == "downloaded":
                    downloaded += 1
                elif status == "skipped":
                    skipped += 1
                else:
                    failed += 1

            # Download Prostore files
            for pid in rfi.get("prostore_file_ids") or []:
                url = await self._resolve_prostore_url(project_id, pid)
                if not url:
                    failed += 1
                    continue
                status = await self.download_file(
                    url, folder / f"prostore_{pid}.bin", rfi_dt,
                    {"tool": tool, "project_id": project_id, "rfi_id": rfi_id, "prostore": pid}
                )
                if status == "downloaded":
                    downloaded += 1
                elif status == "skipped":
                    skipped += 1
                else:
                    failed += 1

        self.state.set_tool_sync(project_id, tool, utc_now_iso())
        return {"found": found, "downloaded": downloaded, "skipped": skipped, "failed": failed}

    async def sync_specifications(self, project_id: int) -> Dict[str, int]:
        """Sync specifications."""
        tool = "specifications"
        since_iso = self.state.get_tool_since(project_id, tool)

        await self.ensure_company_id()
        project = await self.get_project(project_id)
        project_name = project.get("name") or str(project_id)

        found = downloaded = skipped = failed = 0
        sections: List[Dict[str, Any]] = []
        params = {"project_id": project_id}
        if since_iso:
            params["updated_at_after"] = since_iso

        # Try to get sections directly
        try:
            sections = await self.get_paginated("/rest/v1.0/specification_sections", params=params)
        except Exception:
            sections = []

        # Fallback: get from specification_sets
        if not sections:
            set_params = {"updated_at_after": since_iso} if since_iso else {}
            for spec_set in await self.get_paginated(f"/rest/v1.0/projects/{project_id}/specification_sets", params=set_params):
                set_id = spec_set.get("id")
                set_name = spec_set.get("name")
                if not set_id:
                    continue
                try:
                    set_sections = await self.get_paginated(
                        f"/rest/v1.0/projects/{project_id}/specification_sets/{set_id}/sections",
                        params=set_params,
                    )
                except Exception as exc:
                    self.logger.warning(
                        "specification set sections endpoint unavailable; skipping set",
                        extra={"set_id": set_id, "error": str(exc)}
                    )
                    continue
                for sec in set_sections:
                    sec["_set_name"] = set_name
                    sections.append(sec)

        for sec in sections:
            found += 1
            sec_no = sanitize_name(str(sec.get("number") or sec.get("section_number") or "Section"), "Section")
            sec_title = sanitize_name(sec.get("title"), "Untitled")
            set_name = sanitize_name(sec.get("_set_name") or sec.get("specification_set", {}).get("name"), "DefaultSet")
            sec_dt = parse_iso(sec.get("updated_at") or sec.get("created_at"))
            latest = sec.get("latest_revision") if isinstance(sec.get("latest_revision"), dict) else {}
            pdf_url = latest.get("pdf_url") or sec.get("pdf_url") or sec.get("url")
            if not pdf_url:
                failed += 1
                continue
            status = await self.download_file(
                pdf_url,
                self.tool_root(project_name, "Specifications") / set_name / f"{sec_no}_{sec_title}.pdf",
                sec_dt,
                {"tool": tool, "project_id": project_id, "section": sec_no}
            )
            if status == "downloaded":
                downloaded += 1
            elif status == "skipped":
                skipped += 1
            else:
                failed += 1

        self.state.set_tool_sync(project_id, tool, utc_now_iso())
        return {"found": found, "downloaded": downloaded, "skipped": skipped, "failed": failed}

    async def sync_project(
        self,
        project_id: int,
        tool: str,
        crm_project_id: Optional[int] = None,
    ) -> Dict[str, Dict[str, int]]:
        """Sync all selected tools for a project."""
        selected = ["drawings", "submittals", "rfis", "specifications"] if tool == "all" else [tool]
        result: Dict[str, Dict[str, int]] = {}
        if "drawings" in selected:
            result["drawings"] = await self.sync_drawings(project_id, crm_project_id=crm_project_id)
        if "submittals" in selected:
            result["submittals"] = await self.sync_submittals(project_id)
        if "rfis" in selected:
            result["rfis"] = await self.sync_rfis(project_id)
        if "specifications" in selected:
            result["specifications"] = await self.sync_specifications(project_id)
        return result


def parse_bool(value: str) -> bool:
    """Parse boolean from string."""
    return str(value).strip().lower() not in {"false", "0", "no", "off"}


def apply_environment_override(cfg: Config, environment_override: Optional[str]) -> None:
    """Apply command-line environment override safely and deterministically."""
    if not environment_override:
        return

    env = str(environment_override).strip().lower()
    env = "production" if env in {"prod", "production", "live"} else "sandbox"
    cfg.environment = env

    if env == "production":
        cfg.base_url = "https://api.procore.com"
        cfg.token_url = "https://login.procore.com/oauth/token"
        cfg.authorize_url = "https://app.procore.com/oauth/authorize"
    else:
        cfg.base_url = "https://sandbox.procore.com"
        cfg.token_url = "https://sandbox.procore.com/oauth/token"
        cfg.authorize_url = "https://sandbox.procore.com/oauth/authorize"


def print_environment_banner(cfg: Config, action: str) -> None:
    """Print current environment and URLs; emphasize production safety."""
    env = (cfg.environment or "sandbox").lower()
    if env == "production":
        print("\n" + "!" * 80)
        print(f"LIVE PROCORE MODE ({action})")
        print("You are connected to PRODUCTION data.")
        print(f"API:       {cfg.base_url}")
        print(f"Authorize: {cfg.authorize_url}")
        print(f"Token:     {cfg.token_url}")
        print("!" * 80 + "\n")
    else:
        print(
            f"\nEnvironment: SANDBOX ({action})\n"
            f"API: {cfg.base_url}\nAuthorize: {cfg.authorize_url}\nToken: {cfg.token_url}\n"
        )


def ensure_production_sync_confirmed(downloader: ProcoreAutoDownloader) -> None:
    """Prompt once before first live sync to prevent accidental production pulls."""
    if (downloader.cfg.environment or "sandbox").lower() != "production":
        return

    if downloader.state.get_meta("production_sync_confirmed", False):
        return

    print("\n" + "!" * 80)
    print("You are about to sync from LIVE Procore PRODUCTION.")
    print("This may download real project data and write into your CRM.")
    answer = input("Continue? [y/N]: ").strip().lower()
    print("!" * 80 + "\n")
    if answer not in {"y", "yes"}:
        raise RuntimeError("Production sync canceled by user.")

    downloader.state.set_meta("production_sync_confirmed", True)


def parse_args() -> argparse.Namespace:
    """Parse command-line arguments."""
    parser = argparse.ArgumentParser(
        description="Procore Auto-Downloader with OAuth Authorization Code Flow",
        formatter_class=argparse.RawDescriptionHelpFormatter,
                epilog=f"""
Examples:
  # Generate authorization URL
    python {CLI_SCRIPT} authorize

    # Generate authorization URL in production
        python {CLI_SCRIPT} authorize --environment production

  # Exchange authorization code for tokens
    python {CLI_SCRIPT} authorize --code <YOUR_CODE>

  # List projects
    python {CLI_SCRIPT} projects

    # List production projects
        python {CLI_SCRIPT} projects --environment production

  # Check token status
    python {CLI_SCRIPT} token-status

  # Bootstrap test (connectivity check)
    python {CLI_SCRIPT} bootstrap --project-id 12345

  # Sync all tools for a project
    python {CLI_SCRIPT} sync --project-id 12345

    # Sync production drawings into CRM
        python {CLI_SCRIPT} sync --environment production --project-id 12345 --tool drawings --sync-to-crm

  # Sync only drawings
    python {CLI_SCRIPT} sync --project-id 12345 --tool drawings

    # Sync drawings and upsert into CRM project 276
        python {CLI_SCRIPT} sync --project-id 325722 --tool drawings --sync-to-crm --crm-project-id 276

  # Run sync in a loop every 30 minutes
    python {CLI_SCRIPT} sync --project-id 12345 --once false --interval-minutes 30
        """
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    # Authorize command
    authorize = subparsers.add_parser(
        "authorize",
        help="Generate authorization URL or exchange code for tokens"
    )
    authorize.add_argument(
        "--code",
        default=None,
        help="Authorization code to exchange (or full redirect URL)"
    )
    authorize.add_argument(
        "--force",
        action="store_true",
        help="Force re-authorization even if tokens exist"
    )
    authorize.add_argument(
        "--quickstart",
        action="store_true",
        help="Guided setup: authorize → bootstrap → sync (interactive)"
    )
    authorize.add_argument(
        "--environment",
        choices=["sandbox", "production"],
        default=None,
        help="Override environment for this command"
    )

    # Bootstrap command
    bootstrap = subparsers.add_parser(
        "bootstrap",
        help="Test connectivity and download first drawing"
    )
    bootstrap.add_argument("--project-id", type=int, default=None, help="Project ID")
    bootstrap.add_argument("--company-id", type=int, default=None, help="Company ID")
    bootstrap.add_argument("--environment", choices=["sandbox", "production"], default=None, help="Override environment for this command")

    # Sync command
    sync = subparsers.add_parser(
        "sync",
        help="Incremental sync of drawings, submittals, RFIs, specifications"
    )
    sync.add_argument("--project-id", type=int, default=None, help="Project ID (required)")
    sync.add_argument("--company-id", type=int, default=None, help="Company ID")
    sync.add_argument("--tool", default="all", choices=["all", "drawings", "submittals", "rfis", "specifications"])
    sync.add_argument("--once", type=parse_bool, default=True, help="Run once (default: True)")
    sync.add_argument("--interval-minutes", type=int, default=60, help="Loop interval (default: 60)")
    sync.add_argument("--sync-to-crm", action="store_true", help="Upsert synced drawings into CRM drawings table")
    sync.add_argument("--crm-project-id", type=int, default=None, help="CRM project ID to receive synced drawings")
    sync.add_argument("--environment", choices=["sandbox", "production"], default=None, help="Override environment for this command")

    # Projects command
    projects = subparsers.add_parser(
        "projects",
        help="List available projects"
    )
    projects.add_argument("--company-id", type=int, default=None, help="Company ID")
    projects.add_argument("--environment", choices=["sandbox", "production"], default=None, help="Override environment for this command")

    # Token-status command
    token_status = subparsers.add_parser(
        "token-status",
        help="Show current token status and expiry"
    )
    token_status.add_argument("--environment", choices=["sandbox", "production"], default=None, help="Override environment for this command")

    return parser.parse_args()


def resolve_project_id(arg_project_id: Optional[int], cfg_project_id: Optional[int]) -> int:
    """Resolve project ID from args or config."""
    pid = arg_project_id or cfg_project_id
    if not pid:
        raise ValueError("Project ID is required. Use --project-id or PROCORE_PROJECT_ID")
    return pid


async def run_authorize(cfg: Config, code: Optional[str] = None, force: bool = False, quickstart: bool = False) -> None:
    """Print authorization URL or exchange code for tokens."""
    downloader = ProcoreAutoDownloader(cfg)
    print_environment_banner(cfg, "authorize")

    if force and downloader.cfg.token_store_file.exists():
        # Delete existing tokens for re-authorization
        downloader.cfg.token_store_file.unlink()
        print("✓ Existing tokens cleared, starting fresh authorization...\n")
    
    if code:
        # Exchange code
        await downloader.exchange_code_for_tokens(code, silent=False)
        if quickstart:
            # Continue with bootstrap
            print("\n📋 Continuing with bootstrap test...\n")
            try:
                await downloader.bootstrap_test(None)
                print("\n✓ Bootstrap successful! Ready to sync.\n")
            except Exception as e:
                print(f"\n⚠ Bootstrap failed: {e}\n")
    else:
        # Print authorization URL
        auth_url = downloader.build_authorization_url()
        print("\n" + "="*80)
        print("STEP 1: Open this URL in your browser and approve access:")
        print("="*80)
        print(f"Environment: {cfg.environment.upper()}")
        print(auth_url)
        print("\n" + "="*80)
        print("STEP 2: Copy the authorization code from the redirect URL")
        print("="*80)
        print("After approving, you'll be redirected to something like:")
        print(f"  {cfg.redirect_uri}?code=<YOUR_CODE>&state=procore-sync")
        print("\nThen run:")
        print(f"  python {CLI_SCRIPT} authorize --code <YOUR_CODE>")
        print("\nOr paste the full URL:")
        print(f"  python {CLI_SCRIPT} authorize --code '{cfg.redirect_uri}?code=...'")
        if quickstart:
            print("\n⚠️  After copying the code, run:")
            print(f"  python {CLI_SCRIPT} authorize --code <YOUR_CODE> --quickstart")
        print("="*80 + "\n")


async def run_bootstrap(cfg: Config, project_id: Optional[int], auth_code: Optional[str] = None) -> None:
    """Test connectivity and download first drawing."""
    downloader = ProcoreAutoDownloader(cfg)
    print_environment_banner(cfg, "bootstrap")
    if auth_code:
        await downloader.exchange_code_for_tokens(auth_code)
    try:
        await downloader.bootstrap_test(project_id)
    except RuntimeError as exc:
        downloader.logger.error(str(exc))
        raise


async def run_projects(cfg: Config, company_id: Optional[int] = None) -> None:
    """List available projects."""
    downloader = ProcoreAutoDownloader(cfg)
    print_environment_banner(cfg, "projects")
    if company_id:
        downloader.company_id = company_id

    await downloader.ensure_token()
    try:
        projects = await downloader.list_projects(company_id)
        print(f"\nFound {len(projects)} projects:")
        print("-" * 80)
        for proj in projects:
            proj_id = proj.get("id")
            proj_name = proj.get("name", "Unknown")
            print(f"  ID: {proj_id:6} | {proj_name[:60]}")
        print("-" * 80 + "\n")
    except RuntimeError as exc:
        print(f"Error: {exc}")
        raise


async def run_token_status(cfg: Config) -> None:
    """Show current token status."""
    downloader = ProcoreAutoDownloader(cfg)
    print_environment_banner(cfg, "token-status")

    if not downloader.cfg.token_store_file.exists():
        print("\nNo token store found. Run 'authorize' subcommand first.")
        return

    print(f"\nToken Status:")
    print("-" * 80)
    print(f"Token store: {downloader.cfg.token_store_file}")
    print(f"Access token present: {downloader.token is not None}")
    print(f"Refresh token present: {downloader.refresh_token is not None}")
    if downloader.token_expires_at:
        now = utc_now()
        expired = now > downloader.token_expires_at
        remaining = downloader.token_expires_at - now
        status = "EXPIRED" if expired else f"expires in {remaining}"
        print(f"Access token: {status} ({downloader.token_expires_at})")
    else:
        print(f"Access token: no expiry info")
    print(f"Company ID: {downloader.company_id}")
    print("-" * 80 + "\n")


async def run_sync(
    cfg: Config,
    project_id: int,
    tool: str,
    once: bool,
    interval_minutes: int,
    sync_to_crm: bool = False,
    crm_project_id: Optional[int] = None,
    auth_code: Optional[str] = None,
) -> None:
    """Run sync in a loop."""
    downloader = ProcoreAutoDownloader(cfg)
    print_environment_banner(cfg, "sync")
    if sync_to_crm:
        downloader.cfg.crm_sync_enabled = True
    if crm_project_id:
        downloader.cfg.crm_project_id = crm_project_id

    if auth_code:
        await downloader.exchange_code_for_tokens(auth_code)

    run_count = 0
    try:
        ensure_production_sync_confirmed(downloader)
        while True:
            run_count += 1
            logging.getLogger("procore_auto_downloader").info(
                "sync run start",
                extra={
                    "run": run_count,
                    "project_id": project_id,
                    "tool": tool,
                    "crm_sync": downloader.cfg.crm_sync_enabled,
                    "crm_project_id": downloader.cfg.crm_project_id,
                }
            )
            try:
                result = await downloader.sync_project(
                    project_id,
                    tool,
                    crm_project_id=downloader.cfg.crm_project_id,
                )
                # Log summary
                summary_parts = []
                for tool_name, counts in result.items():
                    total = sum(counts.values())
                    if total > 0:
                        summary_parts.append(
                            f"{tool_name}: {counts.get('downloaded', 0)} new, "
                            f"{counts.get('skipped', 0)} skipped, {counts.get('failed', 0)} failed"
                        )
                if summary_parts:
                    logging.getLogger("procore_auto_downloader").info(
                        "sync summary: " + " | ".join(summary_parts)
                    )
            except RuntimeError as exc:
                downloader.logger.error(str(exc))
                raise
            if once:
                break
            await asyncio.sleep(max(60, interval_minutes * 60))
    finally:
        downloader.close()


def configure_logging(level: str) -> None:
    """Configure logging."""
    logging.basicConfig(
        level=getattr(logging, level, logging.INFO),
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )


def main() -> int:
    """Main entry point."""
    args = parse_args()
    cfg = Config.from_env()

    apply_environment_override(cfg, getattr(args, "environment", None))

    if getattr(args, "company_id", None):
        cfg.company_id = args.company_id

    configure_logging(cfg.log_level)

    try:
        if args.command == "authorize":
            asyncio.run(run_authorize(
                cfg,
                getattr(args, "code", None),
                getattr(args, "force", False),
                getattr(args, "quickstart", False)
            ))
            return 0

        if args.command == "bootstrap":
            asyncio.run(run_bootstrap(cfg, getattr(args, "project_id", None)))
            return 0

        if args.command == "sync":
            project_id = resolve_project_id(getattr(args, "project_id", None), cfg.project_id)
            if getattr(args, "sync_to_crm", False):
                cfg.crm_sync_enabled = True
            if getattr(args, "crm_project_id", None):
                cfg.crm_project_id = getattr(args, "crm_project_id", None)
            asyncio.run(
                run_sync(
                    cfg,
                    project_id,
                    args.tool,
                    args.once,
                    args.interval_minutes,
                    getattr(args, "sync_to_crm", False),
                    getattr(args, "crm_project_id", None),
                )
            )
            return 0

        if args.command == "projects":
            asyncio.run(run_projects(cfg, getattr(args, "company_id", None)))
            return 0

        if args.command == "token-status":
            asyncio.run(run_token_status(cfg))
            return 0

        return 1

    except Exception as exc:
        logging.getLogger("procore_auto_downloader").error(str(exc))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
