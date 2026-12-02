import { useCallback, useEffect, useRef, useState } from 'react';
import { openPdf, loadPdfjs } from './importers';
import { printedOf, type Resource } from './model';
import { getSection } from './store';

type Doc = Awaited<ReturnType<typeof openPdf>>;

/**
 * 가벼운 PDF 열람기 — 한 번에 한 쪽만 그린다 (대용량 PDF 도 전체를 그리지 않음).
 * PDF 파일 쪽과 인쇄된 책의 쪽을 따로 보여 준다. 선택한 글은 쪽 정보와 함께 발췌로 넘긴다.
 */
export function PdfViewer(p: {
  resource: Resource;
  blob: Blob;
  startPage?: number;
  onBookmark: (pages: number[]) => void;
  onOffset: (k: number | undefined) => void;
  onExcerpt: (text: string, page: number, printed?: string) => void;
}) {
  const r = p.resource;
  const [doc, setDoc] = useState<Doc | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [page, setPage] = useState(p.startPage ?? 1);
  const [zoom, setZoom] = useState(1.2);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<number[] | null>(null);
  const [tocOpen, setTocOpen] = useState(false);
  const [sel, setSel] = useState('');
  const [printed, setPrinted] = useState<string | undefined>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const n = doc?.numPages ?? r.pdf?.pages ?? 0;

  useEffect(() => {
    let alive = true;
    let d: Doc | null = null;
    void p.blob
      .arrayBuffer()
      .then(openPdf)
      .then((x) => {
        d = x;
        if (alive) setDoc(x);
        else void x.destroy();
      })
      .catch((e) => alive && setErr(`PDF 를 열 수 없습니다: ${(e as Error).message}`));
    return () => {
      alive = false;
      void d?.destroy();
    };
  }, [p.blob]);

  // 현재 쪽만 그리기 (+ 글자 선택용 텍스트 층)
  useEffect(() => {
    if (!doc || !canvas.current || !layer.current) return;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    void (async () => {
      const pg = await doc.getPage(Math.min(Math.max(1, page), doc.numPages));
      if (cancelled) return;
      const vp = pg.getViewport({ scale: zoom });
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const c = canvas.current!;
      c.width = Math.floor(vp.width * dpr);
      c.height = Math.floor(vp.height * dpr);
      c.style.width = `${Math.floor(vp.width)}px`;
      c.style.height = `${Math.floor(vp.height)}px`;
      const ctx = c.getContext('2d')!;
      const t = pg.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      task = t;
      await t.promise.catch(() => {});
      if (cancelled) return;
      const L = layer.current!;
      L.replaceChildren();
      L.style.width = `${Math.floor(vp.width)}px`;
      L.style.height = `${Math.floor(vp.height)}px`;
      L.style.setProperty('--scale-factor', String(zoom));
      const pdfjs = await loadPdfjs();
      const tl = new pdfjs.TextLayer({ textContentSource: pg.streamTextContent(), container: L, viewport: vp });
      await tl.render().catch(() => {});
      pg.cleanup();
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, page, zoom]);

  useEffect(() => {
    // 인쇄 쪽: OCR 색인 표기가 있으면 그 값
    const i = r.sections.findIndex((s) => s.page === page);
    if (i < 0) return setPrinted(printedOf(r, page));
    void getSection(r.id, i).then((s) => setPrinted(printedOf(r, page, s?.printed ?? r.sections[i].printed)));
  }, [r, page]);

  const search = useCallback(async () => {
    const needle = q.trim().toLowerCase();
    if (!needle) return setHits(null);
    const found: number[] = [];
    // 가져올 때 뽑은 쪽 글(또는 OCR 색인)에서 찾는다 — 화면에 그린 쪽만이 아니라 전체
    for (let i = 0; i < r.sections.length && found.length < 200; i++) {
      const s = await getSection(r.id, i);
      if (s?.text.toLowerCase().includes(needle) && s.page) found.push(s.page);
    }
    setHits(found);
    if (found[0]) setPage(found[0]);
  }, [q, r]);

  const marks = r.pdf?.bookmarks ?? [];
  const toggleMark = () => p.onBookmark(marks.includes(page) ? marks.filter((x) => x !== page) : [...marks, page].sort((a, b) => a - b));
  const go = (x: number) => setPage(Math.min(Math.max(1, x), n || 1));

  return (
    <div className="pdfv">
      <div className="pdfv-bar">
        <button type="button" className="sm-btn" aria-label="이전 쪽" disabled={page <= 1} onClick={() => go(page - 1)}>
          ‹
        </button>
        <label className="pdfv-page">
          PDF
          <input type="number" min={1} max={n} value={page} aria-label="PDF 쪽" onChange={(e) => go(Number(e.target.value) || 1)} />/ {n}
        </label>
        <span className="pdfv-printed" title="인쇄된 책의 쪽 (PDF 쪽과 다를 수 있음)">책 {printed ? `${printed}쪽` : '쪽 미확인'}</span>
        <button type="button" className="sm-btn" aria-label="다음 쪽" disabled={page >= n} onClick={() => go(page + 1)}>
          ›
        </button>
        <span className="pdfv-sep" />
        <button type="button" className="sm-btn" aria-label="축소" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.2).toFixed(1)))}>
          −
        </button>
        <span className="pdfv-zoom">{Math.round(zoom * 100)}%</span>
        <button type="button" className="sm-btn" aria-label="확대" onClick={() => setZoom((z) => Math.min(3, +(z + 0.2).toFixed(1)))}>
          +
        </button>
        <button type="button" className={`sm-btn ${marks.includes(page) ? 'on' : ''}`} aria-pressed={marks.includes(page)} onClick={toggleMark}>
          {marks.includes(page) ? '★ 북마크' : '☆ 북마크'}
        </button>
        {!!r.biblio?.toc?.length && (
          <button type="button" className="sm-btn" aria-expanded={tocOpen} onClick={() => setTocOpen(!tocOpen)}>
            목차
          </button>
        )}
        <span className="pdfv-sep" />
        <input className="rx-search pdfv-q" type="search" placeholder="문서에서 찾기" aria-label="PDF 문자 검색" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void search()} />
        <button type="button" className="sm-btn" onClick={() => void search()}>
          찾기
        </button>
      </div>
      {hits && (
        <div className="pdfv-hits" aria-label="찾은 쪽">
          {hits.length ? hits.map((h) => <button key={h} type="button" className={`rx-tag ${h === page ? 'on' : ''}`} onClick={() => setPage(h)}>{h}쪽</button>) : <span className="sm-muted">{r.ocr === 'needed' ? '글자가 없는 스캔 PDF — OCR 색인을 붙이면 찾을 수 있습니다' : '찾는 글이 없습니다'}</span>}
        </div>
      )}
      {!!marks.length && (
        <div className="pdfv-hits" aria-label="북마크">
          <span className="sm-muted">북마크</span>
          {marks.map((m) => <button key={m} type="button" className="rx-tag" onClick={() => setPage(m)}>{m}쪽</button>)}
        </div>
      )}
      <div className="pdfv-body">
        {tocOpen && (
          <nav className="pdfv-toc" aria-label="목차">
            {r.biblio!.toc!.map((t, i) => (
              <button key={i} type="button" onClick={() => (setPage(t.page), setTocOpen(false))}>
                {t.title} <span className="sm-muted">{t.page}</span>
              </button>
            ))}
          </nav>
        )}
        <div className="pdfv-scroll" onMouseUp={() => setSel(window.getSelection()?.toString().trim() ?? '')}>
          {err ? (
            <p className="sm-source broken">{err}</p>
          ) : (
            <div className="pdfv-page-wrap">
              <canvas ref={canvas} aria-label={`PDF ${page}쪽`} />
              <div ref={layer} className="pdfv-text" />
            </div>
          )}
        </div>
      </div>
      <div className="pdfv-foot">
        <label className="sm-muted">
          쪽 차이(PDF − 책)
          <input type="number" value={r.pdf?.printedOffset ?? ''} placeholder="미확인" aria-label="PDF 쪽과 책 쪽의 차이" onChange={(e) => p.onOffset(e.target.value === '' ? undefined : Number(e.target.value))} />
        </label>
        <span className="rx-spacer" />
        <button type="button" className="sm-btn primary" disabled={!sel} onClick={() => p.onExcerpt(sel, page, printed)} title={sel ? '' : 'PDF 글자를 끌어 선택하세요'}>
          선택한 글 발췌 ({page}쪽)
        </button>
      </div>
    </div>
  );
}
