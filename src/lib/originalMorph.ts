/* 원어 형태 코드 → 한글 형태론 해설 (bn-morph-ko/1)
 * 히브리어 · 아람어: OSHB 형태 코드 (https://hb.openscriptures.org/parsing/HebrewMorphologyCodes.html)
 * 헬라어: TAGNT 형태 코드 (Robinson 계열, STEPBible "TEGMC" 설명표)
 * 원본 코드는 그대로 두고 옆에 해설만 붙인다. 모르는 부분은 지어내지 않고 원래 코드 조각을 [ ] 안에 남긴다. */

export const MORPH_RULES = 'bn-morph-ko/1';

const G = { m: '남성', f: '여성', b: '통성', c: '공성' } as Record<string, string>;
const NUM = { s: '단수', p: '복수', d: '쌍수' } as Record<string, string>;
const ST = { a: '절대형', c: '연계형', d: '한정' } as Record<string, string>;
const PER = { '1': '1인칭', '2': '2인칭', '3': '3인칭' } as Record<string, string>;
const HE_STEM: Record<string, string> = {
  q: '칼', N: '니팔', p: '피엘', P: '푸알', h: '히필', H: '호팔', t: '히트파엘', o: '폴렐', O: '폴랄', r: '히트폴렐', m: '포엘', M: '포알',
  k: '팔렐', K: '풀랄', Q: '칼 수동', l: '필펠', L: '폴팔', f: '히트팔펠', D: '니트파엘', j: '페알랄', i: '필렐', u: '호트파알', c: '티필',
  v: '히쉬타펠', w: '니트팔렐', y: '니트포엘', z: '히트포엘',
};
const AR_STEM: Record<string, string> = {
  q: '페알', Q: '페일', u: '히트페엘', p: '파엘', P: '이트파알', M: '히트파알', a: '아펠', h: '하펠', s: '사펠', e: '샤펠', H: '호팔',
  i: '이트페엘', t: '히쉬타펠', v: '이쉬타펠', w: '히트하펠', o: '폴렐', z: '이트포엘', r: '히트폴렐', f: '히트팔펠', b: '헤팔', c: '티펠',
  m: '포엘', l: '팔펠', L: '이트팔펠', O: '이트폴렐', G: '이타팔',
};
const HE_CONJ: Record<string, string> = {
  p: '완료', q: '연속 완료', i: '미완료', w: '연속 미완료(와익톨)', h: '권유형', j: '지시형', v: '명령', r: '능동 분사', s: '수동 분사',
  a: '부정사 절대형', c: '부정사 연계형',
};
const HE_POS: Record<string, string> = { C: '접속사', D: '부사', R: '전치사' };
const PRON: Record<string, string> = { d: '지시', f: '부정', i: '의문', p: '인칭', r: '관계' };
const PART: Record<string, string> = { a: '긍정', d: '정관사', e: '권유', i: '의문', j: '감탄', m: '지시', n: '부정', o: '목적격 표지', r: '관계' };
const SUF: Record<string, string> = { d: '방향의 헤', h: '덧붙은 헤', n: '덧붙은 눈', p: '대명 접미사' };
const ADJ: Record<string, string> = { a: '형용사', c: '기수', g: '족속 형용사', o: '서수' };
const NOUN: Record<string, string> = { c: '보통 명사', g: '족속 명사', p: '고유 명사' };

const pick = (t: Record<string, string>, k: string | undefined) => (k && k !== 'x' ? t[k] ?? `[${k}]` : '');
const join = (xs: string[]) => xs.filter(Boolean).join(' ');

function heOne(code: string, aram: boolean): string {
  const p = code.charAt(0), r = code.slice(1);
  switch (p) {
    case 'C': case 'D': return HE_POS[p] + (r ? ` [${r}]` : '');
    case 'R': return r === 'd' ? '전치사(관사 포함)' : '전치사';
    case 'N': return join([pick(NOUN, r[0]), pick(G, r[1]), pick(NUM, r[2]), pick(ST, r[3])]);
    case 'A': return join([pick(ADJ, r[0]), pick(G, r[1]), pick(NUM, r[2]), pick(ST, r[3])]);
    case 'P': return join([pick(PRON, r[0]) + ' 대명사', pick(PER, r[1]), pick(G, r[2]), pick(NUM, r[3])]);
    case 'S': return join([pick(SUF, r[0]), pick(PER, r[1]), pick(G, r[2]), pick(NUM, r[3])]);
    case 'T': return pick(PART, r[0]) + (r[0] === 'd' || r[0] === 'o' ? '' : ' 불변화사');
    case 'V': {
      const stem = (aram ? AR_STEM : HE_STEM)[r[0]] ?? `[${r[0]}]`;
      const cj = pick(HE_CONJ, r[1]);
      const rest = r.slice(2);
      const pt = r[1] === 'r' || r[1] === 's';
      const tail = pt ? join([pick(G, rest[0]), pick(NUM, rest[1]), pick(ST, rest[2])]) : join([pick(PER, rest[0]), pick(G, rest[1]), pick(NUM, rest[2])]);
      return join([stem, cj, tail]);
    }
    default: return `[${code}]`;
  }
}

/** OSHB 형태 코드 한 낱말 (HC/Vqw3ms 처럼 앞붙이 · 뒷붙이가 '/' 로 이어짐) */
export function hebrewMorphKo(code: string): string {
  if (!code) return '';
  const aram = code.charAt(0) === 'A';
  return code.slice(1).split('/').map((m) => heOne(m, aram)).join(' + ');
}

/* ───────── 헬라어 ───────── */
const GR_CASE: Record<string, string> = { N: '주격', G: '속격', D: '여격', A: '대격', V: '호격' };
const GR_NUM: Record<string, string> = { S: '단수', P: '복수' };
const GR_GEN: Record<string, string> = { M: '남성', F: '여성', N: '중성' };
const GR_TENSE: Record<string, string> = { P: '현재', I: '미완료', F: '미래', A: '부정과거', R: '완료', L: '과거완료', '2A': '제2부정과거', '2F': '제2미래', '2R': '제2완료', '2L': '제2과거완료' };
const GR_VOICE: Record<string, string> = { A: '능동', M: '중간', P: '수동', D: '중간(디포넌트)', O: '수동(디포넌트)', N: '중간 · 수동(디포넌트)', E: '중간 · 수동', Q: '비인칭 능동', X: '태 없음' };
const GR_MOOD: Record<string, string> = { I: '직설법', S: '가정법', O: '희구법', M: '명령법', N: '부정사', P: '분사', R: '명령 분사' };
const GR_POS: Record<string, string> = {
  N: '명사', A: '형용사', T: '관사', R: '관계 대명사', P: '인칭 대명사', F: '재귀 대명사', D: '지시 대명사', I: '의문 대명사', X: '부정 대명사',
  K: '상관 대명사', Q: '상관 · 의문 대명사', S: '소유 대명사', C: '상호 대명사',
};
const GR_WORD: Record<string, string> = { PREP: '전치사', CONJ: '접속사', ADV: '부사', PRT: '불변화사', INJ: '감탄사', COND: '조건 접속사', ARAM: '아람어 낱말', HEB: '히브리어 낱말' };
const GR_SUFFIX: Record<string, string> = { N: '부정', I: '의문', C: '비교급', S: '최상급', T: '최상급', K: '축약형', ATT: '앗티카형', ABB: '약어', LI: '글자', PRI: '불변 고유명사', PG: '인명 · 족속', LG: '지명 · 족속', NUI: '불변 숫자', TG: '칭호', OI: '불변', HEB: '히브리어', ARAM: '아람어', P: '고유명사', L: '지명', G: '족속', ATTG: '앗티카형' };

function caseNumGen(s: string): string {
  // NSM · 1NS · 3ASM · 1SNSM(소유: 소유자 인칭·수 + 격·수·성)
  const m = /^([123])?([NGDAV])([SP])([MFN])?$/.exec(s);
  if (m) return join([m[1] ? PER[m[1]] : '', GR_CASE[m[2]], GR_NUM[m[3]], m[4] ? GR_GEN[m[4]] : '']);
  const p = /^([123])([SP])([NGDAV])([SP])([MFN])?$/.exec(s);
  if (p) return join([`${PER[p[1]]} ${GR_NUM[p[2]]} 소유자`, GR_CASE[p[3]], GR_NUM[p[4]], p[5] ? GR_GEN[p[5]] : '']);
  return `[${s}]`;
}

/** TAGNT 형태 코드 (V-PAI-3S, N-NSF, CONJ, PRT-N, 'CONJ + G1437' 같은 합성 표기) */
export function greekMorphKo(code: string): string {
  if (!code) return '';
  const main = code.split(' + ')[0].trim();
  const extra = code.includes(' + ') ? ' (합성어)' : '';
  const [head, ...rest] = main.split('-');
  if (GR_WORD[head]) return GR_WORD[head] + (rest.length ? ` · ${rest.map((x) => GR_SUFFIX[x] ?? `[${x}]`).join(' · ')}` : '') + extra;
  if (head === 'V') {
    const m = /^(2?[PIFARL])([AMPDONEQX])([ISOMNPR])$/.exec(rest[0] || '');
    if (!m) return `[${main}]`;
    const t = join([GR_TENSE[m[1]], GR_VOICE[m[2]], GR_MOOD[m[3]]]);
    const pn = rest[1] ? (/^[123][SP]$/.test(rest[1]) ? `${PER[rest[1][0]]} ${GR_NUM[rest[1][1]]}` : caseNumGen(rest[1])) : '';
    const sfx = rest.slice(2).map((x) => GR_SUFFIX[x] ?? `[${x}]`).join(' · ');
    return join([t, pn, sfx ? `· ${sfx}` : '']) + extra;
  }
  if (GR_POS[head]) {
    const cng = rest[0] ? (GR_SUFFIX[rest[0]] && !/^[123]?[NGDAV][SP][MFN]?$|^[123][SP][NGDAV][SP][MFN]?$/.test(rest[0]) ? GR_SUFFIX[rest[0]] : caseNumGen(rest[0])) : '';
    const sfx = rest.slice(1).map((x) => GR_SUFFIX[x] ?? `[${x}]`).join(' · ');
    return join([GR_POS[head], cng, sfx ? `· ${sfx}` : '']) + extra;
  }
  return `[${main}]`;
}

export const morphKo = (corpus: 'oshb' | 'tagnt', code: string) => (corpus === 'oshb' ? hebrewMorphKo(code) : greekMorphKo(code));
