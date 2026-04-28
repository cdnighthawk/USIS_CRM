import sys, psycopg2
from pathlib import Path
import fitz

conn = psycopg2.connect(dbname='CRM', user='postgres', password='Cosette1!2', host='localhost', port=5432)
cur = conn.cursor()

# Find drawings with files that actually exist
cur.execute("SELECT id, project_id, sheet_number, title, file_path FROM drawings WHERE file_path IS NOT NULL LIMIT 100")
rows = cur.fetchall()
cur.close(); conn.close()

found = []
for r in rows:
    fpath = Path('storage') / Path(r[4]).relative_to('storage') if r[4].startswith('storage') else Path(r[4])
    if fpath.exists():
        found.append(r + (str(fpath),))
    # Try relative to cwd
    elif Path(r[4]).exists():
        found.append(r + (r[4],))

print(f"Total rows: {len(rows)}, files found: {len(found)}")
if found:
    print("Sample found:")
    for r in found[:5]:
        print(f"  id={r[0]} proj={r[1]} sn={r[2]} title={repr(r[3])} path={r[5]}")
else:
    # Show what paths look like
    print("Sample paths from DB:")
    for r in rows[:5]:
        print(f"  {repr(r[4])}")
    print(f"CWD: {Path('.').resolve()}")
