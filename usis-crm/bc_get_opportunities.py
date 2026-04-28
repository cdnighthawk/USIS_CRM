#!/usr/bin/env python3
"""
BuildingConnected Opportunity Data Retrieval
Tries multiple methods to get current opportunity data
"""

import json
import requests
import time
from datetime import datetime

def load_token():
    """Load the access token"""
    try:
        with open('bc_token.json', 'r') as f:
            return json.load(f)['access_token']
    except Exception as e:
        print(f"❌ Error loading token: {e}")
        return None

def try_different_api_calls():
    """Try different API endpoints and parameters to get opportunity data"""
    
    access_token = load_token()
    if not access_token:
        return []
    
    headers = {
        'Authorization': f'Bearer {access_token}',
        'Content-Type': 'application/json',
        'Accept': 'application/json'
    }
    
    # Different endpoint variations to try
    api_attempts = [
        {
            'name': 'Standard Opportunities v2',
            'url': 'https://developer.api.autodesk.com/buildingconnected/v2/opportunities',
            'params': None
        },
        {
            'name': 'Opportunities with limit',
            'url': 'https://developer.api.autodesk.com/buildingconnected/v2/opportunities',
            'params': {'limit': 10}
        },
        {
            'name': 'Opportunities with pagination',
            'url': 'https://developer.api.autodesk.com/buildingconnected/v2/opportunities',
            'params': {'offset': 0, 'limit': 50}
        },
        {
            'name': 'Projects endpoint',
            'url': 'https://developer.api.autodesk.com/buildingconnected/v2/projects',
            'params': None
        },
        {
            'name': 'User opportunities',
            'url': 'https://developer.api.autodesk.com/buildingconnected/v2/users/me/opportunities',
            'params': None
        },
        {
            'name': 'Company opportunities',
            'url': 'https://developer.api.autodesk.com/buildingconnected/v2/companies/me/opportunities',
            'params': None
        },
        {
            'name': 'Different Accept header',
            'url': 'https://developer.api.autodesk.com/buildingconnected/v2/opportunities',
            'params': None,
            'extra_headers': {'Accept': 'application/vnd.api+json'}
        }
    ]
    
    print("🔍 Trying Different API Approaches")
    print("=" * 50)
    
    successful_calls = []
    
    for attempt in api_attempts:
        print(f"\n🌐 Trying: {attempt['name']}")
        print(f"   URL: {attempt['url']}")
        
        try:
            # Prepare headers
            request_headers = headers.copy()
            if 'extra_headers' in attempt:
                request_headers.update(attempt['extra_headers'])
            
            # Make request
            if attempt['params']:
                response = requests.get(
                    attempt['url'], 
                    headers=request_headers, 
                    params=attempt['params'],
                    timeout=15
                )
                print(f"   Params: {attempt['params']}")
            else:
                response = requests.get(
                    attempt['url'], 
                    headers=request_headers,
                    timeout=15
                )
            
            print(f"   Status: {response.status_code}")
            
            if response.status_code == 200:
                print("   ✅ SUCCESS!")
                
                try:
                    data = response.json()
                    print(f"   📊 Response keys: {list(data.keys())}")
                    
                    if 'data' in data:
                        opportunities = data['data']
                        print(f"   📋 Found {len(opportunities)} opportunities")
                        successful_calls.append({
                            'method': attempt['name'],
                            'url': attempt['url'],
                            'data': opportunities
                        })
                        
                        if opportunities:
                            print(f"   🎯 First opportunity ID: {opportunities[0].get('id', 'No ID')}")
                            print(f"   📝 First opportunity name: {opportunities[0].get('name', 'No name')[:50]}...")
                            
                    elif 'results' in data:
                        opportunities = data['results']
                        print(f"   📋 Found {len(opportunities)} opportunities")
                        successful_calls.append({
                            'method': attempt['name'],
                            'url': attempt['url'],
                            'data': opportunities
                        })
                    else:
                        print(f"   📄 Unexpected structure: {list(data.keys())}")
                        
                except json.JSONDecodeError:
                    print("   📄 Non-JSON response")
                    print(f"   📝 Response: {response.text[:200]}...")
                    
            elif response.status_code == 404:
                print("   ❌ Not Found (404)")
            elif response.status_code == 403:
                print("   🚫 Forbidden (403)")
            elif response.status_code == 401:
                print("   🔐 Unauthorized (401)")
            else:
                print(f"   ⚠️ Status {response.status_code}")
                print(f"   📝 Response: {response.text[:100]}...")
                
        except requests.exceptions.Timeout:
            print("   ⏰ Request timeout")
        except requests.exceptions.ConnectionError:
            print("   🔌 Connection error")
        except Exception as e:
            print(f"   ❌ Error: {e}")
    
    return successful_calls

def display_stored_opportunities():
    """Display opportunities from our stored data files"""
    
    print("\n📂 Displaying Stored Opportunity Data")
    print("=" * 50)
    
    try:
        # Load the most recent opportunity file
        with open('bc_opportunities_20250812_234405.json', 'r') as f:
            data = json.load(f)
        
        if 'results' in data:
            opportunities = data['results']
            print(f"📊 Found {len(opportunities)} stored opportunities")
            
            print("\n🎯 Recent Opportunities:")
            for i, opp in enumerate(opportunities[:5]):  # Show first 5
                print(f"\n{i+1}. {opp.get('name', 'Unnamed Project')}")
                print(f"   ID: {opp.get('id', 'No ID')}")
                print(f"   Client: {opp.get('client', {}).get('company', {}).get('name', 'Unknown')}")
                print(f"   State: {opp.get('outcome', {}).get('state', 'Unknown')}")
                print(f"   Created: {opp.get('createdAt', 'Unknown')}")
            
            if len(opportunities) > 5:
                print(f"\n... and {len(opportunities) - 5} more opportunities")
            
            return opportunities
        else:
            print("❌ No 'results' key in stored data")
            return []
            
    except Exception as e:
        print(f"❌ Error loading stored data: {e}")
        return []

def main():
    print("🔍 BuildingConnected Opportunity Data Retrieval")
    print("=" * 55)
    print(f"⏰ Started at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    
    # Try live API calls
    live_data = try_different_api_calls()
    
    if live_data:
        print(f"\n✅ Successfully retrieved live data using {len(live_data)} method(s)")
        for success in live_data:
            print(f"   - {success['method']}: {len(success['data'])} opportunities")
    else:
        print("\n❌ No live API calls successful")
        print("📂 Falling back to stored data...")
        
        # Display stored opportunities
        stored_opportunities = display_stored_opportunities()
        
        if stored_opportunities:
            print(f"\n💡 You can use these stored opportunities for testing PATCH operations")
            print("   Run: python bc_patch_with_existing_id.py")

if __name__ == "__main__":
    main()
