/* BibleNote Library — 통합 연구 서재 실제 브라우저 E2E 검증 + 스크린샷
 * 사용: npm run build && npm run preview (다른 창) → npm run test:library
 * 모든 시험 자료는 이 파일이 만드는 ‘합성’ 자료다 — 저작권 자료·실제 WORBS 원문·사용자 자료를 쓰지 않는다.
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const { openCtx } = require('./_ctx.cjs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const JSZip = require('jszip');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = path.join(__dirname, '../docs/screenshots');
const TMP = path.join(__dirname, '../.test-output');
const FX = path.join(TMP, 'libfx');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(FX, { recursive: true });

const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail ?? '' });
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('library.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false, detail: e.message.split('\n')[0] });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (library.cjs:${at})` : ''}`);
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `libfail-${results.length}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, name), style: '.toast { visibility: hidden !important; }', ...opts });
const settle = (page, ms = 500) => page.waitForTimeout(ms);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const fx = (name, data) => (fs.writeFileSync(path.join(FX, name), data), path.join(FX, name));

async function ready(page) {
  await page.waitForSelector('.verse');
  await page.evaluate(() => document.fonts.ready);
}
async function goChapter(page, bookName, ch) {
  await page.click('.tb-title');
  if (await page.locator('.picker-back').count()) await page.click('.picker-back');
  await page.locator('.picker-book', { hasText: new RegExp(`^${bookName}$`) }).click();
  await page.locator('.picker-ch', { hasText: new RegExp(`^${ch}$`) }).click();
  await page.waitForFunction(([b, c]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(c), [bookName, ch]);
  await ready(page);
}
const mode = (page, m) => page.click(`.mode-btn[data-mode="${m}"]`);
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
const metaRows = (page, prefix) => idb(page, (db, p) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound(p, p + '￿')); q.onsuccess = () => res(q.result); }), prefix);
const resources = async (page) => (await metaRows(page, 'lib:')).map((r) => r.value);
const byTitle = async (page, t) => (await resources(page)).find((r) => r.title === t);
const storeAll = (page, store) => idb(page, (db, s) => new Promise((res) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); }), store);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const openLib = async (page) => {
  if (!(await page.locator('.lib').count())) await page.click('button[aria-label="연구 서재"]');
  await page.waitForSelector('.lib-head');
};
const closeLib = async (page) => {
  if (await page.locator('.lib').count()) await page.click('button[aria-label="연구 서재 닫기"]');
  await page.waitForSelector('.lib', { state: 'detached' });
};
/** 자료 등록 대화상자로 파일을 읽어 미리보기까지 */
async function preview(page, files, opts = {}) {
  await openLib(page);
  await page.click('.lib-head button:has-text("+ 자료 등록")');
  await page.waitForSelector('.lib-import');
  if (opts.mode) await page.click(`.lib-import .sm-tab[data-mode="${opts.mode}"]`);
  if (opts.type) await page.selectOption('select[aria-label="가져올 자료 유형"]', opts.type);
  await page.setInputFiles('[data-testid="import-input"]', files);
  await page.waitForFunction((n) => document.querySelectorAll('.lib-preview tbody tr').length + document.querySelectorAll('.lib-ocr').length + document.querySelectorAll('.lib-import .sm-source.broken').length >= n, opts.expect ?? files.length, { timeout: 60000 });
}
async function commit(page, opts = {}) {
  if (opts.store) await page.check('.lib-import-foot .check:has-text("사본") input');
  await page.check('[data-testid="rights-ok"]');
  await page.click('.lib-import-foot .btn.primary');
  await page.waitForSelector('.lib-import', { state: 'detached' });
  await settle(page, 400);
}
const rowsText = (page) => page.locator('.lib-preview tbody tr').evaluateAll((rs) => rs.map((r) => ({ title: r.querySelector('input').value, judge: r.querySelector('.lib-judge').textContent, action: r.querySelector('select[aria-label="처리"]').value, refs: r.querySelector('input[aria-label="연결 성구"]').value, type: r.querySelector('select[aria-label="유형"]').value, warn: r.querySelector('.lib-warn')?.textContent ?? '' })));

// ── 합성 시험 자료 ─────────────────────────────────────────────
const MD = fx('synth-moriah.md', `---
title: "[합성] 모리아 산 단락 연구"
author: 시험 저자
type: commentary
refs: 창 22:1-19
tags: [믿음, 순종]
topics: [시험, 아케다]
---
# [합성] 모리아 산 단락 연구

## 1–2절 시험의 시작
합성 시험 문단. 하나님이 아브라함을 시험하신다(창 22:1). 히브리어 נִסָּה 는 '시험하다'.

## 9–14절 여호와 이레
합성 문단. 히 11:17–19 와 롬 4:17 을 함께 읽는다. 순종과 희생의 주제.
`);
const TXT = fx('synth-note.txt', '[합성] 개인 독서 노트\n\n언약과 약속에 대한 짧은 합성 메모입니다.\n\n둘째 문단: 시험 속의 신뢰.');
const HTML = fx('synth-xss.html', `<!doctype html><html><head><title>[합성] 악성 HTML 문서</title><meta name="author" content="시험 저자 H"><script>window.__pwned='script'</script><style>body{color:red}</style></head>
<body onload="window.__pwned='onload'"><h1>[합성] 악성 HTML 문서</h1><h2>안전한 절</h2><p>정상 문단 <img src=x onerror="window.__pwned='img'"> 계속.</p><p><a href="javascript:window.__pwned='js'">링크</a></p><iframe src="https://example.invalid/x"></iframe><svg onload="window.__pwned='svg'"></svg></body></html>`);
const JSONG = fx('synth-resource.json', JSON.stringify({ title: '[합성] 성경 지리 메모', author: '시험 저자 J', type: 'geography', refs: '창 22:2; 대하 3:1', tags: ['모리아'], content: '[합성] 모리아 땅에 대한 지리 메모. 대하 3:1 과 함께 언급된다.' }));
const worbs = (version, extra = '') => ({
  schema: 'JBC_PASSAGE_READER_COMMENTARY_v1',
  researchId: 'TEST_SYNTH_WORBS_GEN22_01',
  version,
  sourceSha256: sha('synthetic-worbs-' + version + extra),
  passage: { book: 'gen', chapter: 22, v1: 1, v2: 19, ref: '창세기 22:1–19' },
  projectionStatus: 'TEST_SYNTHETIC',
  professionalStatus: 'CANDIDATE_REVIEW_ONLY',
  qualityStatus: 'REVIEW_ONLY',
  externalRelease: 'NOT_AUTHORIZED',
  title: '[합성] WORBS 형식 시험 연구',
  overview: [`[합성 ${version}] 이 문서는 형식 시험용 합성 자료이며 실제 WORBS 연구가 아니다.${extra}`],
  centralMessage: '[합성] 중심 메시지 시험 문장.',
  sections: [
    { id: 's1', v1: 1, v2: 2, title: '[합성] 시험의 시작', paragraphs: ['[합성] 1–2절 문단.'] },
    { id: 's2', v1: 9, v2: 14, title: '[합성] 여호와 이레', paragraphs: ['[합성] 9–14절 문단 — 아케다 전승.'] },
  ],
  lexicalCards: [{ lemma: 'נסה', form: 'נִסָּה', transliteration: 'nissāh', gloss: '시험하다', morphology: 'Piel', verse: 1, note: '[합성] 카드' }],
  cautions: ['[합성] 해석상 주의 시험'],
  canonicalLinks: [{ ref: '히브리서 11:17–19', note: '[합성]' }],
});
const WJSON = fx('synth-worbs-v1.json', JSON.stringify(worbs('v1.0')));
const WJS2 = fx('synth-worbs-v2.reader.js', `// 합성 시험용 Reader 투영\nwindow.BVC_VERSE_RESEARCH_CONTENT = ${JSON.stringify(worbs('v2.0'), null, 1).replace(/"(\w+)":/g, '$1:')};\n`);
const WCONF = fx('synth-worbs-v1-conflict.json', JSON.stringify(worbs('v1.0', ' (내용만 바뀐 같은 버전)')));
const WFUNC = fx('synth-worbs-func.reader.js', `(function(root){ var meta = { schema: "JBC_PASSAGE_READER_COMMENTARY_v1" }; function rec(a){ return Object.assign({}, meta, a); } var records=[rec({title:"x"})]; root.BVC_PASSAGE_RESEARCH_CONTENT=(root.BVC_PASSAGE_RESEARCH_CONTENT||[]).concat(records); })(window);`);
const CAFE = fx('library.json', JSON.stringify({ libraryName: '[합성] 북카페 형식 시험', items: [
  { id: 'ATLAS-T01', filename: 'ATLAS_T01_합성_모리아.md', category: 'bible', categoryLabel: '성경 아틀라스', title: '[합성] 모리아 지형 메모', date: '2026-01-01', content: '# [합성] 모리아 지형 메모\n\n합성 지형 메모. 창 22:2 를 언급한다.' },
  { id: 'CHRONOLOGY-T02', filename: 'CHRONOLOGY_T02_합성.md', category: 'bible', categoryLabel: '성경 · 연대기', title: '[합성] 족장 연대 메모', date: '2026-01-02', content: '# [합성] 족장 연대 메모\n\n합성 연대 메모.' },
] }));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const dialogs = [];
  const track = (page) => {
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/Warning: TT|pdf\.js|Indexing all PDF/.test(m.text()) && errors.push(m.text()));
    page.on('request', (r) => !r.url().startsWith(URL.replace(/\/$/, '')) && !/^(data|blob):/.test(r.url()) && external.push(r.url()));
    page.on('dialog', (d) => (dialogs.push(d.message()), void d.accept()));
  };

  // PDF·이미지·DOCX 시험 파일 만들기 (Chromium 의 PDF 출력 · 캔버스 · JSZip)
  {
    const gen = await browser.newPage();
    await gen.setContent(`<html><body style="font:16px serif">
      <h1>[합성] 텍스트 PDF 서적</h1><p>제1장 합성 본문. 아브라함과 이삭의 이야기를 다루는 합성 시험 문장입니다.</p>
      <div style="page-break-before:always"><h2>제2장 아케다</h2><p>합성 둘째 쪽. 모리아 산과 여호와 이레(창 22:14).</p></div>
      <div style="page-break-before:always"><h2>제3장 맺음</h2><p>합성 셋째 쪽. 순종과 믿음의 결론. Abraham Isaac Moriah.</p></div></body></html>`);
    // 새 Chromium 은 제목 없는 쪽의 PDF 제목을 about:blank 로 적는다
    await gen.evaluate(() => { document.title = 'synth-book'; });
    fx('synth-book.pdf', await gen.pdf({ format: 'A5', outline: true, tagged: true }));
    await gen.setContent(`<html><body style="margin:0"><canvas id="c" width="600" height="800"></canvas><script>const x=document.getElementById('c').getContext('2d');x.fillStyle='#fdf8ef';x.fillRect(0,0,600,800);for(let i=0;i<40;i++){x.fillStyle='#333';x.fillRect(40,40+i*18,480-((i*37)%200),8);}</script></body></html>`);
    const img = await gen.locator('#c').screenshot();
    await gen.setContent(`<html><body style="margin:0"><img src="data:image/png;base64,${img.toString('base64')}" style="width:100%"></body></html>`);
    await gen.evaluate(() => { document.title = 'synth-scan'; });
    fx('synth-scan.pdf', await gen.pdf({ format: 'A5' }));
    fx('synth-map.png', img);
    await gen.close();
    const docx = async (paras) => {
      const z = new JSZip();
      z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
      z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
      const body = paras.map(([style, t]) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`).join('');
      z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`);
      return z.generateAsync({ type: 'nodebuffer' });
    };
    fx('synth-sermon-2025.docx', await docx([['Heading1', '[합성] 준비하시는 하나님'], ['', '2025.10.12 주일예배'], ['', '본문: 창 22:1-14'], ['', '[합성] 설교 원고 첫 문단입니다.'], ['', '[합성] 둘째 문단 — 여호와 이레.']]));
    fx('synth-sermon-noref.docx', await docx([['Heading1', '[합성] 본문 없는 설교'], ['', '[합성] 본문 범위가 적히지 않은 원고.']]));
  }
  const PDF = path.join(FX, 'synth-book.pdf');
  const SCAN = path.join(FX, 'synth-scan.pdf');
  const OCR = fx('synth-scan.ocr.json', JSON.stringify({ schema: 'biblenote-ocr-index-v1', engine: '합성 OCR (시험용)', file: { name: 'synth-scan.pdf', sha256: sha(fs.readFileSync(SCAN)) }, pages: [{ page: 1, printed: '12', text: '[합성 OCR] 스캔 쪽 글자 — 아케다 전승 시험.' }] }));

  console.log('\n[PC 1440×900 — 연구 서재]');
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  let page = await pc.newPage();
  track(page);
  global.cur = page;
  await page.goto(URL);
  await ready(page);
  await goChapter(page, '창세기', 22);

  await check('헤더 연구 서재 단추 — 네 보기 모드 모두에서 · 지연 로딩', async () => {
    const before = await page.evaluate(() => performance.getEntriesByType('resource').some((r) => /LibraryPanel|PdfViewer|pdf-|pdf\.worker|mammoth/.test(r.name)));
    assert(!before, '연구 서재 코드가 미리 로드됨');
    for (const m of ['read', 'study', 'annotate', 'sermon']) {
      await mode(page, m);
      assert(await page.locator('button[aria-label="연구 서재"]').isVisible(), `${m} 모드에 없음`);
    }
    await mode(page, 'read');
    await openLib(page);
    const loaded = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name.split('/').pop()).filter((n) => /Library|pdf/.test(n)));
    assert(loaded.some((n) => n.startsWith('LibraryPanel')) && !loaded.some((n) => /pdf\.worker|^pdf-/.test(n)), JSON.stringify(loaded));
    assert((await page.locator('.mode-btn').count()) === 4, '보기 모드 수');
    return `열 때 로드: ${loaded.join(', ')} (PDF 엔진은 PDF 를 열 때)`;
  });
  await shot(page, 'library-01-empty.png');

  await check('Markdown 가져오기 미리보기 — 제목·저자·유형·연결 성구·출처·판정·크기·권리 · 권리 확인 없이는 등록 불가', async () => {
    await preview(page, [MD]);
    const r = (await rowsText(page))[0];
    assert(r.title === '[합성] 모리아 산 단락 연구' && r.type === 'commentary' && r.refs === '창 22:1–19' && r.judge === '신규', JSON.stringify(r));
    const cells = await page.locator('.lib-preview tbody tr td').allInnerTexts();
    assert(cells.some((c) => c.includes('synth-moriah.md')) && cells.some((c) => /KB/.test(c)) && cells.some((c) => c.includes('본문 언급')), JSON.stringify(cells));
    assert(await page.locator('.lib-import-foot .btn.primary').isDisabled(), '권리 확인 전 등록 가능');
    await shot(page, 'library-02-import-preview.png');
    await commit(page);
    const x = await byTitle(page, '[합성] 모리아 산 단락 연구');
    assert(x && x.author === '시험 저자' && x.refs.length === 1 && x.refs[0].c1 === 22 && x.refs[0].v2 === 19 && x.tags.includes('믿음') && x.topics.includes('아케다') && x.langs.includes('he') && x.lemmas.includes('נִסָּה'), JSON.stringify(x).slice(0, 300));
    assert(x.mentions.some((m) => m.book === 'HEB') && x.mentions.some((m) => m.book === 'ROM'), '본문 언급 분리');
    const secs = await metaRows(page, `libc:${x.id}:`);
    assert(secs.length === 2 && secs[0].value.title.includes('시험의 시작'), JSON.stringify(secs.map((s) => s.value.title)));
    return `${x.id.slice(0, 8)} · 단락 ${secs.length} · 명시 연결 1 · 언급 ${x.mentions.length}`;
  });

  await check('동일 자료 다시 가져오기 → ‘동일 자료’ 판정 · 중복 생성 없음', async () => {
    await preview(page, [MD]);
    const r = (await rowsText(page))[0];
    assert(r.judge.startsWith('동일') && r.action === 'skip', JSON.stringify(r));
    await page.click('.lib-import button[aria-label="닫기"]');
    assert((await resources(page)).length === 1, '중복 생성');
    return r.judge;
  });

  await check('TXT · HTML(악성 스크립트 정제) · JSON 가져오기', async () => {
    await preview(page, [TXT, HTML, JSONG], { expect: 3 });
    const rows = await rowsText(page);
    assert(rows.length === 3, JSON.stringify(rows));
    await commit(page);
    const h = await byTitle(page, '[합성] 악성 HTML 문서');
    const secs = (await metaRows(page, `libc:${h.id}:`)).map((s) => s.value.text).join('\n');
    assert(h.author === '시험 저자 H' && secs.includes('정상 문단') && !/script|onerror|javascript|iframe|<img/i.test(secs), secs);
    await page.locator('.lib-row', { hasText: '악성 HTML' }).locator('.lib-row-main').click();
    await page.waitForSelector('.lib-text p:not(.sm-muted)');
    const pwned = await page.evaluate(() => window.__pwned);
    const dom = await page.locator('.lib-text').evaluate((e) => e.querySelectorAll('script,img,iframe,svg,a').length);
    assert(pwned === undefined && dom === 0, `${pwned} · ${dom}`);
    const j = await byTitle(page, '[합성] 성경 지리 메모');
    assert(j.type === 'geography' && j.refs.map((r) => r.book).join() === 'GEN,2CH', JSON.stringify(j.refs));
    const t = await byTitle(page, '[합성] 개인 독서 노트');
    assert(t && t.refs.length === 0, '추정 연결');
    return 'HTML 은 글자만 · 스크립트 실행 0';
  });

  let worbsId = '';
  await check('WORBS Reader 형식(합성) — 연구 ID·버전·승인·공개 상태 보존 · 후보는 승인 연구로 표시 안 함 · 공개 금지 잠금', async () => {
    await preview(page, [WJSON]);
    const r = (await rowsText(page))[0];
    assert(r.type === 'worbs' && r.refs === '창 22:1–19' && r.judge === '검증 필요', JSON.stringify(r));
    const cells = await page.locator('.lib-preview tbody tr td').allInnerTexts();
    assert(cells.some((c) => c.includes('WORBS TEST_SYNTH_WORBS_GEN22_01')) && cells.some((c) => c.includes('CANDIDATE_REVIEW_ONLY')), JSON.stringify(cells));
    await commit(page);
    const w = await byTitle(page, '[합성] WORBS 형식 시험 연구');
    worbsId = w.id;
    assert(w.rights === 'restricted' && w.version === 'v1.0' && w.authority.professionalStatus === 'CANDIDATE_REVIEW_ONLY' && w.authority.externalRelease === 'NOT_AUTHORIZED' && w.source.external.id === 'TEST_SYNTH_WORBS_GEN22_01' && w.source.external.sourceSha256.length === 64, JSON.stringify(w).slice(0, 400));
    assert(w.sections.some((s) => s.refs?.[0]?.v1 === 9 && s.refs[0].v2 === 14) && w.lemmas.includes('נסה') && w.crossRefs.some((c) => c.book === 'HEB'), '문학 단위·원어·관련 본문');
    await page.locator('.lib-row', { hasText: 'WORBS 형식' }).locator('.lib-row-main').click();
    await page.waitForSelector('.lib-detail .lib-authority');
    const badge = await page.locator('.lib-detail-head .lib-status').innerText();
    assert(badge.includes('후보') && badge.includes('승인된 대표 연구 아님'), badge);
    assert(await page.locator('select[aria-label="이용 권리"]').isDisabled(), '공개 금지 잠금');
    await page.click('button:has-text("공개용 내보내기")');
    await page.waitForSelector('.toast:has-text("공개 내보내기 차단")');
    await shot(page, 'library-03-worbs-detail.png');
    return `${w.source.external.id} · ${w.authority.professionalStatus} · 공개 ${w.authority.externalRelease}`;
  });

  await check('스크립트로 만들어지는 Reader .js 는 실행하지 않고 거절', async () => {
    await preview(page, [WFUNC], { expect: 1 });
    const err = await page.locator('.lib-import .sm-source.broken').innerText();
    assert(err.includes('실행하지 않으므로') && (await page.locator('.lib-preview tbody tr').count()) === 0, err);
    await page.click('.lib-import button[aria-label="닫기"]');
    return '거절 안내';
  });

  await check('갱신 후보(새 버전) — 같은 자료 ID 유지 · 사용자 태그 보존 / 같은 버전 다른 내용 = 버전 충돌(기본 건너뜀)', async () => {
    await page.fill('input[aria-label="자료 태그 추가"]', '내태그');
    await page.press('input[aria-label="자료 태그 추가"]', 'Enter');
    await settle(page);
    await preview(page, [WJS2, WCONF], { expect: 2 });
    const rows = await rowsText(page);
    const up = rows.find((r) => r.judge === '갱신 후보');
    const cf = rows.find((r) => r.judge === '버전 충돌');
    assert(up && up.action === 'replace' && cf && cf.action === 'skip', JSON.stringify(rows));
    await commit(page);
    const all = (await resources(page)).filter((r) => r.source.external?.id === 'TEST_SYNTH_WORBS_GEN22_01');
    assert(all.length === 1 && all[0].id === worbsId && all[0].version === 'v2.0' && all[0].tags.includes('내태그'), JSON.stringify(all.map((r) => [r.id, r.version, r.tags])));
    const ov = (await metaRows(page, `libc:${worbsId}:`))[0].value.text;
    assert(ov.includes('합성 v2.0'), ov);
    return 'v1.0 → v2.0 (같은 ID) · 충돌은 건너뜀';
  });

  await check('북카페 library.json(합성) 색인 패키지 — 항목별 자료 · 출처 ID', async () => {
    await preview(page, [CAFE], { expect: 2 });
    await commit(page);
    const a = await byTitle(page, '[합성] 모리아 지형 메모');
    const b = await byTitle(page, '[합성] 족장 연대 메모');
    assert(a.type === 'geography' && a.source.external.system === 'BookCafe' && b.type === 'history' && a.mentions.some((m) => m.c1 === 22), JSON.stringify([a.type, b.type]));
    return 'ATLAS → 성경 지리 · CHRONOLOGY → 성경 역사';
  });

  let pdfId = '';
  await check('텍스트 PDF 등록 — 쪽별 글자 · 목차 · 원본 사본 보관', async () => {
    await preview(page, [PDF], { type: 'commentary' });
    await commit(page, { store: true });
    const r = (await resources(page)).find((x) => x.source.name === 'synth-book.pdf');
    pdfId = r.id;
    const secs = await metaRows(page, `libc:${r.id}:`);
    assert(r.pdf.pages === 3 && r.pdf.textPages === 3 && secs.length === 3 && secs[1].value.text.includes('아케다') && r.file.stored && r.file.fileHash === sha(fs.readFileSync(PDF)), JSON.stringify({ pdf: r.pdf, file: r.file, n: secs.length }));
    assert(!r.ocr, 'OCR 필요로 잘못 판정');
    return `${r.pdf.pages}쪽 · 목차 ${r.biblio?.toc?.length ?? 0} · 사본 보관`;
  });

  await check('PDF 열람 — 쪽 이동·확대·문자 검색·북마크·PDF 쪽/책 쪽 구분·선택 발췌', async () => {
    await page.locator('.lib-row', { hasText: 'synth-book' }).locator('.lib-row-main').click();
    await page.click('.lib-views .sm-view:has-text("원본 PDF")');
    await page.waitForSelector('.pdfv canvas', { timeout: 30000 });
    await page.waitForFunction(() => document.querySelector('.pdfv canvas')?.width > 100 && document.querySelectorAll('.pdfv-text span').length > 0, null, { timeout: 30000 });
    await page.click('button[aria-label="다음 쪽"]');
    await page.waitForFunction(() => document.querySelector('input[aria-label="PDF 쪽"]').value === '2');
    const w0 = await page.locator('.pdfv canvas').evaluate((c) => c.getBoundingClientRect().width);
    await page.click('button[aria-label="확대"]');
    await page.waitForFunction((w) => document.querySelector('.pdfv canvas').getBoundingClientRect().width > w, w0);
    await page.fill('input[aria-label="PDF 문자 검색"]', 'Moriah');
    await page.click('.pdfv-bar button:has-text("찾기")');
    await page.waitForFunction(() => document.querySelector('input[aria-label="PDF 쪽"]').value === '3');
    await page.click('.pdfv-bar button:has-text("북마크")');
    await page.fill('input[aria-label="PDF 쪽과 책 쪽의 차이"]', '1');
    await settle(page, 600);
    const printed = await page.locator('.pdfv-printed').innerText();
    assert(printed.includes('책 2쪽'), printed);
    const r = await byTitle(page, (await resources(page)).find((x) => x.id === pdfId).title);
    assert(r.pdf.bookmarks.includes(3) && r.pdf.printedOffset === 1, JSON.stringify(r.pdf));
    await page.waitForFunction(() => [...document.querySelectorAll('.pdfv-text span')].some((s) => s.textContent.includes('Abraham')));
    await page.evaluate(() => {
      const s = [...document.querySelectorAll('.pdfv-text span')].find((x) => x.textContent.includes('Abraham'));
      const rg = document.createRange();
      rg.selectNodeContents(s);
      getSelection().removeAllRanges();
      getSelection().addRange(rg);
      document.querySelector('.pdfv-scroll').dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    // 도구막대 고정: 상세를 아래로 스크롤해도 PDF 도구막대가 보인다
    await page.locator('.lib-scroll').evaluate((e) => (e.scrollTop = e.scrollHeight));
    await settle(page, 200);
    const bar = await page.evaluate(() => { const b = document.querySelector('.pdfv-bar').getBoundingClientRect(); const sc = document.querySelector('.lib-scroll').getBoundingClientRect(); return { top: b.top, scTop: sc.top, h: b.height }; });
    assert(Math.abs(bar.top - bar.scTop) < 2 && bar.h > 20, `도구막대가 따라오지 않음 ${JSON.stringify(bar)}`);
    await page.locator('.pdfv').evaluate((e) => e.scrollIntoView({ block: 'start' }));
    await shot(page, 'library-04-pdf-viewer.png');
    await page.click('.pdfv-foot button:has-text("선택한 글 발췌")');
    await openCtx(page); await page.waitForSelector('.rx-editor .rx-sources', { timeout: 15000 });
    const n = (await storeAll(page, 'studyNotes')).find((x) => x.sources?.some((s) => s.resourceId === pdfId));
    assert(n && n.sources[0].page === 3 && n.sources[0].printed === '2' && n.sources[0].text.includes('Abraham') && /<blockquote/.test(n.rich), JSON.stringify(n?.sources));
    return `3쪽(책 2쪽) 발췌 → 연구 노트 · 북마크 [${r.pdf.bookmarks}]`;
  });

  let scanId = '';
  await check('스캔 PDF — OCR 필요 표시 · OCR 색인 패키지 붙이기 · 검증 필요 텍스트로 표시', async () => {
    await mode(page, 'read');
    await preview(page, [SCAN], { type: 'commentary' });
    const r0 = (await rowsText(page))[0];
    assert(r0.warn.includes('OCR'), JSON.stringify(r0));
    await commit(page);
    const r = (await resources(page)).find((x) => x.source.name === 'synth-scan.pdf');
    scanId = r.id;
    assert(r.ocr === 'needed' && r.pdf.textPages === 0 && r.sections.length === 1, JSON.stringify(r.pdf));
    await page.locator('.lib-row', { hasText: 'synth-scan' }).locator('.lib-row-main').click();
    await page.waitForSelector('.lib-detail .lib-status:has-text("OCR 필요")');
    await page.setInputFiles('[data-testid="ocr-input"]', OCR);
    await page.waitForSelector('.toast:has-text("OCR 색인")');
    const r2 = (await resources(page)).find((x) => x.id === scanId);
    assert(r2.ocr === 'imported' && r2.sections[0].kind === 'ocr' && r2.sections[0].printed === '12', JSON.stringify(r2.sections));
    await page.click('.lib-views .sm-view:has-text("본문 텍스트")');
    await page.waitForSelector('.lib-ocr-note');
    const badge = await page.locator('.lib-detail-head').innerText();
    assert(badge.includes('OCR 텍스트'), badge);
    await shot(page, 'library-05-scan-ocr.png');
    return 'OCR 필요 → 색인 1쪽(책 12쪽) · 원본 대조 필요';
  });

  await check('DOCX 기존 설교 — ‘본문:’ 줄이 있을 때만 연결 · 없으면 비움 · 원고 무손실 보존(사본)', async () => {
    await preview(page, [path.join(FX, 'synth-sermon-2025.docx'), path.join(FX, 'synth-sermon-noref.docx')], { type: 'sermon', expect: 2 });
    const rows = await rowsText(page);
    const a = rows.find((r) => r.title.includes('준비하시는'));
    const b = rows.find((r) => r.title.includes('본문 없는'));
    assert(a.refs === '창 22:1–14' && b.refs === '' && b.warn.includes('본문 범위'), JSON.stringify(rows));
    await commit(page, { store: true });
    const x = await byTitle(page, '[합성] 준비하시는 하나님');
    const secs = (await metaRows(page, `libc:${x.id}:`)).map((s) => s.value.text).join('\n');
    const f = (await metaRows(page, `libf:${x.id}`))[0];
    assert(x.type === 'sermon' && x.note.includes('2025-10-12') && secs.includes('둘째 문단') && f && f.value.size === fs.statSync(path.join(FX, 'synth-sermon-2025.docx')).size, JSON.stringify({ note: x.note, size: f?.value.size }));
    return '창 22:1–14 · 날짜 2025-10-12 · 원본 DOCX 사본';
  });

  await check('시각 자료(이미지) 참조 등록 · 사본 저장 후 표시 / URL 참조는 내용을 가져오지 않음', async () => {
    await preview(page, [path.join(FX, 'synth-map.png')], { mode: 'reference' });
    await commit(page, { store: true });
    const m = (await resources(page)).find((x) => x.source.name === 'synth-map.png');
    assert(m.type === 'visual' && m.file.stored && m.sections.length === 0, JSON.stringify(m.file));
    await page.locator('.lib-row', { hasText: 'synth-map' }).locator('.lib-row-main').click();
    await page.waitForSelector('.lib-img');
    await openLib(page);
    await page.click('.lib-head button:has-text("+ 자료 등록")');
    await page.click('.lib-import .sm-tab[data-mode="url"]');
    await page.fill('input[aria-label="원본 주소"]', 'https://example.org/synthetic-reference');
    await page.fill('input[aria-label="URL 자료 제목"]', '[합성] 외부 참고 주소');
    await page.click('.lib-form button:has-text("목록에 추가")');
    await page.waitForSelector('.lib-preview tbody tr');
    await commit(page);
    const u = await byTitle(page, '[합성] 외부 참고 주소');
    assert(u.source.kind === 'url' && !external.some((x) => x.includes('example.org')), JSON.stringify(external));
    return '이미지 표시 · URL 요청 0';
  });

  await check('성경 본문 다대다 연결 — 여러 책·장·책 전체 · 선택 절로 연결', async () => {
    await page.locator('.lib-row', { hasText: '개인 독서 노트' }).locator('.lib-row-main').click();
    await page.fill('input[aria-label="성경 범위 추가"]', '창 22:1-19; 히 11:17-19; 롬 4; 창 12-15장; 룻기');
    await page.press('input[aria-label="성경 범위 추가"]', 'Enter');
    await settle(page);
    const t = await byTitle(page, '[합성] 개인 독서 노트');
    const f = (r) => `${r.book}:${r.c1 ?? ''}:${r.v1 ?? ''}:${r.c2 ?? ''}:${r.v2 ?? ''}`;
    const got = t.refs.map(f);
    assert(['GEN:22:1::19', 'HEB:11:17::19', 'ROM:4:::', 'GEN:12::15:', 'RUT::::'].every((k) => got.includes(k)), JSON.stringify(got));
    const chips = await page.locator('.lib-detail .lib-block').first().locator('.chip-on').allInnerTexts();
    assert(chips.some((c) => c.includes('룻기 전체')) && chips.some((c) => c.includes('창 12–15장')), JSON.stringify(chips));
    return got.join(' · ');
  });

  await check('검색 — 제목·저자 필터·태그·원어·성경 구절(명시 연결 vs 언급 구분)·본문 검색(쪽·발췌)', async () => {
    await openLib(page);
    const q = async (s) => (await page.fill('input[aria-label="연구 서재 검색"]', s), await settle(page, 150), page.locator('.lib-side > .lib-rows .lib-row .rx-item-title').allInnerTexts());
    assert((await q('모리아 산')).length === 1, '제목');
    assert((await q('נסה')).some((t) => t.includes('WORBS')), '원어');
    assert((await q('내태그')).length === 1, '태그');
    await q('');
    await page.selectOption('select[aria-label="저자"]', '시험 저자 J');
    assert((await page.locator('.lib-side > .lib-rows .lib-row').count()) === 1, '저자 필터');
    await page.selectOption('select[aria-label="저자"]', '');
    // 유형 필터는 보편 분류: 전문 프로젝트(WORBS) 자료는 ‘개인 연구’ 에서 찾는다
    await page.selectOption('select[aria-label="자료 유형"]', 'personal');
    const personal = await page.locator('.lib-side > .lib-rows .lib-row .rx-item-title').allInnerTexts();
    assert(personal.length === 2 && personal.includes('[합성] WORBS 형식 시험 연구') && personal.includes('[합성] 개인 독서 노트'), `유형 필터 ${JSON.stringify(personal)}`);
    await page.selectOption('select[aria-label="자료 유형"]', '');
    const linked = await q('롬 4:17');
    const cands = await page.locator('.lib-rows.cand .rx-item-title').allInnerTexts();
    assert(linked.includes('[합성] 개인 독서 노트') && cands.includes('[합성] 모리아 산 단락 연구'), JSON.stringify({ linked, cands }));
    await q('여호와 이레');
    await page.click('.lib-search button:has-text("본문 검색")');
    await page.waitForSelector('.lib-hits [data-hit]');
    const hits = await page.locator('.lib-hits [data-hit]').evaluateAll((xs) => xs.map((x) => x.innerText.replace(/\s+/g, ' ')));
    assert(hits.length >= 3 && hits.some((h) => h.includes('2쪽')) && hits.some((h) => h.includes('여호와 이레')), JSON.stringify(hits));
    await shot(page, 'library-06-search.png');
    await page.click('.lib-hits button:has-text("목록으로")');
    await q('');
    return `구절: 연결 ${linked.length} · 언급 후보 ${cands.length} · 본문 ${hits.length}건`;
  });

  await check('유형 이름 바꾸기·추가 — 저장소·엔진이 늘지 않음', async () => {
    const before = (await storeAll(page, 'meta')).length;
    await page.click('.lib-head button:has-text("유형 관리")');
    await page.fill('input[aria-label="illustration 이름"]', '설교 예화');
    await page.fill('input[aria-label="새 유형 이름"]', '[합성] 고고학 보고');
    await page.click('.lib-types button:has-text("유형 추가")');
    await page.click('.lib-types button:has-text("저장")');
    await settle(page);
    const t = (await metaRows(page, 'libtypes'))[0].value;
    const stores = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { res({ v: r.result.version, s: [...r.result.objectStoreNames] }); r.result.close(); }; }));
    assert(t.some((x) => x.label === '설교 예화') && t.some((x) => x.custom && x.label === '[합성] 고고학 보고'), JSON.stringify(t.slice(-2)));
    assert(stores.v === 1 && stores.s.join() === 'meta,notes,studyNotes,underlines' && (await storeAll(page, 'meta')).length === before + 1, JSON.stringify(stores));
    return `IndexedDB v${stores.v} · 저장소 ${stores.s.length}개 그대로`;
  });
  await closeLib(page);

  // ── 연구 모드 · 발췌 ──
  await check('연구 모드 [내 연구][연구 자료] — 이 장의 명시 연결 자료와 언급 후보 구분 · 유형 필터', async () => {
    await mode(page, 'study');
    await page.click('.rx-tab[data-tab="library"]');
    await page.waitForSelector('.lib-tab');
    const linked = await page.locator('.lib-items:not(.cand) .rx-item-title').allInnerTexts();
    const cands = await page.locator('.lib-items.cand .rx-item-title').allInnerTexts();
    assert(['[합성] 모리아 산 단락 연구', '[합성] WORBS 형식 시험 연구', '[합성] 개인 독서 노트', '[합성] 준비하시는 하나님', '[합성] 성경 지리 메모'].every((t) => linked.includes(t)), JSON.stringify(linked));
    assert(cands.includes('[합성] 모리아 지형 메모') && !linked.includes('[합성] 모리아 지형 메모'), JSON.stringify(cands));
    await page.click('.lib-tab .sm-chip:has-text("개인 연구")');
    const personal = await page.locator('.lib-items:not(.cand) .lib-item .rx-item-title').allInnerTexts();
    assert(personal.length === 2 && personal.includes('[합성] WORBS 형식 시험 연구') && personal.includes('[합성] 개인 독서 노트'), `개인 연구(WORBS 포함) 필터 ${JSON.stringify(personal)}`);
    await page.click('.lib-tab .sm-chip:has-text("전체")');
    return `연결 ${linked.length} · 후보 ${cands.length}`;
  });

  let noteId = '';
  await check('자료 읽기 → 발췌로 새 연구 노트 (원문 인용 + 출처 · 연결 절) · 열린 노트에 추가', async () => {
    await page.locator('.lib-item', { hasText: '모리아 산 단락' }).locator('.lib-item-main').click();
    await page.waitForSelector('.lib-tab-reader .lib-text p:has-text("시험하신다")');
    await page.evaluate(() => {
      const p = [...document.querySelectorAll('.lib-tab-reader .lib-text p')].find((x) => x.textContent.includes('시험하신다'));
      const rg = document.createRange();
      rg.selectNodeContents(p);
      getSelection().removeAllRanges();
      getSelection().addRange(rg);
      p.closest('.lib-text').dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await page.waitForSelector('.lib-exbar:has-text("선택한 글")');
    await shot(page, 'library-07-research-tab.png');
    await page.click('.lib-tab-reader .lib-exbar button:has-text("새 연구 노트")');
    await page.waitForSelector('.rx-tab[data-tab="mine"]');
    await page.click('.rx-tab[data-tab="mine"]');
    await openCtx(page); await page.waitForSelector('.rx-editor .rx-sources');
    const n = (await storeAll(page, 'studyNotes')).find((x) => x.title === '[합성] 모리아 산 단락 연구 — 발췌');
    noteId = n.id;
    assert(n.sources[0].text.includes('시험하신다') && n.sources[0].author === '시험 저자' && n.sources[0].locator.includes('시험의 시작') && /<blockquote dir="auto"><p dir="auto">[^<]*시험하신다/.test(n.rich) && /— 시험 저자, 『\[합성\] 모리아 산 단락 연구』/.test(n.rich), n.rich.slice(0, 300));
    assert(n.refs.length === 19 && n.refs[0].verse === 1 && n.refs[18].verse === 19, JSON.stringify(n.refs.length));
    // 열린 노트에 개인 해설 쓰고, 다른 자료 발췌를 더하기
    await page.click('.rx-editor .study-body');
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText('나의 해설: 시험은 신뢰의 자리이다.');
    await settle(page, 700);
    await page.click('.rx-tab[data-tab="library"]');
    await page.locator('.lib-item', { hasText: 'WORBS 형식' }).locator('.lib-item-main').click();
    await page.waitForSelector('.lib-tab-reader .lib-text p:not(.sm-muted)');
    await page.click('.lib-tab-reader .lib-exbar button:has-text("열린 연구 노트에 추가")');
    await page.waitForSelector('.toast:has-text("원문 인용으로 더했습니다")');
    await page.click('.rx-tab[data-tab="mine"]');
    await page.waitForFunction(() => document.querySelectorAll('.rx-editor .study-body blockquote').length === 2);
    const n2 = (await storeAll(page, 'studyNotes')).find((x) => x.id === noteId);
    assert(n2.sources.length === 2 && n2.rich.includes('나의 해설') && n2.rich.indexOf('나의 해설') < n2.rich.lastIndexOf('<blockquote'), n2.rich.slice(0, 400));
    return '인용 2 (블록 인용) · 개인 해설은 별도 문단 · 창 22:1–19 연결';
  });

  await check('출처 복사 (원문 + 저자·서명·쪽)', async () => {
    await pc.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click('.rx-tab[data-tab="library"]');
    await page.locator('.lib-item', { hasText: '모리아 산 단락' }).locator('.lib-item-main').click();
    await page.click('.lib-tab-reader .lib-exbar button:has-text("출처 복사")');
    await page.waitForSelector('.toast:has-text("복사")');
    const c = await page.evaluate(() => navigator.clipboard.readText());
    assert(c.includes('“') && c.includes('— 시험 저자, 『[합성] 모리아 산 단락 연구』'), c);
    return c.split('\n').pop();
  });

  await check('설교 자료함 연계 — 서재 자료 담기 · 출처 · 중복 방지 · 사이드바 서재 자료', async () => {
    await mode(page, 'sermon');
    await page.waitForSelector('.sm-side');
    await page.click('#v1 .vnum');
    await page.click('.sm-sel-bar button:has-text("새 설교")');
    await page.waitForSelector('[data-sermon-work]');
    await page.fill('.sm-title', '[합성] 서재 연계 설교');
    // 설교 목록(관련 연구 자산 포함)은 필요할 때만 펼친다 (왼쪽 ☰)
    if (await page.locator('.sm-ref-listbtn:not(.on)').count()) await page.click('.sm-ref-listbtn');
    await page.waitForSelector('.sm-related li[data-libmat]');
    const libs = await page.locator('.sm-related li[data-libmat] .rx-item-title').allInnerTexts();
    assert(libs.includes('[합성] WORBS 형식 시험 연구'), JSON.stringify(libs));
    await page.locator('.sm-related li[data-libmat]', { hasText: 'WORBS 형식' }).locator('.sm-add').click();
    await settle(page);
    assert(await page.locator('.sm-related li[data-libmat]', { hasText: 'WORBS 형식' }).locator('.sm-add').isDisabled(), '중복 방지');
    // 서재 창에서 다른 자료 발췌를 설교 자료로
    await openLib(page);
    await page.locator('.lib-row', { hasText: '준비하시는' }).locator('.lib-row-main').click();
    await page.waitForSelector('.lib-detail .lib-text p:not(.sm-muted)');
    await page.click('.lib-detail .lib-exbar button:has-text("설교 자료에 담기")');
    await page.waitForSelector('.toast:has-text("설교 자료에 담았습니다")');
    await closeLib(page);
    const sm = (await metaRows(page, 'sermon:')).map((r) => r.value).find((x) => x.title === '[합성] 서재 연계 설교');
    const ms = sm.materials.filter((m) => m.source?.kind === 'library');
    assert(ms.length === 2 && ms.some((m) => m.source.resourceId === worbsId && m.type === 'text') && ms.some((m) => m.type === 'sermon' && m.excerpt.includes('설교 원고')), JSON.stringify(ms.map((m) => [m.type, m.source])));
    await page.locator('.sm-mat', { hasText: 'WORBS 형식' }).locator('.sm-mat-main').click();
    const src = await page.locator('.sm-source').innerText();
    assert(src.includes('원본: 연구 서재') && src.includes('원본 열람'), src);
    await shot(page, 'library-08-sermon-materials.png');
    return `서재 자료 ${ms.length}개 담음`;
  });

  await check('원본 자료 갱신·삭제 후에도 발췌·연구 노트·설교 원고 보존 · 끊긴 연결 표시', async () => {
    const before = (await storeAll(page, 'studyNotes')).find((x) => x.id === noteId);
    const smBefore = (await metaRows(page, 'sermon:')).map((r) => r.value).find((x) => x.title === '[합성] 서재 연계 설교');
    await openLib(page);
    await page.locator('.lib-row', { hasText: '모리아 산 단락' }).locator('.lib-row-main').click();
    await page.fill('.lib .lib-title', '[합성] 모리아 산 단락 연구 (고침)');
    await settle(page, 400);
    const dbg = { input: await page.inputValue('.lib .lib-title'), row: await page.locator('.lib-row.on .rx-item-title').innerText(), db: (await resources(page)).filter((x) => x.title.includes('모리아 산')).map((x) => x.title), active: await page.evaluate(() => document.activeElement?.getAttribute('aria-label')) };
    assert(dbg.row === '[합성] 모리아 산 단락 연구 (고침)', '목록 제목이 갱신되지 않음 ' + JSON.stringify(dbg));
    assert((await resources(page)).some((x) => x.title === '[합성] 모리아 산 단락 연구 (고침)'), '제목 저장 안 됨');
    await page.locator('.lib-row', { hasText: 'WORBS 형식' }).locator('.lib-row-main').click();
    await page.click('.lib-detail-head button:has-text("자료 빼기")');
    await page.click('.rx-menu button:has-text("서재에서 빼기")');
    await page.waitForSelector('.toast:has-text("발췌는 그대로")');
    await closeLib(page);
    const after = (await storeAll(page, 'studyNotes')).find((x) => x.id === noteId);
    const smAfter = (await metaRows(page, 'sermon:')).map((r) => r.value).find((x) => x.title === '[합성] 서재 연계 설교');
    assert(JSON.stringify(after) === JSON.stringify(before) && JSON.stringify(smAfter.materials) === JSON.stringify(smBefore.materials), '발췌가 바뀜');
    const ref = await page.locator('.sm-mat', { hasText: 'WORBS 형식' }).locator('.rx-item-ref').innerText();
    assert(ref.includes('원본 연결 끊김'), ref);
    await mode(page, 'study');
    await page.click('.rx-tab[data-tab="mine"]');
    await page.locator('.rx-item', { hasText: '모리아 산 단락 연구 — 발췌' }).locator('.rx-item-main').click();
    await page.waitForSelector('.rx-source.broken');
    return '노트·설교 기록 동일 · 끊김 표시';
  });

  // ── 주석 모드 ──
  await check('주석 모드 — 서재 자료는 제목·출처만(접힘) · 펼치면 그 장 단락 · 표시 선택(개인만·서재만·유형·자료·모두 숨기기)', async () => {
    await mode(page, 'annotate');
    if (await page.locator('[data-testid="ws-toggle"]:has-text("인라인 보기")').count()) await page.click('[data-testid="ws-toggle"]'); // 연구 작업실(기본) → 기존 인라인 주석
    await page.waitForSelector('.lib-annot');
    const n0 = await page.locator('.lib-annot').count();
    const open0 = await page.locator('.lib-annot.open').count();
    const under19 = await page.locator('#v19 ~ .annots .lib-annot, .annots:has(.lib-annot)').count();
    assert(n0 >= 4 && open0 === 0 && under19 > 0, `${n0} · ${open0}`);
    await page.locator('.lib-annot', { hasText: '모리아 산 단락' }).locator('.annot-head').click();
    await page.waitForSelector('.lib-annot.open .annot-plain');
    await shot(page, 'library-09-annotate.png');
    const cnt = async (v) => (await page.selectOption('select[aria-label="주석 표시"]', v), await settle(page, 200), [await page.locator('.lib-annot').count(), await page.locator('.annot:not(.lib-annot)').count()]);
    const personal = await cnt('personal');
    const library = await cnt('library');
    const none = await cnt('none');
    const typeOnly = await cnt('type:sermon');
    await cnt('all');
    assert(personal[0] === 0 && personal[1] > 0 && library[1] === 0 && library[0] === n0 && none[0] + none[1] === 0 && typeOnly[0] === 1, JSON.stringify({ personal, library, none, typeOnly }));
    return `서재 ${n0} · 개인만 ${personal} · 서재만 ${library} · 숨김 ${none}`;
  });
  await check('순수 읽기 — 서재·개인 연구 표시 모두 숨김', async () => {
    await mode(page, 'read');
    if (!(await page.locator('.pure-toggle.on').count())) await page.click('.pure-toggle');
    await settle(page);
    const n = await page.locator('.annot, .lib-annot, .vbadge, .rx-tabs').count();
    await page.click('.pure-toggle');
    assert(n === 0, String(n));
    return '0';
  });

  // ── 원본 재연결 · 저장 실패 ──
  await check('원본 파일 재연결 — 같은 파일(해시 일치) · 다른 파일은 확인 후 · 연결 전에도 서지·발췌 유지', async () => {
    await openLib(page);
    await page.locator('.lib-row', { hasText: '모리아 산 단락' }).locator('.lib-row-main').click();
    await page.setInputFiles('[data-testid="relink-input"]', MD);
    await page.waitForSelector('.toast:has-text("해시 일치")');
    // PDF: 사본을 지우면 열람 불가 → 다시 연결
    await page.locator('.lib-row', { hasText: 'synth-book' }).locator('.lib-row-main').click();
    await page.click('.lib-file button:has-text("사본 지우기")');
    await page.waitForSelector('.lib-file .lib-status:has-text("연결되지 않았습니다")');
    const r = (await resources(page)).find((x) => x.id === pdfId);
    assert(!r.file.stored && r.sections.length === 3 && r.pdf.bookmarks.includes(3), JSON.stringify(r.file));
    const n0 = dialogs.length;
    await page.setInputFiles('[data-testid="relink-input"]', SCAN);
    await page.waitForSelector('.lib-file .lib-ok');
    assert(dialogs.length === n0 + 1 && dialogs.at(-1).includes('해시 불일치'), JSON.stringify(dialogs.slice(-1)));
    await page.setInputFiles('[data-testid="relink-input"]', PDF);
    await page.waitForSelector('.toast:has-text("해시 일치")');
    await page.click('.lib-file button:has-text("이 기기에 사본 저장")');
    await page.waitForSelector('.toast:has-text("사본을 이 기기에 저장")');
    return '해시 확인 · 다른 파일 경고 · 사본 다시 보관';
  });

  await check('대용량 원본 저장 실패(저장 공간 부족) → 참조로 등록 · 오류 안내', async () => {
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      window.__restorePut = () => (IDBObjectStore.prototype.put = put);
      IDBObjectStore.prototype.put = function (v, k) {
        if (v && typeof v.key === 'string' && v.key.startsWith('libf:')) throw new DOMException('quota', 'QuotaExceededError');
        return put.call(this, v, k);
      };
    });
    const big = fx('synth-big.txt', '[합성] 큰 파일 시험\n\n' + '합성 문장. '.repeat(20000));
    await preview(page, [big]);
    await commit(page, { store: true });
    const t = await page.locator('.toast').innerText();
    await page.evaluate(() => window.__restorePut());
    const r = await byTitle(page, '[합성] 큰 파일 시험');
    assert(t.includes('저장 공간이 부족') && r && !r.file?.stored && r.chars > 100000, t);
    return t;
  });

  await check('저장 공간 표시', async () => {
    const s = await page.locator('.lib-storage').innerText();
    assert(/저장 공간 [\d.]+[KMG]B \/ [\d.]+[KMG]B/.test(s) && /원본 사본 \d+개/.test(s), s);
    return s;
  });
  await shot(page, 'library-10-overview.png');
  await closeLib(page);

  // ── 백업 · 복원 ──
  let bk = '';
  let bkFiles = '';
  await check('백업 — 기본은 색인·연결만(원본 제외) · 선택 시 원본 포함 · schemaVersion 1', async () => {
    await page.click('button[aria-label="설정"]');
    const [d1] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("JSON 백업 내려받기")')]);
    bk = path.join(TMP, 'lib-backup.json');
    await d1.saveAs(bk);
    await page.check('.sheet-check input');
    const [d2] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("JSON 백업 내려받기")')]);
    bkFiles = path.join(TMP, 'lib-backup-files.json');
    await d2.saveAs(bkFiles);
    await page.uncheck('.sheet-check input');
    await page.keyboard.press('Escape');
    const a = JSON.parse(fs.readFileSync(bk, 'utf8'));
    const b = JSON.parse(fs.readFileSync(bkFiles, 'utf8'));
    const nRes = (await resources(page)).length;
    assert(a.schemaVersion === 1 && a.data.library.resources.length === nRes && a.data.library.sections.length > 10 && !a.data.library.files && a.counts.library === nRes, JSON.stringify(a.counts));
    assert(b.data.library.files.length >= 3 && b.counts.libraryFiles === b.data.library.files.length, JSON.stringify(b.counts));
    assert(a.data.studyNotes.some((n) => n.sources?.length === 2) && a.data.sermons.some((s) => s.materials.some((m) => m.source?.kind === 'library')), '발췌 출처 백업');
    return `자료 ${nRes} · 원본 포함본 ${b.data.library.files.length}개 · ${Math.round(fs.statSync(bkFiles).size / 1024)}KB`;
  });

  await check('외부 네트워크 요청 없음 · 콘솔 오류 없음 (PC)', async () => {
    assert(external.length === 0, external.slice(0, 3).join(', '));
    assert(errors.length === 0, errors.slice(0, 3).join(' | '));
    return '0 · 0';
  });

  // ── 오프라인 ──
  await check('오프라인 — 서재 열람 · 보관한 PDF 원본 열람 · 발췌로 연구 노트 · 원본 미보관 자료는 재연결 안내', async () => {
    await page.evaluate(async () => { await Promise.race([navigator.serviceWorker.ready, new Promise((_, r) => setTimeout(() => r(new Error('SW ready 시간 초과')), 60000))]); });
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) { await page.reload(); await ready(page); }
    await pc.setOffline(true);
    try {
      await page.reload();
      await ready(page);
      await openLib(page);
      await page.locator('.lib-row', { hasText: 'synth-book' }).locator('.lib-row-main').click();
      await page.click('.lib-views .sm-view:has-text("원본 PDF")');
      await page.waitForFunction(() => document.querySelector('.pdfv canvas')?.width > 100, null, { timeout: 30000 });
      await page.locator('.lib-row', { hasText: '개인 독서 노트' }).locator('.lib-row-main').click();
      await page.waitForSelector('.lib-detail .lib-text p:not(.sm-muted)');
      await page.click('.lib-detail .lib-exbar button:has-text("새 연구 노트")');
      await openCtx(page); await page.waitForSelector('.rx-editor .rx-sources');
      const n = (await storeAll(page, 'studyNotes')).find((x) => x.title === '[합성] 개인 독서 노트 — 발췌');
      await openLib(page);
      await page.locator('.lib-row', { hasText: '[합성] 악성 HTML' }).locator('.lib-row-main').click();
      await page.waitForSelector('.lib-file:has-text("원본 파일은 연결하지 않았습니다")');
      const st = await page.locator('.lib-file').innerText();
      assert(n && n.sources[0].resourceId && st.includes('원본 파일은 연결하지 않았습니다'), st);
      await closeLib(page);
      return 'PDF 원본(사본) · 발췌 노트 · 안내';
    } finally {
      await pc.setOffline(false);
    }
  });
  await pc.close();

  console.log('\n[복원 — 새 프로필]');
  const fresh = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const fp = await fresh.newPage();
  track(fp);
  global.cur = fp;
  await fp.goto(URL);
  await ready(fp);
  const restore = async (file) => {
    // 앞 복원의 알림이 아직 떠 있으면 그 알림을 이번 결과로 착각한다 (느린 운영 서버에서 드러남) — 사라질 때까지 기다린다
    await fp.locator('.toast').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', file);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    const t = await fp.locator('.toast').innerText();
    await fp.keyboard.press('Escape');
    return t;
  };
  await check('색인·연결만 백업 복원 → 자료·단락 그대로 · 원본 재연결 안내', async () => {
    const t = await restore(bk);
    const want = JSON.parse(fs.readFileSync(bk, 'utf8')).data.library;
    const got = await resources(fp);
    const secs = await metaRows(fp, 'libc:');
    assert(got.length === want.resources.length && secs.length === want.sections.length && t.includes('원본을 다시 연결'), `${got.length}/${want.resources.length} · ${secs.length}/${want.sections.length} · ${t}`);
    await openLib(fp);
    await fp.locator('.lib-row', { hasText: 'synth-book' }).locator('.lib-row-main').click();
    await fp.waitForSelector('.lib-file .lib-status:has-text("연결되지 않았습니다")');
    await closeLib(fp);
    return t.split('—')[1]?.trim();
  });
  await check('원본 포함 백업 복원 → 원본 파일 바이트 일치', async () => {
    await restore(bkFiles);
    const f = await idb(fp, (db) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('libf:', 'libf:￿')); q.onsuccess = async () => res(await Promise.all(q.result.map(async (r) => ({ name: r.value.name, size: r.value.blob.size, bytes: Array.from(new Uint8Array(await r.value.blob.arrayBuffer()).slice(0, 8)) })))); }));
    const pdf = f.find((x) => x.name === 'synth-book.pdf');
    assert(pdf && pdf.size === fs.statSync(PDF).size && String.fromCharCode(...pdf.bytes).startsWith('%PDF'), JSON.stringify(f));
    return `${f.length}개 파일`;
  });
  await check('예전 백업(서재 없음) 그대로 복원 · 악성 서재 백업 정제', async () => {
    const b = JSON.parse(fs.readFileSync(bk, 'utf8'));
    const old = { ...b, data: { ...b.data } };
    delete old.data.library;
    delete old.counts.library;
    old.data.studyNotes = old.data.studyNotes.map((n) => ({ ...n, id: `old-${n.id}`, sources: undefined }));
    fs.writeFileSync(path.join(TMP, 'lib-old.json'), JSON.stringify(old));
    const n0 = (await resources(fp)).length;
    await restore(path.join(TMP, 'lib-old.json'));
    assert((await resources(fp)).length === n0, '서재가 바뀜');
    const evil = JSON.parse(fs.readFileSync(bk, 'utf8'));
    evil.data.library = {
      resources: [
        { id: '../../evil', title: 'x', updatedAt: '2030-01-01' },
        { id: 'evilok', title: '<img src=x onerror=alert(1)>악성 서재', type: 'x', rights: 'public-domain', sections: [{ kind: 'text' }], refs: [{ book: 'GEN', c1: 1 }, { book: '<b>', c1: 1 }], source: { kind: 'url', url: 'javascript:alert(1)' }, updatedAt: '2030-01-01T00:00:00.000Z' },
      ],
      sections: [{ key: 'evilok:000000', value: { text: '<script>window.__pwned=1</script>본문', html: '<img src=x onerror=alert(2)>' } }, { key: '../x:000000', value: { text: 'y' } }],
      files: [{ id: 'evilok', name: 'a', type: 'text/html', size: 1, hash: '', data: '!!!not-base64' }],
    };
    fs.writeFileSync(path.join(TMP, 'lib-evil.json'), JSON.stringify(evil));
    await restore(path.join(TMP, 'lib-evil.json'));
    const r = (await resources(fp)).find((x) => x.id === 'evilok');
    const sec = (await metaRows(fp, 'libc:evilok:'))[0]?.value;
    const bad = (await resources(fp)).some((x) => x.id.includes('/'));
    const f = await metaRows(fp, 'libf:evilok');
    assert(r && !bad && r.refs.length === 1 && !r.source.url && sec && !('html' in sec) && f.length === 0, JSON.stringify({ r: r?.source, sec, f: f.length }));
    await openLib(fp);
    await fp.locator('.lib-row', { hasText: '악성 서재' }).locator('.lib-row-main').click();
    await fp.waitForSelector('.lib-text p:not(.sm-muted)');
    assert((await fp.evaluate(() => window.__pwned)) === undefined && (await fp.locator('.lib-text script, .lib-text img').count()) === 0, '실행됨');
    await closeLib(fp);
    return '잘못된 ID·성구·주소·파일 제거 · 글자만 표시';
  });
  await fresh.close();

  // ── 대용량 ──
  console.log('\n[대용량 — 합성 자료 300권 × 40단락]');
  const big = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const bp = await big.newPage();
  track(bp);
  global.cur = bp;
  await bp.goto(URL);
  await ready(bp);
  await check('자료 300권·단락 12,000개 — 앱 시작·서재 열기·장별 자료 조회·본문 검색 시간', async () => {
    await idb(bp, (db) => new Promise((res) => {
      const tx = db.transaction('meta', 'readwrite');
      const s = tx.objectStore('meta');
      const books = ['GEN', 'EXO', 'ISA', 'MAT', 'JHN', 'ROM'];
      for (let i = 0; i < 300; i++) {
        const id = `bulk${String(i).padStart(4, '0')}`;
        const b = books[i % books.length];
        s.put({ key: 'lib:' + id, value: { id, title: `[합성] 대량 서적 ${i}`, type: i % 3 ? 'commentary' : 'paper', author: `합성 저자 ${i % 17}`, source: { kind: 'file', name: `bulk-${i}.pdf`, mime: 'application/pdf' }, refs: [{ book: b, c1: (i % 20) + 1 }], crossRefs: [], mentions: [], topics: [], tags: [`t${i % 9}`], langs: [], lemmas: [], sections: Array.from({ length: 40 }, (_, k) => ({ page: k + 1, kind: 'page' })), chars: 40 * 1500, hash: 'h' + i, rights: 'private', pdf: { pages: 40, textPages: 40 }, importedAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' } });
        for (let k = 0; k < 40; k++) s.put({ key: `libc:${id}:${String(k).padStart(6, '0')}`, value: { page: k + 1, kind: 'page', text: `[합성 ${i}-${k}] ` + '합성 시험 문장 반복. '.repeat(100) + (i === 271 && k === 33 ? ' 유일한찾을말 ' : '') } });
      }
      tx.oncomplete = () => res();
    }));
    const t0 = Date.now();
    await bp.reload();
    await ready(bp);
    const boot = Date.now() - t0;
    const t1 = Date.now();
    await openLib(bp);
    await bp.waitForFunction(() => document.querySelectorAll('.lib-row').length >= 300);
    const open = Date.now() - t1;
    await bp.fill('input[aria-label="연구 서재 검색"]', '유일한찾을말');
    const t2 = Date.now();
    await bp.click('.lib-search button:has-text("본문 검색")');
    await bp.waitForSelector('.lib-hits [data-hit]', { timeout: 60000 });
    const search = Date.now() - t2;
    const hit = await bp.locator('.lib-hits [data-hit]').first().getAttribute('data-hit');
    await closeLib(bp);
    await mode(bp, 'study');
    const t3 = Date.now();
    await bp.click('.rx-tab[data-tab="library"]');
    await bp.waitForSelector('.lib-tab .lib-item');
    const tab = Date.now() - t3;
    const heap = await bp.evaluate(() => performance.memory?.usedJSHeapSize ?? 0);
    assert(hit === 'bulk0271:33' && boot < 8000 && open < 5000 && search < 30000 && tab < 3000, JSON.stringify({ boot, open, search, tab, hit }));
    return `앱 시작 ${boot}ms · 서재 열기 ${open}ms · 본문 검색 ${search}ms(12,000단락) · 장별 조회 ${tab}ms · JS 힙 ${Math.round(heap / 1e6)}MB`;
  });
  await big.close();

  // ── 모바일 ──
  console.log('\n[모바일 390×844 · 320px]');
  const mob = await browser.newContext({ ...devices['iPhone 13'] });
  const mp = await mob.newPage();
  track(mp);
  global.cur = mp;
  await mp.goto(URL);
  await ready(mp);
  await check('모바일 — 서재 전체 화면 · 목록→상세→목록 · 연구 모드 ‘자료’ 시트 · 넘침 없음', async () => {
    await goChapter(mp, '창세기', 22);
    await mp.click('button[aria-label="설정"]');
    await mp.setInputFiles('[data-testid="restore-input"]', bk);
    await mp.waitForSelector('.toast:has-text("복원했습니다")');
    await mp.keyboard.press('Escape');
    await openLib(mp);
    assert((await overflow(mp)) <= 0, '목록 넘침');
    await mp.locator('.lib-row', { hasText: 'WORBS' }).first().locator('.lib-row-main').click().catch(() => mp.locator('.lib-row').first().locator('.lib-row-main').click());
    await mp.waitForSelector('.lib-detail');
    assert(!(await mp.locator('.lib-side').isVisible()) && (await overflow(mp)) <= 0, '상세 넘침');
    await shot(mp, 'library-11-mobile.png');
    await mp.click('.lib-back');
    await mp.waitForSelector('.lib-side');
    await closeLib(mp);
    await mode(mp, 'study');
    await mp.click('.mode-extra[aria-label="이 장의 연구 자료"]');
    await mp.waitForSelector('.lib-sheet .lib-item');
    assert((await overflow(mp)) <= 0, '시트 넘침');
    await mp.click('.lib-sheet-close');
    return 'OK';
  });
  await mob.close();
  const small = await browser.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  const sp = await small.newPage();
  track(sp);
  global.cur = sp;
  await sp.goto(URL);
  await ready(sp);
  await check('320px — 머리 단추 · 서재 · 자료 등록 넘침 없음', async () => {
    const bad = [];
    if ((await overflow(sp)) > 0) bad.push('본문');
    const tb = await sp.locator('.topbar, header').first().evaluate((e) => e.scrollWidth - e.clientWidth).catch(() => 0);
    if (tb > 0) bad.push('머리 ' + tb);
    await openLib(sp);
    if ((await overflow(sp)) > 0) bad.push('서재');
    await sp.click('.lib-head button:has-text("+ 자료 등록")');
    await sp.waitForSelector('.lib-import');
    if ((await overflow(sp)) > 0) bad.push('등록');
    assert(bad.length === 0, bad.join(','));
    return '0';
  });
  await small.close();

  await check('보안 — 외부 요청 0 · 콘솔 오류 0 · 사전 캐시에 사용자 자료 없음', async () => {
    const sw = await (await fetch(URL + 'sw.js')).text();
    const leak = /synth-|libfx|lib-backup|\[합성\]/.test(sw);
    assert(external.length === 0, external.slice(0, 3).join(', '));
    assert(errors.length === 0, errors.slice(0, 3).join(' | '));
    assert(!leak, 'sw.js 에 자료 이름');
    return '0 · 0 · 없음';
  });

  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  fs.writeFileSync(path.join(TMP, 'library-results.json'), JSON.stringify(results, null, 2));
  process.exit(pass === results.length ? 0 : 1);
})();
