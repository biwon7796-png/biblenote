#!/usr/bin/env node
/**
 * 성경 본문 변환기 — TSV(책ID, 장, 절, 본문) → 앱이 읽는 정적 JSON
 *
 * 사용 예:
 *   node scripts/import-bible.mjs --src rnksv.tsv --id rnksv --name "개역개정" \
 *        --full-name "성경전서 개역개정판" --copyright "성경전서 개역개정판 © 대한성서공회 1998" [--out public/bible]
 *
 * 그다음 src/data/bible.ts 의 TRANSLATIONS 에 ID 를 추가한다.
 * (개역한글은 전용 검사 도구 scripts/krv/build.mjs 로 만든다.)
 *
 * - 절 번호 0 은 시편 표제처럼 1절 앞에 오는 머리글(superscription)로 저장합니다.
 * - '#' 로 시작하는 줄과 빈 줄은 무시합니다.
 * - 사용자 노트는 이 파일들과 완전히 분리되어 IndexedDB 에 저장되므로,
 *   본문을 교체·추가해도 기존 필기는 지워지지 않습니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { BOOKS } from './books.mjs';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []),
);
const src = args.src, id = args.id;
if (!src || !id) {
  console.error('필수: --src <tsv 파일> --id <번역본 ID>');
  process.exit(1);
}
const outDir = path.resolve(args.out ?? 'public/bible', id);
if (id === 'krv') {
  console.error('개역한글(krv)은 scripts/krv/build.mjs 로 만듭니다.');
  process.exit(1);
}
const chapters = new Map();
for (const [lineNo, raw] of fs.readFileSync(src, 'utf8').split(/\r?\n/).entries()) {
  const line = raw.trimEnd();
  if (!line || line.startsWith('#')) continue;
  const [book, ch, v, ...rest] = line.split('\t');
  const text = rest.join('\t').trim();
  if (!BOOKS.find((b) => b.id === book) || !/^\d+$/.test(ch) || !/^\d+$/.test(v) || !text) {
    console.error(`${src}:${lineNo + 1} 형식 오류 → ${line}`);
    process.exit(1);
  }
  const key = `${book}-${ch}`;
  if (!chapters.has(key)) chapters.set(key, { book, chapter: Number(ch), verses: [] });
  const c = chapters.get(key);
  if (Number(v) === 0) c.superscription = text;
  else c.verses.push({ v: Number(v), t: text });
}
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const books = [];
let verseTotal = 0;
for (const b of BOOKS) {
  const chs = [...chapters.values()].filter((c) => c.book === b.id).sort((a, z) => a.chapter - z.chapter);
  if (!chs.length) continue;
  if (chs.length !== b.chapterCount) console.warn(`! ${b.name}: ${chs.length}장 (정경 ${b.chapterCount}장)`);
  const out = chs.map(({ book: _b, ...c }) => {
    c.verses.sort((a, z) => a.v - z.v);
    c.verses.forEach((v, i) => v.v !== i + 1 && console.warn(`! ${b.name} ${c.chapter}장: ${i + 1}절 자리에 ${v.v}절`));
    verseTotal += c.verses.length;
    return c;
  });
  fs.writeFileSync(path.join(outDir, `${b.id}.json`), JSON.stringify({ book: b.id, chapters: out }));
  books.push({ id: b.id, name: b.name, short: b.short, testament: b.testament, chapters: chs.map((c) => c.chapter) });
}
const index = {
  id,
  name: args.name ?? id,
  fullName: args['full-name'] ?? args.name ?? id,
  copyright: args.copyright ?? '',
  notice: args.notice ?? '',
  layout: 'book',
  verification: { books: books.length, chapters: chapters.size, verses: verseTotal, status: '변환 완료' },
  generatedAt: new Date().toISOString(),
  books,
};
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(index, null, 2));
console.log(`✓ ${id}: ${books.length}권 ${chapters.size}장 → ${path.relative(process.cwd(), outDir)}`);
