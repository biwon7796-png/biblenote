import { useEffect, useState } from 'react';
import { STATUS_LABEL, type SyncApi } from '../sync/useSync';
import { downloadBackup } from '../data/backup';
import { getAll, getAllSermons } from '../data/db';

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '없음');
const KIND: Record<string, string> = { study: '연구 노트', note: '필기', underline: '밑줄', sermon: '설교' };

/** 설정 → 개인 클라우드 동기화. 로그인하지 않으면 지금처럼 이 기기에만 저장된다. */
export function SyncSection({ sync, toast }: { sync: SyncApi; toast: (m: string) => void }) {
  const { configured, session, state, pending, status, mismatch, actions } = sync;
  const [ask, setAsk] = useState<null | 'logout' | 'disconnect' | 'wipe'>(null);

  return (
    <section className="sheet-sec sync-sec" aria-label="개인 클라우드 동기화" data-sync-status={status}>
      <h3>개인 클라우드 동기화</h3>
      {!configured ? (
        <p className="sheet-note sheet-muted">동기화 서버 설정 전입니다. 지금은 모든 자료가 이 기기에만 저장됩니다 (기존 방식 그대로).</p>
      ) : !session ? (
        <>
          {state?.wipedAt && (
            <div className="sync-warn" role="status" data-testid="sync-wiped">
              클라우드 자료가 삭제되어 이 기기의 동기화를 멈췄습니다. 이 기기 자료는 그대로 있습니다. 다시 로그인하면 이 기기 자료를 클라우드에 새로 올립니다.
            </div>
          )}
          <p className="sheet-note">
            같은 Google 계정으로 로그인한 휴대폰 · 컴퓨터 · 태블릿 사이에 개인 연구 자료를 자동으로 맞춥니다. 로그인하지 않아도 지금처럼 이 기기에서 모두 쓸 수 있습니다.
          </p>
          <div className="btn-row">
            <button type="button" className="btn primary" onClick={actions.login}>
              Google 로 로그인
            </button>
          </div>
          <ScopeNote sermon={state?.scopes.sermon !== false} />
        </>
      ) : (
        <>
          <p className="sheet-note" data-testid="sync-account">
            계정 <b>{session.user.email ?? session.user.id}</b>
            <br />
            상태 <b className={`sync-state s-${status}`}>{STATUS_LABEL[status]}</b>
            <br />
            마지막 동기화 {fmt(state?.lastSync)} · 보낼 변경 <b data-testid="sync-pending">{pending}</b>건
            {state?.lastError && status === 'error' && (
              <>
                <br />
                <span className="sync-err">오류: {state.lastError} — 자료는 이 기기에 그대로 있고, 다시 연결되면 이어서 보냅니다.</span>
              </>
            )}
          </p>

          {status === 'consent' && <ConsentPanel sync={sync} toast={toast} />}

          {mismatch !== null && (
            <div className="sync-warn" role="alert">
              이 기기는 전에 <b>{mismatch || '다른 계정'}</b> 과 동기화했습니다. 지금 계정({session.user.email})으로 바꾸면 이 기기의 자료가 새 계정에도 올라갑니다.
              <div className="btn-row">
                <button type="button" className="btn" onClick={() => void actions.adoptAccount()}>
                  이 기기 자료를 새 계정과 합치기
                </button>
                <button type="button" className="btn" onClick={() => void actions.logout()}>
                  로그아웃 (아무것도 보내지 않음)
                </button>
              </div>
            </div>
          )}
          {status === 'expired' && (
            <div className="sync-warn" role="alert">
              로그인이 만료되었습니다. 자료는 이 기기에 그대로 있습니다.
              <div className="btn-row">
                <button type="button" className="btn" onClick={actions.login}>
                  다시 로그인
                </button>
              </div>
            </div>
          )}

          <div className="btn-row">
            <button type="button" className="btn primary" onClick={actions.syncNow} disabled={status === 'syncing' || status === 'consent' || mismatch !== null}>
              지금 동기화
            </button>
            <button type="button" className="btn" onClick={async () => ((await actions.countPending()) ? setAsk('logout') : void actions.logout())}>
              로그아웃
            </button>
          </div>
          {ask === 'logout' && (
            <div className="sync-warn" role="alert">
              아직 클라우드로 보내지 않은 변경이 {pending}건 있습니다. 로그아웃해도 이 기기 자료는 지워지지 않지만, 다른 기기에는 다음에 로그인해야 반영됩니다.
              <div className="btn-row">
                <button type="button" className="btn" onClick={async () => (await downloadBackup(false), toast('백업 파일을 저장했습니다'))}>
                  먼저 백업 내려받기
                </button>
                <button type="button" className="btn" onClick={() => (setAsk(null), void actions.logout())}>
                  그대로 로그아웃
                </button>
                <button type="button" className="btn" onClick={() => setAsk(null)}>
                  취소
                </button>
              </div>
            </div>
          )}

          <label className="check">
            <input type="checkbox" checked={state?.auto !== false} onChange={(e) => void actions.setAuto(e.target.checked)} /> 자동 동기화 (앱을 열 때 · 돌아올 때 · 다시 연결될 때 · 고친 뒤 잠시 후)
          </label>
          <label className="check">
            <input type="checkbox" checked={state?.scopes.sermon !== false} onChange={(e) => void actions.setSermon(e.target.checked)} /> 설교 준비 자료도 동기화
          </label>

          {!!state?.conflicts.length && (
            <div className="sync-conf" data-testid="sync-conflicts">
              <b>충돌 {state.conflicts.length}건</b> — 두 기기에서 같은 부분을 고쳐 양쪽을 모두 남겼습니다. ‘다른 기기 수정본 (충돌)’ 사본을 보고, 필요한 내용을 옮긴 뒤 하나를 지우세요.
              <ul>
                {state.conflicts.map((c) => (
                  <li key={c.kind + c.id}>
                    {KIND[c.kind] ?? c.kind} · {c.title || '제목 없음'}{' '}
                    <button type="button" className="link-btn" onClick={() => void actions.dismissConflict(c.kind, c.id)}>
                      확인함
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ScopeNote sermon={state?.scopes.sermon !== false} />

          <details className="sync-more">
            <summary>복구 · 해제</summary>
            {state?.preBackupAt && (
              <p className="sheet-note">
                첫 동기화 직전({fmt(state.preBackupAt)}) 이 기기 자료의 복구용 사본이 있습니다.{' '}
                <button type="button" className="link-btn" onClick={() => void actions.downloadPreBackup()}>
                  내려받기
                </button>
              </p>
            )}
            <div className="btn-row">
              <button type="button" className="btn" onClick={() => setAsk('disconnect')}>
                이 기기 동기화 해제
              </button>
              <button type="button" className="btn danger" onClick={() => setAsk('wipe')}>
                클라우드 자료 삭제
              </button>
            </div>
            {ask === 'disconnect' && (
              <div className="sync-warn" role="alert">
                로그아웃하고 이 기기의 동기화 기록만 지웁니다. 연구 자료는 이 기기에 그대로 남습니다.
                <div className="btn-row">
                  <button type="button" className="btn" onClick={() => (setAsk(null), void actions.disconnect(), toast('동기화를 해제했습니다 — 자료는 이 기기에 그대로 있습니다'))}>
                    해제
                  </button>
                  <button type="button" className="btn" onClick={() => setAsk(null)}>
                    취소
                  </button>
                </div>
              </div>
            )}
            {ask === 'wipe' && (
              <div className="sync-warn" role="alert">
                이 계정으로 클라우드에 올린 자료를 모두 지웁니다. 이 기기와 다른 기기의 자료는 지우지 않습니다. 지운 뒤에는 이 기기와 다른 기기 모두 동기화를 멈추고 아무것도 다시 올리지 않습니다 (다시 로그인할 때만 새로 올림).
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn danger"
                    onClick={async () => {
                      setAsk(null);
                      try {
                        const n = await actions.wipeCloud();
                        toast(`클라우드 자료 ${n}건을 지웠습니다 — 이 기기 자료는 그대로입니다`);
                      } catch (e) {
                        toast((e as Error).message);
                      }
                    }}
                  >
                    클라우드에서 삭제
                  </button>
                  <button type="button" className="btn" onClick={() => setAsk(null)}>
                    취소
                  </button>
                </div>
              </div>
            )}
          </details>
        </>
      )}
    </section>
  );
}

/** 첫 동기화 전 확인: 무엇이 올라가는지 · 백업 · 직접 시작 (누르기 전에는 아무것도 보내거나 받지 않음) */
function ConsentPanel({ sync, toast }: { sync: SyncApi; toast: (m: string) => void }) {
  const [c, setC] = useState<{ s: number; n: number; u: number; m: number } | null>(null);
  useEffect(() => {
    void Promise.all([getAll(), getAllSermons()]).then(([d, ss]) => setC({ s: d.studyNotes.length, n: d.notes.length, u: d.underlines.length, m: ss.length }));
  }, []);
  const sermon = sync.state?.scopes.sermon !== false;
  return (
    <div className="sync-warn" role="region" aria-label="동기화 시작 확인" data-testid="sync-consent">
      <b>아직 아무것도 보내거나 받지 않았습니다.</b> ‘동기화 시작’ 을 누르면 이 기기의 자료를 이 계정의 개인 클라우드와 합칩니다 (지우거나 덮어쓰지 않고, 시작 직전 복구용 사본을 이 기기에 만들어 둡니다).
      {c && (
        <>
          <br />
          올라갈 자료 — 연구 노트 {c.s} · 필기 {c.n} · 밑줄 · 형광펜 {c.u}
          {sermon ? ` · 설교 ${c.m}` : ' · 설교는 보내지 않음'}
        </>
      )}
      <div className="btn-row">
        <button type="button" className="btn" onClick={async () => (await downloadBackup(false), toast('백업 파일을 저장했습니다'))}>
          먼저 백업 내려받기
        </button>
        <button type="button" className="btn primary" data-testid="sync-start" onClick={() => void sync.actions.startSync()}>
          이 기기 자료로 동기화 시작
        </button>
      </div>
    </div>
  );
}

function ScopeNote({ sermon }: { sermon: boolean }) {
  return (
    <p className="sheet-note sheet-muted sync-scope">
      <b>클라우드로 가는 것</b>: 연구 노트(본문 · 서식 · 표 · 성구 연결 · 태그 · 색), 필기, 밑줄 · 형광펜{sermon ? ', 설교 준비 자료(자료함 · 개요 · 원고 · 출처)' : ''}.
      <br />
      <b>가지 않는 것</b>: 성경 본문, 연구 서재의 PDF · 스캔 · 원본 파일, 글꼴 · 화면 · 음성 설정, 강단 보기 설정.
      <br />
      전송은 HTTPS 로 암호화되고, 서버에서는 본인 계정만 읽을 수 있게 막혀 있습니다 (종단 간 암호화는 아닙니다 — 서버 운영 측은 기술적으로 볼 수 있습니다).
    </p>
  );
}
