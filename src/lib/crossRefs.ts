/**
 * 관주 조회 (BN-PCR-001) — 공개 관주 · 개인 관주 · 역관주 · 연구 관주를 한 목록으로 합친다.
 *
 *  - 기본 관주: public/xrefs/<BOOK>.json (scripts/build-xrefs.mjs 가 CrossReferences.org CC BY 4.0 자료에서 만든 책별 색인).
 *    책 단위로 처음 필요할 때 한 번만 받아 메모리에 둔다 (서비스 워커가 미리 저장하므로 오프라인에서도 열린다).
 *  - 개인 관주: 기존 ‘관련 본문 연결’(passageLinks.ts · meta 'xref:') 을 그대로 쓴다 — 새 저장 구조 없음.
 *  - 역관주: 개인 관주 가운데 이 구절을 ‘연결 본문’ 으로 가리키는 것.
 *  - 연구 관주: 이 구절에 연결된 연구 노트가 함께 연결한 다른 본문.
 * 같은 본문이 여러 출처에서 나오면 한 줄로 합치고 출처만 모은다.
 */
import type { ScriptureRange } from '../library/model';
import type { PassageLink } from './passageLinks';

/** library/model 의 rangeHitsVerse 와 같은 판정 (이 모듈은 브라우저 없이 시험하므로 값 import 를 두지 않는다) */
function rangeHitsVerse(r: ScriptureRange, book: string, chapter: number, verse: number) {
  if (r.book !== book) return false;
  if (r.c1 == null) return true;
  const c2 = r.c2 ?? r.c1;
  if (chapter < r.c1 || chapter > c2) return false;
  const from = chapter === r.c1 && r.v1 != null ? r.v1 : 1;
  const end = r.v2 ?? (r.c2 == null ? r.v1 : undefined);
  const to = chapter === (r.c2 ?? r.c1) && end != null ? end : Infinity;
  return verse >= from && verse <= to;
}
const rangeKey = (r: ScriptureRange) => `${r.book}:${r.c1 ?? ''}:${r.v1 ?? ''}:${r.c2 ?? ''}:${r.v2 ?? ''}`;

export type XrefKind = 'base' | 'personal' | 'reverse' | 'research';
export interface XrefItem {
  range: ScriptureRange;
  kinds: XrefKind[];
  /** 개인 관주·역관주 기록 id */
  linkIds: string[];
  /** 연구 관주의 연구 노트 id */
  noteIds: string[];
  /** 개인 관주의 연결 이유 */
  reason?: string;
}
/** 책 하나의 기본 관주 — ‘장:절’ → 공백으로 나눈 관주 id (‘PRO.8.22-24’) */
type BookRefs = Record<string, string>;

const cache = new Map<string, Promise<BookRefs>>();
const base = () => `${import.meta.env?.BASE_URL ?? '/'}xrefs`;

/** 책의 기본 관주를 (한 번만) 받는다. 받지 못하면 빈 색인 — 화면은 개인 관주만으로 그대로 쓴다 */
export function loadXrefBook(book: string): Promise<BookRefs> {
  let p = cache.get(book);
  if (!p) {
    p = fetch(`${base()}/${book}.json`)
      .then((r) => (r.ok ? r.json() : { refs: {} }))
      .then((j: { refs?: BookRefs }) => j.refs ?? {})
      .catch(() => {
        cache.delete(book); // 연결이 돌아오면 다시 받는다
        return {};
      });
    cache.set(book, p);
  }
  return p;
}
export interface XrefMeta {
  name: string;
  source: string;
  commit: string;
  license: string;
  licenseUrl: string;
  attribution: string;
  stats: Record<string, number>;
}
let metaP: Promise<XrefMeta | null> | null = null;
export const loadXrefMeta = () => (metaP ??= fetch(`${base()}/meta.json`).then((r) => (r.ok ? r.json() : null)).catch(() => ((metaP = null), null)));

/** ‘PRO.8.22-24’ → 범위 */
export function parseXrefId(id: string): ScriptureRange | null {
  const m = /^([1-3A-Z]{3})\.(\d+)\.(\d+)(?:-(\d+))?$/.exec(id);
  if (!m) return null;
  const c = +m[2];
  return { book: m[1], c1: c, v1: +m[3], c2: c, v2: m[4] ? +m[4] : +m[3] };
}
export const baseRefsOf = (refs: BookRefs, chapter: number, verse: number): ScriptureRange[] =>
  (refs[`${chapter}:${verse}`] ?? '')
    .split(' ')
    .map(parseXrefId)
    .filter((x): x is ScriptureRange => !!x);

/** 같은 본문인지 (구절 단위로 정규화한 열쇠) */
const keyOf = (r: ScriptureRange) => rangeKey({ book: r.book, c1: r.c1, v1: r.v1, c2: r.c2 ?? r.c1, v2: r.v2 ?? r.v1 });

export interface ResearchRef {
  noteId: string;
  refs: { book: string; chapter: number; verse: number }[];
}

/**
 * 한 구절의 관주 목록. 순서: 개인 관주 → 연구 관주 → 역관주 → 기본 관주(원본 순서).
 * 같은 본문은 한 줄로 합치고 kinds 에 출처를 모은다. 자기 자신(같은 구절)은 넣지 않는다.
 */
export function mergeXrefs(o: { book: string; chapter: number; verse: number; base: ScriptureRange[]; links: PassageLink[]; research?: ResearchRef[] }): XrefItem[] {
  const out = new Map<string, XrefItem>();
  const self = (r: ScriptureRange) => r.book === o.book && rangeHitsVerse(r, o.book, o.chapter, o.verse) && (r.c1 ?? 0) === (r.c2 ?? r.c1) && (r.v1 === r.v2 || r.v2 === undefined);
  const add = (r: ScriptureRange, kind: XrefKind, extra?: { linkId?: string; noteId?: string; reason?: string }) => {
    if (self(r)) return;
    const k = keyOf(r);
    let it = out.get(k);
    if (!it) out.set(k, (it = { range: r, kinds: [], linkIds: [], noteIds: [] }));
    if (!it.kinds.includes(kind)) it.kinds.push(kind);
    if (extra?.linkId && !it.linkIds.includes(extra.linkId)) it.linkIds.push(extra.linkId);
    if (extra?.noteId && !it.noteIds.includes(extra.noteId)) it.noteIds.push(extra.noteId);
    if (extra?.reason && !it.reason) it.reason = extra.reason;
  };
  for (const l of o.links) {
    if (rangeHitsVerse(l.from, o.book, o.chapter, o.verse)) for (const t of l.to) add(t, 'personal', { linkId: l.id, reason: l.reason });
  }
  for (const n of o.research ?? []) {
    if (!n.refs.some((r) => r.book === o.book && r.chapter === o.chapter && r.verse === o.verse)) continue;
    // 같은 장의 다른 절은 노트의 본문 범위일 뿐이므로 관주로 세지 않는다 — 다른 장·다른 책 본문만
    for (const r of n.refs) if (r.book !== o.book || r.chapter !== o.chapter) add({ book: r.book, c1: r.chapter, v1: r.verse, c2: r.chapter, v2: r.verse }, 'research', { noteId: n.noteId });
  }
  for (const l of o.links) {
    if (l.to.some((t) => rangeHitsVerse(t, o.book, o.chapter, o.verse))) add(l.from, 'reverse', { linkId: l.id, reason: l.reason });
  }
  for (const r of o.base) add(r, 'base');
  return [...out.values()];
}

/** 장 전체의 관주 개수 (절 → 개수) — 본문 관주 표시용 */
export function chapterCounts(o: { book: string; chapter: number; verses: number[]; refs: BookRefs; links: PassageLink[]; research?: ResearchRef[] }): Map<number, number> {
  const m = new Map<number, number>();
  for (const v of o.verses) {
    const n = mergeXrefs({ book: o.book, chapter: o.chapter, verse: v, base: baseRefsOf(o.refs, o.chapter, v), links: o.links, research: o.research }).length;
    if (n) m.set(v, n);
  }
  return m;
}
