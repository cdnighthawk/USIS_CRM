"""
bc_ingest/routes.py
====================
BuildingConnected .zip Ingest – Backend endpoints.

Endpoints
---------
POST /api/projects/<project_id>/bc-ingest/upload
    Accept a .zip file (multipart/form-data, field name "file").
    Securely extracts contents, classifies each file, generates a thumbnail
    for PDFs, and returns a staging session for the Review & Confirm UI.

POST /api/projects/<project_id>/bc-ingest/confirm
    Body: { session_id, files: [{ temp_id, detected_type, suggested_folder, confirmed }] }
    Moves confirmed files to permanent storage:
      - Drawings  → DrawingViewer (reuses import_drawing_set logic)
      - Specs/Schedules/Other → Document Hub (reuses save_project_document_bytes)
    Fully audit-logged with source='building_connected_zip'.

No Celery required – processing is synchronous and fast for 6-10 files.
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
import shutil
import tempfile
import uuid
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Tuple

from flask import jsonify, request, current_app
from werkzeug.utils import secure_filename

from activity.routes import log_activity_event
from bc_ingest import bc_ingest_bp
from core.auth.routes import token_required
from documents.routes import save_project_document_bytes
from utils.db import get_db_connection

# ---------------------------------------------------------------------------
# In-memory staging store: session_id → { project_id, tmp_dir, files: [...] }
# Cleared on confirmation or after TTL (kept small since 6-10 files at a time)
# ---------------------------------------------------------------------------
_STAGING: Dict[str, Dict[str, Any]] = {}

ALLOWED_ZIP_CONTENT_EXTS = {
    '.pdf', '.dwg', '.png', '.jpg', '.jpeg', '.tif', '.tiff',
    '.doc', '.docx', '.xls', '.xlsx', '.csv',
}

# ---------------------------------------------------------------------------
# Classification helpers
# ---------------------------------------------------------------------------

_DRAWING_PREFIXES = re.compile(
    r'(?:^|[\s_\-])([AGSMEPFCLIT]\d|[AGSMEPFCLIT]-?\d|A\d|G\d|M\d|E\d|S\d|P\d|C\d)',
    re.IGNORECASE,
)

_DRAWING_KEYWORDS = re.compile(
    r'floor[\s_]?plan|finish[\s_]?plan|reflected[\s_]?ceiling|rcp|'
    r'elevation|section|detail|sheet|drawing|plan|site[\s_]?plan|'
    r'\bFP[-_]\d|\bCP[-_]\d|\bA\d[\d.]+|\bG\d[\d.]+',
    re.IGNORECASE,
)

_SPEC_KEYWORDS = re.compile(
    r'div(?:ision)?[\s_\-]?0?[0-9]|specification|spec[\s_]?section|'
    r'project[\s_]?manual|csi|division\s+\d|'
    r'div[\s_]?06|div[\s_]?08|div[\s_]?10|'
    r'toilet[\s_]?partition|door[\s_]?hardware|opening|finish[\s_]?hardware',
    re.IGNORECASE,
)

_SCHEDULE_KEYWORDS = re.compile(
    r'room[\s_]?finish[\s_]?schedule|finish[\s_]?schedule|'
    r'toilet[\s_]?access(?:ory|ories)[\s_]?schedule|'
    r'door[\s_]?schedule|window[\s_]?schedule|equipment[\s_]?schedule|'
    r'hardware[\s_]?schedule',
    re.IGNORECASE,
)

_BID_KEYWORDS = re.compile(
    r'bid[\s_]?form|bid[\s_]?proposal|instructions[\s_]?to[\s_]?bidders|itb',
    re.IGNORECASE,
)

_ADDENDUM_KEYWORDS = re.compile(r'addendum|add[\s_]?\d', re.IGNORECASE)
_COVER_KEYWORDS = re.compile(r'cover[\s_]?sheet|title[\s_]?page|cover[\s_]?page', re.IGNORECASE)

# Files that should always be classified as Other (not a drawing set)
# Any file whose name starts with "Exhibit" (e.g. Exhibit_F1, Exhibit_G, Exhibit_H3, etc.)
_FORCE_OTHER_KEYWORDS = re.compile(r'^exhibit[\s_\-]', re.IGNORECASE)

# Map detected_type → document category (used when saving to Document Hub)
_TYPE_TO_CATEGORY: Dict[str, str] = {
    'Drawing': 'drawing',
    'SpecSection': 'specification',
    'Schedule': 'schedule',
    'BidForm': 'contract',
    'Addendum': 'correspondence',
    'Other': 'general',
}

# Map detected_type → suggested_folder path fragment
_TYPE_TO_FOLDER: Dict[str, str] = {
    'Drawing': 'Drawings',
    'SpecSection': 'Specs',
    'Schedule': 'Schedules',
    'BidForm': 'BidDocuments',
    'Addendum': 'Addenda',
    'Other': 'Other',
}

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


def _classify_file(filename: str, text_snippet: str = '') -> Tuple[str, str, str]:
    """
    Returns (detected_type, confidence, suggested_folder).
    detected_type: Drawing | SpecSection | Schedule | BidForm | Addendum | Other
    confidence: High | Medium | Low
    """
    stem = Path(filename).stem
    ext = Path(filename).suffix.lower()
    combined = f'{stem} {text_snippet[:400]}'

    # ── Force-Other overrides (checked before anything else) ─────────────────
    # Exhibit_F1 and similar exhibit files are never drawing sets
    if _FORCE_OTHER_KEYWORDS.search(stem):
        return 'Other', 'High', 'Other'

    # ── Drawings ─────────────────────────────────────────────────────────────
    # High: sheet prefix match (A2.1, G-001, etc.) or strong filename pattern
    drawing_prefix_hit = bool(_DRAWING_PREFIXES.search(stem))
    drawing_keyword_hit = bool(_DRAWING_KEYWORDS.search(combined))

    if drawing_prefix_hit and ext == '.pdf':
        return 'Drawing', 'High', _drawing_folder(stem)
    if drawing_keyword_hit and ext == '.pdf':
        return 'Drawing', 'Medium', _drawing_folder(stem)

    # ── Schedules ────────────────────────────────────────────────────────────
    if _SCHEDULE_KEYWORDS.search(combined):
        confidence = 'High' if _SCHEDULE_KEYWORDS.search(stem) else 'Medium'
        return 'Schedule', confidence, 'Schedules'

    # ── Spec Sections ────────────────────────────────────────────────────────
    if _SPEC_KEYWORDS.search(combined):
        confidence = 'High' if _SPEC_KEYWORDS.search(stem) else 'Medium'
        folder = _spec_folder(combined)
        return 'SpecSection', confidence, folder

    # ── Bid Form ────────────────────────────────────────────────────────────
    if _BID_KEYWORDS.search(combined):
        return 'BidForm', 'High', 'BidDocuments'

    # ── Addendum ────────────────────────────────────────────────────────────
    if _ADDENDUM_KEYWORDS.search(combined):
        return 'Addendum', 'High', 'Addenda'

    # ── Cover ────────────────────────────────────────────────────────────────
    if _COVER_KEYWORDS.search(combined):
        return 'Other', 'Medium', 'Other/Cover'

    # ── Fallback based on extension ─────────────────────────────────────────
    if ext in ('.dwg',):
        return 'Drawing', 'Medium', 'Drawings/General'
    if ext in ('.xls', '.xlsx', '.csv'):
        return 'Schedule', 'Low', 'Schedules'

    return 'Other', 'Low', 'Other'


def _drawing_folder(stem: str) -> str:
    """Suggest /Drawings/{Discipline}/ from sheet prefix."""
    m = re.match(r'^([A-Z]{1,2})', stem.upper())
    if m:
        disc = _DISCIPLINE_PREFIX_MAP.get(m.group(1), 'General')
        return f'Drawings/{disc}'
    return 'Drawings/General'


def _spec_folder(text: str) -> str:
    """Suggest /Specs/Div{XX}-{Name}/ from text."""
    m = re.search(r'div(?:ision)?[\s_\-]?0?(\d{1,2})', text, re.IGNORECASE)
    if m:
        div_num = m.group(1).zfill(2)
        div_names = {
            '01': 'General-Requirements', '02': 'Existing-Conditions',
            '03': 'Concrete', '04': 'Masonry', '05': 'Metals',
            '06': 'Wood-Plastics-Composites', '07': 'Thermal-Moisture',
            '08': 'Openings', '09': 'Finishes', '10': 'Specialties',
            '11': 'Equipment', '12': 'Furnishings', '13': 'Special-Construction',
        }
        name = div_names.get(div_num, f'Division-{div_num}')
        return f'Specs/Div{div_num}-{name}'
    return 'Specs'


def _generate_thumbnail_b64(pdf_path: Path) -> str | None:
    """Render first page of PDF to base64 PNG for preview. Returns None on failure."""
    try:
        import fitz  # type: ignore  (PyMuPDF – already used by drawings module)
        with fitz.open(pdf_path) as doc:
            if doc.page_count < 1:
                return None
            page = doc.load_page(0)
            pix = page.get_pixmap(matrix=fitz.Matrix(0.3, 0.3), alpha=False)
            png_bytes = pix.tobytes('png')
            return base64.b64encode(png_bytes).decode('utf-8')
    except Exception:
        return None


def _extract_text_snippet(pdf_path: Path, max_chars: int = 600) -> str:
    """Extract text from first page for classification hints."""
    try:
        import fitz  # type: ignore
        with fitz.open(pdf_path) as doc:
            if doc.page_count < 1:
                return ''
            return doc.load_page(0).get_text('text')[:max_chars]
    except Exception:
        return ''


# ---------------------------------------------------------------------------
# Ensure staging table (lightweight – just for audit trail, not required for
# in-memory staging, but keeps a record of each ingest session)
# ---------------------------------------------------------------------------

def ensure_bc_ingest_tables() -> None:
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS bc_ingest_sessions (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    uploaded_by INTEGER,
                    original_zip_name VARCHAR(500),
                    file_count INTEGER DEFAULT 0,
                    status VARCHAR(20) DEFAULT 'pending',
                    confirmed_at TIMESTAMP,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    metadata JSONB DEFAULT '{}'::jsonb
                )
                '''
            )
            cur.execute(
                'CREATE INDEX IF NOT EXISTS idx_bc_ingest_project ON bc_ingest_sessions(project_id)'
            )
        conn.commit()
    except Exception:
        if conn:
            conn.rollback()
        raise
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# Upload & Classify endpoint
# ---------------------------------------------------------------------------

@bc_ingest_bp.route('/<int:project_id>/bc-ingest/upload', methods=['POST'])
@token_required
def bc_ingest_upload(current_user_id, current_email, project_id: int):
    """
    Accept a BuildingConnected .zip, extract, classify, and return staged results.

    Form fields:
      file  – the .zip file (required)

    Returns:
      {
        success: true,
        session_id: "<uuid>",
        files: [
          {
            temp_id: "<uuid>",
            filename: "A2.1-Floor-Plan.pdf",
            detected_type: "Drawing",
            confidence: "High",
            suggested_folder: "Drawings/Architectural",
            thumbnail_b64: "<base64 png or null>",
            text_snippet: "...",
            size_bytes: 123456
          },
          ...
        ]
      }
    """
    if 'file' not in request.files:
        return jsonify({'success': False, 'error': 'No file uploaded (field name must be "file")'}), 400

    upload = request.files['file']
    original_name = (upload.filename or '').strip()
    if not original_name:
        return jsonify({'success': False, 'error': 'Empty filename'}), 400

    ext = Path(original_name).suffix.lower()
    if ext != '.zip':
        return jsonify({'success': False, 'error': 'Only .zip files are accepted'}), 400

    raw_bytes = upload.read()
    if len(raw_bytes) == 0:
        return jsonify({'success': False, 'error': 'Uploaded file is empty'}), 400

    # Verify it is a real ZIP (path-traversal-safe extraction follows)
    if not zipfile.is_zipfile(io.BytesIO(raw_bytes)):
        return jsonify({'success': False, 'error': 'File is not a valid ZIP archive'}), 400

    # Create a temp dir for this session
    session_id = str(uuid.uuid4())
    tmp_dir = Path(tempfile.mkdtemp(prefix=f'bc_ingest_{session_id[:8]}_'))

    staged_files: List[Dict[str, Any]] = []

    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            for member in zf.infolist():
                # ── Security: prevent path traversal ────────────────────────
                member_path = Path(member.filename)
                if member.is_dir():
                    continue
                # Strip any directory components and sanitize
                safe_name = secure_filename(member_path.name)
                if not safe_name:
                    continue
                member_ext = Path(safe_name).suffix.lower()
                if member_ext not in ALLOWED_ZIP_CONTENT_EXTS:
                    continue  # skip unsupported types silently

                # Extract to temp dir
                dest_path = tmp_dir / safe_name
                # Avoid collisions
                counter = 0
                while dest_path.exists():
                    counter += 1
                    dest_path = tmp_dir / f'{Path(safe_name).stem}_{counter}{member_ext}'

                dest_path.write_bytes(zf.read(member))

                # Generate text snippet and thumbnail for PDFs
                text_snippet = ''
                thumbnail_b64 = None
                if member_ext == '.pdf':
                    text_snippet = _extract_text_snippet(dest_path)
                    thumbnail_b64 = _generate_thumbnail_b64(dest_path)

                detected_type, confidence, suggested_folder = _classify_file(
                    safe_name, text_snippet
                )

                temp_id = str(uuid.uuid4())
                staged_files.append({
                    'temp_id': temp_id,
                    'filename': safe_name,
                    'temp_path': str(dest_path),  # stored server-side only
                    'detected_type': detected_type,
                    'confidence': confidence,
                    'suggested_folder': suggested_folder,
                    'thumbnail_b64': thumbnail_b64,
                    'text_snippet': text_snippet[:300],
                    'size_bytes': dest_path.stat().st_size,
                })

    except zipfile.BadZipFile:
        shutil.rmtree(tmp_dir, ignore_errors=True)
        return jsonify({'success': False, 'error': 'Corrupt or invalid ZIP file'}), 400
    except Exception as exc:
        shutil.rmtree(tmp_dir, ignore_errors=True)
        return jsonify({'success': False, 'error': f'Extraction failed: {exc}'}), 500

    if not staged_files:
        shutil.rmtree(tmp_dir, ignore_errors=True)
        return jsonify({'success': False, 'error': 'No supported files found inside the ZIP'}), 400

    # Store session in memory
    _STAGING[session_id] = {
        'project_id': project_id,
        'uploaded_by': current_user_id,
        'tmp_dir': str(tmp_dir),
        'original_zip_name': original_name,
        'files': {f['temp_id']: f for f in staged_files},
    }

    # Persist session record to DB for audit
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                INSERT INTO bc_ingest_sessions
                    (id, project_id, uploaded_by, original_zip_name, file_count, status, metadata)
                VALUES (%s, %s, %s, %s, %s, 'pending', %s::jsonb)
                ''',
                (
                    session_id,
                    project_id,
                    current_user_id,
                    original_name,
                    len(staged_files),
                    json.dumps({'file_names': [f['filename'] for f in staged_files]}),
                ),
            )
        conn.commit()
        conn.close()
    except Exception:
        pass  # non-fatal – in-memory session still works

    # Return to client (exclude server-side temp_path)
    client_files = []
    for f in staged_files:
        client_files.append({
            'temp_id': f['temp_id'],
            'filename': f['filename'],
            'detected_type': f['detected_type'],
            'confidence': f['confidence'],
            'suggested_folder': f['suggested_folder'],
            'thumbnail_b64': f['thumbnail_b64'],
            'text_snippet': f['text_snippet'],
            'size_bytes': f['size_bytes'],
        })

    return jsonify({'success': True, 'session_id': session_id, 'files': client_files}), 200


# ---------------------------------------------------------------------------
# Confirm & Import endpoint
# ---------------------------------------------------------------------------

@bc_ingest_bp.route('/<int:project_id>/bc-ingest/confirm', methods=['POST'])
@token_required
def bc_ingest_confirm(current_user_id, current_email, project_id: int):
    """
    Finalize the ingest: move files to permanent storage.

    Body (JSON):
      {
        "session_id": "<uuid>",
        "files": [
          {
            "temp_id": "<uuid>",
            "detected_type": "Drawing",       // user may have reclassified
            "suggested_folder": "Drawings/Architectural",
            "confirmed": true                  // false = skip this file
          }
        ]
      }

    Returns:
      {
        success: true,
        imported_drawings: [{ id, sheet_number, title, viewer_url }],
        imported_documents: [{ id, filename, category }],
        skipped: ["filename.pdf"],
        errors: []
      }
    """
    body: Dict[str, Any] = request.get_json(force=True, silent=True) or {}
    session_id = (body.get('session_id') or '').strip()
    user_file_list: List[Dict[str, Any]] = body.get('files', [])

    if not session_id:
        return jsonify({'success': False, 'error': 'session_id is required'}), 400

    session = _STAGING.get(session_id)
    if not session:
        return jsonify({'success': False, 'error': 'Session not found or already confirmed. Please re-upload.'}), 404

    if session['project_id'] != project_id:
        return jsonify({'success': False, 'error': 'Session does not belong to this project'}), 403

    staged = session['files']
    tmp_dir = Path(session['tmp_dir'])

    imported_drawings: List[Dict[str, Any]] = []
    imported_documents: List[Dict[str, Any]] = []
    skipped: List[str] = []
    errors: List[str] = []

    for file_meta in user_file_list:
        temp_id = file_meta.get('temp_id', '')
        confirmed = bool(file_meta.get('confirmed', True))
        detected_type = (file_meta.get('detected_type') or 'Other').strip()
        suggested_folder = (file_meta.get('suggested_folder') or _TYPE_TO_FOLDER.get(detected_type, 'Other')).strip()

        staged_file = staged.get(temp_id)
        if not staged_file:
            errors.append(f'Unknown temp_id: {temp_id}')
            continue

        filename = staged_file['filename']
        if not confirmed:
            skipped.append(filename)
            continue

        temp_path = Path(staged_file['temp_path'])
        if not temp_path.exists():
            errors.append(f'Temp file missing for {filename} – please re-upload')
            continue

        try:
            file_bytes = temp_path.read_bytes()

            if detected_type == 'Drawing':
                # ── Import to DrawingViewer ──────────────────────────────────
                result = _import_drawing_bytes(
                    project_id=project_id,
                    filename=filename,
                    file_bytes=file_bytes,
                    drawing_set=f'BC-{session["original_zip_name"]}',
                    user_id=current_user_id,
                    suggested_folder=suggested_folder,
                )
                imported_drawings.extend(result.get('sheets', []))
                if result.get('errors'):
                    errors.extend([f'{filename}: {e}' for e in result['errors']])
            else:
                # ── Save to Document Hub ─────────────────────────────────────
                category = _TYPE_TO_CATEGORY.get(detected_type, 'general')
                doc_id = save_project_document_bytes(
                    project_id=project_id,
                    original_filename=filename,
                    file_bytes=file_bytes,
                    content_type=_guess_content_type(filename),
                    category=category,
                    description=f'Imported from BuildingConnected – {suggested_folder}',
                    uploaded_by=current_user_id,
                    source='building_connected_zip',
                    metadata={
                        'bc_session_id': session_id,
                        'detected_type': detected_type,
                        'suggested_folder': suggested_folder,
                        'original_zip': session['original_zip_name'],
                    },
                )
                imported_documents.append({
                    'id': doc_id,
                    'filename': filename,
                    'category': category,
                    'folder': suggested_folder,
                })

            # ── Audit log each file ──────────────────────────────────────────
            try:
                log_activity_event(
                    project_id=project_id,
                    user_id=current_user_id,
                    action_type='bc_zip_file_imported',
                    description=(
                        f'BC ingest: {filename} → {detected_type} '
                        f'({suggested_folder}) from {session["original_zip_name"]}'
                    ),
                    metadata={
                        'session_id': session_id,
                        'filename': filename,
                        'detected_type': detected_type,
                        'folder': suggested_folder,
                        'source': 'building_connected_zip',
                    },
                )
            except Exception:
                pass  # audit failure must not block import

        except Exception as exc:
            errors.append(f'{filename}: {exc}')

    # ── Mark session confirmed, clean up temp dir ────────────────────────────
    try:
        shutil.rmtree(tmp_dir, ignore_errors=True)
    except Exception:
        pass

    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE bc_ingest_sessions SET status='confirmed', confirmed_at=NOW() WHERE id=%s",
                (session_id,),
            )
        conn.commit()
        conn.close()
    except Exception:
        pass

    del _STAGING[session_id]

    # Audit: session-level summary
    try:
        log_activity_event(
            project_id=project_id,
            user_id=current_user_id,
            action_type='bc_zip_ingest_confirmed',
            description=(
                f'BuildingConnected zip ingest confirmed for {session["original_zip_name"]}: '
                f'{len(imported_drawings)} drawing(s), {len(imported_documents)} doc(s), '
                f'{len(skipped)} skipped, {len(errors)} error(s)'
            ),
            metadata={
                'session_id': session_id,
                'original_zip': session['original_zip_name'],
                'drawing_count': len(imported_drawings),
                'document_count': len(imported_documents),
                'skipped_count': len(skipped),
                'error_count': len(errors),
                'source': 'building_connected_zip',
            },
        )
    except Exception:
        pass

    return jsonify({
        'success': True,
        'imported_drawings': imported_drawings,
        'imported_documents': imported_documents,
        'skipped': skipped,
        'errors': errors,
    }), 200


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _guess_content_type(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    return {
        '.pdf': 'application/pdf',
        '.doc': 'application/msword',
        '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.xls': 'application/vnd.ms-excel',
        '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        '.csv': 'text/csv',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.tif': 'image/tiff',
        '.tiff': 'image/tiff',
        '.dwg': 'application/acad',
    }.get(ext, 'application/octet-stream')


def _import_drawing_bytes(
    *,
    project_id: int,
    filename: str,
    file_bytes: bytes,
    drawing_set: str,
    user_id: int,
    suggested_folder: str,
) -> Dict[str, Any]:
    """
    Import a PDF (or image) as drawing sheet(s) into DrawingViewer.
    Reuses the same storage paths and table as drawings/routes.py.
    For multi-page PDFs, each page becomes a separate drawing row.
    """
    import tempfile as _tmpmod

    try:
        import fitz  # type: ignore
    except ImportError:
        return {'sheets': [], 'errors': ['PyMuPDF (fitz) not installed – cannot import drawings']}

    from drawings.routes import (
        DRAWINGS_ROOT,
        THUMBS_ROOT,
        _parse_title_block_regex,
        _extract_text_from_page,
        _extract_pdf_page_labels,
        _DISCIPLINE_PREFIX_MAP,
        _VALID_DISCIPLINES,
    )

    sheets: List[Dict[str, Any]] = []
    errors: List[str] = []

    work_dir = Path(_tmpmod.mkdtemp(prefix='bc_draw_'))
    try:
        src_path = work_dir / secure_filename(filename)
        src_path.write_bytes(file_bytes)
        ext = src_path.suffix.lower()

        # Convert images to PDF first
        if ext in ('.png', '.jpg', '.jpeg', '.tif', '.tiff'):
            img_doc = fitz.open(src_path)
            pdf_bytes = img_doc.convert_to_pdf()
            img_doc.close()
            pdf_path = src_path.with_suffix('.pdf')
            pdf_path.write_bytes(pdf_bytes)
        elif ext == '.pdf':
            pdf_path = src_path
        else:
            return {'sheets': [], 'errors': [f'Unsupported drawing format: {ext}']}

        with fitz.open(pdf_path) as doc:
            page_count = doc.page_count
            if page_count == 0:
                return {'sheets': [], 'errors': ['PDF has no pages']}

            page_labels = _extract_pdf_page_labels(pdf_path)

            for pg_idx in range(page_count):
                try:
                    # Extract page as single PDF
                    page_filename = f'{Path(filename).stem}_p{pg_idx + 1}.pdf'
                    page_path = work_dir / page_filename
                    single = fitz.open()
                    single.insert_pdf(doc, from_page=pg_idx, to_page=pg_idx)
                    single.save(page_path)
                    single.close()

                    # Parse title block
                    text = _extract_text_from_page(page_path, 0)
                    pg_label = page_labels[pg_idx] if pg_idx < len(page_labels) else None
                    meta = _parse_title_block_regex(
                        filename if page_count == 1 else page_filename,
                        text,
                        pdf_path=page_path,
                        page_label=pg_label,
                    )
                    sheet_number = meta['sheet_number']
                    title = meta['sheet_title']
                    discipline = meta['discipline']
                    revision = meta['revision']

                    # Ensure discipline from folder hint if unknown
                    if discipline == 'General' and 'Architectural' in suggested_folder:
                        discipline = 'Architectural'

                    # Save PDF file to drawings storage
                    DRAWINGS_ROOT.mkdir(parents=True, exist_ok=True)
                    stored_name = f'{uuid.uuid4().hex}.pdf'
                    dest = DRAWINGS_ROOT / str(project_id) / stored_name
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(page_path.read_bytes())

                    rel_path = str(dest.relative_to(
                        Path(current_app.root_path)
                    )).replace('\\', '/')

                    # Generate thumbnail
                    thumb_path_str: str | None = None
                    try:
                        with fitz.open(dest) as td:
                            tp = td.load_page(0)
                            pix = tp.get_pixmap(matrix=fitz.Matrix(0.45, 0.45), alpha=False)
                            THUMBS_ROOT.mkdir(parents=True, exist_ok=True)
                            thumb_file = THUMBS_ROOT / f'{uuid.uuid4().hex}.png'
                            pix.save(thumb_file)
                            thumb_path_str = str(thumb_file.relative_to(
                                Path(current_app.root_path)
                            )).replace('\\', '/')
                    except Exception:
                        pass

                    # Upsert drawing row
                    conn = get_db_connection()
                    try:
                        with conn.cursor() as cur:
                            cur.execute(
                                '''
                                INSERT INTO drawings (
                                    project_id, sheet_number, title, revision, discipline,
                                    drawing_set, file_path, status, import_source,
                                    original_filename, thumbnail_path, page_number
                                )
                                VALUES (%s, %s, %s, %s, %s, %s, %s, 'Published',
                                        'building_connected_zip', %s, %s, %s)
                                ON CONFLICT (project_id, sheet_number) DO UPDATE SET
                                    title = EXCLUDED.title,
                                    revision = EXCLUDED.revision,
                                    discipline = EXCLUDED.discipline,
                                    drawing_set = EXCLUDED.drawing_set,
                                    file_path = EXCLUDED.file_path,
                                    import_source = EXCLUDED.import_source,
                                    original_filename = EXCLUDED.original_filename,
                                    thumbnail_path = EXCLUDED.thumbnail_path,
                                    page_number = EXCLUDED.page_number,
                                    uploaded_at = NOW()
                                RETURNING id
                                ''',
                                (
                                    project_id, sheet_number, title, revision, discipline,
                                    drawing_set, rel_path,
                                    filename, thumb_path_str, pg_idx + 1,
                                ),
                            )
                            row = cur.fetchone()
                            drawing_id = row[0] if row else None
                        conn.commit()
                    finally:
                        conn.close()

                    if drawing_id:
                        sheets.append({
                            'id': drawing_id,
                            'sheet_number': sheet_number,
                            'title': title,
                            'discipline': discipline,
                            'page': pg_idx + 1,
                            'viewer_url': f'/api/drawings/{drawing_id}/viewer',
                            'thumbnail_url': f'/api/drawings/{drawing_id}/thumbnail',
                        })

                except Exception as page_exc:
                    errors.append(f'Page {pg_idx + 1} of {filename}: {page_exc}')

    except Exception as exc:
        errors.append(str(exc))
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)

    return {'sheets': sheets, 'errors': errors}
