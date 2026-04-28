import requests
import json

url = 'http://localhost:5000/api/projects?stage=estimates&limit=5'

try:
    response = requests.get(url)
    data = response.json()
    
    print(f'Status: {response.status_code}')
    total = len(data.get('data', []))
    print(f'Total projects returned: {total}')
    
    # Find and show a submitted job
    for p in data.get('data', []):
        if p.get('submission_state') == 'SUBMITTED':
            print(f'\nSubmitted job example:')
            print(f'  name: {p.get("project_name")}')
            print(f'  proposal_total: {repr(p.get("proposal_total"))}')
            print(f'  type: {type(p.get("proposal_total")).__name__}')
            
            # Show first submitted job with data
            if p.get('proposal_total') is not None:
                print(f'\nExample with value:')
                print(f'  name: {p.get("project_name")}')
                print(f'  proposal_total: {p.get("proposal_total")}')
                break
except Exception as e:
    print(f'Error: {e}')
    import traceback
    traceback.print_exc()
