/**
 * JBC — Jude Bible Commentary Exchange Format v1.0 (BibleNote → Paper Atelier 성경 주석 교환 규격)
 *
 * 순수 함수만 둔다 (DOM · IndexedDB 없음 → Node 시험에서도 그대로 돈다).
 *  - buildJbc(): 이미 읽어 온 자료(성경 본문 · 절 필기 · 연구 노트 · 서재 WORBS · 관주 · 출처)를 JBC 문서로 묶는다.
 *  - validateJbc(): 규격 검사 (docs/jbc/jbc-1.0.schema.json 과 같은 규칙을 코드로).
 *  - manuscriptMd(): Paper Atelier '원고로 책 만들기' 가 그대로 읽는 구조화 Markdown.
 *
 * 원칙: 원본은 읽기만 한다. 내용을 요약 · 재작성 · 분할하지 않는다. 승인 상태는 원본 표기를 그대로 옮기고
 * 새로 매기지 않는다 (개인 연구 노트는 '개인 작성 · 미검증'). 여러 절에 걸친 연구는 첫 절에 한 번만 둔다.
 */
import type { VerseRef } from '../types';

export const JBC_FORMAT = 'jbc/1';
export const JBC_PACKAGE_FORMAT = 'jbc-package/1';
export const JBC_SCHEMA_VERSION = '1.0.0';
/** 원어 본문을 넣은 패키지 — 1.0 에 선택 항목(originalText · editions)만 더한 하위 호환 버전 */
export const JBC_SCHEMA_VERSION_ORIGINAL = '1.1.0';
/** 원어 읽기 도움(발음 · 음역 · 형태 해설 · 기본 의미)까지 넣은 패키지 — 1.1 에 선택 필드만 더함 */
export const JBC_SCHEMA_VERSION_READING = '1.2.0';

/** 정경순 66권 (BibleNote 권 ID = USFM 약어) */
export const BOOKS66 = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA', '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO', 'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO', 'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
  'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV',
] as const;
export const canonIndex = (book: string) => {
  const i = (BOOKS66 as readonly string[]).indexOf(book);
  return i < 0 ? 999 : i;
};

export type JbcScopeKind = 'verse' | 'chapter' | 'range' | 'book' | 'notes';
export interface JbcRef { book: string; chapter: number; verse?: number }
export interface JbcInclude {
  scripture: boolean;
  annotations: boolean;
  research: boolean;
  worbs: boolean;
  crossReferences: boolean;
  references: boolean;
  footnotes: boolean;
  /** JBC 1.1 — 원어 본문(OSHB · TAGNT)과 판본 · 출처 · 라이선스. 고르지 않으면 1.0.0 과 똑같이 내보낸다 */
  originalText?: boolean;
  /** JBC 1.1 — 원어 낱말별 원형 · 형태 분석 · Strong 번호 (originalText 와 함께) */
  morphology?: boolean;
  /** JBC 1.2 — 원어 읽기 도움: 한글 발음 · 학술 음역 · 한글 형태 해설 · 기본 의미 (originalText 와 함께) */
  readingAid?: boolean;
}
export const DEFAULT_INCLUDE: JbcInclude = { scripture: true, annotations: true, research: true, worbs: true, crossReferences: true, references: true, footnotes: true };

/** 승인 상태 — value 는 원본 표기 그대로 (없으면 null), level 은 그 표기를 읽은 분류일 뿐 새 승인이 아니다 */
export interface JbcApproval {
  value: string | null;
  level: 'personal-unverified' | 'source-recorded' | 'hold' | 'candidate' | 'verify';
  label: string;
}
export interface JbcScriptureVerse { book: string; chapter: number; verse: number; text: string }
export interface JbcAnnotation {
  id: string;
  kind: 'personal' | 'meditation';
  ref: JbcRef & { verse: number };
  text: string;
  color?: string;
  createdAt: string;
  updatedAt: string;
}
export interface JbcResearch {
  id: string;
  /** study = 개인 연구 노트 · worbs = 연구 서재 WORBS 자료 (원본 그대로) */
  kind: 'study' | 'worbs';
  title: string;
  /** 연결된 절 (원본 순서) — 없으면 장 단위 연구 (chapters) */
  refs: (JbcRef & { verse: number })[];
  chapters: { book: string; chapter: number }[];
  /** 정렬 · 배치 기준 (첫 연결 절 또는 장) — 내용은 이 한 곳에만 둔다 */
  anchor: JbcRef;
  rangeLabel: string;
  /** 원본 본문 (서식은 Markdown 으로 — 표 · 제목 · 강조 · 각주 보존, 요약 · 재작성 없음) */
  markdown: string;
  /** 원본에서 Markdown 으로 옮기지 못한 서식 (있으면 검토 필요) */
  lost: string[];
  tags: string[];
  /** 선택 분류 (원본이 밝힌 경우에만 — 자동 분류하지 않음) */
  categories: string[];
  approval: JbcApproval;
  rights?: string;
  references: string[];
  assets: string[];
  source: { app: 'BibleNote'; id: string; sha256: string };
  createdAt: string;
  updatedAt: string;
}
export interface JbcCrossRef {
  id: string;
  kind: 'personal';
  from: string;
  /** 시작 절 (조판 시 그 절 아래에 놓기 위함). 장 단위 관주면 verse 없음 */
  fromRef?: JbcRef;
  to: string[];
  relation?: string;
  note?: string;
  research?: string;
}
export interface JbcReference {
  id: string;
  author?: string;
  title: string;
  publisher?: string;
  year?: string;
  edition?: string;
  page?: string;
  quote?: string;
  source: string;
  rights: string;
}
export interface JbcDoc {
  format: typeof JBC_FORMAT;
  schemaVersion: string;
  documentId: string;
  title: string;
  author: string;
  bibleBookId: string;
  bibleBookName: string;
  books: { id: string; name: string }[];
  bibleTranslation: { id: string; name: string; copyright: string; rights: string; source: string };
  chapterRange: { from: JbcRef; to: JbcRef };
  scope: { kind: JbcScopeKind; label: string };
  include: JbcInclude;
  createdAt: string;
  exportedAt: string;
  sourceApplication: 'BibleNote';
  sourceVersion: string;
  copyright: string;
  license: string;
  scripture: JbcScriptureVerse[];
  annotations: JbcAnnotation[];
  research: JbcResearch[];
  crossReferences: JbcCrossRef[];
  references: JbcReference[];
  /** 보류 항목 — 원본이 없거나 이번 규격에서 채우지 못한 것 (임의로 만들지 않음) */
  holds: { code: string; text: string }[];
  /** 향후 확장 (DeepReading 등) — v1.0 에서는 비어 있다 */
  extensions: Record<string, unknown>;
  /** JBC 1.1 (선택) — 개역한글 절마다 원어 본문. 사역은 넣지 않는다 (연구자가 쓴 사역 자료가 있을 때만 — 현재 없음) */
  originalText?: JbcOriginalVerse[];
  readingSystems?: JbcReadingSystem[];
  /** JBC 1.1 (선택) — 원어 본문의 판본 · 출처 · 라이선스 · 저작자 표시 */
  editions?: JbcEdition[];
}

import type { JbcEdition, JbcOriginalVerse, JbcReadingSystem } from './originalText';

// ── 입력 (앱이 미리 읽어 온 자료) ───────────────────────────────────
export interface JbcInput {
  /** 원어 본문 (include.originalText 일 때 앱이 public/original/ 에서 읽어 넘김) */
  original?: { verses: JbcOriginalVerse[]; editions: JbcEdition[]; readingSystems?: JbcReadingSystem[] };
  title: string;
  author: string;
  scope: { kind: JbcScopeKind; label: string; from: JbcRef; to: JbcRef; noteIds?: string[] };
  include: JbcInclude;
  translation: { id: string; name: string; copyright: string; rights: string; source: string };
  books: { id: string; name: string }[];
  chapters: { book: string; chapter: number; verses: { v: number; t: string }[] }[];
  notes: { id: string; book: string; chapter: number; verse: number; text: string; color?: string; createdAt: string; updatedAt: string }[];
  studies: {
    id: string; book: string; chapter: number; title: string; refs?: VerseRef[]; tags?: string[];
    markdown: string; lost: string[]; sha256: string; assets: string[];
    sources?: { resourceId: string; title: string; author?: string; publisher?: string; year?: string; edition?: string; page?: number; printed?: string; locator?: string; text: string }[];
    createdAt: string; updatedAt: string;
  }[];
  worbs: {
    id: string; title: string; author?: string; anchor: JbcRef; refs: (JbcRef & { verse: number })[]; chapters: { book: string; chapter: number }[];
    rangeLabel: string; markdown: string; sha256: string; tags: string[]; authority: string | null; rights: string; version?: string; updatedAt: string; importedAt: string;
  }[];
  links: { id: string; from: string; fromRef?: JbcRef; to: string[]; relation?: string; note?: string; research?: string }[];
  refLabel: (refs: VerseRef[]) => string;
  now: string;
  sourceVersion: string;
  documentId: string;
}

export function approvalOf(value: string | null | undefined, personal: boolean): JbcApproval {
  if (personal) return { value: null, level: 'personal-unverified', label: '개인 작성 · 미검증 (승인 표기 없음)' };
  const s = String(value ?? '').toUpperCase();
  if (/HOLD/.test(s)) return { value: value ?? null, level: 'hold', label: 'HOLD — 승인된 연구 아님' };
  if (/CANDIDATE|REVIEW/.test(s)) return { value: value ?? null, level: 'candidate', label: '후보 · 검토 전용 — 승인된 대표 연구 아님' };
  if (/VERIFY|DRAFT/.test(s) || !s) return { value: value ?? null, level: 'verify', label: s ? '단계 승인 · 검증 필요' : '승인 표기 없음 — 검증 필요' };
  return { value: value ?? null, level: 'source-recorded', label: `원본 표기: ${value}` };
}

const refKey = (r: JbcRef) => `${String(canonIndex(r.book)).padStart(3, '0')}:${String(r.chapter).padStart(4, '0')}:${String(r.verse ?? 0).padStart(4, '0')}`;
export const cmpRef = (a: JbcRef, b: JbcRef) => refKey(a).localeCompare(refKey(b));
const inScope = (r: JbcRef, from: JbcRef, to: JbcRef) => {
  const k = refKey({ ...r, verse: r.verse ?? 0 });
  // 장 단위 참조(절 없음)는 그 장이 범위에 걸치면 포함
  const lo = refKey({ ...from, verse: r.verse == null ? 0 : from.verse ?? 0 });
  const hi = refKey({ ...to, verse: to.verse ?? 9999 });
  return k >= lo && k <= hi;
};

export function buildJbc(x: JbcInput): JbcDoc {
  const { from, to } = x.scope;
  const pick = x.scope.kind === 'notes' ? new Set(x.scope.noteIds ?? []) : null;
  const book = x.books.find((b) => b.id === from.book);
  const holds: JbcDoc['holds'] = [];
  const scripture: JbcScriptureVerse[] = [];
  if (x.include.scripture)
    for (const c of [...x.chapters].sort((a, b) => cmpRef({ book: a.book, chapter: a.chapter }, { book: b.book, chapter: b.chapter })))
      for (const v of c.verses) {
        const r = { book: c.book, chapter: c.chapter, verse: v.v };
        if (pick || inScope(r, from, to)) scripture.push({ ...r, text: v.t });
      }

  const annotations: JbcAnnotation[] = x.include.annotations && !pick
    ? x.notes
        .filter((n) => inScope({ book: n.book, chapter: n.chapter, verse: n.verse }, from, to) && n.text.trim())
        .map((n) => ({ id: `note/${n.id}`, kind: 'personal' as const, ref: { book: n.book, chapter: n.chapter, verse: n.verse }, text: n.text, color: n.color, createdAt: n.createdAt, updatedAt: n.updatedAt }))
        .sort((a, b) => cmpRef(a.ref, b.ref) || a.createdAt.localeCompare(b.createdAt))
    : [];

  const references: JbcReference[] = [];
  const refIds = new Map<string, string>();
  const research: JbcResearch[] = [];
  if (x.include.research)
    for (const s of x.studies) {
      const refs = (s.refs ?? []).map((r) => ({ book: r.book, chapter: r.chapter, verse: r.verse }));
      const anchor: JbcRef = refs.length ? [...refs].sort(cmpRef)[0] : { book: s.book, chapter: s.chapter };
      // 장 단위 연구(연결 절 없음)는 장 · 권 단위 내보내기에만 — 절 범위만 고르면 넣지 않는다
      if (pick ? !pick.has(s.id) : !(refs.length ? refs.some((r) => inScope(r, from, to)) : from.verse == null && inScope(anchor, from, to))) continue;
      const myRefs: string[] = [];
      if (x.include.references)
        for (const src of s.sources ?? []) {
          const key = `${src.resourceId}|${src.page ?? ''}|${src.locator ?? ''}|${src.text}`;
          let id = refIds.get(key);
          if (!id) {
            id = `ref-${references.length + 1}`;
            refIds.set(key, id);
            references.push({
              id, author: src.author, title: src.title, publisher: src.publisher, year: src.year, edition: src.edition,
              page: src.printed || (src.page != null ? String(src.page) : undefined), quote: src.text, source: `library/${src.resourceId}${src.locator ? `#${src.locator}` : ''}`,
              rights: 'unknown',
            });
          }
          myRefs.push(id);
        }
      research.push({
        id: `study/${s.id}`, kind: 'study', title: s.title.trim() || '제목 없는 연구 노트', refs, chapters: refs.length ? [] : [{ book: s.book, chapter: s.chapter }], anchor,
        rangeLabel: refs.length ? x.refLabel(s.refs!) : `${x.books.find((b) => b.id === s.book)?.name ?? s.book} ${s.chapter}장`,
        markdown: s.markdown, lost: s.lost, tags: s.tags ?? [], categories: [], approval: approvalOf(null, true), references: myRefs, assets: s.assets,
        source: { app: 'BibleNote', id: `study/${s.id}`, sha256: s.sha256 }, createdAt: s.createdAt, updatedAt: s.updatedAt,
      });
    }
  if (x.include.worbs && !pick)
    for (const w of x.worbs) {
      const hit = w.refs.length ? w.refs.some((r) => inScope(r, from, to)) : from.verse == null && w.chapters.some((c) => inScope(c, from, to));
      if (!hit) continue;
      research.push({
        id: `library/${w.id}`, kind: 'worbs', title: w.title, refs: w.refs, chapters: w.chapters, anchor: w.anchor, rangeLabel: w.rangeLabel,
        markdown: w.markdown, lost: [], tags: w.tags, categories: [], approval: approvalOf(w.authority, false), rights: w.rights, references: [], assets: [],
        source: { app: 'BibleNote', id: `library/${w.id}`, sha256: w.sha256 }, createdAt: w.importedAt, updatedAt: w.updatedAt,
      });
    }
  research.sort((a, b) => cmpRef(a.anchor, b.anchor) || (a.refs.length ? 1 : 0) - (b.refs.length ? 1 : 0) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  const crossReferences: JbcCrossRef[] = x.include.crossReferences && !pick ? x.links.map((l) => ({ id: `xref/${l.id}`, kind: 'personal' as const, from: l.from, ...(l.fromRef ? { fromRef: l.fromRef } : {}), to: l.to, relation: l.relation, note: l.note, research: l.research ? `study/${l.research}` : undefined })) : [];

  const withOrig = !!(x.include.originalText && x.original && scripture.length);
  const inScripture = new Set(scripture.map((v) => `${v.book} ${v.chapter}:${v.verse}`));
  const withReading = withOrig && !!x.include.readingAid && !!x.original?.readingSystems;
  const originalText = withOrig ? x.original!.verses.filter((v) => inScripture.has(`${v.book} ${v.chapter}:${v.verse}`)).sort(cmpRef) : [];
  if (!withOrig) holds.push({ code: 'ORIGINAL_TEXT', text: '원어(히브리어 · 헬라어) 본문은 이번 내보내기에 넣지 않았습니다 (내보내기에서 원어 본문을 고르면 OSHB · TAGNT 본문이 들어갑니다). 연구 원고 안의 원어는 그대로 보존됩니다.' });
  else {
    holds.push({ code: 'TRANSLATION', text: '사역: 연구자가 작성한 사역 자료가 BibleNote 에 없어 비워 둡니다 (자동으로 만들지 않음).' });
    holds.push({ code: 'ORIGINAL_SCHOLARLY_BASIS', text: '원어 본문은 앱 원어 자료(구약 OSHB · 신약 STEPBible TAGNT)입니다. WORBS 전문 연구의 학술 기준 판본(BHS · NA28)과 다르며 그 기준을 바꾸지 않습니다.' });
    const nh = originalText.filter((v) => v.status === 'hold');
    const nv = originalText.reduce((a, v) => a + (v.reading?.verify ?? 0), 0);
    if (withReading && nv) holds.push({ code: 'READING_VERIFY', text: `발음 확인 대상 낱말 ${nv}개: 규칙으로 정할 수 없는 곳(카메츠 하툽 추정 · 쉐와 판정 · 모음 겹침)이라 rs=verify 로 표시했습니다. 한글 발음은 근사 표기입니다.` });
    if (nh.length) holds.push({ code: 'ORIGINAL_VERSE_HOLD', text: `원어 연결 보류 ${nh.length}절: ${nh.map((v) => `${v.chapter}:${v.verse}`).join(', ')} — 장절 대응이 확인되지 않아 잇지 않았습니다.` });
  }
  if (x.include.annotations) holds.push({ code: 'MEDITATION', text: '묵상 기록은 BibleNote 에 별도 유형이 없어 비워 둡니다 (개인 필기는 annotations 에 personal 로 들어갑니다).' });
  if (!x.studies.length && !x.worbs.length) holds.push({ code: 'NO_RESEARCH', text: '이 범위에 연결된 연구가 없습니다.' });

  return {
    format: JBC_FORMAT, schemaVersion: withReading ? JBC_SCHEMA_VERSION_READING : withOrig ? JBC_SCHEMA_VERSION_ORIGINAL : JBC_SCHEMA_VERSION, documentId: x.documentId, title: x.title, author: x.author,
    bibleBookId: from.book, bibleBookName: book?.name ?? from.book,
    books: x.books.filter((b) => canonIndex(b.id) >= canonIndex(from.book) && canonIndex(b.id) <= canonIndex(to.book)).sort((a, b) => canonIndex(a.id) - canonIndex(b.id)),
    bibleTranslation: x.translation, chapterRange: { from, to }, scope: { kind: x.scope.kind, label: x.scope.label }, include: x.include,
    createdAt: x.now, exportedAt: x.now, sourceApplication: 'BibleNote', sourceVersion: x.sourceVersion,
    copyright: `성경 본문: ${x.translation.copyright} · 연구 · 주석: © ${x.author || '연구자'}`,
    license: '개인 연구 · 검토용 (외부 공개 · 배포 전 권리 확인 필요)',
    scripture, annotations, research, crossReferences, references, holds, extensions: {},
    ...(withOrig ? { originalText, editions: x.original!.editions.filter((e) => originalText.some((v) => v.corpus === e.id)) } : {}),
    ...(withReading ? { readingSystems: x.original!.readingSystems } : {}),
  };
}

// ── 검증 ─────────────────────────────────────────────────────────
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const isRef = (r: unknown, needVerse = false): r is JbcRef => {
  const o = r as JbcRef;
  return !!o && typeof o === 'object' && canonIndex(o.book) < 66 && Number.isInteger(o.chapter) && o.chapter >= 1 && (o.verse == null ? !needVerse : Number.isInteger(o.verse) && o.verse >= 1);
};
/** 규격 검사 — 오류 목록(빈 배열이면 통과). 손상 · 중복 · 잘못된 장절 연결 · 알 수 없는 형식을 잡는다 */
export function validateJbc(d: unknown): string[] {
  const e: string[] = [];
  const o = d as JbcDoc;
  if (!o || typeof o !== 'object') return ['JSON 객체가 아닙니다'];
  if (o.format !== JBC_FORMAT) e.push(`format 이 ${JBC_FORMAT} 이 아닙니다`);
  if (!/^1\.\d+\.\d+$/.test(String(o.schemaVersion))) e.push(`지원하지 않는 schemaVersion: ${o.schemaVersion}`);
  for (const k of ['documentId', 'title', 'bibleBookId', 'bibleBookName', 'sourceApplication', 'sourceVersion', 'copyright', 'license'] as const) if (typeof o[k] !== 'string' || !o[k]) e.push(`${k} 누락`);
  for (const k of ['createdAt', 'exportedAt'] as const) if (!ISO.test(String(o[k]))) e.push(`${k} 형식 오류`);
  if (canonIndex(o.bibleBookId) >= 66) e.push(`알 수 없는 성경 권 ID: ${o.bibleBookId}`);
  if (!o.bibleTranslation || typeof o.bibleTranslation.id !== 'string') e.push('bibleTranslation 누락');
  if (!o.chapterRange || !isRef(o.chapterRange.from) || !isRef(o.chapterRange.to) || cmpRef(o.chapterRange.from, o.chapterRange.to) > 0) e.push('chapterRange 오류');
  for (const k of ['scripture', 'annotations', 'research', 'crossReferences', 'references', 'holds'] as const) if (!Array.isArray(o[k])) e.push(`${k} 배열 누락`);
  if (e.length) return e;
  const seenV = new Set<string>();
  let prev: JbcRef | null = null;
  for (const v of o.scripture) {
    if (!isRef(v, true) || typeof v.text !== 'string') { e.push(`성경 본문 항목 오류: ${JSON.stringify(v).slice(0, 80)}`); continue; }
    const k = `${v.book} ${v.chapter}:${v.verse}`;
    if (seenV.has(k)) e.push(`성경 본문 중복: ${k}`);
    seenV.add(k);
    if (prev && cmpRef(prev, v) > 0) e.push(`성경 본문 순서 오류: ${k}`);
    prev = v;
  }
  const ids = new Set<string>();
  const uniq = (id: string, what: string) => { if (typeof id !== 'string' || !id) e.push(`${what} id 누락`); else if (ids.has(id)) e.push(`중복 id: ${id}`); else ids.add(id); };
  for (const a of o.annotations) {
    uniq(a.id, '주석');
    if (!isRef(a.ref, true)) e.push(`주석 장절 오류: ${a.id}`);
    else if (o.scripture.length && !seenV.has(`${a.ref.book} ${a.ref.chapter}:${a.ref.verse}`)) e.push(`주석이 내보낸 본문에 없는 절을 가리킵니다: ${a.id}`);
    if (typeof a.text !== 'string') e.push(`주석 본문 누락: ${a.id}`);
  }
  const refIds = new Set(o.references.map((r) => r.id));
  for (const r of o.research) {
    uniq(r.id, '연구');
    if (!['study', 'worbs'].includes(r.kind)) e.push(`알 수 없는 연구 유형: ${r.id}`);
    if (!isRef(r.anchor)) e.push(`연구 기준 장절 오류: ${r.id}`);
    if (!Array.isArray(r.refs) || r.refs.some((x) => !isRef(x, true))) e.push(`연구 연결 절 오류: ${r.id}`);
    if (!r.refs?.length && !r.chapters?.length) e.push(`연구 연결 없음: ${r.id}`);
    if (typeof r.markdown !== 'string') e.push(`연구 본문 누락: ${r.id}`);
    if (!r.approval || !['personal-unverified', 'source-recorded', 'hold', 'candidate', 'verify'].includes(r.approval.level)) e.push(`승인 상태 오류: ${r.id}`);
    if (r.kind === 'study' && r.approval?.level !== 'personal-unverified') e.push(`개인 연구에 승인 표기: ${r.id}`);
    if (r.approval?.level === 'hold' && !/HOLD/i.test(String(r.approval.value))) e.push(`HOLD 표기 불일치: ${r.id}`);
    if (!/^[0-9a-f]{64}$/.test(r.source?.sha256 ?? '')) e.push(`원본 지문 누락: ${r.id}`);
    for (const x of r.references ?? []) if (!refIds.has(x)) e.push(`없는 참고문헌을 가리킵니다: ${r.id} → ${x}`);
  }
  if (o.originalText !== undefined) {
    if (!Array.isArray(o.originalText)) e.push('originalText 배열 아님');
    else {
      const eds = new Set((o.editions ?? []).map((x) => x.id));
      const seenO = new Set<string>();
      for (const v of o.originalText) {
        const k = `${v.book} ${v.chapter}:${v.verse}`;
        if (!isRef(v, true)) { e.push(`원어 본문 장절 오류: ${JSON.stringify(v).slice(0, 60)}`); continue; }
        if (seenO.has(k)) e.push(`원어 본문 중복: ${k}`);
        seenO.add(k);
        if (!seenV.has(k)) e.push(`원어 본문이 내보낸 성경 본문에 없는 절을 가리킵니다: ${k}`);
        if (!eds.has(v.corpus)) e.push(`원어 본문 판본 정보 없음: ${v.corpus}`);
        if (!['ok', 'hold', 'absent'].includes(v.status)) e.push(`원어 본문 상태 오류: ${k}`);
        if (v.status === 'ok' && !v.text) e.push(`원어 본문 비어 있음: ${k}`);
        if (v.status !== 'ok' && v.text) e.push(`보류한 절에 원어 본문이 있음: ${k}`);
      }
      for (const x of o.editions ?? []) if (!x.license || !x.attribution || !x.source) e.push(`원어 판본 권리 표기 누락: ${x.id}`);
      if (!/^1\.([1-9]\d*)\.\d+$/.test(String(o.schemaVersion))) e.push('원어 본문이 있으면 schemaVersion 1.1 이상');
      const hasReading = o.originalText.some((v) => v.reading || v.words?.some((w) => w.ko !== undefined || w.translit !== undefined));
      if (hasReading) {
        if (!/^1\.([2-9]|\d{2,})\.\d+$/.test(String(o.schemaVersion))) e.push('원어 읽기 도움이 있으면 schemaVersion 1.2 이상');
        if (!o.readingSystems?.some((r) => r.language === 'hbo' || r.language === 'grc')) e.push('원어 읽기 도움의 규칙 판(readingSystems) 누락');
        for (const v of o.originalText) for (const w of v.words ?? []) if (w.rs && !['ok', 'verify', 'ketiv', 'divine-name'].includes(w.rs)) e.push(`발음 판정 값 오류: ${v.book} ${v.chapter}:${v.verse}`);
      }
    }
  }
  for (const x of o.crossReferences) uniq(x.id, '관주');
  for (const x of o.references) { uniq(x.id, '참고문헌'); if (!x.title) e.push(`참고문헌 제목 누락: ${x.id}`); }
  return e;
}

// ── 구조화 Markdown (Paper Atelier 원고로 책 만들기 · 일반 Markdown 도구 공용) ─────────────
const fence = (s: string) => s.replace(/\r\n?/g, '\n').trim();
export function manuscriptMd(d: JbcDoc): string {
  const nameOf = (b: string) => d.books.find((x) => x.id === b)?.name ?? b;
  const out: string[] = [];
  out.push('---', `jbc: ${d.schemaVersion}`, `documentId: ${d.documentId}`, `translation: ${d.bibleTranslation.name}`, `range: ${d.scope.label}`, `exported: ${d.exportedAt}`, '---', '', `# ${d.title}`, '');
  const chapters = new Map<string, { book: string; chapter: number }>();
  for (const v of d.scripture) chapters.set(`${v.book}:${v.chapter}`, { book: v.book, chapter: v.chapter });
  for (const r of d.research) chapters.set(`${r.anchor.book}:${r.anchor.chapter}`, { book: r.anchor.book, chapter: r.anchor.chapter });
  for (const a of d.annotations) chapters.set(`${a.ref.book}:${a.ref.chapter}`, { book: a.ref.book, chapter: a.ref.chapter });
  const placed = new Set<string>();
  const research = (r: JbcResearch) => {
    placed.add(r.id);
    out.push(`### ${r.title}`, '', `*${r.rangeLabel} · ${r.kind === 'worbs' ? 'WORBS' : '개인 연구'} · ${r.approval.label}*`, '');
    // 원본 제목 단계를 한 단계 아래로 (### 아래에 오도록) — 내용은 그대로
    out.push(fence(r.markdown).replace(/^(#{1,4}) /gm, (_m, h: string) => `${'#'.repeat(Math.min(6, h.length + 3))} `), '');
  };
  for (const c of [...chapters.values()].sort(cmpRef)) {
    out.push(`# ${nameOf(c.book)} ${c.chapter}장`, '');
    for (const r of d.research.filter((r) => !r.refs.length && r.anchor.book === c.book && r.anchor.chapter === c.chapter && r.anchor.verse == null)) research(r);
    const verses = d.scripture.filter((v) => v.book === c.book && v.chapter === c.chapter);
    const vs = verses.length ? verses.map((v) => v.verse) : [...new Set([...d.annotations.filter((a) => a.ref.book === c.book && a.ref.chapter === c.chapter).map((a) => a.ref.verse), ...d.research.filter((r) => r.anchor.book === c.book && r.anchor.chapter === c.chapter && r.anchor.verse != null).map((r) => r.anchor.verse!)])].sort((a, b) => a - b);
    for (const n of vs) {
      const v = verses.find((x) => x.verse === n);
      if (v) out.push(`> **${n}** ${v.text}`, '');
      for (const a of d.annotations.filter((a) => a.ref.book === c.book && a.ref.chapter === c.chapter && a.ref.verse === n)) out.push(`- 개인 주석 (${c.chapter}:${n}): ${a.text.replace(/\n+/g, ' ')}`);
      if (d.annotations.some((a) => a.ref.book === c.book && a.ref.chapter === c.chapter && a.ref.verse === n)) out.push('');
      for (const r of d.research.filter((r) => !placed.has(r.id) && r.anchor.book === c.book && r.anchor.chapter === c.chapter && r.anchor.verse === n)) research(r);
    }
  }
  if (d.crossReferences.length) {
    out.push('# 관주', '', '| 기준 본문 | 연결 본문 | 관계 | 설명 |', '|---|---|---|---|');
    for (const x of d.crossReferences) out.push(`| ${x.from} | ${x.to.join(', ')} | ${x.relation ?? ''} | ${(x.note ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ')} |`);
    out.push('');
  }
  if (d.references.length) {
    out.push('# 참고문헌', '');
    for (const r of d.references) out.push(`- ${[r.author, `『${r.title}』`, r.publisher, r.year, r.page ? `${r.page}쪽` : ''].filter(Boolean).join(', ')}`);
    out.push('');
  }
  return out.join('\n');
}
