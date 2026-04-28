from __future__ import annotations

import json
import os
import re
from io import BytesIO
from decimal import Decimal
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

from flask import jsonify, request, send_file
from psycopg2.extras import RealDictCursor

from activity.routes import log_activity_event
from core.auth.routes import token_required
from drawings import drawings_bp
from utils.db import get_db_connection


DRAWINGS_ROOT = Path(os.getenv('DRAWINGS_STORAGE_DIR', Path(__file__).resolve().parents[1] / 'storage' / 'drawings'))
THUMBS_ROOT = DRAWINGS_ROOT / 'thumbnails'

TAKEOFF_TYPE_VALUES = {'linear', 'area', 'count', 'volume'}
CALIBRATION_UNIT_VALUES = {'ft', 'in', 'yd', 'm', 'cm', 'mm', 'sqft', 'sqm', 'ea', 'cf', 'cy'}
LINEAR_UNIT_VALUES = {'ft', 'in', 'yd', 'm', 'cm', 'mm'}
UNIT_TO_FEET: Dict[str, float] = {
    'in': 1 / 12,
    'ft': 1,
    'yd': 3,
    'mm': 0.0032808398950131233,
    'cm': 0.03280839895013123,
    'm': 3.280839895013123,
}


def _ensure_storage_dirs() -> None:
    DRAWINGS_ROOT.mkdir(parents=True, exist_ok=True)
    THUMBS_ROOT.mkdir(parents=True, exist_ok=True)


def ensure_drawings_tables() -> None:
    conn = None
    try:
        _ensure_storage_dirs()
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS drawings (
                    id SERIAL PRIMARY KEY,
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    sheet_number VARCHAR(50) NOT NULL,
                    title VARCHAR(200),
                    revision VARCHAR(20) DEFAULT '0',
                    discipline VARCHAR(50),
                    drawing_set VARCHAR(100),
                    file_path VARCHAR(500) NOT NULL,
                    status VARCHAR(20) DEFAULT 'Published',
                    date_authorized DATE,
                    date_received DATE,
                    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute(
                '''
                CREATE UNIQUE INDEX IF NOT EXISTS uq_drawings_project_sheet_number
                ON drawings(project_id, sheet_number)
                '''
            )
            cur.execute('CREATE INDEX IF NOT EXISTS idx_drawings_project_id ON drawings(project_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_drawings_discipline ON drawings(discipline)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_drawings_status ON drawings(status)')
            cur.execute("ALTER TABLE drawings ADD COLUMN IF NOT EXISTS detected_scale JSONB DEFAULT '{}'::jsonb")
            cur.execute("ALTER TABLE drawings ADD COLUMN IF NOT EXISTS thumbnail_path VARCHAR(512)")
            cur.execute("ALTER TABLE drawings ADD COLUMN IF NOT EXISTS page_number INTEGER DEFAULT 1")
            cur.execute("ALTER TABLE drawings ADD COLUMN IF NOT EXISTS original_filename VARCHAR(255)")
            cur.execute("ALTER TABLE drawings ADD COLUMN IF NOT EXISTS scale_label VARCHAR(100)")
            cur.execute("ALTER TABLE drawings ADD COLUMN IF NOT EXISTS import_source VARCHAR(50) DEFAULT 'manual'")

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS drawing_annotations (
                    id SERIAL PRIMARY KEY,
                    drawing_id INTEGER NOT NULL REFERENCES drawings(id) ON DELETE CASCADE,
                    user_id INTEGER,
                    page INTEGER DEFAULT 1,
                    type VARCHAR(50),
                    data JSONB,
                    is_published BOOLEAN DEFAULT FALSE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute('CREATE INDEX IF NOT EXISTS idx_annotations_drawing_id ON drawing_annotations(drawing_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_annotations_user_id ON drawing_annotations(user_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_annotations_published ON drawing_annotations(is_published)')

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS drawing_calibrations (
                    id SERIAL PRIMARY KEY,
                    drawing_id INTEGER NOT NULL REFERENCES drawings(id) ON DELETE CASCADE,
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    page_number INTEGER NOT NULL DEFAULT 1,
                    numerator NUMERIC(14,4) NOT NULL,
                    denominator NUMERIC(14,4) NOT NULL,
                    pixel_length NUMERIC(14,4) NOT NULL,
                    unit VARCHAR(20) NOT NULL,
                    calibrated BOOLEAN NOT NULL DEFAULT TRUE,
                    created_by INTEGER REFERENCES users(id),
                    created_at TIMESTAMPTZ DEFAULT NOW(),
                    updated_at TIMESTAMPTZ DEFAULT NOW(),
                    UNIQUE(drawing_id, page_number)
                )
                '''
            )
            cur.execute('CREATE INDEX IF NOT EXISTS idx_drawing_calibrations_drawing ON drawing_calibrations(drawing_id)')
            cur.execute("ALTER TABLE drawing_calibrations ADD COLUMN IF NOT EXISTS cal_meta JSONB DEFAULT '{}'::jsonb")

            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS takeoff_items (
                    id SERIAL PRIMARY KEY,
                    drawing_id INTEGER NOT NULL REFERENCES drawings(id) ON DELETE CASCADE,
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    estimate_id INTEGER REFERENCES estimates(id) ON DELETE SET NULL,
                    job_cost_code_id INTEGER REFERENCES project_job_cost_codes(id),
                    type VARCHAR(20) NOT NULL CHECK (type IN ('linear', 'area', 'count', 'volume')),
                    quantity NUMERIC(14,4) NOT NULL,
                    unit VARCHAR(20),
                    description TEXT,
                    geometry JSONB NOT NULL,
                    color VARCHAR(7) DEFAULT '#3b82f6',
                    notes TEXT,
                    page_number INTEGER NOT NULL,
                    created_by INTEGER REFERENCES users(id),
                    created_at TIMESTAMPTZ DEFAULT NOW()
                )
                '''
            )
            cur.execute('ALTER TABLE takeoff_items ADD COLUMN IF NOT EXISTS estimate_id INTEGER REFERENCES estimates(id) ON DELETE SET NULL')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_takeoff_items_drawing ON takeoff_items(drawing_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_takeoff_items_project ON takeoff_items(project_id)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_takeoff_items_estimate ON takeoff_items(estimate_id)')
        conn.commit()
    except Exception:
        if conn:
            conn.rollback()
        raise
    finally:
        if conn:
            conn.close()


def _slug(value: str) -> str:
    cleaned = re.sub(r'[^a-zA-Z0-9._-]+', '_', (value or '').strip())
    return cleaned.strip('._') or 'drawing'


def _decimal_to_float(value: Any, default: float = 0.0) -> float:
    if value in (None, ''):
        return float(default)
    try:
        return float(value)
    except Exception:
        return float(default)


def _normalize_color(value: Any, fallback: str = '#3b82f6') -> str:
    text = str(value or '').strip()
    if re.fullmatch(r'#[0-9a-fA-F]{6}', text):
        return text.lower()
    return fallback


def _serialize_calibration(row: Dict[str, Any] | None) -> Dict[str, Any]:
    if not row:
        return {
            'drawing_id': None,
            'project_id': None,
            'page_number': 1,
            'numerator': 1,
            'denominator': 1,
            'pixel_length': 0,
            'unit': 'ft',
            'calibrated': False,
            'scale_label': None,
        }
    numerator = _decimal_to_float(row.get('numerator'), 1)
    denominator = _decimal_to_float(row.get('denominator'), 1)
    unit = str(row.get('unit') or 'ft')
    return {
        'id': row.get('id'),
        'drawing_id': row.get('drawing_id'),
        'project_id': row.get('project_id'),
        'page_number': int(row.get('page_number') or 1),
        'numerator': numerator,
        'denominator': denominator,
        'pixel_length': _decimal_to_float(row.get('pixel_length')),
        'unit': unit,
        'calibrated': bool(row.get('calibrated')),
        'scale_label': _format_scale_label(numerator, denominator, unit) if numerator and denominator else None,
        'cal_meta': row.get('cal_meta') or {},
        'created_at': _to_iso_date(row.get('created_at')),
        'updated_at': _to_iso_date(row.get('updated_at')),
    }


def _format_architectural_feet_label(value: float) -> str:
    whole_feet = int(value)
    inches = round((value - whole_feet) * 12)
    if inches == 12:
        whole_feet += 1
        inches = 0
    return f"{whole_feet}'-{inches}\""


def _format_scale_label(numerator: float, denominator: float, unit: str) -> str:
    if not numerator or not denominator:
        return ''
    normalized_unit = str(unit or 'ft').strip().lower()
    if normalized_unit == 'ft':
        return f'{numerator:g}" = {_format_architectural_feet_label(float(denominator))}'
    return f'{numerator:g}" = {denominator:g} {normalized_unit}'


def _normalize_detected_scale_payload(value: Any) -> Dict[str, Any]:
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, dict) else {}
        except Exception:
            return {}
    return {}


def _extract_line_geometry(payload: Dict[str, Any]) -> Dict[str, float] | None:
    candidate = payload.get('line') or payload.get('geometry') or payload.get('fabric_object') or payload.get('object')
    candidates = payload.get('candidates') if isinstance(payload.get('candidates'), list) else None

    if not candidate and candidates:
        valid_candidates = []
        for entry in candidates:
            if not isinstance(entry, dict):
                continue
            x1 = _decimal_to_float(entry.get('x1'))
            y1 = _decimal_to_float(entry.get('y1'))
            x2 = _decimal_to_float(entry.get('x2'))
            y2 = _decimal_to_float(entry.get('y2'))
            pixel_length = ((_decimal_to_float(x2) - _decimal_to_float(x1)) ** 2 + (_decimal_to_float(y2) - _decimal_to_float(y1)) ** 2) ** 0.5
            if pixel_length > 0:
                valid_candidates.append((pixel_length, entry))
        if valid_candidates:
            lengths = sorted(length for length, _ in valid_candidates)
            median = lengths[len(lengths) // 2]
            valid_candidates.sort(key=lambda item: abs(item[0] - median))
            candidate = valid_candidates[0][1]

    if not isinstance(candidate, dict):
        return None

    pdf_points = candidate.get('pdfPoints') if isinstance(candidate.get('pdfPoints'), dict) else None
    source = pdf_points or candidate
    x1 = _decimal_to_float(source.get('x1'))
    y1 = _decimal_to_float(source.get('y1'))
    x2 = _decimal_to_float(source.get('x2'))
    y2 = _decimal_to_float(source.get('y2'))
    if x1 == x2 and y1 == y2:
        return None
    return {'x1': x1, 'y1': y1, 'x2': x2, 'y2': y2}


def _parse_known_length(payload: Dict[str, Any]) -> tuple[float, str]:
    raw_length = payload.get('known_length') or payload.get('real_length') or payload.get('length')
    raw_unit = payload.get('unit') or payload.get('known_unit') or payload.get('real_unit') or 'ft'

    if isinstance(raw_length, str):
        text = raw_length.strip().lower()
        match = re.match(r'^(\d+(?:\.\d+)?)\s*(ft|feet|foot|in|inch|inches|yd|yard|yards|m|meter|meters|mm|millimeter|millimeters|cm|centimeter|centimeters)?$', text)
        if match:
            raw_length = match.group(1)
            if match.group(2):
                raw_unit = match.group(2)

    known_length = _decimal_to_float(raw_length)
    unit_aliases = {
        'feet': 'ft',
        'foot': 'ft',
        'inch': 'in',
        'inches': 'in',
        'yard': 'yd',
        'yards': 'yd',
        'meter': 'm',
        'meters': 'm',
        'millimeter': 'mm',
        'millimeters': 'mm',
        'centimeter': 'cm',
        'centimeters': 'cm',
    }
    normalized_unit = unit_aliases.get(str(raw_unit or 'ft').strip().lower(), str(raw_unit or 'ft').strip().lower())
    if known_length <= 0:
        raise ValueError('Known real-world length must be greater than 0')
    if normalized_unit not in LINEAR_UNIT_VALUES:
        raise ValueError('Unsupported unit. Use ft, in, yd, m, cm, or mm')
    return known_length, normalized_unit


def _line_pixel_length(line: Dict[str, float]) -> float:
    return ((line['x2'] - line['x1']) ** 2 + (line['y2'] - line['y1']) ** 2) ** 0.5


def _calculate_scale_confidence(
    pixel_length: float,
    candidate_count: int = 1,
    consistency_score: float = 1.0,
    known_length: float | None = None,
    unit: str | None = None,
) -> float:
    base = 0.58
    if pixel_length >= 1200:
        base += 0.24
    elif pixel_length >= 800:
        base += 0.20
    elif pixel_length >= 400:
        base += 0.15
    elif pixel_length >= 200:
        base += 0.10
    elif pixel_length >= 100:
        base += 0.06
    else:
        base += 0.02

    if candidate_count > 1:
        base += min(0.06, (candidate_count - 1) * 0.012)

    normalized_known_length = float(known_length or 0)
    normalized_unit = str(unit or '').strip().lower()
    feet_factor = UNIT_TO_FEET.get(normalized_unit)
    if feet_factor and normalized_known_length > 0:
        normalized_known_length_ft = normalized_known_length * feet_factor
        if normalized_known_length_ft >= 20:
            base += 0.06
        elif normalized_known_length_ft >= 10:
            base += 0.04
        elif normalized_known_length_ft >= 3:
            base += 0.02

    consistency_weight = max(0.0, min(consistency_score, 1.0))
    base += (consistency_weight - 0.5) * 0.16

    return round(max(0.4, min(base, 0.99)), 2)


def _calculate_scale_from_line(payload: Dict[str, Any], page_number: int) -> Dict[str, Any]:
    line = _extract_line_geometry(payload)
    if not line:
        raise ValueError('A valid straight line geometry is required for scale detection')

    known_length, unit = _parse_known_length(payload)
    pixel_length = _line_pixel_length(line)
    if pixel_length <= 0:
        raise ValueError('Calibration line length must be greater than 0')

    candidate_lines: List[float] = []
    if isinstance(payload.get('candidates'), list):
        for candidate in payload.get('candidates'):
            if not isinstance(candidate, dict):
                continue
            px_line = _extract_line_geometry({'line': candidate})
            if px_line:
                px_len = _line_pixel_length(px_line)
                if px_len > 0:
                    candidate_lines.append(px_len)

    candidate_count = len(candidate_lines) if candidate_lines else 1
    consistency_score = 1.0
    if len(candidate_lines) >= 2:
        mean = sum(candidate_lines) / len(candidate_lines)
        variance = sum((value - mean) ** 2 for value in candidate_lines) / len(candidate_lines)
        stdev = variance ** 0.5
        coeff_var = (stdev / mean) if mean > 0 else 1
        consistency_score = max(0.0, min(1.0, 1 - coeff_var))

    numerator = 1.0
    denominator = known_length
    confidence = _calculate_scale_confidence(
        pixel_length,
        candidate_count,
        consistency_score=consistency_score,
        known_length=known_length,
        unit=unit,
    )

    return {
        'page_number': page_number,
        'numerator': numerator,
        'denominator': denominator,
        'pixel_length': pixel_length,
        'unit': unit,
        'calibrated': True,
        'scale_label': _format_scale_label(numerator, denominator, unit),
        'confidence_score': confidence,
        'known_length': known_length,
        'line': line,
        'candidate_count': candidate_count,
        'consistency_score': round(consistency_score, 3),
        'candidate_pixel_lengths': [round(value, 3) for value in candidate_lines[:8]],
    }


def _store_detected_scale(cursor, drawing_id: int, result: Dict[str, Any], confirmed: bool = False) -> Dict[str, Any]:
    cursor.execute('SELECT detected_scale FROM drawings WHERE id = %s', (drawing_id,))
    existing_row = cursor.fetchone() or {}
    existing = _normalize_detected_scale_payload(existing_row.get('detected_scale') if isinstance(existing_row, dict) else existing_row[0])
    result_payload = {
        **existing,
        **result,
        'confirmed': bool(confirmed),
        'updated_at': datetime.utcnow().isoformat(),
    }
    cursor.execute(
        'UPDATE drawings SET detected_scale = %s::jsonb WHERE id = %s',
        (json.dumps(result_payload), drawing_id),
    )
    return result_payload


def _upsert_calibration_from_result(cursor, drawing_id: int, project_id: int, user_id: int, result: Dict[str, Any]) -> Dict[str, Any]:
    cal_meta = result.get('cal_meta') or {}
    cursor.execute(
        '''
        INSERT INTO drawing_calibrations (
            drawing_id, project_id, page_number, numerator, denominator,
            pixel_length, unit, calibrated, created_by, created_at, updated_at, cal_meta
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, TRUE, %s, NOW(), NOW(), %s::jsonb)
        ON CONFLICT (drawing_id, page_number) DO UPDATE SET
            project_id = EXCLUDED.project_id,
            numerator = EXCLUDED.numerator,
            denominator = EXCLUDED.denominator,
            pixel_length = EXCLUDED.pixel_length,
            unit = EXCLUDED.unit,
            calibrated = TRUE,
            created_by = EXCLUDED.created_by,
            cal_meta = EXCLUDED.cal_meta,
            updated_at = NOW()
        RETURNING id, drawing_id, project_id, page_number, numerator, denominator,
                  pixel_length, unit, calibrated, created_by, cal_meta, created_at, updated_at
        ''',
        (
            drawing_id,
            project_id,
            int(result['page_number']),
            Decimal(str(result['numerator'])),
            Decimal(str(result['denominator'])),
            Decimal(str(result['pixel_length'])),
            str(result['unit']),
            user_id,
            json.dumps(cal_meta),
        ),
    )
    saved = cursor.fetchone()
    return _serialize_calibration(saved)


def _serialize_takeoff(row: Dict[str, Any]) -> Dict[str, Any]:
    geometry = row.get('geometry') or {}
    return {
        'id': row.get('id'),
        'drawing_id': row.get('drawing_id'),
        'project_id': row.get('project_id'),
        'estimate_id': row.get('estimate_id'),
        'job_cost_code_id': row.get('job_cost_code_id'),
        'type': row.get('type'),
        'quantity': _decimal_to_float(row.get('quantity')),
        'unit': row.get('unit'),
        'description': row.get('description'),
        'geometry': geometry,
        'formula': geometry.get('formula') if isinstance(geometry, dict) else None,
        'color': row.get('color') or '#3b82f6',
        'notes': row.get('notes'),
        'page_number': int(row.get('page_number') or 1),
        'created_by': row.get('created_by'),
        'created_at': _to_iso_date(row.get('created_at')),
        'material_item_code': row.get('material_item_code'),
        'job_cost_code': {
            'id': row.get('job_cost_code_id'),
            'code': row.get('job_cost_code_code'),
            'title': row.get('job_cost_code_title'),
            'base_job_cost_code_id': row.get('base_job_cost_code_id'),
        } if row.get('job_cost_code_id') else None,
    }


def _format_takeoff_quantity(value: Any) -> str:
    try:
        number = float(value or 0)
    except (TypeError, ValueError):
        return '0'
    text = f'{number:.2f}'.rstrip('0').rstrip('.')
    return text or '0'


def _titleize_measurement_type(value: str | None) -> str:
    mapping = {
        'linear': 'Linear',
        'area': 'Area',
        'count': 'Count',
        'volume': 'Volume',
    }
    return mapping.get(str(value or '').strip().lower(), 'Takeoff')


def _is_generic_takeoff_description(description: str | None, takeoff_type: str | None) -> bool:
    text = re.sub(r'\s+', ' ', str(description or '').strip()).lower()
    if not text:
        return True
    generic_values = {
        'takeoff',
        'count takeoff',
        'linear takeoff',
        'area takeoff',
        'volume takeoff',
        f'{str(takeoff_type or "").strip().lower()} takeoff'.strip(),
    }
    return text in generic_values


def _sanitize_item_number_part(value: str | None, fallback: str) -> str:
    token = re.sub(r'[^A-Za-z0-9]+', '-', str(value or '').strip()).strip('-').upper()
    return token[:24] or fallback


def _build_takeoff_estimate_item_payload(item: Dict[str, Any], drawing: Dict[str, Any], sequence: int) -> Dict[str, Any]:
    takeoff_type = str(item.get('type') or '').strip().lower()
    measurement_label = _titleize_measurement_type(takeoff_type)
    quantity_text = _format_takeoff_quantity(item.get('quantity'))
    unit = str(item.get('unit') or '').strip() or 'EA'
    page_number = int(item.get('page_number') or 1)
    sheet_number = str(drawing.get('sheet_number') or 'Drawing').strip() or 'Drawing'
    drawing_title = str(drawing.get('title') or '').strip()
    job_cost_code = str(item.get('job_cost_code_code') or '').strip()
    job_cost_title = str(item.get('job_cost_code_title') or '').strip()
    custom_description = str(item.get('description') or '').strip()

    label_parts = [part for part in [job_cost_title or job_cost_code, measurement_label, sheet_number] if part]
    generated_label = ' · '.join(label_parts) if label_parts else f'{measurement_label} · {sheet_number}'
    description_core = custom_description if not _is_generic_takeoff_description(custom_description, takeoff_type) else generated_label
    description = f'{description_core} · {quantity_text} {unit} · Page {page_number}'
    if drawing_title and drawing_title.lower() not in description.lower():
        description = f'{description} · {drawing_title}'

    item_prefix = _sanitize_item_number_part(job_cost_code or measurement_label, 'TAKEOFF')
    item_number = f'{item_prefix}-P{page_number:02d}-{sequence:03d}'
    planswift_name = generated_label
    planswift_location = f'{sheet_number} / Page {page_number}'
    division = job_cost_code or str(drawing.get('discipline') or '').strip() or 'TAKEOFF'

    return {
        'item_number': item_number,
        'description': description[:255],
        'planswift_name': planswift_name[:255],
        'planswift_location': planswift_location[:255],
        'division': division[:50],
    }


def _resolve_estimate_id(cur, project_id: int) -> int:
    cur.execute(
        '''
        SELECT id
        FROM estimates
        WHERE project_id = %s
        ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
        LIMIT 1
        ''',
        (project_id,),
    )
    row = cur.fetchone()
    if row:
        return int(row['id']) if isinstance(row, dict) else int(row[0])

    estimate_number = f'AUTO-{project_id}-{datetime.utcnow().strftime("%Y%m%d%H%M%S")}'
    title = f'Drawing Takeoff Import {datetime.utcnow().strftime("%Y-%m-%d %H:%M")}'
    cur.execute(
        '''
        INSERT INTO estimates (
            project_id, estimate_number, revision_number, title, estimated_value,
            submission_state, outcome_state, estimate_date, total_with_markup, attachments,
            overall_markup_percent, material_markup_percent, labor_markup_percent,
            subcontractor_markup_percent, equipment_markup_percent, other_markup_percent,
            contingency_percent, overhead_percent, profit_percent, tax_rate_percent
        )
        VALUES (%s, %s, 1, %s, 0, 'DRAFT', 'PENDING', CURRENT_DATE, 0, '[]'::jsonb, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
        RETURNING id
        ''',
        (project_id, estimate_number, title),
    )
    created = cur.fetchone()
    return int(created['id']) if isinstance(created, dict) else int(created[0])


def _to_iso_date(value: Any) -> str | None:
    if value is None:
        return None
    if hasattr(value, 'isoformat'):
        return value.isoformat()
    return str(value)


def _serialize_drawing(row: tuple) -> Dict[str, Any]:
    return {
        'id': row[0],
        'project_id': row[1],
        'sheet_number': row[2],
        'title': row[3],
        'revision': row[4] or '0',
        'discipline': row[5] or 'General',
        'drawing_set': row[6] or 'Current Set',
        'file_path': row[7],
        'status': row[8] or 'Published',
        'date_authorized': _to_iso_date(row[9]),
        'date_received': _to_iso_date(row[10]),
        'uploaded_at': _to_iso_date(row[11]),
        'detected_scale': _normalize_detected_scale_payload(row[12]) if len(row) > 12 else {},
        'takeoff_count': int(row[13] or 0) if len(row) > 13 and row[13] is not None else 0,
    }


# ---------------------------------------------------------------------------
# Drawing-number helpers
# ---------------------------------------------------------------------------

# Canonical construction sheet number: optional discipline letter(s), optional
# separator, numeric part, optional sub-sheet suffix.
# Examples: A101  A-101  A2.1  G-001  S101  M3.01  EC115  FP-201  C1.00
# Matches construction sheet numbers with at least 3 numeric digits (e.g. A-101, S302, M-1001).
# Groups: (1) letter prefix, (2) optional separator [-./], (3) digit body
_DRAWING_NUM_RE = re.compile(
    r'^([A-Z]{1,3})([-.]?)(\d{3,4}(?:[.]\d{1,3})?)$',
    re.IGNORECASE,
)

# More permissive regex used ONLY for PDF page labels (which are authored by
# humans and can be trusted).  Allows 1-4 digits so labels like A-1, A-12,
# A2.1, C3.1 are accepted — formats that would be risky to accept from raw
# OCR text but are correct when embedded directly in the PDF.
_PDF_PAGE_LABEL_RE = re.compile(
    r'^([A-Z]{1,3})([-.]?)(\d{1,4}(?:[.]\d{1,3})?)$',
    re.IGNORECASE,
)


def _is_pdf_page_label(lbl: str) -> bool:
    """Return True if *lbl* looks like a construction sheet number.
    Uses a more permissive regex than _is_drawing_number() because the label
    comes from a trusted PDF source (not OCR) and can have 1-4 digits."""
    return bool(_PDF_PAGE_LABEL_RE.match(lbl.strip()))
# Separator styles for set-consistency detection
_SEP_HYPHEN = 'hyphen'   # A-101
_SEP_NONE   = 'none'    # A101
_SEP_DOT    = 'dot'     # A.101

def _is_drawing_number(candidate: str) -> bool:
    """Return True if *candidate* looks like a construction sheet number with ≥3 digit body."""
    return bool(_DRAWING_NUM_RE.match(candidate.strip()))


def _separator_style(raw: str) -> str:
    """Return the separator style of a drawing number string."""
    m = _DRAWING_NUM_RE.match(raw.strip().upper())
    if not m:
        return _SEP_NONE
    sep = m.group(2)
    if sep == '-': return _SEP_HYPHEN
    if sep == '.': return _SEP_DOT
    return _SEP_NONE


def _normalise_drawing_number(raw: str, force_sep: str | None = None) -> str:
    """Normalise to uppercase.  If *force_sep* is given ('hyphen'/'none'/'dot')
    apply that separator style (used for set-consistency)."""
    raw = raw.strip().upper()
    # Try strict regex first, then permissive (for short-form page labels)
    m = _DRAWING_NUM_RE.match(raw) or _PDF_PAGE_LABEL_RE.match(raw)
    if not m:
        return raw
    letters, _, digits = m.group(1), m.group(2), m.group(3)
    sep = force_sep or _SEP_HYPHEN  # default to hyphen
    if sep == _SEP_HYPHEN: return f'{letters}-{digits}'
    if sep == _SEP_DOT:    return f'{letters}.{digits}'
    return f'{letters}{digits}'


def _infer_set_format(confirmed: list[str]) -> dict:
    """Given a list of confirmed sheet numbers from a drawing set, infer the
    dominant separator style and digit count so we can validate later sheets.
    Returns a dict with keys: 'sep_style', 'digit_len' (None = mixed/unknown)."""
    sep_counts: dict[str, int] = {_SEP_HYPHEN: 0, _SEP_NONE: 0, _SEP_DOT: 0}
    digit_lens: dict[int, int] = {}
    for sn in confirmed:
        m = _DRAWING_NUM_RE.match(sn.strip().upper())
        if not m:
            continue
        sep = m.group(2)
        style = _SEP_HYPHEN if sep == '-' else (_SEP_DOT if sep == '.' else _SEP_NONE)
        sep_counts[style] += 1
        dlen = len(m.group(3).split('.')[0])  # integer digit count only
        digit_lens[dlen] = digit_lens.get(dlen, 0) + 1
    dominant_sep = max(sep_counts, key=lambda k: sep_counts[k])
    dominant_dlen = max(digit_lens, key=lambda k: digit_lens[k]) if digit_lens else None
    return {'sep_style': dominant_sep, 'digit_len': dominant_dlen}


def _matches_set_format(candidate: str, fmt: dict) -> bool:
    """Return True if *candidate* is compatible with the inferred set format."""
    if not fmt or not fmt.get('digit_len'):
        return True  # format not yet known – accept anything
    m = _DRAWING_NUM_RE.match(candidate.strip().upper())
    if not m:
        return False
    sep = m.group(2)
    style = _SEP_HYPHEN if sep == '-' else (_SEP_DOT if sep == '.' else _SEP_NONE)
    dlen = len(m.group(3).split('.')[0])
    # Both separator AND digit-length must agree
    return style == fmt['sep_style'] and dlen == fmt['digit_len']


def _extract_index_sheet_numbers(page_pdf_path: 'Path') -> 'dict[str, str]':
    """Scan a single page PDF for a drawing index table.
    Returns an ordered dict {sheet_number: title} if the page looks like an
    index (≥4 distinct drawing numbers found), otherwise returns {}.

    Title lookup strategy (handles both same-line and next-line layouts):
      • If text follows the sheet number on the same line → use it.
      • If the same line is bare (just the number) → check the next 1-2
        non-empty lines that do NOT themselves start a new drawing number.
    Handles both native PDF text and OCR via fitz."""
    try:
        import fitz  # type: ignore
        with fitz.open(str(page_pdf_path)) as doc:
            if doc.page_count < 1:
                return {}
            page = doc.load_page(0)
            # 'blocks' gives reading-order fragments better than 'text' for tables
            text = page.get_text('text') or ''
        pat = re.compile(r'^\s*([A-Z]{1,3}[-.]?\d{3,4}(?:[.]\d{1,3})?)\s*(.*)', re.IGNORECASE)
        _NOISE = re.compile(r'\s+(?:NTS|[0-9]+\s*OF\s*[0-9]+|REV\.?\s*\w)\s*$', re.IGNORECASE)

        lines = text.split('\n')
        # sn_upper → (line_index, canonical_sn, title_str)
        seen: 'dict[str, tuple[int, str, str]]' = {}

        for i, line in enumerate(lines):
            m = pat.match(line)
            if not m:
                continue
            raw = m.group(1).upper()
            if not _is_drawing_number(raw) or raw in seen:
                continue

            # Candidate title from the same line (after the sheet number)
            inline = m.group(2).strip(' \t-|:')

            if inline:
                title = _NOISE.sub('', inline).strip()
            else:
                # Title may be on the next non-empty line(s) if the index is
                # formatted as two columns rendered as alternating lines
                title_parts: list[str] = []
                for j in range(i + 1, min(i + 3, len(lines))):
                    nxt = lines[j].strip()
                    if not nxt:
                        continue
                    # Stop if this line is another sheet number
                    if pat.match(nxt):
                        break
                    title_parts.append(nxt)
                    break  # take at most one continuation line
                title = _NOISE.sub('', ' '.join(title_parts)).strip()

            seen[raw] = (i, m.group(1), title)

        ordered = {raw: info[2] for raw, info in sorted(seen.items(), key=lambda kv: kv[1][0])}
        # Only trust as an index if we found several distinct numbers
        return ordered if len(ordered) >= 4 else {}
    except Exception:
        return {}


def _snap_to_index(candidate: str, index_map: 'dict[str, str]') -> 'tuple[str, str | None]':
    """Given an OCR'd *candidate* sheet number and the authoritative *index_map*
    (sheet_number → title) extracted from the drawing index, return
    (best_sheet_number, title_or_None).

    Strategy (in priority order):
    1. Exact match → return (candidate, title_from_index).
    2. Prefix match + nearest integer digit value within ±6  
       (catches OCR confusions: 0↔6, 1↔7, 5↔9, 3↔8, etc.)  
       If exactly ONE index entry qualifies → snap to it and return its title.
    3. No correction possible → return (candidate, None).
    """
    if not index_map:
        return candidate, None

    index_numbers = list(index_map.keys())

    # Normalise to uppercase for comparison
    cand_up = candidate.strip().upper()

    # 1. Exact match (after normalisation)
    for sn in index_numbers:
        if sn.upper() == cand_up:
            title = index_map[sn] or None
            return sn, title

    # Parse candidate
    m = _DRAWING_NUM_RE.match(cand_up)
    if not m:
        return candidate, None
    cand_prefix = m.group(1)           # e.g. 'A'
    cand_digits_str = m.group(3).split('.')[0]  # e.g. '105'
    try:
        cand_int = int(cand_digits_str)
    except ValueError:
        return candidate, None

    # 2. Find index entries with same letter prefix within ±6 of candidate integer
    same_prefix: list[tuple[int, str]] = []  # (abs_diff, sn)
    for sn in index_numbers:
        im = _DRAWING_NUM_RE.match(sn.strip().upper())
        if not im:
            continue
        if im.group(1) != cand_prefix:
            continue
        try:
            idx_int = int(im.group(3).split('.')[0])
        except ValueError:
            continue
        diff = abs(idx_int - cand_int)
        if diff <= 6:  # OCR tolerance window
            same_prefix.append((diff, sn))

    if len(same_prefix) == 1:
        snapped = same_prefix[0][1]
        return snapped, index_map.get(snapped) or None
    elif len(same_prefix) > 1:
        same_prefix.sort(key=lambda t: t[0])
        if same_prefix[0][0] < same_prefix[1][0]:
            snapped = same_prefix[0][1]
            return snapped, index_map.get(snapped) or None

    return candidate, None  # no confident correction


def _extract_pdf_page_labels(pdf_path: Path) -> list[str]:
    """Return PDF page-label strings (e.g. ["A-101", "A-102", …]) if the file
    embeds them, otherwise an empty list.  The returned list is always exactly
    ``doc.page_count`` long so callers can index it directly by page number.
    Requires PyMuPDF."""
    try:
        import fitz  # type: ignore
        with fitz.open(str(pdf_path)) as doc:
            # page_labels is a list of dicts; each has a 'startpage' and 'prefix'
            raw_labels = doc.get_page_labels() or []
            if not raw_labels:
                return []
            n = doc.page_count
            labels: list[str] = []
            # Expand label rules to per-page strings.
            # PyMuPDF >= 1.23 exposes doc.pagelabel(i).
            if hasattr(doc, 'pagelabel'):
                for i in range(n):
                    try:
                        lbl = doc.pagelabel(i)
                        # IMPORTANT: always append even if empty so the list
                        # stays page-count aligned.
                        labels.append(lbl.strip() if lbl else '')
                    except Exception:
                        labels.append('')
                # If pagelabel() gave us a shorter list than expected (old bug
                # in some PyMuPDF builds), pad and fall through to manual path.
                if len(labels) < n:
                    labels = []
            if not labels:
                # Older PyMuPDF or pagelabel() unavailable: expand label
                # rules manually using the PDF page-numbering spec.
                label_rules = sorted(raw_labels, key=lambda r: r.get('startpage', 0))
                for i in range(n):
                    rule = None
                    for r in label_rules:
                        if r.get('startpage', 0) <= i:
                            rule = r
                        # Do NOT break early — we want the last rule whose
                        # startpage ≤ i, so keep scanning.
                    if rule:
                        prefix = rule.get('prefix', '') or ''
                        num_style = (rule.get('style', '') or '').upper()
                        start = rule.get('firstpagenum', 1) or 1
                        offset = i - rule.get('startpage', 0)
                        if num_style in ('D', 'A', 'R', 'r'.upper(), 'r'):
                            labels.append(f'{prefix}{start + offset}')
                        elif prefix:
                            labels.append(f'{prefix}{start + offset}')
                        else:
                            labels.append(str(start + offset))
                    else:
                        labels.append('')
            return labels
    except Exception:
        return []


def _strip_rtl(text: str) -> str:
    """Remove Unicode left/right override and direction marks (common in Word-export PDFs)."""
    return re.sub(r'[\u202a-\u202e\u200e\u200f\u2066-\u2069]', '', text).strip()


def _scan_title_block_for_title(pdf_path: Path, sheet_number: str | None = None,
                                 page_index: int = 0) -> str | None:
    """Extract the drawing TITLE from the title-block footer using spatial analysis.

    Key insight from real-world construction PDFs:
    - All text in spec/drawing PDFs is often the same font size (10pt body) so
      font-size ranking does NOT work.
    - The title block footer always sits in the BOTTOM strip of the page
      (y > 82% of height for letter/ARCH pages).
    - Within that footer row, the drawing TITLE is on the RIGHT side
      (x > 38% of page width) while project name / firm / date are on the LEFT.
    - 'rawdict' mode returns empty span text for some PDFs; 'dict' mode works.

    Strategy:
    1. Crop bottom 18% of page, right 62% — the title-block footer title cell.
    2. Collect line-level text (joining per-line spans, stripping RTL marks).
    3. Filter metadata (doc-phase strings, dates, CSI numbers, etc.).
    4. Prefer ALL-CAPS candidates (most drawing titles are uppercase).
    5. Fall back to wider bottom half if nothing found.
    """
    _TITLE_SKIP = re.compile(
        r'^(?:'
        r'[A-Z]{1,3}[-.]?\d[\d.\-]*'                      # drawing sheet numbers
        r'|\d{5,6}\s*[-–]\s*\d+'                           # CSI spec section numbers (081100-7)
        r'|\d{1,2}[/\-\.]\d{1,2}[/\-\.]\d{2,4}'           # dates
        r'|(?:\d+\s*%\s*)?construction\s+doc\w*'           # "100% Construction Documents"
        r'|(?:schematic|design\s+dev|permit|bid\s+set|for\s+construction|for\s+review)'
        r'|(?:scale|rev(?:ision)?|date|drawn\s*by?|checked\s*by?|approved\s*by?'
        r'|project\s*no\.?|job\s*no\.?|sheet\s*no\.?|dwg\s*no\.?|north|copyright'
        r'|notes?:?|see\s+(?:sheet|plan|detail).*|typ(?:ical)?\.?|n\.t\.s\.?)'  # see-sheet with trailing ref
        r'|\d+\s+of\s+\d+'                                 # "1 OF 50"
        r'|NTS|NOT\s+TO\s+SCALE'
        r'|match\s*line.*'                                  # MATCH LINE A1/EP110
        r'|scale\s*[:=].*'                                  # "SCALE: 1/4"=1'-0""
        r'|\d+/\d+["\']?\s*=\s*\d+.*'                     # bare scale "1/4" = 1'-0""
        r'|\d+\.?\s+[A-Z].*'                               # numbered notes "2. PROVIDE..."
        r'|www\..+'                                         # website URLs
        r'|[A-Za-z0-9]+\.[A-Za-z]{2,3}\.[A-Za-z]{2,3}'   # domain-like strings
        r'|\d+[\'\"]?\s*[-–]\s*\d+.*[\'\"]'               # dimensions: 14'-10 1/4", 11'-5"
        r'|(?:must\s+be|shall\s+be|spacing\s+between|'     # legal/spec prefix phrases
        r'any\s+(?:federal|state|local)|all\s+(?:federal|state)).*'
        r"|[A-Z][a-z].{15,}\.(?:\s*)$"                    # mixed-case sentences ending in period
        r'|(?-i:[a-z].*)'                                   # lowercase-start = OCR fragment (case-sensitive)
        r'|[^A-Za-z0-9(].*'                                 # starts with punctuation/symbol = fragment
        r'|\d+\.\d+[°░%]?$'                                 # pure numeric coordinate / bearing / percentage
        r')$',
        re.IGNORECASE,
    )

    def _collect_line_texts(page: 'fitz.Page', clip: 'fitz.Rect') -> 'list[tuple[float, float, str]]':
        """Return list of (x_start, y_mid, text) for each non-empty line in clip using dict mode."""
        result = []
        raw = page.get_text('dict', clip=clip) or {}
        for blk in raw.get('blocks', []):
            for line in blk.get('lines', []):
                parts = [_strip_rtl(sp.get('text', '')) for sp in line.get('spans', [])]
                joined = ' '.join(p for p in parts if p).strip()
                joined = re.sub(r'\s{2,}', ' ', joined)
                if not joined:
                    continue
                bb = line.get('bbox', (0, 0, 0, 0))
                result.append((bb[0], (bb[1] + bb[3]) / 2, joined))
        return result

    try:
        import fitz  # type: ignore
        with fitz.open(str(pdf_path)) as doc:
            page = doc.load_page(page_index)
            rect = page.rect
            page_w, page_h = rect.width, rect.height

            # ── Pass 1: Bottom title-block strip, right side ──────────────
            clip1 = fitz.Rect(page_w * 0.38, page_h * 0.82, page_w, page_h)
            lines1 = _collect_line_texts(page, clip1)

            candidates: list[str] = []
            for x, y, text in lines1:
                if len(text) < 5:
                    continue
                clean = _strip_rtl(text)
                if _TITLE_SKIP.match(clean):
                    continue
                # Skip short alphanumeric codes
                if re.fullmatch(r'[A-Z0-9\s\-./]{1,12}', clean):
                    continue
                candidates.append(clean)

            if candidates:
                # Rank: (1) multi-word ALL-CAPS preferred (most drawing titles are CAPS phrases),
                # (2) then single-word ALL-CAPS, (3) then longest
                def _title_rank(s: str) -> tuple:
                    word_count = len(s.split())
                    caps_ratio = sum(1 for ch in s if ch.isupper()) / max(len(s), 1)
                    is_caps = caps_ratio > 0.55
                    return (-int(is_caps and word_count >= 2), -int(is_caps), -word_count, -len(s))
                candidates.sort(key=_title_rank)
                # Require multi-word strings in the tight strip; skip single-word labels
                multi = [c for c in candidates if len(c.split()) >= 2]
                pick = (multi or candidates)[0]
                if len(pick) > 5 and not pick.replace(' ', '').isdigit():
                    return pick[:120]

            # ── Pass 2: Wider bottom half, right side ─────────────────────
            clip2 = fitz.Rect(page_w * 0.38, page_h * 0.55, page_w, page_h)
            lines2 = _collect_line_texts(page, clip2)

            candidates2: list[str] = []
            for x, y, text in lines2:
                if len(text) < 5:
                    continue
                clean = _strip_rtl(text)
                if _TITLE_SKIP.match(clean):
                    continue
                if re.fullmatch(r'[A-Z0-9\s\-./]{1,12}', clean):
                    continue
                # Skip long mixed-case lines (body text, not titles)
                if len(clean) > 65 and not (sum(1 for ch in clean if ch.isupper()) / len(clean) > 0.55):
                    continue
                candidates2.append(clean)

            if candidates2:
                def _title_rank2(s: str) -> tuple:
                    word_count = len(s.split())
                    caps_ratio = sum(1 for ch in s if ch.isupper()) / max(len(s), 1)
                    is_caps = caps_ratio > 0.55
                    return (-int(is_caps and word_count >= 2), -int(is_caps), -len(s))
                candidates2.sort(key=_title_rank2)
                pick2 = candidates2[0]
                if len(pick2) > 5 and not pick2.replace(' ', '').isdigit():
                    return pick2[:120]

    except Exception:
        pass
    return None


def _scan_title_block_corner(pdf_path: Path, page_index: int = 0, dpi: int = 150,
                              set_fmt: dict | None = None) -> str | None:
    """Extract text from the bottom-right title-block region and return the best
    drawing-number candidate.  Tries three progressively wider crops so that
    unusual title-block layouts are still captured.

    If *set_fmt* is provided (from _infer_set_format) the result is validated
    against the established set format before being returned.
    """
    try:
        import fitz  # type: ignore
        with fitz.open(str(pdf_path)) as doc:
            page = doc.load_page(page_index)
            rect = page.rect
            # Three crops: tight → medium → wide, all anchored to bottom-right
            crops = [
                fitz.Rect(rect.width * 0.65, rect.height * 0.75, rect.width, rect.height),  # tight
                fitz.Rect(rect.width * 0.50, rect.height * 0.65, rect.width, rect.height),  # medium
                fitz.Rect(rect.width * 0.35, rect.height * 0.55, rect.width, rect.height),  # wide
            ]
            for clip in crops:
                corner_text = page.get_text('text', clip=clip) or ''
                # Pass 1: exact line match
                for line in corner_text.split('\n'):
                    line = line.strip()
                    if _is_drawing_number(line):
                        sn = _normalise_drawing_number(line)
                        if not set_fmt or _matches_set_format(sn, set_fmt):
                            return sn
                # Pass 2: regex within any line
                for line in corner_text.split('\n'):
                    m = re.search(r'\b([A-Z]{1,3}[-.]?\d{3,4}(?:[.]\d{1,3})?)\b', line, re.IGNORECASE)
                    if m and _is_drawing_number(m.group(1)):
                        sn = _normalise_drawing_number(m.group(1))
                        if not set_fmt or _matches_set_format(sn, set_fmt):
                            return sn
    except Exception:
        pass
    return None


def _extract_sheet_number(filename: str) -> str:
    """Last-resort: derive a sheet number from the filename."""
    base = Path(filename).stem
    # Try the first token as a drawing number
    token = re.split(r'[\s_-]+', base)[0].upper()
    if _is_drawing_number(token):
        return _normalise_drawing_number(token)
    return token[:50] or base[:50]


def _resolve_pdf_thumbnail(file_path: Path) -> bytes | None:
    """Best-effort thumbnail generation. Uses PyMuPDF if available; otherwise None."""
    try:
        import fitz  # type: ignore

        with fitz.open(file_path) as doc:
            if doc.page_count < 1:
                return None
            page = doc.load_page(0)
            pix = page.get_pixmap(matrix=fitz.Matrix(0.45, 0.45), alpha=False)
            return pix.tobytes('png')
    except Exception:
        return None


def _svg_placeholder(sheet_number: str, title: str) -> str:
    safe_sheet = (sheet_number or 'SHEET').replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    safe_title = (title or 'Drawing Preview').replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="420" height="300" viewBox="0 0 420 300">
  <defs>
    <linearGradient id="g" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0%" stop-color="#F8FAFC"/>
      <stop offset="100%" stop-color="#E2E8F0"/>
    </linearGradient>
  </defs>
  <rect width="420" height="300" fill="url(#g)"/>
  <rect x="24" y="22" width="372" height="256" rx="10" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="40" y="64" font-family="Inter, Arial, sans-serif" font-size="24" font-weight="700" fill="#0F172A">{safe_sheet}</text>
  <text x="40" y="96" font-family="Inter, Arial, sans-serif" font-size="13" fill="#334155">{safe_title[:54]}</text>
  <rect x="40" y="122" width="340" height="2" fill="#E2E8F0"/>
  <rect x="40" y="140" width="150" height="10" rx="4" fill="#E2E8F0"/>
  <rect x="40" y="160" width="220" height="10" rx="4" fill="#E2E8F0"/>
  <rect x="40" y="180" width="180" height="10" rx="4" fill="#E2E8F0"/>
  <text x="40" y="245" font-family="Inter, Arial, sans-serif" font-size="12" fill="#64748B">Preview unavailable • PDF thumbnail fallback</text>
</svg>'''


def _get_pdf_page_count(pdf_path: Path) -> int:
    import fitz  # type: ignore

    with fitz.open(pdf_path) as doc:
        return int(doc.page_count or 0)


def _split_pdf_pages(pdf_path: Path, output_dir: Path) -> List[Path]:
    import fitz  # type: ignore

    output_dir.mkdir(parents=True, exist_ok=True)
    created: List[Path] = []

    with fitz.open(pdf_path) as src:
        for index in range(src.page_count):
            out_doc = fitz.open()
            out_doc.insert_pdf(src, from_page=index, to_page=index)
            out_file = output_dir / f'page_{index + 1}.pdf'
            out_doc.save(out_file)
            out_doc.close()
            created.append(out_file)

    return created


# ---------------------------------------------------------------------------
# Drawing-set import helpers
# ---------------------------------------------------------------------------

_DISCIPLINE_PREFIX_MAP: Dict[str, str] = {
    'A': 'Architectural',
    'G': 'General',
    'S': 'Structural',
    'M': 'Mechanical',
    'E': 'Electrical',
    'P': 'Plumbing',
    'F': 'Fire Protection',
    'C': 'Civil',
    'L': 'Landscape',
    'I': 'Interior',
    'T': 'Telecommunications',
}

_VALID_DISCIPLINES = set(_DISCIPLINE_PREFIX_MAP.values())


def _render_page_to_png(pdf_path: Path, page_index: int = 0, dpi: int = 150) -> bytes:
    """Render one page of a PDF to PNG bytes at the given DPI."""
    import fitz  # type: ignore
    with fitz.open(pdf_path) as doc:
        page = doc.load_page(page_index)
        mat = fitz.Matrix(dpi / 72, dpi / 72)
        pix = page.get_pixmap(matrix=mat, alpha=False)
        return pix.tobytes('png')


def _extract_text_from_page(pdf_path: Path, page_index: int = 0) -> str:
    """Extract raw text from a single PDF page."""
    import fitz  # type: ignore
    with fitz.open(pdf_path) as doc:
        page = doc.load_page(page_index)
        return page.get_text('text') or ''


def _parse_title_block_regex(filename: str, text: str, pdf_path: Path | None = None,
                              page_label: str | None = None,
                              set_fmt: dict | None = None) -> Dict[str, Any]:
    """Extract sheet metadata using a 4-tier priority chain:

    1. PDF page label  – most reliable when present (e.g. "A-101")
    2. Corner OCR      – bottom-right title-block region (3 crop widths)
    3. Full-page text  – regex requiring ≥3 digit body
    4. Filename stem   – last resort

    If *set_fmt* is provided each tier's result is checked against the
    established drawing-set format (separator style + digit count).  A
    candidate that doesn't match the set format is demoted so the next
    tier is tried.
    """
    stem = Path(filename).stem
    sheet_number: str | None = None
    parse_method_detail = 'regex'
    force_sep = (set_fmt or {}).get('sep_style')  # may be None

    # ── Tier 1: PDF page label ───────────────────────────────────────────
    if page_label and _is_pdf_page_label(page_label):
        candidate = _normalise_drawing_number(page_label, force_sep)
        if not set_fmt or _matches_set_format(candidate, set_fmt):
            sheet_number = candidate
            parse_method_detail = 'page_label'

    # ── Tier 2: Corner OCR (title-block region, 3 crop widths) ──────────
    if not sheet_number and pdf_path and pdf_path.exists():
        corner_hit = _scan_title_block_corner(pdf_path, set_fmt=set_fmt)
        if corner_hit:
            sheet_number = _normalise_drawing_number(corner_hit, force_sep)
            parse_method_detail = 'corner_ocr'

    # ── Tier 3: Filename stem or line-start text only (NOT embedded body text) ──
    if not sheet_number:
        pat3 = r'\b([A-Z]{1,3}[-.]?\d{3,4}(?:[.]\d{1,3})?)\b'
        # Only search the filename stem – do NOT search body text because
        # product model numbers (Hubbell CS1221, etc.) match the regex but
        # are not drawing numbers.
        for src in (stem.upper(),):
            m = re.search(pat3, src, re.IGNORECASE)
            if m and _is_drawing_number(m.group(1)):
                candidate = _normalise_drawing_number(m.group(1), force_sep)
                if not set_fmt or _matches_set_format(candidate, set_fmt):
                    sheet_number = candidate
                    parse_method_detail = 'stem'
                    break
        # Secondary: search only the VERY FIRST LINE of text (often the title
        # block footer rendered first) but only if it starts a line cleanly.
        if not sheet_number:
            first_lines = [ln.strip() for ln in _strip_rtl(text).split('\n') if ln.strip()][:6]
            for ln in first_lines:
                m = re.match(r'^([A-Z]{1,3}[-.]?\d{3,4}(?:[.]\d{1,3})?)\s*$', ln, re.IGNORECASE)
                if m and _is_drawing_number(m.group(1)):
                    candidate = _normalise_drawing_number(m.group(1), force_sep)
                    if not set_fmt or _matches_set_format(candidate, set_fmt):
                        sheet_number = candidate
                        parse_method_detail = 'text_line_start'
                        break

    # ── Tier 4: Filename fallback ────────────────────────────────────────
    if not sheet_number:
        sheet_number = _extract_sheet_number(filename)

    # Discipline from prefix
    discipline = 'General'
    prefix_m = re.match(r'^([A-Z]{1,2})', sheet_number or '')
    if prefix_m:
        discipline = _DISCIPLINE_PREFIX_MAP.get(prefix_m.group(1), 'General')

    # Title — multi-strategy, best-wins
    # Strategy 1: Spatial extraction from the title-block footer (bottom-right)
    title: str | None = None
    title_method = 'none'
    if pdf_path and pdf_path.exists():
        title = _scan_title_block_for_title(pdf_path, sheet_number=sheet_number)
        if title:
            title_method = 'corner_spatial'

    # Strategy 2: Text-based search near the sheet-number position
    if not title:
        clean_text = _strip_rtl(text)
        lines = [ln.strip() for ln in clean_text.split('\n') if ln.strip()]
        _sheet_pos = -1
        if sheet_number:
            for _i, _ln in enumerate(lines):
                if sheet_number.upper() in _ln.upper():
                    _sheet_pos = _i
                    break
        _search_lines = lines[max(0, _sheet_pos - 3): _sheet_pos + 8] if _sheet_pos >= 0 else lines[:40]
        _skip = re.compile(
            r'^(?:[A-Z]{1,3}[-.]?\d[\d.\-]*'
            r'|\d{1,2}[/\-\.]\d{1,2}[/\-\.]\d{2,4}'             # dates with any separator
            r'|(?:scale|rev(?:ision)?|date|drawn|checked|approved|project\s+no|contract\s+no'
            r'|file\s+no|job\s+no|sheet\s+no|drawing\s+no|dwg\s+no)'
            r'|\d+\s+of\s+\d+'
            r'|(?:\d+\s*%\s*)?(?:construction\s+doc\w*|cd\b|permit|bid\s+set|for\s+(?:review|construction))'
            r'|(?:must\s+be|shall\s+be|spacing\s+between).*'        # legal/spec notices
            r'|NTS|NOT\s+TO\s+SCALE'
            r'|scale\s*[:=].*'                                       # scale labels
            r'|\d+/\d+["\']?\s*=\s*\d+.*'                          # bare scale fractions "1/4" = 1'-0""
            r'|\d+[\'\"]?\s*[-–]\s*\d+.*[\'\"]'                     # dimensions
            r'|match\s*line.*'                                        # matchline references
            r'|see\s+(?:sheet|plan|detail).*'                        # see-sheet references
            r'|\d+\.?\s+[A-Z].*'                                    # numbered notes "1. PROVIDE"
            r'|(?-i:[a-z].*)'                                         # lowercase-start = OCR fragment (case-sensitive)
            r')$',
            re.IGNORECASE,
        )
        # Skip very long ALL-CAPS lines in the first position — likely project name
        for _ln in _search_lines:
            if (len(_ln) > 6
                    and not _skip.match(_ln)
                    and not re.fullmatch(r'[A-Z]{1,3}[-.]?\d[\d.\-]*', _ln)
                    # Don't grab very long ALL-CAPS lines at the start (project name)
                    and not (len(_ln) > 35 and _ln.isupper() and _sheet_pos == -1 and _search_lines.index(_ln) == 0)):
                title = _ln[:120]
                title_method = 'text_near_sn'
                break
        if not title:
            for ln in lines[:30]:
                if (len(ln) > 6
                        and not _skip.match(ln)
                        and not re.fullmatch(r'[A-Z]{1,3}[-.]?\d[\d.\-]*', ln)
                        and not (len(ln) > 35 and ln.isupper() and lines.index(ln) == 0)):
                    title = ln[:120]
                    title_method = 'text_first_line'
                    break

    if not title:
        title = stem
        title_method = 'filename'

    rev_m = re.search(r'REV(?:ISION)?[\s.:]+([A-Z0-9]+)', text[:1500], re.IGNORECASE)
    revision = rev_m.group(1) if rev_m else '0'

    scale_m = re.search(
        r'(?:SCALE\s*:?\s*)?((?:\d+/\d+|1/\d+)"\s*=\s*1\'-0"|NTS|NOT\s+TO\s+SCALE|1:\s*\d+)',
        text[:1500], re.IGNORECASE,
    )
    scale = scale_m.group(0).strip() if scale_m else None

    return {
        'sheet_number': sheet_number,
        'sheet_title': title,
        'discipline': discipline,
        'revision': revision,
        'scale': scale,
        'issued_date': None,
        'parse_method': f'{parse_method_detail}+title:{title_method}',
    }



def _parse_title_block_with_ai(png_bytes: bytes, filename: str, fallback_text: str,
                                pdf_path: Path | None = None,
                                page_label: str | None = None,
                                set_fmt: dict | None = None) -> Dict[str, Any]:
    """Call Local Llama 4 Scout (vision) to extract title-block metadata.
    Falls back to regex (which already applies page-label / corner-OCR) on any
    failure or if AI is unreachable.
    """
    import base64
    try:
        from openai import OpenAI  # type: ignore

        local_url = os.getenv('LOCAL_LLM_BASE_URL', 'http://127.0.0.1:8000/v1').rstrip('/')
        local_key = os.getenv('LOCAL_LLM_API_KEY', 'sk-no-key-required')
        local_model = os.getenv('LOCAL_LLM_MODEL', 'llama-4-scout')

        client = OpenAI(base_url=local_url, api_key=local_key, timeout=8.0)
        b64 = base64.b64encode(png_bytes).decode('utf-8')

        response = client.chat.completions.create(
            model=local_model,
            messages=[{
                'role': 'system',
                'content': (
                    'You are a construction drawing title-block parser. '
                    'Extract ONLY the requested fields. '
                    'Respond with a single JSON object, no markdown, no explanation.'
                ),
            }, {
                'role': 'user',
                'content': [
                    {'type': 'image_url', 'image_url': {'url': f'data:image/png;base64,{b64}'}},
                    {'type': 'text', 'text': (
                        'Look at this construction drawing image. '
                        'Find the title block (usually bottom-right corner). '
                        'Return ONLY this JSON with values filled in:\n'
                        '{"sheet_number":"","sheet_title":"","discipline":"","revision":"0","scale":"","issued_date":null}\n\n'
                        'Rules:\n'
                        '- sheet_number: e.g. A2.1, G-001, S-101\n'
                        '- discipline: exactly one of: Architectural, Interior, Structural, Mechanical, '
                        'Electrical, Plumbing, Fire Protection, Civil, Landscape, Telecommunications, General\n'
                        '- revision: just the number or letter, default "0"\n'
                        '- scale: e.g. 1/8"=1\'-0" or NTS; empty string if not visible\n'
                        '- issued_date: ISO date string or null'
                    )},
                ],
            }],
            max_tokens=300,
            temperature=0.0,
        )
        raw = (response.choices[0].message.content or '').strip()
        json_m = re.search(r'\{[^{}]+\}', raw, re.DOTALL)
        if json_m:
            parsed = json.loads(json_m.group(0))
            sn = str(parsed.get('sheet_number') or '').strip().upper()
            if sn:
                # Prefer a verified page-label or corner-OCR result over the
                # AI value if the AI produced something that doesn't look like
                # a standard drawing number.
                if not _is_drawing_number(sn):
                    # Try regex path which already handles page_label + corner OCR
                    regex_result = _parse_title_block_regex(
                        filename, fallback_text, pdf_path=pdf_path, page_label=page_label, set_fmt=set_fmt
                    )
                    if regex_result.get('parse_method') in ('page_label', 'corner_ocr'):
                        return regex_result
                else:
                    sn = _normalise_drawing_number(sn)

                # If we have a page label and it's more canonical, prefer it
                if page_label and _is_pdf_page_label(page_label):
                    sn = _normalise_drawing_number(page_label)

                disc = str(parsed.get('discipline') or '').strip()
                if disc not in _VALID_DISCIPLINES:
                    disc = 'General'
                return {
                    'sheet_number': sn[:50],
                    'sheet_title': str(parsed.get('sheet_title') or '')[:200],
                    'discipline': disc,
                    'revision': str(parsed.get('revision') or '0')[:20],
                    'scale': str(parsed.get('scale') or '') or None,
                    'issued_date': parsed.get('issued_date'),
                    'parse_method': 'ai',
                }
    except Exception:
        pass  # silently fall through to regex

    return _parse_title_block_regex(filename, fallback_text, pdf_path=pdf_path, page_label=page_label, set_fmt=set_fmt)


# ---------------------------------------------------------------------------


def _get_drawing_context(cur, drawing_id: int) -> Dict[str, Any] | None:
    cur.execute(
        '''
        SELECT id, project_id, sheet_number, title, revision, discipline, drawing_set, detected_scale
        FROM drawings
        WHERE id = %s
        ''',
        (drawing_id,),
    )
    return cur.fetchone()


@drawings_bp.route('/api/projects/<int:project_id>/drawings', methods=['GET'])
@token_required
def list_project_drawings(current_user_id, current_email, project_id: int):
    conn = None
    try:
        search = (request.args.get('search') or '').strip()
        discipline = (request.args.get('discipline') or '').strip()
        drawing_set = (request.args.get('drawing_set') or '').strip()
        status = (request.args.get('status') or '').strip()

        query = '''
            SELECT d.id, d.project_id, d.sheet_number, d.title, d.revision, d.discipline,
                     d.drawing_set, d.file_path, d.status, d.date_authorized, d.date_received, d.uploaded_at, d.detected_scale,
                     COALESCE(tc.takeoff_count, 0) AS takeoff_count
            FROM drawings d
            LEFT JOIN (
                SELECT drawing_id, COUNT(*)::int AS takeoff_count
                FROM takeoff_items
                GROUP BY drawing_id
            ) tc ON tc.drawing_id = d.id
            WHERE d.project_id = %s
        '''
        params: List[Any] = [project_id]

        if search:
            query += ' AND (sheet_number ILIKE %s OR COALESCE(title, \'\') ILIKE %s)'
            s = f'%{search}%'
            params.extend([s, s])
        if discipline:
            query += ' AND COALESCE(discipline, \'\') = %s'
            params.append(discipline)
        if drawing_set:
            query += ' AND COALESCE(drawing_set, \'\') = %s'
            params.append(drawing_set)
        if status:
            query += ' AND COALESCE(status, \'Published\') = %s'
            params.append(status)

        query += ' ORDER BY UPPER(COALESCE(discipline, \'General\')), UPPER(sheet_number), uploaded_at DESC'

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(query, tuple(params))
            rows = [_serialize_drawing(r) for r in cur.fetchall()]

        for row in rows:
            row['viewer_url'] = f"/api/drawings/{row['id']}/viewer"
            row['thumbnail_url'] = f"/api/drawings/{row['id']}/thumbnail"

        return jsonify({'success': True, 'data': rows, 'count': len(rows)}), 200
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# Apply Index CSV  –  POST /api/projects/<project_id>/drawings/apply-index
# ---------------------------------------------------------------------------
# Accepts a CSV with columns Sheet ID / Sheet Title (and optional Discipline,
# Revision) and bulk-updates the titles of existing drawings that match by
# sheet_number (case-insensitive, with ±1-digit OCR tolerance via snap).
# ---------------------------------------------------------------------------

@drawings_bp.route('/api/projects/<int:project_id>/drawings/apply-index', methods=['POST'])
@token_required
def apply_drawing_index(current_user_id, current_email, project_id: int):
    """Accept a pasted/uploaded index CSV and update titles on existing drawings."""
    import csv as _csv_mod, io as _csv_io
    index_csv = (request.form.get('index_csv') or '').strip()
    if not index_csv:
        # Also accept raw body
        index_csv = (request.get_data(as_text=True) or '').strip()
    if not index_csv:
        return jsonify({'success': False, 'error': 'index_csv is required'}), 400

    # Parse the CSV
    index_map: dict[str, tuple[str, str]] = {}  # sn_upper -> (canonical_sn, title)
    reader = _csv_mod.DictReader(_csv_io.StringIO(index_csv))
    for row in reader:
        norm = {k.strip().lower(): v.strip() for k, v in row.items() if v}
        sn = (norm.get('sheet id') or norm.get('sheet_id') or norm.get('id') or
              norm.get('number') or norm.get('sheet number') or '').strip().upper()
        ttl = (norm.get('sheet title') or norm.get('sheet_title') or
               norm.get('title') or norm.get('name') or '').strip()
        disc = (norm.get('discipline') or '').strip()
        if sn:
            index_map[sn] = (sn, ttl, disc)  # type: ignore[assignment]

    if not index_map:
        return jsonify({'success': False, 'error': 'No rows parsed from CSV'}), 400

    conn = None
    updated = 0
    unmatched: list[str] = []
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                'SELECT id, UPPER(sheet_number), sheet_number FROM drawings WHERE project_id = %s',
                (project_id,)
            )
            db_rows = cur.fetchall()  # [(id, sn_upper, sn_original), ...]

            for row_id, sn_up, sn_orig in db_rows:
                # Exact match first
                if sn_up in index_map:
                    _, ttl, disc = index_map[sn_up]
                    params = [ttl] if ttl else []
                    if ttl:
                        cur.execute(
                            'UPDATE drawings SET title = %s WHERE id = %s',
                            (ttl[:200], row_id)
                        )
                        updated += 1
                    continue

                # Snap: try ±1 digit tolerance on the numeric suffix
                _m = re.match(r'^([A-Z]{1,3}[-.]?)(\d+)$', sn_up)
                if _m:
                    prefix, digits = _m.group(1), _m.group(2)
                    num = int(digits)
                    for delta in (0, 1, -1, 2, -2):
                        candidate = f"{prefix}{str(num + delta).zfill(len(digits))}"
                        if candidate in index_map:
                            _, ttl, disc = index_map[candidate]
                            if ttl:
                                cur.execute(
                                    'UPDATE drawings SET title = %s, sheet_number = %s WHERE id = %s',
                                    (ttl[:200], index_map[candidate][0], row_id)
                                )
                                updated += 1
                            break
                    else:
                        unmatched.append(sn_orig)
                else:
                    unmatched.append(sn_orig)

        conn.commit()
        return jsonify({
            'success': True,
            'updated': updated,
            'total_in_index': len(index_map),
            'unmatched_count': len(unmatched),
            'unmatched': unmatched[:50],
        }), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# Extract Sheet Index  –  POST /api/projects/<project_id>/drawings/extract-index
# ---------------------------------------------------------------------------
# Accepts a PDF (or ZIP), identifies the index pages by content-scoring,
# then asks the AI to parse the full sheet list and returns a CSV download.
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Diagnostic: test title extraction on a single existing drawing
# ---------------------------------------------------------------------------

@drawings_bp.route('/api/projects/<int:project_id>/drawings/<int:drawing_id>/diagnose-title', methods=['GET'])
@token_required
def diagnose_drawing_title(current_user_id, current_email, project_id: int, drawing_id: int):
    """Return a JSON report showing all title-extraction strategies and what each found.
    Useful for iterating on extraction accuracy without re-importing.
    """
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute(
        'SELECT id, sheet_number, title, file_path FROM drawings WHERE id=%s AND project_id=%s',
        (drawing_id, project_id),
    )
    row = cur.fetchone()
    cur.close(); conn.close()
    if not row:
        return jsonify({'error': 'Drawing not found'}), 404

    drawing_id_db, sheet_number, current_title, file_path = row
    pdf_path = Path(file_path) if file_path else None
    if not pdf_path or not pdf_path.exists():
        return jsonify({'error': 'PDF file not found on disk', 'file_path': str(file_path)}), 404

    report: dict = {
        'drawing_id': drawing_id_db,
        'sheet_number': sheet_number,
        'current_title_in_db': current_title,
        'file_path': str(pdf_path),
        'strategies': {},
    }

    # Strategy 1: Spatial corner extraction
    try:
        spatial = _scan_title_block_for_title(pdf_path, sheet_number=sheet_number)
        report['strategies']['corner_spatial'] = spatial
    except Exception as e:
        report['strategies']['corner_spatial'] = f'ERROR: {e}'

    # Strategy 2: Text extraction near sheet number
    try:
        import fitz  # type: ignore
        with fitz.open(str(pdf_path)) as doc:
            raw_text = doc.load_page(0).get_text('text') or ''
        lines = [ln.strip() for ln in raw_text.split('\n') if ln.strip()]
        _sheet_pos = -1
        if sheet_number:
            for _i, _ln in enumerate(lines):
                if sheet_number.upper() in _ln.upper():
                    _sheet_pos = _i
                    break
        report['strategies']['text_near_sn'] = {
            'sheet_number_found_at_line': _sheet_pos,
            'window_lines': lines[max(0, _sheet_pos - 3): _sheet_pos + 8] if _sheet_pos >= 0 else lines[:15],
        }
    except Exception as e:
        report['strategies']['text_near_sn'] = f'ERROR: {e}'

    # Strategy 3: Full text first 20 lines
    try:
        report['strategies']['full_text_top20'] = lines[:20] if 'lines' in dir() else []
    except Exception:
        pass

    # Strategy 4: rawdict spans in corner region with sizes
    try:
        spans_info = []
        with fitz.open(str(pdf_path)) as doc:
            page = doc.load_page(0)
            rect = page.rect
            clip = fitz.Rect(rect.width * 0.50, rect.height * 0.60, rect.width, rect.height)
            raw = page.get_text('rawdict', clip=clip) or {}
            for blk in raw.get('blocks', []):
                for line in blk.get('lines', []):
                    for span in line.get('spans', []):
                        t = span.get('text', '').strip()
                        if t:
                            spans_info.append({'text': t, 'size': round(span.get('size', 0), 1),
                                               'y': round(span.get('bbox', [0,0,0,0])[1], 1)})
        report['strategies']['corner_rawdict_spans'] = sorted(spans_info, key=lambda x: -x['size'])
    except Exception as e:
        report['strategies']['corner_rawdict_spans'] = f'ERROR: {e}'

    return jsonify(report)


@drawings_bp.route('/api/projects/<int:project_id>/drawings/extract-index', methods=['POST'])
@token_required
def extract_drawing_index(current_user_id, current_email, project_id: int):
    """Accept a PDF/ZIP, find index pages, call AI to parse the sheet list,
    and return a CSV with columns: Discipline, Sheet ID, Sheet Title, Current Revision.
    """
    import io as _io
    import tempfile as _tempfile
    import zipfile as _zipfile
    import base64 as _base64

    if 'file' not in request.files:
        return jsonify({'success': False, 'error': 'No file provided'}), 400

    upload = request.files['file']
    original_name = (upload.filename or '').strip()
    if not original_name:
        return jsonify({'success': False, 'error': 'Empty filename'}), 400

    tmp_dir = Path(_tempfile.mkdtemp(prefix='idx_extract_'))
    try:
        raw_bytes = upload.read()
        ext = Path(original_name).suffix.lower()

        # ── Collect candidate single-page PDFs ─────────────────────────────
        candidates: list[tuple[str, Path, str | None]] = []

        if ext == '.zip':
            with _zipfile.ZipFile(_io.BytesIO(raw_bytes)) as zf:
                for member in zf.infolist():
                    if member.is_dir():
                        continue
                    if Path(member.filename).suffix.lower() != '.pdf':
                        continue
                    mem_bytes = zf.read(member)
                    mem_name = Path(member.filename).name
                    mem_path = tmp_dir / mem_name
                    mem_path.write_bytes(mem_bytes)
                    import fitz as _fitz
                    with _fitz.open(mem_path) as doc:
                        page_labels = _extract_pdf_page_labels(mem_path)
                        for pg in range(doc.page_count):
                            out_path = tmp_dir / f'{mem_path.stem}_p{pg + 1}.pdf'
                            single = _fitz.open()
                            single.insert_pdf(doc, from_page=pg, to_page=pg)
                            single.save(out_path)
                            single.close()
                            lbl = page_labels[pg] if pg < len(page_labels) else None
                            candidates.append((f'{mem_name}[{pg + 1}]', out_path, lbl))
        elif ext == '.pdf':
            tmp_pdf = tmp_dir / original_name
            tmp_pdf.write_bytes(raw_bytes)
            import fitz as _fitz
            with _fitz.open(tmp_pdf) as doc:
                page_labels = _extract_pdf_page_labels(tmp_pdf)
                for pg in range(doc.page_count):
                    out_path = tmp_dir / f'{tmp_pdf.stem}_p{pg + 1}.pdf'
                    single = _fitz.open()
                    single.insert_pdf(doc, from_page=pg, to_page=pg)
                    single.save(out_path)
                    single.close()
                    lbl = page_labels[pg] if pg < len(page_labels) else None
                    candidates.append((f'{original_name}[{pg + 1}]', out_path, lbl))
        else:
            return jsonify({'success': False, 'error': f'Unsupported file type: {ext}'}), 400

        if not candidates:
            return jsonify({'success': False, 'error': 'No pages found'}), 400

        # ── Score pages, find index pages ──────────────────────────────────
        _INDEX_PAGE_CUES = re.compile(
            r'(?:sheet\s+index|drawing\s+index|index\s+of\s+drawings?|'
            r'drawing\s+list|list\s+of\s+drawings?|sheet\s+list|'
            r'drawing\s+schedule|index\s+sheet)',
            re.IGNORECASE,
        )

        _page_scores: list[tuple[int, bool, Path, dict]] = []
        for _src_fn, _pg_path, _pg_lbl in candidates:
            try:
                _pg_text = _extract_text_from_page(_pg_path, page_index=0)
            except Exception:
                continue
            _found = _extract_index_sheet_numbers(_pg_path)
            _has_kw = bool(_INDEX_PAGE_CUES.search(_pg_text[:3000]))
            _score = len(_found)
            _g_label = bool(_pg_lbl and re.match(r'^G[-.]?\d', str(_pg_lbl).strip(), re.IGNORECASE))
            if _has_kw or _g_label:
                _score += 5
            _page_scores.append((_score, _has_kw or _g_label, _pg_path, _found))

        if not _page_scores or max(s[0] for s in _page_scores) < 4:
            return jsonify({'success': False, 'error': 'No drawing index pages detected in this file'}), 422

        _max_score = max(s[0] for s in _page_scores)
        _threshold = max(4, int(_max_score * 0.7))
        index_page_paths: list[Path] = []
        for _score, _is_hint, _pg_path, _found in sorted(_page_scores, key=lambda t: -t[0]):
            if _score >= _threshold or (_is_hint and _found):
                index_page_paths.append(_pg_path)
            if len(index_page_paths) >= 6:  # cap at 6 pages to avoid huge payloads
                break

        # ── Ask AI to parse the sheet list from all index pages ─────────────
        try:
            from openai import OpenAI  # type: ignore
            xai_key = os.getenv('XAI_API_KEY', '')
            local_url = os.getenv('LOCAL_LLM_BASE_URL', 'http://127.0.0.1:8000/v1').rstrip('/')
            local_key = os.getenv('LOCAL_LLM_API_KEY', 'sk-no-key-required')

            # Prefer xAI Grok (best at table OCR); fall back to local model
            if xai_key:
                client = OpenAI(base_url='https://api.x.ai/v1', api_key=xai_key, timeout=60.0)
                model = 'grok-2-vision-1212'
            else:
                client = OpenAI(base_url=local_url, api_key=local_key, timeout=60.0)
                model = os.getenv('LOCAL_LLM_MODEL', 'llama-4-scout')

            content: list = []
            for pg_path in index_page_paths:
                png = _render_page_to_png(pg_path, page_index=0, dpi=150)
                b64 = _base64.b64encode(png).decode('utf-8')
                content.append({'type': 'image_url', 'image_url': {'url': f'data:image/png;base64,{b64}'}})

            content.append({'type': 'text', 'text': (
                'These images are the Sheet Index pages from a construction drawing set.\n'
                'Extract the complete list of sheets and return ONLY a CSV with this exact header row:\n'
                'Discipline,Sheet ID,Sheet Title,Current Revision\n\n'
                'Rules:\n'
                '- Include every sheet listed in the index, one per row.\n'
                '- Discipline: the discipline group label from the index (e.g. CIVIL, STRUCTURAL, GENERAL). '
                'If the index does not show a discipline column, infer it from the sheet number prefix.\n'
                '- Sheet ID: the exact sheet number as printed (e.g. G-001, CS102, A-101).\n'
                '- Sheet Title: the full sheet title as printed.\n'
                '- Current Revision: the revision letter/number if shown, otherwise leave blank.\n'
                '- Do NOT include any explanation, markdown, or code fences — raw CSV only.\n'
                '- The first line must be exactly: Discipline,Sheet ID,Sheet Title,Current Revision'
            )})

            resp = client.chat.completions.create(
                model=model,
                messages=[{'role': 'user', 'content': content}],
                max_tokens=8000,
                temperature=0.0,
            )
            csv_text = (resp.choices[0].message.content or '').strip()

            # Strip any accidental markdown fences
            csv_text = re.sub(r'^```[^\n]*\n?', '', csv_text, flags=re.MULTILINE)
            csv_text = re.sub(r'```\s*$', '', csv_text, flags=re.MULTILINE).strip()

            # Ensure header is present
            if not csv_text.lower().startswith('discipline'):
                csv_text = 'Discipline,Sheet ID,Sheet Title,Current Revision\n' + csv_text

        except Exception as ai_err:
            # Fall back to the text-extraction index map we already built
            combined: dict[str, str] = {}
            for _, _, pg_path, found in _page_scores:
                if found:
                    for sn, title in found.items():
                        if sn not in combined:
                            combined[sn] = title
            if not combined:
                return jsonify({'success': False, 'error': f'AI unavailable and no text index found: {ai_err}'}), 500
            rows = ['Discipline,Sheet ID,Sheet Title,Current Revision']
            for sn, title in combined.items():
                m = _DRAWING_NUM_RE.match(sn.upper())
                disc = m.group(1) if m else ''
                rows.append(f',{sn},{title},')
            csv_text = '\n'.join(rows)

        # Return as CSV file download
        out_name = f'sheet_index_{project_id}.csv'
        return send_file(
            _io.BytesIO(csv_text.encode('utf-8')),
            mimetype='text/csv',
            as_attachment=True,
            download_name=out_name,
        )

    finally:
        import shutil as _shutil2
        _shutil2.rmtree(tmp_dir, ignore_errors=True)


# ---------------------------------------------------------------------------
# Import Drawing Set  –  POST /api/projects/<project_id>/drawings/import
# ---------------------------------------------------------------------------

@drawings_bp.route('/api/projects/<int:project_id>/drawings/import', methods=['POST'])
@token_required
def import_drawing_set(current_user_id, current_email, project_id: int):
    """Accept a multi-page PDF or a ZIP of PDFs/images, split into individual sheets,
    parse title-block metadata (AI-first with regex fallback), and save each sheet
    as a drawing record visible in DrawingViewer.

    Returns:
        { success, imported, skipped, errors, sheets: [{id, sheet_number, sheet_title,
          discipline, revision, scale, parse_method, viewer_url, thumbnail_url}] }
    """
    import io
    import tempfile
    import shutil
    import zipfile

    if 'file' not in request.files:
        return jsonify({'success': False, 'error': 'No file provided'}), 400

    upload = request.files['file']
    original_name = (upload.filename or '').strip()
    if not original_name:
        return jsonify({'success': False, 'error': 'Empty filename'}), 400

    drawing_set = (request.form.get('drawing_set') or 'Imported Set').strip()
    use_ai = request.form.get('use_ai', '1').strip() not in ('0', 'false', 'no')
    user_index_csv = (request.form.get('index_csv') or '').strip()  # authoritative CSV pasted by user

    tmp_dir = Path(tempfile.mkdtemp(prefix='drawing_import_'))
    try:
        raw_bytes = upload.read()
        ext = Path(original_name).suffix.lower()

        # ── Collect candidate single-page PDFs or images ──────────────────
        # Each entry: (source_filename, Path to temp single-page PDF, page_label|None)
        candidates: List[tuple[str, Path, str | None]] = []

        if ext == '.zip':
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                for member in zf.infolist():
                    if member.is_dir():
                        continue
                    mem_ext = Path(member.filename).suffix.lower()
                    if mem_ext not in ('.pdf', '.png', '.jpg', '.jpeg', '.tif', '.tiff'):
                        continue
                    mem_bytes = zf.read(member)
                    mem_name = Path(member.filename).name
                    mem_path = tmp_dir / mem_name
                    mem_path.write_bytes(mem_bytes)
                    if mem_ext == '.pdf':
                        # May be multi-page – split it
                        import fitz  # type: ignore
                        with fitz.open(mem_path) as doc:
                            page_labels = _extract_pdf_page_labels(mem_path)
                            for pg in range(doc.page_count):
                                out_name = f'{mem_path.stem}_p{pg + 1}.pdf'
                                out_path = tmp_dir / out_name
                                single = fitz.open()
                                single.insert_pdf(doc, from_page=pg, to_page=pg)
                                single.save(out_path)
                                single.close()
                                lbl = page_labels[pg] if pg < len(page_labels) else None
                                candidates.append((f'{mem_name}[{pg + 1}]', out_path, lbl))
                    else:
                        # Image: convert to single-page PDF via fitz
                        import fitz  # type: ignore
                        img_doc = fitz.open(mem_path)
                        pdf_bytes = img_doc.convert_to_pdf()
                        img_doc.close()
                        pdf_path = mem_path.with_suffix('.pdf')
                        pdf_path.write_bytes(pdf_bytes)
                        candidates.append((mem_name, pdf_path, None))

        elif ext == '.pdf':
            tmp_pdf = tmp_dir / original_name
            tmp_pdf.write_bytes(raw_bytes)
            import fitz  # type: ignore
            with fitz.open(tmp_pdf) as doc:
                page_labels = _extract_pdf_page_labels(tmp_pdf)
                for pg in range(doc.page_count):
                    out_name = f'{tmp_pdf.stem}_p{pg + 1}.pdf'
                    out_path = tmp_dir / out_name
                    single = fitz.open()
                    single.insert_pdf(doc, from_page=pg, to_page=pg)
                    single.save(out_path)
                    single.close()
                    lbl = page_labels[pg] if pg < len(page_labels) else None
                    candidates.append((f'{original_name}[{pg + 1}]', out_path, lbl))
        else:
            return jsonify({'success': False, 'error': f'Unsupported file type: {ext}. Use PDF or ZIP.'}), 400

        if not candidates:
            return jsonify({'success': False, 'error': 'No drawable pages found in the uploaded file'}), 400

        # ── Process each candidate sheet ──────────────────────────────────
        project_dir = DRAWINGS_ROOT / str(project_id)
        project_dir.mkdir(parents=True, exist_ok=True)
        _ensure_storage_dirs()

        conn = get_db_connection()
        imported: List[Dict[str, Any]] = []
        skipped: List[Dict[str, Any]] = []
        errors: List[Dict[str, Any]] = []
        used_sheet_numbers: set = set()

        try:
            with conn.cursor() as cur:
                # Load existing sheet numbers for this project
                cur.execute('SELECT UPPER(sheet_number) FROM drawings WHERE project_id = %s', (project_id,))
                for (existing_sn,) in cur.fetchall():
                    used_sheet_numbers.add(existing_sn)

                # ── Set-level format tracking ─────────────────────────────────
                # We learn the dominant separator/digit-len pattern from the
                # first few confirmed sheet numbers so later sheets are forced
                # into the same format (e.g. all A-101 or all A101, never mixed).
                confirmed_sheet_numbers: list[str] = []
                set_fmt: dict = {}   # populated after first 3 successful parses

                # ── Pass 0: Build authoritative drawing index ─────────────────
                # Strategy: scan every candidate page and count how many distinct
                # drawing numbers it contains.  Pages that list many sheet numbers
                # (the "Index of Drawings" / "Sheet Index") will score highest.
                # We combine all pages that score above a threshold so multi-page
                # indexes (e.g. two G-pages) are fully captured.
                #
                # This is sheet-label agnostic — the index could be G-001, I-001,
                # page 1, or any other sheet.  We find it by content, not by name.
                index_map: 'dict[str, str]' = {}  # sheet_number → title from index

                # Keyword hints that confirm a page IS an index
                _INDEX_PAGE_CUES = re.compile(
                    r'(?:sheet\s+index|drawing\s+index|index\s+of\s+drawings?|'
                    r'drawing\s+list|list\s+of\s+drawings?|sheet\s+list|'
                    r'drawing\s+schedule|index\s+sheet)',
                    re.IGNORECASE,
                )

                # Score every page: (count_of_drawing_numbers, has_keyword, path, found_dict)
                _page_scores: 'list[tuple[int, bool, Path, dict[str, str]]]' = []
                for _src_fn, _pg_path, _pg_lbl in candidates:
                    try:
                        _pg_text = _extract_text_from_page(_pg_path, page_index=0)
                    except Exception:
                        continue
                    _found = _extract_index_sheet_numbers(_pg_path)
                    _has_kw = bool(_INDEX_PAGE_CUES.search(_pg_text[:3000]))
                    _score = len(_found)
                    # G-prefix label is also a hint (even if text extraction is poor)
                    _g_label = bool(_pg_lbl and re.match(r'^G[-.]?\d', str(_pg_lbl).strip(), re.IGNORECASE))
                    if _has_kw or _g_label:
                        _score += 5  # boost keyword/G pages so they always qualify
                    _page_scores.append((_score, _has_kw or _g_label, _pg_path, _found))

                if _page_scores:
                    _max_score = max(s[0] for s in _page_scores)
                    # Accept pages within 70% of the max score, and always accept
                    # keyword/G pages that found at least 1 drawing number
                    _threshold = max(4, int(_max_score * 0.7))
                    _seen_in_index: set[str] = set()
                    for _score, _is_hint, _pg_path, _found in sorted(_page_scores, key=lambda t: -t[0]):
                        if _score >= _threshold or (_is_hint and _found):
                            for sn, title in _found.items():
                                sn_up = sn.upper()
                                if sn_up not in _seen_in_index:
                                    _seen_in_index.add(sn_up)
                                    index_map[sn] = title

                # ── Export index as CSV for comparison ────────────────────────
                # This becomes the reference truth used to measure OCR accuracy.
                import io as _csv_io
                import csv as _csv_mod
                _index_csv_rows: list[list[str]] = [['Sheet ID', 'Title']]
                for _sn, _ttl in index_map.items():
                    _index_csv_rows.append([_sn, _ttl])
                _index_csv_buf = _csv_io.StringIO()
                _csv_writer = _csv_mod.writer(_index_csv_buf)
                _csv_writer.writerows(_index_csv_rows)
                index_csv_text = _index_csv_buf.getvalue()

                # ── Overlay user-provided authoritative index CSV ─────────────
                # If the caller pasted the real sheet list, it wins over OCR.
                # Expected columns (flexible): Sheet ID, Sheet Title, [Discipline, Revision]
                # Also accepts: Discipline, Sheet ID, Sheet Title, Current Revision
                if user_index_csv:
                    import csv as _csv_mod2, io as _csv_io2
                    _user_reader = _csv_mod2.DictReader(_csv_io2.StringIO(user_index_csv))
                    _col_aliases = {
                        'sheet id': 'id', 'sheet_id': 'id', 'id': 'id', 'number': 'id', 'sheet number': 'id',
                        'sheet title': 'title', 'sheet_title': 'title', 'title': 'title', 'name': 'title', 'description': 'title',
                    }
                    for _row in _user_reader:
                        _norm = {k.strip().lower(): v.strip() for k, v in _row.items() if v}
                        _sn = (_norm.get('sheet id') or _norm.get('sheet_id') or _norm.get('id') or
                               _norm.get('number') or _norm.get('sheet number') or '').strip().upper()
                        _ttl = (_norm.get('sheet title') or _norm.get('sheet_title') or
                                _norm.get('title') or _norm.get('name') or '').strip()
                        if _sn:
                            index_map[_sn] = _ttl  # override/add

                # Build a normalised lookup {sn_upper: (canonical_sn, title)} for fast access
                _index_lookup: 'dict[str, tuple[str, str]]' = {
                    sn.upper(): (sn, title) for sn, title in index_map.items()
                }

                for source_filename, page_pdf_path, page_label in candidates:
                    try:
                        # ── Step 1: check if the PDF page label is directly in the index ──
                        # If the embedded label is authoritative (matches an index entry),
                        # use the index sheet number + title without any OCR.
                        _label_hit: 'tuple[str, str] | None' = None
                        if page_label and index_map:
                            _lbl_up = page_label.strip().upper()
                            if _lbl_up in _index_lookup:
                                _label_hit = _index_lookup[_lbl_up]

                        # Render to PNG for AI parsing (lower res to keep payload small)
                        png_bytes = _render_page_to_png(page_pdf_path, page_index=0, dpi=120)
                        page_text = _extract_text_from_page(page_pdf_path, page_index=0)

                        if use_ai:
                            meta = _parse_title_block_with_ai(
                                png_bytes, source_filename, page_text,
                                pdf_path=page_pdf_path, page_label=page_label,
                                set_fmt=set_fmt if set_fmt else None,
                            )
                        else:
                            meta = _parse_title_block_regex(
                                source_filename, page_text,
                                pdf_path=page_pdf_path, page_label=page_label,
                                set_fmt=set_fmt if set_fmt else None,
                            )

                        # ── Step 2: apply index corrections ──────────────────────────────
                        # Priority: page-label exact match > snap correction > as-is
                        sn_raw = meta.get('sheet_number', '')
                        ocr_raw = sn_raw  # capture what OCR/AI produced before any correction
                        index_match = 'none'  # 'exact', 'snapped', 'label', 'none'
                        if _label_hit:
                            # PDF label matched index exactly – trust it completely
                            sn_raw = _label_hit[0]
                            meta['sheet_number'] = sn_raw
                            if _label_hit[1]:  # index title always wins
                                meta['sheet_title'] = _label_hit[1]
                            index_match = 'label'
                        elif sn_raw and _is_drawing_number(sn_raw):
                            # Check if OCR already exactly matches index
                            if index_map and sn_raw.upper() in _index_lookup:
                                index_match = 'exact'
                                _exact_title = _index_lookup[sn_raw.upper()][1]
                                if _exact_title:  # index title always wins
                                    meta['sheet_title'] = _exact_title
                            elif index_map:
                                # Snap OCR result to the drawing index before committing
                                sn_snapped, _idx_title = _snap_to_index(sn_raw, index_map)
                                if sn_snapped != sn_raw:
                                    index_match = 'snapped'
                                sn_raw = sn_snapped
                                meta['sheet_number'] = sn_raw
                                if _idx_title:  # index title always wins
                                    meta['sheet_title'] = _idx_title

                        sn_raw = meta.get('sheet_number', '')
                        if sn_raw and _is_drawing_number(sn_raw):
                            confirmed_sheet_numbers.append(sn_raw)
                            # Re-infer every time until stable (after 3+ samples)
                            if len(confirmed_sheet_numbers) >= 3:
                                set_fmt = _infer_set_format(confirmed_sheet_numbers)

                        # Ensure unique sheet number
                        base_sn = (meta.get('sheet_number') or _extract_sheet_number(source_filename)).upper()[:50]
                        sn = base_sn
                        suffix = 1
                        while sn in used_sheet_numbers:
                            sn = f'{base_sn}-{suffix}'
                            suffix += 1
                        used_sheet_numbers.add(sn)

                        # Copy single-page PDF to permanent storage
                        import uuid as _uuid
                        disk_name = f'{_uuid.uuid4().hex}.pdf'
                        dest_path = project_dir / disk_name
                        import shutil as _shutil
                        _shutil.copy2(page_pdf_path, dest_path)

                        # Insert drawing record
                        cur.execute(
                            '''
                            INSERT INTO drawings (
                                project_id, sheet_number, title, revision, discipline,
                                drawing_set, file_path, status, scale_label, original_filename,
                                import_source, uploaded_at, date_authorized, date_received
                            ) VALUES (
                                %s, %s, %s, %s, %s,
                                %s, %s, 'Published', %s, %s,
                                'import', NOW(), CURRENT_DATE, CURRENT_DATE
                            )
                            ON CONFLICT (project_id, sheet_number) DO UPDATE
                            SET title = EXCLUDED.title,
                                revision = EXCLUDED.revision,
                                discipline = EXCLUDED.discipline,
                                drawing_set = EXCLUDED.drawing_set,
                                file_path = EXCLUDED.file_path,
                                scale_label = EXCLUDED.scale_label,
                                original_filename = EXCLUDED.original_filename,
                                import_source = EXCLUDED.import_source,
                                uploaded_at = NOW()
                            RETURNING id
                            ''',
                            (
                                project_id,
                                sn,
                                meta.get('sheet_title') or sn,
                                meta.get('revision') or '0',
                                meta.get('discipline') or 'General',
                                drawing_set,
                                str(dest_path),
                                meta.get('scale'),
                                original_name,
                            ),
                        )
                        row = cur.fetchone()
                        drawing_id = row[0]

                        # Save thumbnail
                        thumb_path = THUMBS_ROOT / f'{drawing_id}.png'
                        thumb_path.write_bytes(png_bytes)

                        imported.append({
                            'id': drawing_id,
                            'sheet_number': sn,
                            'sheet_title': meta.get('sheet_title') or sn,
                            'discipline': meta.get('discipline') or 'General',
                            'revision': meta.get('revision') or '0',
                            'scale': meta.get('scale'),
                            'parse_method': meta.get('parse_method', 'regex'),
                            'ocr_raw': ocr_raw,
                            'index_match': index_match,
                            'viewer_url': f'/api/drawings/{drawing_id}/viewer',
                            'thumbnail_url': f'/api/drawings/{drawing_id}/thumbnail',
                        })

                    except Exception as page_err:
                        errors.append({'filename': source_filename, 'error': str(page_err)})

            conn.commit()

        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

        if imported:
            try:
                log_activity_event(
                    'drawing_set_imported',
                    user_id=current_user_id,
                    entity_type='project',
                    entity_id=project_id,
                    project_id=project_id,
                    description=f'Imported {len(imported)} sheet(s) from "{original_name}"',
                    metadata={
                        'count': len(imported),
                        'source_file': original_name,
                        'errors': len(errors),
                    },
                    items_created=len(imported),
                    triggered_by='drawing-set-import',
                )
            except Exception:
                pass  # non-fatal

        # ── Accuracy stats comparing OCR output to index ─────────────────
        _exact = sum(1 for s in imported if s.get('index_match') == 'exact')
        _snapped = sum(1 for s in imported if s.get('index_match') == 'snapped')
        _label = sum(1 for s in imported if s.get('index_match') == 'label')
        _unmatched = sum(1 for s in imported if s.get('index_match') == 'none')
        _total = len(imported)
        accuracy_stats = {
            'index_size': len(index_map),
            'sheets_processed': _total,
            'exact_match': _exact,
            'snapped': _snapped,
            'from_pdf_label': _label,
            'unmatched': _unmatched,
            'accuracy_pct': round((_exact + _snapped + _label) / _total * 100, 1) if _total else 0,
        }

        return jsonify({
            'success': True,
            'imported': len(imported),
            'skipped': len(skipped),
            'errors': errors,
            'sheets': imported,
            'accuracy': accuracy_stats,
            'index_csv': index_csv_text if index_map else None,
        }), 200 if not errors else 207

    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        try:
            shutil.rmtree(tmp_dir, ignore_errors=True)
        except Exception:
            pass


# ---------------------------------------------------------------------------


@drawings_bp.route('/api/drawings/<int:drawing_id>/viewer', methods=['GET'])
@token_required
def view_drawing_pdf(current_user_id, current_email, drawing_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT file_path FROM drawings WHERE id = %s', (drawing_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'error': 'Drawing not found'}), 404

        raw_path = Path(row[0])
        # Stored paths may be relative (e.g. "storage/drawings/…") — resolve
        # them against the backend root so they work regardless of CWD.
        if raw_path.is_absolute():
            file_path = raw_path
        else:
            backend_root = Path(__file__).resolve().parents[1]
            file_path = (backend_root / raw_path).resolve()

        if not file_path.exists() or not file_path.is_file():
            return jsonify({'success': False, 'error': 'Drawing file not found on disk', 'resolved_path': str(file_path)}), 404

        return send_file(str(file_path), mimetype='application/pdf', as_attachment=False, download_name=file_path.name)
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/thumbnail', methods=['GET'])
@token_required
def get_drawing_thumbnail(current_user_id, current_email, drawing_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT sheet_number, title, file_path FROM drawings WHERE id = %s', (drawing_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'error': 'Drawing not found'}), 404

        sheet_number, title, file_path_raw = row
        raw_fp = Path(file_path_raw)
        if raw_fp.is_absolute():
            file_path = raw_fp
        else:
            backend_root = Path(__file__).resolve().parents[1]
            file_path = (backend_root / raw_fp).resolve()
        thumb_path = THUMBS_ROOT / f'{drawing_id}.png'

        if thumb_path.exists():
            return send_file(thumb_path, mimetype='image/png')

        if file_path.exists() and file_path.is_file():
            png_bytes = _resolve_pdf_thumbnail(file_path)
            if png_bytes:
                thumb_path.write_bytes(png_bytes)
                return send_file(thumb_path, mimetype='image/png')

        svg = _svg_placeholder(sheet_number or 'SHEET', title or '')
        return svg, 200, {'Content-Type': 'image/svg+xml; charset=utf-8'}
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/calibration', methods=['GET'])
@token_required
def get_drawing_calibration(current_user_id, current_email, drawing_id: int):
    conn = None
    cursor = None
    try:
        page_number = max(1, int(request.args.get('page_number') or request.args.get('page') or 1))
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        drawing = _get_drawing_context(cursor, drawing_id)
        if not drawing:
            return jsonify({'success': False, 'message': 'Drawing not found'}), 404

        cursor.execute(
            '''
            SELECT dc.id, dc.drawing_id, dc.project_id, dc.page_number, dc.numerator, dc.denominator,
                   dc.pixel_length, dc.unit, dc.calibrated, dc.created_by, dc.cal_meta, dc.created_at, dc.updated_at,
                   d.detected_scale
            FROM drawing_calibrations dc
            JOIN drawings d ON d.id = dc.drawing_id
            WHERE dc.drawing_id = %s AND dc.page_number = %s
            ''',
            (drawing_id, page_number),
        )
        calibration = cursor.fetchone()
        data = _serialize_calibration(calibration)
        if data.get('drawing_id') is None:
            data['drawing_id'] = drawing_id
            data['project_id'] = drawing.get('project_id')
            data['page_number'] = page_number
            detected_scale = _normalize_detected_scale_payload(drawing.get('detected_scale'))
            if int(detected_scale.get('page_number') or 0) == page_number and detected_scale.get('denominator') and detected_scale.get('pixel_length'):
                data.update({
                    'numerator': _decimal_to_float(detected_scale.get('numerator'), 1),
                    'denominator': _decimal_to_float(detected_scale.get('denominator'), 1),
                    'pixel_length': _decimal_to_float(detected_scale.get('pixel_length'), 0),
                    'unit': str(detected_scale.get('unit') or 'ft'),
                    'calibrated': bool(detected_scale.get('confirmed')),
                    'scale_label': detected_scale.get('scale_label'),
                    'confidence_score': _decimal_to_float(detected_scale.get('confidence_score'), 0),
                    'detected': True,
                })
        return jsonify({'success': True, 'data': data}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Failed to load calibration', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/calibration', methods=['POST'])
@token_required
def save_drawing_calibration(current_user_id, current_email, drawing_id: int):
    conn = None
    cursor = None
    try:
        payload = request.get_json(silent=True) or {}
        page_number = max(1, int(payload.get('page_number') or payload.get('page') or 1))
        auto_suggest = bool(payload.get('auto_suggest'))

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        drawing = _get_drawing_context(cursor, drawing_id)
        if not drawing:
            return jsonify({'success': False, 'message': 'Drawing not found'}), 404

        if auto_suggest:
            result = _calculate_scale_from_line(payload, page_number)
            calibration_data = _upsert_calibration_from_result(cursor, drawing_id, int(drawing['project_id']), current_user_id, result)
            detected_scale = _store_detected_scale(cursor, drawing_id, result, confirmed=True)
            conn.commit()
            log_activity_event(
                'takeoff_scale_detected',
                user_id=current_user_id,
                entity_type='drawing',
                entity_id=drawing_id,
                description=f"Auto-detected takeoff scale for drawing {drawing.get('sheet_number')}",
                metadata={
                    'drawing_id': drawing_id,
                    'page_number': page_number,
                    'scale_label': result.get('scale_label'),
                    'confidence_score': result.get('confidence_score'),
                    'auto_applied': True,
                },
                project_id=int(drawing['project_id']),
                triggered_by=current_email,
            )
            return jsonify({'success': True, 'message': 'Calibration auto-detected and saved', 'data': {**calibration_data, 'confidence_score': detected_scale.get('confidence_score'), 'detected': True}}), 200

        numerator = Decimal(str(payload.get('numerator') or '0'))
        denominator = Decimal(str(payload.get('denominator') or '0'))
        pixel_length = Decimal(str(payload.get('pixel_length') or payload.get('pixelLength') or '0'))
        unit = str(payload.get('unit') or 'ft').strip().lower()

        if numerator <= 0 or denominator <= 0 or pixel_length <= 0:
            return jsonify({'success': False, 'message': 'numerator, denominator, and pixel_length must be greater than 0'}), 400
        if unit not in CALIBRATION_UNIT_VALUES:
            return jsonify({'success': False, 'message': 'Invalid calibration unit'}), 400

        cal_meta_payload = payload.get('cal_meta') or {}

        cursor.execute(
            '''
            INSERT INTO drawing_calibrations (
                drawing_id, project_id, page_number, numerator, denominator,
                pixel_length, unit, calibrated, created_by, created_at, updated_at, cal_meta
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, TRUE, %s, NOW(), NOW(), %s::jsonb)
            ON CONFLICT (drawing_id, page_number) DO UPDATE SET
                project_id = EXCLUDED.project_id,
                numerator = EXCLUDED.numerator,
                denominator = EXCLUDED.denominator,
                pixel_length = EXCLUDED.pixel_length,
                unit = EXCLUDED.unit,
                calibrated = TRUE,
                created_by = EXCLUDED.created_by,
                cal_meta = EXCLUDED.cal_meta,
                updated_at = NOW()
            RETURNING id, drawing_id, project_id, page_number, numerator, denominator,
                      pixel_length, unit, calibrated, created_by, cal_meta, created_at, updated_at
            ''',
            (drawing_id, drawing['project_id'], page_number, numerator, denominator, pixel_length, unit, current_user_id, json.dumps(cal_meta_payload)),
        )
        calibration = cursor.fetchone()
        if payload.get('source') == 'auto_detect' or payload.get('confirm_detected_scale'):
            _store_detected_scale(
                cursor,
                drawing_id,
                {
                    'page_number': page_number,
                    'numerator': float(numerator),
                    'denominator': float(denominator),
                    'pixel_length': float(pixel_length),
                    'unit': unit,
                    'calibrated': True,
                    'scale_label': _format_scale_label(float(numerator), float(denominator), unit),
                    'confidence_score': _decimal_to_float(payload.get('confidence_score'), 0),
                },
                confirmed=True,
            )
        conn.commit()
        return jsonify({'success': True, 'message': 'Calibration saved', 'data': _serialize_calibration(calibration)}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to save calibration', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/detect-scale', methods=['POST'])
@token_required
def detect_drawing_scale(current_user_id, current_email, drawing_id: int):
    conn = None
    cursor = None
    try:
        payload = request.get_json(silent=True) or {}
        page_number = max(1, int(payload.get('page_number') or payload.get('page') or 1))

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        drawing = _get_drawing_context(cursor, drawing_id)
        if not drawing:
            return jsonify({'success': False, 'message': 'Drawing not found'}), 404

        result = _calculate_scale_from_line(payload, page_number)
        detected_scale = _store_detected_scale(cursor, drawing_id, result, confirmed=bool(payload.get('confirm')))

        if payload.get('confirm'):
            calibration = _upsert_calibration_from_result(cursor, drawing_id, int(drawing['project_id']), current_user_id, result)
        else:
            calibration = None

        conn.commit()

        log_activity_event(
            'takeoff_scale_detected',
            user_id=current_user_id,
            entity_type='drawing',
            entity_id=drawing_id,
            description=f"Detected scale suggestion for drawing {drawing.get('sheet_number')}",
            metadata={
                'drawing_id': drawing_id,
                'page_number': page_number,
                'scale_label': result.get('scale_label'),
                'confidence_score': result.get('confidence_score'),
                'confirmed': bool(payload.get('confirm')),
            },
            project_id=int(drawing['project_id']),
            triggered_by=current_email,
        )

        return jsonify(
            {
                'success': True,
                'message': 'Scale detected successfully',
                'data': {
                    **result,
                    'drawing_id': drawing_id,
                    'project_id': int(drawing['project_id']),
                    'detected_scale': detected_scale,
                    'calibration': calibration,
                },
            }
        ), 200
    except ValueError as exc:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': str(exc)}), 400
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to detect scale', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/takeoffs', methods=['GET'])
@token_required
def list_takeoff_items(current_user_id, current_email, drawing_id: int):
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        drawing = _get_drawing_context(cursor, drawing_id)
        if not drawing:
            return jsonify({'success': False, 'message': 'Drawing not found'}), 404

        cursor.execute(
            '''
            SELECT ti.id, ti.drawing_id, ti.project_id, ti.job_cost_code_id, ti.type,
                   ti.estimate_id, ti.quantity, ti.unit, ti.description, ti.geometry, ti.color, ti.notes,
                   ti.page_number, ti.created_by, ti.created_at, ti.material_item_code,
                   pjcc.id AS job_cost_code_id_dup,
                   jcc.id AS base_job_cost_code_id,
                   jcc.code AS job_cost_code_code,
                   jcc.title AS job_cost_code_title
            FROM takeoff_items ti
            LEFT JOIN project_job_cost_codes pjcc ON pjcc.id = ti.job_cost_code_id
            LEFT JOIN job_cost_codes jcc ON jcc.id = pjcc.job_cost_code_id
            WHERE ti.drawing_id = %s
            ORDER BY ti.page_number ASC, ti.created_at ASC, ti.id ASC
            ''',
            (drawing_id,),
        )
        rows = [_serialize_takeoff(row) for row in cursor.fetchall()]
        return jsonify({'success': True, 'data': rows, 'count': len(rows)}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Failed to load takeoffs', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/takeoffs', methods=['POST'])
@token_required
def save_takeoff_items(current_user_id, current_email, drawing_id: int):
    conn = None
    cursor = None
    try:
        payload = request.get_json(silent=True) or {}
        items = payload.get('items') or []
        replace = bool(payload.get('replace', True))
        if not isinstance(items, list):
            return jsonify({'success': False, 'message': 'items must be an array'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        drawing = _get_drawing_context(cursor, drawing_id)
        if not drawing:
            return jsonify({'success': False, 'message': 'Drawing not found'}), 404

        project_id = int(drawing['project_id'])
        keep_ids: List[int] = []
        saved_items: List[Dict[str, Any]] = []
        request_estimate_id = payload.get('estimate_id')
        request_estimate_id = int(request_estimate_id) if request_estimate_id not in (None, '') else None

        for item in items:
            item = item or {}
            item_id = item.get('id')
            takeoff_type = str(item.get('type') or '').strip().lower()
            if takeoff_type not in TAKEOFF_TYPE_VALUES:
                return jsonify({'success': False, 'message': f'Invalid takeoff type: {takeoff_type}'}), 400

            quantity = Decimal(str(item.get('quantity') or '0'))
            if quantity < 0:
                return jsonify({'success': False, 'message': 'quantity must be >= 0'}), 400

            page_number = max(1, int(item.get('page_number') or item.get('pageNumber') or 1))
            geometry = item.get('geometry') or {}
            if not isinstance(geometry, dict):
                return jsonify({'success': False, 'message': 'geometry must be an object'}), 400
            formula = item.get('formula')
            if isinstance(formula, dict):
                geometry = {**geometry, 'formula': formula}

            estimate_id = item.get('estimate_id', request_estimate_id)
            if estimate_id not in (None, ''):
                estimate_id = int(estimate_id)
                cursor.execute('SELECT id, is_locked FROM estimates WHERE id = %s AND project_id = %s', (estimate_id, project_id))
                est = cursor.fetchone()
                if not est:
                    return jsonify({'success': False, 'message': f'Invalid estimate for item: {estimate_id}'}), 400
                if est.get('is_locked'):
                    return jsonify({'success': False, 'message': f'Estimate {estimate_id} is locked. Changes are not permitted.'}), 400
            else:
                estimate_id = None

            job_cost_code_id = item.get('job_cost_code_id') or item.get('project_job_cost_code_id')
            if job_cost_code_id not in (None, ''):
                job_cost_code_id = int(job_cost_code_id)
                cursor.execute('SELECT id FROM project_job_cost_codes WHERE id = %s AND project_id = %s', (job_cost_code_id, project_id))
                if not cursor.fetchone():
                    return jsonify({'success': False, 'message': f'Invalid project job cost code for item: {job_cost_code_id}'}), 400
            else:
                job_cost_code_id = None

            material_item_code = str(item.get('material_item_code') or '').strip() or None

            params = (
                drawing_id,
                project_id,
                estimate_id,
                job_cost_code_id,
                takeoff_type,
                quantity,
                str(item.get('unit') or '').strip() or None,
                str(item.get('description') or '').strip() or None,
                json.dumps(geometry),
                _normalize_color(item.get('color')),
                str(item.get('notes') or '').strip() or None,
                page_number,
                current_user_id,
                material_item_code,
            )

            if item_id:
                cursor.execute(
                    '''
                    UPDATE takeoff_items
                    SET project_id = %s,
                        estimate_id = %s,
                        job_cost_code_id = %s,
                        type = %s,
                        quantity = %s,
                        unit = %s,
                        description = %s,
                        geometry = %s::jsonb,
                        color = %s,
                        notes = %s,
                        page_number = %s,
                        material_item_code = %s
                    WHERE id = %s AND drawing_id = %s AND created_by = %s
                    RETURNING id, drawing_id, project_id, estimate_id, job_cost_code_id, type, quantity, unit,
                              description, geometry, color, notes, page_number, created_by, created_at, material_item_code
                    ''',
                    (
                        project_id,
                        estimate_id,
                        job_cost_code_id,
                        takeoff_type,
                        quantity,
                        params[6],
                        params[7],
                        params[8],
                        params[9],
                        params[10],
                        page_number,
                        material_item_code,
                        int(item_id),
                        drawing_id,
                        current_user_id,
                    ),
                )
                saved = cursor.fetchone()
                if not saved:
                    cursor.execute(
                        '''
                        INSERT INTO takeoff_items (
                            drawing_id, project_id, estimate_id, job_cost_code_id, type, quantity, unit,
                            description, geometry, color, notes, page_number, created_by, created_at, material_item_code
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, NOW(), %s)
                        RETURNING id, drawing_id, project_id, estimate_id, job_cost_code_id, type, quantity, unit,
                                  description, geometry, color, notes, page_number, created_by, created_at, material_item_code
                        ''',
                        params,
                    )
                    saved = cursor.fetchone()
            else:
                cursor.execute(
                    '''
                    INSERT INTO takeoff_items (
                        drawing_id, project_id, estimate_id, job_cost_code_id, type, quantity, unit,
                        description, geometry, color, notes, page_number, created_by, created_at, material_item_code
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, NOW(), %s)
                    RETURNING id, drawing_id, project_id, estimate_id, job_cost_code_id, type, quantity, unit,
                              description, geometry, color, notes, page_number, created_by, created_at, material_item_code
                    ''',
                    params,
                )
                saved = cursor.fetchone()

            keep_ids.append(int(saved['id']))
            saved_items.append(_serialize_takeoff(saved))

        if replace:
            if keep_ids:
                cursor.execute(
                    'DELETE FROM takeoff_items WHERE drawing_id = %s AND created_by = %s AND id <> ALL(%s)',
                    (drawing_id, current_user_id, keep_ids),
                )
            else:
                cursor.execute('DELETE FROM takeoff_items WHERE drawing_id = %s AND created_by = %s', (drawing_id, current_user_id))

        conn.commit()
        return jsonify({'success': True, 'message': 'Takeoffs saved', 'data': saved_items, 'count': len(saved_items)}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to save takeoffs', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/takeoffs/<int:item_id>', methods=['DELETE'])
@token_required
def delete_takeoff_item(current_user_id, current_email, drawing_id: int, item_id: int):
    conn = None
    cursor = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute('DELETE FROM takeoff_items WHERE id = %s AND drawing_id = %s AND created_by = %s', (item_id, drawing_id, current_user_id))
        deleted = cursor.rowcount or 0
        conn.commit()
        if not deleted:
            return jsonify({'success': False, 'message': 'Takeoff item not found'}), 404
        return jsonify({'success': True, 'message': 'Takeoff item deleted'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to delete takeoff item', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/takeoffs/bulk-delete', methods=['POST'])
@token_required
def bulk_delete_takeoff_items(current_user_id, current_email, drawing_id: int):
    conn = None
    cursor = None
    try:
        payload = request.get_json(silent=True) or {}
        ids = payload.get('ids') or []
        if not isinstance(ids, list) or not ids:
            return jsonify({'success': False, 'message': 'ids must be a non-empty array'}), 400
        ids = [int(x) for x in ids if str(x).strip() != '']
        if not ids:
            return jsonify({'success': False, 'message': 'ids must be a non-empty array'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute(
            'DELETE FROM takeoff_items WHERE drawing_id = %s AND created_by = %s AND id = ANY(%s) RETURNING id',
            (drawing_id, current_user_id, ids),
        )
        deleted_rows = cursor.fetchall()
        conn.commit()
        return jsonify({'success': True, 'message': f'Deleted {len(deleted_rows)} takeoff item(s)', 'deleted_count': len(deleted_rows)}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to delete takeoff items', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/takeoffs/bulk-update', methods=['POST'])
@token_required
def bulk_update_takeoff_items(current_user_id, current_email, drawing_id: int):
    conn = None
    cursor = None
    try:
        payload = request.get_json(silent=True) or {}
        ids = payload.get('ids') or []
        if not isinstance(ids, list) or not ids:
            return jsonify({'success': False, 'message': 'ids must be a non-empty array'}), 400
        ids = [int(x) for x in ids if str(x).strip() != '']
        if not ids:
            return jsonify({'success': False, 'message': 'ids must be a non-empty array'}), 400

        estimate_id = payload.get('estimate_id')
        if estimate_id in (None, ''):
            return jsonify({'success': False, 'message': 'estimate_id is required'}), 400
        estimate_id = int(estimate_id)

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute('SELECT id, project_id, is_locked FROM estimates WHERE id = %s', (estimate_id,))
        estimate = cursor.fetchone()
        if not estimate:
            return jsonify({'success': False, 'message': 'Estimate not found'}), 404
        if estimate.get('is_locked'):
            return jsonify({'success': False, 'message': f'Estimate {estimate_id} is locked. Changes are not permitted.'}), 400

        cursor.execute(
            'UPDATE takeoff_items SET estimate_id = %s WHERE drawing_id = %s AND created_by = %s AND id = ANY(%s) RETURNING id',
            (estimate_id, drawing_id, current_user_id, ids),
        )
        updated_rows = cursor.fetchall()
        conn.commit()
        return jsonify({'success': True, 'message': f'Updated {len(updated_rows)} takeoff item(s)', 'updated_count': len(updated_rows), 'estimate_id': estimate_id}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to update takeoff items', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/takeoffs/import', methods=['POST'])
@token_required
def import_takeoffs_to_estimate(current_user_id, current_email, drawing_id: int):
    conn = None
    cursor = None
    try:
        payload = request.get_json(silent=True) or {}
        requested_ids = payload.get('takeoff_item_ids') or []
        if requested_ids and not isinstance(requested_ids, list):
            return jsonify({'success': False, 'message': 'takeoff_item_ids must be an array'}), 400

        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        drawing = _get_drawing_context(cursor, drawing_id)
        if not drawing:
            return jsonify({'success': False, 'message': 'Drawing not found'}), 404

        project_id = int(drawing['project_id'])
        estimate_id = int(payload.get('estimate_id') or 0) or _resolve_estimate_id(cursor, project_id)

        params: List[Any] = [drawing_id]
        filter_sql = ''
        if requested_ids:
            normalized_ids = [int(x) for x in requested_ids]
            filter_sql = ' AND ti.id = ANY(%s)'
            params.append(normalized_ids)

        cursor.execute(
            f'''
            SELECT ti.id, ti.drawing_id, ti.project_id, ti.job_cost_code_id, ti.type,
                   ti.quantity, ti.unit, ti.description, ti.geometry, ti.color, ti.notes,
                   ti.page_number, ti.created_by, ti.created_at, ti.material_item_code,
                   pjcc.job_cost_code_id AS base_job_cost_code_id,
                   jcc.code AS job_cost_code_code,
                   jcc.title AS job_cost_code_title,
                   m.estimated_install_time_hours, m.install_time_unit
            FROM takeoff_items ti
            LEFT JOIN project_job_cost_codes pjcc ON pjcc.id = ti.job_cost_code_id
            LEFT JOIN job_cost_codes jcc ON jcc.id = pjcc.job_cost_code_id
            LEFT JOIN materials m ON m.item_code = ti.material_item_code
            WHERE ti.drawing_id = %s {filter_sql}
            ORDER BY ti.page_number ASC, ti.id ASC
            ''',
            tuple(params),
        )
        items = cursor.fetchall()
        if not items:
            return jsonify({'success': False, 'message': 'No takeoff items found to import'}), 404

        imported_count = 0
        for index, item in enumerate(items, start=1):
            quantity = _decimal_to_float(item.get('quantity'))
            unit = (item.get('unit') or '').strip() or 'EA'
            naming = _build_takeoff_estimate_item_payload(item, drawing, index)

            # Compute labor hours from material install time
            install_hrs = float(item.get('estimated_install_time_hours') or 0)
            install_unit = str(item.get('install_time_unit') or '').strip().lower()
            if install_hrs > 0 and install_unit in ('ft/hr', 'sqft/hr'):
                labor_hours = round(quantity / install_hrs, 4) if install_hrs else 0.0
                labor_calc = f'{quantity} {unit} / {install_hrs} {install_unit}'
                labor_per = install_hrs
            elif install_hrs > 0 and install_unit == 'hr':
                labor_hours = round(quantity * install_hrs, 4)
                labor_calc = f'{quantity} {unit} × {install_hrs} hr/ea'
                labor_per = install_hrs
            else:
                labor_hours = 0.0
                labor_calc = None
                labor_per = None

            cursor.execute(
                '''
                INSERT INTO estimate_items (
                    estimate_id, project_id, item_number, description, quantity, hours, uom,
                    unit_cost, extended_cost, markup_percent, unit_sell, extended_sell,
                    job_cost_code_id, resource_type, planswift_type, planswift_name,
                    planswift_location, drawing_label, source_item, product_number, division,
                    labor_per, labor_calc, notes, order_index
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, 0, 0, 0, 0, 0, %s, 'other', %s, %s, %s, %s, %s, NULL, %s, %s, %s, %s, %s)
                ''',
                (
                    estimate_id,
                    project_id,
                    naming['item_number'],
                    naming['description'],
                    quantity,
                    labor_hours,
                    unit,
                    item.get('base_job_cost_code_id'),
                    item.get('type'),
                    naming['planswift_name'],
                    naming['planswift_location'],
                    drawing.get('sheet_number'),
                    f'takeoff:{item.get("id")}',
                    naming['division'],
                    labor_per,
                    labor_calc,
                    item.get('notes'),
                    index,
                ),
            )
            imported_count += 1

        conn.commit()
        return jsonify({
            'success': True,
            'message': f'Imported {imported_count} takeoff item(s) into estimate',
            'data': {
                'estimate_id': estimate_id,
                'project_id': project_id,
                'imported_count': imported_count,
                'redirect_path': f'/projects/{project_id}?context=active-projects#estimate',
            },
        }), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to import takeoffs', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/takeoffs/push-to-estimate', methods=['POST'])
@token_required
def push_takeoffs_to_estimate(current_user_id, current_email, drawing_id: int):
    return import_takeoffs_to_estimate(current_user_id, current_email, drawing_id)


@drawings_bp.route('/api/drawings/<int:drawing_id>/takeoffs/export.xlsx', methods=['GET'])
@token_required
def export_takeoffs_excel(current_user_id, current_email, drawing_id: int):
    conn = None
    cursor = None
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font, PatternFill
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Excel export requires openpyxl', 'error': str(exc)}), 500

    try:
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        drawing = _get_drawing_context(cursor, drawing_id)
        if not drawing:
            return jsonify({'success': False, 'message': 'Drawing not found'}), 404

        cursor.execute(
            '''
            SELECT ti.id, ti.type, ti.quantity, ti.unit, ti.description, ti.color, ti.page_number, ti.created_at,
                   jcc.code AS job_cost_code_code, jcc.title AS job_cost_code_title
            FROM takeoff_items ti
            LEFT JOIN project_job_cost_codes pjcc ON pjcc.id = ti.job_cost_code_id
            LEFT JOIN job_cost_codes jcc ON jcc.id = pjcc.job_cost_code_id
            WHERE ti.drawing_id = %s
            ORDER BY COALESCE(jcc.code, 'UNASSIGNED') ASC, ti.page_number ASC, ti.id ASC
            ''',
            (drawing_id,),
        )
        rows = cursor.fetchall() or []

        wb = Workbook()
        ws = wb.active
        ws.title = 'Takeoff Summary'
        ws.append(['Sheet', drawing.get('sheet_number') or 'Drawing'])
        ws.append(['Title', drawing.get('title') or ''])
        ws.append(['Generated', datetime.utcnow().isoformat()])
        ws.append([])
        ws.append(['Job Cost Code', 'Description', 'Type', 'Quantity', 'Unit', 'Page', 'Created At'])

        header_fill = PatternFill(fill_type='solid', fgColor='1F2937')
        header_font = Font(color='FFFFFF', bold=True)
        subtotal_fill = PatternFill(fill_type='solid', fgColor='E5E7EB')

        current_group = None
        subtotal = 0.0
        grand_total = 0.0
        group_start_row = ws.max_row + 1

        def flush_group(group_name: str | None):
            nonlocal subtotal
            if not group_name:
                return
            ws.append([group_name, 'Subtotal', '', round(subtotal, 4), '', '', ''])
            for cell in ws[ws.max_row]:
                cell.fill = subtotal_fill
                cell.font = Font(bold=True)
            subtotal = 0.0

        for row in rows:
            group_name = row.get('job_cost_code_code') or 'UNASSIGNED'
            if current_group is None:
                current_group = group_name
            if group_name != current_group:
                flush_group(current_group)
                current_group = group_name

            qty = _decimal_to_float(row.get('quantity'))
            subtotal += qty
            grand_total += qty
            description = row.get('description') or row.get('job_cost_code_title') or f"{_titleize_measurement_type(row.get('type'))} takeoff"
            ws.append([
                group_name,
                description,
                _titleize_measurement_type(row.get('type')),
                qty,
                row.get('unit') or '',
                int(row.get('page_number') or 1),
                _to_iso_date(row.get('created_at')),
            ])

        flush_group(current_group)
        ws.append(['', 'Grand Total', '', round(grand_total, 4), '', '', ''])
        for cell in ws[5]:
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal='center')
        for column in ['A', 'B', 'C', 'D', 'E', 'F', 'G']:
            ws.column_dimensions[column].width = 18 if column != 'B' else 42

        output = BytesIO()
        wb.save(output)
        output.seek(0)
        file_name = f"takeoff_summary_{drawing.get('sheet_number') or drawing_id}.xlsx"
        return send_file(
            output,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            as_attachment=True,
            download_name=file_name,
        )
    except Exception as e:
        return jsonify({'success': False, 'message': 'Failed to export takeoffs', 'error': str(e)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings', methods=['POST'])
@token_required
def upload_drawings(current_user_id, current_email):
    conn = None
    try:
        project_id = request.form.get('project_id', type=int)
        if not project_id:
            return jsonify({'success': False, 'error': 'project_id is required'}), 400

        files = request.files.getlist('files')
        if not files:
            single = request.files.get('file')
            files = [single] if single else []
        if not files:
            return jsonify({'success': False, 'error': 'No files uploaded'}), 400

        drawing_set = (request.form.get('drawing_set') or 'Current Set').strip()
        discipline = (request.form.get('discipline') or 'General').strip()
        status = (request.form.get('status') or 'Published').strip()
        revision = (request.form.get('revision') or '0').strip()

        project_dir = DRAWINGS_ROOT / str(project_id)
        project_dir.mkdir(parents=True, exist_ok=True)

        uploaded_rows: List[Dict[str, Any]] = []

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT sheet_number FROM drawings WHERE project_id = %s', (project_id,))
            used_sheet_numbers = {
                str(row[0] or '').strip().upper()
                for row in cur.fetchall()
                if row and row[0]
            }

            def _unique_sheet_number(base_value: str) -> str:
                base_norm = (base_value or 'DRAWING').strip().upper()[:50] or 'DRAWING'
                if base_norm not in used_sheet_numbers:
                    used_sheet_numbers.add(base_norm)
                    return base_norm

                idx = 2
                while True:
                    suffix = f'-{idx}'
                    candidate = f"{base_norm[: max(1, 50 - len(suffix))]}{suffix}"
                    if candidate not in used_sheet_numbers:
                        used_sheet_numbers.add(candidate)
                        return candidate
                    idx += 1

            for f in files:
                if not f or not f.filename:
                    continue

                original_name = f.filename
                ext = Path(original_name).suffix.lower()
                if ext != '.pdf':
                    return jsonify({'success': False, 'error': f'Only PDF files are supported: {original_name}'}), 400

                title = (request.form.get(f'{original_name}_title') or Path(original_name).stem).strip()
                explicit_sheet_number = (request.form.get(f'{original_name}_sheet_number') or '').strip().upper()
                if explicit_sheet_number:
                    sheet_number = explicit_sheet_number[:50]
                    used_sheet_numbers.add(sheet_number)
                else:
                    auto_sheet = _slug(Path(original_name).stem).upper()[:50] or _extract_sheet_number(original_name)
                    sheet_number = _unique_sheet_number(auto_sheet)

                now_tag = datetime.utcnow().strftime('%Y%m%d%H%M%S%f')
                import uuid as _uuid
                disk_name = f'{_uuid.uuid4().hex}.pdf'
                disk_path = project_dir / disk_name

                cur.execute(
                    '''
                    INSERT INTO drawings (
                        project_id, sheet_number, title, revision, discipline,
                        drawing_set, file_path, status, date_authorized, date_received, uploaded_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, CURRENT_DATE, CURRENT_DATE, NOW())
                    ON CONFLICT (project_id, sheet_number) DO UPDATE
                    SET title = EXCLUDED.title,
                        revision = EXCLUDED.revision,
                        discipline = EXCLUDED.discipline,
                        drawing_set = EXCLUDED.drawing_set,
                        file_path = EXCLUDED.file_path,
                        status = EXCLUDED.status,
                        uploaded_at = NOW(),
                        date_received = CURRENT_DATE
                    RETURNING id, project_id, sheet_number, title, revision, discipline,
                              drawing_set, file_path, status, date_authorized, date_received, uploaded_at
                    ''',
                    (
                        project_id,
                        sheet_number,
                        title,
                        revision,
                        discipline,
                        drawing_set,
                        str(disk_path),
                        status,
                    ),
                )
                uploaded_rows.append(_serialize_drawing(cur.fetchone()))

        conn.commit()

        for row in uploaded_rows:
            row['viewer_url'] = f"/api/drawings/{row['id']}/viewer"
            row['thumbnail_url'] = f"/api/drawings/{row['id']}/thumbnail"

        return jsonify({'success': True, 'data': uploaded_rows, 'count': len(uploaded_rows)}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:project_id>/<int:drawing_id>', methods=['PUT'])
@token_required
def update_drawing(current_user_id, current_email, project_id: int, drawing_id: int):
    conn = None
    try:
        payload = request.get_json(silent=True) or {}
        title = payload.get('drawing_name') if 'drawing_name' in payload else payload.get('title') if 'title' in payload else None
        sheet_number = payload.get('drawing_number') if 'drawing_number' in payload else payload.get('sheet_number') if 'sheet_number' in payload else None
        revision = str(payload.get('revision') or '0').strip() or '0'
        discipline = str(payload.get('discipline') or 'General').strip() or 'General'

        title = str(title).strip() if title is not None else None
        sheet_number = str(sheet_number).strip().upper() if sheet_number is not None else None

        if title is not None and not title:
            return jsonify({'success': False, 'error': 'drawing_name cannot be empty'}), 400
        if sheet_number is not None and not sheet_number:
            return jsonify({'success': False, 'error': 'drawing_number cannot be empty'}), 400

        with conn.cursor() as cur:
            cur.execute(
                'SELECT sheet_number, title, revision, discipline FROM drawings WHERE id = %s AND project_id = %s',
                (drawing_id, project_id),
            )
            existing = cur.fetchone()
            if not existing:
                return jsonify({'success': False, 'error': 'Drawing not found'}), 404

            existing_sheet_number, existing_title, existing_revision, existing_discipline = existing
            sheet_number = (sheet_number or str(existing_sheet_number or '').strip().upper())[:50]
            title = (title or str(existing_title or '').strip())[:200]
            revision = (revision or str(existing_revision or '0').strip() or '0')[:20]
            discipline = (discipline or str(existing_discipline or 'General').strip() or 'General')[:50]

            if not title:
                return jsonify({'success': False, 'error': 'drawing_name is required'}), 400
            if not sheet_number:
                return jsonify({'success': False, 'error': 'drawing_number is required'}), 400

            cur.execute(
                '''
                UPDATE drawings
                SET sheet_number = %s,
                    title = %s,
                    revision = %s,
                    discipline = %s,
                    uploaded_at = NOW()
                WHERE id = %s AND project_id = %s
                RETURNING id, project_id, sheet_number, title, revision, discipline,
                          drawing_set, file_path, status, date_authorized, date_received, uploaded_at
                ''',
                (sheet_number[:50], title[:200], revision[:20], discipline[:50], drawing_id, project_id),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'error': 'Drawing not found'}), 404

        conn.commit()
        data = _serialize_drawing(row)
        data['viewer_url'] = f"/api/drawings/{data['id']}/viewer"
        data['thumbnail_url'] = f"/api/drawings/{data['id']}/thumbnail"
        return jsonify({'success': True, 'data': data}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:project_id>/<int:drawing_id>', methods=['PATCH'])
@token_required
def patch_drawing(current_user_id, current_email, project_id: int, drawing_id: int):
    """Partial update — only the fields present in the JSON body are changed."""
    conn = None
    try:
        payload = request.get_json(silent=True) or {}
        allowed = {'discipline', 'revision', 'sheet_number', 'title', 'drawing_name', 'drawing_number'}
        updates = {k: v for k, v in payload.items() if k in allowed}
        if not updates:
            return jsonify({'success': False, 'error': 'No updatable fields provided'}), 400

        # Normalise field aliases
        if 'drawing_name' in updates:
            updates['title'] = updates.pop('drawing_name')
        if 'drawing_number' in updates:
            updates['sheet_number'] = updates.pop('drawing_number')

        set_clauses = []
        values = []
        if 'discipline' in updates:
            set_clauses.append('discipline = %s')
            values.append(str(updates['discipline'])[:50])
        if 'revision' in updates:
            set_clauses.append('revision = %s')
            values.append(str(updates['revision'])[:20])
        if 'sheet_number' in updates:
            set_clauses.append('sheet_number = %s')
            values.append(str(updates['sheet_number']).strip().upper()[:50])
        if 'title' in updates:
            set_clauses.append('title = %s')
            values.append(str(updates['title'])[:200])

        values.extend([drawing_id, project_id])
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                f'''
                UPDATE drawings
                SET {", ".join(set_clauses)}, uploaded_at = NOW()
                WHERE id = %s AND project_id = %s
                RETURNING id, project_id, sheet_number, title, revision, discipline,
                          drawing_set, file_path, status, date_authorized, date_received, uploaded_at
                ''',
                values,
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'error': 'Drawing not found'}), 404
        conn.commit()
        data = _serialize_drawing(row)
        return jsonify({'success': True, 'data': data}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


    conn = None
    try:
        payload = request.get_json(silent=True) or {}
        title = str(payload.get('drawing_name') or payload.get('title') or '').strip()
        sheet_number = str(payload.get('drawing_number') or payload.get('sheet_number') or '').strip().upper()
        revision = str(payload.get('revision') or '0').strip() or '0'
        discipline = str(payload.get('discipline') or 'General').strip() or 'General'

        if not title:
            return jsonify({'success': False, 'error': 'drawing_name is required'}), 400
        if not sheet_number:
            return jsonify({'success': False, 'error': 'drawing_number is required'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE drawings
                SET sheet_number = %s,
                    title = %s,
                    revision = %s,
                    discipline = %s,
                    uploaded_at = NOW()
                WHERE id = %s AND project_id = %s
                RETURNING id, project_id, sheet_number, title, revision, discipline,
                          drawing_set, file_path, status, date_authorized, date_received, uploaded_at
                ''',
                (sheet_number[:50], title[:200], revision[:20], discipline[:50], drawing_id, project_id),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'error': 'Drawing not found'}), 404

        conn.commit()
        data = _serialize_drawing(row)
        data['viewer_url'] = f"/api/drawings/{data['id']}/viewer"
        data['thumbnail_url'] = f"/api/drawings/{data['id']}/thumbnail"
        return jsonify({'success': True, 'data': data}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:project_id>/<int:drawing_id>', methods=['DELETE'])
@token_required
def delete_drawing(current_user_id, current_email, project_id: int, drawing_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT file_path FROM drawings WHERE id = %s AND project_id = %s', (drawing_id, project_id))
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'error': 'Drawing not found'}), 404

            file_path_raw = row[0]
            cur.execute('DELETE FROM drawings WHERE id = %s AND project_id = %s', (drawing_id, project_id))

        conn.commit()

        try:
            if file_path_raw:
                file_path = Path(str(file_path_raw))
                if file_path.exists() and file_path.is_file():
                    file_path.unlink()
        except Exception:
            pass

        try:
            thumb_path = THUMBS_ROOT / f'{drawing_id}.png'
            if thumb_path.exists() and thumb_path.is_file():
                thumb_path.unlink()
        except Exception:
            pass

        return jsonify({'success': True, 'deleted': True, 'drawing_id': drawing_id}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:project_id>/analyze-pdf', methods=['POST'])
@token_required
def analyze_pdf_for_split(current_user_id, current_email, project_id: int):
    temp_file: Path | None = None
    try:
        uploaded = request.files.get('pdf')
        if not uploaded or not uploaded.filename:
            return jsonify({'success': False, 'error': 'pdf file is required'}), 400

        if Path(uploaded.filename).suffix.lower() != '.pdf':
            return jsonify({'success': False, 'error': 'Only PDF files are supported'}), 400

        project_dir = DRAWINGS_ROOT / str(project_id)
        project_dir.mkdir(parents=True, exist_ok=True)

        temp_file = project_dir / f'_analyze_{datetime.utcnow().strftime("%Y%m%d%H%M%S%f")}.pdf'
        uploaded.save(temp_file)

        page_count = _get_pdf_page_count(temp_file)
        if page_count < 1:
            return jsonify({'success': False, 'error': 'PDF has no pages'}), 400

        return jsonify({'success': True, 'pageCount': page_count}), 200
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        try:
            if temp_file and temp_file.exists():
                temp_file.unlink()
        except Exception:
            pass


@drawings_bp.route('/api/drawings/<int:project_id>/split', methods=['POST'])
@token_required
def split_pdf_and_upload(current_user_id, current_email, project_id: int):
    conn = None
    temp_file: Path | None = None
    split_output_dir: Path | None = None
    try:
        uploaded = request.files.get('pdf')
        if not uploaded or not uploaded.filename:
            return jsonify({'success': False, 'error': 'pdf file is required'}), 400

        if Path(uploaded.filename).suffix.lower() != '.pdf':
            return jsonify({'success': False, 'error': 'Only PDF files are supported'}), 400

        project_dir = DRAWINGS_ROOT / str(project_id)
        project_dir.mkdir(parents=True, exist_ok=True)

        ts = datetime.utcnow().strftime('%Y%m%d%H%M%S%f')
        temp_file = project_dir / f'_split_source_{ts}.pdf'
        split_output_dir = project_dir / f'_split_tmp_{ts}'
        uploaded.save(temp_file)

        split_pages = _split_pdf_pages(temp_file, split_output_dir)
        if not split_pages:
            return jsonify({'success': False, 'error': 'No split pages were generated'}), 400

        conn = get_db_connection()
        uploaded_rows: List[Dict[str, Any]] = []

        with conn.cursor() as cur:
            for idx, page_file in enumerate(split_pages, start=1):
                custom_name = (request.form.get(f'page_{idx}_name') or '').strip()
                base_name = custom_name or f'Page_{idx:03d}'
                sheet_number = _slug(base_name).upper()[:50]
                title = base_name

                final_disk = project_dir / f'{_slug(base_name)}_{datetime.utcnow().strftime("%Y%m%d%H%M%S%f")}.pdf'
                final_disk.write_bytes(page_file.read_bytes())

                cur.execute(
                    '''
                    INSERT INTO drawings (
                        project_id, sheet_number, title, revision, discipline,
                        drawing_set, file_path, status, date_authorized, date_received, uploaded_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, CURRENT_DATE, CURRENT_DATE, NOW())
                    ON CONFLICT (project_id, sheet_number) DO UPDATE
                    SET title = EXCLUDED.title,
                        file_path = EXCLUDED.file_path,
                        drawing_set = EXCLUDED.drawing_set,
                        status = EXCLUDED.status,
                        date_received = CURRENT_DATE,
                        uploaded_at = NOW()
                    RETURNING id, project_id, sheet_number, title, revision, discipline,
                              drawing_set, file_path, status, date_authorized, date_received, uploaded_at
                    ''',
                    (
                        project_id,
                        sheet_number,
                        title,
                        '0',
                        'General',
                        'Split Set',
                        str(final_disk),
                        'Published',
                    ),
                )
                row = _serialize_drawing(cur.fetchone())
                row['viewer_url'] = f"/api/drawings/{row['id']}/viewer"
                row['thumbnail_url'] = f"/api/drawings/{row['id']}/thumbnail"
                uploaded_rows.append(row)

        conn.commit()
        return jsonify({'success': True, 'count': len(uploaded_rows), 'data': uploaded_rows}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()
        try:
            if temp_file and temp_file.exists():
                temp_file.unlink()
        except Exception:
            pass
        try:
            if split_output_dir and split_output_dir.exists():
                for p in split_output_dir.glob('*'):
                    try:
                        p.unlink()
                    except Exception:
                        pass
                split_output_dir.rmdir()
        except Exception:
            pass


@drawings_bp.route('/api/drawings/<int:drawing_id>/annotations', methods=['GET'])
@token_required
def list_annotations(current_user_id, current_email, drawing_id: int):
    conn = None
    try:
        scope = (request.args.get('scope') or 'my').strip().lower()
        conn = get_db_connection()

        query = '''
            SELECT id, drawing_id, user_id, page, type, data, is_published, created_at
            FROM drawing_annotations
            WHERE drawing_id = %s
        '''
        params: List[Any] = [drawing_id]
        if scope == 'published':
            query += ' AND is_published = TRUE'
        else:
            query += ' AND user_id = %s AND is_published = FALSE'
            params.append(current_user_id)

        query += ' ORDER BY page ASC, created_at ASC, id ASC'

        with conn.cursor() as cur:
            cur.execute(query, tuple(params))
            rows = []
            for row in cur.fetchall():
                rows.append(
                    {
                        'id': row[0],
                        'drawing_id': row[1],
                        'user_id': row[2],
                        'page': row[3],
                        'type': row[4],
                        'data': row[5],
                        'is_published': bool(row[6]),
                        'created_at': _to_iso_date(row[7]),
                    }
                )

        return jsonify({'success': True, 'data': rows, 'count': len(rows)}), 200
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/annotations', methods=['POST'])
@token_required
def save_annotations(current_user_id, current_email, drawing_id: int):
    conn = None
    try:
        payload = request.get_json(silent=True) or {}
        page = int(payload.get('page') or 1)
        objects = payload.get('objects') or []
        is_published = bool(payload.get('is_published', False))

        if not isinstance(objects, list):
            return jsonify({'success': False, 'error': 'objects must be an array'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            for obj in objects:
                obj_type = str((obj or {}).get('type') or 'unknown')[:50]
                cur.execute(
                    '''
                    INSERT INTO drawing_annotations (drawing_id, user_id, page, type, data, is_published, created_at)
                    VALUES (%s, %s, %s, %s, %s::jsonb, %s, NOW())
                    ''',
                    (
                        drawing_id,
                        current_user_id,
                        page,
                        obj_type,
                        json.dumps(obj or {}),
                        is_published,
                    ),
                )

        conn.commit()
        return jsonify({'success': True, 'saved': len(objects)}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@drawings_bp.route('/api/drawings/<int:drawing_id>/annotations/publish', methods=['POST'])
@token_required
def publish_my_annotations(current_user_id, current_email, drawing_id: int):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE drawing_annotations
                SET is_published = TRUE
                WHERE drawing_id = %s
                  AND user_id = %s
                  AND COALESCE(is_published, FALSE) = FALSE
                ''',
                (drawing_id, current_user_id),
            )
            updated = cur.rowcount or 0
        conn.commit()
        return jsonify({'success': True, 'published': updated}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# AI Extract  –  POST /api/projects/<project_id>/drawings/ai-extract
# ---------------------------------------------------------------------------
# Renders the title-block corner of each drawing PDF and asks Grok (xAI)
# vision model to identify the sheet number and drawing title.
# Body JSON: { "drawing_ids": [1,2,3] }   — omit to process ALL drawings
#            { "overwrite": true }         — re-process even if title looks good
# ---------------------------------------------------------------------------

def _render_title_block_png(pdf_path: Path, dpi: int = 200) -> bytes:
    """Render the bottom-right ~30% × ~25% of page 0 to PNG bytes (title block)."""
    import fitz  # type: ignore
    with fitz.open(str(pdf_path)) as doc:
        page = doc.load_page(0)
        w, h = page.rect.width, page.rect.height
        clip = fitz.Rect(w * 0.35, h * 0.72, w, h)
        mat = fitz.Matrix(dpi / 72, dpi / 72)
        pix = page.get_pixmap(matrix=mat, clip=clip, alpha=False)
        return pix.tobytes('png')


def _grok_extract_title_block(png_bytes: bytes, filename: str) -> dict:
    """Send a title-block PNG to the Grok vision API; return {sheet_number, title}."""
    import base64
    from openai import OpenAI

    api_key = os.getenv('GROK_API_KEY', '')
    model   = os.getenv('GROK_MODEL', 'grok-2-vision-latest')
    if not api_key:
        raise RuntimeError('GROK_API_KEY not set in environment')

    client = OpenAI(api_key=api_key, base_url='https://api.x.ai/v1')
    b64 = base64.b64encode(png_bytes).decode()

    prompt = (
        'This image is the title-block corner of a construction drawing PDF. '
        'Look carefully for:\n'
        '1. The SHEET NUMBER (e.g. A-101, S-205, M-112, E-001). It is usually '
        'a short alphanumeric code in the very bottom-right of the title block.\n'
        '2. The DRAWING TITLE — a short descriptive name like "FIRST FLOOR PLAN", '
        '"STRUCTURAL DETAILS", "MECHANICAL SCHEDULE", etc.  It is typically printed '
        'in large or bold text just above or near the sheet number.\n\n'
        'Respond ONLY with valid JSON, no markdown, no commentary:\n'
        '{"sheet_number": "...", "title": "..."}\n\n'
        'If you cannot find one of the values, use null for that field.'
    )

    resp = client.chat.completions.create(
        model=model,
        messages=[{
            'role': 'user',
            'content': [
                {'type': 'image_url',
                 'image_url': {'url': f'data:image/png;base64,{b64}', 'detail': 'high'}},
                {'type': 'text', 'text': prompt},
            ],
        }],
        max_tokens=200,
        temperature=0,
    )
    raw = resp.choices[0].message.content or ''
    # Strip possible markdown fences
    raw = re.sub(r'^```[a-z]*\s*|\s*```$', '', raw.strip())
    try:
        result = json.loads(raw)
    except Exception:
        # Try to pull out JSON object with regex
        m = re.search(r'\{.*?\}', raw, re.DOTALL)
        result = json.loads(m.group()) if m else {}
    return {
        'sheet_number': (result.get('sheet_number') or '').strip() or None,
        'title':        (result.get('title')        or '').strip() or None,
    }


@drawings_bp.route('/api/projects/<int:project_id>/drawings/ai-extract', methods=['POST'])
@token_required
def ai_extract_drawings(current_user_id, current_email, project_id: int):
    """Use Grok vision to extract sheet number + title from each drawing's title block."""
    body      = request.get_json(silent=True) or {}
    drawing_ids = body.get('drawing_ids')   # None = all
    overwrite   = bool(body.get('overwrite', False))

    conn = None
    results: list[dict] = []
    errors:  list[dict] = []

    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            if drawing_ids:
                cur.execute(
                    'SELECT id, sheet_number, title, file_path FROM drawings '
                    'WHERE project_id = %s AND id = ANY(%s)',
                    (project_id, drawing_ids),
                )
            else:
                cur.execute(
                    'SELECT id, sheet_number, title, file_path FROM drawings '
                    'WHERE project_id = %s ORDER BY sheet_number',
                    (project_id,),
                )
            rows = cur.fetchall()

        total = len(rows)
        updated = 0

        for row_id, sn, title, file_path in rows:
            # Skip only when overwrite=False AND the title looks like a real
            # human-readable name (not blank, not just the bare filename stem).
            stem = Path(file_path or '').stem or ''
            title_is_filename = (title or '').strip().lower() in (stem.lower(), stem.lower().replace('_', ' '), stem.lower().replace('-', ' '))
            title_looks_real = bool(title) and len((title or '').strip()) > 3 and not title_is_filename
            if not overwrite and title_looks_real:
                results.append({'id': row_id, 'sheet_number': sn, 'title': title, 'status': 'skipped'})
                continue

            # file_path is stored relative to the backend root (e.g. "storage/drawings/528/abc.pdf")
            # Resolve against the backend root directory, not DRAWINGS_ROOT
            BACKEND_ROOT = Path(__file__).resolve().parents[1]
            if file_path and Path(file_path).is_absolute():
                pdf_path = Path(file_path)
            elif file_path:
                pdf_path = BACKEND_ROOT / file_path
            else:
                pdf_path = Path('')
            if not pdf_path.exists():
                errors.append({'id': row_id, 'sheet_number': sn, 'error': 'file not found'})
                continue

            try:
                png_bytes = _render_title_block_png(pdf_path)
                extracted = _grok_extract_title_block(png_bytes, pdf_path.name)
            except Exception as ex:
                errors.append({'id': row_id, 'sheet_number': sn, 'error': str(ex)})
                continue

            new_sn    = (extracted.get('sheet_number') or '').strip() or sn
            new_title = (extracted.get('title') or '').strip() or title

            changed = (new_sn != sn) or (new_title != title)
            if changed:
                with conn.cursor() as cur:
                    cur.execute(
                        'UPDATE drawings SET sheet_number = %s, title = %s WHERE id = %s',
                        (new_sn, new_title, row_id),
                    )
                conn.commit()
                updated += 1

            results.append({
                'id': row_id,
                'old_sheet_number': sn,
                'old_title':        title,
                'sheet_number':     new_sn,
                'title':            new_title,
                'status':           'updated' if changed else 'unchanged',
            })

        return jsonify({
            'success':   True,
            'total':     total,
            'updated':   updated,
            'skipped':   sum(1 for r in results if r.get('status') == 'skipped'),
            'unchanged': sum(1 for r in results if r.get('status') == 'unchanged'),
            'errors':    errors,
            'results':   results,
        }), 200

    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()
