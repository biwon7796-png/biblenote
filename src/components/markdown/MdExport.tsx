/**
 * 내보내기 창 — 자료 화면마다 같은 창을 쓴다 (개별 · 선택한 여러 자료 · 통합 내보내기의 범위 묶음).
 *
 * Stage 2: Markdown (.md · ZIP · 한 파일로 합치기 · 그림 3방식 · 복사) — 그대로.
 * Stage 3: 같은 창에서 형식만 바꿔 Word(.docx, 실제 편집 가능한 OOXML) · 인쇄/PDF(브라우저 인쇄 · ‘PDF로 저장’).
 *          문서 구성(성경 주소 · 본문 글 · 날짜 · 출처 · 태그 · 그림 · 설교 자료 · 자료마다 새 쪽)과 용지를 고르고,
 *          미리보기와 형식별로 달라지는 점을 본 뒤 만든다. 아주 많은 자료는 여러 부로 나눠 만든다(기기 메모리 보호).
 * 원본 자료는 읽기만 한다. 모두 이 기기 안에서만 만든다 (네트워크 없음).
 */
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { bundle, combinedText, KIND_TYPE, docText, scriptureMd, type Bundle, type ImageMode, type MdDocOut } from '../../lib/mdExport';
import { downloadBlob, exportFileName } from '../../lib/markdown';
import { DEFAULT_INCLUDE, INCLUDE_LABEL, toRenderDoc, verseHtml, type DocInclude, type RenderDoc, type VerseBlock } from '../../lib/docModel';
import { DEFAULT_PREFS, PAPERS, pageSize, type SermonPaper, type SermonPrintPrefs } from '../../sermon/print';
import './markdown.css';
import '../export/export.css';

const DocPrintDocument = lazy(() => import('../export/DocPrint').then((m) => ({ default: m.DocPrintDocument })));
const DocPrinter = lazy(() => import('../export/DocPrint').then((m) => ({ default: m.DocPrinter })));

export type ExportFormat = 'md' | 'docx' | 'print';
export interface BuildEnv {
  images: ImageMode;
  headingShift?: number;
  target?: 'md' | 'html';
  materials?: boolean;
  /** 성경 본문 글 넣기 (개인 필기의 절 본문) */
  verseText?: boolean;
  /** 나눠 만들기: [from, to) — 없으면 전체 */
  from?: number;
  to?: number;
}
export interface MdExportSpec {
  /** 창 제목에 보일 이름 (예: ‘아이디어 노트 3개’) */
  title: string;
  /** 파일 이름 바탕 (ASCII): idea · study · library · outline · links · sermon · notes · binder */
  kind: string;
  count: number;
  build: (env: BuildEnv) => Promise<MdDocOut[]>;
  /** 성경 본문 주소 → 절 (본문 글 넣기). 없으면 고를 수 없음 */
  verses?: (labels: string[]) => Promise<VerseBlock[]>;
  /** 번역본 저작권 · 출처 표기 (본문 글을 넣을 때 함께 적음) */
  verseNotice?: string;
  /** 번역본 이용 조건상 본문 글을 넣을 수 없으면 그 이유 */
  verseBlocked?: string;
  format?: ExportFormat;
}

const FORMAT_LABEL: Record<ExportFormat, string> = { md: 'Markdown', docx: 'Word', print: '인쇄 · PDF' };
/** 한 부에 넣는 자료 수 — 넘으면 여러 부로 나눈다 (Word · 인쇄는 그림 · 글꼴 · 화면 그리기 비용이 커서 더 작게) */
export const PART_SIZE: Record<ExportFormat, number> = { md: 300, docx: 120, print: 80 };

const PREVIEW = 12000;
const MM = 96 / 25.4;
const shortData = (t: string) => t.replace(/\(data:image\/[a-z]+;base64,[A-Za-z0-9+/=]{40,}\)/g, '(data:image… 그림이 파일 안에 들어 있음)');
const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** 글자 크기 프리셋 (설교 인쇄 프리셋과 같은 값) */
const SIZES = [
  { key: 'normal', label: '보통 (11pt · 줄 간격 160%)', size: 11, lh: 160 },
  { key: 'large', label: '크게 (13pt · 170%)', size: 13, lh: 170 },
  { key: 'xl', label: '아주 크게 (16pt · 180%)', size: 16, lh: 180 },
] as const;
const MARGIN: Record<SermonPaper, SermonPrintPrefs['margin']> = {
  A4: { t: 22, r: 20, b: 22, l: 22 },
  B5: { t: 18, r: 17, b: 20, l: 18 },
  B5JIS: { t: 18, r: 17, b: 20, l: 18 },
  A5: { t: 15, r: 14, b: 17, l: 15 },
};
interface Layout {
  paper: SermonPaper;
  size: (typeof SIZES)[number]['key'];
  pageNum: boolean;
  color: boolean;
}
const LAYOUT0: Layout = { paper: 'A4', size: 'normal', pageNum: true, color: true };
const prefsOf = (l: Layout): SermonPrintPrefs => {
  const s = SIZES.find((x) => x.key === l.size) ?? SIZES[0];
  return { ...DEFAULT_PREFS, paper: l.paper, size: s.size, lh: s.lh, para: 0.6, margin: MARGIN[l.paper], pageNum: l.pageNum, color: l.color };
};

/** 마지막으로 쓴 형식 · 구성 (이 기기 화면 설정 — 자료가 아님) */
const MEM = 'bn-export-prefs';
function loadMem(): { format?: ExportFormat; include?: Partial<DocInclude>; layout?: Partial<Layout> } {
  try {
    return JSON.parse(localStorage.getItem(MEM) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

const LOSS: Record<'docx' | 'print', string[]> = {
  docx: [
    '글꼴: 앱의 글꼴 이름(본명조 · 히브리어 · 헬라어 전용 글꼴 등)으로 지정 — 그 글꼴이 없는 컴퓨터의 Word 는 비슷한 글꼴로 보여 줍니다 (글자 · 발음 기호는 그대로)',
    '연구 참조 카드는 테두리 있는 문단으로, 다이어그램은 그림(PNG)으로',
    '그림 크기는 용지 너비에 맞춰 줄임',
  ],
  print: ['PDF 는 브라우저 인쇄 창에서 대상(프린터)을 ‘PDF로 저장’ 으로 골라 만듭니다 — 앱이 PDF 파일을 직접 만들지 않습니다', '종이에서는 링크를 누를 수 없어 주소를 글자 뒤에 함께 적습니다', '쪽 나눔은 미리보기와 조금 다를 수 있습니다 (문단 · 표 줄 단위로 나눔)'],
};

export function MdExportDialog(p: { spec: MdExportSpec; onClose: () => void; toast: (t: string) => void }) {
  const { spec } = p;
  const mem = useMemo(loadMem, []);
  const [format, setFormat] = useState<ExportFormat>(spec.format ?? 'md');
  const [combine, setCombine] = useState(false);
  const [images, setImages] = useState<ImageMode>('inline');
  const [inc, setInc] = useState<DocInclude>({ ...DEFAULT_INCLUDE, ...mem.include, verseText: false });
  const [layout, setLayout] = useState<Layout>({ ...LAYOUT0, ...mem.layout });
  const [part, setPart] = useState(0);
  const [out, setOut] = useState<Bundle | null>(null);
  const [docs, setDocs] = useState<RenderDoc[] | null>(null);
  const [docx, setDocx] = useState<{ blob: Blob; lost: string[]; name: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(true);
  const [printing, setPrinting] = useState(false);
  const live = useRef(true);
  useEffect(() => () => void (live.current = false), []);
  useEffect(() => {
    try {
      localStorage.setItem(MEM, JSON.stringify({ include: { ...inc, verseText: false }, layout }));
    } catch {
      /* 저장 못 해도 내보내기는 된다 */
    }
  }, [inc, layout]);

  const size = PART_SIZE[format];
  const parts = Math.max(1, Math.ceil(spec.count / size));
  const cur = Math.min(part, parts - 1);
  const range = parts > 1 ? { from: cur * size, to: Math.min(spec.count, (cur + 1) * size) } : {};
  const n = parts > 1 ? range.to! - range.from! : spec.count;
  const partTag = parts > 1 ? `${cur + 1}of${parts}` : '';
  const prefs = useMemo(() => prefsOf(layout), [layout]);
  const canVerse = !!spec.verses && !spec.verseBlocked;
  const useVerse = inc.verseText && canVerse;

  // 성경 본문 글 (주소마다 한 번만 찾는다)
  const verseCache = useRef(new Map<string, VerseBlock[]>());
  const versesFor = async (labels: string[]): Promise<VerseBlock[]> => {
    if (!spec.verses || !labels.length) return [];
    const key = labels.join('|');
    let v = verseCache.current.get(key);
    if (!v) verseCache.current.set(key, (v = await spec.verses(labels)));
    return v;
  };

  useEffect(() => {
    setBusy(true);
    setErr('');
    setOut(null);
    setDocs(null);
    setDocx(null);
    const t0 = performance.now();
    let stale = false;
    const run = async () => {
      if (format === 'md') {
        const ds = await spec.build({ images, headingShift: combine && n > 1 ? 1 : 0, verseText: useVerse, ...range });
        if (useVerse) for (const d of ds) if (d.kind !== 'notes') { const vb = await versesFor(scriptureOf(d)); if (vb.length) d.body = `${scriptureMd(vb, spec.verseNotice ?? '')}\n\n${d.body}`; }
        if (stale) return;
        setOut(bundle(ds, { combine, kind: spec.kind, title: spec.title, part: partTag || undefined }));
      } else {
        const ds = await spec.build({ images: inc.images ? 'inline' : 'none', target: 'html', materials: inc.materials, verseText: useVerse, ...range });
        const rd: RenderDoc[] = [];
        for (const d of ds) {
          const vb = useVerse && d.kind !== 'notes' ? await versesFor(scriptureOf(d)) : [];
          rd.push(await toRenderDoc(d, inc, vb.length ? verseHtml(vb, spec.verseNotice ?? '') : ''));
        }
        if (stale) return;
        setDocs(rd);
        if (format === 'docx') {
          const [{ buildDocx }, im] = await Promise.all([import('../../lib/docx'), import('../../editor/images')]);
          const pg = pageSize(prefs);
          const r = await buildDocx(rd, {
            title: spec.title,
            page: pg,
            margin: prefs.margin,
            size: prefs.size,
            lh: prefs.lh,
            pageBreak: inc.pageBreak,
            pageNum: layout.pageNum,
            image: async (id) => {
              const rec = await im.getImage(id);
              if (!rec?.blob) return null;
              const ok = ['image/png', 'image/jpeg', 'image/gif'].includes(rec.blob.type);
              const blob = ok ? rec.blob : await im.imageAsPng(id);
              if (!blob) return null;
              return { data: new Uint8Array(await blob.arrayBuffer()), type: ok ? rec.blob.type : 'image/png', w: rec.w || rec.pw, h: rec.h || rec.ph };
            },
          });
          if (stale) return;
          setDocx({ blob: r.blob, lost: r.lost, name: exportFileName(spec.title, KIND_TYPE[spec.kind] ?? '내보내기', 'docx', partTag || undefined) });
        }
      }
      document.documentElement.dataset.mdExportMs = String(Math.round(performance.now() - t0));
    };
    run()
      .catch((e) => live.current && !stale && setErr((e as Error).message))
      .finally(() => live.current && !stale && setBusy(false));
    return () => void (stale = true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec, format, combine, images, inc, layout.pageNum, prefs, cur, useVerse]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !printing && p.onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [p, printing]);

  const copy = async () => {
    // 복사는 그림 데이터 없이 (붙여넣을 AI 대화창 · 문서가 무거워지지 않게) — 그림은 설명 글로
    const ds = await spec.build({ images: 'none', headingShift: n > 1 ? 1 : 0, ...range });
    const text = ds.length === 1 ? docText(ds[0]) : combinedText(ds, spec.title);
    try {
      await navigator.clipboard.writeText(text);
      p.toast(`Markdown 을 복사했습니다 (${ds.length}개${ds.some((d) => d.files.length) ? ' · 그림은 설명 글로' : ''})`);
    } catch {
      p.toast('클립보드에 쓰지 못했습니다 — 내려받기를 쓰세요');
    }
  };
  const save = () => {
    if (format === 'md' && out) {
      downloadBlob(out.blob, out.filename);
      p.toast(`내보냈습니다 — ${out.filename}`);
    } else if (format === 'docx' && docx) {
      downloadBlob(docx.blob, docx.name);
      p.toast(`Word 문서를 만들었습니다 — ${docx.name}`);
    } else if (format === 'print' && docs) setPrinting(true);
  };
  const lost = format === 'md' ? (out?.lost ?? []) : [...LOSS[format], ...(docx?.lost ?? [])];
  const ready = format === 'md' ? !!out : format === 'docx' ? !!docx : !!docs;
  const setI = (k: keyof DocInclude, v: boolean) => setInc((x) => ({ ...x, [k]: v }));
  const name = `${FORMAT_LABEL[format]} 내보내기`;

  return (
    <div className="modal-backdrop md-backdrop" onPointerDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="md-dialog md-export" role="dialog" aria-modal="true" aria-label={name}>
        <div className="md-head">
          <h2>내보내기</h2>
          <button type="button" className="icon-btn" aria-label="내보내기 닫기" onClick={p.onClose}>
            ✕
          </button>
        </div>
        <p className="md-what">
          <b>{spec.title}</b> · {spec.count}개
        </p>
        <div className="md-format" role="group" aria-label="내보낼 형식">
          {(['md', 'docx', 'print'] as ExportFormat[]).map((f) => (
            <button key={f} type="button" aria-pressed={format === f} onClick={() => (setFormat(f), setPart(0))}>
              {f === 'md' ? 'Markdown (.md)' : f === 'docx' ? 'Word (.docx)' : '인쇄 · PDF'}
            </button>
          ))}
        </div>
        {parts > 1 && (
          <div className="md-parts" role="group" aria-label="나눠 만들기">
            <span>
              자료가 많아 <b>{parts}부</b>로 나눠 만듭니다 (한 부 최대 {size}개 · 기기 메모리 보호).
            </span>
            <label>
              만들 부분{' '}
              <select aria-label="만들 부분" value={cur} onChange={(e) => setPart(Number(e.target.value))}>
                {Array.from({ length: parts }, (_, i) => (
                  <option key={i} value={i}>
                    {i + 1}부 ({i * size + 1}–{Math.min(spec.count, (i + 1) * size)}번째)
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <div className="md-opts">
          {format === 'md' && n > 1 && (
            <fieldset>
              <legend>파일</legend>
              <label>
                <input type="radio" name="md-combine" checked={!combine} onChange={() => setCombine(false)} /> 자료마다 .md 파일 (ZIP 묶음)
              </label>
              <label>
                <input type="radio" name="md-combine" checked={combine} onChange={() => setCombine(true)} /> 한 파일로 합치기 (AI 에 한 번에 주기 좋음)
              </label>
            </fieldset>
          )}
          {format === 'md' && (
            <fieldset>
              <legend>그림</legend>
              <label>
                <input type="radio" name="md-img" checked={images === 'inline'} onChange={() => setImages('inline')} /> 파일 안에 넣기 (한 파일로 어디서나 보임)
              </label>
              <label>
                <input type="radio" name="md-img" checked={images === 'files'} onChange={() => setImages('files')} /> 그림 파일 따로 (ZIP 의 images 폴더 · Obsidian · Notion 가져오기에 알맞음)
              </label>
              <label>
                <input type="radio" name="md-img" checked={images === 'none'} onChange={() => setImages('none')} /> 그림 빼기 (설명 글만)
              </label>
            </fieldset>
          )}
          {format !== 'md' && (
            <fieldset>
              <legend>문서 구성</legend>
              <div className="md-inc">
                <label>
                  <input type="checkbox" checked disabled /> 제목 · 연구 내용
                </label>
                {(['scripture', 'dates', 'sources', 'tags', 'images', 'materials', 'pageBreak'] as (keyof DocInclude)[]).map((k) => (
                  <label key={k}>
                    <input type="checkbox" checked={inc[k]} onChange={(e) => setI(k, e.target.checked)} /> {INCLUDE_LABEL[k]}
                  </label>
                ))}
                <p className="md-inc-note">자료 유형 · 출처 구분(개인 · AI · 외부 · 전문 연구) · 원본 승인 표기는 항상 그대로 적습니다. 자료에 없는 내용은 만들지 않습니다.</p>
              </div>
            </fieldset>
          )}
          {spec.verses && (
            <fieldset>
              <legend>성경 본문</legend>
              <label>
                <input type="checkbox" checked={useVerse} disabled={!canVerse} onChange={(e) => setI('verseText', e.target.checked)} /> 관련 성경 본문 글 넣기
              </label>
              <p className="md-inc-note sheet-muted">{spec.verseBlocked ?? `${spec.verseNotice ?? ''} — 출처 표기를 함께 적습니다. 한 주소에 최대 40절.`}</p>
            </fieldset>
          )}
          {format !== 'md' && (
            <fieldset>
              <legend>용지 · 글자</legend>
              <div className="xc-row">
                <label>
                  용지{' '}
                  <select aria-label="용지" value={layout.paper} onChange={(e) => setLayout((x) => ({ ...x, paper: e.target.value as SermonPaper }))}>
                    {(Object.keys(PAPERS) as SermonPaper[]).map((k) => (
                      <option key={k} value={k}>
                        {PAPERS[k].label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  글자{' '}
                  <select aria-label="글자 크기" value={layout.size} onChange={(e) => setLayout((x) => ({ ...x, size: e.target.value as Layout['size'] }))}>
                    {SIZES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="xc-row">
                <label>
                  <input type="checkbox" checked={layout.pageNum} onChange={(e) => setLayout((x) => ({ ...x, pageNum: e.target.checked }))} /> 쪽 번호
                </label>
                {format === 'print' && (
                  <label>
                    <input type="checkbox" checked={!layout.color} onChange={(e) => setLayout((x) => ({ ...x, color: !e.target.checked }))} /> 흑백 인쇄
                  </label>
                )}
              </div>
            </fieldset>
          )}
        </div>
        {err && (
          <p className="md-err" role="alert">
            만들지 못했습니다: {err}
          </p>
        )}
        {ready && lost.length > 0 && (
          <div className="md-lost" role="note" aria-label={format === 'md' ? 'Markdown 으로 옮기지 못하는 서식' : `${FORMAT_LABEL[format]} 에서 달라지는 점`}>
            <b>{format === 'md' ? 'Markdown 으로 표현할 수 없어 글자만 남는 서식' : format === 'docx' ? 'Word 에서 달라지는 점' : '인쇄 · PDF 안내'}</b>
            <ul>
              {lost.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        )}
        {format === 'md' ? (
          <>
            <label className="md-preview-label" htmlFor="md-preview">
              미리보기 {out && <span className="sheet-muted">· {out.filename} · {kb(out.blob.size)}</span>}
            </label>
            <textarea id="md-preview" className="md-preview" readOnly aria-label="내보낼 Markdown 미리보기" aria-busy={busy} value={out ? shortData(out.preview).slice(0, PREVIEW) + (out.preview.length > PREVIEW ? '\n\n… (미리보기는 앞부분만)' : '') : busy ? '만드는 중…' : ''} />
          </>
        ) : (
          <DocPreview docs={docs} title={spec.title} prefs={prefs} pageBreak={inc.pageBreak} busy={busy} info={format === 'docx' && docx ? `${docx.name} · ${kb(docx.blob.size)}` : ''} />
        )}
        <p className="sheet-note md-note">
          {format === 'md' ? 'Markdown 은 자료를 다른 도구로 옮기고 다시 쓰기 위한 열린 형식입니다.' : format === 'docx' ? 'Word 문서는 Word · 한글 · LibreOffice · Google 문서에서 고쳐 쓸 수 있습니다.' : '인쇄 창에서 ‘PDF로 저장’ 을 고르면 PDF 파일이 됩니다.'} 이 기기의 원본은 바뀌지 않습니다. 모든 자료를 그대로 되살리는 복원은 설정의 <b>JSON 백업</b>을 쓰세요.
        </p>
        <div className="btn-row md-actions">
          <button type="button" className="btn primary" disabled={!ready || busy} onClick={save}>
            {format === 'md' ? `내려받기 (${out?.filename.endsWith('.zip') ? 'ZIP' : '.md'})` : format === 'docx' ? 'Word 내려받기 (.docx)' : '인쇄 · PDF 저장'}
          </button>
          {format === 'md' && (
            <button type="button" className="btn" disabled={busy} onClick={() => void copy()}>
              Markdown 복사
            </button>
          )}
          <button type="button" className="btn" onClick={p.onClose}>
            닫기
          </button>
        </div>
      </div>
      {printing && docs && (
        <Suspense fallback={null}>
          <DocPrinter docs={docs} title={spec.title} fileType={KIND_TYPE[spec.kind] ?? '문서'} prefs={prefs} pageBreak={inc.pageBreak} onDone={() => setPrinting(false)} />
        </Suspense>
      )}
    </div>
  );
}

/** Word · 인쇄 미리보기: 실제 용지 크기로 그린 뒤 창 너비에 맞게 줄임 · 쪽 나눔 안내선 · 예상 쪽 수 */
function DocPreview(p: { docs: RenderDoc[] | null; title: string; prefs: SermonPrintPrefs; pageBreak: boolean; busy: boolean; info: string }) {
  const { w, h } = pageSize(p.prefs);
  const m = p.prefs.margin;
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [pages, setPages] = useState(1);
  const bodyH = (h - m.t - m.b) * MM;
  useLayoutEffect(() => {
    const fit = () => {
      const cw = (box.current?.clientWidth ?? 600) - 24;
      setScale(Math.min(1, cw / (w * MM)));
      setPages(Math.max(1, Math.ceil(((inner.current?.scrollHeight ?? 0) - 1) / bodyH)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (box.current) ro.observe(box.current);
    if (inner.current) ro.observe(inner.current);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [w, bodyH, p.docs]);
  return (
    <>
      <p className="md-pv-info" role="status">
        미리보기 · {PAPERS[p.prefs.paper].label.split(' (')[0]} · 예상 {pages}쪽{p.info && <span className="sheet-muted"> · {p.info}</span>} <span className="sheet-muted">(붉은 점선 = 쪽 나눔)</span>
      </p>
      <div className="md-pv-doc" ref={box} aria-label="문서 미리보기" aria-busy={p.busy}>
        {p.docs ? (
          <div style={{ width: w * MM * scale, height: Math.max(h * MM, (m.t + m.b) * MM + pages * bodyH) * scale, margin: '12px auto' }}>
            <div className="md-pv-page" style={{ width: `${w}mm`, minHeight: `${h}mm`, padding: `${m.t}mm ${m.r}mm ${m.b}mm ${m.l}mm`, boxSizing: 'border-box', transform: `scale(${scale})` }}>
              <div ref={inner} className="sp-pv-body" style={{ ['--sp-page' as string]: `${bodyH}px` }}>
                <Suspense fallback={null}>
                  <DocPrintDocument docs={p.docs} title={p.title} prefs={p.prefs} pageBreak={p.pageBreak} />
                </Suspense>
              </div>
            </div>
          </div>
        ) : (
          <p className="sheet-muted" style={{ padding: 12 }}>
            만드는 중…
          </p>
        )}
      </div>
    </>
  );
}

const scriptureOf = (d: MdDocOut) => (Array.isArray(d.meta.scripture) ? d.meta.scripture : d.meta.scripture ? [String(d.meta.scripture)] : []).filter((x) => /\d/.test(x));
