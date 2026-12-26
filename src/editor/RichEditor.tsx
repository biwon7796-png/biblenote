import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import Document from '@tiptap/extension-document';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import Bold from '@tiptap/extension-bold';
import Italic from '@tiptap/extension-italic';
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
import { TableKit } from '@tiptap/extension-table';
import Link from '@tiptap/extension-link';
import CodeBlock from '@tiptap/extension-code-block';
import Code from '@tiptap/extension-code';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import { BidiView, BlockAttrs, BnTableCell, BnTableHeader, BnTextStyle, BnUnderline, RefCard, WikiLink, changeIndent } from './extensions';
import { WikiSuggest, type WikiProps } from './WikiSuggest';
import { DEFAULT_SIZE, FONTS, HIGHLIGHTS, LINE_HEIGHTS, SIZES, SPACINGS, TEXT_COLORS, docToPlain, normColor, plainToDoc, sanitizeRich } from './format';
import { NodeSelection } from '@tiptap/pm/state';
import { Popover } from '../components/Popover';
import { loadFonts, loadFontsIn } from './fonts';
import { closeHistory } from '@tiptap/pm/history';
import { cleanPastedHtml, looksMarkdown, openFence, pickSource, rawMarkdownHtml, rawMarkdownLine, textToHtml, type PasteMode, type PasteSource } from './paste';
import { findTextRange, linkifyPlain, safeHref } from './sourceLink';
import { applyFormat, captureFormat, type Painted } from './painter';
import { BnImage } from './image-node';
import { IMAGE_ACCEPT, ImageBar, MermaidDialog, imageFilesOf, insertImageFiles, notify, openMermaid } from './ImageTools';
import { cleanDiagramText, hasDiagramCss, htmlToPlain, needsMedia, prepareMedia } from './media';
import { mdToHtml } from './paste';
import { backupFileName } from '../lib/markdown';

export interface RichEditorHandle {
  focus: () => void;
  /** 본문에서 출처 글자를 찾아 링크를 건다 (출처 목록의 ‘링크 입력’). 찾지 못하면 false */
  linkText: (label: string, href: string) => boolean;
  /** 앱의 붙여넣기 단추: 클립보드에서 읽은 것을 문서 끝에 — Ctrl+V · 길게 눌러 붙여넣기와 같은 처리기를 지난다. 넣은 것이 없으면 false */
  paste: (data: DataTransfer) => boolean;
  /** 글자로 남은 Markdown(제목 # · 표)을 서식으로 바꾼다 (한 번에 되돌릴 수 있음) */
  formatMarkdown: () => void;
}
interface EditorProps {
  rich?: string;
  body: string;
  placeholder: string;
  onChange: (patch: { body: string; rich: string }) => void;
  onActivate: (ed: Editor) => void;
  onRelease: (ed: Editor) => void;
  /** 붙여넣을 때 처음 고르는 방식 (기본: 원본 서식). 붙인 뒤 방식 단추로 바꿀 수 있다 */
  pasteMode?: Exclude<PasteMode, 'text'>;
  /** 붙여넣은 글자 원문 (바꾸기 전 그대로) */
  onPasted?: (text: string) => void;
  /** 편집 영역 이름 (화면 읽기 프로그램 · 기본: 연구 노트 내용) */
  label?: string;
  /** 위키 링크([[ 로 다른 연구 노트 연결) — 없으면 링크 표시는 읽기만 */
  wiki?: WikiProps;
  /** false 면 읽기 전용 (모바일 읽기 모드 — 같은 편집기를 그대로 쓰되 입력만 막는다) */
  editable?: boolean;
}

/** 편집기 DOM 에 붙은 Tiptap 편집기 (붙여넣기 처리기는 처음 한 번 만들어지므로 그때의 변수 대신 이것을 쓴다) */
const edOf = (view: Editor['view']) => (view.dom as unknown as { editor: Editor }).editor;

/** 붙여넣기 이벤트로 보낸다 → handlePaste 한 곳이 모두 처리한다 */
const sendPaste = (view: Editor['view'], clipboardData: DataTransfer) => void view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
/** Markdown 원문이 글자로 남은 구간 (이어진 문단 · 코드 블록). 굵게와 링크는 기호로 되돌려 잃지 않게 한다 */
function rawRun(doc: Editor['state']['doc']): { from: number; to: number; text: string } | null {
  const runs: { from: number; to: number; text: string; raw: boolean }[] = [];
  let open = false;
  doc.forEach((node, pos) => {
    const code = node.type.name === 'codeBlock' && /^(markdown|md)$/i.test(node.attrs.language ?? '');
    if (node.type.name !== 'paragraph' && !code) return void (open = false);
    let t = code ? node.textContent : '';
    if (!code)
      node.forEach((c) => {
        if (!c.isText) return void (t += '\n');
        const has = (n: string) => c.marks.find((m) => m.type.name === n);
        let s = c.text ?? '';
        if (has('code')) s = `\`${s}\``;
        if (has('bold')) s = `**${s}**`;
        if (has('italic')) s = `*${s}*`;
        const href = has('link')?.attrs.href;
        if (href && href !== s) s = `[${s}](${href})`;
        t += s;
      });
    const raw = code || t.split('\n').some(rawMarkdownLine);
    const last = runs[runs.length - 1];
    if (open) Object.assign(last, { to: pos + node.nodeSize, text: `${last.text}\n${t}`, raw: last.raw || raw });
    else runs.push({ from: pos, to: pos + node.nodeSize, text: t, raw });
    open = true;
  });
  return runs.find((r) => r.raw) ?? null;
}

/** 연구 노트 한 개의 편집 영역 */
export const RichEditor = forwardRef<RichEditorHandle, EditorProps>(function RichEditor(p, ref) {
  const cb = useRef(p);
  cb.current = p;
  loadFontsIn(p.rich);
  // 마지막 붙여넣기 — 방식(원본 서식 · 서식 맞추기 · 텍스트만)을 바로 바꿀 수 있게 범위와 원본을 기억한다
  // media: 그림 · 다이어그램을 처리한 붙여넣기 (html 은 처리한 결과, plain 은 텍스트만 방식에 쓸 글자, raw 는 원래 HTML — Mermaid 코드로 되돌리기용)
  const [pasted, setPasted] = useState<{ from: number; to: number; html: string; text: string; mode: PasteMode; kind: PasteSource; doc: unknown; x: number; y: number; media?: { plain: string; notes: string[]; raw: string; mermaid: number; rendered: boolean; rawText?: string; rawHtml?: string; types?: string[]; leaked?: number; failed?: boolean } } | null>(null);
  const [notice, setNotice] = useState('');
  const [mermaidDlg, setMermaidDlg] = useState<{ code?: string; pos?: number } | null>(null);
  const pasting = useRef(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const editor = useEditor({
    extensions: [
      // 필요한 것만 골라 쓴다 (StarterKit 은 링크·코드 블록 등 쓰지 않는 기능까지 묶어 온다)
      Document,
      Paragraph,
      Text,
      HardBreak,
      Bold,
      Italic,
      BnUnderline,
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
      BidiView,
      RefCard,
      // 그림 · 다이어그램 (본문에는 참조만, 파일은 이 기기 저장소 — images.ts)
      BnImage,
      // 연구 문서 구조: 표(공식 확장 · 열 너비 조절) · 구분선 · 코드 블록 · 코드 · 링크(안전한 주소만, 편집 중에는 열지 않음)
      TableKit.configure({ table: { resizable: true, cellMinWidth: 48, lastColumnResizable: false }, tableCell: false, tableHeader: false }),
      BnTableCell,
      BnTableHeader,
      HorizontalRule,
      CodeBlock,
      Code,
      WikiLink,
      Link.configure({
        openOnClick: false,
        autolink: false,
        linkOnPaste: false,
        protocols: ['http', 'https', 'mailto'],
        isAllowedUri: (url) => /^(https?:\/\/|mailto:)/i.test(url),
        HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' },
      }),
    ],
    editable: p.editable !== false,
    // 예전 노트(rich 없음)는 줄마다 문단으로만 펼친다 — 고치기 전에는 저장하지 않으므로 기록은 그대로
    content: p.rich ? sanitizeRich(p.rich) : plainToDoc(p.body),
    // 저장된 HTML 의 공백(두 칸 띄움·탭·공백만 있는 줄)을 접지 않고 그대로 읽는다
    parseOptions: { preserveWhitespace: 'full' },
    editorProps: {
      handleDOMEvents: {
        // 휴대폰 키보드의 클립보드 단추는 붙여넣기 이벤트 없이 글을 한꺼번에 입력한다 → 여러 줄의 Markdown 이면 붙여넣기와 같은 처리로
        beforeinput: (view, event) => {
          const e = event as InputEvent;
          const text = e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
          if (pasting.current || !e.cancelable || !/^insert(Text|CompositionText|ReplacementText)$/.test(e.inputType) || !text.includes('\n') || !looksMarkdown(openFence(text))) return false;
          e.preventDefault();
          const dt = new DataTransfer();
          dt.setData('text/plain', text);
          sendPaste(view, dt);
          return true;
        },
      },
      handlePaste: (view, event) => {
        let html = event.clipboardData?.getData('text/html') ?? '';
        const raw = event.clipboardData?.getData('text/plain') ?? '';
        // Shift 를 누른 붙여넣기(텍스트만)·편집기 안 복사는 기본 동작 그대로
        if (pasting.current || (view as unknown as { input?: { shiftKey?: boolean } }).input?.shiftKey || /data-pm-slice/.test(html)) return false;
        // 렌더링용 CSS 가 글자로 섞여 온 경우(일부 웹페이지 복사) 그 부분만 뺀다 — Mermaid 원본 코드가 함께 왔으면 그림은 그 코드로 그린다
        const hasFence = /^\s*```\s*mermaid\b/im.test(raw);
        // (Mermaid 코드가 있으면 그림 처리 단계에서 그 그림의 글자를 알고 정리하므로 여기서는 그대로 둔다)
        const plain = hasFence ? raw : cleanDiagramText(raw, false).text;
        cb.current.onPasted?.(raw);
        // 답변을 감싼 ```markdown 울타리를 걷고, 겉만 HTML 이면 글자(Markdown)를 쓴다. ‘텍스트만’ 에는 원문(plain)을 쓴다
        const text = openFence(plain);
        if (rawMarkdownHtml(html, text)) html = '';
        const clip = { rawText: raw, types: [...(event.clipboardData?.types ?? [])] };
        // 1. 클립보드의 실제 그림 파일 (화면 캡처 · 이미지 복사). 글자가 함께 있는 HTML(Word 등은 선택 영역 그림을 덧붙임)이면 HTML 을 쓴다
        const files = imageFilesOf(event.clipboardData);
        const htmlText = html ? (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').trim() : '';
        if (files.length && !htmlText && !text.trim()) {
          event.preventDefault();
          void insertImageFiles(edOf(view), files);
          return true;
        }
        // 2'. HTML 에는 그림 정보 없이 렌더링 CSS 글자만 왔는데 글자(text/plain)에 Mermaid 원본 코드가 있으면 → 원본 코드로 그린다
        if (html && hasFence && !/<svg\b/i.test(html) && !/language-mermaid|\bmermaid\b[^>]*>\s*(graph|flowchart|sequenceDiagram)/i.test(html) && hasDiagramCss(htmlText)) {
          event.preventDefault();
          void pasteMedia(view, mdToHtml(text), plain, 'markdown', true, { ...clip, raw: html });
          return true;
        }
        // 2~4. 문서 속 그림 · SVG 다이어그램 · Mermaid 코드 → 저장한 뒤 붙여넣기 (비동기)
        if (needsMedia(html, text)) {
          event.preventDefault();
          void pasteMedia(view, html || mdToHtml(text), plain, html ? 'html' : 'markdown', true, clip);
          return true;
        }
        // 구조를 더 잘 지키는 쪽: 구조 있는 HTML → 그대로, 아니면 Markdown 글자 → 문서 구조로, 둘 다 아니면 기본 동작
        const src = pickSource(html, text);
        if (!src) {
          // 출처(URL·DOI·ISBN·Markdown 링크)가 있는 일반 글자 → 링크를 씌워 붙인다 (Shift 붙여넣기는 위에서 기본 동작)
          const linked = linkifyPlain(text);
          if (linked) {
            pasting.current = true;
            try {
              view.pasteHTML(linked, event);
            } finally {
              pasting.current = false;
            }
            return true;
          }
          if (plain === raw) return false;
          // 새어 나온 CSS 를 뺀 글자로 기본 붙여넣기
          pasting.current = true;
          try {
            view.pasteText(plain);
          } finally {
            pasting.current = false;
          }
          return true;
        }
        const from = view.state.selection.from;
        const mode = cb.current.pasteMode ?? 'keep';
        pasting.current = true;
        try {
          view.pasteHTML(cleanPastedHtml(src.html, mode), event);
        } finally {
          pasting.current = false;
        }
        rememberPaste(view, from, src.html, plain, mode, src.kind);
        return true;
      },
      // 그림 파일 끌어 놓기 (편집기 안에서 그림을 옮기는 것은 기본 동작)
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = imageFilesOf((event as DragEvent).dataTransfer);
        if (!files.length) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: (event as DragEvent).clientX, top: (event as DragEvent).clientY })?.pos;
        void insertImageFiles(edOf(view), files, at);
        return true;
      },
      attributes: {
        class: 'study-body rt',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': p.label ?? '연구 노트 내용',
        spellcheck: 'false',
        lang: 'ko',
      },
    },
    shouldRerenderOnTransaction: false,
    onUpdate: ({ editor: ed }) => cb.current.onChange({ rich: sanitizeRich(ed.getHTML()), body: docToPlain(ed.state.doc) }),
    onFocus: ({ editor: ed }) => {
      cb.current.onActivate(ed);
      // 도구 모음의 상태 구독은 다음 변경 때 새로 읽으므로, 문서를 바꾸지 않는 빈 변경 하나로 곧바로 켜지게 한다 (되돌리기·저장 없음)
      window.setTimeout(() => !ed.isDestroyed && ed.view.dispatch(ed.state.tr.setMeta('addToHistory', false).setMeta('bnActivate', true)), 0);
    },
  });
  useEffect(() => () => editor && cb.current.onRelease(editor), [editor]);
  // 다른 기기에서 고친 내용이 동기화로 들어옴 (열려 있는 노트) — 이 편집기에서 쓰는 중이 아닐 때만 새 내용으로 (되돌리기 기록에 넣지 않음)
  useEffect(() => {
    if (!editor || editor.isDestroyed || editor.isFocused || p.rich == null) return;
    const next = sanitizeRich(p.rich);
    if (next === sanitizeRich(editor.getHTML())) return;
    editor.chain().setMeta('addToHistory', false).setContent(next, { emitUpdate: false, parseOptions: { preserveWhitespace: 'full' } }).run();
  }, [editor, p.rich]);
  // 그림 도구 · 도구 모음이 보내는 알림과 Mermaid 창 열기
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let t = 0;
    const onNotice = (e: Event) => {
      const msg = String((e as CustomEvent).detail ?? '');
      setNotice(msg);
      window.clearTimeout(t);
      if (msg && !msg.endsWith('…')) t = window.setTimeout(() => setNotice(''), Math.min(15000, 5000 + msg.length * 60));
    };
    const onMermaid = (e: Event) => setMermaidDlg({ ...((e as CustomEvent).detail ?? {}) });
    el.addEventListener('bn-notice', onNotice);
    el.addEventListener('bn-mermaid', onMermaid);
    return () => (window.clearTimeout(t), el.removeEventListener('bn-notice', onNotice), el.removeEventListener('bn-mermaid', onMermaid));
  }, []);
  /** 그림이 든 붙여넣기: 그림을 먼저 저장하고(시간이 걸림) 그 결과를 붙여넣는다 */
  async function pasteMedia(view: Editor['view'], html: string, text: string, kind: PasteSource, renderMermaid = true, clip?: { rawText: string; types: string[]; raw?: string }) {
    const editor = edOf(view);
    notify(editor, '이미지 · 다이어그램을 준비하는 중…');
    let prep;
    try {
      prep = await prepareMedia(html, { renderMermaid });
    } catch (e) {
      notify(editor, `붙여넣기 중 오류 — ${(e as Error).message}`);
      return;
    }
    if (editor.isDestroyed) return;
    const from = view.state.selection.from;
    const mode = cb.current.pasteMode ?? 'keep';
    pasting.current = true;
    try {
      view.pasteHTML(cleanPastedHtml(prep.html, mode));
    } finally {
      pasting.current = false;
    }
    notify(editor, '');
    rememberPaste(view, from, prep.html, text, mode, kind, {
      plain: htmlToPlain(prep.html),
      notes: prep.notes,
      raw: html,
      mermaid: prep.mermaid,
      rendered: prep.mermaidRendered,
      rawText: clip?.rawText,
      types: clip?.types,
      leaked: prep.leaked,
      failed: prep.notes.some((n) => /못함|넣지 못/.test(n)),
      ...(clip?.raw ? { rawHtml: clip.raw } : {}),
    });
  }
  /** 붙여넣은 범위와 붙여넣기 방식 단추 위치를 기억한다 */
  function rememberPaste(view: Editor['view'], from: number, html: string, text: string, mode: PasteMode, kind: PasteSource, media?: NonNullable<typeof pasted>['media']) {
    const to = view.state.selection.to;
    const at = view.coordsAtPos(to);
    const box = wrapRef.current?.getBoundingClientRect();
    setPasted({ from, to, html, text, mode, kind, media, doc: view.state.doc, x: box ? Math.max(0, Math.min(at.left - box.left, box.width - 430)) : 0, y: box ? at.bottom - box.top + 6 : 0 });
  }
  // 붙여넣은 뒤 다른 편집이 생기면 방식 단추를 걷는다
  useEffect(() => {
    if (!editor || !pasted) return;
    const off = () => editor.state.doc !== pasted.doc && setPasted(null);
    editor.on('update', off);
    return () => void editor.off('update', off);
  }, [editor, pasted]);
  const repaste = (mode: PasteMode) => {
    if (!editor || !pasted) return;
    // 그림이 든 붙여넣기의 텍스트만: 그림은 제목 · 캡션 · 대체 텍스트 한 줄로 (렌더링 CSS 는 이미 빠짐)
    const html = mode === 'text' ? textToHtml(pasted.media ? pasted.media.plain : pasted.text) : cleanPastedHtml(pasted.html, mode);
    editor.chain().focus().insertContentAt({ from: pasted.from, to: pasted.to }, html).run();
    rememberPaste(editor.view, pasted.from, pasted.html, pasted.text, mode, pasted.kind, pasted.media);
  };
  /** Mermaid 코드를 그림으로 그렸던 붙여넣기 ↔ 코드 블록 그대로 */
  const toggleMermaid = async () => {
    if (!editor || !pasted?.media) return;
    const m = pasted.media;
    const mode = pasted.mode;
    notify(editor, m.rendered ? 'Mermaid 코드로 되돌리는 중…' : 'Mermaid 다이어그램을 그리는 중…');
    const prep = await prepareMedia(m.raw, { renderMermaid: !m.rendered });
    if (editor.isDestroyed) return;
    const html = mode === 'text' ? textToHtml(htmlToPlain(prep.html)) : cleanPastedHtml(prep.html, mode);
    editor.chain().focus().insertContentAt({ from: pasted.from, to: pasted.to }, html).run();
    notify(editor, prep.notes.filter((n) => !n.startsWith('다이어그램')).join('\n'));
    rememberPaste(editor.view, pasted.from, prep.html, pasted.text, mode, pasted.kind, { ...m, plain: htmlToPlain(prep.html), notes: prep.notes, rendered: prep.mermaidRendered });
  };
  useImperativeHandle(
    ref,
    () => ({
      focus: () => editor?.commands.focus('end'),
      linkText: (label, href) => {
        if (!editor || !editor.isEditable || !safeHref(href)) return false;
        const r = findTextRange(editor.state.doc, label);
        if (!r) return false;
        return editor.chain().setTextSelection(r).setLink({ href: href.trim() }).run();
      },
      paste: (data) => {
        if (!editor || !editor.isEditable || !data.types.length) return false;
        // 이미 쓴 글은 지우지 않고 그 뒤에 새 문단으로 붙인다
        if (!editor.isEmpty) editor.chain().insertContentAt(editor.state.doc.content.size, { type: 'paragraph' }).setTextSelection(editor.state.doc.content.size + 1).run();
        const before = editor.state.doc;
        sendPaste(editor.view, data);
        return editor.state.doc !== before || needsMedia(data.getData('text/html'), openFence(data.getData('text/plain'))) || data.files.length > 0;
      },
      formatMarkdown: () => {
        if (!editor || !editor.isEditable) return;
        const run = rawRun(editor.state.doc);
        if (!run) return;
        editor.view.dispatch(closeHistory(editor.state.tr)); // 되돌리면 바꾸기 전 글자로 (글까지 사라지지 않게)
        const mode = cb.current.pasteMode ?? 'keep';
        const html = mdToHtml(openFence(run.text));
        editor.chain().insertContentAt({ from: run.from, to: run.to }, cleanPastedHtml(html, mode)).run();
      },
    }),
    [editor],
  );
  const canEdit = p.editable !== false;
  useEffect(() => {
    if (editor && !editor.isDestroyed && editor.isEditable !== canEdit) editor.setEditable(canEdit);
  }, [editor, canEdit]);
  const empty = useEditorState({ editor, selector: ({ editor: ed }) => !!ed?.isEmpty });
  return (
    <div className="rt-wrap" ref={wrapRef} style={{ position: 'relative' }}>
      {empty && (
        <div className="rt rt-placeholder" aria-hidden="true">
          {p.placeholder}
        </div>
      )}
      <EditorContent editor={editor} />
      {editor && p.wiki && <WikiSuggest editor={editor} wiki={p.wiki} />}
      {editor && <ImageBar editor={editor} wrap={wrapRef} />}
      {notice && (
        <div className="bn-notice" role="status" aria-live="polite">
          {notice}
          {!notice.endsWith('…') && (
            <button type="button" aria-label="알림 닫기" onClick={() => setNotice('')}>
              ✕
            </button>
          )}
        </div>
      )}
      {editor && mermaidDlg && <MermaidDialog editor={editor} init={mermaidDlg} onClose={() => setMermaidDlg(null)} />}
      {pasted && (
        <div className="rt-paste" role="group" aria-label="붙여넣기 방식" style={{ left: pasted.x, top: pasted.y }} onMouseDown={(e) => e.preventDefault()}>
          {pasted.kind === 'markdown' && <span className="rt-paste-kind" title="Markdown 기호(#, |, **)를 제목·표·목록 같은 문서 구조로 바꿨습니다">Markdown 변환</span>}
          {pasted.media?.notes.map((n) => (
            <span key={n} className="rt-paste-kind media" title={n}>
              {n}
            </span>
          ))}
          {(
            [
              ['keep', '원본 서식', '복사한 문서의 굵게·색·형광펜·정렬·표 등을 지원하는 범위에서 유지'],
              ['research', '연구 노트 서식', '내용과 구조(제목·목록·표·인용·코드·링크)는 그대로, 색·글꼴·배경을 걷고 줄·문단 간격을 연구 노트에 맞게 통일'],
              ['match', '서식 맞추기', '글꼴·크기·색·형광펜은 이 문서에 맞추고 굵게·기울임·목록·표만 유지'],
              ['text', '텍스트만', '서식 없이 글자만'],
            ] as const
          ).map(([m, l, t]) => (
            <button key={m} type="button" className={pasted.mode === m ? 'on' : ''} aria-pressed={pasted.mode === m} title={t} onClick={() => repaste(m)}>
              {l}
            </button>
          ))}
          {(pasted.media?.failed || !!pasted.media?.leaked) && (
            <button type="button" className="rt-paste-alt" onClick={() => downloadRaw(pasted.media!)} title="복사한 원본(HTML · 글자 · 클립보드 형식 목록)을 파일로 저장합니다 — 다시 붙여넣거나 문제를 알릴 때 씁니다">
              원본 내려받기
            </button>
          )}
          {!!pasted.media?.mermaid && (
            <button type="button" className="rt-paste-alt" onClick={() => void toggleMermaid()} title={pasted.media.rendered ? 'Mermaid 원본 코드를 코드 블록 그대로 둡니다' : 'Mermaid 코드를 이 기기에서 다이어그램으로 그립니다 (원본 코드는 그림에 보존)'}>
              {pasted.media.rendered ? 'Mermaid 코드로 두기' : '다이어그램으로 그리기'}
            </button>
          )}
          <button type="button" className="rt-paste-x" aria-label="붙여넣기 방식 닫기" onClick={() => setPasted(null)}>
            ✕
          </button>
        </div>
      )}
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
  image: <svg {...ico}><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.6" /><path d="M21 16l-5-5-8 8" /></svg>,
  more: <svg {...ico}><circle cx="5" cy="12" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="19" cy="12" r="1.3" fill="currentColor" /></svg>,
  left: <svg {...ico}><path d="M4 6h16M4 10h10M4 14h16M4 18h10" /></svg>,
  center: <svg {...ico}><path d="M4 6h16M7 10h10M4 14h16M7 18h10" /></svg>,
  right: <svg {...ico}><path d="M4 6h16M10 10h10M4 14h16M10 18h10" /></svg>,
  justify: <svg {...ico}><path d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>,
  indent: <svg {...ico}><path d="M11 6h9M11 10h9M11 14h9M4 18h16" /><path d="M4 8l3 2.5L4 13" /></svg>,
  outdent: <svg {...ico}><path d="M11 6h9M11 10h9M11 14h9M4 18h16" /><path d="M7 8l-3 2.5L7 13" /></svg>,
  clear: <svg {...ico}><path d="M6 5h12M12 5l-3 14" /><path d="M15 14l5 5M20 14l-5 5" /></svg>,
  brush: <svg {...ico}><path d="M14.5 4.5l5 5-6.2 6.2-5-5z" /><path d="M8.3 10.7l-1.8 1.8c-.8.8-.8 2 0 2.8l.2.2c.8.8.8 2 0 2.8L5 20" /><path d="M16.8 2.2l5 5" /></svg>,
  caret: <svg viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M2 3.5h6L5 7z" /></svg>,
};

/** 최근 쓴 밑줄 색 (이 기기에서만 기억, 최대 6개) */
const RECENT_KEY = 'biblenote:underline-colors';
function recentUnderline(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.map((x) => normColor(String(x))).filter((x): x is string => !!x).slice(0, 6) : [];
  } catch {
    return [];
  }
}
function rememberUnderline(c: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([c, ...recentUnderline().filter((x) => x !== c)].slice(0, 6)));
  } catch {
    /* 저장소 없음 — 기억만 못 함 */
  }
}

function Btn(props: { label: string; on?: boolean; disabled?: boolean; onClick: (e: React.MouseEvent) => void; children: ReactNode; shortcut?: string; menu?: boolean; expanded?: boolean; btnRef?: (el: HTMLButtonElement | null) => void; narrow?: boolean; paint?: boolean }) {
  return (
    <button
      ref={props.btnRef}
      type="button"
      className={`rt-btn${props.narrow ? ' narrow' : ''}${props.paint ? ' paint' : ''}`}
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
    ucolor: normColor(ed.getAttributes('underline').color as string) ?? '',
    strike: ed.isActive('strike'),
    sup: ed.isActive('superscript'),
    sub: ed.isActive('subscript'),
    ul: ed.isActive('bulletList'),
    ol: ed.isActive('orderedList'),
    align: (['center', 'right', 'justify'] as const).find((a) => ed.isActive({ textAlign: a })) ?? 'left',
    lh: ((ed.isActive('heading') ? ed.getAttributes('heading') : ed.getAttributes('paragraph')).lineHeight as string | null) ?? '',
    space: ((ed.isActive('heading') ? ed.getAttributes('heading') : ed.getAttributes('paragraph')).spacing as string | null) ?? '',
    inTable: ed.isActive('table'),
    canMerge: ed.can().mergeCells(),
    canSplit: ed.can().splitCell(),
    cellBg: normColor((ed.getAttributes('tableCell').backgroundColor ?? ed.getAttributes('tableHeader').backgroundColor) as string) ?? '',
    undo: ed.can().undo(),
    redo: ed.can().redo(),
  };
}

/** 연구 노트 패널 위쪽의 공용 도구 모음. 마지막으로 초점을 받은 노트에 적용된다. */

/**
 * 붙여넣은 원본 그대로 파일로 (그림을 넣지 못했을 때 복구 · 문제 알림용). 이 기기 안에서만 만들어 내려받는다 — 어디에도 보내지 않음.
 * 내용: 클립보드 형식 목록 · text/html 원본 · text/plain 원본
 */
function downloadRaw(m: { raw: string; rawHtml?: string; rawText?: string; types?: string[] }) {
  const body = JSON.stringify({ format: 'biblenote-paste-original', savedAt: new Date().toISOString(), types: m.types ?? [], html: m.rawHtml ?? m.raw, text: m.rawText ?? '' }, null, 2);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  const d = new Date();
  a.download = backupFileName('붙여넣기원본', 'json', d);
  document.body.append(a);
  a.click();
  setTimeout(() => (a.remove(), URL.revokeObjectURL(a.href)), 1500);
}

export function RichToolbar({ editor }: { editor: Editor | null }) {
  const st = useEditorState({ editor, selector: ({ editor: ed }) => readState(ed) });
  const [pop, setPop] = useState<{ kind: 'color' | 'hl' | 'more' | 'ucolor' | 'cell'; el: HTMLElement } | null>(null);
  // 서식 복사: once = 한 번 적용 후 끝, sticky = Esc·단추를 다시 누를 때까지 계속
  const [paint, setPaint] = useState<{ f: Painted; sticky: boolean } | null>(null);
  const paintRef = useRef(paint);
  paintRef.current = paint;
  useEffect(() => {
    if (!paint || !editor || editor.isDestroyed) return;
    const dom = editor.view.dom;
    dom.classList.add('rt-painting');
    // 대상 글자를 고른 뒤(마우스·터치를 뗀 때) 적용
    const up = () =>
      window.setTimeout(() => {
        const cur = paintRef.current;
        if (!cur || editor.isDestroyed) return;
        if (applyFormat(editor, cur.f) && !cur.sticky) setPaint(null);
      }, 0);
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        setPaint(null);
      }
    };
    dom.addEventListener('mouseup', up);
    dom.addEventListener('touchend', up);
    document.addEventListener('keydown', esc, true);
    return () => {
      dom.classList.remove('rt-painting');
      dom.removeEventListener('mouseup', up);
      dom.removeEventListener('touchend', up);
      document.removeEventListener('keydown', esc, true);
    };
  }, [paint, editor]);
  const onPaint = (detail: number) => {
    if (!editor) return;
    // 두 번 누르기 → 계속 적용, 켜진 상태에서 한 번 누르기 → 끄기
    if (detail >= 2) setPaint((cur) => ({ f: cur?.f ?? captureFormat(editor), sticky: true }));
    else if (paint) setPaint(null);
    else setPaint({ f: captureFormat(editor), sticky: false });
  };
  const setUnderlineColor = (c: string | null) => {
    if (c) rememberUnderline(c);
    return chain().setMark('underline', { color: c }).run();
  };
  const btns = useRef<Record<string, HTMLButtonElement | null>>({});
  const imgInput = useRef<HTMLInputElement>(null);
  const off = !editor || !st;
  const chain = () => editor!.chain().focus();
  const toggle = (kind: 'color' | 'hl' | 'more' | 'ucolor' | 'cell') => setPop((cur) => (cur?.kind === kind ? null : { kind, el: btns.current[kind]! }));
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
  /** 고른 문단(제목 포함)의 줄 간격·문단 간격 */
  const setBlockAttr = (k: 'lineHeight' | 'spacing', v: string | null) => {
    chain().updateAttributes('paragraph', { [k]: v }).updateAttributes('heading', { [k]: v }).run();
  };
  /** 연구 노트 서식으로 정리 (내용은 그대로, 본문 줄 간격 160% · 문단 뒤 0.6em · 제목 뒤 0.3em) — 한 번의 되돌리기 */
  const tidyResearch = () => {
    const ed = editor!;
    const tr = ed.state.tr;
    ed.state.doc.descendants((node, pos, parent) => {
      if (node.type.name === 'paragraph' && parent && parent.type.name === 'doc') tr.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight: '1.6', spacing: '0.6' });
      else if (node.type.name === 'heading') tr.setNodeMarkup(pos, undefined, { ...node.attrs, spacing: '0.3' });
      return !['table', 'bulletList', 'orderedList', 'blockquote', 'codeBlock'].includes(node.type.name);
    });
    if (tr.docChanged) ed.view.dispatch(tr);
  };
  /** 표 전체 고르기 (복사·삭제용) */
  const selectTable = () => {
    const { state } = editor!;
    const $a = state.selection.$anchor;
    for (let d = $a.depth; d > 0; d--) {
      if ($a.node(d).type.name === 'table') {
        editor!.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, $a.before(d))));
        return true;
      }
    }
    return false;
  };
  const copyTable = () => {
    if (selectTable()) document.execCommand('copy');
  };
  const addLink = () => {
    const cur = (editor!.getAttributes('link').href as string) ?? '';
    const url = window.prompt('링크 주소 (https:// 또는 mailto:)', cur || 'https://');
    if (url === null) return;
    if (!url.trim() || url.trim() === 'https://') return chain().unsetLink().run();
    if (!/^(https?:\/\/|mailto:)/i.test(url.trim())) return window.alert('https://, http://, mailto: 로 시작하는 주소만 넣을 수 있습니다.');
    chain().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };
  const clearFormat = () => {
    chain().unsetAllMarks().unsetTextAlign().run();
    changeIndent(editor!, -8);
  };

  return (
    <div className="rt-toolbar" role="toolbar" aria-label="연구 노트 서식" aria-disabled={off || undefined}>
      <input ref={imgInput} type="file" accept={IMAGE_ACCEPT} multiple hidden data-testid="image-input" onChange={(e) => (editor && e.target.files && void insertImageFiles(editor, [...e.target.files]), (e.target.value = ''))} />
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
        <Btn
          label={paint ? (paint.sticky ? '서식 복사 계속 적용 중 — 누르거나 Esc 로 끝내기' : '서식 복사 중 — 적용할 글자를 고르세요 (Esc 로 취소)') : '서식 복사'}
          shortcut={paint ? undefined : '한 번: 한 번 적용 · 두 번: 계속 적용 · 문단 전체를 고르면 정렬·들여쓰기도'}
          disabled={off}
          on={!!paint}
          onClick={(e) => onPaint(e.detail)}
          paint
        >
          {I.brush}
          {paint?.sticky && <span className="rt-paint-dot" aria-hidden="true" />}
        </Btn>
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
          <span className="rt-glyph" style={{ textDecoration: 'underline', textUnderlineOffset: 3, textDecorationColor: st?.ucolor || undefined, textDecorationThickness: st?.ucolor ? 2 : undefined }}>U</span>
        </Btn>
        <Btn label="밑줄 색" menu expanded={pop?.kind === 'ucolor'} disabled={off} onClick={() => toggle('ucolor')} btnRef={(el) => (btns.current.ucolor = el)} narrow>
          <span className="rt-caret">{I.caret}</span>
          <span className="rt-swatch-bar" style={{ background: st?.ucolor || 'var(--ink-2)' }} />
        </Btn>
        <Btn label="취소선" shortcut={`${mod}Shift+S`} disabled={off} on={st?.strike} onClick={() => chain().toggleStrike().run()}>
          <span className="rt-glyph" style={{ textDecoration: 'line-through' }}>S</span>
        </Btn>
        <span className="rt-sep" />
        <Btn label="글자색" menu expanded={pop?.kind === 'color'} disabled={off} onClick={() => toggle('color')} btnRef={(el) => (btns.current.color = el)}>
          <span className={`rt-glyph ${st?.color ? 'user-color' : ''}`} style={{ color: st?.color || undefined }}>가</span>
          <span className={`rt-swatch-bar ${st?.color ? 'user-color' : ''}`} style={{ background: st?.color || 'var(--ink-2)' }} />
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
        <span className="rt-sep img-sep" />
        <Btn label="사진 · 이미지 넣기" shortcut="PNG · JPG · WebP · GIF · SVG, 여러 장 · 휴대폰은 사진/카메라 — 붙여넣기 · 끌어 놓기도 됩니다" disabled={off} onClick={() => (setPop(null), imgInput.current?.click())}>
          {I.image}
        </Btn>
        <span className="rt-spacer" />
        <Btn label="더보기: 위·아래첨자, 들여쓰기, 정렬, 서식 지우기" menu expanded={pop?.kind === 'more'} disabled={off} onClick={() => toggle('more')} btnRef={(el) => (btns.current.more = el)}>
          {I.more}
        </Btn>
      </div>

      {st?.inTable && editor && (
        <div className="rt-row rt-table-row" role="group" aria-label="표 편집">
          <span className="rt-table-label">표</span>
          {(
            [
              ['위에 행', () => chain().addRowBefore().run()],
              ['아래 행', () => chain().addRowAfter().run()],
              ['행 삭제', () => chain().deleteRow().run()],
              ['왼쪽 열', () => chain().addColumnBefore().run()],
              ['오른쪽 열', () => chain().addColumnAfter().run()],
              ['열 삭제', () => chain().deleteColumn().run()],
              ['머리글 줄', () => chain().toggleHeaderRow().run()],
            ] as const
          ).map(([l, f]) => (
            <button key={l} type="button" className="rt-tbtn" onMouseDown={(e) => e.preventDefault()} onClick={f} title={`표: ${l}`}>
              {l}
            </button>
          ))}
          <button type="button" className="rt-tbtn" disabled={!st.canMerge} onMouseDown={(e) => e.preventDefault()} onClick={() => chain().mergeCells().run()} title="고른 칸 병합 (여러 칸을 끌어 고른 뒤)">
            병합
          </button>
          <button type="button" className="rt-tbtn" disabled={!st.canSplit} onMouseDown={(e) => e.preventDefault()} onClick={() => chain().splitCell().run()} title="병합한 칸 분할">
            분할
          </button>
          <button type="button" className="rt-tbtn" onMouseDown={(e) => e.preventDefault()} onClick={() => chain().setTextAlign(st.align === 'left' ? 'center' : st.align === 'center' ? 'right' : 'left').run()} title="칸 정렬 (왼쪽 → 가운데 → 오른쪽)">
            정렬 {st.align === 'center' ? '가운데' : st.align === 'right' ? '오른쪽' : '왼쪽'}
          </button>
          <button type="button" className="rt-tbtn" onMouseDown={(e) => e.preventDefault()} onClick={() => toggle('cell')} ref={(el) => (btns.current.cell = el)} aria-expanded={pop?.kind === 'cell'} title="칸 배경색">
            <span className="rt-cell-sw" style={{ background: st.cellBg || 'transparent' }} /> 칸 색
          </button>
          <button type="button" className="rt-tbtn" onMouseDown={(e) => e.preventDefault()} onClick={copyTable} title="표 전체 복사">
            표 복사
          </button>
          <button type="button" className="rt-tbtn danger" onMouseDown={(e) => e.preventDefault()} onClick={() => chain().deleteTable().run()} title="표 삭제">
            표 삭제
          </button>
        </div>
      )}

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
          {pop.kind === 'cell' && (
            <ColorPicker
              title="칸 배경색"
              value={st.cellBg}
              swatches={HIGHLIGHTS}
              noneLabel="칸 배경 없음"
              onPick={(c, done) => {
                chain().setCellAttribute('backgroundColor', c).run();
                if (done) setPop(null);
              }}
            />
          )}
          {pop.kind === 'ucolor' && (
            <ColorPicker
              title="밑줄 색"
              value={st.underline ? st.ucolor : ''}
              swatches={TEXT_COLORS}
              recent={recentUnderline()}
              noneLabel="밑줄 색 초기화 (글자색을 따름)"
              lineSwatch
              onPick={(c, done) => {
                setUnderlineColor(c);
                if (done) setPop(null);
              }}
              extra={
                <div className="rt-menu-wide">
                  <button type="button" disabled={!st.underline} onClick={() => (chain().unsetUnderline().run(), setPop(null))}>
                    밑줄 제거
                  </button>
                </div>
              }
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
              <div className="rt-pop-label" style={{ marginTop: 10 }}>
                문단 간격
              </div>
              <div className="rt-spacing">
                <label>
                  줄 간격
                  <select aria-label="줄 간격" value={st.lh} onChange={(e) => setBlockAttr('lineHeight', e.target.value || null)}>
                    <option value="">기본</option>
                    {LINE_HEIGHTS.map((v) => (
                      <option key={v} value={v}>
                        {Math.round(Number(v) * 100)}%
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  문단 뒤
                  <select aria-label="문단 간격" value={st.space} onChange={(e) => setBlockAttr('spacing', e.target.value === '' ? null : e.target.value)}>
                    <option value="">기본</option>
                    {SPACINGS.map((v) => (
                      <option key={v} value={v}>
                        {v === '0' ? '없음' : `${v}줄`}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="rt-pop-label" style={{ marginTop: 10 }}>
                넣기
              </div>
              <div className="rt-insert">
                <button type="button" onClick={() => (chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), setPop(null))}>
                  표 넣기 (3×3)
                </button>
                <button type="button" onClick={() => (chain().setHorizontalRule().run(), setPop(null))}>
                  구분선
                </button>
                <button type="button" onClick={() => (chain().toggleCodeBlock().run(), setPop(null))}>
                  코드 블록
                </button>
                <button type="button" onClick={() => (setPop(null), addLink())}>
                  링크
                </button>
                <button type="button" onClick={() => (setPop(null), imgInput.current?.click())} title="PNG · JPG · WebP · GIF · SVG — 여러 개를 한꺼번에 고를 수 있습니다 (휴대폰은 사진 · 카메라)">
                  이미지
                </button>
                <button type="button" onClick={() => (setPop(null), openMermaid(editor!))} title="Mermaid 코드로 흐름도 · 계보도 · 마인드맵 · 타임라인 등을 그려 넣기">
                  Mermaid 다이어그램
                </button>
              </div>
              <div className="rt-menu-wide">
                <button type="button" onClick={() => (clearFormat(), setPop(null))}>
                  <span style={{ display: 'inline-flex', width: 18, verticalAlign: -4, marginRight: 6 }}>{I.clear}</span>선택 영역 서식 지우기
                </button>
                <button type="button" onClick={() => (tidyResearch(), setPop(null))} title="내용은 그대로 두고 본문 줄 간격 160% · 문단 간격 · 제목 간격을 연구 노트 서식으로 통일합니다 (되돌리기 한 번)">
                  연구 노트 서식으로 정리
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
  /** 최근 쓴 색 */
  recent?: string[];
  /** 밑줄 견본 */
  lineSwatch?: boolean;
  extra?: ReactNode;
}) {
  const sw = (hex: string) => (p.textSwatch ? { ['--sw' as string]: '#fffdf8', ['--sw-ink' as string]: hex } : p.lineSwatch ? { ['--sw' as string]: '#fffdf8', ['--sw-line' as string]: hex } : { ['--sw' as string]: hex });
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
            className={`rt-sw ${p.lineSwatch ? 'line' : ''} ${p.textSwatch ? 'text' : ''} ${p.value === s.hex ? 'on' : ''}`}
            style={sw(s.hex)}
            title={s.name}
            aria-label={s.name}
            onClick={() => p.onPick(s.hex, true)}
          >
            {p.textSwatch ? <span className="rt-sw-ink">가</span> : ''}
          </button>
        ))}
      </div>
      {!!p.recent?.length && (
        <>
          <div className="rt-pop-label" style={{ marginTop: 8 }}>
            최근 쓴 색
          </div>
          <div className="rt-swatches" role="radiogroup" aria-label={`최근 쓴 ${p.title}`}>
            {p.recent.map((hex) => (
              <button key={hex} type="button" role="radio" aria-checked={p.value === hex} className={`rt-sw ${p.lineSwatch ? 'line' : ''} ${p.value === hex ? 'on' : ''}`} style={sw(hex)} title={hex} aria-label={`최근 색 ${hex}`} onClick={() => p.onPick(hex, true)} />
            ))}
          </div>
        </>
      )}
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
      {p.extra}
    </div>
  );
}
