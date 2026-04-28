import sys
sys.path.insert(0, 'D:\\CRM-New\\usis-crm\\backend')

from app import app

client = app.test_client()
response = client.get('/api/job-cost-codes/applicable/73')
print(f'Status: {response.status_code}')

data = response.get_json()
print(f'Count: {data.get("count", "N/A")}')
print(f'Trades: {data.get("trades", [])}')
if data.get('data') and len(data['data']) > 0:
    print(f'First code: {data["data"][0]["title"]}')
    print(f'Total codes returned: {len(data["data"])}')
