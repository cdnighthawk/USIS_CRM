"""
Job Cost Codes API Routes
"""

from flask import Blueprint, jsonify, request
import psycopg2
from psycopg2.extras import RealDictCursor
import os
from dotenv import load_dotenv

load_dotenv()

# Create blueprint
job_cost_codes = Blueprint('job_cost_codes', __name__, url_prefix='/api')

def get_db_connection():
    """Get database connection"""
    conn = psycopg2.connect(
        host=os.getenv('DB_HOST', 'localhost'),
        database=os.getenv('DB_NAME', 'CRM'),
        user=os.getenv('DB_USER', 'postgres'),
        password=os.getenv('DB_PASSWORD', 'Cosette1!2')
    )
    return conn

def ensure_project_job_cost_codes_table(cur):
    """Ensure the project-job-cost-code selection table exists."""
    cur.execute(
        '''
        CREATE TABLE IF NOT EXISTS project_job_cost_codes (
            id SERIAL PRIMARY KEY,
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            job_cost_code_id INTEGER NOT NULL REFERENCES job_cost_codes(id) ON DELETE CASCADE,
            created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(project_id, job_cost_code_id)
        )
        '''
    )

def get_saved_project_job_cost_codes(cur, project_id):
    """Fetch saved job cost code selections for a project."""
    ensure_project_job_cost_codes_table(cur)
    cur.execute(
        '''
        SELECT jcc.id, jcc.code, jcc.title, jcc.level, jcc.created_at
        FROM project_job_cost_codes pjcc
        JOIN job_cost_codes jcc ON jcc.id = pjcc.job_cost_code_id
        WHERE pjcc.project_id = %s
        ORDER BY jcc.level ASC, jcc.code ASC
        ''',
        (project_id,)
    )
    return [dict(row) for row in cur.fetchall()]

@job_cost_codes.route('/job-cost-codes', methods=['GET'])
def get_job_cost_codes():
    """Get all job cost codes"""
    try:
        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        
        # Get pagination parameters
        page = request.args.get('page', 1, type=int)
        limit = request.args.get('limit', 500, type=int)
        level = request.args.get('level', None, type=int)
        
        offset = (page - 1) * limit
        
        # Build query
        query = 'SELECT id, code, title, level, created_at FROM job_cost_codes'
        count_query = 'SELECT COUNT(*) as total FROM job_cost_codes'
        params = []
        
        # Add level filter if provided
        if level:
            query += ' WHERE level = %s'
            count_query += ' WHERE level = %s'
            params.append(level)
        
        # Add ordering and pagination
        query += ' ORDER BY level ASC, code ASC LIMIT %s OFFSET %s'
        params.extend([limit, offset])
        
        # Get total count
        cur.execute(count_query, params[:-2] if level else [])
        total_result = cur.fetchone()
        total = total_result['total'] if total_result else 0
        
        # Get data
        cur.execute(query, params)
        data = cur.fetchall()
        
        # Convert to list of dicts
        job_codes = [dict(row) for row in data]
        
        cur.close()
        conn.close()
        
        return jsonify({
            'data': job_codes,
            'total': total,
            'count': len(job_codes),
            'page': page,
            'limit': limit
        }), 200
        
    except Exception as e:
        print(f"Error fetching job cost codes: {e}")
        return jsonify({'error': str(e)}), 500

@job_cost_codes.route('/job-cost-codes/applicable/<int:project_id>', methods=['GET'])
def get_applicable_job_cost_codes(project_id):
    """Get job cost codes applicable to a specific project based on its trades"""
    try:
        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        
        # Get project trades
        cur.execute(
            'SELECT trade, market_sector FROM projects WHERE id = %s',
            (project_id,)
        )
        project = cur.fetchone()
        
        if not project:
            return jsonify({'error': 'Project not found'}), 404

        saved_codes = get_saved_project_job_cost_codes(cur, project_id)
        if saved_codes:
            cur.close()
            conn.close()
            return jsonify({
                'data': saved_codes,
                'count': len(saved_codes),
                'project_id': project_id,
                'trades': [],
                'source': 'selected'
            }), 200
        
        # Get trades as keywords to search for matching codes
        trades_keywords = []
        if project.get('trade'):
            trades_keywords.append(project['trade'].lower())
        if project.get('market_sector'):
            trades_keywords.append(project['market_sector'].lower())
        
        # Get all job cost codes and filter based on title/code match with trades
        query = 'SELECT id, code, title, level, created_at FROM job_cost_codes ORDER BY code ASC'
        cur.execute(query)
        all_codes = cur.fetchall()
        
        # Filter codes that match project trades
        applicable_codes = []
        if trades_keywords:
            for code in all_codes:
                code_text = (f"{code['code']} {code['title']}").lower()
                for keyword in trades_keywords:
                    if keyword and len(keyword) > 2 and keyword in code_text:
                        applicable_codes.append(dict(code))
                        break
        
        # If no matches found by keywords, return top-level codes (divisions)
        if not applicable_codes:
            applicable_codes = [dict(c) for c in all_codes if c['level'] == 1]
        
        cur.close()
        conn.close()
        
        return jsonify({
            'data': applicable_codes,
            'count': len(applicable_codes),
            'project_id': project_id,
            'trades': trades_keywords,
            'source': 'suggested'
        }), 200
        
    except Exception as e:
        print(f"Error fetching applicable job cost codes: {e}")
        return jsonify({'error': str(e)}), 500

@job_cost_codes.route('/job-cost-codes/project/<int:project_id>/selected', methods=['GET'])
def get_selected_project_job_cost_codes(project_id):
    """Get saved job cost code selections for a project."""
    try:
        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute('SELECT id FROM projects WHERE id = %s', (project_id,))
        project = cur.fetchone()
        if not project:
            cur.close()
            conn.close()
            return jsonify({'error': 'Project not found'}), 404

        saved_codes = get_saved_project_job_cost_codes(cur, project_id)

        cur.close()
        conn.close()

        return jsonify({
            'data': saved_codes,
            'count': len(saved_codes),
            'project_id': project_id
        }), 200

    except Exception as e:
        print(f"Error fetching selected project job cost codes: {e}")
        return jsonify({'error': str(e)}), 500

@job_cost_codes.route('/job-cost-codes/project/<int:project_id>/selected', methods=['PUT'])
def save_selected_project_job_cost_codes(project_id):
    """Persist selected job cost codes for a project."""
    try:
        payload = request.get_json() or {}
        job_cost_code_ids = payload.get('job_cost_code_ids', [])

        if not isinstance(job_cost_code_ids, list):
            return jsonify({'error': 'job_cost_code_ids must be an array'}), 400

        normalized_ids = []
        for code_id in job_cost_code_ids:
            try:
                normalized_ids.append(int(code_id))
            except (TypeError, ValueError):
                return jsonify({'error': 'job_cost_code_ids must contain integers only'}), 400

        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)

        cur.execute('SELECT id FROM projects WHERE id = %s', (project_id,))
        project = cur.fetchone()
        if not project:
            cur.close()
            conn.close()
            return jsonify({'error': 'Project not found'}), 404

        ensure_project_job_cost_codes_table(cur)

        if normalized_ids:
            cur.execute(
                'SELECT id FROM job_cost_codes WHERE id = ANY(%s)',
                (normalized_ids,)
            )
            found_ids = {row['id'] for row in cur.fetchall()}
            missing_ids = sorted(set(normalized_ids) - found_ids)
            if missing_ids:
                cur.close()
                conn.close()
                return jsonify({'error': f'Invalid job cost code ids: {missing_ids}'}), 400

        cur.execute('DELETE FROM project_job_cost_codes WHERE project_id = %s', (project_id,))

        for code_id in normalized_ids:
            cur.execute(
                '''
                INSERT INTO project_job_cost_codes (project_id, job_cost_code_id)
                VALUES (%s, %s)
                ON CONFLICT (project_id, job_cost_code_id) DO NOTHING
                ''',
                (project_id, code_id)
            )

        saved_codes = get_saved_project_job_cost_codes(cur, project_id)
        conn.commit()
        cur.close()
        conn.close()

        return jsonify({
            'success': True,
            'data': saved_codes,
            'count': len(saved_codes),
            'project_id': project_id
        }), 200

    except Exception as e:
        print(f"Error saving selected project job cost codes: {e}")
        return jsonify({'error': str(e)}), 500

@job_cost_codes.route('/job-cost-codes/<int:code_id>', methods=['GET'])
def get_job_cost_code(code_id):
    """Get specific job cost code by ID"""
    try:
        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        
        cur.execute(
            'SELECT id, code, title, level, created_at FROM job_cost_codes WHERE id = %s',
            (code_id,)
        )
        data = cur.fetchone()
        
        cur.close()
        conn.close()
        
        if not data:
            return jsonify({'error': 'Job cost code not found'}), 404
        
        return jsonify(dict(data)), 200
        
    except Exception as e:
        print(f"Error fetching job cost code: {e}")
        return jsonify({'error': str(e)}), 500

@job_cost_codes.route('/job-cost-codes-by-level/<int:level>', methods=['GET'])
def get_job_cost_codes_by_level(level):
    """Get job cost codes filtered by level"""
    try:
        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)
        
        cur.execute(
            'SELECT id, code, title, level, created_at FROM job_cost_codes WHERE level = %s ORDER BY code ASC',
            (level,)
        )
        data = cur.fetchall()
        
        cur.close()
        conn.close()
        
        job_codes = [dict(row) for row in data]
        
        return jsonify({
            'data': job_codes,
            'count': len(job_codes),
            'level': level
        }), 200
        
    except Exception as e:
        print(f"Error fetching job cost codes by level: {e}")
        return jsonify({'error': str(e)}), 500

