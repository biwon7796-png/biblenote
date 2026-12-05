import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  citation,
  formatRange,
  formatRanges,
  needsVerify,
  PUBLISHABLE,
  rangeVersesIn,
  RIGHTS_LABEL,
  typeOf,
  displayGroupOf,
  displayGroupLabel,
  displayTypeLabel,
  DISPLAY_GROUPS,
  PRO_TYPES,
  selectableTypes,
  type BookName,
  type Resource,
  type ResourceType,
  type Rights,
  type ScriptureRange,
  type TypeGroup,
} from './model';
import { judge, parseRefs, sha256, STATUS_LABEL, type ImportStatus } from './parse';
import { importFile, fromExcerpt, fromJson, fromMarkdown, fromUrl, type Candidate, type OcrPackage } from './importers';
import { findOriginal, getSections, putFile, searchSections, sessionFiles, storageEstimate, type Hit } from './store';
import { ResourceBadges, ResourceReader, type ExcerptCtx } from './LibraryParts';
import type { LibraryStore } from './useLibrary';
import { Popover } from '../components/Popover';
import { SelectBar, useSelection } from '../components/markdown/Select';

const PdfViewer = lazy(() => import('./PdfViewer').then((m) => ({ default: m.PdfViewer })));

const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1e3))}KB`);
/** 두 성경 범위가 겹치는가 (장 범위 → 그 안의 절 범위) */
function overlaps(a: ScriptureRange, b: ScriptureRange) {
  if (a.book !== b.book) return false;
  if (a.c1 == null || b.c1 == null) return true;
  const lo = Math.max(a.c1, b.c1);
  const hi = Math.min(a.c2 ?? a.c1, b.c2 ?? b.c1);
  for (let c = lo; c <= hi && c - lo < 200; c++) {
    const [a1, a2] = rangeVersesIn(a, c);
    const [b1, b2] = rangeVersesIn(b, c);
    if (a1 <= b2 && b1 <= a2) return true;
  }
  return false;
}

export function LibraryPanel(
  p: ExcerptCtx & {
    lib: LibraryStore;
    books: BookName[];
    selection: ScriptureRange[];
    focusId: string | null;
    /** 탐구 메뉴 ‘내 연구 자료 찾기’ 에서 넘긴 검색어 */
    initialQuery?: string;
    usage: (id: string) => { studies: number; sermons: number };
    onClose: () => void;
    toast: (m: string) => void;
    /** Markdown 내보내기 (개인용 · 이용 제한 자료 제외) · 가져오기 */
    onMdExport?: (rs: Resource[]) => void;
    onMdImport?: () => void;
  },
) {
  const L = p.lib;
  const pick = useSelection();
  const [q, setQ] = useState(p.initialQuery ?? '');
  const [type, setType] = useState('');
  const [book, setBook] = useState('');
  const [author, setAuthor] = useState('');
  const [tag, setTag] = useState('');
  const [sel, setSel] = useState<string | null>(p.focusId);
  const [importing, setImporting] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [hits, setHits] = useState<{ hits: Hit[]; scanned: number; truncated: boolean; ms: number } | null>(null);
  const [usageInfo, setUsageInfo] = useState<{ usage: number; quota: number } | null>(null);
  const [jump, setJump] = useState<{ id: string; index: number } | null>(null);
  useEffect(() => setSel(p.focusId), [p.focusId]);
  useEffect(() => void (p.initialQuery != null && setQ(p.initialQuery)), [p.initialQuery]);
  useEffect(() => void storageEstimate().then(setUsageInfo), [L.all]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.popover, .lib-import, .lib-types, .md-backdrop') && p.onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [p]);

  const all = useMemo(() => L.all ?? [], [L.all]);
  const authors = useMemo(() => [...new Set(all.map((r) => r.author).filter((a): a is string => !!a))].sort((a, b) => a.localeCompare(b, 'ko')), [all]);
  const tags = useMemo(() => [...new Set(all.flatMap((r) => [...r.tags, ...r.topics]))].sort((a, b) => a.localeCompare(b, 'ko')), [all]);
  const refQuery = useMemo(() => (/^\s*[가-힣A-Za-z]+\s?\d/.test(q) ? parseRefs(q, p.books) : []), [q, p.books]);
  const { list, mentionOnly } = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const base = all.filter((r) => (!type || displayGroupOf(L.types, r.type) === type) && (!author || r.author === author) && (!tag || r.tags.includes(tag) || r.topics.includes(tag)) && (!book || [...r.refs, ...r.mentions, ...r.crossRefs, ...r.sections.flatMap((s) => s.refs ?? [])].some((x) => x.book === book)));
    if (refQuery.length) {
      const hit = (rs: ScriptureRange[]) => rs.some((x) => refQuery.some((y) => overlaps(x, y)));
      const linked = base.filter((r) => hit(r.refs) || r.sections.some((s) => hit(s.refs ?? [])));
      return { list: linked, mentionOnly: base.filter((r) => !linked.includes(r) && (hit(r.mentions) || hit(r.crossRefs))) };
    }
    if (!needle) return { list: base, mentionOnly: [] };
    // 원래 유형 이름(WORBS 등)·전문 출처 시스템으로도 찾을 수 있게 둔다 (화면 분류만 보편화)
    const tl = (r: Resource) => typeOf(L.types, r.type).label;
    return { list: base.filter((r) => [r.title, r.author, tl(r), displayTypeLabel(L.types, r.type), displayGroupLabel(displayGroupOf(L.types, r.type)), r.source.name, r.source.external?.system, r.source.external?.id, ...r.tags, ...r.topics, ...r.lemmas, r.note].some((x) => x?.toLowerCase().includes(needle))), mentionOnly: [] };
  }, [all, q, type, author, tag, book, refQuery, L.types]);
  const cur = sel ? L.byId.get(sel) ?? null : null;
  const totalChars = all.reduce((n, r) => n + r.chars, 0);
  const stored = all.filter((r) => r.file?.stored).length;

  const runSearch = async () => {
    const t = performance.now();
    const r = await searchSections(q, { limit: 100, only: type || author || tag || book ? new Set(list.map((x) => x.id)) : undefined });
    setHits({ ...r, ms: Math.round(performance.now() - t) });
  };

  const exportPicked = (ids: string[]) => {
    const rs = ids.map((id) => L.byId.get(id)).filter((r): r is Resource => !!r);
    const ok = rs.filter((r) => r.rights !== 'restricted');
    if (ok.length < rs.length) p.toast(`이용 제한 자료 ${rs.length - ok.length}개는 빼고 내보냅니다`);
    if (ok.length) p.onMdExport?.(ok);
  };
  const row = (r: Resource, cand = false) => (
    <li key={r.id} className={`lib-row ${sel === r.id ? 'on' : ''} ${pick.on ? 'md-pick-row' : ''}`} data-resource={r.id}>
      {pick.on && <input type="checkbox" className="md-pick-check" checked={pick.ids.has(r.id)} aria-label={`${r.title} 고르기`} onChange={() => pick.toggle(r.id)} />}
      <button type="button" className="lib-row-main" onClick={() => (setSel(r.id), setJump(null))}>
        <span className="rx-item-title">{r.title}</span>
        <span className="rx-item-ref">
          <ResourceBadges r={r} types={L.types} /> {r.author ?? '저자 미확인'}
          {r.refs.length ? ` · ${formatRanges(r.refs.slice(0, 2), p.books)}${r.refs.length > 2 ? ' …' : ''}` : ''}
          {cand ? ' · 본문 언급만 (연결 아님)' : ''}
        </span>
      </button>
    </li>
  );

  return (
    <div className="lib" role="dialog" aria-modal="true" aria-label="연구 서재">
      <header className="lib-head">
        <h2>
          연구 서재 <span className="rx-count">({all.length})</span>
        </h2>
        <span className="lib-storage" title="이 브라우저 저장 공간">
          {usageInfo ? `저장 공간 ${mb(usageInfo.usage)} / ${mb(usageInfo.quota)}` : '저장 공간 확인 불가'} · 본문 {totalChars.toLocaleString()}자 · 원본 사본 {stored}개
        </span>
        <span className="rx-spacer" />
        <button type="button" className="sm-btn" onClick={() => setTypesOpen(true)}>
          유형 관리
        </button>
        {p.onMdImport && (
          <button type="button" className="sm-btn" onClick={p.onMdImport} title="Markdown 파일 · AI 답변 · Notion/Obsidian 글 가져오기">
            Markdown 가져오기
          </button>
        )}
        <button type="button" className="sm-btn primary" onClick={() => setImporting(true)}>
          + 자료 등록
        </button>
        <button type="button" className="icon-btn" aria-label="연구 서재 닫기" onClick={p.onClose}>
          ✕
        </button>
      </header>
      <div className={`lib-body ${cur ? 'has-detail' : ''}`}>
        <aside className="lib-side" aria-label="자료 목록">
          <div className="lib-filters">
            <div className="lib-search">
              <input className="rx-search" type="search" placeholder="제목·저자·태그·원어·성경(예: 창 22:3)" aria-label="연구 서재 검색" value={q} onChange={(e) => (setQ(e.target.value), setHits(null))} onKeyDown={(e) => e.key === 'Enter' && !refQuery.length && q.trim() && void runSearch()} />
              <button type="button" className="sm-btn" disabled={!q.trim() || !!refQuery.length} onClick={() => void runSearch()} title="자료 본문(쪽·단락)까지 찾기">
                본문 검색
              </button>
            </div>
            <div className="rx-selects">
              <select aria-label="자료 유형" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">모든 유형</option>
                {DISPLAY_GROUPS.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.label} ({all.filter((r) => displayGroupOf(L.types, r.type) === g.key).length})
                  </option>
                ))}
              </select>
              <select aria-label="성경책" value={book} onChange={(e) => setBook(e.target.value)}>
                <option value="">모든 성경책</option>
                {p.books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select aria-label="저자" value={author} onChange={(e) => setAuthor(e.target.value)}>
                <option value="">모든 저자</option>
                {authors.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </div>
            {(p.onMdExport || p.onMdImport) && !hits && (
              <div className="md-io-row">
                {p.onMdExport && all.length > 0 && (
                  <button type="button" className="md-io-btn" aria-pressed={pick.on} onClick={pick.on ? pick.stop : pick.start}>
                    여러 개 고르기
                  </button>
                )}
                {p.onMdImport && (
                  <button type="button" className="md-io-btn md-io-narrow" onClick={p.onMdImport}>
                    Markdown 가져오기
                  </button>
                )}
              </div>
            )}
            {pick.on && p.onMdExport && !hits && <SelectBar sel={pick} visible={list.slice(0, 500).map((r) => r.id)} noun="서재 자료" onExport={exportPicked} />}
            {tags.length > 0 && (
              <div className="rx-tags">
                {tags.slice(0, 40).map((t) => (
                  <button key={t} type="button" className={`rx-tag ${tag === t ? 'on' : ''}`} onClick={() => setTag(tag === t ? '' : t)}>
                    #{t}
                  </button>
                ))}
              </div>
            )}
          </div>
          {hits ? (
            <div className="lib-hits">
              <p className="sm-muted">
                본문 검색 ‘{q}’ — {hits.hits.length}건{hits.truncated ? ' (처음 100건)' : ''} · 단락 {hits.scanned.toLocaleString()}개 확인 · {hits.ms}ms{' '}
                <button type="button" className="link-btn" onClick={() => setHits(null)}>
                  목록으로
                </button>
              </p>
              <ul className="lib-rows">
                {hits.hits.map((h) => {
                  const r = L.byId.get(h.id);
                  if (!r) return null;
                  return (
                    <li key={`${h.id}:${h.index}`} className="lib-row" data-hit={`${h.id}:${h.index}`}>
                      <button type="button" className="lib-row-main" onClick={() => (setSel(h.id), setJump({ id: h.id, index: h.index }))}>
                        <span className="rx-item-title">{r.title}</span>
                        <span className="rx-item-ref">
                          <ResourceBadges r={r} types={L.types} /> {[h.page && `${h.page}쪽`, h.printed && `책 ${h.printed}쪽`, h.title].filter(Boolean).join(' · ')}
                          {r.refs.length ? ` · ${formatRanges(r.refs.slice(0, 1), p.books)}` : ''}
                        </span>
                        <span className="lib-snippet">{h.snippet}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <>
              {refQuery.length > 0 && <p className="sm-muted lib-refq">‘{formatRanges(refQuery, p.books)}’ 에 연결된 자료 {list.length}개</p>}
              <ul className="lib-rows">{list.slice(0, 500).map((r) => row(r))}</ul>
              {mentionOnly.length > 0 && (
                <>
                  <p className="sm-muted lib-refq">본문에서 이 구절을 언급만 한 자료 {mentionOnly.length}개 — 연결이 아닌 관련 후보</p>
                  <ul className="lib-rows cand">{mentionOnly.slice(0, 200).map((r) => row(r, true))}</ul>
                </>
              )}
              {!list.length && !mentionOnly.length && <p className="rx-empty">{all.length ? '찾는 자료가 없습니다.' : '‘+ 자료 등록’ 으로 연구 자료·서적·설교문을 서재에 꽂으세요. 원본은 원래 자리에 두고 색인·연결만 해도 됩니다.'}</p>}
            </>
          )}
        </aside>
        {cur && <ResourceDetail key={cur.id} {...p} r={cur} jump={jump?.id === cur.id ? jump.index : undefined} onBack={() => setSel(null)} />}
      </div>
      {importing && <ImportDialog {...p} onClose={() => setImporting(false)} onDone={(id) => (setImporting(false), id && setSel(id))} />}
      {typesOpen && <TypesDialog types={L.types} onSave={(t) => void L.setTypes(t)} onClose={() => setTypesOpen(false)} />}
    </div>
  );
}

// ── 자료 상세 ────────────────────────────────────────────────────
function ResourceDetail(p: ExcerptCtx & { lib: LibraryStore; books: BookName[]; selection: ScriptureRange[]; r: Resource; jump?: number; usage: (id: string) => { studies: number; sermons: number }; toast: (m: string) => void; onBack: () => void; onMdExport?: (rs: Resource[]) => void }) {
  const r = p.r;
  const L = p.lib;
  const t = typeOf(L.types, r.type);
  const [view, setView] = useState<'text' | 'original'>(r.ocr === 'needed' ? 'original' : 'text');
  const [orig, setOrig] = useState<{ blob: Blob; how: string } | null | undefined>(undefined);
  const [refDraft, setRefDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [confirmDel, setConfirmDel] = useState<HTMLElement | null>(null);
  const relink = useRef<HTMLInputElement>(null);
  const ocrIn = useRef<HTMLInputElement>(null);
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const use = p.usage(r.id);
  const set = (patch: Partial<Resource>) => void L.update(r.id, patch);
  const hasOriginal = r.source.kind === 'file' || r.source.kind === 'reference';
  useEffect(() => {
    if (!hasOriginal) return setOrig(null);
    void findOriginal(r.id).then((o) => setOrig(o));
  }, [r.id, r.file?.stored, hasOriginal]);
  useEffect(() => {
    if (r.type !== 'visual' || !orig) return setImgUrl(null);
    const u = URL.createObjectURL(orig.blob);
    setImgUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [orig, r.type]);
  useEffect(() => {
    if (p.jump != null) setView('text');
  }, [p.jump]);

  const reconnect = async (f: File) => {
    const h = await sha256(await f.arrayBuffer());
    if (r.file?.fileHash && h !== r.file.fileHash && !window.confirm(`선택한 파일(${f.name})이 등록할 때의 원본과 다릅니다 (해시 불일치). 그래도 이 파일로 연결할까요?`)) return;
    sessionFiles.set(r.id, f);
    setOrig({ blob: f, how: 'session' });
    p.toast(`원본을 다시 연결했습니다 — ${f.name}${h === r.file?.fileHash ? ' (해시 일치)' : ''}`);
  };
  const keepCopy = async () => {
    if (!orig) return;
    try {
      await putFile(r.id, { blob: orig.blob, name: r.source.name ?? 'original', type: orig.blob.type, size: orig.blob.size, hash: r.file?.fileHash ?? '' });
      set({ file: { ...(r.file ?? {}), stored: true } });
      p.toast('원본 사본을 이 기기에 저장했습니다 (오프라인 열람 가능)');
    } catch (e) {
      p.toast((e as Error).name === 'QuotaExceededError' ? '저장 공간이 부족해 원본 사본을 저장하지 못했습니다 — 참조로 유지합니다' : `저장 실패: ${(e as Error).message}`);
    }
  };
  const exportPublic = async () => {
    if (!PUBLISHABLE.includes(r.rights)) return p.toast(`공개 내보내기 차단 — 권리 상태: ${RIGHTS_LABEL[r.rights]}. 개인 백업은 설정의 백업을 쓰세요`);
    const secs = await getSections(r.id);
    const md = `---\ntitle: ${r.title}\nauthor: ${r.author ?? ''}\nsource: ${citation(r)}\nrights: ${RIGHTS_LABEL[r.rights]}\n---\n\n# ${r.title}\n\n${secs.map((s) => `${s.title ? `## ${s.title}\n\n` : ''}${s.text}`).join('\n\n')}\n`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    a.download = `library-${r.id.slice(0, 8)}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  };
  const addRefs = (rs: ScriptureRange[]) => {
    if (!rs.length) return p.toast('성경 범위를 읽지 못했습니다 (예: 창 22:1–19; 롬 4)');
    set({ refs: [...r.refs, ...rs.filter((x) => !r.refs.some((y) => JSON.stringify(y) === JSON.stringify(x)))] });
  };

  return (
    <section className="lib-detail" aria-label="자료 상세" data-detail={r.id}>
      <div className="lib-detail-head">
        <button type="button" className="link-btn lib-back" onClick={p.onBack}>
          ‹ 목록
        </button>
        <ResourceBadges r={r} types={L.types} />
        <span className="rx-spacer" />
        <button type="button" className="link-btn danger" onClick={(e) => setConfirmDel(e.currentTarget)}>
          자료 빼기
        </button>
      </div>
      <input className="lib-title" value={r.title} aria-label="자료 제목" onChange={(e) => set({ title: e.target.value })} />
      <div className="lib-scroll">
        <div className="lib-meta">
          <label className="sm-field">
            <span className="sm-label">유형</span>
            <select value={r.type} onChange={(e) => set({ type: e.target.value })} aria-label="자료 유형 바꾸기">
              <TypeOptions types={L.types} current={r.type} />
            </select>
          </label>
          <label className="sm-field">
            <span className="sm-label">저자</span>
            <input value={r.author ?? ''} placeholder="미확인" aria-label="저자" onChange={(e) => set({ author: e.target.value || undefined })} />
          </label>
          <label className="sm-field">
            <span className="sm-label">권리</span>
            <select value={r.rights} aria-label="이용 권리" onChange={(e) => set({ rights: e.target.value as Rights })} disabled={r.rights === 'restricted' && !!r.authority?.externalRelease}>
              {(Object.keys(RIGHTS_LABEL) as Rights[]).map((k) => (
                <option key={k} value={k}>
                  {RIGHTS_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <details className="lib-biblio" open={t.group === 'other' || !!r.biblio?.publisher}>
          <summary>서지 정보 {r.biblio?.pages ? `· ${r.biblio.pages}쪽` : ''}</summary>
          <div className="lib-meta">
            {(['publisher', 'year', 'edition', 'volume', 'isbn'] as const).map((k) => (
              <label key={k} className="sm-field">
                <span className="sm-label">{{ publisher: '출판사', year: '출판연도', edition: '판본', volume: '권', isbn: 'ISBN' }[k]}</span>
                <input value={r.biblio?.[k] ?? ''} placeholder="미확인" aria-label={k} onChange={(e) => set({ biblio: { ...(r.biblio ?? {}), [k]: e.target.value || undefined } })} />
              </label>
            ))}
          </div>
        </details>
        <div className="lib-block">
          <span className="sm-label">성경 연결 (명시)</span>
          <div className="lib-chips">
            {r.refs.map((x, i) => (
              <span key={i} className="rx-tag chip-on">
                {formatRange(x, p.books)}
                <button type="button" aria-label={`${formatRange(x, p.books)} 연결 빼기`} onClick={() => set({ refs: r.refs.filter((_, k) => k !== i) })}>
                  ×
                </button>
              </span>
            ))}
            {!r.refs.length && <span className="sm-muted">없음 — 출처에서 확인된 범위만 연결하세요</span>}
          </div>
          <div className="lib-addref">
            <input className="rx-search" value={refDraft} placeholder="예: 창 22:1–19; 롬 4; 창세기" aria-label="성경 범위 추가" onChange={(e) => setRefDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (addRefs(parseRefs(refDraft, p.books)), setRefDraft(''))} />
            <button type="button" className="sm-btn" onClick={() => (addRefs(parseRefs(refDraft, p.books)), setRefDraft(''))}>
              추가
            </button>
            <button type="button" className="sm-btn" disabled={!p.selection.length} onClick={() => addRefs(p.selection)} title="성경 본문에서 고른 절">
              선택한 절 {p.selection.length ? `(${formatRanges(p.selection, p.books)})` : ''}
            </button>
          </div>
          {r.crossRefs.length > 0 && <p className="sm-muted">자료가 제시한 관련 본문: {formatRanges(r.crossRefs, p.books)}</p>}
          {r.mentions.length > 0 && (
            <p className="sm-muted">
              본문 속 언급 {r.mentions.length}곳 (연결 아님 · 관련 후보): {formatRanges(r.mentions.slice(0, 12), p.books)}
              {r.mentions.length > 12 ? ' …' : ''}
            </p>
          )}
        </div>
        <div className="lib-block">
          <span className="sm-label">주제·태그</span>
          <div className="lib-chips">
            {r.tags.map((x) => (
              <span key={x} className="rx-tag chip-on">
                #{x}
                <button type="button" aria-label={`태그 ${x} 빼기`} onClick={() => set({ tags: r.tags.filter((y) => y !== x) })}>
                  ×
                </button>
              </span>
            ))}
            {r.topics.map((x) => (
              <span key={x} className="rx-tag">
                {x}
              </span>
            ))}
            <input className="rx-tag-input" value={tagDraft} placeholder="+ 태그" aria-label="자료 태그 추가" onChange={(e) => setTagDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && tagDraft.trim() && (set({ tags: [...new Set([...r.tags, tagDraft.trim()])] }), setTagDraft(''))} />
          </div>
          {r.lemmas.length > 0 && (
            <p className="sm-muted lib-lemmas" dir="auto">
              원어 {r.langs.filter((l) => l === 'he' || l === 'grc').map((l) => (l === 'he' ? '히브리어' : '헬라어')).join('·')}: {r.lemmas.slice(0, 16).join(' · ')}
              {r.lemmas.length > 16 ? ' …' : ''}
            </p>
          )}
        </div>
        <div className="lib-block lib-provenance">
          <span className="sm-label">출처·계보</span>
          <p>{citation(r) || '출처 정보 없음'}</p>
          <p className="sm-muted">
            {{ file: '파일 내용 가져오기', reference: '원본 파일 참조 등록', package: '색인 패키지 가져오기', excerpt: '발췌 붙여넣기', manual: '직접 입력', url: 'URL 참조' }[r.source.kind]}
            {r.source.name ? ` · ${r.source.name}` : ''}
            {r.source.size ? ` · ${mb(r.source.size)}` : ''} · 가져온 때 {r.importedAt.slice(0, 10)}
            {r.version ? ` · 버전 ${r.version}` : ''}
          </p>
          {PRO_TYPES.has(r.type) && (
            <p className="sm-muted" data-origtype={r.type}>
              원래 자료 유형: {t.label} (전문 연구 자료 — 화면에서는 ‘개인 연구’ 로 묶어 보입니다. 유형·출처·승인 정보는 그대로 보존)
            </p>
          )}
          {r.source.external && (
            <p className="sm-muted lib-mono">
              {r.source.external.system} ID {r.source.external.id}
              {r.source.external.part ? ` · ${r.source.external.part}` : ''}
              {r.source.external.sourceSha256 ? ` · 원본 SHA-256 ${r.source.external.sourceSha256.slice(0, 12)}…` : ''}
              {r.source.external.sourcePath ? ` · 원본 위치 ${r.source.external.sourcePath}` : ''}
            </p>
          )}
          {r.authority && (r.authority.professionalStatus || r.authority.externalRelease) && (
            <p className="lib-authority">
              원 프로젝트 지정 상태 (그대로 보존 · 여기서 판정하지 않음): {[r.authority.professionalStatus, r.authority.qualityStatus, r.authority.projectionStatus, r.authority.externalRelease && `공개 ${r.authority.externalRelease}`].filter(Boolean).join(' · ')}
            </p>
          )}
          {needsVerify(r) && <p className="lib-status">검증 필요 — 승인된 대표 연구로 쓰지 마세요</p>}
          {r.note && <p className="sm-muted" style={{ whiteSpace: 'pre-wrap' }}>{r.note}</p>}
          <p className="sm-muted">
            활용: 연구 노트 {use.studies}개 · 설교 {use.sermons}개 (발췌는 복사본이라 이 자료를 고치거나 지워도 그대로)
          </p>
        </div>
        {hasOriginal && (
          <div className="lib-block lib-file">
            <span className="sm-label">원본 파일</span>
            {orig === undefined ? (
              <span className="sm-muted">확인 중…</span>
            ) : orig ? (
              <span className="lib-ok">✓ 열람 가능 — {orig.how === 'stored' ? '이 기기에 사본 보관 (오프라인 가능)' : orig.how === 'session' ? '이번 세션에 연결됨 (창을 닫으면 다시 연결)' : '파일 권한 유지'}</span>
            ) : r.sections.length && r.source.mime !== 'application/pdf' && r.type !== 'visual' ? (
              <span className="sm-muted">본문을 가져와 보관 중 — 원본 파일은 연결하지 않았습니다 (원본 대조가 필요할 때 다시 연결)</span>
            ) : (
              <span className="lib-status">원본이 연결되지 않았습니다 — 서지·쪽 정보·발췌·연결은 그대로입니다. 열람하려면 다시 연결하세요</span>
            )}
            <div className="btn-row">
              <button type="button" className="sm-btn" onClick={() => relink.current?.click()}>
                원본 다시 연결
              </button>
              {orig && !r.file?.stored && (
                <button type="button" className="sm-btn" onClick={() => void keepCopy()}>
                  이 기기에 사본 저장
                </button>
              )}
              {r.file?.stored && (
                <button type="button" className="sm-btn" onClick={() => void L.dropFile(r.id).then(() => (setOrig(undefined), p.toast('사본을 지웠습니다 — 색인·발췌는 그대로')))}>
                  사본 지우기
                </button>
              )}
              {r.source.mime === 'application/pdf' && (
                <button type="button" className="sm-btn" onClick={() => ocrIn.current?.click()}>
                  OCR·쪽 색인 붙이기
                </button>
              )}
            </div>
            <input ref={relink} type="file" hidden data-testid="relink-input" onChange={(e) => (e.target.files?.[0] && void reconnect(e.target.files[0]), (e.target.value = ''))} />
            <input
              ref={ocrIn}
              type="file"
              accept=".json,application/json"
              hidden
              data-testid="ocr-input"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const res = await fromJson(f.name, await f.text(), p.books);
                  if (res.kind !== 'ocr') return p.toast('OCR·쪽 색인 패키지가 아닙니다');
                  if (res.fileSha256 && r.file?.fileHash && res.fileSha256 !== r.file.fileHash && !window.confirm('색인 패키지가 가리키는 파일과 이 자료의 원본 해시가 다릅니다. 그래도 붙일까요?')) return;
                  await L.attachOcr(r.id, res);
                  p.toast(`OCR 색인 ${res.pages.length}쪽을 붙였습니다 — 원본과 대조가 필요한 텍스트로 표시됩니다`);
                } catch (err) {
                  p.toast((err as Error).message);
                }
              }}
            />
          </div>
        )}
        {r.source.kind === 'url' && r.source.url && (
          <p className="lib-block">
            <a href={r.source.url} target="_blank" rel="noopener noreferrer">
              원본 주소 열기 ↗
            </a>{' '}
            <span className="sm-muted">(주소만 기록 — 내용을 가져오지 않음)</span>
          </p>
        )}
        {r.type === 'visual' && imgUrl && <img className="lib-img" src={imgUrl} alt={r.title} />}
        {r.source.mime === 'application/pdf' && (
          <div className="sm-views lib-views" role="group" aria-label="보기">
            <button type="button" className={`sm-view ${view === 'text' ? 'on' : ''}`} aria-pressed={view === 'text'} onClick={() => setView('text')}>
              본문 텍스트
            </button>
            <button type="button" className={`sm-view ${view === 'original' ? 'on' : ''}`} aria-pressed={view === 'original'} onClick={() => setView('original')}>
              원본 PDF
            </button>
          </div>
        )}
        {view === 'original' && r.source.mime === 'application/pdf' ? (
          orig ? (
            <Suspense fallback={<p className="sm-muted">PDF 열람기를 불러오는 중…</p>}>
              <PdfViewer
                resource={r}
                blob={orig.blob}
                onBookmark={(bookmarks) => set({ pdf: { ...(r.pdf ?? { pages: 0, textPages: 0 }), bookmarks } })}
                onOffset={(k) => set({ pdf: { ...(r.pdf ?? { pages: 0, textPages: 0 }), printedOffset: k } })}
                onExcerpt={(text, page, printed) => p.onExcerpt('study-new', { resource: r, text, page, printed, refs: r.refs })}
              />
            </Suspense>
          ) : (
            <p className="sm-muted">원본 PDF 를 열려면 위에서 ‘원본 다시 연결’ 을 누르세요.</p>
          )
        ) : (
          <ResourceReader {...p} resource={r} types={L.types} initial={p.jump} />
        )}
        <div className="btn-row lib-actions">
          <button type="button" className="sm-btn" onClick={() => void exportPublic()} title="저작권 만료·이용 허락 자료만">
            공개용 내보내기 (.md)
          </button>
          {p.onMdExport && (
            <button type="button" className="sm-btn" disabled={r.rights === 'restricted'} onClick={() => p.onMdExport!([r])} title={r.rights === 'restricted' ? '이용 제한 자료는 내보내지 않습니다' : '개인 연구용 Markdown — 다른 도구 · AI 에서 다시 쓰기 (공유 · 공개 전에는 저작권 확인)'}>
              Markdown (개인용)
            </button>
          )}
        </div>
      </div>
      {confirmDel && (
        <Popover anchor={confirmDel} onClose={() => setConfirmDel(null)} align="end" className="rx-menu lib-pop">
          <p className="plus-pop-q">이 자료를 서재에서 뺄까요? 연구 노트·설교에 옮긴 발췌와 출처 기록은 그대로 남고 ‘원본 연결 끊김’ 으로 표시됩니다.</p>
          <button type="button" className="danger" onClick={() => void L.remove(r.id).then(() => (setConfirmDel(null), p.onBack(), p.toast('서재에서 뺐습니다 — 발췌는 그대로')))}>
            서재에서 빼기
          </button>
        </Popover>
      )}
    </section>
  );
}

/** 유형 고르기 — 보편 분류로 묶어 보이고, 전문 프로젝트 유형은 새로 고를 수 없다 (이미 그 유형인 자료는 그대로 표시) */
function TypeOptions({ types, current }: { types: ResourceType[]; current?: string }) {
  const sel = selectableTypes(types);
  return (
    <>
      {current && PRO_TYPES.has(current) && <option value={current}>개인 연구 (원래 분류: {typeOf(types, current).label})</option>}
      {current && !types.some((t) => t.key === current) && <option value={current}>{current} (모름)</option>}
      {DISPLAY_GROUPS.map((g) => {
        const xs = sel.filter((t) => displayGroupOf(types, t.key) === g.key);
        return xs.length ? (
          <optgroup key={g.key} label={g.label}>
            {xs.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </optgroup>
        ) : null;
      })}
    </>
  );
}

// ── 가져오기 ─────────────────────────────────────────────────────
/** 등록 방식은 사용자의 행동 기준: 직접 작성 · 파일 가져오기(내용 / 원본 참조만) · 텍스트 붙여넣기 · 웹사이트 등록 · 이미지 등록.
 *  형식 인식(WORBS Reader·서재 JSON·OCR 패키지 등)은 파일 가져오기 안에서 그대로 자동으로 한다 */
type Mode = 'write' | 'content' | 'reference' | 'excerpt' | 'url' | 'image';
interface Row {
  c: Candidate;
  status: ImportStatus;
  match?: Resource;
  action: 'import' | 'skip' | 'replace' | 'copy';
  refsText: string;
}
function ImportDialog(p: { lib: LibraryStore; books: BookName[]; toast: (m: string) => void; onClose: () => void; onDone: (id?: string) => void }) {
  const L = p.lib;
  const [mode, setMode] = useState<Mode>('content');
  const [typeHint, setTypeHint] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [ocr, setOcr] = useState<(OcrPackage & { target: string })[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [storeFile, setStoreFile] = useState(false);
  const [rightsOk, setRightsOk] = useState(false);
  const [ex, setEx] = useState({ title: '', author: '', page: '', refs: '', text: '' });
  const [wr, setWr] = useState({ title: '', author: '', refs: '', text: '' });
  const [url, setUrl] = useState({ url: '', title: '' });
  const input = useRef<HTMLInputElement>(null);
  const handles = useRef(new Map<File, unknown>());
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), p.onClose());
    document.addEventListener('keydown', k, true);
    return () => document.removeEventListener('keydown', k, true);
  }, [p]);

  const addCandidates = (cs: Candidate[]) => {
    const existing = [...(L.all ?? []), ...rows.map((r) => r.c.resource)];
    setRows((cur) => [
      ...cur,
      ...cs.map((c) => {
        const j = judge(c.resource, existing);
        existing.push(c.resource);
        return { c, status: j.status, match: j.match, action: j.status === 'same' || j.status === 'conflict' ? ('skip' as const) : j.status === 'update' ? ('replace' as const) : ('import' as const), refsText: formatRanges(c.resource.refs, p.books) };
      }),
    ]);
  };
  const readFiles = async (files: File[]) => {
    for (const f of files) {
      setBusy(`${f.name} 읽는 중…`);
      try {
        const res = await importFile(f, p.books, { type: typeHint || undefined, mode: mode === 'reference' || mode === 'image' ? 'reference' : 'content' });
        if (res.kind === 'ocr') {
          const target = (L.all ?? []).find((r) => (res.fileSha256 && r.file?.fileHash === res.fileSha256) || (res.fileName && r.source.name === res.fileName));
          setOcr((x) => [...x, { ...res, target: target?.id ?? '' }]);
        } else addCandidates(res.items);
      } catch (e) {
        setErrors((x) => [...x, (e as Error).message]);
      }
    }
    setBusy('');
  };
  // 지원 브라우저: 파일 핸들로 원본 참조 (다음에도 권한을 물어 열 수 있음)
  const pickWithHandle = async () => {
    const w = window as Window & { showOpenFilePicker?: (o: unknown) => Promise<{ getFile(): Promise<File> }[]> };
    if (!w.showOpenFilePicker) return input.current?.click();
    try {
      const hs = await w.showOpenFilePicker({ multiple: true });
      const files = await Promise.all(hs.map(async (h) => {
        const f = await h.getFile();
        handles.current.set(f, h);
        return f;
      }));
      await readFiles(files);
    } catch {
      /* 취소 */
    }
  };
  const setRow = (i: number, patch: Partial<Row> | ((r: Row) => Partial<Row>)) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...(typeof patch === 'function' ? patch(r) : patch) } : r)));
  const setRes = (i: number, patch: Partial<Resource>) => setRow(i, (r) => ({ c: { ...r.c, resource: { ...r.c.resource, ...patch } } }));

  const commit = async () => {
    let last: string | undefined;
    let n = 0;
    const msgs: string[] = [];
    for (const r of rows) {
      if (r.action === 'skip') continue;
      const refs = parseRefs(r.refsText, p.books);
      const c = { ...r.c, resource: { ...r.c.resource, refs: r.refsText.trim() ? refs : [] } };
      const res = await L.save(c, { storeFile: storeFile && !!c.file, replaceId: r.action === 'replace' ? r.match?.id : undefined, handle: c.file ? handles.current.get(c.file) : undefined });
      if (res.fileError) msgs.push(res.fileError);
      last = res.resource.id;
      n++;
    }
    for (const o of ocr) {
      if (!o.target) continue;
      await L.attachOcr(o.target, o);
      last = o.target;
      n++;
    }
    p.toast(`${n}건을 서재에 반영했습니다${msgs.length ? ` · ${msgs[0]}` : ''}`);
    p.onDone(last);
  };
  const addExcerpt = async () => {
    if (!ex.text.trim()) return;
    addCandidates([await fromExcerpt({ ...ex, type: typeHint || undefined }, p.books)]);
    setEx({ title: '', author: '', page: '', refs: '', text: '' });
  };
  const addWritten = async () => {
    if (!wr.title.trim() && !wr.text.trim()) return;
    // AI 답변처럼 Markdown 으로 쓴(붙여넣은) 글은 기존 Markdown 가져오기로 읽는다 — 제목(#)은 단락 제목, 기호(** · | · -)는 걷는다
    const { looksMarkdown } = await import('../editor/paste');
    const c = looksMarkdown(wr.text)
      ? await fromMarkdown(wr.title.trim() || '나의 연구', wr.text, p.books, typeHint || 'personal', undefined, { ...(wr.title.trim() ? { title: wr.title.trim() } : {}), ...(wr.refs.trim() ? { refs: parseRefs(wr.refs, p.books) } : {}), source: { kind: 'manual' } })
      : await fromExcerpt({ title: wr.title.trim() || '나의 연구', author: wr.author, text: wr.text, refs: wr.refs, type: typeHint || 'personal' }, p.books);
    c.resource.source = { kind: 'manual' };
    if (wr.author.trim()) c.resource.author = wr.author.trim();
    if (!wr.author.trim()) c.resource.author = undefined;
    c.resource.rights = 'private';
    addCandidates([c]);
    setWr({ title: '', author: '', refs: '', text: '' });
  };
  const addUrl = async () => {
    try {
      addCandidates([await fromUrl(url.url.trim(), url.title, p.books, typeHint || undefined)]);
      setUrl({ url: '', title: '' });
    } catch (e) {
      setErrors((x) => [...x, (e as Error).message]);
    }
  };
  const chosen = rows.filter((r) => r.action !== 'skip').length + ocr.filter((o) => o.target).length;

  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="lib-import" role="dialog" aria-modal="true" aria-label="자료 등록">
        <div className="pdlg-title">
          <h2>자료 등록</h2>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={p.onClose}>
            ✕
          </button>
        </div>
        <div className="sm-tabs" role="tablist">
          {(
            [
              ['write', '직접 작성'],
              ['content', '파일 가져오기'],
              ['excerpt', '텍스트 붙여넣기'],
              ['url', '웹사이트 등록'],
              ['image', '이미지 등록'],
            ] as const
          ).map(([k, l]) => {
            const on = mode === k || (k === 'content' && mode === 'reference');
            return (
              <button key={k} type="button" role="tab" aria-selected={on} className={`sm-tab ${on ? 'on' : ''}`} data-mode={k === 'content' ? 'file' : k} onClick={() => setMode(k)}>
                {l}
              </button>
            );
          })}
        </div>
        {(mode === 'content' || mode === 'reference') && (
          <div className="sm-tabs lib-submodes" role="group" aria-label="파일 가져오기 방식">
            <button type="button" className={`sm-tab ${mode === 'content' ? 'on' : ''}`} aria-pressed={mode === 'content'} data-mode="content" onClick={() => setMode('content')}>
              내용 가져오기
            </button>
            <button type="button" className={`sm-tab ${mode === 'reference' ? 'on' : ''}`} aria-pressed={mode === 'reference'} data-mode="reference" onClick={() => setMode('reference')}>
              원본 참조만 등록
            </button>
          </div>
        )}
        <div className="lib-import-body">
          <p className="sheet-note">
            {mode === 'write' && '나의 연구·묵상·정리 글을 서재 자료로 직접 씁니다. 이 기기에 저장되고 JSON 백업에 들어갑니다 (연구 서재는 클라우드 동기화 대상이 아닙니다).'}
            {mode === 'content' && 'PDF(글자 있는 PDF) · DOCX · Markdown · TXT · HTML · JSON · 이미지. 형식은 자동으로 알아봅니다 — 연구 프로젝트에서 내보낸 JSON(Reader 등)은 연구 ID·버전·승인·공개 정보를 그대로 보존합니다. 모든 처리는 이 기기 안에서만 하며 외부로 보내지 않습니다.'}
            {mode === 'reference' && '내용을 가져오지 않고 원본 파일의 이름·크기·해시만 등록합니다. 원본은 원래 자리에 두고, 열람할 때 다시 연결합니다 (지원 브라우저는 파일 권한을 기억).'}
            {mode === 'excerpt' && '책·자료·AI 답변 등의 글을 출처(저자·쪽)와 함께 붙여넣어 등록합니다.'}
            {mode === 'url' && '웹사이트 주소만 기록합니다 — 내용을 내려받지 않습니다.'}
            {mode === 'image' && '지도·도표·사진을 등록합니다 (PNG · JPEG · WebP · GIF 등). 아래 ‘원본 파일 사본’ 을 켜면 이 기기에 보관해 오프라인에서도 볼 수 있습니다.'}
          </p>
          <div className="lib-import-ctl">
            <label className="sm-field">
              <span className="sm-label">자료 유형</span>
              <select value={typeHint} aria-label="가져올 자료 유형" onChange={(e) => setTypeHint(e.target.value)}>
                <option value="">{mode === 'write' ? '개인 연구 (기본)' : '자동 (파일 정보·형식에 따라)'}</option>
                <TypeOptions types={L.types} />
              </select>
            </label>
            {(mode === 'content' || mode === 'reference' || mode === 'image') && (
              <>
                <button type="button" className="sm-btn primary" onClick={() => (mode === 'reference' ? void pickWithHandle() : input.current?.click())}>
                  {mode === 'image' ? '이미지 고르기' : '파일 고르기'}
                </button>
                <input ref={input} type="file" multiple hidden data-testid="import-input" accept={mode === 'content' ? '.md,.markdown,.txt,.html,.htm,.json,.js,.pdf,.docx,image/*' : mode === 'image' ? 'image/*' : undefined} onChange={(e) => (void readFiles([...(e.target.files ?? [])]), (e.target.value = ''))} />
              </>
            )}
          </div>
          {mode === 'write' && (
            <div className="lib-form">
              <input className="rx-search" placeholder="제목" aria-label="작성 제목" value={wr.title} onChange={(e) => setWr({ ...wr, title: e.target.value })} />
              <input className="rx-search" placeholder="저자 (선택)" aria-label="작성 저자" value={wr.author} onChange={(e) => setWr({ ...wr, author: e.target.value })} />
              <input className="rx-search" placeholder="성경 범위 (선택 · 예: 창 22:1–19)" aria-label="작성 성경 범위" value={wr.refs} onChange={(e) => setWr({ ...wr, refs: e.target.value })} />
              <textarea className="sm-textarea" rows={6} placeholder="내용" aria-label="작성 내용" value={wr.text} onChange={(e) => setWr({ ...wr, text: e.target.value })} />
              <button type="button" className="sm-btn" onClick={() => void addWritten()}>
                목록에 추가
              </button>
            </div>
          )}
          {mode === 'excerpt' && (
            <div className="lib-form">
              <input className="rx-search" placeholder="서명 (책 제목)" aria-label="발췌 서명" value={ex.title} onChange={(e) => setEx({ ...ex, title: e.target.value })} />
              <input className="rx-search" placeholder="저자 (모르면 비워 두기)" aria-label="발췌 저자" value={ex.author} onChange={(e) => setEx({ ...ex, author: e.target.value })} />
              <input className="rx-search" placeholder="쪽 (예: 132)" aria-label="발췌 쪽" value={ex.page} onChange={(e) => setEx({ ...ex, page: e.target.value })} />
              <input className="rx-search" placeholder="성경 범위 (예: 창 22:1–19)" aria-label="발췌 성경 범위" value={ex.refs} onChange={(e) => setEx({ ...ex, refs: e.target.value })} />
              <textarea className="sm-textarea" rows={5} placeholder="발췌할 글" aria-label="발췌 글" value={ex.text} onChange={(e) => setEx({ ...ex, text: e.target.value })} />
              <button type="button" className="sm-btn" onClick={() => void addExcerpt()}>
                목록에 추가
              </button>
            </div>
          )}
          {mode === 'url' && (
            <div className="lib-form">
              <input className="rx-search" placeholder="https://…" aria-label="원본 주소" value={url.url} onChange={(e) => setUrl({ ...url, url: e.target.value })} />
              <input className="rx-search" placeholder="제목" aria-label="URL 자료 제목" value={url.title} onChange={(e) => setUrl({ ...url, title: e.target.value })} />
              <button type="button" className="sm-btn" onClick={() => void addUrl()}>
                목록에 추가
              </button>
            </div>
          )}
          {busy && <p className="sm-muted">{busy}</p>}
          {errors.map((e, i) => (
            <p key={i} className="sm-source broken">
              {e}
            </p>
          ))}
          {rows.length > 0 && (
            <div className="lib-preview-wrap">
              <table className="lib-preview" aria-label="가져오기 미리보기">
                <thead>
                  <tr>
                    <th>제목</th>
                    <th>저자</th>
                    <th>유형</th>
                    <th>연결 성구</th>
                    <th>출처</th>
                    <th>크기</th>
                    <th>승인·권리</th>
                    <th>판정</th>
                    <th>처리</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const x = r.c.resource;
                    return (
                      <tr key={i} className={`st-${r.status}`} data-row={i}>
                        <td>
                          <input value={x.title} aria-label="제목" onChange={(e) => setRes(i, { title: e.target.value })} />
                          {r.c.warnings.map((w, k) => (
                            <span key={k} className="lib-warn">
                              ⚠ {w}
                            </span>
                          ))}
                        </td>
                        <td>
                          <input value={x.author ?? ''} placeholder="미확인" aria-label="저자" onChange={(e) => setRes(i, { author: e.target.value || undefined })} />
                        </td>
                        <td>
                          <select value={x.type} aria-label="유형" onChange={(e) => setRes(i, { type: e.target.value })}>
                            <TypeOptions types={L.types} current={x.type} />
                          </select>
                        </td>
                        <td>
                          <input value={r.refsText} placeholder="없음" aria-label="연결 성구" onChange={(e) => setRow(i, { refsText: e.target.value })} />
                          {x.mentions.length > 0 && <span className="sm-muted">본문 언급 {x.mentions.length}곳 (연결 아님)</span>}
                        </td>
                        <td className="lib-mono">{x.source.external ? `${x.source.external.system} ${x.source.external.id}${x.source.external.part ? ` · ${x.source.external.part}` : ''}` : x.source.name ?? x.source.url ?? x.source.kind}</td>
                        <td>{x.source.size ? mb(x.source.size) : `${x.chars.toLocaleString()}자`}</td>
                        <td>
                          {x.authority?.professionalStatus ?? '—'}
                          <br />
                          <select value={x.rights} aria-label="권리" onChange={(e) => setRes(i, { rights: e.target.value as Rights })} disabled={x.rights === 'restricted' && !!x.authority?.externalRelease}>
                            {(Object.keys(RIGHTS_LABEL) as Rights[]).map((k) => (
                              <option key={k} value={k}>
                                {RIGHTS_LABEL[k]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <span className={`lib-judge j-${r.status}`}>{STATUS_LABEL[r.status]}</span>
                          {r.match && <span className="sm-muted"> ↔ {r.match.title}{r.match.version ? ` (${r.match.version})` : ''}</span>}
                        </td>
                        <td>
                          <select value={r.action} aria-label="처리" onChange={(e) => setRow(i, { action: e.target.value as Row['action'] })}>
                            {r.status !== 'same' && r.status !== 'update' && r.status !== 'conflict' && <option value="import">가져오기</option>}
                            {(r.status === 'update' || r.status === 'conflict') && <option value="replace">기존 자료 갱신 (발췌는 보존)</option>}
                            {(r.status === 'update' || r.status === 'conflict' || r.status === 'same') && <option value="copy">별도 자료로 추가</option>}
                            <option value="skip">건너뛰기</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {ocr.map((o, i) => (
            <div key={i} className="lib-ocr" data-ocr={i}>
              <b>OCR·쪽 색인 패키지</b> {o.name} — {o.pages.length}쪽{o.engine ? ` · ${o.engine}` : ''}
              <select value={o.target} aria-label="붙일 PDF 자료" onChange={(e) => setOcr((x) => x.map((y, k) => (k === i ? { ...y, target: e.target.value } : y)))}>
                <option value="">붙일 자료 고르기…</option>
                {(L.all ?? [])
                  .filter((r) => r.source.mime === 'application/pdf')
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title} {r.file?.fileHash && r.file.fileHash === o.fileSha256 ? '(해시 일치)' : ''}
                    </option>
                  ))}
              </select>
              <span className="sm-muted">OCR 결과는 검증된 원문으로 취급하지 않고 ‘원본 대조 필요’ 로 표시합니다.</span>
            </div>
          ))}
        </div>
        <div className="lib-import-foot">
          <label className="check">
            <input type="checkbox" checked={storeFile} onChange={(e) => setStoreFile(e.target.checked)} /> 원본 파일 사본을 이 기기에 저장 (오프라인 열람용 · 큰 파일은 저장 공간 확인)
          </label>
          <label className="check">
            <input type="checkbox" checked={rightsOk} onChange={(e) => setRightsOk(e.target.checked)} data-testid="rights-ok" /> 이 자료들을 개인 연구에 이용할 권리가 있음을 확인합니다 (공유·공개·출판은 별도 저작권 검토)
          </label>
          <span className="rx-spacer" />
          <button type="button" className="btn primary" disabled={!chosen || !rightsOk} onClick={() => void commit()}>
            서재에 꽂기 ({chosen})
          </button>
        </div>
      </div>
    </div>
  );
}

// ── 유형 관리 ────────────────────────────────────────────────────
function TypesDialog(p: { types: ResourceType[]; onSave: (t: ResourceType[]) => void; onClose: () => void }) {
  const [t, setT] = useState(p.types);
  const [draft, setDraft] = useState('');
  // 사용자 유형은 보편 분류 중 하나에 묶는다. 기본 유형의 분류는 정해져 있고, 전문 프로젝트 유형은 목록에 내놓지 않는다 (지우지 않음)
  const groups: { key: TypeGroup; label: string }[] = DISPLAY_GROUPS.map((g) => ({ key: g.key as TypeGroup, label: g.label }));
  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="lib-types" role="dialog" aria-modal="true" aria-label="자료 유형 관리">
        <div className="pdlg-title">
          <h2>자료 유형</h2>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={p.onClose}>
            ✕
          </button>
        </div>
        <p className="sheet-note">유형은 분류 이름입니다. 유형을 더하거나 이름을 바꿔도 새 저장소·연구 엔진·Registry 가 생기지 않습니다.</p>
        <ul className="lib-type-list">
          {t.map((x, i) =>
            PRO_TYPES.has(x.key) ? null : (
              <li key={x.key}>
                <input value={x.label} aria-label={`${x.key} 이름`} onChange={(e) => setT(t.map((y, k) => (k === i ? { ...y, label: e.target.value } : y)))} />
                {x.custom ? (
                  <select value={displayGroupOf(t, x.key)} aria-label="묶음" onChange={(e) => setT(t.map((y, k) => (k === i ? { ...y, group: e.target.value as TypeGroup } : y)))}>
                    {groups.map((g) => (
                      <option key={g.key} value={g.key}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="sm-muted">{displayGroupLabel(displayGroupOf(t, x.key))}</span>
                )}
              </li>
            ),
          )}
        </ul>
        <div className="lib-addref">
          <input className="rx-search" value={draft} placeholder="새 유형 이름" aria-label="새 유형 이름" onChange={(e) => setDraft(e.target.value)} />
          <button type="button" className="sm-btn" disabled={!draft.trim()} onClick={() => (setT([...t, { key: `custom-${Date.now().toString(36)}`, label: draft.trim(), group: 'other', custom: true }]), setDraft(''))}>
            유형 추가
          </button>
        </div>
        <div className="btn-row">
          <button type="button" className="btn primary" onClick={() => (p.onSave(t.map((x) => ({ ...x, label: x.label.trim() || x.key }))), p.onClose())}>
            저장
          </button>
        </div>
      </div>
    </div>
  );
}
