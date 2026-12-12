import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * 성경 읽기 — 여러 단 · 한 장 맞춤 · 페이지 넘김 (데스크톱)
 *
 * 본문 DOM(절 · 밑줄 · 필기 · 문학 제목)은 그대로 두고 CSS 다단(column)으로만 배치한다.
 *  → 절 누락·중복·순서 바뀜이 생길 수 없고, 밑줄·필기·선택·음성 읽기(절 강조)는 기존 코드 그대로 동작한다.
 * 한 화면에 다 들어가지 않으면 같은 높이의 단이 옆으로 이어지고(가로 넘침), 한 페이지 = 화면 너비만큼씩 넘긴다.
 */
export type ReadLayout = 'scroll' | 'c2' | 'c3' | 'fit';
export const READ_LAYOUTS: { v: ReadLayout; label: string; title: string }[] = [
  { v: 'scroll', label: '1단', title: '1단 — 기존처럼 아래로 스크롤하며 읽기' },
  { v: 'c2', label: '2단', title: '2단 — 화면 높이에 맞춰 두 단, 넘치면 페이지 넘김' },
  { v: 'c3', label: '3단', title: '3단 — 화면 높이에 맞춰 세 단, 넘치면 페이지 넘김' },
  { v: 'fit', label: '한 장 맞춤', title: '한 장 맞춤 — 한 화면에 장 전체가 들어가도록 단 수·글자 크기·행간을 자동 조절 (최소 크기 아래로는 줄이지 않고 페이지로 나눔)' },
];

/** 가독성 하한: 글자 16px · 행간 1.55 · 한 줄 최소 16자 · 최대 36자 (단 너비) */
const MIN_FS = 16;
const MIN_LH = 1.55;
const COL_MIN_EM = 16;
const COL_MAX_EM = 36;
const BAR_H = 48;

export interface PagerState {
  on: boolean;
  cols: number;
  fs: number;
  lh: number;
  page: number;
  pages: number;
  /** 한 장 맞춤에서 한 화면에 들어갔는지 */
  fitted: boolean;
}

export function useReadPager(opts: {
  rootRef: RefObject<HTMLElement | null>;
  layout: ReadLayout;
  active: boolean;
  fontSize: number;
  lineHeight: number;
  /** 장이 바뀌면 바뀌는 값 */
  chapterKey: string;
}) {
  const { rootRef, layout, active, fontSize, lineHeight, chapterKey } = opts;
  const on = active && layout !== 'scroll';
  const [st, setSt] = useState<PagerState>({ on: false, cols: 1, fs: fontSize, lh: lineHeight, page: 0, pages: 1, fitted: false });
  const stRef = useRef(st);
  stRef.current = st;
  /** 다음 장을 마지막 페이지부터 보여 줄지 (← 로 앞 장으로 넘어갈 때) */
  const startAtEnd = useRef(false);
  const aligned = useRef(0);
  /** 장이 바뀐 직후에는 읽던 절을 이어받지 않는다 */
  const freshChapter = useRef(true);

  const verses = () => rootRef.current?.querySelector<HTMLElement>('.verses') ?? null;
  const metrics = (el: HTMLElement) => {
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const step = el.clientWidth + gap;
    // 페이지 수는 마지막 절(필기 포함)의 오른쪽 끝으로 센다 — 끝 여백(.pg-tail)은 세지 않는다
    const last = [...el.children].reverse().find((c) => !c.classList.contains('pg-tail'));
    const rs = last ? [...last.getClientRects()] : [];
    const box = el.getBoundingClientRect();
    const right = rs.length ? Math.max(...rs.map((r) => r.right)) - box.left + el.scrollLeft : 0;
    return { gap, step, pages: Math.max(1, Math.floor((right - 1) / step) + 1) };
  };
  const show = useCallback((p: number) => {
    const el = verses();
    if (!el) return;
    const { step, pages } = metrics(el);
    const page = Math.max(0, Math.min(pages - 1, p));
    aligned.current = page * step;
    // 책장을 넘기듯 바로 (부드러운 이동은 빠르게 여러 번 누를 때 페이지 경계에서 어긋날 수 있다)
    el.scrollLeft = page * step;
    stRef.current = { ...stRef.current, page, pages };
    setSt((s) => (s.page === page && s.pages === pages ? s : { ...s, page, pages }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 배치 계산: 단 수 · 글자 크기 · 행간을 정하고 페이지 수를 센다 */
  const relayout = useCallback(() => {
    const root = rootRef.current;
    const el = verses();
    if (!root || !el) return;
    if (!on) {
      root.classList.remove('paged', 'pg-fit', 'pg-balance');
      for (const k of ['--pg-h', '--pg-cols', '--pg-fs', '--pg-lh', '--pg-w']) root.style.removeProperty(k);
      setSt((s) => (s.on ? { ...s, on: false, page: 0, pages: 1 } : s));
      return;
    }
    // 다시 배치하기 전에 지금 페이지의 첫 절을 기억 → 배치가 바뀌어도(패널 열고 닫기 · 창 크기) 그 절이 있는 페이지로
    let anchor: string | null = null;
    if (root.classList.contains('paged') && !freshChapter.current) {
      const box = el.getBoundingClientRect();
      anchor = [...el.querySelectorAll<HTMLElement>('.verse')].find((v) => { const r = v.getBoundingClientRect(); return r.right > box.left + 1 && r.left < box.right - 1; })?.id ?? null;
    }
    freshChapter.current = false;
    root.classList.add('paged');
    root.classList.remove('pg-multi');
    root.classList.toggle('pg-fit', layout === 'fit');
    if (window.scrollY) window.scrollTo(0, 0);
    const page = root.parentElement as HTMLElement; // main.page
    const padX = 24;
    const W = Math.max(280, page.clientWidth - padX * 2);
    const apply = (cols: number, fs: number, lh: number, balance: boolean) => {
      const gap = Math.round(fs * 2);
      const w = Math.min(W, Math.round(cols * fs * COL_MAX_EM + (cols - 1) * gap + fs * 2.6));
      root.style.setProperty('--pg-cols', String(cols));
      root.style.setProperty('--pg-fs', `${fs}px`);
      root.style.setProperty('--pg-lh', String(lh));
      root.style.setProperty('--pg-w', `${w}px`);
      root.classList.toggle('pg-balance', balance);
      // 높이: 단 윗선부터 화면 아래 (페이지 막대 자리 빼고)
      root.style.setProperty('--pg-h', '0px');
      const top = el.getBoundingClientRect().top;
      const h = Math.max(160, Math.floor(window.innerHeight - top - BAR_H - 14));
      root.style.setProperty('--pg-h', `${h}px`);
    };
    const fits = () => el.scrollWidth <= el.clientWidth + 2;
    const maxCols = (fs: number) => Math.max(1, Math.min(3, Math.floor((W + fs * 2) / (fs * COL_MIN_EM + fs * 2))));

    let pick: { cols: number; fs: number; lh: number; fitted: boolean } | null = null;
    if (layout === 'fit') {
      const fsMin = Math.min(fontSize, Math.max(MIN_FS, Math.round(fontSize * 0.82)));
      const lhMin = Math.min(lineHeight, Math.max(MIN_LH, +(lineHeight - 0.3).toFixed(2)));
      // 가장 촘촘한 배치로도 안 들어가면 바로 페이지 나눔 (긴 장)
      apply(maxCols(fsMin), fsMin, lhMin, false);
      if (fits()) {
        const lhs = [...new Set([lineHeight, +((lineHeight + lhMin) / 2).toFixed(2), lhMin])];
        // 글자 크기를 가장 아끼고, 그다음 행간, 그다음 단 수를 늘린다 → 큰 글자 · 적은 단 우선
        outer: for (let fs = fontSize; fs >= fsMin; fs--) {
          for (const lh of lhs) {
            for (let c = 1; c <= maxCols(fs); c++) {
              apply(c, fs, lh, false);
              if (fits()) {
                pick = { cols: c, fs, lh, fitted: true };
                break outer;
              }
            }
          }
        }
      }
      if (!pick) pick = { cols: maxCols(fontSize), fs: fontSize, lh: lineHeight, fitted: false };
    } else {
      const want = layout === 'c3' ? 3 : 2;
      pick = { cols: Math.min(want, maxCols(fontSize)), fs: fontSize, lh: lineHeight, fitted: false };
    }
    apply(pick.cols, pick.fs, pick.lh, false);
    // 한 화면에 들어가면 단 길이를 고르게 (균형 배분)
    const single = fits();
    if (single) apply(pick.cols, pick.fs, pick.lh, true);
    const { pages } = metrics(el);
    // 여러 페이지면 끝 여백을 켜서 마지막(덜 찬) 페이지까지 넘길 수 있게 한다
    root.classList.toggle('pg-multi', pages > 1);
    const step0 = metrics(el).step;
    const at = anchor ? document.getElementById(anchor) : null;
    const pageOfAnchor = at ? Math.floor((at.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft + 1) / step0) : null;
    const p0 = startAtEnd.current ? pages - 1 : Math.max(0, Math.min(pageOfAnchor ?? stRef.current.page, pages - 1));
    startAtEnd.current = false;
    setSt({ on: true, cols: pick.cols, fs: pick.fs, lh: pick.lh, page: p0, pages, fitted: layout === 'fit' ? single : false });
    aligned.current = p0 * metrics(el).step;
    el.scrollLeft = aligned.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, layout, fontSize, lineHeight]);

  // 장이 바뀌면 첫 페이지부터 (← 로 넘어왔으면 마지막 페이지)
  useLayoutEffect(() => {
    setSt((s) => ({ ...s, page: 0 }));
    stRef.current = { ...stRef.current, page: 0 };
    freshChapter.current = true;
  }, [chapterKey]);
  useLayoutEffect(() => {
    relayout();
  }, [relayout, chapterKey]);
  // 글꼴이 늦게 도착하면 다시 잰다
  useEffect(() => {
    if (!on) return;
    let live = true;
    void document.fonts.ready.then(() => live && relayout());
    return () => void (live = false);
  }, [on, relayout, chapterKey]);
  // 화면 크기 변경 → 다시 배치
  useEffect(() => {
    if (!on) return;
    const page = rootRef.current?.parentElement;
    let raf = 0;
    const again = () => (cancelAnimationFrame(raf), (raf = requestAnimationFrame(relayout)));
    const ro = new ResizeObserver(again);
    if (page) ro.observe(page);
    window.addEventListener('resize', again);
    return () => (ro.disconnect(), window.removeEventListener('resize', again), cancelAnimationFrame(raf));
  }, [on, relayout, rootRef]);
  // 필기를 열고 닫거나 쓰면 본문 길이가 바뀐다 → 배치는 두고 페이지 수만 다시 센다 (글자가 갑자기 바뀌지 않게)
  useEffect(() => {
    const el = verses();
    if (!on || !el) return;
    let t = 0;
    const mo = new MutationObserver(() => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const { pages } = metrics(el);
        rootRef.current?.classList.toggle('pg-multi', pages > 1);
        setSt((s) => (s.pages === pages ? s : { ...s, pages, page: Math.min(s.page, pages - 1) }));
      }, 120);
    });
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    return () => (mo.disconnect(), window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, chapterKey]);
  // 다른 기능이 절로 이동하면(음성 읽기 · 검색 · 필기 열기 — scrollIntoView) 그 절이 있는 페이지로 맞춘다
  useEffect(() => {
    const el = verses();
    if (!on || !el) return;
    let t = 0;
    const settle = () => {
      const { step, pages } = metrics(el);
      const x = el.scrollLeft;
      if (Math.abs(x - aligned.current) < 2) return;
      const target = el.querySelector<HTMLElement>('.verse.tts-cur') ?? (document.activeElement && el.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null);
      let page: number;
      if (target) {
        const r = target.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        page = Math.floor((r.left - box.left + x + 1) / step);
      } else {
        // scrollIntoView(가장 가까운 쪽): 앞으로 갔으면 대상이 오른쪽 끝, 뒤로 갔으면 왼쪽 끝에 있다
        page = x > aligned.current ? Math.floor((x + el.clientWidth - 2) / step) : Math.floor((x + 1) / step);
      }
      page = Math.max(0, Math.min(pages - 1, page));
      aligned.current = page * step;
      el.scrollLeft = aligned.current;
      setSt((s) => (s.page === page ? s : { ...s, page }));
    };
    const onScroll = () => (window.clearTimeout(t), (t = window.setTimeout(settle, 140)));
    el.addEventListener('scroll', onScroll);
    return () => (el.removeEventListener('scroll', onScroll), window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, chapterKey, st.cols]);

  return {
    ...st,
    on: on && st.on,
    show,
    /** 다음 페이지 — 마지막 페이지면 false (다음 장으로 넘길지는 부르는 쪽이 정한다) */
    next: () => (stRef.current.page < stRef.current.pages - 1 ? (show(stRef.current.page + 1), true) : false),
    prev: () => (stRef.current.page > 0 ? (show(stRef.current.page - 1), true) : false),
    /** 앞 장으로 넘어갈 때 그 장의 마지막 페이지부터 */
    enterAtEnd: () => void (startAtEnd.current = true),
  };
}

export function ReadLayoutSwitch({ layout, onChange }: { layout: ReadLayout; onChange: (l: ReadLayout) => void }) {
  return (
    <span className="rl-switch" role="group" aria-label="읽기 배치">
      {READ_LAYOUTS.map((x) => (
        <button key={x.v} type="button" className={`rl-opt ${layout === x.v ? 'on' : ''}`} data-rl={x.v} aria-pressed={layout === x.v} title={x.title} onClick={() => onChange(x.v)}>
          {x.label}
        </button>
      ))}
    </span>
  );
}

/** 여러 단 읽기 아래 막대: 앞뒤 장 · 배치 · 페이지 · 글자 크기·행간 · 전체 화면 */
export function ReadPagerBar(p: {
  pager: ReturnType<typeof useReadPager>;
  layout: ReadLayout;
  onLayout: (l: ReadLayout) => void;
  prevLabel: string | null;
  nextLabel: string | null;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  fontSize: number;
  lineHeight: number;
  onFont: (fs: number) => void;
  onLine: (lh: number) => void;
}) {
  const { pager } = p;
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  const shrunk = p.layout === 'fit' && (pager.fs < p.fontSize || pager.lh < p.lineHeight);
  return (
    <nav className="rl-bar" aria-label="여러 단 읽기">
      <span className="rl-side">
        {p.prevLabel && (
          <button type="button" className="rl-ch" onClick={p.onPrevChapter} title="앞 장">
            ‹ {p.prevLabel}
          </button>
        )}
      </span>
      <ReadLayoutSwitch layout={p.layout} onChange={p.onLayout} />
      <span className="rl-pages" aria-live="polite">
        <button type="button" className="rl-btn" aria-label="이전 페이지" disabled={pager.page <= 0} onClick={() => pager.prev()}>
          ‹
        </button>
        <span className="rl-pnum" data-testid="rl-page">
          {pager.page + 1} / {pager.pages}
        </span>
        <button type="button" className="rl-btn" aria-label="다음 페이지" disabled={pager.page >= pager.pages - 1} onClick={() => pager.next()}>
          ›
        </button>
      </span>
      <span className="rl-type" title={shrunk ? `한 장 맞춤으로 글자 ${pager.fs}px · 행간 ${pager.lh} 로 맞췄습니다 (설정 ${p.fontSize}px · ${p.lineHeight})` : undefined}>
        <button type="button" className="rl-btn" aria-label="글자 작게" onClick={() => p.onFont(Math.max(14, p.fontSize - 1))}>
          가<small>−</small>
        </button>
        <span className="rl-val" data-testid="rl-fs">
          {pager.fs}
          {shrunk ? '*' : ''}
        </span>
        <button type="button" className="rl-btn" aria-label="글자 크게" onClick={() => p.onFont(Math.min(40, p.fontSize + 1))}>
          가<small>+</small>
        </button>
        <button type="button" className="rl-btn" aria-label="행간 좁게" onClick={() => p.onLine(Math.max(1.4, +(p.lineHeight - 0.1).toFixed(2)))}>
          ≡<small>−</small>
        </button>
        <span className="rl-val">{pager.lh}</span>
        <button type="button" className="rl-btn" aria-label="행간 넓게" onClick={() => p.onLine(Math.min(2.6, +(p.lineHeight + 0.1).toFixed(2)))}>
          ≡<small>+</small>
        </button>
      </span>
      <button
        type="button"
        className="rl-btn rl-full"
        aria-pressed={full}
        aria-label={full ? '전체 화면 끝내기' : '전체 화면으로 읽기'}
        title={full ? '전체 화면 끝내기 (Esc)' : '전체 화면으로 읽기'}
        onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()).catch?.(() => {})}
      >
        {full ? '⤡' : '⤢'}
      </button>
      <span className="rl-side end">
        {p.nextLabel && (
          <button type="button" className="rl-ch" onClick={p.onNextChapter} title="다음 장">
            {p.nextLabel} ›
          </button>
        )}
      </span>
    </nav>
  );
}
