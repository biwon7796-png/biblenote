import { useState, type FormEvent } from 'react';
import { downloadBackup } from '../data/backup';
import { imageStorage, rpc, type StoredObject } from '../sync/client';
import { exportCloudImage, exportCloudText, type AdminCloud, type CloudProfile } from '../sync/cloudPlans';
import { payPreview } from '../sync/commerce';
import { Commerce } from './Commerce';

const MIB = 1024 ** 2;
const usage = (used: number, limit: number) => `${(used / MIB).toFixed(1)} / ${(limit / MIB).toFixed(1)} MiB`;
const date = (iso: string) => new Date(iso).toLocaleString('ko-KR');
const localDate = (iso: string) => {
  const value = new Date(iso);
  return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function CloudAccess({ profile, checkPlan, toast }: { profile: CloudProfile; checkPlan: () => Promise<void>; toast: (message: string) => void }) {
  const [files, setFiles] = useState<StoredObject[] | null>(null);
  const [working, setWorking] = useState(false);
  const uid = profile.user_id;
  async function run(action: () => Promise<unknown>) {
    setWorking(true);
    try { await action(); }
    catch (error) { toast((error as Error).message); }
    finally { setWorking(false); }
  }
  return (
    <div className="sync-conf" data-testid="cloud-access">
      <p className="sheet-note">
        이용 상태 <strong>{profile.status}</strong>{profile.is_admin && ' · 관리자'}
        {profile.ends_at && <> · 이용 기한 {date(profile.ends_at)}</>}
        <br />연구 데이터 {usage(profile.text_bytes, profile.text_limit)} · 그림 {usage(profile.image_bytes, profile.image_limit)}
        <br />그림 한 개 최대 {(profile.file_limit / MIB).toFixed(1)} MiB
      </p>
      {profile.status === 'EXPIRED' ? (
        // 사용자 연구 자산 보호 원칙 (docs/COMMERCE.md §0) — Captain 승인 문구
        <div className="sync-warn" role="status" data-testid="plan-ended">
          <b>구독이 종료되었습니다.</b> 기존 연구 자료는 안전하게 보존됩니다. 로컬에서 계속 연구하고 자료를 백업할 수 있습니다.
          새로운 클라우드 업로드 및 자동 동기화는 중단됩니다.
          <div className="btn-row">
            <button className="btn" type="button" disabled={working} onClick={() => void run(async () => { await downloadBackup(false); toast('이 기기 자료를 백업 파일로 저장했습니다'); })}>
              이 기기 자료 백업
            </button>
          </div>
        </div>
      ) : !profile.can_write && <p className="sheet-note">이 기기에서 계속 연구할 수 있습니다. 이용 권한이 다시 활성화되면 동기화를 재개할 수 있습니다.</p>}
      <div className="btn-row">
        <button className="btn" type="button" disabled={working} onClick={() => void run(checkPlan)}>이용 상태 새로고침</button>
        {profile.can_read && <>
          <button className="btn" type="button" disabled={working} onClick={() => void run(() => exportCloudText(uid))}>클라우드 연구 백업 내려받기</button>
          <button className="btn" type="button" disabled={working} onClick={() => void run(async () => setFiles(await imageStorage(uid).list()))}>클라우드 그림 목록</button>
        </>}
      </div>
      {files && (files.length ? <ul aria-label="내 클라우드 그림">
        {files.map((file) => <li key={file.id}><button className="link-btn" type="button" disabled={working} onClick={() => void run(() => exportCloudImage(uid, file.id))}>
          {file.id.slice(0, 12)} · {Math.ceil(file.size / 1024)} KiB 내려받기
        </button></li>)}
      </ul> : <p className="sheet-note">클라우드에 저장된 그림이 없습니다.</p>)}
      {profile.is_admin && <CloudAdmin uid={uid} toast={toast} />}
      {payPreview() && <Commerce profile={profile} checkPlan={checkPlan} toast={toast} />}
    </div>
  );
}

function CloudAdmin({ uid, toast }: { uid: string; toast: (message: string) => void }) {
  const [admin, setAdmin] = useState<AdminCloud | null>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const account = admin?.users.find((user) => user.user_id === selected);
  const reload = async () => setAdmin(await rpc<AdminCloud>('bn_cloud_admin_list', {}, uid));

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try { await action(); }
    catch (error) { toast((error as Error).message); }
    finally { setBusy(false); }
  }
  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void run(async () => {
      await rpc('bn_cloud_invite', {
        target_email: fields.get('email'),
        invite_until: new Date(String(fields.get('until'))).toISOString(),
      }, uid);
      form.reset();
      await reload();
      toast('Google 계정 초대를 등록했습니다');
    });
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account) return;
    const form = new FormData(event.currentTarget);
    const until = String(form.get('until'));
    const plan = String(form.get('plan'));
    void run(async () => {
      if (plan !== 'FREE' && !until) throw new Error('이용 기한을 입력해 주세요');
      await rpc('bn_cloud_set_plan', {
        target_user: account.user_id, new_plan: plan,
        valid_until: plan === 'FREE' ? null : new Date(until).toISOString(),
        max_text: Math.round(Number(form.get('text')) * MIB),
        max_images: Math.round(Number(form.get('images')) * MIB),
        max_file: Math.round(Number(form.get('file')) * MIB),
      }, uid);
      await reload();
      toast('이용 권한과 저장 한도를 저장했습니다');
    });
  }
  return (
    <details className="sync-more" onToggle={(event) => { if (event.currentTarget.open && !admin && !busy) void run(reload); }}>
      <summary>클라우드 관리</summary>
      <button className="btn" type="button" disabled={busy} onClick={() => void run(reload)}>관리 현황 새로고침</button>
      {admin && <>
        <p className="sheet-note">
          프로젝트 연구 데이터 {usage(admin.capacity.text_bytes, admin.capacity.text_limit)} · 그림 {usage(admin.capacity.image_bytes, admin.capacity.image_limit)}
          <br />가입 {admin.capacity.signup_enabled ? '초대 계정 허용' : '닫힘'}
        </p>
        <form onSubmit={invite} className="btn-row">
          <label>Google 이메일 <input type="email" name="email" required maxLength={254} /></label>
          <label>초대 기한 (현지 시각) <input type="datetime-local" name="until" required /></label>
          <button className="btn" type="submit" disabled={busy}>초대 등록</button>
        </form>
        {!!admin.invites.length && <ul aria-label="대기 중인 초대">{admin.invites.map((entry) => <li key={entry.email}>{entry.email} · {date(entry.expires_at)}</li>)}</ul>}
        <label>이용 권한 관리 대상 <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">계정 선택</option>
          {admin.users.map((user) => <option key={user.user_id} value={user.user_id}>{user.email} · {user.status}</option>)}
        </select></label>
        {account && <form key={`${account.user_id}:${account.plan}:${account.ends_at}:${account.text_limit}:${account.image_limit}:${account.file_limit}`} onSubmit={save}>
          <p className="sheet-note">연구 데이터 {usage(account.text_bytes, account.text_limit)} · 그림 {usage(account.image_bytes, account.image_limit)}</p>
          <label>이용 권한 <select name="plan" defaultValue={account.plan}>
            <option>FREE</option><option>TRIAL</option><option>PREMIUM</option>
          </select></label>
          <label>이용 기한 (현지 시각) <input type="datetime-local" name="until" defaultValue={account.ends_at ? localDate(account.ends_at) : ''} /></label>
          <label>연구 데이터 한도 (MiB) <input type="number" name="text" min="0" max="300" step="any" defaultValue={account.text_limit / MIB} required /></label>
          <label>그림 합계 한도 (MiB) <input type="number" name="images" min="0" max="900" step="any" defaultValue={account.image_limit / MIB} required /></label>
          <label>그림 하나당 한도 (MiB) <input type="number" name="file" min="0" max="10" step="any" defaultValue={account.file_limit / MIB} required /></label>
          <button className="btn primary" type="submit" disabled={busy}>이용 권한 저장</button>
        </form>}
      </>}
    </details>
  );
}
