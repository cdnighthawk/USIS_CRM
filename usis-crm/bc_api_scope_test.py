#!/usr/bin/env python3
"""
BuildingConnected API Scope and Write Permissions Test
Tests what write operations are possible and analyzes scope requirements
"""

import json
import base64
import requests
from datetime import datetime

def decode_jwt_payload(token):
    """Decode JWT token payload to check scope"""
    try:
        # JWT tokens have 3 parts separated by dots
        parts = token.split('.')
        if len(parts) != 3:
            return None
        
        # Decode the payload (second part)
        payload = parts[1]
        
        # Add padding if needed for base64 decoding
        missing_padding = len(payload) % 4
        if missing_padding:
            payload += '=' * (4 - missing_padding)
        
        decoded_bytes = base64.urlsafe_b64decode(payload)
        payload_data = json.loads(decoded_bytes.decode('utf-8'))
        
        return payload_data
        
    except Exception as e:
        print(f"❌ Error decoding JWT: {e}")
        return None

def analyze_token_scope():
    """Analyze the current token's scope and permissions"""
    print("🔍 Token Scope Analysis")
    print("=" * 30)
    
    try:
        with open('bc_token.json', 'r') as f:
            token_data = json.load(f)
        
        access_token = token_data.get('access_token')
        if not access_token:
            print("❌ No access token found")
            return None
        
        # Decode JWT to check scope
        payload = decode_jwt_payload(access_token)
        if payload:
            scope = payload.get('scope', [])
            client_id = payload.get('client_id', 'Unknown')
            exp = payload.get('exp', 0)
            exp_date = datetime.fromtimestamp(exp) if exp else None
            
            print(f"🔑 Client ID: {client_id[:10]}...")
            print(f"📊 Current Scope: {scope}")
            print(f"⏰ Token Expires: {exp_date}")
            
            # Check what permissions we have
            has_read = 'data:read' in scope
            has_write = 'data:write' in scope
            has_create = 'data:create' in scope
            
            print(f"\n📋 Permissions Analysis:")
            print(f"   ✅ Read Data: {'Yes' if has_read else 'No'}")
            print(f"   ✅ Write Data: {'Yes' if has_write else 'No'}")
            print(f"   ✅ Create Data: {'Yes' if has_create else 'No'}")
            
            return {
                'scope': scope,
                'has_read': has_read,
                'has_write': has_write,
                'has_create': has_create,
                'token_data': token_data
            }
        else:
            print("❌ Could not decode token")
            return None
            
    except Exception as e:
        print(f"❌ Error analyzing token: {e}")
        return None

def test_different_endpoints(token_info):
    """Test different API endpoints to see what's accessible"""
    print("\n🧪 API Endpoint Access Test")
    print("=" * 35)
    
    token_data = token_info['token_data']
    headers = {
        'Authorization': f"{token_data.get('token_type')} {token_data.get('access_token')}",
        'Content-Type': 'application/json'
    }
    
    # Test different endpoints
    endpoints = [
        ('Opportunities (GET)', 'GET', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities'),
        ('Projects (GET)', 'GET', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects'),
        ('Bids (GET)', 'GET', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/bids'),
        ('Companies (GET)', 'GET', 'https://developer.api.autodesk.com/construction/buildingconnected/v2/companies'),
    ]
    
    results = {}
    
    for name, method, url in endpoints:
        try:
            print(f"\n🔗 Testing {name}")
            response = requests.get(url, headers=headers, timeout=10)
            
            print(f"   📊 Status: {response.status_code}")
            
            if response.status_code == 200:
                data = response.json()
                count = len(data.get('data', []))
                print(f"   ✅ Success: {count} items")
                results[name] = 'Success'
            elif response.status_code == 403:
                print(f"   🔒 Forbidden: Insufficient permissions")
                results[name] = 'Forbidden'
            elif response.status_code == 401:
                print(f"   🔐 Unauthorized: Token invalid")
                results[name] = 'Unauthorized'
            else:
                print(f"   ❓ Other: {response.status_code}")
                results[name] = f'HTTP {response.status_code}'
                
        except Exception as e:
            print(f"   ❌ Error: {e}")
            results[name] = 'Error'
    
    return results

def test_patch_operations(token_info):
    """Test specific PATCH operations with detailed error analysis"""
    print("\n🔧 PATCH Operations Test")
    print("=" * 30)
    
    if not token_info['has_write']:
        print("⚠️ Token does not have 'data:write' scope")
        print("📋 PATCH operations will likely fail")
        print()
    
    token_data = token_info['token_data']
    headers = {
        'Authorization': f"{token_data.get('token_type')} {token_data.get('access_token')}",
        'Content-Type': 'application/json'
    }
    
    # Get a sample opportunity to test with
    try:
        opportunities_response = requests.get(
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities',
            headers=headers,
            timeout=10
        )
        
        if opportunities_response.status_code != 200:
            print("❌ Cannot fetch opportunities for testing")
            return
        
        opportunities = opportunities_response.json().get('data', [])
        if not opportunities:
            print("❌ No opportunities available for testing")
            return
        
        # Test with first opportunity
        test_opp = opportunities[0]
        opp_id = test_opp.get('id')
        current_state = test_opp.get('attributes', {}).get('submissionState', 'UNKNOWN')
        
        print(f"🎯 Testing with opportunity: {opp_id}")
        print(f"   Current state: {current_state}")
        
        # Test PATCH with different payloads
        patch_tests = [
            {
                'name': 'JSON:API Format',
                'data': {
                    "data": {
                        "type": "opportunities",
                        "id": opp_id,
                        "attributes": {
                            "submissionState": "WILL_SUBMIT"
                        }
                    }
                }
            },
            {
                'name': 'Simple Attributes',
                'data': {
                    "submissionState": "WILL_SUBMIT"
                }
            },
            {
                'name': 'Partial Update',
                'data': {
                    "attributes": {
                        "submissionState": "WILL_SUBMIT"
                    }
                }
            }
        ]
        
        patch_url = f'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}'
        
        for test in patch_tests:
            print(f"\n🔧 Test: {test['name']}")
            
            try:
                response = requests.patch(
                    patch_url,
                    headers=headers,
                    json=test['data'],
                    timeout=15
                )
                
                print(f"   📊 Status: {response.status_code}")
                
                if response.status_code in [200, 201, 204]:
                    print(f"   ✅ SUCCESS!")
                elif response.status_code == 403:
                    error_response = response.json() if response.headers.get('content-type', '').startswith('application/json') else {}
                    error_code = error_response.get('errorCode', 'Unknown')
                    
                    if error_code == 'AUTH-010':
                        print(f"   🔒 Forbidden: Token lacks required privileges")
                    elif 'BC_PRO_SUBSCRIPTION_REQUIRED' in response.text:
                        print(f"   🔒 Forbidden: BuildingConnected Pro subscription required")
                    else:
                        print(f"   🔒 Forbidden: {error_code}")
                elif response.status_code == 400:
                    print(f"   ❌ Bad Request: Invalid data format")
                elif response.status_code == 422:
                    print(f"   ❌ Unprocessable Entity: Validation failed")
                else:
                    print(f"   ❓ Status: {response.status_code}")
                
                # Show response body for debugging
                if response.text and len(response.text) < 500:
                    print(f"   📝 Response: {response.text}")
                    
            except Exception as e:
                print(f"   ❌ Error: {e}")
        
    except Exception as e:
        print(f"❌ Error in PATCH testing: {e}")

def provide_recommendations(token_info, test_results):
    """Provide recommendations based on test results"""
    print("\n💡 Recommendations & Next Steps")
    print("=" * 40)
    
    if not token_info['has_write']:
        print("🔑 SCOPE ISSUE IDENTIFIED:")
        print("   Current token only has 'data:read' scope")
        print("   For PATCH operations, you need 'data:write' scope")
        print()
        print("📋 TO GET WRITE PERMISSIONS:")
        print("   1. Update your OAuth authorization request to include 'data:write'")
        print("   2. Re-authorize your application with expanded scope")
        print("   3. Update your redirect URI configuration if needed")
        print()
        print("🔧 OAuth URL with write scope:")
        client_id = "jgQF5fUkWTLtjAYgipB7iJa1bNkq79xlppWRO1lDVGGex24f"  # From token
        auth_url = (
            f"https://developer.api.autodesk.com/authentication/v2/authorize?"
            f"response_type=code&"
            f"client_id={client_id}&"
            f"redirect_uri=urn:ietf:wg:oauth:2.0:oob&"
            f"scope=data:read data:write"
        )
        print(f"   {auth_url}")
        print()
    
    # Check if any read operations failed
    failed_reads = [name for name, result in test_results.items() if result != 'Success']
    if failed_reads:
        print("⚠️ SOME READ OPERATIONS FAILED:")
        for name in failed_reads:
            print(f"   - {name}: {test_results[name]}")
        print()
    
    print("🚀 IMMEDIATE ACTIONABLE STEPS:")
    print("   1. ✅ Current integration works well for READ operations")
    print("   2. 🔄 To enable PATCH operations:")
    print("      a. Request 'data:write' scope in OAuth flow")
    print("      b. Re-authorize the application")
    print("      c. Test PATCH operations again")
    print("   3. 📊 Continue with read-only integration for now")
    print("   4. 🎯 Track submission states in your CRM database")
    print()
    print("🏗️ ALTERNATIVE APPROACHES:")
    print("   - Use BuildingConnected web interface for manual updates")
    print("   - Implement CRM-side workflow tracking")
    print("   - Explore BuildingConnected webhooks for real-time updates")
    print("   - Consider BuildingConnected Pro subscription if needed")

def main():
    """Main execution"""
    print("🎯 BuildingConnected API Write Permissions Analysis")
    print("=" * 55)
    print(f"⏰ Started at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print()
    
    # Analyze current token scope
    token_info = analyze_token_scope()
    if not token_info:
        print("❌ Cannot proceed without valid token")
        return 1
    
    # Test endpoint access
    test_results = test_different_endpoints(token_info)
    
    # Test PATCH operations
    test_patch_operations(token_info)
    
    # Provide recommendations
    provide_recommendations(token_info, test_results)
    
    print(f"\n⏰ Completed at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    
    if token_info['has_write']:
        print("🎉 You have write permissions - PATCH should work!")
        return 0
    else:
        print("⚠️ Write permissions needed for PATCH operations")
        return 1

if __name__ == "__main__":
    exit(main())
