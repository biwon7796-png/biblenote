/* 원어 · 학술 음역 글꼴 적용 검증 — 실제 브라우저 · 실제 PDF
 *
 * 무엇을 확인하나: 글자마다 실제로 그려진 글꼴(Chrome DevTools Protocol, CSS.getPlatformFontsForNode)
 *  - 히브리어 글꼴(Noto Serif Hebrew)은 히브리어가 들어 있는 문단에서만 쓰인다 (예전 결함: 공백 · 라틴 · 음역 글자까지 맡음)
 *  - 헬라어 · 학술 음역의 라틴 확장 글자(ā ē ḥ ṭ ṣ š ś ḏ ḵ ĕ ə …)는 Gentium Book Plus 가 그린다
 *  - 연구 노트 편집기 · 주석 모드 · 설교 원고 · 강단 보기(밝은/어두운 지면) · 휴대폰 · 연구 노트 인쇄 · 설교 인쇄(A4 · B5 ISO · B5 JIS · A5)
 *  - 저장된 글자(NFC · NFD)는 바꾸지 않는다
 * 시각 품질은 이 시험만으로 PASS 하지 않는다 — docs/screenshots/fonts 의 화면 · PDF 확대 이미지를 사람이 확인한다.
 * 시험 자료는 합성 (‘[합성]’ 표시).
 * 사용: BASE_PATH=/biblenote/ npx vite build && vite preview → APP_URL=… node tests/orig-fonts.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output/orig-fonts');
const OUT = path.join(__dirname, '../docs/screenshots/fonts');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('orig-fonts.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (orig-fonts.cjs:${at})` : ''}`);
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `fail-${results.length}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m);
};

// ── 검증 글자 (Captain 지정) ──
const SAMPLES = ['בְּרֵאשִׁית', 'אֱלֹהִים', 'ἐν ἀρχῇ', 'λόγος', 'bərēʾšît', 'bārāʾ', 'ʾĕlōhîm', 'archē', 'ā ē ī ō ū', 'ḥ ṭ ṣ š ś', 'ʾ ʿ ḏ ḵ'];
const NFD = ['bārāʾ ʾĕlōhîm archē'.normalize('NFD'), 'ḥ ṭ ṣ š ś ḏ ḵ'.normalize('NFD'), 'ἐν ἀρχῇ λόγος'.normalize('NFD')];
const MIXED = '[합성] 혼합: 태초에 בְּרֵאשִׁית (bərēʾšît) 하나님 אֱלֹהִים (ʾĕlōhîm) — 요한 ἐν ἀρχῇ ἦν ὁ λόγος (en archē)';
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const RICH =
  `<h2 dir="auto">[합성] 원어 제목 בְּרֵאשִׁית · λόγος · bārāʾ</h2>` +
  SAMPLES.map((t) => `<p dir="auto">${esc(t)}</p>`).join('') +
  NFD.map((t) => `<p dir="auto">${esc(t)}</p>`).join('') +
  `<p dir="auto">${esc(MIXED)}</p>` +
  `<blockquote><p dir="auto">[합성] 인용 ἐν ἀρχῇ · ʾĕlōhîm · אֱלֹהִים</p></blockquote>` +
  `<div class="rt-table"><table><tbody><tr><th><p dir="auto">원문</p></th><th><p dir="auto">음역</p></th></tr>` +
  `<tr><td><p dir="auto">בְּרֵאשִׁית</p></td><td><p dir="auto">bərēʾšît</p></td></tr>` +
  `<tr><td><p dir="auto">ἐν ἀρχῇ</p></td><td><p dir="auto">ḥ ṭ ṣ š ś ḏ ḵ</p></td></tr></tbody></table></div>`;
const NOW = '2026-12-01T00:00:00.000Z';
const NOTE = { id: 'of-1', translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, title: '[합성] 원어 글꼴 검증', body: SAMPLES.join(' '), rich: RICH, order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], tags: ['합성'] };
const SERMON = { id: 'of-s', translationId: 'krv', title: '[합성] 원어 글꼴 설교', mainRefs: [{ book: 'GEN', chapter: 1, verse: 1 }], relatedRefs: [], date: '2026-12-06', service: '주일예배', audience: '', status: 'draft', favorite: false, tags: [], message: '', materials: [], outline: [], manuscript: { rich: RICH, body: SAMPLES.join(' ') }, pace: 280, pulpit: { block: 0, fontSize: 30, lineHeight: 1.8, dark: false }, createdAt: NOW, updatedAt: NOW };

const isHeb = (c) => /[֐-׿יִ-ﭏ]/.test(c);
const isGrk = (c) => /[Ͱ-Ͽἀ-῿]/.test(c);
const isTr = (c) => /[Ā-ɏəḀ-ỿ]/.test(c);

/** 요소 하나의 글자를 실제로 그린 글꼴 목록 (CDP) */
async function fontsOf(cdp, p, sel, i) {
  const { result } = await cdp.send('Runtime.evaluate', { expression: `document.querySelectorAll(${JSON.stringify(sel)})[${i}]` });
  const { nodeId } = await cdp.send('DOM.requestNode', { objectId: result.objectId });
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
  return fonts;
}
/** Playwright 전용 선택자(:text-is 등)로 찾은 요소에 표시를 달아 일반 CSS 선택자로 */
let marks = 0;
async function mark(p, loc) {
  const id = `a${++marks}`;
  await p.locator(loc).first().evaluate((e, id) => e.setAttribute('data-audit', id), id);
  return `[data-audit="${id}"]`;
}
/** 보기 하나(sel 안의 p · td · h · blockquote)의 글자별 글꼴 판정 */
async function audit(p, scope) {
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  await cdp.send('DOM.getDocument', { depth: -1 });
  await p.evaluate(() => document.fonts.ready);
  const sel = `${scope} h2, ${scope} p`;
  const texts = await p.$$eval(sel, (els) => els.map((e) => e.textContent));
  const bad = [];
  const rows = [];
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    if (!t.trim()) continue;
    const fonts = await fontsOf(cdp, p, sel, i);
    const by = (re) => fonts.filter((f) => re.test(f.familyName)).reduce((n, f) => n + f.glyphCount, 0);
    const heb = by(/Hebrew/);
    const gen = by(/Gentium/);
    const chars = [...t];
    const nH = chars.filter(isHeb).length;
    const nGT = chars.filter((c) => isGrk(c) || isTr(c)).length;
    const nfd = t !== t.normalize('NFC');
    rows.push({ t: t.slice(0, 40), fonts: fonts.map((f) => `${f.familyName}:${f.glyphCount}`).join(' ') });
    if (!nH && heb) bad.push(`히브리어 없는 글에 Hebrew 글꼴 ${heb}: ${t.slice(0, 30)}`);
    if (nH && !heb) bad.push(`히브리어에 Hebrew 글꼴 없음: ${t.slice(0, 30)}`);
    // 미리 합친 글자(NFC)는 헬라어 · 음역 글자 수만큼 Gentium 이 그린다 (NFD 결합 부호는 기기 글꼴 — 아래 별도 기록)
    if (!nfd && gen < nGT) bad.push(`헬라어·음역 ${nGT}자 중 Gentium ${gen}: ${t.slice(0, 30)} [${fonts.map((f) => f.familyName + ':' + f.glyphCount).join(' ')}]`);
  }
  await cdp.detach();
  return { bad, rows, n: rows.length };
}

const put = (p, note, sermon) =>
  p.evaluate(
    ([n, s]) =>
      new Promise((res) => {
        const r = indexedDB.open('bible-study-notes');
        r.onsuccess = () => {
          const tx = r.result.transaction(['studyNotes', 'meta'], 'readwrite');
          tx.objectStore('studyNotes').put(n);
          tx.objectStore('meta').put({ key: `sermon:${s.id}`, value: s });
          tx.oncomplete = () => (r.result.close(), res());
        };
      }),
    [note, sermon],
  );
const stored = (p) =>
  p.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('bible-study-notes');
        r.onsuccess = () => {
          const tx = r.result.transaction(['studyNotes', 'meta']);
          const out = {};
          tx.objectStore('studyNotes').get('of-1').onsuccess = (e) => (out.note = e.target.result);
          tx.objectStore('meta').get('sermon:of-s').onsuccess = (e) => (out.sermon = e.target.result?.value);
          tx.oncomplete = () => (r.result.close(), res(out));
        };
      }),
  );
/** PDF 첫 쪽 일부를 크게 — 사람이 볼 확대 이미지 */
const zoom = (file, name, y = 0) => execFileSync('pdftoppm', ['-png', '-r', '220', '-f', '1', '-l', '1', '-singlefile', file, path.join(OUT, name)]);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  ctx.setDefaultTimeout(20000);
  const p = await ctx.newPage();
  global.cur = p;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('dialog', (d) => d.dismiss());
  await p.goto(URL);
  await p.waitForSelector('.verse');
  await put(p, NOTE, SERMON);
  await p.reload();
  await p.waitForSelector('.verse');
  if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
  const ED = `.study-entry:has(input[value="${NOTE.title}"]) .study-body`;
  await p.waitForSelector(ED);

  await check('연구 노트 편집기 — 히브리어 글꼴은 히브리어 문단에만 · 헬라어 · 음역 글자는 Gentium (제목 · 문단 · 혼합 · 인용 · 표)', async () => {
    const r = await audit(p, ED);
    fs.writeFileSync(path.join(TMP, 'editor-fonts.json'), JSON.stringify(r.rows, null, 1));
    await p.locator(`.study-entry:has(input[value="${NOTE.title}"])`).screenshot({ path: path.join(OUT, 'study-editor.png') });
    assert(!r.bad.length, r.bad.slice(0, 3).join(' | '));
    return `${r.n}개 문단 · 표 칸`;
  });

  await check('NFD(결합 문자) 문단 — 히브리어 글꼴 없음 · 기록 · 화면 확대 이미지', async () => {
    const r = await audit(p, ED);
    const nfd = r.rows.filter((x) => NFD.some((t) => t.startsWith(x.t.slice(0, 10)) && x.t !== x.t.normalize('NFC')));
    fs.writeFileSync(path.join(TMP, 'nfd-fonts.json'), JSON.stringify(nfd, null, 1));
    assert(nfd.length === NFD.length && nfd.every((x) => !/Hebrew/.test(x.fonts)), JSON.stringify(nfd));
    const el = p.locator(`${ED} p`).filter({ hasText: NFD[0].slice(0, 3) }).first();
    await el.screenshot({ path: path.join(OUT, 'nfd-latin.png') });
    await p.locator(`${ED} p`).filter({ hasText: NFD[2].slice(0, 2) }).first().screenshot({ path: path.join(OUT, 'nfd-greek.png') });
    return nfd.map((x) => x.fonts).join(' / ');
  });

  await check('주석 모드 — 같은 글꼴 규칙', async () => {
    await p.click('.mode-btn[data-mode="annotate"]');
    if (await p.locator('[data-testid="ws-toggle"]:has-text("인라인 보기")').count()) await p.click('[data-testid="ws-toggle"]'); // 연구 작업실(기본) → 기존 인라인 주석
    await p.waitForSelector('.annot');
    await p.click('.mode-extra:has-text("모두 펼치기")').catch(() => {});
    const loc = `.annot:has(.annot-title:text-is("${NOTE.title}")) .annot-body .rt`;
    await p.waitForSelector(loc);
    const scope = await mark(p, loc);
    const r = await audit(p, scope);
    await p.locator(scope).screenshot({ path: path.join(OUT, 'annotate.png') });
    await p.click('.mode-btn[data-mode="read"]');
    assert(!r.bad.length, r.bad.slice(0, 3).join(' | '));
    return `${r.n}개`;
  });

  await check('연구 노트 인쇄(PDF A4) — 원어 글꼴 내장 · 글자 보존', async () => {
    await p.click('button[aria-label="출력"]'); await p.selectOption('[aria-label="출력 디자인"]', 'classic');
    await p.waitForSelector('.pp-sheet');
    await p.waitForSelector('#print-root .pd', { state: 'attached' });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(500);
    await p.emulateMedia({ media: 'print' });
    const r = await audit(p, '#print-root .pd .rt');
    const file = path.join(TMP, 'study-A4.pdf');
    await p.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
    await p.emulateMedia({ media: 'screen' });
    await p.click('.pdlg-title button');
    await p.waitForSelector('.pp-sheet', { state: 'detached' });
    const fonts = execFileSync('pdffonts', [file]).toString();
    const txt = execFileSync('pdftotext', [file, '-']).toString().normalize('NFC');
    assert(!r.bad.length, r.bad.slice(0, 3).join(' | '));
    assert(/Hebrew/.test(fonts) && /Gentium/.test(fonts), fonts);
    for (const t of ['λόγος', 'bārāʾ', 'archē', 'ʾĕlōhîm']) assert(txt.includes(t), `PDF 글자 ${t}`);
    return `${r.n}개 · 글꼴 ${[...new Set(fonts.split('\n').slice(2).map((l) => l.split(/\s+/)[0].replace(/^[A-Z]{6}\+/, '')).filter(Boolean))].join(', ')}`;
  });

  await check('설교 원고 편집기 — 같은 글꼴 규칙', async () => {
    await p.click('.mode-btn[data-mode="sermon"]');
    await p.click(`.sm-item[data-sermon="${SERMON.id}"] .sm-item-main`);
    await p.waitForSelector('[data-sermon-work]');
    await p.click('.sm-tab[data-tab="manuscript"]');
    const SM = '.sm-ms-scroll .ProseMirror';
    await p.waitForSelector(SM);
    const r = await audit(p, SM);
    assert(!r.bad.length, r.bad.slice(0, 3).join(' | '));
    return `${r.n}개`;
  });

  await check('강단 보기 — 밝은 지면 · 어두운 지면', async () => {
    await p.click('.sm-head button:has-text("강단 보기")');
    await p.waitForSelector('.pulpit .pl-text');
    const a = await audit(p, '.pulpit .pl-text');
    await p.screenshot({ path: path.join(OUT, 'pulpit-light.png') });
    await p.click('.pulpit .pl-btn:has-text("어두운 지면")');
    await p.waitForSelector('.pulpit.dark');
    const b = await audit(p, '.pulpit.dark .pl-text');
    await p.screenshot({ path: path.join(OUT, 'pulpit-dark.png') });
    await p.click('.pulpit .pl-btn:has-text("밝은 지면")');
    await p.click('.pulpit button[aria-label="강단 보기 닫기"]');
    assert(!a.bad.length && !b.bad.length, [...a.bad, ...b.bad].slice(0, 3).join(' | '));
    return `${a.n}개 × 2`;
  });

  await check('설교 인쇄 — A4 · B5 ISO · B5 JIS · A5 실제 PDF: 화면과 같은 글꼴 순서 · 고른 인쇄 글꼴이 원고에 적용 · 글자 보존 · 용지 안', async () => {
    const out = [];
    for (const [paper, W] of [['A4', 210], ['B5', 176], ['B5JIS', 182], ['A5', 148]]) {
      await p.click('.sm-head button:has-text("인쇄")');
      await p.waitForSelector('.sm-print');
      await p.click('.sp-preset[data-preset="normal"]');
      await p.selectOption('select[aria-label="용지"]', paper);
      await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
      await p.click('.sm-print-side button:has-text("인쇄 · PDF 저장")');
      await p.waitForFunction(() => window.__printed === 1);
      await p.evaluate(() => document.fonts.ready);
      await p.emulateMedia({ media: 'print' });
      const r = await audit(p, '#print-root .sp-ms');
      const fam = await p.evaluate(() => [getComputedStyle(document.querySelector('#print-root .sp')).fontFamily, getComputedStyle(document.querySelector('#print-root .sp-ms')).fontFamily]);
      const file = path.join(TMP, `sermon-${paper}.pdf`);
      await p.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
      await p.emulateMedia({ media: 'screen' });
      await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
      await p.waitForFunction(() => !document.querySelector('#print-root .sp'));
      const bbox = execFileSync('pdftotext', ['-bbox', file, '-']).toString();
      const maxX = Math.max(...[...bbox.matchAll(/xMax="([\d.]+)"/g)].map((m) => +m[1])) * 25.4 / 72;
      const txt = execFileSync('pdftotext', [file, '-']).toString().normalize('NFC');
      const fonts = execFileSync('pdffonts', [file]).toString();
      const miss = ['λόγος', 'ἐν ἀρχῇ', 'bārāʾ', 'archē', 'ʾĕlōhîm', 'ḥ ṭ ṣ š ś'].filter((t) => !txt.includes(t));
      const hebOk = [...'בְּרֵאשִׁית'].every((c) => txt.includes(c));
      out.push({ paper, bad: r.bad, right: +(W - maxX).toFixed(1), miss, hebOk, sameStack: fam[0] === fam[1] && /^"Noto Serif Hebrew", "Gentium Book Plus"/.test(fam[0]), fonts: /Hebrew/.test(fonts) && /Gentium/.test(fonts) });
      zoom(file, `pdf-${paper}`);
    }
    fs.writeFileSync(path.join(TMP, 'sermon-pdf.json'), JSON.stringify(out, null, 1));
    for (const o of out) assert(!o.bad.length && o.right >= 10 && !o.miss.length && o.hebOk && o.sameStack && o.fonts, JSON.stringify(o).slice(0, 300));
    return out.map((o) => `${o.paper} 여백 ${o.right}mm`).join(' · ');
  });

  await check('저장된 글자 그대로 (NFC · NFD 모두 — 보기 · 인쇄만으로 바뀌지 않음)', async () => {
    const s = await stored(p);
    assert(s.note.rich === RICH && s.sermon.manuscript.rich === RICH, 'rich changed');
    for (const t of NFD) assert(s.note.rich.includes(t) && s.sermon.manuscript.rich.includes(t), 'NFD normalized');
    return 'NFD 3문단 그대로';
  });

  await check('휴대폰(iPhone 13) 연구 노트 — 같은 글꼴 규칙 · 화면 넘침 없음', async () => {
    const mc = await browser.newContext({ ...devices['iPhone 13'] });
    const mp = await mc.newPage();
    global.cur = mp;
    mp.on('pageerror', (e) => errors.push(e.message));
    await mp.goto(URL);
    await mp.waitForSelector('.verse');
    await put(mp, NOTE, SERMON);
    await mp.reload();
    await mp.waitForSelector('.verse');
    await mp.tap('button[aria-label="연구 노트"]');
    const scope = ED;
    await mp.waitForSelector(scope);
    const r = await audit(mp, scope);
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await mp.screenshot({ path: path.join(OUT, 'mobile-study.png') });
    await mc.close();
    global.cur = p;
    assert(!r.bad.length && over <= 0, JSON.stringify({ bad: r.bad.slice(0, 2), over }));
    return `${r.n}개 · 넘침 ${over}`;
  });

  await check('오프라인 — 원어 · 음역 글꼴 파일이 사전 캐시에 있어 끊긴 뒤에도 같은 글꼴', async () => {
    await p.evaluate(async () => { await navigator.serviceWorker.ready; });
    if (!(await p.evaluate(() => !!navigator.serviceWorker.controller))) {
      await p.reload();
      await p.waitForSelector('.verse');
    }
    await ctx.setOffline(true);
    await p.reload();
    await p.waitForSelector('.verse');
    await p.click('.mode-btn[data-mode="read"]').catch(() => {});
    if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
    await p.waitForSelector(ED);
    const r = await audit(p, ED);
    const loaded = await p.evaluate(() => [...document.fonts].filter((f) => /Hebrew|Gentium/.test(f.family) && f.status === 'loaded').length);
    await ctx.setOffline(false);
    assert(!r.bad.length && loaded >= 3, JSON.stringify({ bad: r.bad.slice(0, 2), loaded }));
    return `불러온 원어 글꼴 면 ${loaded}개`;
  });

  await check('콘솔 오류 없음', async () => assert(!errors.length, errors.slice(0, 3).join(' | ')));

  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length} 통과`);
  process.exit(ok === results.length ? 0 : 1);
})();
