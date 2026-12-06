/**
 * 그림(이미지) 클라우드 동기화 — 기존 동기화(engine.ts) 다음 단계. 사용자가 직접 켠 경우만.
 *
 *  - 그림 파일은 노트 기록과 따로 (Storage 비공개 버킷). 노트에는 지금처럼 참조(`data-img`)만 → Base64 가 동기화 기록에 들어가지 않는다.
 *  - 그림 id = 파일 내용 SHA-256 앞 32자 → 같은 그림은 기기 · 노트가 몇 개든 한 번만 올라가고 한 번만 받는다.
 *  - 보낼 것 = 이 기기 노트(동기화 범위 안)가 쓰는 그림 중 클라우드에 없는 것. 받을 것 = 노트가 쓰는데 이 기기에 없고 클라우드에 있는 것.
 *    → 따로 대기열을 두지 않고 매번 계산하므로, 끊겼다 다시 연결되면 남은 것만 이어서 한다 (이미 끝난 것은 다시 보내거나 받지 않음).
 *  - 받은 파일은 내용 해시를 다시 계산해 id 와 같을 때만 저장 (무결성) · 그림 형식(머리 바이트)도 확인.
 *  - 노트와 그림 중 무엇이 먼저 도착해도 된다: 그림 정보만 먼저 오면 기다리고, 노트만 먼저 오면 ‘받는 중’ 으로 표시했다가 채운다.
 *  - 이 기기의 그림 원본은 바꾸거나 지우지 않는다 (올릴 때 다시 압축하지 않음 — 넣을 때 이미 알맞게 줄여 둠).
 *  - 클라우드 용량: 무료 1GB 기준 70% 안내 · 85% 경고 · 90% 새 그림 올리기 멈춤 (추정치 — 다른 계정 · 다른 자원 사용량은 모름).
 */
import { getDB } from '../data/db';
import { IMG_PREFIX, IMG_TYPES, sniff, type StoredImage } from '../editor/images';
import { CloudWiped, syncedIdeasForImages, type Api, type PushItem, type Scopes } from './engine';
import { cloudIndex, FAIL_TEXT, loadFails, ORPHAN, putCloudEntry, refsIn, saveFails, STICKY, type CloudImage, type Fail, type FailReason } from './imageIndex';
import { StorageFail, type ImageStorage } from './client';

/** 무료 플랜 Storage 용량 (조직 전체) — https://supabase.com/docs/guides/platform/billing-on-supabase */
export const CLOUD_BUDGET = 1024 ** 3;
export const LEVELS = { notice: 0.7, warn: 0.85, stop: 0.9 } as const;
/** 버킷 파일 하나 한도 (0005_bn_images.sql 과 같게) */
export const CLOUD_FILE_MAX = 10 * 1024 * 1024;
/** 어느 노트에도 쓰이지 않은 지 이만큼 지나야 정리 후보 (다른 기기의 오프라인 수정 · 충돌 사본을 기다림) */
export const ORPHAN_DAYS = 14;

export interface ImageInfo {
  /** 이 기기에 저장된 그림 전체 */
  localCount: number;
  localBytes: number;
  /** 이 기기 노트가 쓰는 그림 (동기화 대상) */
  usedCount: number;
  usedBytes: number;
  /** 클라우드 (이 계정 · 받아 둔 목록 기준) */
  cloudCount: number;
  cloudBytes: number;
  /** 올릴 것 · 받을 것 (실패로 멈춘 것 제외) */
  up: number;
  upBytes: number;
  down: number;
  /** 실패 (이유별) */
  fails: { id: string; dir: 'up' | 'down'; reason: FailReason; text: string }[];
  /** 클라우드 사용률 (추정) */
  ratio: number;
  level: 'ok' | 'notice' | 'warn' | 'stop';
}

async function localImages(): Promise<Map<string, StoredImage>> {
  const db = await getDB();
  const range = IDBKeyRange.bound(IMG_PREFIX, `${IMG_PREFIX}￿`);
  const keys = await db.getAllKeys('meta', range);
  const vals = await db.getAll('meta', range);
  return new Map(keys.map((key, i) => [String(key).slice(IMG_PREFIX.length), vals[i].value as StoredImage]));
}
/** 동기화 범위 안의 기록(연구 노트 · 필기 · 설교 — 충돌 사본 포함)이 쓰는 그림 id */
export async function usedImageIds(scopes: Scopes): Promise<Set<string>> {
  const db = await getDB();
  const out = new Set<string>();
  for (const r of await db.getAll('studyNotes')) refsIn(r, out);
  for (const r of await db.getAll('notes')) refsIn(r, out);
  if (scopes.sermon) for (const row of await db.getAll('meta', IDBKeyRange.bound('sermon:', 'sermon:￿'))) refsIn(row.value, out);
  for (const idea of await syncedIdeasForImages(scopes)) refsIn(idea, out);
  return out;
}
const live = (c?: CloudImage) => !!c && !c.deleted && !c.missing;
const levelOf = (ratio: number): ImageInfo['level'] => (ratio >= LEVELS.stop ? 'stop' : ratio >= LEVELS.warn ? 'warn' : ratio >= LEVELS.notice ? 'notice' : 'ok');

export async function imageInfo(scopes: Scopes): Promise<ImageInfo> {
  const [local, used, cloud, fails] = await Promise.all([localImages(), usedImageIds(scopes), cloudIndex(), loadFails()]);
  let localBytes = 0;
  for (const v of local.values()) localBytes += v.size || v.blob?.size || 0;
  let usedCount = 0;
  let usedBytes = 0;
  let up = 0;
  let upBytes = 0;
  let down = 0;
  for (const id of used) {
    const l = local.get(id);
    const c = cloud.get(id);
    if (l) {
      usedCount++;
      usedBytes += l.size || l.blob?.size || 0;
      if (!live(c) && !STICKY.includes(fails[id]?.reason as FailReason)) (up++, (upBytes += l.size || 0));
    } else if (live(c) && !STICKY.includes(fails[id]?.reason as FailReason)) down++;
  }
  let cloudCount = 0;
  let cloudBytes = 0;
  for (const c of cloud.values())
    if (!c.deleted) {
      cloudCount++;
      cloudBytes += c.size ?? 0;
    }
  const ratio = cloudBytes / CLOUD_BUDGET;
  return {
    localCount: local.size,
    localBytes,
    usedCount,
    usedBytes,
    cloudCount,
    cloudBytes,
    up,
    upBytes,
    down,
    fails: Object.entries(fails).map(([id, f]) => ({ id, dir: f.dir, reason: f.reason, text: FAIL_TEXT[f.reason] })),
    ratio,
    level: levelOf(ratio),
  };
}
/** 자동 동기화를 부를 만큼 할 일이 있는가 (실패로 멈춘 것 · 용량으로 멈춘 것은 세지 않음 — 15초마다 헛도는 일이 없게) */
export async function imageWork(scopes: Scopes): Promise<number> {
  const i = await imageInfo(scopes);
  const quota = i.fails.filter((f) => f.reason === 'quota').length;
  return (i.level === 'stop' ? 0 : Math.max(0, i.up - quota)) + i.down;
}

export interface ImageReport {
  up: number;
  down: number;
  skipped: number;
  failed: number;
  paused?: 'quota';
}
export type Progress = (p: { dir: 'up' | 'down'; done: number; total: number }) => void;

const hex32 = async (blob: Blob) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
const now = () => new Date().toISOString();
/** 이 창의 그림 표시에 알림 (없음 표시를 다시 확인 · 받은 그림 채우기) */
export const imagesChanged = (ids?: string[]) => dispatchEvent(new CustomEvent('bn-images-changed', { detail: ids }));

/**
 * 한 번: 올릴 것 올리고 → 받을 것 받는다. engine.syncOnce 가 성공한 다음에만 부른다 (같은 계정 · 클라우드 삭제 확인 뒤).
 * @param seen 이 기기가 받아 본 마지막 판 (삭제와 겹친 업로드 거절용)
 */
export async function syncImages(api: Api, store: ImageStorage, o: { scopes: Scopes; device: string; seen: number; retry?: boolean; onProgress?: Progress }): Promise<ImageReport> {
  const rep: ImageReport = { up: 0, down: 0, skipped: 0, failed: 0 };
  const [local, used, cloud] = await Promise.all([localImages(), usedImageIds(o.scopes), cloudIndex()]);
  let fails = await loadFails();
  if (o.retry) fails = {};
  const setFail = async (id: string, dir: 'up' | 'down', reason: FailReason) => {
    const prev = fails[id];
    fails[id] = { dir, reason, at: now(), tries: (prev?.tries ?? 0) + 1 } satisfies Fail;
    rep.failed++;
    await saveFails(fails);
  };
  const clearFail = async (id: string) => {
    if (fails[id]) {
      delete fails[id];
      await saveFails(fails);
    }
  };
  const reason = (e: unknown): FailReason => (e instanceof StorageFail ? e.reason : e instanceof TypeError ? 'network' : 'server');
  let cloudBytes = 0;
  for (const c of cloud.values()) if (!c.deleted) cloudBytes += c.size ?? 0;

  // 1) 올리기 — 클라우드 파일 먼저, 그다음 그림 정보 기록 (기록이 있으면 파일도 있다)
  const ups = [...used].filter((id) => local.has(id) && !live(cloud.get(id)) && !(STICKY.includes(fails[id]?.reason as FailReason)));
  for (const [i, id] of ups.entries()) {
    o.onProgress?.({ dir: 'up', done: i, total: ups.length });
    const l = local.get(id)!;
    const size = l.size || l.blob.size;
    if (!l.blob || !IMG_TYPES.has(l.type)) {
      await setFail(id, 'up', 'type');
      continue;
    }
    if (size > CLOUD_FILE_MAX) {
      await setFail(id, 'up', 'too-big');
      continue;
    }
    if ((cloudBytes + size) / CLOUD_BUDGET >= LEVELS.stop) {
      // 무료 용량 보호: 새 그림 올리기만 멈춘다 (받기 · 노트 동기화는 계속)
      rep.paused = 'quota';
      for (const rest of ups.slice(i)) fails[rest] = { dir: 'up', reason: 'quota', at: now(), tries: (fails[rest]?.tries ?? 0) + 1 };
      await saveFails(fails);
      break;
    }
    try {
      await store.put(id, l.blob, l.type);
    } catch (e) {
      await setFail(id, 'up', reason(e));
      if (reason(e) === 'network') break;
      continue;
    }
    const c = cloud.get(id);
    const data = { type: l.type, w: l.w, h: l.h, pw: l.pw, ph: l.ph, size, kind: l.kind, createdAt: l.createdAt };
    const item = (base: number): PushItem => ({ kind: 'image', id, base_rev: base, deleted: false, data, device: o.device, seen: o.seen });
    let [res] = await api.push([item(c?.rev ?? 0)]);
    if (res?.status === 'conflict' && (res.deleted || !res.data)) [res] = await api.push([item(res.rev)]); // 정리된(삭제 기록) 그림을 노트가 다시 씀 → 되살림
    if (res?.status === 'gone') {
      // 이 기기가 모르는 사이 클라우드 자료가 삭제됨 → 방금 올린 파일도 지우고 멈춘다 (되살리지 않음)
      await store.remove([id]).catch(() => {});
      throw new CloudWiped();
    }
    if (res?.status === 'ok') await putCloudEntry(id, { rev: res.rev, deleted: false, ...data });
    else if (res?.status === 'conflict' && res.data) await putCloudEntry(id, { rev: res.rev, deleted: false, ...(res.data as Partial<CloudImage>) });
    cloudBytes += size;
    rep.up++;
    await clearFail(id);
  }
  if (ups.length) o.onProgress?.({ dir: 'up', done: ups.length, total: ups.length });

  // 2) 받기 — 노트가 쓰는데 이 기기에 없는 그림만 (쓰지 않는 그림은 받지 않음 → 전송량 절약)
  const cloud2 = await cloudIndex();
  const downs = [...used].filter((id) => !local.has(id) && live(cloud2.get(id)) && !(STICKY.includes(fails[id]?.reason as FailReason)));
  const got: string[] = [];
  for (const [i, id] of downs.entries()) {
    o.onProgress?.({ dir: 'down', done: i, total: downs.length });
    const c = cloud2.get(id)!;
    let blob: Blob | null;
    try {
      blob = await store.get(id);
    } catch (e) {
      await setFail(id, 'down', reason(e));
      if (reason(e) === 'network') break;
      continue;
    }
    if (!blob) {
      // 기록은 있는데 파일이 없음 → 가진 기기가 다시 올리도록 표시
      await putCloudEntry(id, { ...c, missing: true });
      await setFail(id, 'down', 'cloud-missing');
      continue;
    }
    if (blob.size > CLOUD_FILE_MAX || (await hex32(blob)) !== id) {
      await setFail(id, 'down', 'integrity');
      continue;
    }
    const sn = await sniff(blob);
    const type = sn === 'png' ? 'image/png' : sn === 'jpeg' ? 'image/jpeg' : sn === 'webp' ? 'image/webp' : sn === 'gif' ? 'image/gif' : null;
    if (!type) {
      await setFail(id, 'down', 'type');
      continue;
    }
    let { w, h, pw, ph } = c;
    if (!w || !h || !pw || !ph) {
      const bm = await createImageBitmap(blob).catch(() => null);
      pw = pw || bm?.width || 0;
      ph = ph || bm?.height || 0;
      w = w || pw;
      h = h || ph;
      bm?.close();
    }
    const db = await getDB();
    // 이 기기에 그사이 같은 그림이 생겼으면 그대로 둔다 (덮어쓰지 않음)
    if (!(await db.get('meta', IMG_PREFIX + id))) {
      const v: StoredImage = { blob: new Blob([blob], { type }), type, w: w!, h: h!, pw: pw!, ph: ph!, size: blob.size, kind: c.kind ?? 'image', createdAt: c.createdAt ?? now() };
      await db.put('meta', { key: IMG_PREFIX + id, value: v });
    }
    got.push(id);
    rep.down++;
    await clearFail(id);
  }
  if (downs.length) o.onProgress?.({ dir: 'down', done: downs.length, total: downs.length });
  // 이제 필요 없는 실패 표시 정리 (노트에서 빠졌거나 이미 해결)
  for (const id of Object.keys(fails)) if (!used.has(id) || (local.has(id) && live(cloud2.get(id))) || got.includes(id)) delete fails[id];
  await saveFails(fails);
  await trackOrphans(used, cloud2);
  if (got.length || rep.failed || rep.up) imagesChanged(got);
  return rep;
}

// ── 정리 (클라우드에서 어느 노트에도 쓰이지 않는 그림) — 자동으로 지우지 않는다. 후보만 보여 주고 사용자가 확인해야 지움 ──
async function trackOrphans(used: Set<string>, cloud: Map<string, CloudImage>) {
  const db = await getDB();
  const prev = ((await db.get('meta', ORPHAN))?.value as Record<string, string> | undefined) ?? {};
  const next: Record<string, string> = {};
  for (const [id, c] of cloud) if (!c.deleted && !used.has(id)) next[id] = prev[id] ?? now();
  await db.put('meta', { key: ORPHAN, value: next });
}
export interface Cleanup {
  ids: string[];
  bytes: number;
  /** 기록 없이 남은 파일 (중단된 올리기 등) */
  strays: string[];
}
/**
 * 정리 후보: (1) 클라우드 그림 중 이 기기의 어느 노트에도 ORPHAN_DAYS 넘게 쓰이지 않은 것 (2) 그림 정보 기록 없이 하루 넘게 남은 파일.
 * 이 기기가 모든 자료를 받고 보낸 상태(보낼 변경 0 · 설교 범위 켬)에서만 계산한다 — 아니면 다른 기기 노트가 쓰는 그림을 고를 수 있음.
 */
export async function cleanupCandidates(store: ImageStorage, scopes: Scopes, pending: number): Promise<Cleanup | null> {
  if (pending > 0 || !scopes.sermon) return null;
  const db = await getDB();
  const orphan = ((await db.get('meta', ORPHAN))?.value as Record<string, string> | undefined) ?? {};
  const used = await usedImageIds(scopes);
  // 범위를 끈 기기의 아이디어와 아직 서버에 도착하지 않은 편집본도 보호한다.
  for (const row of await db.getAll('meta', IDBKeyRange.bound('ideab:', 'ideab:￿'))) refsIn(row.value, used);
  const cloud = await cloudIndex();
  const old = Date.now() - ORPHAN_DAYS * 864e5;
  const ids = Object.entries(orphan).filter(([id, at]) => !used.has(id) && live(cloud.get(id)) && Date.parse(at) < old).map(([id]) => id);
  const listed = await store.list();
  const strays = listed.filter((o) => !used.has(o.id) && !live(cloud.get(o.id)) && Date.parse(o.createdAt || '0') < Date.now() - 864e5).map((o) => o.id);
  const bytes = ids.reduce((n, id) => n + (cloud.get(id)?.size ?? 0), 0) + listed.filter((o) => strays.includes(o.id)).reduce((n, o) => n + o.size, 0);
  return { ids, bytes, strays };
}
/** 사용자가 확인한 정리: 삭제 기록을 먼저 남기고(다른 기기가 다시 쓰면 그 기기가 되살림) 파일을 지운다. 이 기기 그림 파일은 그대로 */
export async function runCleanup(api: Api, store: ImageStorage, c: Cleanup, o: { device: string; seen: number }): Promise<number> {
  const cloud = await cloudIndex();
  const done: string[] = [];
  for (let i = 0; i < c.ids.length; i += 100) {
    const chunk = c.ids.slice(i, i + 100);
    const res = await api.push(chunk.map((id) => ({ kind: 'image', id, base_rev: cloud.get(id)?.rev ?? 0, deleted: true, data: null, device: o.device, seen: o.seen })));
    for (const r of res) {
      if (r.status === 'gone') throw new CloudWiped();
      if (r.status === 'ok') {
        done.push(r.id);
        await putCloudEntry(r.id, { rev: r.rev, deleted: true });
      }
    }
  }
  const n = await store.remove([...done, ...c.strays]);
  const db = await getDB();
  const orphan = ((await db.get('meta', ORPHAN))?.value as Record<string, string> | undefined) ?? {};
  for (const id of done) delete orphan[id];
  await db.put('meta', { key: ORPHAN, value: orphan });
  return n;
}
