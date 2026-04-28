import sys; sys.path.insert(0, '.')
from utils.db import get_db_connection
conn = get_db_connection()
cur = conn.cursor()
cur.execute("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND (table_name LIKE '%agent%' OR table_name LIKE '%chat%' OR table_name LIKE '%conver%' OR table_name LIKE '%session%')")
print(cur.fetchall())
cur.close(); conn.close()
