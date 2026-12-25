// JBC v1.0 단위 시험 (브라우저 없음, Node 22):  npm run test:jbc
// buildJbc · validateJbc · manuscriptMd · JSON Schema(ajv) · 정경 66권 순서 · 손상 자료 차단
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { BOOKS66, DEFAULT_INCLUDE, buildJbc, canonIndex, manuscriptMd, validateJbc } from '../src/lib/jbc.ts';
import { editionsOf, originalPlain, originalVerses, readingSystemsOf } from '../src/lib/originalText.ts';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const schema = JSON.parse(readFileSync(new URL('../docs/jbc/jbc-1.0.schema.json', import.meta.url)));
const ajv = new Ajv({ allErrors: true, strict: false });
const schemaOk = ajv.compile(schema);
const SHA = 'a'.repeat(64);
const HEB = 'בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים';
const GRK = 'Ἐν ἀρχῇ ἦν ὁ λόγος';
const base = (over = {}) => ({
  title: '창세기 1장 연구', author: '연구자',
  scope: { kind: 'chapter', label: '창세기 1장', from: { book: 'GEN', chapter: 1 }, to: { book: 'GEN', chapter: 1 } },
  include: DEFAULT_INCLUDE,
  translation: { id: 'krv', name: '개역한글', copyright: '성경전서 개역한글판 © 대한성서공회 1961', rights: '보호기간 만료', source: 'x' },
  books: [{ id: 'GEN', name: '창세기' }, { id: 'EXO', name: '출애굽기' }],
  chapters: [
    { book: 'GEN', chapter: 1, verses: Array.from({ length: 31 }, (_, i) => ({ v: i + 1, t: `창 1:${i + 1} 본문` })) },
    { book: 'GEN', chapter: 2, verses: [{ v: 1, t: '창 2:1' }] },
  ],
  notes: [
    { id: 'n2', book: 'GEN', chapter: 1, verse: 1, text: '두 번째 필기', createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' },
    { id: 'n1', book: 'GEN', chapter: 1, verse: 1, text: '첫 필기', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 'n3', book: 'GEN', chapter: 2, verse: 1, text: '범위 밖', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  ],
  studies: [
    { id: 's-img', book: 'GEN', chapter: 1, title: '하나님의 형상', refs: [{ book: 'GEN', chapter: 1, verse: 27 }, { book: 'GEN', chapter: 1, verse: 26 }], markdown: `## 원어\n\n| 단어 | 뜻 |\n|---|---|\n| ${HEB} | 형상 |\n\n${GRK}`, lost: [], sha256: SHA, assets: [], tags: ['형상'],
      sources: [{ resourceId: 'r1', title: '창세기 주석', author: '저자', page: 12, text: '인용문' }], createdAt: '2026-01-03T00:00:00.000Z', updatedAt: '2026-01-03T00:00:00.000Z' },
    { id: 's-1a', book: 'GEN', chapter: 1, title: '태초에 A', refs: [{ book: 'GEN', chapter: 1, verse: 1 }], markdown: 'A 본문', lost: [], sha256: SHA, assets: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 's-1b', book: 'GEN', chapter: 1, title: '태초에 B', refs: [{ book: 'GEN', chapter: 1, verse: 1 }], markdown: 'B 본문', lost: [], sha256: SHA, assets: [], createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' },
    { id: 's-23', book: 'GEN', chapter: 1, title: '말씀으로 빛', refs: [{ book: 'GEN', chapter: 1, verse: 2 }, { book: 'GEN', chapter: 1, verse: 3 }], markdown: '창조하는 말씀', lost: [], sha256: SHA, assets: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 's-ch', book: 'GEN', chapter: 1, title: '1장 개관', markdown: '장 단위', lost: [], sha256: SHA, assets: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 's-out', book: 'EXO', chapter: 3, title: '범위 밖', refs: [{ book: 'EXO', chapter: 3, verse: 14 }], markdown: 'x', lost: [], sha256: SHA, assets: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  ],
  worbs: [
    { id: 'w-hold', title: '형상과 우상 (WORBS)', anchor: { book: 'GEN', chapter: 1, verse: 26 }, refs: [{ book: 'GEN', chapter: 1, verse: 26 }, { book: 'GEN', chapter: 1, verse: 28 }], chapters: [], rangeLabel: '창 1:26–28', markdown: '## 핵심 명제\n\n본문', sha256: SHA, tags: [], authority: 'HOLD_PENDING_SOURCE', rights: 'private', updatedAt: '2026-01-01T00:00:00.000Z', importedAt: '2026-01-01T00:00:00.000Z' },
  ],
  links: [{ id: 'l1', from: '창 1:27', fromRef: { book: 'GEN', chapter: 1, verse: 27 }, to: ['골 1:15'], relation: '성취', note: '형상' }],
  refLabel: (rs) => rs.map((r) => `창 ${r.chapter}:${r.verse}`).join(', '),
  now: '2026-12-23T00:00:00Z', sourceVersion: '0.1.0', documentId: 'jbc-test', ...over,
});

const d = buildJbc(base());
t('스키마 · 검증기 통과', () => {
  assert.deepEqual(validateJbc(d), []);
  assert.ok(schemaOk(d), JSON.stringify(schemaOk.errors));
});
t('범위: 창 1장 31절만 · 순서대로 · 범위 밖 자료 없음', () => {
  assert.equal(d.scripture.length, 31);
  assert.deepEqual(d.scripture.map((v) => v.verse), Array.from({ length: 31 }, (_, i) => i + 1));
  assert.ok(!d.annotations.some((a) => a.id === 'note/n3'));
  assert.ok(!d.research.some((r) => r.id === 'study/s-out'));
});
t('같은 절 주석 여럿 모두 보존 (작성 순)', () => {
  assert.deepEqual(d.annotations.map((a) => a.id), ['note/n1', 'note/n2']);
  const at1 = d.research.filter((r) => r.anchor.verse === 1).map((r) => r.id);
  assert.deepEqual(at1, ['study/s-1a', 'study/s-1b']);
});
t('여러 절 연구는 첫 절(1:26)에 한 번만 · 1:2–3 범위 · 장 단위 연구', () => {
  const img = d.research.find((r) => r.id === 'study/s-img');
  assert.deepEqual(img.anchor, { book: 'GEN', chapter: 1, verse: 26 });
  assert.equal(img.refs.length, 2);
  assert.equal(d.research.find((r) => r.id === 'study/s-23').anchor.verse, 2);
  const ch = d.research.find((r) => r.id === 'study/s-ch');
  assert.deepEqual(ch.chapters, [{ book: 'GEN', chapter: 1 }]);
  assert.equal(ch.anchor.verse, undefined);
  const md = manuscriptMd(d);
  assert.equal(md.split('### 하나님의 형상').length - 1, 1, '형상 연구가 두 번 들어감');
  assert.ok(md.indexOf('### 1장 개관') < md.indexOf('> **1** '), '장 연구는 장 머리에');
  assert.ok(md.indexOf('> **26** ') < md.indexOf('### 하나님의 형상') && md.indexOf('### 하나님의 형상') < md.indexOf('> **27** '));
});
t('승인 상태: 개인 연구 = 미검증, WORBS HOLD 는 HOLD 그대로 (승인으로 표시 안 함)', () => {
  for (const r of d.research.filter((r) => r.kind === 'study')) assert.equal(r.approval.level, 'personal-unverified');
  const w = d.research.find((r) => r.kind === 'worbs');
  assert.equal(w.approval.level, 'hold');
  assert.equal(w.approval.value, 'HOLD_PENDING_SOURCE');
  assert.ok(!/승인됨|APPROVED/.test(JSON.stringify(d)));
});
t('원어 문자 무결성 (히브리어 모음 · 악센트 · 헬라어 악센트)', () => {
  const md = d.research.find((r) => r.id === 'study/s-img').markdown;
  assert.ok(md.includes(HEB) && md.includes(GRK));
  assert.ok(manuscriptMd(d).includes(HEB));
  assert.equal(JSON.parse(JSON.stringify(d)).research.find((r) => r.id === 'study/s-img').markdown, md);
});
t('참고문헌 출처 보존 · 연구와 연결', () => {
  assert.equal(d.references.length, 1);
  assert.equal(d.references[0].quote, '인용문');
  assert.deepEqual(d.research.find((r) => r.id === 'study/s-img').references, [d.references[0].id]);
});
t('내용을 바꾸지 않음 (요약 · 재작성 없음)', () => {
  const src = base();
  for (const s of src.studies.filter((s) => s.book === 'GEN')) assert.equal(d.research.find((r) => r.id === `study/${s.id}`).markdown, s.markdown);
});
t('정경 66권 식별 · 순서', () => {
  assert.equal(BOOKS66.length, 66);
  assert.equal(new Set(BOOKS66).size, 66);
  assert.equal(canonIndex('GEN'), 0);
  assert.equal(canonIndex('MAL'), 38);
  assert.equal(canonIndex('MAT'), 39);
  assert.equal(canonIndex('REV'), 65);
  assert.equal(canonIndex('XXX'), 999);
});
t('한 권 전체 · 장절 범위 · 연구가 없는 범위', () => {
  const book = buildJbc(base({ scope: { kind: 'book', label: '창세기 전체', from: { book: 'GEN', chapter: 1 }, to: { book: 'GEN', chapter: 2 } } }));
  assert.equal(book.scripture.length, 32);
  assert.ok(book.annotations.some((a) => a.id === 'note/n3'));
  const range = buildJbc(base({ scope: { kind: 'range', label: '창 1:2–3', from: { book: 'GEN', chapter: 1, verse: 2 }, to: { book: 'GEN', chapter: 1, verse: 3 } } }));
  assert.deepEqual(range.scripture.map((v) => v.verse), [2, 3]);
  assert.deepEqual(range.research.map((r) => r.id), ['study/s-23']);
  assert.deepEqual(validateJbc(range), []);
  const empty = buildJbc(base({ studies: [], worbs: [], notes: [] }));
  assert.deepEqual(validateJbc(empty), []);
  assert.ok(empty.holds.some((h) => h.code === 'NO_RESEARCH'));
});
t('고른 연구 노트만', () => {
  const x = buildJbc(base({ scope: { kind: 'notes', label: '선택', from: { book: 'GEN', chapter: 1 }, to: { book: 'GEN', chapter: 1 }, noteIds: ['s-23', 's-out'] } }));
  assert.deepEqual(x.research.map((r) => r.id).sort(), ['study/s-23', 'study/s-out']);
  assert.equal(x.annotations.length, 0);
});
t('손상 · 변조 자료 차단', () => {
  const bad = (f) => { const c = JSON.parse(JSON.stringify(d)); f(c); return validateJbc(c); };
  assert.ok(bad((c) => { c.format = 'other'; }).length);
  assert.ok(bad((c) => { c.schemaVersion = '2.0.0'; }).length);
  assert.ok(bad((c) => c.scripture.push(c.scripture[0])).some((e) => /중복/.test(e)));
  assert.ok(bad((c) => c.scripture.reverse()).some((e) => /순서/.test(e)));
  assert.ok(bad((c) => { c.annotations[0].ref.verse = 99; }).some((e) => /없는 절/.test(e)));
  assert.ok(bad((c) => { c.research[0].anchor.book = 'XYZ'; }).length);
  assert.ok(bad((c) => { c.research.find((r) => r.kind === 'study').approval = { value: 'APPROVED', level: 'source-recorded', label: '' }; }).some((e) => /개인 연구에 승인/.test(e)));
  assert.ok(bad((c) => { c.research[0].references = ['ref-없음']; }).some((e) => /참고문헌/.test(e)));
  assert.ok(bad((c) => { c.research[1].id = c.research[0].id; }).some((e) => /중복 id/.test(e)));
  assert.ok(bad((c) => { c.research[0].source.sha256 = 'x'; }).some((e) => /지문/.test(e)));
  assert.ok(validateJbc(null).length && validateJbc('x').length);
  const s = JSON.parse(JSON.stringify(d)); s.bibleBookId = 'XYZ'; assert.ok(!schemaOk(s));
});
// ── JBC 1.1 원어 본문 (실제 빌드 자료 public/original)
const orig = (b) => JSON.parse(readFileSync(new URL(`../public/original/${b}`, import.meta.url)));
const oIndex = orig('index.json');
t('원어 미선택 — 1.0.0 그대로 (originalText · editions 없음)', () => {
  const x = buildJbc(base());
  assert.equal(x.schemaVersion, '1.0.0'); assert.equal('originalText' in x, false); assert.equal('editions' in x, false);
  assert.ok(x.holds.some((h) => h.code === 'ORIGINAL_TEXT'));
});
t('원어 선택 — 창세기 1장 OSHB, 1.1.0 · 판본 · 라이선스 · 사역 HOLD', () => {
  const gen = orig('oshb/GEN.json');
  const verses = originalVerses(gen, Array.from({ length: 31 }, (_, i) => ({ chapter: 1, verse: i + 1 })), true);
  const x = buildJbc(base({ include: { ...DEFAULT_INCLUDE, originalText: true, morphology: true }, original: { verses, editions: editionsOf(oIndex, ['oshb']) } }));
  assert.deepEqual(validateJbc(x), []); assert.ok(schemaOk(x));
  assert.equal(x.schemaVersion, '1.1.0');
  assert.equal(x.originalText.length, 31); assert.ok(x.originalText.every((v) => v.status === 'ok' && v.language === 'hbo'));
  assert.equal(x.originalText[0].text.normalize('NFD'), 'בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים אֵ֥ת הַשָּׁמַ֖יִם וְאֵ֥ת הָאָֽרֶץ׃'.normalize('NFD')); // 표시 비교만 정규화, 원자료 바이트는 그대로
  assert.equal(x.originalText[0].text, gen.v['1:1'].w.map((w) => w[0].replace(/\//g, '')).join(' '));
  assert.equal(x.originalText[0].words[0].lemma, 'b/7225'); assert.equal(x.originalText[0].words[0].morph, 'HR/Ncfsa');
  assert.match(x.editions[0].attribution, /Open Scriptures Hebrew Bible/); assert.match(x.editions[0].license, /CC BY 4\.0/);
  assert.ok(x.holds.some((h) => h.code === 'TRANSLATION') && !x.holds.some((h) => h.code === 'ORIGINAL_TEXT'));
  // 낱말 누락 · 중복 없음: 원자료 낱말 수 = 내보낸 낱말 수
  assert.equal(x.originalText.reduce((a, v) => a + v.words.length, 0), Object.entries(gen.v).filter(([k]) => k.startsWith('1:')).reduce((a, [, v]) => a + v.w.length, 0));
});
t('원어 — 장절 차이: 오프셋 · 개역한글 합침 · 보류 · THGNT 에 없는 절', () => {
  const gen = orig('oshb/GEN.json'); const psa = orig('oshb/PSA.json'); const mat = orig('tagnt/MAT.json'); const col = orig('tagnt/COL.json'); const co2 = orig('tagnt/2CO.json');
  const [g] = originalVerses(gen, [{ chapter: 32, verse: 1 }], false); assert.equal(g.mapping, 'offset'); assert.deepEqual(g.src, ['32:2']);
  const [p19, p20] = originalVerses(psa, [{ chapter: 72, verse: 19 }, { chapter: 72, verse: 20 }], false); assert.equal(p19.status, 'hold'); assert.equal(p20.status, 'hold'); assert.match(p20.note, /19절에 합친/);
  const [m21] = originalVerses(mat, [{ chapter: 17, verse: 21 }], false); assert.equal(m21.status, 'absent'); assert.match(m21.note, /TR/);
  const [m14] = originalVerses(mat, [{ chapter: 17, verse: 14 }], false); assert.equal(m14.status, 'hold');
  const c = originalVerses(col, [{ chapter: 1, verse: 22 }], false)[0]; assert.equal(c.mapping, 'reviewed-nrsv'); assert.ok(c.text.normalize('NFC').startsWith('νυνὶ δὲ ἀποκατήλλαξεν'.normalize('NFC')));
  for (const v of originalVerses(co2, [11, 12, 13].map((verse) => ({ chapter: 13, verse })), false)) assert.equal(v.status, 'hold');
  // 아람어 (단 2:4 하반절부터) · 크티브/케레
  const dan = originalVerses(orig('oshb/DAN.json'), [{ chapter: 2, verse: 5 }, { chapter: 2, verse: 4 }], true);
  assert.equal(dan[0].language, 'arc'); assert.equal(dan[1].language, 'hbo+arc');
  const k = originalVerses(gen, [{ chapter: 8, verse: 17 }], true)[0]; assert.ok(k.words.some((w) => w.flag === 'k') && /\[[^\]]+\]/.test(k.text));
});
t('원어 — 보류 절에 본문을 넣거나 판본 정보가 없으면 차단', () => {
  const verses = originalVerses(orig('oshb/GEN.json'), [{ chapter: 1, verse: 1 }], false);
  const x = buildJbc(base({ include: { ...DEFAULT_INCLUDE, originalText: true }, original: { verses, editions: editionsOf(oIndex, ['oshb']) } }));
  const bad = (f) => { const c = JSON.parse(JSON.stringify(x)); f(c); return validateJbc(c); };
  assert.ok(bad((c) => { c.originalText[0].status = 'hold'; }).some((e) => /보류한 절/.test(e)));
  assert.ok(bad((c) => { c.editions = []; }).some((e) => /판본 정보/.test(e)));
  assert.ok(bad((c) => { c.editions[0].attribution = ''; }).some((e) => /권리 표기/.test(e)));
  assert.ok(bad((c) => { c.schemaVersion = '1.0.0'; }).some((e) => /1\.1/.test(e)));
  assert.ok(bad((c) => { c.originalText.push({ ...c.originalText[0] }); }).some((e) => /중복/.test(e)));
  assert.ok(bad((c) => { c.originalText[0].verse = 99; }).some((e) => /없는 절/.test(e)));
});
t('JBC 1.2 원어 읽기 도움 — 발음 · 음역 · 형태 해설 · 기본 의미, 규칙 판 · 확인 대상 HOLD, 1.1 과 하위 호환', () => {
  const gloss = { he: orig('gloss/he.json') };
  const gen = orig('oshb/GEN.json');
  const verses = originalVerses(gen, Array.from({ length: 31 }, (_, i) => ({ chapter: 1, verse: i + 1 })), false, gloss);
  const x = buildJbc(base({ include: { ...DEFAULT_INCLUDE, originalText: true, readingAid: true }, original: { verses, editions: editionsOf(oIndex, ['oshb']), readingSystems: readingSystemsOf(['oshb'], gloss) } }));
  assert.equal(x.schemaVersion, '1.2.0');
  assert.deepEqual(validateJbc(x), []); assert.ok(schemaOk(x), JSON.stringify(schemaOk.errors));
  assert.equal(x.readingSystems[0].id, 'bn-read-he/1');
  assert.equal(x.originalText[0].text, gen.v['1:1'].w.map((w) => w[0].replace(/\//g, '')).join(' ')); // 원문 그대로
  assert.ok(x.originalText.every((v) => v.words.every((w) => typeof w.morphKo === 'string' && w.morph)));
  const vf = x.originalText.reduce((a, v) => a + v.reading.verify, 0);
  if (vf) assert.ok(x.holds.some((h) => h.code === 'READING_VERIFY'));
  const bad = (f) => { const c = JSON.parse(JSON.stringify(x)); f(c); return validateJbc(c); };
  assert.ok(bad((c) => { c.schemaVersion = '1.1.0'; }).some((e) => /1\.2/.test(e)));
  assert.ok(bad((c) => { delete c.readingSystems; }).some((e) => /readingSystems/.test(e)));
  assert.ok(bad((c) => { c.originalText[0].words[0].rs = 'guess'; }).some((e) => /발음 판정/.test(e)));
  // 읽기 도움을 고르지 않으면 1.1 그대로
  const y = buildJbc(base({ include: { ...DEFAULT_INCLUDE, originalText: true }, original: { verses: originalVerses(gen, [{ chapter: 1, verse: 1 }], false), editions: editionsOf(oIndex, ['oshb']) } }));
  assert.equal(y.schemaVersion, '1.1.0'); assert.equal(y.readingSystems, undefined); assert.equal(y.originalText[0].reading, undefined);
});
t('원어 빌드 — 66권 모든 개역한글 절이 연결 · 보류 · 부재 중 하나 (누락 0 · 중복 0)', () => {
  let total = 0;
  for (const b of BOOKS66) {
    const f = orig(`${canonIndex(b) < 39 ? 'oshb' : 'tagnt'}/${b}.json`);
    const krv = JSON.parse(readFileSync(new URL(`../public/bible/krv/${b}.json`, import.meta.url)));
    const keys = krv.chapters.flatMap((c) => c.verses.map((v) => `${c.chapter}:${v.v}`));
    const got = [...Object.keys(f.v), ...f.holds.filter((h) => keys.includes(h.ref)).map((h) => h.ref), ...(f.absent ?? []).map((a) => a.ref)];
    assert.equal(new Set(got).size, got.length, `${b} 중복`); assert.deepEqual([...got].sort(), [...keys].sort(), `${b} 누락`);
    total += keys.length;
  }
  assert.equal(total, 31103);
  assert.equal(originalPlain([{ w: 'כָּל־', lemma: '', morph: '' }, { w: 'הַ/חַיָּ֨ה', lemma: '', morph: '' }], 'oshb'), 'כָּל־הַחַיָּ֨ה'); // 마깁 뒤 붙임
});
console.log(`\n${n} passed`);
