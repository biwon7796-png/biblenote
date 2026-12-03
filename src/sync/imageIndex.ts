/**
 * 그림 동기화의 작은 기록들 (이 기기 IndexedDB meta 저장소 — DB 버전·구조 그대로).
 *
 *  - `sync:i:<그림 id>`  클라우드에 있는 그림 목록 (서버 bn_records kind 'image' 를 받아 둔 것 — 그림 내용은 없음)
 *  - `sync:ifail`        보내거나 받지 못한 그림과 이유 (재시도 · 화면 표시)
 *  - `sync:iorphan`      어느 노트에도 쓰이지 않게 된 클라우드 그림을 처음 본 때 (정리 후보 — 바로 지우지 않음)
 *
 * 모두 계정별 표시라 동기화 해제 · 계정 바꾸기 · 클라우드 자료 삭제 때 함께 지운다 (resetSyncMarks).
 * 실제 그림 파일(`img:<id>`)은 여기서 절대 지우지 않는다.
 */
import { getDB } from '../data/db';

export const IDX = 'sync:i:';
export const FAIL = 'sync:ifail';
export const ORPHAN = 'sync:iorphan';
export const IMG_REF = /data-img=\\?"([a-f0-9]{32})\\?"/g;

export interface CloudImage {
  rev: number;
  deleted: boolean;
  type?: string;
  w?: number;
  h?: number;
  pw?: number;
  ph?: number;
  size?: number;
  kind?: 'photo' | 'diagram' | 'image';
  createdAt?: string;
  /** 기록은 있는데 파일을 받을 수 없었다 (삭제와 겹친 경우 등) → 가진 기기가 다시 올린다 */
  missing?: boolean;
}
export type FailReason = 'network' | 'too-big' | 'integrity' | 'type' | 'cloud-missing' | 'denied' | 'quota' | 'server';
export interface Fail {
  dir: 'up' | 'down';
  reason: FailReason;
  at: string;
  tries: number;
}
export const FAIL_TEXT: Record<FailReason, string> = {
  network: '연결이 끊겼습니다',
  'too-big': '클라우드 한 파일 한도(10MB)보다 큽니다',
  integrity: '받은 파일이 원본과 달라 저장하지 않았습니다',
  type: '그림 파일이 아니어서 저장하지 않았습니다',
  'cloud-missing': '클라우드에 파일이 없습니다 — 그림을 가진 기기가 다시 올리면 받습니다',
  denied: '서버가 받지 않았습니다 (허용 목록 · 권한 · 용량 한도)',
  quota: '클라우드 무료 용량이 거의 찼습니다 — 새 그림 올리기를 멈췄습니다',
  server: '동기화 서버 오류',
};
/** 다시 시도해도 같은 결과인 실패 → 자동 재시도하지 않는다 (사용자가 ‘다시 시도’ 를 누르면) */
export const STICKY: FailReason[] = ['too-big', 'integrity', 'type', 'denied'];

export async function takeImageRow(r: { id: string; rev: number; deleted: boolean; data: Record<string, unknown> | null }) {
  if (!/^[a-f0-9]{32}$/.test(r.id)) return;
  const d = (r.data ?? {}) as Partial<CloudImage>;
  const v: CloudImage = r.deleted
    ? { rev: r.rev, deleted: true }
    : { rev: r.rev, deleted: false, type: d.type, w: d.w, h: d.h, pw: d.pw, ph: d.ph, size: d.size, kind: d.kind, createdAt: d.createdAt };
  await (await getDB()).put('meta', { key: IDX + r.id, value: v });
}
export async function cloudIndex(): Promise<Map<string, CloudImage>> {
  const db = await getDB();
  const range = IDBKeyRange.bound(IDX, `${IDX}￿`);
  const keys = await db.getAllKeys('meta', range);
  const vals = await db.getAll('meta', range);
  return new Map(keys.map((key, i) => [String(key).slice(IDX.length), vals[i].value as CloudImage]));
}
export async function cloudEntry(id: string): Promise<CloudImage | undefined> {
  return (await (await getDB()).get('meta', IDX + id))?.value as CloudImage | undefined;
}
export async function putCloudEntry(id: string, v: CloudImage) {
  await (await getDB()).put('meta', { key: IDX + id, value: v });
}
export async function loadFails(): Promise<Record<string, Fail>> {
  return (((await (await getDB()).get('meta', FAIL))?.value as Record<string, Fail> | undefined) ?? {}) as Record<string, Fail>;
}
export async function saveFails(f: Record<string, Fail>) {
  await (await getDB()).put('meta', { key: FAIL, value: f });
}
export async function clearImageMarks() {
  const db = await getDB();
  await db.delete('meta', IDBKeyRange.bound(IDX, `${IDX}￿`));
  await db.delete('meta', FAIL);
  await db.delete('meta', ORPHAN);
}
/** 기록(노트·설교 등) 안의 그림 참조 id */
export function refsIn(v: unknown, into = new Set<string>()): Set<string> {
  const s = typeof v === 'string' ? v : JSON.stringify(v ?? '');
  if (!s.includes('data-img')) return into;
  for (const m of s.matchAll(IMG_REF)) into.add(m[1]);
  return into;
}
