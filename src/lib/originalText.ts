/**
 * 원어 본문 (OSHB 구약 · STEPBible TAGNT 신약) — public/original/ 의 빌드 결과를 읽어 JBC 1.1 originalText 로 옮긴다.
 * 빌드: tools/original/build-original.mjs. 개역한글 절에 맞춰 이미 잇거나 보류(hold)한 자료이므로 여기서는 다시 추정하지 않는다.
 * 앱의 원어 본문은 WORBS 전문 연구의 학술 기준 판본(BHS · NA28)과 다르며, 사역 · 개인 원어 연구와도 분리된다.
 */

import { READING_RULES, verseReading, type ReadingStatus } from './originalReading';
import { MORPH_RULES, morphKo } from './originalMorph';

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
  /** JBC 1.2 읽기 도움 (선택): 한글 근사 발음 · SBL 학술 음역 · 규칙 판단 · 한글 형태 해설 · 기본 의미 */
  ko?: string;
  translit?: string;
  rs?: ReadingStatus;
  morphKo?: string;
  gloss?: string;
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
  /** JBC 1.2 — 절 전체 한글 발음 · 학술 음역 (케티브는 빼고 케레로 읽음) */
  reading?: { ko: string; translit: string; verify: number };
}
/** JBC 1.2 — 발음 · 음역 · 형태 해설 · 기본 의미의 규칙 판과 출처 */
export interface JbcReadingSystem {
  id: string;
  language: 'hbo' | 'grc' | 'morph' | 'gloss-hbo' | 'gloss-grc';
  name: string;
  basis: string;
  note?: string;
  source?: string;
  license?: string;
}
export interface GlossTables { he?: { entries: Record<string, [string, string]>; lexicalSourceCommit?: string; reviewSha256?: string }; grc?: { entries: Record<string, string>; lexicalSourceCommit?: string; reviewSha256?: string } }

export function readingSystemsOf(used: OriginalCorpus[], gloss: GlossTables): JbcReadingSystem[] {
  const out: JbcReadingSystem[] = [];
  if (used.includes('oshb')) out.push({ id: READING_RULES.he, language: 'hbo', name: '성서 히브리어 교육용 발음 · SBL 학술 음역', basis: 'SBL Handbook of Style 2판 §5.1 (학술 음역) · 티베리아 모음 부호의 교육용(세파르디 계열) 발음', note: '한글 발음은 근사 표기. 다게쉬 강점은 음역에서 겹쳐 적고 한글은 겹쳐 적지 않음. 유성 쉐와 ㅔ · 무성 쉐와 생략, 끝 파타흐는 자음 앞에서 읽음, 케티브는 읽지 않고 케레로 읽음. 하나님의 이름은 원문 자음 표기 YHWH 와 전통 독법(아도나이)을 따로 표시. 규칙으로 정할 수 없는 곳(카메츠 하툽 추정 · 쉐와 판정 · 모음 겹침)은 rs=verify' });
  if (used.includes('tagnt')) out.push({ id: READING_RULES.grc, language: 'grc', name: '헬라어 에라스무스식 발음 · SBL 학술 음역', basis: 'SBL Handbook of Style 2판 §5.3 · 에라스무스식 학습 발음', note: '한글 발음은 근사 표기. 재구성 코이네식 · 현대 헬라어식과 섞지 않음. 기식(῾)은 h/ㅎ, γγ γκ γξ γχ 의 γ 는 ŋ/ㅇ 받침' });
  out.push({ id: MORPH_RULES, language: 'morph', name: '한글 형태론 해설', basis: 'OSHB 형태 코드표 · STEPBible TAGNT 형태 코드(Robinson 계열)', note: '원본 형태 코드를 바꾸지 않고 해설만 붙임' });
  if (used.includes('oshb') && gloss.he) out.push({ id: 'judebible-gloss-hbo', language: 'gloss-hbo', name: '기본 어휘 의미 (JudeBible 검증 목록)', basis: `JudeBible VERIFIED 한국어 기본 의미, OSHB 표제어로 연결`, source: `lexical source ${gloss.he.lexicalSourceCommit ?? ''} · review ${gloss.he.reviewSha256 ?? ''}`, license: 'CC BY 4.0 (OSHB lexical index) · 한국어 기본 의미는 JudeBible 검토 결과' });
  if (used.includes('tagnt') && gloss.grc) out.push({ id: 'judebible-gloss-grc', language: 'gloss-grc', name: '기본 어휘 의미 (JudeBible 검증 목록)', basis: 'JudeBible VERIFIED 한국어 기본 의미, Strong 번호로 연결하되 표제어가 TAGNT 와 같은 낱말만', source: `lexical source ${gloss.grc.lexicalSourceCommit ?? ''} · review ${gloss.grc.reviewSha256 ?? ''}`, license: 'Dodson 사전 CC0 연결 · 한국어 기본 의미는 JudeBible 검토 결과' });
  return out;
}

/** 낱말 배열에 읽기 도움을 붙인다 (원문 낱말 · 형태 코드는 그대로) */
export function withReading(corpus: OriginalCorpus, words: JbcOriginalWord[], gloss: GlossTables) {
  const r = verseReading(corpus, words.map((x) => ({ w: x.w, lemma: x.lemma, flag: x.flag, morph: x.morph })));
  const ws = words.map((x, i) => {
    const wr = r.words[i];
    const key = corpus === 'oshb' ? x.lemma.split('/').pop()!.trim() : String(parseInt((x.strong ?? '').replace(/^G/, ''), 10));
    const g = corpus === 'oshb' ? gloss.he?.entries[key]?.[1] : gloss.grc?.entries[key];
    return { ...x, ko: wr.ko, translit: wr.translit, rs: wr.status, morphKo: morphKo(corpus, x.morph), ...(g ? { gloss: g } : {}) };
  });
  return { words: ws, reading: { ko: r.ko, translit: r.translit, verify: r.words.filter((w) => w.status === 'verify').length } };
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
export function originalVerses(file: BookFile, want: { chapter: number; verse: number }[], morphology: boolean, gloss?: GlossTables): JbcOriginalVerse[] {
  const holds = new Map(file.holds.map((h) => [h.ref, h]));
  const absent = new Map((file.absent ?? []).map((a) => [a.ref, a]));
  const out: JbcOriginalVerse[] = [];
  for (const { chapter, verse } of want) {
    const k = `${chapter}:${verse}`;
    const base = { book: file.book, chapter, verse, corpus: file.corpus };
    const x = file.v[k];
    if (x) {
      let words = toWords(file.corpus, x.w);
      let reading: JbcOriginalVerse['reading'];
      if (gloss) ({ words, reading } = withReading(file.corpus, words, gloss));
      const arc = file.corpus === 'oshb' ? words.filter((y) => y.morph.startsWith('A')).length : 0;
      out.push({
        ...base,
        language: file.corpus === 'tagnt' ? 'grc' : arc === 0 ? 'hbo' : arc === words.length ? 'arc' : 'hbo+arc',
        status: 'ok', text: originalPlain(words, file.corpus), ...(reading ? { reading } : {}), ...(morphology || gloss ? { words } : {}),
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
export async function loadOriginal(verses: { book: string; chapter: number; verse: number }[], morphology: boolean, base = import.meta.env.BASE_URL, readingAid = false) {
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
  for (const b of byBook.keys()) used.add(corpusOf(b));
  const gloss: GlossTables | undefined = readingAid
    ? { ...(used.has('oshb') ? { he: await get<NonNullable<GlossTables['he']>>('gloss/he.json') } : {}), ...(used.has('tagnt') ? { grc: await get<NonNullable<GlossTables['grc']>>('gloss/grc.json') } : {}) }
    : undefined;
  for (const [book, want] of byBook) {
    const corpus = corpusOf(book);
    out.push(...originalVerses(await get<BookFile>(`${corpus}/${book}.json`), want, morphology, gloss));
  }
  const usedL = (['oshb', 'tagnt'] as const).filter((c) => used.has(c));
  return { verses: out, editions: editionsOf(index, usedL), ...(gloss ? { readingSystems: readingSystemsOf(usedL, gloss) } : {}) };
}
