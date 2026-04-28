#!/usr/bin/env python3
"""
Test time filtering using saved BuildingConnected data
This script works with saved JSON files when API returns no data
"""

import json
import argparse
from datetime import datetime, timedelta

def load_saved_opportunities():
    """Load opportunities from the most recent saved file"""
    import glob
    import os
    
    # Try specific files in order of preference
    preferred_files = [
        "bc_opportunities_20250812_231853.json",
        "bc_opportunities_20250812_234405.json"
    ]
    
    for filename in preferred_files:
        if os.path.exists(filename) and os.path.getsize(filename) > 1000:
            print(f"📂 Loading data from: {filename}")
            break
    else:
        # Find the most recent opportunities file with actual data
        pattern = "bc_opportunities_*.json"
        files = glob.glob(pattern)
        
        if not files:
            print("❌ No saved opportunity files found")
            return None
        
        # Prefer the file with the most data (largest size)
        files_with_size = [(f, os.path.getsize(f)) for f in files if os.path.getsize(f) > 1000]
        
        if not files_with_size:
            print("❌ No opportunity files with substantial data found")
            return None
        
        # Get the file with the most data
        filename = max(files_with_size, key=lambda x: x[1])[0]
        print(f"📂 Loading data from: {filename}")
    
    try:
        with open(filename, 'r') as f:
            data = json.load(f)
        
        # Handle different data formats
        if 'data' in data:
            # API format: {"data": [...]}
            opportunities = data.get('data', [])
        elif 'results' in data:
            # Alternative format: {"results": [...]}
            opportunities = data.get('results', [])
            # Convert to API format
            opportunities = [{'id': opp.get('id'), 'attributes': opp} for opp in opportunities]
        elif isinstance(data, list):
            # Direct array format
            opportunities = [{'id': opp.get('id'), 'attributes': opp} for opp in data]
        else:
            opportunities = []
        
        print(f"✅ Loaded {len(opportunities)} opportunities from saved file")
        return opportunities
        
    except Exception as e:
        print(f"❌ Error loading file: {str(e)}")
        return None

def parse_date(date_str):
    """Parse date string in various formats"""
    if not date_str:
        return None
        
    formats = [
        '%Y-%m-%d',
        '%Y-%m-%d %H:%M:%S',
        '%Y-%m-%dT%H:%M:%S',
        '%Y-%m-%dT%H:%M:%S.%fZ',
        '%m/%d/%Y',
        '%m/%d/%Y %H:%M:%S'
    ]
    
    for fmt in formats:
        try:
            return datetime.strptime(date_str, fmt)
        except ValueError:
            continue
    
    # Try parsing ISO format from API
    try:
        return datetime.fromisoformat(date_str.replace('Z', '+00:00'))
    except:
        pass
    
    return None

def get_opportunity_date(opportunity, date_field):
    """Extract date from opportunity for specified field"""
    attrs = opportunity.get('attributes', {})
    date_str = attrs.get(date_field)
    return parse_date(date_str)

def apply_time_filters(opportunities, **filters):
    """Apply time-based filters to opportunities"""
    
    filtered = opportunities
    
    # Handle relative time filters first
    if filters.get('last_n_days'):
        cutoff_date = datetime.now() - timedelta(days=filters['last_n_days'])
        filters['created_after'] = cutoff_date.isoformat()
    
    if filters.get('last_n_hours'):
        cutoff_date = datetime.now() - timedelta(hours=filters['last_n_hours'])
        filters['created_after'] = cutoff_date.isoformat()
    
    # Apply each filter
    for filter_name, filter_value in filters.items():
        if filter_value is None:
            continue
            
        if filter_name == 'created_after':
            cutoff = parse_date(filter_value) if isinstance(filter_value, str) else filter_value
            if cutoff:
                filtered = [opp for opp in filtered 
                           if get_opportunity_date(opp, 'createdAt') and 
                           get_opportunity_date(opp, 'createdAt') >= cutoff]
        
        elif filter_name == 'created_before':
            cutoff = parse_date(filter_value) if isinstance(filter_value, str) else filter_value
            if cutoff:
                filtered = [opp for opp in filtered 
                           if get_opportunity_date(opp, 'createdAt') and 
                           get_opportunity_date(opp, 'createdAt') <= cutoff]
        
        elif filter_name == 'updated_after':
            cutoff = parse_date(filter_value) if isinstance(filter_value, str) else filter_value
            if cutoff:
                filtered = [opp for opp in filtered 
                           if get_opportunity_date(opp, 'updatedAt') and 
                           get_opportunity_date(opp, 'updatedAt') >= cutoff]
        
        elif filter_name == 'updated_before':
            cutoff = parse_date(filter_value) if isinstance(filter_value, str) else filter_value
            if cutoff:
                filtered = [opp for opp in filtered 
                           if get_opportunity_date(opp, 'updatedAt') and 
                           get_opportunity_date(opp, 'updatedAt') <= cutoff]
        
        elif filter_name == 'due_after':
            cutoff = parse_date(filter_value) if isinstance(filter_value, str) else filter_value
            if cutoff:
                filtered = [opp for opp in filtered 
                           if get_opportunity_date(opp, 'dueDate') and 
                           get_opportunity_date(opp, 'dueDate') >= cutoff]
        
        elif filter_name == 'due_before':
            cutoff = parse_date(filter_value) if isinstance(filter_value, str) else filter_value
            if cutoff:
                filtered = [opp for opp in filtered 
                           if get_opportunity_date(opp, 'dueDate') and 
                           get_opportunity_date(opp, 'dueDate') <= cutoff]
        
        elif filter_name == 'submission_state':
            filtered = [opp for opp in filtered 
                       if opp.get('attributes', {}).get('submissionState', '').upper() == filter_value.upper()]
        
        elif filter_name == 'status':
            filtered = [opp for opp in filtered 
                       if opp.get('attributes', {}).get('status', '').upper() == filter_value.upper()]
    
    return filtered

def display_filtered_results(original_opportunities, filtered_opportunities, filters):
    """Display the filtering results"""
    
    print("\n📊 TIME FILTERING RESULTS")
    print("=" * 50)
    print(f"📥 Total opportunities: {len(original_opportunities)}")
    print(f"🔍 After filtering: {len(filtered_opportunities)}")
    print(f"📋 Filters applied: {filters}")
    
    if not filtered_opportunities:
        print("\n🔍 No opportunities match the specified time filters")
        return
    
    # Group by submission state
    by_state = {}
    for opp in filtered_opportunities:
        state = opp.get('attributes', {}).get('submissionState', 'UNKNOWN')
        if state not in by_state:
            by_state[state] = []
        by_state[state].append(opp)
    
    print(f"\n📋 OPPORTUNITIES BY SUBMISSION STATE")
    print("-" * 40)
    for state, opps in by_state.items():
        print(f"🏷️  {state}: {len(opps)} opportunities")
    
    # Show time range summary
    created_dates = [get_opportunity_date(opp, 'createdAt') for opp in filtered_opportunities]
    created_dates = [d for d in created_dates if d]
    
    updated_dates = [get_opportunity_date(opp, 'updatedAt') for opp in filtered_opportunities]
    updated_dates = [d for d in updated_dates if d]
    
    due_dates = [get_opportunity_date(opp, 'dueDate') for opp in filtered_opportunities]
    due_dates = [d for d in due_dates if d]
    
    if created_dates or updated_dates or due_dates:
        print(f"\n📅 TIME RANGE SUMMARY")
        print("-" * 40)
        
        if created_dates:
            print(f"🕐 Created - Earliest: {min(created_dates).strftime('%Y-%m-%d %H:%M:%S')}")
            print(f"🕐 Created - Latest: {max(created_dates).strftime('%Y-%m-%d %H:%M:%S')}")
        
        if updated_dates:
            print(f"🔄 Updated - Earliest: {min(updated_dates).strftime('%Y-%m-%d %H:%M:%S')}")
            print(f"🔄 Updated - Latest: {max(updated_dates).strftime('%Y-%m-%d %H:%M:%S')}")
        
        if due_dates:
            print(f"📅 Due - Earliest: {min(due_dates).strftime('%Y-%m-%d %H:%M:%S')}")
            print(f"📅 Due - Latest: {max(due_dates).strftime('%Y-%m-%d %H:%M:%S')}")
    
    # Show sample opportunities
    print(f"\n📋 FILTERED OPPORTUNITIES ({min(10, len(filtered_opportunities))} of {len(filtered_opportunities)})")
    print("-" * 40)
    
    for i, opp in enumerate(filtered_opportunities[:10]):
        attrs = opp.get('attributes', {})
        
        name = attrs.get('name', 'Unknown Project')
        if len(name) > 40:
            name = name[:37] + "..."
        
        created = get_opportunity_date(opp, 'createdAt')
        updated = get_opportunity_date(opp, 'updatedAt')
        due = get_opportunity_date(opp, 'dueDate')
        
        print(f"\n{i+1:2d}. {name}")
        print(f"    🆔 ID: {opp.get('id', 'Unknown')}")
        print(f"    🏷️  State: {attrs.get('submissionState', 'Unknown')}")
        print(f"    📅 Created: {created.strftime('%Y-%m-%d %H:%M') if created else 'Unknown'}")
        print(f"    🔄 Updated: {updated.strftime('%Y-%m-%d %H:%M') if updated else 'Unknown'}")
        print(f"    📅 Due: {due.strftime('%Y-%m-%d %H:%M') if due else 'Unknown'}")
        print(f"    📍 Location: {attrs.get('location', 'Unknown')}")
        
        # Show client info
        client = attrs.get('client', {})
        if client and client.get('name'):
            print(f"    🏢 Client: {client.get('name', 'Unknown')}")
    
    # Save filtered results
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"bc_opportunities_time_filtered_{timestamp}.json"
    
    result_data = {
        'data': filtered_opportunities,
        'total_original': len(original_opportunities),
        'total_filtered': len(filtered_opportunities),
        'filters_applied': filters,
        'filtered_at': datetime.now().isoformat()
    }
    
    with open(filename, 'w') as f:
        json.dump(result_data, f, indent=2)
    
    print(f"\n💾 Filtered results saved to: {filename}")

def main():
    """Main function with command line interface"""
    parser = argparse.ArgumentParser(description='Test time filtering on saved BuildingConnected data')
    
    # Time filter options
    parser.add_argument('--created-after', help='Filter by creation date after (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--created-before', help='Filter by creation date before (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--updated-after', help='Filter by update date after (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--updated-before', help='Filter by update date before (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--due-after', help='Filter by due date after (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--due-before', help='Filter by due date before (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    
    # Relative time filters
    parser.add_argument('--last-days', type=int, help='Get opportunities created in last N days')
    parser.add_argument('--last-hours', type=int, help='Get opportunities created in last N hours')
    
    # State and status filters
    parser.add_argument('--submission-state', help='Filter by submission state (UNDECIDED, WILL_SUBMIT, DECLINED)')
    parser.add_argument('--status', help='Filter by opportunity status')
    
    # Predefined filter presets
    parser.add_argument('--will-submit', action='store_true', help='Show only WILL_SUBMIT opportunities')
    parser.add_argument('--undecided', action='store_true', help='Show only UNDECIDED opportunities')
    parser.add_argument('--declined', action='store_true', help='Show only DECLINED opportunities')
    parser.add_argument('--due-this-week', action='store_true', help='Show opportunities due in next 7 days')
    parser.add_argument('--due-soon', action='store_true', help='Show opportunities due in next 3 days')
    
    args = parser.parse_args()
    
    # Load saved opportunities
    opportunities = load_saved_opportunities()
    if not opportunities:
        return
    
    # Build filter dictionary
    filters = {}
    
    # Handle preset filters
    if args.will_submit:
        filters['submission_state'] = 'WILL_SUBMIT'
    elif args.undecided:
        filters['submission_state'] = 'UNDECIDED'
    elif args.declined:
        filters['submission_state'] = 'DECLINED'
    elif args.due_this_week:
        filters['due_after'] = datetime.now().isoformat()
        filters['due_before'] = (datetime.now() + timedelta(days=7)).isoformat()
    elif args.due_soon:
        filters['due_after'] = datetime.now().isoformat()
        filters['due_before'] = (datetime.now() + timedelta(days=3)).isoformat()
    
    # Handle explicit filters
    if args.created_after:
        filters['created_after'] = args.created_after
    if args.created_before:
        filters['created_before'] = args.created_before
    if args.updated_after:
        filters['updated_after'] = args.updated_after
    if args.updated_before:
        filters['updated_before'] = args.updated_before
    if args.due_after:
        filters['due_after'] = args.due_after
    if args.due_before:
        filters['due_before'] = args.due_before
    
    # Handle relative time filters
    if args.last_days:
        filters['last_n_days'] = args.last_days
    if args.last_hours:
        filters['last_n_hours'] = args.last_hours
    
    # Handle state filters
    if args.submission_state:
        filters['submission_state'] = args.submission_state
    if args.status:
        filters['status'] = args.status
    
    # Apply filters
    filtered_opportunities = apply_time_filters(opportunities, **filters)
    
    # Display results
    display_filtered_results(opportunities, filtered_opportunities, filters)
    
    print("\n🎉 Time filtering test complete!")

if __name__ == "__main__":
    main()
