/**
 * 본문 속 원어 보기 (BN-INLINE-ORIGINAL-LANGUAGE-READER-01) — 절 바로 아래 원어 본문, 낱말을 누르면 그 아래 풀이.
 *
 * 자료 읽기와 낱말 풀이는 원어 탐구(OriginalView)의 것을 그대로 쓴다. 지금 읽는 장의 절만 풀고, 풀이는 장 전체에서 한 낱말만 펼친다.
 * 개역한글 낱말과 짝짓지 않으며, 이어지지 않은 절은 이유만 보인다.
 */
import { memo, useEffect, useRef, useSyncExternalStore, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import type { VerseRef } from '../types';
import { getOriginal, load, Sources, WordBody, type Loaded } from './OriginalView';
import { relayoutPages, type InlinePref } from './inlinePref';
import { pieces } from './pieces';
import './explore.css';

type State = { key: string; data: Loaded | null; fail: boolean; open: { verse: number; i: number } | null };
let state: State = { key: '', data: null, fail: false, open: null };
const subs = new Set<() => void>();
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
const put = (n: Partial<State>) => {
  state = { ...state, ...n };
  subs.forEach((f) => f());
};
const useStore = <T,>(pick: (s: State) => T) => useSyncExternalStore(subscribe, () => pick(state));

/** 장을 넘길 때마다 같은 책을 다시 읽지 않게 지금 책과 풀이표만 들고 있는다. 서비스 워커를 거치지 않은 읽기는 오프라인에 남지 않으므로 들고 있지 않는다 */
const held = new Map<string, Promise<unknown>>();
const get = (path: string) => {
  const hit = held.get(path);
  if (hit) return hit;
  const r = getOriginal(path);
  if (navigator.serviceWorker?.controller) {
    const book = /^(oshb|tagnt)\//;
    if (book.test(path)) for (const k of [...held.keys()]) if (book.test(k)) held.delete(k);
    held.set(path, r);
    r.catch(() => held.delete(path));
  }
  return r;
};

/** 위쪽 내용이 늘거나 줄어도 보고 있던 곳이 움직이지 않게 한다 (사파리에는 스크롤 고정 기능이 없다) */
function keepPlace(el: Element | null | undefined, change: () => void) {
  const y = el?.getBoundingClientRect().top;
  flushSync(change);
  if (!el || y === undefined || el.closest('.paged')) return;
  const d = el.getBoundingClientRect().top - y;
  if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' });
}

/** 장 머리의 상태 줄 — 읽는 중 · 실패 · 표기 안내 · 판본 */
export function InlineBar({ book, chapter, verses, pref, restore }: { book: string; chapter: number; verses: number[]; pref: InlinePref; /** 앱을 다시 열었을 때 돌아갈 자리 (한 번만) */ restore: { current: { key: string; y: number } | null } }) {
  const key = `${book}.${chapter}`;
  const cur = useStore((s) => (s.key === key ? s : null));
  const run = () => {
    put({ key, data: null, fail: false, open: null });
    const refs: VerseRef[] = verses.map((verse) => ({ book, chapter, verse }));
    // 글꼴까지 온 뒤에 한 번에 그린다 — 나중에 글꼴이 바뀌며 줄 높이가 달라지면 읽던 자리가 밀린다
    const fonts = Promise.race([
      Promise.all([document.fonts.load('20px "Noto Serif Hebrew"', 'א'), document.fonts.load('20px "Gentium Book Plus"', 'λἀāḥ')]).catch(() => {}),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
    load(refs, get).then(
      async (data) => {
        await fonts;
        if (state.key !== key) return;
        const back = restore.current?.key === key ? restore.current.y : 0;
        restore.current = null;
        const max = document.documentElement.scrollHeight - innerHeight;
        const untouched = back > 0 && Math.abs(window.scrollY - Math.min(back, max)) < 3;
        const at = window.scrollY > 0 ? [...document.querySelectorAll('.chapter .verse')].find((e) => e.getBoundingClientRect().bottom > 100) : null;
        keepPlace(at, () => put({ data }));
        if (untouched) window.scrollTo({ top: back, behavior: 'instant' });
        relayoutPages();
      },
      () => state.key === key && put({ fail: true }),
    );
  };
  useEffect(() => {
    run();
    return () => put({ key: '', data: null, open: null });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (cur?.fail)
    return (
      <div className="io-bar" role="alert">
        원어 자료를 읽지 못했습니다. 처음 여는 책은 인터넷 연결이 필요합니다.{' '}
        <button type="button" className="io-opt" onClick={run}>
          다시 읽기
        </button>
      </div>
    );
  if (!cur?.data) return <div className="io-bar" role="status">원어 자료를 읽는 중…</div>;
  return (
    <div className="io-bar">
      낱말을 누르면 풀이가 펼쳐집니다.{pref.ko && ' 한글 발음은 근사 표기입니다.'}
      <Sources data={cur.data} />
    </div>
  );
}

export const InlineVerse = memo(function InlineVerse({ book, chapter, verse, pref }: { book: string; chapter: number; verse: number; pref: InlinePref }) {
  const key = `${book}.${chapter}`;
  const data = useStore((s) => (s.key === key ? s.data : null));
  const open = useStore((s) => (s.key === key && s.open?.verse === verse ? s.open.i : -1));
  const box = useRef<HTMLDivElement>(null);
  const v = data?.verses.find((x) => x.verse === verse);
  if (!data || !v) return null;
  if (v.status !== 'ok')
    return (
      <div className="io io-hold" data-status={v.status}>
        <b>{v.status === 'hold' ? 'HOLD' : '본문 없음'}</b> {v.note}
      </div>
    );
  const he = v.corpus === 'oshb';
  const words = v.words!;
  const pick = (i: number, el: HTMLElement) => {
    keepPlace(el, () => put({ open: open === i ? null : { verse, i } }));
    if (el.closest('.paged')) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }
  };
  // 낱말 사이는 화살표로 옮긴다 (Tab 은 절마다 한 번) — 장 넘김 화살표로 새지 않게 여기서 멈춘다
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open >= 0) {
      e.stopPropagation();
      put({ open: null });
      return;
    }
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    const all = [...box.current!.querySelectorAll<HTMLElement>('.io-w')];
    all[all.indexOf(e.target as HTMLElement) + (he ? -step : step)]?.focus();
  };
  const word = words[open];
  return (
    <div className="io" ref={box} data-status="ok">
      <p className="io-text" lang={he ? (v.language === 'arc' ? 'arc' : 'he') : 'grc'} dir={he ? 'rtl' : 'ltr'} onKeyDown={onKey}>
        {pieces(v).map(({ t, gap }, i) => (
          <span key={i}>
            {gap && ' '}
            <button
              type="button"
              className={`io-w ${open === i ? 'on' : ''}`}
              tabIndex={i === Math.max(open, 0) ? 0 : -1}
              aria-expanded={open === i}
              aria-controls={open === i ? `io-card-${verse}` : undefined}
              onClick={(e) => pick(i, e.currentTarget)}
            >
              {t}
            </button>
          </span>
        ))}
      </p>
      {pref.ko && <p className="io-read">{v.reading?.ko}</p>}
      {pref.translit && <p className="io-read xo-tr">{v.reading?.translit}</p>}
      {(pref.ko || pref.translit) && !!v.reading?.verify && <p className="io-note">확인 대상 발음 {v.reading.verify}낱말 — 낱말을 누르면 표시됩니다</p>}
      {v.src && <p className="io-note">원문 절 번호 {v.src.join(', ')}</p>}
      {word && (
        <div className="io-card" id={`io-card-${verse}`} role="region" aria-label="낱말 풀이">
          <WordBody v={v} x={word} g={data.gloss} pref={{ ko: true, translit: true }} />
        </div>
      )}
    </div>
  );
});
