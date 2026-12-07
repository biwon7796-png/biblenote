import { DATA_SCHEMA_VERSION, getAll, mergeAll, type ImageBackup, type LibraryBackup } from './db';
import { getAllImages, IMG_ID, IMG_TYPES } from '../editor/images';
import { getAllLibraryRows } from '../library/store';
import { normalizeRanges, normalizeResource, type Resource } from '../library/model';
import type { StudyNote, Underline, VerseNote } from '../types';
import { sanitizeRich } from '../editor/format';
import { normalizeRefs } from '../lib/refs';
import { RESEARCH_COLORS } from '../types';
import { normalizeSermon, type Sermon } from '../sermon/model';
import { getAllIdeas } from '../ideas/store';
import { normalizeIdea, type IdeaRecord } from '../ideas/model';
import { getAllLinks, normalizeLink, type PassageLink } from '../lib/passageLinks';
import { batches } from './batches';

/** 백업 형식 ID — 앱 이름(BibleNote)과 무관한 고정값. 바꾸면 기존 백업을 복원할 수 없다. */
export const BACKUP_FORMAT = 'bible-study-notes-backup';

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  counts: { underlines: number; notes: number; studyNotes: number; sermons?: number; library?: number; libraryFiles?: number; images?: number; ideas?: number; xrefs?: number };
  /** sermons: 설교 프로젝트 · library: 연구 서재(자료 정보·본문 조각·선택한 원본 파일) — 예전 백업에는 없다 */
  /** images: 연구 노트 · 설교 원고 속 그림 (내용 해시 id · Base64) — 예전 백업에는 없다 */
  /** ideas: 아이디어 노트 (머리 + 본문 한 건씩) — 예전 백업에는 없고, 예전 앱은 이 칸을 무시한다 */
  data: { underlines: Underline[]; notes: VerseNote[]; studyNotes: StudyNote[]; sermons?: Sermon[]; library?: LibraryBackup; images?: ImageBackup[]; ideas?: IdeaRecord[]; xrefs?: PassageLink[] };
}

/** 백업 파일 형식 마이그레이션: n → n+1. 새 스키마가 생기면 단계를 덧붙인다. */
const BACKUP_MIGRATIONS: Record<number, (b: BackupFile) => BackupFile> = {
  // 1: (b) => ({ ...b, schemaVersion: 2, data: { ... } }),
};

const toBase64 = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

const hex = (hash: ArrayBuffer) => Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
const badAttachment = () => new Error('백업의 첨부 파일이 손상되었습니다. 이 기기의 자료는 바뀌지 않았습니다.');
const hasBase64 = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9+/=]*$/.test(value);

async function attachment(blob: Blob) {
  const data = await toBase64(blob);
  // Older and insecure origins can still use the existing v1 backup format.
  const sha256 = crypto.subtle ? hex(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())) : undefined;
  return { data, sha256 };
}

async function encodeAttachments<T, R>(values: readonly T[], encode: (value: T) => Promise<R>) {
  const out: R[] = [];
  for (const group of batches(values, 4)) out.push(...await Promise.all(group.map(encode)));
  return out;
}

/** Assemble ordinary v1 JSON from bounded parts rather than a single giant JS string. */
function backupBlob(backup: BackupFile) {
  const parts: string[] = [];
  const write = (value: unknown) => {
    if (Array.isArray(value)) {
      parts.push('[');
      let first = true;
      let chunk = '';
      // A record can contain large Base64 fields. Do not join several of them into one string.
      for (const item of value) {
        const record = (first ? '' : ',') + (JSON.stringify(item) ?? 'null');
        if (chunk && chunk.length + record.length > 1024 * 1024) {
          parts.push(chunk);
          chunk = '';
        }
        if (record.length >= 1024 * 1024) parts.push(record);
        else chunk += record;
        first = false;
      }
      if (chunk) parts.push(chunk);
      parts.push(']');
    } else if (value && typeof value === 'object') {
      parts.push('{');
      let first = true;
      for (const [key, field] of Object.entries(value)) {
        if (field === undefined) continue;
        if (!first) parts.push(',');
        parts.push(JSON.stringify(key), ':');
        write(field);
        first = false;
      }
      parts.push('}');
    } else {
      parts.push(JSON.stringify(value));
    }
  };
  write(backup);
  return new Blob(parts, { type: 'application/json' });
}
/** includeFiles: 이 기기에 보관한 원본 파일(PDF 등)까지 넣는다 — 기본은 색인·연결 정보만
 *  includeImages: 연구 노트 · 원고 속 그림 (기본 넣음 — 노트 내용의 일부) */
export async function createBackup(includeFiles = false, includeImages = true): Promise<BackupFile> {
  const data = await getAll();
  const ideas = await getAllIdeas();
  const xrefs = await getAllLinks();
  const lib = await getAllLibraryRows(includeFiles);
  const images = includeImages ? await encodeAttachments((await getAllImages()).filter((x) => x.value?.blob), async ({ id, value: im }) => ({
    id, type: im.type, w: im.w, h: im.h, pw: im.pw, ph: im.ph, kind: im.kind, ...await attachment(im.blob),
  })) : undefined;
  const files = includeFiles ? await encodeAttachments(lib.files, async ({ id, value: f }) => ({
    id, name: f.name, type: f.type, size: f.size, hash: f.hash, ...await attachment(f.blob),
  })) : undefined;
  return {
    format: BACKUP_FORMAT,
    schemaVersion: DATA_SCHEMA_VERSION,
    appVersion: __APP_VERSION__,
    exportedAt: new Date().toISOString(),
    counts: { underlines: data.underlines.length, notes: data.notes.length, studyNotes: data.studyNotes.length, sermons: data.sermons.length, library: lib.resources.length, libraryFiles: files?.length ?? 0, images: images?.length ?? 0, ideas: ideas.length, xrefs: xrefs.length },
    data: { ...data, ideas, xrefs, library: { resources: lib.resources, sections: lib.sections, files, types: lib.types }, ...(images ? { images } : {}) },
  };
}

export async function downloadBackup(includeFiles = false, includeImages = true) {
  const backup = await createBackup(includeFiles, includeImages);
  const blob = backupBlob(backup);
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
  // 발췌 출처(선택): 글자만
  for (const n of b.data.studyNotes) {
    if (Array.isArray(n.sources)) {
      const str = (v: unknown, m: number) => (typeof v === 'string' ? v.slice(0, m) : undefined);
      n.sources = n.sources
        .filter((x) => x && typeof x.resourceId === 'string' && typeof x.text === 'string')
        .slice(0, 500)
        .map((x) => ({ resourceId: x.resourceId.slice(0, 64), title: str(x.title, 300) ?? '', author: str(x.author, 200), edition: str(x.edition, 60), publisher: str(x.publisher, 200), year: str(x.year, 20), page: Number.isInteger(x.page) ? x.page : undefined, printed: str(x.printed, 20), locator: str(x.locator, 200), text: x.text.slice(0, 20000), at: str(x.at, 40) ?? '' }));
    } else delete n.sources;
  }
  // 연구 서재(선택): 자료 정보는 형식대로 다시 만들고, 본문 조각은 글자만 남긴다 (HTML 을 그리지 않으므로 글자로 충분)
  const L = b.data.library;
  if (L && Array.isArray(L.resources)) {
    const ok = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);
    const resources = (L.resources as unknown as Resource[]).filter((r) => r && ok(r.id)).map((r) => normalizeResource(r));
    const ids = new Set(resources.map((r) => r.id));
    const str = (v: unknown, m: number) => (typeof v === 'string' ? v.slice(0, m) : undefined);
    const files = Array.isArray(L.files) ? L.files.filter((f) => {
      if (!f || !ids.has(f.id)) return false;
      if (hasBase64(f.data)) return true;
      if (f.sha256 !== undefined) throw badAttachment();
      return false;
    }) : undefined;
    b.data.library = {
      resources,
      sections: (Array.isArray(L.sections) ? L.sections : [])
        .filter((x) => x && typeof x.key === 'string' && /^[A-Za-z0-9_-]{1,64}:\d{6}$/.test(x.key) && ids.has(x.key.slice(0, x.key.lastIndexOf(':'))))
        .map((x) => {
          const v = (x.value ?? {}) as Record<string, unknown>;
          return { key: x.key, value: { text: str(v.text, 500000) ?? '', title: str(v.title, 300), page: Number.isInteger(v.page) ? v.page : undefined, printed: str(v.printed, 20), kind: str(v.kind, 20), ...(Array.isArray(v.refs) ? { refs: normalizeRanges(v.refs) } : {}) } };
        }),
      files: files?.map((f) => ({ id: f.id, name: str(f.name, 300) ?? '', type: str(f.type, 100) ?? '', size: Number(f.size) || 0, hash: str(f.hash, 80) ?? '', data: f.data, sha256: f.sha256 })),
      types: Array.isArray(L.types) ? (L.types as { key?: unknown; label?: unknown; group?: unknown; custom?: unknown }[]).filter((t) => t && typeof t.key === 'string' && typeof t.label === 'string').map((t) => ({ key: String(t.key).slice(0, 60), label: String(t.label).slice(0, 60), group: typeof t.group === 'string' ? t.group : 'other', custom: t.custom === true })) : null,
    };
  } else delete b.data.library;
  // 그림(선택): 예전 ID는 임의 생성값일 수 있으므로 별도로 저장한 체크섬만 검증한다.
  if (Array.isArray(b.data.images)) {
    b.data.images = b.data.images
      .filter((x) => {
        const valid = x && typeof x.id === 'string' && IMG_ID.test(x.id) && typeof x.type === 'string' && IMG_TYPES.has(x.type) && hasBase64(x.data);
        if (!valid && x?.sha256 !== undefined) throw badAttachment();
        return valid;
      })
      .map((x) => ({ id: x.id, type: x.type, w: Math.max(1, Math.min(20000, Math.round(Number(x.w)) || 1)), h: Math.max(1, Math.min(20000, Math.round(Number(x.h)) || 1)), pw: Number(x.pw) || undefined, ph: Number(x.ph) || undefined, kind: x.kind === 'photo' || x.kind === 'diagram' ? x.kind : 'image', data: x.data, sha256: x.sha256 }));
  } else delete b.data.images;
  // 아이디어 노트(선택): 형식대로 다시 만들고, 서식 HTML 은 허용 목록으로 정제
  if (Array.isArray(b.data.ideas)) {
    b.data.ideas = b.data.ideas
      .filter((x) => x && typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x.id))
      .map((x) => {
        const n = normalizeIdea(x);
        if (n.rich) n.rich = sanitizeRich(n.rich);
        return n;
      });
  } else delete b.data.ideas;
  // 관련 본문 연결(선택): 형식대로만
  if (Array.isArray(b.data.xrefs)) b.data.xrefs = b.data.xrefs.map(normalizeLink).filter((x): x is PassageLink => !!x);
  else delete b.data.xrefs;
  return b;
}

export async function restoreBackup(file: File) {
  const b = parseBackup(await file.text());
  for (const group of batches([...(b.data.images ?? []), ...(b.data.library?.files ?? [])], 4)) {
    await Promise.all(group.map(async (item) => {
      if (item.sha256 === undefined) return;
      if (!crypto.subtle) throw new Error('첨부 파일 무결성을 확인하려면 HTTPS에서 복원해 주세요.');
      if (typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)) throw badAttachment();
      let bytes: Uint8Array<ArrayBuffer>;
      try {
        bytes = Uint8Array.from(atob(item.data), (c) => c.charCodeAt(0));
      } catch {
        throw badAttachment();
      }
      if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== item.sha256) throw badAttachment();
    }));
  }
  const r = await mergeAll(b.data);
  // 복원한 개인 관주를 열려 있는 본문 관주 표시에 알린다 (lib/passageLinks · components/CrossRefs 와 같은 알림)
  if (b.data.xrefs?.length) globalThis.dispatchEvent?.(new Event('bn-xrefs-changed'));
  // 원본 파일이 백업에 없던 자료: 이 기기에 사본이 없으면 다시 연결해야 열람할 수 있다
  const withFiles = new Set((b.data.library?.files ?? []).map((f) => f.id));
  const needRelink = (b.data.library?.resources ?? []).filter((x) => (x as Resource).file?.fileHash && !withFiles.has(x.id)).length;
  return { ...r, needRelink };
}
