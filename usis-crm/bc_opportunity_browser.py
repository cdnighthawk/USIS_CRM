#!/usr/bin/env python3
"""
BuildingConnected Opportunity Data Browser
Browse and analyze stored opportunity data from BuildingConnected
"""

import json
import os
from datetime import datetime

def load_opportunity_data():
    """Load all opportunity data from files"""
    
    opportunity_files = [f for f in os.listdir('.') if f.startswith('bc_opportunities') and f.endswith('.json')]
    all_opportunities = []
    
    print("📂 Loading Opportunity Data Files...")
    
    for file in sorted(opportunity_files):
        try:
            with open(file, 'r') as f:
                data = json.load(f)
            
            if 'results' in data:
                opportunities = data['results']
                print(f"   ✅ {file}: {len(opportunities)} opportunities")
                all_opportunities.extend(opportunities)
            else:
                print(f"   ⚠️ {file}: Different format")
        except Exception as e:
            print(f"   ❌ {file}: Error - {e}")
    
    # Remove duplicates based on ID
    unique_opportunities = {}
    for opp in all_opportunities:
        opp_id = opp.get('id')
        if opp_id and opp_id not in unique_opportunities:
            unique_opportunities[opp_id] = opp
    
    print(f"\n📊 Total unique opportunities: {len(unique_opportunities)}")
    return list(unique_opportunities.values())

def analyze_opportunities(opportunities):
    """Analyze opportunity data structure and content"""
    
    print("\n🔍 Opportunity Data Analysis")
    print("=" * 40)
    
    if not opportunities:
        print("❌ No opportunities to analyze")
        return
    
    # Analyze states
    states = {}
    clients = {}
    sources = {}
    
    for opp in opportunities:
        # Count states
        state = opp.get('outcome', {}).get('state', 'Unknown')
        states[state] = states.get(state, 0) + 1
        
        # Count clients
        client_name = opp.get('client', {}).get('company', {}).get('name', 'Unknown')
        clients[client_name] = clients.get(client_name, 0) + 1
        
        # Count sources
        source = opp.get('source', 'Unknown')
        sources[source] = sources.get(source, 0) + 1
    
    print(f"📈 Submission States:")
    for state, count in sorted(states.items()):
        print(f"   {state}: {count} opportunities")
    
    print(f"\n🏢 Top Clients:")
    top_clients = sorted(clients.items(), key=lambda x: x[1], reverse=True)[:5]
    for client, count in top_clients:
        print(f"   {client}: {count} opportunities")
    
    print(f"\n📊 Sources:")
    for source, count in sorted(sources.items()):
        print(f"   {source}: {count} opportunities")

def display_opportunities_by_state(opportunities, target_state="UNKNOWN"):
    """Display opportunities with a specific state"""
    
    print(f"\n🎯 Opportunities with state: {target_state}")
    print("=" * 50)
    
    filtered_opps = [opp for opp in opportunities 
                     if opp.get('outcome', {}).get('state') == target_state]
    
    if not filtered_opps:
        print(f"❌ No opportunities found with state '{target_state}'")
        return []
    
    print(f"📊 Found {len(filtered_opps)} opportunities with state '{target_state}'")
    
    print(f"\n📋 Top 10 {target_state} Opportunities:")
    for i, opp in enumerate(filtered_opps[:10]):
        print(f"\n{i+1}. {opp.get('name', 'Unnamed Project')}")
        print(f"   ID: {opp.get('id', 'No ID')}")
        print(f"   Client: {opp.get('client', {}).get('company', {}).get('name', 'Unknown')}")
        print(f"   Created: {opp.get('createdAt', 'Unknown')}")
        print(f"   Value: ${opp.get('defaultCurrency', 'USD')} {opp.get('estimatedValue', 'N/A')}")
    
    if len(filtered_opps) > 10:
        print(f"\n... and {len(filtered_opps) - 10} more {target_state} opportunities")
    
    return filtered_opps

def create_patch_test_data(opportunities):
    """Create a JSON file with opportunity IDs ready for PATCH testing"""
    
    # Get opportunities that could be good candidates for PATCH testing
    unknown_opportunities = [opp for opp in opportunities 
                           if opp.get('outcome', {}).get('state') == 'UNKNOWN']
    
    if not unknown_opportunities:
        print("❌ No UNKNOWN state opportunities found for testing")
        return
    
    # Create test data
    test_data = {
        "description": "BuildingConnected opportunities ready for PATCH testing",
        "created_at": datetime.now().isoformat(),
        "total_opportunities": len(unknown_opportunities),
        "test_candidates": []
    }
    
    for opp in unknown_opportunities[:20]:  # Limit to 20 for testing
        test_data["test_candidates"].append({
            "id": opp.get('id'),
            "name": opp.get('name', 'Unnamed'),
            "client": opp.get('client', {}).get('company', {}).get('name', 'Unknown'),
            "current_state": opp.get('outcome', {}).get('state', 'UNKNOWN'),
            "created_at": opp.get('createdAt'),
            "patch_url": f"https://developer.api.autodesk.com/buildingconnected/v2/opportunities/{opp.get('id')}"
        })
    
    # Save to file
    with open('bc_patch_test_candidates.json', 'w') as f:
        json.dump(test_data, f, indent=2)
    
    print(f"\n💾 Created patch test file: bc_patch_test_candidates.json")
    print(f"   📊 {len(test_data['test_candidates'])} opportunities ready for testing")
    print(f"   🔧 Use these IDs with: python bc_patch_with_existing_id.py")

def main():
    print("🔍 BuildingConnected Opportunity Data Browser")
    print("=" * 55)
    print(f"⏰ Started at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    
    # Load all opportunity data
    opportunities = load_opportunity_data()
    
    if not opportunities:
        print("❌ No opportunity data found")
        return
    
    # Analyze the data
    analyze_opportunities(opportunities)
    
    # Show UNKNOWN state opportunities (best candidates for PATCH testing)
    unknown_opps = display_opportunities_by_state(opportunities, "UNKNOWN")
    
    # Create patch test data file
    if unknown_opps:
        create_patch_test_data(opportunities)
    
    print(f"\n✅ Data analysis complete!")
    print(f"📊 Total opportunities analyzed: {len(opportunities)}")
    print(f"🎯 UNKNOWN state opportunities: {len(unknown_opps)}")
    
    print(f"\n🔧 Next Steps:")
    print(f"   1. Review bc_patch_test_candidates.json for test targets")
    print(f"   2. Run: python bc_patch_with_existing_id.py")
    print(f"   3. Once API access is enabled, test PATCH operations")

if __name__ == "__main__":
    main()
