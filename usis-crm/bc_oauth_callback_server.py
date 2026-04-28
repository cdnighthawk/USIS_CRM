#!/usr/bin/env python3
"""
BuildingConnected OAuth Callback Server
Simple Flask server to capture OAuth authorization codes automatically
"""

import os
import json
import requests
import webbrowser
from flask import Flask, request, render_template_string
from datetime import datetime, timezone, timedelta
from dotenv import load_dotenv
import threading
import time
from urllib.parse import quote, urlparse

# Load environment variables
load_dotenv()

CLIENT_ID = os.getenv('BC_CLIENT_ID')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')
TOKEN_URL = 'https://developer.api.autodesk.com/authentication/v2/token'
REDIRECT_URI = os.getenv('BC_REDIRECT_URI', 'http://localhost:5000/callback')

_parsed_redirect = urlparse(REDIRECT_URI)
CALLBACK_HOST = _parsed_redirect.hostname or 'localhost'
CALLBACK_PORT = _parsed_redirect.port or (443 if _parsed_redirect.scheme == 'https' else 80)
CALLBACK_PATH = _parsed_redirect.path or '/callback'

app = Flask(__name__)
auth_code = None
server_shutdown = False

# HTML template for the callback page
CALLBACK_TEMPLATE = """
<!DOCTYPE html>
<html>
<head>
    <title>BuildingConnected OAuth</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 50px; background: #f5f5f5; }
        .container { background: white; padding: 30px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
        .success { color: #28a745; }
        .error { color: #dc3545; }
        .code { background: #f8f9fa; padding: 10px; border-radius: 5px; font-family: monospace; }
        .status { margin: 20px 0; }
    </style>
</head>
<body>
    <div class="container">
        <h2>🎯 BuildingConnected OAuth</h2>
        {% if error %}
            <div class="status error">
                <h3>❌ Authorization Failed</h3>
                <p>Error: {{ error }}</p>
                <p>{{ error_description }}</p>
            </div>
        {% elif code %}
            <div class="status success">
                <h3>✅ Authorization Successful!</h3>
                <p>Authorization code received:</p>
                <div class="code">{{ code }}</div>
                <p>✅ Code is being processed automatically...</p>
                <p>You can close this window and return to the terminal.</p>
            </div>
        {% else %}
            <div class="status error">
                <h3>⚠️ No Authorization Data</h3>
                <p>No authorization code or error received.</p>
            </div>
        {% endif %}
        
        <hr>
        <small>BuildingConnected PATCH API Integration Test</small>
    </div>
</body>
</html>
"""

def oauth_callback():
    """Handle OAuth callback"""
    global auth_code, server_shutdown
    
    print(f"\n📥 OAuth callback received at {datetime.now().strftime('%H:%M:%S')}")
    
    # Get authorization code or error
    code = request.args.get('code')
    error = request.args.get('error')
    error_description = request.args.get('error_description', '')
    
    if error:
        print(f"❌ OAuth Error: {error}")
        if error_description:
            print(f"   Description: {error_description}")
        
        return render_template_string(CALLBACK_TEMPLATE, 
                                    error=error, 
                                    error_description=error_description)
    
    if code:
        print(f"✅ Authorization code received: {code[:10]}...")
        auth_code = code

        # Exchange token immediately so callback success always writes bc_token.json.
        success = exchange_code_for_token(code)

        # Gracefully stop dev server after returning the response.
        shutdown_fn = request.environ.get('werkzeug.server.shutdown')
        if shutdown_fn:
            def shutdown_server():
                time.sleep(1)
                print("🛑 Shutting down callback server...")
                shutdown_fn()

            threading.Thread(target=shutdown_server, daemon=True).start()

        if success:
            return render_template_string(CALLBACK_TEMPLATE, code=code[:10] + "...")

        return render_template_string(
            CALLBACK_TEMPLATE,
            error="token_exchange_failed",
            error_description="Authorization code was received but token exchange failed. Check terminal output.",
        )
    
    print("⚠️ No authorization code or error received")
    return render_template_string(CALLBACK_TEMPLATE)

@app.route('/health')
def health():
    """Health check endpoint"""
    return {"status": "running", "timestamp": datetime.now().isoformat()}

def exchange_code_for_token(auth_code):
    """Exchange authorization code for access token"""
    print(f"\n🔄 Exchanging authorization code for token...")
    
    data = {
        'grant_type': 'authorization_code',
        'code': auth_code,
        'client_id': CLIENT_ID,
        'client_secret': CLIENT_SECRET,
        'redirect_uri': REDIRECT_URI
    }
    
    headers = {
        'Content-Type': 'application/x-www-form-urlencoded'
    }
    
    try:
        response = requests.post(TOKEN_URL, data=data, headers=headers, timeout=30)
        
        print(f"📊 Token exchange status: {response.status_code}")
        
        if response.status_code == 200:
            token_data = response.json()
            
            # Add expiration timestamp
            expires_in = token_data.get('expires_in', 3600)
            expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
            token_data['expires_at'] = expires_at.isoformat()
            
            # Save token
            with open('bc_token.json', 'w') as f:
                json.dump(token_data, f, indent=2)
            
            print("✅ Token saved to bc_token.json")
            
            # Verify scope
            access_token = token_data.get('access_token')
            if access_token and '.' in access_token:
                try:
                    import base64
                    payload_part = access_token.split('.')[1]
                    missing_padding = len(payload_part) % 4
                    if missing_padding:
                        payload_part += '=' * (4 - missing_padding)
                    
                    payload_bytes = base64.urlsafe_b64decode(payload_part)
                    payload = json.loads(payload_bytes.decode('utf-8'))
                    scope = payload.get('scope', [])
                    
                    print(f"📊 Token scope: {scope}")
                    
                    has_read = 'data:read' in scope
                    has_write = 'data:write' in scope
                    
                    print(f"   ✅ Read permission: {'Yes' if has_read else 'No'}")
                    print(f"   ✅ Write permission: {'Yes' if has_write else 'No'}")
                    
                    if has_write:
                        print("\n🎉 SUCCESS! Token has WRITE permissions!")
                        print("✅ Ready to test PATCH operations")
                        print("🧪 Run: python bc_opportunities_patch_test.py")
                        return True
                    else:
                        print("\n⚠️ Token only has READ permissions")
                        print("💡 You may need BuildingConnected Pro subscription for write access")
                        
                except Exception as e:
                    print(f"⚠️ Could not decode token scope: {e}")
            
            return True
            
        else:
            print(f"❌ Token exchange failed: {response.status_code}")
            error_data = response.json() if response.headers.get('content-type', '').startswith('application/json') else {}
            print(f"Response: {response.text}")
            
            if response.status_code == 400:
                error_desc = error_data.get('error_description', 'Unknown error')
                if 'invalid_grant' in error_desc:
                    print("💡 The authorization code may be expired or already used")
                elif 'redirect_uri' in error_desc:
                    print("💡 Redirect URI mismatch - check your app configuration")
            
            return False
            
    except Exception as e:
        print(f"❌ Error exchanging token: {e}")
        return False

def start_oauth_flow():
    """Start the complete OAuth flow"""
    print("🔐 BuildingConnected OAuth Flow with Write Permissions")
    print("=" * 55)
    
    if not CLIENT_ID or not CLIENT_SECRET:
        print("❌ Missing BC_CLIENT_ID or BC_CLIENT_SECRET in environment")
        return False
    
    # Generate authorization URL
    scope_value = quote('data:read data:write', safe=':')
    auth_url = (
        f"https://developer.api.autodesk.com/authentication/v2/authorize?"
        f"response_type=code&"
        f"client_id={CLIENT_ID}&"
        f"redirect_uri={quote(REDIRECT_URI, safe='')}&"
        f"scope={scope_value}"
    )
    
    print(f"🎯 Client ID: {CLIENT_ID[:10]}...")
    print(f"🔗 Callback URL: {REDIRECT_URI}")
    print(f"📋 Scope: data:read data:write")
    print()
    
    print("🚀 Starting OAuth flow...")
    print(f"1. Callback server will start on {CALLBACK_HOST}:{CALLBACK_PORT}{CALLBACK_PATH}")
    print("2. Authorization page will open in your browser")
    print("3. Log in and authorize the application")
    print("4. You'll be redirected back automatically")
    print("5. Authorization code will be processed")
    print()
    
    # Open the authorization URL
    try:
        webbrowser.open(auth_url)
        print("✅ Browser opened with authorization URL")
    except Exception as e:
        print(f"⚠️ Could not open browser: {e}")
        print(f"🔗 Manual URL: {auth_url}")
    
    print(f"\n⏳ Starting callback server on {CALLBACK_HOST}:{CALLBACK_PORT}{CALLBACK_PATH}...")
    print("   Waiting for OAuth authorization...")
    print("   (Server will stop automatically after receiving the code)")
    
    return True

def main():
    """Main execution"""
    global auth_code
    
    try:
        # Start the OAuth flow
        if not start_oauth_flow():
            return 1
        
        # Start the Flask server
        app.run(host=CALLBACK_HOST, port=CALLBACK_PORT, debug=False, use_reloader=False)
        
        # After server shuts down, process the authorization code
        if auth_code:
            print(f"\n📝 Processing authorization code: {auth_code[:10]}...")
            success = exchange_code_for_token(auth_code)
            
            if success:
                print("\n🎉 OAuth setup completed successfully!")
                print("🔧 Next steps:")
                print("   1. Test PATCH operations: python bc_opportunities_patch_test.py")
                print("   2. Run scope analysis: python bc_api_scope_test.py")
                return 0
            else:
                print("\n❌ Token exchange failed")
                return 1
        else:
            print("\n❌ No authorization code received")
            return 1
            
    except KeyboardInterrupt:
        print("\n🛑 OAuth flow interrupted by user")
        return 1
    except Exception as e:
        print(f"\n❌ OAuth flow failed: {e}")
        return 1

if __name__ == "__main__":
    app.add_url_rule(CALLBACK_PATH, view_func=oauth_callback)
    exit(main())
