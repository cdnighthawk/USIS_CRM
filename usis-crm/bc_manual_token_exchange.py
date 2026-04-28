#!/usr/bin/env python3
"""
BuildingConnected Manual Token Exchange
Fallback method for exchanging authorization codes manually
"""

import os
import json
import requests
from datetime import datetime, timezone, timedelta
from dotenv import load_dotenv
from urllib.parse import quote

load_dotenv()

CLIENT_ID = os.getenv('BC_CLIENT_ID')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')
TOKEN_URL = 'https://developer.api.autodesk.com/authentication/v2/token'
REDIRECT_URI = os.getenv('BC_REDIRECT_URI', 'http://localhost:5000/callback')

def exchange_manual_code(auth_code, redirect_uri=REDIRECT_URI):
    """Exchange authorization code for token manually"""
    
    print("🔄 Manual Token Exchange")
    print("=" * 25)
    print(f"📝 Authorization Code: {auth_code[:10]}...")
    print(f"🔗 Redirect URI: {redirect_uri}")
    print()
    
    data = {
        'grant_type': 'authorization_code',
        'code': auth_code,
        'client_id': CLIENT_ID,
        'client_secret': CLIENT_SECRET,
        'redirect_uri': redirect_uri
    }
    
    headers = {
        'Content-Type': 'application/x-www-form-urlencoded'
    }
    
    try:
        print("🔄 Sending token exchange request...")
        response = requests.post(TOKEN_URL, data=data, headers=headers, timeout=30)
        
        print(f"📊 Response Status: {response.status_code}")
        
        if response.status_code == 200:
            token_data = response.json()
            
            # Add expiration timestamp
            expires_in = token_data.get('expires_in', 3600)
            expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
            token_data['expires_at'] = expires_at.isoformat()
            
            # Save token
            with open('bc_token.json', 'w') as f:
                json.dump(token_data, f, indent=2)
            
            print("✅ Token saved successfully!")
            print(f"🔑 Token Type: {token_data.get('token_type')}")
            print(f"⏰ Expires In: {expires_in} seconds")
            print(f"📅 Expires At: {expires_at.strftime('%Y-%m-%d %H:%M:%S UTC')}")
            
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
                    
                    print(f"\n📊 Token Scope Analysis:")
                    print(f"   Scope: {scope}")
                    
                    has_read = 'data:read' in scope
                    has_write = 'data:write' in scope
                    
                    print(f"   ✅ Read Permission: {'Yes' if has_read else 'No'}")
                    print(f"   ✅ Write Permission: {'Yes' if has_write else 'No'}")
                    
                    if has_write:
                        print("\n🎉 SUCCESS! Token has WRITE permissions!")
                        print("✅ PATCH operations should now work")
                        print()
                        print("🧪 Test Commands:")
                        print("   python bc_opportunities_patch_test.py")
                        print("   python bc_api_scope_test.py")
                    else:
                        print("\n⚠️ WARNING: Token only has READ permissions")
                        print("💡 PATCH operations will still fail")
                        print("🔍 Possible reasons:")
                        print("   - BuildingConnected Pro subscription required")
                        print("   - Account limitations")
                        print("   - Application needs approval for write access")
                        
                except Exception as e:
                    print(f"⚠️ Could not decode token: {e}")
            
            return True
            
        else:
            print(f"❌ Token exchange failed!")
            
            try:
                error_data = response.json() if response.headers.get('content-type', '').startswith('application/json') else {}
                error = error_data.get('error', 'Unknown')
                error_desc = error_data.get('error_description', 'No description')
                
                print(f"📝 Error: {error}")
                print(f"📄 Description: {error_desc}")
                
                if error == 'invalid_grant':
                    print("\n💡 Common Solutions:")
                    print("   - Authorization code may be expired (codes expire quickly)")
                    print("   - Code may have already been used")
                    print("   - Get a fresh authorization code")
                elif 'redirect_uri' in error_desc.lower():
                    print("\n💡 Redirect URI Solutions:")
                    print("   - Ensure redirect URI matches exactly")
                    print("   - Try: http://localhost:5000/callback")
                    print("   - Or try: urn:ietf:wg:oauth:2.0:oob")
                    
            except Exception:
                print(f"📝 Raw Response: {response.text}")
            
            return False
            
    except Exception as e:
        print(f"❌ Request failed: {e}")
        return False

def main():
    """Main execution"""
    import sys
    
    if len(sys.argv) < 2:
        print("🔧 BuildingConnected Manual Token Exchange")
        print("=" * 45)
        print()
        print("Usage: python bc_manual_token_exchange.py [AUTHORIZATION_CODE]")
        print()
        print("📋 To get an authorization code:")
        print("1. Open this URL in your browser:")
        
        scope_value = quote('data:read data:write', safe=':')
        auth_url = (
            f"https://developer.api.autodesk.com/authentication/v2/authorize?"
            f"response_type=code&"
            f"client_id={CLIENT_ID}&"
            f"redirect_uri={quote(REDIRECT_URI, safe='')}&"
            f"scope={scope_value}"
        )
        
        print(f"   {auth_url}")
        print()
        print("2. Log in and authorize the application")
        print("3. Copy the 'code' parameter from the redirect URL")
        print("4. Run: python bc_manual_token_exchange.py [CODE]")
        print()
        
        # Alternative redirect URIs
        print("💡 If localhost redirect doesn't work, try these URLs:")
        
        alt_redirects = [
            'urn:ietf:wg:oauth:2.0:oob',
            'oob'
        ]
        
        for redirect in alt_redirects:
            alt_url = (
                f"https://developer.api.autodesk.com/authentication/v2/authorize?"
                f"response_type=code&"
                f"client_id={CLIENT_ID}&"
                f"redirect_uri={redirect}&"
                f"scope=data:read data:write"
            )
            print(f"   {alt_url}")
        
        return 1
    
    auth_code = sys.argv[1].strip()
    
    # Clean up code if it's from a URL
    if 'code=' in auth_code:
        auth_code = auth_code.split('code=')[1].split('&')[0]
    
    if not auth_code:
        print("❌ No authorization code provided")
        return 1
    
    # Determine redirect URI based on code source
    redirect_uri = REDIRECT_URI
    if len(sys.argv) > 2:
        redirect_uri = sys.argv[2]
    
    success = exchange_manual_code(auth_code, redirect_uri)
    
    return 0 if success else 1

if __name__ == "__main__":
    exit(main())
