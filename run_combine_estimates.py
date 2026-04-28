import requests, json

BASE = 'http://localhost:5000/api'

# Step 1: get duplicates by name
r = requests.get(f'{BASE}/projects/estimates/duplicates-by-name')
data = r.json()
groups = data.get('data', {}).get('groups', [])
print(f'Found {len(groups)} duplicate project name groups:\n')
for g in groups:
    print(f'  "{g["project_name"]}" - {g["project_count"]} records, trades: {g["trades"]}')

if not groups:
    print('Nothing to combine.')
    exit(0)

# Step 2: need a token - get one
login = requests.post(f'{BASE}/auth/login', json={'email': 'admin@usis.com', 'password': 'Admin123!'})
if not login.ok:
    # try alternate creds
    login = requests.post(f'{BASE}/auth/login', json={'email': 'admin@usisgroup.com', 'password': 'Admin123!'})
if not login.ok:
    print(f'\nLogin failed: {login.text}')
    print('Cannot auto-combine without a valid token. Please open the Estimates page and use the Combine button.')
    exit(1)

token = login.json().get('token') or login.json().get('data', {}).get('token')
headers = {'Authorization': f'Bearer {token}'}

print(f'\nCombining {len(groups)} groups...\n')
for g in groups:
    primary_id = min(g['project_ids'])
    resp = requests.post(
        f'{BASE}/projects/estimates/combine-by-name',
        json={'project_name': g['project_name'], 'primary_id': primary_id},
        headers=headers
    )
    result = resp.json()
    if result.get('success'):
        d = result.get('data', {})
        print(f'  ✓ "{g["project_name"]}" — merged {d.get("combined_count")} records into project #{d.get("primary_id")}, trades: {d.get("trades")}')
    else:
        print(f'  ✗ "{g["project_name"]}" — ERROR: {result.get("error")}')

print('\nDone.')
