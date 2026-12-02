/**
 * 연구 서재 저장 — 기존 IndexedDB 의 meta 저장소에 접두어로 나눠 둔다 (DB 버전 그대로).
 *   lib:<id>          자료 정보(서지·출처·성경 연결·쪽 목록) — 작아서 시작할 때 한꺼번에 읽는다
 *   libc:<id>:<n>     본문 조각(쪽·문단) — 열람·검색할 때만 그때그때 읽는다
 *   libf:<id>         (선택) 이 기기에 보관한 원본 파일 사본
 *   libh:<id>         (선택) 원본 파일 핸들 — 지원 브라우저에서만
 *   libtypes          사용자 자료 유형 이름
 */
import { getDB } from '../data/db';
import type { Resource, ResourceType, Section } from './model';

const R = 'lib:';
const C = 'libc:';
const F = 'libf:';
const H = 'libh:';
const pad = (n: number) => String(n).padStart(6, '0');
const range = (p: string) => IDBKeyRange.bound(p, `${p}￿`);

export async function getAllResources(): Promise<Resource[]> {
  const rows = await (await getDB()).getAll('meta', range(R));
  return rows.map((r) => r.value as Resource);
}
export async function putResource(r: Resource) {
  await (await getDB()).put('meta', { key: R + r.id, value: r });
}
/** 자료 정보와 본문 조각을 한 트랜잭션으로 (중간 실패로 반쪽 자료가 남지 않게). 갱신이면 예전 조각을 지운다 */
export async function saveResource(r: Resource, sections: Section[]) {
  const db = await getDB();
  const tx = db.transaction('meta', 'readwrite');
  const s = tx.objectStore('meta');
  await s.delete(range(`${C}${r.id}:`));
  sections.forEach((sec, i) => void s.put({ key: `${C}${r.id}:${pad(i)}`, value: sec }));
  await s.put({ key: R + r.id, value: r });
  await tx.done;
}
export async function getSections(id: string): Promise<Section[]> {
  const rows = await (await getDB()).getAll('meta', range(`${C}${id}:`));
  return rows.map((r) => r.value as Section);
}
export async function getSection(id: string, i: number): Promise<Section | undefined> {
  return (await (await getDB()).get('meta', `${C}${id}:${pad(i)}`))?.value as Section | undefined;
}
export async function deleteResource(id: string) {
  const db = await getDB();
  const tx = db.transaction('meta', 'readwrite');
  const s = tx.objectStore('meta');
  await Promise.all([s.delete(R + id), s.delete(range(`${C}${id}:`)), s.delete(F + id), s.delete(H + id)]);
  await tx.done;
}

// ── 원본 파일 (선택 보관) ──
export interface StoredFile {
  blob: Blob;
  name: string;
  type: string;
  size: number;
  hash: string;
}
/** 저장 공간이 모자라면 QuotaExceededError 를 그대로 던진다 — 부르는 쪽이 ‘참조만 등록’ 으로 돌린다 */
export async function putFile(id: string, f: StoredFile) {
  await (await getDB()).put('meta', { key: F + id, value: f });
}
export async function getFile(id: string): Promise<StoredFile | undefined> {
  return (await (await getDB()).get('meta', F + id))?.value as StoredFile | undefined;
}
export async function deleteFile(id: string) {
  await (await getDB()).delete('meta', F + id);
}
export async function putHandle(id: string, h: unknown) {
  await (await getDB()).put('meta', { key: H + id, value: h });
}
export async function getHandle(id: string): Promise<FileSystemFileHandleLike | undefined> {
  return (await (await getDB()).get('meta', H + id))?.value as FileSystemFileHandleLike | undefined;
}
export interface FileSystemFileHandleLike {
  name: string;
  getFile(): Promise<File>;
  queryPermission?(o: { mode: 'read' }): Promise<PermissionState>;
  requestPermission?(o: { mode: 'read' }): Promise<PermissionState>;
}

export async function getTypes(): Promise<ResourceType[] | null> {
  return ((await (await getDB()).get('meta', 'libtypes'))?.value as ResourceType[] | undefined) ?? null;
}
export async function putTypes(t: ResourceType[]) {
  await (await getDB()).put('meta', { key: 'libtypes', value: t });
}

// ── 본문 검색: 조각을 하나씩 훑고 한도에서 멈춘다 (전체를 메모리에 올리지 않음) ──
export interface Hit {
  id: string;
  index: number;
  title?: string;
  page?: number;
  printed?: string;
  snippet: string;
}
export async function searchSections(q: string, opts: { limit?: number; only?: Set<string> } = {}): Promise<{ hits: Hit[]; scanned: number; truncated: boolean }> {
  const needle = q.trim().toLowerCase();
  const hits: Hit[] = [];
  let scanned = 0;
  if (!needle) return { hits, scanned, truncated: false };
  const limit = opts.limit ?? 100;
  const tx = (await getDB()).transaction('meta');
  let cur = await tx.store.openCursor(range(C));
  while (cur) {
    scanned++;
    const key = String(cur.key);
    const m = /^libc:(.+):(\d{6})$/.exec(key);
    if (m && (!opts.only || opts.only.has(m[1]))) {
      const s = cur.value.value as Section;
      const at = s.text.toLowerCase().indexOf(needle);
      if (at >= 0 || (s.title ?? '').toLowerCase().includes(needle)) {
        const from = Math.max(0, at - 40);
        hits.push({ id: m[1], index: Number(m[2]), title: s.title, page: s.page, printed: s.printed, snippet: (from > 0 ? '…' : '') + s.text.slice(from, Math.max(at, 0) + needle.length + 80).replace(/\s+/g, ' ') });
        if (hits.length >= limit) return { hits, scanned, truncated: true };
      }
    }
    cur = await cur.continue();
  }
  return { hits, scanned, truncated: false };
}

// ── 백업용 ──
export async function getAllLibraryRows(includeFiles: boolean) {
  const db = await getDB();
  const [resources, sections, files, types] = await Promise.all([
    db.getAll('meta', range(R)),
    db.getAll('meta', range(C)),
    includeFiles ? db.getAll('meta', range(F)) : Promise.resolve([]),
    db.get('meta', 'libtypes'),
  ]);
  return { resources: resources.map((r) => r.value as Resource), sections: sections.map((r) => ({ key: String(r.key).slice(C.length), value: r.value as Section })), files: files.map((r) => ({ id: String(r.key).slice(F.length), value: r.value as StoredFile })), types: (types?.value as ResourceType[] | undefined) ?? null };
}

export async function storageEstimate() {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usage: e.usage ?? 0, quota: e.quota ?? 0 } : null;
  } catch {
    return null;
  }
}

/** 이번 세션에 다시 연결한 원본 파일 (저장하지 않음 — 창을 닫으면 사라진다) */
export const sessionFiles = new Map<string, File>();
/** 원본 파일 찾기: 이 기기 사본 → 이번 세션 연결 → 파일 핸들(권한 있으면) */
export async function findOriginal(id: string, ask = false): Promise<{ blob: Blob; how: 'stored' | 'session' | 'handle' } | null> {
  const f = await getFile(id).catch(() => undefined);
  if (f) return { blob: f.blob, how: 'stored' };
  const s = sessionFiles.get(id);
  if (s) return { blob: s, how: 'session' };
  const h = await getHandle(id).catch(() => undefined);
  if (h) {
    try {
      let st = (await h.queryPermission?.({ mode: 'read' })) ?? 'granted';
      if (st !== 'granted' && ask) st = (await h.requestPermission?.({ mode: 'read' })) ?? 'denied';
      if (st === 'granted') return { blob: await h.getFile(), how: 'handle' };
    } catch {
      /* 파일이 옮겨졌거나 지워짐 */
    }
  }
  return null;
}
