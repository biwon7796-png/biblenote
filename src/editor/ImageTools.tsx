/**
 * 연구 노트 그림 도구 — 그림을 골랐을 때만 나타나는 작은 도구 줄 · 그림 정보(제목 · 캡션 · 대체 텍스트 · 출처) · Mermaid 코드 창.
 * 기본 서식 도구 모음은 그대로 두고, 그림 관련 단추는 여기에만 둔다.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import { NodeSelection } from '@tiptap/pm/state';
import { FIG_DEFAULTS, type FigAttrs } from './figure';
import { imageAsPng, imageErrorText, imageUrl, importImage, openLightbox } from './images';
import { looksMermaid, renderMermaid, renderMermaidSvg } from './mermaid';

// ── 알림 · 창 열기 (도구 모음 ↔ 편집 영역: 편집기 DOM 의 사용자 이벤트로) ──
/** 편집기 DOM (아직 붙지 않았거나 닫혔으면 null — 비동기 작업이 끝난 뒤 불려도 안전하게) */
function edDom(editor: Editor): HTMLElement | null {
  if (editor.isDestroyed) return null;
  try {
    return editor.view.dom;
  } catch {
    return null;
  }
}
export function notify(editor: Editor, text: string) {
  edDom(editor)?.dispatchEvent(new CustomEvent('bn-notice', { detail: text, bubbles: true }));
}
export function openMermaid(editor: Editor, detail: { code?: string; pos?: number } = {}) {
  edDom(editor)?.dispatchEvent(new CustomEvent('bn-mermaid', { detail, bubbles: true }));
}
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/heic,image/heif,.png,.jpg,.jpeg,.webp,.gif,.svg,.heic';

/** 그림 파일 여러 개 → 저장 → 편집기에 차례로 넣기 (at: 끌어 놓은 자리) */
export async function insertImageFiles(editor: Editor, files: File[], at?: number) {
  const list = files.filter((f) => f.size > 0);
  if (!list.length) return;
  notify(editor, list.length > 1 ? `이미지 ${list.length}개를 넣는 중…` : '이미지를 넣는 중…');
  const nodes: { type: 'bnImage'; attrs: FigAttrs }[] = [];
  const errs: string[] = [];
  for (const f of list) {
    try {
      const r = await importImage(f);
      nodes.push({ type: 'bnImage', attrs: { ...FIG_DEFAULTS, id: r.id, w: r.w, h: r.h, kind: r.kind, alt: '' } });
    } catch (e) {
      errs.push(`${f.name || '이미지'}: ${imageErrorText(e)}`);
    }
  }
  if (editor.isDestroyed) return;
  if (nodes.length) {
    const pos = at ?? editor.state.selection.from;
    editor.chain().focus().insertContentAt(Math.min(pos, editor.state.doc.content.size), nodes).run();
  }
  notify(editor, [nodes.length ? `이미지 ${nodes.length}개를 넣었습니다 — 그림을 누르면 크기 · 정렬 · 캡션 · 출처를 고칠 수 있습니다.` : '', ...errs].filter(Boolean).join('\n'));
}

/** 클립보드 · 끌어 놓기 자료에서 그림 파일만 */
export function imageFilesOf(dt: DataTransfer | null | undefined): File[] {
  if (!dt) return [];
  const out: File[] = [];
  for (const f of [...(dt.files ?? [])]) if (/^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|svg|heic|heif)$/i.test(f.name)) out.push(f);
  if (!out.length) {
    for (const it of [...(dt.items ?? [])]) {
      if (it.kind === 'file' && /^image\//.test(it.type)) {
        const f = it.getAsFile();
        if (f) out.push(f);
      }
    }
  }
  return out;
}

const SIZES = [25, 33, 50, 66, 75, 100];

/** 고른 그림 (없으면 null) */
function selectedImage(ed: Editor | null) {
  if (!ed) return null;
  const sel = ed.state.selection;
  if (!(sel instanceof NodeSelection) || sel.node.type.name !== 'bnImage') return null;
  return { pos: sel.from, attrs: sel.node.attrs as unknown as FigAttrs };
}

/** 그림을 골랐을 때만 보이는 도구 줄 (편집 영역 위에 떠 있음) */
export function ImageBar({ editor, wrap }: { editor: Editor; wrap: RefObject<HTMLDivElement | null> }) {
  const img = useEditorState({ editor, selector: ({ editor: ed }) => selectedImage(ed), equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  const [info, setInfo] = useState(false);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!img) {
      setInfo(false);
      setAt(null);
      return;
    }
    const place = () => {
      if (editor.isDestroyed) return;
      let dom: HTMLElement | null = null;
      try {
        // 편집기 화면이 아직 붙지 않았거나(처음 열 때) 이미 떨어졌으면 건너뜀 — 예외가 화면 전체를 멈추지 않게
        dom = editor.view.nodeDOM(img.pos) as HTMLElement | null;
      } catch {
        return;
      }
      const box = wrap.current?.getBoundingClientRect();
      if (!dom || !box) return;
      const r = (dom.querySelector('figure') ?? dom).getBoundingClientRect();
      const h = bar.current?.offsetHeight ?? 40;
      const y = r.top - box.top - h - 6;
      setAt({ x: Math.max(0, Math.min(r.left - box.left, box.width - (bar.current?.offsetWidth ?? 300))), y: y < -box.top + 60 ? r.bottom - box.top + 6 : y });
    };
    place();
    const t = window.setTimeout(place, 50);
    window.addEventListener('resize', place);
    return () => (window.clearTimeout(t), window.removeEventListener('resize', place));
  }, [img, editor, wrap, info]);
  if (!img) return null;
  const a = img.attrs;
  const set = (p: Partial<FigAttrs>, focus = true) => {
    const c = editor.chain();
    (focus ? c.focus() : c).command(({ tr }) => (tr.setNodeMarkup(img.pos, undefined, { ...a, ...p }), true)).setNodeSelection(img.pos).run();
  };
  const zoom = async () => {
    if (!a.id) return;
    const u = await imageUrl(a.id);
    if (u) openLightbox(u, a.alt, [a.title, a.caption].filter(Boolean).join(' — '));
    else notify(editor, '이 기기에 이 이미지 파일이 없습니다 (다른 기기에서 넣은 그림일 수 있습니다).');
  };
  const copy = async () => {
    try {
      const png = a.id ? await imageAsPng(a.id) : null;
      if (!png) throw new Error('이 기기에 이미지 파일이 없습니다.');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      notify(editor, '이미지를 클립보드에 복사했습니다 (다른 앱에 붙여넣을 수 있습니다).');
    } catch (e) {
      notify(editor, `이미지를 복사하지 못했습니다 — ${(e as Error).message}`);
    }
  };
  const fetchExt = async () => {
    if (!a.ext) return;
    const host = (() => {
      try {
        return new URL(a.ext).host;
      } catch {
        return a.ext;
      }
    })();
    if (!window.confirm(`이 외부 주소에 접속해 이미지를 받아 이 기기에 저장합니다.\n\n${host}\n\n(그 사이트에 이 기기의 접속 기록이 남습니다. 저작권을 확인하세요.) 계속할까요?`)) return;
    notify(editor, '외부 이미지를 받는 중…');
    try {
      const res = await fetch(a.ext, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const r = await importImage(await res.blob());
      set({ id: r.id, ext: null, w: r.w, h: r.h, kind: r.kind, source: a.source || host });
      notify(editor, '외부 이미지를 이 기기에 저장했습니다. 출처를 확인하세요.');
    } catch (e) {
      notify(editor, `받지 못했습니다 — 그 사이트가 다른 앱에서 받아 가는 것을 막았거나 연결할 수 없습니다 (${(e as Error).message}). 이미지를 직접 저장한 뒤 ‘교체’ 로 넣으세요.`);
    }
  };
  const replace = async (f: File | undefined) => {
    if (!f) return;
    try {
      const r = await importImage(f);
      set({ id: r.id, ext: null, w: r.w, h: r.h, kind: r.kind, mermaid: '' });
      notify(editor, '이미지를 바꿨습니다 (제목 · 캡션 · 출처는 그대로).');
    } catch (e) {
      notify(editor, imageErrorText(e));
    }
  };
  const width = a.width ?? '';
  return (
    <div ref={bar} className="bn-imgbar" role="toolbar" aria-label="그림 도구" style={at ? { left: at.x, top: at.y } : { visibility: 'hidden' }} onMouseDown={(e) => (e.target as HTMLElement).tagName !== 'INPUT' && (e.target as HTMLElement).tagName !== 'SELECT' && (e.target as HTMLElement).tagName !== 'TEXTAREA' && e.preventDefault()}>
      <div className="bn-imgbar-row">
        <label className="bn-imgbar-size" title="크기 — 가로세로 비율은 항상 유지됩니다. 그림 오른쪽 아래 손잡이를 끌어도 됩니다">
          <span>크기</span>
          <select aria-label="그림 크기" value={String(width)} onChange={(e) => set({ width: e.target.value ? Number(e.target.value) : null })}>
            <option value="">원본 크기</option>
            {SIZES.map((s) => (
              <option key={s} value={s}>
                {s === 100 ? '본문 너비 (100%)' : `${s}%`}
              </option>
            ))}
            {typeof width === 'number' && !SIZES.includes(width) && <option value={width}>{width}%</option>}
          </select>
        </label>
        <span className="bn-imgbar-sep" />
        {(['left', 'center', 'right'] as const).map((al) => (
          <button key={al} type="button" className="bn-ib" aria-pressed={a.align === al} title={{ left: '왼쪽 정렬', center: '가운데 정렬', right: '오른쪽 정렬' }[al]} aria-label={{ left: '그림 왼쪽 정렬', center: '그림 가운데 정렬', right: '그림 오른쪽 정렬' }[al]} onClick={() => set({ align: al })}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x={al === 'left' ? 3 : al === 'center' ? 7 : 11} y="6" width="10" height="9" rx="1.5" fill="currentColor" opacity=".35" />
              <path d="M3 19h18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        ))}
        <span className="bn-imgbar-sep" />
        {a.id && (
          <button type="button" className="bn-ib txt" onClick={zoom} title="크게 보기">
            확대
          </button>
        )}
        <button type="button" className="bn-ib txt" aria-expanded={info} onClick={() => setInfo((v) => !v)} title="제목 · 캡션 · 대체 텍스트 · 출처">
          캡션 · 출처
        </button>
        {a.ext && (
          <button type="button" className="bn-ib txt strong" onClick={fetchExt} title="외부 주소에서 받아 이 기기에 저장 (누를 때만 접속)">
            가져오기
          </button>
        )}
        {(a.mermaid || a.kind === 'diagram') && (
          <button type="button" className="bn-ib txt" onClick={() => openMermaid(editor, { code: a.mermaid, pos: img.pos })} title={a.mermaid ? 'Mermaid 원본 코드를 보고 고쳐 다시 그리기' : '원본 코드가 없는 그림입니다 — 코드를 넣어 다시 그릴 수 있습니다'}>
            코드
          </button>
        )}
        <button type="button" className="bn-ib txt" onClick={() => file.current?.click()} title="다른 이미지 파일로 바꾸기">
          교체
        </button>
        {a.id && (
          <button type="button" className="bn-ib txt" onClick={copy} title="이미지를 클립보드에 복사">
            복사
          </button>
        )}
        <button type="button" className="bn-ib txt danger" onClick={() => editor.chain().focus().deleteSelection().run()} title="그림 지우기 (실행 취소로 되돌릴 수 있음)">
          삭제
        </button>
        <input ref={file} type="file" accept={IMAGE_ACCEPT} hidden onChange={(e) => (void replace(e.target.files?.[0]), (e.target.value = ''))} />
      </div>
      {info && (
        <div className="bn-imgbar-info">
          {(
            [
              ['title', '제목', '예: 아브라함의 계보'],
              ['caption', '캡션', '그림 아래에 보일 설명'],
              ['alt', '대체 텍스트', '그림을 볼 수 없을 때 · 텍스트만 붙여넣기 · 화면 읽기에 쓰는 설명'],
              ['source', '출처 · 저작권', '예: 자료 이름, 만든 이, 이용 조건'],
            ] as const
          ).map(([k, l, ph]) => (
            <label key={k}>
              <span>{l}</span>
              {k === 'caption' || k === 'alt' ? (
                <textarea rows={2} value={a[k]} placeholder={ph} maxLength={1000} onChange={(e) => set({ [k]: e.target.value.replace(/\n+/g, ' ') }, false)} />
              ) : (
                <input value={a[k]} placeholder={ph} maxLength={k === 'title' ? 300 : 500} onChange={(e) => set({ [k]: e.target.value }, false)} />
              )}
            </label>
          ))}
          <p className="bn-imgbar-note">
            {a.ext ? `외부 주소 그림 — 자동으로 불러오지 않습니다: ${a.ext}` : a.w && a.h ? `원본 ${a.w} × ${a.h} · 이 기기에만 저장됨` : '이 기기에만 저장됨'}
            {a.mermaid ? ' · Mermaid 원본 코드 보존' : ''}
          </p>
        </div>
      )}
    </div>
  );
}

/** Mermaid 코드 → 미리 보기 → 넣기 / 바꾸기 (원본 코드는 그림에 함께 저장) */
export function MermaidDialog({ editor, init, onClose }: { editor: Editor; init: { code?: string; pos?: number }; onClose: () => void }) {
  const [code, setCode] = useState(init.code ?? '');
  const [preview, setPreview] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const editing = init.pos != null;
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), onClose());
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [onClose]);
  const show = async () => {
    setErr('');
    setBusy(true);
    try {
      const svg = await renderMermaidSvg(code);
      setPreview(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })));
    } catch (e) {
      setPreview(null);
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const apply = async () => {
    setErr('');
    setBusy(true);
    try {
      const r = await renderMermaid(code);
      const alt = r.labels.length ? `다이어그램: ${r.labels.join(', ')}`.slice(0, 1000) : '';
      if (editor.isDestroyed) return;
      if (editing) {
        const node = editor.state.doc.nodeAt(init.pos!);
        if (node?.type.name !== 'bnImage') throw new Error('고칠 그림을 찾지 못했습니다 — 문서가 바뀌었습니다.');
        const old = node.attrs as unknown as FigAttrs;
        editor
          .chain()
          .focus()
          .command(({ tr }) => (tr.setNodeMarkup(init.pos!, undefined, { ...old, id: r.id, ext: null, w: r.w, h: r.h, kind: 'diagram', mermaid: r.mermaid, alt: old.alt && !old.alt.startsWith('다이어그램:') ? old.alt : alt }), true))
          .setNodeSelection(init.pos!)
          .run();
      } else {
        editor.chain().focus().insertContent({ type: 'bnImage', attrs: { ...FIG_DEFAULTS, id: r.id, w: r.w, h: r.h, kind: 'diagram', mermaid: r.mermaid, alt } }).run();
      }
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  return (
    <div className="bn-mmd-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bn-mmd" role="dialog" aria-modal="true" aria-label="Mermaid 다이어그램">
        <h3>{editing ? 'Mermaid 원본 코드' : 'Mermaid 다이어그램 넣기'}</h3>
        <p className="bn-mmd-note">흐름도 · 순서도 · 계보도 · 마인드맵 · 관계도 · 타임라인 · 시퀀스 다이어그램. 이 기기 안에서 그리며, 코드의 글자 · 연결 · 방향을 바꾸지 않습니다. 원본 코드는 그림과 함께 저장되어 나중에 고칠 수 있습니다.</p>
        <textarea
          ref={box}
          className="bn-mmd-code"
          aria-label="Mermaid 코드"
          spellCheck={false}
          value={code}
          placeholder={'flowchart TD\n  A[아브라함] --> B[이삭]\n  B --> C[야곱]'}
          onChange={(e) => (setCode(e.target.value), setPreview(null))}
        />
        {err && (
          <p className="bn-mmd-err" role="alert">
            {err}
          </p>
        )}
        {preview && <img className="bn-mmd-preview" src={preview} alt="미리 보기" />}
        <div className="bn-mmd-btns">
          <button type="button" className="btn" disabled={busy || !code.trim()} onClick={show}>
            미리 보기
          </button>
          <button type="button" className="btn primary" disabled={busy || !looksMermaid(code)} onClick={apply}>
            {busy ? '그리는 중…' : editing ? '다시 그리기' : '넣기'}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
