#!/usr/bin/env python3
"""
Test BuildingConnected Opportunities PATCH API
Based on: https://aps.autodesk.com/en/docs/buildingconnected/v2/reference/http/buildingconnected-opportunities-opportunityId-PATCH/

This test explores the ability to update opportunity data via the PATCH endpoint,
including submission states, custom fields, and other updatable attributes.
"""

import json
import requests
from datetime import datetime
from pathlib import Path

def load_token():
    """Load the OAuth token from file"""
    try:
        with open('bc_token.json', 'r') as f:
            return json.load(f)
    except FileNotFoundError:
        print("❌ bc_token.json not found. Please run authentication first.")
        return None
    except json.JSONDecodeError:
        print("❌ Invalid bc_token.json format")
        return None

def load_opportunities_data():
    """Load recent opportunities data for testing"""
    # Try to find the most recent opportunities JSON file
    json_files = list(Path('.').glob('bc_opportunities_*.json'))
    
    if not json_files:
        print("❌ No opportunities JSON files found")
        return None
    
    # Sort by modification time, get newest
    latest_file = max(json_files, key=lambda p: p.stat().st_mtime)
    
    try:
        with open(latest_file, 'r') as f:
            data = json.load(f)
        
        if isinstance(data, dict) and 'data' in data:
            opportunities = data['data']
        elif isinstance(data, list):
            opportunities = data
        else:
            print(f"❌ Unexpected data format in {latest_file}")
            return None
            
        print(f"📄 Loaded {len(opportunities)} opportunities from {latest_file}")
        return opportunities
        
    except Exception as e:
        print(f"❌ Error loading {latest_file}: {e}")
        return None

def test_opportunities_patch_endpoint():
    """Test the BuildingConnected Opportunities PATCH endpoint"""
    
    print("🎯 Testing BuildingConnected Opportunities PATCH Endpoint")
    print("Based on: https://aps.autodesk.com/en/docs/buildingconnected/v2/reference/http/buildingconnected-opportunities-opportunityId-PATCH/")
    print("=" * 80)
    
    # Load authentication token
    token_data = load_token()
    if not token_data:
        return False
    
    headers = {
        'Authorization': f"{token_data.get('token_type', 'Bearer')} {token_data.get('access_token')}",
        'Content-Type': 'application/json'
    }
    
    # Load opportunities data
    opportunities = load_opportunities_data()
    if not opportunities:
        return False
    
    print(f"🔍 Found {len(opportunities)} opportunities to test with")
    
    # Find opportunities with different submission states for testing
    test_opportunities = []
    submission_states = {}
    
    for opp in opportunities:
        submission_state = opp.get('submissionState', 'UNKNOWN')
        if submission_state not in submission_states:
            submission_states[submission_state] = opp
            test_opportunities.append(opp)
        
        if len(test_opportunities) >= 3:  # Test maximum 3 opportunities
            break
    
    print(f"📊 Selected {len(test_opportunities)} opportunities with different states:")
    for i, opp in enumerate(test_opportunities):
        print(f"   {i+1}. {opp.get('name', 'Unknown')} - State: {opp.get('submissionState', 'UNKNOWN')}")
    
    print("\n" + "=" * 60)
    
    success_count = 0
    
    # Test each selected opportunity
    for i, opportunity in enumerate(test_opportunities):
        opp_id = opportunity.get('id')
        opp_name = opportunity.get('name', 'Unknown Project')
        current_state = opportunity.get('submissionState', 'UNKNOWN')
        
        print(f"\n📋 Test {i+1}: Opportunity PATCH Test")
        print(f"   ID: {opp_id}")
        print(f"   Name: {opp_name}")
        print(f"   Current Submission State: {current_state}")
        print("-" * 50)
        
        # Build the opportunities PATCH URL
        patch_url = f'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{opp_id}'
        
        # Test 1: GET the opportunity first to see current data structure
        print(f"🔍 GET {patch_url}")
        try:
            get_response = requests.get(patch_url, headers=headers, timeout=10)
            print(f"   📊 GET Status: {get_response.status_code}")
            
            if get_response.status_code == 200:
                current_data = get_response.json()
                print("   ✅ Successfully retrieved opportunity data")
                
                # Show some key fields
                if 'data' in current_data:
                    opp_data = current_data['data']
                    attrs = opp_data.get('attributes', {})
                    print(f"   📄 Current submission state: {attrs.get('submissionState', 'N/A')}")
                    print(f"   📄 Request type: {attrs.get('requestType', 'N/A')}")
                    print(f"   📄 Is archived: {attrs.get('isArchived', 'N/A')}")
            else:
                print(f"   ❌ GET failed: {get_response.status_code}")
                print(f"   Response: {get_response.text}")
                continue
                
        except Exception as e:
            print(f"   ❌ GET Error: {e}")
            continue
        
        # Test 2: PATCH with JSON:API format (most likely format for Autodesk APIs)
        print(f"\n🔧 PATCH Test 1: JSON:API Format")
        
        # Determine a new submission state to test
        new_state = "WILL_SUBMIT" if current_state != "WILL_SUBMIT" else "UNDECIDED"
        
        jsonapi_patch_data = {
            "data": {
                "type": "opportunities",
                "id": opp_id,
                "attributes": {
                    "submissionState": new_state
                }
            }
        }
        
        print(f"   📝 Data: {json.dumps(jsonapi_patch_data, indent=2)}")
        
        try:
            patch_response = requests.patch(
                patch_url,
                headers=headers,
                json=jsonapi_patch_data,
                timeout=15
            )
            
            print(f"   📊 PATCH Status: {patch_response.status_code}")
            print(f"   📝 Response: {patch_response.text}")
            
            if patch_response.status_code in [200, 201, 204]:
                print("   ✅ JSON:API PATCH SUCCESS!")
                success_count += 1
            elif patch_response.status_code == 403:
                error_text = patch_response.text
                if "BC_PRO_SUBSCRIPTION_REQUIRED" in error_text:
                    print("   🔒 Forbidden - BuildingConnected Pro subscription required")
                elif "permission" in error_text.lower():
                    print("   🔒 Forbidden - Insufficient permissions")
                else:
                    print("   🔒 Forbidden - Access denied")
            elif patch_response.status_code == 400:
                print("   ❌ Bad Request - Invalid data format or values")
            elif patch_response.status_code == 404:
                print("   ❌ Not Found - Opportunity doesn't exist or not accessible")
            elif patch_response.status_code == 405:
                print("   ❌ Method Not Allowed - PATCH not supported")
            elif patch_response.status_code == 422:
                print("   ❌ Unprocessable Entity - Validation failed")
            else:
                print(f"   ❓ Unexpected status: {patch_response.status_code}")
                
        except Exception as e:
            print(f"   ❌ PATCH Error: {e}")
        
        # Test 3: PATCH with simple attributes format
        print(f"\n🔧 PATCH Test 2: Simple Attributes Format")
        
        simple_patch_data = {
            "submissionState": new_state
        }
        
        print(f"   📝 Data: {json.dumps(simple_patch_data, indent=2)}")
        
        try:
            patch_response = requests.patch(
                patch_url,
                headers=headers,
                json=simple_patch_data,
                timeout=15
            )
            
            print(f"   📊 Status: {patch_response.status_code}")
            print(f"   📝 Response: {patch_response.text}")
            
            if patch_response.status_code in [200, 201, 204]:
                print("   ✅ Simple format PATCH SUCCESS!")
                success_count += 1
            else:
                print("   ❌ Simple format PATCH failed")
                
        except Exception as e:
            print(f"   ❌ Error: {e}")
        
        # Test 4: PATCH with multiple fields (if first tests were promising)
        if success_count > 0:
            print(f"\n🔧 PATCH Test 3: Multiple Fields Update")
            
            multi_field_data = {
                "data": {
                    "type": "opportunities",
                    "id": opp_id,
                    "attributes": {
                        "submissionState": new_state,
                        # Note: These fields might not be editable, testing to see what's allowed
                        "customTags": ["CRM-Updated", "Test-Tag"]
                    }
                }
            }
            
            print(f"   📝 Data: {json.dumps(multi_field_data, indent=2)}")
            
            try:
                patch_response = requests.patch(
                    patch_url,
                    headers=headers,
                    json=multi_field_data,
                    timeout=15
                )
                
                print(f"   📊 Status: {patch_response.status_code}")
                print(f"   📝 Response: {patch_response.text}")
                
                if patch_response.status_code in [200, 201, 204]:
                    print("   ✅ Multi-field PATCH SUCCESS!")
                    success_count += 1
                else:
                    print("   ❌ Multi-field PATCH failed")
                    
            except Exception as e:
                print(f"   ❌ Error: {e}")
        
        print("\n" + "=" * 50)
    
    # Test 5: Bulk opportunities update (if individual updates worked)
    if success_count > 0 and len(test_opportunities) > 1:
        print(f"\n📋 Test: Bulk Opportunities Update")
        print("-" * 40)
        
        bulk_url = 'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities'
        
        bulk_data = {
            "data": []
        }
        
        for opp in test_opportunities[:2]:  # Try updating first 2
            bulk_data["data"].append({
                "type": "opportunities",
                "id": opp.get('id'),
                "attributes": {
                    "submissionState": "WILL_SUBMIT"
                }
            })
        
        print(f"🔗 PATCH {bulk_url}")
        print(f"📝 Data: {json.dumps(bulk_data, indent=2)}")
        
        try:
            bulk_response = requests.patch(bulk_url, headers=headers, json=bulk_data, timeout=20)
            print(f"📊 Status: {bulk_response.status_code}")
            print(f"📝 Response: {bulk_response.text}")
            
            if bulk_response.status_code in [200, 201, 204]:
                print("✅ Bulk update SUCCESS!")
                success_count += 1
            else:
                print("❌ Bulk update failed")
                
        except Exception as e:
            print(f"❌ Error: {e}")
    
    # Final summary
    print("\n" + "=" * 80)
    print("🎯 OPPORTUNITIES PATCH TEST SUMMARY")
    print("=" * 80)
    
    if success_count > 0:
        print(f"✅ SUCCESS: {success_count} PATCH operations succeeded!")
        print("🚀 BuildingConnected Opportunities API supports PATCH operations")
        print("💡 You can now integrate opportunity updates into your CRM workflow")
        
        print("\n📋 Recommended integration approach:")
        print("   1. Use JSON:API format for PATCH requests")
        print("   2. Focus on submissionState updates for bid management")
        print("   3. Implement error handling for subscription/permission limits")
        print("   4. Consider batch updates for efficiency")
        
    else:
        print("❌ All PATCH operations failed")
        
        if any("BC_PRO_SUBSCRIPTION_REQUIRED" in str(test) for test in []):
            print("🔒 Result: BuildingConnected Pro subscription required")
        else:
            print("💡 Possible reasons:")
            print("   1. API endpoint requires different authentication")
            print("   2. PATCH operations not supported for opportunities")
            print("   3. Specific field permissions restrictions")
            print("   4. Different data format required")
        
        print("\n🚀 Alternative recommendations:")
        print("   1. Continue with read-only integration")
        print("   2. Track submission states in CRM database")
        print("   3. Use BC web interface for status updates")
        print("   4. Explore other BC API endpoints for updates")
    
    print("=" * 80)
    
    return success_count > 0

def main():
    """Main execution function"""
    try:
        print("🚀 BuildingConnected Opportunities PATCH API Test")
        print(f"⏰ Started at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        print()
        
        success = test_opportunities_patch_endpoint()
        
        print(f"\n⏰ Completed at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        
        if success:
            print("🎉 Test completed successfully - PATCH operations work!")
            return 0
        else:
            print("⚠️ Test completed - PATCH operations not functional")
            return 1
            
    except KeyboardInterrupt:
        print("\n🛑 Test interrupted by user")
        return 1
    except Exception as e:
        print(f"\n❌ Test failed with error: {e}")
        return 1

if __name__ == "__main__":
    exit(main())
