/* PA-APP-OUTPUT-ENGINE-INTEGRATION-01 — 실제 출력 대화상자 → Paper Atelier 원본 엔진 → 미리보기 = PDF 검증.
   합성 자료만 쓴다. 산출물: docs/pa-app-output/. 실행: npm run build && node tests/pa-output.cjs */
const { chromium } = (() => { try { return require(process.env.PLAYWRIGHT_MODULE || 'playwright'); } catch { return require('../../BibleNote-Cloud/node_modules/playwright'); } })();
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fx = require('./pa-fixture.cjs');
const ROOT = path.resolve(__dirname, '..'), OUT = process.env.PA_OUT || path.join(ROOT, 'docs/pa-app-output');
const ENGINE = process.env.PA_ENGINE || 'F:/Jude Lee OS/03_WORKING/JUDE_STUDIO_FINAL_PUBLISHING_RELEASE_01/src/dist';
const PORT = Number(process.env.PORT || 4181), URL_ = `http://127.0.0.1:${PORT}/`;
fs.mkdirSync(OUT, { recursive: true });
const sha = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const report = { task: 'PA-APP-OUTPUT-ENGINE-INTEGRATION-01', at: new Date().toISOString(), checks: [], pages: {}, engine: {} };
const check = (name, ok, detail = '') => { report.checks.push({ name, ok: !!ok, detail: String(detail) }); if (!ok) console.log('FAIL', name, String(detail).slice(0, 600)); };
const solid = (s) => s.replace(/\s+/gu, '');
/** 글자 묶음 비교용: 순서와 무관하게 어떤 글자가 몇 개인지 */
const bag = (s) => [...solid(s).normalize('NFD')].sort().join('');
const bagDiff = (a, b) => { const m = new Map(); for (const c of a) m.set(c, (m.get(c) || 0) + 1); for (const c of b) m.set(c, (m.get(c) || 0) - 1); return [...m].filter(([, n]) => n).map(([c, n]) => `${c}(U+${c.codePointAt(0).toString(16)})${n > 0 ? '+' : ''}${n}`).join(' '); };

const dump = (page) => page.evaluate(() => new Promise((done) => {
  const q = indexedDB.open('bible-study-notes');
  q.onsuccess = async () => {
    const db = q.result, out = {};
    for (const s of ['studyNotes', 'underlines', 'notes']) out[s] = await new Promise((r) => { const g = db.transaction(s).objectStore(s).getAll(); g.onsuccess = () => r(g.result); });
    db.close(); done(JSON.stringify(out));
  };
}));
async function open(browser, { viewport = { width: 1440, height: 900 }, data = fx, hash } = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(URL_);
  await page.waitForSelector('.chapter .verse');
  await page.evaluate(fx.seed, { studyNotes: data.studyNotes, underlines: data.underlines, notes: data.notes });
  if (hash) await page.evaluate(hash);
  await page.reload();
  await page.waitForSelector('.chapter .verse');
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  return page;
}
const ready = (page) => page.waitForSelector('.bn-pa-scroll[data-ready="true"]', { timeout: 40000 });
const dialog = async (page, all = true) => {
  await page.click('[aria-label="출력"]');
  await ready(page);
  if (all) for (const n of ['본문 필기', '연구 노트', '참고문헌 · 인용 출처']) await page.locator('.print-dialog label', { hasText: n }).locator('input').check();
  await ready(page);
};
const paper = async (page, p) => { await page.getByRole('button', { name: p, exact: true }).click(); await ready(page); };
const pdfOf = async (page, file, inspect) => {
  await page.evaluate(() => { window.__printed = 0; });
  await page.getByRole('button', { name: '인쇄 · PDF 저장' }).click();
  await page.waitForFunction(() => window.__printed === 1);
  const state = inspect && await page.evaluate(inspect); // page.pdf 가 afterprint 를 보내 엔진이 정리하기 전에 본다
  await page.pdf({ path: file, printBackground: true, preferCSSPageSize: true });
  return state;
};
const endPrint = (page) => page.evaluate(() => dispatchEvent(new Event('afterprint')));
const readPdf = async (file) => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i), v = p.getViewport({ scale: 1 });
    pages.push({ mm: [v.width, v.height].map((x) => Math.round(x * 25.4 / 72)), text: (await p.getTextContent()).items.map((x) => x.str).join('') });
  }
  return pages;
};

async function papers(browser, p, mm) {
  const page = await open(browser);
  const before = await dump(page);
  await dialog(page);
  await paper(page, p);
  const view = await page.evaluate(() => [...document.querySelectorAll('.bn-pa-preview .ed-page')].map((pg) => {
    const flow = [...pg.querySelectorAll('.ed-flow > *:not(.ed-vj)')], last = flow[flow.length - 1];
    return { text: pg.textContent, folio: pg.querySelector('.ed-pageno')?.textContent, lastHeading: !!last?.matches('.ed-h1, .ed-h2, .ed-h3, .ed-kicker, .ed-chapter'),
      refs: [...pg.querySelectorAll('.ed-fnref')].map((x) => x.textContent), notes: [...pg.querySelectorAll('.ed-notes .ed-note')].map((x) => [x.querySelector('.ed-noteno').textContent, x.querySelector('.ed-notebody').textContent]) };
  }));
  const body = await page.evaluate(() => [...document.querySelectorAll('.bn-pa-preview .ed-flow > *')].map((x) => x.textContent).join(''));
  await page.screenshot({ path: path.join(OUT, `preview-${p.toLowerCase()}.png`) });
  const file = path.join(OUT, `sample-${p.toLowerCase()}.pdf`);
  // 인쇄본의 줄 상자가 미리보기와 같은지 (배율을 뺀 위치, 0.5px 안)
  const { media, ...same } = await pdfOf(page, file, () => {
    const media = [document.getElementById('page-style').media, document.getElementById('paPrintFidelity').media];
    document.getElementById('edPrint').style.cssText = 'display:block;position:absolute;left:0;top:0';
    const boxes = (sel) => [...document.querySelectorAll(sel + ' .ed-page')].map((pg) => {
      const o = pg.getBoundingClientRect(), k = pg.offsetWidth / o.width, w = document.createTreeWalker(pg, 4), r = document.createRange(), out = [];
      while (w.nextNode()) { r.selectNodeContents(w.currentNode); for (const b of r.getClientRects()) out.push([(b.left - o.left) * k, (b.top - o.top) * k, b.width * k]); }
      return out;
    });
    const a = boxes('.bn-pa-preview'), b = boxes('#edPrint');
    document.getElementById('edPrint').style.cssText = '';
    let max = 0, n = 0;
    const shape = a.length === b.length && a.every((x, i) => x.length === b[i].length);
    if (shape) a.forEach((x, i) => x.forEach((q, j) => q.forEach((v, c) => { n++; max = Math.max(max, Math.abs(v - b[i][j][c])); })));
    return { media, shape, max, n };
  });
  await endPrint(page);
  const restored = await page.evaluate(() => [document.getElementById('page-style').media, document.getElementById('paPrintFidelity').media, document.body.classList.contains('ed-printing')]);
  const pdf = await readPdf(file);
  report.pages[p] = pdf.length;
  check(`${p} 판형 ${mm.join('×')}mm`, pdf.every((x) => String(x.mm) === String(mm)), JSON.stringify(pdf.map((x) => x.mm)));
  check(`${p} 미리보기 쪽수 = PDF 쪽수`, pdf.length === view.length && view.length > 1, `${view.length} / ${pdf.length}`);
  const diffs = view.map((v, i) => bagDiff(bag(v.text), bag(pdf[i]?.text ?? ''))).map((d, i) => d && `${i + 1}쪽 ${d}`).filter(Boolean);
  check(`${p} 쪽마다 미리보기와 PDF 의 글자가 같음 (히브리어 모음·악센트 포함)`, !diffs.length, diffs.join(' | '));
  check(`${p} 미리보기와 인쇄본의 줄 위치 일치`, same.shape && same.max < 0.5, JSON.stringify(same));
  const krv = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/bible/krv/GEN.json'), 'utf8')).chapters[0].verses;
  const all = solid(body);
  const missing = krv.filter((v) => !all.includes(solid(v.v + v.t))).map((v) => v.v);
  check(`${p} 성경 31절 누락 0`, krv.length === 31 && !missing.length, missing.join(','));
  const count = Array.from({ length: 60 }, (_, i) => all.split(solid(`장문 ${i + 1}번째 문장은`)).length - 1);
  check(`${p} 장문 60문장 누락·중복 0`, count.every((n) => n === 1) && all.includes(solid(fx.LONG)), count.join(''));
  check(`${p} 기호 그대로 (*, \\, {heb|, [^…])`, all.includes(solid('기호 보존: 별표 * 하나, ** 둘, 역슬래시 \\ 그리고 {heb|괄호} [^가짜각주] 17*–38* 끝')) && all.includes('line[^a]2'));
  check(`${p} 원어 글자열 보존`, all.includes(solid(fx.HEB.join(''))) && all.includes(solid(fx.GRK.join(''))));
  const greek = solid(pdf.map((x) => x.text).join('')).normalize('NFC');
  check(`${p} PDF 헬라어 순서·악센트 보존`, greek.includes(fx.GRK.join('').normalize('NFC')));
  const fn = view.filter((v) => v.notes.length);
  check(`${p} 각주 번호·내용이 참조와 같은 쪽`, fn.length === 1 && fn[0].refs.join() === '1,2' && JSON.stringify(fn[0].notes) === JSON.stringify([['1', 'QA · 합성 연구 자료 · PDF 12쪽'], ['2', 'QA · 합성 연구 자료 · PDF 12쪽 · 둘째 단락']]), JSON.stringify(fn.map((v) => [v.refs, v.notes])));
  check(`${p} 쪽번호 연속`, view.every((v, i) => v.folio === String(i + 1)), view.map((v) => v.folio).join());
  check(`${p} 쪽 끝에 홀로 남은 제목 없음`, !view.some((v) => v.lastHeading));
  check(`${p} 엔진 인쇄 중에만 규칙 전환`, media.join() === 'not all,all' && restored.join() === 'all,not all,false', `${media} → ${restored}`);
  check(`${p} 출력 뒤 연구 기록 동일`, (await dump(page)) === before);
  check(`${p} 실행 오류 0`, !page.errors.length, page.errors.join('; '));
  await page.context().close();
}

async function marksAndFonts(browser) {
  const page = await open(browser);
  await dialog(page);
  await paper(page, 'A5');
  const css = await page.evaluate(() => {
    const f = (t) => { const e = [...document.querySelectorAll('.bn-pa-preview .bn-mark')].find((x) => x.textContent.includes(t)); return e && e.style; };
    const v = document.querySelector('#blk-bn-v-1'), h = document.querySelector('#blk-bn-v-2');
    return { ul: [...v.querySelectorAll('.bn-mark')].filter((x) => x.style.textDecorationLine === 'underline').map((x) => x.textContent).join(''), hl: [...h.querySelectorAll('.bn-mark')].filter((x) => x.style.backgroundColor).map((x) => x.textContent).join(''), u: f('붉은 밑줄')?.textDecorationColor, mark: f('노란 형광')?.backgroundColor, color: f('파란 글자')?.color, it: f('겹친 기울임')?.fontStyle, note: f('연결된 필기')?.color };
  });
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/bible/krv/GEN.json'), 'utf8')).chapters[0].verses;
  check('연구 구분선이 제 자리에 나옴', await page.evaluate(() => { const d = [...document.querySelectorAll('.bn-pa-preview .ed-divider')]; return d.length === 1 && d[0].offsetHeight > 0; }));
  check('본문 밑줄·형광펜 위치', solid(css.ul) === solid(v[0].t.slice(0, 7)) && solid(css.hl) === solid(v[1].t.slice(2, 12)), JSON.stringify(css));
  check('연구 서식(밑줄색·형광·글자색·기울임)·필기 색', css.u === 'rgb(184, 50, 50)' && css.mark === 'rgb(251, 227, 142)' && css.color === 'rgb(48, 94, 168)' && css.it === 'italic' && css.note === 'rgb(184, 50, 50)', JSON.stringify(css));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument');
  const used = async (sel) => { const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel }); return (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts.map((x) => `${x.familyName}${x.isCustomFont ? '' : '(기기)'}`).join('+'); };
  const f = { heb: await used('.bn-pa-preview .ed-heb'), grc: await used('.bn-pa-preview .ed-grc'), h1: await used('.bn-pa-preview .ed-h1'), body: await used('#blk-bn-v-3'), screenHead: await used('.chapter .ch-book') };
  report.fonts = f;
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '.bn-pa-preview .ed-page, .bn-pa-preview .ed-page *' });
  const device = new Set();
  for (const nodeId of nodeIds) for (const x of (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts) if (!x.isCustomFont) device.add(x.familyName);
  check('모든 쪽의 글자·공백에 기기 글꼴 0', nodeIds.length > 100 && !device.size, [...device].join());
  check('엔진 서체로 조판 (기기 글꼴 대체 0)', /^Noto Serif Hebrew/.test(f.heb) && /^EB Garamond/.test(f.grc) && /^Noto Sans KR/.test(f.h1) && !/기기/.test([f.heb, f.grc, f.h1, f.body].join()), JSON.stringify(f));
  // 경계값
  await page.locator('.print-dialog input[name="range"]').last().check();
  const from = page.locator('.range-pick select').first(), to = page.locator('.range-pick select').last();
  const verses = async () => { await ready(page); return page.evaluate(() => [...document.querySelectorAll('.bn-pa-preview [id^="blk-bn-v-"]')].map((x) => +x.id.slice(9))); };
  const run = async (a, b) => { await from.selectOption(String(a)); await to.selectOption(String(b)); return (await verses()).join(); };
  check('범위 첫 절만', await run(1, 1) === '1' && (await page.locator('.bn-pa-preview .ed-chsum').textContent()) === '1절');
  check('범위 끝 절만', await run(31, 31) === '31');
  await from.selectOption('10'); await to.selectOption('12');
  check('범위 10–12', (await verses()).join() === '10,11,12');
  check('범위 표기', (await page.locator('.bn-pa-preview .ed-chsum').textContent()) === '10–12절');
  check('범위 밖 연구·출처 제외, 장 전체 연구 유지', await page.evaluate(() => { const t = document.querySelector('.bn-pa-preview').textContent; return !t.includes('합성 연구 자료') && !t.includes('창조 본문 연구') && t.includes('서식 없는 옛 노트'); }));
  await from.selectOption('20');
  check('시작 > 끝 입력은 끝을 맞춤', (await verses()).join() === '20');
  await to.selectOption('5');
  check('끝 < 시작 입력은 시작을 맞춤', (await verses()).join() === '5');
  await page.locator('.print-dialog input[name="range"]').first().check();
  // 빠르게 바꿔도 마지막 선택만 남는다
  for (const p of ['A4', 'B5', 'A5', 'B5', 'A5']) await page.getByRole('button', { name: p, exact: true }).click();
  await page.waitForTimeout(1500); await ready(page);
  const quick = await page.evaluate(() => [...document.querySelectorAll('.bn-pa-preview .ed-page')].map((x) => x.style.width));
  check('빠른 전환 뒤 마지막 용지만 표시', quick.length > 1 && quick.every((w) => w === '148mm') && (await page.locator('.pdlg-pages').textContent()).includes(`${quick.length}쪽`), quick.join());
  // 단축키
  await page.evaluate(() => { window.__printed = 0; });
  await page.keyboard.press('Control+p');
  await page.waitForFunction(() => window.__printed === 1, null, { timeout: 5000 }).catch(() => {});
  check('Ctrl+P 도 같은 조판 결과를 인쇄', await page.evaluate(() => window.__printed === 1 && document.querySelectorAll('#edPrint .ed-page').length === document.querySelectorAll('.bn-pa-preview .ed-page').length));
  await endPrint(page);
  // 기존 지면
  await page.selectOption('[aria-label="출력 디자인"]', 'classic');
  await page.waitForSelector('.pp-flow .pd');
  await page.evaluate(() => { window.__printed = 0; });
  await page.getByRole('button', { name: '인쇄 · PDF 저장' }).click();
  await page.waitForFunction(() => window.__printed === 1);
  check('기존 지면 출력 경로 유지', await page.evaluate(() => !document.body.classList.contains('ed-printing') && !!document.querySelector('#print-root .pd') && document.getElementById('page-style').media === 'all'));
  check('실행 오류 0 (표시·범위)', !page.errors.length, page.errors.join('; '));
  await page.context().close();
}

async function contents(browser) {
  const page = await open(browser), before = await dump(page);
  await dialog(page);
  await paper(page, 'A5');
  const NAMES = ['성경 본문', '본문 필기', '연구 노트', '참고문헌 · 인용 출처'];
  const box = (n) => page.locator('.print-dialog label.check', { hasText: n }).locator('input');
  const btn = page.getByRole('button', { name: '인쇄 · PDF 저장' });
  const label = () => page.locator('.pdlg-pages').textContent();
  check('내용 네 항목 순서·기본 선택', JSON.stringify(await page.locator('.print-dialog label.check').evaluateAll((els) => els.map((e) => [e.textContent.trim(), e.querySelector('input').checked]))) === JSON.stringify(NAMES.map((n) => [n, true])));
  const V = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/bible/krv/GEN.json'), 'utf8')).chapters[0].verses;
  const SIG = { note: solid('둘째 줄 필기'), study: solid(fx.LONG), title: solid('창조 본문 연구'), quote: solid('“태초에 하나님이 천지를 창조하시니라” (창 1:1)'), bib: solid('참고문헌 · 인용 출처') };
  const read = (sel) => page.evaluate((s) => { const g = [...document.querySelectorAll(s)]; return { n: g.length, t: g.map((x) => x.textContent).join(''), flow: g.map((x) => [...x.querySelectorAll('.ed-flow > *')].map((y) => y.textContent).join('')).join(''), blank: g.some((x) => !x.querySelector('.ed-flow')?.textContent.trim()) }; }, sel);
  const bad = [], sizes = {};
  for (const design of ['PA-BS-18', 'classic']) {
    await page.selectOption('[aria-label="출력 디자인"]', design);
    for (let m = 15; m >= 0; m--) {
      const on = NAMES.map((_, i) => !!(m & (8 >> i)));
      for (const [i, n] of NAMES.entries()) await box(n).setChecked(on[i]);
      const key = `${design} ${on.map(Number).join('')}`;
      if (!m) {
        const locked = await btn.isDisabled(), msg = await page.locator('.pdlg-empty').count();
        await page.evaluate(() => { window.__printed = 0; }); await page.keyboard.press('Control+p'); await page.waitForTimeout(300);
        if (!locked || !msg || await page.evaluate(() => window.__printed) || await page.locator('.pdlg-preview .ed-page, .pdlg-preview .pd').count()) bad.push(`${key} 빈 선택 잠금`);
        continue;
      }
      if (design === 'PA-BS-18') await ready(page); else await page.waitForSelector('.pp-flow .pd');
      const r = await read(design === 'PA-BS-18' ? '.bn-pa-preview .ed-page' : '.pp-flow .pd');
      const t = solid(design === 'PA-BS-18' ? r.flow : r.t);
      const [s, nt, st, src] = on;
      const verses = V.filter((v) => t.includes(solid(v.v + v.t))).length;
      const plainVerses = V.slice(1).filter((v) => t.includes(solid(v.t))).length;
      const want = [verses === (s ? 31 : 0), plainVerses === (s ? 30 : 0), t.includes(SIG.note) === nt, !nt || s || t.includes('1절‘태초에') || t.includes('1절태초에'), t.includes(SIG.study) === st, t.includes(SIG.title) === st, t.includes(SIG.quote) === st, t.includes(SIG.bib) === src];
      if (design === 'PA-BS-18') { sizes[on.map(Number).join('')] = r.n; want.push(!r.blank, (await label()).includes(`${r.n}쪽`), await page.locator('.bn-pa-preview .ed-notes .ed-note').count() === (st && src ? 2 : 0)); }
      if (await btn.isDisabled()) want.push(false);
      if (want.includes(false)) bad.push(`${key} ${want.map(Number).join('')}`);
    }
  }
  report.contentPages = sizes;
  check('내용 16가지 조합 × 지면 2종: 고른 것만 실림 · 빈 쪽 없음 · 모두 끄면 잠금', !bad.length, bad.join(' | '));
  check('본문을 빼면 쪽수가 줄고 바로 갱신', sizes['0111'] < sizes['1111'], JSON.stringify(sizes));
  // 연구만: 판형별 미리보기 = PDF
  await page.selectOption('[aria-label="출력 디자인"]', 'PA-BS-18');
  for (const [i, n] of NAMES.entries()) await box(n).setChecked(i > 0);
  for (const [p, mm] of [['A4', [210, 297]], ['A5', [148, 210]], ['B5', [176, 250]]]) {
    await paper(page, p);
    const view = await page.evaluate(() => [...document.querySelectorAll('.bn-pa-preview .ed-page')].map((x) => { const f = [...x.querySelectorAll('.ed-flow > *:not(.ed-vj)')], a = x.querySelector('.ed-flow').getBoundingClientRect(), z = f[f.length - 1]; return { t: x.textContent, lone: z.matches('.ed-h1,.ed-h2,.ed-h3,.ed-kicker,.ed-chapter') }; }));
    if (p === 'A5') await page.screenshot({ path: path.join(OUT, 'research-only-dialog.png') });
    const file = path.join(OUT, `research-only-${p.toLowerCase()}.pdf`);
    await pdfOf(page, file); await endPrint(page);
    const pdf = await readPdf(file);
    const d = view.map((v, i) => bagDiff(bag(v.t), bag(pdf[i]?.text ?? ''))).filter(Boolean);
    check(`연구만 ${p}: 미리보기 = PDF · 판형 · 홀로 남은 제목 없음`, pdf.length === view.length && !d.length && pdf.every((x) => String(x.mm) === String(mm)) && !view.some((v) => v.lone), `${view.length}/${pdf.length}쪽 ${d.join(' | ')}`);
  }
  // 범위와 함께: 3–4절에는 필기·출처·연결 연구가 없다
  await page.locator('.print-dialog input[name="range"]').last().check();
  await page.locator('.range-pick select').first().selectOption('3'); await page.locator('.range-pick select').last().selectOption('4');
  await ready(page);
  const ranged = solid((await read('.bn-pa-preview .ed-page')).t);
  await box('연구 노트').setChecked(false);
  const none = await btn.isDisabled();
  await box('성경 본문').setChecked(true); await ready(page);
  check('본문 없이 절 범위 적용 · 범위에 실을 것이 없으면 잠금 · 다시 켜면 회복', !ranged.includes(SIG.title) && ranged.includes(solid('서식 없는 옛 노트')) && none && !(await btn.isDisabled()) && (await page.locator('.bn-pa-preview [id^="blk-bn-v-"]').count()) === 2);
  check('내용 선택 뒤 연구 기록 동일 · 실행 오류 0', (await dump(page)) === before && !page.errors.length, page.errors.join('; '));
  await page.context().close();
}

async function edge(browser) {
  // 엔진을 못 받으면: 안내하고 인쇄를 막는다 → 다시 열면 회복
  const page = await open(browser);
  await page.route('**/editorial-render.js', (r) => r.abort());
  await page.click('[aria-label="출력"]');
  await page.waitForSelector('.bn-pa-status[role="alert"]');
  check('엔진 로드 실패: 안내 + 인쇄 잠금', await page.getByRole('button', { name: '인쇄 · PDF 저장' }).isDisabled(), await page.locator('.bn-pa-status').textContent());
  await page.unroute('**/editorial-render.js');
  await page.click('.pdlg-title [aria-label="닫기"]');
  await page.click('[aria-label="출력"]');
  await ready(page);
  check('다시 열면 회복', await page.locator('.bn-pa-preview .ed-page').count() > 0);
  await page.context().close();
  // 시편: 표제 · ‘편’ · 가장 긴 장
  const go = async (ch) => {
    const p = await open(browser, { data: { studyNotes: [], underlines: [], notes: [] } });
    await p.evaluate((c) => new Promise((done) => { const q = indexedDB.open('bible-study-notes'); q.onsuccess = () => { const db = q.result, t = db.transaction('meta', 'readwrite'), s = t.objectStore('meta'), g = s.getAll(); g.onsuccess = () => { const r = g.result.find((x) => x.value && x.value.viewMode) || { key: 'settings', value: {} }; r.value = { ...r.value, last: { translationId: 'krv', book: 'PSA', chapter: c, scrollY: 0 } }; s.put(r); }; t.oncomplete = () => { db.close(); done(); }; }; }), ch);
    await p.reload(); await p.waitForSelector('.chapter .verse');
    await p.click('[aria-label="출력"]'); await ready(p);
    return p;
  };
  const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/bible/krv/PSA.json'), 'utf8')).chapters;
  await Promise.all([3, 119].map(async (c) => {
    const p = await go(c), t = await p.evaluate(() => [...document.querySelectorAll('.bn-pa-preview .ed-flow > *')].map((x) => x.textContent).join(''));
    const S = src.find((x) => x.chapter === c), miss = S.verses.filter((v) => !solid(t).includes(solid(v.v + v.t)));
    check(`시편 ${c}편 ${S.verses.length}절 누락 0 · ‘편’ 표기${S.superscription ? ' · 표제' : ''}`, t.startsWith(`시편 ${c}편`) && !miss.length && (!S.superscription || solid(t).includes(solid(S.superscription))), `${await p.locator('.bn-pa-preview .ed-page').count()}쪽 누락 ${miss.length} ${t.slice(0, 30)}`);
    await p.context().close();
  }));
}

async function offline(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${m.text()} ${m.location().url}`));
  await page.goto(URL_); await page.waitForSelector('.chapter .verse');
  await page.evaluate(fx.seed, { studyNotes: fx.studyNotes, underlines: fx.underlines, notes: fx.notes });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await ctx.setOffline(true);
  await page.reload(); await page.waitForSelector('.chapter .verse');
  await page.click('[aria-label="출력"]'); await ready(page);
  const n = await page.locator('.bn-pa-preview .ed-page').count();
  const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).join());
  check('첫 방문 직후 오프라인 출력: 조판 정상 · 오류 0 · 새 DB 없음', n > 1 && !errors.length && dbs === 'bible-study-notes', `${n}쪽 ${dbs} ${errors.join('; ')}`);
  await ctx.close();
}

async function screens(browser) {
  for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['tablet', { width: 820, height: 1180 }], ['mobile', { width: 390, height: 844 }]]) {
    const page = await open(browser, { viewport });
    await page.screenshot({ path: path.join(OUT, `${name}-reading.png`) });
    await page.click('[data-mode="annotate"]');
    await page.waitForSelector('.chapter.mode-annotate');
    await page.screenshot({ path: path.join(OUT, `${name}-commentary.png`) });
    await dialog(page);
    await paper(page, 'A5');
    await page.screenshot({ path: path.join(OUT, `${name}-output-dialog.png`) });
    const m = await page.evaluate(() => { const b = document.querySelector('.bn-pa-scroll'), p = document.querySelector('.bn-pa-preview .ed-page').getBoundingClientRect(), btn = document.querySelector('.pdlg-actions .btn').getBoundingClientRect(); return { over: b.scrollWidth - b.clientWidth, dlg: Math.round(document.querySelector('.print-dialog').getBoundingClientRect().width) - innerWidth, h: Math.round(b.clientHeight), w: Math.round(p.width), btn: btn.bottom <= innerHeight && btn.right <= innerWidth }; });
    check(`${name} 출력 화면: 가로 넘침 없음 · 단추 보임 · 미리보기 보임`, m.over <= 0 && m.dlg <= 0 && m.btn && m.h > 200, JSON.stringify(m));
    // 설정 저장: 주석 모드만 기존 지면으로 바꾸고 다시 연다
    await page.click('.pdlg-title [aria-label="닫기"]');
    if (name === 'desktop') {
      await page.click('[aria-label="설정"]');
      await page.locator('.editorial-setting').nth(1).locator('select').selectOption('classic');
      await page.click('.sheet-head [aria-label="닫기"]');
      await page.waitForTimeout(800);
      const data = await dump(page);
      await page.reload(); await page.waitForSelector('.chapter .verse');
      await page.click('[data-mode="annotate"]'); await page.waitForSelector('.chapter.mode-annotate');
      const a = await page.locator('.chapter').getAttribute('data-editorial-design');
      await page.click('[data-mode="read"]'); await page.waitForSelector('.chapter[data-editorial-profile="reading"]');
      check('모드별 디자인 저장·복원, 기록 보존', a === 'classic' && await page.locator('.chapter').getAttribute('data-editorial-design') === 'PA-BS-18' && (await dump(page)) === data, a);
    }
    check(`${name} 실행 오류 0`, !page.errors.length, page.errors.join('; '));
    await page.context().close();
  }
}

async function mixedSample(browser) {
  const note = { ...fx.studyNotes[0], title: '원어 혼합 조판 견본', sources: [], rich: `<p>창 1:1은 ${fx.HEB.slice(0, 4).join(' ')} 로 시작한다. 요 1:1의 ${fx.GRK.slice(0, 5).join(' ')} 와 견주어 읽는다.</p><p dir="auto">${fx.HEB.join(' ')}</p><p>숫자와 섞임: 1절 ${fx.HEB[0]} 2절 ${fx.HEB[1]} (3회) ${fx.HEB[2]}, 끝글자 모음 ${fx.HEB[4]} ${fx.HEB[5]}, 악센트 ${fx.HEB[6]}.</p><p>헬라어: ${fx.GRK.join(' ')}</p>` };
  const page = await open(browser, { data: { studyNotes: [note], underlines: [], notes: [] } });
  await dialog(page); await paper(page, 'A5');
  await page.locator('.print-dialog input[name="range"]').last().check();
  await page.locator('.range-pick select').last().selectOption('1');
  await ready(page);
  await page.locator('.bn-pa-preview .ed-page').first().screenshot({ path: path.join(OUT, 'sample-hebrew-greek-a5.png') });
  const file = path.join(OUT, 'sample-hebrew-greek-a5.pdf');
  const dom = await pdfOf(page, file, () => [...document.querySelectorAll('#edPrint .ed-heb')].map((x) => [x.textContent, x.dir, getComputedStyle(x).unicodeBidi]));
  await endPrint(page);
  check('히브리어: 논리 순서 원문 · 오른쪽→왼쪽 · 방향 격리', dom.length && dom.every(([t, d, u]) => d === 'rtl' && u === 'isolate') && solid(dom.map((x) => x[0]).join('')).includes(solid(fx.HEB.join(''))), JSON.stringify(dom[0]));
  await page.context().close();
}

(async () => {
  const { preview } = await import('vite');
  const names = fs.readdirSync(path.join(ROOT, 'public/editorial-engine'), { recursive: true }).map(String).filter((f) => /\.(js|css|woff2)$/.test(f) && !f.endsWith('editorial-fonts.css'));
  const diff = names.filter((f) => sha(path.join(ROOT, 'public/editorial-engine', f)) !== sha(path.join(ENGINE, f)) || sha(path.join(ROOT, 'dist/editorial-engine', f)) !== sha(path.join(ENGINE, f)));
  for (const f of names.filter((f) => !f.endsWith('woff2'))) report.engine[f] = sha(path.join(ENGINE, f));
  check(`엔진·서체 ${names.length}개 파일이 원본과 동일`, names.length > 100 && !diff.length, diff.join());
  report.krvSha256 = sha(path.join(ROOT, 'data-src/krv/ko_krv.json'));
  check('개역한글 원본 불변', report.krvSha256 === '5b76e6372773aca94806042de7874d2ae9e1f45b581bf5d0f2b3d0fb12e93d49');
  const server = await preview({ root: ROOT, preview: { host: '127.0.0.1', port: PORT, strictPort: true } });
  const browser = await chromium.launch();
  try {
    const jobs = { A5: () => papers(browser, 'A5', [148, 210]), B5: () => papers(browser, 'B5', [176, 250]), A4: () => papers(browser, 'A4', [210, 297]), marksAndFonts: () => marksAndFonts(browser), contents: () => contents(browser), edge: () => edge(browser), offline: () => offline(browser), screens: () => screens(browser), mixedSample: () => mixedSample(browser) };
    const todo = Object.entries(jobs);
    await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = todo.shift());) await j[1]().catch((e) => check(`${j[0]} 끝까지 실행`, false, e.message)); }));
  } finally {
    await browser.close(); server.httpServer.close();
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  }
  const bad = report.checks.filter((c) => !c.ok).length;
  console.log(`${report.checks.length - bad}/${report.checks.length} 통과 · 쪽수 ${JSON.stringify(report.pages)}`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
