#!/usr/bin/env node
/**
 * 개역한글 앱 데이터 생성 + 완전성 검사.  (npm run build 전에 자동 실행)
 *   data-src/krv/ko_krv.json            기준 본문 (원본 그대로 보관, 수정 금지)
 *   data-src/krv/psalm-superscriptions.json  시편 표제 (대조본 일치분)
 *   → public/bible/krv/index.json, <BOOK>.json
 *   → docs/krv/INTEGRITY.md
 * 본문 글자는 바꾸지 않는다. 정규화는 유니코드 NFC·공백 정리뿐이다.
 * 검사 하나라도 실패하면 종료 코드 1 로 빌드를 멈춘다.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BOOKS, CHAPTER_COUNTS } from '../books.mjs';
import { ROOT, SRC_FILE, SUPERSCRIPTIONS_FILE, loadBase, nfc } from './lib.mjs';

const OUT = path.join(ROOT, 'public/bible/krv');
const errors = [];
const fail = (m) => errors.push(m);
const srcBytes = fs.readFileSync(SRC_FILE);
const sha256 = crypto.createHash('sha256').update(srcBytes).digest('hex');
const EXPECTED_SHA256 = '5b76e6372773aca94806042de7874d2ae9e1f45b581bf5d0f2b3d0fb12e93d49';
if (sha256 !== EXPECTED_SHA256) fail(`기준 본문 파일이 바뀌었습니다 (sha256 ${sha256}). 의도한 교체라면 SOURCE.md 와 EXPECTED_SHA256 을 갱신하세요.`);

const { raw } = loadBase();
const supers = JSON.parse(fs.readFileSync(SUPERSCRIPTIONS_FILE, 'utf8')).superscriptions;

// ── 완전성 ───────────────────────────────────────────────────────────────
if (raw.length !== 66) fail(`권 수 ${raw.length} ≠ 66`);
let chapterTotal = 0, verseTotal = 0;
const markers = { omitted: [], merged: [] };
const charCount = new Map();
const books = raw.map((b, bi) => {
  const meta = BOOKS[bi];
  if (b.chapters.length !== CHAPTER_COUNTS[bi]) fail(`${meta.name}: ${b.chapters.length}장 ≠ ${CHAPTER_COUNTS[bi]}장`);
  chapterTotal += b.chapters.length;
  const chapters = b.chapters.map((vs, ci) => {
    const chapter = ci + 1;
    if (!vs.length) fail(`${meta.name} ${chapter}장: 절 없음`);
    const verses = vs.map((t, vi) => {
      const ref = `${meta.name} ${chapter}:${vi + 1}`;
      if (typeof t !== 'string') fail(`${ref}: 문자열 아님`);
      const text = nfc(t);
      if (!text) fail(`${ref}: 빈 절`);
      if (/[\u0000-\u001f\u007f�]/.test(text)) fail(`${ref}: 제어 문자·깨진 글자`);
      if (/[A-Za-z]/.test(text)) fail(`${ref}: 로마자 포함 — 다른 언어 섞임 의심`);
      if (text !== t.normalize('NFC').trim() && text.replace(/ /g, '') !== t.normalize('NFC').replace(/\s/g, '')) fail(`${ref}: 정규화 중 글자 변경`);
      if (text === '(없음)') markers.omitted.push(ref);
      if (/포함되어 있음/.test(text)) markers.merged.push(ref);
      for (const ch of text) if (!/[가-힣 ]/.test(ch)) charCount.set(ch, (charCount.get(ch) ?? 0) + 1);
      verseTotal++;
      return { v: vi + 1, t: text };
    });
    const sup = meta.id === 'PSA' ? supers[chapter] : undefined;
    return sup ? { chapter, superscription: sup, verses } : { chapter, verses };
  });
  return { meta, chapters };
});
if (chapterTotal !== 1189) fail(`장 수 합계 ${chapterTotal} ≠ 1189`);

// ── 이 판본임을 확인하는 표지 (잘못된 원본으로 바뀌는 것을 막음) ───────────
const get = (id, c, v) => books.find((b) => b.meta.id === id).chapters[c - 1]?.verses[v - 1]?.t ?? '';
const anchors = [
  ['GEN', 1, 1, (t) => t === '태초에 하나님이 천지를 창조하시니라', '창 1:1'],
  ['GEN', 1, 2, (t) => t.includes('하나님의 신은 수면에 운행하시니라'), '창 1:2 “하나님의 신” (개역개정은 “영”)'],
  ['GEN', 1, 13, (t) => t.includes('세째 날'), '창 1:13 “세째” (1961 맞춤법)'],
  ['PSA', 23, 1, (t) => t === '여호와는 나의 목자시니 내가 부족함이 없으리로다', '시 23:1'],
  ['MAT', 3, 11, (t) => t.includes('세례'), '마 3:11 “세례”'],
  ['MAT', 17, 21, (t) => t === '(없음)', '마 17:21 “(없음)” 표기'],
  ['JHN', 3, 16, (t) => t.startsWith('하나님이 세상을 이처럼 사랑하사'), '요 3:16'],
  ['REV', 22, 21, (t) => t.includes('주 예수의 은혜가'), '계 22:21'],
];
for (const [id, c, v, ok, label] of anchors) if (!ok(get(id, c, v))) fail(`표지 확인 실패: ${label} → “${get(id, c, v)}”`);
const baptism = books.flatMap((b) => b.chapters.flatMap((c) => c.verses)).filter((v) => v.t.includes('침례')).length;
if (baptism) fail(`‘침례’ ${baptism}곳 — 개역한글은 ‘세례’. 교단 수정본이 섞였을 수 있음`);
if (Object.keys(supers).length !== 116) fail(`시편 표제 ${Object.keys(supers).length}편 ≠ 116편`);

if (errors.length) {
  console.error('✗ 개역한글 데이터 검사 실패\n  ' + errors.join('\n  '));
  process.exit(1);
}

// ── 출력 ──────────────────────────────────────────────────────────────────
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const bookHashes = {};
for (const b of books) {
  const json = JSON.stringify({ book: b.meta.id, chapters: b.chapters });
  bookHashes[b.meta.id] = crypto.createHash('sha256').update(json).digest('hex').slice(0, 16);
  fs.writeFileSync(path.join(OUT, `${b.meta.id}.json`), json);
}
const proof = fs.existsSync(path.join(ROOT, 'docs/krv/proofreading-list.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/krv/proofreading-list.json'), 'utf8')) : [];
const index = {
  id: 'krv',
  name: '개역한글',
  fullName: '성경전서 개역한글판',
  copyright: '성경전서 개역한글판 © 대한성서공회 1961',
  rights: '저작재산권 보호기간 만료 (대한성서공회 저작권 안내: https://www.bskorea.or.kr/bbs/board.php?bo_table=copyright_faq&wr_id=5)',
  notice: '',
  layout: 'book',
  source: {
    file: 'data-src/krv/ko_krv.json',
    origin: 'https://github.com/thiagobodruk/bible (json/ko_krv.json)',
    sha256,
  },
  verification: {
    books: books.length,
    chapters: chapterTotal,
    verses: verseTotal,
    omittedVerseMarkers: markers.omitted.length,
    mergedVerseMarkers: markers.merged.length,
    psalmSuperscriptions: Object.keys(supers).length,
    proofreadingPending: proof.length,
    status: '완전성 검사 통과 · 공인 본문 대조 진행 전',
  },
  generatedAt: new Date().toISOString(),
  books: books.map((b) => ({ id: b.meta.id, name: b.meta.name, short: b.meta.short, testament: b.meta.testament, chapters: b.chapters.map((c) => c.chapter) })),
};
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));

const perBook = books.map((b, i) => `| ${i + 1} | ${b.meta.name} | ${b.chapters.length} | ${b.chapters.reduce((n, c) => n + c.verses.length, 0).toLocaleString()} | \`${bookHashes[b.meta.id]}\` |`).join('\n');
fs.mkdirSync(path.join(ROOT, 'docs/krv'), { recursive: true });
fs.writeFileSync(
  path.join(ROOT, 'docs/krv/INTEGRITY.md'),
  `# 개역한글 데이터 완전성 검사

\`node scripts/krv/build.mjs\` 가 빌드할 때마다 다시 만든다. 검사 중 하나라도 실패하면 빌드가 멈춘다.

- 기준 본문: \`data-src/krv/ko_krv.json\` · sha256 \`${sha256}\`
- 표시: **성경전서 개역한글판 © 대한성서공회 1961**

## 결과: 통과

| 항목 | 결과 |
|---|---|
| 권 | ${books.length} / 66 |
| 장 | ${chapterTotal.toLocaleString()} / 1,189 (권별 장 수 모두 일치) |
| 절 | ${verseTotal.toLocaleString()} |
| 빈 절·제어 문자·깨진 글자·로마자 | 0 |
| 유니코드 정규화 | NFC, 정규화로 바뀐 글자 0 (공백 정리만) |
| ‘(없음)’ 표기 절 | ${markers.omitted.length} — ${markers.omitted.join(', ')} |
| ‘○절에 포함되어 있음’ 표기 절 | ${markers.merged.length} — ${markers.merged.join(', ')} |
| ‘침례’ (교단 수정본 표지) | 0 |
| 시편 표제 | ${Object.keys(supers).length}편 (대조본 일치분, 절 본문과 분리 저장) |
| 판본 표지 | ${anchors.map((a) => a[4]).join(' · ')} |
| 한글 외 글자 | ${[...charCount].sort((a, b) => b[1] - a[1]).map(([c, n]) => `\`${c}\` ${n}`).join(' ')} |

## 권별

| # | 권 | 장 | 절 | 데이터 해시 |
|---|---|---:|---:|---|
${perBook}

## 정확성

완전성은 위와 같이 확인했다. **본문 정확성**은 대조본 비교로 확인할 구절을 골라 두었으며(${proof.length}개),
공인 본문과의 최종 대조는 아직 하지 않았다 → [WITNESS-COMPARISON.md](WITNESS-COMPARISON.md)
`,
);
console.log(`✓ 개역한글: ${books.length}권 ${chapterTotal}장 ${verseTotal}절 → public/bible/krv (원문 대조 대기 ${proof.length}개)`);
