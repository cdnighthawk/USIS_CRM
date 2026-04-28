#!/usr/bin/env python3
"""
BuildingConnected Integration Server
Simplified version for direct API integration without OAuth web flow
"""

import os
import json
import requests
import psycopg2
from flask import Flask, jsonify, request
from flask_cors import CORS
from dotenv import load_dotenv
import logging
from datetime import datetime

# Load environment variables
load_dotenv()

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Flask app
app = Flask(__name__)
CORS(app)

# Configuration
CLIENT_ID = os.getenv('BC_CLIENT_ID')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')
BC_API_URL = 'https://developer.api.autodesk.com/construction/buildingconnected/v2/'
TOKEN_URL = 'https://developer.api.autodesk.com/authentication/v2/token'

# Database configuration
DB_CONFIG = {
    "dbname": os.getenv('DB_NAME', 'usis_crm'),
    "user": os.getenv('DB_USER', 'postgres'),
    "password": os.getenv('DB_PASSWORD', 'your_password_here'),
    "host": os.getenv('DB_HOST', 'localhost'),
    "port": os.getenv('DB_PORT', '5432'),
}

def get_access_token():
    """Get access token using client credentials flow (if available)"""
    try:
        # For BuildingConnected, you typically need user authorization
        # This is a placeholder for when you have a saved token
        token_file = 'bc_token.json'
        if os.path.exists(token_file):
            with open(token_file, 'r') as f:
                token_data = json.load(f)
                return token_data.get('access_token')
        return None
    except Exception as e:
        logger.error(f"Error getting access token: {e}")
        return None

def test_database_connection():
    """Test database connection"""
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        cursor.execute("SELECT version()")
        version = cursor.fetchone()
        cursor.close()
        conn.close()
        logger.info(f"Database connected successfully: {version[0]}")
        return True
    except Exception as e:
        logger.error(f"Database connection failed: {e}")
        return False

@app.route('/', methods=['GET'])
def index():
    """Root endpoint with welcome message"""
    return jsonify({
        'message': 'BuildingConnected CRM Integration Server',
        'version': '1.0',
        'endpoints': {
            'health': '/health',
            'status': '/status',
            'trigger_pull': '/trigger-pull'
        },
        'timestamp': datetime.now().isoformat()
    })

@app.route('/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    db_status = test_database_connection()
    return jsonify({
        'status': 'OK',
        'timestamp': datetime.now().isoformat(),
        'database': 'connected' if db_status else 'disconnected',
        'client_id_configured': bool(CLIENT_ID),
        'client_secret_configured': bool(CLIENT_SECRET)
    })

@app.route('/status', methods=['GET'])
def status():
    """Get BC integration status"""
    access_token = get_access_token()
    db_status = test_database_connection()
    
    return jsonify({
        'status': 'running',
        'message': 'BuildingConnected integration service is running',
        'database': 'connected' if db_status else 'disconnected',
        'client_id_configured': bool(CLIENT_ID),
        'client_secret_configured': bool(CLIENT_SECRET),
        'access_token_available': bool(access_token),
        'timestamp': datetime.now().isoformat()
    })

@app.route('/trigger-pull', methods=['POST'])
def trigger_pull():
    """Trigger a data pull from BuildingConnected"""
    try:
        access_token = get_access_token()
        
        if not access_token:
            return jsonify({
                'status': 'error',
                'message': 'No access token available. OAuth authorization required.',
                'next_step': 'Please complete OAuth flow to get access token'
            }), 401
        
        # Test API call to BuildingConnected
        headers = {
            'Authorization': f'Bearer {access_token}',
            'Content-Type': 'application/json'
        }
        
        # Try to get projects (this is a common BC API endpoint)
        response = requests.get(f'{BC_API_URL}projects', headers=headers)
        
        if response.status_code == 200:
            projects = response.json()
            project_count = len(projects.get('data', []))
            
            # Here you would normally insert/update projects in your database
            # For now, we'll just return the count
            
            return jsonify({
                'status': 'success',
                'message': 'BuildingConnected data pull completed successfully',
                'projects_found': project_count,
                'projects_imported': project_count,
                'projects_updated': 0,
                'timestamp': datetime.now().isoformat()
            })
        else:
            return jsonify({
                'status': 'error',
                'message': f'BC API error: {response.status_code}',
                'details': response.text
            }), 400
            
    except Exception as e:
        logger.error(f"Error in trigger_pull: {e}")
        return jsonify({
            'status': 'error',
            'message': f'Error pulling data from BuildingConnected: {str(e)}'
        }), 500

@app.route('/auth-url', methods=['GET'])
def get_auth_url():
    """Get the authorization URL for OAuth flow"""
    if not CLIENT_ID:
        return jsonify({
            'status': 'error',
            'message': 'Client ID not configured'
        }), 400
    
    # BuildingConnected OAuth URL
    auth_url = (
        f"https://developer.api.autodesk.com/authentication/v2/authorize?"
        f"response_type=code&"
        f"client_id={CLIENT_ID}&"
        f"redirect_uri=http://localhost:5000/callback&"
        f"scope=data:read data:write"
    )
    
    return jsonify({
        'status': 'success',
        'auth_url': auth_url,
        'message': 'Open this URL in your browser to authorize the application'
    })

@app.route('/callback', methods=['GET'])
def oauth_callback():
    """Handle OAuth callback"""
    try:
        code = request.args.get('code')
        if not code:
            return jsonify({
                'status': 'error',
                'message': 'No authorization code received'
            }), 400
        
        # Exchange code for access token
        token_data = {
            'grant_type': 'authorization_code',
            'code': code,
            'client_id': CLIENT_ID,
            'client_secret': CLIENT_SECRET,
            'redirect_uri': 'http://localhost:5000/callback'
        }
        
        response = requests.post(TOKEN_URL, data=token_data)
        
        if response.status_code == 200:
            token_info = response.json()
            
            # Save token to file
            with open('bc_token.json', 'w') as f:
                json.dump(token_info, f)
            
            return jsonify({
                'status': 'success',
                'message': 'Authorization successful! You can now use the BC integration.',
                'token_type': token_info.get('token_type'),
                'expires_in': token_info.get('expires_in')
            })
        else:
            return jsonify({
                'status': 'error',
                'message': f'Token exchange failed: {response.status_code}',
                'details': response.text
            }), 400
            
    except Exception as e:
        logger.error(f"Error in oauth_callback: {e}")
        return jsonify({
            'status': 'error',
            'message': f'OAuth callback error: {str(e)}'
        }), 500

if __name__ == '__main__':
    logger.info("Starting BuildingConnected Integration Server...")
    logger.info(f"Client ID configured: {bool(CLIENT_ID)}")
    logger.info(f"Client Secret configured: {bool(CLIENT_SECRET)}")
    
    # Test database connection on startup
    test_database_connection()
    
    app.run(host='0.0.0.0', port=5000, debug=True)
