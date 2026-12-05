/**
 * 연구 노트 ↔ 성경 절 연결 계산 (순수 함수).
 * 연결은 노트의 고유 id 와 절 참조(권·장·절)로만 이루어진다. 화면의 연구 번호는 표시용으로 매번 계산한다.
 */
import { chapterKey, RESEARCH_COLORS, type ChapterRef, type StudyNote, type TranslationIndex, type VerseRef } from '../types';

export const refKey = (r: VerseRef) => `${r.book}:${r.chapter}:${r.verse}`;
const bookOrder = (index: TranslationIndex | null, book: string) => index?.books.findIndex((b) => b.id === book) ?? 0;

/** 정렬 + 중복 제거 */
export function normalizeRefs(refs: VerseRef[], index: TranslationIndex | null = null): VerseRef[] {
  const seen = new Set<string>();
  return refs
    .filter((r) => r && typeof r.book === 'string' && Number.isInteger(r.chapter) && Number.isInteger(r.verse) && r.chapter > 0 && r.verse > 0)
    .filter((r) => (seen.has(refKey(r)) ? false : (seen.add(refKey(r)), true)))
    .map((r) => ({ book: r.book, chapter: r.chapter, verse: r.verse }))
    .sort((a, b) => bookOrder(index, a.book) - bookOrder(index, b.book) || a.chapter - b.chapter || a.verse - b.verse);
}

/** 연속 구간: [시작절, 끝절] 목록 */
export function verseRuns(verses: number[]): [number, number][] {
  const v = [...new Set(verses)].sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (const n of v) {
    const last = out[out.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
  }
  return out;
}
const runsText = (verses: number[]) => verseRuns(verses).map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ');

/**
 * 범위 표기: 2,3,4 → 렘 18:2–4 · 2,4,7 → 렘 18:2, 4, 7 · 2,3,4,8,9 → 렘 18:2–4, 8–9
 * 여러 장: 창 1:1–3; 2:4 · 여러 권: 창 1:1; 출 3:14
 */
export function formatRefs(refs: VerseRef[] | undefined, index: TranslationIndex | null, home?: Pick<ChapterRef, 'book' | 'chapter'>): string {
  const short = (book: string) => index?.books.find((b) => b.id === book)?.short ?? book;
  if (!refs?.length) {
    if (!home) return '';
    return `${short(home.book)} ${home.chapter}${home.book === 'PSA' ? '편' : '장'}`;
  }
  const parts: string[] = [];
  let lastBook = '';
  const groups = new Map<string, { book: string; chapter: number; verses: number[] }>();
  for (const r of normalizeRefs(refs, index)) {
    const k = `${r.book}:${r.chapter}`;
    if (!groups.has(k)) groups.set(k, { book: r.book, chapter: r.chapter, verses: [] });
    groups.get(k)!.verses.push(r.verse);
  }
  for (const g of groups.values()) {
    parts.push(`${g.book !== lastBook ? `${short(g.book)} ` : ''}${g.chapter}:${runsText(g.verses)}`);
    lastBook = g.book;
  }
  return parts.join('; ');
}

/** 이 장과 관계된 연구인가: 연결 절이 있으면 그 장, 없으면 노트의 장(장 단위 연구) */
export function inChapter(n: StudyNote, ref: ChapterRef): boolean {
  if (n.translationId !== ref.translationId) return false;
  if (n.refs?.length) return n.refs.some((r) => r.book === ref.book && r.chapter === ref.chapter);
  return n.chapterKey === chapterKey(ref);
}
/** 이 장에서 연결된 절 번호들 */
export const versesIn = (n: StudyNote, ref: Pick<ChapterRef, 'book' | 'chapter'>) =>
  (n.refs ?? []).filter((r) => r.book === ref.book && r.chapter === ref.chapter).map((r) => r.verse);

/** 장별 색인: 장 키 → 노트 id 목록 (전체 연구를 한 번 훑어 만든다) */
export function buildChapterIndex(all: StudyNote[]) {
  const m = new Map<string, Set<string>>();
  const add = (k: string, id: string) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(id);
  for (const n of all) {
    if (n.refs?.length) for (const r of n.refs) add(`${n.translationId}:${r.book}:${r.chapter}`, n.id);
    else add(n.chapterKey, n.id);
  }
  return m;
}

/**
 * 장 안의 연구 순서 = 표시 번호. 첫 연결 절 순, 같으면 작성 순. 장 단위 연구(절 연결 없음)는 뒤에.
 */
export function chapterOrder(notes: StudyNote[], ref: Pick<ChapterRef, 'book' | 'chapter'>): StudyNote[] {
  const first = (n: StudyNote) => {
    const v = versesIn(n, ref);
    return v.length ? Math.min(...v) : Number.MAX_SAFE_INTEGER;
  };
  return [...notes].sort((a, b) => first(a) - first(b) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** 새 연구의 색: 이 장에서 아직 안 쓴 색 중 첫째, 모두 쓰였으면 순환 */
export function pickColor(chapterNotes: StudyNote[]): string {
  const used = new Set(chapterNotes.map((n) => n.color));
  return RESEARCH_COLORS.find((c) => !used.has(c.hex))?.hex ?? RESEARCH_COLORS[chapterNotes.length % RESEARCH_COLORS.length].hex;
}
/** 저장된 색 ID → 화면에 칠할 기준색 (모르는 값은 그대로) */
export function paint(hex: string | undefined | null): string | undefined {
  if (!hex) return undefined;
  return RESEARCH_COLORS.find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.paint ?? hex;
}
/** 색이 없는 예전 노트도 화면에서는 일정한 색으로 (id 기준 — 저장은 하지 않음) */
export function colorOf(n: Pick<StudyNote, 'id' | 'color'>): string {
  if (n.color) return n.color;
  let h = 0;
  for (const ch of n.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return RESEARCH_COLORS[h % RESEARCH_COLORS.length].hex;
}

export const isEmptyStudy = (n: StudyNote) => !n.title.trim() && !n.body.trim() && !(n.tags?.length);

/** 화면의 연구 번호 표기: 01, 02 … (연결은 id, 번호는 표시용) */
export const numText = (n: number | null | undefined) => (n ? String(n).padStart(2, '0') : '');
