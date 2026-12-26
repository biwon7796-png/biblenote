import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core';
import { TextStyle } from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import { TableCell, TableHeader } from '@tiptap/extension-table';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PmNode } from '@tiptap/pm/model';
import { hebrewPieces, textDir } from '../lib/bidi';
import { formatKey, parseAddress } from '../lib/knowledge';
import { normColor, normFont, normIndent, normLh, normSize, normSpace } from './format';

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

/**
 * 밑줄 + 밑줄 색 (글자색과 따로). 색이 없으면 예전 밑줄 그대로(글자색을 따름).
 * 같은 종류 표시는 하나만 붙으므로 색을 바꿔도 밑줄이 겹치지 않는다.
 */
export const BnUnderline = Underline.extend({
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (el) => normColor(el.getAttribute('data-color')) ?? normColor((el as HTMLElement).style.textDecorationColor),
        renderHTML: (a) => (a.color ? { 'data-color': a.color, style: `text-decoration-color: ${a.color}` } : {}),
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
      {
        // 줄 간격·문단 간격 — 고른 문단에만 붙는다 (예전 문서는 값이 없어 예전 표시 그대로)
        types: ['paragraph', 'heading'],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el) => normLh(el.getAttribute('data-lh')),
            renderHTML: (a) => (a.lineHeight ? { 'data-lh': a.lineHeight } : {}),
          },
          spacing: {
            default: null,
            parseHTML: (el) => normSpace(el.getAttribute('data-space')),
            renderHTML: (a) => (a.spacing != null ? { 'data-space': a.spacing } : {}),
          },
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

/** 문단 방향과 히브리어 격리를 화면에만 입힌다 — 문서(저장 · 복사하는 값)에는 남지 않는다 (규칙은 lib/bidi.ts) */
const bidiCache = new WeakMap<PmNode, { dir: 'rtl' | 'ltr'; marks: { from: number; to: number; cls: string }[] }>();
function bidiOf(block: PmNode) {
  let r = bidiCache.get(block);
  if (r) return r;
  const dir = textDir(block.textContent);
  r = { dir, marks: [] };
  if (dir === 'ltr') {
    const lines: { text: string; at: number }[][] = [[]];
    block.forEach((n, at) => {
      if (n.isText) lines[lines.length - 1].push({ text: n.text ?? '', at });
      else lines.push([]);
    });
    for (const l of lines) hebrewPieces(l.map((x) => x.text)).forEach((ps, i) => ps.forEach((q) => r!.marks.push({ from: l[i].at + q.from, to: l[i].at + q.to, cls: q.cls })));
  }
  bidiCache.set(block, r);
  return r;
}
function bidiSet(doc: PmNode): DecorationSet {
  const out: Decoration[] = [];
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return true;
    if (n.type.name === 'codeBlock') return false;
    const b = bidiOf(n);
    out.push(Decoration.node(pos, pos + n.nodeSize, { dir: b.dir }));
    for (const m of b.marks) out.push(Decoration.inline(pos + 1 + m.from, pos + 1 + m.to, m.cls === 'he' ? { nodeName: 'bdi', class: 'he', dir: 'rtl' } : { class: m.cls }));
    return false;
  });
  return DecorationSet.create(doc, out);
}
export const BidiView = Extension.create({
  name: 'bidiView',
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        state: { init: (_c, s) => bidiSet(s.doc), apply: (tr, old) => (tr.docChanged ? bidiSet(tr.doc) : old) },
        props: {
          decorations(s) {
            return this.getState(s);
          },
        },
      }),
    ];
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

/** 표 칸 배경색 (허용 색만) · 표 칸 정렬은 칸 안 문단의 정렬을 쓴다 */
const cellBg = {
  backgroundColor: {
    default: null,
    parseHTML: (el: HTMLElement) => normColor(el.getAttribute('data-bg')) ?? normColor(el.style.backgroundColor),
    renderHTML: (a: Record<string, string | null>) => (a.backgroundColor ? { 'data-bg': a.backgroundColor, style: `background-color: ${a.backgroundColor}` } : {}),
  },
};
export const BnTableCell = TableCell.extend({ addAttributes() { return { ...this.parent?.(), ...cellBg }; } });
export const BnTableHeader = TableHeader.extend({ addAttributes() { return { ...this.parent?.(), ...cellBg }; } });

/**
 * 연구 참조 카드 — 설교 원고에 연구 발췌를 넣을 때 출처(원본 연구 id·본문·제목·발췌 시점)를 함께 남긴다.
 * 고칠 수 없는 한 덩어리(atom)로, 원고 본문과 구분해 보이고, 집중 보기·인쇄·강단 보기에서 숨길 수 있다.
 */
export const RefCard = Node.create({
  name: 'refCard',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    const a = (name: string) => ({
      default: '',
      parseHTML: (el: HTMLElement) => el.getAttribute(`data-${name}`) ?? '',
      renderHTML: (v: Record<string, string>) => (v[name] ? { [`data-${name}`]: v[name] } : {}),
    });
    return { study: a('study'), material: a('material'), title: a('title'), refs: a('refs'), text: a('text'), at: a('at') };
  },
  parseHTML() {
    return [{ tag: 'aside[data-ref-card]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const a = node.attrs as Record<string, string>;
    return [
      'aside',
      mergeAttributes(HTMLAttributes, { 'data-ref-card': '', class: 'ref-card', contenteditable: 'false' }),
      ['span', { class: 'ref-card-label' }, '연구 자료'],
      ['span', { class: 'ref-card-title' }, `${a.title || '제목 없음'}${a.refs ? ` · ${a.refs}` : ''}`],
      ['span', { class: 'ref-card-text' }, a.text || ''],
    ];
  },
  /**
   * 편집 화면에서만 오른쪽 위에 ‘빼기 ✕’ 를 붙인다. 지우는 것은 원고에 넣은 이 카드 한 개뿐 —
   * 설교 자료함의 발췌와 원본 연구는 건드리지 않는다. 저장되는 HTML(renderHTML)에는 단추가 들어가지 않는다.
   */
  addNodeView() {
    return ({ node, getPos, editor, HTMLAttributes }) => {
      const a = node.attrs as Record<string, string>;
      const dom = document.createElement('aside');
      for (const [k, v] of Object.entries(mergeAttributes(HTMLAttributes, { 'data-ref-card': '', class: 'ref-card', contenteditable: 'false' }))) if (v != null) dom.setAttribute(k, String(v));
      const span = (cls: string, t: string) => {
        const el = document.createElement('span');
        el.className = cls;
        el.textContent = t;
        return el;
      };
      dom.append(span('ref-card-label', '연구 자료'), span('ref-card-title', `${a.title || '제목 없음'}${a.refs ? ` · ${a.refs}` : ''}`), span('ref-card-text', a.text || ''));
      if (editor.isEditable) {
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'ref-card-x';
        x.textContent = '✕';
        x.setAttribute('aria-label', `원고에서 이 연구 자료 빼기 — ${a.title || '제목 없음'} (자료함과 원본 연구는 그대로)`);
        x.title = '원고에서 빼기 (자료함·원본 연구는 그대로)';
        x.addEventListener('mousedown', (e) => (e.preventDefault(), e.stopPropagation()));
        x.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const pos = typeof getPos === 'function' ? getPos() : undefined;
          if (typeof pos !== 'number') return;
          const cur = editor.state.doc.nodeAt(pos);
          if (cur?.type.name !== 'refCard') return;
          editor.chain().focus().deleteRange({ from: pos, to: pos + cur.nodeSize }).run();
        });
        dom.append(x);
      }
      return { dom, ignoreMutation: () => true, stopEvent: (e) => (e.target as HTMLElement).closest?.('.ref-card-x') != null };
    };
  },
});

/**
 * 위키 링크: 다른 연구 노트를 영구 주소(data-bn="study/ID")로 가리키는 표시. href 가 없어 주소창으로 열리지 않고,
 * 눌렀을 때 열기는 편집기(handleClick)가 맡는다. 글자는 저장 당시 제목 그대로 본문에 남는다.
 */
export const WikiLink = Mark.create({
  name: 'wikiLink',
  inclusive: false,
  excludes: 'wikiLink link',
  addAttributes() {
    return {
      bn: {
        default: null,
        parseHTML: (el) => { const a = parseAddress(el.getAttribute('data-bn')); return a ? formatKey(a) : null; },
        renderHTML: (a) => (a.bn ? { 'data-bn': a.bn } : {}),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'a[data-bn]', getAttrs: (el) => (parseAddress((el as HTMLElement).getAttribute('data-bn')) ? {} : false) }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['a', mergeAttributes(HTMLAttributes, { class: 'bn-wikilink' }), 0];
  },
});
