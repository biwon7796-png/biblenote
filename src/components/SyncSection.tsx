import { lazy, Suspense, useEffect, useState } from 'react';
import { STATUS_LABEL, type SyncApi } from '../sync/useSync';
import { downloadBackup } from '../data/backup';
import { getAll, getAllSermons } from '../data/db';
import { CLOUD_BUDGET, LEVELS, ORPHAN_DAYS, type Cleanup } from '../sync/imageSync';
import type { Me, Plan } from '../sync/client';

const CloudAdmin = lazy(() => import('./CloudAdmin'));
const PLAN_NAME: Record<Plan, string> = { ADMIN: '관리자', PREMIUM: '프리미엄', TRIAL: '체험', FREE: '무료 (이 기기 기능)', EXPIRED: '만료', NONE: '승인 전' };

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '없음');
const KIND: Record<string, string> = { study: '연구 노트', note: '필기', underline: '밑줄', sermon: '설교' };
const mb = (b: number) => (b < 1024 * 1024 ? `${Math.max(0.1, b / 1024 / 1024).toFixed(1)}MB` : b < 1024 ** 3 ? `${(b / 1024 / 1024).toFixed(1)}MB` : `${(b / 1024 ** 3).toFixed(2)}GB`);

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

          {sync.me && <PlanPanel me={sync.me} sync={sync} toast={toast} />}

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
          {status !== 'consent' && mismatch === null && <ImageSync sync={sync} toast={toast} />}

          <ScopeNote sermon={state?.scopes.sermon !== false} images={!!state?.images?.on} />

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
                이 계정으로 클라우드에 올린 자료를 모두 지웁니다 — <b>노트 · 필기 · 밑줄 · 설교 기록과 클라우드의 그림 파일{sync.images?.cloudCount ? ` ${sync.images.cloudCount}개(${mb(sync.images.cloudBytes)})` : ''} 포함</b>. 이 기기와 다른 기기의 자료와 그림 원본은 지우지 않습니다. 지운 뒤에는 이 기기와 다른 기기 모두 동기화를 멈추고 아무것도 다시 올리지 않습니다 (다시 로그인할 때만 새로 올림).
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn danger"
                    onClick={async () => {
                      setAsk(null);
                      try {
                        const n = await actions.wipeCloud();
                        toast(`클라우드 자료 ${n.records}건${n.files ? ` · 그림 파일 ${n.files}개` : ''}를 지웠습니다 — 이 기기 자료와 그림은 그대로입니다`);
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

function ScopeNote({ sermon, images = false }: { sermon: boolean; images?: boolean }) {
  return (
    <p className="sheet-note sheet-muted sync-scope">
      <b>클라우드로 가는 것</b>: 연구 노트(본문 · 서식 · 표 · 성구 연결 · 태그 · 색), 필기, 밑줄 · 형광펜{sermon ? ', 설교 준비 자료(자료함 · 개요 · 원고 · 출처)' : ''}
      {images ? ', 노트 · 원고에 넣은 그림(사진 · 지도 · 다이어그램)' : ''}.
      <br />
      <b>가지 않는 것</b>: 성경 본문, 연구 서재의 PDF · 스캔 · 원본 파일, 글꼴 · 화면 · 음성 설정, 강단 보기 설정{images ? ', 노트에서 쓰지 않는 그림' : ', 그림(‘그림도 동기화’ 를 켜기 전까지)'}.
      <br />
      전송은 HTTPS 로 암호화되고, 서버에서는 본인 계정만 읽을 수 있게 막혀 있습니다 (종단 간 암호화는 아닙니다 — 서버 운영 측은 기술적으로 볼 수 있습니다).
    </p>
  );
}

/** 그림(이미지) 동기화 — 기존 동기화 설정 안에서만 (따로 복잡한 관리 화면 없음) */
function ImageSync({ sync, toast }: { sync: SyncApi; toast: (m: string) => void }) {
  const { state, images: im, progress, actions } = sync;
  const [ask, setAsk] = useState(false);
  const [clean, setClean] = useState<Cleanup | null | 'none' | 'busy'>(null);
  const on = !!state?.images?.on;
  if (!im) return null;
  const pct = Math.round(im.ratio * 1000) / 10;
  return (
    <div className="sync-img" data-testid="sync-images" data-on={on ? '1' : '0'} data-level={im.level}>
      <label className="check">
        <input
          type="checkbox"
          data-testid="sync-images-toggle"
          checked={on || ask}
          onChange={(e) => (e.target.checked ? (state?.images?.consentAt ? void actions.setImages(true) : setAsk(true)) : (setAsk(false), void actions.setImages(false)))}
        />{' '}
        그림도 동기화 (사진 · 지도 · 다이어그램)
      </label>
      {ask && !on && (
        <div className="sync-warn" role="region" aria-label="그림 동기화 시작 확인" data-testid="sync-images-consent">
          노트와 설교 원고에 넣은 그림을 이 계정의 비공개 클라우드에 올리고, 다른 기기에서 넣은 그림을 받아 옵니다. 같은 그림은 한 번만 올라갑니다.
          <br />
          이 기기의 그림 <b data-testid="sync-images-local">{im.localCount}개 · {mb(im.localBytes)}</b> 중 노트에서 쓰는 <b data-testid="sync-images-used">{im.usedCount}개 · {mb(im.usedBytes)}</b>를 올립니다 (쓰지 않는 그림은 올리지 않음). 이 기기의 그림 원본은 바꾸거나 지우지 않습니다.
          <br />
          클라우드는 무료 용량(약 {mb(CLOUD_BUDGET)})을 넘지 않게 {Math.round(LEVELS.stop * 100)}%에서 새 그림 올리기를 멈춥니다 — 유료 전환은 하지 않습니다.
          <div className="btn-row">
            <button type="button" className="btn primary" data-testid="sync-images-start" onClick={() => (setAsk(false), void actions.setImages(true))}>
              그림 동기화 시작
            </button>
            <button type="button" className="btn" onClick={() => setAsk(false)}>
              취소
            </button>
          </div>
        </div>
      )}
      {on && (
        <p className="sheet-note" data-testid="sync-images-info">
          이 기기 그림 {im.localCount}개 · {mb(im.localBytes)} (노트에서 쓰는 것 {im.usedCount}개) · 클라우드 그림 <b data-testid="sync-images-cloud">{im.cloudCount}</b>개 · {mb(im.cloudBytes)}
          <br />
          올릴 그림 <b data-testid="sync-images-up">{im.up}</b>개 · 받을 그림 <b data-testid="sync-images-down">{im.down}</b>개 · 마지막 그림 동기화 {fmt(state?.images?.lastSync)}
          {progress && progress.total > 0 && (
            <>
              <br />
              <span data-testid="sync-images-progress">
                {progress.dir === 'up' ? '그림 올리는 중' : '그림 받는 중'} {progress.done}/{progress.total}
              </span>
              <progress max={progress.total} value={progress.done} className="sync-progress" />
            </>
          )}
          <br />
          <span className={`sync-usage u-${im.level}`} data-testid="sync-images-usage">
            클라우드 사용량 약 {pct}% (무료 {mb(CLOUD_BUDGET)} 기준 추정 — 이 계정 그림만 · 다른 계정 · 다른 자원은 포함되지 않음)
          </span>
          {im.level === 'notice' && <span className="sync-usage u-notice"> — 무료 용량의 70%를 넘었습니다. 큰 사진을 줄여 넣거나 쓰지 않는 그림을 정리해 보세요.</span>}
          {im.level === 'warn' && <span className="sync-usage u-warn"> — 85%를 넘었습니다. 90%에서 새 그림 올리기를 멈춥니다.</span>}
          {im.level === 'stop' && <span className="sync-usage u-stop"> — 90%를 넘어 새 그림 올리기를 멈췄습니다. 노트 동기화와 그림 받기는 계속됩니다.</span>}
          {state?.images?.lastError && (
            <>
              <br />
              <span className="sync-err">그림: {state.images.lastError}</span>
            </>
          )}
        </p>
      )}
      {on && im.fails.length > 0 && (
        <div className="sync-conf" data-testid="sync-images-fails">
          <b>동기화하지 못한 그림 {im.fails.length}개</b> — 그림은 이 기기에 그대로 있습니다.
          <ul>
            {[...new Set(im.fails.map((f) => `${f.dir === 'up' ? '올리기' : '받기'}: ${f.text}`))].map((t) => (
              <li key={t}>
                {t} ({im.fails.filter((f) => `${f.dir === 'up' ? '올리기' : '받기'}: ${f.text}` === t).length})
              </li>
            ))}
          </ul>
          <button type="button" className="btn" data-testid="sync-images-retry" onClick={actions.retryImages}>
            실패한 그림 다시 시도
          </button>
        </div>
      )}
      {on && (
        <details className="sync-more">
          <summary>클라우드 그림 정리</summary>
          <p className="sheet-note sheet-muted">
            노트에서 그림을 지워도 클라우드 사본은 바로 지우지 않습니다 (다른 기기의 오프라인 수정 · 충돌 사본이 쓸 수 있음). 모든 기기 노트에서 {ORPHAN_DAYS}일 넘게 쓰이지 않은 그림만 정리 후보가 되고, 확인을 눌러야 지웁니다. 이 기기의 그림은 지우지 않습니다.
          </p>
          <div className="btn-row">
            <button
              type="button"
              className="btn"
              data-testid="sync-images-find"
              disabled={clean === 'busy'}
              onClick={async () => {
                setClean('busy');
                try {
                  const c = await actions.findCleanup();
                  setClean(c && c.ids.length + c.strays.length ? c : 'none');
                } catch (e) {
                  setClean(null);
                  toast((e as Error).message);
                }
              }}
            >
              정리 후보 찾기
            </button>
          </div>
          {clean === 'none' && <p className="sheet-note" data-testid="sync-images-clean-none">정리할 그림이 없습니다 (또는 보낼 변경이 남아 있어 아직 판단하지 않음).</p>}
          {clean && typeof clean === 'object' && (
            <div className="sync-warn" role="alert" data-testid="sync-images-clean">
              클라우드에서만 그림 {clean.ids.length + clean.strays.length}개 · {mb(clean.bytes)}를 지웁니다. 이 기기와 다른 기기에 저장된 그림은 그대로 남고, 나중에 어느 기기 노트가 다시 쓰면 그 기기가 다시 올립니다.
              <div className="btn-row">
                <button
                  type="button"
                  className="btn danger"
                  onClick={async () => {
                    const c = clean;
                    setClean(null);
                    try {
                      const n = await actions.cleanup(c);
                      toast(`클라우드 그림 ${n}개를 정리했습니다 — 기기 안 그림은 그대로입니다`);
                    } catch (e) {
                      toast((e as Error).message);
                    }
                  }}
                >
                  클라우드에서 정리
                </button>
                <button type="button" className="btn" onClick={() => setClean(null)}>
                  취소
                </button>
              </div>
            </div>
          )}
        </details>
      )}
    </div>
  );
}

/** 이용 권한 · 사용량 (서버가 판단) · 받기 전용 안내 · 관리자 기능 */
function PlanPanel({ me, sync, toast }: { me: Me; sync: SyncApi; toast: (m: string) => void }) {
  const [adminOpen, setAdminOpen] = useState(false);
  const until = me.cloud_until ? new Date(me.cloud_until).toLocaleDateString('ko-KR') : null;
  const pct = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 100);
  return (
    <div className="sync-plan" data-testid="sync-plan" data-plan={me.effective} data-active={me.active ? '1' : '0'}>
      <p className="sheet-note">
        이용 권한 <b>{PLAN_NAME[me.effective]}</b>
        {until && (me.effective === 'TRIAL' || me.effective === 'PREMIUM') && ` · ${until}까지`}
        {me.effective === 'EXPIRED' && until && ` · ${until}에 끝남`}
        {me.active && (
          <>
            <br />
            <span data-testid="sync-usage">
              기록 {me.record_count}건 {mb(me.record_bytes)} / {mb(me.record_quota)} ({pct(me.record_bytes, me.record_quota)}%) · 그림 {me.image_count}개 {mb(me.image_bytes)} / {mb(me.image_quota)} ({pct(me.image_bytes, me.image_quota)}%)
            </span>
          </>
        )}
      </p>
      {me.allowed && !me.active && (
        <div className="sync-warn" role="status" data-testid="sync-readonly">
          클라우드 이용 기간이 아닙니다. 이 기기의 성경 · 연구 노트 · 설교 기능은 모두 그대로 쓸 수 있고, 아무것도 지워지지 않습니다. 클라우드에 있는 자료는 계속 받아 이 기기에 둘 수 있고, 백업 파일로 내보낼 수 있습니다. 이 기기에서 바꾼 것은 새로 보내지 않고 이 기기에 남아 있다가, 다시 이용하면 이어서 보냅니다.
          <div className="btn-row">
            <button type="button" className="btn" onClick={sync.actions.syncNow}>
              클라우드 자료 받아 오기
            </button>
            <button type="button" className="btn" onClick={async () => (await downloadBackup(false), toast('백업 파일을 저장했습니다'))}>
              백업 파일로 내보내기
            </button>
          </div>
        </div>
      )}
      {me.admin && (
        <details className="sync-more" data-testid="sync-admin" onToggle={(e) => setAdminOpen((e.target as HTMLDetailsElement).open)}>
          <summary>관리자 — 사용자 · 권한 · 초대</summary>
          {adminOpen && (
            <Suspense fallback={<p className="sheet-note sheet-muted">읽는 중…</p>}>
              <CloudAdmin toast={toast} />
            </Suspense>
          )}
        </details>
      )}
    </div>
  );
}
