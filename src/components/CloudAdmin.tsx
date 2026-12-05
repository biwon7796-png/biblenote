import { useCallback, useEffect, useState } from 'react';
import { rpc, type Plan } from '../sync/client';

/**
 * 관리자 — 사용자 승인 · 플랜 · 체험/만료일 · 사용자별 한도 · 초대 · 사용량.
 * 서버 함수(bn_admin_*)가 관리자인지 다시 확인하고, 노트 본문은 돌려주지 않는다 (건수 · 크기만).
 */
interface AdminUser {
  user_id: string;
  email: string | null;
  allowed: boolean;
  plan: Plan | null;
  effective: Plan;
  cloud_until: string | null;
  image_quota: number | null;
  record_quota: number | null;
  note: string | null;
  record_count: number;
  record_bytes: number;
  image_count: number;
  image_bytes: number;
  last_sync: string | null;
}
interface Invite {
  email: string;
  plan: Plan;
  days: number | null;
  expires_at: string;
  used_at: string | null;
}
interface AdminData {
  users: AdminUser[];
  invites: Invite[];
  project: { image_bytes: number; image_limit: number; record_bytes: number; record_limit: number };
  signups: 'closed' | 'invite' | 'open';
}

export const PLAN_LABEL: Record<Plan, string> = { ADMIN: '관리자', PREMIUM: '프리미엄', TRIAL: '체험', FREE: '무료 (이 기기만)', EXPIRED: '만료', NONE: '승인 전' };
const MB = 1024 * 1024;
const mb = (b: number) => `${(b / MB).toFixed(b < 10 * MB ? 1 : 0)}MB`;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('ko-KR') : '');
/** 날짜 입력 (yyyy-mm-dd) → 그날 끝 (이 기기 시간) */
const endOf = (d: string) => (d ? new Date(`${d}T23:59:59`).toISOString() : null);
const toInput = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('sv-SE') : '');

export default function CloudAdmin({ toast }: { toast: (m: string) => void }) {
  const [data, setData] = useState<AdminData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await rpc<AdminData>('bn_admin_users', {}));
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  if (err) return <p className="sync-err">관리자 정보를 읽지 못했습니다 — {err}</p>;
  if (!data) return <p className="sheet-note sheet-muted">읽는 중…</p>;
  const p = data.project;
  return (
    <div className="cloud-admin" data-testid="cloud-admin">
      <p className="sheet-note">
        프로젝트 전체 — 그림 {mb(p.image_bytes)} / {mb(p.image_limit)} · 기록 표 {mb(p.record_bytes)} / {mb(p.record_limit)}
        <br />
        새 가입: <b>{data.signups === 'closed' ? '닫힘 (초대도 아직 쓰이지 않음)' : data.signups === 'invite' ? '초대받은 Google 계정만' : '열림'}</b>
        <br />
        <span className="sheet-muted">관리자도 다른 사용자의 노트 내용은 볼 수 없습니다 (건수 · 크기만).</span>
      </p>
      <ul className="ca-users">
        {data.users.map((u) => (
          <UserRow key={u.user_id} u={u} toast={toast} reload={load} />
        ))}
      </ul>
      <InviteForm invites={data.invites} toast={toast} reload={load} closed={data.signups === 'closed'} />
    </div>
  );
}

function UserRow({ u, toast, reload }: { u: AdminUser; toast: (m: string) => void; reload: () => Promise<void> }) {
  const [plan, setPlan] = useState<Plan>(u.allowed ? (u.plan as Plan) : 'TRIAL');
  const [until, setUntil] = useState(toInput(u.cloud_until) || (u.allowed ? '' : toInput(new Date(Date.now() + 14 * 864e5).toISOString())));
  const [img, setImg] = useState(u.image_quota != null ? String(Math.round(u.image_quota / MB)) : '');
  const [rec, setRec] = useState(u.record_quota != null ? String(Math.round(u.record_quota / MB)) : '');
  const [open, setOpen] = useState(false);
  const save = async () => {
    try {
      await rpc('bn_admin_set', {
        p_user: u.user_id,
        p_plan: plan,
        p_until: plan === 'TRIAL' || plan === 'PREMIUM' ? endOf(until) : null,
        p_image_quota: img === '' ? null : Math.round(Number(img) * MB),
        p_record_quota: rec === '' ? null : Math.round(Number(rec) * MB),
      });
      toast(`${u.email ?? '사용자'} — ${PLAN_LABEL[plan]}${until && (plan === 'TRIAL' || plan === 'PREMIUM') ? ` (${until}까지)` : ''} 저장`);
      setOpen(false);
      await reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <li className="ca-user" data-email={u.email ?? ''} data-plan={u.effective}>
      <div className="ca-head">
        <b>{u.email ?? u.user_id.slice(0, 8)}</b> <span className={`ca-plan p-${u.effective}`}>{PLAN_LABEL[u.effective]}</span>
        {u.cloud_until && <span className="sheet-muted"> · {day(u.cloud_until)}까지</span>}
      </div>
      {u.allowed && (
        <div className="sheet-muted ca-usage">
          기록 {u.record_count}건 {mb(u.record_bytes)}
          {u.record_quota != null && ` / ${mb(u.record_quota)}`} · 그림 {u.image_count}개 {mb(u.image_bytes)}
          {u.image_quota != null && ` / ${mb(u.image_quota)}`} · 마지막 동기화 {u.last_sync ? day(u.last_sync) : '없음'}
        </div>
      )}
      {u.effective === 'ADMIN' ? null : !open ? (
        <button type="button" className="link-btn" onClick={() => setOpen(true)}>
          {u.allowed ? '권한 · 한도 바꾸기' : '승인하기'}
        </button>
      ) : (
        <div className="ca-edit">
          <label>
            플랜{' '}
            <select value={plan} onChange={(e) => setPlan(e.target.value as Plan)} aria-label="플랜">
              {(['TRIAL', 'PREMIUM', 'FREE', 'EXPIRED'] as Plan[]).map((x) => (
                <option key={x} value={x}>
                  {PLAN_LABEL[x]}
                </option>
              ))}
            </select>
          </label>
          {(plan === 'TRIAL' || plan === 'PREMIUM') && (
            <label>
              {plan === 'TRIAL' ? '체험 끝' : '이용 끝 (비우면 기한 없음)'} <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} aria-label="끝나는 날" />
            </label>
          )}
          <label>
            그림 한도 MB <input type="number" min={0} max={900} value={img} placeholder="기본" onChange={(e) => setImg(e.target.value)} aria-label="그림 한도" />
          </label>
          <label>
            기록 한도 MB <input type="number" min={0} max={200} value={rec} placeholder="기본" onChange={(e) => setRec(e.target.value)} aria-label="기록 한도" />
          </label>
          <div className="btn-row">
            <button type="button" className="btn primary" onClick={() => void save()} disabled={plan === 'TRIAL' && !until}>
              저장
            </button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              취소
            </button>
          </div>
          <p className="sheet-note sheet-muted">만료 · 무료로 바꿔도 이 사용자의 자료는 지워지지 않습니다 (받기 · 내보내기만 가능, 다시 바꾸면 이어서 동기화).</p>
        </div>
      )}
    </li>
  );
}

function InviteForm({ invites, toast, reload, closed }: { invites: Invite[]; toast: (m: string) => void; reload: () => Promise<void>; closed: boolean }) {
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState<Plan>('TRIAL');
  const [days, setDays] = useState('14');
  const send = async () => {
    try {
      await rpc('bn_admin_invite', { p_email: email, p_plan: plan, p_days: plan === 'FREE' ? null : days ? Number(days) : null });
      setEmail('');
      toast('초대를 저장했습니다');
      await reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <div className="ca-invite">
      <h4>초대</h4>
      {closed && <p className="sheet-note sheet-muted">지금은 새 가입이 닫혀 있어, 초대는 가입 정책을 바꾼 뒤(별도 승인)에 쓰입니다.</p>}
      <div className="ca-edit">
        <input type="email" value={email} placeholder="Google 이메일" onChange={(e) => setEmail(e.target.value)} aria-label="초대할 이메일" />
        <select value={plan} onChange={(e) => setPlan(e.target.value as Plan)} aria-label="초대 플랜">
          {(['TRIAL', 'PREMIUM', 'FREE'] as Plan[]).map((x) => (
            <option key={x} value={x}>
              {PLAN_LABEL[x]}
            </option>
          ))}
        </select>
        {plan !== 'FREE' && (
          <label>
            기간(일) <input type="number" min={1} max={3660} value={days} onChange={(e) => setDays(e.target.value)} aria-label="이용 기간 일수" />
          </label>
        )}
        <button type="button" className="btn" onClick={() => void send()} disabled={!/^\S+@\S+\.\S+$/.test(email) || (plan === 'TRIAL' && !days)}>
          초대 저장
        </button>
      </div>
      {!!invites.length && (
        <ul className="ca-invites">
          {invites.map((i) => (
            <li key={i.email}>
              {i.email} · {PLAN_LABEL[i.plan]}
              {i.days ? ` ${i.days}일` : ''} · {i.used_at ? `가입함 ${day(i.used_at)}` : `${day(i.expires_at)}까지 유효`}{' '}
              {!i.used_at && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={async () => {
                    try {
                      await rpc('bn_admin_revoke_invite', { p_email: i.email });
                      await reload();
                    } catch (e) {
                      toast((e as Error).message);
                    }
                  }}
                >
                  취소
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
