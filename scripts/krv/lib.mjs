// 개역한글 데이터 도구 공용 함수
import fs from 'node:fs';
import path from 'node:path';
import { BOOKS } from '../books.mjs';

import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SRC_FILE = path.join(ROOT, 'data-src/krv/ko_krv.json');
export const SUPERSCRIPTIONS_FILE = path.join(ROOT, 'data-src/krv/psalm-superscriptions.json');

/** 기계적 정규화만 한다: 유니코드 NFC, 앞뒤 공백 제거, 연속 공백 1칸. 글자·맞춤법·문장부호는 건드리지 않는다. */
export const nfc = (s) => String(s ?? '').normalize('NFC').replace(/[ \t ]+/g, ' ').trim();
/** 비교용 키: 공백·문장부호 제거 (본문 저장에는 쓰지 않음) */
export const skel = (s) => nfc(s).replace(/[\s,.;:!?·‘’“”"'()[\]「」…—-]/g, '');

export const key = (book, ch, v) => `${book} ${ch}:${v}`;

/** 기준 본문 (thiagobodruk/bible ko_krv.json: 정경 순서 66권, chapters[장][절] 문자열) */
export function loadBase(file = SRC_FILE) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  if (!Array.isArray(raw) || raw.length !== 66) throw new Error(`기준 본문: 66권이 아님 (${raw?.length})`);
  const out = new Map();
  raw.forEach((b, bi) => b.chapters.forEach((ch, ci) => ch.forEach((t, vi) => out.set(key(BOOKS[bi].id, ci + 1, vi + 1), t))));
  return { raw, verses: out };
}
/** 대조본 A — scrollmapper/bible_databases formats/json/KorRV.json */
export function loadScrollmapper(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const out = new Map();
  raw.books.forEach((b, bi) => b.chapters.forEach((c) => c.verses.forEach((v) => out.set(key(BOOKS[bi].id, c.chapter, v.verse), v.text))));
  return out;
}
/** 대조본 C — npm @scoynim/bible 의 bible/<book>/<ch>.json (ko 필드) */
export function loadScoynim(dir) {
  const out = new Map();
  for (const b of BOOKS) {
    const d = path.join(dir, b.id.toLowerCase());
    for (const f of fs.readdirSync(d)) {
      for (const v of JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'))) {
        if (typeof v.verse === 'number' && typeof v.ko === 'string') out.set(key(b.id, parseInt(f, 10), v.verse), v.ko);
      }
    }
  }
  return out;
}

/** 글자 단위 차이 (LCS). [{op:'equal'|'delete'|'insert'|'replace', a, b}] */
export function diffChars(a, b) {
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops = [];
  let i = 0, j = 0;
  const push = (op, x, y) => {
    const last = ops[ops.length - 1];
    if (last && last.op !== 'equal' && op !== 'equal') { last.a += x; last.b += y; last.op = last.a && last.b ? 'replace' : last.a ? 'delete' : 'insert'; }
    else if (last && last.op === op) { last.a += x; last.b += y; }
    else ops.push({ op, a: x, b: y });
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) push('equal', a[i++], b[j++]);
    else if (j < m && (i === n || dp[i][j + 1] >= dp[i + 1][j])) push('insert', '', b[j++]);
    else push('delete', a[i++], '');
  }
  return ops;
}
