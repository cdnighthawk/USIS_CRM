import sys
sys.path.insert(0, '.')
import fitz
from pathlib import Path

TESTS = [
    (4790, 'FR-500',   'storage/drawings/528/f5fd8dc8165c472692a3cc760b007dbb.pdf'),
    (4747, 'CS-1221',  'storage/drawings/528/3535728bb14546089a3e08c8877badb1.pdf'),
    (4746, 'HBL-2310', 'storage/drawings/528/c08f865cb1aa4bd09139c23338300d57.pdf'),
    (4653, 'TD-607',   'storage/drawings/528/1a312d99432e4d869f177a63443e648e.pdf'),
    (4636, 'ELECTRICAL', 'storage/drawings/528/e5ab371806604d2ea0bad0dd5d4c4c72c.pdf'),
]

for drawing_id, sheet_number, file_path in TESTS:
    pdf_path = Path(file_path)
    if not pdf_path.exists():
        print(f'{sheet_number}: FILE NOT FOUND at {pdf_path}')
        continue
    with fitz.open(str(pdf_path)) as doc:
        page = doc.load_page(0)
        rect = page.rect
        print(f'\n{"="*70}')
        print(f'{sheet_number} (id={drawing_id})  page={rect.width:.0f}x{rect.height:.0f}')

        full_text = page.get_text('text') or ''
        lines = [l.strip() for l in full_text.split('\n') if l.strip()]
        print('FULL TEXT LINES (first 30):')
        for i, ln in enumerate(lines[:30]):
            print(f'  [{i:02d}] {repr(ln)}')

        # rawdict spans sorted by font size across whole page
        raw_full = page.get_text('rawdict') or {}
        all_spans = []
        for blk in raw_full.get('blocks', []):
            for line in blk.get('lines', []):
                for sp in line.get('spans', []):
                    t = sp.get('text', '').strip()
                    if t:
                        bb = sp.get('bbox', [0,0,0,0])
                        all_spans.append((round(sp.get('size',0),1), round(bb[1],1), round(bb[0],1), t))
        all_spans.sort(key=lambda x: -x[0])
        print('ALL-PAGE SPANS top 20 by font size:')
        for sz, y, x, t in all_spans[:20]:
            print(f'  sz={sz:5.1f} y={y:6.1f} x={x:6.1f}  {repr(t)}')

        # Corner rawdict
        clip = fitz.Rect(rect.width*0.50, rect.height*0.60, rect.width, rect.height)
        raw_c = page.get_text('rawdict', clip=clip) or {}
        corner_spans = []
        for blk in raw_c.get('blocks', []):
            for line in blk.get('lines', []):
                for sp in line.get('spans', []):
                    t = sp.get('text', '').strip()
                    if t:
                        bb = sp.get('bbox', [0,0,0,0])
                        corner_spans.append((round(sp.get('size',0),1), round(bb[1],1), round(bb[0],1), t))
        corner_spans.sort(key=lambda x: -x[0])
        print('CORNER SPANS (bottom-right 50%x40%) top 20 by size:')
        for sz, y, x, t in corner_spans[:20]:
            print(f'  sz={sz:5.1f} y={y:6.1f} x={x:6.1f}  {repr(t)}')
