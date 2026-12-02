import { useCallback, useEffect, useRef, useState } from 'react';
import { getDB } from '../data/db';
import { createBackup } from '../data/backup';
import { AuthExpired, completeLogin, loadSession, logout as signOut, rpc, startLogin, syncConfigured, type Session } from './client';
import { AccountMismatch, CloudWiped, loadState, pendingCount, resetSyncMarks, saveState, syncOnce, type Api, type PushItem, type PushResult, type SyncReport, type SyncState } from './engine';

export type SyncStatus = 'off' | 'consent' | 'syncing' | 'synced' | 'pending' | 'offline' | 'conflict' | 'error' | 'account' | 'expired';
export const STATUS_LABEL: Record<SyncStatus, string> = {
  off: '이 기기에만 저장',
  consent: '동기화 시작 전 — 확인 필요',
  syncing: '동기화 중',
  synced: '클라우드 동기화 완료',
  pending: '동기화 대기',
  offline: '오프라인 — 기기에 저장됨',
  conflict: '충돌 확인 필요',
  error: '동기화 오류 — 기기에 저장됨',
  account: '계정 확인 필요',
  expired: '다시 로그인 필요',
};

const api: Api = {
  pull: (since) => rpc('bn_pull', { since, max_rows: 500 }),
  push: (items: PushItem[]) => rpc<PushResult[]>('bn_push', { items }),
};
const PREBACKUP = 'sync:prebackup';

/**
 * 앱 전역 동기화 상태. 로그인하지 않았거나 서버 설정이 없으면 아무것도 하지 않는다(기존 사용 그대로).
 * 자동: 앱을 열 때 · 앱으로 돌아올 때 · 다시 연결될 때 · 보낼 변경이 있으면 잠시 뒤 · 그 밖에 몇 분마다.
 */
export function useSync(p: { flush: () => void; onApplied: () => void; toast: (m: string) => void }) {
  const configured = syncConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [state, setState] = useState<SyncState | null>(null);
  const [pending, setPending] = useState(0);
  const [status, setStatus] = useState<SyncStatus>('off');
  const [online, setOnline] = useState(() => navigator.onLine);
  const [mismatch, setMismatch] = useState<string | null>(null);
  const busy = useRef(false);
  const cb = useRef(p);
  cb.current = p;

  const refreshInfo = useCallback(async () => {
    const st = await loadState();
    setState(st);
    const n = await pendingCount();
    setPending(n);
    return { st, n };
  }, []);

  /** 클라우드 자료 삭제 뒤: 로그아웃 + 동기화 기록만 지움 (다시 올리려면 사용자가 다시 로그인) */
  const stopAfterWipe = useCallback(async () => {
    await signOut();
    await resetSyncMarks();
    const st = await loadState();
    await saveState({ ...st, wipedAt: new Date().toISOString() });
    setSession(null);
    setMismatch(null);
    await refreshInfo();
    setStatus('off');
  }, [refreshInfo]);

  const run = useCallback(
    async (manual = false): Promise<SyncReport | null> => {
      const s = await loadSession();
      if (!configured || !s || busy.current) return null;
      // 이 기기에서 아직 동기화한 적이 없으면, 사용자가 ‘동기화 시작’ 을 직접 누르기 전에는 아무것도 보내거나 받지 않는다
      // (전에 다른 계정과 동기화한 기기는 계정 확인 단계가 먼저 — syncOnce 의 AccountMismatch)
      const pre = await loadState();
      if (!pre.userId && pre.consent !== s.user.id) {
        setStatus('consent');
        await refreshInfo();
        return null;
      }
      if (!navigator.onLine) {
        setStatus('offline');
        return null;
      }
      busy.current = true;
      setStatus('syncing');
      try {
        cb.current.flush();
        const st0 = await loadState();
        // 첫 동기화 전에 이 기기 자료의 복구용 사본을 만들어 둔다 (기존 백업 형식)
        // 노트 그림(img:)은 동기화가 건드리지 않으므로 사본에 넣지 않는다 (같은 그림을 저장소에 두 번 두지 않게)
        if (!st0.userId && !st0.preBackupAt) {
          const backup = await createBackup(false, false);
          await (await getDB()).put('meta', { key: PREBACKUP, value: backup });
          await saveState({ ...st0, preBackupAt: backup.exportedAt });
        }
        const r = await syncOnce(api, s.user.id, s.user.email);
        if (r.changedLocal) cb.current.onApplied();
        const { st, n } = await refreshInfo();
        setStatus(st.conflicts.length ? 'conflict' : n ? 'pending' : 'synced');
        if (manual || r.conflicts || r.restoredEdits) {
          const bits = [r.pulled && `받음 ${r.pulled}`, r.pushed && `보냄 ${r.pushed}`, r.merged && `자동 병합 ${r.merged}`, r.conflicts && `충돌 ${r.conflicts} (양쪽 보존)`, r.restoredEdits && `삭제·수정 엇갈림 ${r.restoredEdits} (수정본 살림)`].filter(Boolean);
          cb.current.toast(`동기화 완료${bits.length ? ' — ' + bits.join(' · ') : ' — 바뀐 것 없음'}`);
        }
        return r;
      } catch (e) {
        if (e instanceof CloudWiped) {
          // 다른 기기에서 클라우드 자료를 지웠다 → 이 기기 자료를 다시 올리지 않도록 동기화를 멈춘다 (자료는 그대로)
          await stopAfterWipe();
          cb.current.toast('클라우드 자료가 삭제되어 이 기기의 동기화를 멈췄습니다 — 자료는 이 기기에 그대로 있습니다');
        } else if (e instanceof AccountMismatch) {
          setMismatch(e.previous);
          setStatus('account');
        } else if (e instanceof AuthExpired) setStatus('expired');
        else {
          setStatus(navigator.onLine ? 'error' : 'offline');
          const st = await loadState();
          await saveState({ ...st, lastError: (e as Error).message });
          setState({ ...st, lastError: (e as Error).message });
          if (manual) cb.current.toast(`동기화하지 못했습니다 — ${(e as Error).message}. 자료는 이 기기에 그대로 있습니다`);
        }
        return null;
      } finally {
        busy.current = false;
      }
    },
    [configured, refreshInfo, stopAfterWipe],
  );

  // 시작: 로그인에서 돌아왔는지 확인 → 세션 · 상태 → 자동 동기화
  useEffect(() => {
    if (!configured) return;
    void (async () => {
      try {
        const fresh = await completeLogin();
        if (fresh) cb.current.toast(`${fresh.user.email ?? '계정'} 으로 로그인했습니다`);
      } catch (e) {
        cb.current.toast((e as Error).message);
      }
      const s = await loadSession();
      setSession(s);
      const { st } = await refreshInfo();
      if (s && st.auto) void run();
      else setStatus(s ? 'pending' : 'off');
    })();
  }, [configured, refreshInfo, run]);

  // 앱으로 돌아올 때 · 다시 연결될 때 · 주기적으로 (보낼 것이 있으면 바로)
  useEffect(() => {
    if (!configured || !session) return;
    const auto = () => state?.auto !== false;
    const vis = () => document.visibilityState === 'visible' && auto() && void run();
    const on = () => (setOnline(true), auto() && void run());
    const off = () => (setOnline(false), setStatus('offline'));
    document.addEventListener('visibilitychange', vis);
    addEventListener('online', on);
    addEventListener('offline', off);
    const t = window.setInterval(async () => {
      if (document.visibilityState !== 'visible' || busy.current) return;
      const { n } = await refreshInfo();
      if (!navigator.onLine) return setStatus('offline');
      if (auto() && n > 0) void run();
      else if (n > 0) setStatus('pending');
    }, 15000);
    const slow = window.setInterval(() => document.visibilityState === 'visible' && auto() && void run(), 5 * 60000);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      removeEventListener('online', on);
      removeEventListener('offline', off);
      window.clearInterval(t);
      window.clearInterval(slow);
    };
  }, [configured, session, state?.auto, run, refreshInfo]);

  const actions = {
    login: () => void startLogin(),
    /** 보낼 변경 수를 지금 다시 센다 (저장 대기열을 먼저 비움) */
    countPending: async () => {
      cb.current.flush();
      return (await refreshInfo()).n;
    },
    syncNow: () => void run(true),
    /** 이 기기 자료로 첫 동기화 시작 (사용자가 직접 고른 경우만) */
    startSync: async () => {
      const s = await loadSession();
      if (!s) return;
      const st = await loadState();
      await saveState({ ...st, consent: s.user.id });
      await refreshInfo();
      void run(true);
    },
    setAuto: async (auto: boolean) => {
      setState((x) => (x ? { ...x, auto } : x));
      const st = await loadState();
      await saveState({ ...st, auto });
      await refreshInfo();
      if (auto) void run();
    },
    setSermon: async (on: boolean) => {
      setState((x) => (x ? { ...x, scopes: { ...x.scopes, sermon: on } } : x));
      const st = await loadState();
      // 다시 켜면 처음부터 다시 받는다 (꺼 둔 동안 건너뛴 설교 판을 놓치지 않게 — 이미 받은 판은 기준판 번호로 걸러짐)
      await saveState({ ...st, scopes: { ...st.scopes, sermon: on }, lastRev: on && !st.scopes.sermon ? 0 : st.lastRev });
      await refreshInfo();
    },
    dismissConflict: async (kind: string, id: string) => {
      const st = await loadState();
      await saveState({ ...st, conflicts: st.conflicts.filter((c) => !(c.kind === kind && c.id === id)) });
      const { st: s2, n } = await refreshInfo();
      setStatus(s2.conflicts.length ? 'conflict' : n ? 'pending' : 'synced');
    },
    /** 로그아웃: 기기 안 자료는 그대로. 같은 계정으로 다시 들어오면 이어서 동기화 */
    logout: async () => {
      await signOut();
      setSession(null);
      setStatus('off');
    },
    /** 다른 계정으로 바꾼 뒤 이 기기 자료를 새 계정에 합치기 (사용자가 고른 경우만) */
    adoptAccount: async () => {
      await resetSyncMarks();
      const s = await loadSession();
      if (s) await saveState({ ...(await loadState()), consent: s.user.id });
      setMismatch(null);
      await refreshInfo();
      void run(true);
    },
    /** 동기화 해제: 로그아웃 + 이 기기의 동기화 표시만 지움 (연구 자료는 그대로) */
    disconnect: async () => {
      await signOut();
      await resetSyncMarks();
      setSession(null);
      setMismatch(null);
      await refreshInfo();
      setStatus('off');
    },
    /** 클라우드에 있는 이 계정의 동기화 자료 삭제 (기기 안 자료는 그대로) */
    wipeCloud: async () => {
      const n = await rpc<number>('bn_wipe', {});
      await stopAfterWipe();
      return n;
    },
    downloadPreBackup: async () => {
      const v = (await (await getDB()).get('meta', PREBACKUP))?.value;
      if (!v) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(v, null, 2)], { type: 'application/json' }));
      a.download = `biblenote-before-sync-${String((v as { exportedAt: string }).exportedAt).slice(0, 10)}.json`;
      document.body.append(a);
      a.click();
      setTimeout(() => (a.remove(), URL.revokeObjectURL(a.href)), 1500);
    },
  };
  return { configured, session, state, pending, status: configured && session ? (online ? status : 'offline') : 'off', mismatch, actions };
}
export type SyncApi = ReturnType<typeof useSync>;
