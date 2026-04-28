"""
Projects module
"""

from flask import Blueprint, request, jsonify, Response
from flask_cors import cross_origin
import psycopg2
from psycopg2.extras import RealDictCursor, Json
import os
import sys
import requests
import logging
import threading
import time
import re
import csv
import io
from datetime import datetime

from core.auth.routes import token_required

# Database configuration
DB_CONFIG = {
    "dbname": os.getenv('DB_NAME', 'CRM'),
    "user": os.getenv('DB_USER', 'postgres'),
    "password": os.getenv('DB_PASSWORD', 'Cosette1!2'),
    "host": os.getenv('DB_HOST', 'localhost'),
    "port": os.getenv('DB_PORT', '5432'),
}

projects = Blueprint('projects', __name__, url_prefix='/api/projects')
logger = logging.getLogger(__name__)
_indexes_ensured = False
_indexes_lock = threading.Lock()

def get_db_connection():
    """Create and return a database connection"""
    return psycopg2.connect(**DB_CONFIG)


PROJECT_SPEC_VENDOR_STATUS_VALUES = {'approved', 'preferred', 'disqualified'}
AUTO_CONSOLIDATE_ESTIMATE_PROJECTS = os.getenv('AUTO_CONSOLIDATE_ESTIMATE_PROJECTS', 'true').strip().lower() not in {'0', 'false', 'no', 'off'}


def _coerce_project_spec_vendor_status(value, fallback='approved'):
    status = str(value or fallback).strip().lower()
    return status if status in PROJECT_SPEC_VENDOR_STATUS_VALUES else fallback


def _normalize_project_spec_vendors_payload(payload):
    """Accepts either flat spec_vendors[] or grouped[] payloads."""
    if not isinstance(payload, dict):
        return []

    normalized = []

    raw_items = payload.get('spec_vendors') or payload.get('specVendors') or []
    if isinstance(raw_items, list):
        for item in raw_items:
            if not isinstance(item, dict):
                continue
            normalized.append(item)

    raw_groups = payload.get('groups') or []
    if isinstance(raw_groups, list):
        for group in raw_groups:
            if not isinstance(group, dict):
                continue
            pjcc_id = group.get('project_job_cost_code_id') or group.get('projectJobCostCodeId')
            vendors = group.get('vendors') or []
            if not isinstance(vendors, list):
                continue
            for vendor in vendors:
                if not isinstance(vendor, dict):
                    continue
                normalized.append({
                    **vendor,
                    'project_job_cost_code_id': pjcc_id,
                })

    return normalized


def _normalize_project_merge_text(value):
    text = re.sub(r'\(.*?\)', ' ', str(value or '').lower())
    text = re.sub(r'[^a-z0-9]+', ' ', text)
    return re.sub(r'\s+', ' ', text).strip()


def _project_merge_key(project_row):
    project_number = _normalize_project_merge_text(project_row.get('project_number'))
    if project_number and any(ch.isdigit() for ch in project_number):
        return f'number:{project_number}'

    project_name = _normalize_project_merge_text(project_row.get('project_name'))
    code_match = re.search(r'\b([a-z0-9]+(?:-[a-z0-9]+)*\d[a-z0-9-]*)\b', project_name)
    if code_match:
        return f'code:{code_match.group(1)}'

    if project_name:
        return f'name:{project_name}'

    return None


def _merge_estimate_project_group(cursor, rows, primary_id):
    if len(rows) < 2:
        return 0

    row_map = {int(row['id']): row for row in rows}
    if primary_id not in row_map:
        primary_id = min(row_map)

    secondary_ids = [rid for rid in row_map if rid != primary_id]
    combined_trades: list[str] = []
    seen_trade_keys = set()
    combined_gc_contacts: list[dict] = []
    seen_gc_contact_keys = set()

    for row in rows:
        trade_val = str(row.get('trade') or '').strip()
        if trade_val:
            key = trade_val.lower()
            if key not in seen_trade_keys:
                seen_trade_keys.add(key)
                combined_trades.append(trade_val)

        existing_trades = row.get('trades') or []
        if isinstance(existing_trades, list):
            for trade_item in existing_trades:
                trade_name = str(trade_item or '').strip()
                if not trade_name:
                    continue
                key = trade_name.lower()
                if key not in seen_trade_keys:
                    seen_trade_keys.add(key)
                    combined_trades.append(trade_name)

        client_name = str(row.get('client_name') or '').strip()
        if client_name:
            key = f'{client_name.lower()}||'
            if key not in seen_gc_contact_keys:
                seen_gc_contact_keys.add(key)
                combined_gc_contacts.append({'name': client_name})

        contacts = row.get('gc_contacts') or []
        if isinstance(contacts, list):
            for contact in contacts:
                if not isinstance(contact, dict):
                    continue
                name = str(contact.get('name') or '').strip().lower()
                email = str(contact.get('email') or '').strip().lower()
                phone = str(contact.get('phone') or '').strip().lower()
                key = f'{name}|{email}|{phone}'
                if key not in seen_gc_contact_keys:
                    seen_gc_contact_keys.add(key)
                    combined_gc_contacts.append(contact)

    for sec_id in secondary_ids:
        cursor.execute('UPDATE bc_project_changes SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
        cursor.execute('UPDATE estimates SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
        cursor.execute('UPDATE leads SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
        cursor.execute('UPDATE rfis SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
        cursor.execute('UPDATE submittals SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
        cursor.execute('UPDATE drawings SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))

    primary_trade = ', '.join(combined_trades) if combined_trades else None
    cursor.execute(
        '''
        UPDATE projects
        SET trade = %s,
            trades = %s,
            gc_contacts = %s,
            updated_at = NOW()
        WHERE id = %s
        ''',
        (primary_trade, Json(combined_trades), Json(combined_gc_contacts), primary_id),
    )

    for sec_id in secondary_ids:
        cursor.execute('DELETE FROM projects WHERE id = %s', (sec_id,))

    return len(rows)


def auto_consolidate_estimate_projects_for_project(project_id):
    if not AUTO_CONSOLIDATE_ESTIMATE_PROJECTS:
        return {'merged': 0, 'group_key': None}

    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute(
            '''
            SELECT id, project_number, project_name, trade, trades, gc_contacts, client_name
            FROM projects
            WHERE project_stage = 'estimates'
              AND COALESCE(is_archived, FALSE) = FALSE
              AND id = %s
            ''',
            (int(project_id),),
        )
        anchor = cursor.fetchone()
        if not anchor:
            return {'merged': 0, 'group_key': None}

        group_key = _project_merge_key(anchor)
        if not group_key:
            return {'merged': 0, 'group_key': None}

        cursor.execute(
            '''
            SELECT id, project_number, project_name, trade, trades, gc_contacts, client_name
            FROM projects
            WHERE project_stage = 'estimates'
              AND COALESCE(is_archived, FALSE) = FALSE
            ORDER BY id ASC
            ''',
        )
        all_rows = cursor.fetchall()

        grouped = [row for row in all_rows if _project_merge_key(row) == group_key]
        if len(grouped) < 2:
            return {'merged': 0, 'group_key': group_key}

        primary_id = min(int(row['id']) for row in grouped)
        merged_count = _merge_estimate_project_group(cursor, grouped, primary_id)
        conn.commit()
        logger.info('Auto consolidated estimate projects: key=%s primary_id=%s merged_count=%s', group_key, primary_id, merged_count)
        return {'merged': merged_count, 'group_key': group_key, 'primary_id': primary_id}
    except Exception:
        if conn:
            conn.rollback()
        logger.exception('Auto consolidate estimate projects failed for project_id=%s', project_id)
        return {'merged': 0, 'group_key': None}
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


def ensure_projects_query_indexes():
    """Ensure frequently used projects/leads query indexes exist (run once per process)."""
    global _indexes_ensured
    if _indexes_ensured:
        return

    with _indexes_lock:
        if _indexes_ensured:
            return

        conn = None
        cursor = None
        try:
            conn = get_db_connection()
            cursor = conn.cursor()
            cursor.execute("CREATE INDEX IF NOT EXISTS idx_projects_stage ON projects(project_stage)")
            cursor.execute("CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status)")
            cursor.execute("CREATE INDEX IF NOT EXISTS idx_projects_due_date ON projects(due_date)")
            cursor.execute("CREATE INDEX IF NOT EXISTS idx_leads_submission_state ON leads(submission_state)")
            cursor.execute("CREATE INDEX IF NOT EXISTS idx_leads_is_archived ON leads(is_archived)")
            cursor.execute("CREATE INDEX IF NOT EXISTS idx_leads_due_date ON leads(due_date)")
            cursor.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS bc_sync_status VARCHAR(20) DEFAULT 'unknown'")
            cursor.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS bc_sync_error TEXT")
            cursor.execute("ALTER TABLE leads ADD COLUMN IF NOT EXISTS bc_sync_status VARCHAR(20) DEFAULT 'unknown'")
            cursor.execute("ALTER TABLE leads ADD COLUMN IF NOT EXISTS bc_sync_error TEXT")
            conn.commit()
            _indexes_ensured = True
        except Exception:
            if conn:
                conn.rollback()
            logger.exception('Failed to ensure projects/leads query indexes')
        finally:
            if cursor:
                cursor.close()
            if conn:
                conn.close()


def get_bc_polling_service_class():
    """Resolve and return BCPollingService class with path fallback."""
    try:
        from bc_polling_service import BCPollingService  # type: ignore
        return BCPollingService
    except ModuleNotFoundError:
        # Fallback when backend is started with cwd that doesn't include project root
        project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
        if project_root not in sys.path:
            sys.path.insert(0, project_root)

        from bc_polling_service import BCPollingService  # type: ignore
        return BCPollingService


def ensure_estimates_table_for_autopopulate(cur):
    """Create estimates table if missing so status transition automation can seed defaults."""
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS estimates (
            id SERIAL PRIMARY KEY,
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            estimate_number VARCHAR(50) NULL,
            revision_number INTEGER NOT NULL DEFAULT 1,
            title VARCHAR(255) NULL,
            estimated_value NUMERIC(14,2) NOT NULL DEFAULT 0,
            due_date DATE NULL,
            submission_state VARCHAR(50) NOT NULL DEFAULT 'DRAFT',
            outcome_state VARCHAR(50) NOT NULL DEFAULT 'PENDING',
            submission_date DATE NULL,
            estimator VARCHAR(120) NULL,
            estimate_date DATE NULL,
            overall_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            material_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            labor_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            subcontractor_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            equipment_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            other_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            contingency_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            overhead_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            profit_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
            total_with_markup NUMERIC(14,2) NOT NULL DEFAULT 0,
            scope_of_work TEXT NULL,
            exclusions TEXT NULL,
            assumptions TEXT NULL,
            notes TEXT NULL,
            attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
            install_location VARCHAR(120) NULL,
            install_year INTEGER NULL,
            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    # Existing DBs may have an older estimates schema; backfill required columns.
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS estimate_number VARCHAR(50)")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS revision_number INTEGER NOT NULL DEFAULT 1")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS title VARCHAR(255)")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS estimated_value NUMERIC(14,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS due_date DATE")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS submission_state VARCHAR(50) NOT NULL DEFAULT 'DRAFT'")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS outcome_state VARCHAR(50) NOT NULL DEFAULT 'PENDING'")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS submission_date DATE")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS estimator VARCHAR(120)")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS estimate_date DATE")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS overall_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS material_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS labor_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS subcontractor_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS equipment_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS other_markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS contingency_percent NUMERIC(8,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS overhead_percent NUMERIC(8,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS profit_percent NUMERIC(8,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS total_with_markup NUMERIC(14,2) NOT NULL DEFAULT 0")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS scope_of_work TEXT")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS exclusions TEXT")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS assumptions TEXT")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS notes TEXT")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS install_location VARCHAR(120)")
    cur.execute("ALTER TABLE estimates ADD COLUMN IF NOT EXISTS install_year INTEGER")


def infer_install_year(project):
    due_date = project.get('due_date')
    if isinstance(due_date, datetime):
        return due_date.year
    if isinstance(due_date, str):
        m = re.match(r'^(\d{4})', due_date.strip())
        if m:
            return int(m.group(1))
    return datetime.utcnow().year


def infer_install_location(cur, project):
    """Best-effort county extraction, then city/location fallback."""
    candidates = [
        (project.get('location') or '').strip(),
        (project.get('location_city') or '').strip(),
    ]

    # Try to detect a California county name from free text
    for text in candidates:
        if not text:
            continue
        cur.execute(
            """
            SELECT county_name
            FROM county_wage_mapping
            WHERE state_abbrev = 'CA'
              AND %s ILIKE ('%%' || county_name || '%%')
            ORDER BY LENGTH(county_name) DESC
            LIMIT 1
            """,
            (text,),
        )
        found = cur.fetchone()
        if found and found.get('county_name'):
            return str(found['county_name']).strip().title()

    # Fallbacks
    if candidates[1]:
        return candidates[1]
    if candidates[0]:
        return candidates[0]
    return None


def lookup_wage_rate_summary(cur, install_location, install_year, trade):
    """Resolve wage rate (county -> region/sub_area) for notification text."""
    if not install_location:
        return None

    loc = str(install_location).strip()
    yr = int(install_year or datetime.utcnow().year)
    tr = (trade or 'Carpenter').strip() or 'Carpenter'

    # Exact county mapping first
    cur.execute(
        """
        SELECT region, sub_area, determination
        FROM county_wage_mapping
        WHERE LOWER(county_name) = LOWER(%s)
          AND state_abbrev = 'CA'
          AND effective_year <= %s
        ORDER BY effective_year DESC
        LIMIT 1
        """,
        (loc.lower().replace(' county', '').strip(), yr),
    )
    mapping = cur.fetchone()

    if mapping:
        region = mapping.get('region')
        sub_area = mapping.get('sub_area')
        determination = mapping.get('determination')
    else:
        region = loc
        sub_area = None
        determination = None

    if sub_area is None:
        cur.execute(
            """
            SELECT region, sub_area, wage_year, trade, total_billable_rate
            FROM wage_rates
            WHERE LOWER(region) = LOWER(%s)
              AND LOWER(trade) = LOWER(%s)
              AND sub_area IS NULL
              AND wage_year <= %s
            ORDER BY wage_year DESC
            LIMIT 1
            """,
            (region, tr, yr),
        )
    else:
        cur.execute(
            """
            SELECT region, sub_area, wage_year, trade, total_billable_rate
            FROM wage_rates
            WHERE LOWER(region) = LOWER(%s)
              AND LOWER(trade) = LOWER(%s)
              AND sub_area = %s
              AND wage_year <= %s
            ORDER BY wage_year DESC
            LIMIT 1
            """,
            (region, tr, sub_area, yr),
        )
    row = cur.fetchone()

    # Fallback to Carpenter if requested trade doesn't have a rate
    if not row and tr.lower() != 'carpenter':
        if sub_area is None:
            cur.execute(
                """
                SELECT region, sub_area, wage_year, trade, total_billable_rate
                FROM wage_rates
                WHERE LOWER(region) = LOWER(%s)
                  AND LOWER(trade) = 'carpenter'
                  AND sub_area IS NULL
                  AND wage_year <= %s
                ORDER BY wage_year DESC
                LIMIT 1
                """,
                (region, yr),
            )
        else:
            cur.execute(
                """
                SELECT region, sub_area, wage_year, trade, total_billable_rate
                FROM wage_rates
                WHERE LOWER(region) = LOWER(%s)
                  AND LOWER(trade) = 'carpenter'
                  AND sub_area = %s
                  AND wage_year <= %s
                ORDER BY wage_year DESC
                LIMIT 1
                """,
                (region, sub_area, yr),
            )
        row = cur.fetchone()

    if not row:
        return None

    return {
        'region': row.get('region'),
        'sub_area': row.get('sub_area'),
        'wage_year': row.get('wage_year'),
        'trade': row.get('trade'),
        'total_billable_rate': float(row.get('total_billable_rate') or 0),
        'determination': determination,
    }


def ensure_estimate_seeded_for_estimating(cur, project):
    """Create (or backfill) estimate install fields when a project enters estimating."""
    ensure_estimates_table_for_autopopulate(cur)

    project_id = int(project.get('id'))
    install_location = infer_install_location(cur, project)
    install_year = infer_install_year(project)

    cur.execute(
        """
        SELECT id, install_location, install_year
        FROM estimates
        WHERE project_id = %s
        ORDER BY id ASC
        LIMIT 1
        """,
        (project_id,),
    )
    existing = cur.fetchone()

    created = False
    estimate_id = None

    if existing:
        estimate_id = int(existing['id'])
        update_loc = existing.get('install_location') or install_location
        update_year = existing.get('install_year') or install_year
        cur.execute(
            """
            UPDATE estimates
            SET install_location = %s,
                install_year = %s,
                updated_at = NOW()
            WHERE id = %s
            """,
            (update_loc, int(update_year), estimate_id),
        )
    else:
        cur.execute("SELECT COALESCE(MAX(id), 0) + 1 AS next_no FROM estimates WHERE project_id = %s", (project_id,))
        next_no = int(cur.fetchone()['next_no'])
        est_no = str(next_no).zfill(3)
        title = f"{(project.get('project_name') or 'Estimate').strip()} Estimate"
        estimated_value = project.get('estimated_value') or 0

        cur.execute(
            """
            INSERT INTO estimates (
                project_id, estimate_number, revision_number, title,
                estimated_value, due_date, submission_state, outcome_state,
                estimate_date, overall_markup_percent,
                contingency_percent, overhead_percent, profit_percent,
                total_with_markup, attachments, install_location, install_year
            ) VALUES (
                %s, %s, 1, %s,
                %s, %s, 'DRAFT', 'PENDING',
                %s, 0, 0, 0, 0,
                %s, '[]'::jsonb, %s, %s
            )
            RETURNING id
            """,
            (
                project_id,
                est_no,
                title,
                float(estimated_value or 0),
                project.get('due_date'),
                datetime.utcnow().date(),
                float(estimated_value or 0),
                install_location,
                int(install_year),
            ),
        )
        estimate_id = int(cur.fetchone()['id'])
        created = True

    wage = lookup_wage_rate_summary(cur, install_location, install_year, project.get('trade') or 'Carpenter')

    if wage:
        msg = (
            f"Estimate {'created' if created else 'updated'} with install location '{install_location}' ({install_year}). "
            f"Auto wage applied: {wage['region']}{' / ' + str(wage['sub_area']) if wage.get('sub_area') else ''} "
            f"{wage['trade']} {wage['wage_year']} @ ${wage['total_billable_rate']:.2f}/hr"
        )
        if wage.get('determination'):
            msg += f" ({wage['determination']})"
    else:
        msg = (
            f"Estimate {'created' if created else 'updated'} with install location '{install_location or 'N/A'}' ({install_year}). "
            "No matching wage rate found yet."
        )

    return {'estimate_id': estimate_id, 'created': created, 'message': msg}


def update_bc_submission_state(bc_id: str, submission_state: str):
    """Update a BuildingConnected opportunity submission state."""
    try:
        BCPollingService = get_bc_polling_service_class()
        service = BCPollingService()
        headers = service.get_bc_headers()
        if not headers:
            return False, 'BuildingConnected authentication is unavailable'

        url = f'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{bc_id}'
        payloads = [
            {
                'data': {
                    'type': 'opportunities',
                    'id': bc_id,
                    'attributes': {
                        'submissionState': submission_state,
                    },
                }
            },
            {
                'submissionState': submission_state,
            },
            {
                'attributes': {
                    'submissionState': submission_state,
                }
            },
        ]

        last_error = None
        started_at = time.monotonic()
        max_total_seconds = float(os.getenv('BC_UPDATE_MAX_SECONDS', '24'))
        default_attempt_timeout = float(os.getenv('BC_UPDATE_TIMEOUT_SECONDS', '8'))

        logger.info(
            'BC update start: bc_id=%s submission_state=%s payload_attempts=%s max_total_seconds=%.1f',
            bc_id,
            submission_state,
            len(payloads),
            max_total_seconds,
        )

        for idx, payload in enumerate(payloads, start=1):
            elapsed = time.monotonic() - started_at
            remaining = max_total_seconds - elapsed
            if remaining <= 0:
                last_error = f'BC update timed out after {elapsed:.1f}s before attempt {idx}'
                break

            per_attempt_timeout = max(2.0, min(default_attempt_timeout, remaining))

            try:
                response = requests.patch(url, headers=headers, json=payload, timeout=per_attempt_timeout)
            except requests.RequestException as req_err:
                elapsed = time.monotonic() - started_at
                last_error = f'BC request error on attempt {idx}/{len(payloads)} after {elapsed:.1f}s: {req_err}'
                logger.warning(
                    'BC update request exception: bc_id=%s attempt=%s/%s elapsed=%.2fs error=%s',
                    bc_id,
                    idx,
                    len(payloads),
                    elapsed,
                    req_err,
                )
                continue

            if response.status_code in (200, 201, 204):
                elapsed = time.monotonic() - started_at
                logger.info(
                    'BC update success: bc_id=%s status_code=%s attempt=%s elapsed=%.2fs',
                    bc_id,
                    response.status_code,
                    idx,
                    elapsed,
                )
                try:
                    return True, response.json() if response.content else {}
                except Exception:
                    return True, {}

            response_text = response.text[:500] if response.text else ''
            elapsed = time.monotonic() - started_at
            last_error = f'BC update failed attempt {idx}/{len(payloads)} ({response.status_code}) after {elapsed:.1f}s: {response_text}'
            logger.warning(
                'BC update failed response: bc_id=%s attempt=%s/%s status_code=%s elapsed=%.2fs body=%s',
                bc_id,
                idx,
                len(payloads),
                response.status_code,
                elapsed,
                response_text,
            )

        elapsed_total = time.monotonic() - started_at
        logger.error('BC update failed: bc_id=%s elapsed=%.2fs error=%s', bc_id, elapsed_total, last_error)
        return False, last_error or 'Unknown BuildingConnected update error'
    except Exception as exc:
        logger.exception('BC update exception: bc_id=%s submission_state=%s', bc_id, submission_state)
        return False, str(exc)


def sync_bc_submission_state_in_background(lead_id: int, bc_id: str, submission_state: str):
    """Run BC submission-state update asynchronously and persist sync timestamps on success."""
    started_at = time.monotonic()
    logger.info(
        'Lead decision async BC sync start: lead_id=%s bc_id=%s submission_state=%s',
        lead_id,
        bc_id,
        submission_state,
    )

    bc_ok, bc_result = update_bc_submission_state(bc_id, submission_state)
    elapsed = time.monotonic() - started_at

    if not bc_ok:
        conn = None
        cursor = None
        try:
            conn = get_db_connection()
            cursor = conn.cursor()
            error_text = str(bc_result or 'Unknown BC sync error')[:1000]
            cursor.execute(
                "UPDATE leads SET bc_sync_status = 'failed', bc_sync_error = %s, updated_at = NOW() WHERE id = %s",
                (error_text, lead_id),
            )
            cursor.execute(
                "UPDATE projects SET bc_sync_status = 'failed', bc_sync_error = %s, updated_at = NOW() WHERE bc_id = %s",
                (error_text, bc_id),
            )
            conn.commit()
        except Exception:
            if conn:
                conn.rollback()
            logger.exception(
                'Lead decision async BC failure-status update failed: lead_id=%s bc_id=%s',
                lead_id,
                bc_id,
            )
        finally:
            if cursor:
                cursor.close()
            if conn:
                conn.close()

        logger.error(
            'Lead decision async BC sync failed: lead_id=%s bc_id=%s elapsed=%.2fs error=%s',
            lead_id,
            bc_id,
            elapsed,
            bc_result,
        )
        return

    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE leads SET bc_synced_at = NOW(), bc_sync_status = 'success', bc_sync_error = NULL, updated_at = NOW() WHERE id = %s",
            (lead_id,),
        )
        cursor.execute(
            "UPDATE projects SET bc_synced_at = NOW(), bc_sync_status = 'success', bc_sync_error = NULL, updated_at = NOW() WHERE bc_id = %s",
            (bc_id,),
        )
        conn.commit()
        logger.info(
            'Lead decision async BC sync success: lead_id=%s bc_id=%s elapsed=%.2fs',
            lead_id,
            bc_id,
            elapsed,
        )
    except Exception:
        if conn:
            conn.rollback()
        logger.exception(
            'Lead decision async BC sync timestamp update failed: lead_id=%s bc_id=%s',
            lead_id,
            bc_id,
        )
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()

@projects.route('/export', methods=['GET'])
@cross_origin()
def export_projects():
    """Export projects as CSV for Excel download"""
    try:
        stage = request.args.get('stage', 'estimates')
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        if stage == 'estimates':
            cursor.execute("""
                SELECT
                    id,
                    project_number,
                    project_name,
                    client_name,
                    trade,
                    market_sector,
                    location,
                    location_city,
                    location_state,
                    estimated_value,
                    proposal_total,
                    proposal_type,
                    proposal_submitted_at,
                    due_date,
                    submission_state,
                    outcome_state,
                    win_probability,
                    priority,
                    project_stage,
                    project_information,
                    additional_info,
                    is_archived,
                    is_sealed_bidding,
                    bc_architect,
                    bc_engineer,
                    property_owner,
                    property_tenant,
                    request_type,
                    default_currency,
                    contract_duration,
                    contract_start_at,
                    expected_start_at,
                    expected_finish_at,
                    job_walk_at,
                    rfis_due_at,
                    invited_at,
                    follow_up_at,
                    estimating_hours,
                    fee_percentage,
                    profit_margin,
                    rom,
                    project_size,
                    average_crew_size,
                    is_nda_required,
                    is_parent,
                    parent_bc_id,
                    trade_specific_instructions,
                    source,
                    bc_id,
                    bc_synced_at,
                    created_at,
                    updated_at
                FROM projects
                WHERE project_stage = 'estimates'
                  AND is_archived = FALSE
                ORDER BY due_date ASC NULLS LAST
            """)
        else:
            cursor.execute("""
                SELECT * FROM projects
                WHERE project_stage = %s
                ORDER BY due_date ASC NULLS LAST
            """, (stage,))

        rows = cursor.fetchall()
        cursor.close()
        conn.close()

        if not rows:
            # Return empty CSV with just headers
            output = io.StringIO()
            writer = csv.writer(output)
            writer.writerow(['No data found'])
            output.seek(0)
            filename = f"estimates_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
            return Response(
                output.getvalue(),
                mimetype='text/csv',
                headers={'Content-Disposition': f'attachment; filename="{filename}"'}
            )

        output = io.StringIO()
        writer = csv.DictWriter(output, fieldnames=rows[0].keys())
        writer.writeheader()
        for row in rows:
            # Serialize complex/date fields
            clean = {}
            for k, v in row.items():
                if v is None:
                    clean[k] = ''
                elif hasattr(v, 'isoformat'):
                    clean[k] = v.isoformat()
                elif isinstance(v, (list, dict)):
                    import json
                    clean[k] = json.dumps(v)
                else:
                    clean[k] = v
            writer.writerow(clean)

        output.seek(0)
        filename = f"{stage}_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
        return Response(
            output.getvalue(),
            mimetype='text/csv',
            headers={
                'Content-Disposition': f'attachment; filename="{filename}"',
                'Access-Control-Expose-Headers': 'Content-Disposition',
            }
        )
    except Exception as e:
        logger.error(f'Export error: {e}')
        return jsonify({'success': False, 'error': str(e)}), 500


@projects.route('', methods=['GET'])
@cross_origin()
@token_required
def list_projects(current_user_id, current_email):
    """Get all projects with optional filtering and sorting"""
    try:
        ensure_projects_query_indexes()
        # Get current user office
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute("SELECT office_id FROM users WHERE id = %s", (current_user_id,))
        user_row = cursor.fetchone()
        cursor.close()
        conn.close()
        
        user_office_id = user_row['office_id'] if user_row and user_row['office_id'] else None
        # Get query parameters
        stage = request.args.get('stage')  # leads, estimates, active
        status = request.args.get('status')
        sector = request.args.get('sector')
        trade = request.args.get('trade')
        sort_by = request.args.get('sort_by', 'due_date')
        order = request.args.get('order', 'ASC').upper()
        limit = request.args.get('limit', 100, type=int)
        offset = request.args.get('offset', 0, type=int)
        include_count = request.args.get('include_count', 'false').strip().lower() == 'true'
        
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        
        # Build query
        query = "SELECT * FROM projects WHERE 1=1"
        params = []
        
        # No office-based filtering — single-company CRM, all users see all projects
        _ = user_office_id  # kept for future use
        
        print(f"DEBUG: Query: {query}, Params: {params}")
        
        print(f"DEBUG: Query: {query}, Params: {params}")
        
        # Filter by project stage
        if stage:
            query += " AND project_stage = %s"
            params.append(stage)
            # For estimates stage, exclude archived projects
            if stage == 'estimates':
                query += " AND is_archived = FALSE"
        
        if status:
            query += " AND status = %s"
            params.append(status)
        if sector:
            query += " AND market_sector = %s"
            params.append(sector)
        if trade:
            query += " AND trade = %s"
            params.append(trade)
        
        # Add sorting and pagination
        query += f" ORDER BY {sort_by} {order} LIMIT %s OFFSET %s"
        params.extend([limit, offset])
        
        cursor.execute(query, params)
        projects_list = cursor.fetchall()

        total_count = None
        if include_count:
            count_query = "SELECT COUNT(*) FROM projects WHERE 1=1"
            count_params = []

            # Filter by user/company ownership
            # No office-based filtering — single-company CRM
            pass  # all projects visible

            # Filter by project stage
            if stage:
                count_query += " AND project_stage = %s"
                count_params.append(stage)
                # For estimates stage, exclude archived projects
                if stage == 'estimates':
                    count_query += " AND is_archived = FALSE"

            if status:
                count_query += " AND status = %s"
                count_params.append(status)
            if sector:
                count_query += " AND market_sector = %s"
                count_params.append(sector)
            if trade:
                count_query += " AND trade = %s"
                count_params.append(trade)

            cursor.execute(count_query, count_params)
            total_count = cursor.fetchone()['count']
        
        cursor.close()
        conn.close()
        
        # Convert date objects to strings
        for project in projects_list:
            if project['due_date']:
                project['due_date'] = project['due_date'].isoformat()
            if project['created_at']:
                project['created_at'] = project['created_at'].isoformat()
            if project['updated_at']:
                project['updated_at'] = project['updated_at'].isoformat()
        
        return jsonify({
            'success': True,
            'data': projects_list,
            'total': total_count if include_count else None,
            'count': len(projects_list),
            'limit': limit,
            'offset': offset,
            'include_count': include_count,
        }), 200
        
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@projects.route('/leads', methods=['GET'])
@cross_origin()
def list_leads():
    """Get leads with optional filtering.

    Default behavior matches Leads UX copy:
    - undecided submission status
    - not archived
    """
    try:
        ensure_projects_query_indexes()
        client = request.args.get('client')
        trade_name = request.args.get('trade_name')
        sort_by = request.args.get('sort_by', 'due_date')
        order = request.args.get('order', 'ASC').upper()
        limit = request.args.get('limit', 100, type=int)
        offset = request.args.get('offset', 0, type=int)
        include_count = request.args.get('include_count', 'false').strip().lower() == 'true'

        allowed_sort_fields = {
            'due_date', 'created_at', 'updated_at', 'project_name', 'client_name', 'estimated_value'
        }
        if sort_by not in allowed_sort_fields:
            sort_by = 'due_date'
        if order not in ('ASC', 'DESC'):
            order = 'ASC'

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        query = """
            SELECT *
            FROM leads
            WHERE UPPER(COALESCE(submission_state, 'UNDECIDED')) = 'UNDECIDED'
              AND COALESCE(is_archived, FALSE) = FALSE
        """
        params = []

        if client:
            query += " AND client_name ILIKE %s"
            params.append(f"%{client}%")
        if trade_name:
            query += " AND trade ILIKE %s"
            params.append(f"%{trade_name}%")

        query += f" ORDER BY {sort_by} {order} LIMIT %s OFFSET %s"
        params.extend([limit, offset])

        cursor.execute(query, params)
        leads_list = cursor.fetchall()

        total_count = None
        if include_count:
            count_query = """
                SELECT COUNT(*)
                FROM leads
                WHERE UPPER(COALESCE(submission_state, 'UNDECIDED')) = 'UNDECIDED'
                  AND COALESCE(is_archived, FALSE) = FALSE
            """
            count_params = []
            if client:
                count_query += " AND client_name ILIKE %s"
                count_params.append(f"%{client}%")
            if trade_name:
                count_query += " AND trade ILIKE %s"
                count_params.append(f"%{trade_name}%")

            cursor.execute(count_query, count_params)
            total_count = cursor.fetchone()['count']

        cursor.close()
        conn.close()

        for lead in leads_list:
            if lead.get('due_date'):
                lead['due_date'] = lead['due_date'].isoformat()
            if lead.get('created_at'):
                lead['created_at'] = lead['created_at'].isoformat()
            if lead.get('updated_at'):
                lead['updated_at'] = lead['updated_at'].isoformat()

        return jsonify({
            'success': True,
            'data': leads_list,
            'total': total_count if include_count else None,
            'count': len(leads_list),
            'limit': limit,
            'offset': offset,
            'include_count': include_count,
        }), 200

    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@projects.route('/dashboard-summary', methods=['GET'])
@cross_origin()
def get_dashboard_summary():
    """Return lightweight dashboard counts for leads, estimates, and active contracts.

    When `source=building_connected` is provided, counts are limited to
    BuildingConnected-sourced projects and de-duplicated by `bc_id`.
    """
    conn = None
    cursor = None
    try:
        source = (request.args.get('source') or '').strip().lower()
        use_bc_source = source in {'building_connected', 'buildingconnected', 'bc'}

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        if use_bc_source:
            bc_source_sql = "COALESCE(source, '') IN ('building_connected', 'buildingconnected', 'building_connected_zip')"

            cursor.execute(
                f"""
                SELECT COUNT(DISTINCT COALESCE(NULLIF(TRIM(bc_id), ''), id::text)) AS leads_count
                FROM projects
                WHERE {bc_source_sql}
                  AND UPPER(COALESCE(submission_state, 'UNDECIDED')) = 'UNDECIDED'
                  AND COALESCE(is_archived, FALSE) = FALSE
                """
            )
            leads_count = cursor.fetchone()['leads_count']

            cursor.execute(
                f"""
                SELECT COUNT(DISTINCT COALESCE(NULLIF(TRIM(bc_id), ''), id::text)) AS estimates_count
                FROM projects
                WHERE {bc_source_sql}
                  AND UPPER(COALESCE(outcome_state, '')) = 'ACCEPTED'
                  AND COALESCE(is_archived, FALSE) = FALSE
                """
            )
            estimates_count = cursor.fetchone()['estimates_count']

            cursor.execute(
                f"""
                SELECT COUNT(DISTINCT COALESCE(NULLIF(TRIM(bc_id), ''), id::text)) AS submitted_jobs_count
                FROM projects
                WHERE {bc_source_sql}
                  AND UPPER(COALESCE(submission_state, '')) = 'SUBMITTED'
                  AND COALESCE(is_archived, FALSE) = FALSE
                """
            )
            submitted_jobs_count = cursor.fetchone()['submitted_jobs_count']

            cursor.execute(
                f"""
                SELECT
                    COUNT(DISTINCT COALESCE(NULLIF(TRIM(bc_id), ''), id::text)) AS active_contracts_count,
                    COALESCE(SUM(COALESCE(estimated_value, 0)), 0) AS active_contracts_value
                FROM projects
                WHERE {bc_source_sql}
                  AND (
                        LOWER(COALESCE(NULLIF(TRIM(submission_state), ''), COALESCE(status, ''))) LIKE '%%won%%'
                        OR LOWER(COALESCE(NULLIF(TRIM(submission_state), ''), COALESCE(status, ''))) LIKE '%%active%%'
                  )
                  AND COALESCE(is_archived, FALSE) = FALSE
                """
            )
            active_stats = cursor.fetchone()
        else:
            cursor.execute(
                """
                SELECT COUNT(*) AS leads_count
                FROM leads
                WHERE UPPER(COALESCE(submission_state, 'UNDECIDED')) = 'UNDECIDED'
                  AND COALESCE(is_archived, FALSE) = FALSE
                """
            )
            leads_count = cursor.fetchone()['leads_count']

            cursor.execute(
                """
                SELECT COUNT(*) AS estimates_count
                FROM projects
                WHERE project_stage = 'estimates'
                """
            )
            estimates_count = cursor.fetchone()['estimates_count']

            cursor.execute(
                """
                SELECT COUNT(*) AS submitted_jobs_count
                FROM projects
                WHERE UPPER(COALESCE(submission_state, '')) = 'SUBMITTED'
                  AND COALESCE(is_archived, FALSE) = FALSE
                """
            )
            submitted_jobs_count = cursor.fetchone()['submitted_jobs_count']

            cursor.execute(
                """
                SELECT
                    COUNT(*) AS active_contracts_count,
                    COALESCE(SUM(COALESCE(estimated_value, 0)), 0) AS active_contracts_value
                FROM projects
                WHERE LOWER(COALESCE(NULLIF(TRIM(submission_state), ''), COALESCE(status, ''))) LIKE '%%won%%'
                   OR LOWER(COALESCE(NULLIF(TRIM(submission_state), ''), COALESCE(status, ''))) LIKE '%%active%%'
                """
            )
            active_stats = cursor.fetchone()

        return jsonify({
            'success': True,
            'data': {
                'leadsCount': leads_count,
                'estimatesCount': estimates_count,
                'submittedJobsCount': submitted_jobs_count,
                'activeContractsCount': active_stats['active_contracts_count'],
                'activeContractsValue': float(active_stats['active_contracts_value'] or 0),
                'source': 'building_connected' if use_bc_source else 'crm',
            }
        }), 200
    except Exception as e:
        logger.exception('Failed to load dashboard summary')
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@projects.route('/dashboard-widgets', methods=['GET'])
@cross_origin()
def get_dashboard_widgets():
    """Return DB-backed widget rows/counts for dashboard 7-day blocks.

    This avoids deriving dashboard widgets from a tiny client-side sample.
    """
    conn = None
    cursor = None
    try:
        source = (request.args.get('source') or '').strip().lower()
        use_bc_source = source in {'building_connected', 'buildingconnected', 'bc'}

        limit = request.args.get('limit', 20, type=int)
        if limit is None:
            limit = 20
        limit = max(1, min(limit, 100))

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        source_filter_sql = "COALESCE(source, '') IN ('building_connected', 'buildingconnected', 'building_connected_zip')" if use_bc_source else "1=1"

        # Due in next 7 days (still in estimating / not yet submitted or closed)
        cursor.execute(
            f"""
            SELECT COUNT(DISTINCT COALESCE(NULLIF(TRIM(bc_id), ''), id::text)) AS total
            FROM projects
            WHERE {source_filter_sql}
              AND COALESCE(is_archived, FALSE) = FALSE
              AND due_date IS NOT NULL
              AND due_date >= CURRENT_DATE
              AND due_date <= (CURRENT_DATE + INTERVAL '7 days')
              AND UPPER(COALESCE(submission_state, '')) = 'WILL_SUBMIT'
            """
        )
        due_total = int(cursor.fetchone()['total'] or 0)

        cursor.execute(
            f"""
            SELECT DISTINCT ON (COALESCE(NULLIF(TRIM(bc_id), ''), id::text))
                id,
                bc_id,
                project_name,
                project_number,
                client_name,
                estimated_value,
                due_date,
                submission_state,
                status,
                updated_at
            FROM projects
            WHERE {source_filter_sql}
              AND COALESCE(is_archived, FALSE) = FALSE
              AND due_date IS NOT NULL
              AND due_date >= CURRENT_DATE
              AND due_date <= (CURRENT_DATE + INTERVAL '7 days')
              AND UPPER(COALESCE(submission_state, '')) = 'WILL_SUBMIT'
            ORDER BY COALESCE(NULLIF(TRIM(bc_id), ''), id::text), updated_at DESC NULLS LAST, id DESC
            LIMIT %s
            """,
            (limit,)
        )
        due_rows = cursor.fetchall() or []

        # Submitted in last 7 days (actual submitted date, not updated_at)
        cursor.execute(
            f"""
            SELECT COUNT(DISTINCT COALESCE(NULLIF(TRIM(bc_id), ''), id::text)) AS total
            FROM projects
            WHERE {source_filter_sql}
              AND COALESCE(is_archived, FALSE) = FALSE
              AND UPPER(COALESCE(submission_state, '')) = 'SUBMITTED'
                            AND proposal_submitted_at IS NOT NULL
                            AND proposal_submitted_at::date >= (CURRENT_DATE - INTERVAL '7 days')
                            AND proposal_submitted_at::date <= CURRENT_DATE
            """
        )
        submitted_total = int(cursor.fetchone()['total'] or 0)

        cursor.execute(
            f"""
            SELECT DISTINCT ON (COALESCE(NULLIF(TRIM(bc_id), ''), id::text))
                id,
                bc_id,
                project_name,
                project_number,
                client_name,
                estimated_value,
                proposal_submitted_at,
                submission_state,
                status,
                updated_at
            FROM projects
            WHERE {source_filter_sql}
              AND COALESCE(is_archived, FALSE) = FALSE
              AND UPPER(COALESCE(submission_state, '')) = 'SUBMITTED'
                            AND proposal_submitted_at IS NOT NULL
                            AND proposal_submitted_at::date >= (CURRENT_DATE - INTERVAL '7 days')
                            AND proposal_submitted_at::date <= CURRENT_DATE
                        ORDER BY COALESCE(NULLIF(TRIM(bc_id), ''), id::text), COALESCE(proposal_submitted_at, updated_at) DESC NULLS LAST, id DESC
            LIMIT %s
            """,
            (limit,)
        )
        submitted_rows = cursor.fetchall() or []

        return jsonify({
            'success': True,
            'data': {
                'dueIn7Days': due_rows,
                'dueIn7DaysCount': due_total,
                'submittedLast7Days': submitted_rows,
                'submittedLast7DaysCount': submitted_total,
                'source': 'building_connected' if use_bc_source else 'crm',
            }
        }), 200
    except Exception as e:
        logger.exception('Failed to load dashboard widgets')
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()

@projects.route('/leads/bulk', methods=['PUT', 'PATCH'])
@cross_origin()
def bulk_update_leads():
    """Bulk update fields on multiple leads by ID list."""
    try:
        data = request.json or {}
        ids = data.get('ids', [])
        updates = data.get('updates', {})

        if not ids or not isinstance(ids, list):
            return jsonify({'success': False, 'error': 'ids must be a non-empty list'}), 400

        allowed_fields = [
            'status', 'submission_state', 'outcome_state',
            'priority', 'win_probability', 'is_archived',
            'trade', 'market_sector'
        ]
        update_pairs = []
        values = []
        for field in allowed_fields:
            if field in updates:
                update_pairs.append(f"{field} = %s")
                values.append(updates[field])

        if not update_pairs:
            return jsonify({'success': False, 'error': 'No valid fields to update'}), 400

        # Build parameterised IN clause
        placeholders = ', '.join(['%s'] * len(ids))
        values.extend(ids)

        query = f"""
            UPDATE leads
            SET {', '.join(update_pairs)}, updated_at = NOW()
            WHERE id IN ({placeholders})
            RETURNING id
        """

        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute(query, values)
        updated_ids = [row[0] for row in cursor.fetchall()]
        conn.commit()
        cursor.close()
        conn.close()

        return jsonify({
            'success': True,
            'updated': len(updated_ids),
            'ids': updated_ids
        }), 200

    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@projects.route('/leads/<int:lead_id>/decision', methods=['POST'])
@cross_origin()
def update_lead_decision(lead_id):
    """Update a single lead decision in CRM and BuildingConnected."""
    conn = None
    cursor = None
    route_started_at = time.monotonic()
    try:
        ensure_projects_query_indexes()
        data = request.json or {}
        decision = str(data.get('decision') or '').strip().lower()
        logger.info('Lead decision request start: lead_id=%s decision=%s', lead_id, decision)

        decision_map = {
            'bidding': {
                'submission_state': 'WILL_SUBMIT',
                'status': 'bidding',
                'outcome_state': None,
                'win_probability': 50,
                'project_stage': 'estimates',
            },
            'decline': {
                'submission_state': 'DECLINED',
                'status': 'declined',
                'outcome_state': 'DECLINED',
                'win_probability': 0,
                'project_stage': 'leads',
            },
        }

        if decision not in decision_map:
            return jsonify({'success': False, 'error': 'decision must be either bidding or decline'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute(
            """
            SELECT
                id, project_name, project_number, bc_id, submission_state, status,
                client_name, location, location_city, location_state,
                trade, market_sector,
                estimated_value, due_date
            FROM leads
            WHERE id = %s
            """,
            (lead_id,),
        )
        lead = cursor.fetchone()

        if not lead:
            return jsonify({'success': False, 'error': 'Lead not found'}), 404

        if not lead.get('bc_id'):
            return jsonify({'success': False, 'error': 'Lead is not linked to BuildingConnected'}), 400

        target = decision_map[decision]

        cursor.execute(
            """
            UPDATE leads
            SET submission_state = %s,
                status = %s,
                outcome_state = %s,
                win_probability = %s,
                bc_sync_status = 'queued',
                bc_sync_error = NULL,
                updated_at = NOW()
            WHERE id = %s
            RETURNING id, project_name, submission_state, status, bc_id, bc_sync_status, bc_sync_error
            """,
            (
                target['submission_state'],
                target['status'],
                target['outcome_state'],
                target['win_probability'],
                lead_id,
            ),
        )
        updated_lead = cursor.fetchone()

        cursor.execute(
            """
            UPDATE projects
            SET submission_state = %s,
                status = %s,
                outcome_state = %s,
                win_probability = %s,
                project_stage = %s,
                bc_sync_status = 'queued',
                bc_sync_error = NULL,
                updated_at = NOW()
            WHERE bc_id = %s
            RETURNING id
            """,
            (
                target['submission_state'],
                target['status'],
                target['outcome_state'],
                target['win_probability'],
                target['project_stage'],
                lead['bc_id'],
            ),
        )
        updated_project_ids = [row['id'] for row in cursor.fetchall()]

        if decision == 'bidding' and not updated_project_ids:
            cursor.execute(
                """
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
                    bc_sync_status,
                    bc_sync_error,
                    source,
                    created_at,
                    updated_at
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, 'queued', NULL, 'buildingconnected', NOW(), NOW()
                )
                RETURNING id
                """,
                (
                    lead.get('project_number'),
                    lead.get('project_name'),
                    lead.get('client_name'),
                    lead.get('location'),
                    lead.get('location_city'),
                    lead.get('location_state'),
                    lead.get('trade'),
                    lead.get('market_sector'),
                    None,
                    None,
                    lead.get('estimated_value'),
                    lead.get('due_date'),
                    target['status'],
                    target['submission_state'],
                    target['outcome_state'],
                    target['win_probability'],
                    target['project_stage'],
                    lead['bc_id'],
                ),
            )
            inserted_project = cursor.fetchone()
            if inserted_project:
                updated_project_ids = [inserted_project['id']]

        conn.commit()

        if AUTO_CONSOLIDATE_ESTIMATE_PROJECTS:
            for project_id in updated_project_ids:
                auto_consolidate_estimate_projects_for_project(project_id)

        threading.Thread(
            target=sync_bc_submission_state_in_background,
            args=(lead_id, lead['bc_id'], target['submission_state']),
            daemon=True,
            name=f'bc-lead-decision-{lead_id}',
        ).start()

        total_elapsed = time.monotonic() - route_started_at
        logger.info('Lead decision success: lead_id=%s decision=%s elapsed=%.2fs', lead_id, decision, total_elapsed)

        return jsonify({
            'success': True,
            'message': f"Lead marked as {decision} in CRM, moved to {target['project_stage']} stage. BuildingConnected sync queued.",
            'data': {
                'lead': dict(updated_lead),
                'updated_project_ids': updated_project_ids,
                'project_stage': target['project_stage'],
                'bc_sync': 'queued',
            }
        }), 200

    except Exception as e:
        if conn:
            try:
                conn.rollback()
            except Exception:
                pass
        total_elapsed = time.monotonic() - route_started_at
        logger.exception('Failed to update lead decision for lead_id=%s after %.2fs', lead_id, total_elapsed)
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if cursor:
            try:
                cursor.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass


@projects.route('/<int:project_id>', methods=['GET'])
@cross_origin()
def get_project(project_id):
    """Get a single project by ID"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        
        cursor.execute("SELECT * FROM projects WHERE id = %s", (project_id,))
        project = cursor.fetchone()
        
        cursor.close()
        conn.close()
        
        if not project:
            return jsonify({'success': False, 'error': 'Project not found'}), 404
        
        # Convert dates
        if project['due_date']:
            project['due_date'] = project['due_date'].isoformat()
        if project['created_at']:
            project['created_at'] = project['created_at'].isoformat()
        if project['updated_at']:
            project['updated_at'] = project['updated_at'].isoformat()
        
        return jsonify({'success': True, 'data': project}), 200
        
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


def _list_project_spec_vendors(cur, project_id: int):
    cur.execute(
        '''
        SELECT
            psv.id,
            psv.project_job_cost_code_id,
            psv.contact_id,
            psv.approved_at,
            psv.status,
            psv.notes,
            psv.created_by,
            jcc.code,
            jcc.title,
            jcc.level,
            ct.first_name,
            ct.last_name,
            ct.email,
            ct.job_title,
            ct.is_employee,
            ct.company_id,
            c.company_name
        FROM project_spec_vendors psv
        JOIN project_job_cost_codes pjcc
          ON pjcc.id = psv.project_job_cost_code_id
         AND pjcc.project_id = psv.project_id
        JOIN job_cost_codes jcc ON jcc.id = pjcc.job_cost_code_id
        JOIN contacts ct ON ct.id = psv.contact_id
        LEFT JOIN companies c ON c.id = ct.company_id
        WHERE psv.project_id = %s
        ORDER BY jcc.level ASC, jcc.code ASC, c.company_name ASC, ct.first_name ASC, ct.last_name ASC
        ''',
        (project_id,),
    )

    grouped = {}
    for row in cur.fetchall() or []:
        pjcc_id = int(row['project_job_cost_code_id'])
        bucket = grouped.setdefault(
            pjcc_id,
            {
                'project_job_cost_code_id': pjcc_id,
                'job_cost_code': {
                    'code': row['code'],
                    'title': row['title'],
                    'level': row['level'],
                },
                'vendors': [],
            },
        )
        bucket['vendors'].append(
            {
                'id': int(row['id']),
                'contact_id': int(row['contact_id']),
                'contact_name': f"{(row['first_name'] or '').strip()} {(row['last_name'] or '').strip()}".strip() or row['email'],
                'contact_email': row['email'],
                'job_title': row['job_title'],
                'is_employee': bool(row['is_employee']),
                'company_id': row['company_id'],
                'company_name': row['company_name'],
                'status': row['status'],
                'notes': row['notes'],
                'approved_at': row['approved_at'].isoformat() if row['approved_at'] else None,
                'created_by': row['created_by'],
            }
        )

    return list(grouped.values())


@projects.route('/<int:project_id>/spec-vendors', methods=['GET'])
@token_required
@cross_origin()
def get_project_spec_vendors(current_user_id, current_email, project_id):
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        cursor.execute('SELECT id FROM leads WHERE id = %s', (project_id,))
        if not cursor.fetchone():
            return jsonify({'success': False, 'message': 'Project not found'}), 404

        grouped = _list_project_spec_vendors(cursor, int(project_id))
        return jsonify({'success': True, 'data': grouped}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching approved vendors', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@projects.route('/<int:project_id>/spec-vendors', methods=['POST'])
@token_required
@cross_origin()
def upsert_project_spec_vendors(current_user_id, current_email, project_id):
    conn = None
    cursor = None
    try:
        payload = request.json or {}
        items = _normalize_project_spec_vendors_payload(payload)
        if not isinstance(items, list) or not items:
            return jsonify({'success': False, 'message': 'No spec vendors provided'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        cursor.execute('SELECT id FROM leads WHERE id = %s', (project_id,))
        if not cursor.fetchone():
            return jsonify({'success': False, 'message': 'Project not found'}), 404

        normalized = []
        pjcc_ids = []
        contact_ids = []
        for idx, raw in enumerate(items):
            if not isinstance(raw, dict):
                continue

            try:
                pjcc_id = int(raw.get('project_job_cost_code_id') or raw.get('projectJobCostCodeId'))
                contact_id = int(raw.get('contact_id') or raw.get('contactId'))
            except Exception:
                return jsonify({'success': False, 'message': f'Invalid IDs at row {idx + 1}'}), 400

            if pjcc_id <= 0 or contact_id <= 0:
                return jsonify({'success': False, 'message': f'Invalid IDs at row {idx + 1}'}), 400

            status = _coerce_project_spec_vendor_status(raw.get('status'), 'approved')
            notes = (raw.get('notes') or '').strip() or None

            normalized.append(
                {
                    'project_job_cost_code_id': pjcc_id,
                    'contact_id': contact_id,
                    'status': status,
                    'notes': notes,
                }
            )
            if pjcc_id not in pjcc_ids:
                pjcc_ids.append(pjcc_id)
            if contact_id not in contact_ids:
                contact_ids.append(contact_id)

        cursor.execute(
            '''
            SELECT id
            FROM project_job_cost_codes
            WHERE project_id = %s
              AND id = ANY(%s)
            ''',
            (project_id, pjcc_ids),
        )
        valid_pjcc_ids = {int(row['id']) for row in (cursor.fetchall() or [])}
        missing_pjcc = [x for x in pjcc_ids if x not in valid_pjcc_ids]
        if missing_pjcc:
            return jsonify({'success': False, 'message': f'Invalid project_job_cost_code_id values for project: {missing_pjcc}'}), 400

        cursor.execute(
            '''
            SELECT id
            FROM contacts
            WHERE id = ANY(%s)
              AND is_active = TRUE
            ''',
            (contact_ids,),
        )
        valid_contact_ids = {int(row['id']) for row in (cursor.fetchall() or [])}
        missing_contacts = [x for x in contact_ids if x not in valid_contact_ids]
        if missing_contacts:
            return jsonify({'success': False, 'message': f'Invalid/inactive contact_id values: {missing_contacts}'}), 400

        replace_mode = bool(payload.get('replace'))
        if replace_mode and pjcc_ids:
            cursor.execute(
                '''
                DELETE FROM project_spec_vendors
                WHERE project_id = %s
                  AND project_job_cost_code_id = ANY(%s)
                ''',
                (project_id, pjcc_ids),
            )

        for item in normalized:
            cursor.execute(
                '''
                INSERT INTO project_spec_vendors (
                    project_id,
                    project_job_cost_code_id,
                    contact_id,
                    approved_at,
                    status,
                    notes,
                    created_by
                )
                VALUES (%s, %s, %s, NOW(), %s, %s, %s)
                ON CONFLICT (project_job_cost_code_id, contact_id)
                DO UPDATE SET
                    status = EXCLUDED.status,
                    notes = EXCLUDED.notes,
                    approved_at = NOW(),
                    created_by = EXCLUDED.created_by
                ''',
                (
                    project_id,
                    item['project_job_cost_code_id'],
                    item['contact_id'],
                    item['status'],
                    item['notes'],
                    current_user_id,
                ),
            )

        conn.commit()
        grouped = _list_project_spec_vendors(cursor, int(project_id))
        return jsonify({'success': True, 'data': grouped, 'message': 'Approved vendors saved'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error saving approved vendors', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@projects.route('/<int:project_id>/ai-insights', methods=['GET'])
@token_required
def get_ai_insights(current_user_id, current_email, project_id):
    conn = get_db_connection()
    try:
        cursor = conn.cursor()

        cursor.execute(
            '''
            SELECT
                action_type,
                items_created,
                details,
                created_at
            FROM activity_log
            WHERE project_id = %s
            ORDER BY created_at DESC
            LIMIT 10
            ''',
            (project_id,),
        )
        rows = cursor.fetchall()
        columns = [desc[0] for desc in cursor.description]
        log = []
        for row in rows:
            entry = dict(zip(columns, row))
            if entry.get('created_at'):
                entry['created_at'] = entry['created_at'].isoformat()
            log.append(entry)

        cursor.execute(
            '''
            SELECT
                action_type,
                SUM(items_created) as total_created
            FROM activity_log
            WHERE project_id = %s
            GROUP BY action_type
            ''',
            (project_id,),
        )
        summary_rows = cursor.fetchall()
        summary = {row[0]: row[1] for row in summary_rows}

        cursor.close()

        return jsonify(
            {
                'summary': {
                    'submittals_created': summary.get('generate_submittals', 0),
                    'estimates_created': summary.get('generate_estimates', 0),
                    'last_activity': log[0]['created_at'] if log else None,
                },
                'recent_log': log,
            }
        ), 200
    finally:
        conn.close()


@projects.route('/<int:project_id>/regenerate-submittals', methods=['POST'])
@token_required
def regenerate_project_submittals(current_user_id, current_email, project_id):
    conn = get_db_connection()
    try:
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute('SELECT id FROM projects WHERE id = %s', (project_id,))
        project = cursor.fetchone()
        cursor.close()
        if not project:
            return jsonify({'success': False, 'error': 'Project not found'}), 404
    finally:
        conn.close()

    from ai.routes import generate_submittals_from_specs

    created = int(generate_submittals_from_specs(project_id) or 0)
    return jsonify({'success': True, 'items_created': created, 'action_type': 'generate_submittals'}), 200


@projects.route('/<int:project_id>/regenerate-estimates', methods=['POST'])
@token_required
def regenerate_project_estimates(current_user_id, current_email, project_id):
    conn = get_db_connection()
    try:
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute('SELECT id FROM projects WHERE id = %s', (project_id,))
        project = cursor.fetchone()
        cursor.close()
        if not project:
            return jsonify({'success': False, 'error': 'Project not found'}), 404
    finally:
        conn.close()

    from ai.routes import generate_estimates_from_specs

    created = int(generate_estimates_from_specs(project_id) or 0)
    return jsonify({'success': True, 'items_created': created, 'action_type': 'generate_estimates'}), 200

@projects.route('/<int:project_id>/leads', methods=['GET'])
@cross_origin()
def get_project_leads(project_id):
    """Get all leads for a specific project"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        
        cursor.execute("""
            SELECT * FROM leads 
            WHERE project_id = %s
            ORDER BY created_at DESC
        """, (project_id,))
        leads = cursor.fetchall()
        
        cursor.close()
        conn.close()
        
        return jsonify({'success': True, 'data': leads}), 200
        
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500

@projects.route('', methods=['POST'])
@cross_origin()
def create_project():
    """Create a new project"""
    try:
        data = request.json
        
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        
        cursor.execute("""
            INSERT INTO projects (
                project_number, project_name, client_name, location,
                location_city, location_state, trade, market_sector,
                architect, engineer, estimated_value, due_date,
                status, submission_state, outcome_state, win_probability
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING *
        """, (
            data.get('project_number'),
            data.get('project_name'),
            data.get('client_name'),
            data.get('location'),
            data.get('location_city'),
            data.get('location_state'),
            data.get('trade'),
            data.get('market_sector'),
            data.get('architect'),
            data.get('engineer'),
            data.get('estimated_value'),
            data.get('due_date'),
            data.get('status', 'active'),
            data.get('submission_state', 'active'),
            data.get('outcome_state', 'pending'),
            data.get('win_probability', 50)
        ))
        
        project = cursor.fetchone()
        conn.commit()
        cursor.close()
        conn.close()

        if project and AUTO_CONSOLIDATE_ESTIMATE_PROJECTS and str(project.get('project_stage') or '').lower() == 'estimates':
            auto_consolidate_estimate_projects_for_project(project['id'])
        
        return jsonify({'success': True, 'data': project}), 201
        
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500

@projects.route('/<int:project_id>', methods=['PATCH', 'PUT'])
@cross_origin()
def update_project(project_id):
    """Update a project"""
    try:
        data = request.json
        
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        cursor.execute('SELECT * FROM projects WHERE id = %s', (project_id,))
        previous_project = cursor.fetchone()
        if not previous_project:
            cursor.close()
            conn.close()
            return jsonify({'success': False, 'error': 'Project not found'}), 404
        
        # Build update query dynamically
        allowed_fields = [
            'project_number', 'project_name', 'client_name', 'location',
            'location_city', 'location_state', 'trade', 'market_sector',
            'architect', 'engineer', 'estimated_value', 'due_date',
            'status', 'submission_state', 'outcome_state', 'win_probability',
            'notes', 'priority'
        ]
        
        updates = []
        values = []
        for field in allowed_fields:
            if field in data:
                updates.append(f"{field} = %s")
                values.append(data[field])
        
        if not updates:
            return jsonify({'success': False, 'error': 'No fields to update'}), 400
        
        values.append(project_id)
        
        query = f"UPDATE projects SET {', '.join(updates)}, updated_at = NOW() WHERE id = %s RETURNING *"
        cursor.execute(query, values)
        project = cursor.fetchone()

        if not project:
            cursor.close()
            conn.close()
            return jsonify({'success': False, 'error': 'Project not found'}), 404

        notifications = []

        # Auto-seed estimate + install location/wage defaults when entering estimating.
        prev_status = str(previous_project.get('status') or '').strip().lower()
        next_status = str(project.get('status') or '').strip().lower()
        if prev_status != 'estimating' and next_status == 'estimating':
            try:
                seed_result = ensure_estimate_seeded_for_estimating(cursor, project)
                notifications.append({'type': 'success', 'message': seed_result.get('message')})
            except Exception as seed_err:
                logger.exception('Estimating auto-seed failed for project_id=%s', project_id)
                notifications.append({'type': 'warning', 'message': f"Moved to estimating, but auto wage setup failed: {seed_err}"})

        conn.commit()
        cursor.close()
        conn.close()

        # === WORKFLOW AUTOMATION TRIGGER ===
        new_status = data.get('status')
        if new_status:
            from ai.routes import run_workflow_actions
            workflow_notifications = run_workflow_actions(project_id, new_status)
            if workflow_notifications:
                notifications.extend(workflow_notifications)
        
        return jsonify({'success': True, 'data': project, 'project': project, 'notifications': notifications}), 200
        
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@projects.route('/duplicates/list', methods=['GET'])
@cross_origin()
def list_duplicate_projects():
    """Get all projects that have duplicate entries (same name, different trades/specialties).
    
    Returns groups of duplicate projects organized by project name, showing GC, trades,
    and estimate counts for each duplicate entry.
    """
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        
        # Find all projects with duplicate names
        cursor.execute('''
            SELECT 
                project_name,
                COUNT(DISTINCT id) as duplicate_count,
                STRING_AGG(id::text, ',') as project_ids
            FROM projects
            GROUP BY project_name
            HAVING COUNT(DISTINCT id) > 1
            ORDER BY COUNT(DISTINCT id) DESC, project_name
        ''')
        
        duplicate_groups = cursor.fetchall()
        
        result = {
            'total_duplicate_groups': len(duplicate_groups),
            'groups': []
        }
        
        # For each duplicate group, get details about each project
        for group in duplicate_groups:
            project_name = group['project_name']
            project_ids = group['project_ids'].split(',')
            
            group_detail = {
                'project_name': project_name,
                'duplicate_count': group['duplicate_count'],
                'projects': []
            }
            
            # Get details for each project in the group
            for proj_id in project_ids:
                cursor.execute('''
                    SELECT 
                        id,
                        project_name,
                        trade,
                        submission_state,
                        estimated_value,
                        created_at
                    FROM projects
                    WHERE id = %s
                ''', (int(proj_id),))
                
                proj = cursor.fetchone()
                if proj:
                    # Count estimates for this project
                    cursor.execute('SELECT COUNT(*) as count FROM estimates WHERE project_id = %s', (proj['id'],))
                    est_count = cursor.fetchone()['count']
                    
                    group_detail['projects'].append({
                        'id': proj['id'],
                        'trade': proj['trade'] or 'N/A',
                        'submission_state': proj['submission_state'],
                        'estimated_value': float(proj['estimated_value']) if proj['estimated_value'] else None,
                        'estimate_count': est_count,
                        'created_at': proj['created_at'].isoformat() if proj['created_at'] else None
                    })
            
            # Sort projects in group by trade for better display
            group_detail['projects'].sort(key=lambda x: x['trade'])
            result['groups'].append(group_detail)
        
        cursor.close()
        conn.close()
        
        return jsonify({'success': True, 'data': result}), 200
        
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@projects.route('/estimates/duplicates-by-gc', methods=['GET'])
@cross_origin()
def list_estimate_duplicates_by_gc():
    """List estimate-stage projects grouped by GC/client name where more than one project exists."""
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        cursor.execute(
            '''
            SELECT
                COALESCE(NULLIF(TRIM(client_name), ''), 'Unknown GC') AS gc_name,
                COUNT(*) AS project_count,
                ARRAY_AGG(id ORDER BY id) AS project_ids,
                ARRAY_REMOVE(ARRAY_AGG(DISTINCT NULLIF(TRIM(trade), '') ORDER BY NULLIF(TRIM(trade), '')), NULL) AS trades
            FROM projects
            WHERE project_stage = 'estimates'
              AND COALESCE(is_archived, FALSE) = FALSE
            GROUP BY COALESCE(NULLIF(TRIM(client_name), ''), 'Unknown GC')
            HAVING COUNT(*) > 1
            ORDER BY COUNT(*) DESC, gc_name ASC
            '''
        )
        groups = cursor.fetchall()

        enriched_groups = []
        for group in groups:
            cursor.execute(
                '''
                SELECT id, project_number, project_name, trade, due_date, submission_state, estimated_value
                FROM projects
                WHERE id = ANY(%s)
                ORDER BY id ASC
                ''',
                (group['project_ids'],),
            )
            projects_in_group = cursor.fetchall()
            enriched_groups.append({
                'gc_name': group['gc_name'],
                'project_count': int(group['project_count'] or 0),
                'project_ids': group['project_ids'] or [],
                'trades': group['trades'] or [],
                'projects': projects_in_group,
            })

        cursor.close()
        conn.close()

        return jsonify({
            'success': True,
            'data': {
                'total_groups': len(enriched_groups),
                'groups': enriched_groups,
            }
        }), 200

    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@projects.route('/estimates/combine-by-gc', methods=['POST'])
@token_required
@cross_origin()
def combine_estimates_by_gc(current_user_id, current_email):
    """Manually combine estimate projects for the same GC/client name into one primary project."""
    conn = None
    try:
        data = request.json or {}
        gc_name = str(data.get('gc_name') or '').strip()
        preferred_primary_id = data.get('primary_id')

        if not gc_name:
            return jsonify({'success': False, 'error': 'gc_name is required'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        cursor.execute(
            '''
            SELECT id, trade, trades, gc_contacts
            FROM projects
            WHERE project_stage = 'estimates'
              AND COALESCE(is_archived, FALSE) = FALSE
              AND COALESCE(NULLIF(TRIM(client_name), ''), 'Unknown GC') = %s
            ORDER BY id ASC
            ''',
            (gc_name,),
        )
        rows = cursor.fetchall()

        if len(rows) < 2:
            cursor.close()
            conn.close()
            return jsonify({'success': False, 'error': f'No duplicate estimate projects found for GC "{gc_name}"'}), 404

        row_ids = [int(r['id']) for r in rows]
        primary_id = int(preferred_primary_id) if preferred_primary_id in row_ids else min(row_ids)
        secondary_ids = [rid for rid in row_ids if rid != primary_id]

        # Aggregate trade names across legacy trade + trades JSONB
        seen_trade_keys = set()
        combined_trades = []
        for row in rows:
            trade_val = str(row.get('trade') or '').strip()
            if trade_val:
                key = trade_val.lower()
                if key not in seen_trade_keys:
                    seen_trade_keys.add(key)
                    combined_trades.append(trade_val)
            existing_trades = row.get('trades') or []
            if isinstance(existing_trades, list):
                for trade_item in existing_trades:
                    trade_name = str(trade_item or '').strip()
                    if trade_name:
                        key = trade_name.lower()
                        if key not in seen_trade_keys:
                            seen_trade_keys.add(key)
                            combined_trades.append(trade_name)

        # Aggregate gc contacts JSON arrays
        seen_gc_contact_keys = set()
        combined_gc_contacts = []
        for row in rows:
            contacts = row.get('gc_contacts') or []
            if not isinstance(contacts, list):
                continue
            for contact in contacts:
                if not isinstance(contact, dict):
                    continue
                name = str(contact.get('name') or '').strip().lower()
                email = str(contact.get('email') or '').strip().lower()
                phone = str(contact.get('phone') or '').strip().lower()
                key = f"{name}|{email}|{phone}"
                if key in seen_gc_contact_keys:
                    continue
                seen_gc_contact_keys.add(key)
                combined_gc_contacts.append(contact)

        # Reassign child rows from secondary projects
        for sec_id in secondary_ids:
            cursor.execute('UPDATE bc_project_changes SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
            cursor.execute('UPDATE estimates SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
            cursor.execute('UPDATE leads SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
            cursor.execute('UPDATE rfis SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
            cursor.execute('UPDATE submittals SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
            cursor.execute('UPDATE drawings SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))

        primary_trade = ', '.join(combined_trades) if combined_trades else None
        cursor.execute(
            '''
            UPDATE projects
            SET trade = %s,
                trades = %s,
                gc_contacts = %s,
                updated_at = NOW()
            WHERE id = %s
            ''',
            (primary_trade, Json(combined_trades), Json(combined_gc_contacts), primary_id),
        )

        for sec_id in secondary_ids:
            cursor.execute('DELETE FROM projects WHERE id = %s', (sec_id,))

        conn.commit()

        cursor.execute('SELECT * FROM projects WHERE id = %s', (primary_id,))
        primary_project = cursor.fetchone()

        cursor.close()
        conn.close()

        return jsonify({
            'success': True,
            'data': {
                'gc_name': gc_name,
                'primary_id': primary_id,
                'combined_count': len(row_ids),
                'deleted_secondaries': len(secondary_ids),
                'trades': combined_trades,
                'primary_project': primary_project,
            }
        }), 200

    except Exception as e:
        if conn:
            conn.rollback()
            conn.close()
        return jsonify({'success': False, 'error': str(e)}), 500


@projects.route('/estimates/duplicates-by-name', methods=['GET'])
@cross_origin()
def list_estimate_duplicates_by_name():
    """List estimate-stage projects grouped by project_name where more than one project exists."""
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        cursor.execute(
            '''
            SELECT
                TRIM(project_name) AS project_name,
                COUNT(*) AS project_count,
                ARRAY_AGG(id ORDER BY id) AS project_ids,
                ARRAY_REMOVE(ARRAY_AGG(DISTINCT NULLIF(TRIM(trade), '') ORDER BY NULLIF(TRIM(trade), '')), NULL) AS trades,
                ARRAY_REMOVE(ARRAY_AGG(DISTINCT NULLIF(TRIM(client_name), '') ORDER BY NULLIF(TRIM(client_name), '')), NULL) AS gc_names
            FROM projects
            WHERE project_stage = \'estimates\'
              AND COALESCE(is_archived, FALSE) = FALSE
              AND project_name IS NOT NULL
              AND TRIM(project_name) != \'\'
            GROUP BY LOWER(TRIM(project_name)), TRIM(project_name)
            HAVING COUNT(*) > 1
            ORDER BY COUNT(*) DESC, TRIM(project_name) ASC
            '''
        )
        groups = cursor.fetchall()

        enriched_groups = []
        for group in groups:
            cursor.execute(
                '''
                SELECT id, project_number, project_name, trade, client_name, due_date, submission_state, estimated_value
                FROM projects
                WHERE id = ANY(%s)
                ORDER BY id ASC
                ''',
                (group['project_ids'],),
            )
            projects_in_group = cursor.fetchall()
            enriched_groups.append({
                'project_name': group['project_name'],
                'project_count': int(group['project_count'] or 0),
                'project_ids': group['project_ids'] or [],
                'trades': group['trades'] or [],
                'gc_names': group['gc_names'] or [],
                'projects': projects_in_group,
            })

        cursor.close()
        conn.close()

        return jsonify({
            'success': True,
            'data': {
                'total_groups': len(enriched_groups),
                'groups': enriched_groups,
            }
        }), 200

    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@projects.route('/estimates/combine-by-name', methods=['POST'])
@token_required
@cross_origin()
def combine_estimates_by_name(current_user_id, current_email):
    """Manually combine estimate projects with the same project_name into one primary project."""
    conn = None
    try:
        data = request.json or {}
        project_name = str(data.get('project_name') or '').strip()
        preferred_primary_id = data.get('primary_id')

        if not project_name:
            return jsonify({'success': False, 'error': 'project_name is required'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        cursor.execute(
            '''
            SELECT id, trade, trades, gc_contacts, client_name
            FROM projects
            WHERE project_stage = \'estimates\'
              AND COALESCE(is_archived, FALSE) = FALSE
              AND LOWER(TRIM(project_name)) = LOWER(TRIM(%s))
            ORDER BY id ASC
            ''',
            (project_name,),
        )
        rows = cursor.fetchall()

        if len(rows) < 2:
            cursor.close()
            conn.close()
            return jsonify({'success': False, 'error': f'No duplicate estimate projects found for project name "{project_name}"'}), 404

        row_ids = [int(r['id']) for r in rows]
        primary_id = int(preferred_primary_id) if preferred_primary_id in row_ids else min(row_ids)
        secondary_ids = [rid for rid in row_ids if rid != primary_id]

        # Aggregate trade names
        seen_trade_keys = set()
        combined_trades = []
        for row in rows:
            trade_val = str(row.get('trade') or '').strip()
            if trade_val:
                key = trade_val.lower()
                if key not in seen_trade_keys:
                    seen_trade_keys.add(key)
                    combined_trades.append(trade_val)
            existing_trades = row.get('trades') or []
            if isinstance(existing_trades, list):
                for trade_item in existing_trades:
                    trade_name = str(trade_item or '').strip()
                    if trade_name:
                        key = trade_name.lower()
                        if key not in seen_trade_keys:
                            seen_trade_keys.add(key)
                            combined_trades.append(trade_name)

        # Aggregate gc contacts
        seen_gc_contact_keys = set()
        combined_gc_contacts = []
        for row in rows:
            # Also add client_name as a gc entry if present
            client_name = str(row.get('client_name') or '').strip()
            if client_name:
                key = f"{client_name.lower()}||"
                if key not in seen_gc_contact_keys:
                    seen_gc_contact_keys.add(key)
                    combined_gc_contacts.append({'name': client_name})
            contacts = row.get('gc_contacts') or []
            if not isinstance(contacts, list):
                continue
            for contact in contacts:
                if not isinstance(contact, dict):
                    continue
                name = str(contact.get('name') or '').strip().lower()
                email = str(contact.get('email') or '').strip().lower()
                phone = str(contact.get('phone') or '').strip().lower()
                key = f"{name}|{email}|{phone}"
                if key in seen_gc_contact_keys:
                    continue
                seen_gc_contact_keys.add(key)
                combined_gc_contacts.append(contact)

        # Reassign child rows from secondary projects to primary
        for sec_id in secondary_ids:
            cursor.execute('UPDATE bc_project_changes SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
            cursor.execute('UPDATE estimates SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
            cursor.execute('UPDATE leads SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
            cursor.execute('UPDATE rfis SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
            cursor.execute('UPDATE submittals SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))
            cursor.execute('UPDATE drawings SET project_id = %s WHERE project_id = %s', (primary_id, sec_id))

        primary_trade = ', '.join(combined_trades) if combined_trades else None
        cursor.execute(
            '''
            UPDATE projects
            SET trade = %s,
                trades = %s,
                gc_contacts = %s,
                updated_at = NOW()
            WHERE id = %s
            ''',
            (primary_trade, Json(combined_trades), Json(combined_gc_contacts), primary_id),
        )

        for sec_id in secondary_ids:
            cursor.execute('DELETE FROM projects WHERE id = %s', (sec_id,))

        conn.commit()

        cursor.execute('SELECT * FROM projects WHERE id = %s', (primary_id,))
        primary_project = cursor.fetchone()

        cursor.close()
        conn.close()

        return jsonify({
            'success': True,
            'data': {
                'project_name': project_name,
                'primary_id': primary_id,
                'combined_count': len(row_ids),
                'deleted_secondaries': len(secondary_ids),
                'trades': combined_trades,
                'primary_project': primary_project,
            }
        }), 200

    except Exception as e:
        if conn:
            conn.rollback()
            conn.close()
        return jsonify({'success': False, 'error': str(e)}), 500


@projects.route('/<int:primary_id>/consolidate', methods=['POST'])
@token_required
@cross_origin()
def consolidate_projects(current_user_id, current_email, primary_id):
    """Consolidate multiple duplicate projects into one primary project.
    
    This endpoint merges duplicate projects that represent the same actual project
    but were created separately. It moves all estimates from secondary projects to
    the primary project and optionally deletes the secondary projects.
    
    Request body:
    {
        "secondary_ids": [list of project IDs to merge into primary],
        "delete_secondary": true/false,  // Default: true
        "primary_data": {  // Fields to set on primary project
            "project_name": "...",
            "client_name": "...",
            "gc_contact_name": "...",
            ...
        }
    }
    
    Returns: {success, primary_project, moved_estimates_count, deleted_projects_count}
    """
    try:
        data = request.json or {}
        secondary_ids = data.get('secondary_ids', [])
        delete_secondary = data.get('delete_secondary', True)
        primary_data = data.get('primary_data', {})
        
        if not secondary_ids:
            return jsonify({'success': False, 'error': 'No secondary_ids provided'}), 400
        
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        
        # Verify primary project exists
        cursor.execute('SELECT id FROM projects WHERE id = %s', (primary_id,))
        if not cursor.fetchone():
            conn.close()
            return jsonify({'success': False, 'error': f'Primary project {primary_id} not found'}), 404
        
        # Verify all secondary projects exist
        for sec_id in secondary_ids:
            cursor.execute('SELECT id FROM projects WHERE id = %s', (sec_id,))
            if not cursor.fetchone():
                conn.close()
                return jsonify({'success': False, 'error': f'Secondary project {sec_id} not found'}), 404
        
        # Move all estimates from secondary projects to primary
        total_moved = 0
        for sec_id in secondary_ids:
            cursor.execute(
                'UPDATE estimates SET project_id = %s WHERE project_id = %s',
                (primary_id, sec_id)
            )
            cursor.execute(
                'UPDATE leads SET project_id = %s WHERE project_id = %s',
                (primary_id, sec_id)
            )
            total_moved += cursor.rowcount
        
        # Update primary project with provided data
        if primary_data:
            set_clauses = []
            values = []
            for key, value in primary_data.items():
                if key in ['project_name', 'client_name', 'gc_contact_name', 'trade', 'market_sector', 'estimated_value']:
                    set_clauses.append(f'{key} = %s')
                    values.append(value)
            
            if set_clauses:
                values.append(primary_id)
                cursor.execute(
                    f'UPDATE projects SET {", ".join(set_clauses)}, updated_at = NOW() WHERE id = %s',
                    tuple(values)
                )
        
        # Delete secondary projects if requested
        deleted_count = 0
        if delete_secondary:
            for sec_id in secondary_ids:
                cursor.execute('DELETE FROM projects WHERE id = %s', (sec_id,))
                deleted_count += cursor.rowcount
        
        conn.commit()
        
        # Get updated primary project
        cursor.execute('SELECT * FROM projects WHERE id = %s', (primary_id,))
        primary = dict(cursor.fetchone())
        
        cursor.close()
        conn.close()
        
        return jsonify({
            'success': True,
            'primary_project': primary,
            'moved_estimates_count': total_moved,
            'deleted_projects_count': deleted_count
        }), 200
        
    except Exception as e:
        if conn:
            conn.rollback()
            conn.close()
        return jsonify({'success': False, 'error': str(e)}), 500
