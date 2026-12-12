/**
 * 가져오기·검색 전용 도구 (연구 서재를 열 때만 불러온다 — 앱 첫 로딩에 포함하지 않음)
 */
import { dedupeRanges, needsVerify, type BookName, type Resource, type ScriptureRange, type Section } from './model';

const ENG: Record<string, string> = { gen: 'GEN', exo: 'EXO', ex: 'EXO', lev: 'LEV', num: 'NUM', deu: 'DEU', deut: 'DEU', jos: 'JOS', josh: 'JOS', isa: 'ISA', jer: 'JER', psa: 'PSA', ps: 'PSA', mat: 'MAT', matt: 'MAT', mrk: 'MRK', mark: 'MRK', luk: 'LUK', luke: 'LUK', jhn: 'JHN', john: 'JHN', act: 'ACT', acts: 'ACT', rom: 'ROM', heb: 'HEB', jon: 'JON', jonah: 'JON' };
/** 책 이름 → ID (한글 이름·약칭·OSIS ID·흔한 영문 약칭) */
export function bookId(name: string, books: BookName[]): string | null {
  const t = name.trim().replace(/\.$/, '');
  const hit = books.find((b) => b.name === t || b.short === t || b.id === t.toUpperCase());
  if (hit) return hit.id;
  return ENG[t.toLowerCase()] ?? null;
}

const reCache = new WeakMap<BookName[], RegExp | null>();
function mentionRe(books: BookName[]): RegExp | null {
  if (reCache.has(books)) return reCache.get(books)!;
  const names = [...new Set(books.flatMap((b) => [b.name, b.short]))].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = names.length ? new RegExp(`(?<![가-힣A-Za-z])(${names.join('|')})\\s?(\\d{1,3})(?:\\s?[:장편]\\s?(\\d{1,3})절?)?(?:\\s?[-–~]\\s?(\\d{1,3})(?:[:]\\s?(\\d{1,3}))?(?:절|장)?)?`, 'g') : null;
  reCache.set(books, re);
  return re;
}

export interface MentionSpan {
  start: number;
  end: number;
  range: ScriptureRange;
}
/**
 * 본문 속 성경 인용의 위치 (화면에서 글자를 연결로 바꿔 보여 줄 때만 쓴다 — 원고는 바꾸지 않음).
 * ‘골 1:15, 3:10’ 처럼 책 이름 없이 이어지는 장:절은 앞 책으로 본다.
 */
export function findMentionSpans(text: string, books: BookName[], limit = 300): MentionSpan[] {
  const re = mentionRe(books);
  if (!re) return [];
  const out: MentionSpan[] = [];
  const more = /^\s?[,，]\s?(\d{1,3}):(\d{1,3})(?:\s?[-–~]\s?(\d{1,3}))?/;
  for (const m of text.matchAll(new RegExp(re.source, 'g'))) {
    const id = bookId(m[1], books);
    const r = id ? toRange(id, m[2], m[3], m[4], m[5], m[0]) : null;
    if (!id || !r) continue;
    let end = m.index! + m[0].length;
    out.push({ start: m.index!, end, range: r });
    // 이어지는 장:절 (콜론이 있는 인용 뒤에서만)
    if (m[3]) {
      for (let k = 0; k < 12; k++) {
        const c = more.exec(text.slice(end));
        if (!c) break;
        const s = end + c[0].indexOf(c[1]);
        end += c[0].length;
        out.push({ start: s, end, range: c[3] ? { book: id, c1: +c[1], v1: +c[2], v2: +c[3] } : { book: id, c1: +c[1], v1: +c[2] } });
      }
    }
    if (out.length >= limit) break;
  }
  return out;
}

/** 본문 속 성경 인용 찾기 (명시 연결이 아니라 '언급' — 관련 후보로만 쓴다). 책 이름 뒤에 숫자가 있어야 인정 */
export function findMentions(text: string, books: BookName[], limit = 200): ScriptureRange[] {
  const re0 = mentionRe(books);
  if (!re0) return [];
  const re = new RegExp(re0.source, 'g');
  const out: ScriptureRange[] = [];
  for (const m of text.matchAll(re)) {
    const id = bookId(m[1], books);
    if (!id) continue;
    const r = toRange(id, m[2], m[3], m[4], m[5], m[0]);
    if (r) out.push(r);
    if (out.length >= limit) break;
  }
  return dedupeRanges(out);
}
function toRange(book: string, a?: string, b?: string, c?: string, d?: string, raw = ''): ScriptureRange | null {
  const n = (x?: string) => (x ? Number(x) : undefined);
  const c1 = n(a);
  if (!c1) return null;
  if (b) {
    // 22:1–19 · 22:1–23:5
    if (d) return { book, c1, v1: n(b), c2: n(c), v2: n(d) };
    return c ? { book, c1, v1: n(b), v2: n(c) } : { book, c1, v1: n(b) };
  }
  // 콜론이 없으면 장 범위 (창 1–5 / 창세기 22장)
  if (c && /장|편|[-–~]/.test(raw)) return { book, c1, c2: n(c) };
  return { book, c1 };
}
/** 사용자가 입력하거나 출처가 명시한 성경 범위 목록 (‘창 22:1–19; 롬 4’, ‘창세기’ = 책 전체) */
export function parseRefs(text: string, books: BookName[]): ScriptureRange[] {
  const out: ScriptureRange[] = [];
  for (const part of text.split(/[;,，、\n]/)) {
    const t = part.trim();
    if (!t) continue;
    const whole = bookId(t, books);
    if (whole) {
      out.push({ book: whole });
      continue;
    }
    out.push(...findMentions(t, books, 10).slice(0, 1));
  }
  return dedupeRanges(out);
}

// ── 가져오기 판정 ─────────────────────────────────────────────────
export type ImportStatus = 'new' | 'same' | 'update' | 'conflict' | 'unclear' | 'verify';
export const STATUS_LABEL: Record<ImportStatus, string> = {
  new: '신규',
  same: '동일 자료 (건너뜀)',
  update: '갱신 후보',
  conflict: '버전 충돌',
  unclear: '출처 불명확',
  verify: '검증 필요',
};
const PERSONAL_TYPES = new Set(['personal', 'reading-note', 'illustration', 'sermon', 'visual']);
export function judge(cand: Resource, existing: Resource[]): { status: ImportStatus; match?: Resource } {
  const same = existing.find((e) => e.hash === cand.hash);
  if (same) return { status: 'same', match: same };
  const ext = cand.source.external;
  if (ext) {
    const m = existing.find((e) => e.source.external?.system === ext.system && e.source.external.id === ext.id && (e.source.external.part ?? '') === (ext.part ?? ''));
    if (m) {
      // 같은 연구 ID: 버전이 같은데 내용이 다르면 충돌, 버전이 다르면 갱신 후보 (자동으로 덮어쓰지 않는다)
      if ((m.version ?? '') === (cand.version ?? '')) return { status: 'conflict', match: m };
      return { status: 'update', match: m };
    }
  } else if (cand.source.name) {
    const m = existing.find((e) => !e.source.external && e.source.name === cand.source.name && e.type === cand.type);
    if (m) return { status: 'update', match: m };
  }
  if (needsVerify(cand)) return { status: 'verify' };
  if (!cand.author && !ext && !cand.biblio?.publisher && !PERSONAL_TYPES.has(cand.type) && cand.source.kind !== 'url') return { status: 'unclear' };
  return { status: 'new' };
}

export async function sha256(data: string | ArrayBuffer) {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const contentHash = (sections: Section[]) => sha256(sections.map((s) => `${s.title ?? ''}\n${s.text}`).join('\n\u0000\n'));

export const newId = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/-/g, '');

// ── 스크립트를 실행하지 않고 JS 객체 리터럴 읽기 (Reader .js 파일용) ──────────
/** `window.X = {...}` / `(root.X||[]).concat([...])` 꼴의 파일에서 리터럴만 읽는다. eval·Function 을 쓰지 않는다. */
export function parseJsLiteral(src: string): unknown {
  const t = src.trim();
  if (t.startsWith('{') || t.startsWith('[')) {
    try {
      return JSON.parse(t);
    } catch {
      /* 아래 관대한 해석기로 */
    }
  }
  // 전역에 ‘바로’ 대입된 리터럴만 읽는다: window.X = {…} · root.X = (root.X||[]).concat([…])
  // 변수·함수 호출로 만든 값(예: .concat(records))은 실행해야 알 수 있으므로 읽지 않는다
  const g = /(?:window|root|globalThis|self)\.[\w$]+\s*=\s*(?:\([^()]*\)\s*\.concat\(\s*)?/.exec(t);
  const at = g ? g.index + g[0].length : -1;
  const start = t.startsWith('{') || t.startsWith('[') ? 0 : at >= 0 && (t[at] === '{' || t[at] === '[') ? at : -1;
  if (start < 0) throw new Error('데이터가 함수·변수로 만들어지는 스크립트입니다 — 실행하지 않으므로 읽을 수 없습니다. Reader JSON(데이터만)으로 내보내 가져오세요');
  let i = start;
  const ws = () => {
    for (;;) {
      while (i < t.length && /\s/.test(t[i])) i++;
      if (t.startsWith('//', i)) i = t.indexOf('\n', i) < 0 ? t.length : t.indexOf('\n', i);
      else if (t.startsWith('/*', i)) i = t.indexOf('*/', i) < 0 ? t.length : t.indexOf('*/', i) + 2;
      else return;
    }
  };
  const str = (): string => {
    const q = t[i++];
    let out = '';
    while (i < t.length && t[i] !== q) {
      if (t[i] === '\\') {
        const n = t[++i];
        if (n === 'u') {
          out += String.fromCharCode(parseInt(t.slice(i + 1, i + 5), 16));
          i += 5;
          continue;
        }
        out += ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '0': '\0' } as Record<string, string>)[n] ?? n;
        i++;
        continue;
      }
      out += t[i++];
    }
    i++;
    return out;
  };
  const val = (depth: number): unknown => {
    if (depth > 60) throw new Error('너무 깊게 중첩된 데이터');
    ws();
    const c = t[i];
    if (c === '{') {
      i++;
      const o: Record<string, unknown> = {};
      for (;;) {
        ws();
        if (t[i] === '}') return i++, o;
        let k: string;
        if (t[i] === '"' || t[i] === "'") k = str();
        else {
          const m2 = /^[A-Za-z_$][\w$]*/.exec(t.slice(i, i + 200));
          if (!m2) throw new Error(`해석할 수 없는 키 (${i})`);
          k = m2[0];
          i += k.length;
        }
        ws();
        if (t[i++] !== ':') throw new Error(`':' 가 필요합니다 (${i})`);
        if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') o[k] = val(depth + 1);
        else val(depth + 1);
        ws();
        if (t[i] === ',') i++;
      }
    }
    if (c === '[') {
      i++;
      const a: unknown[] = [];
      for (;;) {
        ws();
        if (t[i] === ']') return i++, a;
        a.push(val(depth + 1));
        ws();
        if (t[i] === ',') i++;
      }
    }
    if (c === '"' || c === "'") return str();
    const lit = /^(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(t.slice(i, i + 40));
    if (!lit) throw new Error(`지원하지 않는 값 — 함수·변수·계산식은 읽지 않습니다 (${i})`);
    i += lit[0].length;
    return lit[0] === 'true' ? true : lit[0] === 'false' ? false : lit[0] === 'null' ? null : Number(lit[0]);
  };
  return val(0);
}
