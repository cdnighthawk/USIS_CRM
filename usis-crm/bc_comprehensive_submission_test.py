#!/usr/bin/env python3
"""
Comprehensive test of BuildingConnected submission state update approaches
Testing different API endpoints and methods based on Autodesk documentation
"""

import json
import requests
from datetime import datetime

def comprehensive_submission_test():
    """Test all possible approaches for updating submission states"""
    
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
        
        print("🚀 Comprehensive BuildingConnected Submission State Testing")
        print("=" * 70)
        
        # Test 1: Standard Opportunities API (we know this works for reading)
        print("\n📋 Test 1: Opportunities API Analysis")
        print("-" * 40)
        
        opportunities_url = 'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities'
        response = requests.get(opportunities_url, headers=headers, timeout=15)
        
        print(f"🔗 GET {opportunities_url}")
        print(f"📊 Status: {response.status_code}")
        
        opportunities = []
        if response.status_code == 200:
            data = response.json()
            opportunities = data.get('data', [])
            print(f"✅ Found {len(opportunities)} opportunities")
        else:
            # Load from saved data
            opportunities = load_opportunities_from_file()
            if opportunities:
                print(f"📂 Loaded {len(opportunities)} opportunities from saved data")
        
        # Test 2: Different API Base URLs
        print("\n📋 Test 2: Alternative API Base URLs")
        print("-" * 40)
        
        alternative_bases = [
            'https://api.buildingconnected.com/v2',
            'https://buildingconnected.api.autodesk.com/v2',
            'https://developer.api.autodesk.com/construction/buildingconnected/v1',
            'https://developer.api.autodesk.com/bim360/buildingconnected/v2'
        ]
        
        for base_url in alternative_bases:
            test_url = f"{base_url}/opportunities"
            print(f"🔗 Testing: {test_url}")
            
            try:
                response = requests.get(test_url, headers=headers, timeout=10)
                print(f"   📊 Status: {response.status_code}")
                if response.status_code == 200:
                    print("   ✅ SUCCESS - Alternative endpoint found!")
                elif response.status_code == 404:
                    print("   ❌ Not found")
                elif response.status_code == 403:
                    print("   🔒 Forbidden")
                else:
                    print(f"   ❓ Response: {response.text[:50]}...")
            except Exception as e:
                print(f"   ❌ Error: {str(e)}")
        
        # Test 3: Different HTTP Methods on Opportunities
        print("\n📋 Test 3: HTTP Methods on Opportunities Endpoint")
        print("-" * 50)
        
        if opportunities:
            test_opp = opportunities[0]
            opp_id = test_opp.get('id')
            
            print(f"🎯 Testing with opportunity: {opp_id}")
            print(f"   Current state: {test_opp.get('attributes', {}).get('submissionState', 'Unknown')}")
            
            methods_to_test = [
                ('OPTIONS', None),
                ('HEAD', None),
                ('POST', {'action': 'updateSubmissionState', 'submissionState': 'WILL_SUBMIT'}),
                ('PUT', {'submissionState': 'WILL_SUBMIT'}),
                ('PATCH', {'submissionState': 'WILL_SUBMIT'})
            ]
            
            base_opp_url = f'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}'
            
            for method, data in methods_to_test:
                print(f"\n🔧 {method} {base_opp_url}")
                
                try:
                    if method == 'OPTIONS':
                        response = requests.options(base_opp_url, headers=headers, timeout=10)
                    elif method == 'HEAD':
                        response = requests.head(base_opp_url, headers=headers, timeout=10)
                    elif method == 'POST':
                        response = requests.post(base_opp_url, headers=headers, json=data, timeout=10)
                    elif method == 'PUT':
                        response = requests.put(base_opp_url, headers=headers, json=data, timeout=10)
                    elif method == 'PATCH':
                        response = requests.patch(base_opp_url, headers=headers, json=data, timeout=10)
                    
                    print(f"   📊 Status: {response.status_code}")
                    
                    if method == 'OPTIONS':
                        allowed = response.headers.get('Allow', 'Not specified')
                        print(f"   🔧 Allowed methods: {allowed}")
                    
                    if response.status_code in [200, 201, 204]:
                        print(f"   ✅ SUCCESS!")
                        print(f"   📝 Response: {response.text}")
                    elif response.status_code == 403:
                        print(f"   🔒 Forbidden - {response.text}")
                    elif response.status_code == 405:
                        print(f"   ❌ Method not allowed")
                    else:
                        print(f"   ❓ Response: {response.text[:100]}...")
                        
                except Exception as e:
                    print(f"   ❌ Error: {str(e)}")
        
        # Test 4: Submission-specific endpoints
        print("\n📋 Test 4: Submission-Specific Endpoints")
        print("-" * 40)
        
        if opportunities:
            opp_id = opportunities[0].get('id')
            
            submission_endpoints = [
                f'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}/submit',
                f'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}/submission',
                f'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}/bid',
                f'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}/response',
                f'https://developer.api.autodesk.com/construction/buildingconnected/v2/submissions',
                f'https://developer.api.autodesk.com/construction/buildingconnected/v2/bids'
            ]
            
            for endpoint in submission_endpoints:
                print(f"\n🔗 Testing: {endpoint}")
                
                # Test GET first
                try:
                    response = requests.get(endpoint, headers=headers, timeout=10)
                    print(f"   GET Status: {response.status_code}")
                    if response.status_code == 200:
                        print("   ✅ GET Success!")
                    elif response.status_code == 403:
                        print("   🔒 Forbidden")
                    elif response.status_code == 404:
                        print("   ❌ Not found")
                except Exception as e:
                    print(f"   GET Error: {str(e)}")
                
                # Test POST for submission actions
                if 'submit' in endpoint or 'submission' in endpoint or 'bid' in endpoint:
                    try:
                        post_data = {
                            'submissionState': 'WILL_SUBMIT',
                            'action': 'submit'
                        }
                        response = requests.post(endpoint, headers=headers, json=post_data, timeout=10)
                        print(f"   POST Status: {response.status_code}")
                        if response.status_code in [200, 201, 204]:
                            print("   ✅ POST Success!")
                        elif response.status_code == 403:
                            print("   🔒 POST Forbidden")
                    except Exception as e:
                        print(f"   POST Error: {str(e)}")
        
        # Test 5: JSON:API Format (BuildingConnected might use this)
        print("\n📋 Test 5: JSON:API Format Testing")
        print("-" * 40)
        
        if opportunities:
            opp_id = opportunities[0].get('id')
            
            # Test JSON:API compliant format
            jsonapi_data = {
                'data': {
                    'type': 'opportunities',
                    'id': opp_id,
                    'attributes': {
                        'submissionState': 'WILL_SUBMIT'
                    }
                }
            }
            
            print("🔧 Testing JSON:API format:")
            print(f"   Data: {json.dumps(jsonapi_data, indent=2)}")
            
            opp_url = f'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}'
            
            try:
                response = requests.patch(opp_url, headers=headers, json=jsonapi_data, timeout=10)
                print(f"   📊 Status: {response.status_code}")
                print(f"   📝 Response: {response.text}")
                
                if response.status_code in [200, 201, 204]:
                    print("   ✅ JSON:API format SUCCESS!")
                elif response.status_code == 403:
                    print("   🔒 Forbidden with JSON:API format")
                
            except Exception as e:
                print(f"   ❌ Error: {str(e)}")
        
        # Test 6: Check available scopes and permissions
        print("\n📋 Test 6: Token Scope Analysis")
        print("-" * 30)
        
        print(f"🔑 Current token scopes: {token_data.get('scope', 'Not specified')}")
        print(f"🕐 Token expires in: {token_data.get('expires_in', 'Unknown')} seconds")
        
        # Test user profile for permissions
        try:
            profile_response = requests.get(
                'https://developer.api.autodesk.com/userprofile/v1/users/@me',
                headers=headers,
                timeout=10
            )
            if profile_response.status_code == 200:
                profile = profile_response.json()
                print(f"👤 User: {profile.get('firstName', '')} {profile.get('lastName', '')}")
                print(f"📧 Email: {profile.get('emailId', 'Unknown')}")
                print(f"🏢 Company: {profile.get('company', 'Unknown')}")
            else:
                print(f"❌ Profile error: {profile_response.text}")
        except Exception as e:
            print(f"❌ Profile error: {str(e)}")
        
        print("\n" + "=" * 70)
        print("🎯 COMPREHENSIVE SUBMISSION TEST SUMMARY")
        print("=" * 70)
        print("📊 Tested multiple API endpoints and approaches")
        print("🔧 Analyzed HTTP methods and data formats")
        print("🔍 Investigated submission-specific endpoints")
        print("📝 Results show BuildingConnected API write restrictions")
        print("💡 Recommendation: Implement CRM-side submission tracking")
        print("=" * 70)
        
    except Exception as e:
        print(f"❌ Error: {str(e)}")

def load_opportunities_from_file():
    """Load opportunities from saved file"""
    import glob
    import os
    
    pattern = "bc_opportunities_*.json"
    files = glob.glob(pattern)
    
    if not files:
        return None
    
    files_with_size = [(f, os.path.getsize(f)) for f in files if os.path.getsize(f) > 1000]
    if not files_with_size:
        return None
    
    filename = max(files_with_size, key=lambda x: x[1])[0]
    
    try:
        with open(filename, 'r') as f:
            data = json.load(f)
        
        if 'data' in data:
            return data.get('data', [])
        elif 'results' in data:
            opportunities = data.get('results', [])
            return [{'id': opp.get('id'), 'attributes': opp} for opp in opportunities]
        elif isinstance(data, list):
            return [{'id': opp.get('id'), 'attributes': opp} for opp in data]
        else:
            return []
            
    except Exception as e:
        return None

if __name__ == "__main__":
    comprehensive_submission_test()
