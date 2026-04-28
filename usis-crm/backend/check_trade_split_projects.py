import sys
sys.path.insert(0, '.')
from utils.db import get_db_connection

conn = get_db_connection()
cur = conn.cursor()

cur.execute("""
SELECT LOWER(TRIM(project_name)) AS norm_name,
       COUNT(*) AS row_count,
       COUNT(DISTINCT COALESCE(trade,'')) AS distinct_trades,
       ARRAY_AGG(DISTINCT COALESCE(trade,'')) AS trades
FROM projects
WHERE source='building_connected'
  AND project_stage='estimates'
  AND is_archived=false
GROUP BY LOWER(TRIM(project_name))
HAVING COUNT(*) > 1
ORDER BY row_count DESC
LIMIT 20
""")
rows = cur.fetchall()
print('duplicate estimate names:', len(rows))
for r in rows:
    print('\nname=', r[0])
    print('rows=', r[1], 'distinct_trades=', r[2])
    print('trades=', r[3])

cur.close()
conn.close()
