/**
 * 원어 본문 (OSHB 구약 · STEPBible TAGNT 신약) — public/original/ 의 빌드 결과를 읽어 JBC 1.1 originalText 로 옮긴다.
 * 빌드: tools/original/build-original.mjs. 개역한글 절에 맞춰 이미 잇거나 보류(hold)한 자료이므로 여기서는 다시 추정하지 않는다.
 * 앱의 원어 본문은 WORBS 전문 연구의 학술 기준 판본(BHS · NA28)과 다르며, 사역 · 개인 원어 연구와도 분리된다.
 */

export type OriginalCorpus = 'oshb' | 'tagnt';
export interface JbcOriginalWord {
  w: string;
  /** OSHB: lemma 칸(Strong 번호, 접두 형태소 포함) · TAGNT: 사전형 */
  lemma: string;
  /** TAGNT dStrong (OSHB 는 lemma 가 Strong 번호) */
  strong?: string;
  morph: string;
  /** k=크티브 · q=케레 · o=THGNT 에서 낱말 순서가 다름 */
  flag?: 'k' | 'q' | 'o';
}
export interface JbcOriginalVerse {
  book: string;
  chapter: number;
  verse: number;
  corpus: OriginalCorpus;
  language: 'hbo' | 'arc' | 'hbo+arc' | 'grc';
  /** ok = 연결됨 · hold = 장절 대응이 확인되지 않아 잇지 않음 · absent = 읽기 본문 판에 없는 절 */
  status: 'ok' | 'hold' | 'absent';
  /** 읽기용 본문 (형태소 구분 / 제거, 크티브 뒤 [케레]) — status 가 ok 일 때만 */
  text: string;
  words?: JbcOriginalWord[];
  /** 원문 절 번호가 개역한글과 다를 때 원문 쪽 장:절 */
  src?: string[];
  mapping?: 'identity' | 'offset' | 'merge' | 'krv-merge' | 'reviewed-nrsv';
  note?: string;
}
export interface JbcEdition {
  id: OriginalCorpus;
  name: string;
  testament: 'OT' | 'NT';
  version?: string;
  commit: string;
  source: string;
  textBasis: string;
  license: string;
  attribution: string;
  changes: string;
}

interface BookFile {
  corpus: OriginalCorpus;
  book: string;
  v: Record<string, { w: string[][]; src?: string[]; map?: string }>;
  holds: { ref: string; code: string; note?: string; into?: string; editions?: string[] }[];
  absent?: { ref: string; editions: string[] }[];
}

const NT = new Set(['MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV']);
export const corpusOf = (book: string): OriginalCorpus => (NT.has(book) ? 'tagnt' : 'oshb');

const HOLD_TEXT: Record<string, string> = {
  SPLIT_BOUNDARY_UNRESOLVED: '원문 한 절이 개역한글 여러 절로 나뉘는 곳 — 경계 미확인',
  KRV_SPECIFIC_EXCEPTION: '개역한글 고유 절 구성 — 경계 미확인',
  MISSING_IN_SOURCE: '원문 대응 절 없음',
  KRV_MERGE_WITH_OFFSET: '개역한글 합침과 원문 절 번호 차이가 겹치는 곳 — 경계 미확인',
  KRV_MERGE_WITH_BOUNDARY: '개역한글 합침과 판별 절 경계 차이가 겹치는 곳 — 경계 미확인',
  VERSE_BOUNDARY_DIFFERS: 'KJV · NRSV 절 경계가 다른 곳(또는 그 앞뒤 절) — 개역한글 경계 미확인',
  VERSE_BOUNDARY_REVIEWED_HOLD: '대조 결과 개역한글 경계가 어느 판과도 다름',
  JUDEBIBLE_EXCEPTION: 'JudeBible 장절 대응표의 예외 절 — 경계 미확인',
  EDITION_MARK_INCONSISTENT: '원자료의 판 표시가 앞뒤 절과 맞지 않음',
  NO_SOURCE_VERSE: '원문 대응 절 없음',
};

const ED_NAME: Record<string, string> = { NA28: 'NA28', NA27: 'NA27', Tyn: 'THGNT', SBL: 'SBLGNT', WH: 'WH', Treg: 'Tregelles', TR: 'TR', Byz: 'Byz', KJV: 'KJV' };

/** 읽기용 본문 — 형태소 구분 '/' 를 지우고, 마깁(־) 뒤는 붙이고, 크티브 뒤에 [케레] */
export function originalPlain(words: JbcOriginalWord[], corpus: OriginalCorpus): string {
  let s = '';
  for (const x of words) {
    let t = x.w.replace(/\//g, '');
    if (corpus === 'tagnt') t = t.replace(/¶/g, '');
    if (x.flag === 'q') t = `[${t}]`;
    if (s && !s.endsWith('־')) s += ' ';
    s += t;
  }
  return s.replace(/\s+/g, ' ').trim();
}

const toWords = (corpus: OriginalCorpus, w: string[][]): JbcOriginalWord[] =>
  w.map((a) =>
    corpus === 'oshb'
      ? { w: a[0], lemma: a[1], morph: a[2], ...(a[3] ? { flag: a[3] as 'k' | 'q' } : {}) }
      : { w: a[0], strong: a[1], morph: a[2], lemma: a[3], ...(a[4] ? { flag: a[4] as 'o' } : {}) },
  );

/** 책 파일 하나를 JBC originalText 로 (지정한 절만) */
export function originalVerses(file: BookFile, want: { chapter: number; verse: number }[], morphology: boolean): JbcOriginalVerse[] {
  const holds = new Map(file.holds.map((h) => [h.ref, h]));
  const absent = new Map((file.absent ?? []).map((a) => [a.ref, a]));
  const out: JbcOriginalVerse[] = [];
  for (const { chapter, verse } of want) {
    const k = `${chapter}:${verse}`;
    const base = { book: file.book, chapter, verse, corpus: file.corpus };
    const x = file.v[k];
    if (x) {
      const words = toWords(file.corpus, x.w);
      const arc = file.corpus === 'oshb' ? words.filter((y) => y.morph.startsWith('A')).length : 0;
      out.push({
        ...base,
        language: file.corpus === 'tagnt' ? 'grc' : arc === 0 ? 'hbo' : arc === words.length ? 'arc' : 'hbo+arc',
        status: 'ok', text: originalPlain(words, file.corpus), ...(morphology ? { words } : {}),
        ...(x.src ? { src: x.src } : {}), mapping: (x.map ?? 'identity') as JbcOriginalVerse['mapping'],
      });
      continue;
    }
    const lang = file.corpus === 'tagnt' ? 'grc' : 'hbo';
    const a = absent.get(k);
    if (a) { out.push({ ...base, language: lang, status: 'absent', text: '', note: `THGNT 읽기 본문에 없는 절 (${a.editions.map((e) => ED_NAME[e] ?? e).join(' · ')} 에 있음)` }); continue; }
    const h = holds.get(k);
    if (h?.code === 'KRV_INCLUDED_IN') { out.push({ ...base, language: lang, status: 'hold', text: '', note: `개역한글이 ${h.into?.split(':')[1]}절에 합친 절 — 원어는 ${h.into?.split(':')[1]}절에 함께 실음` }); continue; }
    out.push({ ...base, language: lang, status: 'hold', text: '', note: `원어 연결 보류: ${(h && (HOLD_TEXT[h.code] ?? h.code)) || '원문 대응 절 없음'}` });
  }
  return out;
}

export function editionsOf(index: { corpora: Record<string, Record<string, unknown>> }, used: OriginalCorpus[]): JbcEdition[] {
  return used.map((id) => {
    const c = index.corpora[id] as Record<string, string>;
    return {
      id, name: c.name, testament: id === 'oshb' ? 'OT' : 'NT', ...(c.version ? { version: c.version } : {}), commit: c.commit, source: c.source,
      textBasis: id === 'oshb' ? `${c.text}; ${c.analysis}` : c.textBasis, license: c.license, attribution: c.attribution, changes: c.changes,
    };
  });
}

/** 앱에서: public/original/ 를 읽어 범위의 원어 본문을 만든다 */
export async function loadOriginal(verses: { book: string; chapter: number; verse: number }[], morphology: boolean, base = import.meta.env.BASE_URL) {
  const get = async <T,>(p: string): Promise<T> => {
    const r = await fetch(`${base}original/${p}`);
    if (!r.ok) throw new Error(`원어 본문을 읽지 못했습니다 (${p}: ${r.status})`);
    return r.json() as Promise<T>;
  };
  const index = await get<{ corpora: Record<string, Record<string, unknown>> }>('index.json');
  const byBook = new Map<string, { chapter: number; verse: number }[]>();
  for (const v of verses) (byBook.get(v.book) ?? byBook.set(v.book, []).get(v.book)!).push({ chapter: v.chapter, verse: v.verse });
  const out: JbcOriginalVerse[] = [];
  const used = new Set<OriginalCorpus>();
  for (const [book, want] of byBook) {
    const corpus = corpusOf(book);
    used.add(corpus);
    out.push(...originalVerses(await get<BookFile>(`${corpus}/${book}.json`), want, morphology));
  }
  return { verses: out, editions: editionsOf(index, (['oshb', 'tagnt'] as const).filter((c) => used.has(c))) };
}
