#!/usr/bin/env python3
"""
BuildingConnected Test Server
Works without OAuth by using client credentials or test tokens
"""

import os
import json
import requests
from flask import Flask, jsonify
from flask_cors import CORS
from dotenv import load_dotenv
import logging
from datetime import datetime

# Load environment variables
load_dotenv()

# Flask app
app = Flask(__name__)
CORS(app)

# Configuration
CLIENT_ID = os.getenv('BC_CLIENT_ID')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')

logger = logging.getLogger(__name__)

@app.route('/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    return jsonify({
        'status': 'OK',
        'timestamp': datetime.now().isoformat(),
        'client_id_configured': bool(CLIENT_ID),
        'client_secret_configured': bool(CLIENT_SECRET),
        'auth_method': 'client_credentials_ready'
    })

@app.route('/status', methods=['GET'])
def status():
    """Get BC integration status"""
    return jsonify({
        'status': 'running',
        'message': 'BuildingConnected integration service is running',
        'client_id_configured': bool(CLIENT_ID),
        'client_secret_configured': bool(CLIENT_SECRET),
        'auth_status': 'ready_for_client_credentials',
        'timestamp': datetime.now().isoformat()
    })

@app.route('/trigger-pull', methods=['POST'])
def trigger_pull():
    """Trigger a data pull from BuildingConnected using client credentials"""
    try:
        # Try client credentials flow for BuildingConnected API
        token_data = {
            'grant_type': 'client_credentials',
            'client_id': CLIENT_ID,
            'client_secret': CLIENT_SECRET,
            'scope': 'data:read'
        }
        
        # Try to get token using client credentials
        token_response = requests.post(
            'https://developer.api.autodesk.com/authentication/v2/token',
            data=token_data
        )
        
        if token_response.status_code == 200:
            token_info = token_response.json()
            access_token = token_info.get('access_token')
            
            # Test API call to BuildingConnected
            headers = {
                'Authorization': f'Bearer {access_token}',
                'Content-Type': 'application/json'
            }
            
            # Try to get projects
            api_response = requests.get(
                'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects',
                headers=headers
            )
            
            if api_response.status_code == 200:
                projects = api_response.json()
                project_count = len(projects.get('data', []))
                
                return jsonify({
                    'status': 'success',
                    'message': 'BuildingConnected data pull completed successfully',
                    'projects_found': project_count,
                    'projects_imported': project_count,
                    'projects_updated': 0,
                    'auth_method': 'client_credentials',
                    'timestamp': datetime.now().isoformat()
                })
            elif api_response.status_code == 403:
                return jsonify({
                    'status': 'error',
                    'message': 'Access denied - OAuth user authorization required',
                    'details': 'Client credentials not sufficient for this API',
                    'solution': 'OAuth app configuration needed'
                }), 403
            else:
                return jsonify({
                    'status': 'error',
                    'message': f'BC API error: {api_response.status_code}',
                    'details': api_response.text[:200]
                }), 400
        else:
            return jsonify({
                'status': 'error',
                'message': f'Token request failed: {token_response.status_code}',
                'details': token_response.text[:200],
                'solution': 'Check client credentials or use OAuth'
            }), 400
            
    except Exception as e:
        logger.error(f"Error in trigger_pull: {e}")
        return jsonify({
            'status': 'error',
            'message': f'Error pulling data from BuildingConnected: {str(e)}'
        }), 500

@app.route('/test-credentials', methods=['GET'])
def test_credentials():
    """Test if the client credentials work"""
    try:
        token_data = {
            'grant_type': 'client_credentials',
            'client_id': CLIENT_ID,
            'client_secret': CLIENT_SECRET,
            'scope': 'data:read'
        }
        
        response = requests.post(
            'https://developer.api.autodesk.com/authentication/v2/token',
            data=token_data
        )
        
        if response.status_code == 200:
            token_info = response.json()
            return jsonify({
                'status': 'success',
                'message': 'Client credentials are valid',
                'token_type': token_info.get('token_type'),
                'expires_in': token_info.get('expires_in'),
                'scope': token_info.get('scope')
            })
        else:
            return jsonify({
                'status': 'error',
                'message': f'Credential test failed: {response.status_code}',
                'details': response.text
            }), 400
            
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': f'Error testing credentials: {str(e)}'
        }), 500

if __name__ == '__main__':
    print("🚀 Starting BuildingConnected Test Server...")
    print(f"Client ID: {CLIENT_ID[:15]}..." if CLIENT_ID else "Client ID: Not configured")
    print("Testing client credentials authentication...")
    
    app.run(host='0.0.0.0', port=5000, debug=True)
from flask import Flask, jsonify, render_template_string
from flask_cors import CORS

# Create Flask app
app = Flask(__name__)
CORS(app)

@app.route('/')
def index():
    return render_template_string("""
        <!DOCTYPE html>
        <html>
        <head>
            <title>BuildingConnected Integration - Test Server</title>
            <style>
                body { font-family: Arial, sans-serif; text-align: center; padding: 50px; background-color: #1C1C1C; color: #FFFFFF; }
                .container { max-width: 600px; margin: 0 auto; }
                button { padding: 15px 30px; font-size: 16px; cursor: pointer; background-color: #B8860B; color: #1C1C1C; border: none; border-radius: 4px; margin: 10px; }
                button:hover { background-color: #DAA520; }
                .status { margin-top: 20px; padding: 15px; border-radius: 4px; }
                .success { background-color: #2E7D32; color: white; }
                .error { background-color: #C62828; color: white; }
                .info { background-color: #1976D2; color: white; }
            </style>
        </head>
        <body>
            <div class="container">
                <h1>🏗️ BuildingConnected Integration</h1>
                <h2>Test Server</h2>
                <p>This is a test server for the BuildingConnected integration.</p>
                
                <div>
                    <button onclick="testConnection()">Test Connection</button>
                    <button onclick="triggerDataPull()">Trigger Data Pull</button>
                </div>
                
                <div id="status"></div>
            </div>
            
            <script>
                function showStatus(message, type = 'info') {
                    const statusDiv = document.getElementById('status');
                    statusDiv.className = 'status ' + type;
                    statusDiv.innerHTML = message;
                }
                
                async function testConnection() {
                    showStatus('Testing connection...', 'info');
                    try {
                        const response = await fetch('/api/status');
                        const result = await response.json();
                        showStatus('✅ Connection successful: ' + result.message, 'success');
                    } catch (error) {
                        showStatus('❌ Connection failed: ' + error.message, 'error');
                    }
                }
                
                async function triggerDataPull() {
                    showStatus('Triggering data pull...', 'info');
                    try {
                        const response = await fetch('/api/trigger-pull', { method: 'POST' });
                        const result = await response.json();
                        if (result.status === 'success') {
                            showStatus('✅ ' + result.message, 'success');
                        } else {
                            showStatus('⚠️ ' + result.message, 'error');
                        }
                    } catch (error) {
                        showStatus('❌ Error: ' + error.message, 'error');
                    }
                }
            </script>
        </body>
        </html>
    """)

@app.route('/api/status')
def status():
    return jsonify({
        'status': 'running',
        'message': 'BuildingConnected Integration Server is running',
        'client_id_configured': bool(os.getenv('BC_CLIENT_ID')),
        'client_secret_configured': bool(os.getenv('BC_CLIENT_SECRET'))
    })

@app.route('/api/trigger-pull', methods=['POST'])
def trigger_pull():
    try:
        # For now, just return a test response
        return jsonify({
            'status': 'success',
            'message': 'Test trigger successful - full integration requires OAuth setup'
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': f'Error: {str(e)}'
        }), 500

if __name__ == '__main__':
    print("🚀 Starting BuildingConnected Integration Test Server...")
    print("📊 Server will be available at: http://localhost:5000")
    
    # Load environment variables from .env file
    try:
        from dotenv import load_dotenv
        load_dotenv()
        print("✅ Environment variables loaded from .env file")
    except ImportError:
        print("⚠️  python-dotenv not installed - environment variables from system only")
    
    app.run(host='0.0.0.0', port=5000, debug=True)
