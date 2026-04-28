import io
import importlib
import json
import os
import secrets
from collections import defaultdict
from datetime import datetime, timedelta

from flask import jsonify, render_template, render_template_string, request, send_file
from openai import OpenAI, APIConnectionError as OpenAIConnectionError
from werkzeug.security import check_password_hash, generate_password_hash

from activity.routes import log_activity_event
from core.auth.routes import token_required
from reports import reports_bp
from utils.db import get_db_connection


def ensure_reports_support():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS report_templates (
                    template_id VARCHAR(120) PRIMARY KEY,
                    content TEXT,
        {
            'id': 'overview',
            'name': 'Reports Overview',
            'description': 'Actionable intelligence dashboard across projects, bids, quality, and vendor activity.',
            'category': 'Analytics',
            'icon': 'assessment',
            'enabled': True,
        },
        {
            'id': 'ai_metrics',
            'name': 'AI Review Metrics',
            'description': 'Critical/Major AI issue rates, common violations, and severity trends.',
            'category': 'Analytics',
            'icon': 'assessment',
            'enabled': True,
        },
        {
            'id': 'financial_variance',
            'name': 'Financial Variance',
            'description': 'Change order and variance analysis for live projects.',
            'category': 'Analytics',
            'icon': 'attach_money',
            'enabled': True,
        },
        {
            'id': 'bid_performance',
            'name': 'Bid Performance',
            'description': 'Lead and bid win/loss performance and forecast accuracy.',
            'category': 'Analytics',
            'icon': 'trending_up',
            'enabled': True,
        },
        {
            'id': 'quality_safety',
            'name': 'Quality & Safety',
            'description': 'Punch list open/resolved rates and resolution timing.',
            'category': 'Analytics',
            'icon': 'safety_check',
            'enabled': True,
        },
        {
            'id': 'predictive',
            'name': 'Predictive Insights',
            'description': 'Local AI narrative summary over current portfolio signals.',
            'category': 'Analytics',
            'icon': 'auto_awesome',
            'enabled': True,
        },
                    layout_config JSONB,
                    template_format VARCHAR(30) NOT NULL DEFAULT 'html',
                    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_by INTEGER,
                    updated_by INTEGER,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute('CREATE INDEX IF NOT EXISTS idx_report_templates_updated_at ON report_templates(updated_at DESC)')

            for template_id, config in REPORT_TEMPLATES.items():
                cur.execute(
                    '''
                    INSERT INTO report_templates (template_id, layout_config, template_format, metadata)
                    VALUES (%s, %s::jsonb, %s, %s::jsonb)
                    ON CONFLICT (template_id) DO NOTHING
                    ''',
                    (
                        template_id,
                        json.dumps(_default_layout_config(template_id)),
                        config.get('default_template_format', 'html'),
                        json.dumps({'name': config.get('name'), 'description': config.get('description')}),
                    ),
                )

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS report_shares (
                    id SERIAL PRIMARY KEY,
                    report_type VARCHAR(50) NOT NULL,
                    reference_id INTEGER NOT NULL,
                    template_id VARCHAR(120) REFERENCES report_templates(template_id),
                    generated_by INTEGER REFERENCES users(id),
                    token VARCHAR(128) UNIQUE NOT NULL,
                    parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
                    expires_at TIMESTAMPTZ,
                    is_password_protected BOOLEAN DEFAULT FALSE,
                    password_hash TEXT,
                    view_count INTEGER DEFAULT 0,
                    last_viewed_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ DEFAULT NOW()
                )
                '''
            )
            cur.execute("ALTER TABLE report_shares ADD COLUMN IF NOT EXISTS parameters JSONB NOT NULL DEFAULT '{}'::jsonb")
            cur.execute('ALTER TABLE report_shares ADD COLUMN IF NOT EXISTS template_id VARCHAR(120)')
            cur.execute('ALTER TABLE report_shares ADD COLUMN IF NOT EXISTS generated_by INTEGER')
            cur.execute('ALTER TABLE report_shares ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ')
            cur.execute('ALTER TABLE report_shares ADD COLUMN IF NOT EXISTS is_password_protected BOOLEAN DEFAULT FALSE')
            cur.execute('ALTER TABLE report_shares ADD COLUMN IF NOT EXISTS password_hash TEXT')
            cur.execute('ALTER TABLE report_shares ADD COLUMN IF NOT EXISTS view_count INTEGER DEFAULT 0')
            cur.execute('ALTER TABLE report_shares ADD COLUMN IF NOT EXISTS last_viewed_at TIMESTAMPTZ')
            cur.execute('ALTER TABLE report_shares ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW()')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_report_shares_token ON report_shares(token)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_report_shares_generated_by ON report_shares(generated_by, created_at DESC)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_report_shares_report_ref ON report_shares(report_type, reference_id)')

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS report_generation_logs (
                    id SERIAL PRIMARY KEY,
                    report_type VARCHAR(80) NOT NULL,
                    reference_id INTEGER,
                    generated_by INTEGER REFERENCES users(id),
                    output_format VARCHAR(20) NOT NULL DEFAULT 'pdf',
                    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_at TIMESTAMPTZ DEFAULT NOW()
                )
                '''
            )
            cur.execute('CREATE INDEX IF NOT EXISTS idx_report_generation_logs_user ON report_generation_logs(generated_by, created_at DESC)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_report_generation_logs_type_ref ON report_generation_logs(report_type, reference_id, created_at DESC)')
        conn.commit()
    except Exception as exc:
        print(f'Reports module initialization warning: {exc}')
        if conn:
            conn.rollback()
    finally:
        if conn:
            conn.close()
    print('Reports module ready for PDF generation')


REPORT_TEMPLATE_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'storage', 'report_templates')


def _reports_filters_from_request():
    def _to_date(value):
        if not value:
            return None
        try:
            return datetime.fromisoformat(str(value)).date()
        except Exception:
            try:
                return datetime.strptime(str(value), '%Y-%m-%d').date()
            except Exception:
                return None

    return {
        'project_id': int(request.args.get('project_id')) if request.args.get('project_id') and str(request.args.get('project_id')).isdigit() else None,
        'start_date': _to_date(request.args.get('start_date')),
        'end_date': _to_date(request.args.get('end_date')),
        'trade': (request.args.get('trade') or '').strip().lower() or None,
        'gc': (request.args.get('gc') or request.args.get('gc_company') or request.args.get('gc_name') or '').strip().lower() or None,
        'severity': (request.args.get('severity') or '').strip().lower() or None,
    }


def _json_response(data, status=200):
    return jsonify({'success': True, 'data': data}), status


def _csv_response(filename: str, rows, fieldnames):
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=fieldnames)
    writer.writeheader()
    for row in rows:
        writer.writerow({key: row.get(key, '') for key in fieldnames})
    out_bytes = io.BytesIO(out.getvalue().encode('utf-8-sig'))
    out_bytes.seek(0)
    return send_file(out_bytes, mimetype='text/csv', as_attachment=True, download_name=filename)


def _fetch_rows(conn, query, params=()):
    with conn.cursor() as cur:
        cur.execute(query, params)
        cols = [desc[0] for desc in cur.description]
        return [dict(zip(cols, row)) for row in cur.fetchall()]


def _project_clause(filters, alias='p'):
    clauses = []
    params = []
    if filters.get('project_id'):
        clauses.append(f'{alias}.project_id = %s')
        params.append(filters['project_id'])
    if filters.get('trade'):
        clauses.append(f"LOWER(COALESCE({alias}.trade, {alias}.trade_name, '')) = %s")
        params.append(filters['trade'])
    if filters.get('gc'):
        clauses.append(f"LOWER(COALESCE({alias}.client_name, {alias}.gc_company_name, '')) = %s")
        params.append(filters['gc'])
    return clauses, params


def _date_clause(column, filters):
    clauses = []
    params = []
    if filters.get('start_date'):
        clauses.append(f'{column} >= %s')
        params.append(filters['start_date'])
    if filters.get('end_date'):
        clauses.append(f'{column} < %s')
        params.append(filters['end_date'] + timedelta(days=1))
    return clauses, params


def _generate_predictive_narrative(payload):
    # Aggregates data from LeadBid, ChangeOrder, PunchList, AI annotations, and vendor portal activity.
    ai_routes = importlib.import_module('ai.routes')
    client = OpenAI(
        api_key=getattr(ai_routes, '_LOCAL_LLM_API_KEY', 'sk-no-key-required'),
        base_url=getattr(ai_routes, '_LOCAL_LLM_BASE_URL', 'http://127.0.0.1:8000/v1'),
        timeout=float(getattr(ai_routes, '_LOCAL_LLM_TIMEOUT', 120)),
    )
    prompt = (
        'You are a construction analytics assistant. Write a concise predictive narrative for a California finish-trade contractor. '
        'Use the provided JSON summary only. Focus on practical risk, labor, schedule, quality, and change-order implications. '
        'Return plain text under 140 words.'
    )
    response = client.chat.completions.create(
        model=getattr(ai_routes, '_LOCAL_LLM_MODEL', 'llama-4-scout'),
        temperature=0.2,
        max_tokens=300,
        messages=[
            {'role': 'system', 'content': prompt},
            {'role': 'user', 'content': json.dumps(payload, default=str)},
        ],
    )
    return (response.choices[0].message.content or '').strip()


def _overview_payload(filters):
    conn = get_db_connection()
    try:
        clauses, params = _date_clause('COALESCE(p.updated_at, p.created_at)', filters)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ''
        projects = _fetch_rows(conn, f"SELECT COUNT(*) AS count, COALESCE(SUM(COALESCE(estimated_value,0)),0) AS value FROM projects p {where}", tuple(params))
        leads = _fetch_rows(conn, f"SELECT COUNT(*) AS count, COALESCE(AVG(COALESCE(win_probability,0)),0) AS avg_win, COUNT(*) FILTER (WHERE UPPER(COALESCE(bid_status,''))='AWARDED') AS won, COUNT(*) FILTER (WHERE UPPER(COALESCE(bid_status,''))='LOST') AS lost FROM leads p {where}", tuple(params))
        co_rows = _fetch_rows(conn, f"SELECT COUNT(*) AS count, COALESCE(SUM(COALESCE(revised_amount,0)-COALESCE(original_amount,0)),0) AS variance FROM change_orders p {where}", tuple(params))
        punch_rows = _fetch_rows(conn, f"SELECT COUNT(*) AS count, COUNT(*) FILTER (WHERE UPPER(COALESCE(status,''))='OPEN') AS open_count, COUNT(*) FILTER (WHERE UPPER(COALESCE(status,''))='RESOLVED') AS resolved_count, COUNT(*) FILTER (WHERE LOWER(COALESCE(severity,''))='critical') AS critical_count FROM punch_items p {where}", tuple(params))
        ai_rows = _fetch_rows(conn, f"SELECT COUNT(*) AS count FROM drawing_annotations da LEFT JOIN drawings d ON d.id = da.drawing_id LEFT JOIN projects p ON p.id = d.project_id {where}", tuple(params))
        vendor_rows = _fetch_rows(conn, f"SELECT COUNT(*) AS count, COUNT(*) FILTER (WHERE responded_at IS NOT NULL OR quote_submitted_at IS NOT NULL) AS responded FROM rfp_vendors rv LEFT JOIN rfps r ON r.id = rv.rfp_id LEFT JOIN projects p ON p.id = r.project_id {where}", tuple(params))
        return {
            'kpis': {
                'project_count': int(projects[0]['count'] or 0),
                'project_value': float(projects[0]['value'] or 0),
                'avg_win_probability': float(leads[0]['avg_win'] or 0),
                'co_variance': float(co_rows[0]['variance'] or 0),
                'open_punch_items': int(punch_rows[0]['open_count'] or 0),
                'critical_punch_items': int(punch_rows[0]['critical_count'] or 0),
                'ai_reviews': int(ai_rows[0]['count'] or 0),
                'vendor_response_rate': round((int(vendor_rows[0]['responded'] or 0) / max(int(vendor_rows[0]['count'] or 0), 1)) * 100, 1),
                'lead_wins': int(leads[0]['won'] or 0),
                'lead_losses': int(leads[0]['lost'] or 0),
            }
        }
    finally:
        conn.close()


def _ai_metrics_payload(filters):
    conn = get_db_connection()
    try:
        annotations = _fetch_rows(conn, '''
            SELECT da.created_at, da.data, COALESCE(p.trade, p.market_sector, p.project_name, '') AS trade_name, p.project_name
            FROM drawing_annotations da
            LEFT JOIN drawings d ON d.id = da.drawing_id
            LEFT JOIN projects p ON p.id = d.project_id
            WHERE UPPER(COALESCE(da.type, '')) = 'AI_REVIEW'
        ''')
        total = len(annotations)
        severity_counts = defaultdict(int)
        trade_counts = defaultdict(int)
        code_violations = defaultdict(int)
        heatmap = defaultdict(lambda: defaultdict(int))
        critical_major = 0

        for row in annotations:
            data = row.get('data') or {}
            if isinstance(data, str):
                try:
                    data = json.loads(data)
                except Exception:
                    data = {}
            severity = str(data.get('overall_severity') or data.get('severity') or 'minor').lower()
            severity_counts[severity] += 1
            trade = str(row.get('trade_name') or data.get('trade_name') or data.get('assigned_trade') or 'other').lower()
            trade_counts[trade] += 1
            if severity in {'critical', 'major'}:
                critical_major += 1
            key = (data.get('code_citations') or data.get('violations') or [])
            for citation in key:
                if isinstance(citation, dict):
                    label = citation.get('code') or citation.get('title') or citation.get('citation')
                else:
                    label = str(citation)
                if label:
                    code_violations[str(label)] += 1
            created = row.get('created_at')
            if created:
                month_key = created.strftime('%Y-%m')
                heatmap[month_key][severity] += 1

        heatmap_rows = []
        for month, values in sorted(heatmap.items()):
            heatmap_rows.append({'month': month, **values})

        return {
            'summary': {
                'total_reviews': total,
                'critical_major_pct': round((critical_major / max(total, 1)) * 100, 1),
                'critical_major_count': critical_major,
            },
            'severity_counts': dict(severity_counts),
            'common_violations': [{'label': k, 'count': v} for k, v in sorted(code_violations.items(), key=lambda kv: kv[1], reverse=True)[:10]],
            'trade_breakdown': [{'trade': k, 'count': v} for k, v in sorted(trade_counts.items(), key=lambda kv: kv[1], reverse=True)[:10]],
            'heatmap': heatmap_rows,
        }
    finally:
        conn.close()


def _punch_stats_payload(filters):
    conn = get_db_connection()
    try:
        rows = _fetch_rows(conn, '''
            SELECT status, severity, trade_type, trade_name, created_at, resolved_at
            FROM punch_items
            WHERE is_deleted = FALSE
        ''')
        open_count = sum(1 for row in rows if str(row.get('status') or '').upper() == 'OPEN')
        resolved_count = sum(1 for row in rows if str(row.get('status') or '').upper() == 'RESOLVED')
        by_trade = defaultdict(int)
        by_severity = defaultdict(int)
        resolution_hours = []
        for row in rows:
            trade = str(row.get('trade_type') or row.get('trade_name') or 'other').lower()
            by_trade[trade] += 1
            sev = str(row.get('severity') or 'minor').lower()
            by_severity[sev] += 1
            if row.get('created_at') and row.get('resolved_at'):
                resolution_hours.append((row['resolved_at'] - row['created_at']).total_seconds() / 3600.0)
        return {
            'summary': {
                'total': len(rows),
                'open': open_count,
                'resolved': resolved_count,
                'critical': by_severity.get('critical', 0),
                'avg_resolution_hours': round(sum(resolution_hours) / max(len(resolution_hours), 1), 1) if resolution_hours else 0,
            },
            'by_trade': [{'trade': k, 'count': v} for k, v in sorted(by_trade.items(), key=lambda kv: kv[1], reverse=True)],
            'by_severity': [{'severity': k, 'count': v} for k, v in sorted(by_severity.items(), key=lambda kv: kv[1], reverse=True)],
        }
    finally:
        conn.close()


def _financial_variance_payload(filters):
    conn = get_db_connection()
    try:
        rows = _fetch_rows(conn, '''
            SELECT original_amount, revised_amount, status, created_at, project_id, lead_bid_id
            FROM change_orders
        ''')
        total_original = sum(float(row.get('original_amount') or 0) for row in rows)
        total_revised = sum(float(row.get('revised_amount') or 0) for row in rows)
        approved = [row for row in rows if str(row.get('status') or '').lower() == 'approved']
        draft = [row for row in rows if str(row.get('status') or '').lower() == 'draft']
        submitted = [row for row in rows if str(row.get('status') or '').lower() == 'submitted']
        return {
            'summary': {
                'count': len(rows),
                'total_original': round(total_original, 2),
                'total_revised': round(total_revised, 2),
                'variance': round(total_revised - total_original, 2),
                'approved_count': len(approved),
                'draft_count': len(draft),
                'submitted_count': len(submitted),
            }
        }
    finally:
        conn.close()


def _bid_performance_payload(filters):
    conn = get_db_connection()
    try:
        rows = _fetch_rows(conn, '''
            SELECT bid_status, win_probability, is_government_project, is_prevailing_wage, trade, market_sector, created_at
            FROM leads
        ''')
        wins = [row for row in rows if str(row.get('bid_status') or '').upper() == 'AWARDED']
        losses = [row for row in rows if str(row.get('bid_status') or '').upper() == 'LOST']
        avg_win_probability = sum(float(r.get('win_probability') or 0) for r in rows) / max(len(rows), 1)
        accuracy_deltas = []
        for row in rows:
            predicted = float(row.get('win_probability') or 0)
            actual = 100.0 if str(row.get('bid_status') or '').upper() == 'AWARDED' else 0.0
            accuracy_deltas.append(abs(predicted - actual))
        return {
            'summary': {
                'lead_count': len(rows),
                'wins': len(wins),
                'losses': len(losses),
                'win_rate': round((len(wins) / max(len(rows), 1)) * 100, 1),
                'avg_win_probability': round(avg_win_probability, 1),
                'avg_prediction_error': round(sum(accuracy_deltas) / max(len(accuracy_deltas), 1), 1),
            },
            'segments': {
                'government': sum(1 for row in rows if bool(row.get('is_government_project'))),
                'private': sum(1 for row in rows if not bool(row.get('is_government_project'))),
            }
        }
    finally:
        conn.close()


def _vendor_activity_payload(filters):
    conn = get_db_connection()
    try:
        rows = _fetch_rows(conn, '''
            SELECT rv.sent_at, rv.responded_at, rv.quote_submitted_at, rv.status, r.project_id
            FROM rfp_vendors rv
            LEFT JOIN rfps r ON r.id = rv.rfp_id
        ''')
        sent = len(rows)
        responded = sum(1 for row in rows if row.get('responded_at') or row.get('quote_submitted_at'))
        turnaround_hours = []
        for row in rows:
            if row.get('sent_at') and (row.get('responded_at') or row.get('quote_submitted_at')):
                end = row.get('quote_submitted_at') or row.get('responded_at')
                turnaround_hours.append((end - row['sent_at']).total_seconds() / 3600.0)
        return {
            'summary': {
                'sent': sent,
                'responded': responded,
                'response_rate': round((responded / max(sent, 1)) * 100, 1),
                'avg_quote_turnaround_hours': round(sum(turnaround_hours) / max(len(turnaround_hours), 1), 1) if turnaround_hours else 0,
            }
        }
    finally:
        conn.close()


def _ai_metrics_csv_rows(data):
    rows = []
    for item in data.get('common_violations', []):
        rows.append({'label': item['label'], 'count': item['count']})
    return rows

REPORT_TEMPLATES = {
    'purchase_order_pdf': {
        'id': 'purchase_order_pdf',
        'name': 'Purchase Order PDF',
        'description': 'Printable purchase order PDF layout and styling.',
        'filename': 'po_template.html',
        'default_template': 'pdf/po_template.html',
        'variables': ['po', 'company'],
        'default_template_format': 'html',
    },
    'estimate_quote_pdf': {
        'id': 'estimate_quote_pdf',
        'name': 'Estimate Quote PDF',
        'description': 'Customer-facing estimate quote PDF layout and styling.',
        'filename': 'estimate_quote_template.html',
        'default_template': 'pdf/estimate_quote_template.html',
        'variables': ['estimate', 'company'],
        'default_template_format': 'html',
    },
    'bid_comparison': {
        'id': 'bid_comparison',
        'name': 'Bid Comparison',
        'description': 'RFP quote comparison with winner highlighting.',
        'filename': 'bid_comparison_template.html',
        'default_template': 'pdf/bid_comparison_template.html',
        'variables': ['comparison', 'company'],
        'default_template_format': 'layout_json',
    },
    'takeoff_summary': {
        'id': 'takeoff_summary',
        'name': 'Takeoff Summary',
        'description': 'Grouped takeoff summary by job cost code with totals.',
        'filename': 'takeoff_summary_template.html',
        'default_template': 'pdf/takeoff_summary_template.html',
        'variables': ['takeoff', 'company'],
        'default_template_format': 'layout_json',
    },
    'project_status': {
        'id': 'project_status',
        'name': 'Project Status',
        'description': 'Project overview with KPIs, progress, and upcoming RFPs.',
        'filename': 'project_status_template.html',
        'default_template': 'pdf/project_status_template.html',
        'variables': ['project', 'company'],
        'default_template_format': 'layout_json',
    },
    'onboarding_summary': {
        'id': 'onboarding_summary',
        'name': 'Onboarding Summary',
        'description': 'HR onboarding completion rates and pending forms.',
        'filename': 'onboarding_summary_template.html',
        'default_template': 'pdf/onboarding_summary_template.html',
        'variables': ['onboarding', 'company'],
        'default_template_format': 'layout_json',
    },
    'job_cost_variance': {
        'id': 'job_cost_variance',
        'name': 'Job Cost Variance',
        'description': 'Budget versus actual and committed costs by cost code.',
        'filename': 'job_cost_variance_template.html',
        'default_template': 'pdf/job_cost_variance_template.html',
        'variables': ['variance', 'company'],
        'default_template_format': 'layout_json',
    },
    'custom_blank': {
        'id': 'custom_blank',
        'name': 'Custom Blank Report',
        'description': 'Fully free-form report builder canvas.',
        'filename': 'custom_blank_template.html',
        'default_template': 'pdf/custom_blank_template.html',
        'variables': ['payload', 'company'],
        'default_template_format': 'layout_json',
    },
}


def _default_layout_config(template_id):
    defaults = {
        'estimate_quote_pdf': {
            'version': 1,
            'global_settings': {
                'title': 'ESTIMATE QUOTE',
                'subtitle': 'Prepared: {{ estimate.printed_at }}',
                'primary_color': '#B8860B',
                'font_family': 'Arial, Helvetica, sans-serif',
                'footer_note': 'This quote is provided for review and is subject to final contract terms and approved scope.',
                'orientation': 'portrait',
                'show_page_numbers': False,
                'watermark_text': '',
            },
            'blocks': [
                {'id': 'estimate_meta', 'type': 'section_header', 'title': 'Estimate Summary', 'data_source': 'estimate'},
                {'id': 'estimate_table', 'type': 'table', 'title': 'Line Items', 'data_source': 'estimate.items'},
            ],
        },
        'purchase_order_pdf': {
            'version': 1,
            'global_settings': {
                'title': 'PURCHASE ORDER',
                'subtitle': 'Prepared: {{ po.printed_at }}',
                'primary_color': '#B8860B',
                'font_family': 'Arial, Helvetica, sans-serif',
                'footer_note': 'Please verify all quantities and pricing before fulfilling this order.',
                'orientation': 'portrait',
                'show_page_numbers': False,
                'watermark_text': '',
            },
            'blocks': [
                {'id': 'po_meta', 'type': 'section_header', 'title': 'Purchase Order Summary', 'data_source': 'po'},
                {'id': 'po_table', 'type': 'table', 'title': 'Line Items', 'data_source': 'po.line_items'},
            ],
        },
        'bid_comparison': {
            'version': 1,
            'global_settings': {
                'title': 'BID COMPARISON',
                'subtitle': 'RFP Comparison Overview',
                'primary_color': '#B8860B',
                'font_family': 'Arial, Helvetica, sans-serif',
                'footer_note': 'Lowest responsive quote is highlighted for quick review.',
                'orientation': 'landscape',
                'show_page_numbers': True,
                'watermark_text': '',
            },
            'blocks': [
                {'id': 'bid_kpis', 'type': 'kpi_cards', 'title': 'Key Metrics', 'data_source': 'comparison.summary'},
                {'id': 'bid_table', 'type': 'table', 'title': 'Vendor Summary', 'data_source': 'comparison.summary'},
            ],
        },
        'takeoff_summary': {
            'version': 1,
            'global_settings': {
                'title': 'TAKEOFF SUMMARY',
                'subtitle': 'Grouped by Job Cost Code',
                'primary_color': '#B8860B',
                'font_family': 'Arial, Helvetica, sans-serif',
                'footer_note': 'Quantities are aggregated from drawing takeoff items.',
                'orientation': 'portrait',
                'show_page_numbers': True,
                'watermark_text': '',
            },
            'blocks': [
                {'id': 'takeoff_totals', 'type': 'kpi_cards', 'title': 'Totals', 'data_source': 'takeoff.summary'},
                {'id': 'takeoff_table', 'type': 'table', 'title': 'Job Cost Code Breakdown', 'data_source': 'takeoff.rows'},
            ],
        },
        'project_status': {
            'version': 1,
            'global_settings': {
                'title': 'PROJECT STATUS',
                'subtitle': 'KPI and Progress Snapshot',
                'primary_color': '#B8860B',
                'font_family': 'Arial, Helvetica, sans-serif',
                'footer_note': 'Generated by USIS CRM.',
                'orientation': 'portrait',
                'show_page_numbers': True,
                'watermark_text': '',
            },
            'blocks': [],
        },
        'onboarding_summary': {
            'version': 1,
            'global_settings': {
                'title': 'ONBOARDING SUMMARY',
                'subtitle': 'Completion Rates and Pending Forms',
                'primary_color': '#B8860B',
                'font_family': 'Arial, Helvetica, sans-serif',
                'footer_note': 'Generated by USIS CRM.',
                'orientation': 'portrait',
                'show_page_numbers': True,
                'watermark_text': '',
            },
            'blocks': [],
        },
        'job_cost_variance': {
            'version': 1,
            'global_settings': {
                'title': 'JOB COST VARIANCE',
                'subtitle': 'Budget vs Actual/Committed',
                'primary_color': '#B8860B',
                'font_family': 'Arial, Helvetica, sans-serif',
                'footer_note': 'Generated by USIS CRM.',
                'orientation': 'landscape',
                'show_page_numbers': True,
                'watermark_text': '',
            },
            'blocks': [],
        },
        'custom_blank': {
            'version': 1,
            'global_settings': {
                'title': 'CUSTOM REPORT',
                'subtitle': 'Build your own layout',
                'primary_color': '#B8860B',
                'font_family': 'Arial, Helvetica, sans-serif',
                'footer_note': '',
                'orientation': 'portrait',
                'show_page_numbers': False,
                'watermark_text': '',
            },
            'blocks': [],
        },
    }
    return defaults.get(template_id, {'version': 1, 'global_settings': {}, 'blocks': []})


def _ensure_report_template_dir():
    os.makedirs(REPORT_TEMPLATE_DIR, exist_ok=True)


def _get_report_template_config(template_id):
    return REPORT_TEMPLATES.get(template_id)


def _get_custom_report_template_path(template_id):
    config = _get_report_template_config(template_id)
    if not config:
        return None
    _ensure_report_template_dir()
    return os.path.join(REPORT_TEMPLATE_DIR, config['filename'])


def _get_default_report_template_path(template_id):
    config = _get_report_template_config(template_id)
    if not config:
        return None
    return os.path.join(os.path.dirname(os.path.dirname(__file__)), 'templates', 'pdf', config['filename'])


def _read_report_template_file(path):
    if not path or not os.path.exists(path):
        return None
    with open(path, 'r', encoding='utf-8') as handle:
        return handle.read()


def _read_default_report_template_content(template_id):
    return _read_report_template_file(_get_default_report_template_path(template_id)) or ''


def _get_report_template_record(template_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT content, layout_config, template_format, metadata, updated_at
                FROM report_templates
                WHERE template_id = %s
                ''',
                (template_id,),
            )
            row = cur.fetchone()
            if not row:
                return None
            return {
                'content': row[0],
                'layout_config': row[1],
                'template_format': row[2] or 'html',
                'metadata': row[3] if isinstance(row[3], dict) else {},
                'updated_at': _format_date(row[4]),
            }
    except Exception:
        return None
    finally:
        if conn:
            conn.close()


def _read_custom_report_template_content(template_id):
    record = _get_report_template_record(template_id)
    if record and isinstance(record.get('content'), str) and record.get('content').strip():
        return record.get('content')
    return _read_report_template_file(_get_custom_report_template_path(template_id))


def _read_report_layout_config(template_id):
    record = _get_report_template_record(template_id)
    if record and isinstance(record.get('layout_config'), dict):
        return record.get('layout_config')
    return _default_layout_config(template_id)


def _read_report_template_format(template_id):
    record = _get_report_template_record(template_id)
    if record and isinstance(record.get('template_format'), str) and record.get('template_format').strip():
        return record.get('template_format')
    config = _get_report_template_config(template_id) or {}
    return config.get('default_template_format', 'html')


def _render_report_template(template_id, **context):
    config = _get_report_template_config(template_id)
    if not config:
        raise ValueError(f'Unknown report template: {template_id}')

    custom_content = _read_custom_report_template_content(template_id)
    if custom_content:
        return render_template_string(custom_content, **context)
    return render_template(config['default_template'], **context)


def _serialize_report_template(template_id):
    config = _get_report_template_config(template_id)
    if not config:
        return None
    custom_content = _read_custom_report_template_content(template_id)
    record = _get_report_template_record(template_id) or {}
    layout_config = _read_report_layout_config(template_id)
    template_format = _read_report_template_format(template_id)
    return {
        'id': config['id'],
        'name': config['name'],
        'description': config['description'],
        'filename': config['filename'],
        'variables': config['variables'],
        'template_format': template_format,
        'layout_config': layout_config,
        'last_modified_at': record.get('updated_at') or _format_date(datetime.now()),
        'is_customized': bool(custom_content),
    }


def _get_company_profile():
    return {
        'name': os.getenv('COMPANY_NAME', 'USIS CRM'),
        'address_line1': os.getenv('COMPANY_ADDRESS_LINE1', '123 Construction Way'),
        'address_line2': os.getenv('COMPANY_ADDRESS_LINE2', 'Modesto, CA 95350'),
        'phone': os.getenv('COMPANY_PHONE', '(209) 555-0100'),
        'email': os.getenv('COMPANY_EMAIL', 'info@usiscrm.com'),
        'website': os.getenv('COMPANY_WEBSITE', 'www.usiscrm.com'),
        'logo_url': os.getenv('COMPANY_LOGO_URL', '').strip(),
    }


def _to_float(value):
    try:
        return float(value or 0)
    except Exception:
        return 0.0


def _format_date(value):
    if not value:
        return '—'
    try:
        if isinstance(value, str):
            # Handle ISO format strings
            if 'T' in value:
                dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
            else:
                # Try parsing just a date string
                dt = datetime.strptime(value, '%Y-%m-%d')
            return dt.strftime('%m/%d/%Y')
        elif hasattr(value, 'strftime'):
            # It's a date or datetime object
            return value.strftime('%m/%d/%Y')
        return str(value)
    except Exception:
        return str(value)


def _prepare_purchase_order(po):
    try:
        line_items = po.get('line_items') or []
        subtotal = sum(_to_float(item.get('quantity')) * _to_float(item.get('unit_price')) for item in line_items)
        tax_amount = _to_float(po.get('tax_amount'))
        total_amount = subtotal + tax_amount

        normalized_items = []
        for index, item in enumerate(line_items, start=1):
            quantity = _to_float(item.get('quantity'))
            unit_price = _to_float(item.get('unit_price'))
            normalized_items.append(
                {
                    'line_number': index,
                    'description': item.get('description') or '—',
                    'quantity': quantity,
                    'unit_price': unit_price,
                    'cost_code': item.get('cost_code') or '—',
                    'extended_amount': _to_float(item.get('extended_amount')) or (quantity * unit_price),
                }
            )

        po['line_items'] = normalized_items
        po['subtotal'] = subtotal
        po['tax_amount'] = tax_amount
        po['total_amount'] = total_amount
        po['issue_date_formatted'] = _format_date(po.get('issue_date'))
        po['delivery_date_formatted'] = _format_date(po.get('delivery_date'))
        po['approved_at_formatted'] = _format_date(po.get('approved_at'))
        po['printed_at'] = datetime.now().strftime('%m/%d/%Y %I:%M %p')
        return po
    except Exception as e:
        print(f'Error preparing purchase order: {e}')
        po['line_items'] = []
        po['subtotal'] = 0
        po['tax_amount'] = _to_float(po.get('tax_amount', 0))
        po['total_amount'] = po['tax_amount']
        po['issue_date_formatted'] = '—'
        po['delivery_date_formatted'] = '—'
        po['approved_at_formatted'] = '—'
        po['printed_at'] = datetime.now().strftime('%m/%d/%Y %I:%M %p')
        return po


def _prepare_estimate_quote(estimate, items):
    try:
        normalized_items = []
        subtotal = 0.0

        for index, item in enumerate(items or [], start=1):
            quantity = _to_float(item.get('quantity'))
            unit_sell = _to_float(item.get('unit_sell'))
            extended_sell = _to_float(item.get('extended_sell'))
            if extended_sell <= 0 and quantity > 0 and unit_sell > 0:
                extended_sell = quantity * unit_sell

            normalized_items.append(
                {
                    'line_number': index,
                    'item_number': item.get('item_number') or str(index),
                    'description': item.get('description') or '—',
                    'quantity': quantity,
                    'uom': item.get('uom') or 'EA',
                    'unit_sell': unit_sell,
                    'extended_sell': extended_sell,
                    'resource_type': item.get('resource_type') or 'other',
                    'notes': item.get('notes') or '',
                }
            )
            subtotal += extended_sell

        tax_rate = _to_float(estimate.get('tax_rate_percent'))
        tax_amount = _to_float(estimate.get('tax_amount'))
        if tax_amount <= 0 and tax_rate > 0:
            tax_amount = subtotal * (tax_rate / 100.0)

        total = _to_float(estimate.get('total_with_markup'))
        if total <= 0:
            total = subtotal + tax_amount

        estimate['items'] = normalized_items
        estimate['subtotal'] = subtotal
        estimate['tax_rate_percent'] = tax_rate
        estimate['tax_amount'] = tax_amount
        estimate['total'] = total
        estimate['estimate_date_formatted'] = _format_date(estimate.get('estimate_date'))
        estimate['due_date_formatted'] = _format_date(estimate.get('due_date'))
        estimate['printed_at'] = datetime.now().strftime('%m/%d/%Y %I:%M %p')
        return estimate
    except Exception:
        estimate['items'] = []
        estimate['subtotal'] = 0
        estimate['tax_rate_percent'] = 0
        estimate['tax_amount'] = 0
        estimate['total'] = 0
        estimate['estimate_date_formatted'] = '—'
        estimate['due_date_formatted'] = '—'
        estimate['printed_at'] = datetime.now().strftime('%m/%d/%Y %I:%M %p')
        return estimate


def _generate_pdf_with_weasyprint(html_content, filename):
    """Generate PDF using WeasyPrint (requires GTK libraries)."""
    try:
        HTML = importlib.import_module('weasyprint').HTML
        pdf_bytes = HTML(string=html_content).write_pdf()
        return pdf_bytes
    except ImportError:
        return None
    except Exception:
        return None


def _generate_pdf_with_xhtml2pdf(html_content, filename):
    """Generate PDF using xhtml2pdf (pure Python, Windows-compatible)."""
    try:
        from xhtml2pdf import pisa
        pdf_file = io.BytesIO()
        pisa.CreatePDF(html_content, pdf_file)
        pdf_file.seek(0)
        return pdf_file.getvalue()
    except Exception:
        return None


def _generate_pdf_simple_fallback(po_data):
    """Generate a simple text-based PDF using reportlab as last resort."""
    try:
        from reportlab.lib.pagesizes import letter
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib.units import inch
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
        from reportlab.lib import colors
        
        pdf_buffer = io.BytesIO()
        doc = SimpleDocTemplate(pdf_buffer, pagesize=letter, topMargin=0.5*inch, bottomMargin=0.5*inch)
        story = []
        
        styles = getSampleStyleSheet()
        title_style = ParagraphStyle(
            'CustomTitle',
            parent=styles['Heading1'],
            fontSize=16,
            textColor=colors.HexColor('#1C1C1C'),
            spaceAfter=12,
        )
        
        # Title
        story.append(Paragraph('PURCHASE ORDER', title_style))
        story.append(Spacer(1, 0.2*inch))
        
        # PO Info
        info_style = ParagraphStyle('Info', parent=styles['Normal'], fontSize=10)
        story.append(Paragraph(f"<b>PO Number:</b> {po_data.get('po_number', 'N/A')}", info_style))
        story.append(Paragraph(f"<b>Status:</b> {po_data.get('status', 'N/A')}", info_style))
        story.append(Paragraph(f"<b>Issue Date:</b> {po_data.get('issue_date_formatted', 'N/A')}", info_style))
        story.append(Spacer(1, 0.15*inch))
        
        # Vendor Info
        story.append(Paragraph(f"<b>Vendor:</b> {po_data.get('vendor_company') or po_data.get('vendor_name') or 'N/A'}", info_style))
        story.append(Spacer(1, 0.2*inch))
        
        # Line Items Table
        table_data = [['Item', 'Description', 'Qty', 'Unit Price', 'Amount']]
        for item in po_data.get('line_items', []):
            table_data.append([
                str(item.get('line_number', '')),
                item.get('description', '')[:30],
                f"{item.get('quantity', 0):.0f}",
                f"${item.get('unit_price', 0):.2f}",
                f"${item.get('extended_amount', 0):.2f}",
            ])
        
        if len(table_data) > 1:
            table = Table(table_data)
            table.setStyle(TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.grey),
                ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
                ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
                ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
                ('FONTSIZE', (0, 0), (-1, 0), 9),
                ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
                ('BACKGROUND', (0, 1), (-1, -1), colors.beige),
                ('GRID', (0, 0), (-1, -1), 1, colors.black),
                ('FONTSIZE', (0, 1), (-1, -1), 8),
            ]))
            story.append(table)
        
        story.append(Spacer(1, 0.2*inch))
        
        # Totals
        totals_style = ParagraphStyle('Totals', parent=styles['Normal'], fontSize=10, alignment=2)
        story.append(Paragraph(f"<b>Subtotal:</b> ${po_data.get('subtotal', 0):.2f}", totals_style))
        story.append(Paragraph(f"<b>Tax:</b> ${po_data.get('tax_amount', 0):.2f}", totals_style))
        story.append(Paragraph(f"<b>TOTAL:</b> ${po_data.get('total_amount', 0):.2f}", totals_style))
        
        doc.build(story)
        pdf_buffer.seek(0)
        return pdf_buffer.getvalue()
    except Exception as e:
        return None


def _generate_estimate_quote_pdf_fallback(estimate_data):
    """Generate a simple estimate quote PDF using reportlab."""
    try:
        from reportlab.lib.pagesizes import letter
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib.units import inch
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
        from reportlab.lib import colors

        pdf_buffer = io.BytesIO()
        doc = SimpleDocTemplate(pdf_buffer, pagesize=letter, topMargin=0.5 * inch, bottomMargin=0.5 * inch)
        story = []

        styles = getSampleStyleSheet()
        title_style = ParagraphStyle(
            'QuoteTitle',
            parent=styles['Heading1'],
            fontSize=16,
            textColor=colors.HexColor('#1C1C1C'),
            spaceAfter=12,
        )

        story.append(Paragraph('ESTIMATE QUOTE', title_style))
        story.append(Spacer(1, 0.15 * inch))

        info_style = ParagraphStyle('Info', parent=styles['Normal'], fontSize=10)
        story.append(Paragraph(f"<b>Estimate #:</b> {estimate_data.get('estimate_number', 'N/A')}", info_style))
        story.append(Paragraph(f"<b>Revision:</b> R{int(_to_float(estimate_data.get('revision_number')) or 1)}", info_style))
        story.append(Paragraph(f"<b>Title:</b> {estimate_data.get('title', 'Estimate Quote')}", info_style))
        story.append(Paragraph(f"<b>Date:</b> {estimate_data.get('estimate_date_formatted', '—')}", info_style))
        story.append(Spacer(1, 0.2 * inch))

        table_data = [['#', 'Description', 'Qty', 'UOM', 'Unit Price', 'Amount']]
        for item in estimate_data.get('items', []):
            table_data.append(
                [
                    str(item.get('item_number') or item.get('line_number') or ''),
                    (item.get('description') or '')[:45],
                    f"{_to_float(item.get('quantity')):,.2f}",
                    item.get('uom') or 'EA',
                    f"${_to_float(item.get('unit_sell')):,.2f}",
                    f"${_to_float(item.get('extended_sell')):,.2f}",
                ]
            )

        if len(table_data) > 1:
            table = Table(table_data, repeatRows=1)
            table.setStyle(
                TableStyle(
                    [
                        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#B8860B')),
                        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
                        ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
                        ('FONTSIZE', (0, 0), (-1, 0), 9),
                        ('FONTSIZE', (0, 1), (-1, -1), 8),
                        ('ALIGN', (2, 0), (-1, -1), 'RIGHT'),
                        ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
                    ]
                )
            )
            story.append(table)

        story.append(Spacer(1, 0.2 * inch))
        totals_style = ParagraphStyle('Totals', parent=styles['Normal'], fontSize=10, alignment=2)
        story.append(Paragraph(f"<b>Subtotal:</b> ${_to_float(estimate_data.get('subtotal')):,.2f}", totals_style))
        story.append(Paragraph(f"<b>Tax:</b> ${_to_float(estimate_data.get('tax_amount')):,.2f}", totals_style))
        story.append(Paragraph(f"<b>Total Quote:</b> ${_to_float(estimate_data.get('total')):,.2f}", totals_style))

        doc.build(story)
        pdf_buffer.seek(0)
        return pdf_buffer.getvalue()
    except Exception:
        return None


@reports_bp.route('/purchase_orders/<int:po_id>/pdf', methods=['GET'])
@token_required
def download_purchase_order_pdf(current_user_id, current_email, po_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            # Get the PO data directly with proper column handling
            cur.execute('''
                SELECT 
                    po.id,
                    po.po_number,
                    po.vendor_name,
                    po.description,
                    po.original_amount,
                    po.tax_amount,
                    po.shipping_address,
                    po.payment_terms,
                    po.status,
                    po.issue_date,
                    po.delivery_date,
                    po.notes,
                    po.line_items,
                    po.created_at
                FROM purchase_orders po
                WHERE po.id = %s
            ''', (po_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Purchase order not found'}), 404

        # Construct a minimal PO object
        po = {
            'id': row[0],
            'po_number': row[1],
            'vendor_name': row[2],
            'vendor_company': row[2],
            'description': row[3],
            'original_amount': _to_float(row[4]),
            'tax_amount': _to_float(row[5]),
            'shipping_address': row[6],
            'payment_terms': row[7],
            'status': row[8],
            'issue_date': row[9],
            'delivery_date': row[10],
            'notes': row[11],
            'line_items': row[12] or [],
            'created_at': row[13],
            'approved_at': None,
            'printed_at': datetime.now().strftime('%m/%d/%Y %I:%M %p'),
        }
        
        # Prepare the PO for rendering
        po = _prepare_purchase_order(po)
        
        # Try to generate PDF with available libraries
        pdf_bytes = None
        
        # Try xhtml2pdf first (works best on Windows)
        try:
            html = _render_report_template(
                'purchase_order_pdf',
                po=po,
                company=_get_company_profile(),
            )
            pdf_bytes = _generate_pdf_with_xhtml2pdf(html, po.get('po_number', f'PO-{po_id}'))
        except Exception:
            pass
        
        # Fallback to reportlab simple PDF
        if not pdf_bytes:
            try:
                pdf_bytes = _generate_pdf_simple_fallback(po)
            except Exception:
                pass
        
        if not pdf_bytes:
            return jsonify({
                'success': False,
                'message': 'No PDF generation libraries available. Please install xhtml2pdf or reportlab.',
            }), 500
        
        filename = f"{po.get('po_number') or f'PO-{po_id}'}.pdf"

        return send_file(
            io.BytesIO(pdf_bytes),
            mimetype='application/pdf',
            as_attachment=True,
            download_name=filename,
        )
    except Exception as e:
        import traceback
        return jsonify({'success': False, 'message': 'Error generating purchase order PDF', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@reports_bp.route('/estimates/<int:estimate_id>/quote-pdf', methods=['GET'])
@token_required
def download_estimate_quote_pdf(current_user_id, current_email, estimate_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id,
                       project_id,
                       estimate_number,
                       revision_number,
                       title,
                       estimate_date,
                       due_date,
                       estimator,
                       tax_rate_percent,
                       total_with_markup,
                       scope_of_work,
                       exclusions,
                       assumptions,
                       notes
                FROM estimates
                WHERE id = %s
                ''',
                (estimate_id,),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Estimate not found'}), 404

            estimate = {
                'id': row[0],
                'project_id': row[1],
                'estimate_number': row[2] or f'EST-{row[0]}',
                'revision_number': row[3] or 1,
                'title': row[4] or 'Estimate Quote',
                'estimate_date': row[5],
                'due_date': row[6],
                'estimator': row[7],
                'tax_rate_percent': _to_float(row[8]),
                'tax_amount': 0,
                'total_with_markup': _to_float(row[9]),
                'scope_of_work': row[10] or '',
                'exclusions': row[11] or '',
                'assumptions': row[12] or '',
                'notes': row[13] or '',
            }

            cur.execute(
                '''
                SELECT item_number,
                       description,
                       quantity,
                       uom,
                       unit_sell,
                       extended_sell,
                       resource_type,
                       notes
                FROM estimate_items
                WHERE estimate_id = %s
                ORDER BY order_index ASC, id ASC
                ''',
                (estimate_id,),
            )
            item_rows = cur.fetchall() or []
            items = [
                {
                    'item_number': r[0],
                    'description': r[1],
                    'quantity': r[2],
                    'uom': r[3],
                    'unit_sell': r[4],
                    'extended_sell': r[5],
                    'resource_type': r[6],
                    'notes': r[7],
                }
                for r in item_rows
            ]

        estimate = _prepare_estimate_quote(estimate, items)

        pdf_bytes = None
        try:
            html = _render_report_template(
                'estimate_quote_pdf',
                estimate=estimate,
                company=_get_company_profile(),
            )
            pdf_bytes = _generate_pdf_with_xhtml2pdf(html, f"estimate-{estimate_id}")
        except Exception:
            pass

        if not pdf_bytes:
            pdf_bytes = _generate_estimate_quote_pdf_fallback(estimate)

        if not pdf_bytes:
            return jsonify(
                {
                    'success': False,
                    'message': 'Unable to generate estimate quote PDF.',
                }
            ), 500

        filename = f"Quote-{estimate.get('estimate_number') or estimate_id}.pdf"
        return send_file(
            io.BytesIO(pdf_bytes),
            mimetype='application/pdf',
            as_attachment=True,
            download_name=filename,
        )
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error generating estimate quote PDF', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@reports_bp.route('/templates', methods=['GET'])
@token_required
def list_report_templates(current_user_id, current_email):
    return jsonify({'success': True, 'data': [_serialize_report_template(template_id) for template_id in REPORT_TEMPLATES.keys()]}), 200


@reports_bp.route('/templates/<template_id>', methods=['GET'])
@token_required
def get_report_template(current_user_id, current_email, template_id):
    config = _get_report_template_config(template_id)
    if not config:
        return jsonify({'success': False, 'message': 'Report template not found'}), 404

    custom_content = _read_custom_report_template_content(template_id)
    default_content = _read_default_report_template_content(template_id)
    layout_config = _read_report_layout_config(template_id)
    template_format = _read_report_template_format(template_id)
    return jsonify(
        {
            'success': True,
            'data': {
                **_serialize_report_template(template_id),
                'content': custom_content if custom_content is not None else default_content,
                'default_content': default_content,
                'layout_config': layout_config,
                'template_format': template_format,
            },
        }
    ), 200


def _get_user_role(user_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT role FROM users WHERE id = %s', (user_id,))
            row = cur.fetchone()
            return (row[0] if row and row[0] else '').strip().lower()
    except Exception:
        return ''
    finally:
        if conn:
            conn.close()


def _can_edit_templates(user_id):
    allowed = {
        part.strip().lower()
        for part in os.getenv('REPORT_TEMPLATE_EDITOR_ROLES', 'admin,project_manager,accounting,ai_template_editor').split(',')
        if part.strip()
    }
    role = _get_user_role(user_id)
    return bool(role and role in allowed)


def _can_generate_reports(user_id):
    allowed = {
        part.strip().lower()
        for part in os.getenv(
            'REPORT_GENERATOR_ROLES',
            'admin,project_manager,accounting,estimator,preconstruction_manager,operations_manager,ai_template_editor',
        ).split(',')
        if part.strip()
    }
    role = _get_user_role(user_id)
    return bool(role and role in allowed)


def _extract_share_password():
    payload = request.get_json(silent=True) or {}
    if isinstance(payload, dict):
        value = payload.get('password')
        if isinstance(value, str) and value.strip():
            return value.strip()
    query_value = (request.args.get('password') or '').strip()
    if query_value:
        return query_value
    header_value = (request.headers.get('X-Share-Password') or '').strip()
    if header_value:
        return header_value
    return ''


def _is_share_expired(expires_at):
    if not expires_at:
        return False
    try:
        return expires_at <= datetime.utcnow()
    except Exception:
        return False


@reports_bp.route('/templates/<template_id>', methods=['PUT'])
@token_required
def save_report_template(current_user_id, current_email, template_id):
    config = _get_report_template_config(template_id)
    if not config:
        return jsonify({'success': False, 'message': 'Report template not found'}), 404

    if not _can_edit_templates(current_user_id):
        return jsonify({'success': False, 'message': 'You do not have permission to edit report templates'}), 403

    payload = request.get_json(silent=True) or {}
    content = payload.get('content')
    layout_config = payload.get('layout_config')
    template_format = (payload.get('template_format') or config.get('default_template_format') or 'html').strip().lower()

    if content is not None and (not isinstance(content, str) or not content.strip()):
        return jsonify({'success': False, 'message': 'Template content must be a non-empty string'}), 400
    if isinstance(content, str) and len(content) > 500000:
        return jsonify({'success': False, 'message': 'Template content is too large'}), 400

    if layout_config is not None and not isinstance(layout_config, dict):
        return jsonify({'success': False, 'message': 'layout_config must be a JSON object'}), 400

    if not isinstance(content, str) and layout_config is None:
        return jsonify({'success': False, 'message': 'Template content or layout_config is required'}), 400

    if template_format not in {'html', 'layout_json'}:
        return jsonify({'success': False, 'message': 'Invalid template_format'}), 400

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO report_templates (template_id, content, layout_config, template_format, metadata, updated_by)
                VALUES (%s, %s, %s::jsonb, %s, %s::jsonb, %s)
                ON CONFLICT (template_id)
                DO UPDATE SET
                    content = COALESCE(EXCLUDED.content, report_templates.content),
                    layout_config = COALESCE(EXCLUDED.layout_config, report_templates.layout_config),
                    template_format = EXCLUDED.template_format,
                    metadata = report_templates.metadata || EXCLUDED.metadata,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = CURRENT_TIMESTAMP
                ''',
                (
                    template_id,
                    content,
                    json.dumps(layout_config) if layout_config is not None else None,
                    template_format,
                    json.dumps({'updated_via': 'api'}),
                    current_user_id,
                ),
            )
        conn.commit()
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to save report template', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()

    # Backward-compatible disk write for legacy consumers.
    if isinstance(content, str) and content.strip():
        path = _get_custom_report_template_path(template_id)
        with open(path, 'w', encoding='utf-8') as handle:
            handle.write(content)

    return jsonify({'success': True, 'message': 'Report template saved', 'data': _serialize_report_template(template_id)}), 200


@reports_bp.route('/templates/<template_id>', methods=['DELETE'])
@token_required
def reset_report_template(current_user_id, current_email, template_id):
    config = _get_report_template_config(template_id)
    if not config:
        return jsonify({'success': False, 'message': 'Report template not found'}), 404

    if not _can_edit_templates(current_user_id):
        return jsonify({'success': False, 'message': 'You do not have permission to reset report templates'}), 403

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE report_templates
                SET content = NULL,
                    layout_config = %s::jsonb,
                    template_format = %s,
                    updated_by = %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE template_id = %s
                ''',
                (
                    json.dumps(_default_layout_config(template_id)),
                    config.get('default_template_format', 'html'),
                    current_user_id,
                    template_id,
                ),
            )
        conn.commit()
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to reset report template', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()

    path = _get_custom_report_template_path(template_id)
    if path and os.path.exists(path):
        os.remove(path)

    return jsonify({'success': True, 'message': 'Report template reset to default', 'data': _serialize_report_template(template_id)}), 200


def _escape_html(value):
    raw = '' if value is None else str(value)
    return (
        raw.replace('&', '&amp;')
        .replace('<', '&lt;')
        .replace('>', '&gt;')
        .replace('"', '&quot;')
    )


def _resolve_data_source(payload, data_source):
    if not data_source:
        return payload
    alias_map = {
        'rfp_quotes': 'comparison.vendor_quotes',
        'rfp_line_items': 'comparison.line_items',
        'comparison_matrix': 'comparison.comparison_matrix',
        'winning_bids': 'comparison.winning_bids',
        'takeoff_items': 'takeoff.items',
        'project_job_cost_codes': 'takeoff.grouped_by_job_cost_code',
        'onboarding_documents': 'onboarding.documents',
        'job_cost_variance': 'job_cost_variance.rows',
    }
    source_path = alias_map.get(str(data_source).strip(), str(data_source).strip())
    current = payload
    for part in source_path.split('.'):
        if isinstance(current, dict):
            current = current.get(part)
        else:
            return None
    return current


def _render_bid_comparison_rows(rows):
    if not isinstance(rows, list) or not rows:
        return '<div class="muted">No bid comparison rows available.</div>'

    def _money(value):
        try:
            return f"${float(value or 0):,.2f}"
        except Exception:
            return '$0.00'

    body_rows = []
    for row in rows:
        winner = bool(row.get('is_winner'))
        row_style = ' style="background:#e8f5e9;"' if winner else ''
        body_rows.append(
            '<tr{style}><td>{vendor}</td><td style="text-align:right;">{total}</td><td style="text-align:right;">{count}</td><td>{badge}</td></tr>'.format(
                style=row_style,
                vendor=_escape_html(row.get('vendor_name') or 'Vendor'),
                total=_escape_html(_money(row.get('total_price'))),
                count=_escape_html(row.get('line_count') or 0),
                badge='Winner' if winner else '',
            )
        )
    return (
        '<table>'
        '<thead><tr><th>Vendor</th><th>Total</th><th>Quoted Lines</th><th>Status</th></tr></thead>'
        f'<tbody>{"".join(body_rows)}</tbody>'
        '</table>'
    )


def _render_takeoff_summary_rows(rows, context_payload):
    if not isinstance(rows, list) or not rows:
        return '<div class="muted">No takeoff summary rows available.</div>'

    totals = ((context_payload or {}).get('takeoff') or {}).get('totals') or {}
    body_rows = []
    for row in rows:
        body_rows.append(
            '<tr><td>{code}</td><td>{title}</td><td style="text-align:right;">{count}</td><td style="text-align:right;">{qty}</td></tr>'.format(
                code=_escape_html(row.get('job_cost_code') or 'UNASSIGNED'),
                title=_escape_html(row.get('title') or 'Unassigned'),
                count=_escape_html(row.get('item_count') or 0),
                qty=_escape_html(row.get('total_quantity') or 0),
            )
        )

    footer = (
        '<tr style="font-weight:bold;background:#f3f4f6;"><td colspan="2">Grand Total</td>'
        f'<td style="text-align:right;">{_escape_html(totals.get("item_count") or 0)}</td>'
        f'<td style="text-align:right;">{_escape_html(totals.get("total_quantity") or 0)}</td></tr>'
    )
    return (
        '<table>'
        '<thead><tr><th>Cost Code</th><th>Title</th><th>Items</th><th>Total Quantity</th></tr></thead>'
        f'<tbody>{"".join(body_rows)}{footer}</tbody>'
        '</table>'
    )


def render_layout_to_html(layout_config, context_data, template_id=''):
    layout = layout_config or _default_layout_config(template_id)
    settings = layout.get('global_settings') or {}
    title = settings.get('title') or (_get_report_template_config(template_id) or {}).get('name') or 'Report'
    subtitle = settings.get('subtitle') or ''
    color = settings.get('primary_color') or '#B8860B'
    font = settings.get('font_family') or 'Arial, Helvetica, sans-serif'
    orientation = (settings.get('orientation') or 'portrait').lower()
    footer_note = settings.get('footer_note') or ''
    watermark_text = settings.get('watermark_text') or ''

    block_html = []
    for index, block in enumerate(layout.get('blocks') or []):
        try:
            block_type = (block.get('type') or '').strip().lower()
            if block.get('visible') is False:
                continue
            block_title = _escape_html(block.get('title') or '')
            block_desc = _escape_html(block.get('description') or '')
            data = _resolve_data_source(context_data, block.get('data_source'))
            page_break = ' page-break-before: always;' if (block.get('options') or {}).get('page_break_before') else ''

            if block_type in {'section_header', 'divider'}:
                block_html.append(f'<div class="section-header" style="{page_break}">{block_title}</div>')
                continue

            if block_type == 'text':
                block_html.append(f'<div class="card" style="{page_break}"><h3>{block_title}</h3><p>{block_desc or "&nbsp;"}</p></div>')
                continue

            if block_type == 'kpi_cards':
                rows = data if isinstance(data, list) else []
                cards = []
                for row in rows[:6]:
                    if not isinstance(row, dict):
                        continue
                    label = _escape_html(row.get('label') or row.get('vendor_name') or row.get('name') or 'Metric')
                    value = _escape_html(row.get('value') or row.get('total_price') or row.get('count') or '0')
                    cards.append(f'<div class="kpi"><div class="kpi-label">{label}</div><div class="kpi-value">{value}</div></div>')
                block_html.append(f'<div class="card" style="{page_break}"><h3>{block_title}</h3><div class="kpi-grid">{"".join(cards) if cards else "<div class=\"muted\">No KPI data available.</div>"}</div></div>')
                continue

            if block_type == 'chart':
                chart_type = _escape_html((block.get('options') or {}).get('chart_type') or 'bar')
                rows = data if isinstance(data, list) else []
                block_html.append(f'<div class="card" style="{page_break}"><h3>{block_title}</h3><div class="muted">{chart_type.capitalize()} chart placeholder ({len(rows)} data rows).</div></div>')
                continue

            if block_type == 'table':
                rows = data if isinstance(data, list) else []
                source = str(block.get('data_source') or '').strip()
                if source in {'rfp_quotes', 'comparison.summary', 'comparison.vendor_quotes'}:
                    table_markup = _render_bid_comparison_rows(rows)
                elif source in {'project_job_cost_codes', 'takeoff.rows', 'takeoff.grouped_by_job_cost_code'}:
                    table_markup = _render_takeoff_summary_rows(rows, context_data)
                else:
                    if rows and isinstance(rows[0], dict):
                        headers = list(rows[0].keys())[:8]
                        thead = ''.join(f'<th>{_escape_html(col)}</th>' for col in headers)
                        tbody = ''.join(
                            '<tr>' + ''.join(f'<td>{_escape_html(row.get(col, ""))}</td>' for col in headers) + '</tr>'
                            for row in rows[:60]
                            if isinstance(row, dict)
                        )
                        table_markup = f'<table><thead><tr>{thead}</tr></thead><tbody>{tbody}</tbody></table>'
                    else:
                        table_markup = '<div class="muted">No data available for this table block.</div>'
                block_html.append(f'<div class="card" style="{page_break}"><h3>{block_title}</h3>{table_markup}</div>')
                continue

            block_html.append(f'<div class="card" style="{page_break}"><h3>{block_title or "Block"}</h3><div class="muted">Unsupported block type: {block_type}</div></div>')
        except Exception as block_exc:
            print(f'[reports] block render failed at index {index}: {block_exc}')
            block_html.append('<div class="card"><div class="muted">A block failed to render.</div></div>')

    page_size = 'Letter landscape' if orientation == 'landscape' else 'Letter'
    watermark_markup = f'<div class="watermark">{_escape_html(watermark_text)}</div>' if watermark_text else ''
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    @page {{ size: {page_size}; margin: 0.5in; }}
    body {{ font-family: {font}; font-size: 11px; color: #1f2937; line-height: 1.4; }}
    .header {{ border-bottom: 2px solid {color}; padding-bottom: 8px; margin-bottom: 12px; }}
    .muted {{ color: #6b7280; }}
    .section-header {{ font-size: 12px; font-weight: 700; margin: 8px 0; border-left: 4px solid {color}; padding-left: 8px; }}
    .card {{ border: 1px solid #d1d5db; border-radius: 4px; padding: 10px; margin-bottom: 10px; }}
    .kpi-grid {{ display: table; width: 100%; }}
    .kpi {{ display: table-cell; border: 1px solid #e5e7eb; padding: 8px; }}
    .kpi-label {{ font-size: 10px; color: #6b7280; }}
    .kpi-value {{ font-size: 14px; font-weight: 700; margin-top: 4px; }}
    table {{ width: 100%; border-collapse: collapse; }}
    th, td {{ border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; vertical-align: top; }}
    th {{ background: #f3f4f6; text-transform: uppercase; font-size: 10px; }}
    .footer {{ margin-top: 12px; font-size: 10px; color: #6b7280; }}
    .watermark {{ position: fixed; top: 45%; left: 20%; font-size: 72px; color: rgba(107,114,128,0.09); transform: rotate(-24deg); z-index: -1; }}
  </style>
</head>
<body>
  {watermark_markup}
  <div class="header">
    <h1 style="margin:0;">{_escape_html(title)}</h1>
    <div class="muted">{_escape_html(subtitle)}</div>
    <div class="muted">{_escape_html((_get_company_profile() or {}).get('name') or '')}</div>
  </div>
  {''.join(block_html)}
  <div class="footer">{_escape_html(footer_note)}</div>
</body>
</html>'''


def _build_layout_json_html(template_id, layout_config, context_payload):
    return render_layout_to_html(layout_config, context_payload, template_id)


def _normalize_sheet_title(value, fallback='Sheet'):
    raw = str(value or fallback).strip() or fallback
    cleaned = ''.join(ch for ch in raw if ch not in r'[]:*?/\\')
    cleaned = cleaned[:31].strip() or fallback
    return cleaned


def _auto_fit_worksheet_columns(ws):
    try:
        from openpyxl.utils import get_column_letter
    except Exception:
        return

    for idx, column_cells in enumerate(ws.columns, start=1):
        max_len = 0
        for cell in column_cells:
            if cell.value is None:
                continue
            max_len = max(max_len, len(str(cell.value)))
        ws.column_dimensions[get_column_letter(idx)].width = min(max(12, max_len + 2), 48)


def _extract_table_rows_for_excel(rows):
    if not isinstance(rows, list) or not rows:
        return [], []
    if not isinstance(rows[0], dict):
        return ['value'], [[str(item)] for item in rows]

    headers = list(rows[0].keys())[:20]
    data_rows = [[row.get(header) for header in headers] for row in rows]
    return headers, data_rows


def build_bid_comparison_excel(workbook, data):
    try:
        from openpyxl.styles import Alignment, Font, PatternFill
    except Exception:
        return

    rows = []
    if isinstance(data, dict):
        rows = data.get('vendor_quotes') or data.get('summary') or []

    ws = workbook.create_sheet(_normalize_sheet_title('Bid Comparison'))
    ws.append(['Vendor', 'Total Price', 'Line Count', 'Winner'])
    header_fill = PatternFill(fill_type='solid', fgColor='B8860B')
    winner_fill = PatternFill(fill_type='solid', fgColor='C6EFCE')
    for cell in ws[1]:
        cell.font = Font(color='FFFFFF', bold=True)
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal='center')

    for row in rows:
        vendor = row.get('vendor_name') if isinstance(row, dict) else ''
        total = float((row or {}).get('total_price') or 0) if isinstance(row, dict) else 0
        line_count = int((row or {}).get('line_count') or 0) if isinstance(row, dict) else 0
        is_winner = bool((row or {}).get('is_winner')) if isinstance(row, dict) else False
        ws.append([vendor, total, line_count, 'Winner' if is_winner else ''])
        if is_winner:
            for col_idx in range(1, 5):
                ws.cell(row=ws.max_row, column=col_idx).fill = winner_fill

    for row_idx in range(2, ws.max_row + 1):
        ws.cell(row=row_idx, column=2).number_format = '$#,##0.00'
        ws.cell(row=row_idx, column=3).number_format = '#,##0'

    ws.freeze_panes = 'A2'
    _auto_fit_worksheet_columns(ws)


def build_takeoff_summary_excel(workbook, data):
    try:
        from openpyxl.styles import Alignment, Font, PatternFill
    except Exception:
        return

    rows = []
    totals = {}
    if isinstance(data, dict):
        rows = data.get('grouped_by_job_cost_code') or data.get('rows') or []
        totals = data.get('totals') or {}

    ws = workbook.create_sheet(_normalize_sheet_title('Takeoff Summary'))
    ws.append(['Job Cost Code', 'Title', 'Item Count', 'Total Quantity'])
    header_fill = PatternFill(fill_type='solid', fgColor='B8860B')
    subtotal_fill = PatternFill(fill_type='solid', fgColor='FFF2CC')
    for cell in ws[1]:
        cell.font = Font(color='FFFFFF', bold=True)
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal='center')

    for row in rows:
        ws.append([
            row.get('job_cost_code') if isinstance(row, dict) else '',
            row.get('title') if isinstance(row, dict) else '',
            int((row or {}).get('item_count') or 0) if isinstance(row, dict) else 0,
            float((row or {}).get('total_quantity') or 0) if isinstance(row, dict) else 0,
        ])

    ws.append([
        'Grand Total',
        '',
        int(totals.get('item_count') or 0),
        float(totals.get('total_quantity') or 0),
    ])
    for col_idx in range(1, 5):
        ws.cell(row=ws.max_row, column=col_idx).font = Font(bold=True)
        ws.cell(row=ws.max_row, column=col_idx).fill = subtotal_fill

    for row_idx in range(2, ws.max_row + 1):
        ws.cell(row=row_idx, column=3).number_format = '#,##0'
        ws.cell(row=row_idx, column=4).number_format = '#,##0.00'

    ws.freeze_panes = 'A2'
    _auto_fit_worksheet_columns(ws)


def render_layout_to_excel(layout_config, context_data, template_id=''):
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font, PatternFill
    except ImportError as exc:
        raise RuntimeError('Excel export requires openpyxl. Install with: pip install openpyxl') from exc

    layout = layout_config or _default_layout_config(template_id)
    settings = layout.get('global_settings') or {}
    title = settings.get('title') or (_get_report_template_config(template_id) or {}).get('name') or 'Report'
    subtitle = settings.get('subtitle') or ''
    footer_note = settings.get('footer_note') or ''

    wb = Workbook()
    summary_ws = wb.active
    summary_ws.title = _normalize_sheet_title('Summary')

    summary_ws['A1'] = title
    summary_ws['A1'].font = Font(size=16, bold=True, color='1C1C1C')
    summary_ws['A2'] = subtitle
    summary_ws['A3'] = f'Generated: {datetime.now().strftime("%m/%d/%Y %I:%M %p")}'
    summary_ws['A4'] = footer_note

    row_cursor = 6
    header_fill = PatternFill(fill_type='solid', fgColor='B8860B')
    kpi_fill = PatternFill(fill_type='solid', fgColor='F5F5F5')

    for block in layout.get('blocks') or []:
        if block.get('visible') is False:
            continue

        block_type = (block.get('type') or '').strip().lower()
        block_title = block.get('title') or 'Block'
        data = _resolve_data_source(context_data, block.get('data_source'))

        if block_type == 'kpi_cards' and isinstance(data, list):
            summary_ws.cell(row=row_cursor, column=1, value=block_title)
            summary_ws.cell(row=row_cursor, column=1).font = Font(bold=True)
            row_cursor += 1
            summary_ws.cell(row=row_cursor, column=1, value='Metric')
            summary_ws.cell(row=row_cursor, column=2, value='Value')
            summary_ws.cell(row=row_cursor, column=1).fill = header_fill
            summary_ws.cell(row=row_cursor, column=2).fill = header_fill
            summary_ws.cell(row=row_cursor, column=1).font = Font(color='FFFFFF', bold=True)
            summary_ws.cell(row=row_cursor, column=2).font = Font(color='FFFFFF', bold=True)
            row_cursor += 1
            for item in data[:20]:
                if not isinstance(item, dict):
                    continue
                metric = item.get('label') or item.get('vendor_name') or item.get('name') or 'Metric'
                value = item.get('value') or item.get('total_price') or item.get('count') or 0
                summary_ws.cell(row=row_cursor, column=1, value=metric)
                summary_ws.cell(row=row_cursor, column=2, value=value)
                summary_ws.cell(row=row_cursor, column=1).fill = kpi_fill
                summary_ws.cell(row=row_cursor, column=2).fill = kpi_fill
                row_cursor += 1
            row_cursor += 1

        if block_type == 'table':
            source = str(block.get('data_source') or '').strip()
            if source in {'rfp_quotes', 'comparison.summary', 'comparison.vendor_quotes'}:
                build_bid_comparison_excel(wb, (context_data or {}).get('comparison') or {})
                continue
            if source in {'project_job_cost_codes', 'takeoff.rows', 'takeoff.grouped_by_job_cost_code'}:
                build_takeoff_summary_excel(wb, (context_data or {}).get('takeoff') or {})
                continue

            headers, table_rows = _extract_table_rows_for_excel(data if isinstance(data, list) else [])
            if not headers:
                continue
            ws = wb.create_sheet(_normalize_sheet_title(block_title or f'Table {len(wb.worksheets)+1}'))
            ws.append(headers)
            for cell in ws[1]:
                cell.font = Font(color='FFFFFF', bold=True)
                cell.fill = header_fill
                cell.alignment = Alignment(horizontal='center')
            for row_values in table_rows[:2000]:
                ws.append(row_values)
            ws.freeze_panes = 'A2'
            _auto_fit_worksheet_columns(ws)

    _auto_fit_worksheet_columns(summary_ws)
    summary_ws.freeze_panes = 'A6'
    return wb


def _safe_int(value):
    try:
        return int(value)
    except Exception:
        return None


def _pick_recent_rfp_id():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT id FROM rfps ORDER BY created_at DESC LIMIT 1')
            row = cur.fetchone()
            return int(row[0]) if row else None
    except Exception:
        return None
    finally:
        if conn:
            conn.close()


def _pick_recent_project_id():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT id FROM projects ORDER BY created_at DESC LIMIT 1')
            row = cur.fetchone()
            return int(row[0]) if row else None
    except Exception:
        return None
    finally:
        if conn:
            conn.close()


def build_bid_comparison_context(rfp_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, title, description, due_date, status, project_id
                FROM rfps
                WHERE id = %s
                ''',
                (rfp_id,),
            )
            rfp_row = cur.fetchone()
            if not rfp_row:
                raise ValueError('RFP not found')

            cur.execute(
                '''
                SELECT id, description, quantity, specifications, sort_order
                FROM rfp_line_items
                WHERE rfp_id = %s
                ORDER BY sort_order ASC, id ASC
                ''',
                (rfp_id,),
            )
            line_rows = cur.fetchall() or []

            cur.execute(
                '''
                SELECT
                    li.id AS line_item_id,
                    li.description AS line_description,
                    COALESCE(li.quantity, 0) AS line_quantity,
                    rv.vendor_company_id,
                    c.company_name,
                    COALESCE(vqi.unit_price, 0) AS unit_price,
                    COALESCE(vqi.total_price, COALESCE(vqi.unit_price, 0) * COALESCE(li.quantity, 0)) AS total_price,
                    COALESCE(vqi.lead_time, vq.lead_time) AS lead_time,
                    COALESCE(vqi.notes, vq.notes) AS notes
                FROM rfp_line_items li
                JOIN rfp_vendors rv ON rv.rfp_id = li.rfp_id
                JOIN companies c ON c.id = rv.vendor_company_id
                LEFT JOIN vendor_quotes vq ON vq.rfp_vendor_id = rv.id
                LEFT JOIN vendor_quote_items vqi ON vqi.vendor_quote_id = vq.id AND vqi.rfp_line_item_id = li.id
                WHERE li.rfp_id = %s
                ORDER BY li.sort_order ASC, li.id ASC, c.company_name ASC
                ''',
                (rfp_id,),
            )
            quote_rows = cur.fetchall() or []

        rfp = {
            'id': int(rfp_row[0]),
            'title': rfp_row[1],
            'description': rfp_row[2],
            'due_date': _format_date(rfp_row[3]),
            'status': rfp_row[4],
            'project_id': rfp_row[5],
        }

        line_items = [
            {
                'line_item_id': int(row[0]),
                'description': row[1],
                'quantity': float(row[2] or 0),
                'specifications': row[3],
                'sort_order': int(row[4] or 0),
            }
            for row in line_rows
        ]

        vendor_totals = defaultdict(lambda: {'total_price': 0.0, 'line_count': 0, 'vendor_id': None, 'vendor_name': None})
        matrix_by_line = defaultdict(list)
        for row in quote_rows:
            line_item_id = int(row[0])
            vendor_id = int(row[3])
            vendor_name = row[4]
            total_price = float(row[6] or 0)
            matrix_by_line[line_item_id].append(
                {
                    'line_item_id': line_item_id,
                    'line_description': row[1],
                    'line_quantity': float(row[2] or 0),
                    'vendor_id': vendor_id,
                    'vendor_name': vendor_name,
                    'unit_price': float(row[5] or 0),
                    'total_price': total_price,
                    'lead_time': row[7],
                    'notes': row[8],
                }
            )
            agg = vendor_totals[vendor_id]
            agg['vendor_id'] = vendor_id
            agg['vendor_name'] = vendor_name
            agg['total_price'] += total_price
            agg['line_count'] += 1

        vendor_quotes = sorted(vendor_totals.values(), key=lambda item: item['total_price'] if item['total_price'] > 0 else float('inf'))
        global_winner_vendor_id = vendor_quotes[0]['vendor_id'] if vendor_quotes else None
        for vendor in vendor_quotes:
            vendor['is_winner'] = vendor.get('vendor_id') == global_winner_vendor_id

        comparison_matrix = []
        winning_bids = []
        for line in line_items:
            line_quotes = matrix_by_line.get(line['line_item_id'], [])
            line_quotes_sorted = sorted(line_quotes, key=lambda item: item['total_price'] if item['total_price'] > 0 else float('inf'))
            winning = line_quotes_sorted[0] if line_quotes_sorted else None
            comparison_matrix.append({**line, 'quotes': line_quotes, 'winner_vendor_id': winning['vendor_id'] if winning else None})
            if winning:
                winning_bids.append(
                    {
                        'line_item_id': line['line_item_id'],
                        'line_description': line['description'],
                        'winner_vendor_id': winning['vendor_id'],
                        'winner_vendor_name': winning['vendor_name'],
                        'winner_total_price': winning['total_price'],
                    }
                )

        return {
            'rfp': rfp,
            'vendor_quotes': vendor_quotes,
            'line_items': line_items,
            'comparison_matrix': comparison_matrix,
            'winning_bids': winning_bids,
            'comparison': {
                'rfp': rfp,
                'summary': vendor_quotes,
                'line_items': line_items,
                'comparison_matrix': comparison_matrix,
                'winning_bids': winning_bids,
                'vendor_quotes': vendor_quotes,
            },
            'rfp_quotes': vendor_quotes,
        }
    finally:
        if conn:
            conn.close()


def build_takeoff_summary_context(project_id, drawing_id=None):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            where_clause = 'ti.drawing_id = %s' if drawing_id else 'ti.project_id = %s'
            where_value = drawing_id if drawing_id else project_id

            cur.execute(
                f'''
                SELECT
                    ti.id,
                    ti.drawing_id,
                    COALESCE(d.sheet_number, 'N/A') AS sheet_number,
                    COALESCE(d.title, 'Untitled Drawing') AS drawing_title,
                    COALESCE(jcc.code, 'UNASSIGNED') AS job_cost_code,
                    COALESCE(jcc.title, 'Unassigned') AS title,
                    COALESCE(ti.type, 'count') AS takeoff_type,
                    COALESCE(ti.unit, 'EA') AS unit,
                    COALESCE(ti.quantity, 0) AS quantity,
                    COALESCE(ti.page_number, 1) AS page_number
                FROM takeoff_items ti
                LEFT JOIN drawings d ON d.id = ti.drawing_id
                LEFT JOIN project_job_cost_codes pjcc ON pjcc.id = ti.job_cost_code_id
                LEFT JOIN job_cost_codes jcc ON jcc.id = pjcc.job_cost_code_id
                WHERE {where_clause}
                ORDER BY COALESCE(jcc.code, 'UNASSIGNED') ASC, COALESCE(d.sheet_number, '') ASC, ti.id ASC
                ''',
                (where_value,),
            )
            item_rows = cur.fetchall() or []

            calibration_map = {}
            if drawing_id:
                cur.execute(
                    '''
                    SELECT drawing_id, scale_numerator, scale_denominator, unit
                    FROM drawing_calibrations
                    WHERE drawing_id = %s
                    ORDER BY updated_at DESC
                    LIMIT 1
                    ''',
                    (drawing_id,),
                )
                row = cur.fetchone()
                if row:
                    calibration_map[int(row[0])] = {
                        'scale_numerator': float(row[1] or 0),
                        'scale_denominator': float(row[2] or 0),
                        'unit': row[3],
                    }

        items = [
            {
                'takeoff_item_id': int(row[0]),
                'drawing_id': row[1],
                'sheet_number': row[2],
                'drawing_title': row[3],
                'job_cost_code': row[4],
                'job_cost_code_title': row[5],
                'type': row[6],
                'unit': row[7],
                'quantity': float(row[8] or 0),
                'page_number': row[9],
            }
            for row in item_rows
        ]

        grouped_map = defaultdict(lambda: {'item_count': 0, 'total_quantity': 0.0, 'title': ''})
        for item in items:
            code = item['job_cost_code']
            grouped_map[code]['title'] = item['job_cost_code_title']
            grouped_map[code]['item_count'] += 1
            grouped_map[code]['total_quantity'] += item['quantity']

        grouped_rows = [
            {
                'job_cost_code': code,
                'title': data['title'],
                'item_count': data['item_count'],
                'total_quantity': round(data['total_quantity'], 2),
            }
            for code, data in sorted(grouped_map.items(), key=lambda pair: pair[0])
        ]

        totals = {
            'cost_code_count': len(grouped_rows),
            'item_count': len(items),
            'total_quantity': round(sum(row['quantity'] for row in items), 2),
        }

        return {
            'takeoff': {
                'project_id': project_id,
                'drawing_id': drawing_id,
                'items': items,
                'grouped_by_job_cost_code': grouped_rows,
                'totals': totals,
                'scale_info': calibration_map,
                'summary': [
                    {'label': 'Cost Codes', 'value': totals['cost_code_count']},
                    {'label': 'Takeoff Items', 'value': totals['item_count']},
                    {'label': 'Total Quantity', 'value': totals['total_quantity']},
                ],
                'rows': grouped_rows,
            },
            'takeoff_items': items,
            'project_job_cost_codes': grouped_rows,
        }
    finally:
        if conn:
            conn.close()


def _build_project_status_context(project_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT id, project_name, project_number, status, stage FROM projects WHERE id = %s', (project_id,))
            project_row = cur.fetchone()
            if not project_row:
                raise ValueError('Project not found')

            cur.execute('SELECT COUNT(*) FROM rfps WHERE project_id = %s', (project_id,))
            rfp_count = int((cur.fetchone() or [0])[0] or 0)
            cur.execute('SELECT COUNT(*) FROM estimates WHERE project_id = %s', (project_id,))
            estimate_count = int((cur.fetchone() or [0])[0] or 0)

        project = {
            'id': int(project_row[0]),
            'project_name': project_row[1],
            'project_number': project_row[2],
            'status': project_row[3],
            'stage': project_row[4],
        }
        kpis = [
            {'label': 'RFPs', 'value': rfp_count},
            {'label': 'Estimates', 'value': estimate_count},
        ]
        return {'project': project, 'project_status': {'project': project, 'kpis': kpis}}
    finally:
        if conn:
            conn.close()


def _build_onboarding_summary_context(parameters):
    start_date = (parameters.get('start_date') or '').strip()
    end_date = (parameters.get('end_date') or '').strip()
    status = (parameters.get('status') or '').strip()

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT eo.id, eo.status, eo.created_at,
                       COUNT(od.id) AS documents_count,
                       COUNT(od.id) FILTER (WHERE od.status IN ('completed', 'verified')) AS completed_documents
                FROM employee_onboardings eo
                LEFT JOIN onboarding_documents od ON od.onboarding_id = eo.id
                WHERE (%s = '' OR eo.status = %s)
                  AND (%s = '' OR eo.created_at::date >= %s::date)
                  AND (%s = '' OR eo.created_at::date <= %s::date)
                GROUP BY eo.id, eo.status, eo.created_at
                ORDER BY eo.created_at DESC
                ''',
                (status, status, start_date, start_date, end_date, end_date),
            )
            rows = cur.fetchall() or []

        documents = [
            {
                'onboarding_id': int(row[0]),
                'status': row[1],
                'created_at': _format_date(row[2]),
                'documents_count': int(row[3] or 0),
                'completed_documents': int(row[4] or 0),
            }
            for row in rows
        ]
        completion_rate = 0 if not documents else round((sum(1 for row in documents if row['status'] == 'completed') / len(documents)) * 100, 1)
        return {
            'onboarding': {
                'filters': {'start_date': start_date, 'end_date': end_date, 'status': status},
                'summary': [
                    {'label': 'Total Records', 'value': len(documents)},
                    {'label': 'Completion Rate %', 'value': completion_rate},
                ],
                'documents': documents,
            },
            'onboarding_documents': documents,
        }
    finally:
        if conn:
            conn.close()


def _build_job_cost_variance_context(project_id):
    return {'job_cost_variance': {'project_id': project_id, 'rows': []}}


def _build_estimate_quote_context(estimate_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id,
                       project_id,
                       estimate_number,
                       revision_number,
                       title,
                       estimate_date,
                       due_date,
                       estimator,
                       tax_rate_percent,
                       total_with_markup,
                       scope_of_work,
                       exclusions,
                       assumptions,
                       notes
                FROM estimates
                WHERE id = %s
                ''',
                (estimate_id,),
            )
            row = cur.fetchone()
            if not row:
                raise ValueError('Estimate not found')

            estimate = {
                'id': row[0],
                'project_id': row[1],
                'estimate_number': row[2] or f'EST-{row[0]}',
                'revision_number': row[3] or 1,
                'title': row[4] or 'Estimate Quote',
                'estimate_date': row[5],
                'due_date': row[6],
                'estimator': row[7],
                'tax_rate_percent': _to_float(row[8]),
                'tax_amount': 0,
                'total_with_markup': _to_float(row[9]),
                'scope_of_work': row[10] or '',
                'exclusions': row[11] or '',
                'assumptions': row[12] or '',
                'notes': row[13] or '',
            }

            cur.execute(
                '''
                SELECT item_number,
                       description,
                       quantity,
                       uom,
                       unit_sell,
                       extended_sell,
                       resource_type,
                       notes
                FROM estimate_items
                WHERE estimate_id = %s
                ORDER BY order_index ASC, id ASC
                ''',
                (estimate_id,),
            )
            item_rows = cur.fetchall() or []

        items = [
            {
                'item_number': r[0],
                'description': r[1],
                'quantity': r[2],
                'uom': r[3],
                'unit_sell': r[4],
                'extended_sell': r[5],
                'resource_type': r[6],
                'notes': r[7],
            }
            for r in item_rows
        ]
        estimate = _prepare_estimate_quote(estimate, items)
        return {'estimate': estimate, 'estimate_items': estimate.get('items') or []}
    finally:
        if conn:
            conn.close()


def _build_purchase_order_context(po_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT 
                    po.id,
                    po.po_number,
                    po.vendor_name,
                    po.description,
                    po.original_amount,
                    po.tax_amount,
                    po.shipping_address,
                    po.payment_terms,
                    po.status,
                    po.issue_date,
                    po.delivery_date,
                    po.notes,
                    po.line_items,
                    po.created_at
                FROM purchase_orders po
                WHERE po.id = %s
                ''',
                (po_id,),
            )
            row = cur.fetchone()
            if not row:
                raise ValueError('Purchase order not found')

        po = {
            'id': row[0],
            'po_number': row[1],
            'vendor_name': row[2],
            'vendor_company': row[2],
            'description': row[3],
            'original_amount': _to_float(row[4]),
            'tax_amount': _to_float(row[5]),
            'shipping_address': row[6],
            'payment_terms': row[7],
            'status': row[8],
            'issue_date': row[9],
            'delivery_date': row[10],
            'notes': row[11],
            'line_items': row[12] or [],
            'created_at': row[13],
            'approved_at': None,
            'printed_at': datetime.now().strftime('%m/%d/%Y %I:%M %p'),
        }
        po = _prepare_purchase_order(po)
        return {'po': po, 'po_line_items': po.get('line_items') or []}
    finally:
        if conn:
            conn.close()


def _build_context_for_report(report_type, reference_id, parameters):
    effective_reference_id = reference_id
    context_payload = {}

    if report_type == 'bid_comparison':
        rfp_id = _safe_int(parameters.get('rfp_id')) or _safe_int(reference_id) or _pick_recent_rfp_id()
        if not rfp_id:
            raise ValueError('rfp_id is required for bid_comparison')
        context_payload = build_bid_comparison_context(rfp_id)
        effective_reference_id = rfp_id
    elif report_type == 'takeoff_summary':
        project_id = _safe_int(parameters.get('project_id')) or _safe_int(reference_id)
        drawing_id = _safe_int(parameters.get('drawing_id'))
        if not project_id and not drawing_id:
            project_id = _pick_recent_project_id()
        if not project_id and not drawing_id:
            raise ValueError('project_id or drawing_id is required for takeoff_summary')
        context_payload = build_takeoff_summary_context(project_id=project_id, drawing_id=drawing_id)
        effective_reference_id = drawing_id or project_id
    elif report_type == 'project_status':
        project_id = _safe_int(parameters.get('project_id')) or _safe_int(reference_id) or _pick_recent_project_id()
        if not project_id:
            raise ValueError('project_id is required for project_status')
        context_payload = _build_project_status_context(project_id)
        effective_reference_id = project_id
    elif report_type == 'onboarding_summary':
        context_payload = _build_onboarding_summary_context(parameters)
        effective_reference_id = _safe_int(parameters.get('onboarding_id')) or _safe_int(reference_id) or 0
    elif report_type == 'job_cost_variance':
        project_id = _safe_int(parameters.get('project_id')) or _safe_int(reference_id) or _pick_recent_project_id()
        if not project_id:
            raise ValueError('project_id is required for job_cost_variance')
        context_payload = _build_job_cost_variance_context(project_id)
        effective_reference_id = project_id
    elif report_type == 'estimate_quote_pdf':
        estimate_id = _safe_int(parameters.get('estimate_id')) or _safe_int(reference_id)
        if not estimate_id:
            raise ValueError('estimate_id is required for estimate_quote_pdf')
        context_payload = _build_estimate_quote_context(estimate_id)
        effective_reference_id = estimate_id
    elif report_type == 'purchase_order_pdf':
        po_id = _safe_int(parameters.get('po_id')) or _safe_int(reference_id)
        if not po_id:
            raise ValueError('po_id is required for purchase_order_pdf')
        context_payload = _build_purchase_order_context(po_id)
        effective_reference_id = po_id
    else:
        context_payload = {'payload': {}, 'parameters': parameters}

    return context_payload, effective_reference_id


def _get_share_record(token):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT
                    rs.id,
                    rs.report_type,
                    rs.reference_id,
                    rs.template_id,
                    rs.generated_by,
                    rs.token,
                    rs.parameters,
                    rs.expires_at,
                    COALESCE(rs.is_password_protected, FALSE),
                    rs.password_hash,
                    COALESCE(rs.view_count, 0),
                    rs.last_viewed_at,
                    rs.created_at,
                    COALESCE(u.full_name, u.email, 'USIS CRM User') AS shared_by_name,
                    COALESCE(u.email, '') AS shared_by_email
                FROM report_shares rs
                LEFT JOIN users u ON u.id = rs.generated_by
                WHERE rs.token = %s
                LIMIT 1
                ''',
                (token,),
            )
            row = cur.fetchone()
            if not row:
                return None

            return {
                'id': row[0],
                'report_type': row[1],
                'reference_id': row[2],
                'template_id': row[3],
                'generated_by': row[4],
                'token': row[5],
                'parameters': row[6] if isinstance(row[6], dict) else {},
                'expires_at': row[7],
                'is_password_protected': bool(row[8]),
                'password_hash': row[9],
                'view_count': int(row[10] or 0),
                'last_viewed_at': row[11],
                'created_at': row[12],
                'shared_by_name': row[13] or 'USIS CRM User',
                'shared_by_email': row[14] or '',
            }
    finally:
        if conn:
            conn.close()


def _validate_share_access(share_record, password=''):
    if not share_record:
        return False, ('Share link not found', 404)
    if _is_share_expired(share_record.get('expires_at')):
        return False, ('This share link has expired', 410)

    is_protected = bool(share_record.get('is_password_protected'))
    if is_protected:
        stored_hash = share_record.get('password_hash') or ''
        if not password:
            return False, ('Password required', 401)
        if not stored_hash or not check_password_hash(stored_hash, password):
            return False, ('Incorrect password', 401)

    return True, ('', 200)


def _increment_share_view(share_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE report_shares
                SET view_count = COALESCE(view_count, 0) + 1,
                    last_viewed_at = NOW()
                WHERE id = %s
                ''',
                (share_id,),
            )
        conn.commit()
    except Exception as exc:
        if conn:
            conn.rollback()
        print(f'[reports] failed to increment share view: {exc}')
    finally:
        if conn:
            conn.close()


def _materialize_share_report(share_record):
    report_type = str(share_record.get('report_type') or '').strip()
    reference_id = _safe_int(share_record.get('reference_id')) or 0
    parameters = share_record.get('parameters') if isinstance(share_record.get('parameters'), dict) else {}
    template_id = (share_record.get('template_id') or report_type or '').strip()
    if template_id and not _get_report_template_config(template_id):
        template_id = report_type

    context_payload, effective_reference_id = _build_context_for_report(report_type, reference_id, parameters)
    if report_type not in {'bid_comparison', 'takeoff_summary', 'project_status', 'onboarding_summary', 'job_cost_variance', 'estimate_quote_pdf', 'purchase_order_pdf'}:
        context_payload = {'payload': {}, 'parameters': parameters}

    layout_config = _read_report_layout_config(template_id)
    return {
        'report_type': report_type,
        'reference_id': effective_reference_id,
        'template_id': template_id,
        'parameters': parameters,
        'context': context_payload,
        'layout_config': layout_config,
    }


def _render_dynamic_report_html(report_type, template_id, context_payload, layout_config=None, override_content=None):
    template_format = _read_report_template_format(template_id)
    if template_format == 'layout_json':
        return render_layout_to_html(layout_config or _read_report_layout_config(template_id), context_payload, template_id)

    if isinstance(override_content, str) and override_content.strip():
        return render_template_string(override_content, **context_payload, company=_get_company_profile())

    template_content = _read_custom_report_template_content(template_id) or _read_default_report_template_content(template_id)
    if template_content:
        return render_template_string(template_content, **context_payload, company=_get_company_profile())

    return render_layout_to_html(layout_config or _read_report_layout_config(template_id), context_payload, template_id)


def _log_report_generation_event(report_type, reference_id, generated_by, output_format='pdf', metadata=None):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO report_generation_logs (report_type, reference_id, generated_by, output_format, metadata)
                VALUES (%s, %s, %s, %s, %s::jsonb)
                ''',
                (report_type, reference_id, generated_by, output_format, json.dumps(metadata or {})),
            )
        conn.commit()
    except Exception as exc:
        if conn:
            conn.rollback()
        print(f'[reports] generation log insert failed: {exc}')
    finally:
        if conn:
            conn.close()

    log_activity_event(
        'bid_package_created' if report_type == 'bid_package' else 'report_generated',
        user_id=generated_by,
        entity_type='report',
        entity_id=reference_id,
        description=f"{'Bid package' if report_type == 'bid_package' else 'Report'} generated ({output_format.upper()})",
        metadata={'report_type': report_type, 'output_format': output_format, **(metadata or {})},
        project_id=(metadata or {}).get('project_id') or (reference_id if report_type == 'bid_package' else None),
        triggered_by='reports',
    )


def _get_project_for_bid_package(project_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, project_name, project_number, status, stage
                FROM projects
                WHERE id = %s
                ''',
                (project_id,),
            )
            row = cur.fetchone()
            if not row:
                raise ValueError('Project not found')
            return {
                'id': int(row[0]),
                'project_name': row[1] or f'Project #{project_id}',
                'project_number': row[2] or '',
                'status': row[3] or '',
                'stage': row[4] or '',
            }
    finally:
        if conn:
            conn.close()


def _get_project_rfps(project_id, selected_rfp_ids=None):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            params = [project_id]
            query = '''
                SELECT id, title, description, due_date, status, created_at
                FROM rfps
                WHERE project_id = %s
            '''
            if selected_rfp_ids:
                valid_ids = [int(rfp_id) for rfp_id in selected_rfp_ids if _safe_int(rfp_id)]
                if valid_ids:
                    query += ' AND id = ANY(%s)'
                    params.append(valid_ids)
            query += ' ORDER BY COALESCE(created_at, NOW()) DESC'
            cur.execute(query, tuple(params))
            rows = cur.fetchall() or []

        return [
            {
                'id': int(row[0]),
                'title': row[1] or f'RFP #{row[0]}',
                'description': row[2] or '',
                'due_date': _format_date(row[3]),
                'status': row[4] or '',
                'created_at': _format_date(row[5]),
            }
            for row in rows
        ]
    finally:
        if conn:
            conn.close()


def _try_drawing_thumbnail_data_uri(file_path_raw):
    if not file_path_raw:
        return None
    try:
        from pathlib import Path
        import base64

        source_path = Path(str(file_path_raw))
        if not source_path.exists():
            return None

        try:
            import fitz  # PyMuPDF
        except Exception:
            return None

        with fitz.open(source_path) as doc:
            if not doc.page_count:
                return None
            page = doc.load_page(0)
            pix = page.get_pixmap(matrix=fitz.Matrix(0.32, 0.32), alpha=False)
            png_bytes = pix.tobytes('png')
        return 'data:image/png;base64,' + base64.b64encode(png_bytes).decode('ascii')
    except Exception:
        return None


def _get_project_drawings_for_bid_package(project_id, limit=8):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, sheet_number, title, revision, discipline, uploaded_at, file_path
                FROM drawings
                WHERE project_id = %s
                ORDER BY uploaded_at DESC NULLS LAST, id DESC
                LIMIT %s
                ''',
                (project_id, int(limit)),
            )
            rows = cur.fetchall() or []

        drawings = []
        for row in rows:
            drawing_id = int(row[0])
            drawings.append(
                {
                    'id': drawing_id,
                    'sheet_number': row[1] or f'Sheet-{drawing_id}',
                    'title': row[2] or 'Drawing',
                    'revision': row[3] or '0',
                    'discipline': row[4] or 'General',
                    'uploaded_at': _format_date(row[5]),
                    'thumbnail_url': f'/api/drawings/{drawing_id}/thumbnail',
                    'viewer_url': f'/api/drawings/{drawing_id}/viewer',
                    'thumbnail_data_uri': _try_drawing_thumbnail_data_uri(row[6]),
                }
            )
        return drawings
    finally:
        if conn:
            conn.close()


def render_bid_package(payload):
    package = payload or {}
    project = package.get('project') or {}
    company = _get_company_profile() or {}
    prepared_by = package.get('prepared_by') or 'USIS CRM'
    notes = str(package.get('notes') or '').strip()
    generated_at = datetime.now().strftime('%m/%d/%Y %I:%M %p')

    rfps = package.get('rfps') or []
    bid_sections = package.get('bid_sections') or []
    takeoff = package.get('takeoff') or {}
    drawings = package.get('drawings') or []

    toc_lines = [
        '<li>Cover Page</li>',
        '<li>RFP Summary</li>',
        '<li>Bid Comparison</li>',
    ]
    if package.get('include_takeoffs'):
        toc_lines.append('<li>Takeoff Summary</li>')
    if package.get('include_drawings'):
        toc_lines.append('<li>Key Drawings</li>')
    if notes:
        toc_lines.append('<li>Notes</li>')

    rfp_rows = ''.join(
        f"<tr><td>{_escape_html(r.get('title') or '')}</td><td>{_escape_html(r.get('status') or '')}</td><td>{_escape_html(r.get('due_date') or '—')}</td><td>{_escape_html(r.get('description') or '—')}</td></tr>"
        for r in rfps
    ) or '<tr><td colspan="4" class="muted">No RFPs were found for this package.</td></tr>'

    bid_sections_markup = ''
    for section in bid_sections:
        rfp = section.get('rfp') or {}
        bid_rows = (section.get('comparison') or {}).get('summary') or []
        bid_table = _render_bid_comparison_rows(bid_rows)
        bid_sections_markup += (
            f'<div class="subsection">'
            f'<h3>{_escape_html(rfp.get("title") or "Bid Comparison")}</h3>'
            f'<div class="muted">Due: {_escape_html(rfp.get("due_date") or "—")} • Status: {_escape_html(rfp.get("status") or "—")}</div>'
            f'{bid_table}'
            f'</div>'
        )

    takeoff_markup = ''
    if package.get('include_takeoffs'):
        grouped_rows = (takeoff.get('takeoff') or {}).get('grouped_by_job_cost_code') or []
        takeoff_table = _render_takeoff_summary_rows(grouped_rows, takeoff)
        totals = (takeoff.get('takeoff') or {}).get('totals') or {}
        takeoff_markup = (
            '<div class="page-break"></div>'
            '<h2>Takeoff Summary</h2>'
            f'<div class="muted">Cost Codes: {_escape_html(totals.get("cost_code_count"))} • Items: {_escape_html(totals.get("item_count"))} • Qty: {_escape_html(totals.get("total_quantity"))}</div>'
            f'{takeoff_table}'
        )

    drawing_markup = ''
    if package.get('include_drawings'):
        cards = []
        for drawing in drawings:
            image_markup = (
                f'<img src="{drawing.get("thumbnail_data_uri")}" style="width:100%;height:auto;border-radius:4px;border:1px solid #d1d5db;" />'
                if drawing.get('thumbnail_data_uri')
                else '<div class="thumb-fallback">Thumbnail unavailable</div>'
            )
            cards.append(
                '<div class="drawing-card">'
                f'{image_markup}'
                f'<div class="drawing-meta"><strong>{_escape_html(drawing.get("sheet_number") or "")}</strong><br/>{_escape_html(drawing.get("title") or "")}<br/><span class="muted">{_escape_html(drawing.get("discipline") or "")}</span></div>'
                '</div>'
            )
        drawing_markup = (
            '<div class="page-break"></div>'
            '<h2>Key Drawings</h2>'
            f'<div class="drawing-grid">{"".join(cards) if cards else "<div class=\"muted\">No drawings available for this project.</div>"}</div>'
        )

    notes_markup = ''
    if notes:
        notes_markup = (
            '<div class="page-break"></div>'
            '<h2>Notes</h2>'
            f'<div class="card">{_escape_html(notes)}</div>'
        )

    return f'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    @page {{ size: Letter; margin: 0.5in; }}
    body {{ font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #1f2937; line-height: 1.4; }}
    h1, h2, h3 {{ margin: 0 0 8px 0; color: #1C1C1C; }}
    .brand {{ color: #B8860B; font-weight: 700; }}
    .muted {{ color: #6b7280; }}
    .cover {{ height: 95vh; display: table; width: 100%; }}
    .cover-inner {{ display: table-cell; vertical-align: middle; text-align: center; border: 2px solid #B8860B; border-radius: 8px; padding: 28px; }}
    .page-break {{ page-break-before: always; }}
    .card {{ border: 1px solid #d1d5db; border-radius: 6px; padding: 10px; margin-bottom: 10px; }}
    table {{ width: 100%; border-collapse: collapse; margin-top: 8px; }}
    th, td {{ border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; vertical-align: top; }}
    th {{ background: #f3f4f6; text-transform: uppercase; font-size: 10px; }}
    .subsection {{ margin-bottom: 12px; }}
    .drawing-grid {{ display: table; width: 100%; border-spacing: 8px; }}
    .drawing-card {{ display: inline-block; width: 47%; vertical-align: top; border: 1px solid #d1d5db; border-radius: 6px; padding: 8px; margin: 0 1% 10px 1%; }}
    .drawing-meta {{ margin-top: 6px; font-size: 10px; }}
    .thumb-fallback {{ border: 1px dashed #9ca3af; border-radius: 4px; color: #6b7280; font-size: 10px; text-align: center; padding: 20px 8px; }}
  </style>
</head>
<body>
  <div class="cover">
    <div class="cover-inner">
      <div class="brand">{_escape_html(company.get('name') or 'USIS CRM')}</div>
      <h1 style="font-size: 28px; margin-top: 8px;">Full Bid Package</h1>
      <div style="font-size: 18px; margin: 10px 0 4px 0;">{_escape_html(project.get('project_name') or '')}</div>
      <div class="muted">Project #{_escape_html(project.get('project_number') or '—')}</div>
      <div class="muted" style="margin-top: 12px;">Prepared by {_escape_html(prepared_by)} on {_escape_html(generated_at)}</div>
    </div>
  </div>

  <div class="page-break"></div>
  <h2>Table of Contents</h2>
  <ul>
    {''.join(toc_lines)}
  </ul>

  <div class="page-break"></div>
  <h2>RFP Summary</h2>
  <table>
    <thead>
      <tr><th>RFP</th><th>Status</th><th>Due Date</th><th>Description</th></tr>
    </thead>
    <tbody>
      {rfp_rows}
    </tbody>
  </table>

  <div class="page-break"></div>
  <h2>Bid Comparison</h2>
  {bid_sections_markup or '<div class="muted">No bid comparison data found.</div>'}

  {takeoff_markup}
  {drawing_markup}
  {notes_markup}
</body>
</html>'''


@reports_bp.route('/generate/<report_type>/<int:reference_id>', methods=['POST'])
@token_required
def generate_dynamic_report(current_user_id, current_email, report_type, reference_id):
    config = _get_report_template_config(report_type)
    if not config:
        return jsonify({'success': False, 'message': 'Unsupported report type'}), 404

    payload = request.get_json(silent=True) or {}
    parameters = payload.get('parameters') if isinstance(payload.get('parameters'), dict) else {}
    override_layout = payload.get('layout_config') if isinstance(payload.get('layout_config'), dict) else None
    override_content = payload.get('content') if isinstance(payload.get('content'), str) else None
    override_template_format = (payload.get('template_format') or '').strip().lower()
    template_id_raw = payload.get('template_id')
    template_id = str(template_id_raw).strip() if template_id_raw is not None else report_type
    if template_id and not _get_report_template_config(template_id):
        template_id = report_type

    try:
        context_payload, effective_reference_id = _build_context_for_report(report_type, reference_id, parameters)
        if report_type not in {'bid_comparison', 'takeoff_summary', 'project_status', 'onboarding_summary', 'job_cost_variance', 'estimate_quote_pdf', 'purchase_order_pdf'}:
            context_payload = {'payload': payload.get('data') or {}, 'parameters': parameters}

        if bool(payload.get('preview_only')):
            layout_for_preview = override_layout or _read_report_layout_config(template_id)
            return jsonify(
                {
                    'success': True,
                    'data': {
                        'report_type': report_type,
                        'reference_id': effective_reference_id,
                        'template_id': template_id,
                        'context': context_payload,
                        'layout_config': layout_for_preview,
                        'preview_html': _build_layout_json_html(template_id, layout_for_preview, context_payload),
                    },
                }
            ), 200

        template_format = override_template_format or _read_report_template_format(template_id)
        html = _render_dynamic_report_html(
            report_type,
            template_id,
            context_payload,
            override_layout if template_format == 'layout_json' else None,
            override_content,
        )

        pdf_bytes = _generate_pdf_with_xhtml2pdf(html, f'{report_type}-{effective_reference_id}')
        if not pdf_bytes:
            return jsonify({'success': False, 'message': 'Unable to generate report PDF with current renderer'}), 500

        _log_report_generation_event(
            report_type,
            effective_reference_id,
            current_user_id,
            'pdf',
            {'template_id': template_id, 'project_id': parameters.get('project_id') if isinstance(parameters, dict) else None},
        )

        return send_file(
            io.BytesIO(pdf_bytes),
            mimetype='application/pdf',
            as_attachment=True,
            download_name=f'{report_type}-{effective_reference_id}.pdf',
        )
    except Exception as exc:
        if isinstance(exc, ValueError):
            return jsonify({'success': False, 'message': str(exc)}), 400
        return jsonify({'success': False, 'message': 'Error generating report', 'error': str(exc)}), 500


@reports_bp.route('/bid-package/<int:project_id>', methods=['POST'])
@token_required
def generate_full_bid_package(current_user_id, current_email, project_id):
    if not _can_generate_reports(current_user_id):
        return jsonify({'success': False, 'message': 'You do not have permission to generate bid packages'}), 403

    payload = request.get_json(silent=True) or {}
    include_takeoffs = bool(payload.get('include_takeoffs', True))
    include_drawings = bool(payload.get('include_drawings', True))
    notes = (payload.get('notes') or '').strip()
    rfp_ids_raw = payload.get('rfp_ids') if isinstance(payload.get('rfp_ids'), list) else []
    requested_rfp_id = _safe_int(payload.get('rfp_id'))
    selected_rfp_ids = [int(rfp_id) for rfp_id in rfp_ids_raw if _safe_int(rfp_id)]
    if requested_rfp_id and requested_rfp_id not in selected_rfp_ids:
        selected_rfp_ids.append(requested_rfp_id)

    try:
        project = _get_project_for_bid_package(project_id)
        rfps = _get_project_rfps(project_id, selected_rfp_ids if selected_rfp_ids else None)
        if not rfps:
            return jsonify({'success': False, 'message': 'No RFPs found for this project'}), 400

        bid_sections = []
        for rfp in rfps:
            try:
                comparison_context = build_bid_comparison_context(int(rfp['id']))
                bid_sections.append(
                    {
                        'rfp': comparison_context.get('rfp') or rfp,
                        'comparison': comparison_context.get('comparison') or {},
                        'raw': comparison_context,
                    }
                )
            except Exception as section_exc:
                print(f'[reports] bid package comparison context failed for rfp {rfp.get("id")}: {section_exc}')

        if not bid_sections:
            return jsonify({'success': False, 'message': 'No bid comparison data available for selected RFPs'}), 400

        takeoff_context = build_takeoff_summary_context(project_id=project_id, drawing_id=None) if include_takeoffs else {}
        drawings = _get_project_drawings_for_bid_package(project_id) if include_drawings else []

        report_payload = {
            'project': project,
            'rfps': rfps,
            'bid_sections': bid_sections,
            'takeoff': takeoff_context,
            'drawings': drawings,
            'include_takeoffs': include_takeoffs,
            'include_drawings': include_drawings,
            'notes': notes,
            'prepared_by': current_email,
        }
        html = render_bid_package(report_payload)
        pdf_bytes = _generate_pdf_with_xhtml2pdf(html, f'bid-package-{project_id}')
        if not pdf_bytes:
            return jsonify({'success': False, 'message': 'Unable to generate full bid package PDF'}), 500

        _log_report_generation_event(
            'bid_package',
            project_id,
            current_user_id,
            'pdf',
            {
                'rfp_ids': [section.get('rfp', {}).get('id') for section in bid_sections],
                'include_takeoffs': include_takeoffs,
                'include_drawings': include_drawings,
                'drawing_count': len(drawings),
            },
        )

        file_tag = datetime.now().strftime('%Y-%m-%d')
        project_slug = (project.get('project_name') or f'Project_{project_id}').replace(' ', '_')
        filename = f'Bid_Package_{project_slug}_{file_tag}.pdf'
        return send_file(
            io.BytesIO(pdf_bytes),
            mimetype='application/pdf',
            as_attachment=True,
            download_name=filename,
        )
    except Exception as exc:
        if isinstance(exc, ValueError):
            return jsonify({'success': False, 'message': str(exc)}), 400
        return jsonify({'success': False, 'message': 'Error generating full bid package', 'error': str(exc)}), 500


@reports_bp.route('/generate/<report_type>/<int:reference_id>/excel', methods=['POST'])
@token_required
def generate_dynamic_report_excel(current_user_id, current_email, report_type, reference_id):
    config = _get_report_template_config(report_type)
    if not config:
        return jsonify({'success': False, 'message': 'Unsupported report type'}), 404

    payload = request.get_json(silent=True) or {}
    parameters = payload.get('parameters') if isinstance(payload.get('parameters'), dict) else {}
    override_layout = payload.get('layout_config') if isinstance(payload.get('layout_config'), dict) else None
    template_id_raw = payload.get('template_id')
    template_id = str(template_id_raw).strip() if template_id_raw is not None else report_type
    if template_id and not _get_report_template_config(template_id):
        template_id = report_type

    try:
        context_payload, effective_reference_id = _build_context_for_report(report_type, reference_id, parameters)
        if report_type not in {'bid_comparison', 'takeoff_summary', 'project_status', 'onboarding_summary', 'job_cost_variance', 'estimate_quote_pdf', 'purchase_order_pdf'}:
            context_payload = {'payload': payload.get('data') or {}, 'parameters': parameters}

        layout_config = override_layout or _read_report_layout_config(template_id)
        workbook = render_layout_to_excel(layout_config, context_payload, template_id)

        _log_report_generation_event(
            report_type,
            effective_reference_id,
            current_user_id,
            'excel',
            {'template_id': template_id, 'project_id': parameters.get('project_id') if isinstance(parameters, dict) else None},
        )

        out = io.BytesIO()
        workbook.save(out)
        out.seek(0)
        return send_file(
            out,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            as_attachment=True,
            download_name=f'{report_type}-{effective_reference_id}.xlsx',
        )
    except Exception as exc:
        if isinstance(exc, ValueError):
            return jsonify({'success': False, 'message': str(exc)}), 400
        return jsonify({'success': False, 'message': 'Error generating Excel report', 'error': str(exc)}), 500


@reports_bp.route('/<report_type>/<int:reference_id>/share', methods=['POST'])
@token_required
def create_report_share_link(current_user_id, current_email, report_type, reference_id):
    if not _can_generate_reports(current_user_id):
        return jsonify({'success': False, 'message': 'You do not have permission to share reports'}), 403

    config = _get_report_template_config(report_type)
    if not config:
        return jsonify({'success': False, 'message': 'Unsupported report type'}), 404

    payload = request.get_json(silent=True) or {}
    expires_in_days = payload.get('expires_in_days')
    template_id_raw = payload.get('template_id')
    template_id = str(template_id_raw).strip() if template_id_raw is not None else report_type
    if template_id and not _get_report_template_config(template_id):
        template_id = report_type

    parameters = payload.get('parameters') if isinstance(payload.get('parameters'), dict) else {}

    expires_at = None
    if expires_in_days is None:
        expires_in_days = 30
    if expires_in_days not in ('never', None):
        try:
            expires_in_days_int = int(expires_in_days)
        except (TypeError, ValueError):
            return jsonify({'success': False, 'message': 'expires_in_days must be 7, 30, or "never"'}), 400
        if expires_in_days_int <= 0:
            return jsonify({'success': False, 'message': 'expires_in_days must be positive or "never"'}), 400
        expires_at = datetime.utcnow() + timedelta(days=expires_in_days_int)

    raw_password = (payload.get('password') or '').strip()
    is_password_protected = bool(raw_password)
    password_hash = generate_password_hash(raw_password) if is_password_protected else None
    token = secrets.token_urlsafe(48)

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO report_shares (
                    report_type,
                    reference_id,
                    template_id,
                    generated_by,
                    token,
                    parameters,
                    expires_at,
                    is_password_protected,
                    password_hash
                )
                VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s)
                RETURNING id, created_at
                ''',
                (
                    report_type,
                    reference_id,
                    template_id,
                    current_user_id,
                    token,
                    json.dumps(parameters),
                    expires_at,
                    is_password_protected,
                    password_hash,
                ),
            )
            row = cur.fetchone()
        conn.commit()
    except Exception as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to create share link', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()

    app_base_url = (os.getenv('REPORT_SHARE_BASE_URL') or '').strip() or request.host_url.rstrip('/')
    share_url = f'{app_base_url}/shared-report/{token}'

    log_activity_event(
        'report_shared',
        user_id=current_user_id,
        entity_type='report',
        entity_id=reference_id,
        description='Secure report share link created',
        metadata={
            'report_type': report_type,
            'reference_id': reference_id,
            'template_id': template_id,
            'expires_at': expires_at.isoformat() if expires_at else None,
            'is_password_protected': is_password_protected,
            'share_url': share_url,
        },
        triggered_by=current_email,
    )

    return jsonify(
        {
            'success': True,
            'data': {
                'id': row[0],
                'token': token,
                'share_url': share_url,
                'report_type': report_type,
                'reference_id': reference_id,
                'template_id': template_id,
                'expires_at': expires_at.isoformat() if expires_at else None,
                'is_password_protected': is_password_protected,
                'created_at': row[1].isoformat() if row and row[1] else None,
            },
        }
    ), 201


@reports_bp.route('/shares', methods=['GET'])
@token_required
def list_my_report_shares(current_user_id, current_email):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT
                    id,
                    report_type,
                    reference_id,
                    template_id,
                    token,
                    parameters,
                    expires_at,
                    COALESCE(is_password_protected, FALSE),
                    COALESCE(view_count, 0),
                    last_viewed_at,
                    created_at
                FROM report_shares
                WHERE generated_by = %s
                ORDER BY created_at DESC
                LIMIT 250
                ''',
                (current_user_id,),
            )
            rows = cur.fetchall() or []
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Failed to load shared reports', 'error': str(exc)}), 500
    finally:
        if conn:
            conn.close()

    app_base_url = (os.getenv('REPORT_SHARE_BASE_URL') or '').strip() or request.host_url.rstrip('/')
    data = []
    for row in rows:
        token = row[4]
        data.append(
            {
                'id': row[0],
                'report_type': row[1],
                'reference_id': row[2],
                'template_id': row[3],
                'token': token,
                'share_url': f'{app_base_url}/shared-report/{token}',
                'parameters': row[5] if isinstance(row[5], dict) else {},
                'expires_at': row[6].isoformat() if row[6] else None,
                'is_password_protected': bool(row[7]),
                'view_count': int(row[8] or 0),
                'last_viewed_at': row[9].isoformat() if row[9] else None,
                'created_at': row[10].isoformat() if row[10] else None,
            }
        )

    return jsonify({'success': True, 'data': data, 'count': len(data)}), 200


@reports_bp.route('/overview', methods=['GET'])
@token_required
def get_reports_overview(current_user_id, current_email):
    filters = _reports_filters_from_request()
    return _json_response(_overview_payload(filters))


@reports_bp.route('/overview.csv', methods=['GET'])
@token_required
def download_reports_overview_csv(current_user_id, current_email):
    payload = _overview_payload(_reports_filters_from_request())
    rows = [{'metric': key, 'value': value} for key, value in payload['kpis'].items()]
    return _csv_response('reports-overview.csv', rows, ['metric', 'value'])


@reports_bp.route('/ai-metrics', methods=['GET'])
@token_required
def get_reports_ai_metrics(current_user_id, current_email):
    return _json_response(_ai_metrics_payload(_reports_filters_from_request()))


@reports_bp.route('/ai-metrics.csv', methods=['GET'])
@token_required
def download_reports_ai_metrics_csv(current_user_id, current_email):
    payload = _ai_metrics_payload(_reports_filters_from_request())
    rows = [{'label': row['label'], 'count': row['count']} for row in payload.get('common_violations', [])]
    return _csv_response('reports-ai-metrics.csv', rows, ['label', 'count'])


@reports_bp.route('/punch-list-stats', methods=['GET'])
@token_required
def get_reports_punch_stats(current_user_id, current_email):
    return _json_response(_punch_stats_payload(_reports_filters_from_request()))


@reports_bp.route('/punch-list-stats.csv', methods=['GET'])
@token_required
def download_reports_punch_stats_csv(current_user_id, current_email):
    payload = _punch_stats_payload(_reports_filters_from_request())
    rows = [{'category': 'summary', 'metric': key, 'value': value} for key, value in payload['summary'].items()]
    return _csv_response('reports-punch-list-stats.csv', rows, ['category', 'metric', 'value'])


@reports_bp.route('/financial-variance', methods=['GET'])
@token_required
def get_reports_financial_variance(current_user_id, current_email):
    return _json_response(_financial_variance_payload(_reports_filters_from_request()))


@reports_bp.route('/financial-variance.csv', methods=['GET'])
@token_required
def download_reports_financial_variance_csv(current_user_id, current_email):
    payload = _financial_variance_payload(_reports_filters_from_request())
    rows = [{'metric': key, 'value': value} for key, value in payload['summary'].items()]
    return _csv_response('reports-financial-variance.csv', rows, ['metric', 'value'])


@reports_bp.route('/bid-performance', methods=['GET'])
@token_required
def get_reports_bid_performance(current_user_id, current_email):
    return _json_response(_bid_performance_payload(_reports_filters_from_request()))


@reports_bp.route('/bid-performance.csv', methods=['GET'])
@token_required
def download_reports_bid_performance_csv(current_user_id, current_email):
    payload = _bid_performance_payload(_reports_filters_from_request())
    rows = [{'metric': key, 'value': value} for key, value in payload['summary'].items()]
    return _csv_response('reports-bid-performance.csv', rows, ['metric', 'value'])


@reports_bp.route('/vendor-activity', methods=['GET'])
@token_required
def get_reports_vendor_activity(current_user_id, current_email):
    return _json_response(_vendor_activity_payload(_reports_filters_from_request()))


@reports_bp.route('/vendor-activity.csv', methods=['GET'])
@token_required
def download_reports_vendor_activity_csv(current_user_id, current_email):
    payload = _vendor_activity_payload(_reports_filters_from_request())
    rows = [{'metric': key, 'value': value} for key, value in payload['summary'].items()]
    return _csv_response('reports-vendor-activity.csv', rows, ['metric', 'value'])


@reports_bp.route('/predictive', methods=['GET'])
@token_required
def get_reports_predictive(current_user_id, current_email):
    filters = _reports_filters_from_request()
    summary = {
        'overview': _overview_payload(filters),
        'ai_metrics': _ai_metrics_payload(filters),
        'punch_list': _punch_stats_payload(filters),
        'financial_variance': _financial_variance_payload(filters),
        'bid_performance': _bid_performance_payload(filters),
        'vendor_activity': _vendor_activity_payload(filters),
    }
    try:
        summary['narrative'] = _generate_predictive_narrative(summary)
    except OpenAIConnectionError:
        summary['narrative'] = 'Local AI narrative unavailable right now. Review the KPI trends above for current action items.'
    except Exception as exc:
        summary['narrative'] = f'Unable to generate predictive narrative: {exc}'
    return _json_response(summary)


@reports_bp.route('/share/<token>', methods=['GET', 'POST'])
def get_shared_report(token):
    share_record = _get_share_record(token)
    supplied_password = _extract_share_password()
    is_valid, details = _validate_share_access(share_record, supplied_password)
    if not is_valid:
        message, status_code = details
        body = {'success': False, 'message': message}
        if share_record and share_record.get('is_password_protected') and status_code == 401:
            body['requires_password'] = True
        return jsonify(body), status_code

    try:
        payload = _materialize_share_report(share_record)
        _increment_share_view(share_record['id'])
        return jsonify(
            {
                'success': True,
                'data': {
                    **payload,
                    'preview_html': _build_layout_json_html(payload['template_id'], payload['layout_config'], payload['context']),
                    'share': {
                        'token': share_record.get('token'),
                        'expires_at': share_record.get('expires_at').isoformat() if share_record.get('expires_at') else None,
                        'view_count': int(share_record.get('view_count') or 0) + 1,
                        'last_viewed_at': datetime.utcnow().isoformat(),
                        'shared_by_name': share_record.get('shared_by_name') or 'USIS CRM User',
                        'shared_by_email': share_record.get('shared_by_email') or '',
                        'created_at': share_record.get('created_at').isoformat() if share_record.get('created_at') else None,
                        'is_password_protected': bool(share_record.get('is_password_protected')),
                    },
                },
            }
        ), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error loading shared report', 'error': str(exc)}), 500


@reports_bp.route('/share/<token>/pdf', methods=['GET', 'POST'])
def download_shared_report_pdf(token):
    share_record = _get_share_record(token)
    supplied_password = _extract_share_password()
    is_valid, details = _validate_share_access(share_record, supplied_password)
    if not is_valid:
        message, status_code = details
        body = {'success': False, 'message': message}
        if share_record and share_record.get('is_password_protected') and status_code == 401:
            body['requires_password'] = True
        return jsonify(body), status_code

    try:
        payload = _materialize_share_report(share_record)
        html = _render_dynamic_report_html(
            payload['report_type'],
            payload['template_id'],
            payload['context'],
            payload.get('layout_config'),
        )
        pdf_bytes = _generate_pdf_with_xhtml2pdf(html, f"{payload['report_type']}-{payload['reference_id']}")
        if not pdf_bytes:
            return jsonify({'success': False, 'message': 'Unable to generate report PDF'}), 500

        _increment_share_view(share_record['id'])
        return send_file(
            io.BytesIO(pdf_bytes),
            mimetype='application/pdf',
            as_attachment=True,
            download_name=f"{payload['report_type']}-{payload['reference_id']}.pdf",
        )
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error generating shared PDF', 'error': str(exc)}), 500


@reports_bp.route('/share/<token>/excel', methods=['GET', 'POST'])
def download_shared_report_excel(token):
    share_record = _get_share_record(token)
    supplied_password = _extract_share_password()
    is_valid, details = _validate_share_access(share_record, supplied_password)
    if not is_valid:
        message, status_code = details
        body = {'success': False, 'message': message}
        if share_record and share_record.get('is_password_protected') and status_code == 401:
            body['requires_password'] = True
        return jsonify(body), status_code

    try:
        payload = _materialize_share_report(share_record)
        workbook = render_layout_to_excel(payload.get('layout_config'), payload.get('context'), payload.get('template_id'))

        out = io.BytesIO()
        workbook.save(out)
        out.seek(0)
        _increment_share_view(share_record['id'])
        return send_file(
            out,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            as_attachment=True,
            download_name=f"{payload['report_type']}-{payload['reference_id']}.xlsx",
        )
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Error generating shared Excel', 'error': str(exc)}), 500


@reports_bp.route('/list', methods=['GET'])
@token_required
def list_reports(current_user_id, current_email):
    """Return the catalogue of available reports."""
    reports = [
        {
            'id': 'purchase_order_pdf',
            'name': 'Purchase Order PDF',
            'description': 'Generate a professional printable PDF for any purchase order.',
            'category': 'Procurement',
            'icon': 'receipt_long',
            'enabled': True,
        },
        {
            'id': 'estimate_quote_pdf',
            'name': 'Estimate Quote PDF',
            'description': 'Generate a customer-facing quote PDF from an estimate.',
            'category': 'Financials',
            'icon': 'receipt_long',
            'enabled': True,
        },
        {
            'id': 'budget_summary',
            'name': 'Budget Summary',
            'description': 'Project budget vs. actual cost summary across all cost codes.',
            'category': 'Financials',
            'icon': 'account_balance',
            'enabled': False,
        },
        {
            'id': 'bid_comparison',
            'name': 'Bid Comparison',
            'description': 'RFP quote comparison with winner highlighting.',
            'category': 'RFP',
            'icon': 'receipt_long',
            'enabled': True,
        },
        {
            'id': 'takeoff_summary',
            'name': 'Takeoff Summary',
            'description': 'Grouped takeoff summary by job cost code with totals.',
            'category': 'Takeoff',
            'icon': 'construction',
            'enabled': True,
        },
        {
            'id': 'project_status',
            'name': 'Project Status',
            'description': 'Overview with KPIs, progress, and upcoming RFPs.',
            'category': 'Projects',
            'icon': 'construction',
            'enabled': False,
        },
        {
            'id': 'onboarding_summary',
            'name': 'Onboarding Summary',
            'description': 'HR completion rates and pending forms.',
            'category': 'HR',
            'icon': 'account_balance',
            'enabled': False,
        },
        {
            'id': 'job_cost_variance',
            'name': 'Job Cost Variance',
            'description': 'Budget vs actual and committed costs.',
            'category': 'Financials',
            'icon': 'account_balance',
            'enabled': False,
        },
        {
            'id': 'custom_blank',
            'name': 'Custom Blank',
            'description': 'Fully free-form custom report layout.',
            'category': 'Custom',
            'icon': 'receipt_long',
            'enabled': True,
        },
        {
            'id': 'wip_report',
            'name': 'Work In Progress (WIP)',
            'description': 'WIP schedule report across all active projects.',
            'category': 'Financials',
            'icon': 'construction',
            'enabled': False,
        },
        {
            'id': 'subcontract_summary',
            'name': 'Subcontract Summary',
            'description': 'Summary of all subcontracts and payment status by project.',
            'category': 'Procurement',
            'icon': 'handshake',
            'enabled': False,
        },
    ]
    return jsonify({'success': True, 'data': reports, 'count': len(reports)})


# ─────────────────────────────────────────────────────────────────────────────
# Report Builder – drag-and-drop layout CRUD
# Table: report_builder_layouts
# ─────────────────────────────────────────────────────────────────────────────

def _ensure_builder_table(conn):
    with conn.cursor() as cur:
        cur.execute('''
            CREATE TABLE IF NOT EXISTS report_builder_layouts (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL DEFAULT 'Untitled Report',
                description TEXT,
                layout JSONB NOT NULL DEFAULT '[]'::jsonb,
                widgets JSONB NOT NULL DEFAULT '{}'::jsonb,
                project_id INTEGER,
                created_by INTEGER,
                updated_by INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        cur.execute(
            'CREATE INDEX IF NOT EXISTS idx_rbl_project ON report_builder_layouts(project_id)'
        )
    conn.commit()


@reports_bp.route('/builder', methods=['GET'])
@token_required
def list_builder_layouts(current_user):
    """List all saved drag-and-drop report builder layouts."""
    conn = None
    try:
        conn = get_db_connection()
        _ensure_builder_table(conn)
        project_id = request.args.get('project_id')
        with conn.cursor() as cur:
            if project_id:
                cur.execute(
                    'SELECT id, name, description, layout, widgets, project_id, created_by, created_at, updated_at '
                    'FROM report_builder_layouts WHERE project_id = %s ORDER BY updated_at DESC',
                    (int(project_id),)
                )
            else:
                cur.execute(
                    'SELECT id, name, description, layout, widgets, project_id, created_by, created_at, updated_at '
                    'FROM report_builder_layouts ORDER BY updated_at DESC LIMIT 100'
                )
            rows = cur.fetchall()
        data = []
        for r in rows:
            data.append({
                'id': r[0], 'name': r[1], 'description': r[2],
                'layout': r[3] or [], 'widgets': r[4] or {},
                'project_id': r[5], 'created_by': r[6],
                'created_at': str(r[7]), 'updated_at': str(r[8]),
            })
        return jsonify({'success': True, 'data': data})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        if conn:
            conn.close()


@reports_bp.route('/builder', methods=['POST'])
@token_required
def create_builder_layout(current_user):
    """Create a new drag-and-drop report builder layout."""
    conn = None
    try:
        body = request.get_json(silent=True) or {}
        name = str(body.get('name', 'Untitled Report'))[:255]
        description = body.get('description', '')
        layout = body.get('layout', [])
        widgets = body.get('widgets', {})
        project_id = body.get('project_id')
        conn = get_db_connection()
        _ensure_builder_table(conn)
        with conn.cursor() as cur:
            cur.execute(
                '''INSERT INTO report_builder_layouts
                   (name, description, layout, widgets, project_id, created_by, updated_by)
                   VALUES (%s, %s, %s::jsonb, %s::jsonb, %s, %s, %s)
                   RETURNING id, created_at''',
                (name, description, json.dumps(layout), json.dumps(widgets),
                 project_id, current_user['user_id'], current_user['user_id'])
            )
            row = cur.fetchone()
        conn.commit()
        log_activity_event(
            user_id=current_user['user_id'],
            action_type='report_builder_create',
            entity_type='report_builder_layout',
            entity_id=row[0],
            description=f'Created report builder layout: {name}',
        )
        return jsonify({'success': True, 'data': {'id': row[0], 'name': name, 'created_at': str(row[1])}}), 201
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        if conn:
            conn.close()


@reports_bp.route('/builder/<int:layout_id>', methods=['GET'])
@token_required
def get_builder_layout(current_user, layout_id):
    """Fetch a single report builder layout by ID."""
    conn = None
    try:
        conn = get_db_connection()
        _ensure_builder_table(conn)
        with conn.cursor() as cur:
            cur.execute(
                'SELECT id, name, description, layout, widgets, project_id, created_by, created_at, updated_at '
                'FROM report_builder_layouts WHERE id = %s',
                (layout_id,)
            )
            r = cur.fetchone()
        if not r:
            return jsonify({'success': False, 'message': 'Not found'}), 404
        return jsonify({'success': True, 'data': {
            'id': r[0], 'name': r[1], 'description': r[2],
            'layout': r[3] or [], 'widgets': r[4] or {},
            'project_id': r[5], 'created_by': r[6],
            'created_at': str(r[7]), 'updated_at': str(r[8]),
        }})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        if conn:
            conn.close()


@reports_bp.route('/builder/<int:layout_id>', methods=['PUT'])
@token_required
def update_builder_layout(current_user, layout_id):
    """Update an existing report builder layout (name, description, layout, widgets)."""
    conn = None
    try:
        body = request.get_json(silent=True) or {}
        conn = get_db_connection()
        _ensure_builder_table(conn)
        fields, values = [], []
        if 'name' in body:
            fields.append('name = %s'); values.append(str(body['name'])[:255])
        if 'description' in body:
            fields.append('description = %s'); values.append(body['description'])
        if 'layout' in body:
            fields.append('layout = %s::jsonb'); values.append(json.dumps(body['layout']))
        if 'widgets' in body:
            fields.append('widgets = %s::jsonb'); values.append(json.dumps(body['widgets']))
        if 'project_id' in body:
            fields.append('project_id = %s'); values.append(body['project_id'])
        if not fields:
            return jsonify({'success': False, 'message': 'No fields to update'}), 400
        fields.append('updated_by = %s'); values.append(current_user['user_id'])
        fields.append('updated_at = CURRENT_TIMESTAMP')
        values.append(layout_id)
        with conn.cursor() as cur:
            cur.execute(
                f'UPDATE report_builder_layouts SET {", ".join(fields)} WHERE id = %s RETURNING id',
                values
            )
            if not cur.fetchone():
                return jsonify({'success': False, 'message': 'Not found'}), 404
        conn.commit()
        log_activity_event(
            user_id=current_user['user_id'],
            action_type='report_builder_update',
            entity_type='report_builder_layout',
            entity_id=layout_id,
            description=f'Updated report builder layout #{layout_id}',
        )
        return jsonify({'success': True, 'message': 'Layout saved'})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        if conn:
            conn.close()


@reports_bp.route('/builder/<int:layout_id>', methods=['DELETE'])
@token_required
def delete_builder_layout(current_user, layout_id):
    """Delete a report builder layout."""
    conn = None
    try:
        conn = get_db_connection()
        _ensure_builder_table(conn)
        with conn.cursor() as cur:
            cur.execute('DELETE FROM report_builder_layouts WHERE id = %s RETURNING id', (layout_id,))
            if not cur.fetchone():
                return jsonify({'success': False, 'message': 'Not found'}), 404
        conn.commit()
        return jsonify({'success': True, 'message': 'Deleted'})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        if conn:
            conn.close()


# ─────────────────────────────────────────────────────────────────────────────
# AI Tool-Call Handler
# POST /api/reports/builder/ai-tool
# The frontend ChatBot calls this when the AI asks to perform a layout action.
# Supported tools: rename_layout, add_widget, remove_widget, rename_widget,
#                  save_layout, fetch_ai_reviews
# ─────────────────────────────────────────────────────────────────────────────

@reports_bp.route('/builder/ai-tool', methods=['POST'])
@token_required
def builder_ai_tool(current_user):
    """Dispatch an AI tool call to perform a layout action."""
    conn = None
    try:
        body = request.get_json(silent=True) or {}
        tool = body.get('tool', '').strip()
        params = body.get('params', {})

        # ── rename_layout ──────────────────────────────────────────────────
        if tool == 'rename_layout':
            layout_id = int(params.get('layout_id', 0))
            new_name = str(params.get('name', ''))[:255]
            if not layout_id or not new_name:
                return jsonify({'success': False, 'message': 'layout_id and name required'}), 400
            conn = get_db_connection()
            _ensure_builder_table(conn)
            with conn.cursor() as cur:
                cur.execute(
                    'UPDATE report_builder_layouts SET name = %s, updated_at = CURRENT_TIMESTAMP WHERE id = %s RETURNING id',
                    (new_name, layout_id)
                )
                if not cur.fetchone():
                    return jsonify({'success': False, 'message': 'Layout not found'}), 404
            conn.commit()
            return jsonify({'success': True, 'message': f'Layout renamed to "{new_name}"', 'action': 'rename_layout', 'layout_id': layout_id, 'name': new_name})

        # ── save_layout ────────────────────────────────────────────────────
        elif tool == 'save_layout':
            layout_id = int(params.get('layout_id', 0))
            layout = params.get('layout', [])
            widgets = params.get('widgets', {})
            if not layout_id:
                return jsonify({'success': False, 'message': 'layout_id required'}), 400
            conn = get_db_connection()
            _ensure_builder_table(conn)
            with conn.cursor() as cur:
                cur.execute(
                    'UPDATE report_builder_layouts SET layout = %s::jsonb, widgets = %s::jsonb, updated_at = CURRENT_TIMESTAMP WHERE id = %s RETURNING id',
                    (json.dumps(layout), json.dumps(widgets), layout_id)
                )
                if not cur.fetchone():
                    return jsonify({'success': False, 'message': 'Layout not found'}), 404
            conn.commit()
            return jsonify({'success': True, 'message': 'Layout saved', 'action': 'save_layout'})

        # ── add_widget ─────────────────────────────────────────────────────
        elif tool == 'add_widget':
            widget_type = str(params.get('widget_type', ''))
            widget_title = str(params.get('title', ''))
            if not widget_type:
                return jsonify({'success': False, 'message': 'widget_type required'}), 400
            # Return instructions for the frontend to handle the DOM update
            return jsonify({
                'success': True,
                'action': 'add_widget',
                'widget_type': widget_type,
                'title': widget_title or widget_type.replace('_', ' ').title(),
                'message': f'Adding widget "{widget_title or widget_type}" to the canvas.',
            })

        # ── remove_widget ──────────────────────────────────────────────────
        elif tool == 'remove_widget':
            widget_id = str(params.get('widget_id', ''))
            widget_title = str(params.get('title', ''))
            return jsonify({
                'success': True,
                'action': 'remove_widget',
                'widget_id': widget_id,
                'title': widget_title,
                'message': f'Removing widget "{widget_title or widget_id}" from the canvas.',
            })

        # ── rename_widget ──────────────────────────────────────────────────
        elif tool == 'rename_widget':
            widget_id = str(params.get('widget_id', ''))
            new_title = str(params.get('title', ''))
            return jsonify({
                'success': True,
                'action': 'rename_widget',
                'widget_id': widget_id,
                'title': new_title,
                'message': f'Widget renamed to "{new_title}".',
            })

        # ── fetch_ai_reviews ───────────────────────────────────────────────
        elif tool == 'fetch_ai_reviews':
            project_id = params.get('project_id')
            conn = get_db_connection()
            with conn.cursor() as cur:
                if project_id:
                    cur.execute(
                        '''SELECT da.id, da.annotation_data, da.created_at, d.title, d.sheet_number
                           FROM drawing_annotations da
                           JOIN drawings d ON d.id = da.drawing_id
                           WHERE da.annotation_type = 'ai_review'
                             AND d.project_id = %s
                           ORDER BY da.created_at DESC LIMIT 10''',
                        (int(project_id),)
                    )
                else:
                    cur.execute(
                        '''SELECT da.id, da.annotation_data, da.created_at, d.title, d.sheet_number
                           FROM drawing_annotations da
                           JOIN drawings d ON d.id = da.drawing_id
                           WHERE da.annotation_type = 'ai_review'
                           ORDER BY da.created_at DESC LIMIT 10'''
                    )
                rows = cur.fetchall()
            reviews = []
            for r in rows:
                data = r[1] or {}
                reviews.append({
                    'id': r[0],
                    'summary': (data.get('review_text', '') or '')[:300],
                    'drawing_title': r[3],
                    'sheet_number': r[4],
                    'created_at': str(r[2]),
                })
            return jsonify({'success': True, 'action': 'fetch_ai_reviews', 'data': reviews})

        else:
            return jsonify({'success': False, 'message': f'Unknown tool: {tool}'}), 400

    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        if conn:
            conn.close()
