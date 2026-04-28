import csv
import io
import re

from flask import jsonify, request

from core.auth.routes import token_required
from materials import materials_bp
from utils.db import get_db_connection


MATERIAL_SELECT = '''
    SELECT id,
           item_code,
           item_name,
           description,
           manufacturer,
           manufacturer_part_number,
           unit_of_measure,
           unit_cost,
           unit_sell_price,
           markup_percent,
           stock_quantity,
           reorder_point,
           estimated_install_time_hours,
           cost_code,
           category,
           is_active,
           notes,
           last_updated_at,
             created_at,
             mounting_type,
             install_time_unit,
             takeoff_type
    FROM materials
'''


NUMERIC_FIELDS = {
    'unit_cost',
    'unit_sell_price',
    'markup_percent',
    'stock_quantity',
    'reorder_point',
    'estimated_install_time_hours',
}


TEXT_FIELDS = [
    'item_code',
    'item_name',
    'description',
    'manufacturer',
    'manufacturer_part_number',
    'unit_of_measure',
    'cost_code',
    'category',
    'notes',
    'mounting_type',
    'install_time_unit',
    'takeoff_type',
]


CSV_FIELD_ALIASES = {
    'item_code': ['item_code', 'item code', 'code', 'sku', 'part number', 'item number'],
    'item_name': ['item_name', 'item name', 'name'],
    'description': ['description', 'details', 'item description'],
    'manufacturer': ['manufacturer', 'brand', 'vendor'],
    'manufacturer_part_number': ['manufacturer_part_number', 'manufacturer part number', 'manufacturer part #', 'mpn'],
    'unit_of_measure': ['unit_of_measure', 'unit of measure', 'uom', 'unit'],
    'unit_cost': ['unit_cost', 'unit cost', 'cost', 'net cost', 'pricing cost'],
    'unit_sell_price': ['unit_sell_price', 'unit sell price', 'sell price', 'price', 'sale price'],
    'markup_percent': ['markup_percent', 'markup percent', 'markup %', 'markup'],
    'stock_quantity': ['stock_quantity', 'stock qty', 'stock quantity', 'quantity on hand', 'qty on hand', 'quantity'],
    'reorder_point': ['reorder_point', 'reorder point', 'min qty', 'minimum quantity'],
    'estimated_install_time_hours': ['estimated_install_time_hours', 'estimated install time hours', 'labor per', 'labor hours', 'install hours'],
    'cost_code': ['cost_code', 'cost code', 'division', 'csi code'],
    'category': ['category', 'group', 'class'],
    'is_active': ['is_active', 'active', 'status'],
    'notes': ['notes', 'note', 'comments'],
    'mounting_type': ['mounting_type', 'mounting type'],
    'install_time_unit': ['install_time_unit', 'install time unit'],
    'takeoff_type': ['takeoff_type', 'takeoff type'],
}


def _normalize_header(value):
    return re.sub(r'[^a-z0-9]+', '', str(value or '').strip().lower())


def _csv_value(row, field_name):
    for alias in CSV_FIELD_ALIASES.get(field_name, [field_name]):
        normalized = _normalize_header(alias)
        if normalized in row and row[normalized] not in (None, ''):
            return row[normalized]
    return None


def _parse_csv_bool(value, default=True):
    if value in (None, ''):
        return default
    text = str(value).strip().lower()
    if text in {'1', 'true', 't', 'yes', 'y', 'active', 'on'}:
        return True
    if text in {'0', 'false', 'f', 'no', 'n', 'inactive', 'off'}:
        return False
    return default


def _derive_item_code(manufacturer, item_code_raw, manufacturer_part_number, item_name):
    for candidate in (item_code_raw, manufacturer_part_number, item_name):
        text = _normalize_text(candidate)
        if text:
            return text
    manufacturer_text = _normalize_text(manufacturer)
    if manufacturer_text:
        return manufacturer_text
    return None


def _maybe_calculate_markup(unit_cost, unit_sell_price):
    unit_cost = _normalize_number(unit_cost)
    if unit_sell_price in (None, ''):
        return unit_cost, round(unit_cost, 2), 0.0

    unit_sell = _normalize_number(unit_sell_price)
    markup = 0.0
    if unit_cost:
        markup = round(((unit_sell - unit_cost) / unit_cost) * 100.0, 2)
    return unit_cost, unit_sell, markup


def _parse_material_csv_rows(file_text):
    reader = csv.DictReader(io.StringIO(file_text))
    if not reader.fieldnames:
        raise ValueError('CSV file does not contain headers')

    normalized_rows = []
    for raw_row in reader:
        normalized_row = {}
        for key, value in raw_row.items():
            normalized_row[_normalize_header(key)] = value
        normalized_rows.append(normalized_row)
    return normalized_rows


def _to_float(value):
    try:
        return float(value or 0)
    except Exception:
        return 0.0


def _normalize_text(value):
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _normalize_number(value, default=0.0):
    if value in (None, ''):
        return default
    try:
        return float(value)
    except Exception:
        return default


def _normalized_key_sql(column_name):
    return f"regexp_replace(COALESCE({column_name}, ''), '[^A-Za-z0-9]+', '', 'g')"


def _serialize_material(row):
    return {
        'id': row[0],
        'item_code': row[1],
        'item_name': row[2],
        'description': row[3],
        'manufacturer': row[4],
        'manufacturer_part_number': row[5],
        'unit_of_measure': row[6] or 'EA',
        'unit_cost': _to_float(row[7]),
        'unit_sell_price': _to_float(row[8]),
        'markup_percent': _to_float(row[9]),
        'stock_quantity': _to_float(row[10]),
        'reorder_point': _to_float(row[11]),
        'estimated_install_time_hours': _to_float(row[12]),
        'cost_code': row[13],
        'category': row[14],
        'is_active': bool(row[15]),
        'notes': row[16],
        'last_updated_at': row[17].isoformat() if row[17] else None,
        'created_at': row[18].isoformat() if row[18] else None,
        'mounting_type': row[19] if len(row) > 19 else None,
        'install_time_unit': row[20] if len(row) > 20 else None,
        'takeoff_type': row[21] if len(row) > 21 else None,
    }


def _column_exists(cursor, table_name, column_name):
    cursor.execute(
        '''
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = %s AND column_name = %s
        ''',
        (table_name, column_name),
    )
    return cursor.fetchone() is not None


def ensure_materials_table():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS materials (
                    id SERIAL PRIMARY KEY,
                    item_code VARCHAR(50) UNIQUE NOT NULL,
                    item_name VARCHAR(255) NOT NULL,
                    description TEXT,
                    manufacturer VARCHAR(255),
                    manufacturer_part_number VARCHAR(100),
                    unit_of_measure VARCHAR(50) DEFAULT 'EA',
                    unit_cost NUMERIC(14,2) DEFAULT 0.00,
                    unit_sell_price NUMERIC(14,2) DEFAULT 0.00,
                    markup_percent NUMERIC(5,2) DEFAULT 0.00,
                    stock_quantity NUMERIC(14,2) DEFAULT 0.00,
                    reorder_point NUMERIC(14,2) DEFAULT 0.00,
                    estimated_install_time_hours NUMERIC(6,2) DEFAULT 0.00,
                    cost_code VARCHAR(50),
                    category VARCHAR(100),
                    is_active BOOLEAN DEFAULT TRUE,
                    notes TEXT,
                    last_updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    mounting_type VARCHAR(100)
                )
                '''
            )

            additive_columns = [
                ('manufacturer', 'ALTER TABLE materials ADD COLUMN manufacturer VARCHAR(255)'),
                ('manufacturer_part_number', 'ALTER TABLE materials ADD COLUMN manufacturer_part_number VARCHAR(100)'),
                ('unit_of_measure', "ALTER TABLE materials ADD COLUMN unit_of_measure VARCHAR(50) DEFAULT 'EA'"),
                ('unit_cost', 'ALTER TABLE materials ADD COLUMN unit_cost NUMERIC(14,2) DEFAULT 0.00'),
                ('unit_sell_price', 'ALTER TABLE materials ADD COLUMN unit_sell_price NUMERIC(14,2) DEFAULT 0.00'),
                ('markup_percent', 'ALTER TABLE materials ADD COLUMN markup_percent NUMERIC(5,2) DEFAULT 0.00'),
                ('stock_quantity', 'ALTER TABLE materials ADD COLUMN stock_quantity NUMERIC(14,2) DEFAULT 0.00'),
                ('reorder_point', 'ALTER TABLE materials ADD COLUMN reorder_point NUMERIC(14,2) DEFAULT 0.00'),
                ('estimated_install_time_hours', 'ALTER TABLE materials ADD COLUMN estimated_install_time_hours NUMERIC(6,2) DEFAULT 0.00'),
                ('cost_code', 'ALTER TABLE materials ADD COLUMN cost_code VARCHAR(50)'),
                ('category', 'ALTER TABLE materials ADD COLUMN category VARCHAR(100)'),
                ('is_active', 'ALTER TABLE materials ADD COLUMN is_active BOOLEAN DEFAULT TRUE'),
                ('notes', 'ALTER TABLE materials ADD COLUMN notes TEXT'),
                ('last_updated_at', 'ALTER TABLE materials ADD COLUMN last_updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP'),
                ('created_at', 'ALTER TABLE materials ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP'),
                ('mounting_type', 'ALTER TABLE materials ADD COLUMN mounting_type VARCHAR(100)'),
                ('install_time_unit', 'ALTER TABLE materials ADD COLUMN install_time_unit VARCHAR(20)'),
                ('takeoff_type', "ALTER TABLE materials ADD COLUMN takeoff_type VARCHAR(10)"),
            ]

            for column_name, statement in additive_columns:
                if not _column_exists(cur, 'materials', column_name):
                    cur.execute(statement)

            cur.execute('CREATE INDEX IF NOT EXISTS idx_materials_item_code ON materials(item_code)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_materials_manufacturer ON materials(manufacturer)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_materials_category ON materials(category)')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_materials_cost_code ON materials(cost_code)')

        conn.commit()
        try:
            print('✅ materials table ensured (Sage-style material database with pricing, stock, manufacturer, and install time)')
        except UnicodeEncodeError:
            print('materials table ensured (Sage-style material database with pricing, stock, manufacturer, and install time)')
    except Exception as e:
        print(f'Error ensuring materials table: {e}')
    finally:
        if conn:
            conn.close()


@materials_bp.route('/import', methods=['POST'])
@token_required
def import_materials_csv(current_user_id, current_email):
    conn = None
    try:
        uploaded_file = request.files.get('file')
        if not uploaded_file or not uploaded_file.filename:
            return jsonify({'success': False, 'message': 'A CSV file is required'}), 400

        if not uploaded_file.filename.lower().endswith('.csv'):
            return jsonify({'success': False, 'message': 'Please upload a .csv file'}), 400

        raw_bytes = uploaded_file.read()
        if not raw_bytes:
            return jsonify({'success': False, 'message': 'Uploaded CSV is empty'}), 400

        csv_text = raw_bytes.decode('utf-8-sig', errors='replace')
        rows = _parse_material_csv_rows(csv_text)
        if not rows:
            return jsonify({'success': False, 'message': 'CSV file has no data rows'}), 400

        conn = get_db_connection()
        inserted = 0
        updated = 0
        skipped = 0
        errors = []

        with conn.cursor() as cur:
            for index, row in enumerate(rows, start=2):
                try:
                    manufacturer = _normalize_text(_csv_value(row, 'manufacturer'))
                    item_code_raw = _normalize_text(_csv_value(row, 'item_code'))
                    manufacturer_part_number = _normalize_text(_csv_value(row, 'manufacturer_part_number'))
                    item_name = _normalize_text(_csv_value(row, 'item_name'))
                    description = _normalize_text(_csv_value(row, 'description'))
                    unit_of_measure = _normalize_text(_csv_value(row, 'unit_of_measure')) or 'EA'
                    cost_code = _normalize_text(_csv_value(row, 'cost_code'))
                    category = _normalize_text(_csv_value(row, 'category'))
                    notes = _normalize_text(_csv_value(row, 'notes'))
                    mounting_type = _normalize_text(_csv_value(row, 'mounting_type'))
                    install_time_unit = _normalize_text(_csv_value(row, 'install_time_unit'))
                    takeoff_type = _normalize_text(_csv_value(row, 'takeoff_type'))
                    is_active = _parse_csv_bool(_csv_value(row, 'is_active'), default=True)

                    item_code = _derive_item_code(manufacturer, item_code_raw, manufacturer_part_number, item_name)
                    if not item_code:
                        skipped += 1
                        continue

                    if not item_name:
                        item_name = manufacturer_part_number or item_code

                    unit_cost, unit_sell_price, markup_percent = _maybe_calculate_markup(
                        _csv_value(row, 'unit_cost'),
                        _csv_value(row, 'unit_sell_price'),
                    )
                    explicit_markup = _csv_value(row, 'markup_percent')
                    if explicit_markup not in (None, ''):
                        markup_percent = _normalize_number(explicit_markup)
                        if _csv_value(row, 'unit_sell_price') in (None, '') and unit_cost:
                            unit_sell_price = round(unit_cost * (1 + markup_percent / 100.0), 2)

                    stock_quantity = _normalize_number(_csv_value(row, 'stock_quantity'))
                    reorder_point = _normalize_number(_csv_value(row, 'reorder_point'))
                    estimated_install_time_hours = _normalize_number(_csv_value(row, 'estimated_install_time_hours'))

                    cur.execute('SELECT id FROM materials WHERE item_code = %s', (item_code,))
                    existing = cur.fetchone()

                    cur.execute(
                        '''
                        INSERT INTO materials (
                            item_code,
                            item_name,
                            description,
                            manufacturer,
                            manufacturer_part_number,
                            unit_of_measure,
                            unit_cost,
                            unit_sell_price,
                            markup_percent,
                            stock_quantity,
                            reorder_point,
                            estimated_install_time_hours,
                            cost_code,
                            category,
                            is_active,
                            notes,
                            mounting_type,
                            install_time_unit,
                            takeoff_type,
                            last_updated_at,
                            created_at
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                        ON CONFLICT (item_code)
                        DO UPDATE SET
                            item_name = EXCLUDED.item_name,
                            description = EXCLUDED.description,
                            manufacturer = EXCLUDED.manufacturer,
                            manufacturer_part_number = EXCLUDED.manufacturer_part_number,
                            unit_of_measure = EXCLUDED.unit_of_measure,
                            unit_cost = EXCLUDED.unit_cost,
                            unit_sell_price = EXCLUDED.unit_sell_price,
                            markup_percent = EXCLUDED.markup_percent,
                            stock_quantity = EXCLUDED.stock_quantity,
                            reorder_point = EXCLUDED.reorder_point,
                            estimated_install_time_hours = EXCLUDED.estimated_install_time_hours,
                            cost_code = EXCLUDED.cost_code,
                            category = EXCLUDED.category,
                            is_active = EXCLUDED.is_active,
                            notes = EXCLUDED.notes,
                            mounting_type = EXCLUDED.mounting_type,
                            install_time_unit = EXCLUDED.install_time_unit,
                            takeoff_type = EXCLUDED.takeoff_type,
                            last_updated_at = CURRENT_TIMESTAMP
                        RETURNING id
                        ''',
                        (
                            item_code,
                            item_name,
                            description,
                            manufacturer,
                            manufacturer_part_number,
                            unit_of_measure,
                            unit_cost,
                            unit_sell_price,
                            markup_percent,
                            stock_quantity,
                            reorder_point,
                            estimated_install_time_hours,
                            cost_code,
                            category,
                            is_active,
                            notes,
                            mounting_type,
                            install_time_unit,
                            takeoff_type.lower() if takeoff_type else None,
                        ),
                    )
                    cur.fetchone()

                    if existing:
                        updated += 1
                    else:
                        inserted += 1
                except Exception as row_error:
                    skipped += 1
                    errors.append({
                        'row': index,
                        'item_code': _csv_value(row, 'item_code') or _csv_value(row, 'manufacturer_part_number') or _csv_value(row, 'item_name'),
                        'error': str(row_error),
                    })

        conn.commit()
        return jsonify({
            'success': True,
            'message': 'Materials CSV import completed',
            'summary': {
                'inserted': inserted,
                'updated': updated,
                'skipped': skipped,
                'error_count': len(errors),
                'errors': errors[:25],
                'filename': uploaded_file.filename,
                'total_rows': len(rows),
            },
        }), 200
    except ValueError as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': str(e)}), 400
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error importing materials CSV', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@materials_bp.route('', methods=['GET'])
@token_required
def list_materials(current_user_id, current_email):
    conn = None
    try:
        search = (request.args.get('search') or '').strip()
        cost_code = (request.args.get('cost_code') or '').strip()
        category = (request.args.get('category') or '').strip()
        manufacturer = (request.args.get('manufacturer') or '').strip()
        include_inactive = (request.args.get('include_inactive') or 'false').lower() == 'true'
        takeoff_type = (request.args.get('takeoff_type') or '').strip().lower()

        query = MATERIAL_SELECT + '\nWHERE 1=1'
        params = []

        if not include_inactive:
            query += ' AND is_active = TRUE'

        if search:
            query += '''
                AND (
                    item_code ILIKE %s OR
                    item_name ILIKE %s OR
                    COALESCE(description, '') ILIKE %s OR
                    COALESCE(manufacturer, '') ILIKE %s OR
                    COALESCE(manufacturer_part_number, '') ILIKE %s
                )
            '''
            search_term = f'%{search}%'
            params.extend([search_term, search_term, search_term, search_term, search_term])

        if cost_code:
            query += f" AND {_normalized_key_sql('cost_code')} = regexp_replace(%s, '[^A-Za-z0-9]+', '', 'g')"
            params.append(cost_code)

        if category:
            query += ' AND COALESCE(category, \'\') ILIKE %s'
            params.append(category)

        if manufacturer:
            query += ' AND COALESCE(manufacturer, \'\') ILIKE %s'
            params.append(manufacturer)

        if takeoff_type == 'linear':
            query += " AND (takeoff_type = %s OR (takeoff_type = 'area' AND LOWER(COALESCE(install_time_unit, '')) = 'sqft/hr'))"
            params.append(takeoff_type)
        elif takeoff_type in ('count', 'area'):
            query += ' AND takeoff_type = %s'
            params.append(takeoff_type)

        query += ' ORDER BY item_code ASC, item_name ASC'

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(query, tuple(params))
            rows = [_serialize_material(row) for row in cur.fetchall()]
            return jsonify({'success': True, 'data': rows}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching materials', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@materials_bp.route('/<int:material_id>', methods=['GET'])
@token_required
def get_material(current_user_id, current_email, material_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(MATERIAL_SELECT + '\nWHERE id = %s', (material_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Material not found'}), 404
            return jsonify({'success': True, 'data': _serialize_material(row)}), 200
    except Exception as e:
        return jsonify({'success': False, 'message': 'Error fetching material', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@materials_bp.route('', methods=['POST'])
@token_required
def create_material(current_user_id, current_email):
    conn = None
    try:
        payload = request.get_json() or {}

        item_code = _normalize_text(payload.get('item_code'))
        item_name = _normalize_text(payload.get('item_name'))
        if not item_code or not item_name:
            return jsonify({'success': False, 'message': 'item_code and item_name are required'}), 400

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO materials (
                    item_code,
                    item_name,
                    description,
                    manufacturer,
                    manufacturer_part_number,
                    unit_of_measure,
                    unit_cost,
                    unit_sell_price,
                    markup_percent,
                    stock_quantity,
                    reorder_point,
                    estimated_install_time_hours,
                    cost_code,
                    category,
                    is_active,
                    notes,
                    install_time_unit,
                    takeoff_type,
                    last_updated_at,
                    created_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING id,
                          item_code,
                          item_name,
                          description,
                          manufacturer,
                          manufacturer_part_number,
                          unit_of_measure,
                          unit_cost,
                          unit_sell_price,
                          markup_percent,
                          stock_quantity,
                          reorder_point,
                          estimated_install_time_hours,
                          cost_code,
                          category,
                          is_active,
                          notes,
                          install_time_unit,
                          takeoff_type,
                          last_updated_at,
                          created_at
                ''',
                (
                    item_code,
                    item_name,
                    _normalize_text(payload.get('description')),
                    _normalize_text(payload.get('manufacturer')),
                    _normalize_text(payload.get('manufacturer_part_number')),
                    _normalize_text(payload.get('unit_of_measure')) or 'EA',
                    _normalize_number(payload.get('unit_cost')),
                    _normalize_number(payload.get('unit_sell_price')),
                    _normalize_number(payload.get('markup_percent')),
                    _normalize_number(payload.get('stock_quantity')),
                    _normalize_number(payload.get('reorder_point')),
                    _normalize_number(payload.get('estimated_install_time_hours')),
                    _normalize_text(payload.get('cost_code')),
                    _normalize_text(payload.get('category')),
                    payload.get('is_active', True),
                    _normalize_text(payload.get('notes')),
                    _normalize_text(payload.get('install_time_unit')),
                    _normalize_text(payload.get('takeoff_type')).lower() if payload.get('takeoff_type') else None,
                ),
            )
            row = cur.fetchone()
            conn.commit()
            return jsonify({'success': True, 'data': _serialize_material(row), 'message': 'Material created successfully'}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error creating material', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@materials_bp.route('/<int:material_id>', methods=['PUT'])
@token_required
def update_material(current_user_id, current_email, material_id):
    conn = None
    try:
        payload = request.get_json() or {}
        if not payload:
            return jsonify({'success': False, 'message': 'No update payload provided'}), 400

        fields = []
        params = []

        for field in TEXT_FIELDS:
            if field in payload:
                fields.append(f'{field} = %s')
                value = _normalize_text(payload.get(field))
                if field == 'takeoff_type' and value:
                    value = value.lower()
                params.append(value)

        for field in NUMERIC_FIELDS:
            if field in payload:
                fields.append(f'{field} = %s')
                params.append(_normalize_number(payload.get(field)))

        if 'is_active' in payload:
            fields.append('is_active = %s')
            params.append(bool(payload.get('is_active')))

        if not fields:
            return jsonify({'success': False, 'message': 'No valid fields provided for update'}), 400

        fields.append('last_updated_at = CURRENT_TIMESTAMP')
        params.append(material_id)

        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                f'''
                UPDATE materials
                SET {', '.join(fields)}
                WHERE id = %s
                RETURNING id,
                          item_code,
                          item_name,
                          description,
                          manufacturer,
                          manufacturer_part_number,
                          unit_of_measure,
                          unit_cost,
                          unit_sell_price,
                          markup_percent,
                          stock_quantity,
                          reorder_point,
                          estimated_install_time_hours,
                          cost_code,
                          category,
                          is_active,
                          notes,
                          install_time_unit,
                          takeoff_type,
                          last_updated_at,
                          created_at
                ''',
                tuple(params),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Material not found'}), 404
            conn.commit()
            return jsonify({'success': True, 'data': _serialize_material(row), 'message': 'Material updated successfully'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error updating material', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@materials_bp.route('/<int:material_id>', methods=['DELETE'])
@token_required
def delete_material(current_user_id, current_email, material_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                UPDATE materials
                SET is_active = FALSE,
                    last_updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                RETURNING id
                ''',
                (material_id,),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'Material not found'}), 404
            conn.commit()
            return jsonify({'success': True, 'message': 'Material archived successfully'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': 'Error deleting material', 'error': str(e)}), 500
    finally:
        if conn:
            conn.close()
