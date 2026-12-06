#!/usr/bin/env node
/**
 * 말씀의 숲 성경문학지도 → 바이블노트 본문 제목(대제목·소제목) 로컬 데이터.
 *
 *   node scripts/litmap/build.mjs <malsum-forest-site>/bible-literary-map/reader.html [source-commit]
 *
 * 원천: 공개 웹북 reader.html 안에 들어 있는 두 JSON 블록만 읽는다.
 *   data-map      — 66권(BOOK) · 거시 문학 구획(MACRO) — 대제목
 *   data-passages — 세부 문학 단락 — 소제목
 * 제목 글자 · 경계(장·절) · 계층(macro_ids) 을 그대로 옮긴다. 요약 · 주목할 점 · 해설 · 이미지는 옮기지 않는다.
 * 제목을 새로 만들거나 고치지 않는다. 절이 비어 있는(null) 거시 구획 경계도 null 그대로 둔다 (장 단위 경계).
 * 결과: public/litmap/headings.json (앱이 내려받아 쓰고, 서비스 워커가 미리 저장 → 오프라인)
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOOKS } from '../books.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [src, commit = null] = process.argv.slice(2);
if (!src) {
  console.error('사용: node scripts/litmap/build.mjs <reader.html> [source-commit]');
  process.exit(2);
}
const html = readFileSync(src);
const text = html.toString('utf8');
const block = (id) => {
  const m = text.match(new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`));
  if (!m) throw new Error(`${id} 블록 없음`);
  return { raw: m[1], json: JSON.parse(m[1]) };
};
const sha = (b) => createHash('sha256').update(b).digest('hex');
const map = block('data-map');
const pas = block('data-passages');

// 원천 book_id(B01…B66) → 바이블노트 3자 코드 (정경 순서 동일)
const units = map.json.units;
const srcBooks = map.json.books;
if (srcBooks.length !== 66) throw new Error(`책 수 ${srcBooks.length}`);
const code = Object.fromEntries(srcBooks.map((b, i) => [b.book_id, BOOKS[i].id]));
srcBooks.forEach((b, i) => {
  if (b.name !== BOOKS[i].name) throw new Error(`책 이름 불일치 ${b.book_id} ${b.name} ≠ ${BOOKS[i].name}`);
});

const books = {};
for (const b of srcBooks) books[code[b.book_id]] = { m: [], p: [] };
for (const u of units) {
  if (u.level !== 'MACRO') continue;
  const bk = books[code[u.book_id]];
  // [unit_id, 제목, 시작 장, 시작 절|null, 끝 장, 끝 절|null]
  bk.m.push([u.unit_id, u.display_title, u.start_ref.chapter, u.start_ref.verse, u.end_ref.chapter, u.end_ref.verse]);
}
for (const p of pas.json.passages) {
  if (p.macro_ids.length !== 1) throw new Error(`${p.passage_id}: 거시 구획 ${p.macro_ids.length}개`);
  const bk = books[code[p.book_id]];
  // [passage_id, 제목, 시작 장, 시작 절, 끝 장, 끝 절, 거시 구획 번호(이 책의 m 안)]
  bk.p.push([p.passage_id, p.title, p.start_ref.chapter, p.start_ref.verse, p.end_ref.chapter, p.end_ref.verse, p.macro_ids[0]]);
}
const key = (c, v) => c * 1000 + (v ?? 0);
for (const bk of Object.values(books)) {
  bk.m.sort((a, b) => key(a[2], a[3]) - key(b[2], b[3]));
  const pos = Object.fromEntries(bk.m.map((m, i) => [m[0], i]));
  for (const p of bk.p) {
    if (!(p[6] in pos)) throw new Error(`${p[0]}: 다른 책의 거시 구획 ${p[6]}`);
    p[6] = pos[p[6]];
  }
  bk.p.sort((a, b) => key(a[2], a[3]) - key(b[2], b[3]));
}

const out = {
  schema: 1,
  source: {
    name: '말씀의 숲 성경문학지도',
    support: 'Jude Lee OS',
    page: 'https://www.malsumforest.com/bible-literary-map/reader.html',
    repo: 'biwon7796-png/malsum-forest-site',
    commit,
    file: 'bible-literary-map/reader.html',
    fileSha256: sha(html),
    mapSchema: map.json.schema_version,
    mapSha256: sha(map.raw),
    passageVersion: pas.json.passage_version,
    passagesSha256: sha(pas.raw),
    copied: '제목 · 장절 경계 · 계층만 (요약 · 해설 · 이미지 제외)',
  },
  attribution: '본문의 문학 단위 구분과 대제목·소제목은 『말씀의 숲 성경문학지도』의 연구 성과를 바탕으로 제공합니다.',
  support: '연구 지원: Jude Lee OS',
  counts: {
    books: Object.keys(books).length,
    macros: Object.values(books).reduce((n, b) => n + b.m.length, 0),
    passages: Object.values(books).reduce((n, b) => n + b.p.length, 0),
  },
  books,
};
const dest = join(here, '../../public/litmap/headings.json');
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, JSON.stringify(out) + '\n');
console.log(`litmap: ${out.counts.books}권 · 대제목 ${out.counts.macros} · 소제목 ${out.counts.passages} → ${dest}`);
console.log(`  원천 ${out.source.file} sha256 ${out.source.fileSha256} (${out.source.passageVersion})`);
