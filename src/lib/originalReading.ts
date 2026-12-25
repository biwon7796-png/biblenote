/* 원어 발음 · 음역 (BN-PA-ORIGINAL-LANGUAGE-READING-SUPPORT-01)
 *
 * 히브리어 · 아람어: 성서 히브리어 교육용 발음(티베리아 부호, 세파르디 계열 학습 발음) → 한글 근사 표기,
 *                   SBL Handbook of Style 2판 학술 음역(§5.1.1).
 * 헬라어:           에라스무스식 발음 → 한글 근사 표기, SBL 헬라어 음역(§5.3).
 * 원문은 바꾸지 않는다. 규칙으로 정할 수 없는 곳(카메츠 하툽 추정, 쉬/신 점 없음 등)은 notes 에 남기고
 * 확인 대상으로 표시한다. 발음을 지어내지 않는다 — 케티브는 발음하지 않고, 하나님의 이름은 원문 자음 표기 + 전통 독법.
 * 이 모듈은 import 가 없어 Node 시험 · 빌드 도구에서도 그대로 쓴다. */

export const READING_RULES = { he: 'bn-read-he/1', grc: 'bn-read-grc/1' } as const;

export type ReadingStatus = 'ok' | 'verify' | 'ketiv' | 'divine-name';
export interface WordReading {
  /** 한글 근사 발음 (케티브는 빈 문자열) */
  ko: string;
  /** SBL 학술 음역 */
  translit: string;
  status: ReadingStatus;
  /** 규칙 판단 기록: qamets-qatan · shin-undotted · sheva-after-long … */
  notes?: string[];
  /** 하나님의 이름: 원문 자음 표기 YHWH 와 따로 보이는 전통 독법 */
  reading?: string;
}

/* ───────── 한글 조합 ───────── */
const ONSET = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const VOWEL = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const CODA = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
interface Syl { on: string; v: string; coda: string }
const compose = (s: Syl) => String.fromCharCode(0xac00 + (ONSET.indexOf(s.on) * 21 + VOWEL.indexOf(s.v)) * 28 + CODA.indexOf(s.coda));
const decompose = (ch: string): Syl => {
  const k = ch.charCodeAt(0) - 0xac00;
  return { on: ONSET[Math.floor(k / 588)], v: VOWEL[Math.floor((k % 588) / 28)], coda: CODA[k % 28] };
};
const Y_VOWEL: Record<string, string> = { 'ㅏ': 'ㅑ', 'ㅔ': 'ㅖ', 'ㅗ': 'ㅛ', 'ㅜ': 'ㅠ', 'ㅣ': 'ㅣ', 'ㅟ': 'ㅟ' };

/** 한글 낱소리 줄: {on 첫소리 · v 모음 | null(받침 후보) · yGlide(y 반모음) · sh(š)} → 한글 */
interface KUnit { on: string; v: string | null; y?: boolean; codaAs?: string; codaSyl?: string }
function hangul(units: KUnit[]): string {
  const out: Syl[] = [];
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.v) {
      let v = u.v;
      if (u.y) v = Y_VOWEL[v] || v;
      // ㄹ 첫소리가 모음 사이에 오면 앞 음절에 ㄹ 받침 (외래어 표기 관례: 엘로힘)
      const prev = out[out.length - 1];
      if (u.on === 'ㄹ' && u.codaAs === 'lateral' && prev && !prev.coda && prev.v) prev.coda = 'ㄹ';
      out.push({ on: u.on, v, coda: '' });
      continue;
    }
    // 모음 없는 자음: 받침이 될 수 있으면 앞 음절에, 아니면 ㅡ 음절
    const prev = out[out.length - 1];
    if (u.codaSyl === '' && !u.codaAs) continue; // 소리 없음 (알레프 · 아인 등)
    if (u.codaAs && u.codaAs !== 'lateral' && prev && !prev.coda && prev.v && CODA.includes(u.codaAs)) { prev.coda = u.codaAs; continue; }
    if (u.codaSyl === '') continue;
    if (u.codaAs === 'lateral' && prev && !prev.coda) { prev.coda = 'ㄹ'; continue; }
    const syl = u.codaSyl ?? u.on;
    if (syl.length === 1 && ONSET.includes(syl)) out.push({ on: syl, v: 'ㅡ', coda: '' });
    else for (const ch of syl) out.push(decompose(ch)); // 미리 만든 음절(쉬 · 크 · 이 등)
  }
  return out.map(compose).join('');
}

/* ───────── 히브리어 · 아람어 ───────── */
const HE = {
  SHEVA: '\u05B0', HATEF_SEGOL: '\u05B1', HATEF_PATAH: '\u05B2', HATEF_QAMATS: '\u05B3', HIRIQ: '\u05B4', TSERE: '\u05B5', SEGOL: '\u05B6',
  PATAH: '\u05B7', QAMATS: '\u05B8', HOLAM: '\u05B9', HOLAM_HASER: '\u05BA', QUBUTS: '\u05BB', DAGESH: '\u05BC', METEG: '\u05BD',
  MAQAF: '\u05BE', RAFE: '\u05BF', SHIN_DOT: '\u05C1', SIN_DOT: '\u05C2', QAMATS_QATAN: '\u05C7',
};
const HE_CONS: Record<string, [string, string]> = {
  // 글자 → [SBL, 한글 키]
  'א': ['ʾ', 'ʾ'], 'ב': ['b', 'b'], 'ג': ['g', 'g'], 'ד': ['d', 'd'], 'ה': ['h', 'h'], 'ו': ['w', 'w'], 'ז': ['z', 'z'], 'ח': ['ḥ', 'ḥ'],
  'ט': ['ṭ', 't'], 'י': ['y', 'y'], 'כ': ['k', 'k'], 'ך': ['k', 'k'], 'ל': ['l', 'l'], 'מ': ['m', 'm'], 'ם': ['m', 'm'], 'נ': ['n', 'n'],
  'ן': ['n', 'n'], 'ס': ['s', 's'], 'ע': ['ʿ', 'ʿ'], 'פ': ['p', 'p'], 'ף': ['p', 'p'], 'צ': ['ṣ', 'ts'], 'ץ': ['ṣ', 'ts'], 'ק': ['q', 'k'],
  'ר': ['r', 'r'], 'ש': ['š', 'sh'], 'ת': ['t', 't'],
};
const BGDKPT = new Set(['ב', 'ג', 'ד', 'כ', 'ך', 'פ', 'ף', 'ת']);
const GUTTURAL = new Set(['א', 'ה', 'ח', 'ע', 'ר']);
const FINAL_OF: Record<string, string> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };

interface HeCluster { l: string; vowel: string | null; dagesh: boolean; meteg: boolean; shin: 'š' | 'ś' | null; holamHaser: boolean; rafe: boolean }
function heClusters(word: string): HeCluster[] {
  const out: HeCluster[] = [];
  for (const ch of word.normalize('NFD')) {
    if (HE_CONS[ch]) { out.push({ l: ch, vowel: null, dagesh: false, meteg: false, shin: null, holamHaser: false, rafe: false }); continue; }
    const c = out[out.length - 1];
    if (!c) continue;
    if (ch === HE.DAGESH) c.dagesh = true;
    else if (ch === HE.METEG) c.meteg = true;
    else if (ch === HE.RAFE) c.rafe = true;
    else if (ch === HE.SHIN_DOT) c.shin = 'š';
    else if (ch === HE.SIN_DOT) c.shin = 'ś';
    else if (ch === HE.HOLAM_HASER) { c.holamHaser = true; c.vowel = c.vowel ? c.vowel + HE.HOLAM : HE.HOLAM; }
    else if (ch >= HE.SHEVA && ch <= HE.QUBUTS || ch === HE.QAMATS_QATAN) c.vowel = c.vowel ? c.vowel + ch : ch;
  }
  return out;
}
/** 부호 정리: 형태소 구분 '/', 악센트, 소프 파숙 · 파섹 · 점 표지 제거. 마케프는 남김 */
export function hebrewClean(s: string): string {
  return s.normalize('NFD').replace(/\//g, '').replace(/[\u0591-\u05AF\u05C0\u05C3-\u05C6]/g, '');
}

interface HeSeg { sbl: string; ko: string; v: string | null; vs: string; double: boolean; sheva?: 'vocal' | 'silent'; furtive?: boolean; mater?: boolean }

const VOWEL_SBL: Record<string, string> = {
  [HE.HATEF_SEGOL]: 'ĕ', [HE.HATEF_PATAH]: 'ă', [HE.HATEF_QAMATS]: 'ŏ', [HE.HIRIQ]: 'i', [HE.TSERE]: 'ē', [HE.SEGOL]: 'e', [HE.PATAH]: 'a',
  [HE.QAMATS]: 'ā', [HE.HOLAM]: 'ō', [HE.QUBUTS]: 'u', [HE.QAMATS_QATAN]: 'o',
};
const LONG = new Set(['ā', 'ē', 'ō', 'î', 'ê', 'ô', 'û', 'â']);

/** 형태 코드(OSHB) 중 이 부분 낱말의 품사 정보: verbPerfLike = 동사 완료 · 분사(첫 카메츠가 긴 모음), wayyiqtol */
interface HeMorph { verbLong?: boolean; wayyiqtol?: boolean }
function hebrewSubword(cl: HeCluster[], beforeMaqaf: boolean, notes: Set<string>, mo: HeMorph = {}): HeSeg[] {
  const n = cl.length;
  const seg: HeSeg[] = [];
  const vowelOf = (i: number) => cl[i]?.vowel ?? null;
  // 1) 모음 글자(마테르) 판정
  const mater = new Array(n).fill(false) as boolean[];
  for (let i = 0; i < n; i++) {
    const c = cl[i], prevV = i > 0 ? vowelOf(i - 1) : null;
    if (c.l === 'ו' && !c.vowel && c.dagesh && (i === 0 || !prevV)) mater[i] = true; // 슈렉
    else if (c.l === 'ו' && c.vowel === HE.HOLAM && !c.holamHaser && !c.dagesh && i > 0 && !prevV) mater[i] = true; // 홀렘 와우
    else if (c.l === 'י' && !c.vowel && !c.dagesh && i > 0 && prevV && [HE.HIRIQ, HE.TSERE, HE.SEGOL].includes(prevV)) mater[i] = true;
    else if (c.l === 'ה' && i === n - 1 && !c.vowel && !c.dagesh && i > 0 && prevV && [HE.QAMATS, HE.SEGOL, HE.TSERE, HE.HOLAM].includes(prevV)) mater[i] = true;
  }
  // 2) 카메츠 하툽 추정 (원문에 U+05C7 표시가 없음)
  const qatan = new Array(n).fill(false) as boolean[];
  for (let i = 0; i < n; i++) {
    if (vowelOf(i) !== HE.QAMATS || cl[i].meteg) continue;
    const nx = cl[i + 1], nn = cl[i + 2];
    if (beforeMaqaf && nx && i + 1 === n - 1 && !nx.vowel && !mater[i + 1]) { qatan[i] = true; notes.add('qamets-qatan-maqaf'); continue; } // כָּל־ (마케프 앞 닫힌 비강세 음절: 확정)
    // 동사 완료 · 분사의 카메츠는 긴 모음(נָתְנוּ nātənû), 그 밖의 카메츠+쉐와는 하툽 추정(חָכְמָה) — 확인 대상
    const n2 = cl[i + 2];
    const quiet2 = n2 && i + 2 === n - 1 && !n2.vowel && (n2.l === 'א' || (n2.l === 'ה' && !n2.dagesh)); // שָׁוְא šāwʾ
    // 카메츠 + 요드 · 와우 쉐와(לָיְלָה lāylâ)는 하툽으로 보지 않음
    if (nx && nx.vowel === HE.SHEVA && i + 1 < n - 1 && !nx.dagesh && !mater[i + 1] && !mo.verbLong && !quiet2 && nx.l !== 'י' && nx.l !== 'ו') { qatan[i] = true; notes.add('qamets-qatan'); continue; }
    // 와익톨 끝 닫힌 음절(강세 물러남): וַיָּמָת wayyāmot — 확인 대상
    if (mo.wayyiqtol && nx && i + 1 === n - 1 && !nx.vowel && !mater[i + 1] && nx.l !== 'א' && vowelOf(i - 1) === HE.QAMATS) { qatan[i] = true; notes.add('qamets-qatan'); continue; }
    if (nx && nx.vowel === HE.HATEF_QAMATS) { qatan[i] = true; notes.add('qamets-qatan'); continue; } // פָּעֳלוֹ
    void nn;
  }
  // 3) 낱소리 만들기
  let prevFull: string | null = null; // 앞 자음의 실제 모음 소리 (쉐와 무성 · 없음이면 null)
  for (let i = 0; i < n; i++) {
    const c = cl[i];
    if (mater[i]) {
      const p = seg[seg.length - 1];
      const val = c.l === 'ו' ? (c.dagesh ? 'û' : 'ô') : c.l === 'י' ? (p && p.v === 'i' ? 'î' : 'ê') : ({ 'ā': 'â', 'e': 'ê', 'ē': 'ê', 'ō': 'ô' } as Record<string, string>)[p?.v || ''] || '';
      if (c.l === 'ו' && (!p || p.v)) { // 낱말 첫머리 슈렉(וּ) 또는 모음 뒤 — 홀로 선 모음
        seg.push({ sbl: '', ko: 'ʾ', v: val, vs: val, double: false, mater: true });
      } else if (p) { p.v = val; p.vs = val; p.mater = true; }
      prevFull = val;
      continue;
    }
    let [sbl, ko] = HE_CONS[c.l];
    if (c.l === 'ש') {
      if (c.shin === 'ś') { sbl = 'ś'; ko = 's'; }
      else if (!c.shin) notes.add('shin-undotted');
    }
    const atStart = i === 0;
    let double = false;
    if (c.dagesh && !atStart) {
      if (c.l === 'ה' && i === n - 1) { /* 마픽: 자음 h */ }
      else if (BGDKPT.has(c.l)) double = prevFull !== null; // 모음 뒤면 강점, 아니면 약점
      else if (!GUTTURAL.has(c.l)) double = true;
    }
    // 모음
    let v: string | null = null, sheva: HeSeg['sheva'];
    const raw = c.vowel;
    if (raw && raw.includes(HE.SHEVA) && raw.length === 1) {
      const last = i === n - 1 || cl.slice(i + 1).every((x) => x.vowel === HE.SHEVA || (!x.vowel && !mater[cl.indexOf(x)]));
      const nextSame = cl[i + 1] && (FINAL_OF[cl[i + 1].l] || cl[i + 1].l) === (FINAL_OF[c.l] || c.l);
      const prevSeg = seg[seg.length - 1];
      const prevSilentSheva = prevSeg && prevSeg.sheva === 'silent';
      if (last) sheva = 'silent';
      else if (atStart || (seg.length === 0)) sheva = 'vocal';
      else if (double) sheva = 'vocal';
      else if (prevSilentSheva) sheva = 'vocal';
      else if (nextSame) sheva = 'vocal';
      // 긴 모음 뒤 쉐와는 유성. 카메츠(ā)만 하툽일 수 있어 판정이 갈리므로 확인 대상, 모음 글자(û ô î ê) · 체레 · 홀렘 뒤는 확정
      else if (prevFull && LONG.has(prevFull) && !(prevSeg && prevSeg.vs === 'o')) { sheva = 'vocal'; if (prevFull === 'ā') notes.add('sheva-after-long'); }
      else sheva = 'silent';
      v = sheva === 'vocal' ? 'ə' : null;
    } else if (raw) {
      const full = [...raw].filter((x) => VOWEL_SBL[x]).sort((a, b) => (a === HE.HIRIQ ? 1 : 0) - (b === HE.HIRIQ ? 1 : 0));
      v = qatan[i] ? 'o' : VOWEL_SBL[full[0]] ?? null;
      // 모음 둘(영구 케레 יְרוּשָׁלַ͏ִם): 앞 모음 + y + 뒤 모음 (yərûšālayim) — 확인 대상
      if (full.length > 1) { v = VOWEL_SBL[full[0]] + 'y' + VOWEL_SBL[full[1]]; notes.add('vowel-stack'); }
    }
    // 끝 파타흐: 낱말 끝 ח · ע · הּ 아래 파타흐는 자음 앞에서 읽음
    if (i === n - 1 && v === 'a' && (c.l === 'ח' || c.l === 'ע' || (c.l === 'ה' && c.dagesh))) {
      seg.push({ sbl: '', ko: 'ʾ', v: 'a', vs: 'a', double: false, furtive: true });
      seg.push({ sbl, ko, v: null, vs: '', double: false });
      prevFull = null;
      continue;
    }
    seg.push({ sbl, ko, v, vs: v || '', double, sheva });
    // 모음 없는 알레프(쉼 알레프 וַיֹּאמְרוּ)는 앞 모음을 그대로 이어 받음
    if (c.l === 'א' && !v && !sheva && i > 0) continue;
    prevFull = sheva === 'silent' || !v ? null : v === 'ə' ? null : v;
  }
  return seg;
}

const HE_KO_ON: Record<string, string> = { b: 'ㅂ', g: 'ㄱ', d: 'ㄷ', h: 'ㅎ', w: 'ㅂ', z: 'ㅈ', 'ḥ': 'ㅎ', t: 'ㅌ', k: 'ㅋ', l: 'ㄹ', m: 'ㅁ', n: 'ㄴ', s: 'ㅅ', p: 'ㅍ', ts: 'ㅊ', r: 'ㄹ', sh: 'ㅅ', y: 'ㅇ', 'ʾ': 'ㅇ', 'ʿ': 'ㅇ' };
const HE_KO_V: Record<string, string> = { a: 'ㅏ', 'ā': 'ㅏ', 'ă': 'ㅏ', 'â': 'ㅏ', e: 'ㅔ', 'ē': 'ㅔ', 'ĕ': 'ㅔ', 'ê': 'ㅔ', 'ə': 'ㅔ', i: 'ㅣ', 'î': 'ㅣ', o: 'ㅗ', 'ō': 'ㅗ', 'ŏ': 'ㅗ', 'ô': 'ㅗ', u: 'ㅜ', 'û': 'ㅜ' };
const HE_KO_CODA: Record<string, [string | undefined, string]> = {
  // 한글 키 → [받침, 받침이 안 될 때 쓰는 음절]
  m: ['ㅁ', '므'], n: ['ㄴ', '느'], l: ['lateral', '르'], 'ʾ': [undefined, ''], 'ʿ': [undefined, ''], h: [undefined, '흐'], 'ḥ': [undefined, '흐'],
  y: [undefined, '이'], w: [undefined, '브'], sh: [undefined, '쉬'], ts: [undefined, '츠'], b: [undefined, '브'], g: [undefined, '그'], d: [undefined, '드'],
  z: [undefined, '즈'], t: [undefined, '트'], k: [undefined, '크'], s: [undefined, '스'], p: [undefined, '프'], r: [undefined, '르'],
};
function hebrewKorean(seg: HeSeg[]): string {
  const units: KUnit[] = [];
  for (let i = 0; i < seg.length; i++) {
    const s = seg[i];
    if (s.v && s.v.includes('y')) { // 겹 모음 ayi → 아 + 이
      const [a, b] = s.v.split('y');
      units.push({ on: HE_KO_ON[s.ko] || 'ㅇ', v: HE_KO_V[a], codaAs: s.ko === 'l' ? 'lateral' : undefined });
      units.push({ on: 'ㅇ', v: HE_KO_V[b] });
      continue;
    }
    if (s.v) {
      const kv = HE_KO_V[s.v];
      if (s.ko === 'sh') units.push({ on: 'ㅅ', v: ({ 'ㅏ': 'ㅑ', 'ㅔ': 'ㅞ', 'ㅗ': 'ㅛ', 'ㅜ': 'ㅠ', 'ㅣ': 'ㅟ' } as Record<string, string>)[kv] || kv });
      else units.push({ on: HE_KO_ON[s.ko] || 'ㅇ', v: kv, y: s.ko === 'y', codaAs: s.ko === 'l' ? 'lateral' : undefined });
    } else {
      // ָיו 끝: 요드는 소리 없음 (데바라브)
      if (s.ko === 'y' && seg[i + 1] && seg[i + 1].ko === 'w' && i + 1 === seg.length - 1 && seg[i - 1]?.v === 'ā') continue;
      const [coda, syl] = HE_KO_CODA[s.ko] || [undefined, '으'];
      units.push({ on: HE_KO_ON[s.ko] || 'ㅇ', v: null, codaAs: coda, codaSyl: syl });
    }
  }
  return hangul(units);
}

function hebrewSbl(seg: HeSeg[]): string {
  return seg.map((s) => (s.double ? s.sbl + s.sbl : s.sbl) + (s.v || '')).join('');
}

/** 히브리어 · 아람어 한 낱말 (OSHB 표기 그대로, 형태소 '/' 포함 가능) */
export function hebrewReading(surface: string, opts: { lemma?: string; flag?: string; morph?: string } = {}): WordReading {
  const lemma = opts.lemma || '';
  if (opts.flag === 'k') return { ko: '', translit: '', status: 'ketiv', notes: ['ketiv — 케레로 읽음'] };
  const lemParts = lemma.split('/');
  const last = lemParts[lemParts.length - 1].trim();
  const divine = /^306[89]\b/.test(last);
  const clean = hebrewClean(surface);
  const parts = clean.split(HE.MAQAF);
  const notes = new Set<string>();
  const ko: string[] = [], tr: string[] = [];
  if (divine) {
    // 원문 자음 표기는 YHWH, 전통 독법은 따로. 앞붙이(접두 형태소)는 규칙대로 읽음
    const raw = surface.normalize('NFD').split('/');
    const prefix = raw.length > 1 ? hebrewClean(raw.slice(0, -1).join('')) : '';
    const reading = last.startsWith('3069') ? '엘로힘' : '아도나이';
    let pk = '', pt = '';
    if (prefix) { const sg = hebrewSubword(heClusters(prefix), false, notes); pk = hebrewKorean(sg); pt = hebrewSbl(sg); }
    return { ko: (pk ? pk + '-' : '') + reading, translit: pt + 'YHWH', status: 'divine-name', reading, notes: [last.startsWith('3069') ? 'YHWH — 아도나이 뒤라 엘로힘으로 읽는 전통' : 'YHWH — 전통 독법 아도나이'] };
  }
  // 형태 코드: 'HVqp3cp' · 'HC/Vqw3ms' — 동사 완료(p) · 분사(r s) · 와익톨(w)
  const mparts = (opts.morph || '').replace(/^[HA]/, '').split('/');
  const verb = mparts.find((m) => m.startsWith('V')) || '';
  const mo: HeMorph = { verbLong: /^V.[pqrs]/.test(verb), wayyiqtol: /^V.w/.test(verb) };
  parts.forEach((p, k) => {
    if (!p) return;
    const sg = hebrewSubword(heClusters(p), k < parts.length - 1, notes, mo);
    ko.push(hebrewKorean(sg));
    tr.push(hebrewSbl(sg));
  });
  // 규칙으로 정할 수 없는 곳은 확인 대상: 쉬/신 점 없음, 모음 겹침, 쉐와 · 카메츠 추정(마케프 앞 כָּל־ 형은 확정)
  const status: ReadingStatus = ['shin-undotted', 'vowel-stack', 'sheva-after-long', 'qamets-qatan'].some((k) => notes.has(k)) ? 'verify' : 'ok';
  return { ko: ko.join('-'), translit: tr.join('-'), status, ...(notes.size ? { notes: [...notes] } : {}) };
}

/* ───────── 헬라어 ───────── */
const GR_SBL: Record<string, string> = {
  'α': 'a', 'β': 'b', 'γ': 'g', 'δ': 'd', 'ε': 'e', 'ζ': 'z', 'η': 'ē', 'θ': 'th', 'ι': 'i', 'κ': 'k', 'λ': 'l', 'μ': 'm', 'ν': 'n', 'ξ': 'x',
  'ο': 'o', 'π': 'p', 'ρ': 'r', 'σ': 's', 'ς': 's', 'τ': 't', 'υ': 'y', 'φ': 'ph', 'χ': 'ch', 'ψ': 'ps', 'ω': 'ō',
};
const GR_VOW = new Set(['α', 'ε', 'η', 'ι', 'ο', 'υ', 'ω']);
const DIPH = new Set(['αι', 'ει', 'οι', 'υι', 'αυ', 'ευ', 'ηυ', 'ου']);
interface GrCh { b: string; rough: boolean; diaer: boolean; sub: boolean; cap: boolean }
function grChars(word: string): GrCh[] {
  const out: GrCh[] = [];
  for (const ch of word.normalize('NFD')) {
    const low = ch.toLowerCase();
    if (GR_SBL[low]) { out.push({ b: low, rough: false, diaer: false, sub: false, cap: ch !== low }); continue; }
    const c = out[out.length - 1];
    if (!c) continue;
    if (ch === '\u0314') c.rough = true;
    else if (ch === '\u0308') c.diaer = true;
    else if (ch === '\u0345') c.sub = true;
  }
  return out;
}
const GR_KO_ON: Record<string, string> = { 'β': 'ㅂ', 'γ': 'ㄱ', 'δ': 'ㄷ', 'ζ': 'ㅈ', 'θ': 'ㅌ', 'κ': 'ㅋ', 'λ': 'ㄹ', 'μ': 'ㅁ', 'ν': 'ㄴ', 'π': 'ㅍ', 'ρ': 'ㄹ', 'σ': 'ㅅ', 'ς': 'ㅅ', 'τ': 'ㅌ', 'φ': 'ㅍ', 'χ': 'ㅋ' };
const GR_KO_V: Record<string, string[]> = { 'α': ['ㅏ'], 'ε': ['ㅔ'], 'η': ['ㅔ'], 'ι': ['ㅣ'], 'ο': ['ㅗ'], 'ω': ['ㅗ'], 'υ': ['ㅟ'], 'αι': ['ㅏ', 'ㅣ'], 'ει': ['ㅔ', 'ㅣ'], 'οι': ['ㅗ', 'ㅣ'], 'υι': ['ㅟ'], 'αυ': ['ㅏ', 'ㅜ'], 'ευ': ['ㅔ', 'ㅜ'], 'ηυ': ['ㅔ', 'ㅜ'], 'ου': ['ㅜ'] };
const GR_KO_CODA: Record<string, [string | undefined, string]> = { 'ν': ['ㄴ', '느'], 'μ': ['ㅁ', '므'], 'λ': ['lateral', '르'], 'β': [undefined, '브'], 'γ': [undefined, '그'], 'δ': [undefined, '드'], 'ζ': [undefined, '즈'], 'θ': [undefined, '트'], 'κ': [undefined, '크'], 'π': [undefined, '프'], 'ρ': [undefined, '르'], 'σ': [undefined, '스'], 'ς': [undefined, '스'], 'τ': [undefined, '트'], 'φ': [undefined, '프'], 'χ': [undefined, '크'] };

/** 헬라어 한 낱말 (TAGNT 표기 그대로) */
export function greekReading(surface: string): WordReading {
  const cs = grChars(surface);
  // 1) 낱소리: 자음 · 모음(이중모음 한 덩이)
  type P = { c?: string; v?: string; rough?: boolean; tr: string };
  const ps: P[] = [];
  const SUB: Record<string, string> = { 'α': 'ą', 'η': 'ę̄', 'ω': 'ǭ' };
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i], nx = cs[i + 1];
    if (GR_VOW.has(c.b)) {
      const pair = nx && GR_VOW.has(nx.b) && !nx.diaer && DIPH.has(c.b + nx.b) ? c.b + nx.b : '';
      const rough = c.rough || (!!pair && nx.rough);
      const tr = pair ? (c.b === 'υ' ? 'u' : GR_SBL[c.b]) + (nx.b === 'υ' ? 'u' : GR_SBL[nx.b]) : c.sub ? SUB[c.b] || GR_SBL[c.b] : GR_SBL[c.b];
      ps.push({ v: pair || c.b, rough, tr: (rough ? 'h' : '') + tr });
      if (pair) i++;
    } else if (c.b === 'γ' && nx && ['γ', 'κ', 'ξ', 'χ'].includes(nx.b)) ps.push({ c: 'ŋ', tr: 'n' });
    else if (c.b === 'ξ') { ps.push({ c: 'κ', tr: 'x' }); ps.push({ c: 'σ', tr: '' }); }
    else if (c.b === 'ψ') { ps.push({ c: 'π', tr: 'ps' }); ps.push({ c: 'σ', tr: '' }); }
    else ps.push({ c: c.b, tr: c.b === 'ρ' && c.rough ? 'rh' : GR_SBL[c.b] });
  }
  // 2) 한글: 자음+모음은 한 음절, 홀로 선 자음은 받침 또는 '으' 음절 (외래어 표기 관례)
  const units: KUnit[] = [];
  const STOP_CODA: Record<string, string> = { 'κ': 'ㄱ', 'π': 'ㅂ' };
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (p.v) { GR_KO_V[p.v].forEach((v, k) => units.push({ on: k === 0 && p.rough ? 'ㅎ' : 'ㅇ', v })); continue; }
    const nx = ps[i + 1], pv = ps[i - 1];
    // 겹자음은 한 번 (ἐκκλησία 에클레시아, ἀλλ᾽ 알) — 모음 사이 λλ μμ νν 은 둘 다 (ἄλλος 알로스)
    if (nx && nx.c === p.c && ('κπτσςρθχφβδ'.includes(p.c!) || !(ps[i + 2] && ps[i + 2].v))) continue;
    if (nx && nx.v) {
      const vs = GR_KO_V[nx.v];
      vs.forEach((v, k) => units.push(k === 0 ? { on: GR_KO_ON[p.c!] || 'ㅇ', v, codaAs: p.c === 'λ' ? 'lateral' : undefined } : { on: 'ㅇ', v }));
      i++;
      continue;
    }
    if (p.c === 'ŋ') { units.push({ on: 'ㅇ', v: null, codaAs: 'ㅇ', codaSyl: '응' }); continue; }
    // 모음 뒤 · 자음 앞 κ π 는 받침 (ἐκτίσθη 엑티스테, ἐξουσία 엑수시아)
    if (STOP_CODA[p.c!] && pv && pv.v && nx && nx.c) { units.push({ on: 'ㅇ', v: null, codaAs: STOP_CODA[p.c!], codaSyl: '' }); continue; }
    const [coda, syl] = GR_KO_CODA[p.c!] || [undefined, '으'];
    units.push({ on: GR_KO_ON[p.c!] || 'ㅇ', v: null, codaAs: pv && pv.v ? coda : undefined, codaSyl: syl });
  }
  const sbl = ps.map((p) => p.tr).join('');
  let translit = cs[0]?.cap ? sbl.charAt(0).toUpperCase() + sbl.slice(1) : sbl;
  if (/[\u1FBD\u2019']$/.test(surface)) translit += '’'; // 모음 생략 표시 δι᾽ di’
  return { ko: hangul(units), translit, status: 'ok' };
}

/** 원어 본문 한 줄(낱말 배열)의 발음 · 음역 */
export function verseReading(corpus: 'oshb' | 'tagnt', words: { w: string; lemma?: string; flag?: string; morph?: string }[]) {
  const rs = words.map((x) => (corpus === 'oshb' ? hebrewReading(x.w, { lemma: x.lemma, flag: x.flag, morph: x.morph }) : greekReading(x.w)));
  const shown = rs.filter((r) => r.status !== 'ketiv');
  return { ko: shown.map((r) => r.ko).join(' '), translit: shown.map((r) => r.translit).join(' '), words: rs };
}
