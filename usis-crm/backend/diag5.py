import sys, os
sys.path.insert(0, '.')
import fitz
from pathlib import Path

# ── Quick page-label dump for any PDF ─────────────────────────────────────
# Set PDF_TO_CHECK to test a file directly without DB lookup:
PDF_TO_CHECK = None   # e.g. r"D:\uploads\drawings.pdf"

if PDF_TO_CHECK:
    p = Path(PDF_TO_CHECK)
    print(f"\n=== PAGE LABELS in {p.name} ===")
    with fitz.open(str(p)) as doc:
        raw = doc.get_page_labels() or []
        print(f"  get_page_labels() raw rules: {raw}")
        print(f"  has pagelabel(): {hasattr(doc, 'pagelabel')}")
        print(f"  page_count: {doc.page_count}")
        for i in range(doc.page_count):
            lbl = ''
            if hasattr(doc, 'pagelabel'):
                try:
                    lbl = doc.pagelabel(i) or ''
                except Exception as e:
                    lbl = f'<err:{e}>'
            print(f"  page {i}: {repr(lbl)}")
    sys.exit(0)

# Hard-code connection details
import psycopg2
conn = psycopg2.connect(dbname='CRM', user='postgres', password='Cosette1!2', host='localhost', port=5432)
cur = conn.cursor()
cur.execute("SELECT id, sheet_number, title, file_path FROM drawings WHERE project_id=1949 AND file_path IS NOT NULL ORDER BY id DESC LIMIT 5")
rows = cur.fetchall()
cur.close()
conn.close()

print(f"Got {len(rows)} rows")

for drawing_id, sheet_number, current_title, file_path in rows:
    pdf_path = Path(file_path)
    print(f"\n--- {sheet_number} (id={drawing_id}) DB title={repr(current_title)}")
    print(f"    path={pdf_path} exists={pdf_path.exists()}")
    if not pdf_path.exists():
        continue

    with fitz.open(str(pdf_path)) as doc:
        page = doc.load_page(0)
        rect = page.rect
        print(f"    page={rect.width:.0f}x{rect.height:.0f}")

        # Full text first 20 lines
        text = page.get_text('text') or ''
        lines = [l.strip() for l in text.split('\n') if l.strip()]
        print("    FULL TEXT first 15 lines:")
        for i, ln in enumerate(lines[:15]):
            print(f"      [{i:02d}] {repr(ln)}")

        # dict mode spans - top 15 by font size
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
        print("    TOP 15 SPANS by font size:")
        for sz, y, x, t in spans[:15]:
            print(f"      sz={sz:5.1f} y={y:6.1f} x={x:6.1f}  {repr(t[:70])}")

        # Corner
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
        print("    CORNER SPANS (bottom-right 50%x35%):")
        for sz, y, x, t in cspans[:15]:
            print(f"      sz={sz:5.1f} y={y:6.1f} x={x:6.1f}  {repr(t[:70])}")
