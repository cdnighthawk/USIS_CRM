import sys
sys.path.insert(0, '.')
from utils.db import get_db_connection

conn = get_db_connection()
cursor = conn.cursor()

# Check updated proposal_total values
cursor.execute('''
SELECT COUNT(*) as total,
       COUNT(CASE WHEN proposal_total IS NOT NULL AND proposal_total > 0 THEN 1 END) as with_value,
       COUNT(CASE WHEN proposal_total IS NULL THEN 1 END) as null_total
FROM projects 
WHERE source='building_connected' 
  AND submission_state='SUBMITTED'
  AND is_archived=false
''')

result = cursor.fetchone()
print('Submitted BC jobs with proposal data:')
print(f'  Total: {result[0]}')
print(f'  With proposal_total: {result[1]}')
print(f'  Still NULL: {result[2]}')

# Show top 15 submitted jobs
cursor.execute('''
SELECT project_name, proposal_total, proposal_bid_id
FROM projects 
WHERE source='building_connected' 
  AND submission_state='SUBMITTED'
  AND is_archived=false
ORDER BY proposal_total DESC NULLS LAST
LIMIT 15
''')

print('\nTop 15 submitted jobs by proposal amount:')
for row in cursor.fetchall():
    if row[1]:
        print(f'  ${row[1]:,.2f} - {row[0][:60]}')
    else:
        print(f'  N/A - {row[0][:60]}')

# Check overall BC data stats
cursor.execute('''
SELECT submission_state, COUNT(*) as count
FROM projects 
WHERE source='building_connected'
GROUP BY submission_state
ORDER BY count DESC
''')

print('\nBuilding Connected projects by submission state:')
for state, count in cursor.fetchall():
    state_label = state or "NULL"
    print(f'  {state_label:<20} {count}')

# Check total BC records
cursor.execute('SELECT COUNT(*) FROM projects WHERE source=\'building_connected\'')
total_bc = cursor.fetchone()[0]
print(f'\nTotal BuildingConnected records in database: {total_bc}')

cursor.close()
conn.close()
