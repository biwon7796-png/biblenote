import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { PAPER, type Paper, type PrintOptions } from './PrintDocument';
import { IconClose } from './Icons';
import { EDITORIAL_DESIGNS } from '../editorial/design';
import { PaperAtelierPreview, type PaperAtelierPreviewHandle } from './PaperAtelierPreview';
import type { PaInput } from '../editorial/paperAtelier';
import { printContent } from '../lib/printContent';

const MM = 96 / 25.4;

interface Props {
  opts: PrintOptions;
  setOpts: (o: PrintOptions) => void;
  verseNumbers: number[];
  hasStudy: boolean;
  onClose: () => void;
  onPrint: () => void;
  children: ReactNode;
  paperAtelier: PaInput;
}

export function PrintDialog({ opts, setOpts, verseNumbers, hasStudy, onClose, onPrint, children, paperAtelier }: Props) {
  const first = verseNumbers[0], last = verseNumbers[verseNumbers.length - 1];
  const whole = opts.from === first && opts.to === last;
  const [pages, setPages] = useState(1);
  const [engineReady, setEngineReady] = useState(false);
  const engineRef = useRef<PaperAtelierPreviewHandle>(null);
  const useEngine = opts.design === 'PA-BS-18';
  const { empty } = printContent(paperAtelier.text, paperAtelier.notes, paperAtelier.studyNotes, opts);
  const print = () => { if (empty) return; if (useEngine) void engineRef.current?.print(); else onPrint(); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      // 기존 디자인은 브라우저 인쇄에 그대로 맡긴다. 새 디자인은 미리보기와 같은 쪽을 내보내야 하므로 직접 인쇄한다
      if (useEngine && e.key.toLowerCase() === 'p' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); print(); }
    };
    document.addEventListener('keydown', k);
    document.body.classList.add('modal-open');
    return () => {
      document.removeEventListener('keydown', k);
      document.body.classList.remove('modal-open');
    };
  }, [onClose, useEngine, onPrint, empty]);
  const set = (p: Partial<PrintOptions>) => setOpts({ ...opts, ...p });

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="print-dialog" role="dialog" aria-modal="true" aria-label="출력">
        <div className="pdlg-side">
          <div className="pdlg-title">
            <h2>출력</h2>
            <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
              <IconClose />
            </button>
          </div>

          <fieldset>
            <legend>범위</legend>
            <label className="radio">
              <input type="radio" name="range" checked={whole} onChange={() => set({ from: first, to: last })} /> 이 장 전체
            </label>
            <label className="radio">
              <input type="radio" name="range" checked={!whole} onChange={() => set({ from: first, to: Math.min(last, first + 9) })} /> 절 범위
            </label>
            <div className={`range-pick ${whole ? 'dim' : ''}`}>
              <select aria-label="시작 절" value={opts.from} onChange={(e) => { const v = +e.target.value; set({ from: v, to: Math.max(v, opts.to) }); }}>
                {verseNumbers.map((n) => <option key={n} value={n}>{n}절</option>)}
              </select>
              <span>부터</span>
              <select aria-label="끝 절" value={opts.to} onChange={(e) => { const v = +e.target.value; set({ to: v, from: Math.min(v, opts.from) }); }}>
                {verseNumbers.map((n) => <option key={n} value={n}>{n}절</option>)}
              </select>
              <span>까지</span>
            </div>
          </fieldset>

          <fieldset>
            <legend>용지</legend>
            <div className="seg">
              {(['A4', 'A5', 'B5'] as Paper[]).map((p) => (
                <button key={p} type="button" aria-pressed={opts.paper === p} onClick={() => set({ paper: p })}>
                  {p}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>디자인</legend>
            <select aria-label="출력 디자인" value={opts.design} onChange={(e) => set({ design: e.target.value as PrintOptions['design'] })}>
              {EDITORIAL_DESIGNS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          </fieldset>

          <fieldset>
            <legend>내용</legend>
            <label className="check">
              <input type="checkbox" checked={opts.includeScripture} onChange={(e) => set({ includeScripture: e.target.checked })} /> 성경 본문
            </label>
            <label className="check">
              <input type="checkbox" checked={opts.includeNotes} onChange={(e) => set({ includeNotes: e.target.checked })} /> 본문 필기
            </label>
            <label className={`check ${hasStudy ? '' : 'dim'}`}>
              <input type="checkbox" checked={opts.includeStudy} onChange={(e) => set({ includeStudy: e.target.checked })} /> 연구 노트
              {!hasStudy && <small> (없음)</small>}
            </label>
            <label className="check">
              <input type="checkbox" checked={opts.includeSources !== false} onChange={(e) => set({ includeSources: e.target.checked })} /> 참고문헌 · 인용 출처
            </label>
          </fieldset>

          <p className="pdlg-hint">
            인쇄 창에서 대상(프린터)을 <b>‘PDF로 저장’</b>으로 고르면 PDF 파일이 만들어집니다. 펜 색이 흐리게 나오면 인쇄 창의 ‘배경 그래픽’을 켜 주세요.
          </p>
          <div className="pdlg-actions">
            <span className="pdlg-pages">{opts.paper} · {empty ? '출력할 내용 없음' : `${useEngine && engineReady ? '' : '약 '}${pages}쪽`}</span>
            <button type="button" className="btn primary" onClick={print} disabled={empty || (useEngine && !engineReady)}>
              인쇄 · PDF 저장
            </button>
          </div>
        </div>
        <div className="pdlg-preview" aria-label="인쇄 미리보기">
          {empty ? <p className="bn-pa-status pdlg-empty" role="status">출력할 내용이 없습니다. 왼쪽 ‘내용’에서 하나 이상 골라 주세요.</p>
            : useEngine ? <PaperAtelierPreview ref={engineRef} input={paperAtelier} onPages={setPages} onReady={setEngineReady} />
            : <PagedPreview paper={opts.paper} onPages={setPages} deps={JSON.stringify(opts)}>{children}</PagedPreview>}
        </div>
      </div>
    </div>
  );
}

/** CSS 다단(column)으로 쪽을 나눠 실제 인쇄와 같은 흐름의 쪽 미리보기를 만든다 */
function PagedPreview({ paper, children, onPages, deps }: { paper: Paper; children: ReactNode; onPages: (n: number) => void; deps: string }) {
  const { w, h, m } = PAPER[paper];
  const pageW = w * MM, pageH = h * MM, gap = 28;
  const contentW = (w - m.left - m.right) * MM, contentH = (h - m.top - m.bottom) * MM;
  const colGap = pageW - contentW + gap;
  const flow = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(1);
  const [zoom, setZoom] = useState(0.6);

  useLayoutEffect(() => {
    const measure = () => {
      const el = flow.current;
      if (!el) return;
      const n = Math.max(1, Math.round((el.scrollWidth + colGap) / (contentW + colGap)));
      setPages(n);
      onPages(n);
      const avail = box.current!.clientHeight - 48;
      const availW = box.current!.clientWidth - 32;
      // 넓은 화면은 두 쪽이 나란히 보이게, 휴대폰은 한 쪽 높이에 맞춘다
      setZoom(Math.min(1, avail / pageH, window.innerWidth < 760 ? availW / pageW : availW / (Math.min(n, 2) * pageW + (n > 1 ? gap : 0))));
    };
    measure();
    void document.fonts?.ready.then(measure);
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [paper, deps, colGap, contentW, pageH, pageW, onPages]);

  return (
    <div className="pp-scroll" ref={box}>
      <div className="pp-strip" style={{ zoom, width: pages * (pageW + gap) - gap, height: pageH }}>
        {Array.from({ length: pages }, (_, i) => (
          <div key={i} className="pp-sheet" style={{ left: i * (pageW + gap), width: pageW, height: pageH }}>
            <span className="pp-folio" style={{ bottom: (m.bottom * MM) / 2 - 6 }}>{i + 1}</span>
          </div>
        ))}
        <div
          ref={flow}
          className="pp-flow"
          style={{ left: m.left * MM, top: m.top * MM, width: contentW, height: contentH, columnWidth: contentW, columnGap: colGap }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
