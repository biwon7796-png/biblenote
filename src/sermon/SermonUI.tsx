import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import type { StudyNote, VerseRef } from '../types';
import { colorOf as studyColor, numText, paint } from '../lib/refs';
import { richForPrint } from '../editor/format';
import { Mixed } from '../components/Mixed';
import { bidiHtml } from '../lib/bidi';
import { loadedEditor, loadEditor } from '../editor/load';
import { lazy, Suspense } from 'react';
import { Popover } from '../components/Popover';
import { SelectBar, useSelection } from '../components/markdown/Select';
import { RefPicker, TagField, type VerseHitLite } from '../components/RefTags';
export type { VerseHitLite };
import {
  BLOCK_COLORS,
  MATERIAL_TYPES,
  SERVICES,
  STATUS_LABEL,
  TEMPLATE,
  manuscriptStats,
  searchText,
  typeLabel,
  type Material,
  type OutlineBlock,
  type Sermon,
  type SermonStatus,
} from './model';
import '../editor/rich.css';
import './sermon.css';

const RichEditor = lazy(() => loadEditor().then((m) => ({ default: m.RichEditor })));
const RichToolbar = lazy(() => loadEditor().then((m) => ({ default: m.RichToolbar })));
const nid = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/-/g, '');
const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '—');

const I = {
  pulpit: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
      <path d="M4 9h16l-2 3H6z" />
      <path d="M8 12l1 8h6l1-8M12 3v6M9 6h6" />
    </svg>
  ),
  book: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M3 5.5c3-1.3 6-1.3 9 .6 3-1.9 6-1.9 9-.6v13c-3-1.3-6-1.3-9 .6-3-1.9-6-1.9-9-.6z" />
      <path d="M12 6v13" />
    </svg>
  ),
};

// ════════════════════════════════════════════════════════════════
// 왼쪽: 설교 프로젝트 · 아카이브 · 관련 연구 자산
// ════════════════════════════════════════════════════════════════
type StatusFilter = 'all' | SermonStatus | 'fav';
export function SermonSidebar(p: {
  sermons: Sermon[];
  active: Sermon | null;
  refLabel: (refs: VerseRef[]) => string;
  related: { note: StudyNote; why: 'overlap' | 'chapter' | 'related' }[];
  past: Sermon[];
  studyLabel: (n: StudyNote) => string;
  hasStudy: (id: string) => boolean;
  hasSermon: (id: string) => boolean;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onFavorite: (id: string) => void;
  onAddStudy: (n: StudyNote) => void;
  onAddSermon: (s: Sermon) => void;
  onPeekStudy: (id: string) => void;
  onClose?: () => void;
  /** 연구 서재에서 주본문에 연결된 자료 */
  library?: { id: string; title: string; label: string; added: boolean }[];
  onAddLibrary?: (id: string) => void;
  onOpenLibrary?: (id: string) => void;
  /** Markdown 내보내기 (설교문 · 설교 자료 · 한 개 또는 여러 개) */
  onExport?: (ss: Sermon[]) => void;
}) {
  const pick = useSelection();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [service, setService] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ s: Sermon; el: HTMLElement } | null>(null);
  const count = (f: StatusFilter) => p.sermons.filter((s) => (f === 'all' ? true : f === 'fav' ? s.favorite : s.status === f)).length;
  const tags = useMemo(() => [...new Set(p.sermons.flatMap((s) => s.tags))].sort((a, b) => a.localeCompare(b, 'ko')), [p.sermons]);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return p.sermons
      .filter((s) => (status === 'all' ? true : status === 'fav' ? s.favorite : s.status === status))
      .filter((s) => !service || s.service === service)
      .filter((s) => !tag || s.tags.includes(tag))
      .filter((s) => !needle || searchText(s, p.refLabel(s.mainRefs)).includes(needle))
      .sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt));
  }, [p, q, status, service, tag]);

  return (
    <div className="sm-side">
      <div className="rx-list-head">
        <h2>
          설교 프로젝트 <span className="rx-count">({p.sermons.length})</span>
        </h2>
        <button type="button" className="sm-new" onClick={p.onNew}>
          + 새 설교 준비
        </button>
        {p.onClose && (
          <button type="button" className="icon-btn rx-fold" aria-label="설교 목록 닫기" onClick={p.onClose}>
            ✕
          </button>
        )}
      </div>
      <input className="rx-search" type="search" placeholder="제목·원고·본문·태그·연구 검색" aria-label="설교 검색" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="sm-chips" role="group" aria-label="설교 상태">
        {(['all', 'draft', 'written', 'preached', 'fav'] as const).map((f) => (
          <button key={f} type="button" className={`sm-chip ${status === f ? 'on' : ''}`} aria-pressed={status === f} onClick={() => setStatus(f)}>
            {f === 'all' ? '전체' : f === 'fav' ? '★ 즐겨찾기' : STATUS_LABEL[f]} {count(f)}
          </button>
        ))}
      </div>
      <div className="rx-selects">
        <select aria-label="예배 구분" value={service} onChange={(e) => setService(e.target.value)}>
          <option value="">모든 예배</option>
          {SERVICES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {tags.length > 0 && (
        <div className="rx-tags">
          {tags.map((t) => (
            <button key={t} type="button" className={`rx-tag ${tag === t ? 'on' : ''}`} onClick={() => setTag(tag === t ? null : t)}>
              #{t}
            </button>
          ))}
        </div>
      )}
      {p.onExport && p.sermons.length > 0 && (
        <div className="md-io-row">
          <button type="button" className="md-io-btn" aria-pressed={pick.on} onClick={pick.on ? pick.stop : pick.start}>
            여러 개 고르기
          </button>
        </div>
      )}
      {pick.on && p.onExport && <SelectBar sel={pick} visible={list.slice(0, 200).map((s) => s.id)} noun="설교" onExport={(ids) => p.onExport!(ids.map((id) => p.sermons.find((s) => s.id === id)).filter((s): s is Sermon => !!s))} />}
      <ol className="sm-items" aria-label="설교 목록">
        {list.slice(0, 200).map((s) => (
          <li key={s.id} className={`sm-item ${p.active?.id === s.id ? 'on' : ''}`} data-sermon={s.id}>
            {pick.on && <input type="checkbox" className="md-pick-check" checked={pick.ids.has(s.id)} aria-label={`${s.title.trim() || '제목 없는 설교'} 고르기`} onChange={() => pick.toggle(s.id)} />}
            <button type="button" className="sm-item-main" onClick={() => p.onSelect(s.id)}>
              <span className="sm-item-icon" aria-hidden="true">
                {I.book}
              </span>
              <span className="rx-item-text">
                <span className="rx-item-title">{s.title.trim() || '제목 없는 설교'}</span>
                <span className="rx-item-ref">
                  {[p.refLabel(s.mainRefs) || '본문 미정', s.service, s.date].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className={`sm-status ${s.status}`}>{STATUS_LABEL[s.status]}</span>
            </button>
            <button type="button" className={`sm-star ${s.favorite ? 'on' : ''}`} aria-label={s.favorite ? '즐겨찾기 해제' : '즐겨찾기'} aria-pressed={s.favorite} onClick={() => p.onFavorite(s.id)}>
              {s.favorite ? '★' : '☆'}
            </button>
            <button type="button" className="rx-item-menu" aria-label={`‘${s.title || '제목 없는 설교'}’ 관리`} onClick={(e) => setMenu({ s, el: e.currentTarget })}>
              ⋮
            </button>
          </li>
        ))}
      </ol>
      {list.length === 0 && <p className="rx-empty">{q || status !== 'all' || service || tag ? '찾는 설교가 없습니다.' : '‘+ 새 설교 준비’ 로 첫 설교를 시작하세요. 본문을 먼저 고르면 주본문으로 지정됩니다.'}</p>}

      {p.active && (
        <section className="sm-related" aria-label="관련 연구 자산">
          <h3>
            관련 연구 자산 <span className="rx-count">({p.related.length})</span>
          </h3>
          {!p.active.mainRefs.length && <p className="rx-empty">주본문을 지정하면 그 본문의 연구가 여기에 모입니다.</p>}
          <ul>
            {p.related.map(({ note, why }) => (
              <li key={note.id} style={{ ['--rc' as string]: paint(studyColor(note)) }} data-related={note.id}>
                <button type="button" className="sm-rel-main" onClick={() => p.onPeekStudy(note.id)} title="연구 노트 열람">
                  <span className="rx-num dot" aria-hidden="true" />
                  <span className="rx-item-text">
                    <span className="rx-item-title">{note.title.trim() || '제목 없음'}</span>
                    <span className="rx-item-ref">
                      {p.studyLabel(note)} · {why === 'overlap' ? '같은 본문' : why === 'chapter' ? '장 단위 연구' : '관련 본문'}
                    </span>
                  </span>
                </button>
                <button type="button" className="sm-add" aria-label={`‘${note.title}’ 설교 자료에 담기`} title={p.hasStudy(note.id) ? '이미 담았습니다' : '설교 자료에 담기'} disabled={p.hasStudy(note.id)} onClick={() => p.onAddStudy(note)}>
                  {p.hasStudy(note.id) ? '✓' : '+'}
                </button>
              </li>
            ))}
          </ul>
          {!!p.library?.length && (
            <>
              <h3>
                연구 서재 자료 <span className="rx-count">({p.library.length})</span>
              </h3>
              <ul>
                {p.library.map((x) => (
                  <li key={x.id} data-libmat={x.id}>
                    <button type="button" className="sm-rel-main" onClick={() => p.onOpenLibrary?.(x.id)} title="연구 서재에서 열기">
                      <span className="rx-item-text">
                        <span className="rx-item-title">{x.title}</span>
                        <span className="rx-item-ref">{x.label}</span>
                      </span>
                    </button>
                    <button type="button" className="sm-add" aria-label={`‘${x.title}’ 설교 자료에 담기`} disabled={x.added} onClick={() => p.onAddLibrary?.(x.id)}>
                      {x.added ? '✓' : '+'}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {p.past.length > 0 && (
            <>
              <h3>같은 본문의 과거 설교</h3>
              <ul>
                {p.past.map((s) => (
                  <li key={s.id} data-past={s.id}>
                    <button type="button" className="sm-rel-main" onClick={() => p.onSelect(s.id)}>
                      <span className="sm-item-icon">{I.book}</span>
                      <span className="rx-item-text">
                        <span className="rx-item-title">{s.title || '제목 없는 설교'}</span>
                        <span className="rx-item-ref">{[p.refLabel(s.mainRefs), s.date].filter(Boolean).join(' · ')}</span>
                      </span>
                    </button>
                    <button type="button" className="sm-add" aria-label={`‘${s.title}’ 설교 자료에 담기`} disabled={p.hasSermon(s.id)} onClick={() => p.onAddSermon(s)}>
                      {p.hasSermon(s.id) ? '✓' : '+'}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
      {menu && (
        <Popover anchor={menu.el} onClose={() => setMenu(null)} align="end" className="rx-menu">
          <button type="button" onClick={() => (p.onSelect(menu.s.id), setMenu(null))}>
            열기
          </button>
          <button type="button" onClick={() => (p.onDuplicate(menu.s.id), setMenu(null))}>
            복제 (새 설교로)
          </button>
          {p.onExport && (
            <button type="button" onClick={() => (p.onExport!([menu.s]), setMenu(null))}>
              Markdown 내보내기
            </button>
          )}
          <button type="button" className="danger" onClick={() => (p.onDelete(menu.s.id), setMenu(null))}>
            설교 삭제
          </button>
        </Popover>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
// 오른쪽: 설교 작업실 (기본 정보 · 자료함 · 개요 · 원고)
// ════════════════════════════════════════════════════════════════
export type WorkView = 'three' | 'two' | 'refs' | 'focus';
export type RefTab = 'list' | 'studies' | 'study' | 'materials' | 'outline';
/** 작성 화면 구성 — 자료(왼쪽) · 성경(가운데) · 작성(오른쪽) 조합 */
export const VIEWS: { v: WorkView; label: string; cols: ('r' | 'b' | 'w')[] }[] = [
  { v: 'focus', label: '작성만', cols: ['w'] },
  { v: 'two', label: '성경 + 작성', cols: ['b', 'w'] },
  { v: 'refs', label: '자료 + 작성', cols: ['r', 'w'] },
  { v: 'three', label: '자료 + 성경 + 작성', cols: ['r', 'b', 'w'] },
];
function LayoutGlyph({ cols }: { cols: ('r' | 'b' | 'w')[] }) {
  const n = cols.length;
  const w = 20 / n;
  return (
    <svg width="22" height="16" viewBox="0 0 22 16" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="20" height="14" rx="2" stroke="currentColor" strokeWidth="1.3" />
      {cols.map((c, i) => {
        const x = 1 + i * w;
        return (
          <g key={i}>
            {i > 0 && <path d={`M${x} 1v14`} stroke="currentColor" strokeWidth="1.1" />}
            {c === 'w' && <rect x={x + 1.6} y="3.2" width={w - 3.2} height="9.6" rx="1" fill="currentColor" opacity="0.85" />}
            {c === 'b' && <path d={`M${x + 1.8} 5h${w - 3.6}M${x + 1.8} 8h${w - 3.6}M${x + 1.8} 11h${w - 3.6}`} stroke="currentColor" strokeWidth="1.1" />}
            {c === 'r' && <path d={`M${x + 1.8} 5h${w - 3.6}M${x + 1.8} 8h${(w - 3.6) * 0.6}`} stroke="currentColor" strokeWidth="1.1" opacity="0.7" />}
          </g>
        );
      })}
    </svg>
  );
}
/** 개요·원고 공통 화면 구성 단추 (작업실이 겹쳐 열린 좁은 화면에서는 쓰지 않는다) */
export function LayoutSwitch({ view, setView }: { view: WorkView; setView: (v: WorkView) => void }) {
  return (
    <div className="sm-views" role="group" aria-label="작성 화면 구성">
      <span className="sm-view-cap" aria-hidden="true">
        {VIEWS.find((x) => x.v === view)?.label}
      </span>
      {VIEWS.map(({ v, label, cols }) => (
        <button key={v} type="button" className={`sm-view ${view === v ? 'on' : ''}`} data-view={v} aria-pressed={view === v} aria-label={label} title={label} onClick={() => setView(v)}>
          <LayoutGlyph cols={cols} />
        </button>
      ))}
    </div>
  );
}

/** 절 목록을 권·장 묶음으로 (관련 본문 칩마다 한 장) */
const byChapter = (refs: VerseRef[]) => {
  const m = new Map<string, VerseRef[]>();
  for (const r of refs) {
    const k = `${r.book}:${r.chapter}`;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return [...m.values()];
};
/** Esc 로 닫기 (열람 창) */
function useEscape(onClose: () => void) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.popover') && ref.current();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
}
type Patch = Partial<Sermon> | ((s: Sermon) => Partial<Sermon>);
type PickKind = 'main' | 'related' | 'material';
const PICK: Record<PickKind, { title: string; use: string }> = {
  main: { title: '주본문 정하기', use: '주본문으로' },
  related: { title: '관련 본문 더하기', use: '관련 본문에 더하기' },
  material: { title: '성구 자료 담기', use: '자료함에 담기' },
};
export interface WorkspaceProps {
  sermon: Sermon;
  update: (patch: Patch, immediate?: boolean) => void;
  refLabel: (refs: VerseRef[]) => string;
  studyById: (id: string) => StudyNote | undefined;
  studyNum: (id: string) => number | null;
  savedAt: string | null;
  selectionCount: number;
  selectionLabel: string;
  view: WorkView;
  setView: (v: WorkView) => void;
  overlay: boolean;
  onGoMain: () => void;
  /** 관련 본문(장 단위 묶음)으로 이동 */
  onGoRefs: (refs: VerseRef[]) => void;
  onSetMain: () => void;
  onAddRelated: () => void;
  onAddSelection: () => void;
  /** 주소로 절 고르기 (예: ‘요 3:16-18; 롬 5:8’) — 본문에서 절을 고르지 않았을 때 */
  resolveRefs: (q: string) => Promise<VerseHitLite[]>;
  onSetMainRefs: (refs: VerseRef[]) => void;
  onAddRelatedRefs: (refs: VerseRef[]) => void;
  onAddVerseHits: (hits: VerseHitLite[]) => void;
  onPeekStudy: (id: string) => void;
  onPrint: () => void;
  onPulpit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onExport: (kind: 'txt' | 'html' | 'md') => void;
  onClose?: () => void;
  toast: (m: string) => void;
  /** 연구 서재 원본 열기 · 원본이 서재에 남아 있는지 */
  onOpenResource?: (id: string) => void;
  resourceLive?: (id: string) => boolean;
  /** 아이디어 노트: 자료함에 담을 노트 고르기 · 원본 열기 */
  onAddIdea?: (anchor: HTMLElement) => void;
  onOpenIdea?: (id: string) => void;
}
type Tab = 'materials' | 'outline' | 'manuscript';

export function SermonWorkspace(p: WorkspaceProps) {
  const s = p.sermon;
  const [tab, setTab] = useState<Tab>('materials');
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [pick, setPick] = useState<{ kind: PickKind; anchor: HTMLElement } | null>(null);
  const studyCount = s.materials.filter((m) => m.source?.kind === 'study').length;

  /** 원고 끝에 HTML 조각을 덧붙인다 (원고 탭이 닫혀 있을 때만 쓰므로 편집기와 충돌하지 않는다) */
  const appendManuscript = useCallback(
    (html: string, plain: string) => {
      p.update(
        (cur) => ({
          manuscript: { rich: cur.manuscript.rich + html, body: [cur.manuscript.body, plain].filter(Boolean).join('\n') },
        }),
        true,
      );
    },
    [p],
  );
  /** 주본문 · 관련 본문 · 자료함 성구: 고른 절이 있으면 예전처럼 바로, 없으면 주소로 고르는 창 */
  const pickOrUse = (kind: PickKind, el: HTMLElement) => {
    if (p.selectionCount) return void (kind === 'main' ? p.onSetMain() : kind === 'related' ? p.onAddRelated() : p.onAddSelection());
    setPick(pick?.kind === kind ? null : { kind, anchor: el });
  };
  const usePicked = (kind: PickKind, hits: VerseHitLite[]) => {
    const refs = hits.map(({ book, chapter, verse }) => ({ book, chapter, verse }));
    if (kind === 'main') p.onSetMainRefs(refs);
    else if (kind === 'related') p.onAddRelatedRefs(refs);
    else p.onAddVerseHits(hits);
  };
  const pickTitle = (what: string) => (p.selectionCount ? `고른 ${p.selectionLabel} 을(를) ${what}` : `성경 주소로 고르거나, ${p.overlay ? '작업실을 닫고' : '가운데'} 본문에서 절 번호를 눌러 고르세요`);

  return (
    <section className={`sm-work ${p.overlay ? 'overlay' : ''} ${p.view === 'focus' ? 'focus' : ''}`} aria-label="설교 작업실" data-sermon-work={s.id}>
      <div className="sm-top">
        <div className="sm-head">
          <span className="sm-kicker">{I.pulpit} 설교 작업실</span>
          <span className="sm-saved" role="status" aria-live="polite">
            ✓ 저장됨 {hhmm(p.savedAt ?? s.updatedAt)}
          </span>
          <span className="rx-spacer" />
          <button type="button" className="sm-btn" onClick={p.onPrint}>
            인쇄
          </button>
          <button type="button" className="sm-btn primary" onClick={p.onPulpit} disabled={!s.manuscript.body.trim()} title={s.manuscript.body.trim() ? '강단 보기 (읽기 전용)' : '원고를 쓰면 강단 보기를 열 수 있습니다'}>
            강단 보기
          </button>
          <button type="button" className="icon-btn" aria-label="설교 관리" onClick={(e) => setMenu(menu ? null : e.currentTarget)}>
            ⋯
          </button>
          {p.onClose && (
            <button type="button" className="icon-btn" aria-label="설교 작업실 닫기" onClick={p.onClose}>
              ✕
            </button>
          )}
        </div>
        <div className="sm-title-row">
          <input className="sm-title" value={s.title} placeholder="설교 제목" aria-label="설교 제목" onChange={(e) => p.update({ title: e.target.value })} />
          <button type="button" className={`sm-star big ${s.favorite ? 'on' : ''}`} aria-label={s.favorite ? '즐겨찾기 해제' : '즐겨찾기'} aria-pressed={s.favorite} onClick={() => p.update({ favorite: !s.favorite }, true)}>
            {s.favorite ? '★' : '☆'}
          </button>
        </div>
        <div className="sm-meta">
          <span className="sm-field">
            <span className="sm-label">주본문</span>
            {s.mainRefs.length ? (
              <button type="button" className="sm-ref main" onClick={p.onGoMain} title="설교 주본문으로 돌아가기">
                {I.book} {p.refLabel(s.mainRefs)}
              </button>
            ) : (
              <span className="sm-muted">미정</span>
            )}
            <button type="button" className="link-btn sm-mini" data-pick="main" aria-haspopup="dialog" onClick={(e) => pickOrUse('main', e.currentTarget)} title={pickTitle('주본문으로')}>
              {s.mainRefs.length ? '바꾸기' : p.selectionCount ? '선택 절로 지정' : '정하기'}
            </button>
          </span>
          <span className="sm-field">
            <span className="sm-label">관련 본문</span>
            {s.relatedRefs.length ? (
              byChapter(s.relatedRefs).map((g) => (
                <button key={`${g[0].book}:${g[0].chapter}`} type="button" className="sm-ref" onClick={() => p.onGoRefs(g)} title="이 관련 본문으로 이동">
                  {p.refLabel(g)}
                </button>
              ))
            ) : (
              <span className="sm-muted">없음</span>
            )}
            {!!s.relatedRefs.length && (
              <button type="button" className="link-btn sm-mini" onClick={() => p.update({ relatedRefs: [] }, true)} aria-label="관련 본문 비우기">
                비우기
              </button>
            )}
            <button type="button" className="link-btn sm-mini" data-pick="related" aria-haspopup="dialog" onClick={(e) => pickOrUse('related', e.currentTarget)} title={pickTitle('관련 본문에')}>
              {p.selectionCount ? '+ 선택 절' : '+ 추가'}
            </button>
          </span>
          <label className="sm-field">
            <span className="sm-label">설교일</span>
            <input type="date" value={s.date} onChange={(e) => p.update({ date: e.target.value }, true)} aria-label="설교 날짜" />
          </label>
          <label className="sm-field">
            <span className="sm-label">예배</span>
            <select value={s.service} onChange={(e) => p.update({ service: e.target.value }, true)} aria-label="예배 구분">
              {SERVICES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="sm-field">
            <span className="sm-label">대상</span>
            <input value={s.audience} placeholder="예: 장년부" onChange={(e) => p.update({ audience: e.target.value })} aria-label="설교 대상" />
          </label>
          <label className="sm-field">
            <span className="sm-label">상태</span>
            <select value={s.status} onChange={(e) => p.update({ status: e.target.value as SermonStatus }, true)} aria-label="설교 상태">
              {(Object.keys(STATUS_LABEL) as SermonStatus[]).map((k) => (
                <option key={k} value={k}>
                  {STATUS_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <TagField tags={s.tags} onChange={(tags) => p.update({ tags }, true)} label="설교 태그 추가" className="sm-field" />
        </div>
        <div className="sm-tabs" role="tablist" aria-label="설교 작업">
          {(
            [
              ['materials', `자료함 (${s.materials.length})`],
              ['outline', `개요 (${s.outline.length})`],
              ['manuscript', '원고'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`sm-tab ${tab === k ? 'on' : ''}`} data-tab={k} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
          <span className="rx-spacer" />
          {!p.overlay && <LayoutSwitch view={p.view} setView={p.setView} />}
        </div>
      </div>
      {pick && (
        <RefPicker title={PICK[pick.kind].title} use={PICK[pick.kind].use} hint={p.overlay ? '또는 작업실을 닫고 본문에서 절 번호를 눌러 고른 뒤 이 단추를 누르세요.' : '또는 가운데 본문에서 절 번호를 눌러 고른 뒤 이 단추를 누르세요.'} anchor={pick.anchor} resolve={p.resolveRefs} onPick={(hits) => usePicked(pick.kind, hits)} onClose={() => setPick(null)} />
      )}
      {tab === 'materials' && <MaterialsTab {...p} appendManuscript={appendManuscript} onPickVerses={(el) => pickOrUse('material', el)} pickTitle={pickTitle('관련 성구 자료로')} />}
      {tab === 'outline' && <OutlineTab {...p} appendManuscript={appendManuscript} />}
      {tab === 'manuscript' && <ManuscriptTab {...p} studyCount={studyCount} />}
      {menu && (
        <Popover anchor={menu} onClose={() => setMenu(null)} align="end" className="rx-menu">
          <button type="button" onClick={() => (p.onDuplicate(), setMenu(null))}>
            복제 (새 설교로)
          </button>
          <button type="button" onClick={() => (p.onExport('txt'), setMenu(null))}>
            텍스트로 내보내기 (.txt)
          </button>
          <button type="button" onClick={() => (p.onExport('html'), setMenu(null))}>
            서식 있는 HTML로 내보내기 (.html)
          </button>
          <button type="button" onClick={() => (p.onExport('md'), setMenu(null))}>
            Markdown으로 내보내기 (.md)
          </button>
          <button type="button" className="danger" onClick={() => (p.onDelete(), setMenu(null))}>
            설교 삭제
          </button>
        </Popover>
      )}
    </section>
  );
}

// ── 자료함 ───────────────────────────────────────────────────────
function MaterialsTab(p: WorkspaceProps & { appendManuscript: (html: string, plain: string) => void; onPickVerses: (el: HTMLElement) => void; pickTitle: string }) {
  const s = p.sermon;
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(s.materials[0]?.id ?? null);
  const [linkPop, setLinkPop] = useState<HTMLElement | null>(null);
  const list = s.materials.filter((m) => (!type || m.type === type) && (!q.trim() || `${m.title} ${m.excerpt} ${m.note}`.toLowerCase().includes(q.trim().toLowerCase())));
  const cur = s.materials.find((m) => m.id === sel) ?? null;
  const setM = (id: string, patch: Partial<Material>, immediate = false) =>
    p.update((x) => ({ materials: x.materials.map((m) => (m.id === id ? { ...m, ...patch } : m)) }), immediate);
  const move = (id: string, d: number) =>
    p.update((x) => {
      const arr = [...x.materials];
      const i = arr.findIndex((m) => m.id === id);
      const j = i + d;
      if (i < 0 || j < 0 || j >= arr.length) return {};
      [arr[i], arr[j]] = [arr[j], arr[i]];
      return { materials: arr };
    }, true);
  const remove = (id: string) => {
    p.update((x) => ({ materials: x.materials.filter((m) => m.id !== id), outline: x.outline.map((b) => ({ ...b, materialIds: b.materialIds.filter((k) => k !== id) })) }), true);
    if (sel === id) setSel(null);
  };
  const addMemo = () => {
    const m: Material = { id: nid(), type: (type || 'memo') as Material['type'], title: '새 자료', excerpt: '', note: '', createdAt: new Date().toISOString() };
    p.update((x) => ({ materials: [...x.materials, m] }), true);
    setSel(m.id);
  };
  const insert = (m: Material) => {
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    if (m.source?.kind === 'study') {
      const label = p.refLabel(m.source.refs);
      p.appendManuscript(
        // 카드 뒤에 빈 문단을 두어 카드 다음에 바로 이어 쓸 수 있게 한다
        `<aside data-ref-card data-study="${esc(m.source.studyId)}" data-material="${esc(m.id)}" data-title="${esc(m.source.title || m.title)}" data-refs="${esc(label)}" data-text="${esc(m.excerpt.slice(0, 4000))}" data-at="${esc(m.source.at)}"></aside><p dir="auto"></p>`,
        '',
      );
    } else p.appendManuscript(m.excerpt.split('\n').map((l) => `<p dir="auto">${esc(l)}</p>`).join(''), m.excerpt);
    p.toast(m.source?.kind === 'study' ? '원고 끝에 연구 참조 카드를 넣었습니다' : '원고 끝에 넣었습니다');
  };
  const broken = cur?.source?.kind === 'study' && !p.studyById(cur.source.studyId);

  return (
    <div className="sm-body sm-materials">
      <div className="sm-mat-list">
        <div className="sm-toolbar">
          <select aria-label="자료 유형 거르기" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">모든 유형 ({s.materials.length})</option>
            {MATERIAL_TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label} ({s.materials.filter((m) => m.type === t.key).length})
              </option>
            ))}
          </select>
          <input type="search" className="rx-search" placeholder="자료 검색" aria-label="자료 검색" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="button" className="sm-btn" onClick={addMemo}>
            + 자료 추가
          </button>
          <button type="button" className="sm-btn" data-pick="material" aria-haspopup="dialog" onClick={(e) => p.onPickVerses(e.currentTarget)} title={p.pickTitle}>
            {p.selectionCount ? '+ 선택 절' : '+ 성구'}
          </button>
          {p.onAddIdea && (
            <button type="button" className="sm-btn" data-add-idea="1" aria-haspopup="dialog" onClick={(e) => p.onAddIdea!(e.currentTarget)} title="아이디어 노트를 자료로 담기">
              + 아이디어
            </button>
          )}
        </div>
        <ol className="sm-mats" aria-label="설교 자료">
          {list.map((m) => {
            const n = m.source?.kind === 'study' ? p.studyById(m.source.studyId) : undefined;
            const gone = m.source?.kind === 'study' && !n;
            return (
              <li key={m.id} className={`sm-mat ${sel === m.id ? 'on' : ''}`} data-material={m.id} style={n ? { ['--rc' as string]: paint(studyColor(n)) } : undefined}>
                <button type="button" className="sm-mat-main" onClick={() => setSel(m.id)}>
                  <span className={`sm-type t-${m.type}`}>{typeLabel(m.type)}</span>
                  <span className="rx-item-text">
                    <span className="rx-item-title">{m.title || '제목 없음'}</span>
                    <span className="rx-item-ref">
                      {m.source?.kind === 'study' && (gone ? '⚠ 원본 연결 끊김 · ' : `연구 노트 ${numText(p.studyNum(m.source.studyId)) || ''} · `)}
                      {m.source?.kind === 'study' || m.source?.kind === 'verse'
                        ? p.refLabel(m.source.refs)
                        : m.source?.kind === 'sermon'
                          ? `과거 설교 · ${m.source.title}`
                          : m.source?.kind === 'library'
                            ? `${p.resourceLive?.(m.source.resourceId) === false ? '⚠ 원본 연결 끊김 · ' : ''}연구 서재 · ${m.source.title}${m.source.locator ? ` · ${m.source.locator}` : ''}`
                            : m.source?.kind === 'idea'
                              ? `아이디어 노트 · ${m.source.title || '제목 없음'}`
                              : '직접 작성'}
                    </span>
                  </span>
                </button>
                <span className="sm-mat-tools">
                  <button type="button" aria-label="위로" title="위로" onClick={() => move(m.id, -1)}>
                    ▲
                  </button>
                  <button type="button" aria-label="아래로" title="아래로" onClick={() => move(m.id, 1)}>
                    ▼
                  </button>
                </span>
              </li>
            );
          })}
        </ol>
        {!s.materials.length && <p className="rx-empty">왼쪽 ‘관련 연구 자산’ 의 + 로 연구를 담거나, 가운데 본문에서 절을 골라 담거나, ‘+ 자료 추가’ 로 예화·적용·메모를 직접 쓰세요.</p>}
      </div>
      {cur && (
        <div className="sm-mat-detail" aria-label="자료 상세">
          <div className="sm-detail-head">
            <select aria-label="자료 유형" value={cur.type} onChange={(e) => setM(cur.id, { type: e.target.value as Material['type'] }, true)}>
              {MATERIAL_TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
            <span className="rx-spacer" />
            <button type="button" className="link-btn danger" onClick={() => remove(cur.id)}>
              자료 빼기
            </button>
          </div>
          <input className="sm-mat-title" value={cur.title} aria-label="자료 제목" onChange={(e) => setM(cur.id, { title: e.target.value })} />
          {cur.source && (
            <div className={`sm-source ${broken ? 'broken' : ''}`}>
              {cur.source.kind === 'study' ? (
                broken ? (
                  <>⚠ 원본 연구 노트가 삭제되어 연결이 끊겼습니다. 아래 발췌는 그대로 보존됩니다. ({cur.source.title})</>
                ) : (
                  <>
                    원본: 연구 노트 {numText(p.studyNum(cur.source.studyId))} ‘{p.studyById(cur.source.studyId)!.title || '제목 없음'}’ · {p.refLabel(cur.source.refs)}
                    <button type="button" className="link-btn" onClick={() => p.onPeekStudy((cur.source as { studyId: string }).studyId)}>
                      원본 열람
                    </button>
                  </>
                )
              ) : cur.source.kind === 'verse' ? (
                <>성구: {p.refLabel(cur.source.refs)}</>
              ) : cur.source.kind === 'library' ? (
                p.resourceLive?.(cur.source.resourceId) === false ? (
                  <>⚠ 원본 자료가 서재에서 빠져 연결이 끊겼습니다. 발췌와 출처는 그대로 보존됩니다. ({cur.source.title})</>
                ) : (
                  <>
                    원본: 연구 서재 ‘{cur.source.title}’{cur.source.locator ? ` · ${cur.source.locator}` : ''}
                    <button type="button" className="link-btn" onClick={() => p.onOpenResource?.((cur.source as { resourceId: string }).resourceId)}>
                      원본 열람
                    </button>
                  </>
                )
              ) : cur.source.kind === 'idea' ? (
                <>
                  원본: 아이디어 노트 ‘{cur.source.title || '제목 없음'}’
                  {p.onOpenIdea && (
                    <button type="button" className="link-btn" onClick={() => p.onOpenIdea!((cur.source as { ideaId: string }).ideaId)}>
                      원본 열람
                    </button>
                  )}
                </>
              ) : (
                <>과거 설교: {cur.source.title}</>
              )}
              {cur.source.kind !== 'verse' && <span className="sm-muted"> · 담은 때 {cur.source.at.slice(0, 10)}</span>}
            </div>
          )}
          <label className="sm-label">설교용 발췌 {(cur.source?.kind === 'study' || cur.source?.kind === 'idea') && <span className="sm-muted">(원본과 별개 — 고쳐도 {cur.source.kind === 'idea' ? '아이디어 노트' : '연구 노트'}는 그대로)</span>}</label>
          <textarea className="sm-textarea" rows={6} value={cur.excerpt} aria-label="설교용 발췌" onChange={(e) => setM(cur.id, { excerpt: e.target.value })} />
          <label className="sm-label">설교 활용 메모</label>
          <textarea className="sm-textarea memo" rows={3} value={cur.note} aria-label="설교 활용 메모" onChange={(e) => setM(cur.id, { note: e.target.value })} />
          <div className="sm-detail-actions">
            <button type="button" className="sm-btn" onClick={(e) => setLinkPop(e.currentTarget)} disabled={!s.outline.length} title={s.outline.length ? '' : '개요 탭에서 구성 블록을 먼저 만드세요'}>
              → 개요에 연결
            </button>
            <button type="button" className="sm-btn" onClick={() => insert(cur)}>
              → 원고에 넣기
            </button>
          </div>
          {linkPop && (
            <Popover anchor={linkPop} onClose={() => setLinkPop(null)} align="start" className="rx-menu">
              {s.outline.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    p.update((x) => ({ outline: x.outline.map((o) => (o.id === b.id && !o.materialIds.includes(cur.id) ? { ...o, materialIds: [...o.materialIds, cur.id] } : o)) }), true);
                    setLinkPop(null);
                    p.toast(`‘${b.label || b.title}’ 에 연결했습니다`);
                  }}
                >
                  {b.label} {b.title}
                  {b.materialIds.includes(cur.id) ? ' ✓' : ''}
                </button>
              ))}
            </Popover>
          )}
        </div>
      )}
    </div>
  );
}

// ── 개요 ─────────────────────────────────────────────────────────
function OutlineTab(p: WorkspaceProps & { appendManuscript: (html: string, plain: string) => void }) {
  const s = p.sermon;
  const drag = useRef<string | null>(null);
  const [linkPop, setLinkPop] = useState<{ id: string; el: HTMLElement } | null>(null);
  const setB = (id: string, patch: Partial<OutlineBlock>, immediate = false) => p.update((x) => ({ outline: x.outline.map((b) => (b.id === id ? { ...b, ...patch } : b)) }), immediate);
  const reorder = (from: string, to: string) =>
    p.update((x) => {
      const arr = [...x.outline];
      const i = arr.findIndex((b) => b.id === from);
      const j = arr.findIndex((b) => b.id === to);
      if (i < 0 || j < 0 || i === j) return {};
      const [b] = arr.splice(i, 1);
      arr.splice(j, 0, b);
      return { outline: arr };
    }, true);
  const move = (id: string, d: number) => {
    const i = s.outline.findIndex((b) => b.id === id);
    const j = i + d;
    if (j >= 0 && j < s.outline.length) reorder(id, s.outline[j].id);
  };
  const add = (label = '') => p.update((x) => ({ outline: [...x.outline, { id: nid(), label, title: '', body: '', color: BLOCK_COLORS[x.outline.length % BLOCK_COLORS.length], materialIds: [] }] }), true);
  const template = () => p.update((x) => ({ outline: [...x.outline, ...TEMPLATE.map((label, i) => ({ id: nid(), label, title: '', body: '', color: BLOCK_COLORS[(x.outline.length + i) % BLOCK_COLORS.length], materialIds: [] }))] }), true);
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const toManuscript = (b: OutlineBlock) => {
    const head = [b.label, b.title].filter(Boolean).join('. ');
    const html = `${head ? `<h2 dir="auto">${esc(head)}</h2>` : ''}${b.body
      .split('\n')
      .filter(Boolean)
      .map((l) => `<p dir="auto">${esc(l)}</p>`)
      .join('')}`;
    p.appendManuscript(html, [head, b.body].filter(Boolean).join('\n'));
    p.toast('원고 끝에 넣었습니다 (기존 원고는 그대로)');
  };
  return (
    <div className="sm-body sm-outline">
      <label className="sm-message">
        <span className="sm-message-label">핵심 메시지</span>
        <input value={s.message} placeholder="이 설교가 전할 한 문장" aria-label="핵심 메시지" onChange={(e) => p.update({ message: e.target.value })} />
      </label>
      <ol className="sm-blocks" aria-label="설교 개요">
        {s.outline.map((b, i) => (
          <li
            key={b.id}
            className={`sm-block ${b.collapsed ? 'collapsed' : ''}`}
            style={{ ['--rc' as string]: b.color }}
            data-block={b.id}
            onDragOver={(e) => drag.current && e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (drag.current) reorder(drag.current, b.id);
              drag.current = null;
            }}
          >
            <div className="sm-block-head">
              <span
                className="sm-drag"
                draggable
                aria-hidden="true"
                title="끌어서 순서 바꾸기"
                onDragStart={(e) => {
                  drag.current = b.id;
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', b.id);
                }}
                onDragEnd={() => (drag.current = null)}
              >
                ⋮⋮
              </span>
              <input className="sm-block-label" value={b.label} placeholder="구성" aria-label={`${i + 1}번째 구성 이름`} onChange={(e) => setB(b.id, { label: e.target.value })} />
              <input className="sm-block-title" value={b.title} placeholder="제목" aria-label={`${i + 1}번째 구성 제목`} onChange={(e) => setB(b.id, { title: e.target.value })} />
              <span className="sm-block-tools">
                <button type="button" aria-label="위로" title="위로" disabled={i === 0} onClick={() => move(b.id, -1)}>
                  ▲
                </button>
                <button type="button" aria-label="아래로" title="아래로" disabled={i === s.outline.length - 1} onClick={() => move(b.id, 1)}>
                  ▼
                </button>
                <button type="button" aria-label={b.collapsed ? '펼치기' : '접기'} aria-expanded={!b.collapsed} onClick={() => setB(b.id, { collapsed: !b.collapsed }, true)}>
                  {b.collapsed ? '⌄' : '⌃'}
                </button>
              </span>
            </div>
            {!b.collapsed && (
              <div className="sm-block-body">
                <textarea className="sm-textarea" rows={3} value={b.body} placeholder="이 구성에서 전할 내용" aria-label={`${i + 1}번째 구성 내용`} onChange={(e) => setB(b.id, { body: e.target.value })} />
                <div className="sm-links">
                  {b.materialIds.map((id) => {
                    const m = s.materials.find((x) => x.id === id);
                    if (!m) return null;
                    return (
                      <span key={id} className="sm-link-chip">
                        <span className={`sm-type t-${m.type}`}>{typeLabel(m.type)}</span>
                        <button type="button" className="sm-link-title" onClick={() => (m.source?.kind === 'study' ? p.onPeekStudy(m.source.studyId) : m.source?.kind === 'library' ? p.onOpenResource?.(m.source.resourceId) : m.source?.kind === 'idea' ? p.onOpenIdea?.(m.source.ideaId) : undefined)} title={m.source?.kind === 'study' ? '원본 연구 열람' : m.excerpt.slice(0, 80)}>
                          {m.title}
                          {m.source?.kind === 'study' ? ' ↗' : ''}
                        </button>
                        <button type="button" aria-label={`${m.title} 연결 빼기`} onClick={() => setB(b.id, { materialIds: b.materialIds.filter((x) => x !== id) }, true)}>
                          ×
                        </button>
                      </span>
                    );
                  })}
                  <button type="button" className="link-btn sm-mini" disabled={!s.materials.length} onClick={(e) => setLinkPop({ id: b.id, el: e.currentTarget })}>
                    + 자료 연결
                  </button>
                </div>
                <div className="sm-block-foot">
                  <span className="sm-colors" role="radiogroup" aria-label="블록 색">
                    {BLOCK_COLORS.map((c) => (
                      <button key={c} type="button" role="radio" aria-checked={b.color === c} aria-label={`색 ${c}`} className={`rx-color ${b.color === c ? 'on' : ''}`} style={{ ['--rc' as string]: c }} onClick={() => setB(b.id, { color: c }, true)} />
                    ))}
                  </span>
                  <span className="rx-spacer" />
                  <button type="button" className="link-btn" onClick={() => toManuscript(b)}>
                    원고에 넣기
                  </button>
                  <button type="button" className="link-btn danger" onClick={() => p.update((x) => ({ outline: x.outline.filter((o) => o.id !== b.id) }), true)}>
                    삭제
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="sm-outline-actions">
        <button type="button" className="sm-btn" onClick={() => add()}>
          + 구성 블록 추가
        </button>
        {!s.outline.length && (
          <button type="button" className="sm-btn" onClick={template}>
            기본 구성으로 시작 (서론·본론·적용·결론)
          </button>
        )}
      </div>
      {linkPop && (
        <Popover anchor={linkPop.el} onClose={() => setLinkPop(null)} align="start" className="rx-menu">
          {s.materials.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                p.update((x) => ({ outline: x.outline.map((o) => (o.id === linkPop.id && !o.materialIds.includes(m.id) ? { ...o, materialIds: [...o.materialIds, m.id] } : o)) }), true);
                setLinkPop(null);
              }}
            >
              <span className={`sm-type t-${m.type}`}>{typeLabel(m.type)}</span> {m.title}
            </button>
          ))}
        </Popover>
      )}
    </div>
  );
}

// ── 원고 ─────────────────────────────────────────────────────────
function ManuscriptTab(p: WorkspaceProps & { studyCount: number }) {
  const s = p.sermon;
  const [editor, setEditor] = useState<Editor | null>(null);
  const [hideRefs, setHideRefs] = useState(false);
  const [Mod] = useState(loadedEditor);
  const release = useCallback((ed: Editor) => setEditor((cur) => (cur === ed ? null : cur)), []);
  const edRef = useRef<Editor | null>(null);
  edRef.current = editor;
  const stats = manuscriptStats(s.manuscript.body, s.pace);
  const editorProps = {
    rich: s.manuscript.rich,
    body: s.manuscript.body,
    placeholder: '설교 원고를 쓰세요. 자료함·개요에서 ‘원고에 넣기’ 로 자료를 가져올 수 있습니다.',
    onChange: (patch: { body: string; rich: string }) => p.update({ manuscript: patch }),
    onActivate: setEditor,
    onRelease: release,
  };
  return (
    <div className="sm-body sm-manuscript">
      <div className="sm-ms-top">
        <label className="sm-check">
          <input type="checkbox" checked={hideRefs} onChange={(e) => setHideRefs(e.target.checked)} /> 연구 카드 숨기기
        </label>
      </div>
      {Mod ? (
        <Mod.RichToolbar editor={editor} />
      ) : (
        <Suspense fallback={<div className="rt-toolbar rt-toolbar-loading" />}>
          <RichToolbar editor={editor} />
        </Suspense>
      )}
      <div
        className={`sm-ms-scroll ${hideRefs ? 'hide-refs' : ''}`}
        onClick={(e) => {
          const t = e.target as HTMLElement;
          const card = t.closest<HTMLElement>('aside[data-ref-card]');
          if (card?.dataset.study) p.onPeekStudy(card.dataset.study);
        }}
        onMouseDownCapture={(e) => {
          // 원고가 연구 카드로 끝나면 그 뒤에 글 쓸 자리가 없다 → 카드 아래 빈 곳을 누르면 새 문단을 만들어 커서를 둔다
          if ((e.target as HTMLElement).closest('aside[data-ref-card]')) return;
          const pm = e.currentTarget.querySelector('.ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
          const ed = edRef.current ?? pm?.editor ?? null;
          const last = pm?.lastElementChild;
          if (!ed || ed.isDestroyed || !last || ed.state.doc.lastChild?.type.name !== 'refCard' || e.clientY <= last.getBoundingClientRect().bottom) return;
          e.preventDefault();
          e.stopPropagation();
          ed.chain().insertContentAt(ed.state.doc.content.size, { type: 'paragraph' }).setTextSelection(ed.state.doc.content.size + 1).run();
          ed.view.focus(); // 기본 동작을 막았으므로 바로 초점을 옮긴다 (지연 초점은 다른 요소에 머물 수 있음)
        }}
      >
        {Mod ? (
          <Mod.RichEditor key={s.id} {...editorProps} />
        ) : (
          <Suspense fallback={<div className="study-body-fallback">{s.manuscript.body}</div>}>
            <RichEditor key={s.id} {...editorProps} />
          </Suspense>
        )}
      </div>
      <footer className="sm-ms-foot" aria-label="원고 정보">
        <span>
          글자 <b>{stats.chars.toLocaleString()}</b>자
        </span>
        <span>
          예상 약 <b>{stats.minutes}</b>분 (
          <input type="number" min={60} max={1000} step={10} value={s.pace} aria-label="말하는 속도(분당 글자 수)" onChange={(e) => p.update({ pace: Math.min(1000, Math.max(60, Number(e.target.value) || 280)) }, true)} />
          자/분)
        </span>
        <span>마지막 저장 {hhmm(p.savedAt ?? s.updatedAt)}</span>
        <span>연결된 연구 {p.studyCount}개</span>
      </footer>
    </div>
  );
}

// ── 연구 노트 열람 (읽기 전용) ─────────────────────────────────────
export function StudyPeek(p: {
  note: StudyNote | null;
  missingId: string | null;
  num: number | null;
  label: string;
  usedIn: Sermon[];
  canAdd: boolean;
  added: boolean;
  onAdd: () => void;
  onOpenResearch: () => void;
  onClose: () => void;
  /** 왼쪽 패널 안에 전문으로 (플로팅 창 없이) */
  inline?: boolean;
}): ReactNode {
  useEscape(p.onClose);
  const html = p.note ? richForPrint(p.note.rich) : null;
  const body = (
      <div className={`sm-peek ${p.inline ? 'inline' : ''}`} role={p.inline ? 'region' : 'dialog'} aria-modal={p.inline ? undefined : true} aria-label="연구 노트 열람" data-peek-study={p.note?.id ?? p.missingId ?? ''} style={p.note ? { ['--rc' as string]: paint(studyColor(p.note)) } : undefined}>
        <div className="sm-peek-head">
          <span className="rx-kicker">연구 노트 {numText(p.num)}</span>
          <span className="rx-spacer" />
          <button type="button" className="icon-btn" aria-label="닫기" onClick={p.onClose}>
            ✕
          </button>
        </div>
        {p.note ? (
          <>
            <h2>{p.note.title || '제목 없음'}</h2>
            <span className="rx-ref">{p.label}</span>
            <div className="sm-peek-body">{html ? <div className="rt" dangerouslySetInnerHTML={{ __html: bidiHtml(html) }} /> : <p className="annot-plain"><Mixed text={p.note.body || '내용 없음'} /></p>}</div>
            {p.usedIn.length > 0 && (
              <p className="sm-muted sm-used">
                이 연구를 쓴 설교: {p.usedIn.map((s) => s.title || '제목 없는 설교').join(', ')}
              </p>
            )}
            <div className="sm-detail-actions">
              {p.canAdd && (
                <button type="button" className="sm-btn primary" disabled={p.added} onClick={p.onAdd}>
                  {p.added ? '✓ 이미 담았습니다' : '설교 자료에 담기'}
                </button>
              )}
              <button type="button" className="sm-btn" onClick={p.onOpenResearch}>
                연구 모드에서 열기
              </button>
            </div>
          </>
        ) : (
          <p className="sm-source broken">⚠ 원본 연구 노트가 삭제되어 연결이 끊겼습니다 (id {p.missingId}). 설교 원고의 발췌는 그대로 보존됩니다.</p>
        )}
      </div>
  );
  return p.inline ? body : <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && p.onClose()}>{body}</div>;
}

// ════════════════════════════════════════════════════════════════
// 왼쪽 자료 패널: 설교 목록 · 자료함 · 개요 — 작성하면서 옆에 펴 두고 보는 읽기 전용 참조
// (자료함 발췌는 설교 안의 사본이다. 원본 연구·서재 자료는 ‘원본 열람’ 으로만 연다)
// ════════════════════════════════════════════════════════════════
export function SermonRefPanel(p: {
  sermon: Sermon | null;
  tab: RefTab;
  setTab: (t: RefTab) => void;
  list: ReactNode;
  refLabel: (refs: VerseRef[]) => string;
  onPeekStudy: (id: string) => void;
  onOpenResource?: (id: string) => void;
  onOpenIdea?: (id: string) => void;
  onFold: () => void;
  /** 연구 목록: 이 장의 연구 · 설교 본문과 관련된 연구 */
  studies?: { id: string; title: string; label: string; num: string; why: string }[];
  /** 연구 전문 (선택한 연구 노트 — 기존 열람 화면을 패널 안에) */
  study?: ReactNode;
}) {
  const s = p.sermon;
  const tab = s ? p.tab : 'list';
  return (
    <div className="sm-refpanel" data-ref-tab={tab}>
      {s && (
        <div className="sm-ref-tabs" role="tablist" aria-label="왼쪽 자료 패널">
          <button type="button" className={`icon-btn sm-ref-listbtn ${tab === 'list' ? 'on' : ''}`} data-ref-tab="list" aria-pressed={tab === 'list'} aria-label="설교 목록" title="설교 목록 (필요할 때만 펼치기)" onClick={() => p.setTab(tab === 'list' ? 'studies' : 'list')}>
            ☰
          </button>
          {(
            [
              ['studies', `연구 목록 ${p.studies?.length ?? 0}`],
              ['study', '연구 전문'],
              ['outline', `개요 ${s.outline.length}`],
              ['materials', `자료함 ${s.materials.length}`],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`sm-ref-tab ${tab === k ? 'on' : ''}`} data-ref-tab={k} onClick={() => p.setTab(k)}>
              {l}
            </button>
          ))}
          <span className="rx-spacer" />
          {tab !== 'list' && (
            <button type="button" className="icon-btn rx-fold" aria-label="자료 패널 접기" title="자료 패널 접기" onClick={p.onFold}>
              ‹
            </button>
          )}
        </div>
      )}
      {tab === 'list' ? (
        p.list
      ) : tab === 'studies' && s ? (
        p.studies?.length ? (
          <ol className="sm-ref-scroll sm-ref-studies" aria-label="연구 목록">
            {p.studies.map((n) => (
              <li key={n.id}>
                <button type="button" className="sm-ref-study" data-ref-study={n.id} onClick={() => p.onPeekStudy(n.id)}>
                  <b>{n.num && <span className="sm-ref-num">{n.num}</span>}{n.title || '제목 없음'}</b>
                  <span>{n.label}{n.why && ` · ${n.why}`}</span>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="sm-ref-empty">이 장이나 설교 본문에 연결된 연구가 없습니다.</p>
        )
      ) : tab === 'study' && s ? (
        <div className="sm-ref-scroll sm-ref-study-full">{p.study ?? <p className="sm-ref-empty">연구 목록이나 성경 본문의 연구 표시에서 연구를 고르면 전문이 여기 펼쳐집니다.</p>}</div>
      ) : tab === 'materials' && s ? (
        <RefMaterials refLabel={p.refLabel} onPeekStudy={p.onPeekStudy} onOpenResource={p.onOpenResource} onOpenIdea={p.onOpenIdea} sermon={s} />
      ) : s ? (
        <RefOutline sermon={s} />
      ) : null}
    </div>
  );
}

function RefMaterials(p: { sermon: Sermon; refLabel: (refs: VerseRef[]) => string; onPeekStudy: (id: string) => void; onOpenResource?: (id: string) => void; onOpenIdea?: (id: string) => void }) {
  const ms = p.sermon.materials;
  if (!ms.length) return <p className="sm-ref-empty">자료함이 비어 있습니다. 작업실의 ‘자료함’ 탭에서 연구·성구·메모를 담으면 여기서 함께 보며 쓸 수 있습니다.</p>;
  return (
    <ol className="sm-ref-scroll sm-ref-mats" aria-label="설교 자료함 (읽기 전용)">
      {ms.map((m) => {
        const src = m.source;
        const open =
          src?.kind === 'study'
            ? () => p.onPeekStudy(src.studyId)
            : src?.kind === 'library' && p.onOpenResource
              ? () => p.onOpenResource!(src.resourceId)
              : src?.kind === 'idea' && p.onOpenIdea
                ? () => p.onOpenIdea!(src.ideaId)
                : null;
        const refs = src && 'refs' in src && src.refs.length ? p.refLabel(src.refs) : '';
        return (
          <li key={m.id} className="sm-ref-mat" data-ref-material={m.id}>
            <div className="sm-ref-mat-head">
              <span className={`sm-type t-${m.type}`}>{typeLabel(m.type)}</span>
              <b>{m.title || '제목 없음'}</b>
            </div>
            {refs && <span className="sm-ref-mat-refs">{refs}</span>}
            {m.excerpt && <p className="sm-ref-mat-text">{m.excerpt}</p>}
            {m.note && <p className="sm-ref-mat-note">메모 · {m.note}</p>}
            <div className="sm-ref-mat-foot">
              <span>{src?.kind === 'study' || src?.kind === 'library' || src?.kind === 'idea' ? '설교용 발췌 · 원본과 따로 저장' : '설교 자료'}</span>
              {open && (
                <button type="button" className="link-btn" onClick={open}>
                  원본 열람 ↗
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function RefOutline({ sermon: s }: { sermon: Sermon }) {
  if (!s.message.trim() && !s.outline.length) return <p className="sm-ref-empty">아직 개요가 없습니다. 작업실의 ‘개요’ 탭에서 핵심 메시지와 구성을 쓰면 원고를 쓰며 여기서 볼 수 있습니다.</p>;
  return (
    <div className="sm-ref-scroll sm-ref-outline" aria-label="설교 개요 (읽기 전용)">
      {s.message.trim() && (
        <p className="sm-ref-msg">
          <span>핵심 메시지</span>
          {s.message}
        </p>
      )}
      <ol>
        {s.outline.map((b) => (
          <li key={b.id} style={{ ['--rc' as string]: b.color }} data-ref-block={b.id}>
            <h4>{[b.label, b.title].filter(Boolean).join('. ') || '구성'}</h4>
            {b.body && <p>{b.body}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}
