import sys
sys.path.insert(0, '.')
import fitz
from pathlib import Path
from utils.db import get_db_connection

conn = get_db_connection()
cur = conn.cursor()
cur.execute("SELECT id, sheet_number, title, file_path FROM drawings WHERE project_id=1949 AND file_path IS NOT NULL ORDER BY id DESC LIMIT 5")
rows = cur.fetchall()
cur.close(); conn.close()

for drawing_id, sheet_number, current_title, file_path in rows:
    pdf_path = Path(file_path)
    if not pdf_path.exists():
        print(f'{sheet_number}: FILE NOT FOUND'); continue

    with fitz.open(str(pdf_path)) as doc:
        page = doc.load_page(0)
        rect = page.rect
        print(f'\n{"="*70}')
        print(f'{sheet_number} (id={drawing_id}) DB title={repr(current_title)}  page={rect.width:.0f}x{rect.height:.0f}')

        # dict mode spans
        dict_full = page.get_text('dict') or {}
        all_spans = []
        for blk in dict_full.get('blocks', []):
            for line in blk.get('lines', []):
                for sp in line.get('spans', []):
                    t = sp.get('text', '').strip()
                    if t:
                        bb = sp.get('bbox', [0,0,0,0])
                        all_spans.append((round(sp.get('size',0),1), round(bb[1],1), round(bb[0],1), t))

        all_spans.sort(key=lambda x: -x[0])
        print('TOP 20 SPANS by font size:')
        for sz, y, x, t in all_spans[:20]:
            print(f'  sz={sz:5.1f} y={y:6.1f} x={x:6.1f}  {repr(t[:80])}')

        # Bottom-right corner (title block)
        clip = fitz.Rect(rect.width*0.50, rect.height*0.65, rect.width, rect.height)
        dict_c = page.get_text('dict', clip=clip) or {}
        corner_spans = []
        for blk in dict_c.get('blocks', []):
            for line in blk.get('lines', []):
                for sp in line.get('spans', []):
                    t = sp.get('text', '').strip()
                    if t:
                        bb = sp.get('bbox', [0,0,0,0])
                        corner_spans.append((round(sp.get('size',0),1), round(bb[1],1), round(bb[0],1), t))
        corner_spans.sort(key=lambda x: (-x[0], -(x[2])))  # size desc, then x desc (right side preferred)
        print('CORNER SPANS (bottom-right, sorted by size then x-position):')
        for sz, y, x, t in corner_spans[:20]:
            print(f'  sz={sz:5.1f} y={y:6.1f} x={x:6.1f}  {repr(t[:80])}')
