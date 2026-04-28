#!/usr/bin/env python3
"""
Direct BuildingConnected API Test
Test BC credentials without running a server
"""

import os
import requests
import json
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

CLIENT_ID = os.getenv('BC_CLIENT_ID')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')

def test_client_credentials():
    """Test BuildingConnected client credentials"""
    print("🔐 Testing BuildingConnected Client Credentials")
    print("=" * 50)
    print(f"Client ID: {CLIENT_ID[:15]}..." if CLIENT_ID else "Client ID: Not configured")
    print(f"Client Secret: {'Configured' if CLIENT_SECRET else 'Not configured'}")
    print()
    
    if not CLIENT_ID or not CLIENT_SECRET:
        print("❌ Error: Credentials not configured")
        return False
    
    try:
        print("🔄 Testing client credentials flow...")
        
        # Try client credentials grant
        token_data = {
            'grant_type': 'client_credentials',
            'client_id': CLIENT_ID,
            'client_secret': CLIENT_SECRET,
            'scope': 'data:read'
        }
        
        print("📡 Making token request to Autodesk...")
        response = requests.post(
            'https://developer.api.autodesk.com/authentication/v2/token',
            data=token_data,
            timeout=10
        )
        
        print(f"📊 Token Response Status: {response.status_code}")
        
        if response.status_code == 200:
            token_info = response.json()
            access_token = token_info.get('access_token')
            
            print("✅ Client credentials authentication successful!")
            print(f"   Token Type: {token_info.get('token_type')}")
            print(f"   Expires In: {token_info.get('expires_in')} seconds")
            print(f"   Scope: {token_info.get('scope')}")
            print()
            
            # Test API call
            print("🔄 Testing BuildingConnected API access...")
            headers = {
                'Authorization': f'Bearer {access_token}',
                'Content-Type': 'application/json'
            }
            
            api_response = requests.get(
                'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects',
                headers=headers,
                timeout=10
            )
            
            print(f"📊 API Response Status: {api_response.status_code}")
            
            if api_response.status_code == 200:
                projects = api_response.json()
                project_count = len(projects.get('data', []))
                print(f"✅ SUCCESS! Found {project_count} projects")
                print("🎉 Real BuildingConnected data access confirmed!")
                return True
            elif api_response.status_code == 403:
                print("⚠️  Access denied - OAuth user authorization required")
                print("   Client credentials not sufficient for this API")
                print("   Need to complete OAuth flow for user authorization")
                return False
            else:
                print(f"❌ API Error: {api_response.status_code}")
                print(f"   Response: {api_response.text[:200]}")
                return False
                
        else:
            print(f"❌ Token request failed: {response.status_code}")
            print(f"   Response: {response.text}")
            return False
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        return False

def test_forge_api():
    """Test Autodesk Forge API access (alternative approach)"""
    print("\n🔧 Testing Autodesk Forge API Access")
    print("=" * 40)
    
    try:
        # Try to get general Forge token
        token_data = {
            'grant_type': 'client_credentials',
            'client_id': CLIENT_ID,
            'client_secret': CLIENT_SECRET,
            'scope': 'data:read'
        }
        
        response = requests.post(
            'https://developer.api.autodesk.com/authentication/v1/authenticate',
            data=token_data,
            timeout=10
        )
        
        print(f"📊 Forge Auth Status: {response.status_code}")
        
        if response.status_code == 200:
            print("✅ Forge API access confirmed")
            return True
        else:
            print(f"❌ Forge API access failed: {response.text[:200]}")
            return False
            
    except Exception as e:
        print(f"❌ Forge API Error: {str(e)}")
        return False

if __name__ == "__main__":
    success = test_client_credentials()
    
    if not success:
        test_forge_api()
    
    print("\n" + "=" * 50)
    if success:
        print("🚀 RESULT: BuildingConnected API access working!")
        print("   Ready to pull real BC data into CRM")
    else:
        print("⚠️  RESULT: OAuth user authorization required")
        print("   Need to configure redirect URIs in BC app")
    print("=" * 50)
