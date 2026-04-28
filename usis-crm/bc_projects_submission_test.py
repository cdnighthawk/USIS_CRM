#!/usr/bin/env python3
"""
Test BuildingConnected Projects API for submission state updates
Based on the Autodesk documentation: 
https://aps.autodesk.com/en/docs/buildingconnected/v2/reference/http/buildingconnected-projects-projectId-PATCH/
"""

import json
import requests
from datetime import datetime

def test_projects_submission_updates():
    """Test updating submission states through the Projects API endpoint"""
    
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
        
        print("🚀 Testing BuildingConnected Projects API for Submission Updates")
        print("=" * 70)
        
        # First, let's explore the projects endpoint
        print("\n📋 Step 1: Exploring Projects API")
        print("-" * 40)
        
        projects_url = 'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects'
        
        print(f"🔗 GET {projects_url}")
        response = requests.get(projects_url, headers=headers, timeout=15)
        
        print(f"📊 Status: {response.status_code}")
        if response.status_code == 200:
            projects_data = response.json()
            projects = projects_data.get('data', [])
            print(f"✅ Found {len(projects)} projects")
            
            if projects:
                print("\n📋 Sample Projects:")
                for i, project in enumerate(projects[:3]):
                    attrs = project.get('attributes', {})
                    print(f"   {i+1}. ID: {project.get('id')}")
                    print(f"      Name: {attrs.get('name', 'Unknown')}")
                    print(f"      Status: {attrs.get('status', 'Unknown')}")
                    print(f"      Type: {attrs.get('type', 'Unknown')}")
                    
                    # Check if there's submission state info
                    if 'submissionState' in attrs:
                        print(f"      Submission State: {attrs.get('submissionState')}")
                    
                    print()
        else:
            print(f"❌ Error: {response.text}")
            return
        
        # Step 2: Try to find projects that correspond to our opportunities
        print("\n📋 Step 2: Looking for Project-Opportunity Relationships")
        print("-" * 50)
        
        # Load our opportunities data to compare
        opportunities = load_opportunities_data()
        if not opportunities:
            print("❌ No opportunities data found")
            return
        
        print(f"📊 Loaded {len(opportunities)} opportunities for comparison")
        
        # Look for matching names or IDs
        matches = []
        for project in projects:
            project_name = project.get('attributes', {}).get('name', '').lower()
            project_id = project.get('id')
            
            for opp in opportunities:
                opp_name = opp.get('attributes', {}).get('name', '').lower()
                opp_id = opp.get('id')
                
                # Check for name similarity or ID relationship
                if project_name in opp_name or opp_name in project_name:
                    matches.append({
                        'project': project,
                        'opportunity': opp,
                        'match_type': 'name'
                    })
                    break
                elif project_id == opp_id:
                    matches.append({
                        'project': project,
                        'opportunity': opp,
                        'match_type': 'id'
                    })
                    break
        
        print(f"🔍 Found {len(matches)} project-opportunity matches")
        
        if matches:
            print("\n📋 Project-Opportunity Matches:")
            for i, match in enumerate(matches[:3]):
                project = match['project']
                opp = match['opportunity']
                print(f"   {i+1}. Match Type: {match['match_type']}")
                print(f"      Project ID: {project.get('id')}")
                print(f"      Project Name: {project.get('attributes', {}).get('name')}")
                print(f"      Opportunity ID: {opp.get('id')}")
                print(f"      Opportunity State: {opp.get('attributes', {}).get('submissionState')}")
                print()
        
        # Step 3: Test PATCH on a project
        print("\n📋 Step 3: Testing Project PATCH Updates")
        print("-" * 40)
        
        if projects:
            test_project = projects[0]
            project_id = test_project.get('id')
            
            print(f"🎯 Testing PATCH on project: {project_id}")
            print(f"   Name: {test_project.get('attributes', {}).get('name')}")
            
            # Try different PATCH approaches
            patch_tests = [
                {
                    'name': 'Update Submission State (Direct)',
                    'url': f'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects/{project_id}',
                    'data': {
                        'data': {
                            'type': 'projects',
                            'id': project_id,
                            'attributes': {
                                'submissionState': 'WILL_SUBMIT'
                            }
                        }
                    }
                },
                {
                    'name': 'Update Project Status',
                    'url': f'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects/{project_id}',
                    'data': {
                        'data': {
                            'type': 'projects',
                            'id': project_id,
                            'attributes': {
                                'status': 'active'
                            }
                        }
                    }
                },
                {
                    'name': 'Update Project Metadata',
                    'url': f'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects/{project_id}',
                    'data': {
                        'data': {
                            'type': 'projects',
                            'id': project_id,
                            'attributes': {
                                'additionalInfo': 'Updated from CRM - testing project API'
                            }
                        }
                    }
                }
            ]
            
            for test in patch_tests:
                print(f"\n🔧 {test['name']}")
                print(f"   URL: {test['url']}")
                print(f"   Data: {json.dumps(test['data'], indent=2)}")
                
                try:
                    response = requests.patch(
                        test['url'],
                        headers=headers,
                        json=test['data'],
                        timeout=15
                    )
                    
                    print(f"   📊 Status: {response.status_code}")
                    print(f"   📝 Response: {response.text}")
                    
                    if response.status_code in [200, 201, 204]:
                        print(f"   ✅ SUCCESS!")
                    else:
                        print(f"   ❌ Failed")
                    
                except Exception as e:
                    print(f"   ❌ Error: {str(e)}")
                
                print("   " + "-" * 30)
        
        # Step 4: Test alternative project endpoints
        print("\n📋 Step 4: Testing Alternative Project Endpoints")
        print("-" * 50)
        
        if projects:
            project_id = projects[0].get('id')
            
            alternative_endpoints = [
                f'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects/{project_id}/bids',
                f'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects/{project_id}/submissions',
                f'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects/{project_id}/status',
                f'https://developer.api.autodesk.com/construction/buildingconnected/v2/projects/{project_id}/actions'
            ]
            
            for endpoint in alternative_endpoints:
                print(f"\n🔗 Testing: {endpoint}")
                
                # Test GET first
                try:
                    response = requests.get(endpoint, headers=headers, timeout=10)
                    print(f"   GET Status: {response.status_code}")
                    if response.status_code == 200:
                        data = response.json()
                        print(f"   GET Data: {len(data.get('data', []))} items")
                    else:
                        print(f"   GET Response: {response.text[:100]}...")
                except Exception as e:
                    print(f"   GET Error: {str(e)}")
                
                # Test OPTIONS
                try:
                    options_response = requests.options(endpoint, headers=headers, timeout=10)
                    print(f"   OPTIONS Status: {options_response.status_code}")
                    allowed_methods = options_response.headers.get('Allow', 'Not specified')
                    print(f"   Allowed Methods: {allowed_methods}")
                except Exception as e:
                    print(f"   OPTIONS Error: {str(e)}")
        
        print("\n" + "=" * 70)
        print("🎯 PROJECTS API SUBMISSION TEST SUMMARY")
        print("=" * 70)
        print("✅ Explored Projects API endpoint")
        print("🔍 Analyzed project-opportunity relationships")
        print("🧪 Tested PATCH operations on projects")
        print("📡 Investigated alternative project endpoints")
        print("=" * 70)
        
    except Exception as e:
        print(f"❌ Error: {str(e)}")

def load_opportunities_data():
    """Load opportunities data for comparison"""
    import glob
    import os
    
    # Try to load the most recent opportunities file
    pattern = "bc_opportunities_*.json"
    files = glob.glob(pattern)
    
    if not files:
        return None
    
    # Get the file with the most data
    files_with_size = [(f, os.path.getsize(f)) for f in files if os.path.getsize(f) > 1000]
    
    if not files_with_size:
        return None
    
    filename = max(files_with_size, key=lambda x: x[1])[0]
    
    try:
        with open(filename, 'r') as f:
            data = json.load(f)
        
        # Handle different data formats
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
    test_projects_submission_updates()
