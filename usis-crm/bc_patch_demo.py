#!/usr/bin/env python3
"""
BuildingConnected PATCH API Demo Script
Demonstrates how the PATCH API will work once write permissions are obtained
"""

import json
from datetime import datetime

def demo_patch_operations():
    """Demonstrate PATCH operations that will work with write permissions"""
    
    print("🎯 BuildingConnected PATCH API Capabilities Demo")
    print("=" * 50)
    print("This demonstrates what will work once you have 'data:write' scope")
    print()
    
    # Sample opportunity data
    sample_opportunity = {
        "id": "689bd3dd9371907f15752bdb",
        "name": "Sample Construction Project",
        "submissionState": "UNDECIDED",
        "workflowBucket": "UNDECIDED_ACTIVE_ORPHAN",
        "dueDate": "2025-09-15T17:00:00.000Z"
    }
    
    print("📋 Sample Opportunity:")
    print(json.dumps(sample_opportunity, indent=2))
    print()
    
    # Demonstrate different PATCH operations
    patch_operations = [
        {
            "name": "Update Submission State to WILL_SUBMIT",
            "description": "Mark opportunity as one you plan to bid on",
            "endpoint": f"/opportunities/{sample_opportunity['id']}",
            "method": "PATCH",
            "payload": {
                "data": {
                    "type": "opportunities",
                    "id": sample_opportunity['id'],
                    "attributes": {
                        "submissionState": "WILL_SUBMIT"
                    }
                }
            },
            "expected_result": {
                "status": 200,
                "updated_fields": ["submissionState", "workflowBucket", "updatedAt"],
                "new_state": "WILL_SUBMIT"
            }
        },
        {
            "name": "Update Submission State to DECLINED",
            "description": "Mark opportunity as declined/not bidding",
            "endpoint": f"/opportunities/{sample_opportunity['id']}",
            "method": "PATCH",
            "payload": {
                "data": {
                    "type": "opportunities",
                    "id": sample_opportunity['id'],
                    "attributes": {
                        "submissionState": "DECLINED"
                    }
                }
            },
            "expected_result": {
                "status": 200,
                "updated_fields": ["submissionState", "workflowBucket", "updatedAt"],
                "new_state": "DECLINED"
            }
        },
        {
            "name": "Add Custom Tags",
            "description": "Add custom tags for internal tracking",
            "endpoint": f"/opportunities/{sample_opportunity['id']}",
            "method": "PATCH",
            "payload": {
                "data": {
                    "type": "opportunities", 
                    "id": sample_opportunity['id'],
                    "attributes": {
                        "customTags": ["CRM-Tracked", "High-Priority", "Q4-2025"]
                    }
                }
            },
            "expected_result": {
                "status": 200,
                "updated_fields": ["customTags", "updatedAt"],
                "new_tags": ["CRM-Tracked", "High-Priority", "Q4-2025"]
            }
        }
    ]
    
    print("🔧 Available PATCH Operations (with write permissions):")
    print("=" * 55)
    
    for i, operation in enumerate(patch_operations, 1):
        print(f"\n{i}. {operation['name']}")
        print(f"   📝 Description: {operation['description']}")
        print(f"   🔗 Endpoint: {operation['endpoint']}")
        print(f"   📊 Method: {operation['method']}")
        print(f"   📄 Payload:")
        print(json.dumps(operation['payload'], indent=6))
        print(f"   ✅ Expected Result:")
        print(f"      - Status: {operation['expected_result']['status']}")
        print(f"      - Updated: {', '.join(operation['expected_result']['updated_fields'])}")
        
        if 'new_state' in operation['expected_result']:
            print(f"      - New State: {operation['expected_result']['new_state']}")
        if 'new_tags' in operation['expected_result']:
            print(f"      - New Tags: {operation['expected_result']['new_tags']}")
    
    print("\n" + "=" * 55)
    print("💡 Integration Workflow Example:")
    print("=" * 55)
    
    workflow_example = """
    1. 🔍 User views opportunity in CRM dashboard
    2. 🎯 User clicks "Mark as Will Submit" button
    3. 🔄 CRM sends PATCH request to BuildingConnected:
       
       PATCH /opportunities/689bd3dd9371907f15752bdb
       {
         "data": {
           "type": "opportunities",
           "id": "689bd3dd9371907f15752bdb", 
           "attributes": {
             "submissionState": "WILL_SUBMIT"
           }
         }
       }
    
    4. ✅ BuildingConnected responds with updated opportunity
    5. 🔄 CRM updates local database with new state
    6. 📊 Dashboard reflects change in real-time
    7. 🔔 Optional: Trigger workflow notifications
    """
    
    print(workflow_example)
    
    print("🚀 Benefits of PATCH Integration:")
    print("- ✅ Real-time bidirectional sync with BuildingConnected")
    print("- ✅ Eliminate manual data entry in BC web interface") 
    print("- ✅ Centralized workflow management in your CRM")
    print("- ✅ Automatic status tracking and reporting")
    print("- ✅ Reduced risk of missed opportunities")
    print()
    
    print("📋 Current Status:")
    print("- ✅ GET operations working (data:read scope)")
    print("- ⏳ PATCH operations ready (need data:write scope)")
    print("- 🔧 All test infrastructure in place")
    print("- 🎯 Ready to go live once permissions obtained")
    print()
    
    print("🔄 To Enable PATCH Operations:")
    print("1. Open the OAuth URL with write scope in your browser")
    print("2. Re-authorize the application with expanded permissions")
    print("3. Run: python bc_opportunities_patch_test.py")
    print("4. Verify PATCH operations work")
    print("5. Integrate into your CRM workflow")

def show_oauth_instructions():
    """Show instructions for getting write permissions"""
    print("\n🔐 OAuth Setup Instructions:")
    print("=" * 35)
    print()
    print("1. 🌐 Open this URL in your browser:")
    print("   https://developer.api.autodesk.com/authentication/v2/authorize?response_type=code&client_id=jgQF5fUkWTLtjAYgipB7iJa1bNkq79xlppWRO1lDVGGex24f&redirect_uri=urn:ietf:wg:oauth:2.0:oob&scope=data:read data:write")
    print()
    print("2. 🔑 Log in to your BuildingConnected account")
    print("3. ✅ Accept the permissions (including WRITE access)")
    print("4. 📝 Copy the authorization code from the result")
    print("5. 🔄 Run: python bc_write_token_exchange.py [CODE]")
    print("6. 🧪 Test: python bc_opportunities_patch_test.py")

def main():
    """Main execution"""
    print(f"⏰ Demo started at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print()
    
    demo_patch_operations()
    show_oauth_instructions()
    
    print(f"\n⏰ Demo completed at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print("\n🎉 BuildingConnected PATCH API is ready for integration!")

if __name__ == "__main__":
    main()
