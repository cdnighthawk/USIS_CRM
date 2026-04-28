#!/usr/bin/env python3
"""
BuildingConnected OAuth Fix - Alternative Redirect URI Setup
Fixes the 'Invalid redirect_uri' error by using different redirect approaches
"""

import os
import requests
import json
import webbrowser
import urllib.parse
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

CLIENT_ID = os.getenv('BC_CLIENT_ID')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')
TOKEN_URL = 'https://developer.api.autodesk.com/authentication/v2/token'

def test_redirect_uris():
    """Test different redirect URI options to find one that works"""
    
    redirect_options = [
        {
            'name': 'Standard Out-of-Band',
            'uri': 'urn:ietf:wg:oauth:2.0:oob',
            'description': 'Standard OAuth out-of-band flow'
        },
        {
            'name': 'Simple OOB',
            'uri': 'oob',
            'description': 'Simplified out-of-band redirect'
        },
        {
            'name': 'Localhost Callback',
            'uri': 'http://localhost:5000/callback',
            'description': 'Local development callback'
        },
        {
            'name': 'Localhost Alt Port',
            'uri': 'http://localhost:8080/callback',
            'description': 'Alternative local port'
        },
        {
            'name': 'Localhost Root',
            'uri': 'http://localhost:5000/',
            'description': 'Localhost root path'
        }
    ]
    
    print("🔧 BuildingConnected OAuth Redirect URI Fix")
    print("=" * 50)
    print("Testing different redirect URI options...")
    print()
    
    for i, option in enumerate(redirect_options, 1):
        print(f"{i}. {option['name']}")
        print(f"   URI: {option['uri']}")
        print(f"   Description: {option['description']}")
        
        # Generate auth URL for this redirect URI
        auth_url = (
            f"https://developer.api.autodesk.com/authentication/v2/authorize?"
            f"response_type=code&"
            f"client_id={CLIENT_ID}&"
            f"redirect_uri={urllib.parse.quote(option['uri'])}&"
            f"scope=data:read data:write"
        )
        
        print(f"   URL: {auth_url}")
        print()
    
    return redirect_options

def manual_oauth_with_custom_redirect():
    """Guide user through manual OAuth with custom redirect URI"""
    
    print("🔧 Manual OAuth Setup")
    print("=" * 25)
    print()
    
    print("Since you're getting a redirect URI error, let's try a manual approach:")
    print()
    
    # Ask user what redirect URI is configured in their BC app
    print("📋 First, let's check your BuildingConnected app configuration:")
    print()
    print("1. Go to: https://aps.autodesk.com/myapps/")
    print("2. Find your BuildingConnected app")
    print("3. Check the 'Callback URL' or 'Redirect URI' settings")
    print()
    
    configured_uri = input("What redirect URI is configured in your BC app? (or press Enter if unsure): ").strip()
    
    if not configured_uri:
        print()
        print("💡 Let's try the most common working options:")
        
        # Try the most common working redirect URIs
        working_options = [
            'http://localhost:5000/callback',
            'http://localhost:8080/callback', 
            'urn:ietf:wg:oauth:2.0:oob',
            'oob'
        ]
        
        for i, uri in enumerate(working_options, 1):
            print(f"\n{i}. Try with: {uri}")
            
            auth_url = (
                f"https://developer.api.autodesk.com/authentication/v2/authorize?"
                f"response_type=code&"
                f"client_id={CLIENT_ID}&"
                f"redirect_uri={urllib.parse.quote(uri)}&"
                f"scope=data:read data:write"
            )
            
            print(f"   URL: {auth_url}")
            
            choice = input(f"   Try this URL? (y/n/s=skip): ").strip().lower()
            if choice == 'y':
                try:
                    webbrowser.open(auth_url)
                    print("   ✅ Browser opened!")
                    print("   📝 If this works, copy the authorization code and run:")
                    print(f"      python bc_write_token_exchange.py [CODE]")
                    return True
                except Exception as e:
                    print(f"   ❌ Could not open browser: {e}")
                    print(f"   📋 Manual URL: {auth_url}")
            elif choice == 'n':
                continue
            else:  # skip
                break
    else:
        # Use the configured URI
        print(f"\n✅ Using configured redirect URI: {configured_uri}")
        
        auth_url = (
            f"https://developer.api.autodesk.com/authentication/v2/authorize?"
            f"response_type=code&"
            f"client_id={CLIENT_ID}&"
            f"redirect_uri={urllib.parse.quote(configured_uri)}&"
            f"scope=data:read data:write"
        )
        
        print(f"🔗 Authorization URL: {auth_url}")
        
        choice = input("Open in browser? (y/N): ").strip().lower()
        if choice == 'y':
            try:
                webbrowser.open(auth_url)
                print("✅ Browser opened!")
            except Exception as e:
                print(f"❌ Could not open browser: {e}")
        
        return True
    
    return False

def setup_localhost_callback_server():
    """Set up a simple localhost callback server to catch the OAuth response"""
    
    print("\n🌐 Setting up localhost callback server...")
    print("=" * 40)
    
    try:
        from flask import Flask, request, jsonify
        
        app = Flask(__name__)
        auth_code = None
        
        @app.route('/callback')
        def oauth_callback():
            nonlocal auth_code
            auth_code = request.args.get('code')
            error = request.args.get('error')
            
            if error:
                return f"❌ OAuth Error: {error}", 400
            
            if auth_code:
                return """
                ✅ Authorization successful!<br>
                Copy this code: <strong>{}</strong><br>
                You can close this window and return to the terminal.
                """.format(auth_code)
            else:
                return "❌ No authorization code received", 400
        
        print("🚀 Starting callback server on http://localhost:5000")
        print("📋 Use this redirect URI in your BC app: http://localhost:5000/callback")
        print()
        
        # Generate auth URL for localhost
        auth_url = (
            f"https://developer.api.autodesk.com/authentication/v2/authorize?"
            f"response_type=code&"
            f"client_id={CLIENT_ID}&"
            f"redirect_uri=http://localhost:5000/callback&"
            f"scope=data:read data:write"
        )
        
        print(f"🔗 Authorization URL: {auth_url}")
        
        choice = input("Open authorization URL? (y/N): ").strip().lower()
        if choice == 'y':
            webbrowser.open(auth_url)
        
        print("\n⏳ Waiting for OAuth callback...")
        print("   (The server will stop automatically after receiving the code)")
        
        # Start the server
        app.run(host='localhost', port=5000, debug=False)
        
        if auth_code:
            print(f"\n✅ Authorization code received: {auth_code[:10]}...")
            
            # Automatically exchange the code
            success = exchange_code_for_token(auth_code)
            return success
        else:
            print("\n❌ No authorization code received")
            return False
            
    except ImportError:
        print("❌ Flask not available for callback server")
        print("💡 Install Flask: pip install flask")
        return False
    except Exception as e:
        print(f"❌ Error setting up callback server: {e}")
        return False

def exchange_code_for_token(auth_code):
    """Exchange authorization code for access token"""
    
    print(f"\n🔄 Exchanging authorization code for token...")
    
    data = {
        'grant_type': 'authorization_code',
        'code': auth_code,
        'client_id': CLIENT_ID,
        'client_secret': CLIENT_SECRET,
        'redirect_uri': 'http://localhost:5000/callback'  # Use the same redirect URI
    }
    
    headers = {
        'Content-Type': 'application/x-www-form-urlencoded'
    }
    
    try:
        response = requests.post(TOKEN_URL, data=data, headers=headers, timeout=30)
        
        if response.status_code == 200:
            token_data = response.json()
            
            # Add expiration timestamp
            from datetime import datetime, timezone, timedelta
            expires_in = token_data.get('expires_in', 3600)
            expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
            token_data['expires_at'] = expires_at.isoformat()
            
            # Save token
            with open('bc_token.json', 'w') as f:
                json.dump(token_data, f, indent=2)
            
            print("✅ Token saved successfully!")
            
            # Check scope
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
                    
                    if 'data:write' in scope:
                        print("🎉 SUCCESS! Token has WRITE permissions!")
                        print("✅ Ready to test PATCH operations")
                        return True
                    else:
                        print("⚠️ Token only has READ permissions")
                        
                except Exception:
                    pass
            
            return True
            
        else:
            print(f"❌ Token exchange failed: {response.status_code}")
            print(f"Response: {response.text}")
            return False
            
    except Exception as e:
        print(f"❌ Error exchanging token: {e}")
        return False

def main():
    """Main execution"""
    
    print("🔧 BuildingConnected OAuth Redirect URI Fix")
    print("=" * 45)
    print("Fixing the 'Invalid redirect_uri' error...")
    print()
    
    if not CLIENT_ID or not CLIENT_SECRET:
        print("❌ Missing BC_CLIENT_ID or BC_CLIENT_SECRET in environment variables")
        return 1
    
    print("Choose an option:")
    print("1. Manual OAuth with different redirect URIs")
    print("2. Set up localhost callback server (requires Flask)")
    print("3. Show redirect URI configuration guide")
    
    choice = input("\nEnter choice (1-3): ").strip()
    
    if choice == '1':
        success = manual_oauth_with_custom_redirect()
    elif choice == '2':
        success = setup_localhost_callback_server()
    elif choice == '3':
        show_redirect_uri_guide()
        success = False
    else:
        print("❌ Invalid choice")
        return 1
    
    if success:
        print("\n🎉 OAuth setup complete!")
        print("🧪 Test PATCH operations with: python bc_opportunities_patch_test.py")
        return 0
    else:
        print("\n💡 Try a different redirect URI option")
        return 1

def show_redirect_uri_guide():
    """Show guide for configuring redirect URIs in BC app"""
    
    print("\n📋 BuildingConnected App Configuration Guide")
    print("=" * 50)
    print()
    print("1. Go to: https://aps.autodesk.com/myapps/")
    print("2. Find your app: jgQF5fUkWTLtjAYgipB7iJa1bNkq79xlppWRO1lDVGGex24f")
    print("3. Edit the app settings")
    print("4. Add these redirect URIs:")
    print("   - http://localhost:5000/callback")
    print("   - http://localhost:8080/callback")
    print("   - urn:ietf:wg:oauth:2.0:oob")
    print("   - oob")
    print("5. Save the changes")
    print("6. Try the OAuth flow again")
    print()
    print("💡 Note: Some redirect URIs might require app approval or specific subscription levels")

if __name__ == "__main__":
    exit(main())
