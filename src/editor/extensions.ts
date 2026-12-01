import { Extension } from '@tiptap/core';
import { TextStyle } from '@tiptap/extension-text-style';
import { normColor, normFont, normIndent, normSize } from './format';

/**
 * 글자 서식(span): 글꼴 키 · 크기 · 색. 모두 허용 목록 값만 읽고 쓴다.
 * (기본 TextStyle 은 style 속성이 있는 span 만 읽으므로 data-font 만 있는 span 도 읽도록 넓힌다)
 */
export const BnTextStyle = TextStyle.extend({
  parseHTML() {
    return [{ tag: 'span', getAttrs: (el) => (el.hasAttribute('style') || el.hasAttribute('data-font') ? {} : false) }];
  },
  addAttributes() {
    return {
      font: {
        default: null,
        parseHTML: (el) => normFont(el.getAttribute('data-font')),
        renderHTML: (a) => (a.font ? { 'data-font': a.font } : {}),
      },
      fontSize: {
        default: null,
        parseHTML: (el) => normSize(el.style.fontSize),
        renderHTML: (a) => (a.fontSize ? { style: `font-size: ${a.fontSize}` } : {}),
      },
      color: {
        default: null,
        parseHTML: (el) => normColor(el.style.color),
        renderHTML: (a) => (a.color ? { style: `color: ${a.color}` } : {}),
      },
    };
  },
});

const BLOCK_TYPES = ['paragraph', 'heading', 'blockquote'];

/** 문단 들여쓰기(0–8단계) · 방향 자동(히브리어 문단은 오른쪽부터) */
export const BlockAttrs = Extension.create({
  name: 'blockAttrs',
  addGlobalAttributes() {
    return [
      {
        types: BLOCK_TYPES,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => normIndent(el.getAttribute('data-indent')),
            renderHTML: (a) => (a.indent ? { 'data-indent': String(a.indent) } : {}),
          },
        },
      },
      {
        types: ['paragraph', 'heading', 'listItem'],
        attributes: {
          dir: { default: 'auto', parseHTML: () => 'auto', renderHTML: () => ({ dir: 'auto' }) },
        },
      },
    ];
  },
  addKeyboardShortcuts() {
    const shift = (delta: number) => () => {
      const ed = this.editor;
      if (ed.isActive('listItem')) {
        return delta > 0 ? ed.commands.sinkListItem('listItem') : ed.commands.liftListItem('listItem');
      }
      return changeIndent(ed, delta);
    };
    return { Tab: shift(1), 'Shift-Tab': shift(-1) };
  },
});

/** 선택한 문단들의 들여쓰기를 delta 만큼 바꾼다 (목록 안이면 목록 수준을 바꾼다) */
export function changeIndent(ed: import('@tiptap/core').Editor, delta: number): boolean {
  if (ed.isActive('listItem')) return delta > 0 ? ed.chain().focus().sinkListItem('listItem').run() : ed.chain().focus().liftListItem('listItem').run();
  const { state } = ed;
  const { from, to } = state.selection;
  const tr = state.tr;
  let changed = false;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!BLOCK_TYPES.includes(node.type.name) || node.type.name === 'blockquote') return;
    const cur = (node.attrs.indent as number) ?? 0;
    const next = Math.max(0, Math.min(8, cur + delta));
    if (next !== cur) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
      changed = true;
    }
  });
  if (changed) ed.view.dispatch(tr);
  // Tab 키가 다른 곳으로 초점을 옮기지 않도록, 들여쓸 것이 없어도 처리한 것으로 본다
  return true;
}
