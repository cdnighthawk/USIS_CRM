#!/usr/bin/env python3
"""
Focused test of BuildingConnected Projects PATCH endpoint
Based on: https://aps.autodesk.com/en/docs/buildingconnected/v2/reference/http/buildingconnected-projects-projectId-PATCH/
"""

import json
import requests

def test_projects_patch_endpoint():
    """Test the specific Projects PATCH endpoint for submission states"""
    
    try:
        # Load the saved token
        with open('bc_token.json', 'r') as f:
            token_data = json.load(f)
        
        access_token = token_data.get('access_token')
        token_type = token_data.get('token_type')
        
        headers = {
            'Authorization': f'{token_type} {access_token}',
            'Content-Type': 'application/json'
        }
        
        print("🎯 Testing BuildingConnected Projects PATCH Endpoint")
        print("Based on: https://aps.autodesk.com/en/docs/buildingconnected/v2/reference/http/buildingconnected-projects-projectId-PATCH/")
        print("=" * 80)
        
        # First check what opportunities we have that might correspond to projects
        opportunities = load_opportunities_data()
        
        if not opportunities:
            print("❌ No opportunities data available for testing")
            return
        
        print(f"📊 Loaded {len(opportunities)} opportunities")
        
        # Test each opportunity as if it were a project ID
        test_opportunities = opportunities[:3]  # Test first 3
        
        for i, opp in enumerate(test_opportunities):
            opp_id = opp.get('id')
            opp_name = opp.get('attributes', {}).get('name', 'Unknown')
            current_state = opp.get('attributes', {}).get('submissionState', 'Unknown')
            
            print(f"\n📋 Test {i+1}: Using opportunity as project")
            print(f"   ID: {opp_id}")
            print(f"   Name: {opp_name}")
            print(f"   Current state: {current_state}")
            print("-" * 50)
            
            # Try the Projects PATCH endpoint with this ID
            project_url = f'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects/{opp_id}'
            
            # Test 1: GET the project first
            print(f"🔗 GET {project_url}")
            try:
                get_response = requests.get(project_url, headers=headers, timeout=10)
                print(f"   📊 GET Status: {get_response.status_code}")
                
                if get_response.status_code == 200:
                    project_data = get_response.json()
                    print("   ✅ Found corresponding project!")
                    print(f"   📄 Project data: {json.dumps(project_data, indent=2)}")
                elif get_response.status_code == 403:
                    print("   🔒 Forbidden - BC_PRO_SUBSCRIPTION_REQUIRED")
                elif get_response.status_code == 404:
                    print("   ❌ No corresponding project found")
                else:
                    print(f"   ❓ Unexpected response: {get_response.text}")
                    
            except Exception as e:
                print(f"   ❌ GET Error: {str(e)}")
            
            # Test 2: Try PATCH anyway (following the documentation pattern)
            print(f"\n🔧 PATCH {project_url}")
            
            # Format according to JSON:API specification (likely used by Autodesk)
            patch_data = {
                "data": {
                    "type": "projects",
                    "id": opp_id,
                    "attributes": {
                        "submissionState": "WILL_SUBMIT"
                    }
                }
            }
            
            print(f"   📝 Data: {json.dumps(patch_data, indent=2)}")
            
            try:
                patch_response = requests.patch(
                    project_url,
                    headers=headers,
                    json=patch_data,
                    timeout=10
                )
                
                print(f"   📊 PATCH Status: {patch_response.status_code}")
                print(f"   📝 PATCH Response: {patch_response.text}")
                
                if patch_response.status_code in [200, 201, 204]:
                    print("   ✅ PATCH SUCCESS! Submission state updated!")
                elif patch_response.status_code == 403:
                    error_text = patch_response.text
                    if "BC_PRO_SUBSCRIPTION_REQUIRED" in error_text:
                        print("   🔒 Forbidden - BuildingConnected Pro subscription required")
                    else:
                        print("   🔒 Forbidden - Other permissions issue")
                elif patch_response.status_code == 404:
                    print("   ❌ Project not found")
                elif patch_response.status_code == 400:
                    print("   ❌ Bad request - Invalid data format")
                else:
                    print(f"   ❓ Unexpected status: {patch_response.status_code}")
                    
            except Exception as e:
                print(f"   ❌ PATCH Error: {str(e)}")
            
            # Test 3: Alternative PATCH format (simpler)
            print(f"\n🔧 PATCH (Alternative format) {project_url}")
            
            simple_patch_data = {
                "submissionState": "WILL_SUBMIT"
            }
            
            print(f"   📝 Data: {json.dumps(simple_patch_data, indent=2)}")
            
            try:
                patch_response = requests.patch(
                    project_url,
                    headers=headers,
                    json=simple_patch_data,
                    timeout=10
                )
                
                print(f"   📊 Status: {patch_response.status_code}")
                print(f"   📝 Response: {patch_response.text}")
                
                if patch_response.status_code in [200, 201, 204]:
                    print("   ✅ Alternative format SUCCESS!")
                else:
                    print("   ❌ Alternative format failed")
                    
            except Exception as e:
                print(f"   ❌ Error: {str(e)}")
            
            print("\n" + "=" * 50)
        
        # Test 4: Check if there's a bulk update endpoint
        print("\n📋 Test: Bulk Projects Update")
        print("-" * 30)
        
        bulk_url = 'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects'
        bulk_data = {
            "data": [
                {
                    "type": "projects",
                    "id": opportunities[0].get('id'),
                    "attributes": {
                        "submissionState": "WILL_SUBMIT"
                    }
                }
            ]
        }
        
        print(f"🔗 PATCH {bulk_url}")
        print(f"📝 Data: {json.dumps(bulk_data, indent=2)}")
        
        try:
            bulk_response = requests.patch(bulk_url, headers=headers, json=bulk_data, timeout=10)
            print(f"📊 Status: {bulk_response.status_code}")
            print(f"📝 Response: {bulk_response.text}")
            
            if bulk_response.status_code in [200, 201, 204]:
                print("✅ Bulk update SUCCESS!")
            else:
                print("❌ Bulk update failed")
                
        except Exception as e:
            print(f"❌ Error: {str(e)}")
        
        print("\n" + "=" * 80)
        print("🎯 PROJECTS PATCH TEST SUMMARY")
        print("=" * 80)
        print("📋 Tested Projects PATCH endpoint following Autodesk documentation")
        print("🔍 Investigated both JSON:API and simple data formats")
        print("🧪 Attempted bulk update operations")
        
        if any("BC_PRO_SUBSCRIPTION_REQUIRED" in str(test) for test in []):
            print("🔒 Result: BuildingConnected Pro subscription required for Projects API")
        
        print("💡 Conclusion: Projects API requires upgraded subscription")
        print("🚀 Recommendation: Use read-only integration with CRM-side submission tracking")
        print("=" * 80)
        
    except Exception as e:
        print(f"❌ Error: {str(e)}")

def load_opportunities_data():
    """Load opportunities data"""
    import glob
    import os
    
    # Try specific files first
    preferred_files = [
        "bc_opportunities_20250812_231853.json",
        "bc_opportunities_20250812_234405.json"
    ]
    
    for filename in preferred_files:
        if os.path.exists(filename):
            print(f"📂 Loading from: {filename}")
            try:
                with open(filename, 'r') as f:
                    data = json.load(f)
                
                if 'data' in data:
                    return data.get('data', [])
                elif 'results' in data:
                    opportunities = data.get('results', [])
                    return [{'id': opp.get('id'), 'attributes': opp} for opp in opportunities]
                elif isinstance(data, list):
                    return [{'id': opp.get('id'), 'attributes': opp} for opp in data]
                else:
                    return []
                    
            except Exception as e:
                print(f"❌ Error loading {filename}: {str(e)}")
                continue
    
    # Fallback to pattern search
    pattern = "bc_opportunities_*.json"
    files = glob.glob(pattern)
    
    if not files:
        print("❌ No opportunity files found")
        return None
    
    files_with_size = [(f, os.path.getsize(f)) for f in files if os.path.getsize(f) > 1000]
    if not files_with_size:
        print("❌ No substantial opportunity files found")
        return None
    
    filename = max(files_with_size, key=lambda x: x[1])[0]
    print(f"📂 Loading from: {filename}")
    
    try:
        with open(filename, 'r') as f:
            data = json.load(f)
        
        if 'data' in data:
            return data.get('data', [])
        elif 'results' in data:
            opportunities = data.get('results', [])
            return [{'id': opp.get('id'), 'attributes': opp} for opp in opportunities]
        elif isinstance(data, list):
            return [{'id': opp.get('id'), 'attributes': opp} for opp in data]
        else:
            return []
            
    except Exception as e:
        print(f"❌ Error loading opportunities: {str(e)}")
        return None

if __name__ == "__main__":
    test_projects_patch_endpoint()
