import { DATA_SCHEMA_VERSION, getAll, mergeAll } from './db';
import type { StudyNote, Underline, VerseNote } from '../types';
import { sanitizeRich } from '../editor/format';
import { normalizeRefs } from '../lib/refs';
import { RESEARCH_COLORS } from '../types';
import { normalizeSermon, type Sermon } from '../sermon/model';

/** 백업 형식 ID — 앱 이름(BibleNote)과 무관한 고정값. 바꾸면 기존 백업을 복원할 수 없다. */
export const BACKUP_FORMAT = 'bible-study-notes-backup';

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  counts: { underlines: number; notes: number; studyNotes: number; sermons?: number };
  /** sermons: 설교 프로젝트(자료·개요·원고·연결) — 예전 백업에는 없다 */
  data: { underlines: Underline[]; notes: VerseNote[]; studyNotes: StudyNote[]; sermons?: Sermon[] };
}

/** 백업 파일 형식 마이그레이션: n → n+1. 새 스키마가 생기면 단계를 덧붙인다. */
const BACKUP_MIGRATIONS: Record<number, (b: BackupFile) => BackupFile> = {
  // 1: (b) => ({ ...b, schemaVersion: 2, data: { ... } }),
};

export async function createBackup(): Promise<BackupFile> {
  const data = await getAll();
  return {
    format: BACKUP_FORMAT,
    schemaVersion: DATA_SCHEMA_VERSION,
    appVersion: __APP_VERSION__,
    exportedAt: new Date().toISOString(),
    counts: { underlines: data.underlines.length, notes: data.notes.length, studyNotes: data.studyNotes.length, sermons: data.sermons.length },
    data,
  };
}

export async function downloadBackup() {
  const backup = await createBackup();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  a.href = URL.createObjectURL(blob);
  a.download = `biblenote-backup-${stamp}.json`; // ASCII 파일명: 일부 브라우저는 한글 파일명을 거부
  document.body.append(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(a.href);
  }, 1500);
  return backup.counts;
}

export function parseBackup(text: string): BackupFile {
  let b: BackupFile;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error('JSON 파일을 읽을 수 없습니다.');
  }
  if (b?.format !== BACKUP_FORMAT || typeof b.schemaVersion !== 'number' || !b.data) {
    throw new Error('이 앱의 백업 파일이 아닙니다.');
  }
  if (b.schemaVersion > DATA_SCHEMA_VERSION) {
    throw new Error('더 새로운 버전의 앱에서 만든 백업입니다. 앱을 업데이트한 뒤 복원하세요.');
  }
  while (b.schemaVersion < DATA_SCHEMA_VERSION) {
    const step = BACKUP_MIGRATIONS[b.schemaVersion];
    if (!step) throw new Error(`백업 형식 v${b.schemaVersion} 을 변환할 수 없습니다.`);
    b = step(b);
  }
  for (const k of ['underlines', 'notes', 'studyNotes'] as const) {
    if (!Array.isArray(b.data[k])) throw new Error('백업 파일이 손상되었습니다.');
    for (const r of b.data[k] as { id?: unknown; chapterKey?: unknown }[]) {
      if (typeof r.id !== 'string' || typeof r.chapterKey !== 'string') throw new Error('백업 파일이 손상되었습니다.');
    }
  }
  // 서식 있는 연구 노트: 다른 곳에서 만들거나 고친 파일일 수 있으므로 복원 전에 허용 목록으로 다시 정제한다
  for (const n of b.data.studyNotes) {
    if (typeof n.body !== 'string') n.body = '';
    if (typeof n.rich === 'string') n.rich = sanitizeRich(n.rich);
    else delete n.rich;
    // 연구 연결(선택 필드): 절 참조·태그·색을 형식대로만 남긴다
    if (Array.isArray(n.refs)) {
      const refs = normalizeRefs(n.refs);
      if (refs.length) n.refs = refs;
      else delete n.refs;
    } else delete n.refs;
    if (Array.isArray(n.tags)) n.tags = [...new Set(n.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim().slice(0, 40)).filter(Boolean))];
    else delete n.tags;
    if (typeof n.color !== 'string' || !RESEARCH_COLORS.some((c) => c.hex === n.color)) delete n.color;
  }
  // 설교 프로젝트(선택): 형식대로 다시 만들고, 원고 HTML 은 허용 목록으로 정제
  if (Array.isArray(b.data.sermons)) {
    b.data.sermons = b.data.sermons
      .filter((x) => x && typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x.id))
      .map((x) => {
        const n = normalizeSermon(x);
        n.manuscript.rich = sanitizeRich(n.manuscript.rich);
        return n;
      });
  } else delete b.data.sermons;
  return b;
}

export async function restoreBackup(file: File) {
  const b = parseBackup(await file.text());
  return mergeAll(b.data);
}
