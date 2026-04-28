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
from typing import Any, Dict, Iterable, List, Optional
from urllib.parse import urlencode, urlparse, parse_qs

import httpx
from dotenv import load_dotenv

load_dotenv()


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def utc_now_iso() -> str:
    return utc_now().isoformat()


def sanitize_name(value: Optional[str], fallback: str = "unknown") -> str:
    if not value:
        return fallback
    clean = re.sub(r"[^a-zA-Z0-9._ -]+", "_", str(value)).strip()
    clean = re.sub(r"\s+", "_", clean)
    return clean[:180] if clean else fallback


def parse_iso(value: Optional[str]) -> Optional[datetime]:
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
    client_id: str
    client_secret: str
    base_url: str
    token_url: str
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

    @staticmethod
    def from_env() -> "Config":
        client_id = os.getenv("PROCORE_CLIENT_ID", "").strip()
        client_secret = os.getenv("PROCORE_CLIENT_SECRET", "").strip()
        if not client_id or not client_secret:
            raise ValueError("Missing PROCORE_CLIENT_ID or PROCORE_CLIENT_SECRET.")

        base_url = os.getenv("PROCORE_BASE_URL", "https://sandbox.procore.com").rstrip("/")
        token_url = os.getenv("PROCORE_TOKEN_URL", "https://login.procore.com/oauth/token").strip()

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
        token_store_file = Path(
            os.getenv("PROCORE_TOKEN_STORE_FILE", "./sync_state/procore_oauth_tokens.json")
        ).resolve()

        return Config(
            client_id=client_id,
            client_secret=client_secret,
            base_url=base_url,
            token_url=token_url,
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
        )


class StateStore:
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


class ProcoreAutoDownloader:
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
        self._load_token_store()

    def _load_token_store(self) -> None:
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

    def build_authorization_url(self, state: str = "procore-sync") -> str:
        auth_base = f"{self.cfg.base_url}/oauth/authorize"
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
        value = raw.strip()
        if "code=" in value:
            parsed = urlparse(value)
            code = parse_qs(parsed.query).get("code", [""])[0]
            if code:
                return code
        return value

    async def exchange_code_for_tokens(self, code_or_redirect_url: str) -> None:
        code = self.extract_authorization_code(code_or_redirect_url)
        if not code:
            raise RuntimeError("Authorization code is empty.")

        async with httpx.AsyncClient(timeout=self.cfg.timeout_seconds) as client:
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

        self.token = payload.get("access_token")
        self.refresh_token = payload.get("refresh_token")
        expires_in = int(payload.get("expires_in", 3600))
        self.token_expires_at = utc_now() + timedelta(seconds=max(60, expires_in - 120))
        self._save_token_store()
        self.logger.info("Authorization code exchanged successfully")

    async def refresh_access_token(self) -> str:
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
        self.logger.info("Access token refreshed")
        return self.token

    async def ensure_token(self, force_refresh: bool = False) -> str:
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
            self.logger.error("No refresh token available for Authorization Code flow")
            raise RuntimeError(
                "Authorization required. Please visit this URL to authorize: "
                f"{auth_url}"
            )

        payload: Optional[Dict[str, Any]] = None
        async with httpx.AsyncClient(timeout=self.cfg.timeout_seconds) as client:
            # Attempt 1: credentials in request body
            response = await client.post(
                self.cfg.token_url,
                data={
                    "grant_type": "client_credentials",
                    "client_id": self.cfg.client_id,
                    "client_secret": self.cfg.client_secret,
                },
            )

            if response.status_code == 401:
                # Attempt 2: credentials via HTTP Basic (commonly required by OAuth servers)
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
        headers = {
            "Authorization": f"Bearer {token}",
            "Procore-Company-Id": str(self.company_id) if self.company_id is not None else "",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        if not headers["Procore-Company-Id"]:
            headers.pop("Procore-Company-Id")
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
                                self.logger.warning("Retryable status", extra={"status": response.status_code, "url": url, "wait": wait_s})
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
                        self.logger.warning("Retryable status", extra={"status": response.status_code, "url": url, "wait": wait_s})
                        await asyncio.sleep(wait_s)
                        continue

                    response.raise_for_status()
                    if "application/json" in response.headers.get("content-type", ""):
                        return response.json()
                    return response.content

            except httpx.HTTPError as exc:
                if attempt >= self.cfg.retries + 1:
                    raise RuntimeError(f"Request failed ({method} {url}): {exc}") from exc
                await asyncio.sleep(2**attempt)

        raise RuntimeError(f"Request failed after retries: {method} {url}")

    async def get_paginated(self, endpoint: str, params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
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
        if self.company_id is None:
            return await self.get_paginated_no_company("/rest/v1.0/companies")
        return await self.get_paginated("/rest/v1.0/companies")

    async def list_projects(self, company_id: Optional[int] = None) -> List[Dict[str, Any]]:
        cid = company_id or await self.ensure_company_id()
        projects = await self.get_paginated("/rest/v1.0/projects", params={"company_id": cid})
        for project in projects:
            pid = project.get("id")
            if isinstance(pid, int):
                self._project_cache[pid] = project
        return projects

    async def get_project(self, project_id: int) -> Dict[str, Any]:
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
        return self.cfg.storage_root / sanitize_name(project_name, "project") / tool_name

    @staticmethod
    def is_up_to_date(path: Path, remote_dt: Optional[datetime]) -> bool:
        if not path.exists():
            return False
        if remote_dt is None:
            return True
        local_dt = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc)
        return local_dt >= remote_dt

    @staticmethod
    def set_mtime(path: Path, remote_dt: Optional[datetime]) -> None:
        if not path.exists() or remote_dt is None:
            return
        ts = remote_dt.timestamp()
        os.utime(path, (ts, ts))

    async def download_file(self, url: str, destination: Path, remote_dt: Optional[datetime], ctx: Dict[str, Any]) -> str:
        if self.is_up_to_date(destination, remote_dt):
            self.logger.info("skip", extra={**ctx, "path": str(destination)})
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
        await self.ensure_token()
        await self.ensure_company_id()

        companies = await self.list_companies()
        self.logger.info("companies", extra={"count": len(companies)})
        projects = await self.list_projects(self.company_id)
        self.logger.info("projects", extra={"count": len(projects)})

        chosen = project_id or self.cfg.project_id or (projects[0].get("id") if projects else None)
        if chosen:
            await self.sync_drawings(int(chosen), only_first_pdf=True)

    async def sync_drawings(self, project_id: int, only_first_pdf: bool = False) -> Dict[str, int]:
        tool = "drawings"
        since_iso = self.state.get_tool_since(project_id, tool)
        since_dt = parse_iso(since_iso)

        await self.ensure_company_id()
        project = await self.get_project(project_id)
        project_name = project.get("name") or str(project_id)

        found = downloaded = skipped = failed = 0

        params = {"updated_at_after": since_iso} if since_iso else {}
        sets = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/drawing_sets", params=params)

        for drawing_set in sets:
            set_id = drawing_set.get("id")
            set_name = sanitize_name(drawing_set.get("name"), "DrawingSet")
            if not set_id:
                continue

            try:
                revisions = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/drawing_sets/{set_id}/current_revisions")
            except Exception:
                drawings = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/drawing_sets/{set_id}/drawings", params=params)
                revisions = []
                for drawing in drawings:
                    cur = drawing.get("current_revision") or {}
                    merged = {**drawing, **cur}
                    merged["drawing_number"] = drawing.get("number")
                    revisions.append(merged)

            for rev in revisions:
                found += 1
                pdf_url = rev.get("pdf_url")
                if not pdf_url:
                    continue
                drawing_number = sanitize_name(rev.get("drawing_number") or rev.get("number"), "Drawing")
                revision_number = sanitize_name(str(rev.get("revision_number") or rev.get("revision") or "0"), "0")
                updated = parse_iso(rev.get("updated_at") or rev.get("created_at")) or since_dt
                file_name = f"{drawing_number}_Rev{revision_number}.pdf"
                target = self.tool_root(project_name, "Drawings") / set_name / file_name
                status = await self.download_file(pdf_url, target, updated, {"tool": tool, "project_id": project_id, "drawing": drawing_number})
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
        tool = "submittals"
        since_iso = self.state.get_tool_since(project_id, tool)

        await self.ensure_company_id()
        project = await self.get_project(project_id)
        project_name = project.get("name") or str(project_id)

        found = downloaded = skipped = failed = 0
        params = {"updated_at_after": since_iso} if since_iso else {}
        submittals = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/submittals", params=params)

        markup_by_submittal: Dict[str, List[Dict[str, Any]]] = {}
        try:
            markup_items = await self.get_paginated(f"/rest/v1.1/projects/{project_id}/submittals/attachments_with_markup", params=params)
            for item in markup_items:
                sid = str(item.get("submittal_id") or item.get("submittal", {}).get("id") or "")
                if sid:
                    markup_by_submittal.setdefault(sid, []).append(item)
        except Exception as exc:
            self.logger.warning("attachments_with_markup unavailable", extra={"error": str(exc)})

        for sub in submittals:
            found += 1
            sub_id = sub.get("id")
            sub_no = sanitize_name(str(sub.get("number") or sub_id), "Submittal")
            sub_title = sanitize_name(sub.get("title"), "Untitled")
            sub_dt = parse_iso(sub.get("updated_at") or sub.get("created_at"))
            folder = self.tool_root(project_name, "Submittals") / f"{sub_no}_{sub_title}"

            official_pdf = sub.get("pdf_url")
            if official_pdf:
                status = await self.download_file(official_pdf, folder / f"{sub_no}_Official.pdf", sub_dt, {"tool": tool, "project_id": project_id, "submittal_id": sub_id, "type": "official_pdf"})
                if status == "downloaded":
                    downloaded += 1
                elif status == "skipped":
                    skipped += 1
                else:
                    failed += 1

            attachments = [*(sub.get("attachments") or []), *markup_by_submittal.get(str(sub_id), [])]
            for att in attachments:
                url = att.get("url") or att.get("download_url") or att.get("pdf_url")
                if not url:
                    continue
                filename = sanitize_name(att.get("filename") or f"attachment_{att.get('id', 'x')}")
                att_dt = parse_iso(att.get("updated_at") or att.get("created_at")) or sub_dt
                status = await self.download_file(url, folder / filename, att_dt, {"tool": tool, "project_id": project_id, "submittal_id": sub_id, "attachment": filename})
                if status == "downloaded":
                    downloaded += 1
                elif status == "skipped":
                    skipped += 1
                else:
                    failed += 1

        self.state.set_tool_sync(project_id, tool, utc_now_iso())
        return {"found": found, "downloaded": downloaded, "skipped": skipped, "failed": failed}

    async def _rfi_detail(self, project_id: int, rfi_id: int) -> Dict[str, Any]:
        return await self._request("GET", f"/rest/v1.0/projects/{project_id}/rfis/{rfi_id}", include_company_header=True)

    async def _resolve_prostore_url(self, project_id: int, file_id: Any) -> Optional[str]:
        for endpoint in [f"/rest/v1.0/projects/{project_id}/files/{file_id}", f"/rest/v1.0/files/{file_id}"]:
            try:
                payload = await self._request("GET", endpoint, include_company_header=True)
                if isinstance(payload, dict):
                    return payload.get("url") or payload.get("download_url") or payload.get("pdf_url")
            except Exception:
                continue
        return None

    async def sync_rfis(self, project_id: int) -> Dict[str, int]:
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

            for att in rfi.get("attachments") or []:
                url = att.get("url") or att.get("download_url") or att.get("pdf_url")
                if not url:
                    continue
                name = sanitize_name(att.get("filename") or f"attachment_{att.get('id', 'x')}")
                att_dt = parse_iso(att.get("updated_at") or att.get("created_at")) or rfi_dt
                status = await self.download_file(url, folder / name, att_dt, {"tool": tool, "project_id": project_id, "rfi_id": rfi_id, "attachment": name})
                if status == "downloaded":
                    downloaded += 1
                elif status == "skipped":
                    skipped += 1
                else:
                    failed += 1

            for pid in rfi.get("prostore_file_ids") or []:
                url = await self._resolve_prostore_url(project_id, pid)
                if not url:
                    failed += 1
                    continue
                status = await self.download_file(url, folder / f"prostore_{pid}.bin", rfi_dt, {"tool": tool, "project_id": project_id, "rfi_id": rfi_id, "prostore": pid})
                if status == "downloaded":
                    downloaded += 1
                elif status == "skipped":
                    skipped += 1
                else:
                    failed += 1

        self.state.set_tool_sync(project_id, tool, utc_now_iso())
        return {"found": found, "downloaded": downloaded, "skipped": skipped, "failed": failed}

    async def sync_specifications(self, project_id: int) -> Dict[str, int]:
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

        try:
            sections = await self.get_paginated("/rest/v1.0/specification_sections", params=params)
        except Exception:
            sections = []

        if not sections:
            set_params = {"updated_at_after": since_iso} if since_iso else {}
            for spec_set in await self.get_paginated(f"/rest/v1.0/projects/{project_id}/specification_sets", params=set_params):
                set_id = spec_set.get("id")
                set_name = spec_set.get("name")
                if not set_id:
                    continue
                for sec in await self.get_paginated(f"/rest/v1.0/projects/{project_id}/specification_sets/{set_id}/sections", params=set_params):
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
            status = await self.download_file(pdf_url, self.tool_root(project_name, "Specifications") / set_name / f"{sec_no}_{sec_title}.pdf", sec_dt, {"tool": tool, "project_id": project_id, "section": sec_no})
            if status == "downloaded":
                downloaded += 1
            elif status == "skipped":
                skipped += 1
            else:
                failed += 1

        self.state.set_tool_sync(project_id, tool, utc_now_iso())
        return {"found": found, "downloaded": downloaded, "skipped": skipped, "failed": failed}

    async def sync_project(self, project_id: int, tool: str) -> Dict[str, Dict[str, int]]:
        selected = ["drawings", "submittals", "rfis", "specifications"] if tool == "all" else [tool]
        result: Dict[str, Dict[str, int]] = {}
        if "drawings" in selected:
            result["drawings"] = await self.sync_drawings(project_id)
        if "submittals" in selected:
            result["submittals"] = await self.sync_submittals(project_id)
        if "rfis" in selected:
            result["rfis"] = await self.sync_rfis(project_id)
        if "specifications" in selected:
            result["specifications"] = await self.sync_specifications(project_id)
        return result


def parse_bool(value: str) -> bool:
    return str(value).strip().lower() not in {"false", "0", "no", "off"}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Procore auto-downloader")
    subparsers = parser.add_subparsers(dest="command", required=True)

    bootstrap = subparsers.add_parser("bootstrap", help="Token, companies/projects, drawing test")
    bootstrap.add_argument("--project-id", type=int, default=None)
    bootstrap.add_argument("--company-id", type=int, default=None)
    bootstrap.add_argument("--auth-flow", default="authorization_code", choices=["authorization_code", "client_credentials"])
    bootstrap.add_argument("--redirect-uri", default="http://localhost:8080/callback")
    bootstrap.add_argument("--get-auth-url", action="store_true")
    bootstrap.add_argument("--auth-code", default=None)

    sync = subparsers.add_parser("sync", help="Incremental sync")
    sync.add_argument("--project-id", type=int, default=None)
    sync.add_argument("--company-id", type=int, default=None)
    sync.add_argument("--auth-flow", default="authorization_code", choices=["authorization_code", "client_credentials"])
    sync.add_argument("--redirect-uri", default="http://localhost:8080/callback")
    sync.add_argument("--get-auth-url", action="store_true")
    sync.add_argument("--auth-code", default=None)
    sync.add_argument("--tool", default="all", choices=["all", "drawings", "submittals", "rfis", "specifications"])
    sync.add_argument("--once", type=parse_bool, default=True)
    sync.add_argument("--interval-minutes", type=int, default=60)

    return parser.parse_args()


def resolve_project_id(arg_project_id: Optional[int], cfg_project_id: Optional[int]) -> int:
    pid = arg_project_id or cfg_project_id
    if not pid:
        raise ValueError("Project ID is required. Use --project-id or PROCORE_PROJECT_ID")
    return pid


async def run_bootstrap(cfg: Config, project_id: Optional[int], auth_code: Optional[str] = None) -> None:
    downloader = ProcoreAutoDownloader(cfg)
    if auth_code:
        await downloader.exchange_code_for_tokens(auth_code)
    try:
        await downloader.bootstrap_test(project_id)
    except RuntimeError as exc:
        downloader.logger.error(str(exc))
        if cfg.auth_flow == "authorization_code":
            downloader.logger.error("Please visit this URL to authorize...", extra={"auth_url": downloader.build_authorization_url()})
        raise


async def run_sync(
    cfg: Config,
    project_id: int,
    tool: str,
    once: bool,
    interval_minutes: int,
    auth_code: Optional[str] = None,
) -> None:
    downloader = ProcoreAutoDownloader(cfg)
    if auth_code:
        await downloader.exchange_code_for_tokens(auth_code)
    while True:
        logging.getLogger("procore_auto_downloader").info("sync run start", extra={"project_id": project_id, "tool": tool})
        try:
            await downloader.sync_project(project_id, tool)
        except RuntimeError as exc:
            downloader.logger.error(str(exc))
            if cfg.auth_flow == "authorization_code":
                downloader.logger.error("Please visit this URL to authorize...", extra={"auth_url": downloader.build_authorization_url()})
            raise
        if once:
            break
        await asyncio.sleep(max(60, interval_minutes * 60))


def configure_logging(level: str) -> None:
    logging.basicConfig(
        level=getattr(logging, level, logging.INFO),
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )


def main() -> int:
    args = parse_args()
    cfg = Config.from_env()

    if getattr(args, "company_id", None):
        cfg.company_id = args.company_id

    if getattr(args, "auth_flow", None):
        cfg.auth_flow = str(args.auth_flow).strip().lower()
    if getattr(args, "redirect_uri", None):
        cfg.redirect_uri = str(args.redirect_uri).strip()

    configure_logging(cfg.log_level)

    if getattr(args, "get_auth_url", False):
        downloader = ProcoreAutoDownloader(cfg)
        auth_url = downloader.build_authorization_url()
        print("Please visit this URL to authorize:")
        print(auth_url)
        print("\nAfter approving access, run again with --auth-code '<code_or_full_redirect_url>'.")
        return 0

    if args.command == "bootstrap":
        try:
            asyncio.run(
                run_bootstrap(
                    cfg,
                    getattr(args, "project_id", None) or cfg.project_id,
                    getattr(args, "auth_code", None),
                )
            )
        except RuntimeError as exc:
            logging.getLogger("procore_auto_downloader").error(str(exc))
            return 1
        return 0

    if args.command == "sync":
        project_id = resolve_project_id(getattr(args, "project_id", None), cfg.project_id)
        try:
            asyncio.run(
                run_sync(
                    cfg,
                    project_id,
                    args.tool,
                    args.once,
                    args.interval_minutes,
                    getattr(args, "auth_code", None),
                )
            )
        except RuntimeError as exc:
            logging.getLogger("procore_auto_downloader").error(str(exc))
            return 1
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
