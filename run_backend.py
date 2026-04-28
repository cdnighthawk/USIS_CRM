#!/usr/bin/env python
import sys
import os
import time

# Set up path
sys.path.insert(0, r'D:\CRM-New\usis-crm\backend')
os.chdir(r'D:\CRM-New\usis-crm\backend')

try:
    print("[INFO] Importing Flask app...")
    from app import app
    print("[INFO] Flask app imported successfully")
    
    port = 5000
    print(f"[INFO] Starting server on port {port}...")
    
    # Keep the process alive
    app.run(
        host='0.0.0.0',
        port=port,
        debug=False,
        threaded=True,
        use_reloader=False
    )
    
except Exception as e:
    print(f"[ERROR] {e}")
    import traceback
    traceback.print_exc()
    sys.exit(1)
