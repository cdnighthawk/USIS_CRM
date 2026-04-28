#!/usr/bin/env python3
"""
Pull and display BuildingConnected Opportunities data
"""

import json
import requests
from datetime import datetime

def get_bc_opportunities():
    """Fetch and display BC opportunities data"""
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
        
        print("🚀 Fetching BuildingConnected Opportunities")
        print("=" * 45)
        
        # Get opportunities
        response = requests.get(
            'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities',
            headers=headers,
            timeout=15
        )
        
        if response.status_code == 200:
            data = response.json()
            opportunities = data.get('data', [])
            
            print(f"✅ SUCCESS! Found {len(opportunities)} opportunities")
            print()
            
            # Display sample opportunities
            print("📋 Sample Opportunities:")
            print("-" * 40)
            
            for i, opp in enumerate(opportunities[:5]):  # Show first 5
                attrs = opp.get('attributes', {})
                opp_id = opp.get('id', 'Unknown')
                
                print(f"\n{i+1}. Opportunity ID: {opp_id}")
                print(f"   Name: {attrs.get('name', 'Unknown')}")
                print(f"   Status: {attrs.get('status', 'Unknown')}")
                print(f"   Type: {attrs.get('type', 'Unknown')}")
                print(f"   Created: {attrs.get('createdAt', 'Unknown')}")
                print(f"   Due Date: {attrs.get('dueDate', 'Unknown')}")
                print(f"   Location: {attrs.get('location', 'Unknown')}")
                print(f"   Description: {str(attrs.get('description', ''))[:100]}...")
            
            if len(opportunities) > 5:
                print(f"\n... and {len(opportunities) - 5} more opportunities")
            
            # Save full data to file
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            filename = f"bc_opportunities_{timestamp}.json"
            
            with open(filename, 'w') as f:
                json.dump(data, f, indent=2)
            
            print(f"\n💾 Full data saved to: {filename}")
            
            # Show data structure
            if opportunities:
                print(f"\n📊 Data Structure:")
                print(f"   Total opportunities: {len(opportunities)}")
                sample_attrs = opportunities[0].get('attributes', {})
                print(f"   Available fields: {list(sample_attrs.keys())}")
            
            return opportunities
            
        else:
            print(f"❌ Error: {response.status_code}")
            print(f"Response: {response.text}")
            return None
            
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        return None

if __name__ == "__main__":
    opportunities = get_bc_opportunities()
    
    if opportunities:
        print("\n" + "=" * 45)
        print("🎉 BuildingConnected Opportunities API Working!")
        print("✅ Ready to integrate BC opportunity data into CRM")
        print("=" * 45)
    else:
        print("\n" + "=" * 45)
        print("❌ Failed to fetch opportunities")
        print("=" * 45)
