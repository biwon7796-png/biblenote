import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb';
import { ALL_TOUR_IDS } from '../guide/tours';
import { DEFAULT_SETTINGS, type Settings, type StudyNote, type Underline, type VerseNote } from '../types';
import type { Sermon } from '../sermon/model';
import { splitIdea, type IdeaRecord } from '../ideas/model';
import type { PassageLink } from '../lib/passageLinks';
import { batches } from './batches';

/**
 * IndexedDB 스키마.
 * - DB_VERSION: IndexedDB 구조(스토어·인덱스) 버전. 바꿀 때는 MIGRATIONS 에 단계를 추가한다.
 * - DATA_SCHEMA_VERSION: 레코드/백업 파일 형식 버전 (backup.ts 의 마이그레이션과 짝).
 * 기존 단계는 절대 수정하지 않고, 새 단계만 덧붙인다 → 업데이트해도 필기가 보존된다.
 */
/** 저장소 이름 — 앱 이름(BibleNote)과 무관한 고정값. 바꾸면 기존 필기가 보이지 않게 된다. */
export const DB_NAME = 'bible-study-notes';
export const DB_VERSION = 1;
export const DATA_SCHEMA_VERSION = 1;

interface NotesDB extends DBSchema {
  underlines: { key: string; value: Underline; indexes: { chapterKey: string } };
  notes: { key: string; value: VerseNote; indexes: { chapterKey: string } };
  studyNotes: { key: string; value: StudyNote; indexes: { chapterKey: string } };
  meta: { key: string; value: { key: string; value: unknown } };
}
type Tx = IDBPTransaction<NotesDB, StoreNames<NotesDB>[], 'versionchange'>;
export type RecordStore = 'underlines' | 'notes' | 'studyNotes';

const MIGRATIONS: Record<number, (db: IDBPDatabase<NotesDB>, tx: Tx) => void> = {
  1: (db) => {
    for (const name of ['underlines', 'notes', 'studyNotes'] as const) {
      db.createObjectStore(name, { keyPath: 'id' }).createIndex('chapterKey', 'chapterKey');
    }
    db.createObjectStore('meta', { keyPath: 'key' });
  },
  // 2: (db, tx) => { ... 다음 버전에서 추가 ... },
};

let dbPromise: Promise<IDBPDatabase<NotesDB>> | null = null;
export function getDB() {
  dbPromise ??= openDB<NotesDB>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion, newVersion, tx) {
      for (let v = oldVersion + 1; v <= (newVersion ?? DB_VERSION); v++) MIGRATIONS[v]?.(db, tx);
    },
    blocking() {
      // 새 버전의 앱(다른 탭)이 업그레이드하려 하면 연결을 닫아 막지 않는다
      void dbPromise?.then((db) => db.close());
      dbPromise = null;
    },
  });
  return dbPromise;
}

export async function loadChapterRecords(key: string) {
  const db = await getDB();
  const [underlines, notes, studyNotes] = await Promise.all([
    db.getAllFromIndex('underlines', 'chapterKey', key),
    db.getAllFromIndex('notes', 'chapterKey', key),
    db.getAllFromIndex('studyNotes', 'chapterKey', key),
  ]);
  return { underlines, notes, studyNotes };
}

export async function putRecord(store: 'underlines', v: Underline): Promise<void>;
export async function putRecord(store: 'notes', v: VerseNote): Promise<void>;
export async function putRecord(store: 'studyNotes', v: StudyNote): Promise<void>;
export async function putRecord(store: RecordStore, v: Underline | VerseNote | StudyNote) {
  await (await getDB()).put(store, v as never);
}
/**
 * 밑줄·형광펜·필기의 여러 변경을 하나의 트랜잭션으로 쓴다 → 모두 저장되거나 하나도 저장되지 않는다
 * (색 동기화·일괄 삭제 중 일부만 저장되어 밑줄과 필기가 어긋나는 일이 없도록).
 */
export async function applyRecordChanges(c: { putUl: Underline[]; delUl: string[]; putNotes: VerseNote[]; delNotes: string[] }) {
  const db = await getDB();
  const tx = db.transaction(['underlines', 'notes'], 'readwrite');
  const ul = tx.objectStore('underlines');
  const nt = tx.objectStore('notes');
  await Promise.all([
    ...c.delUl.map((id) => ul.delete(id)),
    ...c.putUl.map((u) => ul.put(u)),
    ...c.delNotes.map((id) => nt.delete(id)),
    ...c.putNotes.map((n) => nt.put(n)),
    tx.done,
  ]);
}

export async function deleteRecord(store: RecordStore, id: string) {
  await (await getDB()).delete(store, id);
}

export async function loadSettings(): Promise<Settings> {
  const row = await (await getDB()).get('meta', 'settings');
  const v = (row?.value as Partial<Settings>) ?? {};
  // 새로 생긴 묶음 설정은 기본값 위에 합친다 (예전 설정에는 없음)
  // 사용 안내가 생기기 전부터 쓰던 사용자: 자동 안내를 띄우지 않는다 (도움말 단추에서 언제든 보기)
  const guide = v.guide ? { ...DEFAULT_SETTINGS.guide, ...v.guide } : row ? { auto: true, seen: [...ALL_TOUR_IDS] } : { ...DEFAULT_SETTINGS.guide, seen: [] };
  return { ...DEFAULT_SETTINGS, ...v, guide, editorialDesign: { ...DEFAULT_SETTINGS.editorialDesign!, ...v.editorialDesign }, display: { ...DEFAULT_SETTINGS.display, ...v.display }, panels: { ...DEFAULT_SETTINGS.panels, ...v.panels }, sermonPanels: { ...DEFAULT_SETTINGS.sermonPanels, ...v.sermonPanels } };
}
export async function saveSettings(s: Settings) {
  await (await getDB()).put('meta', { key: 'settings', value: s });
}

/** 모든 연구 노트 (연구 목록·검색·장별 연결 색인을 메모리에서 만든다) */
export async function getAllStudyNotes() {
  return (await getDB()).getAll('studyNotes');
}

// ── 설교 프로젝트 ───────────────────────────────────────────────
// 설교는 meta 저장소에 'sermon:<id>' 키로 둔다 → IndexedDB 버전을 올리지 않아 열려 있는 예전 탭·예전 백업과 충돌하지 않는다.
const SERMON = 'sermon:';
const sermonRange = () => IDBKeyRange.bound(SERMON, `${SERMON}\uffff`);
export async function getAllSermons(): Promise<Sermon[]> {
  const rows = await (await getDB()).getAll('meta', sermonRange());
  return rows.map((r) => r.value as Sermon);
}
export async function putSermon(s: Sermon) {
  await (await getDB()).put('meta', { key: SERMON + s.id, value: s });
}
export async function deleteSermon(id: string) {
  await (await getDB()).delete('meta', SERMON + id);
}

export async function getAll() {
  const db = await getDB();
  return {
    underlines: await db.getAll('underlines'),
    notes: await db.getAll('notes'),
    studyNotes: await db.getAll('studyNotes'),
    sermons: await getAllSermons(),
  };
}

/** 연구 서재 백업 묶음 (선택) — 자료 정보·본문 조각·(선택) 원본 파일·유형 이름 */
export interface LibraryBackup {
  resources: { id: string; updatedAt: string }[];
  sections: { key: string; value: unknown }[];
  files?: { id: string; name: string; type: string; size: number; hash: string; data: string; sha256?: string }[];
  types?: unknown[] | null;
}
/** 연구 노트 그림 (백업 · 복원) — id 는 내용 해시라 같은 id 는 같은 그림 */
export interface ImageBackup {
  id: string;
  type: string;
  w: number;
  h: number;
  pw?: number;
  ph?: number;
  kind?: string;
  data: string;
  sha256?: string;
}
/** 병합 복원: 같은 ID 는 수정일이 더 최근인 쪽을 남긴다. 기존 자료를 지우지 않는다. */
/** 복원 병합 — 한 트랜잭션: 중간에 실패하면 아무것도 쓰지 않는다 (이 기기 자료 그대로) */
export async function mergeAll(data: Parameters<typeof mergeInto>[1]) {
  const db = await getDB();
  const tx = db.transaction(['underlines', 'notes', 'studyNotes', 'meta'], 'readwrite');
  tx.done.catch(() => {}); // 실패는 아래에서 한 번만 알린다
  try {
    return await mergeInto(tx, data);
  } catch (e) {
    try {
      tx.abort();
    } catch {
      /* 이미 끝남 */
    }
    console.warn('복원 실패', e);
    throw new Error('복원하지 못했습니다 — 이 기기의 자료는 바뀌지 않았습니다. 저장 공간을 확인하고 다시 시도하세요.');
  }
}
type RestoreCounts = { added: number; updated: number; kept: number };
type DatedRecord = { id: string; updatedAt: string };

async function mergeRecords<T extends DatedRecord>(
  rows: readonly T[],
  get: (id: string) => Promise<{ updatedAt: string } | undefined>,
  put: (row: T) => Promise<unknown>,
  result: RestoreCounts,
) {
  for (const batch of batches(rows, 256)) {
    const ids = [...new Set(batch.map((row) => row.id))];
    const current = await Promise.all(ids.map(async (id) => [id, await get(id)] as const));
    const latest = new Map(current);
    const changes: T[] = [];
    for (const row of batch) {
      const prior = latest.get(row.id);
      if (!prior) result.added++;
      else if (prior.updatedAt < row.updatedAt) result.updated++;
      else {
        result.kept++;
        continue;
      }
      // A duplicate ID inside the batch sees the same timestamp as a sequential restore.
      latest.set(row.id, row);
      changes.push(row);
    }
    await Promise.all(changes.map(async (row) => put(row)));
  }
}

async function mergeInto(tx: IDBPTransaction<NotesDB, ('underlines' | 'notes' | 'studyNotes' | 'meta')[], 'readwrite'>, data: Omit<Awaited<ReturnType<typeof getAll>>, 'sermons'> & { sermons?: Sermon[]; library?: LibraryBackup; images?: ImageBackup[]; ideas?: IdeaRecord[]; xrefs?: PassageLink[] }) {
  const result = { added: 0, updated: 0, kept: 0 };
  for (const store of ['underlines', 'notes', 'studyNotes'] as const) {
    const s = tx.objectStore(store);
    await mergeRecords<Underline | VerseNote | StudyNote>(data[store], (id) => s.get(id), (row) => s.put(row as never), result);
  }
  // 설교 프로젝트도 같은 규칙 (예전 백업에는 없다)
  const meta = tx.objectStore('meta');
  const getMeta = async (key: string) => (await meta.get(key))?.value as { updatedAt: string } | undefined;
  await mergeRecords(data.sermons ?? [], (id) => getMeta(SERMON + id), (row) => meta.put({ key: SERMON + row.id, value: row }), result);
  // 아이디어 노트도 같은 규칙 — 머리(idea:)와 본문(ideab:)을 함께 바꾼다
  await mergeRecords(data.ideas ?? [], (id) => getMeta('idea:' + id), (row) => {
    const { head, body } = splitIdea(row);
    return Promise.all([
      { key: 'idea:' + row.id, value: head },
      { key: 'ideab:' + row.id, value: body },
    ].map(async (entry) => meta.put(entry)));
  }, result);
  // 관련 본문 연결도 같은 규칙 (예전 백업에는 없다)
  await mergeRecords(data.xrefs ?? [], (id) => getMeta('xref:' + id), (row) => meta.put({ key: 'xref:' + row.id, value: row }), result);
  // 연구 서재: 자료가 새것이거나 더 최근일 때만 그 자료의 본문 조각·원본까지 바꾼다
  const lib = data.library;
  if (lib) {
    const take = new Set<string>();
    for (const r of lib.resources) {
      const cur = (await meta.get('lib:' + r.id))?.value as { updatedAt: string } | undefined;
      if (!cur) result.added++;
      else if (cur.updatedAt < r.updatedAt) result.updated++;
      else {
        result.kept++;
        continue;
      }
      take.add(r.id);
      await meta.delete(IDBKeyRange.bound(`libc:${r.id}:`, `libc:${r.id}:\uffff`));
      await meta.put({ key: 'lib:' + r.id, value: r });
    }
    for (const sec of lib.sections) {
      const id = sec.key.slice(0, sec.key.lastIndexOf(':'));
      if (take.has(id)) await meta.put({ key: 'libc:' + sec.key, value: sec.value });
    }
    for (const f of lib.files ?? []) {
      if (!take.has(f.id) && (await meta.get('libf:' + f.id))) continue;
      const bin = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
      await meta.put({ key: 'libf:' + f.id, value: { blob: new Blob([bin], { type: f.type }), name: f.name, type: f.type, size: f.size, hash: f.hash } });
    }
    if (Array.isArray(lib.types) && !(await meta.get('libtypes'))) await meta.put({ key: 'libtypes', value: lib.types });
  }
  // 연구 노트 그림: 이 기기에 없는 것만 더한다 (있는 그림은 내용이 같으므로 그대로)
  let images = 0;
  for (const im of data.images ?? []) {
    if (await meta.get('img:' + im.id)) continue;
    const bin = Uint8Array.from(atob(im.data), (c) => c.charCodeAt(0));
    const blob = new Blob([bin], { type: im.type });
    await meta.put({ key: 'img:' + im.id, value: { blob, type: im.type, w: im.w, h: im.h, pw: im.pw ?? im.w, ph: im.ph ?? im.h, size: blob.size, kind: im.kind ?? 'image', createdAt: new Date().toISOString() } });
    images++;
  }
  await tx.done;
  return { ...result, images };
}

/** 브라우저가 저장 공간 부족 시 데이터를 임의로 지우지 않도록 영구 저장 요청 */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) await navigator.storage.persist();
    return (await navigator.storage?.persisted?.()) ?? false;
  } catch {
    return false;
  }
}
