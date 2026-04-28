#!/usr/bin/env python3

import os
from dotenv import load_dotenv
import psycopg2

# Load environment variables
load_dotenv()

print(f"DB_HOST: {os.getenv('DB_HOST', 'localhost')}")
print(f"DB_NAME: {os.getenv('DB_NAME', 'CRM')}")
print(f"DB_USER: {os.getenv('DB_USER', 'postgres')}")

def get_db_connection():
    return psycopg2.connect(
        host=os.getenv('DB_HOST', 'localhost'),
        database=os.getenv('DB_NAME', 'CRM'),
        user=os.getenv('DB_USER', 'postgres'),
        password=os.getenv('DB_PASSWORD', 'Cosette1!2')
    )

try:
    conn = get_db_connection()
    cur = conn.cursor()
    
    # Check current database name
    cur.execute('SELECT current_database();')
    db_name = cur.fetchone()[0]
    print(f'Connected to database: {db_name}')
    
    # Check if users table exists
    cur.execute("""
        SELECT EXISTS (
            SELECT FROM information_schema.tables 
            WHERE table_name = 'users'
        );
    """)
    table_exists = cur.fetchone()[0]
    print(f'Users table exists: {table_exists}')
    
    if table_exists:
        # Check for test user
        cur.execute("SELECT email, full_name FROM users WHERE email = %s", ('charles@gousis.com',))
        user = cur.fetchone()
        print(f'Test user found: {user}')
    
    cur.close()
    conn.close()
    
except Exception as e:
    print(f'Database connection error: {e}')