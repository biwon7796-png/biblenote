// JBC v1.0 단위 시험 (브라우저 없음, Node 22):  node --experimental-strip-types tests/jbc.mjs
// buildJbc · validateJbc · manuscriptMd · JSON Schema(ajv) · 정경 66권 순서 · 손상 자료 차단
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { BOOKS66, DEFAULT_INCLUDE, buildJbc, canonIndex, manuscriptMd, validateJbc } from '../src/lib/jbc.ts';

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
console.log(`\n${n} passed`);
