#!/usr/bin/env python3
"""
BuildingConnected Token Refresh Utility
Refreshes an expired access token using the refresh token
"""

import json
import requests
import os
from dotenv import load_dotenv
from datetime import datetime, timezone, timedelta

# Load environment variables
load_dotenv()

CLIENT_ID = os.getenv('BC_CLIENT_ID')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')
TOKEN_URL = 'https://developer.api.autodesk.com/authentication/v2/token'

def load_current_token():
    """Load the current token from file"""
    try:
        with open('bc_token.json', 'r') as f:
            return json.load(f)
    except FileNotFoundError:
        print("❌ bc_token.json not found")
        return None
    except json.JSONDecodeError:
        print("❌ Invalid bc_token.json format")
        return None

def refresh_access_token(refresh_token):
    """Refresh the access token using the refresh token"""
    print("🔄 Refreshing BuildingConnected access token...")
    
    data = {
        'grant_type': 'refresh_token',
        'refresh_token': refresh_token,
        'client_id': CLIENT_ID,
        'client_secret': CLIENT_SECRET
    }
    
    headers = {
        'Content-Type': 'application/x-www-form-urlencoded'
    }
    
    try:
        response = requests.post(TOKEN_URL, data=data, headers=headers, timeout=30)
        
        print(f"📊 Token refresh response status: {response.status_code}")
        
        if response.status_code == 200:
            token_data = response.json()
            
            # Add expiration timestamp
            expires_in = token_data.get('expires_in', 3600)  # Default 1 hour
            expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
            token_data['expires_at'] = expires_at.isoformat()
            
            # Save the new token
            with open('bc_token.json', 'w') as f:
                json.dump(token_data, f, indent=2)
            
            print("✅ Access token refreshed successfully!")
            print(f"🔑 New token type: {token_data.get('token_type')}")
            print(f"⏰ Expires in: {expires_in} seconds")
            print(f"📅 Expires at: {expires_at.strftime('%Y-%m-%d %H:%M:%S UTC')}")
            
            return token_data
            
        else:
            print(f"❌ Token refresh failed: {response.status_code}")
            print(f"Response: {response.text}")
            return None
            
    except Exception as e:
        print(f"❌ Error refreshing token: {e}")
        return None

def main():
    """Main execution"""
    print("🔐 BuildingConnected Token Refresh")
    print("=" * 40)
    
    # Load current token
    current_token = load_current_token()
    if not current_token:
        print("❌ Cannot proceed without current token file")
        return 1
    
    # Check if we have a refresh token
    refresh_token = current_token.get('refresh_token')
    if not refresh_token:
        print("❌ No refresh token found in bc_token.json")
        print("💡 You may need to re-authorize the application")
        return 1
    
    print(f"🔍 Found refresh token: {refresh_token[:10]}...")
    
    # Check if current token is expired
    access_token = current_token.get('access_token')
    if access_token:
        print(f"🔍 Current access token: {access_token[:10]}...")
        
        # Check expiration if available
        if 'expires_at' in current_token:
            expires_at = datetime.fromisoformat(current_token['expires_at'].replace('Z', '+00:00'))
            now = datetime.now(timezone.utc)
            if expires_at > now:
                remaining = expires_at - now
                print(f"✅ Current token is still valid for {remaining.total_seconds():.0f} seconds")
                
                # Ask if user wants to refresh anyway
                choice = input("🤔 Refresh token anyway? (y/N): ").strip().lower()
                if choice != 'y':
                    print("👍 Keeping current token")
                    return 0
    
    # Attempt to refresh the token
    new_token = refresh_access_token(refresh_token)
    
    if new_token:
        print("\n🎉 Token refresh completed successfully!")
        print("✅ Ready to test BuildingConnected API")
        return 0
    else:
        print("\n❌ Token refresh failed")
        print("💡 You may need to re-authorize the application")
        return 1

if __name__ == "__main__":
    exit(main())
