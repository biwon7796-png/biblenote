import { useEffect, useRef, useState } from 'react';
import { selectionToSpans, type VerseSpan } from '../lib/selection';

interface Props {
  rootRef: React.RefObject<HTMLElement>;
  underlineColor: string;
  noteColor: string;
  onUnderline: (spans: VerseSpan[]) => void;
  onUnderlineAndNote: (spans: VerseSpan[]) => void;
  onNote: (spans: VerseSpan[]) => void;
}

const coarse = () => window.matchMedia('(pointer: coarse)').matches;

/** 본문을 선택하면 선택 영역 곁에 나타나는 작은 도구 */
export function SelectionToolbar(p: Props) {
  const [sel, setSel] = useState<{ spans: VerseSpan[]; top: number; left: number; below: boolean } | null>(null);
  const holding = useRef(false);

  useEffect(() => {
    let t = 0;
    const update = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        if (holding.current) return;
        const root = p.rootRef.current;
        const r = root ? selectionToSpans(root) : null;
        if (!r) return setSel(null);
        // 모바일은 OS 기본 메뉴가 선택 영역 위에 뜨므로 아래쪽에 둔다
        const below = coarse() || r.rect.top < 110;
        setSel({
          spans: r.spans,
          top: (below ? r.rect.bottom + 12 : r.rect.top - 50) + window.scrollY,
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

  if (!sel) return null;
  const act = (fn: (s: VerseSpan[]) => void) => () => {
    fn(sel.spans);
    holding.current = false;
    window.getSelection()?.removeAllRanges();
    setSel(null);
  };
  return (
    <div
      className={`sel-toolbar ${sel.below ? 'below' : ''}`}
      style={{ top: sel.top, left: sel.left }}
      onPointerDown={(e) => {
        e.preventDefault();
        holding.current = true;
      }}
      onPointerUp={() => setTimeout(() => (holding.current = false), 400)}
      role="toolbar"
      aria-label="선택한 본문"
    >
      <button type="button" onClick={act(p.onUnderline)}>
        <span className="swatch-line" style={{ background: p.underlineColor }} /> 밑줄
      </button>
      <button type="button" onClick={act(p.onUnderlineAndNote)}>
        밑줄 + 필기
      </button>
      <button type="button" onClick={act(p.onNote)}>
        <span className="swatch-text" style={{ color: p.noteColor }}>가</span> 필기만
      </button>
    </div>
  );
}
