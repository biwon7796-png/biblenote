/**
 * 여러 절 선택·해제 — 본문 선택, 새 연구 범위, 연구 범위 수정, 설교 본문 지정, 연구 서재 연결이 함께 쓰는 한 가지 규칙.
 *
 * - 일반 클릭: 그 절만 선택·해제
 * - 범위(Shift+클릭 · 모바일 ‘범위’): 기준 절부터 대상 절까지 — 대상 절이 클릭 직전 선택돼 있었으면 일괄 해제, 아니면 일괄 선택
 * - 끌기: 시작한 절이 선택돼 있었으면 끈 범위를 해제, 아니면 선택
 * - 범위 밖의 기존 선택은 그대로, 역방향도 같은 규칙
 */
export type RangeOp = 'add' | 'remove';

export function applyRange(cur: ReadonlySet<number>, from: number, to: number, op: RangeOp): Set<number> {
  const next = new Set(cur);
  const [a, b] = from <= to ? [from, to] : [to, from];
  for (let v = a; v <= b; v++) {
    if (op === 'add') next.add(v);
    else next.delete(v);
  }
  return next;
}
/** 대상 절의 클릭 직전 상태로 선택·해제를 정한다 */
export const rangeOpFor = (cur: ReadonlySet<number>, target: number): RangeOp => (cur.has(target) ? 'remove' : 'add');

export function toggleOne(cur: ReadonlySet<number>, v: number): Set<number> {
  const next = new Set(cur);
  if (next.has(v)) next.delete(v);
  else next.add(v);
  return next;
}
