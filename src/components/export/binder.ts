/**
 * Binder 3단계 — 통합 내보내기의 자료 목록 · 범위 고르기.
 *
 * 저장소를 새로 만들지 않고 기존 저장소에서 읽기만 한다:
 *   개인 필기(밑줄 · 형광펜 · 필기: IndexedDB underlines · notes) · 연구 노트(studyNotes) · 아이디어 노트(meta idea:)
 *   · 연구 서재 텍스트 자료 · 장 개요(meta lib:) · 관련 본문 연결(meta xref:) · 설교(meta sermon:).
 * 범위: 전체 · 성경책 · 장 · 태그/주제 · 기간(작성 · 수정 · 연구 날짜). 자료 유형마다 켜고 끈다.
 */
import type { StudyNote, Underline, VerseNote, VerseRef } from '../../types';
import type { IdeaHead } from '../../ideas/model';
import type { Resource, ScriptureRange } from '../../library/model';
import type { PassageLink } from '../../lib/passageLinks';
import type { Sermon } from '../../sermon/model';
import type { NotesVerse } from '../../lib/mdExport';

export type ItemKind = 'notes' | 'study' | 'idea' | 'library' | 'outline' | 'links' | 'sermon';
export const KIND_ORDER: ItemKind[] = ['notes', 'study', 'idea', 'library', 'outline', 'links', 'sermon'];
export const KIND_LABEL: Record<ItemKind, string> = {
  notes: '개인 성경 필기',
  study: '연구 노트',
  idea: '아이디어 노트',
  library: '연구 서재 텍스트 자료',
  outline: '장 개요 · 문학 단위',
  links: '관련 본문 연결',
  sermon: '설교 (개요 · 원고 · 자료)',
};

export interface BinderItem {
  kind: ItemKind;
  id: string;
  title: string;
  /** 'GEN:3' (장) · 'GEN:*' (책 전체) */
  places: string[];
  tags: string[];
  /** 비교할 날짜 (YYYY-MM-DD) — 작성 · 수정 · 연구/설교 날짜 */
  dates: string[];
  /** 정렬: 성경 순서 */
  order: number;
  data: unknown;
}

const day = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);
const days = (...xs: (string | undefined)[]) => [...new Set(xs.map(day).filter((x): x is string => !!x))];
const vrPlaces = (rs: VerseRef[] = []) => rs.map((r) => `${r.book}:${r.chapter}`);
function srPlaces(rs: ScriptureRange[] = []) {
  const out: string[] = [];
  for (const r of rs) {
    if (r.c1 == null) out.push(`${r.book}:*`);
    else for (let c = r.c1; c <= Math.min((r.c2 ?? r.c1), r.c1 + 200); c++) out.push(`${r.book}:${c}`);
  }
  return out;
}

export interface Sources {
  books: { id: string }[];
  translationId: string;
  underlines: Underline[];
  notes: VerseNote[];
  study: StudyNote[];
  ideas: IdeaHead[];
  resources: Resource[];
  links: PassageLink[];
  sermons: Sermon[];
  chLabel: (book: string, chapter: number) => string;
  /** 장 개요로 볼 서재 자료인가 */
  isOutline: (r: Resource) => boolean;
}

/** 모든 자료 → 목록 (원본은 읽기만) */
export function collect(s: Sources): { items: BinderItem[]; restricted: number } {
  const bookIx = new Map(s.books.map((b, i) => [b.id, i]));
  const ord = (places: string[]) => {
    let best = 1e9;
    for (const p of places) {
      const [b, c] = p.split(':');
      const v = (bookIx.get(b) ?? 900) * 1000 + (c === '*' ? 0 : Number(c) || 0);
      if (v < best) best = v;
    }
    return best;
  };
  const items: BinderItem[] = [];
  // 개인 필기: 장마다 한 문서 (이 번역본)
  const byCh = new Map<string, { book: string; chapter: number; uls: Underline[]; ns: VerseNote[] }>();
  const chOf = (x: { translationId: string; book: string; chapter: number }) => {
    if (x.translationId !== s.translationId) return null;
    const k = `${x.book}:${x.chapter}`;
    let g = byCh.get(k);
    if (!g) byCh.set(k, (g = { book: x.book, chapter: x.chapter, uls: [], ns: [] }));
    return g;
  };
  for (const u of s.underlines) chOf(u)?.uls.push(u);
  for (const n of s.notes) if (n.text.trim()) chOf(n)?.ns.push(n);
  for (const [k, g] of byCh) {
    const vs = [...new Set([...g.uls.map((u) => u.verse), ...g.ns.map((n) => n.verse)])].sort((a, b) => a - b);
    const verses: NotesVerse[] = vs.map((v) => ({
      v,
      marks: g.uls.filter((u) => u.verse === v).sort((a, b) => a.start - b.start).map((u) => ({ quote: u.quote, kind: u.kind === 'highlight' ? 'highlight' : 'underline' })),
      notes: g.ns
        .filter((n) => n.verse === v)
        .sort((a, b) => a.order - b.order)
        .map((n) => ({ text: n.text.trim(), quote: n.underlineId ? g.uls.find((u) => u.id === n.underlineId)?.quote : undefined })),
    }));
    const all = [...g.uls, ...g.ns];
    const created = all.map((x) => x.createdAt).sort()[0];
    const updated = all.map((x) => x.updatedAt).sort().pop();
    items.push({ kind: 'notes', id: `notes:${k}`, title: `${s.chLabel(g.book, g.chapter)} 필기`, places: [k], tags: [], dates: days(...all.flatMap((x) => [x.createdAt, x.updatedAt])), order: ord([k]), data: { book: g.book, chapter: g.chapter, verses, created, updated } });
  }
  for (const n of s.study) {
    if (!n.title.trim() && !n.body.trim()) continue;
    const places = [`${n.book}:${n.chapter}`, ...vrPlaces(n.refs)];
    items.push({ kind: 'study', id: n.id, title: n.title.trim() || '제목 없는 연구 노트', places, tags: n.tags ?? [], dates: days(n.createdAt, n.updatedAt), order: ord(places), data: n });
  }
  for (const h of s.ideas) {
    const places = vrPlaces(h.refs);
    items.push({ kind: 'idea', id: h.id, title: h.title || '제목 없는 아이디어 노트', places, tags: h.tags, dates: days(h.createdAt, h.updatedAt, h.studiedAt), order: places.length ? ord(places) : 1e8, data: h });
  }
  let restricted = 0;
  for (const r of s.resources) {
    const outline = s.isOutline(r);
    // 이용 제한 자료는 내보내지 않는다 (Stage 2 와 같은 규칙)
    if (!outline && r.rights === 'restricted') {
      restricted++;
      continue;
    }
    const places = srPlaces(r.refs);
    items.push({ kind: outline ? 'outline' : 'library', id: r.id, title: r.title, places, tags: [...r.tags, ...r.topics], dates: days(r.importedAt, r.updatedAt), order: places.length ? ord(places) : 1e8, data: r });
  }
  // 관련 본문 연결: 기준 본문의 장마다 한 문서
  const lg = new Map<string, PassageLink[]>();
  for (const l of s.links) {
    const k = `${l.from.book}:${l.from.c1 ?? 1}`;
    lg.set(k, [...(lg.get(k) ?? []), l]);
  }
  for (const [k, ls] of lg) {
    const [b, c] = k.split(':');
    const places = [...new Set(ls.flatMap((l) => srPlaces([l.from, ...l.to])))];
    items.push({ kind: 'links', id: `xref:${k}`, title: `${s.chLabel(b, Number(c))} 관련 본문 연결`, places, tags: [], dates: days(...ls.flatMap((l) => [l.createdAt, l.updatedAt])), order: ord([k]), data: ls });
  }
  for (const x of s.sermons) {
    const places = vrPlaces([...x.mainRefs, ...x.relatedRefs]);
    items.push({ kind: 'sermon', id: x.id, title: x.title || '제목 없는 설교', places, tags: x.tags, dates: days(x.createdAt, x.updatedAt, x.date), order: places.length ? ord(vrPlaces(x.mainRefs).length ? vrPlaces(x.mainRefs) : places) : 1e8, data: x });
  }
  const k = (x: BinderItem) => KIND_ORDER.indexOf(x.kind);
  items.sort((a, b) => k(a) - k(b) || a.order - b.order || a.title.localeCompare(b.title, 'ko'));
  return { items, restricted };
}

export type Scope = { kind: 'all' } | { kind: 'book'; book: string } | { kind: 'chapter'; book: string; chapter: number } | { kind: 'tag'; tag: string } | { kind: 'period'; from: string; to: string };

export function inScope(x: BinderItem, s: Scope): boolean {
  switch (s.kind) {
    case 'all':
      return true;
    case 'book':
      return x.places.some((p) => p.startsWith(`${s.book}:`));
    case 'chapter':
      return x.places.includes(`${s.book}:${s.chapter}`);
    case 'tag': {
      const t = s.tag.trim().replace(/^#/, '').toLowerCase();
      return !!t && x.tags.some((g) => g.toLowerCase() === t);
    }
    case 'period':
      return x.dates.some((d) => (!s.from || d >= s.from) && (!s.to || d <= s.to));
  }
}

export function scopeTitle(s: Scope, chLabel: (b: string, c: number) => string, bookName: (b: string) => string): string {
  switch (s.kind) {
    case 'all':
      return '바이블노트 전체 자료';
    case 'book':
      return `${bookName(s.book)} 자료`;
    case 'chapter':
      return `${chLabel(s.book, s.chapter)} 자료`;
    case 'tag':
      return `태그 ‘${s.tag.replace(/^#/, '')}’ 자료`;
    case 'period':
      return `${s.from || '처음'} ~ ${s.to || '지금'} 자료`;
  }
}
