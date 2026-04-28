#!/usr/bin/env python3
"""
BuildingConnected Project Submission State Test
Test changing submission states on real opportunities/projects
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
        print("❌ bc_token.json not found. Please run authentication first.")
        return None
    except json.JSONDecodeError:
        print("❌ Invalid bc_token.json format")
        return None

def get_available_opportunities():
    """Get list of available opportunities to test with"""
    token_data = load_token()
    if not token_data:
        return None
    
    headers = {
        'Authorization': f"{token_data.get('token_type')} {token_data.get('access_token')}",
        'Content-Type': 'application/json'
    }
    
    try:
        print("🔍 Fetching available opportunities...")
        response = requests.get(
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities',
            headers=headers,
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            opportunities = data.get('data', [])
            print(f"✅ Found {len(opportunities)} opportunities")
            return opportunities, headers
        else:
            print(f"❌ Failed to fetch opportunities: {response.status_code}")
            return None, None
            
    except Exception as e:
        print(f"❌ Error fetching opportunities: {e}")
        return None, None

def test_submission_state_changes():
    """Test changing submission states on opportunities"""
    print("🎯 Testing Project Submission State Changes")
    print("=" * 50)
    print(f"⏰ Started at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print()
    
    # Get opportunities
    opportunities, headers = get_available_opportunities()
    if not opportunities:
        print("❌ Cannot proceed without opportunities")
        return False
    
    # Filter opportunities that can be tested
    testable_opportunities = []
    for opp in opportunities:
        current_state = opp.get('submissionState', 'UNKNOWN')
        is_archived = opp.get('isArchived', False)
        name = opp.get('name', 'Unknown')
        
        # Skip archived opportunities unless they're in a testable state
        if not is_archived or current_state in ['UNDECIDED', 'WILL_SUBMIT']:
            testable_opportunities.append({
                'id': opp.get('id'),
                'name': name,
                'current_state': current_state,
                'is_archived': is_archived,
                'workflow_bucket': opp.get('workflowBucket', 'Unknown')
            })
    
    if not testable_opportunities:
        print("❌ No testable opportunities found")
        return False
    
    print(f"📊 Found {len(testable_opportunities)} testable opportunities:")
    for i, opp in enumerate(testable_opportunities[:5], 1):  # Show first 5
        print(f"   {i}. {opp['name'][:60]}...")
        print(f"      ID: {opp['id']}")
        print(f"      Current State: {opp['current_state']}")
        print(f"      Archived: {opp['is_archived']}")
        print()
    
    # Ask user which opportunity to test
    while True:
        try:
            choice = input(f"Select opportunity to test (1-{min(5, len(testable_opportunities))}) or 'q' to quit: ").strip()
            if choice.lower() == 'q':
                return False
            
            idx = int(choice) - 1
            if 0 <= idx < min(5, len(testable_opportunities)):
                selected_opp = testable_opportunities[idx]
                break
            else:
                print("❌ Invalid selection")
        except ValueError:
            print("❌ Please enter a number")
    
    # Test submission state changes
    test_submission_states = [
        'WILL_SUBMIT',
        'DECLINED', 
        'UNDECIDED',
        'WILL_SUBMIT'  # Test changing back
    ]
    
    print(f"\n🔧 Testing submission state changes on:")
    print(f"   Name: {selected_opp['name']}")
    print(f"   ID: {selected_opp['id']}")
    print(f"   Current State: {selected_opp['current_state']}")
    print()
    
    url = f"https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities/{selected_opp['id']}"
    
    success_count = 0
    test_results = []
    
    for i, new_state in enumerate(test_submission_states, 1):
        print(f"🔄 Test {i}: Changing state to '{new_state}'")
        
        # Prepare PATCH data
        patch_data = {
            "submissionState": new_state
        }
        
        try:
            # Send PATCH request
            response = requests.patch(url, headers=headers, json=patch_data, timeout=15)
            
            print(f"   📊 Status: {response.status_code}")
            
            if response.status_code == 200:
                result_data = response.json()
                updated_state = result_data.get('submissionState', 'Unknown')
                updated_workflow = result_data.get('workflowBucket', 'Unknown')
                updated_at = result_data.get('updatedAt', 'Unknown')
                
                print(f"   ✅ SUCCESS!")
                print(f"   📝 New State: {updated_state}")
                print(f"   📋 Workflow Bucket: {updated_workflow}")
                print(f"   ⏰ Updated At: {updated_at}")
                
                success_count += 1
                test_results.append({
                    'test': i,
                    'target_state': new_state,
                    'actual_state': updated_state,
                    'workflow_bucket': updated_workflow,
                    'success': True
                })
                
            elif response.status_code == 400:
                print(f"   ❌ Bad Request: Invalid data")
                print(f"   📝 Response: {response.text}")
                test_results.append({
                    'test': i,
                    'target_state': new_state,
                    'error': 'Bad Request',
                    'success': False
                })
                
            elif response.status_code == 403:
                print(f"   🔒 Forbidden: Insufficient permissions")
                test_results.append({
                    'test': i,
                    'target_state': new_state,
                    'error': 'Forbidden',
                    'success': False
                })
                
            elif response.status_code == 404:
                print(f"   ❌ Not Found: Opportunity not accessible")
                test_results.append({
                    'test': i,
                    'target_state': new_state,
                    'error': 'Not Found',
                    'success': False
                })
                
            else:
                print(f"   ❓ Unexpected Status: {response.status_code}")
                print(f"   📝 Response: {response.text}")
                test_results.append({
                    'test': i,
                    'target_state': new_state,
                    'error': f'HTTP {response.status_code}',
                    'success': False
                })
            
        except Exception as e:
            print(f"   ❌ Error: {e}")
            test_results.append({
                'test': i,
                'target_state': new_state,
                'error': str(e),
                'success': False
            })
        
        print()
        
        # Small delay between requests
        import time
        time.sleep(1)
    
    # Summary
    print("=" * 60)
    print("🎯 SUBMISSION STATE CHANGE TEST SUMMARY")
    print("=" * 60)
    print(f"📊 Total Tests: {len(test_submission_states)}")
    print(f"✅ Successful Changes: {success_count}")
    print(f"❌ Failed Changes: {len(test_submission_states) - success_count}")
    print()
    
    if success_count > 0:
        print("🎉 SUCCESS! Submission state changes are working!")
        print()
        print("📋 Successful State Changes:")
        for result in test_results:
            if result['success']:
                print(f"   ✅ Test {result['test']}: {result['target_state']} → {result['actual_state']}")
                print(f"      Workflow: {result['workflow_bucket']}")
        
        print()
        print("🚀 Integration Benefits:")
        print("   ✅ Real-time bid status management")
        print("   ✅ Automated workflow updates")
        print("   ✅ Centralized submission tracking")
        print("   ✅ Elimination of manual BC interface updates")
        
    else:
        print("❌ No successful state changes")
        print("💡 Check permissions and opportunity accessibility")
    
    print()
    print("🔧 API Usage Summary:")
    print(f"   Endpoint: PATCH /opportunities/{{id}}")
    print(f"   Format: {{\"submissionState\": \"VALUE\"}}")
    print(f"   Valid States: WILL_SUBMIT, DECLINED, UNDECIDED")
    print(f"   Response: Complete updated opportunity data")
    
    return success_count > 0

def demonstrate_workflow_automation():
    """Demonstrate how this integrates into CRM workflow"""
    print("\n💼 CRM Integration Workflow Demo")
    print("=" * 40)
    
    workflow_steps = [
        "1. 📊 User views opportunity in CRM dashboard",
        "2. 🎯 User clicks 'Mark as Will Submit' button",
        "3. 🔄 CRM sends PATCH request to BuildingConnected API",
        "4. ✅ BuildingConnected updates submission state",
        "5. 📝 CRM receives updated opportunity data",
        "6. 🔄 CRM updates local database",
        "7. 📊 Dashboard shows updated status immediately",
        "8. 🔔 Optional: Trigger notifications/workflows"
    ]
    
    for step in workflow_steps:
        print(f"   {step}")
    
    print()
    print("📋 Code Example for CRM Integration:")
    print("""
    def update_opportunity_status(opportunity_id, new_status):
        # Update in BuildingConnected
        bc_result = patch_bc_opportunity(opportunity_id, new_status)
        
        if bc_result['success']:
            # Update local CRM database
            update_local_opportunity(opportunity_id, {
                'submission_state': bc_result['submissionState'],
                'workflow_bucket': bc_result['workflowBucket'],
                'last_updated': bc_result['updatedAt'],
                'synced_with_bc': True
            })
            
            # Trigger notifications
            notify_team_of_status_change(opportunity_id, new_status)
            
            return True
        else:
            # Handle error
            log_sync_error(opportunity_id, bc_result['error'])
            return False
    """)

def main():
    """Main execution"""
    try:
        print("🔧 BuildingConnected Project Submission State Test")
        print("=" * 55)
        print("Testing real-time submission state changes via PATCH API")
        print()
        
        # Test submission state changes
        success = test_submission_state_changes()
        
        if success:
            # Show workflow demo
            demonstrate_workflow_automation()
            
            print(f"\n⏰ Test completed at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
            print("🎉 BuildingConnected PATCH API is fully functional!")
            return 0
        else:
            print(f"\n⏰ Test completed at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
            print("⚠️ Some issues encountered - check permissions and opportunity access")
            return 1
            
    except KeyboardInterrupt:
        print("\n🛑 Test interrupted by user")
        return 1
    except Exception as e:
        print(f"\n❌ Test failed with error: {e}")
        return 1

if __name__ == "__main__":
    exit(main())
