/**
 * 주석 모드 3단 연구 작업실 (BN-COMMENTARY-WORKSPACE-01)
 *
 *   왼쪽: 성경 본문(기존 Chapter 그대로 — App 의 <main>)
 *   가운데: 개인 주석 | 핵심 연구 | 더 깊은 연구  (이 파일의 CommentaryCenter)
 *   오른쪽: 연구 연결 — 관련 연구 · 백링크 · 관련 구절 · 개인 관주 · 출처 링크 · 주제어 (CommentaryLinks)
 *
 * 원칙
 *  - 저장 구조를 새로 만들지 않는다. 연구는 기존 연구 노트 id 로만 가리키고, 원고는 읽기만 한다.
 *  - 원고를 요약 · 분할하지 않는다. 원고 안에 이미 있는 ‘[더 깊은 연구]’ 표지와 제목으로 이동만 한다.
 *  - 개인 필기는 기존 필기 편집 부품(NoteItem)과 저장 경로(useChapterNotes)를 그대로 쓴다.
 *  - 연결 계산은 기존 엔진(지식 · 자동 연결 · 관주 · 출처)을 App 에서 받아 그린다.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AnnotWsTab, StudyNote, StudySource, Underline, VerseNote } from '../../types';
import type { ScriptureRange } from '../../library/model';
import type { SourceItem } from '../../editor/sourceLink';
import { richForPrint } from '../../editor/format';
import { numText, paint } from '../../lib/refs';
import { deepMarker, coreMarker, outlineOf, type OutlineItem } from '../../lib/studyOutline';
import { NoteItem } from '../Chapter';

export const WS_TABS: { id: AnnotWsTab; label: string }[] = [
  { id: 'personal', label: '개인 주석' },
  { id: 'core', label: '핵심 연구' },
  { id: 'deep', label: '더 깊은 연구' },
];

export type WsJump = { to: 'top' | 'tab' | 'href' | 'text'; value?: string; /** href 를 찾지 못하면 이 글자로 */ alt?: string; n: number };

export interface WsResource {
  id: string;
  title: string;
  typeLabel: string;
  worbs: boolean;
  badge: string | null;
  rangeLabel: string;
}
export interface WsVerseNotes {
  verse: number;
  label: string;
  text: string;
  notes: VerseNote[];
}

const Book = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 5.5c3-1.3 6-1.3 9 .6 3-1.9 6-1.9 9-.6v13c-3-1.3-6-1.3-9 .6-3-1.9-6-1.9-9-.6z" />
    <path d="M12 6v13" />
  </svg>
);

/** 절 끝의 작은 연구 표시 (본문 패널) */
export function VerseStudyIcon(p: { verse: number; count: number; on: boolean; onClick: (verse: number) => void }) {
  return (
    <button
      type="button"
      className={`ws-vicon ${p.on ? 'on' : ''}`}
      data-ws-verse={p.verse}
      aria-label={`${p.verse}절에 연결된 연구 ${p.count}편 보기`}
      title={`연결된 연구 ${p.count}편`}
      onClick={() => p.onClick(p.verse)}
    >
      <Book />
      {p.count > 1 && <span className="ws-vicon-n">{p.count}</span>}
    </button>
  );
}

interface CenterProps {
  heading: string;
  rangeLabel: string | null;
  onClearRange?: () => void;
  tab: AnnotWsTab;
  onTab: (t: AnnotWsTab) => void;
  listTitle: string;
  studies: StudyNote[];
  onClearList?: () => void;
  open: StudyNote | null;
  numOf: (id: string) => number | null;
  colorOf: (n: StudyNote) => string;
  refLabel: (n: StudyNote) => string;
  onOpen: (id: string) => void;
  onCloseStudy: () => void;
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onEdit: (id: string) => void;
  onRangeClick: (n: StudyNote) => void;
  personal: WsVerseNotes[];
  personalScope: string;
  underlines: Underline[];
  fontSize: number;
  onNoteChange: (id: string, patch: Partial<Pick<VerseNote, 'text' | 'color'>>) => void;
  onNoteDelete: (id: string) => void;
  onAddNote: (verse: number) => void;
  focusNoteId: string | null;
  onFocusHandled: () => void;
  resources: WsResource[];
  onOpenResource: (id: string) => void;
  readerFs: number;
  onReaderFs: (px: number) => void;
  zen: boolean;
  onZen: (on: boolean) => void;
  jump: WsJump | null;
  onWikiLink: (id: string) => boolean;
  /** 태블릿 · 좁은 데스크톱: 연결 패널 열기 단추 */
  onShowLinks?: () => void;
  linksOpen?: boolean;
  /** ‘주석 표시’ 고르기로 개인 연구를 숨긴 경우의 안내 */
  filterNote?: string;
}

const FS_MIN = 13;
const FS_MAX = 24;

export function CommentaryCenter(p: CenterProps) {
  const body = useRef<HTMLDivElement>(null);
  const rt = useRef<HTMLDivElement>(null);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [tocOpen, setTocOpen] = useState(false);
  const [noMarker, setNoMarker] = useState(false);
  const html = useMemo(() => (p.open ? richForPrint(p.open.rich) : null), [p.open]);

  useLayoutEffect(() => {
    setOutline(outlineOf(rt.current));
  }, [html]);

  const scrollTo = (el: Element | null, flash = false) => {
    const box = body.current;
    if (!box) return;
    if (!el) {
      box.scrollTop = 0;
      return;
    }
    // 고정된 읽기 도구 줄 아래로 (표지 · 제목이 도구 줄에 가리지 않게)
    const bar = (box.querySelector('.ws-reader-bar') as HTMLElement | null)?.offsetHeight ?? 0;
    const top = (el as HTMLElement).getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - bar - 14;
    box.scrollTop = Math.max(0, top);
    if (flash) {
      el.classList.remove('ws-flash');
      void (el as HTMLElement).offsetWidth;
      el.classList.add('ws-flash');
      window.setTimeout(() => el.classList.remove('ws-flash'), 1800);
    }
  };
  // 탭 · 출처 위치 · 처음으로 — 원고 안의 기존 표지로만 이동한다 (표지가 없으면 처음, 원고는 그대로)
  const lastJump = useRef<number>(-1);
  useLayoutEffect(() => {
    const j = p.jump;
    if (!j || j.n === lastJump.current || !p.open) return;
    lastJump.current = j.n;
    const items = outlineOf(rt.current);
    setNoMarker(false);
    if (j.to === 'top') return scrollTo(null);
    if (j.to === 'tab') {
      if (p.tab === 'deep') {
        const m = deepMarker(items);
        setNoMarker(!m);
        return scrollTo(m?.el ?? null, !!m);
      }
      return scrollTo(coreMarker(items)?.el ?? null);
    }
    const root = rt.current;
    if (!root || !j.value) return;
    if (j.to === 'href') {
      const a = [...root.querySelectorAll('a[href]')].find((x) => x.getAttribute('href') === j.value || (x as HTMLAnchorElement).href === j.value);
      if (a) return scrollTo(a.closest('p, li, td, th, h1, h2, h3, h4, blockquote') ?? a, true);
    }
    const needle = (j.to === 'href' ? j.alt ?? j.value : j.value).trim().slice(0, 80);
    const blk = [...root.querySelectorAll('p, li, td, th, h1, h2, h3, h4, blockquote')].find((x) => (x.textContent ?? '').includes(needle));
    scrollTo(blk ?? null, !!blk);
  });

  // 원고 안 링크: 위키 링크는 작업실에서 열고, 외부 링크는 새 창 (원고는 바꾸지 않는다)
  const onBodyClick = (e: React.MouseEvent) => {
    const a = (e.target as Element).closest?.('a') as HTMLAnchorElement | null;
    if (!a || !rt.current?.contains(a)) return;
    const bn = a.getAttribute('data-bn');
    if (bn) {
      const m = /^study\/([A-Za-z0-9_-]{1,64})$/.exec(bn);
      e.preventDefault();
      if (m) p.onWikiLink(m[1]);
      return;
    }
    const href = a.getAttribute('href') ?? '';
    if (/^https?:\/\//i.test(href)) {
      e.preventDefault();
      window.open(href, '_blank', 'noopener,noreferrer');
    }
  };

  const n = p.open;
  const meta = useMemo(() => {
    if (!n) return null;
    const plain = (n.body ?? '').replace(/\s+/g, '');
    return {
      chars: plain.length,
      tables: (n.rich?.match(/<table\b/g) ?? []).length,
      links: (n.rich?.match(/<a\b[^>]*href=/g) ?? []).length,
      images: (n.rich?.match(/data-bn-image/g) ?? []).length,
    };
  }, [n]);
  const fmtDate = (s?: string) => (s ? new Date(s).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

  const tabs = (
    <div className="ws-tabs" role="tablist" aria-label="주석 · 연구">
      {WS_TABS.map((t) => (
        <button key={t.id} type="button" role="tab" className={`ws-tab ${p.tab === t.id ? 'on' : ''}`} aria-selected={p.tab === t.id} data-ws-tab={t.id} onClick={() => p.onTab(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );

  const list = (
    <div className="ws-list" data-testid="ws-list">
      <div className="ws-list-head">
        <h3>{p.listTitle}</h3>
        <span className="ws-count">{p.studies.length}편</span>
        {p.onClearList && (
          <button type="button" className="ws-text-btn" onClick={p.onClearList}>
            해제
          </button>
        )}
      </div>
      {p.studies.length ? (
        <ol className="ws-items">
          {p.studies.map((s) => (
            <li key={s.id}>
              <button type="button" className={`ws-item ${n?.id === s.id ? 'on' : ''}`} style={{ ['--rc' as string]: paint(p.colorOf(s)) }} data-ws-study={s.id} onClick={() => p.onOpen(s.id)}>
                <span className="ws-item-num">{numText(p.numOf(s.id))}</span>
                <span className="ws-item-main">
                  <span className="ws-item-title">{s.title.trim() || '제목 없음'}</span>
                  <span className="ws-item-ref">{p.refLabel(s)}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="ws-empty">{p.filterNote ?? '이 범위에 연결된 연구가 없습니다. 본문 절 끝의 작은 책 표시를 누르거나 다른 절을 고르세요.'}</p>
      )}
      {(p.tab === 'deep' || p.filterNote) && p.resources.length > 0 && (
        <div className="ws-res">
          <h3>서재 · 전문 자료</h3>
          <ul>
            {p.resources.map((r) => (
              <li key={r.id}>
                <button type="button" className="ws-link" onClick={() => p.onOpenResource(r.id)} data-ws-resource={r.id}>
                  {r.title}
                </button>
                <span className="ws-meta">
                  {r.worbs ? 'WORBS' : r.typeLabel} · {r.rangeLabel}
                  {r.badge ? ` · ${r.badge}` : ''}
                </span>
              </li>
            ))}
          </ul>
          <p className="ws-note">서재 자료는 원본 그대로 서재에서 엽니다. 개인 연구와 섞지 않습니다.</p>
        </div>
      )}
    </div>
  );

  const personal = (
    <div className="ws-personal" data-testid="ws-personal">
      <div className="ws-list-head">
        <h3>개인 주석 — {p.personalScope}</h3>
      </div>
      {p.personal.length ? (
        p.personal.map((g) => (
          <section key={g.verse} className="ws-pv" data-ws-pv={g.verse}>
            <p className="ws-pv-head">
              <span className="ws-pv-ref">{g.label}</span>
              <span className="ws-pv-text">{g.text}</span>
            </p>
            {g.notes.map((note) => (
              <NoteItem
                key={note.id}
                note={note}
                quote={note.underlineId ? p.underlines.find((u) => u.id === note.underlineId)?.quote ?? null : null}
                autoFocus={note.id === p.focusNoteId}
                fontSize={p.fontSize}
                onChange={p.onNoteChange}
                onDelete={p.onNoteDelete}
                onFocusHandled={p.onFocusHandled}
              />
            ))}
            <button type="button" className="ws-text-btn ws-add-note" onClick={() => p.onAddNote(g.verse)}>
              + {g.label} 필기
            </button>
          </section>
        ))
      ) : (
        <p className="ws-empty">이 장에는 아직 개인 필기가 없습니다. 본문에서 절을 고르거나 글자를 선택해 필기를 남기세요.</p>
      )}
      <p className="ws-note">개인 필기는 본문의 필기와 같은 기록입니다. 여기서 고쳐도 본문 쪽에 바로 반영되고 같은 방식으로 저장됩니다.</p>
    </div>
  );

  const reader = n && (
    <article className="ws-reader" style={{ ['--rc' as string]: paint(p.colorOf(n)) }} data-ws-open={n.id}>
      <div className="ws-reader-bar">
        <button type="button" className="ws-icon" aria-label="이전 연구" title="이전 (뒤로)" disabled={!p.canBack} onClick={p.onBack}>
          ‹
        </button>
        <button type="button" className="ws-icon" aria-label="다음 연구" title="다음 (앞으로)" disabled={!p.canForward} onClick={p.onForward}>
          ›
        </button>
        <button type="button" className="ws-text-btn" onClick={p.onCloseStudy} title="연구 목록으로">
          목록
        </button>
        <span className="ws-spacer" />
        <div className="ws-toc-wrap">
          <button type="button" className="ws-text-btn" aria-expanded={tocOpen} aria-controls="ws-toc" onClick={() => setTocOpen((x) => !x)} disabled={!outline.length}>
            목차
          </button>
          {tocOpen && (
            <ol className="ws-toc" id="ws-toc" data-testid="ws-toc">
              <li>
                <button type="button" onClick={() => (setTocOpen(false), scrollTo(null))}>
                  원고 처음
                </button>
              </li>
              {outline.map((o) => (
                <li key={o.index} className={`lv${o.level} ${o.kind !== 'heading' ? 'marker' : ''}`}>
                  <button type="button" onClick={() => (setTocOpen(false), scrollTo(o.el, true))}>
                    {o.text}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
        <button type="button" className="ws-icon" aria-label="글자 작게" title="글자 작게" disabled={p.readerFs <= FS_MIN} onClick={() => p.onReaderFs(Math.max(FS_MIN, p.readerFs - 1))}>
          가-
        </button>
        <button type="button" className="ws-icon" aria-label="글자 크게" title="글자 크게" disabled={p.readerFs >= FS_MAX} onClick={() => p.onReaderFs(Math.min(FS_MAX, p.readerFs + 1))}>
          가+
        </button>
        <button type="button" className={`ws-icon ${p.zen ? 'on' : ''}`} aria-pressed={p.zen} aria-label="집중 읽기" title="집중 읽기 — 원고만 넓게" onClick={() => p.onZen(!p.zen)}>
          ⤢
        </button>
      </div>
      <header className="ws-reader-head">
        <span className="ws-kicker">
          개인 연구 {numText(p.numOf(n.id))}
        </span>
        <h2>{n.title.trim() || '제목 없음'}</h2>
        <button type="button" className="ws-ref" onClick={() => p.onRangeClick(n)} title="본문에서 이 범위 보기">
          {p.refLabel(n)}
        </button>
        <div className="ws-reader-actions">
          <button type="button" className="ws-text-btn" onClick={() => p.onEdit(n.id)}>
            편집기에서 열기 ›
          </button>
        </div>
        <details className="ws-info">
          <summary>등록 정보</summary>
          <dl>
            <dt>연구 ID</dt>
            <dd>
              <code>{n.id}</code>
            </dd>
            <dt>구분</dt>
            <dd>개인 연구 노트 (서재 · WORBS 자료와 별개)</dd>
            <dt>본문 범위</dt>
            <dd>{p.refLabel(n)}</dd>
            <dt>주제어</dt>
            <dd>{n.tags?.length ? n.tags.join(', ') : '—'}</dd>
            <dt>만든 때</dt>
            <dd>{fmtDate(n.createdAt)}</dd>
            <dt>고친 때</dt>
            <dd>{fmtDate(n.updatedAt)}</dd>
            <dt>분량</dt>
            <dd>
              {meta?.chars.toLocaleString()}자 · 표 {meta?.tables} · 링크 {meta?.links}
              {meta?.images ? ` · 그림 ${meta.images}` : ''}
            </dd>
            <dt>발췌 출처</dt>
            <dd>{n.sources?.length ?? 0}건</dd>
          </dl>
        </details>
      </header>
      {p.tab === 'deep' && noMarker && (
        <p className="ws-note ws-nomarker" role="status">
          이 원고에는 ‘더 깊은 연구’ 표지가 없어 전문을 처음부터 보여 줍니다. 원고를 나누거나 요약하지 않습니다.
        </p>
      )}
      {html ? (
        <div ref={rt} className="rt ws-rt" style={{ fontSize: `${p.readerFs}px` }} onClick={onBodyClick} dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <div ref={rt} className="ws-rt ws-plain" style={{ fontSize: `${p.readerFs}px` }}>
          {n.body.trim() ? n.body : '아직 내용이 없습니다.'}
        </div>
      )}
    </article>
  );

  return (
    <div className={`ws-center ${p.zen ? 'zen' : ''}`} data-testid="ws-center">
      <div className="ws-head">
        <div className="ws-head-row">
          <span className="ws-heading">{p.heading}</span>
          {p.rangeLabel && (
            <span className="ws-range" data-testid="ws-range">
              {p.rangeLabel}
              {p.onClearRange && (
                <button type="button" className="ws-x" aria-label="범위 해제" title="범위 해제 — 장 전체" onClick={p.onClearRange}>
                  ✕
                </button>
              )}
            </span>
          )}
          <span className="ws-spacer" />
          {p.onShowLinks && (
            <button type="button" className={`ws-text-btn ${p.linksOpen ? 'on' : ''}`} aria-expanded={!!p.linksOpen} onClick={p.onShowLinks}>
              연결
            </button>
          )}
        </div>
        {tabs}
      </div>
      <div className="ws-body" ref={body}>
        {p.tab === 'personal' ? personal : n ? reader : list}
      </div>
    </div>
  );
}

// ── 오른쪽: 연구 연결 ─────────────────────────────────────────────

export interface WsRelated {
  id: string;
  title: string;
  ref: string;
  reasons: string[];
}
export interface WsVerseLink {
  key: string;
  label: string;
  range: ScriptureRange;
  reason: string;
}

interface LinksProps {
  open: StudyNote | null;
  related: WsRelated[];
  backlinks: WsRelated[];
  verses: WsVerseLink[];
  personalXrefs: WsVerseLink[];
  xrefVerseLabel: string | null;
  onEditXref?: () => void;
  sources: SourceItem[];
  libSources: StudySource[];
  resourceLive: (id: string) => boolean;
  tags: string[];
  activeTag: string | null;
  folded: Set<string>;
  onFold: (key: string) => void;
  onOpenStudy: (id: string) => void;
  onGoRange: (r: ScriptureRange) => void;
  onJumpSource: (s: SourceItem) => void;
  onOpenResource: (id: string) => void;
  onTag: (t: string) => void;
  onClose?: () => void;
}

function Sec(p: { id: string; title: string; count: number; folded: Set<string>; onFold: (k: string) => void; children: React.ReactNode }) {
  const open = !p.folded.has(p.id);
  return (
    <section className={`ws-sec ${open ? 'open' : ''}`} data-ws-sec={p.id}>
      <button type="button" className="ws-sec-head" aria-expanded={open} onClick={() => p.onFold(p.id)}>
        <span className="ws-sec-chev" aria-hidden="true">
          {open ? '▾' : '▸'}
        </span>
        <span className="ws-sec-title">{p.title}</span>
        <span className="ws-count">{p.count}</span>
      </button>
      {open && <div className="ws-sec-body">{p.children}</div>}
    </section>
  );
}

export function CommentaryLinks(p: LinksProps) {
  const none = (t: string) => <p className="ws-empty">{t}</p>;
  const needStudy = '가운데에서 연구를 열면 이 연구의 연결을 보여 줍니다.';
  return (
    <div className="ws-links" data-testid="ws-links">
      <div className="ws-links-head">
        <h2>연구 연결</h2>
        {p.open && <span className="ws-links-of">{p.open.title.trim() || '제목 없음'}</span>}
        {p.onClose && (
          <button type="button" className="ws-x" aria-label="연구 연결 닫기" onClick={p.onClose}>
            ✕
          </button>
        )}
      </div>
      <div className="ws-links-body">
        <Sec id="related" title="관련 연구" count={p.related.length} folded={p.folded} onFold={p.onFold}>
          {!p.open
            ? none(needStudy)
            : p.related.length
              ? (
                <ul className="ws-rel">
                  {p.related.map((r) => (
                    <li key={r.id}>
                      <button type="button" className="ws-link" data-ws-related={r.id} onClick={() => p.onOpenStudy(r.id)}>
                        {r.title || '제목 없음'}
                      </button>
                      <span className="ws-meta">{r.ref}</span>
                      <span className="ws-why">{r.reasons.join(' · ')}</span>
                    </li>
                  ))}
                </ul>
              )
              : none('연결된 다른 연구가 없습니다.')}
        </Sec>
        <Sec id="backlinks" title="백링크" count={p.backlinks.length} folded={p.folded} onFold={p.onFold}>
          {!p.open
            ? none(needStudy)
            : p.backlinks.length
              ? (
                <ul className="ws-rel">
                  {p.backlinks.map((r) => (
                    <li key={r.id}>
                      <button type="button" className="ws-link" data-ws-backlink={r.id} onClick={() => p.onOpenStudy(r.id)}>
                        {r.title || '제목 없음'}
                      </button>
                      <span className="ws-meta">{r.ref}</span>
                      <span className="ws-why">{r.reasons.join(' · ')}</span>
                    </li>
                  ))}
                </ul>
              )
              : none('이 연구를 가리키는 다른 연구가 없습니다.')}
        </Sec>
        <Sec id="verses" title="관련 구절" count={p.verses.length} folded={p.folded} onFold={p.onFold}>
          {p.verses.length ? (
            <ul className="ws-vl">
              {p.verses.map((v) => (
                <li key={v.key}>
                  <button type="button" className="ws-link" onClick={() => p.onGoRange(v.range)}>
                    {v.label}
                  </button>
                  <span className="ws-why">{v.reason}</span>
                </li>
              ))}
            </ul>
          ) : (
            none('고른 범위의 관련 구절이 없습니다.')
          )}
        </Sec>
        <Sec id="xrefs" title="개인 관주" count={p.personalXrefs.length} folded={p.folded} onFold={p.onFold}>
          {p.personalXrefs.length ? (
            <ul className="ws-vl">
              {p.personalXrefs.map((v) => (
                <li key={v.key}>
                  <button type="button" className="ws-link" onClick={() => p.onGoRange(v.range)}>
                    {v.label}
                  </button>
                  <span className="ws-why">{v.reason}</span>
                </li>
              ))}
            </ul>
          ) : (
            none('개인 관주가 없습니다.')
          )}
          {p.onEditXref && p.xrefVerseLabel && (
            <button type="button" className="ws-text-btn" onClick={p.onEditXref}>
              {p.xrefVerseLabel} 관주 보기 · 추가
            </button>
          )}
        </Sec>
        <Sec id="sources" title="출처 링크" count={p.sources.length + p.libSources.length} folded={p.folded} onFold={p.onFold}>
          {!p.open ? (
            none(needStudy)
          ) : p.sources.length + p.libSources.length ? (
            <ul className="ws-src">
              {p.sources.map((s, i) => (
                <li key={`w${i}`} className={s.href ? '' : 'unverified'}>
                  {s.href ? (
                    <a href={s.href} target="_blank" rel="noopener noreferrer nofollow" className="ws-link" title={s.href}>
                      {s.label}
                    </a>
                  ) : (
                    <span className="ws-src-label">{s.label}</span>
                  )}
                  <span className="ws-src-tools">
                    {!s.href && <span className="ws-meta">링크 미확인</span>}
                    <button type="button" className="ws-text-btn" data-ws-jump={i} onClick={() => p.onJumpSource(s)}>
                      원고 위치
                    </button>
                  </span>
                </li>
              ))}
              {p.libSources.map((s, i) => (
                <li key={`l${i}`}>
                  {p.resourceLive(s.resourceId) ? (
                    <button type="button" className="ws-link" onClick={() => p.onOpenResource(s.resourceId)}>
                      {s.title}
                    </button>
                  ) : (
                    <span className="ws-src-label">{s.title} (서재에서 지워짐 — 발췌는 보존)</span>
                  )}
                  <span className="ws-meta">서재 발췌{s.locator ? ` · ${s.locator}` : ''}{s.page ? ` · ${s.printed ?? s.page}쪽` : ''}</span>
                </li>
              ))}
            </ul>
          ) : (
            none('원고에 출처 링크가 없습니다.')
          )}
        </Sec>
        <Sec id="tags" title="주제어" count={p.tags.length} folded={p.folded} onFold={p.onFold}>
          {!p.open ? (
            none(needStudy)
          ) : p.tags.length ? (
            <p className="ws-tags">
              {p.tags.map((t) => (
                <button key={t} type="button" className={`ws-tag ${p.activeTag === t ? 'on' : ''}`} aria-pressed={p.activeTag === t} onClick={() => p.onTag(t)}>
                  {t}
                </button>
              ))}
            </p>
          ) : (
            none('주제어가 없습니다.')
          )}
        </Sec>
      </div>
    </div>
  );
}

/** 접기 상태 Set ↔ 설정 배열 */
export function useFolded(initial: string[] | undefined, save: (v: string[]) => void) {
  const [f, setF] = useState(() => new Set(initial ?? []));
  useEffect(() => setF(new Set(initial ?? [])), [initial]);
  const toggle = (k: string) => {
    const x = new Set(f);
    if (x.has(k)) x.delete(k);
    else x.add(k);
    setF(x);
    save([...x]);
  };
  return [f, toggle] as const;
}
