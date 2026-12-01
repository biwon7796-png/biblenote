import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import Document from '@tiptap/extension-document';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import Bold from '@tiptap/extension-bold';
import Italic from '@tiptap/extension-italic';
import Underline from '@tiptap/extension-underline';
import Strike from '@tiptap/extension-strike';
import Heading from '@tiptap/extension-heading';
import Blockquote from '@tiptap/extension-blockquote';
import HardBreak from '@tiptap/extension-hard-break';
import { BulletList, ListItem, ListKeymap, OrderedList } from '@tiptap/extension-list';
import { UndoRedo } from '@tiptap/extensions';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { BlockAttrs, BnTextStyle, RefCard, changeIndent } from './extensions';
import { DEFAULT_SIZE, FONTS, HIGHLIGHTS, SIZES, TEXT_COLORS, docToPlain, normColor, plainToDoc, sanitizeRich } from './format';
import { Popover } from '../components/Popover';
import { loadFonts, loadFontsIn } from './fonts';

export interface RichEditorHandle {
  focus: () => void;
}
interface EditorProps {
  rich?: string;
  body: string;
  placeholder: string;
  onChange: (patch: { body: string; rich: string }) => void;
  onActivate: (ed: Editor) => void;
  onRelease: (ed: Editor) => void;
}

/** 연구 노트 한 개의 편집 영역 */
export const RichEditor = forwardRef<RichEditorHandle, EditorProps>(function RichEditor(p, ref) {
  const cb = useRef(p);
  cb.current = p;
  loadFontsIn(p.rich);
  const editor = useEditor({
    extensions: [
      // 필요한 것만 골라 쓴다 (StarterKit 은 링크·코드 블록 등 쓰지 않는 기능까지 묶어 온다)
      Document,
      Paragraph,
      Text,
      HardBreak,
      Bold,
      Italic,
      Underline,
      Strike,
      Heading.configure({ levels: [1, 2, 3] }),
      Blockquote,
      BulletList,
      OrderedList,
      ListItem,
      ListKeymap,
      UndoRedo,
      BnTextStyle,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right', 'justify'] }),
      Subscript,
      Superscript,
      BlockAttrs,
      RefCard,
    ],
    // 예전 노트(rich 없음)는 줄마다 문단으로만 펼친다 — 고치기 전에는 저장하지 않으므로 기록은 그대로
    content: p.rich ? sanitizeRich(p.rich) : plainToDoc(p.body),
    // 저장된 HTML 의 공백(두 칸 띄움·탭·공백만 있는 줄)을 접지 않고 그대로 읽는다
    parseOptions: { preserveWhitespace: 'full' },
    editorProps: {
      attributes: {
        class: 'study-body rt',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': '연구 노트 내용',
        spellcheck: 'false',
        lang: 'ko',
      },
    },
    shouldRerenderOnTransaction: false,
    onUpdate: ({ editor: ed }) => cb.current.onChange({ rich: sanitizeRich(ed.getHTML()), body: docToPlain(ed.state.doc) }),
    onFocus: ({ editor: ed }) => cb.current.onActivate(ed),
  });
  useEffect(() => () => editor && cb.current.onRelease(editor), [editor]);
  useImperativeHandle(ref, () => ({ focus: () => editor?.commands.focus('end') }), [editor]);
  const empty = useEditorState({ editor, selector: ({ editor: ed }) => !!ed?.isEmpty });
  return (
    <div className="rt-wrap" style={{ position: 'relative' }}>
      {empty && (
        <div className="rt rt-placeholder" aria-hidden="true">
          {p.placeholder}
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
});

// ── 도구 모음 ─────────────────────────────────────────────────────
const ico = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const I = {
  undo: <svg {...ico}><path d="M9 7H5V3" /><path d="M5.5 7A8 8 0 1 1 4 13" /></svg>,
  redo: <svg {...ico}><path d="M15 7h4V3" /><path d="M18.5 7A8 8 0 1 0 20 13" /></svg>,
  ul: <svg {...ico}><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" fill="currentColor" /><circle cx="4.5" cy="12" r="1" fill="currentColor" /><circle cx="4.5" cy="18" r="1" fill="currentColor" /></svg>,
  ol: <svg {...ico}><path d="M10 6h10M10 12h10M10 18h10" /><path d="M4 4.5l1.5-1V9M3.5 15a1.6 1.6 0 1 1 2.6 1.3L3.5 19.5h3" strokeWidth={1.3} /></svg>,
  more: <svg {...ico}><circle cx="5" cy="12" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="19" cy="12" r="1.3" fill="currentColor" /></svg>,
  left: <svg {...ico}><path d="M4 6h16M4 10h10M4 14h16M4 18h10" /></svg>,
  center: <svg {...ico}><path d="M4 6h16M7 10h10M4 14h16M7 18h10" /></svg>,
  right: <svg {...ico}><path d="M4 6h16M10 10h10M4 14h16M10 18h10" /></svg>,
  justify: <svg {...ico}><path d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>,
  indent: <svg {...ico}><path d="M11 6h9M11 10h9M11 14h9M4 18h16" /><path d="M4 8l3 2.5L4 13" /></svg>,
  outdent: <svg {...ico}><path d="M11 6h9M11 10h9M11 14h9M4 18h16" /><path d="M7 8l-3 2.5L7 13" /></svg>,
  clear: <svg {...ico}><path d="M6 5h12M12 5l-3 14" /><path d="M15 14l5 5M20 14l-5 5" /></svg>,
};

function Btn(props: { label: string; on?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode; shortcut?: string; menu?: boolean; expanded?: boolean; btnRef?: (el: HTMLButtonElement | null) => void }) {
  return (
    <button
      ref={props.btnRef}
      type="button"
      className="rt-btn"
      aria-label={props.label}
      title={props.shortcut ? `${props.label} (${props.shortcut})` : props.label}
      aria-pressed={props.menu ? undefined : props.on ?? undefined}
      aria-haspopup={props.menu ? 'dialog' : undefined}
      aria-expanded={props.menu ? !!props.expanded : undefined}
      disabled={props.disabled}
      // 편집기의 선택 영역(초점)을 잃지 않도록 누르는 순간의 초점 이동을 막는다
      onMouseDown={(e) => e.preventDefault()}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

function readState(ed: Editor | null) {
  if (!ed) return null;
  const ts = ed.getAttributes('textStyle');
  const level = [1, 2, 3].find((l) => ed.isActive('heading', { level: l }));
  return {
    font: (ts.font as string) ?? '',
    size: (ts.fontSize as string) ?? '',
    color: normColor(ts.color as string) ?? '',
    hl: normColor(ed.getAttributes('highlight').color as string) ?? '',
    block: level ? `h${level}` : ed.isActive('blockquote') ? 'quote' : 'p',
    bold: ed.isActive('bold'),
    italic: ed.isActive('italic'),
    underline: ed.isActive('underline'),
    strike: ed.isActive('strike'),
    sup: ed.isActive('superscript'),
    sub: ed.isActive('subscript'),
    ul: ed.isActive('bulletList'),
    ol: ed.isActive('orderedList'),
    align: (['center', 'right', 'justify'] as const).find((a) => ed.isActive({ textAlign: a })) ?? 'left',
    undo: ed.can().undo(),
    redo: ed.can().redo(),
  };
}

/** 연구 노트 패널 위쪽의 공용 도구 모음. 마지막으로 초점을 받은 노트에 적용된다. */
export function RichToolbar({ editor }: { editor: Editor | null }) {
  const st = useEditorState({ editor, selector: ({ editor: ed }) => readState(ed) });
  const [pop, setPop] = useState<{ kind: 'color' | 'hl' | 'more'; el: HTMLElement } | null>(null);
  const btns = useRef<Record<string, HTMLButtonElement | null>>({});
  const off = !editor || !st;
  const chain = () => editor!.chain().focus();
  const toggle = (kind: 'color' | 'hl' | 'more') => setPop((cur) => (cur?.kind === kind ? null : { kind, el: btns.current[kind]! }));
  const setStyle = (attrs: Record<string, string | null>) => {
    if (attrs.font) loadFonts([attrs.font]);
    return chain().setMark('textStyle', attrs).removeEmptyTextStyle().run();
  };
  const setBlock = (v: string) => {
    const c = chain();
    if (v === 'quote') {
      if (!editor!.isActive('blockquote')) c.setParagraph().setBlockquote();
    } else {
      if (editor!.isActive('blockquote')) c.unsetBlockquote();
      if (v === 'p') c.setParagraph();
      else c.setHeading({ level: Number(v[1]) as 1 | 2 | 3 });
    }
    c.run();
  };
  const clearFormat = () => {
    chain().unsetAllMarks().unsetTextAlign().run();
    changeIndent(editor!, -8);
  };

  return (
    <div className="rt-toolbar" role="toolbar" aria-label="연구 노트 서식" aria-disabled={off || undefined}>
      <div className="rt-row">
        <select
          className="rt-select font"
          aria-label="글꼴"
          title="글꼴"
          disabled={off}
          value={st?.font ?? ''}
          onChange={(e) => setStyle({ font: e.target.value || null })}
        >
          {FONTS.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
        <select
          className="rt-select size"
          aria-label="글자 크기"
          title="글자 크기"
          disabled={off}
          value={st?.size ?? ''}
          onChange={(e) => setStyle({ fontSize: e.target.value || null })}
        >
          <option value="">{DEFAULT_SIZE}px</option>
          {SIZES.map((s) => (
            <option key={s} value={`${s}px`}>
              {s}px
            </option>
          ))}
        </select>
        <select className="rt-select block" aria-label="문단 형식" title="문단 형식" disabled={off} value={st?.block ?? 'p'} onChange={(e) => setBlock(e.target.value)}>
          <option value="p">본문</option>
          <option value="h1">제목 1</option>
          <option value="h2">제목 2</option>
          <option value="h3">제목 3</option>
          <option value="quote">인용문</option>
        </select>
        <span className="rt-spacer" />
        <Btn label="실행 취소" shortcut={`${mod}Z`} disabled={off || !st.undo} onClick={() => chain().undo().run()}>
          {I.undo}
        </Btn>
        <Btn label="다시 실행" shortcut={`${mod}Shift+Z`} disabled={off || !st.redo} onClick={() => chain().redo().run()}>
          {I.redo}
        </Btn>
      </div>
      <div className="rt-row">
        <Btn label="굵게" shortcut={`${mod}B`} disabled={off} on={st?.bold} onClick={() => chain().toggleBold().run()}>
          <span className="rt-glyph" style={{ fontWeight: 800 }}>B</span>
        </Btn>
        <Btn label="기울임" shortcut={`${mod}I`} disabled={off} on={st?.italic} onClick={() => chain().toggleItalic().run()}>
          <span className="rt-glyph" style={{ fontStyle: 'italic', fontFamily: 'Georgia, serif' }}>I</span>
        </Btn>
        <Btn label="밑줄" shortcut={`${mod}U`} disabled={off} on={st?.underline} onClick={() => chain().toggleUnderline().run()}>
          <span className="rt-glyph" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>U</span>
        </Btn>
        <Btn label="취소선" shortcut={`${mod}Shift+S`} disabled={off} on={st?.strike} onClick={() => chain().toggleStrike().run()}>
          <span className="rt-glyph" style={{ textDecoration: 'line-through' }}>S</span>
        </Btn>
        <span className="rt-sep" />
        <Btn label="글자색" menu expanded={pop?.kind === 'color'} disabled={off} onClick={() => toggle('color')} btnRef={(el) => (btns.current.color = el)}>
          <span className="rt-glyph" style={{ color: st?.color || undefined }}>가</span>
          <span className="rt-swatch-bar" style={{ background: st?.color || 'var(--ink-2)' }} />
        </Btn>
        <Btn label="형광펜" menu expanded={pop?.kind === 'hl'} disabled={off} onClick={() => toggle('hl')} btnRef={(el) => (btns.current.hl = el)}>
          <span className="rt-glyph" style={{ background: st?.hl || 'linear-gradient(transparent 55%, #FBE38E 55%)', padding: '0 2px', borderRadius: 2 }}>
            가
          </span>
        </Btn>
        <span className="rt-sep" />
        <Btn label="글머리 기호 목록" disabled={off} on={st?.ul} onClick={() => chain().toggleBulletList().run()}>
          {I.ul}
        </Btn>
        <Btn label="번호 목록" disabled={off} on={st?.ol} onClick={() => chain().toggleOrderedList().run()}>
          {I.ol}
        </Btn>
        <span className="rt-spacer" />
        <Btn label="더보기: 위·아래첨자, 들여쓰기, 정렬, 서식 지우기" menu expanded={pop?.kind === 'more'} disabled={off} onClick={() => toggle('more')} btnRef={(el) => (btns.current.more = el)}>
          {I.more}
        </Btn>
      </div>

      {pop && editor && st && (
        <Popover anchor={pop.el} onClose={() => setPop(null)} align="end" closeOnScroll={false} className="rt-pop">
          {pop.kind === 'color' && (
            <ColorPicker
              title="글자색"
              value={st.color}
              swatches={TEXT_COLORS}
              noneLabel="기본 글자색"
              textSwatch
              onPick={(c, done) => {
                setStyle({ color: c });
                if (done) setPop(null);
              }}
            />
          )}
          {pop.kind === 'hl' && (
            <ColorPicker
              title="형광펜"
              value={st.hl}
              swatches={HIGHLIGHTS}
              noneLabel="형광펜 지우기"
              onPick={(c, done) => {
                if (c) chain().setHighlight({ color: c }).run();
                else chain().unsetHighlight().run();
                if (done) setPop(null);
              }}
            />
          )}
          {pop.kind === 'more' && (
            <div onMouseDown={(e) => e.preventDefault()}>
              <div className="rt-pop-label">글자</div>
              <div className="rt-menu">
                <Btn label="위첨자" on={st.sup} onClick={() => chain().toggleSuperscript().run()}>
                  <span className="rt-glyph">x<sup style={{ fontSize: 9 }}>2</sup></span>
                </Btn>
                <Btn label="아래첨자" on={st.sub} onClick={() => chain().toggleSubscript().run()}>
                  <span className="rt-glyph">x<sub style={{ fontSize: 9 }}>2</sub></span>
                </Btn>
                <Btn label="내어쓰기" shortcut="Shift+Tab" onClick={() => changeIndent(editor, -1)}>
                  {I.outdent}
                </Btn>
                <Btn label="들여쓰기" shortcut="Tab" onClick={() => changeIndent(editor, 1)}>
                  {I.indent}
                </Btn>
              </div>
              <div className="rt-pop-label" style={{ marginTop: 10 }}>
                정렬
              </div>
              <div className="rt-menu">
                {(['left', 'center', 'right', 'justify'] as const).map((a) => (
                  <Btn key={a} label={{ left: '왼쪽 정렬', center: '가운데 정렬', right: '오른쪽 정렬', justify: '양쪽 정렬' }[a]} on={st.align === a} onClick={() => chain().setTextAlign(a).run()}>
                    {I[a]}
                  </Btn>
                ))}
              </div>
              <div className="rt-menu-wide">
                <button type="button" onClick={() => (clearFormat(), setPop(null))}>
                  <span style={{ display: 'inline-flex', width: 18, verticalAlign: -4, marginRight: 6 }}>{I.clear}</span>선택 영역 서식 지우기
                </button>
              </div>
            </div>
          )}
        </Popover>
      )}
    </div>
  );
}

function ColorPicker(p: {
  title: string;
  value: string;
  swatches: readonly { hex: string; name: string }[];
  noneLabel: string;
  textSwatch?: boolean;
  /** done: 견본을 눌러 고른 경우 → 창을 닫는다 (직접 고르기는 열어 둔다) */
  onPick: (hex: string | null, done?: boolean) => void;
}) {
  const [custom, setCustom] = useState(p.value || (p.textSwatch ? '#4D453C' : '#FBE38E'));
  const input = useRef<HTMLInputElement>(null);
  const pick = useRef(p.onPick);
  pick.current = p.onPick;
  // 색상 고르기 창에서 끄는 동안이 아니라, 고르기를 마쳤을 때(change) 한 번만 적용한다
  useEffect(() => {
    const el = input.current!;
    const on = () => pick.current(normColor(el.value));
    el.addEventListener('change', on);
    return () => el.removeEventListener('change', on);
  }, []);
  return (
    <div onMouseDown={(e) => (e.target as HTMLElement).tagName !== 'INPUT' && e.preventDefault()}>
      <div className="rt-pop-label">{p.title}</div>
      <div className="rt-swatches" role="radiogroup" aria-label={p.title}>
        <button type="button" role="radio" aria-checked={!p.value} className={`rt-sw none ${!p.value ? 'on' : ''}`} title={p.noneLabel} aria-label={p.noneLabel} onClick={() => p.onPick(null, true)}>
          {p.textSwatch ? '가' : '✕'}
        </button>
        {p.swatches.map((s) => (
          <button
            key={s.hex}
            type="button"
            role="radio"
            aria-checked={p.value === s.hex}
            className={`rt-sw ${p.value === s.hex ? 'on' : ''}`}
            style={p.textSwatch ? { ['--sw' as string]: '#fffdf8', ['--sw-ink' as string]: s.hex } : { ['--sw' as string]: s.hex }}
            title={s.name}
            aria-label={s.name}
            onClick={() => p.onPick(s.hex, true)}
          >
            {p.textSwatch ? '가' : ''}
          </button>
        ))}
      </div>
      <label className="rt-custom">
        <input
          ref={input}
          type="color"
          value={custom.toLowerCase()}
          aria-label={`${p.title} 직접 고르기`}
          onChange={(e) => setCustom(e.target.value)}
        />
        사용자 지정 색
      </label>
    </div>
  );
}
