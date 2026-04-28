#!/usr/bin/env python3
"""
BuildingConnected OAuth Setup with Write Permissions
Get a new OAuth token with data:write scope for PATCH operations
"""

import os
import requests
import json
import webbrowser
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

CLIENT_ID = os.getenv('BC_CLIENT_ID')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')
TOKEN_URL = 'https://developer.api.autodesk.com/authentication/v2/token'

def get_write_permissions_auth_url():
    """Generate OAuth URL with write permissions"""
    print("🔐 BuildingConnected OAuth Setup with WRITE Permissions")
    print("=" * 55)
    print()
    
    if not CLIENT_ID:
        print("❌ Error: BC_CLIENT_ID not found in environment variables")
        return None
    
    # OAuth URL with both read and write scopes
    auth_url = (
        f"https://developer.api.autodesk.com/authentication/v2/authorize?"
        f"response_type=code&"
        f"client_id={CLIENT_ID}&"
        f"redirect_uri=urn:ietf:wg:oauth:2.0:oob&"
        f"scope=data:read data:write"
    )
    
    print("🎯 OAUTH URL WITH WRITE PERMISSIONS:")
    print(auth_url)
    print()
    
    print("📋 MANUAL STEPS:")
    print("1. Copy the URL above")
    print("2. Open it in your browser")
    print("3. Log in to your BuildingConnected account") 
    print("4. Accept the permissions (including WRITE access)")
    print("5. Copy the authorization code from the result page")
    print("6. Run: python bc_write_token_exchange.py [CODE]")
    print()
    
    # Ask if user wants to open automatically
    choice = input("🌐 Open URL in browser automatically? (y/N): ").strip().lower()
    if choice == 'y':
        try:
            webbrowser.open(auth_url)
            print("✅ Browser opened!")
        except Exception as e:
            print(f"❌ Could not open browser: {e}")
    
    return auth_url

def exchange_code_for_write_token(auth_code):
    """Exchange authorization code for token with write permissions"""
    print(f"🔄 Exchanging code for token with WRITE permissions...")
    print(f"   Code: {auth_code[:10]}...")
    
    if not CLIENT_SECRET:
        print("❌ Error: BC_CLIENT_SECRET not found")
        return False
    
    # Token exchange data
    data = {
        'grant_type': 'authorization_code',
        'code': auth_code,
        'client_id': CLIENT_ID,
        'client_secret': CLIENT_SECRET,
        'redirect_uri': 'urn:ietf:wg:oauth:2.0:oob'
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
            from datetime import datetime, timezone, timedelta
            expires_in = token_data.get('expires_in', 3600)
            expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
            token_data['expires_at'] = expires_at.isoformat()
            
            # Save the token
            with open('bc_token.json', 'w') as f:
                json.dump(token_data, f, indent=2)
            
            print("✅ Token with WRITE permissions saved successfully!")
            print(f"🔑 Token type: {token_data.get('token_type')}")
            print(f"⏰ Expires in: {expires_in} seconds")
            
            # Verify the scope by decoding JWT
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
                        print("\n🎉 SUCCESS! You now have WRITE permissions!")
                        print("✅ Ready to test PATCH operations on opportunities")
                    else:
                        print("\n⚠️ WARNING: Token still doesn't have write permissions")
                        print("   You may need BuildingConnected Pro subscription")
                        
                except Exception as e:
                    print(f"⚠️ Could not decode token scope: {e}")
            
            return True
            
        else:
            print(f"❌ Token exchange failed: {response.status_code}")
            print(f"Response: {response.text}")
            
            if response.status_code == 400:
                error_data = response.json() if response.headers.get('content-type', '').startswith('application/json') else {}
                error_desc = error_data.get('error_description', 'Unknown error')
                print(f"💡 Error details: {error_desc}")
                
                if 'invalid_grant' in error_desc:
                    print("   → The authorization code may be expired or already used")
                    print("   → Get a new authorization code from the OAuth URL")
                elif 'redirect_uri' in error_desc:
                    print("   → Redirect URI mismatch")
                    print("   → Make sure to use 'urn:ietf:wg:oauth:2.0:oob'")
            
            return False
            
    except Exception as e:
        print(f"❌ Error exchanging code: {e}")
        return False

def main():
    """Main execution"""
    import sys
    
    print("🔐 BuildingConnected Write Permissions Setup")
    print("=" * 45)
    print()
    
    if len(sys.argv) > 1:
        # Exchange code for token
        auth_code = sys.argv[1].strip()
        
        # Clean up the code if it's from a URL
        if 'code=' in auth_code:
            auth_code = auth_code.split('code=')[1].split('&')[0]
        
        print(f"📝 Processing authorization code...")
        success = exchange_code_for_write_token(auth_code)
        
        if success:
            print("\n🎉 Setup complete! Run the PATCH test:")
            print("   python bc_opportunities_patch_test.py")
            return 0
        else:
            print("\n❌ Token exchange failed")
            return 1
    else:
        # Show instructions and generate URL
        auth_url = get_write_permissions_auth_url()
        
        if auth_url:
            print("🔄 After getting the authorization code, run:")
            print(f"   python {sys.argv[0]} [AUTHORIZATION_CODE]")
            return 0
        else:
            return 1

if __name__ == "__main__":
    exit(main())
