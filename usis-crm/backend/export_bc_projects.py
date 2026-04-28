"""
Export all BuildingConnected projects directly from the BC API to JSON.
Reads credentials from the same database/config that bc_polling_service.py uses.

Usage:
    python export_bc_projects.py
    python export_bc_projects.py --output my_projects.json
    python export_bc_projects.py --pretty
"""

import sys
import os
import json
import argparse
from datetime import datetime

# Force UTF-8 output on Windows terminals
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')

# Make sure backend packages are importable
sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))  # usis-crm root for bc_polling_service

from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(__file__), '.env'))

import requests

# ── Reuse the existing service for auth ──────────────────────────────────────
from bc_polling_service import BCPollingService

BC_API_BASE = 'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities'
PAGE_SIZE   = 100    # BC API max is 100 per page
MAX_PAGES   = 2000   # safety ceiling


def fetch_all_opportunities(svc: BCPollingService) -> list:
    headers = svc.get_bc_headers()
    if not headers:
        print("❌ Could not obtain BC auth headers. "
              "Make sure an Autodesk account is connected via Admin → BuildingConnected Settings.")
        sys.exit(1)

    url        = f"{BC_API_BASE}?limit={PAGE_SIZE}"
    all_opps   = []
    page       = 0
    base_host  = 'https://developer.api.autodesk.com'

    while url and page < MAX_PAGES:
        page += 1
        print(f"  📄 Page {page} — fetching {url[:80]}…", end='', flush=True)

        resp = requests.get(url, headers=headers, timeout=30)

        if resp.status_code == 401:
            print(f"\n❌ 401 Unauthorised — token may be expired.")
            sys.exit(1)
        if resp.status_code == 403:
            print(f"\n❌ 403 Forbidden — check app permissions / scopes.")
            sys.exit(1)
        if resp.status_code != 200:
            print(f"\n❌ Unexpected status {resp.status_code}: {resp.text[:200]}")
            sys.exit(1)

        data = resp.json()
        records = data.get('data') or data.get('results') or []
        all_opps.extend([r for r in records if isinstance(r, dict)])
        print(f" → {len(records)} records (total so far: {len(all_opps)})")

        pagination = data.get('pagination') or {}
        next_url   = pagination.get('nextUrl') if isinstance(pagination, dict) else None
        if next_url:
            url = next_url if str(next_url).startswith('http') else f"{base_host}{next_url}"
        else:
            url = None

    return all_opps


def main():
    parser = argparse.ArgumentParser(description="Export all BC opportunities to JSON")
    parser.add_argument('--output', '-o', default='', help='Output file path (default: bc_projects_YYYYMMDD_HHMMSS.json)')
    parser.add_argument('--pretty', '-p', action='store_true', help='Pretty-print JSON (indented)')
    args = parser.parse_args()

    output_file = args.output or f"bc_projects_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"

    print("🔗 Connecting to BuildingConnected API…")
    svc = BCPollingService.__new__(BCPollingService)
    svc._projects_varchar_limits = None
    # Initialise just enough of the service for token retrieval
    BCPollingService.__init__(svc)

    print("📡 Fetching all opportunities from BC…")
    opportunities = fetch_all_opportunities(svc)

    print(f"\n✅ Fetched {len(opportunities)} total opportunities")

    payload = {
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "total": len(opportunities),
        "opportunities": opportunities,
    }

    indent = 2 if args.pretty else None
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(payload, f, indent=indent, default=str)

    size_kb = os.path.getsize(output_file) / 1024
    print(f"💾 Saved to: {output_file}  ({size_kb:.1f} KB)")


if __name__ == '__main__':
    main()
