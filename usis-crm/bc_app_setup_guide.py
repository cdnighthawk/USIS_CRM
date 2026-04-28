#!/usr/bin/env python3
"""
BuildingConnected App Configuration Guide
Complete setup instructions for BC API integration
"""

import os
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

CLIENT_ID = os.getenv('BC_CLIENT_ID')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET')

def print_app_setup_instructions():
    """Print detailed instructions for setting up the BC app"""
    print("🔧 BuildingConnected App Configuration Required")
    print("=" * 50)
    print()
    print("❌ Current Issue:")
    print("   Your BuildingConnected app is not properly configured")
    print("   for OAuth redirect URIs.")
    print()
    print("✅ Solution: Configure Your App in Autodesk Developer Console")
    print()
    print("📝 Step-by-Step Instructions:")
    print()
    print("1. 🌐 Go to Autodesk Developer Portal:")
    print("   https://developer.autodesk.com/")
    print()
    print("2. 🔑 Sign in with your Autodesk account")
    print()
    print("3. 📱 Navigate to your app:")
    print(f"   - Look for app with Client ID: {CLIENT_ID}")
    print("   - Or create a new app if needed")
    print()
    print("4. ⚙️ Configure OAuth Settings:")
    print("   - Go to your app settings")
    print("   - Find 'OAuth' or 'Redirect URIs' section")
    print("   - Add these redirect URIs:")
    print("     • http://localhost:5000/callback")
    print("     • urn:ietf:wg:oauth:2.0:oob")
    print()
    print("5. 🎯 Set API Scopes:")
    print("   - Enable 'data:read' scope")
    print("   - Enable 'data:write' scope")
    print()
    print("6. 💾 Save the configuration")
    print()
    print("7. ⏳ Wait 5-10 minutes for changes to propagate")
    print()
    print("8. 🔄 Try the OAuth flow again")
    print()
    print("🔗 Useful Links:")
    print("   • Autodesk Developer Portal: https://developer.autodesk.com/")
    print("   • BC API Documentation: https://developer.autodesk.com/en/docs/buildingconnected/v2/")
    print()
    print("💡 Alternative: Test with Mock Data First")
    print("   If you want to test the system while setting up OAuth,")
    print("   we can temporarily use mock data to verify everything works.")

def check_app_status():
    """Check current app configuration status"""
    print("\n📊 Current Configuration Status:")
    print(f"   Client ID: {CLIENT_ID[:15]}..." if CLIENT_ID else "   Client ID: ❌ Not configured")
    print(f"   Client Secret: {'✅ Configured' if CLIENT_SECRET else '❌ Not configured'}")
    print("   Redirect URIs: ❌ Not configured (causing OAuth error)")
    print("   API Access: ❌ Pending OAuth authorization")

if __name__ == "__main__":
    print_app_setup_instructions()
    check_app_status()
    
    print("\n" + "=" * 50)
    print("🚀 Next Action:")
    print("1. Complete the app configuration steps above, OR")
    print("2. Reply 'use mock data' to test the system with fake data")
    print("=" * 50)
