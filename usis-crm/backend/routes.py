"""
API routes for CRM backend
"""

from flask import Blueprint, request, jsonify
from flask_cors import cross_origin
import psycopg2
from psycopg2.extras import RealDictCursor
import os
from datetime import datetime
import uuid

# Import authentication
from core.auth.routes import token_required

# Database configuration
DB_CONFIG = {
    "dbname": os.getenv('DB_NAME', 'CRM'),
    "user": os.getenv('DB_USER', 'postgres'),
    "password": os.getenv('DB_PASSWORD', 'Cosette1!2'),
    "host": os.getenv('DB_HOST', 'localhost'),
    "port": os.getenv('DB_PORT', '5432'),
}

api = Blueprint('api', __name__, url_prefix='/api')

def get_db_connection():
    """Create and return a database connection"""
    return psycopg2.connect(**DB_CONFIG)

@api.route('/projects', methods=['GET'])
@cross_origin()
@token_required
def get_projects(current_user_id, current_email):
    """Get all projects with optional filtering and sorting"""
    try:
        # Get current user office
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        cursor.execute("SELECT office_id FROM users WHERE id = %s", (current_user_id,))
        user_row = cursor.fetchone()
        cursor.close()
        conn.close()
        
        user_office_id = user_row['office_id'] if user_row and user_row['office_id'] else None
            
        # Get query parameters
        status = request.args.get('status')
        sector = request.args.get('sector')
        trade = request.args.get('trade')
        stage = request.args.get('stage')  # leads, estimates, active
        submission_state_filter = request.args.get('submission_state')  # WILL_SUBMIT, SUBMITTED, etc.
        sort_by = request.args.get('sort_by', 'due_date')
        order = request.args.get('order', 'ASC').upper()
        limit = request.args.get('limit', 100, type=int)
        offset = request.args.get('offset', 0, type=int)
        
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        
        # Build query
        query = "SELECT * FROM projects WHERE 1=1"
        params = []
        
        # Filter by user/company ownership
        if user_office_id:
            query += " AND owning_office_id = %s"
            params.append(user_office_id)
        else:
            # If no office assigned, return no projects
            query += " AND 1=0"
        
        # Filter by project stage
        if stage:
            query += " AND project_stage = %s"
            params.append(stage)
            # For estimates stage, exclude archived and filter by submission_state
            if stage == 'estimates':
                query += " AND is_archived = FALSE"
                ss = submission_state_filter or 'WILL_SUBMIT'
                query += " AND submission_state = %s"
                params.append(ss)
        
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
        projects = cursor.fetchall()
        
        # Get total count
        count_query = "SELECT COUNT(*) FROM projects WHERE 1=1"
        count_params = []
        
        # Filter by user/company ownership
        if user_office_id:
            count_query += " AND owning_office_id = %s"
            count_params.append(user_office_id)
        else:
            count_query += " AND 1=0"

        if stage:
            count_query += " AND project_stage = %s"
            count_params.append(stage)
            # For estimates stage, exclude archived and filter by submission_state
            if stage == 'estimates':
                count_query += " AND is_archived = FALSE"
                ss = submission_state_filter or 'WILL_SUBMIT'
                count_query += " AND submission_state = %s"
                count_params.append(ss)
        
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
        for project in projects:
            if project['due_date']:
                project['due_date'] = project['due_date'].isoformat()
            if project['created_at']:
                project['created_at'] = project['created_at'].isoformat()
            if project['updated_at']:
                project['updated_at'] = project['updated_at'].isoformat()
        
        return jsonify({
            'success': True,
            'data': projects,
            'total': total_count,
            'count': len(projects),
            'limit': limit,
            'offset': offset
        }), 200
        
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@api.route('/projects/<int:project_id>', methods=['GET'])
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

@api.route('/projects/<int:project_id>/leads', methods=['GET'])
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

@api.route('/projects/next-number', methods=['GET'])
@cross_origin()
def get_next_project_number():
    """Return the next available USIS project number (YYNNN format)"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        year_prefix = str(__import__('datetime').date.today().year)[2:]  # e.g. '26'
        cursor.execute(
            "SELECT project_number FROM projects "
            "WHERE project_number ~ %s "
            "ORDER BY project_number::int DESC LIMIT 1",
            (f'^{year_prefix}[0-9]{{3}}$',)
        )
        row = cursor.fetchone()
        if row:
            next_num = int(row[0]) + 1
        else:
            next_num = int(year_prefix) * 1000 + 1  # e.g. 26001
        cursor.close()
        conn.close()
        return jsonify({'success': True, 'project_number': str(next_num)}), 200
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@api.route('/projects', methods=['POST'])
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
        
        return jsonify({'success': True, 'data': project}), 201
        
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500

@api.route('/projects/<int:project_id>', methods=['PATCH'])
@cross_origin()
def update_project(project_id):
    """Update a project"""
    try:
        data = request.json
        
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        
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
        conn.commit()
        cursor.close()
        conn.close()
        
        if not project:
            return jsonify({'success': False, 'error': 'Project not found'}), 404
        
        return jsonify({'success': True, 'data': project}), 200
        
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500

@api.route('/estimates', methods=['GET'])
@cross_origin()
def get_estimates():
    """Get all estimates with optional filtering"""
    try:
        submission_state = request.args.get('submission_state')
        project_id = request.args.get('project_id')
        
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        
        query = "SELECT * FROM estimates WHERE 1=1"
        params = []
        
        if submission_state:
            query += " AND submission_state = %s"
            params.append(submission_state)
        if project_id:
            query += " AND project_id = %s"
            params.append(project_id)
        
        query += " ORDER BY created_at DESC"
        
        cursor.execute(query, params)
        estimates = cursor.fetchall()
        
        cursor.close()
        conn.close()
        
        return jsonify({'success': True, 'data': estimates}), 200
        
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500

@api.route('/estimates', methods=['POST'])
@cross_origin()
def create_estimate():
    """Create a new estimate"""
    try:
        data = request.json
        
        conn = get_db_connection()
        cursor = conn.cursor(cursor_factory=RealDictCursor)

        project_id = data.get('project_id')
        estimate_number = data.get('estimate_number')
        if not estimate_number:
            if project_id is not None:
                cursor.execute(
                    """
                    SELECT COALESCE(MAX(id), 0) + 1 AS next_no
                    FROM estimates
                    WHERE project_id = %s
                    """,
                    (project_id,),
                )
                next_no = int(cursor.fetchone()['next_no'])
                estimate_number = str(next_no).zfill(3)
            else:
                estimate_number = f"EST-{datetime.utcnow().strftime('%Y%m%d%H%M%S')}-{str(uuid.uuid4())[:4].upper()}"
        
        cursor.execute("""
            INSERT INTO estimates (
                project_id, estimate_number, estimated_value, due_date,
                submission_state, outcome_state
            ) VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING *
        """, (
            project_id,
            estimate_number,
            data.get('estimated_value'),
            data.get('due_date'),
            data.get('submission_state', 'active'),
            data.get('outcome_state', 'pending')
        ))
        
        estimate = cursor.fetchone()
        conn.commit()
        cursor.close()
        conn.close()
        
        return jsonify({'success': True, 'data': estimate}), 201
        
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500

@api.route('/health', methods=['GET'])
@cross_origin()
def health_check():
    """Health check endpoint"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM projects;")
        count = cursor.fetchone()[0]
        cursor.close()
        conn.close()
        
        return jsonify({
            'status': 'healthy',
            'database': 'connected',
            'projects': count
        }), 200
    except Exception as e:
        return jsonify({
            'status': 'unhealthy',
            'error': str(e)
        }), 500
