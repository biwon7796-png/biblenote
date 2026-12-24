import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { linkHtml } from '../lib/knowledge';

/** 위키 링크 대상 후보 (연구 노트) */
export interface WikiTarget {
  id: string;
  title: string;
}
export interface WikiProps {
  /** 링크로 걸 수 있는 노트들 (현재 노트 제외) */
  targets: WikiTarget[];
  /** 링크를 눌렀을 때 그 노트를 연다 (없는 노트면 false) */
  open: (id: string) => boolean;
}

const TRIGGER = /\[\[([^[\]\n]{0,40})$/;

/**
 * `[[` 를 치면 노트 이름 후보가 뜬다. 고르면 `[[검색어` 가 저장 당시 제목 글자 + 영구 주소(data-bn) 링크로 바뀐다.
 * 링크를 누르면 그 노트가 열린다 (주소는 id 이므로 제목을 고쳐도 같은 노트). 글자는 서로 지우지 않는다.
 */
export function WikiSuggest({ editor, wiki }: { editor: Editor; wiki: WikiProps }) {
  const [q, setQ] = useState<{ from: number; to: number; text: string; x: number; y: number } | null>(null);
  const [sel, setSel] = useState(0);
  const list = q ? wiki.targets.filter((t) => t.title.toLowerCase().includes(q.text.trim().toLowerCase())).slice(0, 8) : [];

  useEffect(() => {
    const read = () => {
      const { state, view } = editor;
      if (!state.selection.empty) return setQ(null);
      const $p = state.selection.$from;
      const before = $p.parent.textBetween(0, $p.parentOffset, undefined, '￼');
      const m = TRIGGER.exec(before);
      if (!m) return setQ(null);
      const to = state.selection.from;
      const from = to - m[0].length;
      const c = view.coordsAtPos(to);
      const box = view.dom.getBoundingClientRect();
      setQ({ from, to, text: m[1], x: Math.max(0, c.left - box.left), y: c.bottom - box.top + 4 });
      setSel(0);
    };
    editor.on('update', read);
    editor.on('selectionUpdate', read);
    return () => {
      editor.off('update', read);
      editor.off('selectionUpdate', read);
    };
  }, [editor]);

  const pick = (t: WikiTarget) => {
    if (!q) return;
    const title = t.title.trim() || '(제목 없음)';
    editor.chain().focus().insertContentAt({ from: q.from, to: q.to }, linkHtml({ kind: 'study', id: t.id }, title) + ' ').run();
    setQ(null);
  };

  useEffect(() => {
    if (editor.isDestroyed) return; // 모드를 빠르게 바꾸면 이미 닫힌 편집기로 불릴 수 있다 (view 를 읽으면 화면 전체가 멈춤)
    const dom = editor.view.dom;
    const key = (e: KeyboardEvent) => {
      if (!q || !list.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setSel((s) => (s + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length);
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pick(list[Math.min(sel, list.length - 1)]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setQ(null);
      }
    };
    const click = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[data-bn]');
      if (!a) return;
      const id = /^study\/(.+)$/.exec(a.getAttribute('data-bn') ?? '')?.[1];
      if (id) wiki.open(id);
    };
    dom.addEventListener('keydown', key, true);
    dom.addEventListener('click', click);
    return () => {
      dom.removeEventListener('keydown', key, true);
      dom.removeEventListener('click', click);
    };
  });

  if (!q) return null;
  return (
    <div className="wiki-suggest" role="listbox" aria-label="연결할 연구 노트" style={{ left: q.x, top: q.y }}>
      {list.length === 0 && <div className="wiki-empty">맞는 연구 노트가 없습니다</div>}
      {list.map((t, i) => (
        <button key={t.id} type="button" role="option" aria-selected={i === sel} className={i === sel ? 'on' : ''} data-wiki-id={t.id} onMouseDown={(e) => (e.preventDefault(), pick(t))}>
          {t.title.trim() || '(제목 없음)'}
        </button>
      ))}
    </div>
  );
}
