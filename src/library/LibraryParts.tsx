import { useEffect, useMemo, useRef, useState } from 'react';
import { citation, displayGroupOf, displayTypeLabel, DISPLAY_GROUPS, formatRanges, ORIGIN_LABEL, rangeHitsChapter, statusBadge, type BookName, type DisplayGroup, type Excerpt, type Resource, type ResourceType, type Section } from './model';
import { Mixed } from '../components/Mixed';
import { textDir } from '../lib/bidi';
import { getSection } from './store';
import type { LibraryStore } from './useLibrary';
import '../sermon/sermon.css'; // 공통 단추·탭·칩 (설교 화면과 같은 꼴)
import './library.css';

export type ExcerptTarget = 'study-new' | 'study-append' | 'sermon' | 'copy';
export interface ExcerptCtx {
  hasSermon: boolean;
  hasActiveStudy: boolean;
  onExcerpt: (target: ExcerptTarget, ex: Excerpt) => void;
}

/** 자료 유형·검토 상태 꼬리표 */
export function ResourceBadges({ r, types }: { r: Resource; types: ResourceType[] }) {
  const st = statusBadge(r);
  return (
    <span className="lib-badges">
      <span className={`lib-type g-${displayGroupOf(types, r.type)}`}>{displayTypeLabel(types, r.type)}</span>
      {r.origin && <span className="lib-origin">{ORIGIN_LABEL[r.origin]}</span>}
      {st && <span className="lib-status">{st}</span>}
      {r.ocr === 'needed' && <span className="lib-status">OCR 필요</span>}
    </span>
  );
}

/** 발췌 단추 묶음 — 선택한 글이 없으면 지금 보이는 단락 전체 */
export function ExcerptBar(p: ExcerptCtx & { make: () => Excerpt | null; selected: boolean }) {
  const go = (t: ExcerptTarget) => {
    const ex = p.make();
    if (ex) p.onExcerpt(t, ex);
  };
  return (
    <div className="lib-exbar" role="group" aria-label="발췌">
      <span className="sm-muted">{p.selected ? '선택한 글' : '이 단락 전체'} →</span>
      <button type="button" className="sm-btn" onClick={() => go('study-new')}>
        새 연구 노트
      </button>
      <button type="button" className="sm-btn" disabled={!p.hasActiveStudy} onClick={() => go('study-append')} title={p.hasActiveStudy ? '' : '연구 모드에서 연구 노트를 열면 거기에 더할 수 있습니다'}>
        열린 연구 노트에 추가
      </button>
      <button type="button" className="sm-btn" disabled={!p.hasSermon} onClick={() => go('sermon')} title={p.hasSermon ? '' : '설교 준비 모드에서 설교를 열면 담을 수 있습니다'}>
        설교 자료에 담기
      </button>
      <button type="button" className="sm-btn" onClick={() => go('copy')}>
        출처 복사
      </button>
    </div>
  );
}

/**
 * 자료 읽기 — 한 번에 한 단락(쪽)만 읽어 온다. 원문은 읽기 전용.
 * initial: 처음 보일 단락 (예: 지금 장에 연결된 단락)
 */
export function ResourceReader(p: ExcerptCtx & { resource: Resource; books: BookName[]; types: ResourceType[]; initial?: number; compact?: boolean }) {
  const r = p.resource;
  const [i, setI] = useState(p.initial ?? 0);
  const [sec, setSec] = useState<Section | null | undefined>(undefined);
  const [sel, setSel] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setI(p.initial ?? 0), [r.id, p.initial]);
  useEffect(() => {
    let alive = true;
    setSec(undefined);
    setSel('');
    if (!r.sections.length) return setSec(null);
    void getSection(r.id, i).then((s) => alive && setSec(s ?? null));
    return () => {
      alive = false;
    };
  }, [r.id, i, r.sections.length, r.updatedAt]);
  const m = r.sections[i];
  const make = (): Excerpt | null => {
    const text = sel || sec?.text || '';
    if (!text.trim()) return null;
    return { resource: r, text: text.trim(), page: m?.page, printed: sec?.printed ?? m?.printed, locator: m?.title, refs: m?.refs?.length ? m.refs : r.refs };
  };
  const label = (k: number) => {
    const s = r.sections[k];
    return [s.page ? `${s.page}쪽` : '', s.printed ? `(책 ${s.printed}쪽)` : '', s.title ?? (s.page ? '' : `단락 ${k + 1}`)].filter(Boolean).join(' ');
  };
  return (
    <div className={`lib-reader ${p.compact ? 'compact' : ''}`} data-reader={r.id}>
      {r.sections.length > 1 && (
        <div className="lib-nav">
          <button type="button" className="sm-btn" aria-label="이전 단락" disabled={i <= 0} onClick={() => setI(i - 1)}>
            ‹
          </button>
          <select aria-label="단락 고르기" value={i} onChange={(e) => setI(Number(e.target.value))}>
            {r.sections.slice(0, 3000).map((_, k) => (
              <option key={k} value={k}>
                {label(k)}
              </option>
            ))}
          </select>
          <button type="button" className="sm-btn" aria-label="다음 단락" disabled={i >= r.sections.length - 1} onClick={() => setI(i + 1)}>
            ›
          </button>
          <span className="sm-muted">
            {i + 1}/{r.sections.length}
          </span>
        </div>
      )}
      <div className="lib-text" ref={box} onMouseUp={() => setSel(box.current?.contains(window.getSelection()?.anchorNode ?? null) ? window.getSelection()?.toString().trim() ?? '' : '')} onTouchEnd={() => setTimeout(() => setSel(window.getSelection()?.toString().trim() ?? ''), 50)}>
        {sec === undefined ? (
          <p className="sm-muted">불러오는 중…</p>
        ) : sec === null ? (
          <p className="sm-muted">{r.ocr === 'needed' ? '이 PDF 는 글자가 없는 스캔본입니다. 원본을 열어 보거나, OCR 색인 패키지를 붙이세요.' : r.source.kind === 'reference' || r.source.kind === 'url' ? '원본 참조만 등록된 자료입니다 (본문을 가져오지 않음).' : '본문이 없습니다.'}</p>
        ) : (
          <>
            {sec.title && <h4>{sec.title}</h4>}
            {sec.kind === 'ocr' && <p className="lib-ocr-note">OCR 텍스트 — 원문과 다를 수 있습니다. 원본 {sec.page}쪽과 대조하세요.</p>}
            {sec.refs?.length ? <p className="lib-refline">{formatRanges(sec.refs, p.books)}</p> : null}
            {sec.text.split(/\n{2,}/).map((t, k) => (
              <p key={k} dir={textDir(t)}>
                <Mixed text={t} />
              </p>
            ))}
          </>
        )}
      </div>
      <p className="lib-cite" title="출처">
        출처: {citation(r, { page: m?.page, printed: sec?.printed ?? m?.printed, locator: m?.title })}
      </p>
      {sec && <ExcerptBar {...p} make={make} selected={!!sel} />}
    </div>
  );
}

/** 연구 모드 오른쪽 [연구 자료] 탭 — 지금 장의 연결 자료와 언급 후보 */
export function ResearchLibraryTab(p: ExcerptCtx & { lib: LibraryStore; books: BookName[]; book: string; chapter: number; chapterLabel: string; onOpenLibrary: (id?: string) => void }) {
  const [group, setGroup] = useState<DisplayGroup | 'all'>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const { linked, mentioned } = useMemo(() => p.lib.forChapter(p.book, p.chapter), [p.lib, p.book, p.chapter]);
  const inGroup = (r: Resource) => group === 'all' || displayGroupOf(p.lib.types, r.type) === group;
  const present = new Set([...linked, ...mentioned].map((r) => displayGroupOf(p.lib.types, r.type)));
  const open = openId ? p.lib.byId.get(openId) : null;
  const first = (r: Resource) => Math.max(0, r.sections.findIndex((s) => s.refs?.some((x) => rangeHitsChapter(x, p.book, p.chapter))));
  const item = (r: Resource, cand: boolean) => (
    <li key={r.id} className={`lib-item ${openId === r.id ? 'on' : ''}`} data-libitem={r.id}>
      <button type="button" className="lib-item-main" onClick={() => setOpenId(openId === r.id ? null : r.id)}>
        <span className="rx-item-title">{r.title}</span>
        <span className="rx-item-ref">
          <ResourceBadges r={r} types={p.lib.types} /> {r.author ?? '저자 미확인'} · {cand ? '본문 언급 (연결 아님)' : formatRanges(r.refs.filter((x) => rangeHitsChapter(x, p.book, p.chapter)), p.books) || '단락 연결'}
        </span>
      </button>
    </li>
  );
  return (
    <div className="lib-tab">
      <div className="lib-tab-head">
        <span className="rx-kicker">{p.chapterLabel} · 연구 자료</span>
        <span className="rx-spacer" />
        <button type="button" className="link-btn" onClick={() => p.onOpenLibrary()}>
          연구 서재 ›
        </button>
      </div>
      <div className="sm-chips" role="group" aria-label="자료 유형">
        {[{ key: 'all' as const, label: '전체' }, ...DISPLAY_GROUPS.filter((g) => present.has(g.key))].map((g) => (
          <button key={g.key} type="button" className={`sm-chip ${group === g.key ? 'on' : ''}`} aria-pressed={group === g.key} onClick={() => setGroup(g.key)}>
            {g.label}
          </button>
        ))}
      </div>
      <div className="lib-tab-scroll">
        <h5>본문에 연결된 자료 ({linked.filter(inGroup).length})</h5>
        <ul className="lib-items">{linked.filter(inGroup).map((r) => item(r, false))}</ul>
        {!linked.length && <p className="rx-empty">이 장에 연결된 서재 자료가 없습니다. 연구 서재에서 자료를 등록하고 성경 범위를 지정하세요.</p>}
        {mentioned.filter(inGroup).length > 0 && (
          <>
            <h5>
              본문을 언급한 자료 ({mentioned.filter(inGroup).length}) <span className="sm-muted">— 관련 후보일 뿐 연결이 아닙니다</span>
            </h5>
            <ul className="lib-items cand">{mentioned.filter(inGroup).map((r) => item(r, true))}</ul>
          </>
        )}
        {open && (
          <div className="lib-tab-reader">
            <div className="lib-tab-reader-head">
              <b>{open.title}</b>
              <span className="rx-spacer" />
              <button type="button" className="link-btn" onClick={() => p.onOpenLibrary(open.id)}>
                원본·서지 보기 ›
              </button>
            </div>
            <ResourceReader {...p} resource={open} types={p.lib.types} initial={first(open)} compact />
          </div>
        )}
      </div>
    </div>
  );
}

/** 주석 모드의 서재 자료 카드 — 제목·출처만 보이고, 펼치면 그 장에 해당하는 단락을 읽어 온다 */
export function LibraryAnnotCard(p: { r: Resource; types: ResourceType[]; books: BookName[]; book: string; chapter: number; open: boolean; onToggle: () => void; onOpen: () => void }) {
  const [sec, setSec] = useState<Section | null>(null);
  const idx = Math.max(0, p.r.sections.findIndex((s) => s.refs?.some((x) => rangeHitsChapter(x, p.book, p.chapter))));
  useEffect(() => {
    if (!p.open || !p.r.sections.length) return;
    void getSection(p.r.id, idx).then((s) => setSec(s ?? null));
  }, [p.open, p.r.id, idx, p.r.sections.length]);
  return (
    <section className={`annot lib-annot g-${displayGroupOf(p.types, p.r.type)} ${p.open ? 'open' : ''}`} data-libannot={p.r.id}>
      <button type="button" className="annot-head" aria-expanded={p.open} onClick={p.onToggle}>
        <span className="annot-kicker">{displayTypeLabel(p.types, p.r.type)} —</span>
        <span className="annot-title">{p.r.title}</span>
        <span className="annot-ref">({formatRanges(p.r.refs.filter((x) => rangeHitsChapter(x, p.book, p.chapter)), p.books) || '단락 연결'})</span>
        <span className="annot-chev" aria-hidden="true">
          {p.open ? '⌃' : '⌄'}
        </span>
      </button>
      {p.open && (
        <div className="annot-body">
          {statusBadge(p.r) && <p className="lib-status">{statusBadge(p.r)}</p>}
          {sec ? (
            <>
              {sec.title && <h4 className="lib-annot-h">{sec.title}</h4>}
              {sec.text
                .split(/\n{2,}/)
                .slice(0, 3)
                .map((x, k) => (
                  <p key={k} className="annot-plain" dir={textDir(x)}>
                    <Mixed text={x} />
                  </p>
                ))}
            </>
          ) : (
            <p className="annot-plain sm-muted">{p.r.sections.length ? '불러오는 중…' : '본문 없이 등록된 자료입니다.'}</p>
          )}
          <p className="lib-cite">출처: {citation(p.r)}</p>
          <button type="button" className="link-btn annot-edit" onClick={p.onOpen}>
            연구 서재에서 열기 ›
          </button>
        </div>
      )}
    </section>
  );
}
