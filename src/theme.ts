/**
 * 읽기 테마 — 기기마다 따로 쓰는 화면 설정 (동기화 · 백업 대상 아님).
 * 저장: 기존 표시 설정(settings.theme, IndexedDB) + 첫 화면 깜빡임을 막는 사본(localStorage, index.html 이 그리기 전에 적용).
 * 색 체계는 src/styles/themes.css. 종이 = 원래 화면(테마를 고르지 않은 기존 사용자 그대로).
 */
export type ReadingTheme = 'white' | 'paper' | 'sepia' | 'sage' | 'dark';

export const THEMES: readonly { id: ReadingTheme; name: string; bg: string; ink: string; pen: string; hint: string }[] = [
  { id: 'white', name: '기본', bg: '#FFFFFF', ink: '#1F1D1B', pen: '#B83232', hint: '깨끗한 흰색' },
  { id: 'paper', name: '종이', bg: '#FBF7EE', ink: '#2A2520', pen: '#B83232', hint: '따뜻한 종이 성경' },
  { id: 'sepia', name: '세피아', bg: '#EDE0CA', ink: '#2B2116', pen: '#A22C2C', hint: '고전적인 주석책' },
  { id: 'sage', name: '세이지', bg: '#E4EBE2', ink: '#1D2620', pen: '#B83232', hint: '차분한 연녹색' },
  { id: 'dark', name: '다크', bg: '#181818', ink: '#E6E1D8', pen: '#D78A8A', hint: '야간 독서' },
];
export const DEFAULT_THEME: ReadingTheme = 'paper';
const KEY = 'biblenote:theme';
/** 휴대폰 주소창 · 상태 표시줄 색 (종이는 원래 값) */
const META: Record<ReadingTheme, string> = { white: '#FFFFFF', paper: '#FBF8F1', sepia: '#EDE0CA', sage: '#E4EBE2', dark: '#181818' };

export const isTheme = (v: unknown): v is ReadingTheme => typeof v === 'string' && v in META;

/** 이 기기의 테마: 표시 설정(IndexedDB) → 없으면 사본(localStorage, 저장 직후 새로고침한 경우) → 종이 */
export function deviceTheme(saved: unknown): ReadingTheme {
  if (isTheme(saved)) return saved;
  try {
    const t = localStorage.getItem(KEY);
    if (isTheme(t)) return t;
  } catch {
    /* 저장소 없음 */
  }
  return DEFAULT_THEME;
}

export function applyTheme(t: ReadingTheme) {
  const root = document.documentElement;
  if (root.dataset.theme !== t) root.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META[t]);
  try {
    if (localStorage.getItem(KEY) !== t) localStorage.setItem(KEY, t);
  } catch {
    /* 저장소를 못 쓰는 브라우저: 이번 실행에만 적용 (설정 자체는 IndexedDB 에 있음) */
  }
}
