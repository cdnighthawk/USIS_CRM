import sys
sys.path.insert(0, '.')
from utils.db import get_db_connection

conn = get_db_connection()
cursor = conn.cursor()

# Get leads breakdown
cursor.execute('''
SELECT submission_state, COUNT(*) as count
FROM leads 
WHERE source='building_connected'
GROUP BY submission_state
ORDER BY count DESC
''')

print('BC data in LEADS table:')
for state, count in cursor.fetchall():
    print(f'  {state or "NULL":<20} | {count}')

# Projects summary
cursor.execute('''
SELECT COUNT(*) FROM projects WHERE source='building_connected'
''')
projects_count = cursor.fetchone()[0]

# Leads summary
cursor.execute('''
SELECT COUNT(*) FROM leads WHERE source='building_connected'
''')
leads_count = cursor.fetchone()[0]

print(f'\nSummary:')
print(f'  BC Projects: {projects_count}')
print(f'  BC Leads: {leads_count}')
print(f'  Total BC Records: {projects_count + leads_count}')

cursor.close()
conn.close()
