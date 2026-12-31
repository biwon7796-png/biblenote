import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChapterText, Underline, VerseNote, ViewMode } from '../types';
import { numText, paint } from '../lib/refs';
import { segmentVerse } from '../lib/segments';
import { autosize, handleIndentKey } from '../lib/util';
import { PenDots } from './Popover';
import type { VerseHeading } from '../litmap/headings';
import type { EditorialDesign } from '../editorial/design';

export interface ChapterHandlers {
  /** 표시된 글자를 누름 — 그 자리의 밑줄·형광펜 */
  onMarkClick: (m: { underline: Underline | null; highlight: Underline | null }, rect: DOMRect) => void;
  onVerseNumberClick: (verse: number, el: HTMLElement) => void;
  onNoteChange: (id: string, patch: Partial<Pick<VerseNote, 'text' | 'color'>>) => void;
  onNoteDelete: (id: string) => void;
  onToggleCollapse: (verse: number) => void;
  onFocusHandled: () => void;
}

/** 한 절에 연결된 연구 하나의 표시 정보 (번호는 표시용, 연결은 id) */
export interface VerseStudy {
  id: string;
  num: number;
  color: string;
  /** 연속 구간의 첫 절·끝 절 (연결 브래킷) */
  start: boolean;
  end: boolean;
}
/** 연구 연결 표시·절 선택 (세 보기 모드 공통) */
export interface StudyMarks {
  mode: ViewMode;
  byVerse: Map<number, VerseStudy[]>;
  activeId: string | null;
  selected: Set<number>;
  showNumbers: boolean;
  showBrackets: boolean;
  showPlus: boolean;
  onVnum: (verse: number, el: HTMLElement, how: { shift: boolean; long: boolean }) => void;
  onVnumDrag: (verse: number, phase: 'start' | 'over') => void;
  onPlus: (verse: number, el: HTMLElement) => void;
  onBadges: (ids: string[], el: HTMLElement) => void;
  afterVerse?: (verse: number) => React.ReactNode;
  beforeVerses?: React.ReactNode;
  /** 주석 작업실: 연구가 연결된 절 끝의 작은 표시 (없으면 그리지 않음) */
  verseIcon?: (verse: number) => React.ReactNode;
}
const MAX_BADGES = 3;
/** 본문 관주 표시 (BN-PCR-001) — 절 → 관주 개수, 열린 절, 표시를 눌렀을 때 */
export interface XrefMarks {
  counts: Map<number, number>;
  open: number | null;
  onOpen: (verse: number, el: HTMLElement) => void;
}

interface Props extends ChapterHandlers {
  design: EditorialDesign;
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
  /** 장 제목 옆 도구 (예: 다른 번역본) */
  headExtra?: React.ReactNode;
  rootRef: React.RefObject<HTMLElement>;
  footer: React.ReactNode;
  xrefs?: XrefMarks;
  study: StudyMarks;
  /** 절 본문 바로 아래 (필기 위) — 원어 보기 */
  underVerse?: (verse: number) => React.ReactNode;
  /** 문학 구조 제목 (성경문학지도) — 절 번호 → 그 절 위에 붙는 대제목·소제목 */
  headings?: Map<number, VerseHeading>;
}

/** 대제목 → 소제목 순서. 본문 글자가 아니므로 선택 · 밑줄 · 절 선택에 끼지 않는다 (user-select: none). */
function LitHeadings({ h, verse }: { h: VerseHeading; verse: number }) {
  return (
    <div className="lit-heads" data-lit-verse={verse}>
      {h.macro && (
        <h2 className="lit-macro" data-lit={h.macro.id} title={`문학 구획 ${h.macro.range}`}>
          {h.macro.title}
        </h2>
      )}
      {h.sub && (
        <h3 className="lit-sub" data-lit={h.sub.id} title={`문학 단락 ${h.sub.range}`}>
          {h.sub.title}
        </h3>
      )}
    </div>
  );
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
  const firstVerse = text.verses[0]?.v ?? 1;
  const first = props.headings?.get(firstVerse);

  return (
    <article className={`chapter mode-${props.study.mode}${props.design === 'PA-BS-18' ? ' editorial-pa-bs-18' : ''}${text.verses.some((v) => v.v >= 100) ? ' num3' : ''}`} data-editorial-profile={props.study.mode === 'study' || props.study.mode === 'annotate' ? 'commentary' : 'reading'} data-editorial-design={props.design} ref={props.rootRef as React.RefObject<HTMLElement>} lang="ko">
      <header className="ch-head">
        <h1>
          <span className="ch-book">{props.bookName}</span>
          <span className="ch-num">{text.chapter}</span>
          <span className="ch-unit">{props.unit}</span>
        </h1>
        {props.headExtra}
        {props.notice && <p className="ch-notice">{props.notice}</p>}
        {props.showHint && (
          <p className="ch-hint">본문을 길게 누르거나 끌어 선택하면 밑줄을 그을 수 있고, 절 번호를 누르면 그 절 아래에 필기할 수 있습니다.</p>
        )}
      </header>
      {/* 시편 표제가 있으면 1절 제목은 표제 위에 (단락이 표제를 포함해 1절에서 시작) */}
      {text.superscription && first && <LitHeadings h={first} verse={firstVerse} />}
      {text.superscription && <p className="superscription">{text.superscription}</p>}
      {props.study.beforeVerses}
      <div className="verses">
        {text.verses.map((v) => {
          const g = byVerse.get(v.v)!;
          const h = props.headings?.get(v.v);
          return (
            <Fragment key={v.v}>
            {h && !(text.superscription && v.v === firstVerse) && <LitHeadings h={h} verse={v.v} />}
            <Verse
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
              study={props.study}
              links={props.study.byVerse.get(v.v)}
              xref={props.xrefs?.counts.get(v.v) ?? 0}
              xrefOpen={props.xrefs?.open === v.v}
              onXref={props.xrefs?.onOpen}
              under={props.underVerse?.(v.v)}
            />
            </Fragment>
          );
        })}
        {/* 여러 단 읽기의 끝 여백 (글자 없음 · 평소에는 숨김) — 마지막 페이지까지 넘길 수 있게 */}
        <div className="pg-tail" aria-hidden="true" />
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
    study: StudyMarks;
    links: VerseStudy[] | undefined;
    xref?: number;
    xrefOpen?: boolean;
    onXref?: (verse: number, el: HTMLElement) => void;
    under?: React.ReactNode;
  },
) {
  const st = p.study;
  // 절 번호로 여러 절을 고르는 모드 (연구 · 설교 준비)
  const selecting = st.mode === 'study' || st.mode === 'sermon';
  const links = p.links ?? [];
  const active = links.find((l) => l.id === st.activeId);
  const long = useRef<{ t: number; fired: boolean }>({ t: 0, fired: false });
  const badges = st.showNumbers && links.length > 0 && (
    <span className="vbadges">
      {links.slice(0, links.length > MAX_BADGES ? MAX_BADGES - 1 : MAX_BADGES).map((l) => (
        <button
          key={l.id}
          type="button"
          className={`vbadge ${l.id === st.activeId ? 'on' : ''}`}
          style={{ ['--rc' as string]: paint(l.color) }}
          aria-label={`연구 ${numText(l.num)}`}
          data-study-badge={l.id}
          onClick={(e) => st.onBadges([l.id], e.currentTarget)}
        >
          {numText(l.num)}
        </button>
      ))}
      {links.length > MAX_BADGES && (
        <button
          type="button"
          className="vbadge more"
          aria-label={`연결된 연구 ${links.length}개 모두 보기`}
          onClick={(e) => st.onBadges(links.map((l) => l.id), e.currentTarget)}
        >
          +{links.length - (MAX_BADGES - 1)}
        </button>
      )}
    </span>
  );
  const segments = useMemo(() => segmentVerse(p.text, p.underlines), [p.text, p.underlines]);
  const visibleNotes = p.notes;
  const canCollapse = visibleNotes.length >= COLLAPSE_THRESHOLD;
  const hidden = canCollapse && p.collapsed;
  return (
    <>
    <div
      className={`verse ${st.selected.has(p.verse) ? 'selected' : ''} ${active ? 'v-active' : ''}`}
      id={`v${p.verse}`}
      data-verse={p.verse}
      style={active ? { ['--rc' as string]: paint(active.color) } : undefined}
    >
      {st.showBrackets && links.length > 0 && (
        <span className="vbars" aria-hidden="true">
          {links.map((l, i) => (
            <span
              key={l.id}
              className={`vbar ${l.start ? 'start' : ''} ${l.end ? 'end' : ''} ${l.id === st.activeId ? 'on' : ''}`}
              style={{ ['--rc' as string]: paint(l.color), ['--i' as string]: i }}
              data-bar={l.id}
            />
          ))}
        </span>
      )}
      <p className="verse-line">
        <button
          type="button"
          className="vnum"
          aria-label={selecting ? `${p.verse}절 선택` : `${p.verse}절 — 필기·밑줄`}
          aria-pressed={selecting ? st.selected.has(p.verse) : undefined}
          onClick={(e) => {
            if (long.current.fired) return void (long.current.fired = false);
            st.onVnum(p.verse, e.currentTarget, { shift: e.shiftKey, long: false });
          }}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse') {
              if (e.button === 0 && !e.shiftKey) st.onVnumDrag(p.verse, 'start');
              return;
            }
            const el = e.currentTarget;
            window.clearTimeout(long.current.t);
            long.current.t = window.setTimeout(() => {
              long.current.fired = true;
              st.onVnum(p.verse, el, { shift: false, long: true });
            }, 480);
          }}
          onPointerUp={() => window.clearTimeout(long.current.t)}
          onPointerLeave={() => window.clearTimeout(long.current.t)}
          onPointerEnter={(e) => e.pointerType === 'mouse' && e.buttons === 1 && st.onVnumDrag(p.verse, 'over')}
          onContextMenu={(e) => long.current.fired && e.preventDefault()}
        >
          {p.verse}
        </button>
        {selecting && badges}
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
        {!!p.xref && p.onXref && (
          <button
            type="button"
            className={`vxref ${p.xrefOpen ? 'on' : ''}`}
            data-xref-verse={p.verse}
            aria-haspopup="dialog"
            aria-expanded={!!p.xrefOpen}
            aria-label={`${p.verse}절 관주 ${p.xref}개`}
            title={`관주 ${p.xref}개`}
            onClick={(e) => p.onXref!(p.verse, e.currentTarget)}
          >
            {p.xref}
          </button>
        )}
        {!selecting && badges}
        {st.verseIcon?.(p.verse)}
      </p>
      {p.under}
      {st.showPlus && (
        <button type="button" className="vplus" aria-label={`${p.verse}절에 연구 노트 만들기`} title="연구 노트 만들기" onClick={(e) => st.onPlus(p.verse, e.currentTarget)}>
          +
        </button>
      )}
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
    {st.afterVerse?.(p.verse)}
    </>
  );
}

export function shortQuote(q: string, max = 16) {
  return q.length > max ? `${q.slice(0, max - 1)}…` : q;
}

export function NoteItem({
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
