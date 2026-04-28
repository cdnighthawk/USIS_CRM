"""
Flask CRM Backend Application
"""

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
import base64
import binascii
import os
from dotenv import load_dotenv
import logging
from logging.handlers import RotatingFileHandler
import json
import urllib.request
import urllib.error
import threading
import time
import sys
import traceback
from pathlib import Path
from datetime import datetime
from uuid import uuid4
from tax.ca_sales_tax_lookup import (
    TaxLookupError,
    get_ca_sales_tax_rate,
    get_ca_sales_tax_locations,
    get_ca_sales_tax_table,
)

try:
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')
except Exception:
    pass

# Load environment variables
load_dotenv()

# Configure logging
LOG_DIR = Path(__file__).resolve().parent / 'logs'
LOG_DIR.mkdir(exist_ok=True)
LOG_FILE = LOG_DIR / 'backend.log'

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s %(levelname)s [%(name)s] %(message)s',
    handlers=[
        logging.StreamHandler(),
        RotatingFileHandler(LOG_FILE, maxBytes=2_000_000, backupCount=5, encoding='utf-8'),
    ],
)
logger = logging.getLogger(__name__)

# Create Flask app
app = Flask(__name__)

DRAWINGS_DIR = Path(r'D:\Website files\drawings')

_bc_trigger_lock = threading.Lock()
_bc_last_trigger_ts = 0.0
_bc_min_trigger_interval_sec = 3.0


def ensure_drawings_dir():
    """Ensure the Windows drawing storage folder exists."""
    DRAWINGS_DIR.mkdir(parents=True, exist_ok=True)


def generate_drawing_filename() -> str:
    """Generate a unique PNG filename using the requested pattern."""
    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    return f'drawing_{timestamp}_{uuid4().hex[:6]}.png'


def parse_base64_png(data_url: str) -> bytes:
    """Decode a PNG data URL into raw bytes."""
    if not data_url:
        raise ValueError('No drawing data provided.')

    if not data_url.startswith('data:image/png;base64,'):
        raise ValueError('Only PNG drawings are supported.')

    try:
        raw = base64.b64decode(data_url.split(',', 1)[1], validate=True)
    except (ValueError, binascii.Error):
        raise ValueError('Drawing payload is not valid base64 PNG data.')

    if not raw.startswith(b'\x89PNG\r\n\x1a\n'):
        raise ValueError('Decoded file is not a valid PNG image.')

    return raw


def build_drawing_url(filename: str) -> str:
    """Return an absolute drawing URL so the frontend can load the image directly."""
    return f"{request.host_url.rstrip('/')}/drawings/{filename}"


ensure_drawings_dir()


def _request_context_payload():
    """Return best-effort request context for logging."""
    try:
        return {
            'method': request.method,
            'path': request.path,
            'query': request.query_string.decode('utf-8', errors='ignore'),
            'remote_addr': request.headers.get('X-Forwarded-For', request.remote_addr),
            'body': request.get_json(silent=True),
        }
    except Exception:
        return {'path': getattr(request, 'path', 'unknown')}


def log_unhandled_exception(exc: BaseException, context: str = 'unhandled_exception'):
    """Log an unhandled exception with traceback."""
    logger.error(
        'Unhandled backend exception [%s]: %s\n%s',
        context,
        exc,
        ''.join(traceback.format_exception(type(exc), exc, exc.__traceback__)),
    )


def _sys_excepthook(exc_type, exc_value, exc_traceback):
    if issubclass(exc_type, KeyboardInterrupt):
        sys.__excepthook__(exc_type, exc_value, exc_traceback)
        return
    log_unhandled_exception(exc_value, 'sys.excepthook')


def _threading_excepthook(args):
    log_unhandled_exception(args.exc_value, f'thread:{args.thread.name}')


sys.excepthook = _sys_excepthook
threading.excepthook = _threading_excepthook

# Import route blueprints from core modules
from core.projects import projects
from core.estimates import estimates
from core.auth import auth
from core.auth.routes import ensure_users_table, get_db_connection
from core.job_cost_codes import job_cost_codes
from core.change_orders import change_orders
from quality.routes import quality_bp, ensure_quality_tables
from documents.routes import documents_bp, ensure_documents_table
from rfis.routes import rfis_bp, ensure_rfis_table
from submittals.routes import submittals_bp, ensure_submittals_table
from subcontracts.routes import subcontracts_bp, ensure_subcontracts_table
from contacts.routes import contacts_bp, ensure_companies_table, ensure_contacts_table, ensure_project_contacts_table, ensure_employee_profile_tables
from purchase_orders.routes import purchase_orders_bp, ensure_purchase_orders_table
from materials.routes import materials_bp, ensure_materials_table
from reports.routes import reports_bp, ensure_reports_support
from offline.routes import offline_bp, ensure_offline_sync_tables
from schedule.routes import schedule_bp, ensure_schedule_tables
from offices.routes import offices_bp, ensure_offices_table
from users.routes import users_bp
from ai.routes import ai_bp
from workflows.routes import workflows_bp, ensure_workflows_table
from activity.routes import activity_bp, ensure_activity_log_table
from drawings.routes import drawings_bp, ensure_drawings_tables
from payroll.routes import payroll_bp, ensure_payroll_tables
from dir_ecpr.routes import dir_ecpr_bp, ensure_dir_schema
from rfps.routes import rfps_bp, ensure_rfps_tables
from leads.routes import leads_bp
from vendor_portal.routes import vendor_portal_bp, ensure_vendor_portal_tables
from onboarding.routes import onboarding_bp, ensure_onboarding_tables
from search.routes import search_bp
from settings.routes import settings_bp, ensure_company_settings_table
from core.approval_authority import approval_authority
from core.approval_authority.routes import ensure_approval_authority_tables
from app.api.webhooks import webhooks_bp
from app.services.autodesk_service import AutodeskService
from bc_settings.routes import bc_settings_bp, ensure_bc_filter_settings_table
from bc_ingest.routes import bc_ingest_bp, ensure_bc_ingest_tables
from beta_feedback.routes import beta_feedback_bp, ensure_beta_feedback_table

# Run module migrations
ensure_users_table()
ensure_documents_table()
ensure_rfis_table()
ensure_submittals_table()
ensure_subcontracts_table()
ensure_companies_table()
ensure_contacts_table()
ensure_employee_profile_tables()
ensure_project_contacts_table()
ensure_purchase_orders_table()
ensure_materials_table()
ensure_offices_table()
ensure_reports_support()
ensure_offline_sync_tables()
ensure_schedule_tables()
ensure_workflows_table()
ensure_activity_log_table()
ensure_drawings_tables()
ensure_payroll_tables()
ensure_rfps_tables()
ensure_vendor_portal_tables()
ensure_quality_tables()
ensure_onboarding_tables()
ensure_company_settings_table()
ensure_bc_filter_settings_table()
ensure_beta_feedback_table()
try:
    ensure_bc_ingest_tables()
except Exception as e:
    logger.warning(f"BC ingest schema initialization skipped: {e}")
try:
    AutodeskService.ensure_support_tables()
except Exception as e:
    logger.warning(f"Autodesk integration schema initialization skipped: {e}")
try:
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            ensure_approval_authority_tables(cur)
            conn.commit()
except Exception as e:
    logger.warning(f"Approval authority schema initialization: {e}")
try:
    with get_db_connection() as conn:
        ensure_dir_schema(conn)
except Exception as e:
    logger.warning(f"DIR eCPR schema initialization skipped: {e}")

# Register blueprints
app.register_blueprint(projects)
app.register_blueprint(estimates)
app.register_blueprint(auth)
app.register_blueprint(job_cost_codes)
app.register_blueprint(change_orders)
app.register_blueprint(documents_bp)
app.register_blueprint(rfis_bp)
app.register_blueprint(submittals_bp)
app.register_blueprint(subcontracts_bp)
app.register_blueprint(contacts_bp)
app.register_blueprint(purchase_orders_bp)
app.register_blueprint(materials_bp)
app.register_blueprint(reports_bp)
app.register_blueprint(offline_bp)
app.register_blueprint(schedule_bp)
app.register_blueprint(offices_bp)
app.register_blueprint(users_bp)
app.register_blueprint(ai_bp)
app.register_blueprint(workflows_bp)
app.register_blueprint(activity_bp)
app.register_blueprint(approval_authority)
app.register_blueprint(drawings_bp)
app.register_blueprint(payroll_bp)
app.register_blueprint(dir_ecpr_bp)
app.register_blueprint(rfps_bp)
app.register_blueprint(leads_bp)
app.register_blueprint(vendor_portal_bp)
app.register_blueprint(quality_bp)
app.register_blueprint(onboarding_bp)
app.register_blueprint(search_bp)
app.register_blueprint(settings_bp)
app.register_blueprint(webhooks_bp)
app.register_blueprint(bc_settings_bp)
app.register_blueprint(bc_ingest_bp)
app.register_blueprint(beta_feedback_bp)

# Initialize CORS after all blueprints are registered to ensure all routes are covered
CORS(app)

@app.route('/', methods=['GET'])
def home():
    """Root endpoint"""
    return jsonify({
        'name': 'CRM API',
        'version': '1.0.0',
        'status': 'running'
    }), 200

@app.route('/api', methods=['GET'])
def api_info():
    """API info endpoint"""
    return jsonify({
        'name': 'CRM REST API',
        'version': '1.0.0',
        'endpoints': {
            'projects': '/api/projects',
            'project': '/api/projects/<id>',
            'estimates': '/api/estimates',
            'save_drawing': '/api/save-drawing',
            'list_drawings': '/api/list-drawings',
            'project_drawings': '/api/projects/<project_id>/drawings',
            'drawing_viewer': '/api/drawings/<drawing_id>/viewer',
            'drawing_thumbnail': '/api/drawings/<drawing_id>/thumbnail',
            'upload_drawings': '/api/drawings',
            'ca_tax_rate_lookup': '/api/tax/ca-rate?location=<city_or_county>',
            'ca_tax_locations': '/api/tax/ca-locations',
            'ca_tax_rates_table': '/api/tax/ca-rates',
            'drawing_static': '/drawings/<filename>.png',
            'health': '/api/health'
        }
    }), 200


@app.route('/api/save-drawing', methods=['POST'])
def save_drawing():
    """Save a base64 PNG drawing to the configured Windows folder."""
    try:
        ensure_drawings_dir()
        payload = request.get_json(silent=True) or {}
        image_data = payload.get('imageData') or payload.get('image_data')
        image_bytes = parse_base64_png(image_data)

        filename = generate_drawing_filename()
        file_path = DRAWINGS_DIR / filename

        with open(file_path, 'wb') as drawing_file:
            drawing_file.write(image_bytes)

        saved_at = datetime.fromtimestamp(file_path.stat().st_mtime).isoformat()
        return jsonify({
            'success': True,
            'filename': filename,
            'url': build_drawing_url(filename),
            'date': saved_at,
            'message': 'Drawing saved successfully.',
        }), 200
    except ValueError as exc:
        return jsonify({'success': False, 'error': str(exc)}), 400
    except Exception as exc:
        logger.error('Failed to save drawing: %s', exc, exc_info=True)
        return jsonify({'success': False, 'error': f'Failed to save drawing: {exc}'}), 500


@app.route('/api/list-drawings', methods=['GET'])
def list_drawings():
    """List all saved drawings with filename, URL, and modified timestamp."""
    try:
        ensure_drawings_dir()
        drawings = []
        for file_path in DRAWINGS_DIR.glob('*.png'):
            if not file_path.is_file():
                continue
            modified_at = datetime.fromtimestamp(file_path.stat().st_mtime).isoformat()
            drawings.append({
                'filename': file_path.name,
                'url': build_drawing_url(file_path.name),
                'date': modified_at,
            })

        drawings.sort(key=lambda item: item['date'], reverse=True)
        return jsonify({'success': True, 'drawings': drawings}), 200
    except Exception as exc:
        logger.error('Failed to list drawings: %s', exc, exc_info=True)
        return jsonify({'success': False, 'error': f'Failed to list drawings: {exc}', 'drawings': []}), 500


@app.route('/drawings/<path:filename>', methods=['GET'])
def serve_drawing(filename):
    """Serve saved drawing PNG files from the configured Windows folder."""
    ensure_drawings_dir()
    return send_from_directory(DRAWINGS_DIR, filename)


@app.route('/api/tax/ca-locations', methods=['GET'])
def list_ca_tax_locations():
    """Return official CDTFA location names for lookup/autocomplete."""
    try:
        locations = get_ca_sales_tax_locations()
        return jsonify({'success': True, 'locations': locations, 'count': len(locations)}), 200
    except FileNotFoundError as exc:
        return jsonify({'success': False, 'error': str(exc), 'locations': []}), 500
    except Exception as exc:
        logger.error('Failed listing CA tax locations: %s', exc, exc_info=True)
        return jsonify({'success': False, 'error': f'Failed to list locations: {exc}', 'locations': []}), 500


@app.route('/api/tax/ca-rate', methods=['GET'])
def get_ca_tax_rate_endpoint():
    """Get CA sales tax rate by city/county location name."""
    try:
        location = (request.args.get('location') or '').strip()
        if not location:
            return jsonify({'success': False, 'error': 'Query parameter "location" is required.'}), 400

        rate = get_ca_sales_tax_rate(location)
        if rate is None:
            return jsonify({
                'success': False,
                'error': f'No California CDTFA tax rate found for location "{location}".',
                'location': location,
                'rate': None,
            }), 404

        return jsonify({
            'success': True,
            'location': location,
            'rate': rate,
            'rate_percent': round(rate * 100, 4),
        }), 200
    except TaxLookupError as exc:
        return jsonify({'success': False, 'error': str(exc)}), 404
    except FileNotFoundError as exc:
        return jsonify({'success': False, 'error': str(exc)}), 500
    except Exception as exc:
        logger.error('Failed CA tax rate lookup: %s', exc, exc_info=True)
        return jsonify({'success': False, 'error': f'Lookup failed: {exc}'}), 500


@app.route('/api/tax/ca-rates', methods=['GET'])
def get_ca_tax_rates_table_endpoint():
    """Return all official CA CDTFA rates for table UI rendering."""
    try:
        rows = get_ca_sales_tax_table()
        return jsonify({'success': True, 'rows': rows, 'count': len(rows)}), 200
    except FileNotFoundError as exc:
        return jsonify({'success': False, 'error': str(exc), 'rows': []}), 500
    except Exception as exc:
        logger.error('Failed CA tax rates table: %s', exc, exc_info=True)
        return jsonify({'success': False, 'error': f'Failed to load tax rates: {exc}', 'rows': []}), 500

@app.route('/api/bc-integration/trigger-pull', methods=['POST'])
def trigger_bc_integration_pull():
    """Proxy BC trigger pull request to an available BC integration service."""
    global _bc_last_trigger_ts

    with _bc_trigger_lock:
        now_ts = time.time()
        if now_ts - _bc_last_trigger_ts < _bc_min_trigger_interval_sec:
            return jsonify({
                'success': False,
                'message': 'BuildingConnected trigger already in progress. Please wait a moment and try again.',
            }), 200
        _bc_last_trigger_ts = now_ts

    payload = request.get_json(silent=True) or {}
    wait_for_completion = bool(payload.get('wait_for_completion', False))

    # Prefer in-process sync trigger if bc_polling_service is available
    try:
        project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
        if project_root not in sys.path:
            sys.path.insert(0, project_root)

        from bc_polling_service import BCPollingService  # type: ignore

        service = BCPollingService()

        if not wait_for_completion:
            def _run_sync_background():
                try:
                    service.sync_opportunities('manual_trigger')
                    logger.info('Background BuildingConnected pull completed successfully')
                except Exception as bg_err:
                    logger.error('Background BuildingConnected pull failed: %s', bg_err, exc_info=True)

            threading.Thread(target=_run_sync_background, daemon=True).start()
            return jsonify({
                'success': True,
                'message': 'BuildingConnected pull started in background',
                'mode': 'background_sync',
                'payload': payload,
            }), 202

        result = service.sync_opportunities('manual_trigger')

        if isinstance(result, dict):
            result.setdefault('mode', 'inline_sync')
            result.setdefault('payload', payload)
            return jsonify(result), 200

        return jsonify({
            'success': True,
            'message': 'BuildingConnected pull completed',
            'mode': 'inline_sync',
            'payload': payload,
        }), 200
    except Exception as inline_err:
        logger.warning(
            'Inline BC trigger unavailable, falling back to proxy mode: %s',
            inline_err,
            exc_info=True,
        )

    configured_url = os.getenv('BC_INTEGRATION_URL', '').strip()
    candidate_urls = [
        configured_url,
        'http://127.0.0.1:5055/trigger-pull',
    ]
    candidate_urls = [u for u in candidate_urls if u]

    last_error = None

    for upstream_url in candidate_urls:
        try:
            req = urllib.request.Request(
                upstream_url,
                data=json.dumps(payload).encode('utf-8'),
                headers={'Content-Type': 'application/json'},
                method='POST'
            )
            with urllib.request.urlopen(req, timeout=2) as resp:
                raw = resp.read().decode('utf-8', errors='ignore')
                try:
                    upstream_data = json.loads(raw) if raw else {}
                except Exception:
                    upstream_data = {'raw': raw}

                return jsonify({
                    'success': True,
                    'message': 'BuildingConnected pull triggered successfully',
                    'upstream_url': upstream_url,
                    'data': upstream_data,
                }), 200
        except urllib.error.HTTPError as e:
            err_body = e.read().decode('utf-8', errors='ignore') if e.fp else str(e)
            last_error = f'{upstream_url} returned HTTP {e.code}: {err_body}'
            logger.warning(last_error)
        except Exception as e:
            last_error = f'{upstream_url} unavailable: {str(e)}'
            logger.warning(last_error)

    return jsonify({
        'success': False,
        'message': 'BuildingConnected trigger service is unavailable',
        'details': last_error,
        'tried_urls': candidate_urls,
    }), 200


@app.route('/api/bc-integration/auto-download-files', methods=['POST'])
def trigger_bc_auto_download_files():
    """Internal helper to bulk ingest Autodesk/BC files into Document Hub."""
    payload = request.get_json(silent=True) or {}
    limit = int(payload.get('limit', 500) or 500)
    include_leads = bool(payload.get('include_leads', True))
    backfill_links = bool(payload.get('backfill_links', True))
    run_async = bool(payload.get('run_async', True))

    try:
        from app.services.autodesk_service import AutodeskService  # type: ignore
    except Exception as exc:
        logger.error('AutodeskService import failed for auto-download trigger: %s', exc, exc_info=True)
        return jsonify({'success': False, 'message': f'Autodesk service unavailable: {exc}'}), 500

    if run_async:
        def _run_bulk_download_background():
            try:
                summary = AutodeskService.bulk_auto_download_documents(
                    limit=limit,
                    include_leads=include_leads,
                    backfill_links=backfill_links,
                )
                logger.info('Background Autodesk bulk auto-download completed: %s', summary)
            except Exception as bg_err:
                logger.error('Background Autodesk bulk auto-download failed: %s', bg_err, exc_info=True)

        threading.Thread(target=_run_bulk_download_background, daemon=True).start()
        return jsonify(
            {
                'success': True,
                'message': 'Autodesk bulk auto-download started in background',
                'mode': 'background_sync',
                'payload': {
                    'limit': limit,
                    'include_leads': include_leads,
                    'backfill_links': backfill_links,
                },
            }
        ), 202

    summary = AutodeskService.bulk_auto_download_documents(
        limit=limit,
        include_leads=include_leads,
        backfill_links=backfill_links,
    )
    return jsonify(
        {
            'success': True,
            'message': 'Autodesk bulk auto-download completed',
            'mode': 'inline_sync',
            'data': summary,
        }
    ), 200


@app.route('/api/health', methods=['GET'])
def health():
    """Basic health endpoint for backend checks."""
    return jsonify({
        'success': True,
        'status': 'healthy',
        'log_file': str(LOG_FILE),
    }), 200

@app.errorhandler(404)
def not_found(error):
    """Handle 404 errors"""
    return jsonify({'success': False, 'error': 'Not found'}), 404

@app.errorhandler(500)
def internal_error(error):
    """Handle 500 errors"""
    logger.error('HTTP 500 response generated: %s | context=%s', error, _request_context_payload(), exc_info=True)
    return jsonify({'success': False, 'error': 'Internal server error'}), 500


@app.errorhandler(Exception)
def handle_uncaught_exception(error):
    """Catch and log unexpected Flask exceptions with request context."""
    logger.error(
        'Unhandled Flask exception: %s | context=%s',
        error,
        _request_context_payload(),
        exc_info=True,
    )
    return jsonify({
        'success': False,
        'error': 'Unexpected server error',
    }), 500

def _run_will_submit_file_sync():
    """Background thread: periodically download files for all WILL_SUBMIT BC projects."""
    interval_hours = float(os.getenv('AUTO_DOWNLOAD_INTERVAL_HOURS', '4'))
    interval_seconds = interval_hours * 3600

    # Small delay on startup so the server is fully ready before the first run
    time.sleep(30)

    while True:
        try:
            from app.services.autodesk_service import AutodeskService  # type: ignore
            logger.info('Auto-download: starting WILL_SUBMIT file sync…')
            summary = AutodeskService.bulk_auto_download_documents(
                limit=int(os.getenv('AUTO_DOWNLOAD_LIMIT', '500')),
                include_leads=True,
                backfill_links=True,
            )
            logger.info('Auto-download: WILL_SUBMIT file sync complete – %s', summary)
        except Exception as exc:
            logger.error('Auto-download: WILL_SUBMIT file sync failed – %s', exc, exc_info=True)

        time.sleep(interval_seconds)


_auto_download_thread = threading.Thread(
    target=_run_will_submit_file_sync,
    name='will_submit_file_sync',
    daemon=True,
)
_auto_download_thread.start()
logger.info('Auto-download background thread started (interval: %s h)',
            os.getenv('AUTO_DOWNLOAD_INTERVAL_HOURS', '4'))


if __name__ == '__main__':
    port = int(os.getenv('FLASK_PORT', 5000))
    debug = os.getenv('FLASK_DEBUG', 'False').lower() == 'true'
    
    logger.info(f"Starting CRM API on port {port}")
    app.run(
        host='0.0.0.0',
        port=port,
        debug=debug,
        threaded=True,
        use_reloader=False
    )
