import sys
import json
sys.path.insert(0, '.')

from bc_polling_service import BCPollingService
import requests

service = BCPollingService()
headers = service.get_bc_headers()

if headers:
    print("Testing BC API direct call...")
    url = 'https://developer.api.autodesk.com/construction/buildingconnected/v2/opportunities?limit=500'
    
    response = requests.get(url, headers=headers, timeout=30)
    print(f"Status: {response.status_code}")
    
    if response.status_code == 200:
        data = response.json()
        print(f"\nResponse keys: {list(data.keys())}")
        
        if 'data' in data:
            print(f"Opportunities in response: {len(data['data'])}")
        
        if 'pagination' in data:
            print(f"Pagination: {data['pagination']}")
            if isinstance(data['pagination'], dict):
                print(f"  nextUrl: {data['pagination'].get('nextUrl', 'None')}")
    else:
        print(f"Error: {response.text}")
else:
    print("No valid BC auth headers")
