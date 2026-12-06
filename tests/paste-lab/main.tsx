/**
 * 붙여넣기 진단 페이지 — 실제 스마트폰에서 앱의 연구 노트 편집기(RichEditor, 같은 코드)에 붙여넣고
 *  1) 결과 서식(제목 · 굵게 · 목록 · 표 · 문단)을 세고
 *  2) 휴대폰이 실제로 넘긴 클립보드 형식과 입력 이벤트(paste · beforeinput · 조합)를 기록해
 *  3) 보고서로 복사한다 (서버로 보내지 않음 — 이 페이지 안에서만).
 * 앱 번들에는 들어가지 않는다. 빌드: tests/paste-lab/vite.config.ts
 */
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Editor } from '@tiptap/react';
import '@fontsource/noto-serif-kr/400.css';
import '@fontsource/noto-serif-kr/600.css';
import '../../src/styles/app.css';
import '../../src/styles/research.css';
import '../../src/styles/themes.css';
import '../../src/editor/rich.css';
import { RichEditor } from '../../src/editor/RichEditor';

declare const __LAB_SHA__: string;

type Ev = Record<string, unknown> & { t: number; type: string };
const MAX = 60000;
const cut = (s: string, n = MAX) => (s.length > n ? `${s.slice(0, n)}…(+${s.length - n})` : s);

function dtInfo(dt: DataTransfer | null | undefined) {
  if (!dt) return null;
  const types = [...dt.types];
  const data: Record<string, string> = {};
  for (const ty of types) {
    if (ty === 'Files') continue;
    try {
      data[ty] = cut(dt.getData(ty));
    } catch (e) {
      data[ty] = `(읽기 실패: ${(e as Error).message})`;
    }
  }
  return { types, data, files: [...dt.files].map((f) => ({ name: f.name, type: f.type, size: f.size })) };
}

/** 편집기 HTML 의 서식 개수 */
function count(html: string) {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
  const n = (s: string) => d.querySelectorAll(s).length;
  const raw = d.textContent ?? '';
  return {
    제목: n('h1,h2,h3,h4,h5,h6'),
    굵게: n('strong,b'),
    목록항목: n('li'),
    표: n('table'),
    표칸: n('td,th'),
    문단: n('p'),
    인용: n('blockquote'),
    남은기호: (raw.match(/(^|\n)\s*#{1,6}\s|\*\*|\|\s*-{3,}/g) ?? []).length,
  };
}

function Lab() {
  const [html, setHtml] = useState('');
  const [log, setLog] = useState<Ev[]>([]);
  const [copied, setCopied] = useState('');
  const [key, setKey] = useState(0);
  const t0 = useRef(performance.now());
  const box = useRef<HTMLDivElement>(null);
  const push = (e: Ev) => setLog((l) => [...l.slice(-199), e]);

  useEffect(() => {
    const el = box.current!;
    const at = () => Math.round(performance.now() - t0.current);
    const onPaste = (e: ClipboardEvent) => push({ t: at(), type: 'paste', clip: dtInfo(e.clipboardData) });
    const onBefore = (e: Event) => {
      const ev = e as InputEvent;
      const rec: Ev = { t: at(), type: 'beforeinput', inputType: ev.inputType, data: ev.data == null ? null : cut(ev.data, 4000), dataLen: ev.data?.length ?? 0, lines: ev.data ? ev.data.split('\n').length : 0, isComposing: ev.isComposing, cancelable: ev.cancelable, dt: dtInfo(ev.dataTransfer) };
      push(rec);
      // 편집기 처리(뒤 단계)가 막았는지
      setTimeout(() => push({ t: at(), type: 'beforeinput:결과', inputType: ev.inputType, defaultPrevented: ev.defaultPrevented }), 0);
    };
    const onInput = (e: Event) => {
      const ev = e as InputEvent;
      push({ t: at(), type: 'input', inputType: ev.inputType, dataLen: ev.data?.length ?? 0, isComposing: ev.isComposing });
    };
    const onComp = (e: CompositionEvent) => push({ t: at(), type: e.type, dataLen: e.data?.length ?? 0, lines: e.data ? e.data.split('\n').length : 0, data: e.type === 'compositionend' ? cut(e.data ?? '', 4000) : undefined });
    const onKey = (e: KeyboardEvent) => push({ t: at(), type: 'keydown', key: e.key, keyCode: e.keyCode, ctrl: e.ctrlKey || e.metaKey });
    el.addEventListener('paste', onPaste, true);
    el.addEventListener('beforeinput', onBefore, true);
    el.addEventListener('input', onInput, true);
    el.addEventListener('compositionstart', onComp, true);
    el.addEventListener('compositionend', onComp, true);
    el.addEventListener('keydown', onKey, true);
    return () => {
      el.removeEventListener('paste', onPaste, true);
      el.removeEventListener('beforeinput', onBefore, true);
      el.removeEventListener('input', onInput, true);
      el.removeEventListener('compositionstart', onComp, true);
      el.removeEventListener('compositionend', onComp, true);
      el.removeEventListener('keydown', onKey, true);
    };
  }, [key]);

  const c = count(html);
  const report = JSON.stringify({ 진단: 'BibleNote 붙여넣기', 빌드: __LAB_SHA__, 시각: new Date().toString(), 기기: navigator.userAgent, 화면: `${innerWidth}×${innerHeight}@${devicePixelRatio}`, 결과: c, 이벤트: log, 편집기HTML: cut(html, 30000) }, null, 1);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report);
      setCopied('복사했습니다 — 대화창에 붙여넣어 보내 주세요.');
    } catch {
      setCopied('자동 복사가 막혔습니다 — 아래 칸을 길게 눌러 모두 선택 → 복사해 주세요.');
    }
  };
  const reset = () => (setHtml(''), setLog([]), setCopied(''), (t0.current = performance.now()), setKey((k) => k + 1));
  const ok = (v: number) => (v > 0 ? 'lab-ok' : 'lab-no');

  return (
    <main className="lab">
      <h1>붙여넣기 진단</h1>
      <p className="lab-sub">
        앱의 연구 노트 편집기와 <b>같은 코드</b>(PR #44 · 빌드 <code>{__LAB_SHA__}</code>)입니다. 저장되지 않고, 어디로도 보내지 않습니다.
      </p>
      <ol className="lab-steps">
        <li>ChatGPT 앱에서 답변을 복사합니다 (답변 아래 복사 단추).</li>
        <li>아래 칸을 눌러 붙여넣습니다 — 길게 눌러 ‘붙여넣기’, 그다음 키보드의 클립보드 칸으로도 한 번씩.</li>
        <li>결과를 확인하고 <b>진단 보고서 복사</b> → 대화창에 붙여넣어 보내 주세요.</li>
      </ol>
      <div className="lab-ed rt-host" ref={box}>
        <RichEditor key={key} body="" rich="" placeholder="여기에 붙여넣기" label="붙여넣기 시험 칸" onChange={(p) => setHtml(p.rich)} onActivate={(_e: Editor) => {}} onRelease={(_e: Editor) => {}} />
      </div>
      <div className="lab-res" role="status" aria-label="붙여넣은 결과">
        {Object.entries(c).map(([k, v]) => (
          <span key={k} className={k === '남은기호' ? (v ? 'lab-no' : 'lab-ok') : ok(v)}>
            {k} {v}
          </span>
        ))}
      </div>
      <div className="lab-btns">
        <button type="button" className="btn primary" onClick={copy}>
          진단 보고서 복사
        </button>
        <button type="button" className="btn" onClick={reset}>
          지우고 다시
        </button>
      </div>
      {copied && <p className="lab-sub">{copied}</p>}
      <details>
        <summary>기록된 이벤트 {log.length}개</summary>
        <ul className="lab-log">
          {log.map((e, i) => (
            <li key={i}>
              <b>{e.type}</b> {e.inputType ? String(e.inputType) : ''} {'dataLen' in e ? `· ${e.dataLen}자` : ''} {'lines' in e && e.lines ? `· ${e.lines}줄` : ''}{' '}
              {e.type === 'paste' ? `· ${((e.clip as { types: string[] } | null)?.types ?? []).join(', ')}` : ''}
              {'defaultPrevented' in e ? `· 막음 ${e.defaultPrevented ? '예' : '아니오'}` : ''}
            </li>
          ))}
        </ul>
      </details>
      <textarea className="lab-rep" readOnly value={report} aria-label="진단 보고서" />
    </main>
  );
}

const css = `
.lab{max-width:760px;margin:0 auto;padding:16px max(16px,env(safe-area-inset-left)) 40px;font-size:16px}
.lab h1{font-size:24px;margin:4px 0 6px}
.lab-sub{color:var(--muted,#666);font-size:14px;margin:4px 0}
.lab-steps{padding-left:20px;font-size:14.5px;margin:8px 0 12px}
.lab-ed{border:1px solid var(--rule-strong,#ccc);border-radius:10px;padding:8px 12px;min-height:220px;background:var(--surface,#fff);position:relative}
.lab-ed .ProseMirror{min-height:200px;outline:none}
.lab-res{display:flex;flex-wrap:wrap;gap:6px;margin:96px 0 10px}
.lab-res span{font-size:13px;padding:3px 8px;border-radius:999px;border:1px solid}
.lab-ok{border-color:#2f7d4a;color:#2f7d4a}.lab-no{border-color:#999;color:#777}
.lab-res .lab-no:last-child{border-color:#b83232;color:#b83232}
.lab-btns{display:flex;gap:8px;flex-wrap:wrap}.lab-btns .btn{min-height:44px}
.lab-log{font-size:12.5px;padding-left:18px;max-height:240px;overflow:auto}
.lab-rep{width:100%;height:140px;margin-top:10px;font:12px ui-monospace,monospace}
`;
const st = document.createElement('style');
st.textContent = css;
document.head.appendChild(st);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Lab />
  </StrictMode>,
);
