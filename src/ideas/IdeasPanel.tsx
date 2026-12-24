/**
 * 아이디어 노트 — 성경 본문에 묶이지 않는 자유 연구 공간 (Open Lifetime Knowledge Binder 1단계).
 * 화면 틀은 연구 서재(.lib)와 같고, 편집기는 연구 노트 · 설교 원고와 같은 RichEditor 를 쓴다.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import type { VerseRef } from '../types';
import { loadedEditor, loadEditor } from '../editor/load';
import { Popover } from '../components/Popover';
import { RefPicker, TagField, type VerseHitLite } from '../components/RefTags';
import { cleanUrl, headText, isNotion, linkLabel, ORIGINS, originLabel, type IdeaHead, type IdeaOrigin, type IdeaRecord } from './model';
import { searchBodies } from './store';
import type { IdeaStore } from './useIdeas';
import { SelectBar, useSelection } from '../components/markdown/Select';
import '../sermon/sermon.css'; // 공통 단추 · 칩 (연구 서재와 같은 방식)
import '../library/library.css'; // 화면 틀 (.lib)
import './ideas.css';
import WebSources from '../components/research/WebSources';
import type { RichEditorHandle } from '../editor/RichEditor';

const RichEditor = lazy(() => loadEditor().then((m) => ({ default: m.RichEditor })));
const RichToolbar = lazy(() => loadEditor().then((m) => ({ default: m.RichToolbar })));

const PAGE = 200;
type Sort = 'updated' | 'created' | 'studied' | 'title';
const day = (iso?: string) => (iso ? iso.slice(0, 10) : '');

export interface IdeasPanelProps {
  store: IdeaStore;
  cloudSync?: boolean;
  refLabel: (refs: VerseRef[]) => string;
  resolveRefs: (q: string) => Promise<VerseHitLite[]>;
  focusId?: string | null;
  onGo: (r: VerseRef) => void;
  /** 지금 열린 설교 (있으면 ‘설교 자료로 담기’) */
  sermonTitle?: string | null;
  onAddToSermon?: (r: IdeaRecord) => void;
  onClose: () => void;
  toast: (text: string, undo?: () => void) => void;
  /** Markdown 내보내기 (고른 노트 id) · 가져오기 */
  onExport?: (ids: string[]) => void;
  onImport?: () => void;
}

export function IdeasPanel(p: IdeasPanelProps) {
  const { store } = p;
  const loadRef = useRef(store.load);
  useEffect(() => void loadRef.current(), []);
  // Esc 로 닫기 (연구 서재와 같은 규칙: 위에 뜬 창이 있으면 그 창이 먼저). 쓰던 글은 자동 저장된다
  const close = useRef(p.onClose);
  close.current = p.onClose;
  useEffect(() => {
    // 위에 뜬 창은 같은 Esc 로 먼저 사라질 수 있으므로 키가 눌린 순간의 화면으로 판단한다 (Esc 한 번에 창 하나)
    let covered = false;
    const look = (e: KeyboardEvent) => {
      if (e.key === 'Escape') covered = !!document.querySelector('.popover, .md-backdrop, .modal-backdrop, .bn-lightbox, .bn-mmd-back, .gd-bubble, .xs, .jk-layer');
    };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !covered && !e.defaultPrevented && !e.isComposing && close.current();
    window.addEventListener('keydown', look, true);
    document.addEventListener('keydown', k);
    return () => {
      window.removeEventListener('keydown', look, true);
      document.removeEventListener('keydown', k);
    };
  }, []);
  const heads = store.heads;
  // 본문 주소 표시 함수는 App 이 그릴 때마다 새로 만들므로, 색인은 노트 목록이 바뀔 때만 다시 만든다
  const refLabel = useRef(p.refLabel);
  refLabel.current = p.refLabel;
  const [curId, setCurId] = useState<string | null>(p.focusId ?? null);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [origin, setOrigin] = useState('');
  const [sort, setSort] = useState<Sort>('updated');
  const [limit, setLimit] = useState(PAGE);
  const [bodyHits, setBodyHits] = useState<{ q: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (p.focusId) setCurId(p.focusId);
  }, [p.focusId]);

  const words = useMemo(() => q.toLowerCase().split(/\s+/).filter(Boolean), [q]);
  // 본문 검색은 저장소를 한 건씩 훑는다 (머리 정보 검색은 바로, 본문은 잠깐 뒤에 더해진다)
  useEffect(() => {
    if (!words.length) return setBodyHits(null);
    const sig = { stop: false };
    const t = window.setTimeout(() => void searchBodies(words, sig).then((ids) => !sig.stop && setBodyHits({ q, ids })), 250);
    return () => {
      window.clearTimeout(t);
      sig.stop = true;
    };
  }, [words, q]);

  const texts = useMemo(() => new Map((heads ?? []).map((h) => [h.id, headText(h, refLabel.current(h.refs))])), [heads]);
  const allTags = useMemo(() => [...new Set((heads ?? []).flatMap((h) => h.tags))].sort((a, b) => a.localeCompare(b, 'ko')), [heads]);
  const list = useMemo(() => {
    const xs = (heads ?? []).filter((h) => {
      if (tag && !h.tags.includes(tag)) return false;
      if (origin && h.origin !== origin) return false;
      if (!words.length) return true;
      const t = texts.get(h.id) ?? '';
      return words.every((w) => t.includes(w)) || (bodyHits?.q === q && bodyHits.ids.has(h.id));
    });
    const by: Record<Sort, (a: IdeaHead, b: IdeaHead) => number> = {
      updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      created: (a, b) => b.createdAt.localeCompare(a.createdAt),
      studied: (a, b) => (b.studiedAt ?? b.createdAt).localeCompare(a.studiedAt ?? a.createdAt),
      title: (a, b) => (a.title || '￿').localeCompare(b.title || '￿', 'ko'),
    };
    return xs.sort(by[sort]);
  }, [heads, tag, origin, words, texts, bodyHits, q, sort]);
  useEffect(() => setLimit(PAGE), [q, tag, origin, sort]);

  const create = () => {
    const r = store.add({ origin: undefined });
    setCurId(r.id);
    setQ('');
    setTag('');
    setOrigin('');
  };
  const searching = words.length > 0 && bodyHits?.q !== q;
  const sel = useSelection();

  return (
    <div className="lib idea" role="dialog" aria-modal="true" aria-label="아이디어 노트">
      <header className="lib-head">
        <h2>
          아이디어 노트 <span className="rx-count">({heads?.length ?? 0})</span>
        </h2>
        <span className="lib-storage" title="아이디어 노트는 이 기기에 저장되고 JSON 백업에 들어갑니다. 구독과 관계없이 열람 · 작성 · 백업 · 내보내기를 할 수 있습니다.">
          이 기기에 저장 · 백업에 포함{p.cloudSync ? ' · 아이디어 노트 동기화 켜짐' : ''}
        </span>
        <span className="rx-spacer" />
        {p.onImport && (
          <button type="button" className="sm-btn" onClick={p.onImport} title="Markdown 파일 · AI 답변 · Notion/Obsidian 글 가져오기">
            가져오기
          </button>
        )}
        <button type="button" className="sm-btn primary" data-idea-new="1" onClick={create}>
          + 새 노트
        </button>
        <button type="button" className="icon-btn" aria-label="아이디어 노트 닫기" onClick={p.onClose}>
          ✕
        </button>
      </header>
      <div className={`lib-body ${curId ? 'has-detail' : ''}`}>
        <aside className="lib-side" aria-label="아이디어 노트 목록">
          <div className="lib-filters">
            <input className="rx-search" type="search" placeholder="제목 · 내용 · 태그 · 성경 주소 · 출처 검색" aria-label="아이디어 노트 검색" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="idea-filter-row">
              <select aria-label="태그로 거르기" value={tag} onChange={(e) => setTag(e.target.value)}>
                <option value="">모든 태그</option>
                {allTags.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
              <select aria-label="출처 종류로 거르기" value={origin} onChange={(e) => setOrigin(e.target.value)}>
                <option value="">모든 출처</option>
                {ORIGINS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select aria-label="정렬" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="updated">수정일순</option>
                <option value="created">작성일순</option>
                <option value="studied">연구 날짜순</option>
                <option value="title">제목순</option>
              </select>
            </div>
            <div className="md-io-row">
              <p className="idea-count" role="status" aria-live="polite">
                {heads === null ? '불러오는 중…' : `${list.length.toLocaleString()}개${searching ? ' · 본문 검색 중…' : ''}`}
              </p>
              {p.onExport && !!heads?.length && (
                <button type="button" className="md-io-btn" aria-pressed={sel.on} onClick={sel.on ? sel.stop : sel.start}>
                  여러 개 고르기
                </button>
              )}
              {p.onImport && (
                <button type="button" className="md-io-btn md-io-narrow" onClick={p.onImport}>
                  가져오기
                </button>
              )}
            </div>
            {sel.on && p.onExport && <SelectBar sel={sel} visible={list.slice(0, limit).map((h) => h.id)} noun="아이디어 노트" onExport={(ids) => p.onExport!(ids)} />}
          </div>
          <ul className="lib-rows">
            {heads?.length === 0 && (
              <li className="idea-empty">
                <b>성경 본문에 매이지 않는 연구 공간입니다.</b>
                <br />
                AI 답변 · 독서 메모 · 묵상 · 목회 경험을 붙여 넣고, 필요하면 관련 성경 본문과 링크를 이어 두세요.
              </li>
            )}
            {list.slice(0, limit).map((h) => (
              <li key={h.id} className={`lib-row ${h.id === curId ? 'on' : ''} ${sel.on ? 'md-pick-row' : ''}`}>
                {sel.on && <input type="checkbox" className="md-pick-check" checked={sel.ids.has(h.id)} aria-label={`${h.title || '제목 없음'} 고르기`} onChange={() => sel.toggle(h.id)} />}
                <button type="button" className="lib-row-main" data-idea={h.id} onClick={() => setCurId(h.id)}>
                  <span className="rx-item-title">{h.title || '제목 없음'}</span>
                  <span className="idea-meta">
                    {[originLabel(h.origin), h.author, p.refLabel(h.refs), day(h.updatedAt)].filter(Boolean).join(' · ')}
                  </span>
                  {h.snippet && <span className="lib-snippet">{h.snippet}</span>}
                  {h.tags.length > 0 && <span className="idea-tags">{h.tags.map((t) => `#${t}`).join(' ')}</span>}
                </button>
              </li>
            ))}
            {list.length > limit && (
              <li>
                <button type="button" className="link-btn idea-more" onClick={() => setLimit((n) => n + PAGE)}>
                  {Math.min(PAGE, list.length - limit)}개 더 보기 (남은 {(list.length - limit).toLocaleString()}개)
                </button>
              </li>
            )}
          </ul>
        </aside>
        <main className="lib-detail">
          {curId ? (
            <IdeaEditor key={curId} id={curId} {...p} onBack={() => setCurId(null)} onDeleted={() => setCurId(null)} />
          ) : (
            <div className="idea-blank">
              <p>왼쪽에서 노트를 고르거나 <b>+ 새 노트</b> 로 시작하세요.</p>
              <p className="sm-muted">AI 답변은 복사해서 그대로 붙여 넣으면 제목 · 표 · 원어 · 링크 · 강조가 유지됩니다.</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function IdeaEditor(p: IdeasPanelProps & { id: string; onBack: () => void; onDeleted: () => void }) {
  const storeRef = useRef(p.store);
  storeRef.current = p.store;
  const store = p.store;
  const [rec, setRec] = useState<IdeaRecord | null | undefined>(undefined);
  const current = useRef(rec);
  current.current = rec;
  const [editorVersion, setEditorVersion] = useState(0);
  const [editor, setEditor] = useState<Editor | null>(null);
  const bodyHandle = useRef<RichEditorHandle | null>(null);
  const [Mod] = useState(loadedEditor);
  const [pickRef, setPickRef] = useState<HTMLElement | null>(null);
  const [linkPop, setLinkPop] = useState<HTMLElement | null>(null);
  /** 좁은 화면: 출처 · 태그 · 본문 · 링크 칸 펼치기 (새 노트는 펼친 채, 쓰던 노트는 접어서 글 쓸 자리를 넓힌다) */
  const [metaOpen, setMetaOpen] = useState(false);
  const title = useRef<HTMLInputElement>(null);
  const release = useCallback((ed: Editor) => setEditor((cur) => (cur === ed ? null : cur)), []);
  useEffect(() => {
    let live = true;
    const store = storeRef.current;
    void store.get(p.id).then((r) => {
      if (!live) return;
      setRec(r);
      if (r && !r.title && !r.body) (setMetaOpen(true), setTimeout(() => title.current?.focus(), 30));
    });
    return () => {
      live = false;
      void store.flush(p.id);
    };
  }, [p.id]);
  useEffect(() => {
    if (!store.syncVersion) return;
    let live = true;
    void storeRef.current.get(p.id).then((r) => {
      if (!live) return;
      if (r && current.current && (r.body !== current.current.body || r.rich !== current.current.rich)) {
        setEditorVersion((v) => v + 1);
      }
      setRec(r);
    });
    return () => { live = false; };
  }, [p.id, store.syncVersion]);
  const set = (patch: Partial<IdeaRecord>, immediate = false) => {
    const next = store.update(p.id, patch, { immediate });
    if (next) {
      current.current = next;
      setRec(next);
    }
  };
  if (rec === undefined) return <div className="idea-blank" aria-busy="true" />;
  if (rec === null) return <div className="idea-blank">노트를 찾을 수 없습니다 (지워졌을 수 있습니다).</div>;

  const editorProps = {
    rich: rec.rich,
    body: rec.body,
    placeholder: '자유롭게 쓰거나 AI 답변 · 읽은 글을 붙여 넣으세요. 성경 본문 연결은 필요할 때만.',
    onChange: (patch: { body: string; rich: string }) => set(patch),
    onActivate: setEditor,
    onRelease: release,
    pasteMode: 'research' as const,
    label: '아이디어 노트 내용',
  };
  const remove = async () => {
    const r = await store.remove(rec.id);
    p.onDeleted();
    if (r) p.toast(`‘${r.title || '제목 없음'}’ 을(를) 지웠습니다`, () => store.restore(r));
  };
  const addRefs = (hits: VerseHitLite[]) => {
    const key = (r: VerseRef) => `${r.book}:${r.chapter}:${r.verse}`;
    const have = new Set(rec.refs.map(key));
    const fresh = hits.filter((h) => !have.has(key(h))).map(({ book, chapter, verse }) => ({ book, chapter, verse }));
    if (!fresh.length) return p.toast('이미 연결한 본문입니다');
    set({ refs: [...rec.refs, ...fresh] }, true);
  };
  // 본문 연결 칩: 같은 장의 이어진 절은 한 칩으로
  const groups: VerseRef[][] = [];
  for (const r of rec.refs) {
    const g = groups[groups.length - 1];
    const last = g?.[g.length - 1];
    if (last && last.book === r.book && last.chapter === r.chapter && r.verse === last.verse + 1) g.push(r);
    else groups.push([r]);
  }

  return (
    <article className="idea-ed" data-idea-editor={rec.id}>
      <div className={`idea-ed-head ${metaOpen ? 'meta-open' : ''}`}>
        <button type="button" className="link-btn lib-back" onClick={p.onBack}>
          ← 목록
        </button>
        <input ref={title} className="idea-title" value={rec.title} placeholder="제목" aria-label="아이디어 노트 제목" maxLength={300} onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.preventDefault(), editor?.commands.focus('start'))} />
        <button type="button" className="idea-meta-toggle" aria-expanded={metaOpen} onClick={() => setMetaOpen((v) => !v)}>
          <span>{[originLabel(rec.origin), rec.author, rec.tags.map((t) => `#${t}`).join(' '), rec.refs.length ? p.refLabel(rec.refs) : '', rec.links.length ? `링크 ${rec.links.length}` : ''].filter(Boolean).join(' · ') || '출처 · 태그 · 성경 본문 · 링크'}</span>
          <b aria-hidden="true">{metaOpen ? '접기 ▴' : '펼치기 ▾'}</b>
        </button>
        <div className="idea-fields">
          <label className="sm-field">
            <span className="sm-label">출처 종류</span>
            <select value={rec.origin ?? ''} onChange={(e) => set({ origin: (e.target.value || undefined) as IdeaOrigin | undefined }, true)} aria-label="출처 종류">
              <option value="">선택 안 함</option>
              {ORIGINS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="sm-field">
            <span className="sm-label">저자 · AI</span>
            <input value={rec.author ?? ''} placeholder={rec.origin === 'ai' ? '예: ChatGPT, Claude' : '예: 저자 이름'} maxLength={200} onChange={(e) => set({ author: e.target.value || undefined })} aria-label="저자 또는 AI 서비스" />
          </label>
          <label className="sm-field idea-source">
            <span className="sm-label">출처</span>
            <input value={rec.source ?? ''} placeholder="책 · 글 · 대화 제목" maxLength={300} onChange={(e) => set({ source: e.target.value || undefined })} aria-label="출처 (책 · 글 · 대화 제목)" />
          </label>
          <label className="sm-field">
            <span className="sm-label">연구 날짜</span>
            <input type="date" value={rec.studiedAt ?? ''} onChange={(e) => set({ studiedAt: e.target.value || undefined }, true)} aria-label="연구 날짜" />
          </label>
          <TagField tags={rec.tags} onChange={(tags) => set({ tags }, true)} label="아이디어 노트 태그 추가" className="sm-field" />
        </div>
        <div className="idea-links-row">
          <span className="sm-label">관련 본문</span>
          {groups.map((g) => (
            <span key={`${g[0].book}${g[0].chapter}:${g[0].verse}`} className="rx-tag chip-on idea-ref">
              <button type="button" className="sm-tag-name" title="본문으로 가기" onClick={() => p.onGo(g[0])}>
                {p.refLabel(g)}
              </button>
              <button type="button" aria-label={`${p.refLabel(g)} 연결 빼기`} onClick={() => set({ refs: rec.refs.filter((r) => !g.includes(r)) }, true)}>
                ×
              </button>
            </span>
          ))}
          <button type="button" className="link-btn sm-mini" data-pick="idea-ref" aria-haspopup="dialog" onClick={(e) => setPickRef(pickRef ? null : e.currentTarget)}>
            + 성경 본문
          </button>
          {!rec.refs.length && <span className="sm-muted idea-optional">선택 사항</span>}
        </div>
        <div className="idea-links-row">
          <span className="sm-label">링크</span>
          {rec.links.map((l) => (
            <span key={l.url} className={`rx-tag chip-on idea-link ${isNotion(l.url) ? 'notion' : ''}`}>
              <a href={l.url} target="_blank" rel="noopener noreferrer" title={l.url}>
                {isNotion(l.url) && <b className="idea-badge">Notion</b>}
                {linkLabel(l)} ↗
              </a>
              <button type="button" aria-label={`링크 ${linkLabel(l)} 빼기`} onClick={() => set({ links: rec.links.filter((x) => x.url !== l.url) }, true)}>
                ×
              </button>
            </span>
          ))}
          <button type="button" className="link-btn sm-mini" data-add-link="1" aria-haspopup="dialog" onClick={(e) => setLinkPop(linkPop ? null : e.currentTarget)}>
            + 링크
          </button>
        </div>
        <WebSources rich={rec.rich} onLink={(l, h) => bodyHandle.current?.linkText(l, h) ?? false} />
      </div>
      {Mod ? (
        <Mod.RichToolbar editor={editor} />
      ) : (
        <Suspense fallback={<div className="rt-toolbar rt-toolbar-loading" />}>
          <RichToolbar editor={editor} />
        </Suspense>
      )}
      <div className="idea-scroll">
        {Mod ? (
          <Mod.RichEditor key={`${rec.id}:${editorVersion}`} ref={bodyHandle} {...editorProps} />
        ) : (
          <Suspense fallback={<div className="study-body-fallback">{rec.body}</div>}>
            <RichEditor key={`${rec.id}:${editorVersion}`} ref={bodyHandle} {...editorProps} />
          </Suspense>
        )}
      </div>
      <footer className="idea-foot">
        <span>작성 {day(rec.createdAt)}</span>
        <span>수정 {day(rec.updatedAt)}</span>
        <span>{rec.body.replace(/\s/g, '').length.toLocaleString()}자</span>
        {store.saveError && (
          <span className="idea-save-err" role="alert">
            이 기기에 저장하지 못했습니다 · 다시 시도 중
          </span>
        )}
        <span className="rx-spacer" />
        {p.onExport && (
          <button type="button" className="sm-btn" onClick={() => (void store.flush(rec.id), p.onExport!([rec.id]))}>
            Markdown
          </button>
        )}
        {p.onAddToSermon && (
          <button type="button" className="sm-btn" disabled={!p.sermonTitle} title={p.sermonTitle ? `‘${p.sermonTitle}’ 자료함에 담기` : '설교 준비 모드에서 설교를 먼저 고르세요'} onClick={() => (void store.flush(rec.id), p.onAddToSermon!(rec))}>
            설교 자료로 담기
          </button>
        )}
        <button type="button" className="link-btn danger" onClick={() => void remove()}>
          삭제
        </button>
      </footer>
      {pickRef && <RefPicker title="관련 성경 본문 잇기" use="연결" hint="성경 본문 연결은 선택 사항입니다. 여러 곳을 ‘;’ 로 나눠 적을 수 있습니다." anchor={pickRef} resolve={p.resolveRefs} onPick={addRefs} onClose={() => setPickRef(null)} />}
      {linkPop && <LinkForm anchor={linkPop} onClose={() => setLinkPop(null)} onAdd={(l) => (rec.links.some((x) => x.url === l.url) ? p.toast('이미 있는 링크입니다') : set({ links: [...rec.links, l] }, true))} />}
    </article>
  );
}

function LinkForm(p: { anchor: HTMLElement; onClose: () => void; onAdd: (l: { url: string; title?: string }) => void }) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [err, setErr] = useState('');
  return (
    <Popover anchor={p.anchor} onClose={p.onClose} className="sm-pick" align="start">
      <form
        className="sm-pick-form"
        aria-label="링크 더하기"
        onSubmit={(e) => {
          e.preventDefault();
          const u = cleanUrl(url);
          if (!u) return setErr('https:// 로 시작하는 웹 주소를 적어 주세요.');
          p.onAdd({ url: u, ...(title.trim() ? { title: title.trim().slice(0, 200) } : {}) });
          p.onClose();
        }}
      >
        <b className="sm-pick-title">링크 더하기 (Notion 페이지 · 웹 자료)</b>
        <input autoFocus className="idea-input" value={url} onChange={(e) => (setUrl(e.target.value), setErr(''))} placeholder="https://www.notion.so/…" aria-label="링크 주소" inputMode="url" />
        <div className="sm-pick-row">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="이름 (선택)" aria-label="링크 이름" />
          <button type="submit" className="sm-pick-go" disabled={!url.trim()}>
            더하기
          </button>
        </div>
        {err && (
          <p className="sm-pick-err" role="alert">
            {err}
          </p>
        )}
        <p className="sm-pick-hint">링크만 저장합니다. Notion 내용을 가져오거나 동기화하지 않습니다 — 누르면 새 창에서 열립니다.</p>
      </form>
    </Popover>
  );
}

/** 설교 자료함 ‘+ 아이디어’: 노트 고르기 */
export function IdeaPicker(p: { store: IdeaStore; anchor: HTMLElement; refLabel: (refs: VerseRef[]) => string; onPick: (h: IdeaHead) => void; onClose: () => void }) {
  const { store } = p;
  const loadRef = useRef(store.load);
  useEffect(() => void loadRef.current(), []);
  const [q, setQ] = useState('');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const xs = (store.heads ?? []).filter((h) => !words.length || words.every((w) => headText(h, p.refLabel(h.refs)).includes(w))).slice(0, 50);
  return (
    <Popover anchor={p.anchor} onClose={p.onClose} className="sm-pick idea-pick" align="end">
      <div className="sm-pick-form" role="group" aria-label="아이디어 노트 고르기">
        <b className="sm-pick-title">자료함에 담을 아이디어 노트</b>
        <input autoFocus className="idea-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목 · 태그 · 주소로 찾기" aria-label="아이디어 노트 찾기" />
        <ul className="idea-pick-list">
          {store.heads === null && <li className="sm-muted">불러오는 중…</li>}
          {store.heads?.length === 0 && <li className="sm-muted">아직 아이디어 노트가 없습니다.</li>}
          {xs.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => (p.onPick(h), p.onClose())}>
                <b>{h.title || '제목 없음'}</b>
                <span>{[p.refLabel(h.refs), h.tags.map((t) => `#${t}`).join(' '), h.updatedAt.slice(0, 10)].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Popover>
  );
}
