"""Quick smoke test for the new title extraction logic."""
import sys
sys.path.insert(0, '.')
import psycopg2
from pathlib import Path

# Import the functions we care about
from drawings.routes import _scan_title_block_for_title, _parse_title_block_regex, _extract_text_from_page

conn = psycopg2.connect(dbname='CRM', user='postgres', password='Cosette1!2', host='localhost', port=5432)
cur = conn.cursor()
cur.execute("""
    SELECT id, sheet_number, title, file_path, original_filename
    FROM drawings
    WHERE file_path IS NOT NULL
    ORDER BY RANDOM() LIMIT 60
""")
rows = cur.fetchall()
cur.close(); conn.close()

print(f"Testing {len(rows)} drawings...\n")
ok = bad = skipped = 0
problems = []

for drawing_id, sheet_number, db_title, file_path, orig_fn in rows:
    fp = Path(file_path)
    if not fp.exists():
        skipped += 1
        continue

    # Run new extraction
    text = _extract_text_from_page(fp)
    orig_fn_str = orig_fn or file_path
    result = _parse_title_block_regex(orig_fn_str, text, pdf_path=fp)
    new_title = result.get('sheet_title', '')
    new_sn = result.get('sheet_number', '')
    method = result.get('parse_method', '')

    # Assess quality
    is_bad = (
        new_title == db_title and db_title and (
            ';' in db_title or
            len(db_title) > 80 or
            db_title.startswith(('connections with', 'the ', 'install', 'refer to', 'requests for'))
        )
    )
    is_improved = new_title != db_title

    if is_bad:
        bad += 1
        problems.append(f"STILL BAD  sn={repr(sheet_number)} old={repr(db_title[:50])} new={repr(new_title[:50])} method={method}")
    elif is_improved:
        ok += 1
        problems.append(f"IMPROVED   sn={repr(sheet_number)} old={repr(db_title[:50])} -> new={repr(new_title[:50])} method={method}")
    else:
        ok += 1

print(f"Results: ok/improved={ok}  still_bad={bad}  skipped={skipped}")
print()
for p in problems[:40]:
    print(p)
