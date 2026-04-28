import sys
sys.path.insert(0, 'D:\\CRM-New\\usis-crm\\backend')

try:
    from app import app
    print("✓ App imported successfully")
    
    # Test login endpoint
    client = app.test_client()
    import json
    body = json.dumps({"email": "charles@gousis.com", "password": "USISAdmin2024!"})
    response = client.post('/api/auth/login', data=body, content_type='application/json')
    print(f"Status: {response.status_code}")
    result = response.get_json()
    print(f"Response: {result}")
    
except Exception as e:
    print(f"✗ Error: {e}")
    import traceback
    traceback.print_exc()
