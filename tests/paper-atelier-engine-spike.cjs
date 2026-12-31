/* Isolated feasibility proof for the existing Paper Atelier page engine. No app data writes. */
const { chromium } = (() => { try { return require('playwright'); } catch { return require('../../BibleNote-Cloud/node_modules/playwright'); } })();
const { preview } = require('vite');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const ENGINE = 'F:/Jude Lee OS/03_WORKING/JUDE_STUDIO_FINAL_PUBLISHING_RELEASE_01/src/dist';
const OUT = path.resolve(__dirname, '../docs/editorial-candidate');
const engineFiles = ['editorial-model.js', 'editorial-layout.js', 'editorial-render.js', 'editorial.css'];
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const sourceHashes = Object.fromEntries(engineFiles.map((name) => [name, sha(path.join(ENGINE, name))]));
(async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 4176, strictPort: true } });
  const browser = await chromium.launch();
  const result = [];
  try {
    for (const [paper, preset, mm] of [['A5', 'A5', [148, 210]], ['B5', 'iso-b5', [176, 250]]]) {
      const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
      await page.goto('http://127.0.0.1:4176/');
      await page.waitForSelector('.chapter .verse');
      const verses = await page.locator('.chapter .verse').evaluateAll((nodes) => nodes.map((n) => ({ number: Number(n.dataset.verse), text: n.querySelector('.vt')?.textContent || '' })));
      await page.addStyleTag({ content: fs.readFileSync(path.join(ENGINE, 'editorial.css'), 'utf8') });
      await page.addStyleTag({ content: `@page { size: ${mm[0]}mm ${mm[1]}mm; margin: 0; } #edPrint { display:block; } #edPrint .ed-page { --ed-paper:#FCFDFD; --ed-body:#16202A; --ed-title:#1B4965; --ed-sub:#526373; --ed-accent:#1B4965; --ed-orn:#1B4965; --ed-quote:#E8F1F6; --ed-rule:#CFDCE4; }` });
      for (const file of ['editorial-model.js', 'editorial-layout.js', 'editorial-render.js']) await page.addScriptTag({ content: fs.readFileSync(path.join(ENGINE, file), 'utf8') });
      const proof = await page.evaluate(async ({ verses, preset }) => {
        document.body.replaceChildren();
        document.body.classList.add('ed-printing');
        document.getElementById('page-style')?.remove();
        const host = document.createElement('main');
        host.id = 'edPrint';
        document.body.append(host);
        const model = globalThis.NBEdModel;
        const doc = model.newDoc({ title: '창세기 1장', range: '창세기 1:1–31', preset, binding: 'simplex' });
        doc.numbering.chapterRecto = false;
        doc.blocks.push({ id: 'chapter-1', type: 'chapter', title: '창세기 1장', breakBefore: false, compact: true });
        verses.forEach((v) => doc.blocks.push({ id: `v-${v.number}`, type: 'scripture', reference: String(v.number), text: v.text }));
        doc.blocks.push({ id: 'research', type: 'h2', text: '핵심 연구' });
        doc.blocks.push({ id: 'research-p', type: 'para', text: 'בְּרֵאשִׁית · Ἐν ἀρχῇ · 한글 혼용. ' + '장문 연구 문단 '.repeat(160) + '[^source-1]' });
        doc.footnotes['source-1'] = { text: '합성 출처 · QA 검증용 · PDF 12쪽' };
        const errors = model.validate(doc);
        if (errors.length) throw Error(errors.join('; '));
        const rendered = await globalThis.NBEdRender.render(doc, host);
        return { pages: rendered.pageCount, warnings: rendered.warnings, footnotes: host.querySelectorAll('.ed-notes .ed-note').length, verseCount: verses.length, missingVerses: verses.filter((v) => !host.textContent.includes(v.text)).map((v) => v.number), text: host.textContent.slice(0, 90) };
      }, { verses, preset });
      assert(proof.pages >= 2 && proof.verseCount === 31 && proof.missingVerses.length === 0 && proof.footnotes === 1, JSON.stringify(proof));
      await page.screenshot({ path: path.join(OUT, `paper-atelier-${paper.toLowerCase()}-proof.png`) });
      await page.locator('#edPrint .ed-page').last().screenshot({ path: path.join(OUT, `paper-atelier-${paper.toLowerCase()}-footnote.png`) });
      const pdf = path.join(OUT, `paper-atelier-${paper.toLowerCase()}-proof.pdf`);
      await page.pdf({ path: pdf, printBackground: true, preferCSSPageSize: true });
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const parsed = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdf)) }).promise;
      const first = (await parsed.getPage(1)).getViewport({ scale: 1 });
      const measured = [first.width, first.height].map((pt) => Math.round(pt * 25.4 / 72));
      assert.deepEqual(measured, mm);
      assert.equal(parsed.numPages, proof.pages);
      let extracted = '';
      for (let i = 1; i <= parsed.numPages; i++) extracted += (await (await parsed.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ');
      const compact = extracted.replace(/\s+/gu, '');
      assert(compact.includes('합성출처') && compact.includes('Ἐνἀρχῇ'));
      result.push({ paper, sizeMm: mm, ...proof, pdf, rtlExtract: [...compact].filter((c) => /[\u0590-\u05ff\u0370-\u03ff\u1f00-\u1fff]/u.test(c)).join('') });
      await page.close();
    }
  } finally { await browser.close(); server.httpServer.close(); }
  assert(engineFiles.every((name) => sha(path.join(ENGINE, name)) === sourceHashes[name]));
  fs.writeFileSync(path.join(OUT, 'paper-atelier-engine-spike.json'), JSON.stringify({ source: ENGINE, sourceHashes, results: result }, null, 2));
  console.log(JSON.stringify(result.map(({ paper, pages, footnotes, warnings }) => ({ paper, pages, footnotes, warnings: warnings.length }))));
})().catch((e) => { console.error(e); process.exitCode = 1; });
