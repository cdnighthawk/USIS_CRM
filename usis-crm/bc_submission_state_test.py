#!/usr/bin/env python3
"""
Test BuildingConnected Submission State Updates
Focus on updating submissionState field which is critical for bid tracking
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

def test_submission_state_updates():
    """Test updating submission states on opportunities"""
    
    # Load token
    token_data = load_token()
    if not token_data:
        return None
    
    headers = {
        'Authorization': f"Bearer {token_data['access_token']}",
        'Content-Type': 'application/json'
    }
    
    print("🎯 BuildingConnected Submission State Testing")
    print("=" * 60)
    
    # First, get opportunities with different submission states
    try:
        response = requests.get(
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities?limit=10',
            headers=headers,
            timeout=15
        )
        
        if response.status_code == 200:
            data = response.json()
            opportunities = data.get('results', [])
            
            print(f"📊 Found {len(opportunities)} opportunities to test with")
            
            # Group by current submission state
            state_groups = {}
            for opp in opportunities:
                state = opp.get('submissionState', 'UNKNOWN')
                if state not in state_groups:
                    state_groups[state] = []
                state_groups[state].append(opp)
            
            print(f"\n📋 Current Submission States:")
            for state, opps in state_groups.items():
                print(f"   {state}: {len(opps)} opportunities")
            
            # Test updating submission states
            submission_states = [
                'UNDECIDED',    # Not yet decided
                'WILL_SUBMIT',  # Planning to submit
                'WILL_NOT_SUBMIT',  # Not submitting
                'SUBMITTED',    # Already submitted
                'DECLINED'      # Declined the opportunity
            ]
            
            print(f"\n🔄 Testing Submission State Updates:")
            print("-" * 40)
            
            # Pick an UNDECIDED opportunity to test with
            test_opp = None
            for state, opps in state_groups.items():
                if state == 'UNDECIDED' and opps:
                    test_opp = opps[0]
                    break
            
            if not test_opp:
                # If no UNDECIDED, pick any opportunity
                test_opp = opportunities[0] if opportunities else None
            
            if test_opp:
                opp_id = test_opp.get('id')
                current_state = test_opp.get('submissionState')
                opp_name = test_opp.get('name', 'Unknown Project')[:50]
                
                print(f"🎯 Testing with: {opp_name}")
                print(f"   ID: {opp_id}")
                print(f"   Current State: {current_state}")
                
                # Test different submission state updates
                for new_state in submission_states:
                    if new_state == current_state:
                        continue  # Skip if it's already in this state
                    
                    print(f"\n🔧 Testing: {current_state} → {new_state}")
                    
                    try:
                        # Try different update approaches
                        update_methods = [
                            {
                                'name': 'PATCH with submissionState',
                                'method': 'PATCH',
                                'data': {'submissionState': new_state}
                            },
                            {
                                'name': 'PUT with submissionState',
                                'method': 'PUT', 
                                'data': {'submissionState': new_state}
                            },
                            {
                                'name': 'POST action endpoint',
                                'method': 'POST',
                                'endpoint_suffix': '/actions/update-submission',
                                'data': {'submissionState': new_state}
                            }
                        ]
                        
                        for method_test in update_methods:
                            print(f"   📝 Trying: {method_test['name']}")
                            
                            # Build URL
                            base_url = f"https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}"
                            if 'endpoint_suffix' in method_test:
                                url = base_url + method_test['endpoint_suffix']
                            else:
                                url = base_url
                            
                            try:
                                if method_test['method'] == 'PATCH':
                                    response = requests.patch(url, headers=headers, json=method_test['data'], timeout=10)
                                elif method_test['method'] == 'PUT':
                                    response = requests.put(url, headers=headers, json=method_test['data'], timeout=10)
                                elif method_test['method'] == 'POST':
                                    response = requests.post(url, headers=headers, json=method_test['data'], timeout=10)
                                
                                print(f"      Status: {response.status_code}")
                                
                                if response.status_code in [200, 201, 204]:
                                    print(f"      ✅ SUCCESS!")
                                    if response.content:
                                        try:
                                            result = response.json()
                                            new_submission_state = result.get('submissionState', 'Unknown')
                                            print(f"      New State: {new_submission_state}")
                                        except:
                                            print(f"      Updated successfully (no JSON response)")
                                    break  # Success, no need to try other methods
                                elif response.status_code == 403:
                                    print(f"      ❌ Forbidden - No permission")
                                elif response.status_code == 404:
                                    print(f"      ❌ Not Found - Endpoint doesn't exist")
                                elif response.status_code == 405:
                                    print(f"      ❌ Method Not Allowed")
                                else:
                                    print(f"      ❌ Failed: {response.text[:100]}")
                                    
                            except Exception as e:
                                print(f"      ❌ Error: {e}")
                        
                        # Only test one state change to avoid too many API calls
                        break
                        
                    except Exception as e:
                        print(f"   ❌ Error testing {new_state}: {e}")
                        
            else:
                print("❌ No opportunities found to test with")
                
        else:
            print(f"❌ Could not fetch opportunities: {response.status_code} - {response.text}")
            
    except Exception as e:
        print(f"❌ Error in submission state test: {e}")

def test_bid_submission_with_states():
    """Test if we can submit bids with specific submission states"""
    
    print("\n" + "=" * 60)
    print("💰 Testing Bid Submission with States")
    print("=" * 60)
    
    # Load token
    token_data = load_token()
    if not token_data:
        return None
    
    headers = {
        'Authorization': f"Bearer {token_data['access_token']}",
        'Content-Type': 'application/json'
    }
    
    try:
        # Get an UNDECIDED opportunity
        response = requests.get(
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities?limit=5',
            headers=headers,
            timeout=15
        )
        
        if response.status_code == 200:
            data = response.json()
            opportunities = data.get('results', [])
            
            # Find an UNDECIDED opportunity
            undecided_opp = None
            for opp in opportunities:
                if opp.get('submissionState') == 'UNDECIDED':
                    undecided_opp = opp
                    break
            
            if undecided_opp:
                opp_id = undecided_opp.get('id')
                opp_name = undecided_opp.get('name', 'Unknown')[:50]
                
                print(f"🎯 Testing bid submission for: {opp_name}")
                print(f"   Opportunity ID: {opp_id}")
                
                # Test different bid submission approaches
                bid_tests = [
                    {
                        'name': 'Submit via Bids endpoint',
                        'url': 'https://developer.api.autodesk.com/construction/buildingconnected/v2/bids',
                        'data': {
                            'opportunityId': opp_id,
                            'submissionState': 'WILL_SUBMIT',
                            'amount': 15000.00,
                            'currency': 'USD',
                            'notes': 'Test bid from CRM system'
                        }
                    },
                    {
                        'name': 'Update opportunity to WILL_SUBMIT',
                        'url': f'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}',
                        'data': {
                            'submissionState': 'WILL_SUBMIT'
                        }
                    },
                    {
                        'name': 'Submit via opportunity action',
                        'url': f'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}/submit',
                        'data': {
                            'submissionState': 'WILL_SUBMIT',
                            'bidAmount': 15000.00
                        }
                    }
                ]
                
                for test in bid_tests:
                    print(f"\n📝 Testing: {test['name']}")
                    print(f"   URL: {test['url']}")
                    print(f"   Data: {test['data']}")
                    
                    try:
                        response = requests.post(test['url'], headers=headers, json=test['data'], timeout=10)
                        
                        print(f"   Status: {response.status_code}")
                        
                        if response.status_code in [200, 201, 204]:
                            print(f"   ✅ SUCCESS!")
                            if response.content:
                                try:
                                    result = response.json()
                                    print(f"   Result: {json.dumps(result, indent=2)[:200]}...")
                                except:
                                    print(f"   Success - no JSON response")
                        elif response.status_code == 403:
                            print(f"   ❌ Forbidden")
                        elif response.status_code == 404:
                            print(f"   ❌ Endpoint not found")
                        elif response.status_code == 405:
                            print(f"   ❌ Method not allowed")
                        else:
                            print(f"   ❌ Failed: {response.text[:100]}")
                            
                    except Exception as e:
                        print(f"   ❌ Error: {e}")
                        
            else:
                print("❌ No UNDECIDED opportunities found for testing")
        else:
            print(f"❌ Could not fetch opportunities: {response.status_code}")
            
    except Exception as e:
        print(f"❌ Error in bid submission test: {e}")

def check_api_permissions():
    """Check what permissions we actually have"""
    
    print("\n" + "=" * 60)
    print("🔐 Checking API Permissions")
    print("=" * 60)
    
    # Load token
    token_data = load_token()
    if not token_data:
        return None
    
    headers = {
        'Authorization': f"Bearer {token_data['access_token']}",
        'Content-Type': 'application/json'
    }
    
    print(f"🎫 Token Info:")
    print(f"   Token Type: {token_data.get('token_type', 'Unknown')}")
    print(f"   Expires In: {token_data.get('expires_in', 'Unknown')} seconds")
    print(f"   Scope: {token_data.get('scope', 'Unknown')}")
    
    # Test user/profile endpoint to see our permissions
    try:
        profile_response = requests.get(
            'https://developer.api.autodesk.com/userprofile/v1/users/@me',
            headers=headers,
            timeout=10
        )
        
        print(f"\n👤 User Profile Access:")
        print(f"   Status: {profile_response.status_code}")
        
        if profile_response.status_code == 200:
            profile = profile_response.json()
            print(f"   ✅ Profile accessible")
            print(f"   User: {profile.get('firstName', '')} {profile.get('lastName', '')}")
            print(f"   Email: {profile.get('emailId', 'Unknown')}")
        else:
            print(f"   ❌ Profile not accessible")
            
    except Exception as e:
        print(f"   ❌ Error accessing profile: {e}")

def main():
    """Main execution"""
    
    print("🎯 BuildingConnected Submission State Focus Test")
    print("Testing submission state updates specifically...")
    print()
    
    # Check permissions first
    check_api_permissions()
    
    # Test submission state updates
    test_submission_state_updates()
    
    # Test bid submission approaches
    test_bid_submission_with_states()
    
    print("\n" + "=" * 60)
    print("📋 SUBMISSION STATE TEST SUMMARY")
    print("=" * 60)
    print("🎯 Focused on submissionState field updates")
    print("📝 Tested multiple update methods (PATCH, PUT, POST)")
    print("💰 Tested bid submission with state changes")
    print("🔐 Checked API permissions")
    print()
    print("Key Findings:")
    print("- Submission states are critical for bid tracking")
    print("- Need to identify which update method works")
    print("- May need different endpoints for state changes")
    print("=" * 60)

if __name__ == "__main__":
    main()
