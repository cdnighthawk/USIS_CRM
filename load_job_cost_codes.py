import csv
import psycopg2
from psycopg2.extras import execute_batch

# Database connection
conn = psycopg2.connect(
    host='localhost',
    database='CRM',
    user='postgres',
    password='Cosette1!2'
)
cur = conn.cursor()

# Create job_cost_codes table if it doesn't exist
cur.execute('''
    DROP TABLE IF EXISTS job_cost_codes CASCADE;
    CREATE TABLE job_cost_codes (
        id SERIAL PRIMARY KEY,
        code VARCHAR(20) NOT NULL UNIQUE,
        title VARCHAR(255) NOT NULL,
        level INTEGER NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
''')

print("✓ Created job_cost_codes table")

# Read and insert CSV data
csv_file = r'c:\Users\Administrator\Desktop\JobCost Codes.csv'
rows = []

with open(csv_file, 'r', encoding='utf-8-sig') as f:  # utf-8-sig removes BOM
    reader = csv.DictReader(f)
    for row in reader:
        code = row['Code'].strip()
        title = row['Title'].strip()
        level = int(row['Level'])
        if code:  # Skip empty rows
            rows.append((code, title, level))

# Batch insert for efficiency
execute_batch(
    cur,
    'INSERT INTO job_cost_codes (code, title, level) VALUES (%s, %s, %s)',
    rows,
    page_size=100
)

conn.commit()

# Verify
cur.execute('SELECT COUNT(*) FROM job_cost_codes')
count = cur.fetchone()[0]
print(f"✓ Loaded {count} job cost codes")

# Show sample
cur.execute('SELECT code, title, level FROM job_cost_codes LIMIT 5')
print("\nSample data:")
for code, title, level in cur.fetchall():
    print(f"  {code} | {title} | Level {level}")

cur.close()
conn.close()

print("\n✓ Job Cost Codes loaded successfully!")
