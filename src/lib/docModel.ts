/**
 * Binder 3단계 — Word · 인쇄(PDF) 공통 문서 모델.
 *
 * 새 변환기를 만들지 않는다: 자료별 문서는 Stage 2 의 mdExport(ideaDoc · studyDoc · libraryDoc · outlineDoc · linksDoc
 * · sermonDoc)를 target 'html' 로 불러 만들고, 구조 부분(개요 · 단위 · 자료 목록)은 기존 mdToHtml(marked) → sanitizeRich,
 * 서식 본문은 정제된 HTML 그대로(RICH_MARK 자리에) 넣는다. 이 HTML 하나를 인쇄 문서와 .docx 가 함께 쓴다.
 *
 * 자료에 없는 내용은 만들지 않는다. 자료 유형 · 출처 구분(AI · 개인 · 전문) · 원본 승인 표기는 고르기와 상관없이 항상 그대로 적는다.
 */
import { KEY_LABEL, RICH_MARK, type MdDocOut } from './mdExport';
import type { FmValue } from './markdown';

/** 문서 구성 — 사용자가 고르는 항목 (연구 제목 · 내용은 늘 포함) */
export interface DocInclude {
  /** 성경 본문 주소 · 관련 성구 */
  scripture: boolean;
  /** 성경 본문 글 (번역본 저작권 표기와 함께) */
  verseText: boolean;
  /** 날짜 (연구 날짜 · 작성 · 수정) */
  dates: boolean;
  /** 출처 · 저자 · 링크 */
  sources: boolean;
  tags: boolean;
  images: boolean;
  /** 설교 자료 (연구 자료 목록) */
  materials: boolean;
  /** 자료마다 새 쪽 */
  pageBreak: boolean;
}
export const DEFAULT_INCLUDE: DocInclude = { scripture: true, verseText: false, dates: true, sources: true, tags: true, images: true, materials: true, pageBreak: true };
export const INCLUDE_LABEL: Record<keyof DocInclude, string> = {
  scripture: '성경 본문 주소',
  verseText: '성경 본문 글',
  dates: '날짜',
  sources: '출처 · 저자 · 링크',
  tags: '태그 · 주제',
  images: '그림',
  materials: '설교 자료',
  pageBreak: '자료마다 새 쪽',
};

/** 머리 정보 열쇠 → 고르기 묶음. 없는 열쇠(자료 유형 · 출처 구분 · 승인 표기 · 이용 권리 …)는 항상 적는다 */
const GROUP: Record<string, keyof DocInclude> = {
  scripture: 'scripture',
  related: 'scripture',
  date: 'dates',
  created: 'dates',
  updated: 'dates',
  imported: 'dates',
  author: 'sources',
  source: 'sources',
  citation: 'sources',
  sources: 'sources',
  links: 'sources',
  url: 'sources',
  tags: 'tags',
  topics: 'tags',
};
/** 인쇄 · Word 에 적지 않는 열쇠 (앱 내부 식별자) */
const HIDDEN = new Set(['title', 'biblenote', 'exported']);

export interface InfoValue {
  text: string;
  href?: string;
}
export interface InfoRow {
  key: string;
  label: string;
  values: InfoValue[];
}
export interface RenderDoc {
  title: string;
  kind: string;
  info: InfoRow[];
  /** 정제된 본문 HTML (editor/format.ts 허용 목록 + h4–h6) */
  html: string;
  /** 성경 본문 주소 (본문 글 넣기용) */
  scripture: string[];
}

const SAFE = /^(https?:\/\/|mailto:)/i;
function linkValue(x: string): InfoValue {
  const m = /^(.*?)\s*<((?:https?:|mailto:)[^>\s]+)>$/.exec(x);
  if (m) return { text: m[1] || m[2], href: m[2] };
  return SAFE.test(x) ? { text: x, href: x } : { text: x };
}

export function infoRows(meta: Record<string, FmValue>, inc: DocInclude): InfoRow[] {
  const out: InfoRow[] = [];
  for (const [k, v] of Object.entries(meta)) {
    if (HIDDEN.has(k) || v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
    const g = GROUP[k];
    if (g && !inc[g]) continue;
    const xs = (Array.isArray(v) ? v : [v]).map(String);
    out.push({ key: k, label: KEY_LABEL[k] ?? k, values: k === 'links' || k === 'url' ? xs.map(linkValue) : xs.map((text) => ({ text })) });
  }
  return out;
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 성경 본문 글 블록 (인용) — 본문 주소 하나마다 */
export interface VerseBlock {
  label: string;
  verses: { v: number; c?: number; t: string }[];
  /** 더 있으나 잘라낸 절 수 */
  more?: number;
}
export function verseHtml(blocks: VerseBlock[], notice: string): string {
  if (!blocks.length) return '';
  const qs = blocks
    .map((b) => {
      const vs = b.verses.map((x) => `<sup>${x.c ? `${x.c}:` : ''}${x.v}</sup>${esc(x.t)}`).join(' ');
      return `<blockquote><p dir="auto"><strong>${esc(b.label)}</strong> ${vs}${b.more ? ` … (${b.more}절 더 있음)` : ''}</p></blockquote>`;
    })
    .join('');
  return `${qs}${notice ? `<p dir="auto"><em>성경 본문: ${esc(notice)}</em></p>` : ''}`;
}

/** Stage 2 문서(target 'html') → 인쇄 · Word 문서 */
export async function toRenderDoc(d: MdDocOut, inc: DocInclude, verses?: string): Promise<RenderDoc> {
  const [{ mdToHtml }, { sanitizeRich }] = await Promise.all([import('../editor/paste'), import('../editor/format')]);
  let html = d.body.trim() ? sanitizeRich(mdToHtml(d.body)) : '';
  const rich = d.rich?.[0] ?? '';
  if (html.includes(RICH_MARK)) html = html.replace(new RegExp(`<p[^>]*>${RICH_MARK}</p>`), () => rich).replace(RICH_MARK, '');
  const scripture = [...((Array.isArray(d.meta.scripture) ? d.meta.scripture : d.meta.scripture ? [String(d.meta.scripture)] : []) as string[])];
  return { title: d.title, kind: d.kind ?? '', info: infoRows(d.meta, inc), html: (verses ?? '') + html, scripture };
}
