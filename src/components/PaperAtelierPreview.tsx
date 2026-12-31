import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { typeset, type PaInput, type PaPublication } from '../editorial/paperAtelier';

export interface PaperAtelierPreviewHandle { print: () => Promise<void> }
interface Props { input: PaInput; onPages: (n: number) => void; onReady: (ready: boolean) => void }

/** Paper Atelier 원본 엔진이 만든 쪽을 그대로 보여 준다. 인쇄·PDF 도 같은 쪽을 쓴다 */
export const PaperAtelierPreview = forwardRef<PaperAtelierPreviewHandle, Props>(function PaperAtelierPreview({ input, onPages, onReady }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const current = useRef<PaPublication | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [notices, setNotices] = useState<string[]>([]);
  const [fit, setFit] = useState({ scale: 0.6, w: 0, h: 0 });

  useImperativeHandle(ref, () => ({ print: async () => { await current.current?.print(); } }), []);

  useEffect(() => {
    let active = true;
    current.current = null;
    onReady(false);
    setState('loading');
    typeset(input, host.current!, () => active).then((r) => {
      if (!active || !r) return;
      current.current = r;
      setNotices(r.notices);
      onPages(r.pages.length);
      onReady(true);
      setState('ready');
    }, (e: Error) => {
      if (!active) return;
      host.current?.replaceChildren();
      setError(e.message);
      setState('error');
    });
    return () => { active = false; };
  }, [input, onPages, onReady]);

  useEffect(() => {
    const el = box.current!;
    const measure = () => {
      const page = host.current?.querySelector<HTMLElement>('.ed-page');
      if (!page) return;
      const pad = parseFloat(getComputedStyle(el).paddingLeft) * 2;
      const scale = Math.min(1, (el.clientWidth - pad) / page.offsetWidth);
      setFit({ scale, w: page.offsetWidth * scale, h: host.current!.offsetHeight * scale });
    };
    const size = new ResizeObserver(measure);
    size.observe(el);
    const pages = new MutationObserver(measure);
    pages.observe(host.current!, { childList: true });
    return () => { size.disconnect(); pages.disconnect(); };
  }, []);

  return (
    <div className="bn-pa-scroll" ref={box} data-engine="paper-atelier" data-ready={state === 'ready'} aria-busy={state === 'loading'}>
      {state === 'loading' && <p className="bn-pa-status" role="status">쪽을 나누는 중…</p>}
      {state === 'error' && <p className="bn-pa-status" role="alert">{error}</p>}
      {state === 'ready' && notices.map((n) => <p key={n} className="bn-pa-status" role="note">{n}</p>)}
      {/* CSS zoom 은 글자 폭을 다시 계산해 줄 나눔이 인쇄와 달라진다 → 배치가 그대로인 transform 으로만 줄인다 */}
      <div className="bn-pa-fit" style={{ width: fit.w, height: fit.h }}>
        <div className="bn-pa-preview" ref={host} style={{ transform: `scale(${fit.scale})` }} />
      </div>
    </div>
  );
});
