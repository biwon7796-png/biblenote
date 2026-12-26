import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sanitizeRich } from '../editor/format';
import '../editor/rich.css';
import type { TranslationIndex, VerseRef } from '../types';
import { formatRefs, verseRuns } from '../lib/refs';
import { applyRange, rangeOpFor, toggleOne } from '../lib/verseSelect';
import { parseRefs, bookId } from '../library/parse';
import { rangeHitsVerse, type Resource, type ScriptureRange } from '../library/model';
import { searchText, versesForRange, type Scope, type VerseHit } from './search';
import { hubOf, osisOf } from './refs';
import type { RichEditorHandle } from '../editor/RichEditor';
import { rawMarkdownLine } from '../editor/paste';
import type { Prepared } from '../research-methods/ResearchPicker';
import links from './links.json';
import { baseRefsOf, loadXrefBook, mergeXrefs, type XrefItem } from '../lib/crossRefs';
import { getAllLinks } from '../lib/passageLinks';
import { formatRange } from '../library/model';
import '../sermon/sermon.css';
import './explore.css';

// AI 답변 칸 = 연구 노트와 같은 편집기 (붙여넣기 서식 · 그림 · Mermaid · 붙여넣기 방식 단추를 그대로 쓴다) — 칸을 열 때 불러온다
const RichEditor = lazy(() => import('../editor/RichEditor').then((m) => ({ default: m.RichEditor })));
// 원어 본문 · 낱말 풀이 — ‘원어 탐구’ 를 펼칠 때 불러온다
const OriginalView = lazy(() => import('./OriginalView').then((m) => ({ default: m.OriginalView })));
// 전문 연구 — ‘전문 연구’ 를 고를 때 불러온다
const ResearchPicker = lazy(() => import('../research-methods/ResearchPicker').then((m) => ({ default: m.ResearchPicker })));
const noop = () => {};
/** 아직 노트로 저장하지 않은 AI 답변 — 창을 닫았다 열어도 그 구절에 남는다 (메모리에만, 화면을 새로 열면 사라짐) */
interface Answer { rich: string; body: string; raw: string }
const NO_ANSWER: Answer = { rich: '', body: '', raw: '' };
const drafts = new Map<string, Answer>();
/** 클립보드 읽기 (누른 자리에서 바로 불러야 한다 — iPhone). 서식(HTML) · 글자 · 그림을 편집기의 붙여넣기 처리기가 쓰는 모양으로 */
async function readClipboard(): Promise<DataTransfer> {
  const dt = new DataTransfer();
  const c = navigator.clipboard;
  if (typeof c?.read !== 'function') {
    const t = await c.readText();
    if (t) dt.setData('text/plain', t);
    return dt;
  }
  for (const it of await c.read())
    for (const type of it.types) {
      const blob = await it.getType(type);
      if (/^image\//.test(type)) dt.items.add(new File([blob], 'clipboard', { type }));
      else if (/^text\/(html|plain)$/.test(type)) dt.setData(type, await blob.text());
    }
  return dt;
}

const SITE = 'https://www.malsumforest.com';
const open = (url: string) => window.open(url, '_blank', 'noopener,noreferrer');
const key = (h: { book: string; chapter: number; verse: number }) => `${h.book}:${h.chapter}:${h.verse}`;

/** 성구 주소 표기 (책 약칭 + 장:절, 장이 바뀌면 장 표기) */
export function refsLabel(refs: VerseRef[], index: TranslationIndex | null) {
  return formatRefs(refs, index);
}
function highlight(text: string, marks: [number, number][]) {
  if (!marks.length) return text;
  const out: (string | JSX.Element)[] = [];
  let at = 0;
  marks.forEach(([a, b], i) => {
    if (a > at) out.push(text.slice(at, a));
    out.push(<mark key={i}>{text.slice(a, b)}</mark>);
    at = b;
  });
  if (at < text.length) out.push(text.slice(at));
  return out;
}

// ════════════════════════════════════════════════════════════════
// 성구 검색
// ════════════════════════════════════════════════════════════════
export function SearchPanel(p: {
  index: TranslationIndex;
  translationId: string;
  initial: string;
  hasSermon: boolean;
  onClose: () => void;
  onGo: (r: VerseRef) => void;
  onToStudy: (refs: VerseRef[]) => void;
  onToSermon: (hits: VerseHit[]) => void;
  toast: (m: string) => void;
}) {
  const [q, setQ] = useState(p.initial);
  const [scope, setScope] = useState('all');
  const [strict, setStrict] = useState(false);
  const [res, setRes] = useState<{ hits: VerseHit[]; total: number; ms: number; kind: 'text' | 'ref' | 'book'; book?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(100);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [range, setRange] = useState(false);
  const anchor = useRef<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const books = p.index.books;
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [p]);

  const run = async (text = q) => {
    const t = text.trim();
    if (!t) return setRes(null);
    setBusy(true);
    setSel(new Set());
    anchor.current = null;
    setShown(100);
    try {
      // 책 이름만: 그 책으로
      const only = bookId(t, books);
      if (only && !/\d/.test(t)) {
        setRes({ hits: [], total: 0, ms: 0, kind: 'book', book: only });
        return;
      }
      // 성구 주소: 창 22:1–5 · 요한복음 3장 · 롬 8:28
      if (/^[1-3]?\s?[가-힣A-Za-z]+\.?\s?\d/.test(t)) {
        const rs = parseRefs(t, books);
        if (rs.length) {
          const t0 = performance.now();
          const hits = (await Promise.all(rs.map((r) => versesForRange(p.translationId, r, p.index)))).flat();
          if (hits.length) return setRes({ hits, total: hits.length, ms: Math.round(performance.now() - t0), kind: 'ref' });
        }
      }
      const sc: Scope = scope === 'all' ? { kind: 'all' } : scope === 'OT' || scope === 'NT' ? { kind: scope } : { kind: 'book', book: scope };
      const r = await searchText(p.translationId, p.index, t, sc, { strictSpacing: strict });
      setRes({ ...r, kind: 'text' });
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (p.initial) void run(p.initial);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const hits = res?.hits ?? [];
  const picked = hits.filter((_, i) => sel.has(i));
  const pick = (i: number, shift: boolean) => {
    const from = anchor.current;
    setSel((cur) => ((shift || range) && from !== null ? applyRange(cur, from, i, rangeOpFor(cur, i)) : toggleOne(cur, i)));
    if (range) setRange(false);
    anchor.current = i;
  };
  const refsOf = (hs: VerseHit[]): VerseRef[] => hs.map((h) => ({ book: h.book, chapter: h.chapter, verse: h.verse }));
  const copy = async (hs: VerseHit[]) => {
    const t = hs.map((h) => `${formatRefs([{ book: h.book, chapter: h.chapter, verse: h.verse }], p.index)} ${h.text}`).join('\n');
    try {
      await navigator.clipboard.writeText(`${t}\n(성경전서 개역한글판)`);
      p.toast(`${hs.length}개 성구를 복사했습니다`);
    } catch {
      p.toast('복사할 수 없습니다 — 브라우저가 클립보드를 막았습니다');
    }
  };

  return (
    <div className="xs" role="dialog" aria-modal="true" aria-label="성구 검색">
      <header className="xs-head">
        <h2>성구 검색</h2>
        <span className="sm-muted xs-note">개역한글판 본문 · 기기 안에서 검색 (오프라인)</span>
        <span className="rx-spacer" />
        <button type="button" className="icon-btn" aria-label="성구 검색 닫기" onClick={p.onClose}>
          ✕
        </button>
      </header>
      <form
        className="xs-form"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <input ref={input} className="rx-search" type="search" value={q} placeholder="낱말·문장(“따옴표”)·여러 낱말·성구 주소(요 3:16)·책 이름" aria-label="성구 검색어" onChange={(e) => setQ(e.target.value)} />
        <select aria-label="검색 범위" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">성경 전체</option>
          <option value="OT">구약</option>
          <option value="NT">신약</option>
          {books.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <label className="sm-check">
          <input type="checkbox" checked={strict} onChange={(e) => setStrict(e.target.checked)} /> 띄어쓰기까지 정확히
        </label>
        <button type="submit" className="sm-btn primary">
          찾기
        </button>
      </form>
      <div className="xs-body">
        {busy && <p className="sm-muted">찾는 중… (처음에는 본문 색인을 만듭니다)</p>}
        {res?.kind === 'book' && res.book && (
          <div className="xs-book">
            <b>{books.find((b) => b.id === res.book)?.name}</b> ({books.find((b) => b.id === res.book)?.chapters.length}장)
            <button type="button" className="sm-btn" onClick={() => (p.onGo({ book: res.book!, chapter: 1, verse: 1 }), p.onClose())}>
              1장 열기
            </button>
          </div>
        )}
        {res && res.kind !== 'book' && (
          <>
            <div className="xs-count" role="status">
              {res.kind === 'ref' ? '성구 주소' : '본문 검색'} <b>{res.total.toLocaleString()}</b>개 절{res.kind === 'text' ? ` · ${res.ms}ms` : ''}
              {sel.size > 0 && <span> · {sel.size}개 선택</span>}
            </div>
            {hits.length > 0 && (
              <div className="xs-actions">
                <button type="button" className="sm-btn" onClick={() => setSel(sel.size === hits.slice(0, shown).length ? new Set() : new Set(hits.slice(0, shown).map((_, i) => i)))}>
                  {sel.size ? '선택 해제' : '보이는 결과 모두 선택'}
                </button>
                <button type="button" className={`sm-btn ${range ? 'on' : ''}`} aria-pressed={range} onClick={() => setRange(!range)} title="다음에 누른 결과까지 일괄 선택·해제 (Shift+클릭과 같음)">
                  범위
                </button>
                <span className="rx-spacer" />
                <button type="button" className="sm-btn" disabled={!sel.size} onClick={() => void copy(picked)}>
                  복사
                </button>
                <button type="button" className="sm-btn" disabled={!sel.size} onClick={() => (p.onToStudy(refsOf(picked)), p.onClose())}>
                  연구 노트로
                </button>
                <button type="button" className="sm-btn" disabled={!sel.size || !p.hasSermon} onClick={() => p.onToSermon(picked)} title={p.hasSermon ? '' : '설교 준비 모드에서 설교를 열면 담을 수 있습니다'}>
                  설교 자료에 담기
                </button>
              </div>
            )}
            <ol className="xs-results">
              {hits.slice(0, shown).map((h, i) => (
                <li key={key(h)} className={sel.has(i) ? 'on' : ''} data-hit={key(h)}>
                  <input type="checkbox" checked={sel.has(i)} aria-label={`${formatRefs(refsOf([h]), p.index)} 선택`} onChange={() => {}} onClick={(e) => pick(i, e.shiftKey)} />
                  <button type="button" className="xs-ref" onClick={() => (p.onGo(refsOf([h])[0]), p.onClose())} title="본문으로 이동">
                    {formatRefs(refsOf([h]), p.index)}
                  </button>
                  <span className="xs-text">{highlight(h.text, h.marks)}</span>
                  <button type="button" className="link-btn xs-copy" aria-label={`${formatRefs(refsOf([h]), p.index)} 복사`} onClick={() => void copy([h])}>
                    복사
                  </button>
                </li>
              ))}
            </ol>
            {hits.length > shown && (
              <button type="button" className="sm-btn xs-more" onClick={() => setShown(shown + 200)}>
                더 보기 ({hits.length - shown}개 남음)
              </button>
            )}
            {!hits.length && <p className="rx-empty">찾는 성구가 없습니다.{!strict ? '' : ' ‘띄어쓰기까지 정확히’ 를 끄면 띄어쓰기가 달라도 찾습니다.'}</p>}
          </>
        )}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
// 성경 탐구 메뉴 (선택한 절·낱말에서)
// ════════════════════════════════════════════════════════════════
export interface ExploreCtx {
  refs: VerseRef[];
  /** 선택한 낱말 (본문 글자를 고른 경우) */
  words?: string;
}
type Sec = 'search' | 'related' | 'lang' | 'mine' | 'google' | 'ai' | 'art' | 'record' | 'sermon';
const GOOGLE: { k: string; label: string; build: (ref: string, w: string, testament: 'OT' | 'NT') => string; scholar?: boolean }[] = [
  { k: 'general', label: '일반 검색', build: (r, w) => `${r} ${w}`.trim() },
  { k: 'text', label: '성경 본문 연구', build: (r, w) => `${r} ${w} 본문 주해`.trim() },
  { k: 'lang', label: '원어 연구', build: (r, w, t) => `${r} ${w} ${t === 'OT' ? '히브리어' : '헬라어'} 원어`.trim() },
  { k: 'history', label: '역사 및 고고학', build: (r, w) => `${r} ${w} 역사적 배경 고고학`.trim() },
  { k: 'art', label: '미술 작품', build: (r, w) => `${r} ${w} 성화 미술 작품`.trim() },
  { k: 'scholar', label: '학술 자료 (Google Scholar)', build: (r, w) => `${r} ${w}`.trim(), scholar: true },
  { k: 'science', label: '과학 및 인문학', build: (r, w) => `${r} ${w} 과학 인문학`.trim() },
];
const AI_TYPES: { k: string; label: string; ask: string }[] = [
  { k: 'understand', label: '본문 이해', ask: '이 본문의 흐름과 핵심 내용을 문단별로 설명해 주세요. 확실한 내용과 해석의 여지가 있는 내용을 구분해 주세요.' },
  { k: 'history', label: '역사적 배경', ask: '이 본문의 역사적·문화적 배경을 설명하고, 근거가 되는 1차 자료나 학술 자료를 함께 밝혀 주세요.' },
  { k: 'lang', label: '히브리어·헬라어 원어', ask: '이 본문의 핵심 원어(히브리어/헬라어) 표현을 표제어·음역·형태·문맥상 의미로 정리하고, 어원과 문맥상 의미를 구분해 주세요.' },
  { k: 'structure', label: '문학 구조', ask: '이 본문의 문학 구조(단락 나눔, 반복, 대칭, 전환점)를 분석해 주세요.' },
  { k: 'related', label: '관련 성구', ask: '이 본문과 직접 관련되거나 주제가 이어지는 다른 성경 구절을 찾아, 각 연결의 근거를 함께 설명해 주세요.' },
  { k: 'theology', label: '신학적 의미', ask: '이 본문의 신학적 의미를 설명하고, 주요 해석 전통 사이의 차이가 있으면 공정하게 정리해 주세요.' },
  { k: 'meditation', label: '묵상 및 적용', ask: '이 본문으로 개인 묵상을 위한 질문과 삶의 적용점을 제안해 주세요.' },
  { k: 'sermon', label: '설교 연구', ask: '이 본문으로 설교를 준비할 때 고려할 본문의 핵심 메시지, 구조, 청중 적용, 주의할 해석상의 함정을 정리해 주세요.' },
  { k: 'art', label: '예술 및 문화', ask: '이 본문을 다룬 대표적인 미술·음악·문학 작품과 그 해석의 특징을 알려 주세요. 작품 정보의 출처를 함께 밝혀 주세요.' },
  { k: 'science', label: '과학 및 인문학', ask: '이 본문과 대화할 수 있는 과학·인문학적 주제를 소개하되, 과학적 사실·신학적 해석·개인 견해를 구분해 주세요.' },
];
const AI_SITES = [
  { k: 'ChatGPT', url: 'https://chatgpt.com/' },
  { k: 'Claude', url: 'https://claude.ai/new' },
  { k: 'Gemini', url: 'https://gemini.google.com/app' },
];

export function ExploreMenu(p: {
  ctx: ExploreCtx;
  index: TranslationIndex;
  translationId: string;
  verseText: (r: VerseRef) => string | undefined;
  library: Resource[];
  hasSermon: boolean;
  onClose: () => void;
  onSearch: (q: string) => void;
  onOpenLibrary: (query: string) => void;
  onOpenResource: (id: string) => void;
  onGo: (r: VerseRef) => void;
  onRecord: (refs: VerseRef[], extra?: { html: string; plain: string; title: string; tags: string[] }) => void;
  onSermon: (refs: VerseRef[]) => void;
  onAddTopic: (topic: string, refs: VerseRef[]) => void;
  toast: (m: string) => void;
}) {
  const refs = p.ctx.refs;
  const label = formatRefs(refs, p.index);
  const longLabel = useMemo(() => {
    const b = p.index.books.find((x) => x.id === refs[0]?.book);
    return refs.length ? `${b?.name ?? ''} ${label.replace(/^\S+\s/, '')}` : '';
  }, [refs, label, p.index]);
  const testament = p.index.books.find((b) => b.id === refs[0]?.book)?.testament ?? 'OT';
  const words = (p.ctx.words ?? '').trim().slice(0, 80);
  const [open_, setOpen] = useState<Sec | null>(null);
  const [gMode, setGMode] = useState('general');
  const g = GOOGLE.find((x) => x.k === gMode)!;
  const [gq, setGq] = useState(() => g.build(longLabel, words, testament));
  useEffect(() => setGq(g.build(longLabel, words, testament)), [gMode]); // eslint-disable-line react-hooks/exhaustive-deps
  const [aiType, setAiType] = useState('understand');
  const verseLines = refs
    .slice(0, 40)
    .map((r) => `${r.chapter}:${r.verse} ${p.verseText(r) ?? ''}`)
    .join('\n');
  const aiQ0 = () => `[성경 본문] ${longLabel} (개역한글판)\n${verseLines}${refs.length > 40 ? '\n…' : ''}\n\n[질문] ${AI_TYPES.find((t) => t.k === aiType)!.ask}${words ? `\n특히 “${words}” 에 주목해 주세요.` : ''}\n\n답변에는 근거와 출처를 밝히고, 불확실한 내용은 불확실하다고 표시해 주세요.`;
  const [aiQ, setAiQ] = useState(aiQ0);
  useEffect(() => setAiQ(aiQ0()), [aiType]); // eslint-disable-line react-hooks/exhaustive-deps
  // 전문 연구: 고른 유형으로 만든 요청문 (기본 질문과 따로 둔다)
  const [pro, setPro] = useState(false);
  const [proSeen, setProSeen] = useState(false);
  const [ready, setReady] = useState<Prepared | null>(null);
  const [proQ, setProQ] = useState('');
  const onReady = useCallback((r: Prepared | null) => (setReady(r), setProQ(r?.text ?? '')), []);
  // AI 답변: 붙여넣은 서식(rich)과 글자(body) — 연구 노트에 그대로 옮긴다
  const draftKey = refs.map((r) => `${r.book}.${r.chapter}.${r.verse}`).join(',');
  const [aiA, setAiA] = useState<Answer>(() => drafts.get(draftKey) ?? NO_ANSWER);
  const [aiOpen, setAiOpen] = useState(() => drafts.has(draftKey));
  const [aiErr, setAiErr] = useState('');
  const aiRef = useRef<RichEditorHandle>(null);
  const aiBox = useRef<HTMLElement>(null);
  useEffect(() => void (aiA.body.trim() || aiA.rich.includes('data-bn-image') ? drafts.set(draftKey, aiA) : drafts.delete(draftKey)), [draftKey, aiA]);
  const onPasted = useCallback((t: string) => t.trim() && setAiA((a) => ({ ...a, raw: a.raw && a.body.trim() ? `${a.raw}\n\n${t}` : t })), []);
  const pasteAnswer = async () => {
    const reading = readClipboard();
    setAiErr('');
    setAiOpen(true);
    let data: DataTransfer;
    try {
      data = await reading;
    } catch {
      setAiErr('브라우저가 클립보드 읽기를 막았습니다. 아래 칸을 길게 눌러 ‘붙여넣기’ 를 고르세요 (PC 는 Ctrl+V).');
      return;
    }
    // 편집기는 처음 열 때 불러온다
    for (let i = 0; i < 100 && !aiRef.current; i++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 0));
    if (!data.types.length) return setAiErr('복사한 내용이 없습니다. AI 답변을 복사한 뒤 다시 눌러 주세요.');
    if (!aiRef.current?.paste(data)) return setAiErr('붙여넣지 못했습니다. 아래 칸을 길게 눌러 ‘붙여넣기’ 를 고르세요 (PC 는 Ctrl+V).');
    aiBox.current?.scrollIntoView({ block: 'start' });
  };
  const aiFilled = !!aiA.body.trim() || /data-bn-image/.test(aiA.rich);
  const [aiSvc, setAiSvc] = useState('ChatGPT');
  const [topic, setTopic] = useState('');

  // 원어: 서재 자료(예: WORBS 원어 카드) 중 이 절에 연결된 자료의 표제어
  const hitsVerse = (rs: ScriptureRange[]) => refs.some((v) => rs.some((x) => rangeHitsVerse(x, v.book, v.chapter, v.verse)));
  const langRes = p.library.filter((r) => r.lemmas.length && (hitsVerse(r.refs) || r.sections.some((s) => hitsVerse(s.refs ?? []))));
  // 관련 성구: 내 주제 성구사전(서재 ‘주제 성구’)에서 이 절과 같은 주제로 묶은 다른 성구
  const topics = p.library.filter((r) => r.type === 'topic-verses' && hitsVerse(r.refs));
  // 관주: 본문 관주 팝업과 같은 자료·같은 조회 함수 (기본 관주 + 개인 관주 + 역관주). 고른 절이 여럿이면 합쳐 중복을 뺀다
  const [xitems, setXitems] = useState<XrefItem[] | null>(null);
  const refsKey = refs.map((r) => `${r.book}.${r.chapter}.${r.verse}`).join(',');
  useEffect(() => {
    let on = true;
    const sel = refs.slice(0, 40);
    void Promise.all([Promise.all([...new Set(sel.map((r) => r.book))].map(async (b) => [b, await loadXrefBook(b)] as const)), getAllLinks()]).then(([books, ls]) => {
      if (!on) return;
      const byBook = new Map(books);
      const seen = new Map<string, XrefItem>();
      for (const r of sel)
        for (const it of mergeXrefs({ book: r.book, chapter: r.chapter, verse: r.verse, base: baseRefsOf(byBook.get(r.book) ?? {}, r.chapter, r.verse), links: ls })) {
          // 고른 절 안을 가리키는 관주는 빼고, 같은 본문은 한 줄로
          if (sel.some((v) => it.range.book === v.book && it.range.c1 === v.chapter && (it.range.v1 ?? 0) <= v.verse && v.verse <= (it.range.v2 ?? it.range.v1 ?? 0))) continue;
          const k = `${it.range.book}.${it.range.c1}.${it.range.v1}-${it.range.v2}`;
          const cur = seen.get(k);
          if (cur) cur.kinds = [...new Set([...cur.kinds, ...it.kinds])];
          else seen.set(k, { ...it, kinds: [...it.kinds] });
        }
      setXitems([...seen.values()].sort((a, b) => Number(b.kinds.some((k) => k !== 'base')) - Number(a.kinds.some((k) => k !== 'base'))));
    });
    return () => void (on = false);
  }, [refsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [xAll, setXAll] = useState(false);
  // 예술·역사: 말씀의 숲 공개 페이지 (링크만)
  type L = { b: string; c1?: number; v1?: number | null; c2?: number; v2?: number | null };
  const overlap = (u: L) =>
    refs.some((v) => {
      if (u.b !== v.book) return false;
      if (u.c1 == null) return true;
      const r = { book: u.b, c1: u.c1, v1: u.v1 ?? undefined, c2: u.c2 ?? undefined, v2: u.v2 ?? undefined };
      if (r.c2 == null && r.v1 != null && r.v2 == null) r.v2 = r.v1;
      return rangeHitsVerse(r, v.book, v.chapter, v.verse);
    });
  const art = (links.art as (L & { id: string; t: string; p: string })[]).filter(overlap);
  const lit = (links.litmap as (L & { id: string; t: string })[]).filter((u) => u.c1 != null && overlap(u));
  const litBook = (links.litmap as (L & { id: string; t: string })[]).find((u) => u.id.endsWith('-BOOK') && u.b === refs[0]?.book);

  const copy = async (t: string, what: string) => {
    try {
      await navigator.clipboard.writeText(t);
      p.toast(`${what}을(를) 복사했습니다`);
    } catch {
      p.toast('복사할 수 없습니다 — 브라우저가 클립보드를 막았습니다');
    }
  };
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const recordAi = () => {
    if (!aiFilled || (pro && !ready)) return;
    const date = new Date().toISOString().slice(0, 10);
    const qType = pro ? ready!.title : AI_TYPES.find((t) => t.k === aiType)!.label;
    const what = pro ? '전문 연구 설정' : 'AI 연구 질문';
    // 전문 연구는 요청문 전문 대신 연구 이름과 설정만 남긴다 (개인 방법론이 노트 · 백업 · 동기화로 새지 않게)
    const asked = pro ? ready!.record.join('\n') : aiQ;
    // 저장 형식 그대로(sanitizeRich) — 편집기 · 백업 복원 · 동기화가 같은 HTML 을 본다
    const html = sanitizeRich(`<p dir="auto"><strong>${what} — ${esc(qType)}</strong></p><blockquote dir="auto">${asked.split('\n').filter(Boolean).map((l) => `<p dir="auto">${esc(l)}</p>`).join('')}</blockquote><p dir="auto"><strong>AI 답변</strong> — ${esc(aiSvc)}, ${date} · 검증되지 않은 참고 자료 (전문 주석·승인된 연구 아님)</p>${aiA.rich}<hr><p dir="auto"><strong>나의 정리</strong></p><p dir="auto"></p>`);
    const plain = `${what} — ${qType}\n${asked}\n\nAI 답변 — ${aiSvc}, ${date} · 검증되지 않은 참고 자료\n${aiA.body}\n\n나의 정리\n`;
    p.onRecord(refs, { html, plain, title: `${label} — AI 연구 (${qType})`, tags: ['AI 답변(검증 필요)'] });
    drafts.delete(draftKey);
  };

  const item = (k: Sec, title: string, sub: string, enabled = true) => (
    <button type="button" className={`xp-item ${open_ === k ? 'on' : ''}`} aria-expanded={open_ === k} disabled={!enabled} data-sec={k} onClick={() => setOpen(open_ === k ? null : k)}>
      <span className="xp-title">{title}</span>
      <span className="xp-sub">{sub}</span>
    </button>
  );

  return (
    <div className="xp" role="dialog" aria-modal="false" aria-label="성경 탐구">
      <div className="xp-head">
        <span className="rx-kicker">성경 탐구</span>
        <b className="xp-label">{label}</b>
        {words && <span className="xp-words">“{words}”</span>}
        <span className="rx-spacer" />
        <button type="button" className="icon-btn" aria-label="성경 탐구 닫기" onClick={p.onClose}>
          ✕
        </button>
      </div>
      <div className="xp-scroll">
        {item('search', '성구 검색', words ? `“${words}” 이(가) 나오는 성구` : '이 구절의 낱말로 성경 전체에서')}
        {open_ === 'search' && (
          <div className="xp-panel">
            <button type="button" className="sm-btn primary" onClick={() => p.onSearch(words || label)}>
              {words ? `“${words}” 찾기` : `${label} 성구 보기`}
            </button>
          </div>
        )}
        {item('related', '관련 성구', [xitems?.length ? `관주 ${xitems.length}개` : '', topics.length ? `내 주제 성구사전 ${topics.length}개` : '내 주제 성구사전'].filter(Boolean).join(' · '))}
        {open_ === 'related' && (
          <div className="xp-panel">
            {xitems && xitems.length > 0 && (
              <div className="xp-xrefs" data-testid="explore-xrefs">
                <b>관주 {xitems.length}</b>
                <span className="xp-refs">
                  {(xAll ? xitems : xitems.slice(0, 30)).map((it, i) => (
                    <button key={i} type="button" className="rx-tag" data-kinds={it.kinds.join(' ')} title={it.kinds.includes('personal') ? `개인 관주${it.reason ? ` — ${it.reason}` : ''}` : it.kinds.includes('reverse') ? '역관주 (이 구절을 가리키는 개인 관주)' : '공개 관주'} onClick={() => (p.onGo({ book: it.range.book, chapter: it.range.c1 ?? 1, verse: it.range.v1 ?? 1 }), p.onClose())}>
                      {it.kinds.includes('personal') ? '★ ' : it.kinds.includes('reverse') ? '↩ ' : ''}
                      {formatRange(it.range, p.index.books)}
                    </button>
                  ))}
                  {!xAll && xitems.length > 30 && (
                    <button type="button" className="link-btn" onClick={() => setXAll(true)}>
                      전체 {xitems.length}개 보기
                    </button>
                  )}
                </span>
                <span className="sm-muted xp-credit">관주: CrossReferences.org · CC BY 4.0 · ★ 개인 관주 · ↩ 역관주</span>
              </div>
            )}
            {topics.map((t) => (
              <div key={t.id} className="xp-topic">
                <b>#{t.title}</b>
                <span className="xp-refs">
                  {t.refs
                    .filter((x) => !refs.some((v) => rangeHitsVerse(x, v.book, v.chapter, v.verse)))
                    .slice(0, 30)
                    .map((x, i) => (
                      <button key={i} type="button" className="rx-tag" onClick={() => (p.onGo({ book: x.book, chapter: x.c1 ?? 1, verse: x.v1 ?? 1 }), p.onClose())}>
                        {formatRefs([{ book: x.book, chapter: x.c1 ?? 1, verse: x.v1 ?? 1 }], p.index)}
                      </button>
                    ))}
                </span>
              </div>
            ))}
<p className="sm-muted">본문의 관주 표시(구절 끝 작은 숫자)에서도 같은 관주를 바로 볼 수 있고, 거기서 개인 관주를 더할 수 있습니다. 내 주제 성구사전에 이 구절을 담아 두면 같은 주제의 성구가 여기에 함께 보입니다.</p>
            <div className="lib-addref">
              <input className="rx-search" value={topic} placeholder="주제 (예: 믿음의 시험)" aria-label="주제 성구사전 주제" onChange={(e) => setTopic(e.target.value)} />
              <button type="button" className="sm-btn" disabled={!topic.trim()} onClick={() => (p.onAddTopic(topic.trim(), refs), setTopic(''))}>
                주제 성구사전에 담기
              </button>
            </div>
          </div>
        )}
        {item('lang', '원어 탐구', `${testament === 'OT' ? '히브리어' : '헬라어'} 본문 · 낱말 풀이${langRes.length ? ` · 내 서재 원어 자료 ${langRes.length}개` : ''} · 외부 원어 성경`)}
        {open_ === 'lang' && (
          <div className="xp-panel">
            <Suspense fallback={<p className="sm-muted">원어 자료를 읽는 중…</p>}>
              <OriginalView refs={refs} index={p.index} />
            </Suspense>
            {langRes.map((r) => (
              <div key={r.id} className="xp-lang">
                <button type="button" className="link-btn" onClick={() => p.onOpenResource(r.id)}>
                  {r.title}
                </button>
                <span dir="auto" className="xp-lemmas">
                  {r.lemmas.slice(0, 12).join(' · ')}
                </span>
              </div>
            ))}
            <p className="sm-muted">개역한글 낱말과 원어의 대응은 검증된 자료가 없어 자동으로 잇지 않습니다. 외부 원어 성경은 새 창에서 열립니다.</p>
            <div className="btn-row">
              <button type="button" className="sm-btn" onClick={() => open(`https://www.stepbible.org/?q=reference=${osisOf(refs[0].book)}.${refs[0].chapter}.${refs[0].verse}&options=HVLUN`)}>
                STEP Bible 원어 ↗
              </button>
              <button type="button" className="sm-btn" onClick={() => open(`https://biblehub.com/interlinear/${hubOf(refs[0].book)}/${refs[0].chapter}-${refs[0].verse}.htm`)}>
                Bible Hub 인터리니어 ↗
              </button>
            </div>
          </div>
        )}
        {item('mine', '내 연구 자료 찾기', '연구 서재에서 이 구절과 연결된 자료')}
        {open_ === 'mine' && (
          <div className="xp-panel">
            <button type="button" className="sm-btn primary" onClick={() => p.onOpenLibrary(label)}>
              연구 서재에서 ‘{label}’ 찾기
            </button>
          </div>
        )}
        {item('google', '구글 검색', '검색어를 확인·수정한 뒤 새 창에서')}
        {open_ === 'google' && (
          <div className="xp-panel">
            <select aria-label="구글 검색 방식" value={gMode} onChange={(e) => setGMode(e.target.value)}>
              {GOOGLE.map((x) => (
                <option key={x.k} value={x.k}>
                  {x.label}
                </option>
              ))}
            </select>
            <input className="rx-search" value={gq} aria-label="구글 검색어" onChange={(e) => setGq(e.target.value)} />
            <p className="sm-muted">개인 연구 노트·설교문은 검색어에 넣지 않습니다. 누를 때만 새 창이 열립니다.</p>
            <button type="button" className="sm-btn primary" disabled={!gq.trim()} onClick={() => open(`https://${g.scholar ? 'scholar' : 'www'}.google.com/${g.scholar ? 'scholar' : 'search'}?q=${encodeURIComponent(gq.trim())}`)}>
              {g.scholar ? 'Google Scholar 에서 열기 ↗' : '구글에서 열기 ↗'}
            </button>
          </div>
        )}
        {item('ai', 'AI 연구 질문', '질문을 만들어 복사 — 외부 AI 는 직접 열기')}
        {open_ === 'ai' && (
          <div className="xp-panel">
            <div className="rp-mode" role="group" aria-label="AI 연구 방식">
              <button type="button" className={`sm-btn ${pro ? '' : 'on'}`} aria-pressed={!pro} onClick={() => setPro(false)}>
                기본 질문
              </button>
              <button type="button" className={`sm-btn ${pro ? 'on' : ''}`} aria-pressed={pro} onClick={(e) => (setPro(true), setProSeen(true), e.currentTarget.parentElement?.scrollIntoView({ block: 'start' }))}>
                전문 연구
              </button>
            </div>
            {!pro && (
              <>
                <select aria-label="AI 질문 유형" value={aiType} onChange={(e) => setAiType(e.target.value)}>
                  {AI_TYPES.map((x) => (
                    <option key={x.k} value={x.k}>
                      {x.label}
                    </option>
                  ))}
                </select>
                <textarea className="sm-textarea" rows={7} value={aiQ} aria-label="AI 연구 질문 미리보기" onChange={(e) => setAiQ(e.target.value)} />
                <p className="sm-muted">자동으로 보내지 않습니다. 성경 본문(개역한글판)만 들어가고 개인 연구·설교 자료는 넣지 않습니다.</p>
                {refs.length > 40 && <p role="note">고른 {refs.length}절 가운데 앞의 40절 본문만 들어 있습니다. 전문 연구에서는 모두 넣습니다.</p>}
              </>
            )}
            {proSeen && (
              <div hidden={!pro}>
                <Suspense fallback={<p className="sm-muted">연구 유형을 읽는 중…</p>}>
                  <ResearchPicker refs={refs} words={words} index={p.index} translationId={p.translationId} verseText={p.verseText} onReady={onReady} />
                </Suspense>
              </div>
            )}
            {pro && ready && (
              <>
                <b className="rp-out">AI에 보낼 요청문 (연구 결과가 아닙니다)</b>
                <textarea className="sm-textarea" rows={7} value={proQ} aria-label="AI 요청문 미리보기" onChange={(e) => setProQ(e.target.value)} />
                <p className="sm-muted">{ready.personal ? '자동으로 보내지 않습니다. 이 요청문에는 나의 연구 방법론이 들어 있어, 외부 AI에 붙여넣으면 그 서비스에 전달됩니다.' : '자동으로 보내지 않습니다.'} 묵상·연구 노트는 넣지 않습니다.</p>
              </>
            )}
            <div className="btn-row">
              <button type="button" className="sm-btn primary" disabled={pro && !ready} onClick={() => void (pro ? copy(proQ, '요청문') : copy(aiQ, '질문'))}>
                {pro ? (ready?.rest.length ? `요청문 복사 1/${ready.rest.length + 1}` : '요청문 복사') : '질문 복사'}
              </button>
              {pro &&
                ready?.rest.map((t, i) => (
                  <button key={i} type="button" className="sm-btn" onClick={() => void copy(t, `본문 ${i + 2}/${ready.rest.length + 1}`)}>
                    이어서 복사 {i + 2}/{ready.rest.length + 1}
                  </button>
                ))}
              {AI_SITES.map((s) => (
                <button key={s.k} type="button" className="sm-btn" onClick={() => open(s.url)}>
                  {s.k} 열기 ↗
                </button>
              ))}
            </div>
            <section className="xp-ai-answer" ref={aiBox} aria-label="AI 답변 가져오기">
              <b className="xp-step">AI 답변 가져오기</b>
              <button type="button" className={`sm-btn xp-big${aiFilled ? '' : ' primary'}`} onClick={() => void pasteAnswer()}>
                {aiFilled ? 'AI 답변 이어 붙여넣기' : 'AI 답변 붙여넣기'}
              </button>
              {aiErr && <p className="xp-err" role="alert">{aiErr}</p>}
              {!aiOpen && (
                <button type="button" className="sm-btn xp-ai-open" onClick={() => setAiOpen(true)}>
                  직접 입력
                </button>
              )}
              {aiOpen && (
                <>
                  <b className="xp-step">{aiFilled ? '미리보기 — 이 모습 그대로 저장됩니다' : '답변 칸'}</b>
                  <div className="xp-ai-editor" data-testid="ai-answer">
                    <Suspense fallback={<div className="rt" aria-busy="true" />}>
                      <RichEditor ref={aiRef} rich={aiA.rich} body={aiA.body} label="AI 답변" pasteMode="research" placeholder="AI 답변을 붙여넣으세요 — 제목 · 목록 · 표 · 원어 · 그림 서식이 그대로 들어옵니다" onChange={(x) => setAiA((a) => ({ ...a, ...x }))} onPasted={onPasted} onActivate={noop} onRelease={noop} />
                    </Suspense>
                  </div>
                  {aiA.body.split('\n').some(rawMarkdownLine) && (
                    <div className="xp-raw" role="status">
                      <span>Markdown 기호가 글자로 남아 있습니다.</span>
                      <button type="button" className="sm-btn" onClick={() => aiRef.current?.formatMarkdown()}>
                        서식으로 바꾸기
                      </button>
                    </div>
                  )}
                  {aiA.raw && (
                    <details className="xp-orig">
                      <summary>붙여넣은 원문</summary>
                      <pre tabIndex={0}>{aiA.raw}</pre>
                      <button type="button" className="sm-btn" onClick={() => void copy(aiA.raw, '원문')}>
                        원문 복사
                      </button>
                      <p className="sm-muted">노트에는 위 미리보기가 저장됩니다. 원문이 따로 필요하면 저장하기 전에 복사해 두세요.</p>
                    </details>
                  )}
                  <label className="xp-svc">
                    답변한 AI
                    <select aria-label="답변한 AI" value={aiSvc} onChange={(e) => setAiSvc(e.target.value)}>
                      {[...AI_SITES.map((s) => s.k), '기타'].map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  <button type="button" className="sm-btn primary xp-big" disabled={!aiFilled || (pro && !ready)} onClick={recordAi}>
                    연구 노트로 저장
                  </button>
                  <p className="sm-muted">‘검증되지 않은 참고 자료’ 로 표시해 새 연구 노트에 저장합니다.</p>
                </>
              )}
            </section>
          </div>
        )}
        {item('art', '관련 예술·역사 자료', art.length + lit.length ? `예술성경 ${art.length} · 성경문학지도 ${lit.length}` : litBook ? '성경문학지도' : '연결된 공개 자료 없음', art.length + lit.length > 0 || !!litBook)}
        {open_ === 'art' && (
          <div className="xp-panel">
            {art.map((w) => (
              <button key={w.id} type="button" className="xp-link" onClick={() => open(`${SITE}/art-bible/#/w/${w.id}`)}>
                <span className="lib-type g-visual">예술성경</span> {w.t} <span className="sm-muted">({w.p}) ↗</span>
              </button>
            ))}
            {lit.map((u) => (
              <button key={u.id} type="button" className="xp-link" onClick={() => open(`${SITE}/bible-literary-map/reader.html#${u.id}`)}>
                <span className="lib-type g-history">성경문학지도</span> {u.t} ↗
              </button>
            ))}
            {!lit.length && litBook && (
              <button type="button" className="xp-link" onClick={() => open(`${SITE}/bible-literary-map/reader.html#${litBook.id}`)}>
                <span className="lib-type g-history">성경문학지도</span> {litBook.t} 문학 구조 ↗
              </button>
            )}
            <p className="sm-muted">말씀의 숲 공개 페이지로 연결합니다 (새 창). 그림·해설은 앱에 복제하지 않습니다.</p>
          </div>
        )}
        {item('record', '내 연구에 기록', '이 구절로 새 연구 노트')}
        {open_ === 'record' && (
          <div className="xp-panel">
            <button type="button" className="sm-btn primary" onClick={() => p.onRecord(refs)}>
              {label} 새 연구 노트
            </button>
          </div>
        )}
        {item('sermon', '설교 자료에 담기', p.hasSermon ? '열린 설교의 자료함으로' : '설교 준비 모드에서 설교를 열면 사용', p.hasSermon)}
        {open_ === 'sermon' && (
          <div className="xp-panel">
            <button type="button" className="sm-btn primary" onClick={() => p.onSermon(refs)}>
              {label} 담기
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** 절 번호 목록 → 연속 묶음 표기 (도움용) */
export const runsLabel = (vs: number[]) => verseRuns(vs).map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ');
