/**
 * 화면 구성을 바꿔 글줄이 다시 흘러도 읽던 자리를 지킨다.
 * 바꾸기 전에 화면 맨 위에 걸린 문단(절)과 그 안의 비율을 적어 두고, 바꾼 뒤 같은 곳이 같은 높이에 오도록 스크롤을 맞춘다.
 */
export function keepReading(): () => void {
  // 휴대폰 읽기 화면은 편집 칸 전체가, 편집 화면은 본문만 스크롤된다 — 바꾼 뒤의 화면에서 다시 찾는다
  const note = () => {
    const root = document.querySelector<HTMLElement>('.rx-editor');
    const box = root?.classList.contains('reading') ? root : root?.querySelector<HTMLElement>('.rx-scroll');
    const top = box === root ? root?.querySelector('.rx-head')?.getBoundingClientRect().bottom : box?.getBoundingClientRect().top;
    return { box, top: top ?? 0 };
  };
  const topbar = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
  const undo = [
    mark([...document.querySelectorAll<HTMLElement>('.rx-editor .rx-scroll .ProseMirror > *')], () => note().top, (d) => note().box?.scrollBy({ top: d, behavior: 'instant' })),
    mark([...document.querySelectorAll<HTMLElement>('.chapter .verse')], () => topbar, (d) => window.scrollBy({ top: d, behavior: 'instant' })),
  ];
  return () => undo.forEach((f) => f?.());
}

function mark(blocks: HTMLElement[], line: () => number, scroll: (d: number) => void) {
  const y = line();
  const first = blocks[0]?.getBoundingClientRect();
  // 맨 위를 보고 있으면 맨 위 그대로
  if (!first || first.top >= y) return null;
  const el = blocks.find((b) => b.getBoundingClientRect().bottom > y);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const inside = r.top < y ? (y - r.top) / r.height : 0;
  const gap = Math.max(0, r.top - y);
  return () => {
    const n = el.getBoundingClientRect();
    const d = n.top + inside * n.height - gap - line();
    if (el.isConnected && Math.abs(d) > 0.5) scroll(d);
  };
}
