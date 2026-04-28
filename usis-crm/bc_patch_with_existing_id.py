#!/usr/bin/env python3
"""
BuildingConnected PATCH Test with Existing Opportunity ID
Tests PATCH functionality using a known opportunity ID from our data files
"""

import json
import requests
from datetime import datetime

def load_token():
    """Load the access token from bc_token.json"""
    try:
        with open('bc_token.json', 'r') as f:
            return json.load(f)['access_token']
    except Exception as e:
        print(f"❌ Error loading token: {e}")
        return None

def get_opportunity_from_file():
    """Get an opportunity ID from our existing data files"""
    try:
        with open('bc_opportunities_20250812_234405.json', 'r') as f:
            data = json.load(f)
            
        if 'results' in data and data['results']:
            opportunity = data['results'][0]
            return {
                'id': opportunity['id'],
                'name': opportunity['name'],
                'current_state': opportunity.get('outcome', {}).get('state', 'UNKNOWN')
            }
    except Exception as e:
        print(f"❌ Error loading opportunity from file: {e}")
    
    return None

def test_patch_opportunity(access_token, opportunity_id, new_state):
    """Test PATCH operation on a specific opportunity"""
    
    print(f"\n🔧 Testing PATCH for opportunity: {opportunity_id}")
    print(f"📝 Setting submission state to: {new_state}")
    
    headers = {
        'Authorization': f'Bearer {access_token}',
        'Content-Type': 'application/json'
    }
    
    # PATCH data - simple JSON format (not JSON:API wrapper)
    patch_data = {
        "outcome": {
            "state": new_state
        }
    }
    
    url = f'https://developer.api.autodesk.com/buildingconnected/v2/opportunities/{opportunity_id}'
    
    try:
        print(f"🌐 Making PATCH request to: {url}")
        print(f"📦 Payload: {json.dumps(patch_data, indent=2)}")
        
        response = requests.patch(url, headers=headers, json=patch_data)
        
        print(f"\n📊 Response Status: {response.status_code}")
        print(f"📝 Response Headers: {dict(response.headers)}")
        
        if response.status_code == 200:
            print("✅ PATCH SUCCESS!")
            try:
                response_data = response.json()
                print(f"📄 Response Data: {json.dumps(response_data, indent=2)}")
            except:
                print(f"📄 Response Text: {response.text}")
            return True
            
        elif response.status_code == 404:
            print("❌ Opportunity not found (404)")
            print("This might mean:")
            print("  - The opportunity ID is incorrect")
            print("  - The user doesn't have access to this opportunity")
            print("  - The opportunity has been deleted")
            
        elif response.status_code == 403:
            print("❌ Access forbidden (403)")
            print("This might mean:")
            print("  - Token doesn't have data:write scope")
            print("  - User doesn't have permission to modify this opportunity")
            
        else:
            print(f"❌ PATCH failed with status {response.status_code}")
            
        print(f"📄 Error Response: {response.text}")
        return False
        
    except Exception as e:
        print(f"❌ Request failed: {e}")
        return False

def main():
    print("🔧 BuildingConnected PATCH Test with Existing ID")
    print("=" * 55)
    print(f"⏰ Started at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    
    # Load token
    access_token = load_token()
    if not access_token:
        return
    
    print("✅ Token loaded successfully")
    
    # Get opportunity from file
    opportunity = get_opportunity_from_file()
    if not opportunity:
        print("❌ Could not load opportunity from data file")
        return
    
    print(f"\n🎯 Selected Opportunity:")
    print(f"   ID: {opportunity['id']}")
    print(f"   Name: {opportunity['name']}")
    print(f"   Current State: {opportunity['current_state']}")
    
    # Test different submission states
    test_states = ['WILL_SUBMIT', 'DECLINED', 'UNDECIDED']
    
    print(f"\n🧪 Testing PATCH operations:")
    print("=" * 40)
    
    for state in test_states:
        success = test_patch_opportunity(access_token, opportunity['id'], state)
        if success:
            print(f"✅ Successfully changed state to {state}")
        else:
            print(f"❌ Failed to change state to {state}")
        
        print("-" * 50)
    
    print(f"\n⏰ Test completed at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")

if __name__ == "__main__":
    main()
