#!/usr/bin/env python3
"""
BuildingConnected Integration Setup Script
Helps configure and test the BC integration system
"""

import os
import json
import sys
from pathlib import Path

def setup_environment():
    """Setup environment variables for BC integration"""
    print("🔧 BuildingConnected Integration Setup")
    print("=" * 50)
    
    # Database configuration
    print("\n📊 Database Configuration:")
    db_host = input("Database Host [localhost]: ").strip() or "localhost"
    db_port = input("Database Port [5432]: ").strip() or "5432"
    db_name = input("Database Name [crmdb]: ").strip() or "crmdb"
    db_user = input("Database User [postgres]: ").strip() or "postgres"
    db_password = input("Database Password: ").strip()
    
    if not db_password:
        print("⚠️ Warning: No database password provided")
    
    # Email configuration (optional)
    print("\n📧 Email Alert Configuration (Optional - press Enter to skip):")
    smtp_server = input("SMTP Server [smtp.gmail.com]: ").strip() or "smtp.gmail.com"
    smtp_port = input("SMTP Port [587]: ").strip() or "587"
    smtp_user = input("SMTP Username: ").strip()
    smtp_password = input("SMTP Password: ").strip()
    alert_emails = input("Alert Email Addresses (comma-separated): ").strip()
    
    # Create environment variables script
    env_script = f"""# BuildingConnected Integration Environment Variables
# Database Configuration
$env:DB_HOST="{db_host}"
$env:DB_PORT="{db_port}"
$env:DB_NAME="{db_name}"
$env:DB_USER="{db_user}"
$env:DB_PASSWORD="{db_password}"

# Email Configuration (Optional)
$env:SMTP_SERVER="{smtp_server}"
$env:SMTP_PORT="{smtp_port}"
$env:SMTP_USER="{smtp_user}"
$env:SMTP_PASSWORD="{smtp_password}"
$env:ALERT_EMAILS="{alert_emails}"

Write-Host "✅ BuildingConnected Integration environment variables set"
Write-Host "🚀 You can now run: python bc_polling_service.py"
"""
    
    with open("setup_env.ps1", "w") as f:
        f.write(env_script)
    
    print(f"\n✅ Created setup_env.ps1")
    print("🚀 Run this in PowerShell: .\\setup_env.ps1")
    print("📋 Then test with: python bc_polling_service.py health")

def check_bc_token():
    """Check BuildingConnected token file"""
    print("\n🔐 Checking BuildingConnected Token:")
    
    token_file = Path("bc_token.json")
    if token_file.exists():
        try:
            with open(token_file, 'r') as f:
                token_data = json.load(f)
            
            print("✅ bc_token.json found")
            print(f"📄 Token Type: {token_data.get('token_type', 'Unknown')}")
            
            if 'expires_at' in token_data:
                print(f"⏰ Expires At: {token_data['expires_at']}")
            else:
                print("⚠️ No expiration info in token")
            
            if 'access_token' in token_data:
                token_preview = token_data['access_token'][:10] + "..." if len(token_data['access_token']) > 10 else token_data['access_token']
                print(f"🔑 Token Preview: {token_preview}")
            
        except Exception as e:
            print(f"❌ Error reading bc_token.json: {e}")
    else:
        print("❌ bc_token.json not found")
        print("📋 You need to create this file with your BuildingConnected API credentials")
        
        sample_token = {
            "access_token": "your_access_token_here",
            "token_type": "Bearer",
            "expires_at": "2025-08-14T12:00:00Z"
        }
        
        create_sample = input("\n📝 Create sample bc_token.json? (y/N): ").strip().lower()
        if create_sample == 'y':
            with open("bc_token.json", "w") as f:
                json.dump(sample_token, f, indent=2)
            print("✅ Created sample bc_token.json - update with your actual credentials")

def check_dependencies():
    """Check required Python packages"""
    print("\n📦 Checking Dependencies:")
    
    required_packages = [
        'psycopg2-binary',
        'requests',
        'schedule',
        'flask'
    ]
    
    missing_packages = []
    
    for package in required_packages:
        try:
            if package == 'psycopg2-binary':
                import psycopg2
            else:
                __import__(package)
            print(f"✅ {package}")
        except ImportError:
            print(f"❌ {package}")
            missing_packages.append(package)
    
    if missing_packages:
        print(f"\n📋 Install missing packages:")
        print(f"pip install {' '.join(missing_packages)}")
    else:
        print("\n✅ All dependencies installed")

def run_system_test():
    """Run basic system tests"""
    print("\n🧪 Running System Tests:")
    
    try:
        # Test error logger
        print("Testing error logger...")
        from bc_error_logger import check_service_health, get_session_summary
        
        health = check_service_health()
        print(f"📊 Health Status: {health.get('overall_status', 'unknown')}")
        
        session = get_session_summary()
        print(f"📋 Session Operations: {session.get('total_operations', 0)}")
        
        print("✅ Error logger working")
        
    except Exception as e:
        print(f"❌ Error logger test failed: {e}")
    
    try:
        # Test database schema
        print("Testing database connection...")
        import psycopg2
        
        db_config = {
            "host": os.getenv('DB_HOST', 'localhost'),
            "port": os.getenv('DB_PORT', 5432),
            "database": os.getenv('DB_NAME', 'crmdb'),
            "user": os.getenv('DB_USER', 'postgres'),
            "password": os.getenv('DB_PASSWORD', 'password')
        }
        
        conn = psycopg2.connect(**db_config)
        cursor = conn.cursor()
        
        # Check if BC tables exist
        cursor.execute("""
            SELECT table_name FROM information_schema.tables 
            WHERE table_schema = 'public' AND table_name LIKE 'bc_%'
        """)
        
        bc_tables = [row[0] for row in cursor.fetchall()]
        print(f"📊 BC Tables Found: {len(bc_tables)}")
        for table in bc_tables:
            print(f"  - {table}")
        
        conn.close()
        print("✅ Database connection working")
        
    except Exception as e:
        print(f"❌ Database test failed: {e}")

def main():
    """Main setup function"""
    if len(sys.argv) > 1:
        command = sys.argv[1]
        
        if command == 'env':
            setup_environment()
        elif command == 'token':
            check_bc_token()
        elif command == 'deps':
            check_dependencies()
        elif command == 'test':
            run_system_test()
        elif command == 'all':
            check_dependencies()
            setup_environment()
            check_bc_token()
            run_system_test()
        else:
            print("Usage: python setup_bc_integration.py [env|token|deps|test|all]")
    else:
        # Run full setup
        print("🔧 BuildingConnected Integration Full Setup")
        print("=" * 50)
        
        check_dependencies()
        setup_environment()
        check_bc_token()
        
        print("\n🎉 Setup Complete!")
        print("📋 Next Steps:")
        print("1. Run: .\\setup_env.ps1")
        print("2. Test: python bc_polling_service.py health")
        print("3. Start: python bc_polling_service.py")

if __name__ == "__main__":
    main()
