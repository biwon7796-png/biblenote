import { BACKUP_FORMAT, type BackupFile } from '../data/backup';
import { DATA_SCHEMA_VERSION } from '../data/db';
import { imageStorage, MissingRpc, rpc } from './client';
import type { Api } from './engine';

export type CloudPlan = 'FREE' | 'TRIAL' | 'PREMIUM';
export interface CloudProfile {
  user_id: string;
  plan: CloudPlan;
  status: CloudPlan | 'EXPIRED';
  ends_at: string | null;
  can_read: boolean;
  can_write: boolean;
  is_admin: boolean;
  text_bytes: number;
  image_bytes: number;
  text_limit: number;
  image_limit: number;
  file_limit: number;
}

export interface AdminCloud {
  users: (CloudProfile & { email: string })[];
  invites: { email: string; expires_at: string }[];
  capacity: {
    signup_enabled: boolean;
    text_bytes: number;
    image_bytes: number;
    text_limit: number;
    image_limit: number;
  };
}

export async function cloudProfile(uid: string) {
  try {
    const profile = await rpc<CloudProfile>('bn_cloud_status', {}, uid);
    if (profile.user_id !== uid) throw new Error('클라우드 계정을 확인할 수 없습니다');
    return profile;
  } catch (error) {
    // Deployments served by the earlier allowlist-only schema keep using its RLS.
    if (error instanceof MissingRpc) return null;
    throw error;
  }
}

function saveFile(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 1500);
}

/** Export copies without importing them, sending edits, or changing sync cursors. */
export async function exportCloudText(uid: string) {
  type Rows = Awaited<ReturnType<Api['pull']>>;
  const latest = new Map<string, Rows[number]>();
  let since = 0;
  for (;;) {
    const rows = await rpc<Rows>('bn_pull', { since, max_rows: 500 }, uid);
    for (const row of rows) {
      latest.set(`${row.kind}:${row.id}`, row);
      since = Math.max(since, row.rev);
    }
    if (rows.length < 500) break;
  }
  const live = [...latest.values()].filter((row) => row.data && !row.deleted);
  const records = <K extends 'underlines' | 'notes' | 'studyNotes' | 'sermons'>(kind: string) =>
    live.filter((row) => row.kind === kind).map((row) => ({ ...row.data, id: row.id })) as unknown as NonNullable<BackupFile['data'][K]>;
  const data = {
    underlines: records<'underlines'>('underline'),
    notes: records<'notes'>('note'),
    studyNotes: records<'studyNotes'>('study'),
    sermons: records<'sermons'>('sermon'),
  };
  const exportedAt = new Date().toISOString();
  const backup: BackupFile = {
    format: BACKUP_FORMAT, schemaVersion: DATA_SCHEMA_VERSION, appVersion: __APP_VERSION__, exportedAt,
    counts: { underlines: data.underlines.length, notes: data.notes.length, studyNotes: data.studyNotes.length, sermons: data.sermons.length },
    data,
  };
  saveFile(new Blob([JSON.stringify(backup)], { type: 'application/json' }), `biblenote-cloud-${exportedAt.slice(0, 10)}.json`);
}

export async function exportCloudImage(uid: string, id: string) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw new Error('그림 번호가 올바르지 않습니다');
  const blob = await imageStorage(uid).get(id);
  if (!blob) throw new Error('클라우드에 이 그림이 없습니다');
  const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }[blob.type];
  if (!extension) throw new Error('지원하는 그림 형식이 아닙니다');
  saveFile(blob, `${id}.${extension}`);
}
