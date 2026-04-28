#!/usr/bin/env python3
"""
Investigate BuildingConnected Submission Workflow
Since direct API writes are forbidden, let's understand the submission process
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

def investigate_submission_workflow():
    """Investigate how submission states actually work in BC"""
    
    token_data = load_token()
    if not token_data:
        return None
    
    headers = {
        'Authorization': f"Bearer {token_data['access_token']}",
        'Content-Type': 'application/json'
    }
    
    print("🔍 Investigating BuildingConnected Submission Workflow")
    print("=" * 60)
    
    try:
        # Get opportunities with different submission states
        response = requests.get(
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities?limit=50',
            headers=headers,
            timeout=15
        )
        
        if response.status_code == 200:
            data = response.json()
            opportunities = data.get('results', [])
            
            print(f"📊 Analyzing {len(opportunities)} opportunities...")
            
            # Analyze submission states
            state_analysis = {}
            for opp in opportunities:
                state = opp.get('submissionState', 'UNKNOWN')
                
                if state not in state_analysis:
                    state_analysis[state] = {
                        'count': 0,
                        'examples': [],
                        'fields': set()
                    }
                
                state_analysis[state]['count'] += 1
                
                if len(state_analysis[state]['examples']) < 2:
                    state_analysis[state]['examples'].append({
                        'id': opp.get('id'),
                        'name': opp.get('name', 'Unknown')[:40],
                        'due_date': opp.get('dueAt'),
                        'created': opp.get('createdAt'),
                        'updated': opp.get('updatedAt')
                    })
                
                # Track what fields are available for each state
                for key in opp.keys():
                    state_analysis[state]['fields'].add(key)
            
            print(f"\n📋 Submission State Analysis:")
            print("-" * 40)
            
            for state, info in state_analysis.items():
                print(f"\n🏷️ {state}: {info['count']} opportunities")
                
                for example in info['examples']:
                    print(f"   📄 {example['name']}")
                    print(f"      ID: {example['id']}")
                    print(f"      Due: {example['due_date']}")
                    print(f"      Created: {example['created']}")
                    print(f"      Updated: {example['updated']}")
                
                # Show if this state has any unique fields
                common_fields = state_analysis[list(state_analysis.keys())[0]]['fields']
                for other_state in state_analysis:
                    if other_state != state:
                        common_fields = common_fields.intersection(state_analysis[other_state]['fields'])
                
                unique_fields = info['fields'] - common_fields
                if unique_fields:
                    print(f"      🔧 Unique fields: {', '.join(sorted(unique_fields))}")
            
            # Look for opportunities that have changed state recently
            print(f"\n🕒 Recent State Changes:")
            print("-" * 40)
            
            recent_updates = []
            for opp in opportunities:
                created = opp.get('createdAt', '')
                updated = opp.get('updatedAt', '')
                
                if created != updated:  # Something was updated
                    recent_updates.append({
                        'name': opp.get('name', 'Unknown')[:40],
                        'state': opp.get('submissionState'),
                        'created': created,
                        'updated': updated,
                        'id': opp.get('id')
                    })
            
            # Sort by most recently updated
            recent_updates.sort(key=lambda x: x['updated'], reverse=True)
            
            for update in recent_updates[:5]:
                print(f"   📄 {update['name']}")
                print(f"      State: {update['state']}")
                print(f"      Created: {update['created']}")
                print(f"      Updated: {update['updated']}")
                print(f"      ID: {update['id']}")
                print()
                
        else:
            print(f"❌ Could not fetch opportunities: {response.status_code}")
            
    except Exception as e:
        print(f"❌ Error in workflow investigation: {e}")

def check_detailed_opportunity_data():
    """Get detailed data from a specific opportunity to understand the structure"""
    
    print("\n" + "=" * 60)
    print("🔬 Detailed Opportunity Analysis")
    print("=" * 60)
    
    token_data = load_token()
    if not token_data:
        return None
    
    headers = {
        'Authorization': f"Bearer {token_data['access_token']}",
        'Content-Type': 'application/json'
    }
    
    try:
        # Get a specific opportunity
        response = requests.get(
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities?limit=1',
            headers=headers,
            timeout=15
        )
        
        if response.status_code == 200:
            data = response.json()
            opportunities = data.get('results', [])
            
            if opportunities:
                opp = opportunities[0]
                opp_id = opp.get('id')
                
                print(f"🎯 Analyzing opportunity: {opp.get('name', 'Unknown')[:50]}")
                print(f"   ID: {opp_id}")
                
                # Print all available fields
                print(f"\n📋 Available Fields:")
                print("-" * 30)
                
                submission_related = []
                bid_related = []
                other_fields = []
                
                for key, value in opp.items():
                    field_info = f"{key}: {type(value).__name__}"
                    
                    if 'submit' in key.lower() or 'bid' in key.lower() or 'state' in key.lower():
                        submission_related.append(field_info)
                    elif 'bid' in key.lower() or 'amount' in key.lower() or 'price' in key.lower():
                        bid_related.append(field_info)
                    else:
                        other_fields.append(field_info)
                
                if submission_related:
                    print(f"\n🎯 Submission-Related Fields:")
                    for field in sorted(submission_related):
                        print(f"   {field}")
                
                if bid_related:
                    print(f"\n💰 Bid-Related Fields:")
                    for field in sorted(bid_related):
                        print(f"   {field}")
                
                print(f"\n📄 All Other Fields ({len(other_fields)}):")
                for field in sorted(other_fields)[:10]:  # Show first 10
                    print(f"   {field}")
                if len(other_fields) > 10:
                    print(f"   ... and {len(other_fields) - 10} more")
                
                # Check if there are any action endpoints
                print(f"\n🔗 Testing Related Endpoints:")
                print("-" * 30)
                
                related_endpoints = [
                    f'/construction/buildingconnected/v2/opportunities/{opp_id}/actions',
                    f'/construction/buildingconnected/v2/opportunities/{opp_id}/bids',
                    f'/construction/buildingconnected/v2/opportunities/{opp_id}/submissions',
                    f'/construction/buildingconnected/v2/opportunities/{opp_id}/responses',
                    f'/construction/buildingconnected/v2/opportunities/{opp_id}/status',
                ]
                
                for endpoint in related_endpoints:
                    try:
                        url = f"https://developer.api.autodesk.com{endpoint}"
                        test_response = requests.get(url, headers=headers, timeout=5)
                        
                        if test_response.status_code == 200:
                            print(f"   ✅ {endpoint} - Available")
                            try:
                                endpoint_data = test_response.json()
                                if isinstance(endpoint_data, list):
                                    print(f"      Found {len(endpoint_data)} items")
                                elif isinstance(endpoint_data, dict):
                                    print(f"      Keys: {list(endpoint_data.keys())[:5]}")
                            except:
                                print(f"      Response available")
                        elif test_response.status_code == 404:
                            print(f"   ❌ {endpoint} - Not found")
                        elif test_response.status_code == 403:
                            print(f"   🔒 {endpoint} - Forbidden")
                        else:
                            print(f"   ⚠️ {endpoint} - Status {test_response.status_code}")
                            
                    except Exception as e:
                        print(f"   ❌ {endpoint} - Error: {e}")
                        
        else:
            print(f"❌ Could not fetch opportunity: {response.status_code}")
            
    except Exception as e:
        print(f"❌ Error in detailed analysis: {e}")

def explore_submission_alternatives():
    """Explore alternative ways to track/update submission status"""
    
    print("\n" + "=" * 60)
    print("🚀 Exploring Submission Alternatives")
    print("=" * 60)
    
    print("💡 Alternative Approaches for Submission Tracking:")
    print("-" * 50)
    
    print("\n1. 📊 Read-Only Tracking in CRM:")
    print("   ✅ Monitor submission states via API")
    print("   ✅ Track changes over time")
    print("   ✅ Alert on status changes")
    print("   ✅ Dashboard showing bid pipeline")
    
    print("\n2. 🔄 Sync-Based Workflow:")
    print("   ✅ Update states in BuildingConnected web interface")
    print("   ✅ Sync changes back to CRM via API")
    print("   ✅ Maintain CRM as central tracking system")
    print("   ✅ Use BC as source of truth for opportunities")
    
    print("\n3. 🎯 CRM-Centric Approach:")
    print("   ✅ Track internal submission decisions in CRM")
    print("   ✅ Use BC API for opportunity discovery")
    print("   ✅ Manual sync for critical state changes")
    print("   ✅ Focus on workflow automation within CRM")
    
    print("\n4. 📧 Notification Integration:")
    print("   ✅ Monitor BC for new opportunities")
    print("   ✅ Alert team of approaching deadlines")
    print("   ✅ Track submission decisions internally")
    print("   ✅ Export reports for management")

def main():
    """Main execution"""
    
    print("🔍 BuildingConnected Submission State Investigation")
    print("Understanding how submission states work and alternatives...")
    print()
    
    # Investigate the submission workflow
    investigate_submission_workflow()
    
    # Get detailed opportunity data
    check_detailed_opportunity_data()
    
    # Explore alternatives
    explore_submission_alternatives()
    
    print("\n" + "=" * 60)
    print("📋 SUBMISSION STATE INVESTIGATION SUMMARY")
    print("=" * 60)
    print("🔍 Analyzed submission state patterns")
    print("🔬 Examined detailed opportunity structure")
    print("🚀 Identified alternative approaches")
    print()
    print("Key Findings:")
    print("- API write access appears restricted")
    print("- Can track submission states via read API")
    print("- CRM can be central tracking system")
    print("- BC serves as opportunity discovery source")
    print("=" * 60)

if __name__ == "__main__":
    main()
