#!/usr/bin/env python3
"""
Test script to pull data from the PostgreSQL database
"""

import psycopg2
from dotenv import load_dotenv
import os
import json

# Load environment variables
load_dotenv('usis-crm/.env')

# Database configuration
DB_CONFIG = {
    "dbname": os.getenv('DB_NAME', 'CRM'),
    "user": os.getenv('DB_USER', 'postgres'),
    "password": os.getenv('DB_PASSWORD', 'Cosette1!2'),
    "host": os.getenv('DB_HOST', 'localhost'),
    "port": os.getenv('DB_PORT', '5432'),
}

print("=" * 60)
print("DATABASE CONNECTION TEST")
print("=" * 60)
print(f"\nConnecting to: {DB_CONFIG['host']}:{DB_CONFIG['port']}/{DB_CONFIG['dbname']}")
print(f"User: {DB_CONFIG['user']}\n")

try:
    # Connect to database
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    print("✅ Successfully connected to PostgreSQL!\n")
    
    # Get database info
    cursor.execute("SELECT version();")
    version = cursor.fetchone()
    print(f"Database Version: {version[0]}\n")
    
    # List all tables
    cursor.execute("""
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public'
        ORDER BY table_name;
    """)
    tables = cursor.fetchall()
    print(f"Tables in database ({len(tables)}):")
    for table in tables:
        print(f"  - {table[0]}")
    
    # Get row counts for each table
    print("\n" + "=" * 60)
    print("TABLE ROW COUNTS")
    print("=" * 60)
    
    for table in tables:
        table_name = table[0]
        cursor.execute(f"SELECT COUNT(*) FROM {table_name};")
        count = cursor.fetchone()[0]
        print(f"{table_name}: {count} rows")
    
    # Try to get projects data
    print("\n" + "=" * 60)
    print("SAMPLE PROJECTS DATA")
    print("=" * 60)
    
    # Check if a projects table exists
    cursor.execute("""
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name ILIKE '%project%'
    """)
    project_tables = cursor.fetchall()
    
    if project_tables:
        for proj_table in project_tables:
            table_name = proj_table[0]
            print(f"\nFetching from {table_name}:")
            cursor.execute(f"SELECT * FROM {table_name} LIMIT 5;")
            columns = [desc[0] for desc in cursor.description]
            print(f"Columns: {columns}")
            
            rows = cursor.fetchall()
            print(f"Total records: {cursor.execute(f'SELECT COUNT(*) FROM {table_name};')} ", end="")
            count = cursor.fetchone()
            print(f"({count[0]})")
            
            print("\nFirst 5 records:")
            for i, row in enumerate(rows, 1):
                print(f"  {i}. {row[:3]}...")  # Print first 3 columns
    else:
        print("⚠️  No project tables found. Listing all data:")
        for table in tables[:3]:  # Show first 3 tables
            table_name = table[0]
            print(f"\n{table_name}:")
            cursor.execute(f"SELECT * FROM {table_name} LIMIT 3;")
            for row in cursor.fetchall():
                print(f"  {row}")
    
    cursor.close()
    conn.close()
    
    print("\n" + "=" * 60)
    print("✅ DATABASE TEST COMPLETE - CONNECTION SUCCESSFUL!")
    print("=" * 60)

except Exception as e:
    print(f"❌ Error connecting to database: {e}")
    import traceback
    traceback.print_exc()
