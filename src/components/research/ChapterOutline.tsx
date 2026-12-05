/**
 * 장 개요 및 문학 단위 — 누구나 직접 쓰는 ‘나만의 성경 개관’.
 *
 * 저장: 연구 서재 자료 모델(Resource · 본문 조각)을 그대로 쓴다. 개인 장 개요는 type 'personal' · source 'manual' ·
 * origin('personal' 개인 작성 | 'ai' AI 연구 참고) 인 서재 자료다 → 연구 서재에서도 ‘개인 연구’ 로 보이고, 백업·복원 경로가 같다.
 * 전문 연구 자료(가져온 Reader 등)는 기존처럼 승인 정보가 확인된 것만 보이고, 개인 자료와 서로 덮어쓰지 않는다.
 * AI 결과는 기존 가져오기(JSON 형식 인식)·붙여넣기로 양식만 채우며, 승인·검증 상태를 만들지 않는다.
 */
import { useEffect, useMemo, useState } from 'react';
import { citation, formatRange, ORIGIN_LABEL, rangeHitsChapter, rangeVersesIn, type BookName, type Origin, type Resource, type ScriptureRange, type Section } from '../../library/model';
import { getSection, getSections } from '../../library/store';
import { parseRefs } from '../../library/parse';
import type { ChapterRef } from '../../types';

export type Span = readonly [first: number, last: number];
const KEY_TITLE = /^(?:핵심\s*(?:구절|성구)|key\s+verses?)$/i;
const MESSAGE_TITLE = /^(?:중심\s*메시지|central\s+message)$/i;

export interface OutlineCtx {
  chapter: ChapterRef;
  books: BookName[];
  verses: number[];
  notesIn: (span: Span) => number;
  onVerse: (book: string, chapter: number, verse: number) => void;
  onRange: (span: Span) => void;
  onResource: (id: string) => void;
}

/** 장 개요 하나 (개인 작성 · AI 연구 참고 · 외부 연구 자료) — 접어 두었다가 펼칠 때 본문 조각을 읽는다 */
export function OutlineView({ resource, ctx, actions }: { resource: Resource; ctx: OutlineCtx; actions?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [texts, setTexts] = useState<Map<number, string> | null>(null);
  const { book, chapter } = ctx.chapter;
  const scoped = (ranges?: ScriptureRange[]) => (ranges ?? []).filter((r) => r.c1 != null && rangeHitsChapter(r, book, chapter));
  const chapterSections = resource.sections.map((section, i) => ({ section, i, refs: scoped(section.refs) })).filter((s) => s.refs.length);
  const overview = chapterSections.filter(({ section }) => section.kind === 'overview');
  const keySections = chapterSections.filter(({ section }) => KEY_TITLE.test(section.title?.trim() ?? ''));
  const keyRefs = keySections.flatMap(({ section }) => (section.refs ?? []).filter((r) => r.c1 != null));
  const units = chapterSections.filter(({ section }) => section.kind === 'section' && section.title?.trim() && !keySections.some((k) => k.section === section));
  const need = useMemo(() => [...overview, ...units].map(({ i }) => i).join(','), [overview, units]);
  const origin: Origin | 'external' = resource.origin ?? 'external';

  useEffect(() => {
    if (!open || !need) return;
    let active = true;
    void Promise.all(need.split(',').map(async (i) => [Number(i), (await getSection(resource.id, Number(i)))?.text ?? ''] as const))
      .then((xs) => active && setTexts(new Map(xs)))
      .catch(() => active && setTexts(new Map()));
    return () => {
      active = false;
    };
  }, [open, need, resource.id, resource.updatedAt]);

  if (!overview.length && !keyRefs.length && !units.length && !resource.origin) return null;
  const spanFor = (range: ScriptureRange): Span | null => {
    if (range.v1 == null && range.v2 == null) return null;
    const span = rangeVersesIn(range, chapter);
    const available = ctx.verses.filter((v) => v >= span[0] && v <= span[1]);
    return available.length ? [available[0], available[available.length - 1]] : null;
  };

  return (
    <details className="rh-outline" data-outline={resource.id} data-origin={origin} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {resource.title} <span className={`rh-origin o-${origin}`}>{ORIGIN_LABEL[origin]}</span>
      </summary>
      {open && (
        <div className="rh-section-body">
          {origin === 'external' ? (
            <p className="rh-meta">
              {citation(resource)} · {resource.authority?.professionalStatus}
            </p>
          ) : (
            <p className="rh-meta">
              {origin === 'ai' ? 'AI 연구 결과를 참고해 정리한 개요 — 검증된 연구 자료가 아닙니다. ' : '내가 쓴 개요 · '}
              고친 때 {resource.updatedAt.slice(0, 10)}
            </p>
          )}
          {actions}
          <button type="button" className="link-btn" onClick={() => ctx.onResource(resource.id)}>
            연구 서재에서 {origin === 'external' ? '원본' : '자료'} 열기
          </button>
          {overview.map(({ section, i }) => (
            <div key={i}>
              {section.title && <h3 className="rh-sub">{section.title}</h3>}
              {texts === null ? <p role="status">불러오는 중…</p> : <p className="rh-quotation">{texts.get(i) || '내용 없음'}</p>}
            </div>
          ))}
          {!!resource.topics.length && (
            <p>
              <strong>핵심 주제</strong> {resource.topics.join(' · ')}
            </p>
          )}
          {!!keyRefs.length && (
            <ul aria-label="핵심 구절">
              {keyRefs.map((range, i) => (
                <li key={i}>
                  <strong>핵심 구절</strong>{' '}
                  <button type="button" className="link-btn" onClick={() => ctx.onVerse(range.book, range.c1!, range.book === book && range.c1 === chapter ? spanFor(range)?.[0] ?? range.v1 ?? 1 : range.v1 ?? 1)}>
                    {formatRange(range, ctx.books)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!!units.length && (
            <ol aria-label="문학 단위" className="rh-units">
              {units.flatMap(({ section, refs, i }) =>
                refs.map((range, j) => {
                  const span = spanFor(range);
                  if (!span) return null;
                  const desc = texts?.get(i)?.trim();
                  return (
                    <li className="rh-unit" key={`${i}:${j}`}>
                      <button type="button" className="link-btn" onClick={() => ctx.onVerse(book, chapter, span[0])}>
                        {section.title} · {formatRange(range, ctx.books)}
                      </button>
                      <button type="button" className="link-btn" onClick={() => ctx.onRange(span)}>
                        노트 {ctx.notesIn(span)}개 보기
                      </button>
                      {desc && <p className="rh-unit-desc">{desc}</p>}
                    </li>
                  );
                }),
              )}
            </ol>
          )}
          {origin !== 'external' && resource.note && (
            <p className="rh-meta">
              <strong>참고 출처</strong> {resource.note}
            </p>
          )}
        </div>
      )}
    </details>
  );
}

// ── 작성 · 수정 ────────────────────────────────────────────────────
interface Unit {
  key: string;
  title: string;
  v1: string;
  v2: string;
  text: string;
}
export interface OutlineDraft {
  overview: string;
  message: string;
  units: Unit[];
  keys: string;
  topics: string;
  source: string;
  origin: Origin;
}
let seq = 0;
const unit = (u: Partial<Unit> = {}): Unit => ({ key: `u${++seq}`, title: '', v1: '', v2: '', text: '', ...u });
export const emptyDraft = (origin: Origin = 'personal'): OutlineDraft => ({ overview: '', message: '', units: [], keys: '', topics: '', source: '', origin });

/** 핵심 구절 입력: ‘14, 18’ ‘9–14’ 는 이 장의 절, ‘히 11:17–19’ 처럼 책 이름이 있으면 그 본문 */
export function parseKeyVerses(text: string, chapter: ChapterRef, books: BookName[], max: number): { refs: ScriptureRange[]; bad: string[] } {
  const refs: ScriptureRange[] = [];
  const bad: string[] = [];
  for (const part of text.split(/[;,，、\n]/)) {
    const t = part.trim().replace(/절$/, '');
    if (!t) continue;
    const m = /^(\d+)\s*(?:[-–~]\s*(\d+))?$/.exec(t);
    if (m) {
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      if (a >= 1 && b >= a && b <= max) refs.push({ book: chapter.book, c1: chapter.chapter, v1: a, ...(b !== a ? { v2: b } : {}) });
      else bad.push(t);
      continue;
    }
    const r = parseRefs(t, books).filter((x) => x.c1 != null);
    if (r.length) refs.push(...r);
    else bad.push(t);
  }
  return { refs, bad };
}

/** 단위 검사: 시작 절 ≥ 1, 마지막 절 ≥ 시작 절, 이 장의 마지막 절 이하 */
export function unitError(u: Pick<Unit, 'v1' | 'v2'>, max: number): string | null {
  const a = Number(u.v1);
  const b = u.v2.trim() ? Number(u.v2) : a;
  if (!u.v1.trim() || !Number.isInteger(a) || a < 1) return '시작 절을 1 이상의 수로 적으세요';
  if (!Number.isInteger(b)) return '마지막 절을 수로 적으세요';
  if (a > max || b > max) return `이 장은 ${max}절까지입니다`;
  if (b < a) return '마지막 절이 시작 절보다 앞섭니다';
  return null;
}

/** 저장된 장 개요 → 작성 양식 */
export async function draftFrom(r: Resource, chapter: ChapterRef, books: BookName[]): Promise<OutlineDraft> {
  const secs = await getSections(r.id);
  const d = emptyDraft(r.origin ?? 'personal');
  r.sections.forEach((m, i) => {
    const text = secs[i]?.text ?? '';
    if (KEY_TITLE.test(m.title?.trim() ?? '')) d.keys = (m.refs ?? []).map((x) => (x.book === chapter.book && x.c1 === chapter.chapter && x.c2 == null && x.v1 != null ? (x.v2 ? `${x.v1}-${x.v2}` : String(x.v1)) : formatRange(x, books))).join(', ');
    else if (m.kind === 'overview' && MESSAGE_TITLE.test(m.title?.trim() ?? '')) d.message = text;
    else if (m.kind === 'overview') d.overview = d.overview ? `${d.overview}\n\n${text}` : text;
    else if (m.kind === 'section') {
      const x = (m.refs ?? []).find((y) => rangeHitsChapter(y, chapter.book, chapter.chapter));
      d.units.push(unit({ title: m.title ?? '', v1: x?.v1 ? String(x.v1) : '', v2: x?.v2 ? String(x.v2) : '', text }));
    }
  });
  d.topics = r.topics.join(', ');
  d.source = r.note ?? '';
  return d;
}

/** 작성 양식 → 서재 자료 + 본문 조각 (전문 승인·검증 정보는 만들지 않는다) */
export function buildOutline(d: OutlineDraft, chapter: ChapterRef, label: string, books: BookName[], max: number, prev?: Resource): { resource: Resource; sections: Section[] } {
  const whole: ScriptureRange = { book: chapter.book, c1: chapter.chapter };
  const sections: Section[] = [];
  if (d.overview.trim()) sections.push({ title: '개관', kind: 'overview', refs: [whole], text: d.overview.trim() });
  if (d.message.trim()) sections.push({ title: '중심 메시지', kind: 'overview', refs: [whole], text: d.message.trim() });
  for (const u of d.units) {
    const a = Number(u.v1);
    const b = u.v2.trim() ? Number(u.v2) : a;
    sections.push({ title: u.title.trim() || `${a}${b !== a ? `–${b}` : ''}절`, kind: 'section', refs: [{ book: chapter.book, c1: chapter.chapter, v1: a, ...(b !== a ? { v2: b } : {}) }], text: u.text.trim() });
  }
  const keys = parseKeyVerses(d.keys, chapter, books, max).refs;
  if (keys.length) sections.push({ title: '핵심 구절', kind: 'section', refs: keys, text: keys.map((k) => formatRange(k, books)).join('\n') });
  const now = new Date().toISOString();
  const id = prev?.id ?? `outline-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const resource: Resource = {
    ...(prev ?? {}),
    id,
    title: prev?.title ?? `${label} 연구 개요`,
    type: prev?.type ?? 'personal',
    source: prev?.source ?? { kind: 'manual' },
    refs: [whole],
    crossRefs: prev?.crossRefs ?? [],
    mentions: [],
    topics: [...new Set(d.topics.split(/[,，、\n]/).map((t) => t.trim()).filter(Boolean))].slice(0, 50),
    tags: prev?.tags ?? [],
    langs: [],
    lemmas: [],
    sections: sections.map(({ text: _t, ...m }) => m),
    chars: sections.reduce((n, s) => n + s.text.length, 0),
    hash: `own:${id}`,
    rights: prev?.rights ?? 'private',
    note: d.source.trim() || undefined,
    origin: d.origin,
    importedAt: prev?.importedAt ?? now,
    updatedAt: now,
  };
  delete resource.authority; // 개인 작성 · AI 참고 자료에 전문 승인 상태를 두지 않는다
  return { resource, sections };
}

/** AI 연구 결과(글) → 양식. 제목줄·‘1–8절 …’ 줄·‘핵심 구절:’ ‘주제:’ ‘중심 메시지:’ 를 알아보고, 나머지는 개관으로 */
export function draftFromText(text: string): OutlineDraft {
  const d = emptyDraft('ai');
  const overview: string[] = [];
  let cur: Unit | null = null;
  let field: 'overview' | 'message' | 'unit' = 'overview';
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.replace(/^\s*(?:#{1,6}\s*|[-*•]\s+|\d+[.)]\s+)/, '').replace(/\*\*/g, '').trim();
    if (!line) continue;
    const label = /^(핵심\s*(?:구절|성구)|(?:핵심\s*)?주제|중심\s*메시지|(?:장\s*)?개요|개관|참고\s*출처|출처)\s*[:：]?\s*(.*)$/.exec(line);
    const um = /^(?:[가-힣A-Za-z]+\s*)?(?:\d+\s*[:장]\s*)?(\d+)\s*(?:절)?\s*(?:[-–~]\s*(\d+)\s*절?)?\s*[:：.)\-–—]\s*(.+)$/.exec(line) ?? /^(\d+)\s*[-–~]\s*(\d+)\s*절\s*(.+)$/.exec(line);
    if (label) {
      const k = label[1].replace(/\s/g, '');
      const rest = label[2].trim();
      if (/구절|성구/.test(k)) d.keys = rest;
      else if (/주제/.test(k)) d.topics = rest;
      else if (/출처/.test(k)) d.source = rest;
      else if (/메시지/.test(k)) {
        field = 'message';
        if (rest) d.message = rest;
      } else {
        field = 'overview';
        if (rest) overview.push(rest);
      }
      cur = null;
      continue;
    }
    if (um) {
      const [title, ...desc] = um[3].split(/\s+[—–-]\s+|[:：]\s+/);
      cur = unit({ v1: um[1], v2: um[2] ?? '', title: title.trim(), text: desc.join(' ').trim() });
      d.units.push(cur);
      field = 'unit';
      continue;
    }
    if (field === 'unit' && cur) cur.text = cur.text ? `${cur.text}\n${line}` : line;
    else if (field === 'message') d.message = d.message ? `${d.message}\n${line}` : line;
    else overview.push(line);
  }
  d.overview = overview.join('\n');
  d.source ||= 'AI 연구 결과 (사용자 검토 필요)';
  return d;
}

/** 가져오기 엔진이 읽은 자료(JSON 형식 인식) → 양식. 승인 정보는 옮기지 않는다 */
export async function draftFromCandidate(r: Resource, sections: Section[], chapter: ChapterRef, books: BookName[]): Promise<OutlineDraft> {
  const d = emptyDraft('ai');
  sections.forEach((s) => {
    const title = s.title?.trim() ?? '';
    if (KEY_TITLE.test(title)) d.keys = (s.refs ?? []).map((x) => formatRange(x, books)).join(', ');
    else if (s.kind === 'overview' && MESSAGE_TITLE.test(title)) d.message = s.text;
    else if (s.kind === 'overview') d.overview = d.overview ? `${d.overview}\n\n${s.text}` : s.text;
    else if (s.kind === 'section') {
      const x = (s.refs ?? []).find((y) => rangeHitsChapter(y, chapter.book, chapter.chapter));
      if (x?.v1 != null) d.units.push(unit({ title, v1: String(x.v1), v2: x.v2 ? String(x.v2) : '', text: s.text }));
    }
  });
  d.topics = r.topics.join(', ');
  d.source = [r.title, r.source.name].filter(Boolean).join(' · ') + ' (AI 연구 결과 · 사용자 검토 필요)';
  return d;
}

export function OutlineEditor(p: { draft: OutlineDraft; max: number; chapter: ChapterRef; books: BookName[]; editing: boolean; onCancel: () => void; onSave: (d: OutlineDraft) => void }) {
  const [d, setD] = useState(p.draft);
  useEffect(() => setD(p.draft), [p.draft]);
  const set = (patch: Partial<OutlineDraft>) => setD((x) => ({ ...x, ...patch }));
  const setUnit = (i: number, patch: Partial<Unit>) => setD((x) => ({ ...x, units: x.units.map((u, k) => (k === i ? { ...u, ...patch } : u)) }));
  const move = (i: number, by: number) =>
    setD((x) => {
      const us = [...x.units];
      const j = i + by;
      if (j < 0 || j >= us.length) return x;
      [us[i], us[j]] = [us[j], us[i]];
      return { ...x, units: us };
    });
  const errors = d.units.map((u) => unitError(u, p.max));
  const keyBad = parseKeyVerses(d.keys, p.chapter, p.books, p.max).bad;
  const empty = !d.overview.trim() && !d.message.trim() && !d.units.length && !d.keys.trim() && !d.topics.trim();
  const invalid = errors.some(Boolean) || keyBad.length > 0 || empty;
  return (
    <form
      className="rh-editor"
      aria-label="장 개요 작성"
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid) p.onSave(d);
      }}
    >
      <label className="rh-field">
        <span>출처 구분</span>
        <select value={d.origin} aria-label="출처 구분" onChange={(e) => set({ origin: e.target.value as Origin })}>
          <option value="personal">{ORIGIN_LABEL.personal}</option>
          <option value="ai">{ORIGIN_LABEL.ai}</option>
        </select>
      </label>
      <label className="rh-field">
        <span>장 개요</span>
        <textarea rows={4} value={d.overview} aria-label="장 개요" onChange={(e) => set({ overview: e.target.value })} />
      </label>
      <label className="rh-field">
        <span>중심 메시지</span>
        <textarea rows={2} value={d.message} aria-label="중심 메시지" onChange={(e) => set({ message: e.target.value })} />
      </label>
      <fieldset className="rh-field">
        <legend>문학 단위</legend>
        {!d.units.length && <p className="rh-meta">본문을 의미 단위로 나눠 제목과 절 범위를 적어 보세요.</p>}
        <ol className="rh-unit-edit">
          {d.units.map((u, i) => (
            <li key={u.key} data-unit={i}>
              <div className="rh-unit-row">
                <input value={u.title} placeholder="단위 제목" aria-label={`문학 단위 ${i + 1} 제목`} onChange={(e) => setUnit(i, { title: e.target.value })} />
                <input value={u.v1} inputMode="numeric" placeholder="시작" aria-label={`문학 단위 ${i + 1} 시작 절`} className="rh-num" onChange={(e) => setUnit(i, { v1: e.target.value.replace(/\D/g, '') })} />
                <span aria-hidden="true">–</span>
                <input value={u.v2} inputMode="numeric" placeholder="끝" aria-label={`문학 단위 ${i + 1} 마지막 절`} className="rh-num" onChange={(e) => setUnit(i, { v2: e.target.value.replace(/\D/g, '') })} />
                <span>절</span>
                <span className="rh-unit-tools">
                  <button type="button" aria-label={`문학 단위 ${i + 1} 위로`} disabled={i === 0} onClick={() => move(i, -1)}>
                    ↑
                  </button>
                  <button type="button" aria-label={`문학 단위 ${i + 1} 아래로`} disabled={i === d.units.length - 1} onClick={() => move(i, 1)}>
                    ↓
                  </button>
                  <button type="button" aria-label={`문학 단위 ${i + 1} 빼기`} onClick={() => setD((x) => ({ ...x, units: x.units.filter((_, k) => k !== i) }))}>
                    ×
                  </button>
                </span>
              </div>
              <textarea rows={2} value={u.text} placeholder="간략한 설명 (선택)" aria-label={`문학 단위 ${i + 1} 설명`} onChange={(e) => setUnit(i, { text: e.target.value })} />
              {errors[i] && (
                <p className="rh-error" role="alert">
                  {errors[i]}
                </p>
              )}
            </li>
          ))}
        </ol>
        <button type="button" className="rh-trigger" onClick={() => setD((x) => ({ ...x, units: [...x.units, unit()] }))}>
          + 문학 단위 추가
        </button>
      </fieldset>
      <label className="rh-field">
        <span>핵심 구절</span>
        <input value={d.keys} placeholder="예: 14, 18 또는 9-14; 히 11:17-19" aria-label="핵심 구절" onChange={(e) => set({ keys: e.target.value })} />
      </label>
      {keyBad.length > 0 && (
        <p className="rh-error" role="alert">
          읽지 못한 구절: {keyBad.join(', ')} (이 장은 {p.max}절까지)
        </p>
      )}
      <label className="rh-field">
        <span>핵심 주제</span>
        <input value={d.topics} placeholder="쉼표로 나눠 적기 (예: 시험, 믿음, 예비하심)" aria-label="핵심 주제" onChange={(e) => set({ topics: e.target.value })} />
      </label>
      <label className="rh-field">
        <span>참고 출처 (선택)</span>
        <input value={d.source} placeholder="참고한 책·강의·자료" aria-label="참고 출처" onChange={(e) => set({ source: e.target.value })} />
      </label>
      {d.origin === 'ai' && <p className="rh-meta">AI 연구 참고 자료는 검증되지 않은 참고 자료로 표시됩니다. 내용을 확인하고 고쳐서 저장하세요.</p>}
      <p className="rh-meta">이 기기에 저장되고 JSON 백업에 들어갑니다 · 클라우드 동기화 대상은 아닙니다.</p>
      <div className="rh-actions">
        <button type="submit" className="rh-trigger rh-primary" disabled={invalid}>
          {p.editing ? '개요 저장' : '개요 만들기'}
        </button>
        <button type="button" className="rh-trigger" onClick={p.onCancel}>
          취소
        </button>
      </div>
    </form>
  );
}
