#!/usr/bin/env python3
"""
Debug BuildingConnected API response
"""

import json
import requests

def debug_bc_api():
    """Debug the exact BC API response"""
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
        
        print("🔍 Debug BuildingConnected API Response")
        print("=" * 45)
        
        # Test different endpoints
        endpoints = [
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects',
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/bids',
            'https://developer.api.autodesk.com/userprofile/v1/users/@me',
        ]
        
        for url in endpoints:
            print(f"\n🔗 Testing: {url}")
            response = requests.get(url, headers=headers, timeout=10)
            print(f"📊 Status: {response.status_code}")
            print(f"📝 Response: {response.text}")
            print(f"📋 Headers: {dict(response.headers)}")
            print("-" * 40)
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")

if __name__ == "__main__":
    debug_bc_api()
