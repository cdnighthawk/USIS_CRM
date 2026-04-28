#!/usr/bin/env python3
"""
Test different BuildingConnected API endpoints and versions
Since user had access last week, try different approaches
"""

import json
import requests
from datetime import datetime

def test_bc_endpoints():
    """Test various BC API endpoints"""
    try:
        # Load the saved token
        with open('bc_token.json', 'r') as f:
            token_data = json.load(f)
        
        access_token = token_data.get('access_token')
        token_type = token_data.get('token_type')
        
        headers = {
            'Authorization': f'{token_type} {access_token}',
            'Content-Type': 'application/json'
        }
        
        print("🔍 Testing BuildingConnected API Endpoints")
        print("=" * 50)
        print("Since you used the API last week, testing different approaches...")
        print()
        
        # Test different API versions and endpoints
        endpoints = [
            # V2 endpoints (current)
            ('Projects V2', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects'),
            ('Opportunities V2', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities'),
            ('Bids V2', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/bids'),
            
            # V1 endpoints (older version)
            ('Projects V1', 'https://developer.api.autodesk.com/construction/buildingconnected/v1/projects'),
            ('Opportunities V1', 'https://developer.api.autodesk.com/construction/buildingconnected/v1/opportunities'),
            
            # Alternative endpoint names
            ('Invitations', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/invitations'),
            ('Organizations', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/organizations'),
            
            # Construction API (broader)
            ('Construction Projects', 'https://developer.api.autodesk.com/construction/projects/v1/projects'),
        ]
        
        successful_endpoints = []
        
        for name, url in endpoints:
            print(f"🔗 Testing {name}:")
            print(f"   URL: {url}")
            
            try:
                response = requests.get(url, headers=headers, timeout=10)
                print(f"   📊 Status: {response.status_code}")
                
                if response.status_code == 200:
                    data = response.json()
                    items = data.get('data', data.get('results', []))
                    if isinstance(items, list):
                        print(f"   ✅ SUCCESS! Found {len(items)} items")
                        successful_endpoints.append((name, url, len(items)))
                    else:
                        print(f"   ✅ SUCCESS! Response: {str(data)[:100]}...")
                        successful_endpoints.append((name, url, 'data'))
                elif response.status_code == 403:
                    error_detail = response.json().get('detail', 'Unknown')
                    print(f"   ❌ Forbidden: {error_detail}")
                elif response.status_code == 404:
                    print(f"   ❌ Not Found: Endpoint doesn't exist")
                else:
                    print(f"   ❌ Error: {response.status_code}")
                    print(f"      Response: {response.text[:100]}")
                    
            except Exception as e:
                print(f"   ❌ Exception: {str(e)}")
            
            print()
        
        # Summary
        print("📋 SUMMARY")
        print("=" * 30)
        if successful_endpoints:
            print("✅ Working endpoints:")
            for name, url, count in successful_endpoints:
                print(f"   • {name}: {count} items")
            return successful_endpoints
        else:
            print("❌ No working endpoints found")
            print("This suggests either:")
            print("   1. Account permissions changed since last week")
            print("   2. API endpoints changed")
            print("   3. Different authentication method was used")
            return []
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        return []

def check_token_details():
    """Check what's in the current token"""
    try:
        with open('bc_token.json', 'r') as f:
            token_data = json.load(f)
        
        print("\n🔍 Current Token Details")
        print("=" * 30)
        print(f"Token Type: {token_data.get('token_type')}")
        print(f"Scope: {token_data.get('scope', 'Not specified')}")
        print(f"Expires In: {token_data.get('expires_in')} seconds")
        
        # Decode token if possible (JWT tokens are base64 encoded)
        access_token = token_data.get('access_token', '')
        if '.' in access_token:
            print("Token appears to be JWT format")
        else:
            print("Token is opaque format")
            
    except Exception as e:
        print(f"Error reading token: {e}")

if __name__ == "__main__":
    successful = test_bc_endpoints()
    check_token_details()
    
    print("\n" + "=" * 50)
    if successful:
        print("🎉 Found working endpoints! Your BC API access is functional.")
    else:
        print("💡 No working endpoints found.")
        print("   Since you used the API last week, this suggests:")
        print("   1. Try the exact same endpoint you used before")
        print("   2. Check if your account status changed")
        print("   3. Use the same authentication method as last week")
    print("=" * 50)
