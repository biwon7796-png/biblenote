// 원어 발음 · 음역 · 형태 해설 · 기본 의미 단위 시험 (브라우저 없음):  npm run test:original-reading
// 대표 예시는 docs/jbc/ORIGINAL-READING-RULES.md 의 표와 같다. 원문 낱말은 OSHB · TAGNT 표기 그대로.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { greekReading, hebrewReading, verseReading } from '../src/lib/originalReading.ts';
import { greekMorphKo, hebrewMorphKo } from '../src/lib/originalMorph.ts';
import { originalVerses, readingSystemsOf } from '../src/lib/originalText.ts';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const H = (w, o = {}) => hebrewReading(w, o);
const eqH = (w, ko, tr, o) => { const r = H(w, o); assert.equal(r.ko, ko, `${w} 한글`); assert.equal(r.translit, tr, `${w} 음역`); return r; };

t('히브리어 — 유성 쉐와 · 다게쉬 강점 · ㄹ 받침 (창 1:1)', () => {
  eqH('בְּ/רֵאשִׁ֖ית', '베레쉬트', 'bərēʾšît');
  eqH('בָּרָ֣א', '바라', 'bārāʾ');
  eqH('אֱלֹהִ֑ים', '엘로힘', 'ʾĕlōhîm');
  eqH('הַ/שָּׁמַ֖יִם', '하샤마임', 'haššāmayim'); // 음역은 겹쳐 적고 한글은 겹쳐 적지 않음
  eqH('וַ/יַּבְדֵּ֣ל', '바야브델', 'wayyabdēl'); // 와익톨 다게쉬 · 무성 쉐와
});
t('히브리어 — 끝 파타흐 · 마케프 앞 카메츠 하툽 · 쉼 알레프', () => {
  eqH('וְ/ר֣וּחַ', '베루아흐', 'wərûaḥ');
  const k = eqH('כָּל־', '콜', 'kol'); assert.equal(k.status, 'ok');
  eqH('וַ/יֹּ֣אמְרוּ', '바요메루', 'wayyōʾmərû', { morph: 'HC/Vqw3mp' });
});
t('히브리어 — 동사 완료의 카메츠는 긴 모음, 명사 카메츠+쉐와는 하툽 추정 → 확인 대상', () => {
  const a = eqH('נָתְנ֥וּ', '나테누', 'nātənû', { morph: 'HVqp3cp' });
  assert.equal(a.status, 'verify'); // 긴 모음 뒤 쉐와 — 확인 대상
  const b = eqH('חָכְמָה', '호크마', 'ḥokmâ', { morph: 'HNcfsa' });
  assert.equal(b.status, 'verify');
});
t('히브리어 — 하나님의 이름: 원문 YHWH 보존, 전통 독법 따로', () => {
  const r = H('יְהוָ֥ה', { lemma: '3068' });
  assert.equal(r.translit, 'YHWH'); assert.equal(r.reading, '아도나이'); assert.equal(r.status, 'divine-name');
  const r2 = H('לַ/יהוָ֣ה', { lemma: 'l/3068' });
  assert.equal(r2.translit, 'laYHWH'); assert.equal(r2.ko, '라-아도나이');
  assert.equal(H('יֱהֹוִ֔ה', { lemma: '3069' }).reading, '엘로힘');
});
t('히브리어 — 케티브는 읽지 않고 케레만 읽음', () => {
  const v = verseReading('oshb', [{ w: 'הוצא', lemma: '3318', flag: 'k', morph: 'HVhv2ms' }, { w: 'הַיְצֵ֣א', lemma: '3318', flag: 'q', morph: 'HVhv2ms' }]);
  assert.equal(v.words[0].status, 'ketiv'); assert.equal(v.words[0].ko, '');
  assert.equal(v.translit, 'hayṣēʾ');
});
t('헬라어 — 에라스무스식 · SBL (요 1:1 · 골 1:15)', () => {
  const g = (w, ko, tr) => { const r = greekReading(w); assert.equal(r.ko, ko, w); assert.equal(r.translit, tr, w); };
  g('Ἐν', '엔', 'En'); g('ἀρχῇ', '아르케', 'archę̄'); g('λόγος', '로고스', 'logos'); g('θεοῦ', '테우', 'theou');
  g('εἰκὼν', '에이콘', 'eikōn'); g('ἀοράτου', '아오라투', 'aoratou'); g('πρωτότοκος', '프로토토코스', 'prōtotokos');
  g('υἱὸς', '휘오스', 'huios'); g('ἄγγελος', '앙겔로스', 'angelos'); g('ἐκτίσθη', '엑티스테', 'ektisthē');
  g('ψυχὴ', '프쉬케', 'psychē'); g('ἐκκλησίας', '에클레시아스', 'ekklēsias'); g('ῥήματι', '레마티', 'rhēmati'); g('δι᾽', '디', 'di’');
});
t('형태 해설 — OSHB · TAGNT 코드, 모르는 조각은 [ ] 로 남김', () => {
  assert.equal(hebrewMorphKo('HC/Vqw3ms'), '접속사 + 칼 연속 미완료(와익톨) 3인칭 남성 단수');
  assert.equal(hebrewMorphKo('HVqrmsc/Sp1cs'), '칼 능동 분사 남성 단수 연계형 + 대명 접미사 1인칭 공성 단수');
  assert.equal(greekMorphKo('V-AAP-NSM'), '부정과거 능동 분사 주격 단수 남성');
  assert.equal(greekMorphKo('S-1SNSM'), '소유 대명사 1인칭 단수 소유자 주격 단수 남성');
  assert.match(hebrewMorphKo('HZz'), /\[Zz\]/);
});
t('실제 자료 — 창 1:1 · 골 1:15 읽기 도움 (원문 낱말 · 형태 코드 불변, 기본 의미 연결)', () => {
  const gloss = { he: JSON.parse(readFileSync(new URL('../public/original/gloss/he.json', import.meta.url))), grc: JSON.parse(readFileSync(new URL('../public/original/gloss/grc.json', import.meta.url))) };
  const gen = JSON.parse(readFileSync(new URL('../public/original/oshb/GEN.json', import.meta.url)));
  const [v] = originalVerses(gen, [{ chapter: 1, verse: 1 }], false, gloss);
  assert.equal(v.reading.ko, '베레쉬트 바라 엘로힘 에트 하샤마임 베에트 하아레츠');
  assert.equal(v.reading.translit, 'bərēʾšît bārāʾ ʾĕlōhîm ʾēt haššāmayim wəʾēt hāʾāreṣ');
  assert.deepEqual(v.words.map((w) => w.w), gen.v['1:1'].w.map((a) => a[0]));
  assert.deepEqual(v.words.map((w) => w.morph), gen.v['1:1'].w.map((a) => a[2]));
  assert.equal(v.words[1].gloss, '창조하다'); assert.equal(v.words[2].gloss, '하나님, 신(들)');
  const col = JSON.parse(readFileSync(new URL('../public/original/tagnt/COL.json', import.meta.url)));
  const [c] = originalVerses(col, [{ chapter: 1, verse: 15 }], false, gloss);
  assert.match(c.reading.ko, /^호스 에스틴 에이콘 투 테우 투 아오라투/);
  assert.equal(c.words[2].gloss, '형상, 모양');
  assert.equal(c.words[2].morphKo, '명사 주격 단수 여성');
  const rs = readingSystemsOf(['oshb', 'tagnt'], gloss);
  assert.deepEqual(rs.map((r) => r.id), ['bn-read-he/1', 'bn-read-grc/1', 'bn-morph-ko/1', 'judebible-gloss-hbo', 'judebible-gloss-grc']);
});
console.log(`${n} passed`);
