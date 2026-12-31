/* ChatGPT 다이어그램 붙여넣기 — 렌더링 CSS · 그림 글자가 본문에 새는 결함 (2026-12-03 운영 결함) 회귀 시험 · 실제 브라우저
 *
 * 시험 자료 출처 (tests/fixtures/media-paste.cjs 의 CG_* 설명 참고)
 *  - 실제 Mermaid 12.3.0 이 그린 ChatGPT 모양 SVG(id chatgpt-mermaid-«r5» · rgb(143,143,143) · --mermaid-font-family · 한글)
 *  - 실제 Chromium 선택 복사 결과 (ChatGPT 모양 답변 페이지)
 *  - 모의 자료: 그림을 textContent 로 바꿔 넣는 복사 처리기 모양 (그림 정보 없음 · span 으로 쪼개짐 · 그림과 중복)
 *  ※ 실제 ChatGPT 화면에서 받은 클립보드는 이 개발 환경에서 얻을 수 없다 — 실제 클립보드 검증은 사용자가 따로 (붙여넣기 단추 줄의 ‘원본 내려받기’ 파일로 재현)
 * 내용은 모두 합성.
 * 사용: npm run build && npm run preview (다른 창) → APP_URL=… node tests/chatgpt-diagram.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const F = require('./fixtures/media-paste.cjs');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output/chatgpt-diagram');
const OUT = path.join(__dirname, '../docs/screenshots/chatgpt-diagram');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('chatgpt-diagram.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (chatgpt-diagram.cjs:${at})` : ''}`);
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `fail-${results.length}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m);
};
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' });
const NOW = '2026-12-03T00:00:00.000Z';
const note = (id, title) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, title, body: '', rich: '<p dir="auto"></p>', order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], tags: ['합성'] });
const ED = (t) => `.study-entry:has(input[value="${t}"]) .study-body.ProseMirror`;
const A = ED('[합성] 다이어그램 노트');
const idb = (p, fn, arg) => p.evaluate(([fn, arg]) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const db = r.result; new Function('db', 'arg', 'res', fn)(db, arg, (v) => (db.close(), res(v))); }; }), [fn, arg]);
const seed = (p, recs) => idb(p, "const tx = db.transaction('studyNotes', 'readwrite'); for (const x of arg) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => res();", recs);
const getNote = (p, id) => idb(p, "const q = db.transaction('studyNotes').objectStore('studyNotes').get(arg); q.onsuccess = () => res(q.result);", id);
async function clear(p, sel) {
  await p.evaluate((sel) => { const el = document.querySelector(sel); el.focus(); el.editor.commands.clearContent(true); }, sel);
  await p.waitForTimeout(80);
}
async function paste(p, sel, { html = '', text = '' } = {}) {
  await p.evaluate(([sel, h, t]) => {
    const el = document.querySelector(sel);
    el.focus();
    const dt = new DataTransfer();
    if (h) dt.setData('text/html', h);
    if (t) dt.setData('text/plain', t);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [sel, html, text]);
  await settle(p);
}
async function settle(p) {
  await p.waitForTimeout(150);
  await p.waitForFunction(() => { const n = document.querySelector('.bn-notice'); return !n || !n.textContent.includes('…'); }, null, { timeout: 30000 });
  await p.waitForFunction(() => [...document.querySelectorAll('.ProseMirror figure img[data-img]')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(150);
}
const shape = (p, sel) => p.evaluate((sel) => {
  const el = document.querySelector(sel);
  const figs = [...el.querySelectorAll('figure[data-bn-image]')].map((f) => ({ kind: f.dataset.kind ?? null, alt: f.dataset.alt ?? '', mermaid: !!f.dataset.mermaid, nw: f.querySelector('img')?.naturalWidth ?? 0, w: f.getBoundingClientRect().width }));
  const tables = [...el.querySelectorAll('table')].map((t) => t.rows.length);
  return { figs, tables, text: el.innerText, html: el.innerHTML, h3: el.querySelectorAll('h3').length, strong: el.querySelectorAll('strong').length, em: el.querySelectorAll('em').length };
}, sel);
const chip = (p) => p.locator('.rt-paste').innerText().catch(() => '');
/** 그림 글자가 붙은 채 본문에 남았는지 (노드 이름이 띄어쓰기 없이 이어 붙은 모양) */
const GLUED = /아브라함이삭|바로모세바로|보내라거절/;
const LABELS = ['아브라함', '이삭', '야곱', '유다', '요셉', '에브라임', '모세', '바로'];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  ctx.setDefaultTimeout(30000);
  const appHost = new globalThis.URL(URL).hostname;
  ctx.on('request', (r) => { const u = r.url(); if (/^(data|blob):/.test(u)) return; const h = new globalThis.URL(u).hostname; if (!['localhost', '127.0.0.1', appHost].includes(h)) external.push(u); });
  const p = await ctx.newPage();
  global.cur = p;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  p.on('dialog', (d) => d.dismiss());
  await p.goto(URL);
  await p.waitForSelector('.verse');
  await seed(p, [note('cg-a', '[합성] 다이어그램 노트')]);
  await p.reload();
  await p.waitForSelector('.verse');
  if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
  await p.waitForSelector(A);
  await p.click(A);

  await check('실제 Chromium 복사(ChatGPT 모양 답변: 본문 · 표 · 다이어그램 2) → 그림 2 · 표 · 제목 · 굵게 · CSS 0 · 그림 글자 중복 0 · 한글 대체 텍스트', async () => {
    await clear(p, A);
    await paste(p, A, { html: F.CG_CHROMIUM_HTML, text: F.CG_CHROMIUM_TEXT });
    const s = await shape(p, A);
    assert(s.figs.length === 2 && s.figs.every((f) => f.kind === 'diagram' && f.nw > 0), JSON.stringify(s.figs));
    assert(s.tables.length === 1 && s.tables[0] === 3 && s.h3 === 1 && s.strong >= 1, JSON.stringify({ t: s.tables, h3: s.h3 }));
    assert(!F.CG_LEAK.test(s.text) && !F.CG_LEAK.test(s.html.replace(/<figure[\s\S]*?<\/figure>/g, '')) && !GLUED.test(s.text), s.text.slice(0, 200));
    assert(s.figs[0].alt.includes('아브라함') && s.figs[1].alt.includes('모세'), s.figs.map((f) => f.alt.slice(0, 40)).join(' | '));
    assert(s.text.includes('요셉의 아들') && s.text.includes('많은 무리의 아버지'), '문장 · 표 글자');
    await p.locator(A).screenshot({ path: path.join(OUT, 'desktop-chromium-copy.png') });
    return `그림 2 · 표 3행 · 대체 텍스트 “${s.figs[0].alt.slice(0, 30)}…”`;
  });

  await check('그림 정보 없이 CSS 글자만 온 HTML + 글자(text/plain)에 Mermaid 원본 → 원본으로 그림 2 · CSS 0 · 표 유지', async () => {
    await clear(p, A);
    await paste(p, A, { html: F.CG_HTML_TEXT_ONLY, text: F.CG_MD });
    const s = await shape(p, A);
    assert(s.figs.length === 2 && s.figs.every((f) => f.kind === 'diagram' && f.mermaid && f.nw > 0), JSON.stringify(s.figs));
    assert(!F.CG_LEAK.test(s.text) && !GLUED.test(s.text) && !s.text.includes('가져오지 못함'), s.text.slice(0, 200));
    assert(s.tables.length === 1 && s.text.includes('요셉의 아들'), JSON.stringify(s.tables));
    return 'Mermaid 원본 코드로 그림 (원본 코드는 그림에 보존)';
  });

  await check('그림 정보 없이 CSS 글자만 · 원본 코드도 없음 → CSS 0 · 조용히 지우지 않고 안내 2곳(그림 글자 보존) · ‘원본 내려받기’ = 복사한 원본 그대로', async () => {
    await clear(p, A);
    await paste(p, A, { html: F.CG_HTML_TEXT_ONLY, text: F.CG_TEXT_TC });
    const s = await shape(p, A);
    const marks = (s.text.match(/다이어그램을 그림으로 가져오지 못함/g) || []).length;
    assert(s.figs.length === 0 && marks === 2 && !F.CG_LEAK.test(s.text), JSON.stringify({ figs: s.figs.length, marks, t: s.text.slice(0, 200) }));
    assert(LABELS.every((l) => s.text.includes(l)) && s.tables.length === 1 && s.text.includes('다음과 같습니다.'), '그림 글자 · 표 · 문장 보존');
    const c = await chip(p);
    assert(c.includes('그림으로 넣지 못함') && c.includes('원본 내려받기'), c);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.rt-paste button:has-text("원본 내려받기")')]);
    const raw = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert(raw.format === 'biblenote-paste-original' && raw.html === F.CG_HTML_TEXT_ONLY && raw.text === F.CG_TEXT_TC && raw.types.includes('text/html') && raw.types.includes('text/plain'), JSON.stringify({ f: raw.format, t: raw.types, h: raw.html?.length }));
    await p.locator(A).screenshot({ path: path.join(OUT, 'desktop-no-diagram-notice.png') });
    return `안내 ${marks} · 원본 파일 ${(JSON.stringify(raw).length / 1024).toFixed(0)}KB (형식 ${raw.types.join(', ')})`;
  });

  await check('CSS 글자가 span 여러 개로 쪼개져 온 HTML → CSS 0 · 앞뒤 문장 유지', async () => {
    await clear(p, A);
    await paste(p, A, { html: F.CG_HTML_TEXT_SPLIT, text: F.CG_TEXT_TC });
    const s = await shape(p, A);
    assert(!F.CG_LEAK.test(s.text) && s.text.includes('다음과 같습니다.') && s.text.includes('요셉의 아들'), s.text.slice(0, 200));
    return `안내 ${(s.text.match(/가져오지 못함/g) || []).length}`;
  });

  await check('그림(svg)과 같은 그림의 CSS 글자가 함께(중복) → 그림 2 · CSS 0 · 노드 이름 중복 0 · 이름으로 시작하는 문장은 그대로', async () => {
    await clear(p, A);
    const html = F.CG_HTML_SVG_AND_TEXT.replace('<p>요셉의 아들', '<p>아브라함은 믿음의 조상이다.</p><p>요셉의 아들');
    await paste(p, A, { html, text: F.CG_TEXT_TC });
    const s = await shape(p, A);
    assert(s.figs.length === 2 && !F.CG_LEAK.test(s.text) && !GLUED.test(s.text) && !s.text.includes('가져오지 못함'), JSON.stringify({ f: s.figs.length, t: s.text.slice(0, 200) }));
    assert(s.text.includes('아브라함은 믿음의 조상이다.') && s.text.includes('요셉의 아들'), '문장 보존');
    const c = await chip(p);
    assert(c.includes('CSS') && c.includes('원본 내려받기'), c);
    return c.split('\n').filter((x) => /CSS|다이어그램/.test(x)).join(' · ').slice(0, 80);
  });

  await check('글자만(HTML 없음) · CSS 섞인 답변 → CSS 0 · 마침표 보존 · 안내', async () => {
    await clear(p, A);
    await paste(p, A, { text: F.CG_TEXT_TC });
    const s = await shape(p, A);
    assert(!F.CG_LEAK.test(s.text) && s.text.includes('다음과 같습니다.') && (s.text.match(/가져오지 못함/g) || []).length === 2, s.text.slice(0, 200));
    return '안내 2';
  });

  await check('Markdown(ChatGPT 복사 단추 모양) — Mermaid 2개 · 표 · 기울임 → 그림 2(한글) · 표', async () => {
    await clear(p, A);
    await paste(p, A, { text: F.CG_MD });
    const s = await shape(p, A);
    assert(s.figs.length === 2 && s.figs.every((f) => f.mermaid) && s.figs[0].alt.includes('에브라임') && s.figs[1].alt.includes('바로'), JSON.stringify(s.figs.map((f) => f.alt.slice(0, 40))));
    assert(s.tables.length === 1 && s.em >= 1 && !F.CG_LEAK.test(s.text), JSON.stringify(s.tables));
    return '그림 2 · 표';
  });

  await check('붙여넣기 방식 바꾸기(텍스트만 · 연구 노트 서식) — 어느 방식에서도 CSS 0', async () => {
    await clear(p, A);
    await paste(p, A, { html: F.CG_HTML_SVG_AND_TEXT, text: F.CG_TEXT_TC });
    const out = [];
    for (const m of ['텍스트만', '연구 노트 서식', '원본 서식']) {
      await p.click(`.rt-paste button:has-text("${m}")`);
      await settle(p);
      const s = await shape(p, A);
      assert(!F.CG_LEAK.test(s.text) && !GLUED.test(s.text), `${m}: ${s.text.slice(0, 120)}`);
      out.push(`${m} 그림 ${s.figs.length}`);
    }
    return out.join(' · ');
  });

  await check('보안 — 다이어그램 SVG 안의 스크립트 · 이벤트 · 외부 그림 · iframe · javascript: 차단 → 그림(PNG)만 · 실행 0 · 외부 요청 0', async () => {
    await clear(p, A);
    const before = external.length;
    await paste(p, A, { html: F.cgAnswer(F.CG_EVIL_SVG, F.CG_SEQ_SVG), text: 'x' });
    await p.waitForTimeout(800);
    const s = await shape(p, A);
    const pwned = await p.evaluate(() => window.__pwned);
    assert(s.figs.length === 2 && pwned === undefined && external.length === before, JSON.stringify({ figs: s.figs.length, pwned, ext: external.slice(before) }));
    assert(!/onload|<script|javascript:|evil\.example|<iframe/i.test(s.html), s.html.slice(0, 200));
    return '그림 2 · 실행 0 · 외부 요청 0';
  });

  // 남겨 둘 상태: 그림 2 (백업 · PDF · 동기화용)
  await clear(p, A);
  await paste(p, A, { html: F.CG_CHROMIUM_HTML, text: F.CG_CHROMIUM_TEXT });
  await p.waitForTimeout(1500); // 저장 지연

  await check('저장 · 새로고침 뒤 그대로 — 노트 HTML 에 CSS 0 · 그림 2 · 본문(body) 글자에도 CSS 0', async () => {
    await p.reload();
    await p.waitForSelector('.verse');
    if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
    await p.waitForSelector(`${A} figure img[src]`);
    await settle(p);
    const n = await getNote(p, 'cg-a');
    const s = await shape(p, A);
    assert(s.figs.length === 2 && !F.CG_LEAK.test(n.rich.replace(/<figure[\s\S]*?<\/figure>/g, '')) && !F.CG_LEAK.test(n.body) && !GLUED.test(n.body), n.body.slice(0, 160));
    return `body: ${n.body.split('\n').filter((l) => l.startsWith('[다이어그램]')).length}줄 [다이어그램]`;
  });

  await check('설교 원고 편집기 — 같은 붙여넣기(그림 정보 없음 + Mermaid 원본) → 그림 2 · CSS 0', async () => {
    await p.click('.mode-btn[data-mode="sermon"]');
    await p.locator('button', { hasText: '새 설교' }).first().click();
    await p.waitForSelector('[data-sermon-work]');
    await p.click('.sm-tab[data-tab="manuscript"]');
    const MS = '.sm-ms-scroll .ProseMirror';
    await p.waitForSelector(MS);
    await p.click(MS);
    await paste(p, MS, { html: F.CG_HTML_TEXT_ONLY, text: F.CG_MD });
    const s = await shape(p, MS);
    assert(s.figs.length === 2 && !F.CG_LEAK.test(s.text) && s.tables.length === 1, JSON.stringify({ f: s.figs.length, t: s.text.slice(0, 120) }));
    await p.click('.mode-btn[data-mode="read"]');
    return '원고 그림 2';
  });

  await check('인쇄 실제 PDF (장 인쇄 A4) — 다이어그램 그림 2 · PDF 글자에 CSS 0', async () => {
    await p.waitForSelector('.verse');
    await p.click('button[aria-label="출력"]');
    await p.selectOption('[aria-label="출력 디자인"]', 'classic');
    await p.waitForSelector('.pp-sheet');
    await p.click('.seg button:has-text("A4")');
    await p.waitForTimeout(400);
    await p.evaluate(() => window.__whenReady?.());
    await p.emulateMedia({ media: 'print' });
    const file = path.join(TMP, 'chapter-A4.pdf');
    try {
      await p.waitForFunction(() => [...document.querySelectorAll('#print-root img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 10000 });
      await p.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
    } finally {
      await p.emulateMedia({ media: 'screen' });
    }
    await p.keyboard.press('Escape');
    const imgs = run('pdfimages', ['-list', file]).split('\n').slice(2).filter((l) => l.trim()).length;
    const txt = run('pdftotext', [file, '-']);
    run('pdftoppm', ['-png', '-r', '70', '-f', '2', '-l', '2', file, path.join(OUT, 'pdf-A4')]);
    assert(imgs >= 2 && !F.CG_LEAK.test(txt) && !GLUED.test(txt), JSON.stringify({ imgs, leak: F.CG_LEAK.exec(txt)?.[0] }));
    return `PDF 그림 ${imgs}`;
  });

  let backupFile;
  await check('백업 → 새 기기(빈 브라우저)에서 복원 → 다이어그램 그림 2 표시 · CSS 0', async () => {
    await p.click('button[aria-label="설정"]');
    const dl = p.waitForEvent('download');
    await p.click('button:has-text("JSON 백업 내려받기")');
    backupFile = path.join(TMP, 'backup.json');
    await (await dl).saveAs(backupFile);
    await p.keyboard.press('Escape');
    const b = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
    const c2 = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const q = await c2.newPage();
    await q.goto(URL);
    await q.waitForSelector('.verse');
    await q.click('button[aria-label="설정"]');
    await q.setInputFiles('input[data-testid="restore-input"]', backupFile);
    await q.waitForSelector('.toast:has-text("복원했습니다")');
    await q.keyboard.press('Escape');
    await q.reload();
    await q.waitForSelector('.verse');
    if (!(await q.locator('.study').count())) await q.click('button[aria-label="연구 노트"]');
    await q.waitForSelector(`${A} figure img[src]`);
    await q.waitForTimeout(500);
    const s = await shape(q, A);
    await c2.close();
    assert(b.counts.images >= 2 && s.figs.length === 2 && s.figs.every((f) => f.nw > 0) && !F.CG_LEAK.test(s.text), JSON.stringify({ imgs: b.counts.images, figs: s.figs.map((f) => f.nw) }));
    return `백업 그림 ${b.counts.images} · 복원 후 표시`;
  });

  await check('휴대폰(iPhone 13) — 붙여넣기 → 그림 2가 화면 안 · 가로 넘침 0 · CSS 0', async () => {
    const mc = await browser.newContext({ ...devices['iPhone 13'] });
    const mp = await mc.newPage();
    global.cur = mp;
    mp.on('pageerror', (e) => errors.push(e.message));
    await mp.goto(URL);
    await mp.waitForSelector('.verse');
    await seed(mp, [note('cg-m', '[합성] 다이어그램 노트')]);
    await mp.reload();
    await mp.waitForSelector('.verse');
    await mp.tap('button[aria-label="연구 노트"]');
    await mp.waitForSelector(A);
    await mp.tap(A);
    await paste(mp, A, { html: F.CG_HTML_SVG_AND_TEXT, text: F.CG_TEXT_TC });
    const s = await shape(mp, A);
    const vw = await mp.evaluate(() => innerWidth);
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await mp.locator(A).screenshot({ path: path.join(OUT, 'mobile-diagrams.png') });
    await mc.close();
    global.cur = p;
    assert(s.figs.length === 2 && s.figs.every((f) => f.w <= vw) && over <= 0 && !F.CG_LEAK.test(s.text), JSON.stringify({ figs: s.figs.map((f) => f.w), vw, over }));
    return `그림 너비 ${s.figs.map((f) => Math.round(f.w)).join(', ')} ≤ ${vw}`;
  });

  await check('콘솔 오류 0 · 외부 요청 0', async () => {
    assert(!errors.length, errors.slice(0, 3).join(' | '));
    assert(!external.length, external.slice(0, 3).join(' '));
  });

  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length} 통과`);
  process.exit(ok === results.length ? 0 : 1);
})();
