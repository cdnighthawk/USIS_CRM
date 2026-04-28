#!/usr/bin/env python3
"""
Pull BuildingConnected Opportunities data with time filtering capabilities
Supports filtering by creation date, update date, due date, and custom time ranges
"""

import json
import requests
import argparse
from datetime import datetime, timedelta
from urllib.parse import urlencode

class BCTimeFilter:
    """BuildingConnected Opportunities Time Filter"""
    
    def __init__(self):
        self.headers = None
        self.base_url = 'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities'
        
    def load_token(self):
        """Load authentication token"""
        try:
            with open('bc_token.json', 'r') as f:
                token_data = json.load(f)
            
            access_token = token_data.get('access_token')
            token_type = token_data.get('token_type')
            
            self.headers = {
                'Authorization': f'{token_type} {access_token}',
                'Content-Type': 'application/json'
            }
            return True
            
        except Exception as e:
            print(f"❌ Error loading token: {str(e)}")
            return False
    
    def parse_date(self, date_str):
        """Parse date string in various formats"""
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
        
        raise ValueError(f"Unable to parse date: {date_str}")
    
    def get_opportunities_with_filters(self, **filters):
        """
        Fetch opportunities with various time filters
        
        Args:
            created_after (str): Filter by creation date after this date
            created_before (str): Filter by creation date before this date
            updated_after (str): Filter by update date after this date
            updated_before (str): Filter by update date before this date
            due_after (str): Filter by due date after this date
            due_before (str): Filter by due date before this date
            last_n_days (int): Get opportunities from last N days
            last_n_hours (int): Get opportunities from last N hours
            submission_state (str): Filter by submission state
            status (str): Filter by opportunity status
            limit (int): Maximum number of results (for pagination)
            offset (int): Offset for pagination
            use_saved_data (bool): Use saved data file instead of API
        """
        
        if not self.headers:
            if not self.load_token():
                return None
        
        print("🚀 Fetching BuildingConnected Opportunities with Time Filters")
        print("=" * 60)
        
        # Check if we should use saved data
        if filters.get('use_saved_data', False):
            return self._get_from_saved_data(**filters)
        
        # Build query parameters for API (if supported)
        params = {}
        
        # Add pagination
        if filters.get('limit'):
            params['limit'] = filters['limit']
        if filters.get('offset'):
            params['offset'] = filters['offset']
        
        # Build URL with parameters
        url = self.base_url
        if params:
            url += '?' + urlencode(params)
        
        print(f"📡 Requesting: {url}")
        
        try:
            response = requests.get(url, headers=self.headers, timeout=30)
            
            if response.status_code == 200:
                data = response.json()
                opportunities = data.get('data', [])
                
                print(f"✅ API Response: {len(opportunities)} opportunities retrieved")
                
                # If API returns no data, try saved data as fallback
                if len(opportunities) == 0:
                    print("⚠️  API returned no data, trying saved data as fallback...")
                    return self._get_from_saved_data(**filters)
                
                # Apply client-side filters since BC API may not support all filters
                filtered_opportunities = self._apply_client_filters(opportunities, **filters)
                
                print(f"🔍 After filtering: {len(filtered_opportunities)} opportunities match criteria")
                
                return {
                    'data': filtered_opportunities,
                    'total_from_api': len(opportunities),
                    'total_filtered': len(filtered_opportunities),
                    'filters_applied': filters,
                    'source': 'api'
                }
                
            else:
                print(f"❌ API Error: {response.status_code}")
                print(f"Response: {response.text}")
                print("⚠️  Trying saved data as fallback...")
                return self._get_from_saved_data(**filters)
                
        except Exception as e:
            print(f"❌ Request Error: {str(e)}")
            print("⚠️  Trying saved data as fallback...")
            return self._get_from_saved_data(**filters)
    
    def _get_from_saved_data(self, **filters):
        """Get opportunities from saved data files"""
        import glob
        import os
        
        # Try specific files in order of preference
        preferred_files = [
            "bc_opportunities_20250812_231853.json",
            "bc_opportunities_20250812_234405.json"
        ]
        
        opportunities = None
        for filename in preferred_files:
            if os.path.exists(filename) and os.path.getsize(filename) > 1000:
                print(f"📂 Loading fallback data from: {filename}")
                opportunities = self._load_from_file(filename)
                break
        
        if not opportunities:
            # Find the most recent opportunities file with actual data
            pattern = "bc_opportunities_*.json"
            files = glob.glob(pattern)
            
            if files:
                files_with_size = [(f, os.path.getsize(f)) for f in files if os.path.getsize(f) > 1000]
                if files_with_size:
                    filename = max(files_with_size, key=lambda x: x[1])[0]
                    print(f"📂 Loading fallback data from: {filename}")
                    opportunities = self._load_from_file(filename)
        
        if not opportunities:
            print("❌ No saved data available")
            return None
        
        # Apply client-side filters
        filtered_opportunities = self._apply_client_filters(opportunities, **filters)
        
        print(f"✅ Saved Data: {len(opportunities)} opportunities loaded")
        print(f"🔍 After filtering: {len(filtered_opportunities)} opportunities match criteria")
        
        return {
            'data': filtered_opportunities,
            'total_from_api': len(opportunities),
            'total_filtered': len(filtered_opportunities),
            'filters_applied': filters,
            'source': 'saved_data'
        }
    
    def _load_from_file(self, filename):
        """Load opportunities from a specific file"""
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
            
            return opportunities
            
        except Exception as e:
            print(f"❌ Error loading file {filename}: {str(e)}")
            return None
    
    def _apply_client_filters(self, opportunities, **filters):
        """Apply client-side filtering since BC API may not support all time filters"""
        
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
                cutoff = self._parse_api_date(filter_value)
                if cutoff:
                    filtered = [opp for opp in filtered 
                               if self._get_created_date(opp) and self._get_created_date(opp) >= cutoff]
            
            elif filter_name == 'created_before':
                cutoff = self._parse_api_date(filter_value)
                if cutoff:
                    filtered = [opp for opp in filtered 
                               if self._get_created_date(opp) and self._get_created_date(opp) <= cutoff]
            
            elif filter_name == 'updated_after':
                cutoff = self._parse_api_date(filter_value)
                if cutoff:
                    filtered = [opp for opp in filtered 
                               if self._get_updated_date(opp) and self._get_updated_date(opp) >= cutoff]
            
            elif filter_name == 'updated_before':
                cutoff = self._parse_api_date(filter_value)
                if cutoff:
                    filtered = [opp for opp in filtered 
                               if self._get_updated_date(opp) and self._get_updated_date(opp) <= cutoff]
            
            elif filter_name == 'due_after':
                cutoff = self._parse_api_date(filter_value)
                if cutoff:
                    filtered = [opp for opp in filtered 
                               if self._get_due_date(opp) and self._get_due_date(opp) >= cutoff]
            
            elif filter_name == 'due_before':
                cutoff = self._parse_api_date(filter_value)
                if cutoff:
                    filtered = [opp for opp in filtered 
                               if self._get_due_date(opp) and self._get_due_date(opp) <= cutoff]
            
            elif filter_name == 'submission_state':
                filtered = [opp for opp in filtered 
                           if opp.get('attributes', {}).get('submissionState', '').upper() == filter_value.upper()]
            
            elif filter_name == 'status':
                filtered = [opp for opp in filtered 
                           if opp.get('attributes', {}).get('status', '').upper() == filter_value.upper()]
        
        return filtered
    
    def _parse_api_date(self, date_value):
        """Parse date from filter value"""
        if isinstance(date_value, datetime):
            # Make sure it's timezone-aware
            if date_value.tzinfo is None:
                date_value = date_value.replace(tzinfo=datetime.now().astimezone().tzinfo)
            return date_value
        elif isinstance(date_value, str):
            try:
                parsed = self.parse_date(date_value)
                if parsed and parsed.tzinfo is None:
                    # Make timezone-aware
                    parsed = parsed.replace(tzinfo=datetime.now().astimezone().tzinfo)
                return parsed
            except ValueError:
                # Try parsing ISO format from API
                try:
                    return datetime.fromisoformat(date_value.replace('Z', '+00:00'))
                except:
                    return None
        return None
    
    def _get_created_date(self, opportunity):
        """Extract creation date from opportunity"""
        created_str = opportunity.get('attributes', {}).get('createdAt')
        if created_str:
            try:
                return datetime.fromisoformat(created_str.replace('Z', '+00:00'))
            except:
                return None
        return None
    
    def _get_updated_date(self, opportunity):
        """Extract update date from opportunity"""
        updated_str = opportunity.get('attributes', {}).get('updatedAt')
        if updated_str:
            try:
                return datetime.fromisoformat(updated_str.replace('Z', '+00:00'))
            except:
                return None
        return None
    
    def _get_due_date(self, opportunity):
        """Extract due date from opportunity"""
        due_str = opportunity.get('attributes', {}).get('dueDate')
        if due_str:
            try:
                return datetime.fromisoformat(due_str.replace('Z', '+00:00'))
            except:
                return None
        return None
    
    def display_opportunities(self, result_data, show_details=False):
        """Display filtered opportunities with summary"""
        
        if not result_data:
            print("❌ No data to display")
            return
        
        opportunities = result_data['data']
        
        print("\n📊 FILTERING RESULTS SUMMARY")
        print("=" * 40)
        print(f"📥 Total from API: {result_data['total_from_api']}")
        print(f"🔍 After filtering: {result_data['total_filtered']}")
        print(f"📋 Filters applied: {result_data['filters_applied']}")
        
        if not opportunities:
            print("\n🔍 No opportunities match the specified time filters")
            return
        
        # Group by submission state
        by_state = {}
        for opp in opportunities:
            state = opp.get('attributes', {}).get('submissionState', 'UNKNOWN')
            if state not in by_state:
                by_state[state] = []
            by_state[state].append(opp)
        
        print(f"\n📋 OPPORTUNITIES BY SUBMISSION STATE")
        print("-" * 40)
        for state, opps in by_state.items():
            print(f"🏷️  {state}: {len(opps)} opportunities")
        
        # Show time range summary
        if opportunities:
            created_dates = [self._get_created_date(opp) for opp in opportunities]
            created_dates = [d for d in created_dates if d]
            
            if created_dates:
                print(f"\n📅 TIME RANGE SUMMARY")
                print("-" * 40)
                print(f"🕐 Earliest created: {min(created_dates).strftime('%Y-%m-%d %H:%M:%S')}")
                print(f"🕐 Latest created: {max(created_dates).strftime('%Y-%m-%d %H:%M:%S')}")
        
        # Show sample opportunities
        print(f"\n📋 SAMPLE OPPORTUNITIES ({min(5, len(opportunities))} of {len(opportunities)})")
        print("-" * 40)
        
        for i, opp in enumerate(opportunities[:5]):
            attrs = opp.get('attributes', {})
            
            print(f"\n{i+1}. {attrs.get('name', 'Unknown Project')}")
            print(f"   🆔 ID: {opp.get('id', 'Unknown')}")
            print(f"   🏷️  State: {attrs.get('submissionState', 'Unknown')}")
            print(f"   📅 Created: {attrs.get('createdAt', 'Unknown')}")
            print(f"   📅 Updated: {attrs.get('updatedAt', 'Unknown')}")
            print(f"   📅 Due: {attrs.get('dueDate', 'Unknown')}")
            print(f"   📍 Location: {attrs.get('location', 'Unknown')}")
            
            if show_details:
                print(f"   📄 Description: {str(attrs.get('description', ''))[:100]}...")
                
                # Show client info
                client = attrs.get('client', {})
                if client:
                    print(f"   🏢 Client: {client.get('name', 'Unknown')}")
        
        # Save filtered results
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"bc_opportunities_filtered_{timestamp}.json"
        
        with open(filename, 'w') as f:
            json.dump(result_data, f, indent=2)
        
        print(f"\n💾 Filtered results saved to: {filename}")

def main():
    """Main function with command line interface"""
    parser = argparse.ArgumentParser(description='Pull BuildingConnected opportunities with time filtering')
    
    # Time filter options
    parser.add_argument('--created-after', help='Filter by creation date after (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--created-before', help='Filter by creation date before (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--updated-after', help='Filter by update date after (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--updated-before', help='Filter by update date before (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--due-after', help='Filter by due date after (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--due-before', help='Filter by due date before (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)')
    
    # Relative time filters
    parser.add_argument('--last-days', type=int, help='Get opportunities from last N days')
    parser.add_argument('--last-hours', type=int, help='Get opportunities from last N hours')
    
    # State and status filters
    parser.add_argument('--submission-state', help='Filter by submission state (UNDECIDED, WILL_SUBMIT, DECLINED)')
    parser.add_argument('--status', help='Filter by opportunity status')
    
    # Display options
    parser.add_argument('--details', action='store_true', help='Show detailed information')
    parser.add_argument('--limit', type=int, help='Maximum number of results')
    parser.add_argument('--offset', type=int, help='Offset for pagination')
    
    # Predefined filter presets
    parser.add_argument('--today', action='store_true', help='Show opportunities created today')
    parser.add_argument('--this-week', action='store_true', help='Show opportunities created this week')
    parser.add_argument('--recent', action='store_true', help='Show opportunities from last 24 hours')
    parser.add_argument('--due-soon', action='store_true', help='Show opportunities due in next 7 days')
    parser.add_argument('--will-submit', action='store_true', help='Show only WILL_SUBMIT opportunities')
    parser.add_argument('--undecided', action='store_true', help='Show only UNDECIDED opportunities')
    parser.add_argument('--declined', action='store_true', help='Show only DECLINED opportunities')
    
    args = parser.parse_args()
    
    # Create filter object
    bc_filter = BCTimeFilter()
    
    # Build filter dictionary
    filters = {}
    
    # Handle preset filters
    if args.today:
        filters['last_n_days'] = 1
    elif args.this_week:
        filters['last_n_days'] = 7
    elif args.recent:
        filters['last_n_hours'] = 24
    elif args.due_soon:
        filters['due_after'] = datetime.now().isoformat()
        filters['due_before'] = (datetime.now() + timedelta(days=7)).isoformat()
    elif args.will_submit:
        filters['submission_state'] = 'WILL_SUBMIT'
    elif args.undecided:
        filters['submission_state'] = 'UNDECIDED'
    elif args.declined:
        filters['submission_state'] = 'DECLINED'
    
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
    
    # Handle pagination
    if args.limit:
        filters['limit'] = args.limit
    if args.offset:
        filters['offset'] = args.offset
    
    # If no filters specified, show recent opportunities
    if not filters:
        print("No filters specified, showing opportunities from last 7 days...")
        filters['last_n_days'] = 7
    
    # Fetch and display results
    result = bc_filter.get_opportunities_with_filters(**filters)
    
    if result:
        bc_filter.display_opportunities(result, show_details=args.details)
        print("\n🎉 Time-filtered BC data retrieval complete!")
    else:
        print("❌ Failed to retrieve filtered opportunities")

if __name__ == "__main__":
    main()
