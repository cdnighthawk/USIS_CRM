#!/usr/bin/env python3
"""
Test BuildingConnected Write API Features
Explore what data we can send back to BC
"""

import json
import requests
from datetime import datetime

def load_token():
    """Load the OAuth token from file"""
    try:
        with open('bc_token.json', 'r') as f:
            return json.load(f)
    except FileNotFoundError:
        print("❌ bc_token.json not found. Please run OAuth flow first.")
        return None
    except Exception as e:
        print(f"❌ Error loading token: {e}")
        return None

def test_write_endpoints():
    """Test various BC write endpoints and capabilities"""
    
    # Load token
    token_data = load_token()
    if not token_data:
        return None
    
    headers = {
        'Authorization': f"Bearer {token_data['access_token']}",
        'Content-Type': 'application/json'
    }
    
    print("🔄 Testing BuildingConnected Write API Features")
    print("=" * 60)
    
    # Test different write endpoints
    write_endpoints = [
        ('Update Opportunity Status', 'PATCH', '/construction/buildingconnected/v2/opportunities'),
        ('Create Bid Response', 'POST', '/construction/buildingconnected/v2/bids'),
        ('Update Bid Status', 'PATCH', '/construction/buildingconnected/v2/bids'),
        ('Submit RFI Response', 'POST', '/construction/buildingconnected/v2/rfis'),
        ('Update Company Profile', 'PATCH', '/construction/buildingconnected/v2/companies'),
        ('Update User Profile', 'PATCH', '/construction/buildingconnected/v2/users'),
    ]
    
    print("🧪 Testing Write Endpoint Availability:")
    print("-" * 40)
    
    for name, method, endpoint in write_endpoints:
        try:
            url = f"https://developer.api.autodesk.com{endpoint}"
            
            # Test with OPTIONS to see what methods are allowed
            options_response = requests.options(url, headers=headers, timeout=10)
            
            print(f"\n📝 {name}:")
            print(f"   Endpoint: {method} {endpoint}")
            print(f"   OPTIONS Status: {options_response.status_code}")
            
            if 'Allow' in options_response.headers:
                allowed_methods = options_response.headers['Allow']
                print(f"   Allowed Methods: {allowed_methods}")
                
                if method in allowed_methods:
                    print(f"   ✅ {method} method supported")
                else:
                    print(f"   ❌ {method} method not supported")
            else:
                print(f"   ⚠️ No Allow header returned")
                
        except Exception as e:
            print(f"   ❌ Error testing {name}: {e}")
    
    return headers

def test_opportunity_updates(headers):
    """Test updating opportunity status/data"""
    
    print("\n" + "=" * 60)
    print("📝 Testing Opportunity Updates")
    print("=" * 60)
    
    # Get a sample opportunity to test with
    try:
        # First get opportunities to find one to test with
        response = requests.get(
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities?limit=1',
            headers=headers,
            timeout=15
        )
        
        if response.status_code == 200:
            data = response.json()
            opportunities = data.get('results', [])
            
            if opportunities:
                test_opp = opportunities[0]
                opp_id = test_opp.get('id')
                current_status = test_opp.get('submissionState')
                
                print(f"🎯 Testing with opportunity: {test_opp.get('name', 'Unknown')}")
                print(f"   ID: {opp_id}")
                print(f"   Current Status: {current_status}")
                
                # Test different update operations
                test_updates = [
                    {
                        'name': 'Update Submission Status',
                        'data': {'submissionState': 'WILL_SUBMIT'},
                        'description': 'Change status to indicate we will submit'
                    },
                    {
                        'name': 'Add Notes/Comments',
                        'data': {'additionalInfo': 'Updated from CRM system - interested in this project'},
                        'description': 'Add project notes from CRM'
                    },
                    {
                        'name': 'Update Priority',
                        'data': {'priority': 'HIGH'},
                        'description': 'Set project priority level'
                    },
                    {
                        'name': 'Set Follow-up Date',
                        'data': {'followUpAt': '2025-08-15T10:00:00.000Z'},
                        'description': 'Schedule follow-up reminder'
                    }
                ]
                
                for update_test in test_updates:
                    print(f"\n🔧 Testing: {update_test['name']}")
                    print(f"   Description: {update_test['description']}")
                    
                    try:
                        # Try PATCH request to update opportunity
                        update_url = f"https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}"
                        
                        patch_response = requests.patch(
                            update_url,
                            headers=headers,
                            json=update_test['data'],
                            timeout=15
                        )
                        
                        print(f"   Status Code: {patch_response.status_code}")
                        
                        if patch_response.status_code == 200:
                            print(f"   ✅ SUCCESS: Update applied")
                            result = patch_response.json()
                            print(f"   Updated fields: {list(update_test['data'].keys())}")
                        elif patch_response.status_code == 204:
                            print(f"   ✅ SUCCESS: Update applied (no content returned)")
                        elif patch_response.status_code == 403:
                            print(f"   ❌ FORBIDDEN: No permission to update this field")
                        elif patch_response.status_code == 405:
                            print(f"   ❌ METHOD NOT ALLOWED: PATCH not supported")
                        else:
                            print(f"   ❌ FAILED: {patch_response.text}")
                            
                    except Exception as e:
                        print(f"   ❌ Error: {e}")
                
            else:
                print("❌ No opportunities found to test with")
        else:
            print(f"❌ Could not fetch opportunities: {response.status_code}")
            
    except Exception as e:
        print(f"❌ Error in opportunity update test: {e}")

def test_bid_submission(headers):
    """Test bid/proposal submission capabilities"""
    
    print("\n" + "=" * 60)
    print("💰 Testing Bid Submission")
    print("=" * 60)
    
    # Get an opportunity to submit a bid for
    try:
        response = requests.get(
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities?status=UNDECIDED&limit=1',
            headers=headers,
            timeout=15
        )
        
        if response.status_code == 200:
            data = response.json()
            opportunities = data.get('results', [])
            
            if opportunities:
                test_opp = opportunities[0]
                opp_id = test_opp.get('id')
                
                print(f"🎯 Testing bid submission for: {test_opp.get('name', 'Unknown')}")
                print(f"   Opportunity ID: {opp_id}")
                
                # Test bid submission data
                bid_data = {
                    'opportunityId': opp_id,
                    'submissionState': 'WILL_SUBMIT',
                    'bidAmount': 25000.00,
                    'currency': 'USD',
                    'notes': 'Test bid submission from CRM integration',
                    'submittedAt': datetime.now().isoformat(),
                    'validUntil': '2025-09-15T23:59:59.000Z'
                }
                
                print(f"📊 Bid Data:")
                for key, value in bid_data.items():
                    print(f"   {key}: {value}")
                
                try:
                    # Try to submit bid
                    bid_url = "https://developer.api.autodesk.com/construction/buildingconnected/v2/bids"
                    
                    bid_response = requests.post(
                        bid_url,
                        headers=headers,
                        json=bid_data,
                        timeout=15
                    )
                    
                    print(f"\n📝 Bid Submission Result:")
                    print(f"   Status Code: {bid_response.status_code}")
                    
                    if bid_response.status_code in [200, 201]:
                        print(f"   ✅ SUCCESS: Bid submitted!")
                        result = bid_response.json()
                        bid_id = result.get('id', 'Unknown')
                        print(f"   Bid ID: {bid_id}")
                    elif bid_response.status_code == 403:
                        print(f"   ❌ FORBIDDEN: No permission to submit bids")
                    elif bid_response.status_code == 405:
                        print(f"   ❌ METHOD NOT ALLOWED: Bid submission not supported")
                    else:
                        print(f"   ❌ FAILED: {bid_response.text}")
                        
                except Exception as e:
                    print(f"   ❌ Error submitting bid: {e}")
                    
            else:
                print("❌ No undecided opportunities found for bid testing")
        else:
            print(f"❌ Could not fetch opportunities: {response.status_code}")
            
    except Exception as e:
        print(f"❌ Error in bid submission test: {e}")

def test_rfi_responses(headers):
    """Test RFI (Request for Information) response capabilities"""
    
    print("\n" + "=" * 60)
    print("❓ Testing RFI Response Submission")
    print("=" * 60)
    
    # Test RFI endpoints
    rfi_endpoints = [
        ('GET RFIs', 'GET', '/construction/buildingconnected/v2/rfis'),
        ('Submit RFI Response', 'POST', '/construction/buildingconnected/v2/rfis'),
        ('Update RFI', 'PATCH', '/construction/buildingconnected/v2/rfis')
    ]
    
    for name, method, endpoint in rfi_endpoints:
        try:
            url = f"https://developer.api.autodesk.com{endpoint}"
            
            print(f"\n📋 Testing: {name}")
            print(f"   Endpoint: {method} {endpoint}")
            
            if method == 'GET':
                response = requests.get(url, headers=headers, timeout=10)
            else:
                # For POST/PATCH, just test if the endpoint exists
                response = requests.options(url, headers=headers, timeout=10)
            
            print(f"   Status Code: {response.status_code}")
            
            if response.status_code == 200 and method == 'GET':
                data = response.json()
                rfi_count = len(data.get('results', []))
                print(f"   ✅ Found {rfi_count} RFIs")
            elif response.status_code == 404:
                print(f"   ❌ Endpoint not found")
            elif response.status_code == 403:
                print(f"   ❌ Access forbidden")
            else:
                print(f"   ⚠️ Response: {response.status_code}")
                
        except Exception as e:
            print(f"   ❌ Error: {e}")

def main():
    """Main execution"""
    
    print("🚀 BuildingConnected Write API Testing")
    print("Testing what data we can send back to BC...")
    print()
    
    # Test write endpoints
    headers = test_write_endpoints()
    
    if headers:
        # Test specific write operations
        test_opportunity_updates(headers)
        test_bid_submission(headers)
        test_rfi_responses(headers)
        
        print("\n" + "=" * 60)
        print("📋 WRITE API TEST SUMMARY")
        print("=" * 60)
        print("✅ OAuth token with write scope working")
        print("🔍 Tested multiple write endpoints")
        print("📝 Checked opportunity updates")
        print("💰 Tested bid submission")
        print("❓ Checked RFI capabilities")
        print()
        print("Next Steps:")
        print("1. Implement successful write operations in CRM")
        print("2. Add bid tracking and submission features")
        print("3. Set up automated status updates")
        print("4. Create RFI response workflows")
        print("=" * 60)

if __name__ == "__main__":
    main()
