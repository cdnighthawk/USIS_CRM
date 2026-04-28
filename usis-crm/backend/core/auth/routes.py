"""User authentication routes"""
import os
import json
import jwt
import re
import psycopg2
from datetime import datetime, timedelta
from functools import wraps
from flask import request, jsonify, make_response
from werkzeug.security import check_password_hash, generate_password_hash
from . import auth


DEFAULT_TABS = [
    'projects',
    'estimates',
    'rfps',
    'documents',
    'rfis',
    'submittals',
    'procurement',
    'financials',
    'reports',
    'materials',
    'contacts',
]


def default_permissions():
    return {'tabs': DEFAULT_TABS.copy()}


USERNAME_PATTERN = re.compile(r'^[a-z0-9_.-]{3,50}$')


def normalize_username(value):
    raw = (value or '').strip().lower()
    normalized = re.sub(r'[^a-z0-9_.-]', '', raw)
    return normalized


def validate_password_strength(password):
    password = password or ''
    if len(password) < 12:
        return 'Password must be at least 12 characters'
    if not any(ch.islower() for ch in password):
        return 'Password must include a lowercase letter'
    if not any(ch.isupper() for ch in password):
        return 'Password must include an uppercase letter'
    if not any(ch.isdigit() for ch in password):
        return 'Password must include a number'
    if not any(not ch.isalnum() for ch in password):
        return 'Password must include a special character'
    return None

# Database connection config
def get_db_connection():
    return psycopg2.connect(
        host=os.getenv('DB_HOST', 'localhost'),
        database=os.getenv('DB_NAME', 'CRM'),
        user=os.getenv('DB_USER', 'postgres'),
        password=os.getenv('DB_PASSWORD', 'Cosette1!2')
    )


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


def _safe_status_print(message):
    try:
        print(message)
    except UnicodeEncodeError:
        print(message.encode('ascii', errors='ignore').decode('ascii'))


def ensure_users_table():
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute(
                '''
                CREATE TABLE IF NOT EXISTS users (
                    id SERIAL PRIMARY KEY,
                    email VARCHAR(255) NOT NULL UNIQUE,
                    username VARCHAR(50) NOT NULL UNIQUE,
                    password_hash TEXT NOT NULL,
                    full_name VARCHAR(255) NOT NULL,
                    role VARCHAR(20) DEFAULT 'standard',
                    permissions JSONB DEFAULT '{"tabs": ["projects", "estimates", "rfps", "documents", "rfis", "submittals", "procurement", "financials", "reports", "materials", "contacts"]}'::jsonb,
                    is_active BOOLEAN DEFAULT TRUE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                '''
            )

            additive_columns = [
                ('username', 'ALTER TABLE users ADD COLUMN username VARCHAR(50)'),
                ('full_name', "ALTER TABLE users ADD COLUMN full_name VARCHAR(255) DEFAULT 'User'"),
                ('role', "ALTER TABLE users ADD COLUMN role VARCHAR(20) DEFAULT 'standard'"),
                ('permissions', "ALTER TABLE users ADD COLUMN permissions JSONB DEFAULT '{\"tabs\": [\"projects\", \"estimates\", \"rfps\", \"documents\", \"rfis\", \"submittals\", \"procurement\", \"financials\", \"reports\", \"materials\", \"contacts\"]}'::jsonb"),
                ('is_active', 'ALTER TABLE users ADD COLUMN is_active BOOLEAN DEFAULT TRUE'),
                ('created_at', 'ALTER TABLE users ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP'),
                ('updated_at', 'ALTER TABLE users ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP'),
            ]

            for column_name, statement in additive_columns:
                if not _column_exists(cur, 'users', column_name):
                    cur.execute(statement)

            cur.execute(
                '''
                UPDATE users
                SET username = REGEXP_REPLACE(LOWER(SPLIT_PART(email, '@', 1)), '[^a-z0-9_.-]', '', 'g')
                WHERE username IS NULL OR TRIM(username) = ''
                '''
            )

            cur.execute(
                '''
                UPDATE users
                SET username = CONCAT('user_', id)
                WHERE username IS NULL OR TRIM(username) = ''
                '''
            )

            cur.execute(
                '''
                WITH ranked AS (
                    SELECT id, username, ROW_NUMBER() OVER (PARTITION BY username ORDER BY id) AS rn
                    FROM users
                )
                UPDATE users u
                SET username = CONCAT(r.username, '_', u.id)
                FROM ranked r
                WHERE u.id = r.id
                  AND r.rn > 1
                '''
            )

            cur.execute(
                '''
                UPDATE users
                SET permissions = %s::jsonb
                WHERE permissions IS NULL
                ''',
                (json.dumps(default_permissions()),),
            )

            cur.execute(
                '''
                ALTER TABLE users
                ALTER COLUMN username SET NOT NULL
                ''',
            )

            cur.execute(
                '''
                UPDATE users
                SET role = CASE
                    WHEN email = 'admin@usiscrm.com' THEN 'admin'
                    WHEN role IS NULL OR role = '' THEN 'standard'
                    ELSE role
                END
                '''
            )

            cur.execute('CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)')
            cur.execute('CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username ON users(LOWER(username))')
            cur.execute('CREATE INDEX IF NOT EXISTS idx_users_role ON users(role)')

        conn.commit()
        _safe_status_print('✅ User permissions system updated with tab restrictions')
    except Exception as e:
        print(f'Error ensuring users table: {e}')
    finally:
        if conn:
            conn.close()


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
            pass
    return default_permissions()


def is_admin_user(user_id):
    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT role FROM users WHERE id = %s', (user_id,))
            row = cur.fetchone()
            return bool(row and (row[0] == 'admin'))
    except Exception:
        return False
    finally:
        if conn:
            conn.close()

# JWT configuration
SECRET_KEY = os.getenv('JWT_SECRET_KEY', 'your-secret-key-change-in-production')
TOKEN_EXPIRATION_HOURS = int(os.getenv('JWT_EXPIRATION_HOURS', '12'))

def create_tokens(user_id, email, username=None):
    """Create JWT access token"""
    payload = {
        'user_id': user_id,
        'email': email,
        'username': username,
        'exp': datetime.utcnow() + timedelta(hours=TOKEN_EXPIRATION_HOURS),
        'iat': datetime.utcnow()
    }
    token = jwt.encode(payload, SECRET_KEY, algorithm='HS256')
    return token

def token_required(f):
    """Decorator to protect routes that require authentication"""
    @wraps(f)
    def decorated(*args, **kwargs):
        if request.method == 'OPTIONS':
            return make_response('', 200)

        token = None
        
        # Check for token in headers
        if 'Authorization' in request.headers:
            auth_header = request.headers['Authorization']
            try:
                token = auth_header.split(' ')[1]
            except IndexError:
                return jsonify({'success': False, 'message': 'Invalid token format'}), 401
        
        if not token:
            return jsonify({'success': False, 'message': 'Token is missing'}), 401
        
        try:
            data = jwt.decode(token, SECRET_KEY, algorithms=['HS256'])
            current_user_id = data['user_id']
            current_email = data['email']
        except jwt.ExpiredSignatureError:
            return jsonify({'success': False, 'message': 'Token has expired'}), 401
        except jwt.InvalidTokenError:
            return jsonify({'success': False, 'message': 'Invalid token'}), 401

        conn = None
        try:
            conn = get_db_connection()
            with conn.cursor() as cur:
                cur.execute(
                    'SELECT email, COALESCE(is_active, TRUE) FROM users WHERE id = %s',
                    (current_user_id,),
                )
                row = cur.fetchone()
                if not row:
                    return jsonify({'success': False, 'message': 'User not found'}), 401
                if not row[1]:
                    return jsonify({'success': False, 'message': 'User account is inactive'}), 403
                current_email = row[0] or current_email
        except Exception:
            return jsonify({'success': False, 'message': 'Failed to validate authenticated user'}), 401
        finally:
            if conn:
                conn.close()
        
        return f(current_user_id, current_email, *args, **kwargs)
    
    return decorated

@auth.route('/register', methods=['POST'])
def register():
    """Register a new user"""
    data = request.get_json()
    
    if not data:
        return jsonify({'success': False, 'message': 'No data provided'}), 400
    
    email = data.get('email', '').strip()
    username = normalize_username(data.get('username', ''))
    if not username and email:
        username = normalize_username(email.split('@')[0])
    password = data.get('password', '').strip()
    full_name = data.get('full_name', '').strip()
    role = 'standard'
    permissions = default_permissions()
    
    # Validation
    if not email or not username or not password or not full_name:
        return jsonify({'success': False, 'message': 'Email, username, password, and full name are required'}), 400

    if not USERNAME_PATTERN.match(username):
        return jsonify({'success': False, 'message': 'Username must be 3-50 chars and use only letters, numbers, ., _, -'}), 400
    
    password_error = validate_password_strength(password)
    if password_error:
        return jsonify({'success': False, 'message': password_error}), 400
    
    try:
        conn = get_db_connection()
        cur = conn.cursor()
        
        # Check if user already exists
        cur.execute('SELECT id FROM users WHERE LOWER(email) = %s OR LOWER(username) = %s', (email.lower(), username))
        if cur.fetchone():
            return jsonify({'success': False, 'message': 'User already exists with that email or username'}), 409
        
        # Hash password
        hashed_password = generate_password_hash(password)
        
        # Create new user
        cur.execute(
                '''INSERT INTO users (email, username, password_hash, full_name, role, permissions, created_at, updated_at)
                    VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, %s)
                    RETURNING id, email, username, full_name, role, permissions''',
                (email, username, hashed_password, full_name, role, json.dumps(permissions), datetime.utcnow(), datetime.utcnow())
        )
        
        user = cur.fetchone()
        conn.commit()
        cur.close()
        conn.close()
        
        # Create token
        token = create_tokens(user[0], user[1], user[2])
        
        return jsonify({
            'success': True,
            'message': 'User registered successfully',
            'data': {
                'user_id': user[0],
                'email': user[1],
                'username': user[2],
                'full_name': user[3],
                'role': user[4],
                'permissions': _normalize_permissions(user[5]),
            },
            'token': token
        }), 201
    
    except Exception as e:
        return jsonify({'success': False, 'message': f'Registration failed: {str(e)}'}), 500

@auth.route('/login', methods=['POST'])
def login():
    """Authenticate user and return JWT token"""
    data = request.get_json()
    
    if not data:
        return jsonify({'success': False, 'message': 'No credentials provided'}), 400
    
    identifier = (data.get('identifier') or data.get('email') or data.get('username') or '').strip().lower()
    password = data.get('password', '').strip()
    
    if not identifier or not password:
        return jsonify({'success': False, 'message': 'Username/email and password are required'}), 400
    
    try:
        conn = get_db_connection()
        cur = conn.cursor()
        
        # Fetch user by email
        cur.execute(
            '''
            SELECT id, email, username, password_hash, full_name, role, permissions, COALESCE(is_active, TRUE)
            FROM users
            WHERE LOWER(email) = %s OR LOWER(username) = %s
            LIMIT 1
            ''',
            (identifier, identifier)
        )
        user = cur.fetchone()
        cur.close()
        conn.close()
        
        if not user:
            return jsonify({'success': False, 'message': 'Invalid email or password'}), 401
        
        user_id, stored_email, username, hashed_password, full_name, role, permissions, is_active = user

        if not is_active:
            return jsonify({'success': False, 'message': 'User account is inactive'}), 403
        
        # Verify password
        if not check_password_hash(hashed_password, password):
            return jsonify({'success': False, 'message': 'Invalid email or password'}), 401
        
        # Create token
        token = create_tokens(user_id, stored_email, username)
        
        return jsonify({
            'success': True,
            'message': 'Login successful',
            'data': {
                'user_id': user_id,
                'email': stored_email,
                'username': username,
                'full_name': full_name,
                'role': role or 'standard',
                'permissions': _normalize_permissions(permissions),
            },
            'token': token
        }), 200
    
    except Exception as e:
        return jsonify({'success': False, 'message': f'Login failed: {str(e)}'}), 500

@auth.route('/profile', methods=['GET'])
@token_required
def get_profile(current_user_id, current_email):
    """Get current user profile"""
    try:
        conn = get_db_connection()
        cur = conn.cursor()
        
        cur.execute(
            'SELECT id, email, username, full_name, role, permissions, created_at FROM users WHERE id = %s',
            (current_user_id,)
        )
        user = cur.fetchone()
        cur.close()
        conn.close()
        
        if not user:
            return jsonify({'success': False, 'message': 'User not found'}), 404
        
        return jsonify({
            'success': True,
            'data': {
                'user_id': user[0],
                'email': user[1],
                'username': user[2],
                'full_name': user[3],
                'role': user[4] or 'standard',
                'permissions': _normalize_permissions(user[5]),
                'created_at': user[6].isoformat() if user[6] else None
            }
        }), 200
    
    except Exception as e:
        return jsonify({'success': False, 'message': f'Failed to fetch profile: {str(e)}'}), 500

@auth.route('/logout', methods=['POST'])
@token_required
def logout(current_user_id, current_email):
    """Logout user (token-based, just returns success)"""
    return jsonify({
        'success': True,
        'message': 'Logout successful'
    }), 200

@auth.route('/verify-token', methods=['GET'])
@token_required
def verify_token(current_user_id, current_email):
    """Verify if token is still valid"""
    conn = None
    role = 'standard'
    permissions = default_permissions()
    username = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT role, permissions, username FROM users WHERE id = %s', (current_user_id,))
            row = cur.fetchone()
            if row:
                role = row[0] or 'standard'
                permissions = _normalize_permissions(row[1])
                username = row[2]
    except Exception:
        pass
    finally:
        if conn:
            conn.close()

    return jsonify({
        'success': True,
        'message': 'Token is valid',
        'data': {
            'user_id': current_user_id,
            'email': current_email,
            'username': username,
            'role': role,
            'permissions': permissions,
        }
    }), 200


@auth.route('/change-password', methods=['POST'])
@token_required
def change_password(current_user_id, current_email):
    """Allow an authenticated user to rotate their own password securely."""
    data = request.get_json() or {}
    current_password = (data.get('current_password') or '').strip()
    new_password = (data.get('new_password') or '').strip()

    if not current_password or not new_password:
        return jsonify({'success': False, 'message': 'Current password and new password are required'}), 400

    password_error = validate_password_strength(new_password)
    if password_error:
        return jsonify({'success': False, 'message': password_error}), 400

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute('SELECT password_hash FROM users WHERE id = %s', (current_user_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({'success': False, 'message': 'User not found'}), 404

            if not check_password_hash(row[0], current_password):
                return jsonify({'success': False, 'message': 'Current password is incorrect'}), 401

            if check_password_hash(row[0], new_password):
                return jsonify({'success': False, 'message': 'New password must be different from current password'}), 400

            cur.execute(
                '''
                UPDATE users
                SET password_hash = %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                ''',
                (generate_password_hash(new_password), current_user_id),
            )
        conn.commit()
        return jsonify({'success': True, 'message': 'Password updated successfully'}), 200
    except Exception as e:
        if conn:
            conn.rollback()
        return jsonify({'success': False, 'message': f'Failed to update password: {str(e)}'}), 500
    finally:
        if conn:
            conn.close()
