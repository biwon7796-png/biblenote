/* 설교 인쇄 (PR D) — 용지(A4·B5 ISO·B5 JIS·A5)·방향·프리셋·글꼴·간격·여백·흑백·표시·쪽 번호 · 실제 PDF 검사
 * 사용: npm run build && npm run preview (다른 창) → npm run test:sermon-print
 * 시험 설교는 이 파일이 만드는 합성 원고뿐이다. PDF 는 브라우저(Chromium) 인쇄 엔진으로 만든다 (window.print 와 같은 인쇄 CSS).
 * 검사 도구: poppler (pdfinfo · pdftotext · pdffonts · pdftoppm), Python PIL (흑백 확인).
 */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output/print');
const OUT = path.join(__dirname, '../docs/screenshots/print');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('sermon-print.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (sermon-print.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' });
const PT = 25.4 / 72;

// ── 합성 설교 (여러 쪽 · 소제목 · 목록 · 히브리어 · 헬라어 · 굵게 · 참조 카드) ──
const HEB = 'בְּרֵאשִׁית בָּרָא אֱלֹהִים';
const GRK = 'Ἐν ἀρχῇ ἦν ὁ λόγος';
const para = (i) => `<p dir="auto">문단 ${i} — 하나님이 세상을 이처럼 사랑하사 독생자를 주셨으니 이는 저를 믿는 자마다 멸망치 않고 영생을 얻게 하려 하심이니라. 이 사랑은 조건 없는 은혜이며, 우리가 먼저 사랑한 것이 아니라 그가 먼저 우리를 사랑하신 것이다. 설교 원고는 강단에서 읽기 쉽도록 충분한 줄 간격과 글자 크기로 인쇄되어야 한다.</p>`;
let rich = `<h2 dir="auto">서론 — 사랑의 시작</h2>${para(1)}<p dir="auto"><strong>핵심 문장: 하나님은 사랑이시라.</strong></p><p dir="auto">히브리어 ${HEB} · 헬라어 ${GRK}</p>`;
rich += `<aside data-ref-card data-ref="study:x" data-title="연구 카드">[카드] 인쇄 기본값에서는 빠져야 하는 연구 참조 카드</aside>`;
for (let s = 1; s <= 3; s++) {
  rich += `<h2 dir="auto">본론 ${s} — 소제목 ${s}</h2>`;
  for (let i = 0; i < 6; i++) rich += para(s * 10 + i);
  rich += `<ul><li dir="auto"><p dir="auto">적용 ${s}-1: 말씀을 삶으로</p></li><li dir="auto"><p dir="auto">적용 ${s}-2: 사랑을 실천으로</p></li></ul>`;
}
rich += `<h2 dir="auto">결론</h2>${para(99)}<p dir="auto">마지막 문장 — 아멘.</p>`;
const NOW = '2026-12-01T00:00:00.000Z';
const SERMON = {
  id: 'sp-test', translationId: 'krv', title: '[합성] 인쇄 검증 설교', mainRefs: [{ book: 'JHN', chapter: 3, verse: 16 }], relatedRefs: [{ book: '1JN', chapter: 4, verse: 8 }],
  date: '2026-12-06', service: '주일예배', audience: '', status: 'draft', favorite: false, tags: [], message: '하나님의 사랑은 먼저 다가오는 사랑이다',
  materials: [], outline: [{ id: 'o1', label: '서론', title: '사랑의 시작', body: '', color: '#8DB0DC' }],
  manuscript: { rich, body: '' }, pace: 280, pulpit: { block: 0, fontSize: 34, lineHeight: 1.7, dark: false }, createdAt: NOW, updatedAt: NOW,
};

const meta = (p, key) => p.evaluate((key) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').get(key); q.onsuccess = () => { res(q.result?.value ?? null); r.result.close(); }; }; }), key);

/** 인쇄 대화상자 열기 → 설정 → 인쇄(PDF) → 검사 자료 */
async function printPdf(p, name, setup) {
  await p.click('.sm-head button:has-text("인쇄")');
  await p.waitForSelector('.sm-print');
  if (setup) await setup();
  const pv = await p.evaluate(() => { const s = document.querySelector('.sp-sheet'); return { wmm: s.offsetWidth / (96 / 25.4), pad: getComputedStyle(s).paddingLeft, info: document.querySelector('.sp-pv-info').textContent }; });
  await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await p.click('.sm-print-side button:has-text("인쇄 · PDF 저장")');
  await p.waitForFunction(() => window.__printed === 1, null, { timeout: 15000 });
  const file = path.join(TMP, `${name}.pdf`);
  await p.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
  await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await p.waitForFunction(() => !document.querySelector('#print-root .sp') && !document.getElementById('sermon-page-style'));
  const info = run('pdfinfo', [file]);
  const [, w, h] = info.match(/Page size:\s+([\d.]+) x ([\d.]+) pts/);
  const pages = Number(info.match(/Pages:\s+(\d+)/)[1]);
  const text = [];
  for (let i = 1; i <= pages; i++) text.push(run('pdftotext', ['-layout', '-f', String(i), '-l', String(i), file, '-']));
  const fonts = run('pdffonts', [file]);
  // 낱말 상자 (여백 확인)
  const bbox = run('pdftotext', ['-bbox', file, '-']);
  const words = [...bbox.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], t: m[5] }));
  return { file, wmm: +w * PT, hmm: +h * PT, pages, text, fonts, words, pv };
}
/** 한 쪽의 마지막 줄 (쪽 번호 제외) */
const lastLine = (t) => t.split('\n').map((x) => x.trim()).filter((x) => x && !/^\d+\s*\/\s*\d+$/.test(x)).pop() ?? '';
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  ctx.setDefaultTimeout(20000);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(URL);
  await p.waitForSelector('.verse');
  await p.evaluate((sm) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('meta', 'readwrite'); const st = tx.objectStore('meta'); st.put({ key: `sermon:${sm.id}`, value: sm }); st.get('settings').onsuccess = (e) => { const v = e.target.result?.value ?? {}; st.put({ key: 'settings', value: { ...v, activeSermonId: sm.id, viewMode: 'sermon' } }); }; tx.oncomplete = () => { r.result.close(); res(); }; }; }), SERMON);
  await p.reload();
  await p.waitForSelector('[data-sermon-work]');
  const before = JSON.stringify(await meta(p, 'sermon:sp-test'));

  const sizes = [
    ['A4', 210, 297],
    ['B5', 176, 250],
    ['B5JIS', 182, 257],
    ['A5', 148, 210],
  ];
  const pdfs = {};
  for (const [paper, W, H] of sizes) {
    await check(`${paper} ${W}×${H}mm — 실제 PDF 용지·여백·쪽 나눔·빈 쪽 없음·쪽 번호`, async () => {
      const r = await printPdf(p, `paper-${paper}`, async () => {
        await p.click('.sp-preset[data-preset="normal"]');
        await p.selectOption('select[aria-label="용지"]', paper);
      });
      pdfs[paper] = r;
      assert(near(r.wmm, W) && near(r.hmm, H), `용지 ${r.wmm.toFixed(1)}×${r.hmm.toFixed(1)}`);
      assert(near(r.pv.wmm, W, 0.5) && r.pv.info.includes(`${W} × ${H}mm`), `미리보기 ${r.pv.wmm} · ${r.pv.info}`);
      const empty = r.text.map((t, i) => [i + 1, t.replace(/\d+\s*\/\s*\d+/g, '').trim().length]).filter(([, n]) => n === 0);
      assert(!empty.length, `빈 쪽 ${JSON.stringify(empty)}`);
      assert(r.text.every((t, i) => new RegExp(`(^|\\s)${i + 1}\\s*/\\s*${r.pages}(\\s|$)`).test(t)), '쪽 번호');
      // 여백: 본문 낱말은 왼쪽 22mm · 오른쪽 20mm · 위 22mm 안쪽 (쪽 번호는 아래 여백 상자)
      const body = r.words.filter((w) => !/^\d+$|^\/$/.test(w.t));
      const minX = Math.min(...body.map((w) => w.x0)) * PT, maxX = Math.max(...body.map((w) => w.x1)) * PT, minY = Math.min(...body.map((w) => w.y0)) * PT, maxY = Math.max(...body.map((w) => w.y1)) * PT;
      assert(minX >= 22 - 0.6 && maxX <= W - 20 + 0.6 && minY >= 22 - 1 && maxY <= H - 22 + 0.6, `여백 ${minX.toFixed(1)} ${(W - maxX).toFixed(1)} ${minY.toFixed(1)} ${(H - maxY).toFixed(1)}`);
      // 소제목이 쪽 끝에 홀로 남지 않음
      const orphan = r.text.map((t, i) => [i + 1, lastLine(t)]).filter(([, l]) => /^(서론|본론 \d|결론)( —|$)/.test(l));
      assert(!orphan.length, `쪽 끝 소제목 ${JSON.stringify(orphan)}`);
      // 실제 크기 미리보기에서 예상한 쪽 수와 같거나 1쪽 안쪽 차이
      const est = Number(r.pv.info.match(/예상 (\d+)쪽/)[1]);
      assert(Math.abs(est - r.pages) <= 1, `미리보기 ${est}쪽 · PDF ${r.pages}쪽`);
      run('pdftoppm', ['-png', '-r', '60', '-f', '1', '-l', '2', r.file, path.join(OUT, `${paper}`)]);
      return `${r.wmm.toFixed(1)}×${r.hmm.toFixed(1)}mm · ${r.pages}쪽 (미리보기 예상 ${est}) · 여백 좌 ${minX.toFixed(1)} 우 ${(W - maxX).toFixed(1)} 위 ${minY.toFixed(1)} 아래 ${(H - maxY).toFixed(1)}mm`;
    });
  }
  await check('한글·히브리어·헬라어가 PDF 에 글자로 (글꼴 포함) · 잘림 없음', async () => {
    const r = pdfs.A4;
    const all = r.text.join('\n');
    const fonts = r.fonts;
    assert(/[֐-׿]/.test(all) && /[Ͱ-Ͽἀ-῿]/.test(all) && all.includes('하나님이 세상을'), '글자 추출');
    assert(/Hebrew/i.test(fonts) && /Gentium/i.test(fonts), fonts);
    assert(all.includes('마지막 문장') && all.includes('본론 3'), '끝까지 인쇄');
    return fonts.split('\n').slice(2).map((l) => l.split(/\s+/)[0]).filter(Boolean).join(', ');
  });
  await check('편집 단추·연결선·연구 카드(기본) 인쇄 안 됨 · 제목·본문·날짜 표시', async () => {
    const all = pdfs.A4.text.join('\n');
    assert(!all.includes('[카드]') && !/강단 보기|저장됨|연구 노트/.test(all), '편집 UI·카드');
    assert(all.includes('[합성] 인쇄 검증 설교') && all.includes('요 3:16') && all.includes('2026-12-06'), '머리');
  });
  await check('프리셋: B5 강단용 (B5 JIS · 16pt · 180%) · 큰 글씨 (A4 · 20pt · 180% · 흑백)', async () => {
    const b5 = await printPdf(p, 'preset-pulpit-b5', () => p.click('.sp-preset[data-preset="pulpit-b5"]'));
    const lg = await printPdf(p, 'preset-large', () => p.click('.sp-preset[data-preset="large"]'));
    // ‘큰 글씨’ 는 고딕(sans) 프리셋 — 같은 글꼴의 12pt 기준과 비교한다 (낱말 상자 높이는 글꼴마다 위아래 여유가 달라
    // 글꼴이 다른 두 PDF 를 견주면 글자 크기가 아니라 글꼴 차이를 재게 된다. 예전에는 원고가 인쇄 글꼴을 따르지 않아 늘 명조였다)
    const a4sans = await printPdf(p, 'A4-sans-12pt', async () => { await p.click('.sp-preset[data-preset="normal"]'); await p.selectOption('select[aria-label="글꼴"]', 'sans'); });
    // 글자 높이로 크기 비교 (본문 낱말 상자 높이 중앙값)
    const med = (r) => { const hs = r.words.filter((w) => /하나님이/.test(w.t)).map((w) => w.y1 - w.y0).sort((a, b) => a - b); return hs[hs.length >> 1]; };
    const a4 = med(pdfs.A4), mb = med(b5), ml = med(lg), a4s = med(a4sans);
    assert(near(b5.wmm, 182) && near(b5.hmm, 257) && near(lg.wmm, 210) && near(lg.hmm, 297), '용지');
    const hasNotoSans = (r) => /NotoSansKR/i.test(r.fonts.replace(/[-\s]/g, ''));
    assert(hasNotoSans(lg) && hasNotoSans(a4sans) && !hasNotoSans(pdfs.A4), `원고가 고른 인쇄 글꼴을 따름 ${lg.fonts.split('\n').length}`);
    assert(near(mb / a4, 16 / 12, 0.08) && near(ml / a4s, 20 / 12, 0.1), `글자 크기 비 ${(mb / a4).toFixed(2)} · ${(ml / a4s).toFixed(2)}`);
    assert(lg.pages > pdfs.A4.pages && b5.pages > pdfs.A4.pages, `${pdfs.A4.pages} · ${b5.pages} · ${lg.pages}`);
    run('pdftoppm', ['-png', '-r', '60', '-f', '1', '-l', '1', b5.file, path.join(OUT, 'preset-pulpit-b5')]);
    run('pdftoppm', ['-png', '-r', '60', '-f', '1', '-l', '1', lg.file, path.join(OUT, 'preset-large')]);
    // 흑백: 큰 글씨 프리셋 첫 쪽 이미지에 색이 없어야
    const png = path.join(TMP, 'bw');
    run('pdftoppm', ['-png', '-r', '40', '-f', '1', '-l', '1', lg.file, png]);
    const python = process.platform === 'win32' ? 'python' : 'python3';
    const sat = run(python, ['-c', `import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGB');print(max(max(p)-min(p) for p in im.get_flattened_data()))`, fs.readdirSync(TMP).filter((f) => f.startsWith('bw') && f.endsWith('.png')).map((f) => path.join(TMP, f))[0]]).trim();
    assert(Number(sat) <= 12, `흑백 채도 ${sat}`);
    return `A4 ${pdfs.A4.pages}쪽 · B5 강단 ${b5.pages}쪽 · 큰 글씨 ${lg.pages}쪽 · 크기 비 ${(mb / a4).toFixed(2)}/${(ml / a4s).toFixed(2)} (큰 글씨는 같은 고딕 12pt 대비) · 흑백 채도 ${sat}`;
  });
  await check('가로 방향 · 여백 직접 지정 · 쪽 번호 끄기 · 제목/날짜 끄기 · 글꼴 바꾸기', async () => {
    const r = await printPdf(p, 'landscape-custom', async () => {
      await p.click('.sp-preset[data-preset="normal"]');
      await p.selectOption('select[aria-label="용지 방향"]', 'landscape');
      await p.fill('input[aria-label="왼쪽 여백 (mm)"]', '35');
      await p.uncheck('.sm-print-side .check:has-text("쪽 번호") input');
      await p.uncheck('.sm-print-side .check:has-text("제목") input');
      await p.uncheck('.sm-print-side .check:has-text("날짜") input');
      await p.selectOption('select[aria-label="글꼴"]', 'sans');
      assert(!(await p.locator('.sp-preset.on').count()) && (await p.locator('.sp-custom').count()) === 1, '사용자 지정 표시');
    });
    const all = r.text.join('\n');
    const minX = Math.min(...r.words.map((w) => w.x0)) * PT;
    assert(near(r.wmm, 297) && near(r.hmm, 210), `가로 ${r.wmm}×${r.hmm}`);
    assert(minX >= 35 - 0.6 && minX < 40, `왼쪽 여백 ${minX}`);
    assert(!/(^|\s)\d+\s*\/\s*\d+(\s|$)/m.test(all.replace(/\d+:\d+/g, '')) && !all.includes('[합성] 인쇄 검증 설교') && !all.includes('2026-12-06') && all.includes('요 3:16'), '표시 끄기');
    assert(/NotoSansKR/i.test(r.fonts.replace(/[-\s]/g, '')), r.fonts);
    return `297×210mm · ${r.pages}쪽 · 왼쪽 ${minX.toFixed(1)}mm · 본고딕`;
  });
  await check('마지막 인쇄 설정 기억 (다시 열기 · 새로고침 뒤에도)', async () => {
    await p.click('.sm-head button:has-text("인쇄")');
    await p.waitForSelector('.sm-print');
    const a = { paper: await p.inputValue('select[aria-label="용지"]'), orient: await p.inputValue('select[aria-label="용지 방향"]'), left: await p.inputValue('input[aria-label="왼쪽 여백 (mm)"]'), font: await p.inputValue('select[aria-label="글꼴"]') };
    await p.keyboard.press('Escape');
    await p.reload();
    await p.waitForSelector('[data-sermon-work]');
    await p.click('.sm-head button:has-text("인쇄")');
    await p.waitForSelector('.sm-print');
    const b = { paper: await p.inputValue('select[aria-label="용지"]'), orient: await p.inputValue('select[aria-label="용지 방향"]'), left: await p.inputValue('input[aria-label="왼쪽 여백 (mm)"]'), font: await p.inputValue('select[aria-label="글꼴"]') };
    await p.screenshot({ path: path.join(OUT, 'dialog-custom.png') });
    await p.click('.sp-preset[data-preset="pulpit-b5"]');
    await p.screenshot({ path: path.join(OUT, 'dialog-b5.png') });
    await p.keyboard.press('Escape');
    const want = JSON.stringify({ paper: 'A4', orient: 'landscape', left: '35', font: 'sans' });
    assert(JSON.stringify(a) === want && JSON.stringify(b) === want, `${JSON.stringify(a)} ${JSON.stringify(b)}`);
    return want;
  });
  await check('인쇄해도 설교 기록은 그대로 · 장 인쇄 @page 는 다시 그대로', async () => {
    const after = JSON.stringify(await meta(p, 'sermon:sp-test'));
    const pageStyle = await p.evaluate(() => ({ sermon: !!document.getElementById('sermon-page-style'), chapter: document.getElementById('page-style')?.textContent.includes('@top-right') }));
    assert(after === before && !pageStyle.sermon && pageStyle.chapter, JSON.stringify(pageStyle));
  });
  await check('콘솔 오류 없음', async () => { assert(errors.length === 0, errors.slice(0, 3).join(' | ')); return '0'; });
  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
