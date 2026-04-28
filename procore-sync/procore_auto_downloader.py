"""
Procore auto-downloader (Client Credentials flow).

Features:
"""



import argparse
import asyncio
import json
import os
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

import httpx
from dotenv import load_dotenv

load_dotenv()


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def sanitize_name(value: Optional[str], fallback: str = "unknown") -> str:
    if not value:
        return fallback
    clean = re.sub(r"[^a-zA-Z0-9._ -]+", "_", str(value)).strip()
    clean = re.sub(r"\s+", "_", clean)
    return clean[:180] if clean else fallback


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
    timeout_seconds: int = 60
    retries: int = 3

    @staticmethod
    def from_env() -> "Config":
        client_id = os.getenv("PROCORE_CLIENT_ID", "").strip()
        client_secret = os.getenv("PROCORE_CLIENT_SECRET", "").strip()

        if not client_id or not client_secret:
            raise ValueError("Missing PROCORE_CLIENT_ID or PROCORE_CLIENT_SECRET in environment.")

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

        return Config(
            client_id=client_id,
            client_secret=client_secret,
            base_url=base_url,
            token_url=token_url,
            company_id=company_id,
            project_id=project_id,
            storage_root=storage_root,
            state_file=state_file,
            timeout_seconds=int(os.getenv("PROCORE_SYNC_TIMEOUT_SECONDS", "60")),
            retries=int(os.getenv("PROCORE_SYNC_RETRIES", "3")),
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
        projects = data.setdefault("projects", {})
        project_block = projects.setdefault(str(project_id), {})
        tool_block = project_block.setdefault(tool, {})
        tool_block["last_sync"] = timestamp_iso
        self.save(data)


class ProcoreAutoDownloader:
    def __init__(self, config: Config):
        self.cfg = config
        self.token: Optional[str] = None
        self.token_expires_at: Optional[datetime] = None
        self.state = StateStore(config.state_file)

    async def ensure_token(self, force_refresh: bool = False) -> str:
        now = datetime.now(timezone.utc)
        if (
            not force_refresh
            and self.token
            and self.token_expires_at
            and now < self.token_expires_at
        ):
            return self.token

        async with httpx.AsyncClient(timeout=self.cfg.timeout_seconds) as client:
            response = await client.post(
                self.cfg.token_url,
                data={
                    "grant_type": "client_credentials",
                    "client_id": self.cfg.client_id,
                    "client_secret": self.cfg.client_secret,
                },
            )
            response.raise_for_status()
            data = response.json()

        self.token = data["access_token"]
        expires_in = int(data.get("expires_in", 3600))
        self.token_expires_at = datetime.now(timezone.utc) + timedelta(
            seconds=max(60, expires_in - 120)
        )
        print(f"[auth] access token ready (expires in ~{expires_in}s)")
        return self.token

    async def _request(
        self,
        method: str,
        path_or_url: str,
        *,
        params: Optional[Dict[str, Any]] = None,
        is_absolute_url: bool = False,
        stream_to_file: Optional[Path] = None,
    ) -> Any:
        url = path_or_url if is_absolute_url else f"{self.cfg.base_url}{path_or_url}"

        for attempt in range(1, self.cfg.retries + 2):
            token = await self.ensure_token(force_refresh=False)
            headers = {
                "Authorization": f"Bearer {token}",
                "Accept": "application/json",
            }
            if self.cfg.company_id:
                headers["Procore-Company-Id"] = str(self.cfg.company_id)

            try:
                async with httpx.AsyncClient(timeout=self.cfg.timeout_seconds, follow_redirects=True) as client:
                    if stream_to_file:
                        async with client.stream(method, url, headers=headers, params=params) as response:
                            if response.status_code == 401 and attempt < self.cfg.retries + 1:
                                await self.ensure_token(force_refresh=True)
                                continue
                            if response.status_code in {429, 500, 502, 503, 504} and attempt < self.cfg.retries + 1:
                                wait_s = 2 ** attempt
                                print(f"[retry] {response.status_code} on {url}; retry in {wait_s}s")
                                await asyncio.sleep(wait_s)
                                continue
                            response.raise_for_status()
                            stream_to_file.parent.mkdir(parents=True, exist_ok=True)
                            with stream_to_file.open("wb") as f:
                                async for chunk in response.aiter_bytes():
                                    f.write(chunk)
                            return {"ok": True, "path": str(stream_to_file)}
                    else:
                        response = await client.request(method, url, headers=headers, params=params)
                        if response.status_code == 401 and attempt < self.cfg.retries + 1:
                            await self.ensure_token(force_refresh=True)
                            continue
                        if response.status_code in {429, 500, 502, 503, 504} and attempt < self.cfg.retries + 1:
                            wait_s = 2 ** attempt
                            print(f"[retry] {response.status_code} on {url}; retry in {wait_s}s")
                            await asyncio.sleep(wait_s)
                            continue
                        response.raise_for_status()

                        content_type = response.headers.get("content-type", "")
                        if "application/json" in content_type:
                            return response.json()
                        return response.content
            except httpx.HTTPError as exc:
                if attempt >= self.cfg.retries + 1:
                    raise RuntimeError(f"Request failed ({method} {url}): {exc}") from exc
                wait_s = 2 ** attempt
                print(f"[retry] network error on {url}: {exc}; retry in {wait_s}s")
                await asyncio.sleep(wait_s)

        raise RuntimeError(f"Request failed after retries: {method} {url}")

    async def get_paginated(self, endpoint: str, params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        merged = dict(params or {})
        page = 1
        per_page = 100
        records: List[Dict[str, Any]] = []

        while True:
            merged["page"] = page
            merged["per_page"] = per_page
            data = await self._request("GET", endpoint, params=merged)
            if not isinstance(data, list):
                if isinstance(data, dict):
                    candidate = data.get("data")
                    if isinstance(candidate, list):
                        data = candidate
                    else:
                        data = [data]
                else:
                    data = []

            if not data:
                break

            records.extend(data)
            if len(data) < per_page:
                break
            page += 1

        return records

    async def list_companies(self) -> List[Dict[str, Any]]:
        return await self.get_paginated("/rest/v1.0/companies")

    async def list_projects(self, company_id: Optional[int] = None) -> List[Dict[str, Any]]:
        params: Dict[str, Any] = {}
        if company_id:
            params["company_id"] = company_id
        return await self.get_paginated("/rest/v1.0/projects", params=params)

    async def bootstrap_test(self, project_id: int) -> None:
        await self.ensure_token()

        companies = await self.list_companies()
        print(f"[bootstrap] companies: {len(companies)}")
        for company in companies[:10]:
            print(f"  - {company.get('id')} | {company.get('name')}")

        company_id = self.cfg.company_id
        if not company_id and companies:
            company_id = companies[0].get("id")
        projects = await self.list_projects(company_id=company_id)
        print(f"[bootstrap] projects: {len(projects)}")
        for project in projects[:10]:
            print(f"  - {project.get('id')} | {project.get('name')}")

        await self.sync_drawings(project_id=project_id, only_first_pdf=True)
        print("[bootstrap] drawing test completed")

    async def download_file(self, url: str, destination: Path) -> Optional[Path]:
        try:
            await self._request("GET", url, is_absolute_url=True, stream_to_file=destination)
            return destination
        except Exception as exc:
            print(f"[download-fail] {url} -> {destination.name}: {exc}")
            return None

    async def sync_drawings(self, project_id: int, only_first_pdf: bool = False) -> Dict[str, int]:
        tool = "drawings"
        since = self.state.get_tool_since(project_id, tool)
        params = {"updated_at_after": since} if since else {}

        downloaded = 0
        failed = 0

        drawing_sets = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/drawing_sets", params=params)
        print(f"[drawings] sets found: {len(drawing_sets)}")

        for drawing_set in drawing_sets:
            set_id = drawing_set.get("id")
            set_name = sanitize_name(drawing_set.get("name"), "DrawingSet")
            if not set_id:
                continue

            drawings = await self.get_paginated(
                f"/rest/v1.0/projects/{project_id}/drawing_sets/{set_id}/drawings",
                params=params,
            )

            for drawing in drawings:
                number = sanitize_name(drawing.get("number"), "Dwg")
                revisions: Iterable[Dict[str, Any]] = drawing.get("revisions") or []
                if not revisions:
                    current_rev = drawing.get("current_revision")
                    if current_rev:
                        revisions = [current_rev]

                for rev in revisions:
                    pdf_url = rev.get("pdf_url") or drawing.get("pdf_url")
                    if not pdf_url:
                        continue
                    rev_no = sanitize_name(str(rev.get("revision_number") or rev.get("number") or "0"), "0")
                    file_name = f"{sanitize_name(str(project_id))}_{set_name}_{number}_Rev{rev_no}.pdf"
"""
Procore auto-downloader (Client Credentials flow).

Features:
- OAuth token via client_credentials
- Lists companies and projects
- Incremental sync for drawings, submittals, RFIs, specifications
- Download files with retries and token refresh
- Local storage with readable names
- Optional scheduler loop

Usage examples:
  python procore_auto_downloader.py bootstrap --project-id 12345
  python procore_auto_downloader.py sync --project-id 12345
  python procore_auto_downloader.py sync --project-id 12345 --once false --interval-minutes 60
"""



import argparse
import asyncio
import json
import os
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

import httpx
from dotenv import load_dotenv


load_dotenv()


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def sanitize_name(value: Optional[str], fallback: str = "unknown") -> str:
    if not value:
        return fallback
    clean = re.sub(r"[^a-zA-Z0-9._ -]+", "_", str(value)).strip()
    clean = re.sub(r"\s+", "_", clean)
    return clean[:180] if clean else fallback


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
    timeout_seconds: int = 60
    retries: int = 3

    @staticmethod
    def from_env() -> "Config":
        client_id = os.getenv("PROCORE_CLIENT_ID", "").strip()
        client_secret = os.getenv("PROCORE_CLIENT_SECRET", "").strip()

        if not client_id or not client_secret:
            raise ValueError("Missing PROCORE_CLIENT_ID or PROCORE_CLIENT_SECRET in environment.")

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

        return Config(
            client_id=client_id,
            client_secret=client_secret,
            base_url=base_url,
            token_url=token_url,
            company_id=company_id,
            project_id=project_id,
            storage_root=storage_root,
            state_file=state_file,
            timeout_seconds=int(os.getenv("PROCORE_SYNC_TIMEOUT_SECONDS", "60")),
            retries=int(os.getenv("PROCORE_SYNC_RETRIES", "3")),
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
        projects = data.setdefault("projects", {})
        project_block = projects.setdefault(str(project_id), {})
        tool_block = project_block.setdefault(tool, {})
        tool_block["last_sync"] = timestamp_iso
        self.save(data)


class ProcoreAutoDownloader:
    def __init__(self, config: Config):
        self.cfg = config
        self.token: Optional[str] = None
        self.token_expires_at: Optional[datetime] = None
        self.state = StateStore(config.state_file)

    async def ensure_token(self, force_refresh: bool = False) -> str:
        now = datetime.now(timezone.utc)
        if (
            not force_refresh
            and self.token
            and self.token_expires_at
            and now < self.token_expires_at
        ):
            return self.token

        async with httpx.AsyncClient(timeout=self.cfg.timeout_seconds) as client:
            response = await client.post(
                self.cfg.token_url,
                data={
                    "grant_type": "client_credentials",
                    "client_id": self.cfg.client_id,
                    "client_secret": self.cfg.client_secret,
                },
            )
            response.raise_for_status()
            data = response.json()

        self.token = data["access_token"]
        expires_in = int(data.get("expires_in", 3600))
        self.token_expires_at = datetime.now(timezone.utc) + timedelta(
            seconds=max(60, expires_in - 120)
        )
        print(f"[auth] access token ready (expires in ~{expires_in}s)")
        return self.token

    async def _request(
        self,
        method: str,
        path_or_url: str,
        *,
        params: Optional[Dict[str, Any]] = None,
        is_absolute_url: bool = False,
        stream_to_file: Optional[Path] = None,
    ) -> Any:
        url = path_or_url if is_absolute_url else f"{self.cfg.base_url}{path_or_url}"

        for attempt in range(1, self.cfg.retries + 2):
            token = await self.ensure_token(force_refresh=False)
            headers = {
                "Authorization": f"Bearer {token}",
                "Accept": "application/json",
            }
            if self.cfg.company_id:
                headers["Procore-Company-Id"] = str(self.cfg.company_id)

            try:
                async with httpx.AsyncClient(timeout=self.cfg.timeout_seconds, follow_redirects=True) as client:
                    if stream_to_file:
                        async with client.stream(method, url, headers=headers, params=params) as response:
                            if response.status_code == 401 and attempt < self.cfg.retries + 1:
                                await self.ensure_token(force_refresh=True)
                                continue
                            if response.status_code in {429, 500, 502, 503, 504} and attempt < self.cfg.retries + 1:
                                wait_s = 2 ** attempt
                                print(f"[retry] {response.status_code} on {url}; retry in {wait_s}s")
                                await asyncio.sleep(wait_s)
                                continue
                            response.raise_for_status()
                            stream_to_file.parent.mkdir(parents=True, exist_ok=True)
                            with stream_to_file.open("wb") as f:
                                async for chunk in response.aiter_bytes():
                                    f.write(chunk)
                            return {"ok": True, "path": str(stream_to_file)}
                    else:
                        response = await client.request(method, url, headers=headers, params=params)
                        if response.status_code == 401 and attempt < self.cfg.retries + 1:
                            await self.ensure_token(force_refresh=True)
                            continue
                        if response.status_code in {429, 500, 502, 503, 504} and attempt < self.cfg.retries + 1:
                            wait_s = 2 ** attempt
                            print(f"[retry] {response.status_code} on {url}; retry in {wait_s}s")
                            await asyncio.sleep(wait_s)
                            continue
                        response.raise_for_status()

                        content_type = response.headers.get("content-type", "")
                        if "application/json" in content_type:
                            return response.json()
                        return response.content
            except httpx.HTTPError as exc:
                if attempt >= self.cfg.retries + 1:
                    raise RuntimeError(f"Request failed ({method} {url}): {exc}") from exc
                wait_s = 2 ** attempt
                print(f"[retry] network error on {url}: {exc}; retry in {wait_s}s")
                await asyncio.sleep(wait_s)

        raise RuntimeError(f"Request failed after retries: {method} {url}")

    async def get_paginated(self, endpoint: str, params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        merged = dict(params or {})
        page = 1
        per_page = 100
        records: List[Dict[str, Any]] = []

        while True:
            merged["page"] = page
            merged["per_page"] = per_page
            data = await self._request("GET", endpoint, params=merged)
            if not isinstance(data, list):
                if isinstance(data, dict):
                    candidate = data.get("data")
                    if isinstance(candidate, list):
                        data = candidate
                    else:
                        data = [data]
                else:
                    data = []

            if not data:
                break

            records.extend(data)
            if len(data) < per_page:
                break
            page += 1

        return records

    async def list_companies(self) -> List[Dict[str, Any]]:
        return await self.get_paginated("/rest/v1.0/companies")

    async def list_projects(self, company_id: Optional[int] = None) -> List[Dict[str, Any]]:
        params: Dict[str, Any] = {}
        if company_id:
            params["company_id"] = company_id
        return await self.get_paginated("/rest/v1.0/projects", params=params)

    async def bootstrap_test(self, project_id: int) -> None:
        await self.ensure_token()

        companies = await self.list_companies()
        print(f"[bootstrap] companies: {len(companies)}")
        for company in companies[:10]:
            print(f"  - {company.get('id')} | {company.get('name')}")

        company_id = self.cfg.company_id
        if not company_id and companies:
            company_id = companies[0].get("id")
        projects = await self.list_projects(company_id=company_id)
        print(f"[bootstrap] projects: {len(projects)}")
        for project in projects[:10]:
            print(f"  - {project.get('id')} | {project.get('name')}")

        await self.sync_drawings(project_id=project_id, only_first_pdf=True)
        print("[bootstrap] drawing test completed")

    async def download_file(self, url: str, destination: Path) -> Optional[Path]:
        try:
            await self._request("GET", url, is_absolute_url=True, stream_to_file=destination)
            return destination
        except Exception as exc:
            print(f"[download-fail] {url} -> {destination.name}: {exc}")
            return None

    async def sync_drawings(self, project_id: int, only_first_pdf: bool = False) -> Dict[str, int]:
        tool = "drawings"
        since = self.state.get_tool_since(project_id, tool)
        params = {"updated_at_after": since} if since else {}

        downloaded = 0
        failed = 0

        drawing_sets = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/drawing_sets", params=params)
        print(f"[drawings] sets found: {len(drawing_sets)}")

        for drawing_set in drawing_sets:
            set_id = drawing_set.get("id")
            set_name = sanitize_name(drawing_set.get("name"), "DrawingSet")
            if not set_id:
                continue

            drawings = await self.get_paginated(
                f"/rest/v1.0/projects/{project_id}/drawing_sets/{set_id}/drawings",
                params=params,
            )

            for drawing in drawings:
                number = sanitize_name(drawing.get("number"), "Dwg")
                revisions: Iterable[Dict[str, Any]] = drawing.get("revisions") or []
                if not revisions:
                    current_rev = drawing.get("current_revision")
                    if current_rev:
                        revisions = [current_rev]

                for rev in revisions:
                    pdf_url = rev.get("pdf_url") or drawing.get("pdf_url")
                    if not pdf_url:
                        continue
                    rev_no = sanitize_name(str(rev.get("revision_number") or rev.get("number") or "0"), "0")
                    file_name = f"{sanitize_name(str(project_id))}_{set_name}_{number}_Rev{rev_no}.pdf"
                    target = self.cfg.storage_root / str(project_id) / "drawings" / set_name / file_name
                    result = await self.download_file(pdf_url, target)
                    if result:
                        downloaded += 1
                        print(f"[drawings] downloaded: {result}")
                    else:
                        failed += 1

                    if only_first_pdf:
                        self.state.set_tool_sync(project_id, tool, utc_now_iso())
                        return {"downloaded": downloaded, "failed": failed}

        self.state.set_tool_sync(project_id, tool, utc_now_iso())
        return {"downloaded": downloaded, "failed": failed}

    async def sync_submittals(self, project_id: int) -> Dict[str, int]:
        tool = "submittals"
        since = self.state.get_tool_since(project_id, tool)
        params = {"updated_at_after": since} if since else {}

        downloaded = 0
        failed = 0

        items = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/submittals", params=params)
        print(f"[submittals] found: {len(items)}")

        for item in items:
            sub_no = sanitize_name(item.get("number"), "Submittal")
            title = sanitize_name(item.get("title"), "Untitled")
            attachments = item.get("attachments") or []

            for att in attachments:
                att_url = att.get("url") or att.get("download_url") or att.get("pdf_url")
                if not att_url:
                    continue
                filename = sanitize_name(att.get("filename") or f"attachment_{att.get('id', 'x')}")
                target = self.cfg.storage_root / str(project_id) / "submittals" / f"{sub_no}_{title}" / filename
                result = await self.download_file(att_url, target)
                if result:
                    downloaded += 1
                else:
                    failed += 1

        self.state.set_tool_sync(project_id, tool, utc_now_iso())
        return {"downloaded": downloaded, "failed": failed}

    async def sync_rfis(self, project_id: int) -> Dict[str, int]:
        tool = "rfis"
        since = self.state.get_tool_since(project_id, tool)
        params = {"updated_at_after": since} if since else {}

        downloaded = 0
        failed = 0

        items = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/rfis", params=params)
        print(f"[rfis] found: {len(items)}")

        for item in items:
            rfi_no = sanitize_name(item.get("number"), "RFI")
            subject = sanitize_name(item.get("subject"), "NoSubject")

            attachments = item.get("attachments") or []
            for att in attachments:
                att_url = att.get("url") or att.get("download_url") or att.get("pdf_url")
                if not att_url:
                    continue
                filename = sanitize_name(att.get("filename") or f"attachment_{att.get('id', 'x')}")
                target = self.cfg.storage_root / str(project_id) / "rfis" / f"{rfi_no}_{subject}" / filename
                result = await self.download_file(att_url, target)
                if result:
                    downloaded += 1
                else:
                    failed += 1

        self.state.set_tool_sync(project_id, tool, utc_now_iso())
        return {"downloaded": downloaded, "failed": failed}

    async def sync_specifications(self, project_id: int) -> Dict[str, int]:
        tool = "specifications"
        since = self.state.get_tool_since(project_id, tool)
        params = {"updated_at_after": since} if since else {}

        downloaded = 0
        failed = 0

        spec_sets = await self.get_paginated(f"/rest/v1.0/projects/{project_id}/specification_sets", params=params)
        print(f"[specs] sets found: {len(spec_sets)}")

        for spec_set in spec_sets:
            set_id = spec_set.get("id")
            set_name = sanitize_name(spec_set.get("name"), "SpecSet")
            if not set_id:
                continue

            sections = await self.get_paginated(
                f"/rest/v1.0/projects/{project_id}/specification_sets/{set_id}/sections",
                params=params,
            )

            for section in sections:
                sec_no = sanitize_name(section.get("number"), "Section")
                sec_name = sanitize_name(section.get("title"), "Untitled")
                pdf_url = section.get("pdf_url") or section.get("url")
                if not pdf_url:
                    continue

                file_name = f"{sanitize_name(str(project_id))}_{set_name}_{sec_no}_{sec_name}.pdf"
                target = self.cfg.storage_root / str(project_id) / "specifications" / set_name / file_name
                result = await self.download_file(pdf_url, target)
                if result:
                    downloaded += 1
                else:
                    failed += 1

        self.state.set_tool_sync(project_id, tool, utc_now_iso())
        return {"downloaded": downloaded, "failed": failed}

    async def sync_project(self, project_id: int, tools: List[str]) -> Dict[str, Dict[str, int]]:
        results: Dict[str, Dict[str, int]] = {}

        if "drawings" in tools:
            results["drawings"] = await self.sync_drawings(project_id)
        if "submittals" in tools:
            results["submittals"] = await self.sync_submittals(project_id)
        if "rfis" in tools:
            results["rfis"] = await self.sync_rfis(project_id)
        if "specifications" in tools:
            results["specifications"] = await self.sync_specifications(project_id)

        print("[sync] completed")
        for tool, stat in results.items():
            print(f"  - {tool}: downloaded={stat.get('downloaded', 0)} failed={stat.get('failed', 0)}")

        return results


async def run_bootstrap(project_id: int) -> None:
    cfg = Config.from_env()
    downloader = ProcoreAutoDownloader(cfg)
    await downloader.bootstrap_test(project_id)


async def run_sync(project_id: int, tools: List[str], once: bool, interval_minutes: int) -> None:
    cfg = Config.from_env()
    downloader = ProcoreAutoDownloader(cfg)

    while True:
        print(f"\n[run] starting sync at {utc_now_iso()} for project {project_id}")
        try:
            await downloader.sync_project(project_id=project_id, tools=tools)
        except Exception as exc:
            print(f"[run] sync failed: {exc}")

        if once:
            break

        sleep_seconds = max(60, interval_minutes * 60)
        print(f"[run] next sync in {interval_minutes} minute(s)")
        await asyncio.sleep(sleep_seconds)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Procore auto-downloader")
    subparsers = parser.add_subparsers(dest="command", required=True)

    bootstrap = subparsers.add_parser("bootstrap", help="Token + companies/projects + one drawing PDF test")
    bootstrap.add_argument("--project-id", type=int, default=None, help="Procore project ID")

    sync = subparsers.add_parser("sync", help="Incremental sync for all tools")
    sync.add_argument("--project-id", type=int, default=None, help="Procore project ID")
    sync.add_argument(
        "--tools",
        nargs="+",
        default=["drawings", "submittals", "rfis", "specifications"],
        choices=["drawings", "submittals", "rfis", "specifications"],
        help="Tools to sync",
    )
    sync.add_argument(
        "--once",
        type=lambda v: str(v).lower() not in {"false", "0", "no"},
        default=True,
        help="Run once (true/false). false = loop scheduler mode",
    )
    sync.add_argument("--interval-minutes", type=int, default=60, help="Loop interval in minutes")

    return parser.parse_args()


def resolve_project_id(arg_project_id: Optional[int], cfg_project_id: Optional[int]) -> int:
    project_id = arg_project_id or cfg_project_id
    if not project_id:
        raise ValueError("Project ID is required. Set --project-id or PROCORE_PROJECT_ID.")
    return project_id


if __name__ == "__main__":
    from procore_auto_downloader_impl import main as impl_main

    raise SystemExit(impl_main())
