#!/usr/bin/env python3
"""
Pull all BuildingConnected Opportunities data with pagination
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

def fetch_all_opportunities():
    """Fetch all opportunities from BuildingConnected API with pagination"""
    
    # Load token
    token_data = load_token()
    if not token_data:
        return None
    
    headers = {
        'Authorization': f"Bearer {token_data['access_token']}",
        'Content-Type': 'application/json'
    }
    
    all_opportunities = []
    url = 'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities'
    page = 1
    
    print("🚀 Fetching all BuildingConnected Opportunities")
    print("=" * 50)
    
    try:
        while url:
            print(f"📄 Fetching page {page}...")
            response = requests.get(url, headers=headers, timeout=30)
            
            if response.status_code == 200:
                data = response.json()
                opportunities = data.get('data', [])
                all_opportunities.extend(opportunities)
                
                print(f"   Found {len(opportunities)} opportunities on page {page}")
                
                # Check for next page
                pagination = data.get('pagination', {})
                next_url = pagination.get('nextUrl')
                
                if next_url:
                    # Build full URL for next page
                    url = f"https://developer.api.autodesk.com{next_url}"
                    page += 1
                else:
                    url = None  # No more pages
                    print(f"✅ Reached end of results")
                    
            else:
                print(f"❌ API Error: {response.status_code}")
                print(f"Response: {response.text}")
                return None
                
    except Exception as e:
        print(f"❌ Request failed: {e}")
        return None
    
    return all_opportunities

def display_opportunities(opportunities):
    """Display opportunity information"""
    
    print(f"\n✅ SUCCESS! Found {len(opportunities)} total opportunities")
    print("=" * 50)
    
    # Group by status
    status_counts = {}
    for opp in opportunities:
        status = opp.get('submissionState', 'Unknown')
        status_counts[status] = status_counts.get(status, 0) + 1
    
    print("📊 Opportunities by Status:")
    for status, count in status_counts.items():
        print(f"   {status}: {count}")
    
    print("\n📋 Recent Opportunities (First 10):")
    print("-" * 50)
    
    for i, opp in enumerate(opportunities[:10]):
        print(f"\n{i+1}. {opp.get('name', 'Unknown Project')}")
        print(f"   ID: {opp.get('id')}")
        print(f"   Status: {opp.get('submissionState', 'Unknown')}")
        print(f"   Due Date: {opp.get('dueAt', 'Unknown')}")
        print(f"   Trade: {opp.get('tradeName', 'Unknown')}")
        
        # Client info
        client = opp.get('client', {})
        company = client.get('company', {})
        print(f"   Client: {company.get('name', 'Unknown')}")
        
        # Location
        location = opp.get('location', {})
        city = location.get('city', 'Unknown')
        state = location.get('state', 'Unknown')
        print(f"   Location: {city}, {state}")
        
        # Project size
        project_size = opp.get('projectSize')
        if project_size:
            print(f"   Size: {project_size:,} sq ft")
    
    if len(opportunities) > 10:
        print(f"\n... and {len(opportunities) - 10} more opportunities")

def main():
    """Main execution"""
    
    # Fetch all opportunities
    opportunities = fetch_all_opportunities()
    
    if not opportunities:
        print("❌ Failed to fetch opportunities")
        return
    
    # Display summary
    display_opportunities(opportunities)
    
    # Save to file
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"bc_opportunities_full_{timestamp}.json"
    
    full_data = {
        'fetched_at': datetime.now().isoformat(),
        'total_count': len(opportunities),
        'data': opportunities
    }
    
    with open(filename, 'w') as f:
        json.dump(full_data, f, indent=2)
    
    print(f"\n💾 Full data saved to: {filename}")
    
    # Show integration readiness
    print("\n" + "=" * 50)
    print("🎉 BuildingConnected Integration Ready!")
    print("✅ Real opportunity data successfully fetched")
    print("✅ Ready to integrate with CRM backend")
    print("=" * 50)
    
    return opportunities

if __name__ == "__main__":
    main()
