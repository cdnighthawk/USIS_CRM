import json
from datetime import datetime

from flask import jsonify, request
from psycopg2.extras import RealDictCursor

from search import search_bp
from core.auth.routes import default_permissions, get_db_connection, token_required


def _normalize_permissions(value):
    if isinstance(value, dict):
        tabs = value.get('tabs')
        if isinstance(tabs, list):
            return {'tabs': [str(tab) for tab in tabs]}
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return _normalize_permissions(parsed)
        except Exception:
            return default_permissions()
    return default_permissions()


def _get_user_search_context(user_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                '''
                SELECT role, permissions
                FROM users
                WHERE id = %s
                LIMIT 1
                ''',
                (user_id,),
            )
            row = cur.fetchone() or {}
        role = str(row.get('role') or '').strip().lower()
        permissions = _normalize_permissions(row.get('permissions'))
        tabs = {str(tab).strip().lower() for tab in permissions.get('tabs') or [] if str(tab).strip()}
        if role == 'admin':
            tabs.update({'projects', 'rfps', 'documents', 'reports', 'contacts', 'materials', 'financials'})
        return {'role': role, 'tabs': tabs}
    finally:
        if conn:
            conn.close()


def _has_tab_access(search_context, tab_key):
    if not tab_key:
        return True
    return search_context.get('role') == 'admin' or tab_key in (search_context.get('tabs') or set())


def _compute_relevance(query, *parts, updated_at=None):
    q = str(query or '').strip().lower()
    haystack = ' '.join(str(part or '') for part in parts).strip().lower()
    if not q:
        score = 10
    elif haystack == q:
        score = 120
    elif haystack.startswith(q):
        score = 90
    elif any(str(part or '').strip().lower() == q for part in parts):
        score = 100
    elif any(str(part or '').strip().lower().startswith(q) for part in parts):
        score = 75
    elif q in haystack:
        score = 55
    else:
        score = 10

    if updated_at:
        try:
            age_days = max((datetime.utcnow() - updated_at.replace(tzinfo=None)).days, 0)
            score += max(0, 20 - min(age_days, 20))
        except Exception:
            pass
    return score


def _build_result(result_type, title, subtitle, url, relevance, entity_id=None, group=None, metadata=None):
    return {
        'id': f'{result_type}:{entity_id or title}',
        'entity_id': entity_id,
        'type': result_type,
        'group': group or result_type,
        'title': title,
        'subtitle': subtitle,
        'url': url,
        'relevance': relevance,
        'metadata': metadata or {},
    }


def _search_projects(cur, query, per_type_limit):
    if query:
        cur.execute(
            '''
            SELECT id, project_name, project_number, status, updated_at
            FROM projects
            WHERE COALESCE(project_name, '') ILIKE %s
               OR COALESCE(project_number, '') ILIKE %s
               OR COALESCE(status, '') ILIKE %s
            ORDER BY updated_at DESC NULLS LAST
            LIMIT %s
            ''',
            (f'%{query}%', f'%{query}%', f'%{query}%', per_type_limit),
        )
    else:
        cur.execute(
            '''
            SELECT id, project_name, project_number, status, updated_at
            FROM projects
            ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST
            LIMIT %s
            ''',
            (per_type_limit,),
        )
    rows = cur.fetchall() or []
    results = []
    for row in rows:
        title = row['project_name'] or f"Project #{row['id']}"
        subtitle = ' • '.join(part for part in [row.get('project_number') or '', row.get('status') or ''] if part)
        results.append(
            _build_result(
                'project',
                title,
                subtitle,
                f"/project/{row['id']}",
                _compute_relevance(query, title, row.get('project_number'), row.get('status'), updated_at=row.get('updated_at')),
                entity_id=row['id'],
                group='Projects',
                metadata={'status': row.get('status'), 'project_number': row.get('project_number')},
            )
        )
    return results


def _search_rfps(cur, query, per_type_limit):
    if query:
        cur.execute(
            '''
            SELECT r.id, r.title, r.status, r.due_date, r.updated_at,
                   p.project_name, p.project_number, r.project_id
            FROM rfps r
            LEFT JOIN projects p ON p.id = r.project_id
            WHERE COALESCE(r.title, '') ILIKE %s
               OR COALESCE(r.description, '') ILIKE %s
               OR COALESCE(p.project_name, '') ILIKE %s
               OR COALESCE(r.status, '') ILIKE %s
            ORDER BY r.updated_at DESC NULLS LAST, r.created_at DESC NULLS LAST
            LIMIT %s
            ''',
            (f'%{query}%', f'%{query}%', f'%{query}%', f'%{query}%', per_type_limit),
        )
    else:
        cur.execute(
            '''
            SELECT r.id, r.title, r.status, r.due_date, r.updated_at,
                   p.project_name, p.project_number, r.project_id
            FROM rfps r
            LEFT JOIN projects p ON p.id = r.project_id
            ORDER BY r.updated_at DESC NULLS LAST, r.created_at DESC NULLS LAST
            LIMIT %s
            ''',
            (per_type_limit,),
        )
    rows = cur.fetchall() or []
    results = []
    for row in rows:
        title = row['title'] or f"RFP #{row['id']}"
        due_text = row['due_date'].strftime('%m/%d/%Y') if row.get('due_date') else 'No due date'
        project_text = row.get('project_name') or row.get('project_number') or 'No project'
        subtitle = f"{project_text} • {row.get('status') or 'Unknown'} • Due {due_text}"
        results.append(
            _build_result(
                'rfp',
                title,
                subtitle,
                f"/rfps/{row['id']}",
                _compute_relevance(query, title, project_text, row.get('status'), updated_at=row.get('updated_at')),
                entity_id=row['id'],
                group='RFPs',
                metadata={'project_id': row.get('project_id'), 'status': row.get('status'), 'due_date': due_text},
            )
        )
    return results


def _search_drawings(cur, query, per_type_limit):
    if query:
        cur.execute(
            '''
            SELECT d.id, d.project_id, d.sheet_number, d.title, d.discipline, d.updated_at,
                   p.project_name,
                   COALESCE(COUNT(ti.id), 0) AS takeoff_count
            FROM drawings d
            LEFT JOIN projects p ON p.id = d.project_id
            LEFT JOIN takeoff_items ti ON ti.drawing_id = d.id
            WHERE COALESCE(d.sheet_number, '') ILIKE %s
               OR COALESCE(d.title, '') ILIKE %s
               OR COALESCE(d.discipline, '') ILIKE %s
               OR COALESCE(p.project_name, '') ILIKE %s
            GROUP BY d.id, p.project_name
            ORDER BY d.updated_at DESC NULLS LAST, d.uploaded_at DESC NULLS LAST
            LIMIT %s
            ''',
            (f'%{query}%', f'%{query}%', f'%{query}%', f'%{query}%', per_type_limit),
        )
    else:
        cur.execute(
            '''
            SELECT d.id, d.project_id, d.sheet_number, d.title, d.discipline, d.updated_at,
                   p.project_name,
                   COALESCE(COUNT(ti.id), 0) AS takeoff_count
            FROM drawings d
            LEFT JOIN projects p ON p.id = d.project_id
            LEFT JOIN takeoff_items ti ON ti.drawing_id = d.id
            GROUP BY d.id, p.project_name
            ORDER BY d.updated_at DESC NULLS LAST, d.uploaded_at DESC NULLS LAST
            LIMIT %s
            ''',
            (per_type_limit,),
        )
    rows = cur.fetchall() or []
    results = []
    for row in rows:
        title = row.get('sheet_number') or row.get('title') or f"Drawing #{row['id']}"
        subtitle = ' • '.join(
            part for part in [row.get('title') or '', row.get('project_name') or '', f"Takeoffs: {int(row.get('takeoff_count') or 0)}"] if part
        )
        results.append(
            _build_result(
                'drawing',
                title,
                subtitle,
                f"/project/{row['project_id']}",
                _compute_relevance(query, title, row.get('title'), row.get('project_name'), updated_at=row.get('updated_at')),
                entity_id=row['id'],
                group='Drawings',
                metadata={'project_id': row.get('project_id'), 'takeoff_count': int(row.get('takeoff_count') or 0)},
            )
        )
        if int(row.get('takeoff_count') or 0) > 0:
            results.append(
                _build_result(
                    'takeoff',
                    f"Takeoff · {title}",
                    f"{row.get('project_name') or ''} • {int(row.get('takeoff_count') or 0)} takeoff items",
                    f"/project/{row['project_id']}",
                    _compute_relevance(query, title, row.get('title'), 'takeoff', updated_at=row.get('updated_at')) - 2,
                    entity_id=row['id'],
                    group='Drawings',
                    metadata={'project_id': row.get('project_id'), 'drawing_id': row['id']},
                )
            )
    return results


def _search_reports(cur, query, per_type_limit):
    if query:
        cur.execute(
            '''
            SELECT template_id, metadata, updated_at
            FROM report_templates
            WHERE COALESCE(metadata->>'name', '') ILIKE %s
               OR COALESCE(metadata->>'description', '') ILIKE %s
               OR COALESCE(template_id, '') ILIKE %s
            ORDER BY updated_at DESC NULLS LAST
            LIMIT %s
            ''',
            (f'%{query}%', f'%{query}%', f'%{query}%', per_type_limit),
        )
    else:
        cur.execute(
            '''
            SELECT template_id, metadata, updated_at
            FROM report_templates
            ORDER BY updated_at DESC NULLS LAST
            LIMIT %s
            ''',
            (per_type_limit,),
        )
    template_rows = cur.fetchall() or []

    if query:
        cur.execute(
            '''
            SELECT l.id, l.reference_id, l.created_at, p.project_name
            FROM report_generation_logs l
            LEFT JOIN projects p ON p.id = l.reference_id
            WHERE l.report_type = 'bid_package'
              AND (COALESCE(p.project_name, '') ILIKE %s OR COALESCE(l.report_type, '') ILIKE %s)
            ORDER BY l.created_at DESC
            LIMIT %s
            ''',
            (f'%{query}%', f'%{query}%', per_type_limit),
        )
    else:
        cur.execute(
            '''
            SELECT l.id, l.reference_id, l.created_at, p.project_name
            FROM report_generation_logs l
            LEFT JOIN projects p ON p.id = l.reference_id
            WHERE l.report_type = 'bid_package'
            ORDER BY l.created_at DESC
            LIMIT %s
            ''',
            (per_type_limit,),
        )
    bid_package_rows = cur.fetchall() or []

    results = []
    for row in template_rows:
        metadata = row.get('metadata') if isinstance(row.get('metadata'), dict) else {}
        title = metadata.get('name') or row.get('template_id')
        subtitle = metadata.get('description') or 'Report template'
        results.append(
            _build_result(
                'report_template',
                title,
                subtitle,
                '/reports',
                _compute_relevance(query, title, subtitle, row.get('template_id'), updated_at=row.get('updated_at')),
                entity_id=row.get('template_id'),
                group='Reports',
                metadata={'template_id': row.get('template_id')},
            )
        )
    for row in bid_package_rows:
        project_label = row.get('project_name') or f"Project #{row.get('reference_id')}"
        title = f"Bid Package · {project_label}"
        created_at = row.get('created_at')
        created_text = created_at.strftime('%m/%d/%Y %I:%M %p') if created_at else 'Recently generated'
        results.append(
            _build_result(
                'bid_package',
                title,
                f"Generation history • {created_text}",
                '/reports',
                _compute_relevance(query, title, row.get('project_name'), 'bid package', updated_at=created_at),
                entity_id=row.get('id'),
                group='Reports',
                metadata={'project_id': row.get('reference_id'), 'created_at': created_text},
            )
        )
    return results


def _search_people(cur, query, per_type_limit):
    if query:
        cur.execute(
            '''
            SELECT c.id, c.first_name, c.last_name, c.job_title, c.department, c.is_employee,
                   c.company_id, co.company_name, c.updated_at
            FROM contacts c
            LEFT JOIN companies co ON co.id = c.company_id
            WHERE COALESCE(c.first_name, '') ILIKE %s
               OR COALESCE(c.last_name, '') ILIKE %s
               OR COALESCE(c.job_title, '') ILIKE %s
               OR COALESCE(co.company_name, '') ILIKE %s
            ORDER BY c.updated_at DESC NULLS LAST, c.created_at DESC NULLS LAST
            LIMIT %s
            ''',
            (f'%{query}%', f'%{query}%', f'%{query}%', f'%{query}%', per_type_limit),
        )
    else:
        cur.execute(
            '''
            SELECT c.id, c.first_name, c.last_name, c.job_title, c.department, c.is_employee,
                   c.company_id, co.company_name, c.updated_at
            FROM contacts c
            LEFT JOIN companies co ON co.id = c.company_id
            ORDER BY c.updated_at DESC NULLS LAST, c.created_at DESC NULLS LAST
            LIMIT %s
            ''',
            (per_type_limit,),
        )
    contact_rows = cur.fetchall() or []

    if query:
        cur.execute(
            '''
            SELECT eo.id, eo.contact_id, eo.status, eo.position_title, eo.updated_at,
                   c.first_name, c.last_name
            FROM employee_onboardings eo
            JOIN contacts c ON c.id = eo.contact_id
            WHERE COALESCE(c.first_name, '') ILIKE %s
               OR COALESCE(c.last_name, '') ILIKE %s
               OR COALESCE(eo.position_title, '') ILIKE %s
               OR COALESCE(eo.status, '') ILIKE %s
            ORDER BY eo.updated_at DESC NULLS LAST, eo.created_at DESC NULLS LAST
            LIMIT %s
            ''',
            (f'%{query}%', f'%{query}%', f'%{query}%', f'%{query}%', per_type_limit),
        )
    else:
        cur.execute(
            '''
            SELECT eo.id, eo.contact_id, eo.status, eo.position_title, eo.updated_at,
                   c.first_name, c.last_name
            FROM employee_onboardings eo
            JOIN contacts c ON c.id = eo.contact_id
            ORDER BY eo.updated_at DESC NULLS LAST, eo.created_at DESC NULLS LAST
            LIMIT %s
            ''',
            (per_type_limit,),
        )
    onboarding_rows = cur.fetchall() or []

    results = []
    for row in contact_rows:
        full_name = ' '.join(part for part in [row.get('first_name'), row.get('last_name')] if part).strip() or f"Contact #{row['id']}"
        is_employee = bool(row.get('is_employee'))
        subtitle = ' • '.join(part for part in [row.get('job_title') or '', row.get('department') or '', row.get('company_name') or ''] if part)
        results.append(
            _build_result(
                'employee' if is_employee else 'contact',
                full_name,
                subtitle or ('Employee' if is_employee else 'Contact'),
                f"/hr/employees/{row['id']}" if is_employee else '/contacts',
                _compute_relevance(query, full_name, row.get('job_title'), row.get('company_name'), updated_at=row.get('updated_at')),
                entity_id=row['id'],
                group='People',
                metadata={'is_employee': is_employee, 'company_id': row.get('company_id')},
            )
        )
    for row in onboarding_rows:
        full_name = ' '.join(part for part in [row.get('first_name'), row.get('last_name')] if part).strip() or f"Onboarding #{row['id']}"
        subtitle = ' • '.join(part for part in [row.get('position_title') or '', row.get('status') or ''] if part)
        results.append(
            _build_result(
                'onboarding',
                f"Onboarding · {full_name}",
                subtitle or 'Employee onboarding',
                f"/hr/employees/{row['contact_id']}",
                _compute_relevance(query, full_name, row.get('position_title'), row.get('status'), updated_at=row.get('updated_at')),
                entity_id=row['id'],
                group='People',
                metadata={'contact_id': row.get('contact_id'), 'status': row.get('status')},
            )
        )
    return results


def global_search(query: str, current_user_id: int, limit: int = 20, type_filters=None):
    search_context = _get_user_search_context(current_user_id)
    normalized_query = str(query or '').strip()
    filters = {str(item).strip().lower() for item in (type_filters or []) if str(item).strip()}
    per_type_limit = max(5, min(limit, 12))
    conn = None

    try:
        conn = get_db_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            results = []

            if _has_tab_access(search_context, 'projects') and (not filters or filters & {'project'}):
                results.extend(_search_projects(cur, normalized_query, per_type_limit))
            if _has_tab_access(search_context, 'rfps') and (not filters or filters & {'rfp'}):
                results.extend(_search_rfps(cur, normalized_query, per_type_limit))
            if _has_tab_access(search_context, 'documents') and (not filters or filters & {'drawing', 'takeoff'}):
                results.extend(_search_drawings(cur, normalized_query, per_type_limit))
            if _has_tab_access(search_context, 'reports') and (not filters or filters & {'report', 'report_template', 'bid_package'}):
                results.extend(_search_reports(cur, normalized_query, per_type_limit))
            if _has_tab_access(search_context, 'contacts') and (not filters or filters & {'employee', 'contact', 'onboarding'}):
                results.extend(_search_people(cur, normalized_query, per_type_limit))

            results.sort(key=lambda item: (item.get('relevance') or 0), reverse=True)
            deduped = []
            seen = set()
            for item in results:
                key = (item.get('type'), item.get('entity_id'), item.get('title'))
                if key in seen:
                    continue
                seen.add(key)
                deduped.append(item)
                if len(deduped) >= limit:
                    break
            return deduped
    finally:
        if conn:
            conn.close()


@search_bp.route('', methods=['GET'])
@token_required
def search(current_user_id, current_email):
    query = (request.args.get('q') or '').strip()
    limit = request.args.get('limit', 20, type=int) or 20
    limit = max(1, min(limit, 50))
    type_values = request.args.getlist('type') or []
    if len(type_values) == 1 and ',' in type_values[0]:
        type_values = [part.strip() for part in type_values[0].split(',') if part.strip()]

    try:
        results = global_search(query, current_user_id, limit=limit, type_filters=type_values)
        return jsonify({'success': True, 'data': results, 'count': len(results), 'query': query}), 200
    except Exception as exc:
        return jsonify({'success': False, 'message': 'Failed to execute global search', 'error': str(exc)}), 500
