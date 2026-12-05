/**
 * 정경 연결 — 직접 등록한 ‘관련 본문 연결’ 의 양식과 목록.
 * 연결은 양쪽 본문 어디에서 열어도 보인다. 지워도 관련 연구 노트·성경 본문은 그대로다.
 */
import { useState } from 'react';
import { formatRange, formatRanges, rangeHitsChapter, type BookName, type ScriptureRange } from '../../library/model';
import { parseRefs } from '../../library/parse';
import { findDuplicate, RELATIONS, relationLabel, type PassageLink, type Relation } from '../../lib/passageLinks';
import type { ChapterRef, StudyNote, TranslationIndex } from '../../types';

interface Ctx {
  chapter: ChapterRef;
  label: string;
  index: TranslationIndex | null;
  books: BookName[];
  /** 본문에서 고른 절 (있으면 기준 본문으로 쓸 수 있다) */
  selection: ScriptureRange[];
  notes: StudyNote[];
  noteById: (id: string) => StudyNote | undefined;
  links: PassageLink[];
}

/** 성경 범위가 실제 있는 장인가 (책·장만 확인 — 절 수는 그 장을 열 때 확인) */
function knownChapter(r: ScriptureRange, index: TranslationIndex | null) {
  if (!index) return true;
  const b = index.books.find((x) => x.id === r.book);
  return !!b && r.c1 != null && b.chapters.includes(r.c1) && (r.c2 == null || b.chapters.includes(r.c2));
}

export function LinkForm(p: Ctx & { editing?: PassageLink; onCancel: () => void; onSave: (l: PassageLink) => void }) {
  const short = p.books.find((b) => b.id === p.chapter.book)?.short ?? p.chapter.book;
  const initialFrom = p.editing ? formatRange(p.editing.from, p.books) : p.selection.length ? formatRange(p.selection[0], p.books) : `${short} ${p.chapter.chapter}`;
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(p.editing ? formatRanges(p.editing.to, p.books) : '');
  const [relation, setRelation] = useState<Relation | ''>(p.editing?.relation ?? '');
  const [reason, setReason] = useState(p.editing?.reason ?? '');
  const [noteId, setNoteId] = useState(p.editing?.noteId ?? '');
  const [error, setError] = useState('');
  const noteChoices = [...p.notes];
  const linkedNote = noteId ? p.noteById(noteId) : undefined;
  if (linkedNote && !noteChoices.some((n) => n.id === linkedNote.id)) noteChoices.unshift(linkedNote);

  const submit = () => {
    const f = parseRefs(from, p.books).filter((r) => r.c1 != null);
    const t = parseRefs(to, p.books).filter((r) => r.c1 != null);
    if (f.length !== 1) return setError('기준 본문을 하나 적으세요 (예: 창 22:1-14)');
    if (!t.length) return setError('연결할 본문을 적으세요 (예: 히 11:17-19; 롬 4:17)');
    const bad = [...f, ...t].filter((r) => !knownChapter(r, p.index));
    if (bad.length) return setError(`없는 장입니다: ${formatRanges(bad, p.books)}`);
    if (t.some((r) => JSON.stringify(r) === JSON.stringify(f[0]))) return setError('기준 본문과 같은 본문은 연결할 수 없습니다');
    const draft = { from: f[0], to: t, relation: relation || undefined };
    const dup = findDuplicate(p.links, draft, p.editing?.id);
    if (dup) return setError(`이미 같은 연결이 있습니다 — ${formatRange(dup.from, p.books)} ↔ ${formatRanges(dup.to, p.books)}${dup.relation ? ` (${relationLabel(dup.relation)})` : ''}`);
    const now = new Date().toISOString();
    p.onSave({
      id: p.editing?.id ?? `xref-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      ...draft,
      reason: reason.trim() || undefined,
      noteId: noteId || undefined,
      createdAt: p.editing?.createdAt ?? now,
      updatedAt: now,
    });
  };

  return (
    <form
      className="rh-editor"
      aria-label="관련 본문 연결"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="rh-field">
        <span>기준 본문</span>
        <span className="rh-inline">
          <input value={from} aria-label="기준 본문" placeholder="예: 창 22:1-14" onChange={(e) => (setFrom(e.target.value), setError(''))} />
          {p.selection.length > 0 && (
            <button type="button" className="rh-trigger" onClick={() => setFrom(formatRange(p.selection[0], p.books))}>
              본문에서 고른 절
            </button>
          )}
        </span>
      </label>
      <label className="rh-field">
        <span>연결 본문 (여러 곳은 ; 로)</span>
        <input value={to} aria-label="연결 본문" placeholder="예: 히 11:17-19; 롬 4:17" onChange={(e) => (setTo(e.target.value), setError(''))} />
      </label>
      <label className="rh-field">
        <span>연결 관계 (선택)</span>
        <select value={relation} aria-label="연결 관계" onChange={(e) => (setRelation(e.target.value as Relation | ''), setError(''))}>
          <option value="">지정 안 함</option>
          {RELATIONS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="rh-field">
        <span>연결 이유 · 연구 설명 (선택)</span>
        <textarea rows={3} value={reason} aria-label="연결 이유" onChange={(e) => setReason(e.target.value)} />
      </label>
      <label className="rh-field">
        <span>관련 연구노트 (선택)</span>
        <select value={noteId} aria-label="관련 연구노트" onChange={(e) => setNoteId(e.target.value)}>
          <option value="">없음</option>
          {noteChoices.map((n) => (
            <option key={n.id} value={n.id}>
              {n.title.trim() || '제목 없는 연구 노트'}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p className="rh-error" role="alert">
          {error}
        </p>
      )}
      <p className="rh-meta">연결 관계는 나의 연구 판단을 적는 표시입니다 (앱이 검증한 결과가 아님). 이 기기에 저장되고 JSON 백업에 들어갑니다 · 클라우드 동기화 대상은 아닙니다.</p>
      <div className="rh-actions">
        <button type="submit" className="rh-trigger rh-primary">
          {p.editing ? '연결 저장' : '연결하기'}
        </button>
        <button type="button" className="rh-trigger" onClick={p.onCancel}>
          취소
        </button>
      </div>
    </form>
  );
}

export function LinkItem(p: {
  link: PassageLink;
  chapter: ChapterRef;
  books: BookName[];
  note?: StudyNote;
  onPassage: (r: ScriptureRange) => void;
  onNote: (n: StudyNote) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const l = p.link;
  const here = (r: ScriptureRange) => rangeHitsChapter(r, p.chapter.book, p.chapter.chapter);
  const passage = (r: ScriptureRange, i: number) => (
    <button key={i} type="button" className={`link-btn rh-passage ${here(r) ? 'is-here' : ''}`} onClick={() => p.onPassage(r)}>
      {formatRange(r, p.books)}
    </button>
  );
  return (
    <li className="rh-link" data-link={l.id}>
      <div className="rh-link-ends">
        {passage(l.from, -1)}
        <span aria-label="연결">↔</span>
        {l.to.map(passage)}
        {l.relation && <span className="rh-relation">{relationLabel(l.relation)}</span>}
      </div>
      {l.reason && <p className="rh-link-reason">{l.reason}</p>}
      <div className="rh-link-tools">
        {p.note && (
          <button type="button" className="link-btn" onClick={() => p.onNote(p.note!)}>
            연구노트: {p.note.title.trim() || '제목 없는 연구 노트'}
          </button>
        )}
        <button type="button" className="link-btn" onClick={p.onEdit}>
          수정
        </button>
        {confirm ? (
          <>
            <button type="button" className="link-btn danger" onClick={p.onDelete}>
              연결 삭제 확인
            </button>
            <button type="button" className="link-btn" onClick={() => setConfirm(false)}>
              취소
            </button>
          </>
        ) : (
          <button type="button" className="link-btn" onClick={() => setConfirm(true)}>
            삭제
          </button>
        )}
      </div>
    </li>
  );
}
