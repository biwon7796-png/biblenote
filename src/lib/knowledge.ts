/**
 * Connected Knowledge — 영구 주소 · 위키 링크 · 역링크 (순수 함수, 가져오기 없음).
 *
 * 영구 주소 = `bn:<종류>/<고유 id>`. 종류와 id 는 기존 체계 그대로다:
 *   - id 는 기록을 만들 때 정해진 uid() (제목·위치가 바뀌어도 변하지 않음), 검증 규칙은 기존 `biblenote:` 머리말과 같다.
 *   - 종류는 Markdown 머리말 `biblenote: 종류/id` 가 이미 쓰는 이름.
 * 저장은 새로 만들지 않는다: 링크는 연구 노트 본문(rich)의 `<a data-bn="study/ID">` 로만 존재하고,
 * 역링크는 그때그때 메모리에서 계산한다 (별도 색인 · 그래프 DB 없음).
 * 대상이 지워져도 링크 글자는 본문에 그대로 남는다 — 이 모듈은 아무것도 지우거나 고치지 않는다.
 */

export const KNOWLEDGE_KINDS = ['idea', 'study', 'library', 'outline', 'xref', 'sermon'] as const;
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];

/** 위키 링크 대상으로 지금 쓰는 종류 (1단계: 연구 노트) */
export const LINKABLE_KINDS: readonly KnowledgeKind[] = ['study'];

export const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const isValidId = (id: unknown): id is string => typeof id === 'string' && ID_RE.test(id);
export const isKind = (k: unknown): k is KnowledgeKind => typeof k === 'string' && (KNOWLEDGE_KINDS as readonly string[]).includes(k);

export interface Address {
  kind: KnowledgeKind;
  id: string;
}

/** 본문 data-bn 값 · Markdown 주소 본체: `종류/id` */
export const formatKey = (a: Address): string => `${a.kind}/${a.id}`;
/** 사람이 보는 영구 주소: `bn:종류/id` */
export const formatAddress = (a: Address): string => `bn:${formatKey(a)}`;

/** `bn:study/ID` 또는 `study/ID` → 주소. 형식이 틀리면 null (고치거나 추측하지 않는다) */
export function parseAddress(s: unknown): Address | null {
  if (typeof s !== 'string') return null;
  const m = /^(?:bn:)?([a-z]+)\/([A-Za-z0-9_-]{1,64})$/.exec(s.trim());
  return m && isKind(m[1]) ? { kind: m[1], id: m[2] } : null;
}

export interface WikiLink extends Address {
  /** 링크로 보이는 글자 (저장 당시 제목 — 대상이 지워져도 남는 원문) */
  text: string;
}

const A_TAG = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
const ATTR_BN = /\bdata-bn\s*=\s*"([^"]*)"/i;
const decode = (s: string) => s.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** 서식 본문(rich)의 위키 링크들. 주소가 올바르지 않은 data-bn 은 링크로 세지 않는다. */
export function extractLinks(rich: string | undefined | null): WikiLink[] {
  if (!rich || !rich.includes('data-bn')) return [];
  const out: WikiLink[] = [];
  for (const m of rich.matchAll(A_TAG)) {
    const v = ATTR_BN.exec(m[1]);
    const a = v && parseAddress(v[1]);
    if (a) out.push({ ...a, text: decode(m[2]) });
  }
  return out;
}

/** 위키 링크 HTML 한 조각 (편집기 · 가져오기 공용) — 글자는 이스케이프한다 */
export function linkHtml(a: Address, text: string): string {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<a data-bn="${formatKey(a)}">${esc}</a>`;
}

/** 기록 최소 모양 (StudyNote 와 호환 — 가져오기 없이 구조만 본다) */
export interface NoteLike {
  id: string;
  title?: string;
  rich?: string;
  refs?: { book: string; chapter: number; verse: number }[];
}

export interface Backlink {
  /** 이 링크를 품은 노트의 id */
  from: string;
  /** 그 링크의 글자 (저장 당시) */
  text: string;
}

/** 대상 키(`study/ID`) → 그 대상을 가리키는 노트들. 자기 자신을 가리키는 링크는 뺀다. 입력은 바꾸지 않는다. */
export function buildBacklinks(notes: readonly NoteLike[]): Map<string, Backlink[]> {
  const out = new Map<string, Backlink[]>();
  for (const n of notes) {
    const seen = new Set<string>();
    for (const l of extractLinks(n.rich)) {
      const key = formatKey(l);
      if (key === `study/${n.id}` || seen.has(key)) continue;
      seen.add(key);
      const list = out.get(key);
      if (list) list.push({ from: n.id, text: l.text });
      else out.set(key, [{ from: n.id, text: l.text }]);
    }
  }
  return out;
}

export const backlinksOf = (map: Map<string, Backlink[]>, a: Address): Backlink[] => map.get(formatKey(a)) ?? [];

/** 이 노트가 가리키는 대상 중 살아 있는 것 / 끊어진 것 (끊어져도 본문 글자는 그대로) */
export function outgoing(note: NoteLike, exists: (a: Address) => boolean): { live: WikiLink[]; broken: WikiLink[] } {
  const live: WikiLink[] = [];
  const broken: WikiLink[] = [];
  const seen = new Set<string>();
  for (const l of extractLinks(note.rich)) {
    const k = formatKey(l);
    if (seen.has(k)) continue;
    seen.add(k);
    (exists(l) ? live : broken).push(l);
  }
  return { live, broken };
}

/** 같은 절을 가리키는 다른 노트 (연결된 성경 절이 하나라도 겹침) */
export function sameVerseNotes(note: NoteLike, notes: readonly NoteLike[]): NoteLike[] {
  if (!note.refs?.length) return [];
  const key = (r: { book: string; chapter: number; verse: number }) => `${r.book}.${r.chapter}.${r.verse}`;
  const mine = new Set(note.refs.map(key));
  return notes.filter((n) => n.id !== note.id && n.refs?.some((r) => mine.has(key(r))));
}

/** 표시용 제목: 지금 제목으로 풀고(이름을 바꿔도 따라감), 대상이 없으면 저장된 글자를 그대로 쓴다 */
export const resolveTitle = (l: WikiLink, titleOf: (a: Address) => string | undefined): { text: string; broken: boolean } => {
  const t = titleOf(l);
  return t === undefined ? { text: l.text, broken: true } : { text: t.trim() || '(제목 없음)', broken: false };
};
