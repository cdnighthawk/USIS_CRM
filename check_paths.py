import sys
sys.path.insert(0, 'usis-crm/backend')
from utils.db import get_db_connection
conn = get_db_connection()
cur = conn.cursor()
cur.execute("SELECT id, sheet_number, title, file_path FROM drawings WHERE file_path IS NOT NULL ORDER BY id DESC LIMIT 10")
for r in cur.fetchall():
    print(r[0], r[1], repr(r[2]), repr(r[3]))
cur.close()
conn.close()
