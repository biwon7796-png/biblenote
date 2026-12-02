import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { VerseRef } from '../types';
import { richForPrint } from '../editor/format';
import { plainToHtml, STATUS_LABEL, typeLabel, type Sermon } from './model';
import './sermon.css';

/**
 * 강단 보기 — 읽기 전용 원고. 편집 단추·연구 카드·메뉴 없음.
 * 전체 화면·화면 꺼짐 방지는 지원하는 기기에서만 켜고, 아니면 안내만 하고 그대로 쓴다.
 * 앱 업데이트로 강제 새로고침하지 않는 기존 PWA 정책을 그대로 따른다(이 화면은 새로고침을 일으키지 않는다).
 */
export function PulpitView(p: { sermon: Sermon; refLabel: (r: VerseRef[]) => string; onSave: (pulpit: Sermon['pulpit']) => void; onClose: () => void }) {
  const s = p.sermon;
  const [cfg, setCfg] = useState(s.pulpit);
  const [progress, setProgress] = useState(0);
  const [cur, setCur] = useState(s.pulpit.block);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [wake, setWake] = useState<'on' | 'off' | 'unsupported'>('off');
  const [full, setFull] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const lock = useRef<{ release: () => Promise<void> } | null>(null);
  const html = useMemo(() => richForPrint(s.manuscript.rich) ?? plainToHtml(s.manuscript.body), [s.manuscript]);
  // 단락 = 연구 카드(aside)와 빈 문단을 뺀 블록 (빈 문단이 ‘현재 단락’ 막대로 잡히지 않게)
  const isBlock = (el: Element) => el.tagName !== 'ASIDE' && (!!el.textContent?.trim() || !!el.querySelector('img,hr'));
  const blocks = () => [...(scroller.current?.querySelectorAll<HTMLElement>('.pl-text > *') ?? [])].filter(isBlock);
  const headings = useMemo(() => {
    const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
    // 단락 번호는 연구 카드(aside)를 뺀 순서 — 화면의 단락 이동과 같은 기준
    return [...d.body.children]
      .filter(isBlock)
      .map((el, i) => ({ i, tag: el.tagName, text: el.textContent ?? '' }))
      .filter((x) => /^H[1-3]$/.test(x.tag));
  }, [html]);

  const save = useRef(p.onSave);
  save.current = p.onSave;
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;

  /** 단추·건반으로 옮긴 직후에는 스크롤 위치로 현재 단락을 다시 계산하지 않는다 */
  const jumping = useRef(0);
  const goBlock = useCallback((i: number, smooth = true) => {
    const bs = blocks();
    const k = Math.max(0, Math.min(bs.length - 1, i));
    const el = bs[k];
    if (!el || !scroller.current) return;
    jumping.current = Date.now() + 900;
    setCur(k);
    scroller.current.scrollTo({ top: el.offsetTop - 24, behavior: smooth ? 'smooth' : 'auto' });
  }, []);
  // 마지막 읽은 위치로
  useLayoutEffect(() => {
    goBlock(s.pulpit.block, false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 글자 크기·줄 간격이 바뀌어도 읽던 단락을 지킨다 (처음 열 때는 위에서 이미 이동)
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) return void (first.current = false);
    goBlock(cur, false);
  }, [cfg.fontSize, cfg.lineHeight]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const sc = scroller.current!;
    const max = sc.scrollHeight - sc.clientHeight;
    setProgress(max > 0 ? Math.round((sc.scrollTop / max) * 100) : 100);
    if (Date.now() < jumping.current) return;
    const bs = blocks();
    let i = bs.findIndex((b) => b.offsetTop + b.offsetHeight > sc.scrollTop + 30);
    if (i < 0) i = bs.length - 1;
    setCur(i);
  };
  // 지금 읽는 단락 표시
  useEffect(() => {
    blocks().forEach((b, i) => b.classList.toggle('pl-cur', i === cur));
  }, [cur, html]);
  // 위치·설정 저장 (모아서)
  useEffect(() => {
    const t = setTimeout(() => save.current({ ...cfgRef.current, block: cur }), 500);
    return () => clearTimeout(t);
  }, [cur, cfg]);

  // 타이머
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [running]);

  // 화면 꺼짐 방지 (Screen Wake Lock — 지원 기기만)
  const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
  const toggleWake = async () => {
    if (!nav.wakeLock) return setWake('unsupported');
    if (lock.current) {
      await lock.current.release().catch(() => {});
      lock.current = null;
      return setWake('off');
    }
    try {
      lock.current = await nav.wakeLock.request('screen');
      setWake('on');
    } catch {
      setWake('unsupported');
    }
  };
  // 다른 앱으로 갔다 오면 브라우저가 잠금을 풀어 버리므로, 켜 둔 상태였다면 돌아왔을 때 다시 잡는다
  const wakeRef = useRef(wake);
  wakeRef.current = wake;
  useEffect(() => {
    const f = async () => {
      if (document.visibilityState !== 'visible' || wakeRef.current !== 'on' || !nav.wakeLock) return;
      try {
        lock.current = await nav.wakeLock.request('screen');
      } catch {
        setWake('off');
      }
    };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const canFull = typeof document.documentElement.requestFullscreen === 'function' && document.fullscreenEnabled !== false;
  const toggleFull = async () => {
    const d = document as Document & { webkitExitFullscreen?: () => void };
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (canFull) await document.documentElement.requestFullscreen();
      else return; // 지원하지 않는 기기: 이미 화면 전체를 쓰는 강단 보기 그대로
    } catch {
      d.webkitExitFullscreen?.();
    }
  };
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  const close = useCallback(async () => {
    save.current({ ...cfgRef.current, block: cur });
    await lock.current?.release().catch(() => {});
    lock.current = null;
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    p.onClose();
  }, [cur, p]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) void close();
      else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') (e.preventDefault(), goBlock(cur + 1));
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') (e.preventDefault(), goBlock(cur - 1));
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [cur, close, goBlock]);
  useEffect(() => {
    document.body.classList.add('pulpit-open');
    return () => {
      document.body.classList.remove('pulpit-open');
      void lock.current?.release().catch(() => {});
    };
  }, []);

  const mmss = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
  const set = (patch: Partial<Sermon['pulpit']>) => setCfg((c) => ({ ...c, ...patch }));
  return (
    <div className={`pulpit ${cfg.dark ? 'dark' : ''}`} role="dialog" aria-label="강단 보기 (읽기 전용)">
      <header className="pl-head">
        <span className="pl-title">{s.title || '제목 없는 설교'}</span>
        <span className="pl-ref">{p.refLabel(s.mainRefs)}</span>
        <span className="pl-ro">읽기 전용</span>
        <span className="rx-spacer" />
        <button type="button" className="pl-btn" onClick={toggleFull} aria-pressed={full} title={canFull ? '전체 화면' : '이 기기는 전체 화면을 지원하지 않습니다 — 강단 보기가 이미 화면 전체를 씁니다'}>
          {full ? '전체 화면 끝' : '전체 화면'}
        </button>
        <button type="button" className="pl-btn close" onClick={() => void close()} aria-label="강단 보기 닫기">
          닫기 ✕
        </button>
      </header>
      <div className="pl-scroll" ref={scroller} onScroll={onScroll}>
        <article className="pl-text rt" style={{ fontSize: cfg.fontSize, lineHeight: cfg.lineHeight }} dangerouslySetInnerHTML={{ __html: html }} />
        <div className="pl-end">— 원고 끝 —</div>
      </div>
      <button type="button" className="pl-nav prev" aria-label="이전 단락" onClick={() => goBlock(cur - 1)}>
        ‹
      </button>
      <button type="button" className="pl-nav next" aria-label="다음 단락" onClick={() => goBlock(cur + 1)}>
        ›
      </button>
      <footer className="pl-bar" aria-label="강단 도구">
        <span className="pl-group">
          <button type="button" className="pl-btn" aria-label="글자 작게" onClick={() => set({ fontSize: Math.max(18, cfg.fontSize - 2) })}>
            가−
          </button>
          <span className="pl-val" aria-label="글자 크기">{cfg.fontSize}</span>
          <button type="button" className="pl-btn" aria-label="글자 크게" onClick={() => set({ fontSize: Math.min(64, cfg.fontSize + 2) })}>
            가+
          </button>
        </span>
        <span className="pl-group">
          <button type="button" className="pl-btn" aria-label="줄 간격 좁게" onClick={() => set({ lineHeight: Math.max(1.3, +(cfg.lineHeight - 0.1).toFixed(1)) })}>
            ≡−
          </button>
          <span className="pl-val" aria-label="줄 간격">{cfg.lineHeight.toFixed(1)}</span>
          <button type="button" className="pl-btn" aria-label="줄 간격 넓게" onClick={() => set({ lineHeight: Math.min(2.6, +(cfg.lineHeight + 0.1).toFixed(1)) })}>
            ≡+
          </button>
        </span>
        <button type="button" className="pl-btn" aria-pressed={cfg.dark} onClick={() => set({ dark: !cfg.dark })}>
          {cfg.dark ? '밝은 지면' : '어두운 지면'}
        </button>
        <span className="pl-progress" aria-label={`진행률 ${progress}%`}>
          <span className="pl-progress-bar" style={{ width: `${progress}%` }} />
          <span className="pl-progress-text">{progress}%</span>
        </span>
        <span className="pl-group pl-timer">
          <span className="pl-time" aria-label="설교 경과 시간">{mmss}</span>
          <button type="button" className="pl-btn" onClick={() => setRunning(!running)}>
            {running ? '정지' : '시작'}
          </button>
          <button type="button" className="pl-btn" onClick={() => (setRunning(false), setElapsed(0))}>
            초기화
          </button>
        </span>
        <span className="pl-group">
          <button type="button" className="pl-btn" aria-expanded={outlineOpen} disabled={!headings.length} onClick={() => setOutlineOpen(!outlineOpen)} title={headings.length ? '' : '원고에 제목(제목 1–3)이 있으면 바로 이동할 수 있습니다'}>
            개요 이동
          </button>
          <button type="button" className={`pl-btn ${wake === 'on' ? 'on' : ''}`} onClick={() => void toggleWake()} aria-pressed={wake === 'on'} title={wake === 'unsupported' ? '이 기기·브라우저는 화면 꺼짐 방지를 지원하지 않습니다' : '화면 꺼짐 방지'}>
            {wake === 'on' ? '화면 켜짐 유지 중' : wake === 'unsupported' ? '꺼짐 방지 미지원' : '화면 꺼짐 방지'}
          </button>
        </span>
        {outlineOpen && (
          <div className="pl-outline" role="menu">
            {headings.map((h, k) => (
              <button
                key={k}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOutlineOpen(false);
                  goBlock(h.i);
                }}
              >
                {h.text}
              </button>
            ))}
          </div>
        )}
      </footer>
    </div>
  );
}

/** 설교 인쇄 문서 — 편집 단추·연결선·관리 메뉴 없이 제목·주본문·날짜·내용만 */
export type SermonPrintOpts = { part: 'manuscript' | 'outline' | 'both'; materials: boolean; refs: boolean };
export function SermonPrintDocument({ sermon: s, refLabel, opts }: { sermon: Sermon; refLabel: (r: VerseRef[]) => string; opts: SermonPrintOpts }) {
  const html = richForPrint(s.manuscript.rich) ?? (s.manuscript.body ? plainToHtml(s.manuscript.body) : '');
  return (
    <div className={`sp ${opts.refs ? '' : 'hide-refs'}`} lang="ko">
      <header className="sp-head">
        <h1>{s.title || '제목 없는 설교'}</h1>
        <p>
          {[refLabel(s.mainRefs), s.date, s.service].filter(Boolean).join(' · ')}
          {s.relatedRefs.length ? ` · 관련 본문 ${refLabel(s.relatedRefs)}` : ''}
        </p>
        {s.message && <p className="sp-msg">핵심 메시지 — {s.message}</p>}
      </header>
      {(opts.part === 'outline' || opts.part === 'both') && s.outline.length > 0 && (
        <section className="sp-outline">
          <h2>설교 개요</h2>
          <ol>
            {s.outline.map((b) => (
              <li key={b.id}>
                <b>{[b.label, b.title].filter(Boolean).join('. ')}</b>
                {b.body && <p>{b.body}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
      {(opts.part === 'manuscript' || opts.part === 'both') && <section className="sp-ms rt" dangerouslySetInnerHTML={{ __html: html }} />}
      {opts.materials && s.materials.length > 0 && (
        <section className="sp-mats">
          <h2>연구 자료</h2>
          {s.materials.map((m) => (
            <div key={m.id} className="sp-mat">
              <b>
                [{typeLabel(m.type)}] {m.title}
              </b>
              {m.source && (m.source.kind === 'study' || m.source.kind === 'verse') && <span> ({refLabel(m.source.refs)})</span>}{m.source?.kind === 'library' && <span> ({m.source.title}{m.source.locator ? ` · ${m.source.locator}` : ''})</span>}
              {m.excerpt && <p>{m.excerpt}</p>}
            </div>
          ))}
        </section>
      )}
      <footer className="sp-foot">BibleNote · {STATUS_LABEL[s.status]}</footer>
    </div>
  );
}

/** 설교 인쇄 대화상자 — 출력 범위를 고르고 미리 본 뒤 브라우저 인쇄(PDF 저장)로 */
export function SermonPrintDialog(p: { sermon: Sermon; refLabel: (r: VerseRef[]) => string; onPrint: (o: SermonPrintOpts) => void; onExport: (kind: 'txt' | 'html') => void; onClose: () => void }) {
  const close = useRef(p.onClose);
  close.current = p.onClose;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
  const [o, setO] = useState<SermonPrintOpts>({ part: 'manuscript', materials: false, refs: false });
  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="sm-print" role="dialog" aria-modal="true" aria-label="설교 인쇄">
        <aside className="sm-print-side">
          <div className="pdlg-title">
            <h2>설교 인쇄</h2>
            <button type="button" className="icon-btn" aria-label="닫기" onClick={p.onClose}>
              ✕
            </button>
          </div>
          <fieldset>
            <legend>출력</legend>
            {(
              [
                ['manuscript', '설교 원고만'],
                ['outline', '설교 개요만'],
                ['both', '개요와 원고'],
              ] as const
            ).map(([k, l]) => (
              <label key={k} className="radio">
                <input type="radio" name="sp-part" checked={o.part === k} onChange={() => setO({ ...o, part: k })} /> {l}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>더하기</legend>
            <label className="check">
              <input type="checkbox" checked={o.materials} onChange={(e) => setO({ ...o, materials: e.target.checked })} /> 연구 자료 목록 포함
            </label>
            <label className="check">
              <input type="checkbox" checked={o.refs} onChange={(e) => setO({ ...o, refs: e.target.checked })} /> 원고 속 연구 참조 카드 포함
            </label>
          </fieldset>
          <p className="sheet-note sheet-muted">편집 단추·연결선·관리 메뉴는 인쇄되지 않습니다. 기본은 제목·주본문·날짜·원고만.</p>
          <div className="btn-row">
            <button type="button" className="btn primary" onClick={() => p.onPrint(o)}>
              인쇄 · PDF 저장
            </button>
            <button type="button" className="btn" onClick={() => p.onExport('txt')}>
              텍스트
            </button>
            <button type="button" className="btn" onClick={() => p.onExport('html')}>
              HTML
            </button>
          </div>
        </aside>
        <div className="sm-print-preview" aria-label="인쇄 미리보기">
          <div className="sm-print-page">
            <SermonPrintDocument sermon={p.sermon} refLabel={p.refLabel} opts={o} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** 내보내기: 일반 텍스트 / 서식 있는 HTML (정제된 원고) */
export function exportSermon(s: Sermon, refLabel: (r: VerseRef[]) => string, kind: 'txt' | 'html') {
  const head = [s.title || '제목 없는 설교', [refLabel(s.mainRefs), s.date, s.service].filter(Boolean).join(' · ')];
  const outline = s.outline.map((b, i) => `${i + 1}. ${[b.label, b.title].filter(Boolean).join('. ')}${b.body ? `\n   ${b.body.replace(/\n/g, '\n   ')}` : ''}`);
  let blob: Blob;
  if (kind === 'txt') {
    const text = [...head, '', s.message ? `핵심 메시지: ${s.message}\n` : '', outline.length ? `[개요]\n${outline.join('\n')}\n` : '', '[원고]', s.manuscript.body].join('\n');
    blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  } else {
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const body = richForPrint(s.manuscript.rich) ?? plainToHtml(s.manuscript.body);
    const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(head[0])}</title><style>body{font-family:'Noto Serif KR',serif;max-width:720px;margin:40px auto;line-height:1.85;color:#2a2520;padding:0 20px}aside[data-ref-card]{display:block;border-left:3px solid #8DB0DC;padding:6px 12px;margin:12px 0;color:#4d453c;font-size:.92em;background:#f6f0e3}</style></head><body><h1>${esc(head[0])}</h1><p>${esc(head[1])}</p>${s.message ? `<p><b>핵심 메시지</b> ${esc(s.message)}</p>` : ''}${body}</body></html>`;
    blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sermon-${(s.date || s.createdAt.slice(0, 10)).replace(/-/g, '')}.${kind}`;
  document.body.append(a);
  a.click();
  setTimeout(() => (a.remove(), URL.revokeObjectURL(a.href)), 1500);
}
