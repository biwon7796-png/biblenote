/**
 * 설교 준비 — 데이터 모델과 순수 함수.
 *
 * 데이터는 서로 독립적이다:
 *   성경 본문(읽기 전용) · 연구 노트(studyNotes) · 설교 프로젝트(Sermon: 자료·개요·원고를 한 기록에)
 * 설교 자료는 연구 노트를 ‘참조’(studyId)하고, 담을 때의 내용을 ‘발췌본’(excerpt)으로 따로 가진다.
 * → 연구 원본을 고쳐도 설교는 바뀌지 않고, 설교를 고쳐도 연구 원본은 바뀌지 않는다. 원본이 지워지면 ‘원본 연결 끊김’ 으로 표시한다.
 */
import type { StudyNote, VerseRef } from '../types';
import { normalizeRefs, refKey } from '../lib/refs';

export type SermonStatus = 'draft' | 'written' | 'preached';
export const STATUS_LABEL: Record<SermonStatus, string> = { draft: '준비 중', written: '작성 완료', preached: '설교 완료' };

export const MATERIAL_TYPES = [
  { key: 'text', label: '본문 연구' },
  { key: 'original', label: '원어 연구' },
  { key: 'structure', label: '문학 구조' },
  { key: 'history', label: '역사적 배경' },
  { key: 'theology', label: '신학적 통찰' },
  { key: 'verse', label: '관련 성구' },
  { key: 'illustration', label: '예화' },
  { key: 'application', label: '목회적 적용' },
  { key: 'sermon', label: '과거 설교' },
  { key: 'memo', label: '자유 메모' },
] as const;
export type MaterialType = (typeof MATERIAL_TYPES)[number]['key'];
export const typeLabel = (t: string) => MATERIAL_TYPES.find((m) => m.key === t)?.label ?? '자유 메모';

/** 자료의 출처 — 원본은 id 로 참조만 한다 */
export type MaterialSource =
  | { kind: 'study'; studyId: string; title: string; refs: VerseRef[]; at: string }
  | { kind: 'verse'; refs: VerseRef[] }
  | { kind: 'sermon'; sermonId: string; title: string; at: string }
  /** 연구 서재 자료 (원본 자료 id · 원본 안의 위치) */
  | { kind: 'library'; resourceId: string; title: string; locator?: string; at: string }
  /** 아이디어 노트 (예전 앱은 이 출처를 모르므로 자료 글만 남기고 출처 표시는 뺀다) */
  | { kind: 'idea'; ideaId: string; title: string; at: string };

export interface Material {
  id: string;
  type: MaterialType;
  title: string;
  /** 설교용 발췌본(일반 텍스트) — 원본과 별개로 고칠 수 있다 */
  excerpt: string;
  /** 설교 활용 메모 */
  note: string;
  source?: MaterialSource;
  createdAt: string;
}

export interface OutlineBlock {
  id: string;
  label: string;
  title: string;
  body: string;
  color: string;
  collapsed?: boolean;
  /** 이 구성에 연결한 자료 id */
  materialIds: string[];
}

export interface Sermon {
  id: string;
  translationId: string;
  title: string;
  mainRefs: VerseRef[];
  relatedRefs: VerseRef[];
  date: string; // YYYY-MM-DD, 비워 둘 수 있음
  service: string;
  audience: string;
  status: SermonStatus;
  favorite: boolean;
  tags: string[];
  message: string;
  materials: Material[];
  outline: OutlineBlock[];
  /** 원고: 정제한 HTML + 일반 텍스트(글자 수·검색·예전 앱 대비) */
  manuscript: { rich: string; body: string };
  /** 말하는 속도(분당 글자 수) — 예상 설교 시간 추정에만 쓴다 */
  pace: number;
  /** 강단 보기: 마지막 읽은 위치와 읽기 설정 */
  pulpit: { block: number; fontSize: number; lineHeight: number; dark: boolean };
  createdAt: string;
  updatedAt: string;
}

export const SERVICES = ['주일예배', '주일오후예배', '수요예배', '금요기도회', '새벽기도회', '특별예배', '기타'];
/** 개요 블록 색 — 연구 색과 같은 파스텔 계열 */
export const BLOCK_COLORS = ['#8DB0DC', '#9BC88E', '#B39CD9', '#E3AE78', '#D896A6', '#7FBDB4', '#D2BA62', '#98A4BE'];
export const DEFAULT_PACE = 280;

/** 선택 가능한 초기 구성 (강제하지 않음) */
export const TEMPLATE = ['서론', '본론 1', '본론 2', '본론 3', '적용', '결론'];

export function newSermon({ now, ...init }: Partial<Sermon> & { id: string; translationId: string; now: string }): Sermon {
  return {
    title: '',
    mainRefs: [],
    relatedRefs: [],
    date: '',
    service: '주일예배',
    audience: '',
    status: 'draft',
    favorite: false,
    tags: [],
    message: '',
    materials: [],
    outline: [],
    manuscript: { rich: '', body: '' },
    pace: DEFAULT_PACE,
    pulpit: { block: 0, fontSize: 30, lineHeight: 1.7, dark: false },
    createdAt: now,
    updatedAt: now,
    ...init,
  };
}

/** 저장된 기록을 현재 형식으로 (빠진 필드는 기본값) — 예전·조작된 백업 대비 */
export function normalizeSermon(x: Partial<Sermon> & { id: string }): Sermon {
  const s = newSermon({ id: x.id, translationId: typeof x.translationId === 'string' ? x.translationId : 'krv', now: typeof x.createdAt === 'string' ? x.createdAt : new Date(0).toISOString() });
  const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
  const status: SermonStatus = x.status === 'written' || x.status === 'preached' ? x.status : 'draft';
  return {
    ...s,
    title: str(x.title, 300),
    mainRefs: normalizeRefs(Array.isArray(x.mainRefs) ? x.mainRefs : []),
    relatedRefs: normalizeRefs(Array.isArray(x.relatedRefs) ? x.relatedRefs : []),
    date: /^\d{4}-\d{2}-\d{2}$/.test(str(x.date, 10)) ? str(x.date, 10) : '',
    service: str(x.service, 40),
    audience: str(x.audience, 100),
    status,
    favorite: x.favorite === true,
    tags: Array.isArray(x.tags) ? [...new Set(x.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim().slice(0, 40)).filter(Boolean))] : [],
    message: str(x.message, 2000),
    materials: Array.isArray(x.materials) ? x.materials.filter((m) => m && typeof m.id === 'string').map(normalizeMaterial) : [],
    outline: Array.isArray(x.outline)
      ? x.outline.filter((b) => b && typeof b.id === 'string').map((b) => ({
          id: b.id.slice(0, 64),
          label: str(b.label, 60),
          title: str(b.title, 300),
          body: str(b.body, 20000),
          color: BLOCK_COLORS.includes(b.color) ? b.color : BLOCK_COLORS[0],
          collapsed: b.collapsed === true,
          materialIds: Array.isArray(b.materialIds) ? b.materialIds.filter((i): i is string => typeof i === 'string') : [],
        }))
      : [],
    manuscript: { rich: str(x.manuscript?.rich, 2_000_000), body: str(x.manuscript?.body, 1_000_000) },
    pace: Number.isFinite(x.pace) && x.pace! >= 60 && x.pace! <= 1000 ? Math.round(x.pace!) : DEFAULT_PACE,
    pulpit: {
      block: Number.isInteger(x.pulpit?.block) && x.pulpit!.block >= 0 ? x.pulpit!.block : 0,
      fontSize: Number.isFinite(x.pulpit?.fontSize) ? Math.min(64, Math.max(18, x.pulpit!.fontSize)) : 30,
      lineHeight: Number.isFinite(x.pulpit?.lineHeight) ? Math.min(2.6, Math.max(1.3, x.pulpit!.lineHeight)) : 1.7,
      dark: x.pulpit?.dark === true,
    },
    createdAt: str(x.createdAt, 40) || s.createdAt,
    updatedAt: str(x.updatedAt, 40) || s.updatedAt,
  };
}
function normalizeMaterial(m: Material): Material {
  const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
  const src = m.source;
  let source: MaterialSource | undefined;
  if (src?.kind === 'study' && typeof src.studyId === 'string') source = { kind: 'study', studyId: src.studyId.slice(0, 64), title: str(src.title, 300), refs: normalizeRefs(Array.isArray(src.refs) ? src.refs : []), at: str(src.at, 40) };
  else if (src?.kind === 'verse' && Array.isArray(src.refs)) source = { kind: 'verse', refs: normalizeRefs(src.refs) };
  else if (src?.kind === 'sermon' && typeof src.sermonId === 'string') source = { kind: 'sermon', sermonId: src.sermonId.slice(0, 64), title: str(src.title, 300), at: str(src.at, 40) };
  else if (src?.kind === 'idea' && typeof src.ideaId === 'string') source = { kind: 'idea', ideaId: src.ideaId.slice(0, 64), title: str(src.title, 300), at: str(src.at, 40) };
  else if (src?.kind === 'library' && typeof src.resourceId === 'string') source = { kind: 'library', resourceId: src.resourceId.slice(0, 64), title: str(src.title, 300), locator: str(src.locator, 200) || undefined, at: str(src.at, 40) };
  return {
    id: m.id.slice(0, 64),
    type: (MATERIAL_TYPES.some((t) => t.key === m.type) ? m.type : 'memo') as MaterialType,
    title: str(m.title, 300),
    excerpt: str(m.excerpt, 50000),
    note: str(m.note, 5000),
    ...(source ? { source } : {}),
    createdAt: str(m.createdAt, 40),
  };
}

/** 두 절 묶음이 겹치는가 */
const overlap = (a: VerseRef[], b: VerseRef[]) => {
  const s = new Set(a.map(refKey));
  return b.some((r) => s.has(refKey(r)));
};
const chaptersOf = (refs: VerseRef[]) => new Set(refs.map((r) => `${r.book}:${r.chapter}`));

/**
 * 설교 주본문·관련 본문으로 연구 자산 찾기.
 * 같은 절·일부 겹침(겹친 절 수 많은 순) → 그 장의 장 단위 연구 → 관련 본문 연구
 */
export function relatedStudies(s: Pick<Sermon, 'mainRefs' | 'relatedRefs' | 'translationId'>, all: StudyNote[]) {
  const main = s.mainRefs;
  const rel = s.relatedRefs;
  const mainCh = chaptersOf(main);
  const relCh = chaptersOf(rel);
  const out: { note: StudyNote; why: 'overlap' | 'chapter' | 'related'; score: number }[] = [];
  for (const n of all) {
    if (n.translationId !== s.translationId) continue;
    if (n.refs?.length) {
      if (main.length && overlap(n.refs, main)) out.push({ note: n, why: 'overlap', score: n.refs.filter((r) => main.some((m) => refKey(m) === refKey(r))).length });
      else if (rel.length && overlap(n.refs, rel)) out.push({ note: n, why: 'related', score: 0 });
    } else if (mainCh.has(`${n.book}:${n.chapter}`)) out.push({ note: n, why: 'chapter', score: 0 });
    else if (relCh.has(`${n.book}:${n.chapter}`)) out.push({ note: n, why: 'related', score: 0 });
  }
  const rank = { overlap: 0, chapter: 1, related: 2 };
  return out.sort((a, b) => rank[a.why] - rank[b.why] || b.score - a.score || a.note.createdAt.localeCompare(b.note.createdAt));
}

/** 같은 본문으로 쓴 다른 설교 */
export const pastSermons = (s: Sermon, all: Sermon[]) =>
  all.filter((x) => x.id !== s.id && s.mainRefs.length && x.mainRefs.length && (overlap(x.mainRefs, s.mainRefs) || [...chaptersOf(x.mainRefs)].some((c) => chaptersOf(s.mainRefs).has(c))));

/** 이미 담은 같은 출처 자료 (중복 방지) */
export function findDuplicate(s: Sermon, src: MaterialSource): Material | undefined {
  return s.materials.find((m) => {
    const o = m.source;
    if (!o || o.kind !== src.kind) return false;
    if (o.kind === 'study' && src.kind === 'study') return o.studyId === src.studyId;
    if (o.kind === 'sermon' && src.kind === 'sermon') return o.sermonId === src.sermonId;
    if (o.kind === 'idea' && src.kind === 'idea') return o.ideaId === src.ideaId;
    if (o.kind === 'library' && src.kind === 'library') return o.resourceId === src.resourceId && (o.locator ?? '') === (src.locator ?? '');
    if (o.kind === 'verse' && src.kind === 'verse') return o.refs.map(refKey).join() === src.refs.map(refKey).join();
    return false;
  });
}

/** 글자 수(공백 제외)와 예상 설교 시간(분) */
export function manuscriptStats(body: string, pace: number) {
  const chars = body.replace(/\s/g, '').length;
  return { chars, minutes: chars ? Math.max(0.5, Math.round((chars / Math.max(60, pace)) * 2) / 2) : 0 };
}

/** 검색용 한 줄 (제목·원고·본문 표기·날짜·예배·태그·상태·활용한 연구) */
export function searchText(s: Sermon, refLabel: string) {
  return [s.title, s.manuscript.body, refLabel, s.date, s.service, s.audience, s.message, s.tags.join(' '), STATUS_LABEL[s.status], ...s.materials.map((m) => `${m.title} ${m.source?.kind === 'study' ? m.source.title : ''}`)]
    .join('\n')
    .toLowerCase();
}

/** 일반 텍스트 → 원고 HTML 조각 (문단마다 <p>) */
export const plainToHtml = (t: string) =>
  t
    .split('\n')
    .map((l) => `<p dir="auto">${l.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)}</p>`)
    .join('');
/** HTML → 일반 텍스트 (블록마다 줄) */
export function htmlToPlain(html: string): string {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const lines: string[] = [];
  d.body.querySelectorAll('p, h1, h2, h3, li').forEach((b) => {
    if (b.closest('aside')) return;
    if (b.tagName === 'P' && b.parentElement?.tagName === 'LI') return;
    lines.push(b.textContent ?? '');
  });
  return lines.join('\n');
}
