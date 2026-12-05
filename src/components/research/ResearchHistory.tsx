import { useEffect, useId, useMemo, useState } from 'react';
import { citation, dedupeRanges, formatRange, needsVerify, rangeHitsChapter, rangeVersesIn, type Resource, type ScriptureRange } from '../../library/model';
import { getSection } from '../../library/store';
import { formatRefs, isEmptyStudy, normalizeRefs, verseRuns, versesIn } from '../../lib/refs';
import { RESEARCH_TAG_SUGGESTIONS } from '../../lib/researchTags';
import type { ChapterRef, StudyNote, TranslationIndex, VerseRef } from '../../types';

type Span = readonly [first: number, last: number];

interface Props {
  chapter: ChapterRef;
  label: string;
  index: TranslationIndex | null;
  verses: number[];
  notes: StudyNote[];
  resources: Resource[];
  notesForChapter: (chapter: ChapterRef) => StudyNote[];
  onVerse: (ref: VerseRef) => void;
  onNote: (note: StudyNote, fromConnection?: boolean) => void;
  onResource: (id: string) => void;
}

function within(verse: number, span: Span) {
  return verse >= span[0] && verse <= span[1];
}

function isApproved(resource: Resource) {
  const { professionalStatus, qualityStatus, projectionStatus } = resource.authority ?? {};
  return !!resource.source.external?.id && !needsVerify(resource) &&
    /^(?:APPROVED(?:_ACTIVE)?|VERIFIED)$/i.test(professionalStatus?.trim() ?? '') &&
    !/HOLD|CANDIDATE|REVIEW|VERIFY|DRAFT|FAIL|REJECT|PENDING|NOT_APPROVED|REVOK|SUPERSED/i.test(`${qualityStatus ?? ''} ${projectionStatus ?? ''}`);
}

function ApprovedOutline({ resource, p, onRange }: { resource: Resource; p: Props; onRange: (span: Span) => void }) {
  const [open, setOpen] = useState(false);
  const [overview, setOverview] = useState<string[] | null>(null);
  const scoped = (ranges?: ScriptureRange[]) => (ranges ?? []).filter((r) => r.c1 != null && rangeHitsChapter(r, p.chapter.book, p.chapter.chapter));
  const chapterSections = resource.sections.map((section, i) => ({ section, i, refs: scoped(section.refs) })).filter((s) => s.refs.length);
  const overviewIndices = chapterSections.filter(({ section }) => section.kind === 'overview').map(({ i }) => i).join(',');
  const keySections = chapterSections.filter(({ section }) => /^(?:핵심\s*(?:구절|성구)|key\s+verses?)$/i.test(section.title?.trim() ?? ''));
  const keyRefs = dedupeRanges(keySections.flatMap(({ refs }) => refs));
  const units = chapterSections.filter(({ section }) => section.kind === 'section' && section.title?.trim() && !keySections.some((k) => k.section === section));

  useEffect(() => {
    if (!open || !overviewIndices) return;
    let active = true;
    void Promise.all(overviewIndices.split(',').map((i) => getSection(resource.id, Number(i))))
      .then((sections) => active && setOverview(sections.flatMap((s) => s?.text.trim() ? [s.text] : [])))
      .catch(() => active && setOverview([]));
    return () => { active = false; };
  }, [open, overviewIndices, resource.id]);

  if (!overviewIndices && !keyRefs.length && !units.length) return null;
  const books = p.index?.books ?? [];
  const spanFor = (range: ScriptureRange): Span | null => {
    if (range.v1 == null && range.v2 == null) return null;
    const span = rangeVersesIn(range, p.chapter.chapter);
    const available = p.verses.filter((verse) => within(verse, span));
    return available.length ? [available[0], available[available.length - 1]] : null;
  };
  const jump = (verse: number) => p.onVerse({ book: p.chapter.book, chapter: p.chapter.chapter, verse });

  return (
    <details className="rh-outline" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{resource.title}</summary>
      {open && <div className="rh-section-body">
        <p className="rh-meta">{citation(resource)} · {resource.authority?.professionalStatus}</p>
        <button type="button" className="link-btn" onClick={() => p.onResource(resource.id)}>연구 서재에서 원본 열기</button>
        {!!overviewIndices && (overview === null ? <p role="status">개요 불러오는 중…</p> : overview.length ? overview.map((paragraph, i) => <p className="rh-quotation" key={i}>{paragraph}</p>) : <p>서재에 보관된 개요 본문이 없습니다.</p>)}
        {!!resource.topics.length && <p><strong>자료 주제</strong> {resource.topics.join(' · ')}</p>}
        {!!keyRefs.length && <ul aria-label="핵심 구절">{keyRefs.map((range, i) => {
          const span = spanFor(range);
          return <li key={i}><strong>핵심 구절</strong> {span ? <button type="button" className="link-btn" onClick={() => jump(span[0])}>{formatRange(range, books)}</button> : formatRange(range, books)}</li>;
        })}</ul>}
        {!!units.length && <ul aria-label="문학 단위">{units.flatMap(({ section, refs, i }) => refs.map((range, j) => {
          const span = spanFor(range);
          if (!span) return null;
          const count = p.notes.filter((n) => versesIn(n, p.chapter).some((v) => within(v, span))).length;
          return <li className="rh-unit" key={`${i}:${j}`}>
            <button type="button" className="link-btn" onClick={() => jump(span[0])}>{section.title} · {formatRange(range, books)}</button>
            <button type="button" className="link-btn" onClick={() => onRange(span)}>노트 {count}개 보기</button>
          </li>;
        }))}</ul>}
      </div>}
    </details>
  );
}

export default function ResearchHistory(p: Props) {
  const { chapter, index, notes, resources } = p;
  const [span, setSpan] = useState<Span | null>(null);
  const [tag, setTag] = useState('');
  const timeline = useId();
  const ids = new Map<string, number>();
  for (const note of notes) for (const name of new Set(note.tags ?? [])) ids.set(name, (ids.get(name) ?? 0) + 1);
  // 연구 유형(권장 태그)은 정해진 순서로 앞에, 사용자 태그는 가나다순으로 뒤에 — 어떤 태그도 숨기거나 바꾸지 않는다
  const typeOrder = new Map<string, number>(RESEARCH_TAG_SUGGESTIONS.map((t, i) => [t, i]));
  const typeTags = [...ids].filter(([name]) => typeOrder.has(name)).sort(([a], [b]) => typeOrder.get(a)! - typeOrder.get(b)!);
  const userTags = [...ids].filter(([name]) => !typeOrder.has(name)).sort(([a], [b]) => a.localeCompare(b, 'ko'));
  const tags = [...typeTags, ...userTags];
  const tagGroups: [string, [string, number][]][] = [['연구 유형', typeTags], ['사용자 태그', userTags]];
  const activeTag = ids.has(tag) ? tag : '';
  const scoped = notes.filter((n) => (!activeTag || n.tags?.includes(activeTag)) && (!span || versesIn(n, chapter).some((v) => within(v, span))));
  const years = new Map<string, StudyNote[]>();
  for (const n of [...scoped].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))) {
    const year = /^\d{4}-/.test(n.createdAt) ? n.createdAt.slice(0, 4) : '작성 연도 미상';
    const group = years.get(year);
    if (group) group.push(n);
    else years.set(year, [n]);
  }
  const approved = useMemo(() => resources.filter((resource) => isApproved(resource) && resource.sections.some((s) =>
    (s.kind === 'overview' || s.kind === 'section') && s.refs?.some((r) => r.c1 != null && rangeHitsChapter(r, chapter.book, chapter.chapter)))), [resources, chapter]);

  const otherChapters = new Map<string, { refs: VerseRef[]; origins: Set<StudyNote> }>();
  for (const note of scoped) {
    for (const r of note.refs ?? []) {
      if (!index?.books.some((book) => book.id === r.book && book.chapters.includes(r.chapter))) continue;
      if (r.book === chapter.book && r.chapter === chapter.chapter && (!span || within(r.verse, span))) continue;
      const key = `${r.book}:${r.chapter}`;
      const group = otherChapters.get(key) ?? { refs: [], origins: new Set<StudyNote>() };
      group.refs.push(r);
      group.origins.add(note);
      otherChapters.set(key, group);
    }
  }
  const renderNote = (n: StudyNote, fromConnection = false) => (
    <li key={n.id}>
      <button type="button" className="link-btn" onClick={() => p.onNote(n, fromConnection)}>{n.title.trim() || '제목 없는 연구 노트'}</button>
      <small className="rh-meta">{formatRefs(n.refs, index, n)} · {n.createdAt.slice(0, 10)}</small>
    </li>
  );

  return <div className="rh-body">
    <details className="rh-group">
      <summary>장 개요 및 문학 단위</summary>
      {approved.length ? approved.map((resource) => <ApprovedOutline key={`${resource.id}:${resource.updatedAt}`} resource={resource} p={p} onRange={(range) => {
        setSpan(range);
        setTag('');
        document.getElementById(timeline)?.focus();
      }} />) : <p className="rh-meta">이 장에 연결된 승인 자료의 개요가 없습니다.</p>}
    </details>
    <section className="rh-group" aria-label="장별 연구 현황">
      <h2>{p.label} 연구 노트 {notes.length}개</h2>
      {!!tags.length && <details>
        <summary>태그별 연구 분포</summary>
        <div className="rh-tags" role="group" aria-label="태그로 연구 기록 필터링">
          <button type="button" aria-pressed={!activeTag} onClick={() => setTag('')}>모든 태그</button>
          {tagGroups.map(([group, list]) => !!list.length && <span className="rh-tag-group" key={group}>
            <small className="rh-meta">{group}</small>
            {list.map(([name, count]) => <button type="button" aria-pressed={activeTag === name} key={name} onClick={() => setTag(activeTag === name ? '' : name)}>#{name} {count}</button>)}
          </span>)}
        </div>
      </details>}
    </section>
    <section className="rh-group" aria-labelledby={timeline}>
      <h2 id={timeline} tabIndex={-1}>연도별 연구 기록</h2>
      <label className="rh-label">연결 본문 <select value={span ? `${span[0]}:${span[1]}` : ''} onChange={(e) => {
        const [first, last] = e.target.value.split(':').map(Number);
        setSpan(first ? [first, last || first] : null);
      }}>
        <option value="">장 전체</option>
        {span && span[0] !== span[1] && <option value={`${span[0]}:${span[1]}`}>{span[0]}–{span[1]}절 (문학 단위)</option>}
        {p.verses.map((verse) => <option key={verse} value={`${verse}:${verse}`}>{verse}절</option>)}
      </select></label>
      <p className="rh-meta" aria-live="polite">{scoped.length}개 기록{activeTag && ` · #${activeTag}`}</p>
      {scoped.length ? [...years].map(([year, entries], i) => <details className="rh-year" key={year} open={i === 0}>
        <summary>{year}{year.length === 4 ? '년' : ''} · {entries.length}개</summary>
        <ul>{entries.map((note) => renderNote(note))}</ul>
      </details>) : <p>이 범위에 해당하는 연구 노트가 없습니다.</p>}
    </section>
    <details className="rh-group">
      <summary>정경 연결 {otherChapters.size > 0 && `· ${otherChapters.size}곳`}</summary>
      {otherChapters.size ? <ul className="rh-connections">{[...otherChapters].map(([key, group]) => {
        const refs = normalizeRefs(group.refs, index);
        const first = refs[0];
        const targets = new Set(refs.map((r) => r.verse));
        const originIds = new Set([...group.origins].map((note) => note.id));
        const linked = p.notesForChapter({ ...chapter, book: first.book, chapter: first.chapter }).filter((n) =>
          !originIds.has(n.id) && !isEmptyStudy(n) && versesIn(n, first).some((v) => targets.has(v)));
        const runs = verseRuns([...targets]);
        return <li key={key}>
          {runs.map(([start, end]) => <button className="link-btn rh-passage" type="button" key={start} onClick={() => p.onVerse({ ...first, verse: start })}>
            {formatRefs(refs.filter((r) => r.verse >= start && r.verse <= end), index)}
          </button>)}
          <details><summary>연결 연구 노트 {group.origins.size + linked.length}개</summary>
            <ul>{[...group.origins, ...linked].map((note) => renderNote(note, true))}</ul>
          </details>
        </li>;
      })}</ul> : <p className="rh-meta">이 범위를 다른 본문과 함께 연결한 연구 노트가 없습니다.</p>}
    </details>
  </div>;
}
