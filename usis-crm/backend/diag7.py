import sys, psycopg2
from pathlib import Path
import fitz

conn = psycopg2.connect(dbname='CRM', user='postgres', password='Cosette1!2', host='localhost', port=5432)
cur = conn.cursor()
cur.execute("""
    SELECT id, project_id, sheet_number, title, file_path 
    FROM drawings 
    WHERE file_path IS NOT NULL 
    ORDER BY RANDOM() LIMIT 200
""")
rows = cur.fetchall()
cur.close(); conn.close()

BASE = Path('.')

# Pick a mix: some with short/suspicious titles, some good
suspicious = []
for r in rows:
    fp = Path(r[4])
    if not fp.exists(): fp = BASE / fp
    if fp.exists():
        t = r[3] or ''
        # Flag suspicious titles
        if (len(t) < 5 or  # too short
            t == r[4] or   # is the filepath
            ';' in t or    # product reference
            t.lower().startswith(('connections with', 'the ', 'install', 'refer to')) or
            len(t) > 80):  # too long (body text)
            suspicious.append(r + (str(fp),))

print(f"Suspicious titles found: {len(suspicious)}")
print()

# Analyze 4 of them
for drawing_id, proj_id, sheet_number, current_title, file_path, fp in suspicious[:4]:
    print(f"\n{'='*70}")
    print(f"id={drawing_id} proj={proj_id} sn={repr(sheet_number)} title={repr(current_title)}")

    with fitz.open(fp) as doc:
        page = doc.load_page(0)
        rect = page.rect

        # Text first 15 lines
        text = page.get_text('text') or ''
        lines = [l.strip() for l in text.split('\n') if l.strip()]
        print("  FULL TEXT first 15 lines:")
        for i, ln in enumerate(lines[:15]):
            print(f"    [{i:02d}] {repr(ln)}")

        # dict spans
        d = page.get_text('dict') or {}
        spans = []
        for blk in d.get('blocks', []):
            for line in blk.get('lines', []):
                for sp in line.get('spans', []):
                    t = sp.get('text', '').strip()
                    if t:
                        bb = sp.get('bbox', [0,0,0,0])
                        spans.append((round(sp.get('size',0),1), round(bb[1],1), round(bb[0],1), t))
        spans.sort(key=lambda x: -x[0])
        print(f"  TOP 15 SPANS by font size (page {rect.width:.0f}x{rect.height:.0f}):")
        for sz, y, x, t in spans[:15]:
            print(f"    sz={sz:5.1f} y={y:6.1f} x={x:6.1f}  {repr(t[:70])}")

        # Bottom-right corner
        clip = fitz.Rect(rect.width*0.50, rect.height*0.65, rect.width, rect.height)
        dc = page.get_text('dict', clip=clip) or {}
        cspans = []
        for blk in dc.get('blocks', []):
            for line in blk.get('lines', []):
                for sp in line.get('spans', []):
                    t = sp.get('text', '').strip()
                    if t:
                        bb = sp.get('bbox', [0,0,0,0])
                        cspans.append((round(sp.get('size',0),1), round(bb[1],1), round(bb[0],1), t))
        cspans.sort(key=lambda x: (-x[0], -x[2]))
        print("  CORNER SPANS (bottom-right 50%x35%):")
        for sz, y, x, t in cspans[:15]:
            print(f"    sz={sz:5.1f} y={y:6.1f} x={x:6.1f}  {repr(t[:70])}")
