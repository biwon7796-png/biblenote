/**
 * 로컬 우선(local-first) 동기화 엔진.
 *
 * 기본 작업 저장소는 그대로 IndexedDB. 앱의 저장 코드는 바꾸지 않는다 — 대신 마지막으로 서버와 맞춘 판(기준판, base)을
 * meta 저장소에 기록해 두고, 동기화할 때 지금 기록과 비교해 ‘무엇이 바뀌었는지’ 를 찾는다.
 *
 *  - 받기: 서버에서 since 보다 새 판만 (rev 는 서버가 매기는 증가 번호 — 기기 시계에 기대지 않음)
 *  - 이 기기에서 안 바뀐 기록 → 서버 판으로
 *  - 양쪽 다 바뀜 → 칸(필드) 단위 3방향 병합. 같은 칸을 서로 다르게 고쳤으면 병합하지 않고 양쪽 보존(충돌본)
 *  - 삭제는 삭제 기록으로 주고받음 → 다른 기기에서 지운 자료를 되살리지 않음. 한쪽은 지우고 한쪽은 고쳤으면 고친 쪽을 살림
 *  - 보내기: 바뀐 기록만, 기준판 번호와 함께 → 서버 판이 그사이 바뀌었으면 서버가 거절(충돌) → 다시 받아 처리
 *  - 보낸 기록은 기준판으로 남으므로 같은 내용을 두 번 보내지 않음, 실패하면 다음 동기화 때 그 기록만 다시
 */
import { getDB } from '../data/db';
import { sanitizeRich } from '../editor/format';
import { normalizeIdea, type IdeaRecord } from '../ideas/model';
import { applySyncedIdea, getAllIdeas, getIdea } from '../ideas/store';
import { normalizeSermon, type Sermon } from '../sermon/model';
import type { StudyNote } from '../types';
import { clearImageMarks, takeImageRow } from './imageIndex';

export type Kind = 'study' | 'note' | 'underline' | 'sermon' | 'idea';
export const KINDS: Kind[] = ['study', 'note', 'underline', 'sermon', 'idea'];
export const IDEA_SYNC_AVAILABLE = import.meta.env.VITE_SYNC_IDEAS === '1';
export interface Scopes {
  /** 설교 프로젝트 (자료함·개요·원고·출처) — 우선순위 2, 기본 켬 */
  sermon: boolean;
  idea?: boolean;
}
const includesKind = (scopes: Scopes, kind: string) =>
  kind === 'sermon' ? scopes.sermon : kind === 'idea' ? IDEA_SYNC_AVAILABLE && !!scopes.idea : true;
export interface SyncState {
  userId: string | null;
  email?: string;
  /** 서버에서 받은 마지막 판 번호 */
  lastRev: number;
  deviceId: string;
  auto: boolean;
  scopes: Scopes;
  lastSync?: string;
  lastError?: string;
  /** 사용자가 확인해야 할 충돌 */
  conflicts: { kind: Kind; id: string; copyId?: string; title: string; at: string }[];
  /** 첫 동기화 전에 만든 복구용 백업이 있는지 */
  preBackupAt?: string;
  /** 클라우드 자료가 삭제되어 이 기기 동기화를 멈춘 시각 (다시 로그인하면 지움) */
  wipedAt?: string;
  /** 처음부터 다시 받기 전에 이미 받아 본 서버 판 번호 — 이 번호 이하의 ‘클라우드 삭제’ 표시는 예전 것(이미 처리됨)이라 다시 멈추지 않는다 */
  seenRev?: number;
  /** 이 기기에서 처음 동기화를 시작해도 된다고 사용자가 직접 고른 계정 (그 전에는 아무것도 보내거나 받지 않음) */
  consent?: string;
  /** 그림(이미지) 동기화 — 사용자가 내용(그림 수 · 용량)을 보고 직접 켠 경우만 (기본 꺼짐) */
  images?: { on: boolean; consentAt: string; lastSync?: string; lastError?: string };
}
interface Base {
  rev: number;
  hash: string;
  data: Rec | null;
}
type Rec = Record<string, unknown>;
interface Row {
  kind: Kind | 'meta' | 'image';
  id: string;
  rev: number;
  deleted: boolean;
  data: Rec | null;
}
export interface PushItem {
  kind: Kind | 'image';
  id: string;
  base_rev: number;
  deleted: boolean;
  data: Rec | null;
  device: string;
  /** 이 기기가 받아 본 마지막 판 — 그 뒤에 클라우드 자료가 삭제됐으면 서버가 'gone' 으로 거절 (삭제와 겹친 업로드가 되살아나지 않게) */
  seen?: number;
}
export interface PushResult {
  kind: Kind | 'image';
  id: string;
  /** gone: 기준판을 아는 기록이 서버에서 사라짐 = 클라우드 자료 삭제 → 다시 올리지 않음 */
  status: 'ok' | 'conflict' | 'gone';
  rev: number;
  deleted?: boolean;
  data?: Rec | null;
}
export interface Api {
  pull: (since: number) => Promise<Row[]>;
  push: (items: PushItem[]) => Promise<PushResult[]>;
}

const STATE = 'sync:state';
const BASE = 'sync:b:';
const k = (kind: string, id: string) => `${kind}:${id}`;
const DELETED = '∅';

export async function loadState(): Promise<SyncState> {
  const v = (await (await getDB()).get('meta', STATE))?.value as SyncState | undefined;
  return v ?? { userId: null, lastRev: 0, deviceId: crypto.randomUUID().slice(0, 12), auto: true, scopes: { sermon: true }, conflicts: [] };
}
export async function saveState(s: SyncState) {
  await (await getDB()).put('meta', { key: STATE, value: s });
}
/** 동기화 해제·계정 바꾸기: 기준판과 받은 번호만 지운다 (기기 안 연구 자료는 그대로) */
export async function resetSyncMarks() {
  const db = await getDB();
  await db.delete('meta', IDBKeyRange.bound(BASE, `${BASE}￿`));
  // 그림: 클라우드 목록 · 실패 표시만 지운다 (이 기기의 그림 파일은 그대로) · 다른 계정에서는 그림 동기화를 다시 확인받는다
  await clearImageMarks();
  const s = await loadState();
  await saveState({ ...s, scopes: { ...s.scopes, idea: undefined }, userId: null, email: undefined, lastRev: 0, seenRev: undefined, lastSync: undefined, lastError: undefined, conflicts: [], consent: undefined, images: undefined });
}

// ── 기록 모으기 · 정규화 ──
/** 비교·전송용 정규형: 키 순서를 고정한 JSON. 설교의 강단 보기 설정(글자 크기·마지막 위치)은 기기별이라 뺀다 */
function canon(kind: Kind, r: Rec): Rec {
  if (kind === 'sermon') {
    const { pulpit: _p, ...rest } = r as Rec & { pulpit?: unknown };
    return rest;
  }
  if (kind === 'idea') {
    const { snippet: _snippet, chars: _chars, ...rest } = r;
    return rest;
  }
  return r;
}
const stable = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as Rec).filter((key) => (v as Rec)[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${stable((v as Rec)[key])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
};
async function hash(r: Rec | null): Promise<string> {
  if (!r) return DELETED;
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stable(r)));
  return btoa(String.fromCharCode(...new Uint8Array(d))).slice(0, 32);
}
const ideaTooLarge = (data: Rec) => new TextEncoder().encode(JSON.stringify(data)).length > 1_000_000;
export async function syncedIdeasForImages(scopes: Scopes) {
  if (!includesKind(scopes, 'idea')) return [];
  const prefix = BASE + 'idea:';
  const rows = await (await getDB()).getAll('meta', IDBKeyRange.bound(prefix, `${prefix}￿`));
  return rows.flatMap(({ value }) => (value as Base).data ?? []);
}
async function collect(scopes: Scopes): Promise<Map<string, { kind: Kind; id: string; data: Rec }>> {
  const db = await getDB();
  const out = new Map<string, { kind: Kind; id: string; data: Rec }>();
  const add = (kind: Kind, r: Rec) => out.set(k(kind, String(r.id)), { kind, id: String(r.id), data: canon(kind, r) });
  for (const r of await db.getAll('studyNotes')) add('study', r as unknown as Rec);
  for (const r of await db.getAll('notes')) add('note', r as unknown as Rec);
  for (const r of await db.getAll('underlines')) add('underline', r as unknown as Rec);
  if (scopes.sermon) for (const row of await db.getAll('meta', IDBKeyRange.bound('sermon:', 'sermon:￿'))) add('sermon', row.value as Rec);
  if (includesKind(scopes, 'idea')) for (const r of await getAllIdeas()) add('idea', r as unknown as Rec);
  return out;
}
async function loadBases(): Promise<Map<string, Base>> {
  const db = await getDB();
  const keys = await db.getAllKeys('meta', IDBKeyRange.bound(BASE, `${BASE}￿`));
  const vals = await db.getAll('meta', IDBKeyRange.bound(BASE, `${BASE}￿`));
  return new Map(keys.map((key, i) => [String(key).slice(BASE.length), vals[i].value as Base]));
}

/** 서버에서 온 기록을 이 기기 형식으로 (서식 HTML 정제 · 설교 정규화 · 강단 설정은 이 기기 것 유지) */
function fromServer(kind: Kind, d: Rec, local?: Rec): Rec {
  if (kind === 'study') {
    const n = d as unknown as StudyNote;
    return (typeof n.rich === 'string' ? { ...n, rich: sanitizeRich(n.rich) } : n) as unknown as Rec;
  }
  if (kind === 'sermon') {
    const s = normalizeSermon(d as unknown as Sermon);
    return { ...s, pulpit: (local as unknown as Sermon | undefined)?.pulpit ?? s.pulpit } as unknown as Rec;
  }
  if (kind === 'idea') {
    const idea = normalizeIdea(d as unknown as IdeaRecord);
    if (idea.rich) idea.rich = sanitizeRich(idea.rich);
    return idea as unknown as Rec;
  }
  return d;
}

/** 칸 단위 3방향 병합 — 같은 칸을 양쪽이 다르게 고쳤으면 null */
function merge3(kind: Kind, base: Rec | null, mine: Rec, theirs: Rec): Rec | null {
  if (!base) return null;
  const out: Rec = {};
  for (const key of new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)])) {
    if (key === 'updatedAt') continue;
    const field = (r: Rec) => kind === 'idea' && (key === 'body' || key === 'rich') ? [r.body, r.rich] : r[key];
    const b = stable(field(base));
    const m = stable(field(mine));
    const t = stable(field(theirs));
    if (m === t || t === b) out[key] = mine[key];
    else if (m === b) out[key] = theirs[key];
    else return null;
    if (out[key] === undefined) delete out[key];
  }
  const ua = [mine.updatedAt, theirs.updatedAt].filter(Boolean).map(String).sort();
  if (ua.length) out.updatedAt = ua[ua.length - 1];
  return out;
}

export interface SyncReport {
  pulled: number;
  pushed: number;
  /** 받은 그림 정보 기록 수 (그림 파일은 따로 — imageSync) */
  images: number;
  merged: number;
  conflicts: number;
  restoredEdits: number;
  /** 이 기기에서 바뀐 기록 (앱이 다시 불러와야 함) */
  changedLocal: boolean;
  changedIdeas: boolean;
  oversizedIdeas: number;
}

/** 아직 보내지 않은 변경 수 (네트워크 없이) */
export async function pendingCount(): Promise<number> {
  const st = await loadState();
  if (!st.userId) return 0;
  const local = await collect(st.scopes);
  const bases = await loadBases();
  let n = 0;
  for (const [key, l] of local) {
    if (l.kind === 'idea' && ideaTooLarge(l.data)) continue;
    const b = bases.get(key);
    if (!b || b.hash !== (await hash(l.data))) n++;
  }
  for (const [key, b] of bases) if (!local.has(key) && b.hash !== DELETED && includesKind(st.scopes, key.split(':')[0])) n++;
  return n;
}

/** 한 번 동기화 (받기 → 합치기 → 보내기). 앱은 호출 전에 저장 대기열을 비운다(flushSaves). */
export async function syncOnce(api: Api, userId: string, email?: string, onIdeasApplied?: () => void): Promise<SyncReport> {
  const st = await loadState();
  if (st.userId && st.userId !== userId) throw new AccountMismatch(st.email ?? st.userId);
  st.userId = userId;
  st.email = email;
  const db = await getDB();
  const report: SyncReport = { pulled: 0, pushed: 0, images: 0, merged: 0, conflicts: 0, restoredEdits: 0, changedLocal: false, changedIdeas: false, oversizedIdeas: 0 };
  const now = new Date().toISOString();

  /** 로컬 쓰기 · 기준판 쓰기 */
  const writeLocal = async (kind: Kind, id: string, data: Rec | null, expected?: Rec, copy = false) => {
    if (kind === 'idea') {
      const matches = (current: IdeaRecord | null) =>
        stable(current && canon(kind, current as unknown as Rec)) === stable(expected ?? null);
      const applied = await applySyncedIdea(id, data as unknown as IdeaRecord | null, matches);
      if (!applied && !copy) throw new Error('동기화 중 아이디어 노트가 수정되었습니다. 다시 동기화해 주세요');
      if (applied) report.changedIdeas = true;
      return;
    }
    report.changedLocal = true;
    if (kind === 'sermon') {
      // 강단 보기 설정은 기기별 → 이 기기에 있던 것을 그대로 둔다
      const prev = (await db.get('meta', `sermon:${id}`))?.value as Rec | undefined;
      if (data) await db.put('meta', { key: `sermon:${id}`, value: prev?.pulpit ? { ...data, pulpit: prev.pulpit } : data });
      else await db.delete('meta', `sermon:${id}`);
      return;
    }
    const store = kind === 'study' ? 'studyNotes' : kind === 'note' ? 'notes' : 'underlines';
    if (data) await db.put(store, data as never);
    else await db.delete(store, id);
  };
  const setBase = async (kind: Kind, id: string, rev: number, data: Rec | null) => {
    const b: Base = { rev, hash: await hash(data ? canon(kind, data) : null), data: data ? canon(kind, data) : null };
    await db.put('meta', { key: BASE + k(kind, id), value: b });
    bases.set(k(kind, id), b);
  };
  /** 같은 칸을 서로 다르게 고친 충돌: 이 기기 판은 그대로 두고, 다른 기기 판을 따로 보존 */
  const keepBoth = async (kind: Kind, id: string, theirs: Rec, rev: number) => {
    report.conflicts++;
    let copyId: string | undefined;
    let title = String((theirs as { title?: string }).title ?? '').trim() || '(제목 없음)';
    if (kind === 'study' || kind === 'sermon' || kind === 'note' || kind === 'idea') {
      copyId = `${id}-c${rev}`;
      const copy = { ...fromServer(kind, theirs), id: copyId } as Rec;
      if (kind === 'study' || kind === 'idea') Object.assign(copy, { title: `${kind === 'idea' ? title.slice(0, 270) : title} — 다른 기기 수정본 (충돌)`, tags: [...new Set([...(((copy as { tags?: string[] }).tags) ?? []), '충돌'])] });
      if (kind === 'sermon') Object.assign(copy, { title: `${title} — 다른 기기 수정본 (충돌)` });
      if (kind === 'note') title = String((theirs as { text?: string }).text ?? '').slice(0, 30);
      await writeLocal(kind, copyId, copy, undefined, true);
    }
    st.conflicts = [...st.conflicts.filter((c) => !(c.kind === kind && c.id === id)), { kind, id, copyId, title, at: now }];
  };

  const local = await collect(st.scopes);
  const bases = await loadBases();
  const inScope = (kind: Kind) => includesKind(st.scopes, kind);

  /** 서버 판 하나를 이 기기에 반영 */
  /** 이 기기가 전에 이 계정과 동기화한 적이 있는가 (있으면 클라우드 삭제 표시를 따라 멈춘다) */
  const synced = st.lastRev > 0 || bases.size > 0;
  const takeRow = async (r: Row) => {
    if (r.kind === 'meta') {
      if (r.id === 'wiped' && synced && r.rev > (st.seenRev ?? 0)) throw new CloudWiped();
      return;
    }
    if (r.kind === 'image') {
      // 그림 정보(형식 · 크기)만 — 그림 파일 주고받기는 imageSync 가 따로 (그림 동기화를 켠 경우만)
      report.images++;
      await takeImageRow(r);
      return;
    }
    if (!KINDS.includes(r.kind) || !inScope(r.kind)) return;
    const key = k(r.kind, r.id);
    const b = bases.get(key);
    if (b && b.rev >= r.rev) return; // 이미 반영한 판 (이 기기가 보낸 것 포함)
    if (r.kind === 'idea') {
      const current = await getIdea(r.id);
      if (current) local.set(key, { kind: r.kind, id: r.id, data: canon(r.kind, current as unknown as Rec) });
      else local.delete(key);
    }
    const l = local.get(key);
    const lh = l ? await hash(l.data) : DELETED;
    const raw = r.deleted || !r.data ? null : canon(r.kind, r.kind === 'idea' ? { ...r.data, id: r.id } : r.data);
    // 이 기기 형식으로 정규화한 서버 판 (서식 정제 · 설교 정규화) — 기준판도 이것으로 두어야 ‘바뀐 것’ 으로 잘못 보이지 않는다
    const theirs = raw ? canon(r.kind, fromServer(r.kind, raw, l?.data)) : null;
    const th = await hash(theirs);
    const localChanged = l ? !b || lh !== b.hash : !!b && b.hash !== DELETED;
    report.pulled++;
    if (!localChanged || lh === th) {
      // 이 기기에서 안 바뀜(또는 같은 내용) → 서버 판으로
      if (!localChanged && (l || theirs)) await writeLocal(r.kind, r.id, theirs ? fromServer(r.kind, theirs, l?.data) : null, l?.data);
      await setBase(r.kind, r.id, r.rev, theirs);
      if (theirs) local.set(key, { kind: r.kind, id: r.id, data: theirs });
      else local.delete(key);
      return;
    }
    if (!l && theirs) {
      // 이 기기는 지웠는데 다른 기기가 고침 → 고친 판을 살린다
      report.restoredEdits++;
      await writeLocal(r.kind, r.id, fromServer(r.kind, theirs));
      await setBase(r.kind, r.id, r.rev, theirs);
      local.set(key, { kind: r.kind, id: r.id, data: theirs });
      return;
    }
    if (l && !theirs) {
      // 다른 기기는 지웠는데 이 기기가 고침 → 이 기기 판을 살려 다시 보낸다
      report.restoredEdits++;
      await setBase(r.kind, r.id, r.rev, null);
      return;
    }
    if (l && theirs) {
      const m = merge3(r.kind, b?.data ?? null, l.data, theirs);
      if (m) {
        report.merged++;
        await writeLocal(r.kind, r.id, fromServer(r.kind, m, l.data), l.data);
        local.set(key, { kind: r.kind, id: r.id, data: canon(r.kind, m) });
      } else if (r.kind === 'underline') report.merged++; // 밑줄 하나의 색·범위가 엇갈림 → 이 기기 판 유지 (사본을 만들 만한 글이 아님)
      else await keepBoth(r.kind, r.id, theirs, r.rev);
      // 서버 판을 기준으로 삼고, 이 기기 판(또는 병합본)을 그 위에 보낸다
      await setBase(r.kind, r.id, r.rev, theirs);
    }
  };

  try {
    // 1) 받기 (500 줄씩)
    for (;;) {
      const rows = await api.pull(st.lastRev);
      for (const r of rows) {
        await takeRow(r);
        st.lastRev = Math.max(st.lastRev, r.rev);
      }
      if (rows.length < 500) break;
    }

    // 2) 보내기 (바뀐 것만, 200 건씩) — 그사이 다른 기기가 보냈으면 충돌로 돌아와 다시 처리 (최대 3번)
    for (let round = 0; round < 3; round++) {
      const fresh = await collect(st.scopes);
      const items: PushItem[] = [];
      report.oversizedIdeas = 0;
      for (const [key, l] of fresh) {
        if (l.kind === 'idea' && ideaTooLarge(l.data)) {
          report.oversizedIdeas++;
          continue;
        }
        const b = bases.get(key);
        if (!b || b.hash !== (await hash(l.data))) items.push({ kind: l.kind, id: l.id, base_rev: b?.rev ?? 0, deleted: false, data: l.data, device: st.deviceId, seen: st.lastRev });
      }
      for (const [key, b] of bases) {
        const [kind, ...rest] = key.split(':');
        if (!fresh.has(key) && b.hash !== DELETED && inScope(kind as Kind)) items.push({ kind: kind as Kind, id: rest.join(':'), base_rev: b.rev, deleted: true, data: null, device: st.deviceId, seen: st.lastRev });
      }
      if (!items.length) break;
      let again = false;
      const regular = items.filter((item) => item.kind !== 'idea');
      const chunks: PushItem[][] = [];
      for (let i = 0; i < regular.length; i += 200) chunks.push(regular.slice(i, i + 200));
      for (const item of items) if (item.kind === 'idea') chunks.push([item]);
      for (const chunk of chunks) {
        const res = await api.push(chunk);
        for (const r of res) {
          const it = chunk.find((x) => x.kind === r.kind && x.id === r.id)!;
          if (r.status === 'gone') throw new CloudWiped();
          if (r.status === 'ok') {
            report.pushed++;
            await setBase(it.kind as Kind, it.id, r.rev, it.deleted ? null : it.data);
          } else {
            again = true;
            local.clear();
            for (const [kk, v] of await collect(st.scopes)) local.set(kk, v);
            await takeRow({ kind: r.kind, id: r.id, rev: r.rev, deleted: !!r.deleted, data: (r.data as Rec) ?? null });
          }
        }
      }
      if (!again) break;
    }
    // 동기화하는 동안 사용자가 바꾼 설정(자동 · 설교 범위 · 그림 동기화)을 덮어쓰지 않게, 동기화가 맡은 칸만 지금 상태 위에 쓴다
    const cur = await loadState();
    const lastRev = cur.scopes.idea && !st.scopes.idea ? cur.lastRev : st.lastRev;
    await saveState({ ...cur, userId: st.userId, email: st.email, lastRev, conflicts: st.conflicts, lastSync: now, lastError: undefined, wipedAt: undefined, consent: cur.consent ?? st.consent });
    return report;
  } finally {
    if (report.changedIdeas) onIdeasApplied?.();
  }
}

/** 이 계정의 클라우드 자료가 (다른 기기에서) 삭제됨 — 이 기기는 다시 올리지 않고 동기화를 멈춘다 */
export class CloudWiped extends Error {
  constructor() {
    super('클라우드 자료가 삭제되었습니다');
  }
}

export class AccountMismatch extends Error {
  constructor(public previous: string) {
    super('이 기기 자료는 다른 계정과 동기화되어 있습니다');
  }
}
