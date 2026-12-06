/** 아이디어 노트 저장 — meta 저장소 `idea:` (머리) · `ideab:` (본문). 설명은 model.ts */
import { getDB } from '../data/db';
import { normalizeIdea, splitIdea, type IdeaBody, type IdeaHead, type IdeaRecord } from './model';

export const HEAD = 'idea:';
export const BODY = 'ideab:';
const range = (p: string) => IDBKeyRange.bound(p, `${p}￿`);

const joinIdea = (head?: IdeaHead, body?: IdeaBody): IdeaRecord | null =>
  head ? { ...head, body: body?.body ?? '', ...(body?.rich ? { rich: body.rich } : {}) } : null;

export async function getAllIdeaHeads(): Promise<IdeaHead[]> {
  const rows = await (await getDB()).getAll('meta', range(HEAD));
  return rows.map((r) => r.value as IdeaHead);
}
export async function getIdeaBody(id: string): Promise<IdeaBody> {
  return ((await (await getDB()).get('meta', BODY + id))?.value as IdeaBody | undefined) ?? { id, body: '' };
}
/** 머리와 본문을 한 트랜잭션으로 (반쪽 노트가 남지 않게) */
export async function saveIdea(r: IdeaRecord) {
  const { head, body } = splitIdea(r);
  const db = await getDB();
  const tx = db.transaction('meta', 'readwrite');
  // 요청 하나가 실패하면 트랜잭션 전체가 취소된다 — 오류는 tx.done 하나로 받는다
  const quiet = () => {};
  tx.store.put({ key: HEAD + r.id, value: head }).catch(quiet);
  tx.store.put({ key: BODY + r.id, value: body }).catch(quiet);
  await tx.done;
  return head;
}
export async function deleteIdea(id: string) {
  const db = await getDB();
  const tx = db.transaction('meta', 'readwrite');
  tx.store.delete(HEAD + id).catch(() => {});
  tx.store.delete(BODY + id).catch(() => {});
  await tx.done;
}
/** 머리와 본문을 한 읽기 트랜잭션으로 (저장 도중에 읽어도 짝이 어긋나지 않게) */
export async function getIdea(id: string): Promise<IdeaRecord | null> {
  const tx = (await getDB()).transaction('meta');
  const [hr, br] = await Promise.all([tx.store.get(HEAD + id), tx.store.get(BODY + id)]);
  await tx.done;
  return joinIdea(hr?.value as IdeaHead | undefined, br?.value as IdeaBody | undefined);
}

/** Apply a pulled revision only if no local save has overtaken the merge. */
export async function applySyncedIdea(id: string, next: IdeaRecord | null, check: (current: IdeaRecord | null) => boolean) {
  const tx = (await getDB()).transaction('meta', 'readwrite');
  const [hr, br] = await Promise.all([tx.store.get(HEAD + id), tx.store.get(BODY + id)]);
  if (!check(joinIdea(hr?.value as IdeaHead | undefined, br?.value as IdeaBody | undefined))) {
    await tx.done;
    return false;
  }
  if (next) {
    const { head, body } = splitIdea(next);
    tx.store.put({ key: HEAD + id, value: head }).catch(() => {});
    tx.store.put({ key: BODY + id, value: body }).catch(() => {});
  } else {
    tx.store.delete(HEAD + id).catch(() => {});
    tx.store.delete(BODY + id).catch(() => {});
  }
  await tx.done;
  return true;
}
/** 백업용: 모든 노트를 머리+본문으로 */
export async function getAllIdeas(): Promise<IdeaRecord[]> {
  const tx = (await getDB()).transaction('meta');
  const [heads, bodies] = await Promise.all([tx.store.getAll(range(HEAD)), tx.store.getAll(range(BODY))]);
  await tx.done;
  const by = new Map(bodies.map((r) => [(r.value as IdeaBody).id, r.value as IdeaBody]));
  return heads.map((r) => {
    const h = r.value as IdeaHead;
    const b = by.get(h.id);
    return { ...h, body: b?.body ?? '', ...(b?.rich ? { rich: b.rich } : {}) };
  });
}
/**
 * 본문 검색: 한 번에 512건씩 읽는다. 모든 낱말이 들어 있는 노트 id.
 * signal 로 중간에 멈출 수 있다 (검색어가 바뀌면).
 */
export async function searchBodies(words: string[], signal?: { stop: boolean }): Promise<Set<string>> {
  const hit = new Set<string>();
  if (!words.length) return hit;
  const tx = (await getDB()).transaction('meta');
  let pageRange = range(BODY);
  while (!signal?.stop) {
    const rows = await tx.store.getAll(pageRange, 512);
    for (const row of rows) {
      const b = row.value as IdeaBody;
      const t = b.body.toLowerCase();
      if (words.every((w) => t.includes(w))) hit.add(b.id);
    }
    const last = rows.at(-1);
    if (!last || rows.length < 512 || last.key === pageRange.upper) break;
    pageRange = IDBKeyRange.bound(last.key, pageRange.upper, true);
  }
  await tx.done;
  return hit;
}
/** 복원: 같은 id 는 수정일이 더 최근인 쪽 (기존 자료를 지우지 않는다) — data/db.ts mergeAll 과 같은 규칙 */
export function normalizeIdeas(xs: unknown[]): IdeaRecord[] {
  return xs.filter((x): x is IdeaRecord => !!x && typeof x === 'object' && typeof (x as IdeaRecord).id === 'string').map((x) => normalizeIdea(x));
}
