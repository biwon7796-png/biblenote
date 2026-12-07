/**
 * 자동 연결 (Automatic Knowledge Linking) — 연구 노트 본문에서 다른 연구 노트의 고유 제목이 나오면 이어 준다.
 *
 * 비파괴: 노트 본문·서식은 읽기만 한다. 연결은 저장하지 않고 그때그때 메모리에서 계산한다(제목이 바뀌거나 노트가 지워지면 다음 계산에서 저절로 따라감).
 * 영구 id 로만 잇는다 — 제목 글자는 찾는 데만 쓰고, 결과는 항상 노트 id.
 * 확실할 때만 연결한다:
 *   - 제목이 4글자(공백 제외) 이상이고 숫자만이 아니어야 한다 (‘하나님’ 같은 짧고 흔한 말이 제목이어도 곳곳에 이어 붙이지 않는다)
 *   - 같은 제목의 노트가 둘 이상이면 자동으로 정하지 않고 ‘관련 연구’ 추천으로만 낸다
 *   - 너무 많은 노트(전체의 30%, 8개 이상)에서 나오는 제목은 흔한 말로 보고 자동 연결하지 않는다
 *   - 사용자가 직접 건 연구 연결(<a data-bn>)이 있는 대상은 자동으로 또 잇지 않는다 (중복 표시 없음)
 *   - 사용자가 해제한 연결은 다시 만들지 않는다 (해제 목록은 호출하는 쪽이 넘긴다)
 * 순수 함수 · 가져오기는 knowledge.ts 의 타입뿐 · 외부 서비스 없음.
 */
import type { NoteLike, WikiLink } from './knowledge';

export interface AutoNote extends NoteLike {
  body?: string;
  updatedAt?: string;
}
export interface VerseRange {
  book: string;
  c1?: number;
  v1?: number;
  c2?: number;
  v2?: number;
}
export const MIN_TITLE_LEN = 4;

/** 비교용 제목: 유니코드 정규화 · 소문자 · 공백 하나로 */
export const normTitle = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
/** 제목의 찾을 말들: 제목 그대로, 그리고 끝의 괄호 설명을 뗀 것 (‘요한복음 1장 (로고스)’ → ‘요한복음 1장’) */
export function titleKeys(title: string | undefined): string[] {
  const t = normTitle(title ?? '');
  if (!t) return [];
  const bare = t.replace(/\s*[(（\[][^)）\]]*[)）\]]\s*$/, '').trim();
  return [...new Set([t, bare])].filter(isLinkableKey);
}
export const isLinkableKey = (k: string) => k.replace(/\s/g, '').length >= MIN_TITLE_LEN && !/^[\d\s.,:;\-–~]+$/.test(k);

export interface TitleIndex {
  /** 앞 두 글자 → 후보(긴 것부터) */
  buckets: Map<string, { key: string; ids: string[] }[]>;
  /** 제목이 바뀌었는지 보는 서명 */
  sig: string;
}
export function buildTitleIndex(notes: readonly AutoNote[]): TitleIndex {
  const byKey = new Map<string, Set<string>>();
  for (const n of notes) for (const k of titleKeys(n.title)) (byKey.get(k) ?? byKey.set(k, new Set()).get(k)!).add(n.id);
  const buckets = new Map<string, { key: string; ids: string[] }[]>();
  for (const [key, ids] of byKey) {
    const b = key.slice(0, 2);
    (buckets.get(b) ?? buckets.set(b, []).get(b)!).push({ key, ids: [...ids] });
  }
  for (const list of buckets.values()) list.sort((a, c) => c.key.length - a.key.length);
  return { buckets, sig: notes.map((n) => `${n.id}:${n.title ?? ''}`).join('\n') };
}

const WORD = /[A-Za-z0-9가-힣]/;
/** 본문에 나온 제목들 (긴 제목 우선, 겹치는 자리는 한 번만). key → 그 제목의 노트 id 들 */
export function scanMentions(text: string, ix: TitleIndex): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (!text) return out;
  const t = text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
  for (let i = 0; i < t.length; ) {
    if (i > 0 && WORD.test(t[i - 1])) { i++; continue; } // 낱말 한가운데는 건너뜀
    const cands = ix.buckets.get(t.slice(i, i + 2));
    let hit: { key: string; ids: string[] } | undefined;
    if (cands) for (const c of cands) if (t.startsWith(c.key, i) && (!/[A-Za-z0-9]$/.test(c.key) || !WORD.test(t[i + c.key.length] ?? ' '))) { hit = c; break; }
    if (hit) { out.set(hit.key, hit.ids); i += hit.key.length; } else i++;
  }
  return out;
}

export const plainOf = (n: AutoNote) => (n.body && n.body.trim() ? n.body : (n.rich ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' '));

export interface NoteAuto {
  /** 확실한 연결 대상 노트 id */
  links: string[];
  /** 같은 제목의 노트가 여럿이라 정하지 않은 것 — 관련 연구 추천 */
  suggest: { title: string; ids: string[] }[];
  /** 본문에 나온 성구 */
  verses: VerseRange[];
}
export interface AutoGraph {
  of(id: string): NoteAuto;
  /** 이 노트를 본문에서 가리킨(자동) 노트 id 들 */
  referrers(id: string): string[];
}
const EMPTY: NoteAuto = { links: [], suggest: [], verses: [] };

export const verseKey = (r: VerseRange) => `${r.book}:${r.c1 ?? ''}:${r.v1 ?? ''}:${r.c2 ?? ''}:${r.v2 ?? ''}`;
export const linkKey = (from: string, to: string) => `${from}>study/${to}`;
export const verseDismissKey = (from: string, r: VerseRange) => `${from}>verse/${verseKey(r)}`;
export const suggestDismissKey = (from: string, title: string) => `${from}>sug/${normTitle(title)}`;

/**
 * 노트별 계산 결과를 (id · 수정 시각) 으로 캐시해 두는 계산기 — 고친 노트만 다시 본다.
 * 제목이 하나라도 바뀌면 제목 색인이 바뀌므로 전체를 한 번 다시 본다.
 */
export function createAutoLinker(findVerses: (text: string) => VerseRange[] = () => [], extractLinks: (rich: string | undefined | null) => WikiLink[] = () => []) {
  let sig = '';
  const cache = new Map<string, { stamp: string; mentions: Map<string, string[]>; verses: VerseRange[] }>();
  return function compute(notes: readonly AutoNote[], dismissed: ReadonlySet<string> = new Set()): AutoGraph {
    const ix = buildTitleIndex(notes);
    if (ix.sig !== sig) { sig = ix.sig; for (const c of cache.values()) c.mentions = new Map(); for (const [, c] of cache) c.stamp = ''; }
    const live = new Set(notes.map((n) => n.id));
    for (const id of cache.keys()) if (!live.has(id)) cache.delete(id);
    const raw = new Map<string, { n: AutoNote; mentions: Map<string, string[]>; verses: VerseRange[] }>();
    for (const n of notes) {
      const stamp = `${n.updatedAt ?? ''}|${(n.body ?? '').length}|${(n.rich ?? '').length}`;
      let c = cache.get(n.id);
      if (!c || c.stamp !== stamp) {
        const text = plainOf(n);
        c = { stamp, mentions: scanMentions(text, ix), verses: findVerses(text) };
        cache.set(n.id, c);
      }
      raw.set(n.id, { n, mentions: c.mentions, verses: c.verses });
    }
    // 흔한 말 거르기: 많은 노트에서 나오는 제목
    const freq = new Map<string, number>();
    for (const { mentions } of raw.values()) for (const k of mentions.keys()) freq.set(k, (freq.get(k) ?? 0) + 1);
    const generic = (k: string) => (freq.get(k) ?? 0) >= 8 && (freq.get(k) ?? 0) > notes.length * 0.3;
    const per = new Map<string, NoteAuto>();
    const refs = new Map<string, string[]>();
    for (const [id, { n, mentions, verses }] of raw) {
      const manual = new Set(extractLinks(n.rich).filter((l) => l.kind === 'study').map((l) => l.id));
      const links: string[] = [];
      const suggest: NoteAuto['suggest'] = [];
      for (const [k, ids0] of mentions) {
        if (generic(k)) continue;
        const ids = ids0.filter((x) => x !== id && live.has(x));
        if (!ids.length) continue;
        if (ids.length > 1) {
          if (!dismissed.has(suggestDismissKey(id, k))) suggest.push({ title: k, ids });
          continue;
        }
        const to = ids[0];
        if (manual.has(to) || dismissed.has(linkKey(id, to)) || links.includes(to)) continue;
        links.push(to);
      }
      per.set(id, { links, suggest, verses: verses.filter((v) => !dismissed.has(verseDismissKey(id, v))) });
      for (const to of links) (refs.get(to) ?? refs.set(to, []).get(to)!).push(id);
    }
    return { of: (id) => per.get(id) ?? EMPTY, referrers: (id) => refs.get(id) ?? [] };
  };
}
