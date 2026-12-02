/**
 * 서식 복사(서식 붓) — 글자 서식과 문단 서식을 따로 다룬다.
 *  - 글자 서식: 글꼴·크기·글자색(textStyle) · 굵게 · 기울임 · 밑줄(밑줄 색 포함) · 취소선 · 형광펜 · 위/아래첨자
 *    → 대상 글자 범위에만 (선택이 없으면 커서가 있는 낱말).
 *  - 문단 서식: 정렬 · 들여쓰기 · 줄 간격 · 문단 간격 → 원본 선택이 문단 전체를 덮을 때만 복사하고, 대상 범위에 걸친 문단들에 적용.
 * 글자 내용·성경 연결·연구 출처·참조 카드(자료 id) 는 바꾸지 않는다 — 서식 표시만 바꾸는 한 번의 변경(되돌리기 한 번).
 */
import type { Editor } from '@tiptap/core';
import type { Mark, Node as PmNode } from '@tiptap/pm/model';

export const PAINT_MARKS = ['bold', 'italic', 'underline', 'strike', 'textStyle', 'highlight', 'superscript', 'subscript'] as const;
const PARA = new Set(['paragraph', 'heading']);

export interface Painted {
  marks: ReturnType<Mark['toJSON']>[];
  /** 문단 서식 (원본이 문단 전체였을 때만) */
  block: { textAlign: string | null; indent: number; lineHeight: string | null; spacing: string | null } | null;
}

/** 지금 선택(또는 커서)의 서식을 읽는다 */
export function captureFormat(ed: Editor): Painted {
  const { state } = ed;
  const { from, to, empty, $from, $to } = state.selection;
  let marks: readonly Mark[] = [];
  if (empty) marks = state.storedMarks ?? $from.marks();
  else {
    let found = false;
    state.doc.nodesBetween(from, to, (n) => {
      if (found) return false;
      if (n.isText) {
        marks = n.marks;
        found = true;
      }
      return true;
    });
  }
  const keep = marks.filter((m) => (PAINT_MARKS as readonly string[]).includes(m.type.name)).map((m) => m.toJSON());
  // 문단 서식: 선택이 (첫·마지막) 문단을 처음부터 끝까지 덮으면 복사 · 커서만 둔 경우는 글자 서식만
  const whole = !empty && $from.parentOffset === 0 && $to.parentOffset === $to.parent.content.size;
  const para = $from.parent;
  const block = whole && PARA.has(para.type.name) ? { textAlign: (para.attrs.textAlign as string | null) ?? null, indent: (para.attrs.indent as number) ?? 0, lineHeight: (para.attrs.lineHeight as string | null) ?? null, spacing: (para.attrs.spacing as string | null) ?? null } : null;
  return { marks: keep, block };
}

/** 커서가 놓인 낱말의 범위 (낱말이 없으면 null) */
function wordAt(ed: Editor): { from: number; to: number } | null {
  const { $from } = ed.state.selection;
  const text = $from.parent.textBetween(0, $from.parent.content.size, '\u0000', '\u0000');
  const w = /[\p{L}\p{N}\p{M}_'’-]/u;
  let a = $from.parentOffset;
  let b = a;
  while (a > 0 && w.test(text[a - 1])) a--;
  while (b < text.length && w.test(text[b])) b++;
  if (a === b) return null;
  const start = $from.start();
  return { from: start + a, to: start + b };
}

/** 복사한 서식을 지금 선택에 적용 (한 번의 변경). 적용한 것이 있으면 true */
export function applyFormat(ed: Editor, f: Painted): boolean {
  const { state } = ed;
  const sel = state.selection;
  const range = sel.empty ? wordAt(ed) : { from: sel.from, to: sel.to };
  const tr = state.tr;
  let changed = false;
  if (range) {
    for (const name of PAINT_MARKS) {
      const t = state.schema.marks[name];
      if (t) tr.removeMark(range.from, range.to, t);
    }
    for (const mj of f.marks) tr.addMark(range.from, range.to, state.schema.markFromJSON(mj));
    changed = true;
  }
  if (f.block) {
    const a = range?.from ?? sel.from;
    const b = range?.to ?? sel.to;
    state.doc.nodesBetween(a, b, (node: PmNode, pos: number) => {
      if (!PARA.has(node.type.name)) return true;
      const attrs = { ...node.attrs, textAlign: f.block!.textAlign, indent: f.block!.indent, lineHeight: f.block!.lineHeight, spacing: f.block!.spacing };
      if (JSON.stringify(attrs) !== JSON.stringify(node.attrs)) {
        tr.setNodeMarkup(pos, undefined, attrs);
        changed = true;
      }
      return false;
    });
  }
  if (!changed) return false;
  ed.view.dispatch(tr.scrollIntoView());
  return true;
}
