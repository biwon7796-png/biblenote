/**
 * 편집기 그림 노드 — 한 덩어리(atom)로 고르고 · 옮기고 · 지운다. 값은 figure.ts 의 저장 형식 그대로.
 * 편집 화면에서는 오른쪽 아래 손잡이로 크기를 바꾼다 (가로세로 비율은 항상 유지 — 높이는 너비를 따른다).
 */
import { Node } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { FIG_DEFAULTS, buildFigure, figureAttrs, readFigure, type FigAttrs } from './figure';

const KEYS = Object.keys(FIG_DEFAULTS) as (keyof FigAttrs)[];
const attrsOf = (n: PmNode) => n.attrs as unknown as FigAttrs;

export const BnImage = Node.create({
  name: 'bnImage',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    // 읽기 · 쓰기는 parseHTML(getAttrs) · renderHTML 에서 한꺼번에 (검증 함수 하나로)
    return Object.fromEntries(KEYS.map((k) => [k, { default: FIG_DEFAULTS[k], rendered: false }]));
  },
  parseHTML() {
    return [{ tag: 'figure[data-bn-image]', getAttrs: (el) => (readFigure(el as HTMLElement) as unknown as Record<string, unknown>) ?? false }];
  },
  renderHTML({ node }) {
    // 복사 · 저장용 HTML — 편집 화면은 아래 NodeView 가 그린다
    const fig = buildFigure(document, attrsOf(node));
    return { dom: fig };
  },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let cur = node;
      const dom = document.createElement('div');
      dom.className = 'bn-fig-wrap';
      dom.dataset.align = attrsOf(cur).align;
      let fig = buildFigure(document, attrsOf(cur));
      dom.appendChild(fig);
      const handle = document.createElement('span');
      handle.className = 'bn-fig-handle';
      handle.setAttribute('aria-hidden', 'true');
      handle.title = '끌어서 크기 조절 (비율 유지)';
      fig.appendChild(handle);
      const paint = () => {
        const next = buildFigure(document, attrsOf(cur));
        // 같은 이미지면 이미 불러온 그림을 그대로 둔다 (깜빡임 없음)
        const oldImg = fig.querySelector('img');
        const newImg = next.querySelector('img');
        if (oldImg && newImg && oldImg.getAttribute('data-img') === newImg.getAttribute('data-img')) {
          for (const a of [...newImg.attributes]) oldImg.setAttribute(a.name, a.value);
          newImg.replaceWith(oldImg);
        }
        if (fig.classList.contains('bn-missing') && oldImg?.getAttribute('data-img') === newImg?.getAttribute('data-img')) {
          next.classList.add('bn-missing');
          const why = fig.getAttribute('data-why');
          if (why) next.setAttribute('data-why', why);
        }
        next.appendChild(handle);
        fig.replaceWith(next);
        fig = next;
        dom.dataset.align = attrsOf(cur).align;
      };
      // 그림을 누르면(탭) 항상 그림 하나를 고른다 — 문서에 그림만 있거나 커서가 애매한 자리일 때도
      dom.addEventListener('click', (e) => {
        if (!editor.isEditable || e.target === handle) return;
        const pos = typeof getPos === 'function' ? getPos() : undefined;
        if (pos == null) return;
        const sel = editor.state.selection;
        if ('node' in sel && sel.from === pos) return;
        editor.chain().focus(undefined, { scrollIntoView: false }).setNodeSelection(pos).run();
      });
      // 크기 조절: 끄는 동안은 화면만, 놓을 때 한 번 기록 (실행 취소 한 단계)
      handle.addEventListener('pointerdown', (e) => {
        if (!editor.isEditable) return;
        e.preventDefault();
        e.stopPropagation();
        const box = dom.getBoundingClientRect();
        const full = Math.max(80, box.width);
        const start = fig.getBoundingClientRect().width;
        const x0 = e.clientX;
        const a = attrsOf(cur);
        // 가운데 정렬은 양쪽으로 자라므로 두 배로
        const k = a.align === 'center' ? 2 : a.align === 'right' ? -1 : 1;
        let pct = a.width ?? Math.round((start / full) * 100);
        handle.setPointerCapture(e.pointerId);
        dom.classList.add('resizing');
        const move = (ev: PointerEvent) => {
          const w = Math.max(full * 0.05, Math.min(full, start + (ev.clientX - x0) * k));
          pct = Math.max(5, Math.min(100, Math.round((w / full) * 100)));
          fig.style.width = `${pct}%`;
          fig.dataset.pct = `${pct}%`;
        };
        const up = () => {
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', up);
          handle.removeEventListener('pointercancel', up);
          dom.classList.remove('resizing');
          delete fig.dataset.pct;
          const pos = typeof getPos === 'function' ? getPos() : undefined;
          if (pos == null || pct === a.width) return paint();
          editor.chain().command(({ tr }) => (tr.setNodeMarkup(pos, undefined, { ...cur.attrs, width: pct }), true)).setNodeSelection(pos).run();
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', up);
        handle.addEventListener('pointercancel', up);
      });
      return {
        dom,
        update: (n) => {
          if (n.type !== cur.type) return false;
          const same = JSON.stringify(figureAttrs(attrsOf(n))) === JSON.stringify(figureAttrs(attrsOf(cur)));
          cur = n;
          if (!same) paint();
          return true;
        },
        selectNode: () => dom.classList.add('selected'),
        deselectNode: () => dom.classList.remove('selected'),
        stopEvent: (e) => e.target === handle,
        ignoreMutation: () => true,
      };
    };
  },
});
