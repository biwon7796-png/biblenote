import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TOURS, tourOf, type TourId } from './tours';
import './guide.css';

/** 화면에 보이는 첫 대상 (숨겨진 요소·크기 0 은 건너뜀) */
function findTarget(sel?: string): HTMLElement | null {
  if (!sel) return null;
  for (const s of sel.split(',')) {
    for (const el of document.querySelectorAll<HTMLElement>(s.trim())) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden') return el;
    }
  }
  return null;
}

/**
 * 말풍선 안내 (코치마크). 화면을 막지 않는 안내 — 대상만 테두리로 강조하고, 말풍선은 대상 옆에 둔다.
 * Esc = 닫기, ← → = 이전/다음. 닫거나 끝내면 onDone (본 것으로 기록).
 */
export function Coach(p: { tour: TourId; onDone: (finished: boolean) => void }) {
  const t = tourOf(p.tour);
  const [i, setI] = useState(0);
  const step = t.steps[i];
  const [box, setBox] = useState<{ ring: DOMRect | null; x: number; y: number; below: boolean } | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const last = i === t.steps.length - 1;

  useLayoutEffect(() => {
    const place = () => {
      const el = findTarget(step.sel);
      const bw = bubble.current?.offsetWidth ?? 320;
      const bh = bubble.current?.offsetHeight ?? 180;
      const vw = innerWidth;
      const vh = innerHeight;
      if (!el) return setBox({ ring: null, x: Math.max(8, (vw - bw) / 2), y: Math.max(8, (vh - bh) / 2), below: true });
      const r = el.getBoundingClientRect();
      const below = r.bottom + 12 + bh <= vh || r.top - 12 - bh < 0;
      const y = below ? Math.min(r.bottom + 12, vh - bh - 8) : r.top - 12 - bh;
      const x = Math.min(Math.max(8, r.left + r.width / 2 - bw / 2), vw - bw - 8);
      setBox({ ring: r, x, y: Math.max(8, y), below });
    };
    const el = findTarget(step.sel);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) el.scrollIntoView({ block: 'center' });
    }
    place();
    const raf = requestAnimationFrame(place);
    addEventListener('resize', place);
    addEventListener('scroll', place, true);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', place);
      removeEventListener('scroll', place, true);
    };
  }, [step]);

  // 말풍선이 자리를 잡아 보이게 된 뒤에 포커스 (숨겨진 요소는 포커스를 받지 못한다)
  const shown = !!box;
  useEffect(() => {
    if (shown) bubble.current?.focus({ preventScroll: true });
  }, [i, shown]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        p.onDone(false);
      } else if (e.key === 'ArrowRight' && !(e.target as HTMLElement).closest('input, textarea, [contenteditable]')) {
        if (last) p.onDone(true);
        else setI((x) => x + 1);
      } else if (e.key === 'ArrowLeft' && !(e.target as HTMLElement).closest('input, textarea, [contenteditable]')) setI((x) => Math.max(0, x - 1));
    };
    document.addEventListener('keydown', k, true);
    return () => document.removeEventListener('keydown', k, true);
  }, [p, last]);

  return (
    <>
      {box?.ring && <div className="gd-ring" aria-hidden="true" style={{ left: box.ring.left - 4, top: box.ring.top - 4, width: box.ring.width + 8, height: box.ring.height + 8 }} />}
      <div
        ref={bubble}
        className={`gd-bubble ${box?.ring ? (box.below ? 'below' : 'above') : 'center'}`}
        role="dialog"
        aria-modal="false"
        aria-labelledby="gd-title"
        aria-describedby="gd-body"
        tabIndex={-1}
        data-tour={t.id}
        data-step={i}
        style={{ left: box?.x ?? 8, top: box?.y ?? 8, visibility: box ? 'visible' : 'hidden' }}
      >
        <p className="gd-meta">
          {t.label} · {i + 1} / {t.steps.length}
        </p>
        <h2 id="gd-title">{step.title}</h2>
        <p id="gd-body">{step.body}</p>
        <div className="gd-actions">
          <button type="button" className="link-btn gd-skip" onClick={() => p.onDone(false)}>
            {last ? '닫기' : '건너뛰기'}
          </button>
          <span className="gd-spacer" />
          {i > 0 && (
            <button type="button" className="btn" onClick={() => setI(i - 1)}>
              이전
            </button>
          )}
          <button type="button" className="btn primary" onClick={() => (last ? p.onDone(true) : setI(i + 1))}>
            {last ? '마치기' : '다음'}
          </button>
        </div>
      </div>
    </>
  );
}

/** 도움말 메뉴 (? 단추) */
export function HelpMenu(p: {
  current: TourId;
  auto: boolean;
  onStart: (id: TourId) => void;
  onAuto: (on: boolean) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const cur = tourOf(p.current);
  return (
    <div className="gd-menu">
      <button type="button" className="gd-main" onClick={() => p.onStart(p.current)}>
        이 화면 안내 · {cur.label}
      </button>
      <button type="button" onClick={() => p.onStart('welcome')}>
        처음 안내 다시 보기
      </button>
      <p className="gd-sub">기능별 안내</p>
      {TOURS.filter((t) => t.id !== 'welcome' && t.id !== p.current).map((t) => (
        <button key={t.id} type="button" onClick={() => p.onStart(t.id)}>
          {t.label}
        </button>
      ))}
      <hr />
      <label className="gd-auto">
        <input type="checkbox" checked={p.auto} onChange={(e) => p.onAuto(e.target.checked)} /> 처음 여는 화면에서 안내 자동으로 보기
      </label>
      <button type="button" className="gd-reset" onClick={p.onReset} title="본 안내 기록만 지웁니다 — 성경 기록·연구·설교·서재 자료는 그대로입니다">
        안내 기록 초기화
      </button>
      <p className="gd-note">안내는 기기 안에서만 동작하며 인터넷 없이도 볼 수 있습니다.</p>
    </div>
  );
}
