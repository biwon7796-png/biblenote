import { useCallback, useEffect, useRef, useState } from 'react';
import { getDB } from '../data/db';
import { createBackup } from '../data/backup';
import { setMissingReason } from '../editor/images';
import { AuthExpired, completeLogin, imageStorage, loadSession, logout as signOut, PlanReadOnly, rpc, startLogin, syncConfigured, type Session } from './client';
import { cloudProfile, type CloudProfile } from './cloudPlans';
import { AccountMismatch, CloudWiped, loadState, pendingCount, resetSyncMarks, saveState, syncOnce, type Api, type PushItem, type PushResult, type SyncReport, type SyncState } from './engine';
import { cloudEntry, FAIL_TEXT, loadFails } from './imageIndex';
import { cleanupCandidates, imageInfo, imagesChanged, imageWork, runCleanup, syncImages, type Cleanup, type ImageInfo } from './imageSync';

export type SyncStatus = 'off' | 'consent' | 'syncing' | 'synced' | 'pending' | 'offline' | 'conflict' | 'error' | 'account' | 'expired' | 'read-only';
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
  'read-only': '클라우드 쓰기 중지',
};

const accountApi = (uid: string): Api => ({
  pull: (since) => rpc('bn_pull', { since, max_rows: 500 }, uid),
  push: (items: PushItem[]) => rpc<PushResult[]>('bn_push', { items }, uid),
});
const PREBACKUP = 'sync:prebackup';

/** 이 기기에 없는 그림이 왜 없는지 (편집기 · 보기 화면의 ‘없음’ 자리 안내) — 동기화 설정이 있는 경우만 */
if (syncConfigured())
  setMissingReason(async (id) => {
    if (!(await loadSession())) return null;
    const st = await loadState();
    const c = await cloudEntry(id);
    const inCloud = !!c && !c.deleted && !c.missing;
    if (!st.images?.on) return inCloud ? '다른 기기에서 넣은 그림입니다\n설정 → 개인 클라우드 동기화에서 ‘그림도 동기화’ 를 켜면 이 기기로 받습니다' : null;
    const f = (await loadFails())[id];
    if (f && f.dir === 'down') return `그림을 받지 못했습니다 — ${FAIL_TEXT[f.reason]}\n설정 → 개인 클라우드 동기화에서 다시 시도할 수 있습니다`;
    if (inCloud) return navigator.onLine ? '클라우드에서 그림을 받는 중입니다…' : '오프라인 — 다시 연결되면 클라우드에서 그림을 받습니다';
    return '다른 기기에서 아직 올리지 않은 그림입니다\n그 기기에서 그림 동기화가 끝나면 받습니다';
  });

/**
 * 앱 전역 동기화 상태. 로그인하지 않았거나 서버 설정이 없으면 아무것도 하지 않는다(기존 사용 그대로).
 * 자동: 앱을 열 때 · 앱으로 돌아올 때 · 다시 연결될 때 · 보낼 변경이 있으면 잠시 뒤 · 그 밖에 몇 분마다.
 */
export function useSync(p: { flush: () => void; onApplied: () => void; toast: (m: string) => void }) {
  const configured = syncConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [plan, setPlan] = useState<CloudProfile | null>(null);
  const previousPlan = useRef<CloudProfile | null>(null);
  const [state, setState] = useState<SyncState | null>(null);
  const [pending, setPending] = useState(0);
  const [status, setStatus] = useState<SyncStatus>('off');
  const [online, setOnline] = useState(() => navigator.onLine);
  const [mismatch, setMismatch] = useState<string | null>(null);
  const [images, setImages] = useState<ImageInfo | null>(null);
  const [progress, setProgress] = useState<{ dir: 'up' | 'down'; done: number; total: number } | null>(null);
  const busy = useRef(false);
  const retryNext = useRef(false);
  const again = useRef<boolean | 'auto'>(false);
  const cb = useRef(p);
  cb.current = p;

  const refreshPlan = useCallback(async (uid: string) => {
    const value = await cloudProfile(uid);
    if ((await loadSession())?.user.id !== uid) throw new AuthExpired('계정이 바뀌었습니다');
    if (previousPlan.current?.user_id === uid && !previousPlan.current.can_write && value?.can_write) {
      retryNext.current = true;
    }
    previousPlan.current = value;
    setPlan(value);
    return value;
  }, []);

  const refreshInfo = useCallback(async () => {
    const st = await loadState();
    setState(st);
    const n = await pendingCount();
    setPending(n);
    const info = await imageInfo(st.scopes).catch(() => null);
    setImages(info);
    // 그림: 켜 둔 경우만, 할 수 있는 일(용량 · 실패로 멈춘 것 제외)만 센다
    const ni = st.images?.on && st.userId ? await imageWork(st.scopes).catch(() => 0) : 0;
    return { st, n, ni };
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
      if (!configured || !s) return null;
      if (busy.current) {
        // 이미 동기화 중 (자동) → 끝난 뒤 한 번 더 (사용자가 방금 켠 그림 동기화 · 지금 동기화가 묻히지 않게)
        again.current = again.current || manual || 'auto';
        return null;
      }
      if (!navigator.onLine) {
        setStatus('offline');
        return null;
      }
      busy.current = true;
      setStatus('syncing');
      try {
        const access = await refreshPlan(s.user.id);
        if (access && !access.can_write) {
          setStatus('read-only');
          return null;
        }
        const st0 = await loadState();
        // Access metadata may be fetched on login; research records still require consent.
        if (!st0.userId && st0.consent !== s.user.id) {
          setStatus('consent');
          await refreshInfo();
          return null;
        }
        cb.current.flush();
        // 첫 동기화 전에 이 기기 자료의 복구용 사본을 만들어 둔다 (기존 백업 형식)
        // 노트 그림(img:)은 동기화가 건드리지 않으므로 사본에 넣지 않는다 (같은 그림을 저장소에 두 번 두지 않게)
        if (!st0.userId && !st0.preBackupAt) {
          const backup = await createBackup(false, false);
          await (await getDB()).put('meta', { key: PREBACKUP, value: backup });
          await saveState({ ...st0, preBackupAt: backup.exportedAt });
        }
        const api = accountApi(s.user.id);
        const r = await syncOnce(api, s.user.id, s.user.email);
        if (r.changedLocal) cb.current.onApplied();
        // 그림 파일 (사용자가 켠 경우만) — 노트 동기화가 끝난 다음 (같은 계정 · 클라우드 삭제 확인 뒤)
        let ir: Awaited<ReturnType<typeof syncImages>> | null = null;
        const s1 = await loadState();
        if (s1.images?.on) {
          try {
            ir = await syncImages(api, imageStorage(s.user.id), { scopes: s1.scopes, device: s1.deviceId, seen: s1.lastRev, retry: retryNext.current, onProgress: setProgress });
            retryNext.current = false;
            const s2 = await loadState();
            await saveState({ ...s2, images: { ...s2.images!, lastSync: new Date().toISOString(), lastError: ir.paused ? '클라우드 무료 용량이 거의 차 새 그림 올리기를 멈췄습니다' : undefined } });
          } catch (e) {
            if (e instanceof CloudWiped || e instanceof AuthExpired) throw e;
            const s2 = await loadState();
            await saveState({ ...s2, images: { ...s2.images!, lastError: (e as Error).message } });
            if (manual) cb.current.toast(`그림을 동기화하지 못했습니다 — ${(e as Error).message}. 그림은 이 기기에 그대로 있습니다`);
          } finally {
            setProgress(null);
          }
        }
        const { st, n, ni } = await refreshInfo();
        setStatus(st.conflicts.length ? 'conflict' : n || ni ? 'pending' : 'synced');
        if (manual || r.conflicts || r.restoredEdits) {
          const bits = [r.pulled && `받음 ${r.pulled}`, r.pushed && `보냄 ${r.pushed}`, ir?.up && `그림 올림 ${ir.up}`, ir?.down && `그림 받음 ${ir.down}`, ir?.failed && `그림 실패 ${ir.failed}`, r.merged && `자동 병합 ${r.merged}`, r.conflicts && `충돌 ${r.conflicts} (양쪽 보존)`, r.restoredEdits && `삭제·수정 엇갈림 ${r.restoredEdits} (수정본 살림)`].filter(Boolean);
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
        } else if (e instanceof PlanReadOnly) {
          await refreshPlan(s.user.id).catch(() => null);
          setStatus('read-only');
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
        if (again.current) {
          const m = again.current === true;
          again.current = false;
          setTimeout(() => void runRef.current?.(m), 0);
        }
      }
    },
    [configured, refreshInfo, refreshPlan, stopAfterWipe],
  );

  const runRef = useRef(run);
  runRef.current = run;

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
      else {
        setStatus(s ? 'pending' : 'off');
        if (s && navigator.onLine) {
          try {
            const value = await refreshPlan(s.user.id);
            if (value && !value.can_write) setStatus('read-only');
          } catch (error) {
            if (error instanceof AuthExpired) setStatus('expired');
          }
        }
      }
    })();
  }, [configured, refreshInfo, refreshPlan, run]);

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
      const { n, ni } = await refreshInfo();
      if (!navigator.onLine) return setStatus('offline');
      if (auto() && n + ni > 0) void run();
      else if (n + ni > 0 && plan?.can_write !== false) setStatus('pending');
    }, 15000);
    const slow = window.setInterval(() => document.visibilityState === 'visible' && auto() && void run(), 5 * 60000);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      removeEventListener('online', on);
      removeEventListener('offline', off);
      window.clearInterval(t);
      window.clearInterval(slow);
    };
  }, [configured, session, state?.auto, run, refreshInfo, plan?.can_write]);

  const actions = {
    login: () => void startLogin(),
    checkPlan: async () => {
      const s = await loadSession();
      if (!s) return;
      const value = await refreshPlan(s.user.id);
      if (value && !value.can_write) setStatus('read-only');
      else if (status === 'read-only') {
        const current = await loadState();
        setStatus(!current.userId && current.consent !== s.user.id ? 'consent' : 'pending');
      }
    },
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
      const repull = on && !st.scopes.sermon;
      await saveState({ ...st, scopes: { ...st.scopes, sermon: on }, lastRev: repull ? 0 : st.lastRev, seenRev: repull ? Math.max(st.seenRev ?? 0, st.lastRev) : st.seenRev });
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
    /**
     * 클라우드에 있는 이 계정의 동기화 자료 삭제 — 노트 기록과 그림 파일 모두 (이 기기 · 다른 기기 안 자료와 그림 원본은 그대로).
     * 순서: 삭제 표시(bn_wipe) 먼저 → 그 뒤에는 다른 기기의 올리기가 서버에서 거절됨 → 그림 파일 지우기 → 한 번 더 확인해 그사이 들어온 파일도 지움
     */
    wipeCloud: async () => {
      const s = await loadSession();
      if (!s) throw new AuthExpired('로그인이 필요합니다');
      const n = await rpc<number>('bn_wipe', {}, s.user.id);
      let files = 0;
      if (s) {
        const store = imageStorage(s.user.id);
        for (let pass = 0; pass < 2; pass++) {
          const ids = (await store.list().catch(() => [])).map((o) => o.id);
          if (ids.length) files += await store.remove(ids).catch(() => 0);
          if (!pass) await new Promise((r) => setTimeout(r, 1500));
        }
      }
      await stopAfterWipe();
      return { records: n, files };
    },
    /** 그림 동기화 켜기 — 사용자가 그림 수 · 용량을 보고 직접 고른 경우만 */
    setImages: async (on: boolean) => {
      const st = await loadState();
      await saveState({ ...st, images: on ? { on: true, consentAt: st.images?.consentAt ?? new Date().toISOString(), lastSync: st.images?.lastSync } : st.images ? { ...st.images, on: false } : undefined });
      await refreshInfo();
      imagesChanged();
      if (on) void run(true);
    },
    /** 실패한 그림 다시 시도 (자동으로 다시 하지 않는 실패도 포함) */
    retryImages: () => {
      retryNext.current = true;
      void run(true);
    },
    /** 정리 후보 계산 (지우지 않음) */
    findCleanup: async (): Promise<Cleanup | null> => {
      const s = await loadSession();
      if (!s) return null;
      const st = await loadState();
      return cleanupCandidates(imageStorage(s.user.id), st.scopes, await pendingCount());
    },
    /** 사용자가 확인한 정리만 실행 — 클라우드 사본만 지움 (이 기기 그림은 그대로) */
    cleanup: async (c: Cleanup) => {
      const s = await loadSession();
      if (!s) return 0;
      const st = await loadState();
      const n = await runCleanup(accountApi(s.user.id), imageStorage(s.user.id), c, { device: st.deviceId, seen: st.lastRev });
      await refreshInfo();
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
  return { configured, session, state, pending, images, progress, plan: plan?.user_id === session?.user.id ? plan : null, status: configured && session ? (online ? status : 'offline') : 'off', mismatch, actions };
}
export type SyncApi = ReturnType<typeof useSync>;
