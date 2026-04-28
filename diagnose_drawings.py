import sys
sys.path.insert(0, 'usis-crm/backend')
import fitz
from pathlib import Path

TESTS = [
    (8280, 'T-003',  'storage/drawings/1949/8dfd580ef1074148a1ed98ba72dc9175.pdf'),
    (8205, 'TN-701', 'storage/drawings/1949/ced754d3b6f1446bb203635aa6d351db.pdf'),
    (8282, 'Y-501',  'storage/drawings/1949/98ffb21273ba44aa8adf3483ce3067b8.pdf'),
    (8201, 'TN-505', 'storage/drawings/1949/1f7d275635e44673bb470d2b785117f3.pdf'),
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
        print('="*70')

        # Full text
        full_text = page.get_text('text') or ''
        lines = [l.strip() for l in full_text.split('\n') if l.strip()]
        print('FULL TEXT LINES (first 30):')
        for i, ln in enumerate(lines[:30]):
            print(f'  [{i:02d}] {repr(ln)}')

        # rawdict corner spans
        clip = fitz.Rect(rect.width*0.50, rect.height*0.60, rect.width, rect.height)
        raw = page.get_text('rawdict', clip=clip) or {}
        spans = []
        for blk in raw.get('blocks', []):
            for line in blk.get('lines', []):
                for sp in line.get('spans', []):
                    t = sp.get('text', '').strip()
                    if t:
                        bb = sp.get('bbox', [0,0,0,0])
                        spans.append((round(sp.get('size',0),1), round(bb[1],1), t))
        spans.sort(key=lambda x: -x[0])
        print('CORNER SPANS (by font size desc):')
        for sz, y, t in spans[:25]:
            print(f'  sz={sz:5.1f} y={y:6.1f}  {repr(t)}')

        # Also try wider clip
        clip2 = fitz.Rect(rect.width*0.35, rect.height*0.45, rect.width, rect.height)
        raw2 = page.get_text('rawdict', clip=clip2) or {}
        spans2 = []
        for blk in raw2.get('blocks', []):
            for line in blk.get('lines', []):
                for sp in line.get('spans', []):
                    t = sp.get('text', '').strip()
                    if t:
                        bb = sp.get('bbox', [0,0,0,0])
                        spans2.append((round(sp.get('size',0),1), round(bb[1],1), t))
        spans2.sort(key=lambda x: -x[0])
        print('WIDER CORNER SPANS (by font size desc):')
        for sz, y, t in spans2[:25]:
            print(f'  sz={sz:5.1f} y={y:6.1f}  {repr(t)}')
