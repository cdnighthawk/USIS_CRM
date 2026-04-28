import sys
import os
sys.path.insert(0, r'D:\CRM-New\usis-crm\backend')
os.chdir(r'D:\CRM-New\usis-crm\backend')

# Set environment
os.environ['FLASK_ENV'] = 'development'

print("=" * 60)
print("Starting Flask app with better error handling")
print("=" * 60)

try:
    from app import app
    print("\n✓ App imported successfully")
    print(f"✓ Registered routes: {len(list(app.url_map.iter_rules()))}")
    
    print("\nStarting server...")
    print("Press Ctrl+C to stop\n")
    
    # Run server
    app.run(
        host='0.0.0.0',
        port=5000,
        debug=False,
        threaded=True,
        use_reloader=False
    )
    
except KeyboardInterrupt:
    print("\n\nServer stopped by user")
except Exception as e:
    print(f"\n✗ ERROR: {e}")
    print("\nTraceback:")
    import traceback
    traceback.print_exc()
