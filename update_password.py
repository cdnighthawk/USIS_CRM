#!/usr/bin/env python3

import psycopg2
from werkzeug.security import generate_password_hash, check_password_hash

try:
    # Connect to CRM database
    conn = psycopg2.connect(
        host='localhost',
        database='CRM',
        user='postgres',
        password='Cosette1!2'
    )
    cur = conn.cursor()
    
    # Get current user password hash
    cur.execute("SELECT password_hash FROM users WHERE email = %s", ('charles@gousis.com',))
    result = cur.fetchone()
    if result:
        stored_hash = result[0]
        print(f"Current password hash: {stored_hash}")
        
        # Test if current password works
        if check_password_hash(stored_hash, 'password123'):
            print("Current password 'password123' works!")
        else:
            print("Current password doesn't work, updating...")
            # Update with correct hash
            new_hash = generate_password_hash('password123')
            cur.execute("UPDATE users SET password_hash = %s WHERE email = %s", 
                       (new_hash, 'charles@gousis.com'))
            conn.commit()
            print(f"Updated password hash to: {new_hash}")
    else:
        print("User not found!")
    
    cur.close()
    conn.close()
    
except Exception as e:
    print(f'Error: {e}')