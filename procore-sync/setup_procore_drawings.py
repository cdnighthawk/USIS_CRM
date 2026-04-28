#!/usr/bin/env python3
"""
setup_procore_drawings.py
=========================
Automates initial configuration of the Procore Drawings tool for a project:
  - Creates / updates drawing disciplines in the desired order
  - Configures discipline abbreviations for OCR auto-assignment
  - Sets display order (position) where the API supports it
  - Idempotent: safe to run multiple times

Requirements
------------
    pip install requests tabulate

Usage
-----
    # Minimal (token from env-var)
    PROCORE_TOKEN=<token> python setup_procore_drawings.py \
        --company-id 12345 --project-id 67890

    # Explicit token + custom discipline file
    python setup_procore_drawings.py \
        --company-id 12345 --project-id 67890 \
        --token eyJ... \
        --disciplines disciplines.json \
        --dry-run

    # disciplines.json format (override the built-in defaults):
    [
      {"name": "General",         "abbreviation": "G",  "description": "General notes"},
      {"name": "Architectural",   "abbreviation": "A"},
      ...
    ]

Security note
-------------
Never hard-code tokens in source files.  Pass via --token flag or the
PROCORE_TOKEN environment variable (preferred for CI/CD).
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import sys
import time
from typing import Any

import requests
from tabulate import tabulate

# ---------------------------------------------------------------------------
# Default discipline list
# Edit here or supply a JSON file via --disciplines to customise.
# Each entry: name (required), abbreviation (required), description (optional)
# The list order becomes the desired display order in Procore.
# ---------------------------------------------------------------------------
DEFAULT_DISCIPLINES: list[dict[str, str]] = [
    {"name": "General",          "abbreviation": "G",   "description": "General notes and project information"},
    {"name": "Civil",            "abbreviation": "C",   "description": "Civil / site engineering"},
    {"name": "Landscape",        "abbreviation": "L",   "description": "Landscape architecture"},
    {"name": "Architectural",    "abbreviation": "A",   "description": "Architectural drawings"},
    {"name": "Structural",       "abbreviation": "S",   "description": "Structural / framing"},
    {"name": "Mechanical",       "abbreviation": "M",   "description": "Mechanical / HVAC"},
    {"name": "Electrical",       "abbreviation": "E",   "description": "Electrical"},
    {"name": "Plumbing",         "abbreviation": "P",   "description": "Plumbing"},
    {"name": "Fire Protection",  "abbreviation": "FP",  "description": "Fire protection / sprinklers"},
    {"name": "Technology",       "abbreviation": "T",   "description": "Low-voltage / technology"},
    {"name": "Interior",         "abbreviation": "I",   "description": "Interior design"},
    {"name": "Geotechnical",     "abbreviation": "GT",  "description": "Geotechnical / soils"},
    {"name": "Acoustics",        "abbreviation": "AC",  "description": "Acoustical design"},
]

# ---------------------------------------------------------------------------
# Procore API base URL
# ---------------------------------------------------------------------------
BASE_URL = "https://api.procore.com/rest/v1.0"

# Retry configuration for rate-limit / transient errors
MAX_RETRIES   = 5
BACKOFF_BASE  = 2   # seconds; exponential: 2, 4, 8, 16, 32 …
RETRY_STATUSES = {429, 500, 502, 503, 504}

log = logging.getLogger("procore_drawings_setup")


# ===========================================================================
# HTTP client
# ===========================================================================

class ProcoreClient:
    """Thin wrapper around `requests.Session` that handles auth, company
    context, retries, and rate-limit back-off."""

    def __init__(self, token: str, company_id: int, dry_run: bool = False):
        self.company_id = company_id
        self.dry_run    = dry_run
        self._session   = requests.Session()
        self._session.headers.update({
            "Authorization": f"Bearer {token}",
            "Content-Type":  "application/json",
            "Accept":        "application/json",
        })

    # ------------------------------------------------------------------
    # Internal request helper
    # ------------------------------------------------------------------

    def _request(
        self,
        method:  str,
        path:    str,
        *,
        params:  dict | None = None,
        payload: dict | None = None,
    ) -> Any:
        """Execute an HTTP request with exponential back-off on transient
        failures.  Returns the parsed JSON body (or None for 204 responses).
        Raises `RuntimeError` on unrecoverable errors."""

        url = f"{BASE_URL}{path}"
        # Always inject Procore-Company-Id header
        headers = {"Procore-Company-Id": str(self.company_id)}

        for attempt in range(1, MAX_RETRIES + 1):
            try:
                resp = self._session.request(
                    method, url,
                    params=params,
                    json=payload,
                    headers=headers,
                    timeout=30,
                )
            except requests.RequestException as exc:
                if attempt == MAX_RETRIES:
                    raise RuntimeError(f"Network error on {method} {path}: {exc}") from exc
                wait = BACKOFF_BASE ** attempt
                log.warning("Network error (attempt %d/%d), retrying in %ds: %s",
                            attempt, MAX_RETRIES, wait, exc)
                time.sleep(wait)
                continue

            if resp.status_code == 204:
                return None

            if resp.status_code in RETRY_STATUSES:
                if attempt == MAX_RETRIES:
                    raise RuntimeError(
                        f"HTTP {resp.status_code} on {method} {path} after {MAX_RETRIES} attempts"
                    )
                retry_after = int(resp.headers.get("Retry-After", BACKOFF_BASE ** attempt))
                log.warning("HTTP %d – retrying in %ds (attempt %d/%d)",
                            resp.status_code, retry_after, attempt, MAX_RETRIES)
                time.sleep(retry_after)
                continue

            if resp.status_code == 401:
                raise RuntimeError(
                    "401 Unauthorized – check your access token and Procore-Company-Id."
                )
            if resp.status_code == 403:
                raise RuntimeError(
                    f"403 Forbidden on {method} {path} – your token may lack the "
                    "'drawings' or 'admin' scope for this project."
                )
            if not resp.ok:
                try:
                    detail = resp.json()
                except Exception:
                    detail = resp.text[:400]
                raise RuntimeError(
                    f"HTTP {resp.status_code} on {method} {path}: {detail}"
                )

            try:
                return resp.json()
            except ValueError:
                return {}   # empty body

        # Should never reach here
        raise RuntimeError(f"Exceeded retry limit for {method} {path}")

    # ------------------------------------------------------------------
    # Convenience verbs
    # ------------------------------------------------------------------

    def get(self, path: str, *, params: dict | None = None) -> Any:
        return self._request("GET", path, params=params)

    def post(self, path: str, payload: dict) -> Any:
        if self.dry_run:
            log.info("[DRY-RUN] POST %s  body=%s", path, json.dumps(payload))
            return {}
        return self._request("POST", path, payload=payload)

    def patch(self, path: str, payload: dict) -> Any:
        if self.dry_run:
            log.info("[DRY-RUN] PATCH %s  body=%s", path, json.dumps(payload))
            return {}
        return self._request("PATCH", path, payload=payload)

    def put(self, path: str, payload: dict) -> Any:
        if self.dry_run:
            log.info("[DRY-RUN] PUT %s  body=%s", path, json.dumps(payload))
            return {}
        return self._request("PUT", path, payload=payload)

    def delete(self, path: str) -> Any:
        if self.dry_run:
            log.info("[DRY-RUN] DELETE %s", path)
            return {}
        return self._request("DELETE", path)

    def paginate(self, path: str, *, params: dict | None = None) -> list:
        """Collect all pages of a paginated GET endpoint."""
        params = dict(params or {})
        params.setdefault("per_page", 100)
        page   = 1
        result = []
        while True:
            params["page"] = page
            chunk = self.get(path, params=params)
            if not chunk:
                break
            result.extend(chunk)
            if len(chunk) < params["per_page"]:
                break
            page += 1
        return result


# ===========================================================================
# Drawing Disciplines
# ===========================================================================

class DrawingDisciplineManager:
    """Manages Procore Drawing Disciplines for a single project.

    Relevant API endpoints (Procore REST v1.0):
      GET    /projects/{id}/drawing_disciplines
      POST   /projects/{id}/drawing_disciplines
      PATCH  /projects/{id}/drawing_disciplines/{disc_id}
      DELETE /projects/{id}/drawing_disciplines/{disc_id}

    The `position` field controls display order.  Not all Procore plans expose
    all fields; the script gracefully skips unsupported operations.

    Discipline Abbreviations
    ------------------------
    Procore ties OCR auto-assignment to the `abbreviation` field on a
    discipline.  When a drawing sheet number starts with the abbreviation
    (e.g. "A-101" → abbreviation "A" → Architectural), Procore assigns it
    automatically during upload.

    NOTE: If your Procore plan exposes a separate
    /projects/{id}/drawing_discipline_abbreviations endpoint, swap in that
    path below.  Most plans handle abbreviations as a field on the discipline
    resource itself.
    """

    def __init__(self, client: ProcoreClient, project_id: int):
        self.client     = client
        self.project_id = project_id
        self._base      = f"/projects/{project_id}/drawing_disciplines"

    # ------------------------------------------------------------------
    # Read
    # ------------------------------------------------------------------

    def list_existing(self) -> list[dict]:
        """Return all existing disciplines sorted by position."""
        try:
            disciplines = self.client.paginate(self._base)
        except RuntimeError as exc:
            log.warning("Could not list drawing disciplines: %s", exc)
            return []
        # Sort by position ascending; fall back to id
        return sorted(disciplines, key=lambda d: (d.get("position") or 0, d.get("id", 0)))

    # ------------------------------------------------------------------
    # Create / update single discipline
    # ------------------------------------------------------------------

    def _create(self, name: str, abbreviation: str, description: str, position: int) -> dict:
        """POST a new discipline."""
        payload = {
            "drawing_discipline": {
                "name":         name,
                "abbreviation": abbreviation,
                "description":  description,
                "position":     position,
            }
        }
        log.info("  CREATE discipline %-20s  abbr=%-4s  pos=%d", name, abbreviation, position)
        result = self.client.post(self._base, payload)
        return result if result else {}

    def _update(
        self,
        disc_id:      int,
        name:         str,
        abbreviation: str,
        description:  str,
        position:     int,
        current:      dict,
    ) -> dict:
        """PATCH an existing discipline only if something changed."""
        changes: dict[str, Any] = {}
        if current.get("name")         != name:         changes["name"]         = name
        if current.get("abbreviation") != abbreviation: changes["abbreviation"] = abbreviation
        if current.get("description")  != description:  changes["description"]  = description
        if current.get("position")     != position:     changes["position"]     = position

        if not changes:
            log.info("  SKIP   discipline %-20s  (no changes)", name)
            return current

        payload = {"drawing_discipline": changes}
        log.info("  UPDATE discipline %-20s  changes=%s", name, list(changes.keys()))
        result = self.client.patch(f"{self._base}/{disc_id}", payload)
        return result if result else current

    # ------------------------------------------------------------------
    # Main sync logic
    # ------------------------------------------------------------------

    def sync(self, desired: list[dict[str, str]]) -> list[dict]:
        """Synchronise disciplines to match *desired* list (order matters).

        Strategy:
          1. Fetch existing disciplines from Procore.
          2. For each desired discipline (by name, case-insensitive):
               - If missing → create it at the desired position.
               - If present → update abbreviation / description / position.
          3. Report any extra disciplines in Procore not in the desired list
             (we never auto-delete to avoid breaking drawings already assigned).

        Returns the refreshed discipline list after sync.
        """
        existing   = self.list_existing()
        # Build lookup: lowercase name → discipline dict
        by_name    = {d["name"].lower(): d for d in existing}
        # Build lookup: abbreviation (upper) → discipline dict
        by_abbr    = {d.get("abbreviation", "").upper(): d for d in existing}

        synced_ids: set[int] = set()

        for position, entry in enumerate(desired, start=1):
            name         = entry["name"].strip()
            abbreviation = entry["abbreviation"].strip().upper()
            description  = entry.get("description", "").strip()

            existing_disc = by_name.get(name.lower()) or by_abbr.get(abbreviation)

            if existing_disc:
                result = self._update(
                    disc_id      = existing_disc["id"],
                    name         = name,
                    abbreviation = abbreviation,
                    description  = description,
                    position     = position,
                    current      = existing_disc,
                )
                synced_ids.add(existing_disc["id"])
            else:
                result = self._create(name, abbreviation, description, position)
                if result and result.get("id"):
                    synced_ids.add(result["id"])

        # Report extras
        extra = [d for d in existing if d.get("id") not in synced_ids]
        if extra:
            log.warning(
                "\n⚠️  The following disciplines exist in Procore but are NOT in your desired "
                "list.\n   They were NOT deleted (drawings may be assigned to them).\n"
                "   Remove manually in Procore if needed:\n%s",
                "\n".join(f"     • {d['name']} (id={d['id']}, abbr={d.get('abbreviation','')})"
                          for d in extra)
            )

        return self.list_existing()


# ===========================================================================
# Discipline Abbreviations (separate endpoint – some Procore plans)
# ===========================================================================

class DisciplineAbbreviationManager:
    """Handles /projects/{id}/drawing_discipline_abbreviations if exposed.

    Many Procore accounts surface abbreviation management only on the
    discipline resource itself (field `abbreviation`).  This class attempts
    the dedicated endpoint and gracefully falls back.
    """

    def __init__(self, client: ProcoreClient, project_id: int):
        self.client     = client
        self.project_id = project_id
        self._base      = f"/projects/{project_id}/drawing_discipline_abbreviations"
        self._available = None  # lazily checked

    def _endpoint_available(self) -> bool:
        if self._available is None:
            try:
                self.client.get(self._base, params={"per_page": 1, "page": 1})
                self._available = True
            except RuntimeError:
                self._available = False
                log.debug(
                    "Dedicated abbreviation endpoint not available for this plan; "
                    "abbreviations are managed via the discipline resource."
                )
        return self._available

    def sync(self, desired: list[dict[str, str]], discipline_map: dict[str, int]) -> None:
        """If the dedicated endpoint exists, ensure every desired discipline
        has the correct abbreviation registered there as well.

        discipline_map: name.lower() → discipline_id
        """
        if not self._endpoint_available():
            log.info("Abbreviation endpoint not available – handled via discipline.abbreviation field.")
            return

        try:
            existing_abbrs = self.client.paginate(self._base)
        except RuntimeError:
            return

        # Build lookup: abbreviation.upper() → abbr record
        by_abbr = {r.get("abbreviation", "").upper(): r for r in existing_abbrs}

        for entry in desired:
            abbr    = entry["abbreviation"].strip().upper()
            name    = entry["name"].strip()
            disc_id = discipline_map.get(name.lower())
            if not disc_id:
                continue

            existing_rec = by_abbr.get(abbr)
            if existing_rec:
                # Already exists – update if discipline linkage differs
                if existing_rec.get("drawing_discipline_id") != disc_id:
                    log.info("  UPDATE abbreviation %s → discipline_id=%d", abbr, disc_id)
                    self.client.patch(
                        f"{self._base}/{existing_rec['id']}",
                        {"drawing_discipline_abbreviation": {"drawing_discipline_id": disc_id}},
                    )
                else:
                    log.info("  SKIP   abbreviation %s  (already correct)", abbr)
            else:
                log.info("  CREATE abbreviation %s  → discipline_id=%d", abbr, disc_id)
                self.client.post(
                    self._base,
                    {"drawing_discipline_abbreviation": {
                        "abbreviation":          abbr,
                        "drawing_discipline_id": disc_id,
                    }},
                )


# ===========================================================================
# Verification / reporting
# ===========================================================================

def print_summary(disciplines: list[dict]) -> None:
    """Print a formatted table of the final discipline configuration."""
    rows = []
    for disc in sorted(disciplines, key=lambda d: (d.get("position") or 0, d.get("id", 0))):
        rows.append([
            disc.get("position", "—"),
            disc.get("id", "—"),
            disc.get("name", "—"),
            disc.get("abbreviation", "—"),
            disc.get("description", ""),
        ])
    print("\n" + "=" * 70)
    print("  FINAL DRAWING DISCIPLINE CONFIGURATION")
    print("=" * 70)
    print(tabulate(
        rows,
        headers=["Position", "ID", "Name", "Abbr", "Description"],
        tablefmt="rounded_outline",
    ))
    print()


# ===========================================================================
# Entry point
# ===========================================================================

def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Configure Procore Drawing Disciplines for a project.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument("--company-id",   required=True,  type=int,
                        help="Procore Company ID")
    parser.add_argument("--project-id",   required=True,  type=int,
                        help="Procore Project ID")
    parser.add_argument("--token",        default=None,
                        help="OAuth2 Bearer token (default: $PROCORE_TOKEN env var)")
    parser.add_argument("--disciplines",  default=None,
                        help="Path to a JSON file with custom discipline list "
                             "(overrides built-in defaults)")
    parser.add_argument("--dry-run",      action="store_true",
                        help="Print what would be changed without actually doing it")
    parser.add_argument("--verbose", "-v", action="store_true",
                        help="Enable DEBUG logging")
    return parser.parse_args()


def load_disciplines(path: str | None) -> list[dict[str, str]]:
    """Load discipline list from JSON file or return the built-in defaults."""
    if path:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        log.info("Loaded %d disciplines from %s", len(data), path)
        return data
    log.info("Using built-in default discipline list (%d entries)", len(DEFAULT_DISCIPLINES))
    return DEFAULT_DISCIPLINES


def main() -> int:
    args = parse_args()

    logging.basicConfig(
        level   = logging.DEBUG if args.verbose else logging.INFO,
        format  = "%(asctime)s  %(levelname)-8s  %(message)s",
        datefmt = "%H:%M:%S",
    )

    # ── Token resolution ──────────────────────────────────────────────
    token = args.token or os.environ.get("PROCORE_TOKEN")
    if not token:
        log.error(
            "No access token provided.  Use --token or set the PROCORE_TOKEN "
            "environment variable.\n\n"
            "To obtain a token:\n"
            "  1. Client Credentials (M2M / service accounts):\n"
            "       POST https://login.procore.com/oauth/token\n"
            "       body: grant_type=client_credentials\n"
            "             &client_id=<YOUR_CLIENT_ID>\n"
            "             &client_secret=<YOUR_CLIENT_SECRET>\n\n"
            "  2. Authorization Code (user context):\n"
            "       Follow the OAuth2 redirect flow in Procore Developer docs,\n"
            "       then exchange the code for a Bearer token.\n"
        )
        return 1

    if args.dry_run:
        log.info("🔍 DRY-RUN mode – no changes will be written to Procore")

    desired = load_disciplines(args.disciplines)

    # ── Validate desired list ─────────────────────────────────────────
    for i, entry in enumerate(desired):
        if not entry.get("name") or not entry.get("abbreviation"):
            log.error("Entry %d is missing 'name' or 'abbreviation': %s", i, entry)
            return 1

    # ── Client ───────────────────────────────────────────────────────
    client = ProcoreClient(
        token      = token,
        company_id = args.company_id,
        dry_run    = args.dry_run,
    )

    # ── Disciplines ───────────────────────────────────────────────────
    log.info("\n── Step 1: Sync Drawing Disciplines ──────────────────────────────")
    disc_manager = DrawingDisciplineManager(client, args.project_id)

    try:
        final_disciplines = disc_manager.sync(desired)
    except RuntimeError as exc:
        log.error("Failed to sync disciplines: %s", exc)
        return 1

    # Build name → id map for abbreviation step
    discipline_map: dict[str, int] = {
        d["name"].lower(): d["id"] for d in final_disciplines
    }

    # ── Abbreviations (dedicated endpoint if available) ───────────────
    log.info("\n── Step 2: Sync Discipline Abbreviations ────────────────────────")
    abbr_manager = DisciplineAbbreviationManager(client, args.project_id)
    try:
        abbr_manager.sync(desired, discipline_map)
    except RuntimeError as exc:
        log.warning("Abbreviation sync partially failed: %s", exc)

    # ── Summary ───────────────────────────────────────────────────────
    log.info("\n── Step 3: Verification ─────────────────────────────────────────")
    try:
        final = DrawingDisciplineManager(client, args.project_id).list_existing()
        print_summary(final)
    except RuntimeError as exc:
        log.warning("Could not fetch final state for summary: %s", exc)

    # ── Manual UI steps (when API doesn't expose full reorder) ────────
    print(
        "╔══════════════════════════════════════════════════════════════════╗\n"
        "║  MANUAL STEPS (if display order is still wrong in Procore UI)   ║\n"
        "╠══════════════════════════════════════════════════════════════════╣\n"
        "║  The Procore REST API may not persist drag-and-drop order on all ║\n"
        "║  plan types.  If the discipline order looks wrong after running  ║\n"
        "║  this script, do the following in the Procore Web UI:            ║\n"
        "║                                                                  ║\n"
        "║  1. Open the project → Drawings tool → Configuration (gear icon) ║\n"
        "║  2. Click 'Discipline Abbreviation Setup'                        ║\n"
        "║  3. Drag disciplines into the order shown in the summary above   ║\n"
        "║  4. Save.                                                        ║\n"
        "║                                                                  ║\n"
        "║  The 'abbreviation' column controls OCR auto-assignment:         ║\n"
        "║    Drawing number prefix A-xxx  → Architectural (abbr: A)        ║\n"
        "║    Drawing number prefix FP-xxx → Fire Protection (abbr: FP)     ║\n"
        "║    etc.                                                           ║\n"
        "╚══════════════════════════════════════════════════════════════════╝\n"
    )

    if args.dry_run:
        log.info("✅ Dry-run complete – no changes were made.")
    else:
        log.info("✅ Procore Drawings setup complete.")

    return 0


if __name__ == "__main__":
    sys.exit(main())
