"""Word(.docx) 검사 — tests/binder-export.cjs 에서 부른다.

사용: python3 docx-check.py <in.docx> <edited-out.docx>
 - python-docx 로 열기 (열리지 않으면 실패) → 문단 · 스타일 · 표 · 링크 · 그림 · 번호 목록 · 오른쪽→왼쪽 글자 수집
 - 편집 가능성: 첫 제목 글자를 바꾸고 문단 · 표 줄을 더해 저장 → 다시 열어 바뀐 내용 확인
결과는 JSON 한 줄.
"""
import json
import sys
import zipfile
import re

from docx import Document

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'


def main(src, out):
    z = zipfile.ZipFile(src)
    names = z.namelist()
    xml = z.read('word/document.xml').decode('utf-8')
    rels = z.read('word/_rels/document.xml.rels').decode('utf-8')
    d = Document(src)
    paras = [{'style': p.style.name, 'text': p.text} for p in d.paragraphs]
    tables = []
    for t in d.tables:
        rows = []
        for r in t.rows:
            rows.append([c.text for c in r.cells])
        tables.append(rows)
    rtl = []
    for r in d.element.body.iter(W + 'r'):
        rpr = r.find(W + 'rPr')
        if rpr is not None and rpr.find(W + 'rtl') is not None:
            rtl.append(''.join(t.text or '' for t in r.iter(W + 't')))
    bidi_paras = sum(1 for p in d.element.body.iter(W + 'p') if p.find(W + 'pPr') is not None and p.find(W + 'pPr').find(W + 'bidi') is not None)
    links = re.findall(r'Type="[^"]+/hyperlink" Target="([^"]+)" TargetMode="External"', rels)
    sect = d.sections[0]
    info = {
        'ok': True,
        'parts': names,
        'paras': paras,
        'tables': tables,
        'rtl': rtl,
        'bidiParas': bidi_paras,
        'links': links,
        'images': len([n for n in names if n.startswith('word/media/')]),
        'drawings': xml.count('<w:drawing>'),
        'numbered': xml.count('<w:numPr>'),
        'gridSpan': xml.count('<w:gridSpan'),
        'vMerge': xml.count('<w:vMerge'),
        'tblHeader': xml.count('<w:tblHeader/>'),
        'shd': len(re.findall(r'w:fill="([0-9A-F]{6})"', xml)),
        'highlightFills': sorted(set(re.findall(r'w:fill="([0-9A-F]{6})"', xml))),
        'colors': sorted(set(re.findall(r'<w:color w:val="([0-9A-F]{6})"', xml))),
        'underlineColor': sorted(set(re.findall(r'<w:u w:val="single" w:color="([0-9A-F]{6})"', xml))),
        'pageBreaks': xml.count('<w:pageBreakBefore/>'),
        'pageW_mm': round(sect.page_width.mm, 1),
        'pageH_mm': round(sect.page_height.mm, 1),
        'footer': 'word/footer1.xml' in names,
        'script': ('<script' in xml) or ('javascript:' in xml) or ('javascript:' in rels) or ('onerror' in xml),
        'coreTitle': d.core_properties.title,
    }
    # 편집 가능성
    h = next((p for p in d.paragraphs if p.style.name.startswith('Heading')), None)
    if h is not None:
        for r in h.runs[1:]:
            r.text = ''
        if h.runs:
            h.runs[0].text = '편집한 제목 (시험)'
    d.add_paragraph('Word 에서 더한 문단 — 편집 시험 בְּרֵאשִׁית', style='Normal')
    if d.tables:
        d.tables[0].add_row().cells[0].text = '더한 줄'
    d.save(out)
    e = Document(out)
    info['edited'] = {
        'heading': next((p.text for p in e.paragraphs if p.style.name.startswith('Heading')), None),
        'last': e.paragraphs[-1].text,
        'rows0': len(e.tables[0].rows) if e.tables else 0,
    }
    print(json.dumps(info, ensure_ascii=False))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
