import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import WebSources from './WebSources';
import type { Editor } from '@tiptap/react';
import { RESEARCH_COLORS, type StudyNote, type StudySource } from '../../types';
import type { StudyPatch } from '../../data/useStudyNotes';
import type { RichEditorHandle } from '../../editor/RichEditor';
import { Popover } from '../Popover';
import { numText, paint } from '../../lib/refs';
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
 * 머리(번호·제목·연결 범위·태그·색)와 서식 도구 모음은 위에 고정하고, 연구 내용만 아래에서 스크롤한다.
 */
export function ResearchEditor(p: Props) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const tagSuggestions = useId();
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
    title.current?.focus();
    focusHandled.current();
  }, [p.focusTitle]);

  // 이미 불러온 편집기는 바로 그린다 (Suspense 한 박자 없이)
  const [Mod] = useState(loadedEditor);
  const editorProps = {
    rich: p.note.rich,
    body: p.note.body,
    placeholder: '관찰, 구조, 원어, 통찰, 설교 아이디어를 적으세요. 위 도구 모음으로 서식을 바꿀 수 있습니다.',
    wiki: p.wiki,
    onChange: (patch: { body: string; rich: string }) => p.onChange(patch),
    onActivate: setEditor,
    onRelease: release,
  };

  const addTag = () => {
    const t = tagDraft.trim().replace(/^#/, '');
    if (t) p.onChange({ tags: [...(p.note.tags ?? []), t] }, true);
    setTagDraft('');
  };

  return (
    <aside
      className={`rx-editor ${p.fullscreen ? 'fullscreen' : ''} ${p.overlay ? 'overlay' : ''}`}
      aria-label="연구 노트 편집"
      style={{ ['--rc' as string]: paint(p.color) }}
      data-rx-editor={p.note.id}
    >
      <div className="rx-top">
        <div className="rx-head">
          <span className="rx-kicker">
            연구 노트
          </span>
          {p.num && (
            <span className="rx-num big" aria-label={`연구 ${numText(p.num)}`}>
              {numText(p.num)}
            </span>
          )}
          <span className="rx-spacer" />
          <button type="button" className="icon-btn" aria-label="연구 노트 관리" title="관리" onClick={(e) => setMenu(menu ? null : e.currentTarget)}>
            ⋯
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={p.fullscreen ? '전체 화면 끝내기' : '전체 화면 편집'}
            title={p.fullscreen ? '전체 화면 끝내기' : '전체 화면 편집'}
            onClick={() => p.onFullscreen(!p.fullscreen)}
          >
            {p.fullscreen ? '⤡' : '⤢'}
          </button>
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
        <div className="rx-meta">
          <button type="button" className="rx-ref" onClick={p.onRefsClick} title="연결된 본문으로 이동" aria-label={`연결 본문 ${p.refLabel}로 이동`}>
            {p.refLabel}
          </button>
          <button type="button" className={`link-btn rx-range-btn ${p.editingRange ? 'on' : ''}`} onClick={p.onEditRange}>
            {p.editingRange ? '범위 수정 중…' : '범위 수정'}
          </button>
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
                onClick={() => p.onChange({ color: c.hex }, true)}
              />
            ))}
          </span>
        </div>
        {!!p.usedIn?.length && (
          <div className="rx-used" aria-label="이 연구를 활용한 설교">
            <span className="rx-used-label">활용된 설교</span>
            {p.usedIn.map((x) => (
              <button key={x.id} type="button" className="rx-used-item" onClick={() => p.onOpenSermon?.(x.id)}>
                {x.title || '제목 없는 설교'}
              </button>
            ))}
          </div>
        )}
        {p.related && (p.related.backlinks.length > 0 || p.related.outgoing.length > 0 || p.related.sameVerse.length > 0 || hasAuto(p.related.auto)) && (
          <div className="rx-related" aria-label="관련 기록" data-testid="related-records">
            {([['이 노트를 가리키는 기록', p.related.backlinks, 'back'], ['이 노트가 가리키는 기록', p.related.outgoing, 'out'], ['같은 구절의 기록', p.related.sameVerse, 'verse']] as const).map(([label, items, k]) =>
              items.length ? (
                <div key={k} className="rx-related-row" data-kind={k}>
                  <span className="rx-used-label">{label}</span>
                  {items.map((x) => (
                    <button key={x.id} type="button" className={`rx-used-item ${'broken' in x && x.broken ? 'broken' : ''}`} data-note-id={x.id} disabled={'broken' in x && x.broken} title={'broken' in x && x.broken ? '연결된 노트가 없습니다 — 본문의 링크 글자는 그대로 남아 있습니다' : undefined} onClick={() => p.onOpenNote?.(x.id)}>
                      {'broken' in x && x.broken ? '⚠ ' : ''}
                      {x.title || '제목 없는 연구'}
                    </button>
                  ))}
                </div>
              ) : null,
            )}
            {hasAuto(p.related.auto) && <AutoPanel a={p.related.auto!} onOpen={p.onOpenNote} onDismiss={p.onAutoDismiss} onRestore={p.onAutoRestore} onVerse={p.onOpenVerse} />}
          </div>
        )}
        {!!p.sources?.length && (
          <div className="rx-sources" aria-label="원문 인용 출처">
            <span className="rx-used-label">원문 인용</span>
            {p.sources.map((x, i) => {
              const live = p.resourceLive?.(x.resourceId) ?? true;
              return (
                <button key={i} type="button" className={`rx-source ${live ? '' : 'broken'}`} onClick={() => live && p.onOpenResource?.(x.resourceId)} title={live ? '연구 서재에서 원본 보기' : '원본 자료가 서재에서 빠졌습니다 — 인용과 출처 기록은 그대로'}>
                  {live ? '' : '⚠ 원본 연결 끊김 · '}
                  {[x.author, `『${x.title}』`, x.printed ? `${x.printed}쪽` : x.page ? `PDF ${x.page}쪽` : x.locator].filter(Boolean).join(', ')}
                </button>
              );
            })}
          </div>
        )}
        <WebSources rich={p.note.rich} onLink={(l, h) => body.current?.linkText(l, h) ?? false} />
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
        {Mod ? (
          <Mod.RichToolbar editor={editor} />
        ) : (
          <Suspense fallback={<div className="rt-toolbar rt-toolbar-loading" aria-hidden="true" />}>
            <RichToolbar editor={editor} />
          </Suspense>
        )}
      </div>
      <div className="rx-scroll">
        <div className="rx-body-label">연구 내용</div>
        {Mod ? (
          <Mod.RichEditor key={p.note.id} ref={bodyRef} {...editorProps} />
        ) : (
          <Suspense fallback={<div className="study-body-fallback">{p.note.body}</div>}>
            <RichEditor key={p.note.id} ref={bodyRef} {...editorProps} />
          </Suspense>
        )}
      </div>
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

const hasAuto = (a?: AutoRelated) => !!a && (a.links.length > 0 || a.referrers.length > 0 || a.suggest.length > 0 || a.verses.length > 0 || a.hidden > 0);

/** 자동 연결: 본문에서 계산한 연결 — 모바일에서는 접어 둔다. 해제하면 다시 만들지 않는다 */
function AutoPanel(p: { a: AutoRelated; onOpen?: (id: string) => void; onDismiss?: (key: string) => void; onRestore?: () => void; onVerse?: (r: ScriptureRange) => void }) {
  const narrow = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 700px)').matches;
  const n = p.a.links.length + p.a.referrers.length + p.a.suggest.length + p.a.verses.length;
  const x = (key: string, what: string) => (
    <button type="button" className="rx-auto-x" data-testid="auto-dismiss" aria-label={`${what} 자동 연결 해제`} title="이 자동 연결 해제 (다시 만들지 않습니다)" onClick={() => p.onDismiss?.(key)}>
      ×
    </button>
  );
  return (
    <details className="rx-auto" data-testid="auto-links" open={!narrow}>
      <summary>자동 연결 {n}</summary>
      {p.a.verses.length > 0 && (
        <div className="rx-related-row" data-kind="auto-verse">
          <span className="rx-used-label">본문에서 언급한 성구</span>
          {p.a.verses.map((v) => (
            <span key={v.key} className="rx-auto-chip">
              <button type="button" className="rx-used-item" onClick={() => p.onVerse?.(v.range)} title="이 본문으로 이동">{v.label}</button>
              {x(v.key, v.label)}
            </span>
          ))}
        </div>
      )}
      {p.a.links.length > 0 && (
        <div className="rx-related-row" data-kind="auto-out">
          <span className="rx-used-label">본문에서 언급한 연구</span>
          {p.a.links.map((l) => (
            <span key={l.id} className="rx-auto-chip">
              <button type="button" className="rx-used-item" data-note-id={l.id} onClick={() => p.onOpen?.(l.id)}>{l.title || '제목 없는 연구'}</button>
              {x(l.key, l.title)}
            </span>
          ))}
        </div>
      )}
      {p.a.referrers.length > 0 && (
        <div className="rx-related-row" data-kind="auto-back">
          <span className="rx-used-label">이 기록을 참조한 연구</span>
          {p.a.referrers.map((l) => (
            <button key={l.id} type="button" className="rx-used-item" data-note-id={l.id} onClick={() => p.onOpen?.(l.id)}>{l.title || '제목 없는 연구'}</button>
          ))}
        </div>
      )}
      {p.a.suggest.length > 0 && (
        <div className="rx-related-row" data-kind="auto-suggest">
          <span className="rx-used-label">관련 연구 (같은 제목이 여러 개 — 직접 고르세요)</span>
          {p.a.suggest.map((s) => (
            <span key={s.key} className="rx-auto-chip">
              {s.notes.map((m, i) => (
                <button key={m.id} type="button" className="rx-used-item" data-note-id={m.id} onClick={() => p.onOpen?.(m.id)}>{m.title || '제목 없는 연구'}{s.notes.length > 1 ? ` (${i + 1})` : ''}</button>
              ))}
              {x(s.key, s.title)}
            </span>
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
