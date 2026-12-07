/**
 * 관련 본문 연결 (사용자가 직접 등록한 정경 연결).
 *
 * 왜 따로 두는가: 연구 노트의 다중 본문 연결(refs)은 그대로 정경 연결의 자동 근거로 쓴다. 다만 ‘본문 A 와 B 가 이어진다’ 는 판단만
 * 남기려는 사용자에게 빈 연구 노트를 만들게 하지 않도록, 연결 한 건을 작은 기록으로 둔다 (그래프 DB·색인 없음).
 *
 * 저장: 기존 IndexedDB meta 저장소에 'xref:<id>' (DB 버전 그대로 · 설교·서재와 같은 방식).
 * 백업: JSON 백업의 data.xrefs (예전 앱·예전 백업에는 없고, 예전 앱은 이 칸을 무시한다).
 * 동기화: 클라우드 동기화 대상이 아니다 — 서버 기록 종류를 늘리려면 운영 DB 변경이 필요하므로 이번에는 이 기기 저장 + 백업만.
 * 관계 유형은 사용자의 연구 판단을 적는 꼬리표일 뿐, 앱이 신학적으로 검증한 결과가 아니다.
 */
import { getDB } from '../data/db';
import { rangeHitsChapter, rangeKey, type ScriptureRange } from '../library/model';

export const RELATIONS = [
  ['quote', '직접 인용'],
  ['prophecy', '예언과 성취'],
  ['typology', '모형과 성취'],
  ['theme', '주제 연결'],
  ['parallel', '평행 본문'],
  ['contrast', '신학적 대조'],
  ['personal', '개인 연구 연결'],
  ['other', '기타'],
] as const;
export type Relation = (typeof RELATIONS)[number][0];
export const relationLabel = (r?: string) => RELATIONS.find(([k]) => k === r)?.[1];

export interface PassageLink {
  id: string;
  /** 기준 본문 */
  from: ScriptureRange;
  /** 연결 본문 (하나 이상 · 범위 가능) */
  to: ScriptureRange[];
  relation?: Relation;
  /** 연결 이유 · 연구 설명 */
  reason?: string;
  /** 관련 연구 노트 id (선택 — 노트를 지워도 연결은 남고, 노트 열기만 사라진다) */
  noteId?: string;
  createdAt: string;
  updatedAt: string;
}

const P = 'xref:';
const all = () => IDBKeyRange.bound(P, `${P}￿`);

export async function getAllLinks(): Promise<PassageLink[]> {
  const rows = await (await getDB()).getAll('meta', all());
  return rows.map((r) => normalizeLink(r.value)).filter((x): x is PassageLink => !!x);
}
/** 개인 관주가 바뀌었음을 본문 관주 표시에 알린다 (components/CrossRefs 의 XREF_EVENT) */
const changed = () => globalThis.dispatchEvent?.(new Event('bn-xrefs-changed'));
export async function putLink(l: PassageLink) {
  await (await getDB()).put('meta', { key: P + l.id, value: l });
  changed();
}
/** 연결 기록만 지운다 — 관련 연구 노트·성경 본문은 그대로 */
export async function deleteLink(id: string) {
  await (await getDB()).delete('meta', P + id);
  changed();
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
function range(v: unknown): ScriptureRange | null {
  const r = v as Record<string, unknown> | null;
  if (!r || typeof r.book !== 'string' || !/^[0-9A-Z]{3}$/.test(r.book)) return null;
  const o: ScriptureRange = { book: r.book };
  for (const k of ['c1', 'v1', 'c2', 'v2'] as const) {
    const n = r[k];
    if (Number.isInteger(n) && (n as number) > 0 && (n as number) < 1000) o[k] = n as number;
  }
  return o.c1 != null ? o : null;
}
/** 저장·백업에서 읽은 값을 형식대로 (모르는 값은 버린다) */
export function normalizeLink(x: unknown): PassageLink | null {
  const v = x as Record<string, unknown> | null;
  if (!v || typeof v.id !== 'string' || !ID.test(v.id)) return null;
  const from = range(v.from);
  const to = (Array.isArray(v.to) ? v.to : []).map(range).filter((r): r is ScriptureRange => !!r).slice(0, 50);
  if (!from || !to.length) return null;
  const str = (s: unknown, m: number) => (typeof s === 'string' && s.trim() ? s.slice(0, m) : undefined);
  const relation = RELATIONS.some(([k]) => k === v.relation) ? (v.relation as Relation) : undefined;
  // 연구 노트 id 는 기기·예전 백업에 따라 형식이 다를 수 있어 글자 수만 제한한다 (화면에는 노트를 찾아 제목으로만 보인다)
  const noteId = typeof v.noteId === 'string' && v.noteId.length > 0 && v.noteId.length <= 200 ? v.noteId : undefined;
  const createdAt = str(v.createdAt, 40) ?? new Date(0).toISOString();
  return { id: v.id, from, to, relation, reason: str(v.reason, 5000), noteId, createdAt, updatedAt: str(v.updatedAt, 40) ?? createdAt };
}

/** 같은 연결 판정: 양 끝 본문(방향 무관)과 관계 유형이 같으면 같은 연결 */
export function linkSignature(l: Pick<PassageLink, 'from' | 'to' | 'relation'>) {
  const ends = [rangeKey(l.from), ...l.to.map(rangeKey)];
  return `${[...new Set(ends)].sort().join('|')}#${l.relation ?? ''}`;
}
export function findDuplicate(links: PassageLink[], l: Pick<PassageLink, 'from' | 'to' | 'relation'>, exceptId?: string) {
  const sig = linkSignature(l);
  return links.find((x) => x.id !== exceptId && linkSignature(x) === sig);
}
/** 그 장에 닿는 연결 (기준 본문이든 연결 본문이든 — 양쪽에서 보인다) */
export function linksForChapter(links: PassageLink[], book: string, chapter: number) {
  return links.filter((l) => [l.from, ...l.to].some((r) => rangeHitsChapter(r, book, chapter)));
}
