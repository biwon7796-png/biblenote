import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { selectionToSpans, type VerseSpan } from '../lib/selection';
import { markState, type MarkKind } from '../lib/marks';
import { HIGHLIGHT_PENS, PENS, type Underline, type VerseNote } from '../types';

export type DeleteKind = 'underline' | 'highlight' | 'underline+notes' | 'verse-all';

interface Props {
  rootRef: React.RefObject<HTMLElement>;
  underlineColor: string;
  highlightColor: string;
  noteColor: string;
  underlines: Underline[];
  notes: VerseNote[];
  onPaint: (kind: MarkKind, spans: VerseSpan[], color?: string) => void;
  onUnderlineAndNote: (spans: VerseSpan[]) => void;
  onNote: (spans: VerseSpan[]) => void;
  /** 선택한 낱말로 성경 탐구 (성구 검색·구글·AI 질문 …) */
  onExplore?: (spans: VerseSpan[]) => void;
  /** 고른 절 듣기 */
  onListen?: (spans: VerseSpan[]) => void;
  onDelete: (what: DeleteKind, spans: VerseSpan[]) => void;
}

const coarse = () => window.matchMedia('(pointer: coarse)').matches;
const nameOf = (hex: string | null) => [...PENS, ...HIGHLIGHT_PENS].find((p) => p.hex === hex)?.name ?? hex ?? '';

/** 본문을 선택하면 선택 영역 곁에 나타나는 작은 도구 */
export function SelectionToolbar(p: Props) {
  const [sel, setSel] = useState<{ spans: VerseSpan[]; top: number; left: number; below: boolean } | null>(null);
  const [sub, setSub] = useState<'color' | 'delete' | null>(null);
  const [shift, setShift] = useState(0);
  const holding = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let t = 0;
    const update = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        if (holding.current) return;
        const root = p.rootRef.current;
        const r = root ? selectionToSpans(root) : null;
        setSub(null);
        if (!r) return setSel(null);
        // 모바일은 OS 기본 메뉴가 선택 영역 위에 뜨므로 아래쪽에 둔다
        const below = coarse() || r.rect.top < 110;
        setSel({
          spans: r.spans,
          // 위쪽에 둘 때는 아래 끝을 선택 영역 바로 위에 맞춘다 → 색·지우기 칸이 위로 펼쳐져 선택한 글자를 가리지 않는다
          top: (below ? r.rect.bottom + 12 : r.rect.top - 8) + window.scrollY,
          left: Math.max(12, Math.min(window.innerWidth - 12, r.rect.left + r.rect.width / 2)) + window.scrollX,
          below,
        });
      }, 120);
    };
    document.addEventListener('selectionchange', update);
    return () => {
      document.removeEventListener('selectionchange', update);
      window.clearTimeout(t);
    };
  }, [p.rootRef]);

  // 화면 가장자리에서 잘리지 않도록 좌우로 밀어 넣는다
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return setShift(0);
    const r = el.getBoundingClientRect();
    const half = r.width / 2;
    const center = (sel?.left ?? 0) - window.scrollX;
    const min = 8 + half;
    const max = window.innerWidth - 8 - half;
    setShift(Math.round(Math.max(min, Math.min(max, center)) - center));
  }, [sel, sub]);

  if (!sel) return null;
  const st = markState(p.underlines, p.notes, sel.spans);
  const verses = new Set(sel.spans.map((s) => s.verse));
  const verseHasAny =
    p.underlines.some((u) => verses.has(u.verse)) || p.notes.some((n) => verses.has(n.verse) && n.text.trim());
  const done = () => {
    holding.current = false;
    window.getSelection()?.removeAllRanges();
    setSel(null);
    setSub(null);
  };
  const act = (fn: () => void) => () => {
    fn();
    done();
  };
  const toggle = (k: 'color' | 'delete') => setSub((cur) => (cur === k ? null : k));
  const ulOn = st.underline.color;
  const hlOn = st.highlight.color;

  return (
    <div
      ref={box}
      className={`sel-toolbar ${sel.below ? 'below' : ''}`}
      style={{ top: sel.top, left: sel.left + shift }}
      onPointerDown={(e) => {
        e.preventDefault();
        holding.current = true;
      }}
      onPointerUp={() => setTimeout(() => (holding.current = false), 400)}
      role="toolbar"
      aria-label="선택한 본문"
    >
      <div className="sel-row">
        <button
          type="button"
          className={ulOn ? 'on' : ''}
          aria-pressed={!!ulOn}
          title={ulOn ? `밑줄 (지금: ${nameOf(ulOn)}) — ${nameOf(p.underlineColor)}으로 긋기` : `밑줄 — ${nameOf(p.underlineColor)}`}
          onClick={act(() => p.onPaint('underline', sel.spans))}
        >
          <span className="swatch-line" style={{ background: p.underlineColor }} /> 밑줄
        </button>
        <button
          type="button"
          className={hlOn ? 'on' : ''}
          aria-pressed={!!hlOn}
          aria-label="형광펜"
          title={hlOn ? `형광펜 (지금: ${nameOf(hlOn)}) — ${nameOf(p.highlightColor)}으로 칠하기` : `형광펜 — ${nameOf(p.highlightColor)}`}
          onClick={act(() => p.onPaint('highlight', sel.spans))}
        >
          <span className="swatch-hl" style={{ background: p.highlightColor }} />
          <span>
            형광<span className="sel-long">펜</span>
          </span>
        </button>
        <button type="button" aria-label="밑줄 + 필기" onClick={act(() => p.onUnderlineAndNote(sel.spans))}>
          <span>
            <span className="sel-long">밑줄 </span>+ 필기
          </span>
        </button>
        <button type="button" aria-label="필기만" onClick={act(() => p.onNote(sel.spans))}>
          <span className="swatch-text" style={{ color: p.noteColor }}>가</span>
          <span>
            필기<span className="sel-long">만</span>
          </span>
        </button>
        <button type="button" className="sel-icon" aria-label="색 고르기" title="밑줄·형광펜 색 고르기" aria-expanded={sub === 'color'} onClick={() => toggle('color')}>
          <span className="swatch-pair" style={{ ['--a' as string]: p.underlineColor, ['--b' as string]: p.highlightColor }} />
        </button>
        {p.onListen && (
          <button type="button" className="sel-icon sel-listen" aria-label="듣기" title="고른 절 듣기 (음성 낭독)" onClick={act(() => p.onListen!(sel.spans))}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
              <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
            </svg>
          </button>
        )}
        {p.onExplore && (
          <button type="button" className="sel-icon" aria-label="탐구" title="성경 탐구 — 성구 검색·원어·구글·AI 질문" onClick={act(() => p.onExplore!(sel.spans))}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6" />
              <path d="M15 15l5 5" />
            </svg>
          </button>
        )}
        {(st.underline.any || st.highlight.any || verseHasAny) && (
          <button type="button" className="sel-icon" aria-label="지우기" title="지우기" aria-expanded={sub === 'delete'} onClick={() => toggle('delete')}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7" />
            </svg>
          </button>
        )}
      </div>

      {sub === 'color' && (
        <div className="sel-sub sel-colors">
          <div className="sel-sub-row" role="radiogroup" aria-label="밑줄 색">
            <span className="sel-sub-label">밑줄</span>
            {PENS.map((c) => (
              <button
                key={c.hex}
                type="button"
                role="radio"
                aria-checked={p.underlineColor === c.hex}
                aria-label={`밑줄 ${c.name}`}
                title={`${c.name} 밑줄 긋기`}
                className={`sel-dot ${p.underlineColor === c.hex ? 'on' : ''}`}
                style={{ ['--pen' as string]: c.hex }}
                onClick={act(() => p.onPaint('underline', sel.spans, c.hex))}
              />
            ))}
          </div>
          <div className="sel-sub-row" role="radiogroup" aria-label="형광펜 색">
            <span className="sel-sub-label">형광펜</span>
            {HIGHLIGHT_PENS.map((c) => (
              <button
                key={c.hex}
                type="button"
                role="radio"
                aria-checked={p.highlightColor === c.hex}
                aria-label={`형광펜 ${c.name}`}
                title={`${c.name} 형광펜 칠하기`}
                className={`sel-dot hl ${p.highlightColor === c.hex ? 'on' : ''}`}
                style={{ ['--pen' as string]: c.hex }}
                onClick={act(() => p.onPaint('highlight', sel.spans, c.hex))}
              />
            ))}
          </div>
        </div>
      )}

      {sub === 'delete' && (
        <div className="sel-sub sel-deletes">
          {st.underline.any && (
            <button type="button" onClick={act(() => p.onDelete('underline', sel.spans))}>
              밑줄만 지우기
            </button>
          )}
          {st.highlight.any && (
            <button type="button" onClick={act(() => p.onDelete('highlight', sel.spans))}>
              형광펜만 지우기
            </button>
          )}
          {st.linkedNotes > 0 && (
            <button type="button" onClick={act(() => p.onDelete('underline+notes', sel.spans))}>
              밑줄과 연결 필기 {st.linkedNotes}개 지우기
            </button>
          )}
          {verseHasAny && (
            <button type="button" className="danger" onClick={act(() => p.onDelete('verse-all', sel.spans))}>
              {verses.size === 1 ? `${[...verses][0]}절` : `${verses.size}개 절`}의 표시·필기 모두 지우기
            </button>
          )}
        </div>
      )}
    </div>
  );
}
