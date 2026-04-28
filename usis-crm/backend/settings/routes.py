import json
import re

from flask import jsonify, request
from psycopg2.extras import RealDictCursor

from activity.routes import log_activity_event
from core.auth.routes import token_required, is_admin_user
from settings import settings_bp
from utils.db import get_db_connection

DEFAULT_THEME_COLORS = {
    'primary': '#003087',
    'secondary': '#00A36C',
    'accent': '#FF8C00',
    'success': '#00A36C',
    'warning': '#F59E0B',
    'error': '#DC2626',
    'backgroundDefault': '#F8F9FA',
    'textPrimary': '#1F2937',
    'textSecondary': '#4B5563',
    'divider': '#E5E7EB',
}

LEGACY_THEME_COLORS = {
    'primary': '#0066CC',
    'secondary': '#00A36C',
    'accent': '#FF8C00',
    'success': '#00A36C',
    'warning': '#F59E0B',
    'error': '#DC2626',
    'backgroundDefault': '#F8F9FA',
    'textPrimary': '#1F2937',
    'textSecondary': '#4B5563',
    'divider': '#E5E7EB',
}

PROTECTED_COLORS = {
    'localAI': '#7C3AED',
    'grokAI': '#14B8A6',
}

HEX_COLOR_RE = re.compile(r'^#[0-9A-F]{6}$', re.IGNORECASE)


def ensure_company_settings_table():
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS company_settings (
                    id SERIAL PRIMARY KEY,
                    setting_key VARCHAR(100) NOT NULL UNIQUE,
                    setting_value JSONB NOT NULL DEFAULT '{}'::jsonb,
                    updated_by_user_id INTEGER REFERENCES users(id),
                    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )
            cur.execute(
                'CREATE INDEX IF NOT EXISTS idx_company_settings_key ON company_settings(setting_key)'
            )
        conn.commit()
    finally:
        conn.close()


def _normalize_hex(value, fallback):
    raw = str(value or '').strip()
    if not raw:
        return fallback
    normalized = raw if raw.startswith('#') else f'#{raw}'
    normalized = normalized.upper()
    return normalized if HEX_COLOR_RE.match(normalized) else fallback


def _normalize_theme_colors(input_colors):
    input_colors = input_colors or {}
    normalized = {}
    for key, fallback in DEFAULT_THEME_COLORS.items():
        normalized[key] = _normalize_hex(input_colors.get(key), fallback)
    return normalized


def _hex_to_rgb(hex_color):
    value = _normalize_hex(hex_color, '#000000').replace('#', '')
    return int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16)


def _to_linear(channel):
    c = channel / 255
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4


def _luminance(hex_color):
    r, g, b = _hex_to_rgb(hex_color)
    return 0.2126 * _to_linear(r) + 0.7152 * _to_linear(g) + 0.0722 * _to_linear(b)


def _contrast_ratio(color_a, color_b):
    l1 = _luminance(color_a)
    l2 = _luminance(color_b)
    bright = max(l1, l2)
    dark = min(l1, l2)
    return (bright + 0.05) / (dark + 0.05)


def _wcag_error(colors):
    checks = [
        ('Text Primary vs Background', colors['textPrimary'], colors['backgroundDefault'], 4.5),
        ('Text Secondary vs Background', colors['textSecondary'], colors['backgroundDefault'], 3.0),
        ('Primary vs Background', colors['primary'], colors['backgroundDefault'], 3.0),
    ]
    for label, color_a, color_b, minimum in checks:
        ratio = _contrast_ratio(color_a, color_b)
        if ratio < minimum:
            return f'{label} contrast ratio is {ratio:.2f}:1 (minimum {minimum}:1).'
    return None


def _require_admin(user_id):
    if not is_admin_user(user_id):
        return jsonify({'success': False, 'message': 'Admin access required'}), 403
    return None


def _load_theme_settings(conn):
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute(
            '''
            SELECT setting_value
            FROM company_settings
            WHERE setting_key = 'theme'
            LIMIT 1
            '''
        )
        row = cur.fetchone()
    has_saved_theme = bool(row and isinstance((row or {}).get('setting_value'), dict))
    setting_value = (row or {}).get('setting_value') if row else None
    saved_colors = {}
    if isinstance(setting_value, dict):
        saved_colors = setting_value.get('colors') or {}
    if _normalize_theme_colors(saved_colors) == LEGACY_THEME_COLORS:
        return DEFAULT_THEME_COLORS.copy(), False
    colors = _normalize_theme_colors(saved_colors)
    return colors, has_saved_theme


@settings_bp.route('/theme', methods=['GET'])
@token_required
def get_theme_settings(current_user_id, current_email):
    conn = get_db_connection()
    try:
        colors, has_saved_theme = _load_theme_settings(conn)
        return jsonify(
            {
                'success': True,
                'data': {
                    'colors': colors,
                    'protected_colors': PROTECTED_COLORS,
                    'has_saved_theme': has_saved_theme,
                },
            }
        ), 200
    finally:
        conn.close()


@settings_bp.route('/theme', methods=['POST'])
@token_required
def save_theme_settings(current_user_id, current_email):
    admin_error = _require_admin(current_user_id)
    if admin_error:
        return admin_error

    payload = request.get_json(silent=True) or {}
    raw_colors = payload.get('colors') if isinstance(payload.get('colors'), dict) else {}
    normalized_colors = _normalize_theme_colors(raw_colors)

    wcag_error = _wcag_error(normalized_colors)
    if wcag_error:
        return jsonify({'success': False, 'message': wcag_error}), 400

    conn = get_db_connection()
    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                '''
                INSERT INTO company_settings (setting_key, setting_value, updated_by_user_id, created_at, updated_at)
                VALUES (
                    'theme',
                    %s::jsonb,
                    %s,
                    CURRENT_TIMESTAMP,
                    CURRENT_TIMESTAMP
                )
                ON CONFLICT (setting_key)
                DO UPDATE SET
                    setting_value = EXCLUDED.setting_value,
                    updated_by_user_id = EXCLUDED.updated_by_user_id,
                    updated_at = CURRENT_TIMESTAMP
                RETURNING setting_value
                ''',
                (json.dumps({'colors': normalized_colors}), current_user_id),
            )
            row = cur.fetchone() or {}
        conn.commit()

        log_activity_event(
            'theme_settings_saved',
            user_id=current_user_id,
            entity_type='company_settings',
            entity_id=None,
            description='Theme color customization saved',
            metadata={'theme_colors': normalized_colors},
            triggered_by='settings-theme',
        )

        result = (row.get('setting_value') or {}).get('colors') if isinstance(row.get('setting_value'), dict) else normalized_colors
        return jsonify(
            {
                'success': True,
                'message': 'Theme settings saved successfully',
                'data': {
                    'colors': _normalize_theme_colors(result),
                    'protected_colors': PROTECTED_COLORS,
                    'has_saved_theme': True,
                },
            }
        ), 200
    except Exception as exc:
        conn.rollback()
        return jsonify({'success': False, 'message': 'Failed to save theme settings', 'error': str(exc)}), 500
    finally:
        conn.close()


ensure_company_settings_table()
