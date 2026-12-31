"""Poppler 가 없는 PC 에서 기존 PDF 검사를 돌리기 위한 대체 도구 (PyMuPDF). 시험이 읽는 항목만 같은 모양으로 낸다."""
import sys, html
import fitz
sys.stdout.reconfigure(encoding='utf-8', newline='\n')
tool, a = sys.argv[1], sys.argv[2:]
VAL = {'-f', '-l', '-r', '-scale-to', '-x', '-y', '-W', '-H'}
opt, pos, i = {}, [], 0
while i < len(a):
    if a[i] in VAL: opt[a[i]] = a[i + 1]; i += 2
    elif a[i].startswith('-') and a[i] != '-': opt[a[i]] = True; i += 1
    else: pos.append(a[i]); i += 1
d = fitz.open(pos[0])
pages = range(int(opt.get('-f', 1)) - 1, min(int(opt.get('-l', len(d))), len(d)))
if tool == 'pdfinfo':
    r = d[0].rect
    print(f'Pages:           {len(d)}\nPage size:       {r.width:g} x {r.height:g} pts')
elif tool == 'pdffonts':
    print('name type encoding emb sub uni object ID\n' + '-' * 40)
    seen = {f[0]: f for p in d for f in p.get_fonts(full=True)}
    for x, ext, typ, name, *_ in seen.values():
        if not name:  # Type3 는 이름이 FontDescriptor 에 있다
            fd = d.xref_get_key(x, 'FontDescriptor')[1].split()[0]
            name = d.xref_get_key(int(fd), 'FontName')[1].lstrip('/') if fd.isdigit() else '[none]'
        print(f"{name} {typ} Identity-H {'no' if ext == 'n/a' else 'yes'} yes yes {x} 0")
elif tool == 'pdfimages':
    print('page num type width height color comp bpc enc interp object ID x-ppi y-ppi size ratio\n' + '-' * 60)
    n = 0
    for k in pages:
        for im in d[k].get_image_info(xrefs=True):
            w = im['bbox'][2] - im['bbox'][0]
            ppi = round(im['width'] / w * 72) if w else 0
            print(k + 1, n, 'image', im['width'], im['height'], 'rgb 3 8 image no', im['xref'], 0, ppi, ppi, '0B 0%'); n += 1
elif tool == 'pdftotext':
    if '-bbox' in opt:
        for k in pages:
            r = d[k].rect
            print(f'<page width="{r.width:f}" height="{r.height:f}">')
            for w in d[k].get_text('words', sort=True): print(f'<word xMin="{max(w[0],0):f}" yMin="{max(w[1],0):f}" xMax="{w[2]:f}" yMax="{w[3]:f}">{html.escape(w[4])}</word>')
            print('</page>')
    else:
        for k in pages:
            if '-layout' in opt:  # 같은 줄에 있는 낱말을 한 줄로
                rows = []
                for w in sorted(d[k].get_text('words'), key=lambda w: (w[1] + w[3]) / 2):
                    m = (w[1] + w[3]) / 2
                    if rows and abs(rows[-1][0] - m) < 0.35 * (w[3] - w[1]): rows[-1][1].append(w)
                    else: rows.append([m, [w]])
                print('\n'.join('  '.join(' '.join(x[4] for x in sorted(r[1])).split('  ')) for r in rows))
            else: print(d[k].get_text())
            print('\f', end='')
elif tool == 'pdftoppm':
    z = float(opt.get('-r', 150)) / 72
    for k in pages:
        clip = None
        if '-W' in opt: x, y = int(opt.get('-x', 0)) / z, int(opt.get('-y', 0)) / z; clip = fitz.Rect(x, y, x + int(opt['-W']) / z, y + int(opt['-H']) / z)
        d[k].get_pixmap(matrix=fitz.Matrix(z, z), clip=clip).save(pos[1] + ('.png' if '-singlefile' in opt else f'-{k + 1:0{len(str(len(d)))}d}.png'))
