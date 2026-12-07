/**
 * 사용자가 해제한 자동 연결 목록 — 기존 IndexedDB meta 저장소의 키 하나('akl:dismissed', DB 버전·스키마 그대로).
 * 연구 노트 본문은 건드리지 않는다. 이 기기에만 저장 (동기화·백업에 넣으려면 서버/백업 형식 변경이라 별도 승인 사항).
 */
import { getDB } from '../data/db';

const KEY = 'akl:dismissed';
export async function loadDismissed(): Promise<Set<string>> {
  try {
    const row = await (await getDB()).get('meta', KEY);
    const keys = (row?.value as { keys?: unknown } | undefined)?.keys;
    return new Set(Array.isArray(keys) ? keys.filter((k): k is string => typeof k === 'string') : []);
  } catch {
    return new Set();
  }
}
export async function saveDismissed(keys: ReadonlySet<string>): Promise<void> {
  await (await getDB()).put('meta', { key: KEY, value: { v: 1, keys: [...keys] } });
}
