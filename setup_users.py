#!/usr/bin/env python3

import psycopg2
from werkzeug.security import generate_password_hash
from datetime import datetime

try:
    # Connect to CRM database
    conn = psycopg2.connect(
        host='localhost',
        database='CRM',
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
    print(f'Users table exists in CRM: {table_exists}')
    
    if not table_exists:
        # Create users table
        cur.execute("""
            CREATE TABLE users (
                id SERIAL PRIMARY KEY,
                email VARCHAR(255) UNIQUE NOT NULL,
                password_hash VARCHAR(255) NOT NULL,
                full_name VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """)
        print("Created users table")
    
    # Check if test user exists
    cur.execute("SELECT COUNT(*) FROM users WHERE email = %s", ('charles@gousis.com',))
    user_exists = cur.fetchone()[0]
    
    if user_exists == 0:
        # Create test user
        hashed_password = generate_password_hash('password123')
        cur.execute(
            '''INSERT INTO users (email, password_hash, full_name, created_at, updated_at)
               VALUES (%s, %s, %s, %s, %s)''',
            ('charles@gousis.com', hashed_password, 'Charles Gousis', datetime.utcnow(), datetime.utcnow())
        )
        print("Created test user: charles@gousis.com / password123")
    else:
        print("Test user charles@gousis.com already exists")
    
    # Show all users
    cur.execute('SELECT id, email, full_name FROM users;')
    users = cur.fetchall()
    print(f'All users: {users}')
    
    conn.commit()
    cur.close()
    conn.close()
    print("Database setup complete!")
    
except Exception as e:
    print(f'Error: {e}')