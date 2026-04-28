#!/usr/bin/env python3
"""
BuildingConnected Manual OAuth Setup
Alternative approach for when redirect URI is not configured
"""

import os
import requests
import json
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

CLIENT_ID = os.getenv('BC_CLIENT_ID')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')

def manual_oauth_instructions():
    """Provide instructions for manual OAuth flow"""
    print("🔐 BuildingConnected Manual OAuth Setup")
    print("=" * 45)
    print()
    print("❌ Issue: Redirect URI not configured in BC app")
    print("✅ Solution: Manual OAuth flow")
    print()
    
    # Generate auth URL with a standard redirect
    auth_url = (
        f"https://developer.api.autodesk.com/authentication/v2/authorize?"
        f"response_type=code&"
        f"client_id={CLIENT_ID}&"
        f"redirect_uri=urn:ietf:wg:oauth:2.0:oob&"  # Standard "out of band" redirect
        f"scope=data:read data:write"
    )
    
    print("📝 Manual Steps:")
    print("1. Open this URL in your browser:")
    print(f"   {auth_url}")
    print()
    print("2. Log in to your BuildingConnected account")
    print("3. Authorize the application")
    print("4. You'll see an authorization code displayed")
    print("5. Copy that code and run: python bc_token_exchange.py [CODE]")
    print()
    
    return auth_url

def exchange_code_for_token(auth_code):
    """Exchange authorization code for access token"""
    try:
        token_data = {
            'grant_type': 'authorization_code',
            'code': auth_code,
            'client_id': CLIENT_ID,
            'client_secret': CLIENT_SECRET,
            'redirect_uri': 'http://localhost:5000/callback'
        }
        
        response = requests.post(
            'https://developer.api.autodesk.com/authentication/v2/token',
            data=token_data
        )
        
        if response.status_code == 200:
            token_info = response.json()
            
            # Save token to file
            with open('bc_token.json', 'w') as f:
                json.dump(token_info, f, indent=2)
            
            print("✅ Success! Access token saved to bc_token.json")
            print(f"Token type: {token_info.get('token_type')}")
            print(f"Expires in: {token_info.get('expires_in')} seconds")
            return token_info
        else:
            print(f"❌ Error: {response.status_code}")
            print(response.text)
            return None
            
    except Exception as e:
        print(f"❌ Error exchanging code: {e}")
        return None

if __name__ == "__main__":
    import sys
    
    if len(sys.argv) > 1:
        # Exchange code for token
        auth_code = sys.argv[1]
        print(f"🔄 Exchanging authorization code: {auth_code[:10]}...")
        exchange_code_for_token(auth_code)
    else:
        # Show instructions
        manual_oauth_instructions()
