import { useEffect, useId, useMemo, useState } from 'react';
import { needsVerify, rangeHitsChapter, type Resource, type ScriptureRange, type Section } from '../../library/model';
import { importFile } from '../../library/importers';
import type { LibraryStore } from '../../library/useLibrary';
import { formatRefs, isEmptyStudy, normalizeRefs, verseRuns, versesIn } from '../../lib/refs';
import { RESEARCH_TAG_SUGGESTIONS } from '../../lib/researchTags';
import { deleteLink, getAllLinks, linksForChapter, putLink, type PassageLink } from '../../lib/passageLinks';
import type { ChapterRef, StudyNote, TranslationIndex, VerseRef } from '../../types';
import { buildOutline, draftFrom, draftFromCandidate, draftFromText, emptyDraft, OutlineEditor, OutlineView, type OutlineDraft, type Span } from './ChapterOutline';
import { LinkForm, LinkItem } from './PassageLinks';

interface Props {
  chapter: ChapterRef;
  label: string;
  index: TranslationIndex | null;
  verses: number[];
  notes: StudyNote[];
  resources: Resource[];
  notesForChapter: (chapter: ChapterRef) => StudyNote[];
  noteById: (id: string) => StudyNote | undefined;
  lib: LibraryStore;
  /** 본문에서 고른 절 (관련 본문 연결의 기준 본문으로) */
  selection: ScriptureRange[];
  onVerse: (ref: VerseRef) => void;
  onNote: (note: StudyNote, fromConnection?: boolean) => void;
  onResource: (id: string) => void;
  onLibrary: (query: string) => void;
  toast: (m: string) => void;
  /** Markdown 내보내기 — 장 개요(서재 자료) · 이 장의 관련 본문 연결 */
  onExportOutline?: (r: Resource) => void;
  onExportLinks?: (links: PassageLink[], title: string) => void;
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
  const approved = useMemo(() => resources.filter((resource) => !resource.origin && isApproved(resource) && resource.sections.some((s) =>
    (s.kind === 'overview' || s.kind === 'section') && s.refs?.some((r) => r.c1 != null && rangeHitsChapter(r, chapter.book, chapter.chapter)))), [resources, chapter]);
  // 내가 쓴 장 개요 (개인 작성 · AI 연구 참고) — 전문 자료와 함께 따로 보인다 (서로 덮어쓰지 않음)
  const own = useMemo(() => resources.filter((r) => !!r.origin && r.refs.some((x) => rangeHitsChapter(x, chapter.book, chapter.chapter))).sort((a, b) => a.importedAt.localeCompare(b.importedAt)), [resources, chapter]);
  const books = index?.books ?? [];
  const max = p.verses.length ? p.verses[p.verses.length - 1] : 1;
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [editor, setEditor] = useState<{ draft: OutlineDraft; prev?: Resource } | null>(null);
  const [aiText, setAiText] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const notesIn = (sp: Span) => notes.filter((n) => versesIn(n, chapter).some((v) => within(v, sp))).length;
  const outlineCtx = {
    chapter, books, verses: p.verses, notesIn,
    onVerse: (book: string, ch: number, verse: number) => p.onVerse({ book, chapter: ch, verse }),
    onRange: (range: Span) => {
      setSpan(range);
      setTag('');
      document.getElementById(timeline)?.focus();
    },
    onResource: p.onResource,
  };
  const saveOutline = async (d: OutlineDraft) => {
    const { resource, sections } = buildOutline(d, chapter, p.label, books, max, editor?.prev);
    await p.lib.saveOwn(resource, sections);
    setEditor(null);
    p.toast(editor?.prev ? '장 개요를 고쳤습니다' : '장 개요를 만들었습니다 — 연구 서재의 ‘개인 연구’ 에도 보입니다');
  };
  const editOutline = async (r: Resource) => setEditor({ draft: await draftFrom(r, chapter, books), prev: r });
  // AI 연구 결과: JSON 은 기존 가져오기 엔진(형식 자동 인식)으로, 그 밖의 글은 붙여넣기 규칙으로 양식만 채운다 — 저장 전 검토
  const readAi = async (text: string) => {
    let draft: OutlineDraft | null = null;
    if (/^\s*[[{]/.test(text)) {
      try {
        const res = await importFile(new File([text], 'ai-research.json', { type: 'application/json' }), books, { mode: 'content' });
        const c = res.kind === 'resources' ? res.items[0] : undefined;
        if (c) draft = await draftFromCandidate(c.resource, c.sections as Section[], chapter, books);
      } catch {
        /* JSON 이 아니면 글로 읽는다 */
      }
    }
    draft ??= draftFromText(text);
    setAiText(null);
    setEditor({ draft });
  };

  // ── 관련 본문 연결 (직접 등록) ──
  const [links, setLinks] = useState<PassageLink[] | null>(null);
  const [linkForm, setLinkForm] = useState<{ editing?: PassageLink } | null>(null);
  useEffect(() => {
    let on = true;
    void getAllLinks().then((xs) => on && setLinks(xs));
    return () => {
      on = false;
    };
  }, []);
  const here = useMemo(() => linksForChapter(links ?? [], chapter.book, chapter.chapter).sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [links, chapter]);
  const saveLink = async (l: PassageLink) => {
    await putLink(l);
    setLinks((xs) => [...(xs ?? []).filter((x) => x.id !== l.id), l]);
    setLinkForm(null);
    p.toast(linkForm?.editing ? '연결을 고쳤습니다' : '관련 본문을 연결했습니다');
  };
  const removeLink = async (id: string) => {
    await deleteLink(id);
    setLinks((xs) => (xs ?? []).filter((x) => x.id !== id));
    p.toast('연결을 지웠습니다 — 연구 노트와 본문은 그대로입니다');
  };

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
    <details className="rh-group" open={outlineOpen} onToggle={(e) => setOutlineOpen(e.currentTarget.open)} data-group="outline">
      <summary>장 개요 및 문학 단위 {own.length + approved.length > 0 && `· ${own.length + approved.length}`}</summary>
      {!own.length && !approved.length && !editor && <p className="rh-empty-cta">아직 이 장의 연구 개요가 없습니다. 나만의 연구 개요를 만들어 보세요.</p>}
      {!editor && aiText === null && <div className="rh-actions">
        <button type="button" className="rh-trigger rh-primary" onClick={() => setEditor({ draft: emptyDraft() })}>+ 연구 개요 만들기</button>
        <button type="button" className="rh-trigger" onClick={() => setAiText('')}>AI 연구 결과 가져오기</button>
        <button type="button" className="rh-trigger" onClick={() => p.onLibrary(`${books.find((b) => b.id === chapter.book)?.short ?? chapter.book} ${chapter.chapter}`)}>연구 서재 자료 연결</button>
      </div>}
      {aiText !== null && <div className="rh-editor" role="group" aria-label="AI 연구 결과 가져오기">
        <label className="rh-field"><span>AI가 정리한 결과를 붙여넣으세요 (일반 글 또는 JSON)</span>
          <textarea rows={6} value={aiText} aria-label="AI 연구 결과" onChange={(e) => setAiText(e.target.value)} placeholder={'예)\n개요: …\n중심 메시지: …\n1-8절: 제목 — 설명\n핵심 구절: 14, 18\n주제: 믿음, 예비하심'} /></label>
        <p className="rh-meta">새 AI 기능을 쓰지 않습니다 — 붙여넣은 글로 양식만 채우고, 저장 전에 직접 확인합니다. ‘AI 연구 참고’ 로 표시되며 검증된 자료로 올리지 않습니다.</p>
        <div className="rh-actions">
          <button type="button" className="rh-trigger rh-primary" disabled={!aiText.trim()} onClick={() => void readAi(aiText)}>양식으로 불러오기</button>
          <button type="button" className="rh-trigger" onClick={() => setAiText(null)}>취소</button>
        </div>
      </div>}
      {editor && <OutlineEditor draft={editor.draft} max={max} chapter={chapter} books={books} editing={!!editor.prev} onCancel={() => setEditor(null)} onSave={(d) => void saveOutline(d)} />}
      {own.map((r) => <OutlineView key={`${r.id}:${r.updatedAt}`} resource={r} ctx={outlineCtx} actions={<span className="rh-actions">
        <button type="button" className="link-btn" onClick={() => void editOutline(r)}>수정</button>
        {p.onExportOutline && <button type="button" className="link-btn" onClick={() => p.onExportOutline!(r)}>Markdown</button>}
        {confirmDel === r.id ? <>
          <button type="button" className="link-btn danger" onClick={() => void p.lib.remove(r.id).then(() => (setConfirmDel(null), p.toast('장 개요를 지웠습니다')))}>개요 삭제 확인</button>
          <button type="button" className="link-btn" onClick={() => setConfirmDel(null)}>취소</button>
        </> : <button type="button" className="link-btn" onClick={() => setConfirmDel(r.id)}>삭제</button>}
      </span>} />)}
      {approved.map((resource) => <OutlineView key={`${resource.id}:${resource.updatedAt}`} resource={resource} ctx={outlineCtx} actions={p.onExportOutline && resource.rights !== 'restricted' ? <span className="rh-actions">
        <button type="button" className="link-btn" onClick={() => p.onExportOutline!(resource)}>Markdown</button>
      </span> : undefined} />)}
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
    <details className="rh-group" data-group="canon">
      <summary>정경 연결 {otherChapters.size + here.length > 0 && `· ${otherChapters.size + here.length}곳`}</summary>
      <p className="rh-meta">정경 연결: 성경 안에서 서로 비추는 본문(인용 · 성취 · 평행 본문 등)을 함께 읽는 연구입니다.</p>
      {!linkForm && <button type="button" className="rh-trigger rh-primary" onClick={() => setLinkForm({})}>관련 본문 연결</button>}
      {linkForm && <LinkForm chapter={chapter} label={p.label} index={index} books={books} selection={p.selection} notes={notes} noteById={p.noteById} links={links ?? []} editing={linkForm.editing} onCancel={() => setLinkForm(null)} onSave={(l) => void saveLink(l)} />}
      {here.length > 0 && <>
        <h3 className="rh-sub">내가 연결한 본문 {here.length}개
          {p.onExportLinks && <button type="button" className="link-btn rh-md" onClick={() => p.onExportLinks!(here, `${p.label} 관련 본문 연결`)}>Markdown 내보내기</button>}</h3>
        <ul className="rh-links">{here.map((l) => <LinkItem key={l.id} link={l} chapter={chapter} books={books} note={l.noteId ? p.noteById(l.noteId) : undefined}
          onPassage={(r) => p.onVerse({ book: r.book, chapter: r.c1!, verse: r.v1 ?? 1 })}
          onNote={(n) => p.onNote(n, true)} onEdit={() => setLinkForm({ editing: l })} onDelete={() => void removeLink(l.id)} />)}</ul>
      </>}
      <h3 className="rh-sub">연구노트에서 연결된 본문</h3>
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
