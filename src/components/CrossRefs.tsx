/**
 * 본문 관주 (BN-PCR-001 Phase 2) — 구절 끝의 작은 관주 표시와 그 구절에 기준을 둔 관주 팝업.
 *
 * 팝업 배치 원칙
 *  - 가로: 관주 표시(구절 끝)의 시작 x 를 팝업 왼쪽 시작으로. 화면 밖으로 나갈 때만 필요한 만큼 당긴다.
 *  - 세로: 그 구절 상자(.verse — 붉은 절메모 포함)의 아래 끝에서 12px 띄운다. 아래 공간이 모자라면 구절 위쪽에 둔다.
 *    어느 쪽이든 구절과 절메모를 덮지 않는다. 높이는 남은 화면 안으로 제한하고 목록은 팝업 안에서 스크롤한다.
 *  - 문서 좌표(absolute)로 두어 본문을 밀어내지 않고, 스크롤해도 구절에 붙어 있다. 한 번에 하나만 연다.
 *  - 바깥 누르기·Esc 로 닫고, 닫으면 관주 표시로 초점을 돌려준다.
 * 디자인은 기존 안내 팝업(.gd-bubble)의 바탕·테두리·모서리·그림자를 그대로 쓴다.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BookName, ScriptureRange } from '../library/model';
import { formatRange } from '../library/model';
import { parseRefs } from '../library/parse';
import { baseRefsOf, chapterCounts, loadXrefBook, loadXrefMeta, mergeXrefs, type ResearchRef, type XrefItem, type XrefKind, type XrefMeta } from '../lib/crossRefs';
import { deleteLink, getAllLinks, putLink, type PassageLink } from '../lib/passageLinks';
import { loadChapter } from '../data/bible';

export const XREF_EVENT = 'bn-xrefs-changed';

/** 장의 관주 개수와 구절별 목록 — 기본 관주(책 단위 지연 로딩) + 개인 관주 + 연구 관주 */
export function useChapterXrefs(o: { book?: string; chapter?: number; verses: number[]; research: ResearchRef[]; enabled: boolean }) {
  const [refs, setRefs] = useState<Record<string, string> | null>(null);
  const [links, setLinks] = useState<PassageLink[]>([]);
  useEffect(() => {
    if (!o.enabled || !o.book) return;
    let on = true;
    setRefs(null);
    void loadXrefBook(o.book).then((r) => on && setRefs(r));
    return () => void (on = false);
  }, [o.enabled, o.book]);
  useEffect(() => {
    if (!o.enabled) return;
    let on = true;
    const load = () => void getAllLinks().then((x) => on && setLinks(x));
    load();
    window.addEventListener(XREF_EVENT, load);
    return () => {
      on = false;
      window.removeEventListener(XREF_EVENT, load);
    };
  }, [o.enabled]);
  const vkey = o.verses.join(',');
  const rkey = JSON.stringify(o.research);
  const counts = useMemo(
    () => (o.enabled && o.book && o.chapter && refs ? chapterCounts({ book: o.book, chapter: o.chapter, verses: o.verses, refs, links, research: o.research }) : new Map<number, number>()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [o.enabled, o.book, o.chapter, refs, links, vkey, rkey],
  );
  const itemsFor = useCallback(
    (verse: number) => (o.book && o.chapter ? mergeXrefs({ book: o.book, chapter: o.chapter, verse, base: refs ? baseRefsOf(refs, o.chapter, verse) : [], links, research: o.research }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [o.book, o.chapter, refs, links, rkey],
  );
  return { counts, itemsFor, links };
}

const KIND_LABEL: Record<XrefKind, string> = { personal: '개인', research: '연구', reverse: '역관주', base: '' };
const MAIN = 8;
const GAP = 12;

interface PopProps {
  translationId: string;
  book: string;
  chapter: number;
  verse: number;
  marker: HTMLElement;
  items: XrefItem[];
  links: PassageLink[];
  books: BookName[];
  onGo: (r: ScriptureRange) => void;
  onExplore?: () => void;
  onOpenNote?: (id: string) => void;
  onClose: () => void;
}

export function XrefPopover(p: PopProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxH: number; above: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const [preview, setPreview] = useState<{ key: string; text: string | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [meta, setMeta] = useState<XrefMeta | null>(null);
  const close = useRef(p.onClose);
  close.current = p.onClose;
  const label = (r: ScriptureRange) => formatRange(r, p.books);
  const here = label({ book: p.book, c1: p.chapter, v1: p.verse, c2: p.chapter, v2: p.verse });

  useEffect(() => void loadXrefMeta().then(setMeta), []);

  // 구절 상자 기준 배치 — 문서 좌표 (스크롤해도 구절에 붙어 있다)
  const place = useCallback(() => {
    const verseEl = p.marker.closest('.verse') as HTMLElement | null;
    if (!verseEl || !p.marker.isConnected) return;
    const vb = verseEl.getBoundingClientRect();
    // 붉은 절메모는 .verse 안(.verse-notes)에 있으므로 구절 상자 아래 끝이 곧 절메모 아래 끝
    const mk = p.marker.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const width = Math.min(340, vw - 16);
    const left = Math.max(8, Math.min(mk.left, vw - width - 8));
    const topBar = (document.querySelector('.topbar') as HTMLElement | null)?.getBoundingClientRect().bottom ?? 0;
    const below = vh - vb.bottom - GAP - 8;
    const aboveSpace = vb.top - GAP - Math.max(8, topBar + 4);
    const above = below < 200 && aboveSpace > below;
    const maxH = Math.max(120, Math.min(360, above ? aboveSpace : below));
    const h = Math.min(maxH, ref.current?.scrollHeight ?? maxH);
    const top = (above ? vb.top - GAP - h : vb.bottom + GAP) + window.scrollY;
    setPos({ top, left: left + window.scrollX, width, maxH, above });
  }, [p.marker]);
  useLayoutEffect(place, [place, all, preview, adding, p.items.length]);
  useEffect(() => {
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [place]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || p.marker.contains(t)) return;
      close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close.current();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    // 열리면 팝업으로 초점, 닫히면 관주 표시로 되돌린다
    ref.current?.focus({ preventScroll: true });
    const m = p.marker;
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      if (m.isConnected) m.focus({ preventScroll: true });
    };
  }, [p.marker]);

  const showPreview = async (r: ScriptureRange) => {
    const key = `${r.book}.${r.c1}.${r.v1}-${r.v2}`;
    if (preview?.key === key) return setPreview(null);
    setPreview({ key, text: null });
    try {
      const t = await loadChapter({ translationId: p.translationId, book: r.book, chapter: r.c1! });
      const text = t.verses
        .filter((v) => v.v >= (r.v1 ?? 1) && v.v <= (r.v2 ?? r.v1 ?? 1))
        .map((v) => `${v.v} ${v.t}`)
        .join(' ');
      setPreview((cur) => (cur?.key === key ? { key, text: text || '본문을 찾지 못했습니다' } : cur));
    } catch {
      setPreview((cur) => (cur?.key === key ? { key, text: '본문을 불러오지 못했습니다 (연결 확인)' } : cur));
    }
  };

  const personalOf = (it: XrefItem) => p.links.filter((l) => it.linkIds.includes(l.id) && it.kinds.includes('personal'));
  const save = async () => {
    const rs = parseRefs(draft, p.books).filter((r) => r.c1 != null);
    if (!rs.length) return setErr('성구를 알아보지 못했습니다 (예: 롬 5:8, 사 53:5-6)');
    const from: ScriptureRange = { book: p.book, c1: p.chapter, v1: p.verse, c2: p.chapter, v2: p.verse };
    const known = new Set(p.items.filter((x) => x.kinds.includes('personal')).map((x) => label(x.range)));
    const to = rs.filter((r) => !known.has(label(r)));
    if (!to.length) return setErr('이미 개인 관주로 등록된 성구입니다');
    const now = new Date().toISOString();
    await putLink({ id: `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, from, to, relation: 'personal', reason: reason.trim() || undefined, createdAt: now, updatedAt: now });
    setDraft('');
    setReason('');
    setErr('');
    setAdding(false);
  };
  /** 개인 관주 빼기 — 그 연결 기록에서 이 성구만 뺀다 (연결 본문이 이것뿐이면 기록을 지운다). 공개 관주 자료는 그대로 */
  const remove = async (it: XrefItem) => {
    for (const l of personalOf(it)) {
      const rest = l.to.filter((t) => label(t) !== label(it.range));
      if (rest.length) await putLink({ ...l, to: rest, updatedAt: new Date().toISOString() });
      else await deleteLink(l.id);
    }
  };

  const mine = p.items.filter((x) => x.kinds.some((k) => k !== 'base'));
  const base = p.items.filter((x) => x.kinds.length === 1 && x.kinds[0] === 'base');
  const shownBase = all ? base : base.slice(0, Math.max(0, MAIN - Math.min(mine.length, MAIN / 2)));
  const row = (it: XrefItem) => {
    const k = `${it.range.book}.${it.range.c1}.${it.range.v1}-${it.range.v2}`;
    const open = preview?.key === k;
    return (
      <li key={k} className={`xr-row ${open ? 'open' : ''}`} data-xref={k} data-kinds={it.kinds.join(' ')}>
        <div className="xr-line">
          <button type="button" className="xr-ref" aria-expanded={open} onClick={() => void showPreview(it.range)} title="본문 미리보기">
            {label(it.range)}
          </button>
          {it.kinds
            .filter((x) => x !== 'base')
            .map((x) => (
              <span key={x} className={`xr-kind ${x}`}>
                {KIND_LABEL[x]}
              </span>
            ))}
          {it.reason && <span className="xr-reason">{it.reason}</span>}
          {it.kinds.includes('personal') && (
            <button type="button" className="xr-del" aria-label={`개인 관주 ${label(it.range)} 빼기`} title="개인 관주 빼기" onClick={() => void remove(it)}>
              ×
            </button>
          )}
        </div>
        {open && (
          <div className="xr-preview" role="region" aria-label={`${label(it.range)} 본문`}>
            <p>{preview?.text ?? '불러오는 중…'}</p>
            <div className="xr-preview-act">
              <button type="button" className="sm-btn primary" data-testid="xref-go" onClick={() => p.onGo(it.range)}>
                이 본문으로 이동
              </button>
              {it.noteIds.slice(0, 1).map((id) => (
                <button key={id} type="button" className="sm-btn" onClick={() => p.onOpenNote?.(id)}>
                  연구 노트 열기
                </button>
              ))}
            </div>
          </div>
        )}
      </li>
    );
  };

  return createPortal(
    <div
      ref={ref}
      className={`xref-pop ${pos?.above ? 'above' : ''}`}
      role="dialog"
      aria-label={`${here} 관주`}
      tabIndex={-1}
      data-testid="xref-pop"
      style={pos ? { top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxH } : { top: -9999, left: -9999 }}
    >
      <header className="xr-head">
        <b>{here}</b>
        <span className="xr-count">관주 {p.items.length}</span>
        <span className="xr-spacer" />
        <button type="button" className="xr-close" aria-label="관주 닫기" onClick={p.onClose}>
          ×
        </button>
      </header>
      <div className="xr-body">
        {mine.length > 0 && (
          <>
            <p className="xr-sub">내 관주 · 연구에서 발견</p>
            <ul className="xr-list">{mine.map(row)}</ul>
          </>
        )}
        {base.length > 0 && (
          <>
            <p className="xr-sub">{all ? `전체 관주 ${base.length}` : '주요 관주'}</p>
            <ul className="xr-list">{shownBase.map(row)}</ul>
            {base.length > shownBase.length && (
              <button type="button" className="xr-more link-btn" data-testid="xref-all" onClick={() => setAll(true)}>
                전체 관주 보기 ({base.length})
              </button>
            )}
          </>
        )}
        {!p.items.length && <p className="xr-empty">이 구절의 관주가 없습니다.</p>}
        {adding ? (
          <div className="xr-add">
            <input
              className="rx-search"
              value={draft}
              autoFocus
              placeholder="성구 (예: 롬 5:8; 사 53:5-6)"
              aria-label="개인 관주 성구"
              onChange={(e) => (setDraft(e.target.value), setErr(''))}
              onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && void save()}
            />
            <input className="rx-search" value={reason} placeholder="연결 이유 (선택)" aria-label="연결 이유" onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && void save()} />
            {err && (
              <p className="xr-err" role="alert">
                {err}
              </p>
            )}
            <div className="xr-preview-act">
              <button type="button" className="sm-btn primary" data-testid="xref-save" onClick={() => void save()}>
                관주 추가
              </button>
              <button type="button" className="sm-btn" onClick={() => (setAdding(false), setErr(''))}>
                취소
              </button>
            </div>
          </div>
        ) : (
          <div className="xr-foot">
            <button type="button" className="link-btn" data-testid="xref-add" onClick={() => setAdding(true)}>
              + 개인 관주 추가
            </button>
            {p.onExplore && (
              <button type="button" className="link-btn" onClick={p.onExplore}>
                탐구에서 자세히
              </button>
            )}
          </div>
        )}
        {meta && (
          <p className="xr-credit">
            관주: <a href={meta.source} target="_blank" rel="noopener noreferrer">CrossReferences.org</a> ·{' '}
            <a href={meta.licenseUrl} target="_blank" rel="noopener noreferrer">
              {meta.license}
            </a>
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
