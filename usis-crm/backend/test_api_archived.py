import requests

# Get a sample of estimates
response = requests.get('http://localhost:5000/api/projects?stage=estimates&limit=3')
data = response.json()

if data['data']:
    print('Sample estimates API response:')
    for p in data['data'][:2]:
        name = p.get('project_name', 'N/A')
        archived = p.get('is_archived')
        state = p.get('submission_state')
        print(f'  {name[:50]:<50}')
        print(f'    is_archived: {archived}')
        print(f'    submission_state: {state}')
        print()
