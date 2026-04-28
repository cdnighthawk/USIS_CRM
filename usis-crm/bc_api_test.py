#!/usr/bin/env python3
"""
Test BuildingConnected API with saved OAuth token
"""

import json
import requests
from datetime import datetime

def test_bc_api_with_token():
    """Test BC API using the saved OAuth token"""
    print("🚀 Testing BuildingConnected API with OAuth Token")
    print("=" * 50)
    
    try:
        # Load the saved token
        with open('bc_token.json', 'r') as f:
            token_data = json.load(f)
        
        access_token = token_data.get('access_token')
        token_type = token_data.get('token_type')
        
        print(f"✅ Token loaded: {token_type}")
        print()
        
        # Test API call
        headers = {
            'Authorization': f'{token_type} {access_token}',
            'Content-Type': 'application/json'
        }
        
        print("🔄 Testing BuildingConnected Projects API...")
        response = requests.get(
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects',
            headers=headers,
            timeout=10
        )
        
        print(f"📊 API Response Status: {response.status_code}")
        
        if response.status_code == 200:
            projects_data = response.json()
            projects = projects_data.get('data', [])
            project_count = len(projects)
            
            print(f"🎉 SUCCESS! Found {project_count} BuildingConnected projects!")
            print()
            
            if project_count > 0:
                print("📋 Sample Projects:")
                for i, project in enumerate(projects[:3]):  # Show first 3
                    project_name = project.get('attributes', {}).get('name', 'Unknown')
                    project_id = project.get('id', 'Unknown')
                    print(f"   {i+1}. {project_name} (ID: {project_id})")
                
                if project_count > 3:
                    print(f"   ... and {project_count - 3} more projects")
            
            return True, projects_data
            
        elif response.status_code == 401:
            print("❌ Unauthorized - Token may have expired")
            print("   Need to re-authorize the application")
            return False, None
            
        elif response.status_code == 403:
            print("❌ Forbidden - Insufficient permissions")
            print("   Check app scopes and permissions")
            return False, None
            
        else:
            print(f"❌ API Error: {response.status_code}")
            print(f"   Response: {response.text[:200]}")
            return False, None
            
    except FileNotFoundError:
        print("❌ Error: bc_token.json not found")
        print("   Need to complete OAuth authorization first")
        return False, None
        
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        return False, None

def test_other_bc_endpoints(token_data):
    """Test other BuildingConnected endpoints"""
    access_token = token_data.get('access_token')
    token_type = token_data.get('token_type')
    
    headers = {
        'Authorization': f'{token_type} {access_token}',
        'Content-Type': 'application/json'
    }
    
    endpoints = [
        ('Bids', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/bids'),
        ('Companies', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/companies'),
        ('Users', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/users')
    ]
    
    print("\n🔍 Testing Additional BC Endpoints:")
    print("=" * 40)
    
    for name, url in endpoints:
        try:
            response = requests.get(url, headers=headers, timeout=10)
            if response.status_code == 200:
                data = response.json().get('data', [])
                print(f"✅ {name}: {len(data)} items found")
            else:
                print(f"❌ {name}: HTTP {response.status_code}")
        except Exception as e:
            print(f"❌ {name}: Error - {str(e)}")

if __name__ == "__main__":
    success, data = test_bc_api_with_token()
    
    if success and data:
        test_other_bc_endpoints(data)
        
        print("\n" + "=" * 50)
        print("🎉 RESULT: Real BuildingConnected API access confirmed!")
        print("✅ Ready to integrate BC data into your CRM system!")
        print("=" * 50)
    else:
        print("\n" + "=" * 50)
        print("⚠️  RESULT: API access failed")
        print("   Check token or re-authorize application")
        print("=" * 50)
