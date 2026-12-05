/* Markdown 가져오기 · 내보내기 (Open Lifetime Knowledge Binder 2단계) — 실제 브라우저 E2E
 * 파일 · ZIP(Obsidian 보관함) · Notion 내보내기 · AI 답변 붙여넣기 → 미리보기 · 편집 → 저장,
 * 아이디어 · 연구 노트 · 서재 · 장 개요 · 관련 본문 연결 · 설교의 한 개 / 여러 개 내보내기, 다시 가져오기(덮어쓰지 않음),
 * 한글 · 히브리어 · 헬라어 · 표 · 목록 · 인용 · 코드 · 링크 · 그림 보존, 위험한 HTML 차단, 오프라인, JSON 백업 호환,
 * 왕복 변환(의미 · 구조 비교, 손실은 따로 기록), 다섯 테마 × 1440 · 820 · 390 · 320, 대량 자료 응답성.
 * 모든 자료는 격리된 브라우저 프로필 속 합성 자료다 (실제 사용자 자료 아님).
 * 사용: npm run build && npm run preview (다른 창) → APP_URL=… node tests/markdown.cjs
 */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const F = require('./fixtures/ai-paste.cjs');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = path.join(__dirname, '../docs/screenshots/markdown');
const TMP = path.join(__dirname, '../.test-output/markdown');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });
const THEMES = ['white', 'paper', 'sepia', 'sage', 'dark'];

const results = [];
const losses = [];
let cur = null;
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('markdown.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    if (cur) await cur.screenshot({ path: path.join(TMP, `fail-${results.length}.png`) }).catch(() => {});
    // 한 검사의 실패가 다음 검사로 번지지 않게 열린 창을 닫는다
    if (cur) for (let i = 0; i < 2; i++) if (await cur.locator('.md-backdrop').count().catch(() => 0)) await cur.keyboard.press('Escape').catch(() => {});
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (markdown.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

// ── ZIP (테스트 쪽 독립 구현 — 앱의 zip.ts 를 검사하려고 따로 만든다) ──
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function makeZip(files, deflate = false) {
  const locals = []; const cds = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'); const raw = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8');
    const data = deflate ? zlib.deflateRawSync(raw) : raw; const crc = crc32(raw); const usize = f.lie ?? raw.length;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(deflate ? 8 : 0, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(usize, 22); lh.writeUInt16LE(name.length, 26);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0x0800, 8); cd.writeUInt16LE(deflate ? 8 : 0, 10);
    cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(usize, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(off, 42);
    locals.push(lh, name, data); cds.push(cd, name); off += 30 + name.length + data.length;
  }
  const cdBuf = Buffer.concat(cds); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cdBuf, end]);
}
function readZip(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  assert(e >= 0, 'ZIP 끝 표시 없음');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = new Map();
  for (let i = 0; i < n; i++) {
    assert(buf.readUInt32LE(p) === 0x02014b50, 'ZIP 목록 손상');
    const flags = buf.readUInt16LE(p + 8); const method = buf.readUInt16LE(p + 10); const crc = buf.readUInt32LE(p + 16); const size = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28); const xl = buf.readUInt16LE(p + 30); const cl = buf.readUInt16LE(p + 32); const lo = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString(flags & 0x800 ? 'utf8' : 'latin1');
    const ds = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
    const raw = buf.slice(ds, ds + size); const data = method === 8 ? zlib.inflateRawSync(raw) : raw;
    assert(crc32(data) === crc, `CRC 불일치: ${name}`);
    out.set(name, data); p += 46 + nl + xl + cl;
  }
  return out;
}

// ── Markdown 의미 · 구조 분석 (왕복 비교용 — 바이트가 아니라 뜻을 본다) ──
const norm = (s) => s.replace(/\\([\\`*_[\]<>~|#.!-])/g, '$1').replace(/<\/?(strong|em|del|u|sup|sub|b|i|s)>/g, '').replace(/\*\*|__|~~|(?<![\w*])\*(?!\*)|`/g, '').replace(/\s+/g, ' ').trim();
function mdFeatures(md) {
  const body = md.replace(/^---\n[\s\S]*?\n---\n/, '');
  const lines = body.split('\n');
  const f = { headings: [], items: [], cells: [], quotes: [], code: [], links: [], images: 0, strong: 0, em: 0, strike: 0, hebrew: /[֐-׿]/.test(body), greek: /[Ͱ-Ͽἀ-῿]/.test(body) };
  let inCode = false; let codeBuf = [];
  for (const l of lines) {
    if (/^\s*(```|~~~)/.test(l)) { if (inCode) { f.code.push(codeBuf.join('\n').trim()); codeBuf = []; } inCode = !inCode; continue; }
    if (inCode) { codeBuf.push(l); continue; }
    let m;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) f.headings.push(`${m[1].length}:${norm(m[2])}`);
    else if ((m = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/.exec(l))) f.items.push(`${Math.round(m[1].length / 2) > 0 ? 'sub' : 'top'}:${norm(m[2])}`);
    else if (/^\s*\|/.test(l) && !/^\s*\|[\s:|-]+\|\s*$/.test(l)) l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).forEach((c) => f.cells.push(norm(c)));
    else if ((m = /^>\s?(.*)$/.exec(l)) && m[1].trim()) f.quotes.push(norm(m[1].replace(/\\$/, '')));
  }
  for (const m of body.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)/g)) f.links.push(m[1]);
  f.images = (body.match(/!\[[^\]]*\]\(/g) || []).length;
  f.strong = (body.match(/\*\*[^*\n]+\*\*|<strong>/g) || []).length;
  f.em = (body.match(/(?<![*\w])\*[^*\n]+\*(?!\*)|<em>/g) || []).length;
  f.strike = (body.match(/~~[^~\n]+~~|<del>/g) || []).length;
  return f;
}
function richFeatures(page, html) {
  return page.evaluate((h) => {
    const d = document.createElement('div'); d.innerHTML = h;
    const t = (el) => el.textContent.replace(/\s+/g, ' ').trim();
    return {
      headings: [...d.querySelectorAll('h1,h2,h3')].map((e) => t(e)),
      li: [...d.querySelectorAll('li')].map((e) => t(e.firstChild?.nodeType === 1 && e.firstChild.tagName === 'P' ? e.firstChild : e).split(' ')[0]),
      nested: d.querySelectorAll('li ul, li ol').length,
      cells: [...d.querySelectorAll('td,th')].map((e) => t(e)),
      quotes: d.querySelectorAll('blockquote').length,
      code: [...d.querySelectorAll('pre')].map((e) => e.textContent.trim()),
      links: [...d.querySelectorAll('a')].map((a) => a.getAttribute('href')),
      strong: d.querySelectorAll('strong').length, em: d.querySelectorAll('em').length, strike: d.querySelectorAll('s,del').length,
      figures: d.querySelectorAll('figure').length,
      text: t(d),
    };
  }, html);
}

const idb = (page, fn, arg) =>
  page.evaluate(
    ([src, arg]) =>
      new Promise((res, rej) => {
        const r = indexedDB.open('bible-study-notes');
        r.onerror = () => rej(r.error);
        r.onsuccess = () => {
          const f = new Function('db', 'arg', `return (${src})(db, arg)`);
          Promise.resolve(f(r.result, arg)).then((v) => (r.result.close(), res(v)), rej);
        };
      }),
    [fn.toString(), arg],
  );
const ideasOf = (page) =>
  idb(page, (db) => new Promise((res) => {
    const q = db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('idea', 'ideb'));
    q.onsuccess = () => {
      const heads = q.result.filter((r) => r.key.startsWith('idea:')).map((r) => r.value);
      const bodies = new Map(q.result.filter((r) => r.key.startsWith('ideab:')).map((r) => [r.value.id, r.value]));
      res(heads.map((h) => ({ ...h, ...(bodies.get(h.id) ?? {}) })));
    };
  }));
/** 원본 자료 전체 (연구 노트 · 설교 · 연결 · 서재 · 아이디어) — 내보내기 전후 비교용 */
const snapshot = (page) =>
  idb(page, (db) => new Promise((res) => {
    const tx = db.transaction(['studyNotes', 'meta']);
    const s = tx.objectStore('studyNotes').getAll();
    const m = tx.objectStore('meta').getAll();
    tx.oncomplete = () => res({ studyNotes: s.result, meta: m.result.filter((r) => /^(idea|ideab|sermon|xref|lib|libc|img):/.test(r.key)) });
  }));
const until = async (page, fn, what, ms = 6000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`시간 초과: ${what}`);
    await page.waitForTimeout(120);
  }
};
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

// ── 합성 자료 ──
const chapter = { translationId: 'krv', book: 'GEN', chapter: 22 };
const NOW = '2026-11-20T09:00:00.000Z';
const STUDY = [
  { id: 'mdstudy1', ...chapter, chapterKey: 'krv:GEN:22', title: '[합성] 모리아 산의 시험', body: '여호와 이레 — 하나님이 준비하신다', rich: '<h2>본문 관찰</h2><p><strong>여호와 이레</strong> — 히브리어 <span data-font="hebrew">יְהוָה יִרְאֶה</span></p><ul><li><p>시험</p></li><li><p>순종</p></li></ul><p><mark>형광펜 문장</mark></p>', order: 1, createdAt: NOW, updatedAt: NOW, tags: ['원어 연구'], refs: [{ book: 'GEN', chapter: 22, verse: 14 }] },
  { id: 'mdstudy2', ...chapter, chapterKey: 'krv:GEN:22', title: '[합성] 이삭의 질문', body: '번제할 어린 양은 어디 있나이까', order: 2, createdAt: NOW, updatedAt: NOW, tags: ['개인 묵상'], refs: [{ book: 'GEN', chapter: 22, verse: 7 }] },
];
const XREF = { id: 'mdlink1', from: { book: 'GEN', c1: 22, v1: 1, c2: 22, v2: 14 }, to: [{ book: 'HEB', c1: 11, v1: 17, c2: 11, v2: 19 }], relation: 'typology', reason: '아브라함의 믿음과 부활 신앙', noteId: 'mdstudy1', createdAt: NOW, updatedAt: NOW };
const SERMON = {
  id: 'mdsermon1', translationId: 'krv', title: '[합성] 여호와 이레', mainRefs: [{ book: 'GEN', chapter: 22, verse: 14 }], relatedRefs: [{ book: 'HEB', chapter: 11, verse: 17 }],
  date: '2026-11-22', service: '주일예배', audience: '장년', status: 'draft', favorite: false, tags: ['창세기 강해'], message: '하나님은 산에서 준비하신다',
  materials: [
    { id: 'mat1', type: 'original', title: '이르에의 뜻', excerpt: 'רָאָה (보다) — 미리 보시고 준비하심', note: '서론에 사용', source: { kind: 'study', studyId: 'mdstudy1', title: '[합성] 모리아 산의 시험', refs: [{ book: 'GEN', chapter: 22, verse: 14 }], at: NOW }, createdAt: NOW },
    { id: 'mat2', type: 'illustration', title: '합성 예화', excerpt: '산 정상에서 만난 준비된 손길', note: '', createdAt: NOW },
  ],
  outline: [
    { id: 'o1', label: '서론', title: '시험하시는 하나님', body: '1-2절', color: '#8DB0DC', materialIds: ['mat1'] },
    { id: 'o2', label: '본론 1', title: '순종의 걸음', body: '3-8절', color: '#9BC88E', materialIds: [] },
  ],
  manuscript: { rich: '<h2>들어가며</h2><p>창세기 22장은 <strong>믿음의 시험</strong>입니다. 헬라어 <em>πίστις</em>.</p><table><tbody><tr><th><p>절</p></th><th><p>요점</p></th></tr><tr><td><p>2</p></td><td><p>명령</p></td></tr></tbody></table><blockquote><p>여호와 이레</p></blockquote>', body: '창세기 22장은 믿음의 시험입니다.' },
  pace: 280, pulpit: { block: 0, fontSize: 28, lineHeight: 1.8, dark: false }, createdAt: NOW, updatedAt: NOW,
};

const RICH_MD = `---
title: "창세기 22장 — 모리아 산 연구"
type: 아이디어 노트
scripture:
  - "창 22:1-14"
tags: [모리아, 원어 연구]
source: 합성 강의 노트
author: 테스트 연구자
date: 2026-03-14
links:
  - "참고 글 <https://example.org/moriah>"
---
# 창세기 22장 — 모리아 산 연구

## 원어
히브리어 **יִרְאֶה** (이르에, ‘보시다’)와 헬라어 *θεός* 그리고 ~~지운 줄~~.

### 구조
1. 시험 (1-2절)
   - 명령
   - 순종
2. 준비 (3-8절)

- 첫 항목
- 둘째 항목
  1. 하위 번호

> 여호와 이레 — 22:14

| 구절 | 핵심어 | 뜻 |
| --- | --- | --- |
| 22:2 | אַהֲבָה | 사랑 |
| 22:14 | יִרְאֶה | 보시다 |

\`\`\`text
code <block> & 그대로
\`\`\`

[모리아 자료](https://example.org/moriah) 와 롬 8:32 를 함께 읽는다.
`;
const EVIL_MD = `# 위험한 글 시험
<script>window.__pwn = 1</script>
<img src="https://evil.example/x.png" onerror="window.__pwn = 2">

[누르기](javascript:window.__pwn=3)

<iframe src="https://evil.example/frame"></iframe>

<a href="https://ok.example/safe" onclick="window.__pwn = 4">안전한 링크</a>

<div style="position:fixed;inset:0" onmouseover="window.__pwn=5">본문 끝</div>
`;
const NOTION_NAME = 'Notion 묵상 페이지 0123456789abcdef0123456789abcdef.md';
const NOTION_MD = `# Notion 묵상 페이지

Tags: 묵상, 기도
Created: March 3, 2026 9:00 AM

성경 본문 연결 없이 쓰는 묵상. **굵게** 와 *기울임*.

- [ ] 할 일 하나
- [x] 끝낸 일
`;
const STYLED_MD = `# 서식 손실 시험

<mark>형광펜</mark> 과 <span style="color:#c00">빨간 글자</span> 와 <u>밑줄</u> 과 H<sub>2</sub>O.
`;

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const track = (p, label) => {
    p.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(`${label} console: ${m.text()}`));
    p.on('dialog', (d) => void d.accept());
  };
  const isolate = async (ctx) => ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('data:') || u.startsWith('blob:') || new globalThis.URL(u).origin === new globalThis.URL(URL).origin) return route.continue();
    external.push(u);
    return route.abort();
  });

  console.log('\n[PC 1440×900 · 종이]');
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  await isolate(pc);
  const page = await pc.newPage();
  cur = page;
  track(page, 'pc');
  await page.goto(URL);
  await page.waitForSelector('.verse');
  // 합성 연구 노트 · 관련 본문 연결 · 설교를 넣고 창세기 22장에서 시작
  await idb(page, (db, a) => new Promise((res) => {
    const tx = db.transaction(['studyNotes', 'meta'], 'readwrite');
    for (const n of a.STUDY) tx.objectStore('studyNotes').put(n);
    tx.objectStore('meta').put({ key: `xref:${a.XREF.id}`, value: a.XREF });
    tx.objectStore('meta').put({ key: `sermon:${a.SERMON.id}`, value: a.SERMON });
    tx.objectStore('meta').put({ key: 'settings', value: { last: { ...a.chapter, scrollY: 0 }, guide: { auto: false, seen: [] } } });
    tx.oncomplete = () => res();
  }), { STUDY, XREF, SERMON, chapter });
  await page.reload();
  await page.waitForSelector('.verse');
  await page.evaluate(() => document.fonts.ready);
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 48; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#3a6ea5'; g.fillRect(0, 0, 48, 32); g.fillStyle = '#f2c14e'; g.fillRect(8, 8, 20, 12); return c.toDataURL('image/png').split(',')[1]; });
  const PNG = Buffer.from(png, 'base64');
  const PNG2 = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 40; c.height = 40; const g = c.getContext('2d'); g.fillStyle = '#7a9a5b'; g.fillRect(0, 0, 40, 40); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  const seeded = await snapshot(page);

  const openIdeas = async () => {
    if (!(await page.locator('.lib.idea').count())) await page.click('[data-ideas-btn]');
    await page.waitForSelector('.lib.idea');
  };
  const importDlg = page.getByRole('dialog', { name: 'Markdown 가져오기' });
  const exportDlg = page.getByRole('dialog', { name: 'Markdown 내보내기' });
  const exportPreview = async () => { await until(page, async () => (await exportDlg.getByLabel('내보낼 Markdown 미리보기').inputValue()).includes('---'), '내보내기 미리보기'); return exportDlg.getByLabel('내보낼 Markdown 미리보기').inputValue(); };
  const download = async () => {
    const [d] = await Promise.all([page.waitForEvent('download'), exportDlg.getByRole('button', { name: /^내려받기/ }).click()]);
    const buf = fs.readFileSync(await d.path());
    fs.writeFileSync(path.join(TMP, d.suggestedFilename()), buf);
    return { name: d.suggestedFilename(), buf };
  };
  const closeExport = async () => { await exportDlg.getByRole('button', { name: '닫기', exact: true }).click(); await exportDlg.waitFor({ state: 'detached' }); };
  const saveImport = async (n) => {
    await importDlg.getByRole('button', { name: `${n}개 가져오기` }).click();
    await importDlg.locator('.md-result').waitFor();
    return importDlg.locator('.md-result').innerText();
  };
  const closeImport = async () => { await importDlg.getByRole('button', { name: '가져오기 닫기' }).click(); await importDlg.waitFor({ state: 'detached' }); };

  await check('앱 시작 때 Markdown 모듈을 읽지 않음 (필요할 때만)', async () => {
    const n = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /Md(Export|Import)|mdExport|mdImport|\/zip-/.test(r.name)).length);
    assert(n === 0, `시작 때 ${n}개 읽음`);
  });

  let richId; let evilId; let notionId;
  await check('아이디어: .md 파일 3개 가져오기 → 미리보기 · 제목 · 머리 정보 · 제목 고치기 → 저장', async () => {
    await openIdeas();
    await page.locator('.lib.idea').getByRole('button', { name: '가져오기', exact: true }).click();
    await importDlg.waitFor();
    await importDlg.getByLabel('Markdown 파일').setInputFiles([
      { name: '모리아 연구.md', mimeType: 'text/markdown', buffer: Buffer.from(RICH_MD) },
      { name: 'evil.md', mimeType: 'text/markdown', buffer: Buffer.from(EVIL_MD) },
      { name: NOTION_NAME, mimeType: 'text/markdown', buffer: Buffer.from(NOTION_MD) },
    ]);
    await until(page, async () => (await importDlg.locator('.md-draft').count()) === 3, '초안 3개');
    const titles = await importDlg.locator('.md-draft-main b').allInnerTexts();
    assert(titles.includes('창세기 22장 — 모리아 산 연구') && titles.includes('위험한 글 시험') && titles.includes('Notion 묵상 페이지'), titles.join(' | '));
    await importDlg.locator('.md-draft-main').filter({ hasText: '창세기 22장' }).click();
    const pv = importDlg.getByLabel('가져올 내용 미리보기');
    await until(page, async () => (await pv.locator('table').count()) === 1, '미리보기 표');
    const meta = await importDlg.locator('.md-meta').innerText();
    assert(meta.includes('창 22:1-14') && meta.includes('모리아') && meta.includes('합성 강의 노트'), meta);
    assert(await pv.evaluate((el) => el.innerText.includes('יִרְאֶה') && el.innerText.includes('θεός')), '원어 미리보기');
    assert(!(await pv.locator('h1').filter({ hasText: '창세기 22장 — 모리아 산 연구' }).count()), '제목이 본문에 두 번');
    await importDlg.locator('.md-draft-main').filter({ hasText: 'Notion 묵상' }).click();
    await importDlg.getByLabel('가져올 제목').fill('Notion 묵상 (고친 제목)');
    assert((await importDlg.getByLabel('저장할 곳').inputValue()) === 'idea', '기본 저장 위치');
    const msg = await saveImport(3);
    const all = await until(page, async () => { const x = await ideasOf(page); return x.length >= 3 ? x : null; }, '저장');
    const rich = all.find((x) => x.title === '창세기 22장 — 모리아 산 연구');
    const notion = all.find((x) => x.title === 'Notion 묵상 (고친 제목)');
    const evil = all.find((x) => x.title === '위험한 글 시험');
    assert(rich && notion && evil, all.map((x) => x.title).join(' | '));
    richId = rich.id; notionId = notion.id; evilId = evil.id;
    assert(rich.tags.includes('모리아') && rich.tags.includes('원어 연구'), `태그 ${rich.tags}`);
    assert(rich.refs.length === 14 && rich.refs[0].book === 'GEN' && rich.refs[0].chapter === 22, `성경 ${JSON.stringify(rich.refs.slice(0, 2))}`);
    assert(rich.source === '합성 강의 노트' && rich.author === '테스트 연구자' && rich.studiedAt === '2026-03-14', `${rich.source} · ${rich.author} · ${rich.studiedAt}`);
    assert(rich.links?.[0]?.url === 'https://example.org/moriah', JSON.stringify(rich.links));
    assert(notion.refs.length === 0 && notion.tags.includes('묵상') && notion.tags.includes('기도'), `Notion ${JSON.stringify(notion.tags)} · ${notion.refs.length}`);
    await closeImport();
    return `${msg.split('\n')[0]} · 성경 ${rich.refs.length}절 · 태그 ${rich.tags.length}`;
  });

  await check('위험한 HTML · 스크립트 · javascript: 링크 · iframe · 이벤트 속성 차단 (미리보기와 저장 모두)', async () => {
    const pwn = await page.evaluate(() => window.__pwn);
    assert(pwn === undefined, `실행됨 ${pwn}`);
    const r = (await ideasOf(page)).find((x) => x.id === evilId);
    assert(!/<script|onerror|onclick|onmouseover|javascript:|<iframe|position:\s*fixed/i.test(r.rich), r.rich.slice(0, 300));
    assert(r.rich.includes('https://ok.example/safe') && r.body.includes('본문 끝'), '안전한 링크 · 글은 남김');
    assert(!external.some((u) => u.includes('evil.example')), `외부 요청 ${external.join(' ')}`);
    return '실행 0 · 위험 속성 0 · 외부 요청 0';
  });

  await check('저장된 아이디어의 서식 보존: 제목 단계 · 목록(중첩 · 번호) · 표 · 인용 · 코드 · 링크 · 강조 · 원어', async () => {
    const r = (await ideasOf(page)).find((x) => x.id === richId);
    const f = await richFeatures(page, r.rich);
    assert(f.headings.includes('원어') && f.headings.includes('구조'), `제목 ${f.headings}`);
    assert(f.nested >= 2 && f.cells.length === 9 && f.quotes === 1, `중첩 ${f.nested} · 칸 ${f.cells.length} · 인용 ${f.quotes}`);
    assert(f.code[0] === 'code <block> & 그대로', `코드 ${f.code}`);
    assert(f.links.includes('https://example.org/moriah') && f.strong >= 1 && f.em >= 1 && f.strike >= 1, JSON.stringify({ l: f.links, s: f.strong, e: f.em, k: f.strike }));
    assert(f.text.includes('אַהֲבָה') && f.text.includes('θεός'), '원어');
    assert(/<ol[^>]*>/.test(r.rich) && /<h2/.test(r.rich) && /<h3/.test(r.rich), '번호 목록 · 제목 단계');
    return `제목 ${f.headings.length} · 항목 ${f.li.length} · 표 칸 ${f.cells.length}`;
  });

  let aiId;
  await check('AI 답변 붙여넣기 (Claude Markdown) → ‘AI 답변(검증 필요)’ 표시 · 출처 AI · 전문 승인 없음', async () => {
    await page.locator('.lib.idea').getByRole('button', { name: '가져오기', exact: true }).click();
    await importDlg.waitFor();
    await importDlg.getByLabel('붙여넣을 Markdown').fill(F.CLAUDE_MD);
    await importDlg.getByLabel('붙여넣은 글의 출처').selectOption('ai');
    await importDlg.getByLabel('AI 서비스 이름').fill('Claude');
    await importDlg.getByRole('button', { name: '미리보기에 넣기' }).click();
    await until(page, async () => (await importDlg.locator('.md-draft').count()) === 1, '초안');
    const before = (await ideasOf(page)).length;
    await saveImport(1);
    const r = await until(page, async () => { const x = await ideasOf(page); return x.length > before ? x.find((y) => !['창세기 22장 — 모리아 산 연구', 'Notion 묵상 (고친 제목)', '위험한 글 시험'].includes(y.title)) : null; }, 'AI 저장');
    aiId = r.id;
    assert(r.tags.includes('AI 답변(검증 필요)') && r.origin === 'ai' && r.author === 'Claude', JSON.stringify({ t: r.tags, o: r.origin, a: r.author }));
    assert(r.body.includes('λόγος') && (r.rich.match(/<table/g) || []).length >= 1 && r.rich.includes('<blockquote'), '헬라어 · 표 · 인용');
    assert(!JSON.stringify(r).match(/APPROVED|VERIFIED|professionalStatus/), '승인 표시');
    await closeImport();
    return `${r.title}`;
  });

  let vaultId;
  await check('Obsidian 보관함 ZIP (압축 · 하위 폴더 · ![[그림]] · 상대 경로 그림) → 그림을 앱 안에 저장', async () => {
    const zip = makeZip([
      { name: '보관함/노트/모리아 묵상.md', data: '# 모리아 묵상\n\n산 위의 장면.\n\n![[산 그림.png]]\n\n![지도](../첨부/지도.png)\n\n#묵상 태그는 글자로 남는다\n' },
      { name: '보관함/첨부/산 그림.png', data: PNG },
      { name: '보관함/첨부/지도.png', data: PNG2 },
      { name: '__MACOSX/._모리아 묵상.md', data: 'x' },
    ], true);
    await page.locator('.lib.idea').getByRole('button', { name: '가져오기', exact: true }).click();
    await importDlg.getByLabel('Markdown 파일').setInputFiles({ name: 'vault.zip', mimeType: 'application/zip', buffer: zip });
    await until(page, async () => (await importDlg.locator('.md-draft').count()) === 1, '초안 1개 (__MACOSX 건너뜀)');
    await until(page, async () => (await importDlg.getByLabel('가져올 내용 미리보기').locator('img, .md-img-ph').count()) >= 2, '그림 미리보기');
    await saveImport(1);
    const r = await until(page, async () => (await ideasOf(page)).find((x) => x.title === '모리아 묵상'), '저장');
    vaultId = r.id;
    const figs = (r.rich.match(/<figure[^>]*data-img="[^"]+"/g) || []).length;
    assert(figs === 2, `그림 ${figs} · ${r.rich.slice(0, 200)}`);
    assert(!/blob:|data:image/.test(r.rich), '그림이 본문에 직접 들어감');
    await closeImport();
    return `그림 ${figs}개 → 앱 그림 저장소`;
  });

  await check('ZIP 안전: 압축 폭탄(크기 속임) · 큰 항목 · 위험 경로(.. · 절대 · 드라이브 · \\) 건너뜀 · 같은 이름 그림은 고르지 않음', async () => {
    const zeros = Buffer.alloc(80 * 1024 * 1024); // 80MB → 압축하면 수십 KB
    const PNGB = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 30; c.height = 30; const g = c.getContext('2d'); g.fillStyle = '#a33'; g.fillRect(0, 0, 30, 30); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
    const zip = makeZip([
      { name: '폭탄.md', data: zeros, lie: 1000 },
      { name: '큰 글.md', data: zeros },
      { name: '../밖으로.md', data: '# 밖' },
      { name: '/절대.md', data: '# 절대' },
      { name: 'C:/드라이브.md', data: '# 드라이브' },
      { name: 'a\\..\\..\\역슬래시.md', data: '# 역' },
      { name: '정상/안전한 글.md', data: '# 안전한 글\n\n![[같은 이름.png]]\n\n![](같은%20이름.png)\n' },
      { name: '정상/같은 이름.png', data: PNG },
      { name: '다른/같은 이름.png', data: PNGB },
      { name: '루트 글.md', data: '# 루트 글\n\n![[같은 이름.png]]\n' },
    ], true);
    assert(zip.length < 2 * 1024 * 1024, `ZIP ${zip.length}`);
    await page.locator('.lib.idea').getByRole('button', { name: '가져오기', exact: true }).click();
    const t0 = Date.now();
    await importDlg.getByLabel('Markdown 파일').setInputFiles({ name: 'unsafe.zip', mimeType: 'application/zip', buffer: zip });
    await until(page, async () => (await importDlg.locator('.md-draft').count()) === 2, '안전한 글 2개만', 20000);
    const ms = Date.now() - t0;
    const titles = await importDlg.locator('.md-draft-main b').allInnerTexts();
    assert(titles.sort().join('|') === '루트 글|안전한 글', titles.join('|'));
    await importDlg.locator('.md-skipped summary').click();
    const sk = await importDlg.locator('.md-skipped').innerText();
    for (const k of ['폭탄.md', '큰 글.md', '밖으로.md', '절대.md', '드라이브.md', '역슬래시.md']) assert(sk.includes(k), `건너뜀 목록에 ${k} 없음\n${sk}`);
    assert(/안전하지 않은 경로/.test(sk) && /너무 큽니다/.test(sk), sk);
    // 같은 폴더의 그림은 정확히 · 루트 글의 ![[같은 이름.png]] 은 두 폴더 중 고르지 않고 알림
    await importDlg.locator('.md-draft-main').filter({ hasText: '루트 글' }).click();
    const notes = await importDlg.getByRole('list', { name: '가져오기 안내' }).innerText().catch(() => '');
    await importDlg.locator('.md-draft-main').filter({ hasText: '안전한 글' }).click();
    const src = await importDlg.locator('.md-draft').filter({ hasText: '안전한 글' }).count();
    await saveImport(2);
    await closeImport();
    const all = await ideasOf(page);
    const safe = all.find((x) => x.title === '안전한 글'); const root = all.find((x) => x.title === '루트 글');
    const figs = (safe.rich.match(/<figure[^>]*data-img="([^"]+)"/g) || []);
    assert(figs.length === 2 && new Set(figs).size === 1, `같은 폴더 그림 ${figs.length}`);
    assert(!/<figure[^>]*data-img/.test(root.rich), '루트 글이 어느 한 그림을 임의로 골랐음');
    const heap = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
    assert(heap == null || heap < 400, `메모리 ${heap}MB`);
    return `건너뜀 6 · ${ms}ms · 힙 ${heap ?? '?'}MB · 안내 “${notes.split('\n').find((l) => l.includes('같은 이름')) ?? '-'}” (${src})`;
  });

  // ── 내보내기 ──
  let singleMd;
  await check('아이디어 한 개 내보내기 (편집기 아래 Markdown) → YAML 머리 정보 · 본문 · .md 내려받기', async () => {
    await page.locator(`[data-idea="${richId}"]`).click();
    await page.locator('.lib.idea').getByRole('button', { name: 'Markdown', exact: true }).click();
    await exportDlg.waitFor();
    const pv = await exportPreview();
    for (const k of ['title: "창세기 22장 — 모리아 산 연구"', 'type: "아이디어 노트"', 'scripture:', 'tags:', '  - "모리아"', 'source: "합성 강의 노트"', 'author: "테스트 연구자"', 'date: 2026-03-14', `biblenote: "idea/${richId}"`, 'links:'])
      assert(pv.includes(k) || pv.includes(k.replace(/"/g, '')), `머리 정보에 ${k} 없음\n${pv.slice(0, 600)}`);
    const { name, buf } = await download();
    assert(name.endsWith('.md'), name);
    singleMd = buf.toString('utf8');
    assert(singleMd.startsWith('---\n') && singleMd.includes('\n# 창세기 22장 — 모리아 산 연구\n'), singleMd.slice(0, 200));
    assert(singleMd.includes('| 22:14 |') && singleMd.includes('```') && singleMd.includes('> 여호와 이레') && singleMd.includes('[모리아 자료](https://example.org/moriah)'), '본문 서식');
    assert(!singleMd.includes('blob:'), 'blob 주소');
    await closeExport();
    return `${name} · ${buf.length}B`;
  });

  await check('왕복 MD→Rich→MD: 제목 · 목록 · 표 칸 · 인용 · 코드 · 링크 · 강조 · 원어가 같은 뜻으로 남음', async () => {
    const a = mdFeatures(RICH_MD); const b = mdFeatures(singleMd);
    const same = (k) => JSON.stringify(a[k]) === JSON.stringify(b[k]);
    const diff = ['headings', 'items', 'cells', 'quotes', 'code', 'links'].filter((k) => !same(k)).map((k) => `${k}: ${JSON.stringify(a[k])} → ${JSON.stringify(b[k])}`);
    // 문서 제목(# …)은 머리 정보로도 나가므로 제목 목록은 원본과 같다
    assert(!diff.length, diff.join('\n'));
    assert(b.strong >= a.strong && b.em >= a.em && b.strike >= a.strike && b.hebrew && b.greek, JSON.stringify({ a: [a.strong, a.em, a.strike], b: [b.strong, b.em, b.strike] }));
    const fmA = /scripture:\n\s+- "?창 22:1-14/.test(singleMd);
    if (!fmA) losses.push('MD→Rich→MD: 성경 주소 표기가 앱 표기로 바뀜 (같은 본문)');
    return `제목 ${b.headings.length} · 항목 ${b.items.length} · 칸 ${b.cells.length} · 코드 ${b.code.length} · 링크 ${b.links.length}`;
  });

  await check('서식 손실 안내: 형광펜 · 글자색 · 밑줄 등은 내보내기 창에 따로 알림', async () => {
    await page.locator('.lib.idea').getByRole('button', { name: '가져오기', exact: true }).click();
    await importDlg.getByLabel('붙여넣을 Markdown').fill(STYLED_MD);
    await importDlg.getByRole('button', { name: '미리보기에 넣기' }).click();
    await saveImport(1);
    await closeImport();
    const r = await until(page, async () => (await ideasOf(page)).find((x) => x.title === '서식 손실 시험'), '저장');
    await page.locator(`[data-idea="${r.id}"]`).click();
    await page.locator('.lib.idea').getByRole('button', { name: 'Markdown', exact: true }).click();
    const pv = await exportPreview();
    const lost = await exportDlg.getByRole('note', { name: 'Markdown 으로 옮기지 못하는 서식' }).innerText();
    assert(/형광펜/.test(lost), lost);
    assert(pv.includes('<u>밑줄</u>') && pv.includes('<sub>2</sub>'), '밑줄 · 아래 첨자는 HTML 로 남김');
    assert(pv.includes('형광펜') && pv.includes('빨간 글자'), '글자는 남김');
    await page.screenshot({ path: path.join(OUT, 'pc-export-lost.png') });
    await closeExport();
    const items = lost.split('\n').slice(1).filter(Boolean);
    losses.push(`서식 손실 알림 (예): ${items.join(' / ')}`);
    return items.join(' · ');
  });

  await check('그림 3방식: 파일 안(data:) · 따로(ZIP images/) · 빼기 — 앱 내부 blob 주소는 내보내지 않음', async () => {
    await page.locator(`[data-idea="${vaultId}"]`).click();
    await page.locator('.lib.idea').getByRole('button', { name: 'Markdown', exact: true }).click();
    let pv = await exportPreview();
    assert((pv.match(/!\[[^\]]*\]\(data:image… 그림이 파일 안에 들어 있음\)/g) || []).length === 2, `inline ${pv.slice(0, 400)}`);
    const inline = (await download()).buf.toString();
    assert((inline.match(/\(data:image\/png;base64,[A-Za-z0-9+/=]{40,}/g) || []).length === 2, '파일 안 그림 2개');
    await exportDlg.getByLabel(/그림 파일 따로/).check();
    await until(page, async () => (await exportDlg.getByRole('button', { name: /^내려받기/ }).innerText()).includes('ZIP'), 'ZIP 로 바뀜');
    const z = readZip((await download()).buf);
    const imgs = [...z.keys()].filter((k) => k.startsWith('images/'));
    const md = [...z.entries()].find(([k]) => k.endsWith('.md'))[1].toString();
    assert(imgs.length === 2 && imgs.every((k) => md.includes(`](${k})`) || md.includes(`](${encodeURI(k)})`)), `${[...z.keys()]} \n${md}`);
    assert(z.get(imgs[0]).slice(0, 8).equals(PNG.slice(0, 8)), 'PNG 내용');
    await exportDlg.getByLabel(/그림 빼기/).check();
    await page.waitForTimeout(300);
    pv = await exportPreview();
    assert(!/!\[/.test(pv) && !/blob:/.test(pv + inline + md), '그림 빼기');
    await closeExport();
    return `data: 2 · images/ ${imgs.length} · 빼기 0`;
  });

  let selectedZip;
  await check('여러 개 골라 내보내기 → ZIP(파일마다 .md) · 한 파일로 합치기', async () => {
    await page.locator('.lib.idea').getByRole('button', { name: '여러 개 고르기' }).click();
    for (const t of ['창세기 22장 — 모리아 산 연구', 'Notion 묵상 (고친 제목)', '모리아 묵상']) await page.getByLabel(`${t} 고르기`).check();
    await page.locator('.md-pick-bar').getByText('3개 선택').waitFor();
    await page.locator('.md-pick-bar .md-pick-go').click();
    await exportDlg.waitFor();
    await exportPreview();
    const { name, buf } = await download();
    assert(name.endsWith('.zip'), name);
    selectedZip = buf;
    const z = readZip(buf);
    const mds = [...z.keys()].filter((k) => k.endsWith('.md'));
    assert(mds.length === 3, [...z.keys()].join(', '));
    for (const k of mds) assert(z.get(k).toString().startsWith('---\n'), `${k} 머리 정보`);
    await exportDlg.getByLabel(/한 파일로 합치기/).check();
    await until(page, async () => (await exportDlg.getByRole('button', { name: /^내려받기/ }).innerText()).includes('.md'), '.md 로 바뀜');
    const one = (await download()).buf.toString();
    assert((one.match(/^# /gm) || []).length === 1 && (one.match(/^## /gm) || []).length === 3 && one.includes('\n### 원어\n') && one.includes('[참고 글](https://example.org/moriah)') && one.includes('창세기 22장 — 모리아 산 연구') && one.includes('Notion 묵상 (고친 제목)'), one.slice(0, 500));
    await closeExport();
    await page.locator('.md-pick-bar').getByRole('button', { name: '취소' }).click();
    return `${name} (${mds.length}개) · 합친 파일 ${one.length}자`;
  });

  await check('내보낸 ZIP 다시 가져오기: 같은 자료는 경고 · 기본 해제, 고르면 새 자료로만 저장 (원본 그대로)', async () => {
    const before = await snapshot(page);
    const n0 = (await ideasOf(page)).length;
    await page.locator('.lib.idea').getByRole('button', { name: '가져오기', exact: true }).click();
    await importDlg.getByLabel('Markdown 파일').setInputFiles({ name: 'export.zip', mimeType: 'application/zip', buffer: selectedZip });
    await until(page, async () => (await importDlg.locator('.md-draft').count()) === 3, '초안 3개');
    await until(page, async () => (await importDlg.locator('.md-dup').count()) === 3, '중복 경고 3개');
    const checked = await importDlg.locator('.md-draft input[type=checkbox]:checked').count();
    assert(checked === 0, `기본 선택 ${checked}`);
    await importDlg.getByLabel('창세기 22장 — 모리아 산 연구 가져오기').check();
    await saveImport(1);
    await closeImport();
    const all = await until(page, async () => { const x = await ideasOf(page); return x.length === n0 + 1 ? x : null; }, '한 개만 추가');
    const copy = all.find((x) => x.title === '창세기 22장 — 모리아 산 연구' && x.id !== richId);
    assert(copy, '사본');
    const after = await snapshot(page);
    const keep = (s) => JSON.stringify(s.meta.filter((r) => !r.key.endsWith(copy.id)).sort((a, b) => a.key.localeCompare(b.key)));
    assert(keep(after) === keep({ meta: before.meta }), '원본 바뀜');
    // 왕복 Rich→MD→Rich
    const orig = (await ideasOf(page)).find((x) => x.id === richId);
    const a = await richFeatures(page, orig.rich); const b = await richFeatures(page, copy.rich);
    const keys = ['headings', 'cells', 'code', 'links', 'quotes', 'nested', 'strong', 'em', 'strike'];
    const diff = keys.filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k}: ${JSON.stringify(a[k])} → ${JSON.stringify(b[k])}`);
    assert(!diff.length, diff.join('\n'));
    assert(a.text === b.text, `글자 다름\n${a.text}\n${b.text}`);
    assert(JSON.stringify(orig.tags) === JSON.stringify(copy.tags) && orig.refs.length === copy.refs.length && orig.source === copy.source && orig.studiedAt === copy.studiedAt, '머리 정보 왕복');
    return `새 자료 1 · 원본 변경 0 · Rich→MD→Rich 구조 · 글자 같음`;
  });

  await check('같은 제목 두 개를 ZIP 으로 내보내면 파일 이름이 겹치지 않음 (… (2).md)', async () => {
    await page.locator('.lib.idea').getByRole('button', { name: '여러 개 고르기' }).click();
    const boxes = page.getByLabel('창세기 22장 — 모리아 산 연구 고르기');
    assert((await boxes.count()) === 2, `같은 제목 ${await boxes.count()}`);
    await boxes.nth(0).check(); await boxes.nth(1).check();
    await page.locator('.md-pick-bar .md-pick-go').click();
    await exportPreview();
    const z = readZip((await download()).buf);
    const names = [...z.keys()].filter((k) => k.endsWith('.md'));
    assert(names.length === 2 && new Set(names).size === 2 && names.some((n) => / \(2\)\.md$/.test(n)), names.join(', '));
    await closeExport();
    await page.locator('.md-pick-bar').getByRole('button', { name: '취소' }).click();
    return names.join(' · ');
  });

  await check('JSON 백업 호환: 가져온 자료가 백업에 들어가고 새 프로필에서 그대로 복원', async () => {
    await page.keyboard.press('Escape');
    await page.locator('.lib.idea').waitFor({ state: 'detached' }).catch(() => {});
    if (await page.locator('.lib.idea').count()) await page.locator('.lib.idea .lib-head button[aria-label*="닫기"]').first().click().catch(() => {});
    await page.getByRole('button', { name: '설정', exact: true }).click();
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON 백업 내려받기' }).click()]);
    const backup = fs.readFileSync(await d.path());
    const j = JSON.parse(backup);
    const ideas = j.data.ideas;
    assert(ideas.some((x) => x.id === richId && x.rich.includes('<table')), '백업에 아이디어');
    const img = (j.data.images || []).length;
    await page.keyboard.press('Escape');
    const ctx = await browser.newContext();
    await isolate(ctx);
    try {
      const p2 = await ctx.newPage();
      track(p2, 'restore');
      await p2.goto(URL);
      await p2.getByRole('button', { name: '설정', exact: true }).click();
      await p2.getByTestId('restore-input').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: backup });
      await p2.locator('.toast').filter({ hasText: '복원했습니다' }).waitFor();
      const got = await ideasOf(p2);
      assert(got.length === ideas.length, `${got.length} / ${ideas.length}`);
      const r = got.find((x) => x.id === richId);
      assert(r && r.rich === ideas.find((x) => x.id === richId).rich, '복원 내용');
    } finally { await ctx.close(); }
    return `아이디어 ${ideas.length} · 그림 ${img} · 새 프로필 복원 같음`;
  });

  // ── 연구 노트 ──
  await check('연구 노트: 목록 ⋮ → Markdown 내보내기 (본문 · 성경 · 태그 · 원어)', async () => {
    await page.locator('.mode-btn[data-mode="study"]').click();
    await page.locator('.rx-item').filter({ hasText: '모리아 산의 시험' }).waitFor();
    await page.locator('.rx-item').filter({ hasText: '모리아 산의 시험' }).locator('.rx-item-menu').click();
    await page.locator('.rx-menu').getByRole('button', { name: 'Markdown 내보내기' }).click();
    const pv = await exportPreview();
    assert(pv.includes('type: "연구 노트"') || pv.includes('type: 연구 노트'), pv.slice(0, 300));
    assert(pv.includes('창') && pv.includes('22:14') && pv.includes('원어 연구') && pv.includes('יְהוָה') && pv.includes('**여호와 이레**'), pv.slice(0, 600));
    assert(pv.includes('biblenote: "study/mdstudy1"') || pv.includes('biblenote: study/mdstudy1'), 'biblenote');
    await page.screenshot({ path: path.join(OUT, 'pc-export-study.png') });
    await closeExport();
  });

  await check('연구 노트: 여러 개 고르기 → ZIP 2개 · Markdown 가져오기 → 이 장 연구 노트로 저장', async () => {
    await page.locator('.rx-list').getByRole('button', { name: '여러 개 고르기' }).click();
    await page.getByLabel('[합성] 모리아 산의 시험 고르기').check();
    await page.getByLabel('[합성] 이삭의 질문 고르기').check();
    await page.locator('.rx-list .md-pick-go').click();
    await exportPreview();
    const z = readZip((await download()).buf);
    assert([...z.keys()].filter((k) => k.endsWith('.md')).length === 2, [...z.keys()].join());
    await closeExport();
    await page.locator('.md-pick-bar').getByRole('button', { name: '취소' }).click();
    const n0 = await idb(page, (db) => new Promise((r) => { const q = db.transaction('studyNotes').objectStore('studyNotes').count(); q.onsuccess = () => r(q.result); }));
    await page.locator('.rx-list').getByRole('button', { name: 'Markdown 가져오기' }).click();
    await importDlg.getByLabel('붙여넣을 Markdown').fill('---\nscripture: ["창 22:8"]\ntags: [가져온 연구]\n---\n# 하나님이 준비하시리라\n\n**8절** 의 대답.\n');
    await importDlg.getByRole('button', { name: '미리보기에 넣기' }).click();
    assert((await importDlg.getByLabel('저장할 곳').inputValue()) === 'study', '연구 노트 기본');
    await saveImport(1);
    await closeImport();
    const n = await until(page, async () => { const all = await idb(page, (db) => new Promise((r) => { const q = db.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => r(q.result); })); return all.length === n0 + 1 ? all.find((x) => x.title === '하나님이 준비하시리라') : null; }, '연구 노트 저장');
    assert(n.refs?.[0]?.verse === 8 && n.tags.includes('가져온 연구') && n.rich.includes('<strong>8절</strong>'), JSON.stringify({ r: n.refs, t: n.tags }));
    return '2개 ZIP · 새 연구 노트 창 22:8';
  });

  // ── 장 개요 · 관련 본문 연결 ──
  await check('장 개요 만들기 → Markdown (문학 단위 · 핵심 구절) · 관련 본문 연결 Markdown', async () => {
    await page.getByRole('button', { name: '연구 기록', exact: true }).click();
    const panel = page.locator('#research-history-content');
    await panel.getByText('장 개요 및 문학 단위', { exact: true }).click();
    await panel.getByRole('button', { name: 'AI 연구 결과 가져오기' }).click();
    await panel.getByRole('textbox', { name: 'AI 연구 결과' }).fill('개요: 아브라함의 시험과 하나님의 준비\n중심 메시지: 여호와 이레\n1-8절: 시험과 순종 — 명령과 길\n9-14절: 준비하시는 하나님 — 숫양\n핵심 구절: 14\n주제: 믿음, 예비하심');
    await panel.getByRole('button', { name: '양식으로 불러오기' }).click();
    await panel.getByRole('button', { name: '개요 만들기' }).click();
    await panel.locator('.rh-outline[data-origin="ai"] summary').click();
    await panel.getByRole('button', { name: 'Markdown', exact: true }).first().click();
    const pv = await exportPreview();
    assert(pv.includes('장 개요') && pv.includes('시험과 순종') && pv.includes('9') && pv.includes('핵심 구절') && pv.includes('여호와 이레'), pv.slice(0, 900));
    await closeExport();
    await panel.getByText(/정경 연결/).first().click();
    await panel.getByRole('button', { name: 'Markdown 내보내기' }).click();
    const lk = await exportPreview();
    assert(lk.includes('히') && lk.includes('11:17') && lk.includes('모형과 성취') && lk.includes('아브라함의 믿음과 부활 신앙') && lk.includes('모리아 산의 시험'), lk.slice(0, 700));
    await closeExport();
    return '개요 · 연결 1건';
  });

  // ── 연구 서재 ──
  await check('서재: Markdown 가져오기 → 개인 자료 · 권위/승인 정보 없음 · 개인용 Markdown 내보내기', async () => {
    await page.getByRole('button', { name: '연구 서재', exact: true }).first().click();
    await page.locator('.lib-head').getByRole('button', { name: 'Markdown 가져오기' }).click();
    await importDlg.getByLabel('붙여넣을 Markdown').fill('---\ntitle: 합성 강해 메모\nprofessionalStatus: APPROVED_ACTIVE\noriginal_type: worbs\n---\n## 1절\n\n하나님이 아브라함을 **시험**하시려고.\n\n## 14절\n\nיְהוָה יִרְאֶה\n');
    await importDlg.getByRole('button', { name: '미리보기에 넣기' }).click();
    assert((await importDlg.getByLabel('저장할 곳').inputValue()) === 'library', '서재 기본');
    await saveImport(1);
    await closeImport();
    const r = await until(page, async () => idb(page, (db) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('lib:', 'lib:￿')); q.onsuccess = () => res(q.result.map((x) => x.value).find((v) => v.title === '합성 강해 메모')); })), '서재 저장');
    assert(!r.authority && r.rights === 'private' && r.type !== 'worbs', JSON.stringify({ a: r.authority, rights: r.rights, type: r.type }));
    await page.locator('.lib-row').filter({ hasText: '합성 강해 메모' }).locator('button').first().click();
    await page.getByRole('button', { name: 'Markdown (개인용)' }).click();
    const pv = await exportPreview();
    assert(pv.includes('합성 강해 메모') && pv.includes('יְהוָה יִרְאֶה') && pv.includes('rights'), pv.slice(0, 600));
    await closeExport();
    await page.keyboard.press('Escape');
    return `type ${r.type} · rights ${r.rights}`;
  });

  // ── 설교 ──
  await check('설교: 목록 ⋮ · 작업실 메뉴 · 출력 창에서 Markdown (원고 · 개요 · 설교 자료 · 출처)', async () => {
    await page.locator('.mode-btn[data-mode="sermon"]').click();
    await page.locator('.sm-item').filter({ hasText: '여호와 이레' }).waitFor();
    await page.locator('.sm-item').filter({ hasText: '여호와 이레' }).locator('.rx-item-menu').click();
    await page.locator('.rx-menu').getByRole('button', { name: 'Markdown 내보내기' }).click();
    const pv = await exportPreview();
    for (const k of ['type: "설교"', '하나님은 산에서 준비하신다', '시험하시는 하나님', '들어가며', '| 2 | 명령 |', 'πίστις', '이르에의 뜻', 'רָאָה', '합성 예화', '모리아 산의 시험'])
      assert(pv.includes(k) || pv.includes(k.replace(/"/g, '')), `${k} 없음\n${pv.slice(0, 1200)}`);
    await page.screenshot({ path: path.join(OUT, 'pc-export-sermon.png') });
    await closeExport();
    const before = await snapshot(page);
    const s = before.meta.find((r) => r.key === 'sermon:mdsermon1').value;
    assert(JSON.stringify(s) === JSON.stringify(seeded.meta.find((r) => r.key === 'sermon:mdsermon1').value), '설교 원본 바뀜');
    return '목록 메뉴';
  });

  await check('내보내기 뒤에도 원본(연구 노트 · 설교 · 연결) 그대로', async () => {
    const now = await snapshot(page);
    for (const id of ['mdstudy1', 'mdstudy2']) assert(JSON.stringify(now.studyNotes.find((n) => n.id === id)) === JSON.stringify(seeded.studyNotes.find((n) => n.id === id)), id);
    for (const k of ['xref:mdlink1', 'sermon:mdsermon1']) assert(JSON.stringify(now.meta.find((r) => r.key === k)) === JSON.stringify(seeded.meta.find((r) => r.key === k)), k);
  });

  await check('오프라인: 가져오기 · 내보내기 모두 이 기기에서', async () => {
    await page.locator('.mode-btn[data-mode="read"]').click().catch(() => {});
    await pc.setOffline(true);
    try {
      await openIdeas();
      await page.locator('.lib.idea').getByRole('button', { name: '가져오기', exact: true }).click();
      await importDlg.getByLabel('붙여넣을 Markdown').fill('# 오프라인 메모\n\n비행기 안에서.');
      await importDlg.getByRole('button', { name: '미리보기에 넣기' }).click();
      await saveImport(1);
      await closeImport();
      const r = await until(page, async () => (await ideasOf(page)).find((x) => x.title === '오프라인 메모'), '저장');
      await page.locator(`[data-idea="${r.id}"]`).click();
      await page.locator('.lib.idea').getByRole('button', { name: 'Markdown', exact: true }).click();
      await exportPreview();
      const { buf } = await download();
      assert(buf.toString().includes('비행기 안에서'), '오프라인 내보내기');
      await closeExport();
    } finally { await pc.setOffline(false); }
  });

  await check('대량: 300개 .md ZIP 가져오기 · 300개 골라 ZIP 내보내기 응답성 · 메모리', async () => {
    const files = Array.from({ length: 300 }, (_, i) => ({ name: `대량/노트 ${String(i + 1).padStart(3, '0')}.md`, data: `---\ntags: [대량]\n---\n# 대량 노트 ${i + 1}\n\n${'창세기 22장 본문 연구 문단. '.repeat(40)}\n\n| a | b |\n| - | - |\n| ${i} | ב |\n` }));
    const zip = makeZip(files, true);
    await page.locator('.lib.idea').getByRole('button', { name: '가져오기', exact: true }).click();
    const t0 = Date.now();
    await importDlg.getByLabel('Markdown 파일').setInputFiles({ name: 'bulk.zip', mimeType: 'application/zip', buffer: zip });
    await until(page, async () => (await importDlg.locator('.md-draft').count()) === 300, '초안 300', 30000);
    const tRead = Date.now() - t0;
    const t1 = Date.now();
    await importDlg.getByRole('button', { name: '300개 가져오기' }).click();
    await importDlg.locator('.md-result').waitFor({ timeout: 120000 });
    const tSave = Date.now() - t1;
    await closeImport();
    await page.locator('.lib.idea .lib-search, .lib.idea input[type=search]').first().fill('대량 노트');
    await page.waitForTimeout(600);
    await page.locator('.lib.idea').getByRole('button', { name: '여러 개 고르기' }).click();
    await page.locator('.md-pick-bar').getByRole('button', { name: /보이는 \d+개 모두/ }).click();
    const picked = Number((await page.locator('.md-pick-bar b').innerText()).replace(/\D/g, ''));
    const t2 = Date.now();
    await page.locator('.md-pick-bar .md-pick-go').click();
    await exportPreview();
    const tExp = Date.now() - t2;
    // 내보내기 중 화면이 멈추지 않는지 — 고르기 막대 응답 시간
    const lag = await page.evaluate(() => new Promise((r) => { const s = performance.now(); requestAnimationFrame(() => r(performance.now() - s)); }));
    const { buf } = await download();
    const n = [...readZip(buf).keys()].length;
    const mem = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
    await closeExport();
    await page.locator('.md-pick-bar').getByRole('button', { name: '취소' }).click();
    assert(n === picked && picked >= 100, `${n}/${picked}`);
    assert(tExp < 20000 && lag < 500, `내보내기 ${tExp}ms · 프레임 ${lag}ms`);
    if (mem) assert(mem < 400, `메모리 ${mem}MB`);
    return `읽기 ${tRead}ms · 저장 ${tSave}ms · ${picked}개 내보내기 ${tExp}ms · ZIP ${Math.round(buf.length / 1024)}KB · 프레임 ${Math.round(lag)}ms · 힙 ${mem ?? '?'}MB`;
  });
  await page.keyboard.press('Escape');

  // ── 테마 × 폭 ──
  console.log('\n[다섯 테마 × 1440 · 820 · 390 · 320]');
  for (const [w, h] of [[1440, 900], [820, 1180], [390, 844], [320, 640]]) {
    for (const theme of THEMES) {
      if (w !== 1440 && w !== 390 && theme !== 'paper' && theme !== 'dark') continue; // 820 · 320 은 대표 테마 두 개
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 800, isMobile: w < 800 });
      await isolate(ctx);
      await ctx.addInitScript((t) => { try { localStorage.setItem('biblenote:theme', t); } catch {} }, theme);
      const tp = await ctx.newPage();
      cur = tp;
      track(tp, `${w}/${theme}`);
      await check(`${w}px · ${theme}: 가져오기 · 내보내기 창 — 넘침 · 겹침 없음`, async () => {
        await tp.goto(URL);
        await tp.waitForSelector('.verse');
        if (await tp.locator('[data-ideas-btn]').isVisible()) await tp.click('[data-ideas-btn]');
        else { await tp.locator('[aria-label="메뉴"], .more-btn').first().click(); await tp.locator('[data-ideas-btn]').click(); }
        await tp.waitForSelector('.lib.idea');
        await tp.locator('.lib.idea button:visible').filter({ hasText: /^가져오기$/ }).first().click();
        const dlg = tp.getByRole('dialog', { name: 'Markdown 가져오기' });
        await dlg.getByLabel('붙여넣을 Markdown').fill(RICH_MD);
        await dlg.getByRole('button', { name: '미리보기에 넣기' }).click();
        await dlg.getByLabel('가져올 내용 미리보기').locator('table').waitFor();
        const geo = async (sel) => tp.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, sw: document.documentElement.scrollWidth, iw: innerWidth }; }, sel);
        let g = await geo('.md-dialog');
        assert(g.l >= -1 && g.r <= g.iw + 1 && g.sw <= g.iw, `가져오기 창 ${JSON.stringify(g)}`);
        // 고른 자료 목록과 미리보기가 서로 겹치지 않음 (휴대폰에서는 위아래로 쌓임)
        const inn = await geo('.md-in'); const pvb = await geo('.md-pv');
        assert(inn.r <= pvb.l + 1 || inn.b <= pvb.t + 1, `목록 · 미리보기 겹침 ${JSON.stringify({ inn, pvb })}`);
        const lastDraft = await geo('.md-draft:last-child'); const title = await geo('.md-pv input[aria-label="가져올 제목"]');
        assert(lastDraft.r <= title.l + 1 || lastDraft.b <= title.t + 1, '초안 · 제목 칸 겹침');
        const foot = await geo('.md-foot');
        assert(foot.r <= g.r + 1, '아래 단추 잘림');
        const btns = await tp.locator('.md-dialog button:visible').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, e.scrollWidth > e.clientWidth + 2]; }));
        for (let i = 0; i < btns.length; i++) {
          assert(!btns[i][4], `단추 글자 넘침 #${i}`);
          for (let j = i + 1; j < btns.length; j++) { const [a, b] = [btns[i], btns[j]]; const ov = Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 2 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 2; assert(!ov, `단추 겹침 ${i}/${j}`); }
        }
        if (theme === 'paper' || theme === 'dark') await tp.screenshot({ path: path.join(OUT, `${w}-${theme}-import.png`) });
        await dlg.getByRole('button', { name: '1개 가져오기' }).click();
        await dlg.locator('.md-result').waitFor();
        await dlg.getByRole('button', { name: '가져오기 닫기' }).click();
        await tp.locator('[data-idea]').first().click();
        await tp.locator('.lib.idea').getByRole('button', { name: 'Markdown', exact: true }).click();
        const ed = tp.getByRole('dialog', { name: 'Markdown 내보내기' });
        await until(tp, async () => (await ed.getByLabel('내보낼 Markdown 미리보기').inputValue()).includes('---'), '미리보기');
        g = await geo('.md-dialog');
        assert(g.l >= -1 && g.r <= g.iw + 1 && g.sw <= g.iw, `내보내기 창 ${JSON.stringify(g)}`);
        const act = await geo('.md-actions');
        assert(act.r <= g.r + 1 && act.l >= g.l - 1, '내보내기 단추 잘림');
        if (theme === 'paper' || theme === 'dark') await tp.screenshot({ path: path.join(OUT, `${w}-${theme}-export.png`) });
        await tp.keyboard.press('Escape');
        await ed.waitFor({ state: 'detached' });
        assert((await overflow(tp)) <= 0, '가로 넘침');
      });
      await ctx.close();
    }
  }

  await check('콘솔 오류 · 외부 요청 없음 (로컬 변환만)', async () => {
    assert(!errors.length, errors.slice(0, 5).join('\n'));
    const ext = external.filter((u) => !u.includes('evil.example'));
    assert(!ext.length, ext.slice(0, 5).join('\n'));
  });

  await browser.close();
  console.log('\n[변환 손실 기록 — 실패가 아니라 기록]');
  for (const l of losses) console.log(`  · ${l}`);
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fail}/${results.length} 통과`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
