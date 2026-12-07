import { useSyncExternalStore } from 'react';
import { getSaveSnapshot, retrySaves, subscribeSave } from '../lib/util';

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * 이 기기(IndexedDB)에 저장된 상태 — 클라우드 동기화(설정 단추의 점)와는 별개.
 * ‘저장됨’ 은 실제 쓰기가 끝나고 대기 중인 입력이 없을 때만 보인다. 실패하면 입력은 화면에 남아 있고 자동으로 다시 시도한다.
 */
export function SaveStatus() {
  const s = useSyncExternalStore(subscribeSave, getSaveSnapshot, getSaveSnapshot);
  if (s.state === 'idle') return null;
  if (s.state === 'error')
    return (
      <button type="button" className="save-status s-error" data-testid="save-status" data-state="error" role="alert" title="이 기기에 저장하지 못했습니다. 입력한 내용은 화면에 남아 있습니다. 누르면 다시 저장합니다." onClick={retrySaves}>
        ⚠ 저장 실패 · 다시 시도
      </button>
    );
  return (
    <span className={`save-status s-${s.state}`} data-testid="save-status" data-state={s.state} role="status" title="이 기기에 저장 상태 — 클라우드 동기화와는 별개입니다">
      {s.state === 'saving' ? '저장 중…' : `✓ 기기에 저장됨${s.savedAt ? ` ${hhmm(s.savedAt)}` : ''}`}
    </span>
  );
}
