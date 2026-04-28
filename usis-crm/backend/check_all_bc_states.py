import sys
sys.path.insert(0, '.')
from utils.db import get_db_connection

conn = get_db_connection()
cursor = conn.cursor()

# Get all distinct submission states
cursor.execute('''
SELECT submission_state, outcome_state, COUNT(*) as count
FROM projects 
WHERE source='building_connected'
GROUP BY submission_state, outcome_state
ORDER BY count DESC
''')

print('All BC opportunities by submission_state and outcome_state:')
total = 0
for sub_state, out_state, count in cursor.fetchall():
    sub = sub_state or "NULL"
    out = out_state or "NULL"
    print(f'  {sub:<20} | {out:<20} | {count}')
    total += count

print(f'\nTotal: {total}')

# Check if maybe some are in "leads" table instead
cursor.execute('''
SELECT COUNT(*) FROM leads WHERE source='building_connected'
''')
leads_count = cursor.fetchone()[0]
print(f'\nBC Leads in leads table: {leads_count}')

cursor.close()
conn.close()
