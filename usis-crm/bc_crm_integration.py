#!/usr/bin/env python3
"""
BuildingConnected CRM Integration - Use the working opportunities data
"""

import json
from datetime import datetime

def get_client_name(opp):
    """Safely extract client name"""
    client = opp.get('client')
    if not client:
        return ''
    
    lead = client.get('lead', {})
    if not lead:
        return ''
    
    first_name = lead.get('firstName', '')
    last_name = lead.get('lastName', '')
    return f"{first_name} {last_name}".strip()

def get_location(opp):
    """Safely extract location information"""
    location = opp.get('location')
    if not location:
        return {
            'city': '',
            'state': '',
            'address': '',
            'coords': {}
        }
    
    return {
        'city': location.get('city', ''),
        'state': location.get('state', ''),
        'address': location.get('complete', ''),
        'coords': location.get('coords', {})
    }

def main():
    """Process the working BC opportunities data for CRM integration"""
    
    print("🔗 BuildingConnected CRM Integration")
    print("=" * 50)
    
    try:
        # Load the working data file we already have
        with open('bc_opportunities_20250812_231853.json', 'r') as f:
            data = json.load(f)
        
        opportunities = data.get('results', [])
        total_count = len(opportunities)
        
        print(f"✅ Loaded {total_count} opportunities from BuildingConnected")
        print()
        
        # Transform for CRM integration
        crm_leads = []
        
        for opp in opportunities:
            # Extract key information for CRM
            lead = {
                'bc_id': opp.get('id'),
                'name': opp.get('name', 'Unknown Project'),
                'status': opp.get('submissionState', 'Unknown'),
                'due_date': opp.get('dueAt'),
                'trade': opp.get('tradeName', 'Unknown'),
                'project_size': opp.get('projectSize'),
                'created_at': opp.get('createdAt'),
                'updated_at': opp.get('updatedAt'),
                
                # Client information - handle None values
                'client_company': opp.get('client', {}).get('company', {}).get('name', '') if opp.get('client') else '',
                'client_lead_name': get_client_name(opp),
                'client_email': opp.get('client', {}).get('lead', {}).get('email', '') if opp.get('client') else '',
                'client_phone': opp.get('client', {}).get('lead', {}).get('phoneNumber', '') if opp.get('client') else '',
                
                # Location - handle None values
                'location': get_location(opp),
                
                # Project details
                'description': opp.get('projectInformation', ''),
                'job_walk_date': opp.get('jobWalkAt'),
                'rfis_due': opp.get('rfisDueAt'),
                'expected_start': opp.get('expectedStartAt'),
                'expected_finish': opp.get('expectedFinishAt'),
                'priority': opp.get('priority', 'UNKNOWN'),
                'market_sector': opp.get('marketSector', 'NONE'),
                'is_archived': opp.get('isArchived', False),
            }
            
            crm_leads.append(lead)
        
        # Group by status for summary
        status_counts = {}
        for lead in crm_leads:
            status = lead['status']
            status_counts[status] = status_counts.get(status, 0) + 1
        
        print("📊 Lead Status Summary:")
        for status, count in status_counts.items():
            print(f"   {status}: {count}")
        
        print("\n📋 Sample Leads for CRM:")
        print("-" * 40)
        
        # Show active opportunities first
        active_leads = [l for l in crm_leads if l['status'] == 'UNDECIDED' and not l['is_archived']]
        
        for i, lead in enumerate(active_leads[:5]):
            print(f"\n{i+1}. {lead['name']}")
            print(f"   Company: {lead['client_company']}")
            print(f"   Contact: {lead['client_lead_name']}")
            print(f"   Email: {lead['client_email']}")
            print(f"   Location: {lead['location']['city']}, {lead['location']['state']}")
            print(f"   Trade: {lead['trade']}")
            print(f"   Due: {lead['due_date']}")
            if lead['project_size']:
                print(f"   Size: {lead['project_size']:,} sq ft")
        
        # Save CRM-ready data
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        crm_filename = f"crm_leads_{timestamp}.json"
        
        crm_data = {
            'source': 'BuildingConnected',
            'imported_at': datetime.now().isoformat(),
            'total_count': len(crm_leads),
            'active_count': len(active_leads),
            'leads': crm_leads
        }
        
        with open(crm_filename, 'w') as f:
            json.dump(crm_data, f, indent=2)
        
        print(f"\n💾 CRM-ready data saved to: {crm_filename}")
        
        # Show next steps
        print("\n" + "=" * 50)
        print("🎉 BuildingConnected Data Ready for CRM!")
        print(f"✅ {len(active_leads)} active opportunities")
        print(f"✅ {len([l for l in crm_leads if l['client_email']])} leads with contact info")
        print("✅ Ready to integrate with Node.js backend")
        print()
        print("Next Steps:")
        print("1. Import leads into CRM database")
        print("2. Set up automated BC sync")
        print("3. Configure lead assignment rules")
        print("=" * 50)
        
        return crm_data
        
    except FileNotFoundError:
        print("❌ bc_opportunities_20250812_231853.json not found")
        print("   Please run the opportunities fetch first")
        return None
    except Exception as e:
        print(f"❌ Error processing data: {e}")
        return None

if __name__ == "__main__":
    main()
