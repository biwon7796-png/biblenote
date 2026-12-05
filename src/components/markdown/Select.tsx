/**
 * 목록에서 여러 자료 고르기 — 아이디어 노트 · 연구 노트 · 서재 · 설교 목록이 같은 막대를 쓴다.
 * 고르기는 화면 상태일 뿐 자료에는 아무것도 쓰지 않는다.
 */
import { useCallback, useState } from 'react';
import './markdown.css';

export function useSelection() {
  const [on, setOn] = useState(false);
  const [ids, setIds] = useState<Set<string>>(() => new Set());
  const toggle = useCallback((id: string) => setIds((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  }), []);
  const start = useCallback(() => (setOn(true), setIds(new Set())), []);
  const stop = useCallback(() => (setOn(false), setIds(new Set())), []);
  return { on, ids, toggle, start, stop, setIds };
}
export type Selection = ReturnType<typeof useSelection>;

export function SelectBar(p: { sel: Selection; visible: string[]; noun: string; onExport: (ids: string[]) => void }) {
  const { sel } = p;
  const all = p.visible.length > 0 && p.visible.every((id) => sel.ids.has(id));
  const chosen = [...sel.ids];
  return (
    <div className="md-pick-bar" role="group" aria-label={`${p.noun} 고르기`}>
      <b>{chosen.length}개 선택</b>
      <button type="button" className="link-btn" onClick={() => sel.setIds(all ? new Set() : new Set(p.visible))}>
        {all ? '모두 해제' : `보이는 ${p.visible.length}개 모두`}
      </button>
      <span className="rx-spacer" />
      <button type="button" className="md-pick-go" disabled={!chosen.length} onClick={() => p.onExport(chosen)}>
        Markdown 내보내기
      </button>
      <button type="button" className="link-btn" onClick={sel.stop}>
        취소
      </button>
    </div>
  );
}
