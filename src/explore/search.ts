/**
 * 오프라인 성구 검색 — 앱에 이미 있는 개역한글판 본문(정적 JSON, 오프라인 사전 캐시)만 쓴다. 외부 서버 없음.
 * 개역한글판 저작재산권 보호기간 만료(대한성서공회) — 기존 앱이 표시하는 범위 그대로 검색에 쓴다.
 */
import { loadChapter, loadIndex } from '../data/bible';
import type { TranslationIndex } from '../types';

export interface VerseHit {
  book: string;
  chapter: number;
  verse: number;
  text: string;
  /** 강조할 [시작, 끝) 위치 (원문 기준) */
  marks: [number, number][];
}
interface Row {
  book: string;
  chapter: number;
  verse: number;
  text: string;
  /** 띄어쓰기를 뺀 소문자 본문과 원문 위치 대응 */
  flat: string;
  pos: number[];
}
let rows: Row[] | null = null;
let loading: Promise<Row[]> | null = null;

/** 전체 본문 색인 (처음 한 번 — 이미 받은 권 파일을 재사용, 오프라인에서도 사전 캐시에서) */
export function loadRows(translationId: string): Promise<Row[]> {
  if (rows) return Promise.resolve(rows);
  loading ??= (async () => {
    const index = await loadIndex(translationId);
    const out: Row[] = [];
    for (const b of index.books)
      for (const c of b.chapters) {
        const ch = await loadChapter({ translationId, book: b.id, chapter: c });
        for (const v of ch.verses) {
          const pos: number[] = [];
          let flat = '';
          for (let i = 0; i < v.t.length; i++) if (!/\s/.test(v.t[i])) (flat += v.t[i].toLowerCase(), pos.push(i));
          out.push({ book: b.id, chapter: c, verse: v.v, text: v.t, flat, pos });
        }
      }
    rows = out;
    return out;
  })();
  return loading;
}

export interface Query {
  /** 모두 들어 있어야 하는 낱말 (띄어쓰기 무시) */
  terms: string[];
  /** 따옴표로 묶은 문장 — 띄어쓰기까지 그대로 */
  phrases: string[];
}
export function parseQuery(q: string): Query {
  const phrases: string[] = [];
  const rest = q.replace(/["“”]([^"“”]+)["“”]/g, (_, p: string) => (phrases.push(p.trim()), ' '));
  const terms = rest.split(/\s+/).map((t) => t.trim()).filter(Boolean);
  return { terms, phrases: phrases.filter(Boolean) };
}

export type Scope = { kind: 'all' } | { kind: 'OT' } | { kind: 'NT' } | { kind: 'book'; book: string };

/** 띄어쓰기 무시 · 여러 낱말(AND) · 따옴표 문장 */
export async function searchText(translationId: string, index: TranslationIndex, q: string, scope: Scope, opts: { strictSpacing?: boolean } = {}): Promise<{ hits: VerseHit[]; total: number; ms: number }> {
  const t0 = performance.now();
  const all = await loadRows(translationId);
  const { terms, phrases } = parseQuery(q);
  if (!terms.length && !phrases.length) return { hits: [], total: 0, ms: 0 };
  const testament = new Map(index.books.map((b) => [b.id, b.testament]));
  const inScope = (r: Row) => scope.kind === 'all' || (scope.kind === 'book' ? r.book === scope.book : testament.get(r.book) === scope.kind);
  const flatTerms = terms.map((t) => t.toLowerCase().replace(/\s+/g, ''));
  const hits: VerseHit[] = [];
  for (const r of all) {
    if (!inScope(r)) continue;
    const marks: [number, number][] = [];
    let ok = true;
    for (const t of flatTerms) {
      if (opts.strictSpacing) {
        const at = r.text.toLowerCase().indexOf(t);
        if (at < 0) {
          ok = false;
          break;
        }
        marks.push([at, at + t.length]);
        continue;
      }
      let at = r.flat.indexOf(t);
      if (at < 0) {
        ok = false;
        break;
      }
      while (at >= 0) {
        marks.push([r.pos[at], r.pos[at + t.length - 1] + 1]);
        at = r.flat.indexOf(t, at + t.length);
      }
    }
    if (!ok) continue;
    for (const ph of phrases) {
      const at = r.text.indexOf(ph);
      if (at < 0) {
        ok = false;
        break;
      }
      marks.push([at, at + ph.length]);
    }
    if (!ok) continue;
    hits.push({ book: r.book, chapter: r.chapter, verse: r.verse, text: r.text, marks: merge(marks) });
  }
  return { hits, total: hits.length, ms: Math.round(performance.now() - t0) };
}
function merge(ms: [number, number][]) {
  const s = [...ms].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const m of s) {
    const last = out[out.length - 1];
    if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
    else out.push([...m]);
  }
  return out;
}

/** 주소로 찾은 절들 (창 22:1–5 · 요한복음 3장 · 롬 8:28) */
export async function versesForRange(translationId: string, r: { book: string; c1?: number; v1?: number; c2?: number; v2?: number }, index: TranslationIndex, limit = 200): Promise<VerseHit[]> {
  const book = index.books.find((b) => b.id === r.book);
  if (!book) return [];
  const c1 = r.c1 ?? 1;
  const c2 = r.c2 ?? (r.c1 == null ? Math.min(book.chapters[book.chapters.length - 1], c1) : c1);
  const out: VerseHit[] = [];
  for (let c = c1; c <= c2 && out.length < limit; c++) {
    if (!book.chapters.includes(c)) continue;
    const ch = await loadChapter({ translationId, book: r.book, chapter: c });
    for (const v of ch.verses) {
      if (c === c1 && r.v1 != null && v.v < r.v1) continue;
      const end = c === c2 ? (r.v2 ?? (r.c2 == null ? r.v1 : undefined)) : undefined;
      if (end != null && v.v > end) continue;
      out.push({ book: r.book, chapter: c, verse: v.v, text: v.t, marks: [] });
      if (out.length >= limit) break;
    }
  }
  return out;
}
