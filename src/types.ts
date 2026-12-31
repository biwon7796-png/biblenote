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
  /**
   * 연결된 성경 절 (같은 번역본). 여러 절·비연속·다른 장도 가능. 없으면 장 단위 연구(예전 노트 포함 — 범위를 추정하지 않는다).
   * 연결은 노트의 고유 id 로 이루어지며, 화면의 연구 번호는 표시용으로 그때그때 계산한다.
   */
  refs?: VerseRef[];
  /** 연구 식별 색 (RESEARCH_COLORS 의 hex). 밑줄·형광펜 색과 별개 */
  color?: string;
  tags?: string[];
  /** 연구 서재에서 발췌해 온 원문의 출처 (원문 인용 기록 — 노트의 개인 해설과 별개). 선택 필드 */
  sources?: StudySource[];
}
/** 발췌 출처: 원본 자료 ID·서지·쪽·발췌문·시각 — 원본이 바뀌거나 지워져도 이 기록은 그대로 */
export interface StudySource {
  resourceId: string;
  title: string;
  author?: string;
  edition?: string;
  publisher?: string;
  year?: string;
  /** PDF 파일 쪽 */
  page?: number;
  /** 인쇄된 책의 쪽 */
  printed?: string;
  /** 단락·장 제목 등 원본 안의 위치 */
  locator?: string;
  text: string;
  at: string;
}
/** 성경 절 참조 — 기존 권 ID(GEN 등)·장·절 체계 그대로 */
export interface VerseRef {
  book: string;
  chapter: number;
  verse: number;
}

export type ViewMode = 'read' | 'study' | 'annotate' | 'sermon';
/** 화면 표시 설정 (데이터와 무관, 순수 읽기와 별개로 저장) */
export interface DisplaySettings {
  underline: boolean;
  highlight: boolean;
  notes: boolean;
  studyNumbers: boolean;
  brackets: boolean;
  /** 본문 관주 표시 (BN-PCR-001). 예전 설정에는 없으므로 없으면 켜짐 */
  xrefs?: boolean;
}

export interface Settings {
  /** 읽기·주석 화면의 검증된 조판 선택. 기존 설정 저장소에 선택값만 더한다. */
  editorialDesign?: { read: 'PA-BS-18' | 'classic'; study: 'PA-BS-18' | 'classic' };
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
  /** 마지막으로 쓴 보기 모드 */
  viewMode: ViewMode;
  /** 성경 읽기 모드의 순수 읽기 (모든 개인·연구 표시를 숨김 — 데이터는 그대로) */
  pureReading: boolean;
  display: DisplaySettings;
  /** 연구 모드 패널 너비(px)·접힘 */
  panels: { list: number; editor: number; listOpen: boolean; editorOpen: boolean; /** 연구 정보 패널 너비·펼침 (넓은 화면) — 없으면 기본 너비·닫힘 */ ctx?: number; ctxOpen?: boolean };
  /** 설교 준비 모드: 열려 있던 설교와 패널(목록·작업실) 너비·접힘 */
  activeSermonId: string | null;
  /** 성경 읽기 배치 (데스크톱 읽기 모드) — scroll(1단 · 기본) · c2 · c3 · fit(한 장 맞춤) */
  readLayout?: 'scroll' | 'c2' | 'c3' | 'fit';
  sermonPanels: {
    list: number;
    work: number;
    listOpen: boolean;
    /** 작성 화면 구성 — three(자료·성경·작성) · two(성경·작성) · refs(자료·작성) · focus(작성만). 없으면 three */
    view?: 'three' | 'two' | 'refs' | 'focus';
    /** 집중 보기 전 구성 (집중을 끝내면 돌아갈 곳) */
    prev?: 'three' | 'two' | 'refs';
    /** 왼쪽 자료 패널에 펼친 것 — 설교 목록 · 자료함 · 개요 */
    ref?: 'list' | 'studies' | 'study' | 'materials' | 'outline';
  };
  /** 주석 모드 표시: all · personal(개인 연구만) · library(서재 자료만) · none · type:<유형> · res:<자료 id> */
  annotFilter: string;
  /** 연구 모드 오른쪽 패널 탭 */
  rightTab: 'mine' | 'library';
  /** 사용 안내: 처음 여는 화면에서 자동으로 보기 · 이미 본 안내 */
  guide: { auto: boolean; seen: string[] };
  /** 마지막으로 쓴 설교 인쇄 설정 (용지·글꼴·크기·간격·여백·방향·색·표시) — 없으면 ‘일반 설교 원고’ 프리셋 */
  sermonPrint?: Record<string, unknown>;
  /** 말씀 듣기 설정 (음성·속도·절 번호·연속·반복·마지막 위치) — 없으면 기본값 */
  tts?: Record<string, unknown>;
  /** 단축키 안내 켜기 · 바꾼 단축키 (기기마다 따로). 없으면 기본값 */
  shortcuts?: { hints: boolean; keys: Record<string, string> };
  /** 읽기 테마 (기기마다 따로 — 동기화·백업하지 않음). 없으면 종이 = 원래 화면 */
  theme?: 'white' | 'paper' | 'sepia' | 'sage' | 'dark';
  /** 본문 위 문학 구조 제목 (성경문학지도): both = 대제목 + 소제목 · sub = 소제목만 · none = 본문만. 없으면 both */
  literaryHeadings?: 'both' | 'sub' | 'none';
  /**
   * 주석 모드 연구 작업실 (BN-COMMENTARY-WORKSPACE-01) — 이 기기의 화면 설정만. 연구 자료와 무관하며 동기화 · 백업하지 않는다.
   * 없으면 기본값 (데스크톱 · 태블릿 = 작업실, 휴대폰 = 기존 인라인 주석).
   */
  annotWs?: AnnotWorkspacePrefs;
}
export type AnnotWsTab = 'personal' | 'core' | 'deep';
export interface AnnotWorkspacePrefs {
  /** 넓은 화면(768px 이상)의 주석 보기: 작업실 또는 기존 인라인 */
  wide?: 'workspace' | 'inline';
  /** 휴대폰의 주석 보기 */
  phone?: 'workspace' | 'inline';
  /** 가운데(주석·연구) · 오른쪽(연구 연결) 패널 너비(px) */
  center?: number;
  right?: number;
  /** 오른쪽 연구 연결 패널 펼침 */
  rightOpen?: boolean;
  /** 마지막 탭 */
  tab?: AnnotWsTab;
  /** 연구 원고 글자 크기(px) */
  readerFs?: number;
  /** 접어 둔 연결 영역 */
  folded?: string[];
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
  editorialDesign: { read: 'PA-BS-18', study: 'PA-BS-18' },
  fontSize: 21,
  lineHeight: 1.9,
  underlineColor: PENS[0].hex,
  highlightColor: HIGHLIGHT_PENS[0].hex,
  noteColor: PENS[0].hex,
  showStudyPanel: true,
  collapsedVerses: [],
  last: null,
  viewMode: 'read',
  pureReading: false,
  display: { underline: true, highlight: true, notes: true, studyNumbers: true, brackets: true, xrefs: true },
  panels: { list: 0, editor: 0, listOpen: true, editorOpen: true },
  activeSermonId: null,
  sermonPanels: { list: 0, work: 0, listOpen: true },
  annotFilter: 'all',
  rightTab: 'mine',
  guide: { auto: true, seen: [] },
};

/**
 * 연구 식별 색. `hex` 는 저장되는 색 ID(예전 파스텔 값 — 바꾸지 않는다: 기존 노트 · 백업 · 동기화 호환),
 * `paint` 는 화면에 칠하는 색(선명한 기준색). 화면은 이 기준색 하나에서 강도만 달리해 쓴다 (research.css):
 * 색 고르기 단추 = 기준색 그대로, 본문 강조 배경 = 연하게, 괄호 · 연결선 · 연결점 · 왼쪽 막대 = 중간.
 * 색만으로 구별하지 않도록 연구 번호는 그대로 둔다.
 */
export const RESEARCH_COLORS = [
  { hex: '#8DB0DC', paint: '#3978C5', name: '파랑' },
  { hex: '#9BC88E', paint: '#32965D', name: '초록' },
  { hex: '#B39CD9', paint: '#8957C7', name: '보라' },
  { hex: '#E3AE78', paint: '#D98232', name: '주황' },
  { hex: '#D896A6', paint: '#CE5276', name: '장미' },
  { hex: '#7FBDB4', paint: '#218F95', name: '청록' },
  { hex: '#D2BA62', paint: '#C5A02E', name: '금색' },
  { hex: '#98A4BE', paint: '#64748B', name: '회청' },
] as const;

export const chapterKey = (r: ChapterRef) => `${r.translationId}:${r.book}:${r.chapter}`;
