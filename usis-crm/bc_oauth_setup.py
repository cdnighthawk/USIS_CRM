#!/usr/bin/env python3
"""
BuildingConnected OAuth Setup
Simple script to get the authorization URL for real BC API access
"""

import os
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

CLIENT_ID = os.getenv('BC_CLIENT_ID')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')
REDIRECT_URI = os.getenv('BC_REDIRECT_URI', 'http://localhost:5000/callback')

def get_authorization_url():
    """Generate the BuildingConnected OAuth authorization URL"""
    if not CLIENT_ID:
        print("❌ Error: BC_CLIENT_ID not found in environment variables")
        return None
    
    # BuildingConnected OAuth URL
    auth_url = (
        f"https://developer.api.autodesk.com/authentication/v2/authorize?"
        f"response_type=code&"
        f"client_id={CLIENT_ID}&"
        f"redirect_uri={REDIRECT_URI}&"
        f"scope=data:read data:write"
    )
    
    return auth_url

if __name__ == "__main__":
    print("🔐 BuildingConnected OAuth Setup")
    print("================================")
    print(f"Client ID: {CLIENT_ID[:10]}...")
    print(f"Client Secret: {'*' * 20}")
    print(f"Redirect URI: {REDIRECT_URI}")
    print()
    
    auth_url = get_authorization_url()
    if auth_url:
        print("✅ Authorization URL Generated:")
        print(auth_url)
        print()
        print("📝 Next Steps:")
        print("1. Open the URL above in your browser")
        print("2. Log in to your BuildingConnected account")
        print("3. Authorize the application")
        print("4. Copy the authorization code from the callback URL")
        print("5. Use the code to get an access token")
    else:
        print("❌ Could not generate authorization URL")
