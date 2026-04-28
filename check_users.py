#!/usr/bin/env python3

import psycopg2
import os
from dotenv import load_dotenv

load_dotenv()

try:
    # First try the database from the .env file
    conn = psycopg2.connect(
        host='localhost',
        database='crm_active',
        user='postgres',
        password='Cosette1!2'
    )
    cur = conn.cursor()
    
    # Check if users table exists
    cur.execute("""
        SELECT EXISTS (
            SELECT FROM information_schema.tables 
            WHERE table_name = 'users'
        );
    """)
    table_exists = cur.fetchone()[0]
    print(f'Users table exists in crm_active: {table_exists}')
    
    if table_exists:
        cur.execute('SELECT COUNT(*) FROM users;')
        user_count = cur.fetchone()[0]
        print(f'Number of users: {user_count}')
        
        cur.execute('SELECT email, full_name FROM users LIMIT 5;')
        users = cur.fetchall()
        print(f'Sample users: {users}')
    else:
        print("Users table does not exist in crm_active database")
    
    cur.close()
    conn.close()
    
except Exception as e:
    print(f'Error connecting to crm_active: {e}')
    
    # Try the CRM database that auth routes expect
    try:
        conn2 = psycopg2.connect(
            host='localhost',
            database='CRM',
            user='postgres',
            password='Cosette1!2'
        )
        cur2 = conn2.cursor()
        
        # Check if users table exists
        cur2.execute("""
            SELECT EXISTS (
                SELECT FROM information_schema.tables 
                WHERE table_name = 'users'
            );
        """)
        table_exists = cur2.fetchone()[0]
        print(f'Users table exists in CRM: {table_exists}')
        
        if table_exists:
            cur2.execute('SELECT COUNT(*) FROM users;')
            user_count = cur2.fetchone()[0]
            print(f'Number of users in CRM: {user_count}')
            
            cur2.execute('SELECT email, full_name FROM users LIMIT 5;')
            users = cur2.fetchall()
            print(f'Sample users in CRM: {users}')
        
        cur2.close()
        conn2.close()
        
    except Exception as e2:
        print(f'Error connecting to CRM database: {e2}')