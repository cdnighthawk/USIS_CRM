import requests
import sys
sys.path.insert(0, '.')

# Trigger full BC sync
url = 'http://localhost:5000/api/bc-integration/trigger-pull'
payload = {
    'wait_for_completion': True
}

try:
    print('Starting full BuildingConnected data sync...')
    print('This may take a few minutes...\n')
    response = requests.post(url, json=payload, timeout=300)
    data = response.json()
    
    print(f'Status: {response.status_code}')
    print(f'Success: {data.get("success")}')
    print(f'Message: {data.get("message")}')
    
    if data.get('data') and data.get('data').get('stats'):
        stats = data['data']['stats']
        print(f'\nSync Statistics:')
        print(f'  New projects: {stats.get("new_projects", 0)}')
        print(f'  Updated projects: {stats.get("updated_projects", 0)}')
        print(f'  New leads: {stats.get("new_leads", 0)}')
        print(f'  Updated leads: {stats.get("updated_leads", 0)}')
        print(f'  Total opportunities fetched: {stats.get("total_opportunities", 0)}')
        print(f'  Pages fetched: {stats.get("fetched_pages", 0)}')
        print(f'  Fetch truncated: {stats.get("fetch_truncated", False)}')
        print(f'  Duration: {stats.get("duration_ms", 0)}ms')
        print(f'  Errors: {stats.get("errors_count", 0)}')
        
        print('\n✅ BuildingConnected data sync completed successfully!')
except Exception as e:
    print(f'Error: {e}')
    import traceback
    traceback.print_exc()
