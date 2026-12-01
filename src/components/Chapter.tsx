import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChapterText, Underline, VerseNote } from '../types';
import { segmentVerse } from '../lib/segments';
import { autosize, handleIndentKey } from '../lib/util';
import { PenDots } from './Popover';

export interface ChapterHandlers {
  /** 표시된 글자를 누름 — 그 자리의 밑줄·형광펜 */
  onMarkClick: (m: { underline: Underline | null; highlight: Underline | null }, rect: DOMRect) => void;
  onVerseNumberClick: (verse: number, el: HTMLElement) => void;
  onNoteChange: (id: string, patch: Partial<Pick<VerseNote, 'text' | 'color'>>) => void;
  onNoteDelete: (id: string) => void;
  onToggleCollapse: (verse: number) => void;
  onFocusHandled: () => void;
}

interface Props extends ChapterHandlers {
  text: ChapterText;
  bookName: string;
  unit: string;
  underlines: Underline[];
  notes: VerseNote[];
  collapsed: Set<number>;
  focusNoteId: string | null;
  fontSize: number;
  showHint: boolean;
  notice: string;
  rootRef: React.RefObject<HTMLElement>;
  footer: React.ReactNode;
}

export const COLLAPSE_THRESHOLD = 3;

export function Chapter(props: Props) {
  const { text, underlines, notes } = props;
  const byVerse = useMemo(() => {
    const m = new Map<number, { uls: Underline[]; notes: VerseNote[] }>();
    for (const v of text.verses) m.set(v.v, { uls: [], notes: [] });
    for (const u of underlines) m.get(u.verse)?.uls.push(u);
    for (const n of notes) m.get(n.verse)?.notes.push(n);
    for (const g of m.values()) g.notes.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
    return m;
  }, [text, underlines, notes]);

  return (
    <article className="chapter" ref={props.rootRef as React.RefObject<HTMLElement>} lang="ko">
      <header className="ch-head">
        <h1>
          <span className="ch-book">{props.bookName}</span>
          <span className="ch-num">{text.chapter}</span>
          <span className="ch-unit">{props.unit}</span>
        </h1>
        {props.notice && <p className="ch-notice">{props.notice}</p>}
        {props.showHint && (
          <p className="ch-hint">본문을 길게 누르거나 끌어 선택하면 밑줄을 그을 수 있고, 절 번호를 누르면 그 절 아래에 필기할 수 있습니다.</p>
        )}
      </header>
      {text.superscription && <p className="superscription">{text.superscription}</p>}
      <div className="verses">
        {text.verses.map((v) => {
          const g = byVerse.get(v.v)!;
          return (
            <Verse
              key={v.v}
              verse={v.v}
              text={v.t}
              underlines={g.uls}
              notes={g.notes}
              allUnderlines={underlines}
              collapsed={props.collapsed.has(v.v)}
              focusNoteId={props.focusNoteId}
              fontSize={props.fontSize}
              onMarkClick={props.onMarkClick}
              onVerseNumberClick={props.onVerseNumberClick}
              onNoteChange={props.onNoteChange}
              onNoteDelete={props.onNoteDelete}
              onToggleCollapse={props.onToggleCollapse}
              onFocusHandled={props.onFocusHandled}
            />
          );
        })}
      </div>
      {props.footer}
    </article>
  );
}

function Verse(
  p: ChapterHandlers & {
    verse: number;
    text: string;
    underlines: Underline[];
    allUnderlines: Underline[];
    notes: VerseNote[];
    collapsed: boolean;
    focusNoteId: string | null;
    fontSize: number;
  },
) {
  const segments = useMemo(() => segmentVerse(p.text, p.underlines), [p.text, p.underlines]);
  const visibleNotes = p.notes;
  const canCollapse = visibleNotes.length >= COLLAPSE_THRESHOLD;
  const hidden = canCollapse && p.collapsed;
  return (
    <div className="verse" id={`v${p.verse}`} data-verse={p.verse}>
      <p className="verse-line">
        <button
          type="button"
          className="vnum"
          aria-label={`${p.verse}절 — 필기·밑줄`}
          onClick={(e) => p.onVerseNumberClick(p.verse, e.currentTarget)}
        >
          {p.verse}
        </button>
        <span className="vt" data-vt={p.verse}>
          {segments.map((s) =>
            s.underline || s.highlight ? (
              <span
                key={s.start}
                className={`${s.underline ? 'ul' : ''}${s.highlight ? ' hl' : ''}`.trim()}
                data-ul={s.underline?.id}
                data-hl={s.highlight?.id}
                style={{ ['--ul' as string]: s.underline?.color, ['--hl' as string]: s.highlight?.color }}
                onClick={(e) => {
                  if (!window.getSelection()?.isCollapsed) return;
                  p.onMarkClick({ underline: s.underline, highlight: s.highlight }, e.currentTarget.getBoundingClientRect());
                }}
              >
                {s.text}
              </span>
            ) : (
              <span key={s.start}>{s.text}</span>
            ),
          )}
        </span>
      </p>
      {visibleNotes.length > 0 && (
        <div className="verse-notes">
          {canCollapse && (
            <button type="button" className="notes-toggle" aria-expanded={!hidden} onClick={() => p.onToggleCollapse(p.verse)}>
              {hidden ? `필기 ${visibleNotes.length}개 펼치기` : `필기 ${visibleNotes.length}개 접기`}
            </button>
          )}
          {!hidden &&
            visibleNotes.map((n) => (
              <NoteItem
                key={n.id}
                note={n}
                quote={n.underlineId ? p.allUnderlines.find((u) => u.id === n.underlineId)?.quote ?? null : null}
                autoFocus={n.id === p.focusNoteId}
                fontSize={p.fontSize}
                onChange={p.onNoteChange}
                onDelete={p.onNoteDelete}
                onFocusHandled={p.onFocusHandled}
              />
            ))}
        </div>
      )}
    </div>
  );
}

export function shortQuote(q: string, max = 16) {
  return q.length > max ? `${q.slice(0, max - 1)}…` : q;
}

function NoteItem({
  note,
  quote,
  autoFocus,
  fontSize,
  onChange,
  onDelete,
  onFocusHandled,
}: {
  note: VerseNote;
  quote: string | null;
  autoFocus: boolean;
  fontSize: number;
  onChange: ChapterHandlers['onNoteChange'];
  onDelete: ChapterHandlers['onNoteDelete'];
  onFocusHandled: () => void;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const quoteRef = useRef<HTMLSpanElement>(null);
  const [editing, setEditing] = useState(false);
  const [indent, setIndent] = useState(0);

  useLayoutEffect(() => {
    setIndent(quoteRef.current ? quoteRef.current.offsetWidth + 6 : 0);
  }, [quote, fontSize]);
  useLayoutEffect(() => autosize(ta.current), [note.text, fontSize, indent]);
  useEffect(() => {
    const r = () => autosize(ta.current);
    window.addEventListener('resize', r);
    document.fonts?.ready.then(r);
    return () => window.removeEventListener('resize', r);
  }, []);
  useEffect(() => {
    if (autoFocus && ta.current) {
      ta.current.focus({ preventScroll: true });
      ta.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
      onFocusHandled();
    }
  }, [autoFocus, onFocusHandled]);

  return (
    <div className={`note ${editing ? 'editing' : ''}`} style={{ ['--pen' as string]: note.color }} data-note={note.id}>
      {quote && (
        <span ref={quoteRef} className="note-quote" aria-hidden="true">
          {shortQuote(quote)}
        </span>
      )}
      <textarea
        ref={ta}
        className="note-text"
        rows={1}
        value={note.text}
        aria-label={quote ? `‘${quote}’에 대한 필기` : '필기'}
        placeholder="필기…"
        spellCheck={false}
        style={{ textIndent: indent }}
        onFocus={() => setEditing(true)}
        onBlur={() => {
          setEditing(false);
          if (!note.text.trim()) onDelete(note.id);
        }}
        onChange={(e) => onChange(note.id, { text: e.target.value })}
        onKeyDown={(e) => {
          handleIndentKey(e);
          if (e.key === 'Escape') e.currentTarget.blur();
        }}
      />
      {editing && (
        <div className="note-tools" onPointerDown={(e) => e.preventDefault()}>
          <PenDots label="글씨 색" value={note.color} onPick={(hex) => onChange(note.id, { color: hex })} />
          <button
            type="button"
            className="link-btn danger"
            onClick={() => {
              if (!note.text.trim() || confirm('이 필기를 지울까요?')) onDelete(note.id);
            }}
          >
            지우기
          </button>
        </div>
      )}
    </div>
  );
}
