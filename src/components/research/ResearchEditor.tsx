import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import WebSources from './WebSources';
import type { Editor } from '@tiptap/react';
import { RESEARCH_COLORS, type StudyNote, type StudySource } from '../../types';
import type { StudyPatch } from '../../data/useStudyNotes';
import type { RichEditorHandle } from '../../editor/RichEditor';
import { Popover } from '../Popover';
import { IconStudy } from '../Icons';
import { Resizer } from './Links';
import { keepReading } from '../../lib/readingPos';
import { isEmptyStudy, numText, paint } from '../../lib/refs';
import { RESEARCH_TAG_SUGGESTIONS } from '../../lib/researchTags';
import type { WikiProps } from '../../editor/WikiSuggest';
import type { ScriptureRange } from '../../library/model';
import '../../editor/rich.css';

import { loadEditor, loadedEditor } from '../../editor/load';

const editorModule = loadEditor;
const RichEditor = lazy(() => editorModule().then((m) => ({ default: m.RichEditor })));
const RichToolbar = lazy(() => editorModule().then((m) => ({ default: m.RichToolbar })));

interface Props {
  note: StudyNote;
  onObsidian?: () => void;
  num: number | null;
  color: string;
  refLabel: string;
  fullscreen: boolean;
  /** 모바일 덮개 화면 (닫기 버튼으로 본문 위치로 돌아감) */
  overlay: boolean;
  editingRange: boolean;
  focusTitle: boolean;
  onFocusHandled: () => void;
  onChange: (patch: StudyPatch, immediate?: boolean) => void;
  onRefsClick: () => void;
  onEditRange: () => void;
  onUnlink: () => void;
  onDelete: () => void;
  onFullscreen: (on: boolean) => void;
  onCollapse?: () => void;
  onClose?: () => void;
  /** 이 연구를 자료로 담은 설교들 (출처 추적) */
  usedIn?: { id: string; title: string }[];
  onOpenSermon?: (id: string) => void;
  /** 연구 서재에서 발췌한 원문 인용의 출처 */
  sources?: StudySource[];
  resourceLive?: (id: string) => boolean;
  onOpenResource?: (id: string) => void;
  /** 위키 링크([[) 후보와 열기 */
  wiki?: WikiProps;
  /** 관련 기록: 이 노트를 가리키는 노트 · 이 노트가 가리키는 노트(끊어진 것 포함) · 같은 절의 노트 */
  related?: RelatedData;
  onOpenNote?: (id: string) => void;
  /** 자동 연결 해제 · 해제한 연결 되돌리기 · 성구로 이동 */
  onAutoDismiss?: (key: string) => void;
  onAutoRestore?: () => void;
  onOpenVerse?: (r: ScriptureRange) => void;
  /** 연구 정보 패널 (태그 · 연결 · 출처) */
  ctx: ContextPanelState;
}
/** side: 본문 옆 단 · drawer: 좁은 단 위에 겹침 · sheet: 휴대폰 아래 시트 */
export interface ContextPanelState {
  open: boolean;
  mode: 'side' | 'drawer' | 'sheet';
  width: number;
  onOpen: (on: boolean) => void;
  onWidth: (w: number, done: boolean) => void;
}
export interface RelatedData {
  backlinks: { id: string; title: string }[];
  outgoing: { id: string; title: string; broken: boolean }[];
  sameVerse: { id: string; title: string }[];
  /** 자동 연결 (본문에서 계산 — 본문은 바꾸지 않는다) */
  auto?: AutoRelated;
}
export interface AutoRelated {
  /** 이 노트가 본문에서 언급한 연구 · key 는 해제용 */
  links: { id: string; title: string; key: string }[];
  /** 이 기록을 참조한 연구 (자동) — 직접 건 연구 연결과 겹치는 것은 뺀 것 */
  referrers: { id: string; title: string }[];
  /** 같은 제목이 여럿이라 정하지 않은 것 — 관련 연구 */
  suggest: { title: string; key: string; notes: { id: string; title: string }[] }[];
  verses: { label: string; key: string; range: ScriptureRange }[];
  /** 이 노트에서 해제한 자동 연결 수 */
  hidden: number;
}

/**
 * 연구 모드 오른쪽: 활성 연구 노트 편집기.
 * 본문이 중심이다 — 머리에는 번호·제목·범위와 개수 요약만 두고, 태그·연결·출처는 연구 정보 패널에 모은다.
 * 서식 도구 모음은 본문을 편집하는 동안에만 보인다.
 */
export function ResearchEditor(p: Props) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [colors, setColors] = useState<HTMLElement | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  // 모바일 덮개 화면: 기본은 읽기 (새 노트·빈 노트·제목 입력 요청은 바로 편집). 편집 버튼으로 기존 편집 기능 전체를 쓴다
  const [reading, setReading] = useState(() => p.overlay && !p.focusTitle && !isEmptyStudy(p.note));
  // 집중 읽기: 기존 확대(⤢) 버튼을 모바일 읽기에서 재사용 — 제목과 본문만 남긴다
  const [zen, setZen] = useState(false);
  const reader = p.overlay && reading;
  // 읽기 ↔ 편집: 읽던 단락 유지
  const back = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    back.current?.();
    back.current = null;
  }, [reader]);
  const tagSuggestions = useId();
  const panelId = useId();
  const root = useRef<HTMLElement>(null);
  const tools = useEditingTools(root, !p.overlay);
  const title = useRef<HTMLInputElement>(null);
  const body = useRef<RichEditorHandle | null>(null);
  // 편집기(지연 로딩)가 아직 열리지 않았을 때 Enter → 열리는 즉시 본문으로 커서를 옮긴다
  const wantBody = useRef(false);
  const bodyRef = useCallback((h: RichEditorHandle | null) => {
    body.current = h;
    if (h && wantBody.current) {
      wantBody.current = false;
      h.focus();
    }
  }, []);
  const release = useCallback((ed: Editor) => setEditor((cur) => (cur === ed ? null : cur)), []);

  const focusHandled = useRef(p.onFocusHandled);
  focusHandled.current = p.onFocusHandled;
  useEffect(() => {
    if (!p.focusTitle) return;
    setReading(false);
    title.current?.focus();
    focusHandled.current();
  }, [p.focusTitle]);

  // 이미 불러온 편집기는 바로 그린다 (Suspense 한 박자 없이)
  const [Mod] = useState(loadedEditor);
  const editorProps = {
    editable: !reader,
    rich: p.note.rich,
    body: p.note.body,
    placeholder: '관찰, 구조, 원어, 통찰, 설교 아이디어를 적으세요. 위 도구 모음으로 서식을 바꿀 수 있습니다.',
    wiki: p.wiki,
    onChange: (patch: { body: string; rich: string }) => p.onChange(patch),
    onActivate: setEditor,
    onRelease: release,
  };

  const tags = p.note.tags ?? [];
  const links = p.related ? p.related.outgoing.length + p.related.backlinks.length + p.related.sameVerse.length + autoCount(p.related.auto) : 0;
  const addTag = () => {
    const t = tagDraft.trim().replace(/^#/, '');
    if (t) p.onChange({ tags: [...(p.note.tags ?? []), t] }, true);
    setTagDraft('');
  };

  return (
    <aside
      ref={root}
      className={`rx-editor ${p.ctx.open ? `ctx-${p.ctx.mode}` : ''} ${p.fullscreen ? 'fullscreen' : ''} ${p.overlay ? 'overlay' : ''} ${reader ? 'reading' : ''} ${reader && zen ? 'zen' : ''}`}
      aria-label={reader ? '연구 노트 읽기' : '연구 노트 편집'}
      data-mode={reader ? 'read' : 'edit'}
      style={{ ['--rc' as string]: paint(p.color), ['--ctx-w' as string]: `${p.ctx.width}px` }}
      data-rx-editor={p.note.id}
    >
      <div className="rx-top">
        <div className="rx-head">
          {p.num && (
            <span className="rx-num big" aria-label={`연구 ${numText(p.num)}`}>
              {numText(p.num)}
            </span>
          )}
          <button type="button" className="rx-ref" onClick={p.onRefsClick} title="연결된 본문으로 이동" aria-label={`연결 본문 ${p.refLabel}로 이동`}>
            {p.refLabel}
          </button>
          {!reader && (
          <button type="button" className={`link-btn rx-range-btn ${p.editingRange ? 'on' : ''}`} onClick={p.onEditRange}>
            {p.editingRange ? '범위 수정 중…' : '범위 수정'}
          </button>
          )}
          <span className="rx-spacer" />
          {p.overlay && (
            <button type="button" className="link-btn rx-mode-btn" data-testid={reader ? 'rx-edit' : 'rx-read'} onClick={() => ((back.current = keepReading()), setReading(!reading), setZen(false))}>
              {reader ? '편집' : '읽기'}
            </button>
          )}
          {!reader && (
            <button type="button" className="rx-color-btn" data-testid="rx-color" aria-haspopup="dialog" aria-expanded={!!colors} aria-label="연구 색 바꾸기" title="연구 색 바꾸기" onClick={(e) => setColors(colors ? null : e.currentTarget)} />
          )}
          {!reader && (
            <button type="button" className="icon-btn" aria-label="연구 노트 관리" title="관리" onClick={(e) => setMenu(menu ? null : e.currentTarget)}>
              ⋯
            </button>
          )}
          {reader ? (
            <button type="button" className={`icon-btn ${zen ? 'on' : ''}`} data-testid="rx-zen" aria-pressed={zen} aria-label={zen ? '집중 읽기 끝내기' : '집중 읽기'} title={zen ? '집중 읽기 끝내기' : '집중 읽기 — 제목과 본문만'} onClick={() => setZen(!zen)}>
              {zen ? '⤡' : '⤢'}
            </button>
          ) : p.overlay ? null : (
            <button
              type="button"
              className="icon-btn"
              aria-label={p.fullscreen ? '전체 화면 끝내기' : '전체 화면 편집'}
              title={p.fullscreen ? '전체 화면 끝내기' : '전체 화면 편집'}
              onClick={() => p.onFullscreen(!p.fullscreen)}
            >
              {p.fullscreen ? '⤡' : '⤢'}
            </button>
          )}
          {p.onCollapse && !p.fullscreen && (
            <button type="button" className="icon-btn" aria-label="편집 패널 접기" title="패널 접기" onClick={p.onCollapse}>
              ›
            </button>
          )}
          {p.onClose && (
            <button type="button" className="icon-btn" aria-label="연구 노트 닫기" onClick={p.onClose}>
              ✕
            </button>
          )}
        </div>
        {reader ? (
          <h2 className="rx-read-title" data-testid="rx-read-title">{p.note.title || '제목 없는 연구'}</h2>
        ) : (
        <input
          ref={title}
          data-curve-anchor
          className="study-title rx-title"
          value={p.note.title}
          placeholder="연구 제목"
          aria-label="연구 제목"
          onChange={(e) => p.onChange({ title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (body.current) body.current.focus();
              else wantBody.current = true;
              // 편집기 명령이 아직 초점을 옮기지 못했으면(막 만들어진 직후 등) 편집 영역에 직접 초점을 준다
              const pm = e.currentTarget.closest('.rx-editor')?.querySelector<HTMLElement>('.rx-scroll .ProseMirror');
              if (pm && document.activeElement === e.currentTarget) {
                wantBody.current = false;
                pm.focus();
              }
            }
          }}
        />
        )}
        <div className="rx-meta">
          <button type="button" className="rx-ctx-btn" data-testid="rx-ctx" aria-expanded={p.ctx.open} aria-controls={panelId} onClick={() => p.ctx.onOpen(!p.ctx.open)}>
            연구 정보
            {tags.length > 0 && <span className="rx-ctx-n">태그 {tags.length}</span>}
            {links > 0 && <span className="rx-ctx-n">연결 {links}</span>}
          </button>
          {!!p.usedIn?.length && (
            <button type="button" className="rx-used-brief" data-testid="rx-used-brief" title="이 연구를 활용한 설교" onClick={() => (p.usedIn!.length === 1 ? p.onOpenSermon?.(p.usedIn![0].id) : p.ctx.onOpen(true))}>
              설교 ‘{p.usedIn[0].title || '제목 없는 설교'}’{p.usedIn.length > 1 ? ` 외 ${p.usedIn.length - 1}` : ''}
            </button>
          )}
        </div>
        {!reader && (
          <div className="rx-tools" hidden={!p.overlay && !tools}>
            {Mod ? (
              <Mod.RichToolbar editor={editor} />
            ) : (
              <Suspense fallback={<div className="rt-toolbar rt-toolbar-loading" aria-hidden="true" />}>
                <RichToolbar editor={editor} />
              </Suspense>
            )}
          </div>
        )}
      </div>
      <div className="rx-scroll">
        {Mod ? (
          <Mod.RichEditor key={p.note.id} ref={bodyRef} {...editorProps} />
        ) : (
          <Suspense fallback={<div className="study-body-fallback">{p.note.body}</div>}>
            <RichEditor key={p.note.id} ref={bodyRef} {...editorProps} />
          </Suspense>
        )}
      </div>
      <ContextPanel id={panelId} ctx={p.ctx}>
        {reader ? (
          tags.length > 0 && (
            <Fold reader className="rx-tagline" label="태그" n={tags.length} data-testid="rx-tags-fold">
              {tags.map((t) => (
                <span key={t} className="rx-tag chip-on">#{t}</span>
              ))}
            </Fold>
          )
        ) : (
        <div className="rx-tagline">
          {(p.note.tags ?? []).map((t) => (
            <span key={t} className="rx-tag chip-on">
              #{t}
              <button type="button" aria-label={`태그 ${t} 빼기`} onClick={() => p.onChange({ tags: (p.note.tags ?? []).filter((x) => x !== t) }, true)}>
                ×
              </button>
            </span>
          ))}
          <input
            className="rx-tag-input"
            value={tagDraft}
            placeholder="+ 태그"
            aria-label="태그 추가"
            list={tagSuggestions}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ',') && !e.nativeEvent.isComposing) {
                e.preventDefault();
                addTag();
              }
            }}
            onBlur={addTag}
          />
          <datalist id={tagSuggestions}>
            {RESEARCH_TAG_SUGGESTIONS.filter((tag) => !p.note.tags?.includes(tag)).map((tag) => <option key={tag} value={tag} />)}
          </datalist>
        </div>
        )}
        {p.related && (p.related.backlinks.length > 0 || p.related.outgoing.length > 0 || p.related.sameVerse.length > 0 || hasAuto(p.related.auto)) && (
          <div className={`rx-related ${reader ? 'folds' : ''}`} aria-label="관련 기록" data-testid="related-records">
            {([['이 노트를 가리키는 기록', p.related.backlinks, 'back'], ['이 노트가 가리키는 기록', p.related.outgoing, 'out'], ['같은 구절의 기록', p.related.sameVerse, 'verse']] as const).map(([label, items, k]) =>
              items.length ? (
                <Fold key={k} reader className="rx-related-row" data-kind={k} label={label} n={items.length}>
                  <LinkList items={items} onOpen={p.onOpenNote} />
                </Fold>
              ) : null,
            )}
            {hasAuto(p.related.auto) && <AutoPanel a={p.related.auto!} onOpen={p.onOpenNote} onDismiss={p.onAutoDismiss} onRestore={p.onAutoRestore} onVerse={p.onOpenVerse} />}
          </div>
        )}
        {!!p.sources?.length && (
          <Fold reader={reader} className="rx-sources" aria-label="원문 인용 출처" label="원문 인용" n={p.sources.length}>
            {p.sources.map((x, i) => {
              const live = p.resourceLive?.(x.resourceId) ?? true;
              return (
                <button key={i} type="button" className={`rx-source ${live ? '' : 'broken'}`} onClick={() => live && p.onOpenResource?.(x.resourceId)} title={live ? '연구 서재에서 원본 보기' : '원본 자료가 서재에서 빠졌습니다 — 인용과 출처 기록은 그대로'}>
                  {live ? '' : '⚠ 원본 연결 끊김 · '}
                  {[x.author, `『${x.title}』`, x.printed ? `${x.printed}쪽` : x.page ? `PDF ${x.page}쪽` : x.locator].filter(Boolean).join(', ')}
                </button>
              );
            })}
          </Fold>
        )}
        <WebSources rich={p.note.rich} onLink={reader ? undefined : (l, h) => body.current?.linkText(l, h) ?? false} />
        {!!p.usedIn?.length && (
          <Fold reader={reader} className="rx-used" aria-label="이 연구를 활용한 설교" label="활용된 설교" n={p.usedIn.length}>
            {p.usedIn.map((x) => (
              <button key={x.id} type="button" className="rx-used-item" onClick={() => p.onOpenSermon?.(x.id)}>
                {x.title || '제목 없는 설교'}
              </button>
            ))}
          </Fold>
        )}
        {links === 0 && <p className="rx-ctx-empty">아직 이어진 기록이 없습니다. 본문에 성구나 다른 연구 제목을 적으면 여기에 모입니다.</p>}
      </ContextPanel>
      {colors && (
        <Popover anchor={colors} onClose={() => setColors(null)} align="end" closeOnScroll={false} className="rx-color-pop">
          <span className="rx-colors" role="radiogroup" aria-label="연구 색">
            {RESEARCH_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                role="radio"
                aria-checked={p.color === c.hex}
                aria-label={`연구 색 ${c.name}`}
                title={c.name}
                className={`rx-color ${p.color === c.hex ? 'on' : ''}`}
                style={{ ['--rc' as string]: c.paint }}
                onClick={() => (p.onChange({ color: c.hex }, true), setColors(null))}
              />
            ))}
          </span>
        </Popover>
      )}
      {menu && (
        <Popover anchor={menu} onClose={() => setMenu(null)} align="end" className="rx-menu">
          <button type="button" onClick={() => (p.onEditRange(), setMenu(null))}>
            연결 범위 수정
          </button>
          {!!p.note.refs?.length && (
            <button type="button" onClick={() => (p.onUnlink(), setMenu(null))}>
              본문 연결만 해제
            </button>
          )}
          {p.onObsidian && (
            <button type="button" data-testid="rx-obsidian" onClick={() => (p.onObsidian?.(), setMenu(null))}>
              Obsidian 저장
            </button>
          )}
          <button type="button" onClick={() => (p.onFullscreen(!p.fullscreen), setMenu(null))}>
            {p.fullscreen ? '전체 화면 끝내기' : '전체 화면 편집'}
          </button>
          <button type="button" className="danger" onClick={() => (p.onDelete(), setMenu(null))}>
            연구 노트 삭제
          </button>
        </Popover>
      )}
    </aside>
  );
}

/** 읽기 모드에서는 개수와 함께 접는 묶음, 편집 모드에서는 기존 그대로의 줄 */
function Fold(p: { reader: boolean; className: string; label: string; n: number; children: React.ReactNode; 'aria-label'?: string; 'data-kind'?: string; 'data-testid'?: string }) {
  if (!p.reader)
    return (
      <div className={p.className} aria-label={p['aria-label']} data-kind={p['data-kind']}>
        {p.className !== 'rx-tagline' && <span className="rx-used-label">{p.label}</span>}
        {p.children}
      </div>
    );
  return (
    <details className={`${p.className} rx-fold`} aria-label={p['aria-label']} data-kind={p['data-kind']} data-testid={p['data-testid']}>
      <summary>
        <span>
          {p.label} <span className="rx-count">{p.n}</span>
        </span>
      </summary>
      <div className="rx-fold-body">{p.children}</div>
    </details>
  );
}

const autoCount = (a?: AutoRelated) => (a ? a.links.length + a.referrers.length + a.suggest.length + a.verses.length : 0);

/** 본문(또는 서식 도구·그 팝업)에 초점이 있는 동안만 참. 도구가 나타나고 사라져도 읽던 글줄은 제자리에 둔다 */
function useEditingTools(root: React.RefObject<HTMLElement | null>, on: boolean) {
  const [show, setShow] = useState(false);
  const cur = useRef(false);
  const top = useRef<number | null>(null);
  useEffect(() => {
    if (!on) return;
    let down = false;
    let timer = 0;
    const text = () => root.current?.querySelector('.rx-scroll .ProseMirror')?.getBoundingClientRect().top ?? null;
    const sync = () => {
      const el = document.activeElement;
      const next = !!root.current && ((!!el && root.current.contains(el) && !!el.closest('.rx-scroll, .rx-tools')) || (cur.current && (!!el?.closest('.popover') || !!document.querySelector('.rt-pop'))));
      if (next === cur.current) return;
      cur.current = next;
      top.current = text();
      setShow(next);
    };
    // 누르고 있는 동안에는 화면을 움직이지 않는다 (글자 선택이 어긋나지 않게)
    const later = () => (window.clearTimeout(timer), (timer = window.setTimeout(() => !down && sync(), 0)));
    const press = () => void (down = true);
    const lift = () => ((down = false), later());
    document.addEventListener('focusin', later);
    document.addEventListener('focusout', later);
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('pointerup', lift, true);
    document.addEventListener('pointercancel', lift, true);
    later();
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('focusin', later);
      document.removeEventListener('focusout', later);
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('pointerup', lift, true);
      document.removeEventListener('pointercancel', lift, true);
    };
  }, [root, on]);
  useLayoutEffect(() => {
    const box = root.current?.querySelector('.rx-scroll');
    const pm = box?.querySelector('.ProseMirror');
    if (box && pm && top.current !== null) box.scrollTop += pm.getBoundingClientRect().top - top.current;
    top.current = null;
  }, [show, root]);
  return show;
}

/** 연구 정보 패널: 태그 · 같은 구절 · 자동 연결 · 관련 성구/연구 · 백링크 · 출처 · 활용된 설교. 닫혀 있어도 펼침 상태는 그대로 둔다 */
function ContextPanel(p: { id: string; ctx: ContextPanelState; children: React.ReactNode }) {
  const { open, mode, width, onOpen, onWidth } = p.ctx;
  const box = useRef<HTMLElement>(null);
  const close = useRef(onOpen);
  close.current = onOpen;
  const over = open && mode !== 'side';
  useEffect(() => {
    if (!over) return;
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.stopPropagation();
      close.current(false);
    };
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('keydown', esc, true);
      if (back?.isConnected && (!document.activeElement || document.activeElement === document.body || box.current?.contains(document.activeElement))) back.focus({ preventScroll: true });
    };
  }, [over]);
  return (
    <>
      {open && mode === 'sheet' && <div className="rx-ctx-shade" data-testid="rx-ctx-shade" onClick={() => onOpen(false)} />}
      <section ref={box} id={p.id} className={`rx-ctx rx-ctx-${mode}`} data-testid="rx-ctx-panel" data-ctx-mode={mode} role={over ? 'dialog' : 'complementary'} aria-label="연구 정보" tabIndex={-1} hidden={!open}>
        {open && mode === 'side' && <Resizer side="right" label="연구 정보 너비 조절" width={width} min={240} max={420} onChange={(w) => onWidth(w, false)} onCommit={(w) => onWidth(w, true)} />}
        <header className="rx-ctx-head">
          <h3>연구 정보</h3>
          <button type="button" className="icon-btn" aria-label="연구 정보 닫기" onClick={() => onOpen(false)}>
            ✕
          </button>
        </header>
        <div className="rx-ctx-body">{p.children}</div>
      </section>
    </>
  );
}

const hasAuto = (a?: AutoRelated) => !!a && (a.links.length > 0 || a.referrers.length > 0 || a.suggest.length > 0 || a.verses.length > 0 || a.hidden > 0);

const MORE = 5;

/** 연결된 연구 목록: 테두리·바탕 없는 조용한 링크 줄 — 행 전체가 이동 버튼, 처음 5개 뒤로는 ‘더 보기’ */
function LinkList(p: { items: { id: string; title: string; broken?: boolean; key?: string }[]; onOpen?: (id: string) => void; extra?: (x: { id: string; title: string; key?: string }) => React.ReactNode }) {
  const [all, setAll] = useState(false);
  const shown = all ? p.items : p.items.slice(0, MORE);
  return (
    <ul className="rx-links">
      {shown.map((x, i) => (
        <li key={`${x.id}:${i}`} className="rx-link-row">
          <button
            type="button"
            className={`rx-used-item rx-link ${x.broken ? 'broken' : ''}`}
            data-note-id={x.id}
            disabled={x.broken}
            title={x.broken ? '연결된 노트가 없습니다 — 본문의 링크 글자는 그대로 남아 있습니다' : undefined}
            onClick={() => p.onOpen?.(x.id)}
          >
            <span className="rx-link-icon" aria-hidden="true"><IconStudy /></span>
            <span className="rx-link-title">{x.broken ? '⚠ ' : ''}{x.title || '제목 없는 연구'}</span>
          </button>
          {p.extra?.(x)}
        </li>
      ))}
      {p.items.length > MORE && (
        <li>
          <button type="button" className="rx-more" data-testid="rx-more" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? '접기' : `더 보기 (${p.items.length - MORE}개)`}
          </button>
        </li>
      )}
    </ul>
  );
}

/** 자동 연결: 본문에서 계산한 연결 — 모바일에서는 접어 둔다. 해제하면 다시 만들지 않는다.
 *  해제(×)는 데스크톱에서는 지나가거나 초점이 갈 때만 또렷하게, 터치 화면에서는 ‘정리’를 눌렀을 때만 보인다 */
function AutoPanel(p: { a: AutoRelated; onOpen?: (id: string) => void; onDismiss?: (key: string) => void; onRestore?: () => void; onVerse?: (r: ScriptureRange) => void }) {
  const narrow = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 700px)').matches;
  const [manage, setManage] = useState(false);
  const n = p.a.links.length + p.a.referrers.length + p.a.suggest.length + p.a.verses.length;
  const x = (key: string, what: string) => (
    <button type="button" className="rx-auto-x" data-testid="auto-dismiss" aria-label={`${what} 자동 연결 해제`} title="이 자동 연결 해제 (다시 만들지 않습니다)" onClick={() => p.onDismiss?.(key)}>
      ×
    </button>
  );
  const [moreVerses, setMoreVerses] = useState(false);
  const verses = moreVerses ? p.a.verses : p.a.verses.slice(0, 12);
  return (
    <details className={`rx-auto ${manage ? 'manage' : ''}`} data-testid="auto-links" open={!narrow}>
      <summary>
        자동 연결 <span className="rx-count">{n}</span>
      </summary>
      {n > 0 && (
        <button type="button" className="rx-auto-manage" data-testid="auto-manage" aria-pressed={manage} onClick={() => setManage(!manage)}>
          {manage ? '정리 끝' : '연결 정리'}
        </button>
      )}
      {p.a.verses.length > 0 && (
        <div className="rx-related-row rx-group-row" data-kind="auto-verse">
          <span className="rx-used-label">본문에서 언급한 성구 <span className="rx-count">{p.a.verses.length}</span></span>
          <div className="rx-chips">
            {verses.map((v) => (
              <span key={v.key} className="rx-auto-chip">
                <button type="button" className="rx-chip" onClick={() => p.onVerse?.(v.range)} title="이 본문으로 이동">{v.label}</button>
                {x(v.key, v.label)}
              </span>
            ))}
            {p.a.verses.length > 12 && (
              <button type="button" className="rx-more" aria-expanded={moreVerses} onClick={() => setMoreVerses(!moreVerses)}>
                {moreVerses ? '접기' : `더 보기 (${p.a.verses.length - 12}개)`}
              </button>
            )}
          </div>
        </div>
      )}
      {p.a.links.length > 0 && (
        <div className="rx-related-row rx-group-row" data-kind="auto-out">
          <span className="rx-used-label">본문에서 언급한 연구 <span className="rx-count">{p.a.links.length}</span></span>
          <LinkList items={p.a.links} onOpen={p.onOpen} extra={(l) => x(l.key!, l.title)} />
        </div>
      )}
      {p.a.referrers.length > 0 && (
        <div className="rx-related-row rx-group-row" data-kind="auto-back">
          <span className="rx-used-label">이 기록을 참조한 연구 <span className="rx-count">{p.a.referrers.length}</span></span>
          <LinkList items={p.a.referrers} onOpen={p.onOpen} />
        </div>
      )}
      {p.a.suggest.length > 0 && (
        <div className="rx-related-row rx-group-row" data-kind="auto-suggest">
          <span className="rx-used-label">관련 연구 (같은 제목이 여러 개 — 직접 고르세요)</span>
          {p.a.suggest.map((s) => (
            <div key={s.key} className="rx-suggest">
              <LinkList items={s.notes.map((m, i) => ({ ...m, title: `${m.title || '제목 없는 연구'}${s.notes.length > 1 ? ` (${i + 1})` : ''}` }))} onOpen={p.onOpen} />
              {x(s.key, s.title)}
            </div>
          ))}
        </div>
      )}
      {p.a.hidden > 0 && (
        <button type="button" className="rx-auto-restore" data-testid="auto-restore" onClick={p.onRestore}>
          해제한 자동 연결 {p.a.hidden}개 다시 보기
        </button>
      )}
    </details>
  );
}
