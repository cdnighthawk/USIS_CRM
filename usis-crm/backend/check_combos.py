import sys
sys.path.insert(0, '.')
from utils.db import get_db_connection

conn=get_db_connection(); cur=conn.cursor()
cur.execute("""
SELECT
  UPPER(COALESCE(submission_state,'')) AS submission_state,
  UPPER(COALESCE(outcome_state,'')) AS outcome_state,
  COUNT(*)
FROM projects
WHERE source='building_connected' AND project_stage='estimates' AND is_archived=false
GROUP BY 1,2
ORDER BY 3 DESC
""")
for row in cur.fetchall():
    print(row)
cur.close(); conn.close()
