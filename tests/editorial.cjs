/* BN-UNIFIED-EDITORIAL-RENDERER-01 candidate proof. Synthetic note only. */
const { chromium } = (() => {
  try { return require(process.env.PLAYWRIGHT_MODULE || 'playwright'); }
  catch { return require('../../BibleNote-Cloud/node_modules/playwright'); }
})();
const { preview } = require('vite');
const fs = require('node:fs');
const PORT = Number(process.env.PORT || 4174);
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const OUT = path.resolve(__dirname, process.env.EDITORIAL_OUT || '../docs/pa-app-output/editorial');
fs.mkdirSync(OUT, { recursive: true });
const sha = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const input = path.resolve(__dirname, '../data-src/krv/ko_krv.json');
const before = sha(input);
const report = { task: 'BN-UNIFIED-EDITORIAL-RENDERER-01', checks: [], sourceSha256: before, samples: [] };
const designSpec = path.resolve(__dirname, '../../../Jude Studio Asset Library/08_PUBLISHING/JS-PUB-061/design-spec.json');
report.asset = { id: 'JS-PUB-061', legacyId: 'PA-BS-18', sha256: sha(designSpec), source: designSpec };
const check = (name, ok, detail = '') => { report.checks.push({ name, ok, detail }); assert(ok, `${name}: ${detail}`); };
const shot = async (page, name) => { await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: false }); report.samples.push(name + '.png'); };

(async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: PORT, strictPort: true } });
  const browser = await chromium.launch();
  try {
    for (const [name, viewport] of Object.entries({ desktop: { width: 1440, height: 900 }, tablet: { width: 820, height: 1180 }, mobile: { width: 390, height: 844 } })) {
      const context = await browser.newContext({ viewport, colorScheme: name === 'tablet' ? 'dark' : 'light' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${PORT}/`);
      await page.waitForSelector('.chapter .verse');
      await page.evaluate(() => document.fonts.ready);
      const verseCount = await page.locator('.chapter .verse').count();
      check(`${name} reading chapter complete`, verseCount === 31, `Genesis 1: ${verseCount} verses`);
      check(`${name} no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      check(`${name} PA-BS-18 default`, await page.locator('.chapter[data-editorial-design="PA-BS-18"]').count() === 1);
      if (name === 'tablet') check('dark preference keeps PA-BS-18 paper readable', await page.locator('.chapter').evaluate((el) => {
        const style = getComputedStyle(el);
        return style.backgroundColor === 'rgb(252, 253, 253)' && style.color === 'rgb(22, 32, 42)';
      }));
      await shot(page, `${name}-reading-pa-bs-18`);
      if (name === 'desktop') {
        await page.evaluate(() => new Promise((done) => {
          const req = indexedDB.open('bible-study-notes');
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction('studyNotes', 'readwrite');
            const now = new Date().toISOString();
            tx.objectStore('studyNotes').put({ id: 'editorial-proof', translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', title: '창조 본문 연구', body: '긴 연구 본문 '.repeat(140), rich: '<h2>핵심 연구</h2><p>בְּרֵאשִׁית · Ἐν ἀρχῇ · 한글 혼용</p><blockquote>연구 인용문</blockquote><h2>더 깊은 연구</h2><p>' + '장문 연구 문단 '.repeat(180) + '</p>', order: 1, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], sources: [{ resourceId: 'synthetic', title: '합성 연구 자료', author: 'QA', page: 12, text: '테스트 발췌', at: now }], createdAt: now, updatedAt: now });
            tx.oncomplete = () => { db.close(); done(); };
          };
        }));
        await page.reload();
        await page.waitForSelector('.chapter .verse');
        await page.click('[data-mode="study"]');
        await page.waitForSelector('.chapter[data-editorial-profile="commentary"]');
        check('commentary preserves verse links', await page.locator('#v1 .vbadge').count() > 0);
        check('commentary preserves note editor', await page.locator('.rx-item').count() > 0);
        await page.locator('.rx-item').first().click();
        await page.waitForSelector('.rx-editor .rt');
        await shot(page, 'desktop-research-pa-bs-18');
        await page.click('[data-mode="annotate"]');
        await page.waitForSelector('.chapter.mode-annotate[data-editorial-profile="commentary"]');
        if (await page.getByRole('button', { name: '인라인 보기' }).count()) await page.getByRole('button', { name: '인라인 보기' }).click();
        await page.getByRole('button', { name: '모두 펼치기' }).click();
        check('commentary inline note retained', await page.getByText('핵심 연구', { exact: true }).count() > 0);
        await shot(page, 'desktop-commentary-pa-bs-18');
        await page.click('[aria-label="설정"]');
        await page.locator('.editorial-setting').nth(1).locator('select').selectOption('classic');
        await page.click('.sheet-head [aria-label="닫기"]');
        check('commentary design independent', await page.locator('.chapter[data-editorial-design="classic"]').count() === 1);
        await shot(page, 'desktop-commentary-classic-before-after');
        await page.click('[data-mode="read"]');
        check('reading design retained', await page.locator('.chapter[data-editorial-design="PA-BS-18"]').count() === 1);
        await page.click('[aria-label="출력"]');
        await page.waitForSelector('.print-dialog');
        check('print inherits reading design', await page.locator('.print-dialog [aria-label="출력 디자인"]').inputValue() === 'PA-BS-18');
        await page.waitForSelector('.bn-pa-scroll[data-ready="true"]', { timeout: 30000 });
        check('original engine preview is paginated', await page.locator('.bn-pa-preview .ed-page').count() > 0);
        check('screen and publication palette consistent', await page.evaluate(() => {
          const screen = getComputedStyle(document.querySelector('.chapter'));
          const print = getComputedStyle(document.querySelector('.bn-pa-preview .ed-page'));
          return screen.backgroundColor === print.backgroundColor && screen.color === print.color;
        }));
        await page.evaluate(() => { window.print = () => {}; });
        for (const paper of ['A5', 'B5']) {
          await page.getByRole('button', { name: paper, exact: true }).click();
          await page.waitForSelector('.bn-pa-scroll[data-ready="true"]', { timeout: 30000 });
          await page.locator('.print-dialog input[type="checkbox"]').last().check();
          await page.waitForSelector('.bn-pa-scroll[data-ready="true"]', { timeout: 30000 });
          await page.evaluate(() => document.fonts.ready);
          check(`${paper} page footnote in preview`, await page.locator('.bn-pa-preview .ed-notes .ed-note').count() > 0);
          await shot(page, `publication-${paper.toLowerCase()}-preview`);
          const file = `${paper.toLowerCase()}-pa-bs-18.pdf`;
          await page.getByRole('button', { name: '인쇄 · PDF 저장' }).click();
          await page.waitForSelector('body.ed-printing #edPrint .ed-page', { state: 'attached' });
          check(`${paper} output uses original printPages`, await page.locator('#edPrint .ed-page').count() === await page.locator('.bn-pa-preview .ed-page').count());
          await page.pdf({ path: path.join(OUT, file), printBackground: true, preferCSSPageSize: true });
          await page.evaluate(() => dispatchEvent(new Event('afterprint')));
          report.samples.push(file);
        }
        await page.locator('.print-dialog input[name="range"]').last().check();
        await page.locator('.range-pick select').first().selectOption('2');
        await page.locator('.range-pick select').last().selectOption('3');
        await page.waitForSelector('.bn-pa-scroll[data-ready="true"]', { timeout: 30000 });
        check('selected verse range excludes unrelated research and sources', !(await page.locator('.bn-pa-preview').innerText()).includes('합성 연구 자료'));
        await page.click('.pdlg-title [aria-label="닫기"]');
        await page.click('[aria-label="설정"]');
        await page.locator('.editorial-setting').first().locator('select').selectOption('classic');
        await page.click('.sheet-head [aria-label="닫기"]');
        await shot(page, 'desktop-reading-classic-before-after');
      } else {
        await page.click('[data-mode="annotate"]');
        await page.waitForSelector('.chapter[data-editorial-profile="commentary"]');
        await shot(page, `${name}-commentary-pa-bs-18`);
      }
      check(`${name} runtime errors`, errors.length === 0, errors.join('; '));
      await context.close();
    }
    check('KRV source unchanged', sha(input) === before);
    check('PA-BS-18 original unchanged', sha(designSpec) === report.asset.sha256);
    check('no Supabase migrations changed', execFileSync('git', ['diff', '--name-only', '--', 'supabase/migrations'], { encoding: 'utf8' }).trim() === '');
    check('authentication and sync implementation unchanged', execFileSync('git', ['diff', '--name-only', '--', 'src/sync'], { encoding: 'utf8' }).trim() === '');
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    for (const [paper, expected] of [['a5', [148, 210]], ['b5', [176, 250]]]) {
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(OUT, `${paper}-pa-bs-18.pdf`))) }).promise;
      const first = await pdf.getPage(1);
      const box = first.getViewport({ scale: 1 });
      const actual = [box.width, box.height].map((pt) => Math.round(pt * 25.4 / 72));
      check(`${paper.toUpperCase()} PDF dimensions`, JSON.stringify(actual) === JSON.stringify(expected), JSON.stringify(actual));
      let content = '';
      for (let i = 1; i <= pdf.numPages; i++) content += (await (await pdf.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ');
      const compact = content.replace(/\s+/gu, '');
      check(`${paper.toUpperCase()} scripture, study and sources`, compact.includes('창세기') && compact.includes('창조본문연구') && compact.includes('핵심연구') && compact.includes('더깊은연구') && compact.includes('합성연구자료'), `${pdf.numPages} pages`);
      const foreign = [...compact].filter((c) => /[\u0370-\u03ff\u1f00-\u1fff\u0590-\u05ff]/u.test(c)).join('');
      const hebrewLetters = [...'בראשית'];
      check(`${paper.toUpperCase()} Greek and Hebrew glyphs preserved`, foreign.includes('Ἐνἀρχῇ') && hebrewLetters.every((c) => foreign.includes(c)), foreign.slice(0, 150));
      report.pdfRtlExtraction = 'Hebrew glyphs present; PDF text extraction returns visual RTL order. Logical-order copy/paste requires separate review.';
      report[`${paper}Pages`] = pdf.numPages;
    }
  } finally {
    await browser.close();
    server.httpServer.close();
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  }
  console.log(JSON.stringify({ passed: report.checks.length, samples: report.samples.length, out: OUT }));
})().catch((e) => { console.error(e); process.exitCode = 1; });
