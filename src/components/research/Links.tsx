import { useEffect, useRef, useState } from 'react';
import type { StudyNote } from '../../types';
import { richForPrint } from '../../editor/format';
import { numText } from '../../lib/refs';

/**
 * 활성 연구 노트 ↔ 본문 연결 범위를 잇는 버건디 곡선 (연구 모드, 넓은 화면).
 * 고정 SVG 한 장을 화면 위에 두고 pointer-events: none 이라 클릭·글자 선택을 막지 않는다.
 * 위치는 스크롤(본문·패널)·크기 변경·활성 변경 때만 requestAnimationFrame 으로 다시 계산한다.
 */
export function CurveOverlay({ activeId, version }: { activeId: string | null; version: unknown }) {
  const [geo, setGeo] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [brackets, setBrackets] = useState<{ x: number; top: number; bottom: number }[]>([]);
  useEffect(() => {
    if (!activeId) return setGeo(null);
    let raf = 0;
    const calc = () => {
      raf = 0;
      const verses = [...document.querySelectorAll<HTMLElement>('.chapter .verse.v-active')];
      const anchor = document.querySelector<HTMLElement>(`[data-rx-editor="${CSS.escape(activeId)}"] [data-curve-anchor]`);
      const chapter = document.querySelector<HTMLElement>('.chapter');
      const top = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
      if (!verses.length || !anchor || !chapter) return setGeo(null);
      const a = anchor.getBoundingClientRect();
      // 보이는 연결 절 중 편집기 머리에 가장 가까운 절의 글 끝에서 출발
      const vis = verses.filter((v) => {
        const r = v.getBoundingClientRect();
        return r.bottom > top + 8 && r.top < innerHeight - 8;
      });
      if (!vis.length || a.width === 0 || a.top < top - 2 || a.top > innerHeight) return setGeo(null);
      const y2 = a.top + a.height / 2;
      const mid = (v: HTMLElement) => {
        const r = v.getBoundingClientRect();
        return r.top + r.height / 2;
      };
      const best = vis.reduce((m, v) => (Math.abs(mid(v) - y2) < Math.abs(mid(m) - y2) ? v : m));
      // 오른쪽 연결 브래킷: 보이는 연결 절들의 위·아래를 묶고, 그 가운데에서 곡선이 출발
      const textRight = Math.max(...vis.map((v) => Math.max(...[...(v.querySelector('.vt')?.getClientRects() ?? [])].map((r) => r.right), 0)));
      const plus = vis[0].querySelector('.vplus')?.getBoundingClientRect();
      const bx = Math.min(textRight + 12, plus ? plus.left - 12 : chapter.getBoundingClientRect().right + 4);
      const groups: { top: number; bottom: number }[] = [];
      for (const v of vis) {
        const r = v.getBoundingClientRect();
        const g = groups[groups.length - 1];
        if (g && r.top - g.bottom < 12) g.bottom = r.bottom;
        else groups.push({ top: r.top, bottom: r.bottom });
      }
      const near = groups.reduce((m, g) => (Math.abs((g.top + g.bottom) / 2 - y2) < Math.abs((m.top + m.bottom) / 2 - y2) ? g : m));
      void best;
      const y1 = Math.max(top + 10, Math.min(innerHeight - 10, (Math.max(near.top, top) + Math.min(near.bottom, innerHeight)) / 2));
      const x1 = bx + 7;
      const x2 = a.left - 8;
      if (x2 - x1 < 24) return setGeo(null);
      setBrackets(groups.map((g) => ({ x: bx, top: Math.max(g.top + 6, top + 2), bottom: Math.min(g.bottom - 6, innerHeight - 2) })));
      setGeo({ x1, y1, x2, y2 });
    };
    const sched = () => {
      if (!raf) raf = requestAnimationFrame(calc);
    };
    sched();
    window.addEventListener('scroll', sched, { capture: true, passive: true });
    window.addEventListener('resize', sched);
    const ro = new ResizeObserver(sched);
    document.querySelectorAll('.layout, .rx-list, .rx-editor, .chapter').forEach((el) => ro.observe(el));
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', sched, { capture: true });
      window.removeEventListener('resize', sched);
      ro.disconnect();
    };
  }, [activeId, version]);
  if (!geo) return null;
  const { x1, y1, x2, y2 } = geo;
  const dx = Math.max(40, (x2 - x1) * 0.5);
  return (
    <svg className="curve-overlay" aria-hidden="true" data-curve={activeId ?? ''}>
      {brackets.map((b, i) => (
        <path key={i} className="bracket" d={`M ${b.x} ${b.top} H ${b.x + 7} V ${b.bottom} H ${b.x}`} />
      ))}
      <path d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`} />
      <circle cx={x1} cy={y1} r="3.5" />
      <circle cx={x2} cy={y2} r="3.5" />
    </svg>
  );
}

/** 여러 절 선택 중 / 연결 범위 수정 중에 화면 아래에 뜨는 막대 */
export function SelectionBar(p: {
  count: number;
  label: string;
  editing: { num: number | null; title: string } | null;
  onCreate: () => void;
 onDone: () => void;
  onClear: () => void;
  /** 범위 조작(Shift 대신): 켜면 다음에 누른 절까지 일괄 선택·해제 */
  range?: { on: boolean; toggle: () => void };
  onExplore?: () => void;
  /** 고른 절 듣기 (음성 낭독) */
  onListen?: () => void;
  /** 넓은 화면: 본문 단 안쪽에 두어 오른쪽 + 단추 줄을 가리지 않게 */
  style?: React.CSSProperties;
}) {
  return (
    <div className="sel-bar" style={p.style} role="region" aria-label={p.editing ? '연결 범위 수정' : '선택한 절'}>
      <span className="sel-bar-info">
        {p.editing ? (
          <>
            <b>연구 {p.editing.num ?? ''} 범위</b> {p.count ? p.label : '연결 없음 (장 단위 연구)'}
          </>
        ) : (
          <>
            <b>{p.count}개 절</b> {p.label}
          </>
        )}
      </span>
      {p.editing ? (
        <button type="button" className="btn primary" onClick={p.onDone}>
          완료
        </button>
      ) : (
        <button type="button" className="btn primary" onClick={p.onCreate}>
          + 연구 노트
        </button>
      )}
      {p.onExplore && !p.editing && (
        <button type="button" className="btn" onClick={p.onExplore} title="성경 탐구 — 성구 검색·원어·구글·AI 질문·예술·역사">
          탐구
        </button>
      )}
      {p.onListen && !p.editing && (
        <button type="button" className="btn sel-listen-btn" onClick={p.onListen} aria-label="고른 절 듣기" title="고른 절 듣기 (음성 낭독)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
            <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
          </svg>
        </button>
      )}
      {p.range && <RangeToggle {...p.range} />}
      <button type="button" className="btn" onClick={p.onClear}>
        {p.editing ? '취소' : '선택 해제'}
      </button>
    </div>
  );
}

/** ‘범위’ 단추: Shift 가 없는 터치 화면에서 범위 선택·해제 (다음에 누른 절이 선택돼 있으면 해제, 아니면 선택) */
export function RangeToggle(p: { on: boolean; toggle: () => void }) {
  return (
    <button type="button" className={`btn sel-range ${p.on ? 'on' : ''}`} aria-pressed={p.on} onClick={p.toggle} title="켜고 다음 절을 누르면 기준 절부터 그 절까지 일괄 선택(선택된 절이면 일괄 해제) — Shift+클릭과 같음">
      {p.on ? '범위: 끝 절을 누르세요' : '범위'}
    </button>
  );
}

/** 주석 모드: 본문 아래 접이식 연구 노트 (읽기 전용 — 고치려면 연구 모드로) */
export function AnnotationCard(p: {
  note: StudyNote;
  num: number | null;
  color: string;
  refLabel: string;
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const html = richForPrint(p.note.rich);
  const id = `annot-${p.note.id}`;
  return (
    <section className={`annot ${p.open ? 'open' : ''}`} style={{ ['--rc' as string]: p.color }} data-annot={p.note.id}>
      <button type="button" className="annot-head" aria-expanded={p.open} aria-controls={id} onClick={p.onToggle}>
        <span className="annot-book" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
            <path d="M3 5.5c3-1.3 6-1.3 9 .6 3-1.9 6-1.9 9-.6v13c-3-1.3-6-1.3-9 .6-3-1.9-6-1.9-9-.6z" />
            <path d="M12 6v13" />
          </svg>
        </span>
        {p.num && <span className="rx-num">{numText(p.num)}</span>}
        <span className="annot-kicker">연구 노트 —</span>
        <span className="annot-title">{p.note.title.trim() || '제목 없음'}</span>
        <span className="annot-ref">({p.refLabel})</span>
        <span className="annot-chev" aria-hidden="true">
          {p.open ? '⌃' : '⌄'}
        </span>
      </button>
      {p.open && (
        <div className="annot-body" id={id}>
          {html ? <div className="rt" dangerouslySetInnerHTML={{ __html: html }} /> : <p className="annot-plain">{p.note.body.trim() || '아직 내용이 없습니다.'}</p>}
          <button type="button" className="link-btn annot-edit" onClick={p.onEdit}>
            연구 모드에서 편집 ›
          </button>
        </div>
      )}
    </section>
  );
}

/** 패널 경계 끌기로 너비 조절 (최소·최대 제한, 놓을 때 저장) */
export function Resizer({ side, width, min, max, onChange, onCommit }: { side: 'left' | 'right'; width: number; min: number; max: number; onChange: (w: number) => void; onCommit: (w: number) => void }) {
  const drag = useRef<{ x: number; w: number } | null>(null);
  const cur = useRef(width);
  cur.current = width;
  return (
    <div
      className={`rx-resizer ${side}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={side === 'left' ? '연구 목록 너비 조절' : '연구 편집기 너비 조절'}
      aria-valuenow={Math.round(width)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={(e) => {
        e.preventDefault();
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, w: width };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const d = e.clientX - drag.current.x;
        onChange(Math.max(min, Math.min(max, drag.current.w + (side === 'left' ? d : -d))));
      }}
      onPointerUp={() => {
        if (drag.current) onCommit(cur.current);
        drag.current = null;
      }}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowLeft' ? -16 : e.key === 'ArrowRight' ? 16 : 0;
        if (!step) return;
        e.preventDefault();
        const w = Math.max(min, Math.min(max, width + (side === 'left' ? step : -step)));
        onChange(w);
        onCommit(w);
      }}
    />
  );
}
