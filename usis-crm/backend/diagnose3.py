import sys
sys.path.insert(0, '.')
import fitz
from pathlib import Path

TESTS = [
    (4790, 'FR-500',   'storage/drawings/528/f5fd8dc8165c472692a3cc760b007dbb.pdf'),
    (4747, 'CS-1221',  'storage/drawings/528/3535728bb14546089a3e08c8877badb1.pdf'),
]

for drawing_id, sheet_number, file_path in TESTS:
    pdf_path = Path(file_path)
    if not pdf_path.exists():
        print(f'{sheet_number}: FILE NOT FOUND'); continue

    with fitz.open(str(pdf_path)) as doc:
        page = doc.load_page(0)
        rect = page.rect
        print(f'\n{"="*70}')
        print(f'{sheet_number} (id={drawing_id})  page={rect.width:.0f}x{rect.height:.0f}')

        # Check ALL rawdict blocks
        raw_full = page.get_text('rawdict') or {}
        blocks = raw_full.get('blocks', [])
        print(f'rawdict blocks count: {len(blocks)}')
        for bi, blk in enumerate(blocks[:5]):
            btype = blk.get('type', '?')
            print(f'  block[{bi}] type={btype}')
            lines = blk.get('lines', [])
            print(f'    lines count: {len(lines)}')
            for li, line in enumerate(lines[:3]):
                spans = line.get('spans', [])
                print(f'    line[{li}] spans: {len(spans)}')
                for si, sp in enumerate(spans[:3]):
                    t = sp.get('text', '')
                    sz = sp.get('size', 'N/A')
                    bb = sp.get('bbox', [])
                    print(f'      span[{si}] size={sz} text={repr(t[:60])} bbox={bb}')

        # Try 'dict' mode instead of 'rawdict'
        dict_full = page.get_text('dict') or {}
        dict_blocks = dict_full.get('blocks', [])
        print(f'\ndict blocks count: {len(dict_blocks)}')
        all_spans = []
        for blk in dict_blocks:
            for line in blk.get('lines', []):
                for sp in line.get('spans', []):
                    t = sp.get('text', '').strip()
                    if t:
                        bb = sp.get('bbox', [0,0,0,0])
                        all_spans.append((round(sp.get('size',0),1), round(bb[1],1), round(bb[0],1), t))
        all_spans.sort(key=lambda x: -x[0])
        print(f'Total text spans from dict: {len(all_spans)}')
        print('Top 20 spans by font size:')
        for sz, y, x, t in all_spans[:20]:
            print(f'  sz={sz:5.1f} y={y:6.1f} x={x:6.1f}  {repr(t[:80])}')

        # Page label
        print(f'Page label: {repr(doc.get_page_labels())}')
        # TOC
        toc = doc.get_toc()
        if toc: print(f'TOC: {toc[:5]}')
