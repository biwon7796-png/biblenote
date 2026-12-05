/**
 * 아이디어 노트 — 성경 본문에 묶이지 않는 자유 연구 노트 (Open Lifetime Knowledge Binder 1단계).
 *
 * 저장 (기존 IndexedDB `meta` 저장소 · DB 버전 그대로 · 연구 서재와 같은 방식):
 *   idea:<id>   머리 정보 — 제목 · 태그 · 관련 본문 · 링크 · 출처 · 날짜 · 미리보기. 목록 · 검색은 이것만 읽는다
 *   ideab:<id>  본문 — 서식 HTML(rich) + 일반 텍스트(body). 열 때 · 본문 검색 때만 읽는다
 * → 1만 건 이상이어도 목록을 열 때 본문 수백 MB 를 읽지 않는다.
 * 백업 · (4단계) 동기화에서는 머리와 본문을 합친 IdeaRecord 한 개로 다룬다.
 */
import type { VerseRef } from '../types';

export const ORIGINS = [
  { key: 'ai', label: 'AI 답변' },
  { key: 'reading', label: '독서' },
  { key: 'study', label: '학문 · 연구' },
  { key: 'meditation', label: '묵상' },
  { key: 'ministry', label: '목회 경험' },
  { key: 'other', label: '기타' },
] as const;
export type IdeaOrigin = (typeof ORIGINS)[number]['key'];
export const originLabel = (k?: string) => ORIGINS.find((o) => o.key === k)?.label ?? '';

export interface IdeaLink {
  url: string;
  title?: string;
}
export interface IdeaHead {
  id: string;
  title: string;
  tags: string[];
  /** 관련 성경 본문 — 선택 사항 · 여러 책 가능 */
  refs: VerseRef[];
  /** 관련 본문의 번역 (절 본문을 보여 줄 때) */
  translationId: string;
  links: IdeaLink[];
  /** 어디서 얻은 지식인가 (선택) */
  origin?: IdeaOrigin;
  /** 저자 또는 AI 서비스 이름 (선택) */
  author?: string;
  /** 출처 — 책 · 글 · 대화 제목 (선택) */
  source?: string;
  /** 연구 날짜 YYYY-MM-DD (선택 — 작성일과 별개) */
  studiedAt?: string;
  /** 목록 미리보기 · 검색용 앞부분 (본문에서 만든다) */
  snippet: string;
  chars: number;
  createdAt: string;
  updatedAt: string;
}
export interface IdeaBody {
  id: string;
  body: string;
  rich?: string;
}
/** 백업 · 동기화 단위 */
export type IdeaRecord = IdeaHead & { body: string; rich?: string };

const SNIPPET = 160;
export const snippetOf = (body: string) => body.replace(/\s+/g, ' ').trim().slice(0, SNIPPET);

const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
const opt = (v: unknown, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

/** 외부 링크는 http(s) 만 (javascript: 등은 저장하지 않는다) */
export function cleanUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}
export const isNotion = (url: string) => {
  try {
    const h = new URL(url).hostname;
    return h === 'notion.so' || h.endsWith('.notion.so') || h === 'notion.site' || h.endsWith('.notion.site');
  } catch {
    return false;
  }
};
export const linkLabel = (l: IdeaLink) => {
  if (l.title) return l.title;
  try {
    const u = new URL(l.url);
    return u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 ? u.pathname.slice(0, 24) : '');
  } catch {
    return l.url;
  }
};

/** 예전 · 다른 기기 · 백업에서 온 값을 안전한 모양으로 (모르는 값은 버리고, 빠진 값은 채운다) */
export function normalizeIdea(x: Partial<IdeaRecord> & { id: string }, fallbackTid = 'krv'): IdeaRecord {
  const refs = Array.isArray(x.refs) ? x.refs.filter((r) => r && typeof r.book === 'string' && Number.isFinite(r.chapter) && Number.isFinite(r.verse)).map((r) => ({ book: r.book, chapter: r.chapter, verse: r.verse })) : [];
  const links = Array.isArray(x.links)
    ? x.links.flatMap((l) => {
        const url = l && typeof l.url === 'string' ? cleanUrl(l.url) : null;
        return url ? [{ url, ...(opt(l.title) ? { title: opt(l.title) } : {}) }] : [];
      })
    : [];
  const body = str(x.body, 5_000_000);
  const t = new Date().toISOString();
  const origin = ORIGINS.some((o) => o.key === x.origin) ? x.origin : undefined;
  return {
    id: x.id,
    title: str(x.title, 300),
    tags: Array.isArray(x.tags) ? [...new Set(x.tags.filter((g): g is string => typeof g === 'string' && !!g.trim()).map((g) => g.trim().slice(0, 40)))] : [],
    refs,
    translationId: str(x.translationId, 40) || fallbackTid,
    links,
    ...(origin ? { origin } : {}),
    ...(opt(x.author) ? { author: opt(x.author) } : {}),
    ...(opt(x.source, 300) ? { source: opt(x.source, 300) } : {}),
    ...(typeof x.studiedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.studiedAt) ? { studiedAt: x.studiedAt } : {}),
    snippet: snippetOf(body),
    chars: body.replace(/\s/g, '').length,
    createdAt: str(x.createdAt, 40) || t,
    updatedAt: str(x.updatedAt, 40) || t,
    body,
    ...(typeof x.rich === 'string' && x.rich ? { rich: x.rich } : {}),
  };
}
export function splitIdea(r: IdeaRecord): { head: IdeaHead; body: IdeaBody } {
  const { body, rich, ...head } = r;
  return { head: { ...head, snippet: snippetOf(body), chars: body.replace(/\s/g, '').length }, body: { id: r.id, body, ...(rich ? { rich } : {}) } };
}

/** 머리 정보 검색 글 (제목 · 태그 · 본문 주소 · 출처 · 저자 · 링크 제목 · 미리보기) — 소문자 */
export function headText(h: IdeaHead, refLabel: string) {
  return [h.title, h.tags.map((t) => `#${t}`).join(' '), refLabel, h.author, h.source, originLabel(h.origin), h.links.map((l) => `${l.title ?? ''} ${l.url}`).join(' '), h.snippet].join(' ').toLowerCase();
}
