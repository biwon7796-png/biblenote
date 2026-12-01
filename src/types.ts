/** 성경 본문(읽기 전용 정적 데이터) */
export interface TranslationIndex {
  id: string;
  name: string;
  /** 정식 이름 (예: 성경전서 개역한글판) */
  fullName?: string;
  /** 화면·인쇄에 표시할 출처 (예: 성경전서 개역한글판 © 대한성서공회 1961) */
  copyright?: string;
  rights?: string;
  notice: string;
  /** 'book' = 권별 파일(<BOOK>.json), 'chapter'(기본) = 장별 파일(<BOOK>-<ch>.json) */
  layout?: 'book' | 'chapter';
  verification?: {
    books: number;
    chapters: number;
    verses: number;
    psalmSuperscriptions?: number;
    proofreadingPending?: number;
    status: string;
  };
  books: { id: string; name: string; short: string; testament: 'OT' | 'NT'; chapters: number[] }[];
}
export interface ChapterText {
  book: string;
  chapter: number;
  superscription?: string;
  verses: { v: number; t: string }[];
}
export interface BookText {
  book: string;
  chapters: Omit<ChapterText, 'book'>[];
}
export interface ChapterRef {
  translationId: string;
  book: string;
  chapter: number;
}

/** 사용자 데이터(IndexedDB) — 본문 데이터와 완전히 분리 */
interface Record_ extends ChapterRef {
  id: string;
  /** `${translationId}:${book}:${chapter}` — 장 단위 조회용 인덱스 */
  chapterKey: string;
  createdAt: string;
  updatedAt: string;
}
export interface Underline extends Record_ {
  verse: number;
  /** 절 본문 안의 문자 위치 [start, end) */
  start: number;
  end: number;
  /** 밑줄 그은 원문 — 본문 교체 시 위치 검증용 */
  quote: string;
  color: string;
  /**
   * 표시 종류. 없으면 밑줄(예전 기록 포함), 'highlight' 면 형광펜(배경 강조).
   * 형광펜도 같은 underlines 저장소에 둔다 → IndexedDB·백업 스키마를 바꾸지 않고, 예전 기록은 그대로 밑줄로 읽힌다.
   */
  kind?: 'highlight';
}
export interface VerseNote extends Record_ {
  verse: number;
  underlineId: string | null;
  text: string;
  color: string;
  order: number;
}
export interface StudyNote extends Record_ {
  title: string;
  /** 일반 텍스트 본문 — 예전 버전 앱·인쇄 대체·빈 노트 판정용. 서식 노트에서도 항상 함께 저장한다. */
  body: string;
  /**
   * 서식 있는 본문(정제된 HTML 조각, editor/format.ts 허용 목록). 없으면 body 가 곧 내용(예전 노트).
   * 선택 필드라 IndexedDB·백업 스키마 버전을 바꾸지 않는다 — 예전 앱은 이 필드를 무시하고 body 를 읽는다.
   */
  rich?: string;
  order: number;
}

export interface Settings {
  fontSize: number;
  lineHeight: number;
  /** 마지막으로 고른 밑줄 색 (다음 밑줄에 그대로 쓰임) */
  underlineColor: string;
  /** 마지막으로 고른 형광펜 색 */
  highlightColor: string;
  noteColor: string;
  showStudyPanel: boolean;
  collapsedVerses: string[];
  last: (ChapterRef & { scrollY: number }) | null;
}

export const PENS = [
  { hex: '#B83232', name: '빨강' },
  { hex: '#305EA8', name: '파랑' },
  { hex: '#34734D', name: '초록' },
  { hex: '#333333', name: '검정' },
] as const;

/** 본문 형광펜 — 활자를 가리지 않는 옅은 색 (미색 지면 위에서 본문 대비 7:1 이상 유지) */
export const HIGHLIGHT_PENS = [
  { hex: '#FBE7A1', name: '노랑' },
  { hex: '#D9EDBF', name: '연두' },
  { hex: '#CDE5F4', name: '하늘' },
  { hex: '#F7D4DD', name: '분홍' },
  { hex: '#FADCBC', name: '주황' },
  { hex: '#E4D8F2', name: '보라' },
] as const;

export const DEFAULT_SETTINGS: Settings = {
  fontSize: 21,
  lineHeight: 1.9,
  underlineColor: PENS[0].hex,
  highlightColor: HIGHLIGHT_PENS[0].hex,
  noteColor: PENS[0].hex,
  showStudyPanel: true,
  collapsedVerses: [],
  last: null,
};

export const chapterKey = (r: ChapterRef) => `${r.translationId}:${r.book}:${r.chapter}`;
