/**
 * Binder 3단계 — 여러 자료 인쇄 · PDF (브라우저 인쇄).
 *
 * 새 인쇄 체계를 만들지 않고 설교 인쇄(PR D)의 것을 그대로 쓴다: 용지 · 프리셋 · 글꼴 · 크기 · 간격 · 여백(sermon/print.ts),
 * @page 규칙(sermonPageCss), 문서 모양(.sp · .rt), 히브리어 · 헬라어 전용 글꼴(LANG_FALLBACK), 그림 준비(whenImagesReady).
 * PDF 는 브라우저 인쇄 창의 ‘PDF로 저장’ 으로 만든다 — 앱이 PDF 파일을 직접 만들지 않는다(글꼴 묻기 · 의존성 없음).
 * 인쇄하는 동안만 #doc-print-root 를 만들어 그리고, 끝나면 걷는다. 원본 자료는 읽기만 한다.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { docVars, pick, sermonPageCss, SP_FONTS, type SermonPrintPrefs } from '../../sermon/print';
import type { RenderDoc } from '../../lib/docModel';
import { bidiHtml } from '../../lib/bidi';
import '../../editor/rich.css';
import '../../sermon/sermon.css';
import './export.css';
import { exportBase } from '../../lib/markdown';

/** 인쇄할 때 링크 주소를 글자 뒤에 적는다 (종이에서는 누를 수 없으므로) */
function withHrefs(html: string): string {
  if (!html.includes('<a ')) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const a of [...doc.body.querySelectorAll('a[href]')]) {
    const href = a.getAttribute('href') ?? '';
    const shown = href.replace(/^mailto:/, '');
    if ((a.textContent ?? '').trim() === shown || (a.textContent ?? '').trim() === href) continue;
    const s = doc.createElement('span');
    s.className = 'dp-href';
    s.textContent = ` (${shown})`;
    a.after(s);
  }
  return doc.body.innerHTML;
}

export function DocPrintDocument(p: { docs: RenderDoc[]; title: string; prefs: SermonPrintPrefs; pageBreak: boolean }) {
  const pr = pick(p.prefs);
  const many = p.docs.length > 1;
  const htmls = useMemo(() => p.docs.map((d) => bidiHtml(withHrefs(d.html))), [p.docs]);
  useEffect(() => {
    void import('../../editor/fonts').then((f) => {
      const k = SP_FONTS[pr.font].lazy;
      if (k) f.loadFonts([k]);
      p.docs.forEach((d) => f.loadFontsIn(d.html));
    });
  }, [p.docs, pr.font]);
  return (
    <div className={`sp dp ${pr.color ? '' : 'sp-bw'}`} lang="ko" style={docVars(pr) as CSSProperties} data-paper={pr.paper}>
      {many && (
        <header className="dp-cover">
          <h1>{p.title}</h1>
          <p>
            {p.docs.length}개 자료 · {new Date().toISOString().slice(0, 10)} 내보냄 · BibleNote
          </p>
        </header>
      )}
      {p.docs.map((d, i) => (
        <article key={i} className={`dp-doc ${p.pageBreak && many && i > 0 ? 'dp-break' : ''}`} data-kind={d.kind}>
          <h1 className="dp-h" dir="auto">
            {d.title}
          </h1>
          {d.info.length > 0 && (
            <dl className="dp-info">
              {d.info.map((r) => (
                <div key={r.key}>
                  <dt>{r.label}</dt>
                  <dd>
                    {r.values.map((v, j) => (
                      <span key={j}>
                        {j > 0 && '; '}
                        {v.href ? (
                          <>
                            <a href={v.href} target="_blank" rel="noopener noreferrer nofollow">
                              {v.text}
                            </a>
                            {v.text !== v.href && <span className="dp-href"> ({v.href.replace(/^mailto:/, '')})</span>}
                          </>
                        ) : (
                          v.text
                        )}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <div className="rt sp-ms dp-body" dangerouslySetInnerHTML={{ __html: htmls[i] }} />
        </article>
      ))}
    </div>
  );
}

/** 인쇄 실행: 인쇄 전용 영역에 그리고 → 글꼴 · 그림 준비 → window.print() → 걷기 */
export function DocPrinter(p: { docs: RenderDoc[]; title: string; fileType?: string; prefs: SermonPrintPrefs; pageBreak: boolean; onDone: () => void }) {
  const [root] = useState(() => {
    const el = document.createElement('div');
    el.id = 'doc-print-root';
    return el;
  });
  useEffect(() => {
    document.body.append(root);
    document.body.classList.add('doc-printing');
    const pr = pick(p.prefs);
    const st = document.createElement('style');
    st.id = 'doc-page-style';
    // 장 인쇄용 @page(머리글에 장 이름)보다 뒤에 두어 덮어쓴다
    st.textContent = `${sermonPageCss(pr)} @page { @top-right { content: none; } ${pr.pageNum ? '' : '@bottom-center { content: none; }'} }`;
    document.head.append(st);
    // 공통 파일명 규격 1.0 4절: 인쇄하는 동안만 화면 제목을 파일명(확장자 없이)으로 — 'PDF로 저장' 기본 이름
    const prevTitle = document.title;
    document.title = exportBase(p.title, p.fileType ?? '문서');
    let live = true;
    const done = () => live && p.onDone();
    window.addEventListener('afterprint', done);
    const t = window.setTimeout(
      () =>
        void document.fonts.ready
          .then(() => import('../../editor/images').then((m) => m.whenImagesReady(root)))
          .then(() => {
            if (!live) return;
            document.documentElement.dataset.docPrintReady = '1';
            window.print();
          }),
      300,
    );
    return () => {
      live = false;
      window.clearTimeout(t);
      window.removeEventListener('afterprint', done);
      st.remove();
      root.remove();
      document.body.classList.remove('doc-printing');
      delete document.documentElement.dataset.docPrintReady;
      document.title = prevTitle;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(<DocPrintDocument docs={p.docs} title={p.title} prefs={p.prefs} pageBreak={p.pageBreak} />, root);
}
