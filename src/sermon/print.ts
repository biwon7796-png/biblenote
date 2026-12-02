/**
 * 설교 원고 인쇄 설정 — 용지·글꼴·크기·간격·여백·방향·색 (화면 미리보기와 실제 인쇄 @page 가 같은 값을 쓴다).
 * 인쇄는 원고를 읽기만 한다 — 설교 기록은 바뀌지 않는다.
 */
export type SermonPaper = 'A4' | 'B5' | 'B5JIS' | 'A5';
export const PAPERS: Record<SermonPaper, { label: string; w: number; h: number }> = {
  A4: { label: 'A4 (210 × 297mm)', w: 210, h: 297 },
  B5: { label: 'B5 ISO (176 × 250mm)', w: 176, h: 250 },
  B5JIS: { label: 'B5 JIS (182 × 257mm)', w: 182, h: 257 },
  A5: { label: 'A5 (148 × 210mm)', w: 148, h: 210 },
};
export type SermonFont = 'serif' | 'myeongjo' | 'sans' | 'pretendard';
export const SP_FONTS: Record<SermonFont, { label: string; stack: string; lazy?: string }> = {
  serif: { label: '본명조 (Noto Serif KR)', stack: "'Noto Serif KR', 'Nanum Myeongjo', 'AppleMyungjo', 'Batang', serif" },
  myeongjo: { label: '나눔명조', stack: "'Nanum Myeongjo', 'Noto Serif KR', serif", lazy: 'nanum-myeongjo' },
  sans: { label: '본고딕 (Noto Sans KR)', stack: "'Noto Sans KR Variable', 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif", lazy: 'noto-sans' },
  pretendard: { label: '프리텐다드', stack: "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', sans-serif", lazy: 'pretendard' },
};
/**
 * 히브리어 · 헬라어 · 학술 음역은 전용 글꼴로 — 화면(rich.css 의 --orig)과 같은 순서로 맨 앞에 둔다.
 * 각 글꼴은 unicode-range 로 그 글자에만 쓰이므로(orig-fonts.css) 한글 · 기본 라틴은 고른 인쇄 글꼴 그대로.
 * (예전에는 본문 글꼴 뒤에 두어, 본문 글꼴에 일부 헬라 글자가 있으면 한 낱말 안에서 글꼴이 섞였다)
 */
export const LANG_FALLBACK = "'Noto Serif Hebrew', 'Gentium Book Plus'";

export interface SermonPrintPrefs {
  paper: SermonPaper;
  orient: 'portrait' | 'landscape';
  font: SermonFont;
  /** 본문 글자 크기 (pt) */
  size: number;
  /** 줄 간격 (%) */
  lh: number;
  /** 문단 간격 (줄 높이의 배수, em) */
  para: number;
  /** 여백 (mm) */
  margin: { t: number; r: number; b: number; l: number };
  color: boolean;
  showTitle: boolean;
  showRefs: boolean;
  showDate: boolean;
  pageNum: boolean;
}
export interface SermonPrintOpts extends SermonPrintPrefs {
  part: 'manuscript' | 'outline' | 'both';
  materials: boolean;
  /** 원고 속 연구 참조 카드 */
  refs: boolean;
}

export const PRESETS: { key: string; label: string; note: string; prefs: SermonPrintPrefs }[] = [
  {
    key: 'normal',
    label: '일반 설교 원고',
    note: 'A4 · 12pt · 줄 간격 160%',
    prefs: { paper: 'A4', orient: 'portrait', font: 'serif', size: 12, lh: 160, para: 0.6, margin: { t: 22, r: 20, b: 22, l: 22 }, color: true, showTitle: true, showRefs: true, showDate: true, pageNum: true },
  },
  {
    key: 'pulpit-b5',
    label: 'B5 강단용',
    note: 'B5 JIS · 16pt · 줄 간격 180%',
    prefs: { paper: 'B5JIS', orient: 'portrait', font: 'serif', size: 16, lh: 180, para: 0.7, margin: { t: 16, r: 16, b: 18, l: 18 }, color: true, showTitle: true, showRefs: true, showDate: false, pageNum: true },
  },
  {
    key: 'large',
    label: '큰 글씨 강단용',
    note: 'A4 · 20pt · 줄 간격 180%',
    prefs: { paper: 'A4', orient: 'portrait', font: 'sans', size: 20, lh: 180, para: 0.7, margin: { t: 18, r: 18, b: 20, l: 20 }, color: false, showTitle: true, showRefs: true, showDate: false, pageNum: true },
  },
];
export const DEFAULT_PREFS: SermonPrintPrefs = PRESETS[0].prefs;
/** 어느 프리셋과 같은지 (사용자가 바꾸면 ‘사용자 지정’) */
export const presetOf = (p: SermonPrintPrefs) => PRESETS.find((x) => JSON.stringify(x.prefs) === JSON.stringify(pick(p)))?.key ?? null;

const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
/** 저장된 값을 안전하게 (모르는 값은 기본값으로) */
export function pick(x: Partial<SermonPrintPrefs> | undefined): SermonPrintPrefs {
  const d = DEFAULT_PREFS;
  const v = x ?? {};
  const m = v.margin ?? d.margin;
  return {
    paper: v.paper && v.paper in PAPERS ? v.paper : d.paper,
    orient: v.orient === 'landscape' ? 'landscape' : 'portrait',
    font: v.font && v.font in SP_FONTS ? v.font : d.font,
    size: clamp(v.size, 8, 40, d.size),
    lh: clamp(v.lh, 100, 300, d.lh),
    para: clamp(v.para, 0, 3, d.para),
    margin: { t: clamp(m.t, 5, 50, d.margin.t), r: clamp(m.r, 5, 50, d.margin.r), b: clamp(m.b, 5, 50, d.margin.b), l: clamp(m.l, 5, 50, d.margin.l) },
    color: v.color ?? d.color,
    showTitle: v.showTitle ?? d.showTitle,
    showRefs: v.showRefs ?? d.showRefs,
    showDate: v.showDate ?? d.showDate,
    pageNum: v.pageNum ?? d.pageNum,
  };
}
/** 용지 크기 (방향 반영, mm) */
export function pageSize(p: SermonPrintPrefs) {
  const { w, h } = PAPERS[p.paper];
  return p.orient === 'landscape' ? { w: h, h: w } : { w, h };
}
/** 실제 인쇄 @page 규칙 */
export function sermonPageCss(p: SermonPrintPrefs) {
  const { w, h } = pageSize(p);
  const m = p.margin;
  const num = p.pageNum ? `@bottom-center { content: counter(page) " / " counter(pages); font-family: 'Noto Serif KR', serif; font-size: 8pt; color: ${p.color ? '#8a8174' : '#000'}; }` : '';
  return `@page { size: ${w}mm ${h}mm; margin: ${m.t}mm ${m.r}mm ${m.b}mm ${m.l}mm; ${num} }`;
}
/** 문서에 쓰는 CSS 변수 */
export function docVars(p: SermonPrintPrefs): Record<string, string> {
  return {
    '--sp-font': `${LANG_FALLBACK}, ${SP_FONTS[p.font].stack}`,
    '--sp-size': `${p.size}pt`,
    '--sp-lh': String(p.lh / 100),
    '--sp-para': `${p.para}em`,
  };
}
