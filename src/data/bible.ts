import type { BookText, ChapterRef, ChapterText, TranslationIndex } from '../types';

/**
 * 성경 본문 소스. 각 번역본은 public/bible/<id>/ 아래 정적 JSON 으로 제공된다.
 *   index.json   — 번역본 정보(이름·출처·검증 상태)와 권·장 목차
 *   <BOOK>.json  — 권 본문 (layout: 'book')   /  <BOOK>-<ch>.json — 장 본문 (layout: 'chapter')
 * 본문은 읽기 전용이며, 사용자 필기(IndexedDB)는 translationId 로만 본문을 가리킨다.
 * 새 번역본(예: 이용 허락을 받은 개역개정)은 폴더를 추가하고 TRANSLATIONS 에 등록하면 된다.
 */
export const TRANSLATIONS = ['krv'] as const;
export const DEFAULT_TRANSLATION = 'krv';
/** 시제품 샘플 본문 → 개역한글 로 옮겨진 번역본 ID */
export const LEGACY_TRANSLATIONS: Record<string, string> = { 'krv-sample': 'krv' };

const base = `${import.meta.env.BASE_URL}bible`;
const cache = new Map<string, Promise<unknown>>();
function getJSON<T>(url: string): Promise<T> {
  if (!cache.has(url)) {
    cache.set(
      url,
      fetch(url).then((r) => {
        if (!r.ok) throw new Error(`${url}: ${r.status}`);
        return r.json();
      }),
    );
  }
  return cache.get(url) as Promise<T>;
}

export const loadIndex = (translationId: string) => getJSON<TranslationIndex>(`${base}/${translationId}/index.json`);
export async function loadChapter(r: ChapterRef): Promise<ChapterText> {
  const index = await loadIndex(r.translationId);
  if (index.layout !== 'book') return getJSON<ChapterText>(`${base}/${r.translationId}/${r.book}-${r.chapter}.json`);
  const book = await getJSON<BookText>(`${base}/${r.translationId}/${r.book}.json`);
  const ch = book.chapters.find((c) => c.chapter === r.chapter);
  if (!ch) throw new Error(`${r.book} ${r.chapter}장 없음`);
  return { book: r.book, ...ch };
}

/** 목차 순서대로 펼친 장 목록 (이전/다음 장 이동용) */
export function flatChapters(index: TranslationIndex): ChapterRef[] {
  return index.books.flatMap((b) => b.chapters.map((chapter) => ({ translationId: index.id, book: b.id, chapter })));
}
export function bookName(index: TranslationIndex | null, book: string) {
  return index?.books.find((b) => b.id === book)?.name ?? book;
}
export function chapterLabel(index: TranslationIndex | null, r: ChapterRef) {
  return `${bookName(index, r.book)} ${r.chapter}${r.book === 'PSA' ? '편' : '장'}`;
}
