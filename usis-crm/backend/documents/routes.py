import json
import os
import uuid

from flask import Blueprint, request, jsonify, send_from_directory, current_app, has_app_context
from werkzeug.utils import secure_filename

from activity.routes import log_activity_event
from core.auth.routes import token_required
from documents import documents_bp
from utils.db import get_db_connection

UPLOAD_FOLDER = 'uploads/documents'
ALLOWED_EXTENSIONS = {'pdf', 'dwg', 'doc', 'docx', 'xls', 'xlsx', 'png', 'jpg', 'jpeg'}


def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS


def _normalize_metadata(metadata):
    if isinstance(metadata, dict):
        return metadata
    if isinstance(metadata, str) and metadata.strip():
        try:
            parsed = json.loads(metadata)
            return parsed if isinstance(parsed, dict) else {}
        except Exception:
            return {}
    return {}


def save_project_document_bytes(
    *,
    project_id,
    original_filename,
    file_bytes,
    content_type=None,
    category='general',
    description=None,
    revision=None,
    sheet_number=None,
    discipline=None,
    linked_entity_type=None,
    linked_entity_id=None,
    uploaded_by=None,
    source='manual',
    metadata=None,
):
    """Shared document-save helper used by both manual uploads and Autodesk auto-ingest.

    This reuses the existing Document Hub storage/versioning pattern and does not alter
    the current drag-and-drop / Upload Files UX.
    """
    if not original_filename:
        raise ValueError('original_filename is required')
    if file_bytes is None:
        raise ValueError('file_bytes is required')

    safe_name = secure_filename(original_filename)
    extension = safe_name.rsplit('.', 1)[1].lower() if '.' in safe_name else 'bin'
    stored_filename = f"{uuid.uuid4().hex}.{extension}"
    root_path = current_app.root_path if has_app_context() else os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
    project_upload_dir = os.path.join(root_path, UPLOAD_FOLDER, str(project_id))
    os.makedirs(project_upload_dir, exist_ok=True)

    file_disk_path = os.path.join(project_upload_dir, stored_filename)
    with open(file_disk_path, 'wb') as output_file:
        output_file.write(file_bytes)

    file_size = os.path.getsize(file_disk_path)
    relative_path = os.path.join(UPLOAD_FOLDER, str(project_id), stored_filename).replace('\\', '/')

    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT id, version, parent_document_id
                FROM documents
                WHERE project_id = %s
                  AND original_filename = %s
                  AND is_latest = TRUE
                  AND is_deleted = FALSE
                ORDER BY version DESC
                LIMIT 1
                ''',
                (project_id, safe_name),
            )
            latest_doc = cur.fetchone()

            version = 1
            parent_document_id = None
            if latest_doc:
                latest_id, latest_version, latest_parent_id = latest_doc
                version = (latest_version or 1) + 1
                parent_document_id = latest_parent_id or latest_id
                cur.execute(
                    '''
                    UPDATE documents
                    SET is_latest = FALSE,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = %s
                    ''',
                    (latest_id,),
                )

            cur.execute(
                '''
                INSERT INTO documents (
                    project_id,
                    original_filename,
                    stored_filename,
                    file_path,
                    file_size,
                    content_type,
                    category,
                    description,
                    revision,
                    sheet_number,
                    discipline,
                    version,
                    is_latest,
                    parent_document_id,
                    linked_entity_type,
                    linked_entity_id,
                    uploaded_by,
                    source,
                    metadata
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, TRUE, %s, %s, %s, %s, %s, %s::jsonb)
                RETURNING id
                ''',
                (
                    project_id,
                    safe_name,
                    stored_filename,
                    relative_path,
                    file_size,
                    content_type,
                    category,
                    description,
                    revision,
                    sheet_number,
                    discipline,
                    version,
                    parent_document_id,
                    linked_entity_type,
                    linked_entity_id,
                    uploaded_by,
                    (source or 'manual').strip().lower(),
                    json.dumps(_normalize_metadata(metadata)),
                ),
            )
            document_id = cur.fetchone()[0]
        conn.commit()
        return {'document_id': document_id, 'version': version, 'file_path': relative_path}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def ensure_documents_table():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS documents (
                    id SERIAL PRIMARY KEY,
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    original_filename VARCHAR(255) NOT NULL,
                    stored_filename VARCHAR(255) NOT NULL,
                    file_path TEXT,
                    file_size BIGINT,
                    content_type VARCHAR(100),
                    category VARCHAR(50) DEFAULT 'general',
                    description TEXT,
                    revision VARCHAR(50),
                    sheet_number VARCHAR(50),
                    discipline VARCHAR(50),
                    version INTEGER DEFAULT 1,
                    is_latest BOOLEAN DEFAULT TRUE,
                    parent_document_id INTEGER REFERENCES documents(id),
                    linked_entity_type VARCHAR(50),
                    linked_entity_id INTEGER,
                    uploaded_by INTEGER REFERENCES users(id),
                    source VARCHAR(32) DEFAULT 'manual',
                    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    is_deleted BOOLEAN DEFAULT FALSE,
                    metadata JSONB DEFAULT '{}'
                )
                '''
            )

            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_documents_project
                ON documents(project_id)
                '''
            )
            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_documents_category
                ON documents(category)
                '''
            )
            cur.execute(
                '''
                CREATE INDEX IF NOT EXISTS idx_documents_linked
                ON documents(linked_entity_type, linked_entity_id)
                '''
            )
            cur.execute("ALTER TABLE documents ADD COLUMN IF NOT EXISTS source VARCHAR(32) DEFAULT 'manual'")

        conn.commit()
        print('documents table ensured with Sage/Procore-style fields')
    except Exception as e:
        print(f'Error ensuring documents table: {e}')
    finally:
        if conn:
            conn.close()


@documents_bp.route('/projects/<int:project_id>/documents', methods=['GET'])
@token_required
def get_project_documents(current_user_id, current_email, project_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            query = '''
                SELECT
                    id,
                    original_filename,
                    category,
                    revision,
                    sheet_number,
                    discipline,
                    source,
                    version,
                    is_latest,
                    uploaded_at,
                    description,
                    linked_entity_type,
                    linked_entity_id
                FROM documents
                WHERE project_id = %s
                  AND is_deleted = FALSE
            '''
            params = [project_id]

            category = request.args.get('category')
            linked_entity_type = request.args.get('linked_entity_type')
            linked_entity_id = request.args.get('linked_entity_id')

            if category:
                query += ' AND category = %s'
                params.append(category)

            if linked_entity_type:
                query += ' AND linked_entity_type = %s'
                params.append(linked_entity_type)

            if linked_entity_id is not None and linked_entity_id != '':
                query += ' AND linked_entity_id = %s'
                params.append(int(linked_entity_id))

            query += ' ORDER BY uploaded_at DESC'

            cur.execute(query, tuple(params))
            rows = cur.fetchall()

            documents = []
            for row in rows:
                documents.append(
                    {
                        'id': row[0],
                        'original_filename': row[1],
                        'category': row[2],
                        'revision': row[3],
                        'sheet_number': row[4],
                        'discipline': row[5],
                        'source': row[6],
                        'version': row[7],
                        'is_latest': row[8],
                        'uploaded_at': row[9].isoformat() if row[9] else None,
                        'description': row[10],
                        'linked_entity_type': row[11],
                        'linked_entity_id': row[12],
                    }
                )

            return jsonify(documents), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@documents_bp.route('/projects/<int:project_id>/documents', methods=['POST'])
@token_required
def upload_project_document(current_user_id, current_email, project_id):
    conn = None
    try:
        request.user_id = current_user_id

        if 'file' not in request.files:
            return jsonify({'error': 'No file provided'}), 400

        file = request.files['file']
        if not file or file.filename == '':
            return jsonify({'error': 'No file selected'}), 400

        if not allowed_file(file.filename):
            return jsonify({'error': 'File type not allowed'}), 400

        category = request.form.get('category', 'general')
        description = request.form.get('description')
        revision = request.form.get('revision')
        sheet_number = request.form.get('sheet_number')
        discipline = request.form.get('discipline')
        linked_entity_type = request.form.get('linked_entity_type')
        linked_entity_id_raw = request.form.get('linked_entity_id')
        linked_entity_id = int(linked_entity_id_raw) if linked_entity_id_raw not in (None, '') else None

        payload = save_project_document_bytes(
            project_id=project_id,
            original_filename=file.filename,
            file_bytes=file.read(),
            content_type=file.content_type,
            category=category,
            description=description,
            revision=revision,
            sheet_number=sheet_number,
            discipline=discipline,
            linked_entity_type=linked_entity_type,
            linked_entity_id=linked_entity_id,
            uploaded_by=request.user_id,
            source='manual',
            metadata={'source': 'manual'},
        )

        log_activity_event(
            'document_uploaded',
            user_id=request.user_id,
            entity_type='project',
            entity_id=project_id,
            project_id=project_id,
            description='Documents manually uploaded',
            metadata={
                'document_id': payload['document_id'],
                'source': 'manual',
                'original_filename': secure_filename(file.filename),
            },
            items_created=1,
            triggered_by='document-hub-manual-upload',
        )

        return jsonify({'message': 'Document uploaded successfully', 'document_id': payload['document_id'], 'version': payload['version']}), 201
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@documents_bp.route('/projects/<int:project_id>/bulk', methods=['POST'])
@token_required
def bulk_upload_project_documents(current_user_id, current_email, project_id):
    """Accept multiple files at once and store each as a drawing for this project.

    Supports both regular multi-file form uploads and ZIP files (which are extracted
    and each contained file is imported individually).
    Saves to the drawings table so files appear in the Drawings tab immediately.
    """
    import zipfile, io
    from pathlib import Path
    from datetime import datetime

    files = request.files.getlist('files')
    if not files:
        return jsonify({'error': 'No files provided'}), 400

    # Re-use the drawings storage logic
    try:
        from drawings.routes import DRAWINGS_ROOT, _slug, _extract_sheet_number, _serialize_drawing
    except Exception as exc:
        return jsonify({'error': f'Drawing service unavailable: {exc}'}), 500

    DRAWINGS_ALLOWED = {'pdf', 'dwg', 'dxf', 'doc', 'docx', 'xls', 'xlsx', 'png', 'jpg', 'jpeg'}

    project_dir = DRAWINGS_ROOT / str(project_id)
    project_dir.mkdir(parents=True, exist_ok=True)

    imported = []
    skipped = []
    errors = []

    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute('SELECT sheet_number FROM drawings WHERE project_id = %s', (project_id,))
            used_sheet_numbers = {
                str(row[0] or '').strip().upper()
                for row in cur.fetchall()
                if row and row[0]
            }

            def _unique_sheet(base: str) -> str:
                base_norm = (base or 'DRAWING').strip().upper()[:50] or 'DRAWING'
                if base_norm not in used_sheet_numbers:
                    used_sheet_numbers.add(base_norm)
                    return base_norm
                idx = 2
                while True:
                    suffix = f'-{idx}'
                    candidate = f"{base_norm[:max(1, 50 - len(suffix))]}{suffix}"
                    if candidate not in used_sheet_numbers:
                        used_sheet_numbers.add(candidate)
                        return candidate
                    idx += 1

            def _save_drawing(filename: str, file_bytes: bytes):
                ext = Path(filename).suffix.lstrip('.').lower()
                if ext not in DRAWINGS_ALLOWED:
                    skipped.append(filename)
                    return
                title = Path(filename).stem
                auto_sheet = _slug(title).upper()[:50] or _extract_sheet_number(filename)
                sheet_number = _unique_sheet(auto_sheet)
                now_tag = datetime.utcnow().strftime('%Y%m%d%H%M%S%f')
                disk_name = f'{_slug(sheet_number)}_{now_tag}.{ext}'
                disk_path = project_dir / disk_name
                with open(disk_path, 'wb') as fh:
                    fh.write(file_bytes)
                try:
                    cur.execute(
                        '''
                        INSERT INTO drawings (
                            project_id, sheet_number, title, revision, discipline,
                            drawing_set, file_path, status, date_authorized, date_received, uploaded_at
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, CURRENT_DATE, CURRENT_DATE, NOW())
                        ON CONFLICT (project_id, sheet_number) DO UPDATE
                        SET title = EXCLUDED.title,
                            file_path = EXCLUDED.file_path,
                            uploaded_at = NOW()
                        RETURNING id
                        ''',
                        (project_id, sheet_number, title, '0', 'General',
                         'BC Import', str(disk_path), 'Published'),
                    )
                    row = cur.fetchone()
                    imported.append({'filename': filename, 'drawing_id': row[0] if row else None})
                except Exception as exc:
                    errors.append({'filename': filename, 'error': str(exc)})
                    disk_path.unlink(missing_ok=True)

            for f in files:
                raw = f.read()
                fname = secure_filename(f.filename or 'file')
                ext = fname.rsplit('.', 1)[-1].lower() if '.' in fname else ''

                if ext == 'zip':
                    try:
                        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                            for member in zf.infolist():
                                if member.is_dir():
                                    continue
                                member_name = os.path.basename(member.filename)
                                if not member_name:
                                    continue
                                _save_drawing(member_name, zf.read(member.filename))
                    except zipfile.BadZipFile:
                        errors.append({'filename': fname, 'error': 'Invalid ZIP file'})
                else:
                    _save_drawing(fname, raw)

        conn.commit()
    except Exception as exc:
        conn.rollback()
        return jsonify({'error': str(exc)}), 500
    finally:
        conn.close()

    if imported:
        log_activity_event(
            'drawings_bulk_imported',
            user_id=current_user_id,
            entity_type='project',
            entity_id=project_id,
            project_id=project_id,
            description=f'Bulk imported {len(imported)} drawing(s)',
            metadata={'count': len(imported), 'skipped': len(skipped), 'errors': len(errors)},
            items_created=len(imported),
            triggered_by='bulk-import',
        )

    return jsonify({
        'success': True,
        'imported': len(imported),
        'skipped': len(skipped),
        'errors': errors,
        'files': imported,
    }), 200 if not errors else 207


@documents_bp.route('/projects/<int:project_id>/documents/<int:doc_id>', methods=['DELETE'])
@token_required
def delete_project_document(current_user_id, current_email, project_id, doc_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                'UPDATE documents SET is_deleted = TRUE WHERE id = %s AND project_id = %s',
                (doc_id, project_id),
            )
            conn.commit()
        return jsonify({'message': 'Document deleted'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'error': str(e)}), 500
    finally:
        if conn:
            conn.close()


@documents_bp.route('/projects/<int:project_id>/documents/bulk-docs', methods=['POST'])
@token_required
def bulk_upload_general_documents(current_user_id, current_email, project_id):
    """Bulk import of general (non-drawing) documents into the documents table."""
    import zipfile
    import io

    files = request.files.getlist('files')
    category = request.form.get('category', 'general')
    description = request.form.get('description', '')

    imported = []
    skipped = []
    errors = []

    def _process(filename, file_bytes, content_type):
        try:
            payload = save_project_document_bytes(
                project_id=project_id,
                original_filename=filename,
                file_bytes=file_bytes,
                content_type=content_type or 'application/octet-stream',
                category=category,
                description=description or None,
                uploaded_by=current_user_id,
                source='bulk-import',
                metadata={'source': 'bulk-import'},
            )
            imported.append({'filename': filename, 'document_id': payload['document_id']})
        except Exception as e:
            errors.append({'filename': filename, 'error': str(e)})

    for f in files:
        fname = secure_filename(f.filename or '')
        if not fname:
            skipped.append({'filename': f.filename, 'reason': 'empty filename'})
            continue
        raw = f.read()
        if fname.lower().endswith('.zip'):
            try:
                with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                    for member in zf.infolist():
                        if member.is_dir():
                            continue
                        inner_name = os.path.basename(member.filename)
                        if not inner_name:
                            continue
                        _process(inner_name, zf.read(member), None)
            except Exception as e:
                errors.append({'filename': fname, 'error': f'ZIP error: {e}'})
        else:
            _process(fname, raw, f.content_type)

    if imported:
        log_activity_event(
            'documents_bulk_imported',
            user_id=current_user_id,
            entity_type='project',
            entity_id=project_id,
            project_id=project_id,
            description=f'Bulk imported {len(imported)} document(s)',
            metadata={'count': len(imported), 'skipped': len(skipped), 'errors': len(errors)},
            items_created=len(imported),
            triggered_by='bulk-docs-import',
        )

    return jsonify({
        'success': True,
        'imported': len(imported),
        'skipped': len(skipped),
        'errors': errors,
        'files': imported,
    }), 200 if not errors else 207


@documents_bp.route('/<int:doc_id>/download', methods=['GET'])
@token_required
def download_document(current_user_id, current_email, doc_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                SELECT project_id, stored_filename, original_filename
                FROM documents
                WHERE id = %s
                  AND is_deleted = FALSE
                LIMIT 1
                ''',
                (doc_id,),
            )
            row = cur.fetchone()

            if not row:
                return jsonify({'error': 'Document not found'}), 404

            project_id, stored_filename, original_filename = row
            directory = os.path.join(current_app.root_path, UPLOAD_FOLDER, str(project_id))

            file_full_path = os.path.join(directory, stored_filename)
            if not os.path.exists(file_full_path):
                return jsonify({'error': 'Document not found'}), 404

            return send_from_directory(
                directory,
                stored_filename,
                as_attachment=True,
                download_name=original_filename,
            )
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        if conn:
            conn.close()
