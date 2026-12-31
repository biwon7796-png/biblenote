/* 연구 노트 이미지 · 다이어그램 — 실제 브라우저 검증
 * 사용: npm run build && npm run preview (다른 창) → npm run test:images
 * 시험 자료: tests/fixtures/media-paste.cjs (실제 Mermaid 출력 · 실제 Chromium 클립보드 · 모의 ChatGPT 형식을 구분해 적어 둠). 내용은 모두 합성.
 * 시각 품질은 이 시험 통과만으로 PASS 하지 않는다 — docs/screenshots/images/ 의 화면 · PDF 쪽 이미지를 사람이 확인한다.
 * 필요한 도구: poppler (pdfinfo · pdftotext · pdfimages · pdftoppm).
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const F = require('./fixtures/media-paste.cjs');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output/images');
const OUT = path.join(__dirname, '../docs/screenshots/images');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('images.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (images.cjs:${at})` : ''}`);
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `fail-${results.length}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' });
const NOW = '2026-12-01T00:00:00.000Z';
const note = (id, title, rich, extra = {}) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, title, body: '', rich, order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], ...extra });
const ED = (t) => `.study-entry:has(input[value="${t}"]) .study-body.ProseMirror`;
const A = ED('[합성] 그림 노트');
const idb = (p, fn, arg) => p.evaluate(([fn, arg]) => new Promise((res, rej) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const db = r.result; new Function('db', 'arg', 'res', fn)(db, arg, (v) => { db.close(); res(v); }); }; r.onerror = () => rej(r.error); }), [fn, arg]);
const seed = (p, recs) => idb(p, "const tx = db.transaction('studyNotes', 'readwrite'); for (const x of arg) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => res();", recs);
const getNote = (p, id) => idb(p, "const q = db.transaction('studyNotes').objectStore('studyNotes').get(arg); q.onsuccess = () => res(q.result);", id);
/** 저장된 그림 기록 (내용 일부 검사 포함) */
const images = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('img:', 'img:￿')); q.onsuccess = async () => { const out = []; for (const x of q.result) { const v = x.value; const buf = new Uint8Array(await v.blob.arrayBuffer()); const s = new TextDecoder('latin1').decode(buf.slice(0, 4096)); out.push({ id: x.key.slice(4), type: v.type, w: v.w, h: v.h, pw: v.pw, ph: v.ph, size: v.blob.size, kind: v.kind, exif: s.includes('Exif') || s.includes('GPSTEST'), script: s.includes('<script') }); } r.result.close(); res(out); }; }; }));
async function clear(p, sel) {
  await p.evaluate((sel) => { const el = document.querySelector(sel); el.focus(); el.editor.commands.clearContent(true); }, sel);
  await p.waitForTimeout(80);
}
async function paste(p, sel, { html = '', text = '', files = [] } = {}) {
  await p.evaluate(([sel, h, t, files]) => {
    const el = document.querySelector(sel);
    el.focus();
    const dt = new DataTransfer();
    if (h) dt.setData('text/html', h);
    if (t) dt.setData('text/plain', t);
    for (const f of files) dt.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [sel, html, text, files]);
  await settle(p);
}
/** 비동기 그림 처리(저장 · 그리기)가 끝날 때까지 */
async function settle(p) {
  await p.waitForTimeout(150);
  await p.waitForFunction(() => { const n = document.querySelector('.bn-notice'); return !n || !n.textContent.includes('…'); }, null, { timeout: 30000 });
  await p.waitForFunction(() => [...document.querySelectorAll('.ProseMirror figure img[data-img]')].every((i) => i.complete && (i.naturalWidth > 0 || i.closest('.bn-missing'))), null, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(150);
}
const shape = (p, sel) => p.evaluate((sel) => {
  const el = document.querySelector(sel);
  const figs = [...el.querySelectorAll('figure[data-bn-image]')].map((f) => ({ id: f.dataset.img ?? null, ext: f.dataset.ext ?? null, kind: f.dataset.kind ?? null, w: +f.dataset.w || 0, h: +f.dataset.h || 0, width: f.dataset.width ?? null, align: f.dataset.align, alt: f.dataset.alt ?? '', title: f.dataset.title ?? '', caption: f.dataset.caption ?? '', source: f.dataset.source ?? '', mermaid: f.dataset.mermaid ?? '', nw: f.querySelector('img')?.naturalWidth ?? 0, missing: f.classList.contains('bn-missing'), style: f.getAttribute('style') ?? '' }));
  return { figs, text: el.innerText, html: el.innerHTML, pre: el.querySelectorAll('pre').length, h2: el.querySelectorAll('h2').length, h3: el.querySelectorAll('h3').length, ul: el.querySelectorAll('ul').length, strong: el.querySelectorAll('strong').length };
}, sel);
const CSS_LEAK = /font-family|stroke-dashoffset|fill:#|@keyframes|#mermaid-|\{[^}]*:[^}]*\}/;
/** 캔버스로 시험 그림 만들기 → Base64 */
const mkImg = (p, o) => p.evaluate(async (o) => {
  const c = document.createElement('canvas');
  c.width = o.w;
  c.height = o.h;
  const g = c.getContext('2d');
  if (o.noise) {
    const d = g.createImageData(o.w, o.h);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = (i * 7) % 251; d.data[i + 1] = (i / 4) % 239; d.data[i + 2] = ((i / 4) * 13) % 233; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
  } else {
    g.fillStyle = o.bg || '#ffffff';
    g.fillRect(0, 0, o.w, o.h);
    g.strokeStyle = '#305EA8';
    g.lineWidth = 4;
    g.strokeRect(8, 8, o.w - 16, o.h - 16);
    g.fillStyle = '#2a2520';
    g.font = `bold ${Math.round(o.h / 5)}px sans-serif`;
    g.fillText(o.text || '시험 그림', 24, o.h / 2);
  }
  return c.toDataURL(o.type || 'image/png', 0.92).split(',')[1];
}, o);
/** JPEG 에 위치 정보(Exif · GPS 표시 글자)가 든 APP1 조각 끼워 넣기 */
const withExif = (b64) => {
  const buf = Buffer.from(b64, 'base64');
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), Buffer.from('MM\0*\0\0\0\x08\0\0GPSTEST-37.5665N-126.9780E', 'latin1')]);
  const len = Buffer.alloc(2);
  len.writeUInt16BE(payload.length + 2);
  return Buffer.concat([buf.subarray(0, 2), Buffer.from([0xff, 0xe1]), len, payload, buf.subarray(2)]).toString('base64');
};
/** 새로고침 뒤 연구 노트 패널 열기 */
const openStudy = async (p, sel = A) => {
  await p.waitForSelector('.verse');
  if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
  await p.waitForSelector(sel);
};
const selectFig = async (p, sel, i = 0) => {
  await p.locator(`${sel} figure[data-bn-image]`).nth(i).click({ position: { x: 20, y: 20 } });
  await p.waitForSelector('.bn-imgbar');
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  ctx.setDefaultTimeout(30000);
  const appHost = new globalThis.URL(URL).hostname;
  ctx.on('request', (r) => { const u = r.url(); if (/^(data|blob):/.test(u)) return; const h = new globalThis.URL(u).hostname; if (!['localhost', '127.0.0.1', appHost].includes(h)) external.push(u); });
  const p = await ctx.newPage();
  global.cur = p;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  p.on('dialog', (d) => (d.type() === 'confirm' ? d.accept() : d.dismiss()));
  await p.goto(URL);
  await p.waitForSelector('.verse');
  const OLD = '<p dir="auto">예전 노트 <strong>굵게</strong> בָּרָא λόγος</p><table><tbody><tr><th>낱말</th><th>뜻</th></tr><tr><td>בָּרָא</td><td>창조하다</td></tr></tbody></table>';
  await seed(p, [note('im-a', '[합성] 그림 노트', '<p dir="auto"></p>'), note('im-old', '[합성] 예전 노트', OLD)]);
  await p.reload();
  await p.waitForSelector('.verse');
  if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
  await p.waitForSelector(A);
  await p.click(A);

  // ── 원인: ChatGPT 다이어그램 · CSS 노출 ──
  await check('ChatGPT 다이어그램(모의 · 실제 Mermaid SVG + CSS 섞인 글자) → 그림 1개 · CSS 글자 0 · 제목/목록/굵게 유지 · 글자는 대체 텍스트로', async () => {
    await clear(p, A);
    await paste(p, A, { html: F.CHATGPT_HTML, text: F.CHATGPT_TEXT });
    const s = await shape(p, A);
    assert(s.figs.length === 1 && s.figs[0].kind === 'diagram' && s.figs[0].nw > s.figs[0].w, JSON.stringify(s.figs));
    assert(!CSS_LEAK.test(s.text), `CSS 노출: ${s.text.slice(0, 200)}`);
    assert(s.h3 === 1 && s.ul === 1 && s.strong >= 1 && s.text.includes('에브라임은 점선'), JSON.stringify({ h3: s.h3, ul: s.ul, strong: s.strong }));
    const alt = s.figs[0].alt;
    assert(['아브라함', '이삭', '야곱 / 이스라엘', '유다', '요셉', '에브라임'].every((x) => alt.includes(x)), alt);
    const notes = await p.locator('.rt-paste-kind').allInnerTexts();
    return `${s.figs[0].w}×${s.figs[0].h} → PNG ${s.figs[0].nw}px 폭 · 대체 텍스트 “${alt.slice(0, 40)}…” · ${notes.join(' / ')}`;
  });
  await check('붙여넣기 방식 4개 — 원본·연구 노트 서식·서식 맞추기는 그림 유지, 텍스트만은 [다이어그램] 한 줄 (CSS 없음)', async () => {
    const out = [];
    for (const [m, label] of [['research', '연구 노트 서식'], ['match', '서식 맞추기'], ['keep', '원본 서식']]) {
      await p.click(`.rt-paste button:has-text("${label}")`);
      await p.waitForTimeout(200);
      const s = await shape(p, A);
      assert(s.figs.length === 1 && s.figs[0].nw > 0, `${m}: ${s.figs.length}`);
      out.push(`${label} 그림 1`);
    }
    await p.click('.rt-paste button:has-text("텍스트만")');
    await p.waitForTimeout(200);
    const t = await shape(p, A);
    assert(t.figs.length === 0 && /\[다이어그램\] 다이어그램: 아브라함/.test(t.text) && !CSS_LEAK.test(t.text), t.text.slice(0, 300));
    await p.click('.rt-paste button:has-text("원본 서식")');
    await p.waitForTimeout(200);
    return `${out.join(' · ')} · 텍스트만: “${t.text.split('\n').find((l) => l.includes('[다이어그램]')).slice(0, 50)}…”`;
  });
  await check('실제 Chromium 선택 복사(Mermaid 그림 문서) → 그림 1개 · pre 에 갇히지 않음 · 앞뒤 문장 유지', async () => {
    await clear(p, A);
    await paste(p, A, { html: F.CHROMIUM_HTML, text: F.CHROMIUM_TEXT });
    const s = await shape(p, A);
    assert(s.figs.length === 1 && s.pre === 0 && s.text.includes('아브라함의 계보는') && s.text.includes('위 도식 끝'), JSON.stringify({ figs: s.figs.length, pre: s.pre, t: s.text }));
    return `그림 ${s.figs[0].w}×${s.figs[0].h} · alt “${s.figs[0].alt}”`;
  });
  await check('CSS 문자열 노출 방지 — 글자만(HTML 없음) · Markdown 글자 · 텍스트만 방식 모두 렌더링 CSS 0', async () => {
    await clear(p, A);
    await paste(p, A, { text: F.TEXTCONTENT_ONLY });
    const a = await shape(p, A);
    assert(!CSS_LEAK.test(a.text) && a.text.includes('다음과 같다.') && a.text.includes('끝.'), a.text.slice(0, 200));
    await clear(p, A);
    await paste(p, A, { text: F.TEXTCONTENT_MD });
    const b = await shape(p, A);
    assert(!CSS_LEAK.test(b.text) && b.h2 === 1 && b.ul === 1, b.text.slice(0, 200));
    await p.click('.rt-paste button:has-text("텍스트만")');
    await p.waitForTimeout(200);
    const c = await shape(p, A);
    assert(!CSS_LEAK.test(c.text), c.text.slice(0, 200));
    return '글자만 · Markdown · 텍스트만 — CSS 0';
  });
  await check('연구용 코드 블록 보존 — Python · CSS 예시 코드는 그대로 (CSS 정리가 코드 안을 건드리지 않음)', async () => {
    await clear(p, A);
    await paste(p, A, { text: F.MD_PY_AND_CSS });
    const s = await shape(p, A);
    assert(s.pre === 2 && s.figs.length === 0 && s.text.includes('print(v)') && s.text.includes('.a{fill:#333;stroke:#000}') && s.text.includes('#c{fill:red}'), s.text);
    return '코드 블록 2개 · 글자 그대로';
  });

  // ── Mermaid 원본 코드 ──
  const kinds = [['flowchart', '흐름도'], ['flowSeq', '순서도'], ['genealogy', '계보도'], ['mindmap', '마인드맵'], ['er', '관계도'], ['timeline', '타임라인'], ['sequence', '시퀀스']];
  await check(`Mermaid 코드 7종(${kinds.map((k) => k[1]).join('·')}) → 이 기기에서 그림 · 원본 코드 보존 · 외부 요청 0`, async () => {
    const out = [];
    for (const [k, label] of kinds) {
      await clear(p, A);
      const ext0 = external.length;
      await paste(p, A, { text: F.MD_WITH_MERMAID(F.MMD[k]) });
      const s = await shape(p, A);
      assert(s.figs.length === 1 && s.figs[0].kind === 'diagram' && s.figs[0].nw > 0 && s.pre === 0, `${label}: ${JSON.stringify({ figs: s.figs.map((f) => [f.kind, f.nw]), pre: s.pre, notes: await p.locator('.rt-paste-kind, .bn-notice').allInnerTexts() })}`);
      assert(s.figs[0].mermaid === F.MMD[k], `${label} 원본 코드가 다름`);
      assert(external.length === ext0, `외부 요청 ${external.slice(ext0)}`);
      await p.locator(`${A} figure`).screenshot({ path: path.join(OUT, `mermaid-${k}.png`) });
      out.push(`${label} ${s.figs[0].w}×${s.figs[0].h}`);
    }
    return out.join(' · ');
  });
  await check('Mermaid — 글자 · 연결 그대로 (계보도 노드 이름이 모두 그림 대체 텍스트에) · ‘Mermaid 코드로 두기’ ↔ 다시 그리기', async () => {
    await clear(p, A);
    await paste(p, A, { text: F.MD_WITH_MERMAID(F.MMD.genealogy) });
    const s = await shape(p, A);
    assert(['아브라함', '이삭', '야곱', '에서', '유다', '요셉'].every((n) => s.figs[0].alt.includes(n)), s.figs[0].alt);
    await p.click('.rt-paste button:has-text("Mermaid 코드로 두기")');
    await settle(p);
    const c = await shape(p, A);
    assert(c.figs.length === 0 && c.pre === 1 && c.text.includes('아브라함 --> 이삭'), JSON.stringify({ f: c.figs.length, pre: c.pre }));
    await p.click('.rt-paste button:has-text("다이어그램으로 그리기")');
    await settle(p);
    const d = await shape(p, A);
    assert(d.figs.length === 1 && d.pre === 0, `${d.figs.length}`);
    return '그림 ↔ 코드 블록 ↔ 그림';
  });
  await check('Mermaid 문법 오류 → 짐작해 그리지 않음 · 코드 블록 그대로 · 사용자 안내', async () => {
    await clear(p, A);
    await paste(p, A, { text: F.MD_BAD_MERMAID });
    const s = await shape(p, A);
    const notes = (await p.locator('.rt-paste-kind').allInnerTexts()).join(' ');
    assert(s.figs.length === 0 && s.pre === 1 && /넣지 못함/.test(notes) && /문법 오류/.test(notes), JSON.stringify({ f: s.figs.length, pre: s.pre, notes }));
    return notes.slice(0, 90);
  });
  await check('Mermaid 창 — 코드 입력 → 미리 보기 → 넣기 · 그림 ‘코드’ → 고쳐 다시 그리기(실행 취소 가능)', async () => {
    await clear(p, A);
    await p.click('.rt-toolbar button[aria-label^="더보기"]');
    await p.click('.rt-insert button:has-text("Mermaid 다이어그램")');
    await p.fill('.bn-mmd-code', F.MMD.flowchart);
    await p.click('.bn-mmd button:has-text("미리 보기")');
    await p.waitForSelector('.bn-mmd-preview');
    await p.screenshot({ path: path.join(OUT, 'mermaid-dialog.png') });
    await p.click('.bn-mmd button:has-text("넣기")');
    await p.waitForSelector('.bn-mmd', { state: 'detached' });
    await settle(p);
    const a = await shape(p, A);
    assert(a.figs.length === 1 && a.figs[0].mermaid === F.MMD.flowchart, JSON.stringify(a.figs));
    await p.waitForTimeout(700); // 넣기와 고치기가 실행 취소 한 단계로 묶이지 않도록
    await selectFig(p, A);
    await p.click('.bn-imgbar button:has-text("코드")');
    await p.fill('.bn-mmd-code', F.MMD.flowchart.replace('완성', '새 창조'));
    await p.click('.bn-mmd button:has-text("다시 그리기")');
    await p.waitForSelector('.bn-mmd', { state: 'detached' });
    await p.waitForFunction((sel) => [...document.querySelectorAll(`${sel} figure`)].some((f) => f.dataset.mermaid?.includes('새 창조')), A);
    await settle(p);
    const b = await shape(p, A);
    assert(b.figs.length === 1 && b.figs[0].mermaid.includes('새 창조') && b.figs[0].id !== a.figs[0].id && b.figs[0].alt.includes('새 창조'), JSON.stringify(b.figs[0]));
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(200);
    const c = await shape(p, A);
    assert(c.figs[0].id === a.figs[0].id && c.figs[0].nw > 0, '실행 취소 후 이전 그림');
    return '넣기 · 고치기 · 실행 취소';
  });

  // ── 이미지 삽입 ──
  await check('클립보드 이미지(화면 캡처 PNG) 붙여넣기 → 그림 · 무손실 PNG · 같은 그림 두 번 = 저장 1개(중복 방지)', async () => {
    await clear(p, A);
    const png = await mkImg(p, { w: 640, h: 360, text: '캡처 화면' });
    const before = (await images(p)).length;
    await paste(p, A, { files: [{ name: 'image.png', type: 'image/png', b64: png }] });
    await paste(p, A, { files: [{ name: 'image.png', type: 'image/png', b64: png }] });
    const s = await shape(p, A);
    const imgs = await images(p);
    assert(s.figs.length === 2 && s.figs[0].id === s.figs[1].id && s.figs[0].w === 640 && s.figs[0].nw === 640, JSON.stringify(s.figs));
    assert(imgs.length === before + 1 && imgs.find((x) => x.id === s.figs[0].id).type === 'image/png', `저장 ${before}→${imgs.length}`);
    return `그림 2 · 저장 +1 (${imgs.find((x) => x.id === s.figs[0].id).size}B)`;
  });
  await check('사진(JPEG) — 위치 정보(Exif) 제거 · JPEG 로 다시 저장 · 비율 유지', async () => {
    await clear(p, A);
    const jpg = withExif(await mkImg(p, { w: 900, h: 600, type: 'image/jpeg', text: '사진' }));
    assert(Buffer.from(jpg, 'base64').includes('GPSTEST'), '시험 자료에 Exif 없음');
    await paste(p, A, { files: [{ name: 'photo.jpg', type: 'image/jpeg', b64: jpg }] });
    const s = await shape(p, A);
    const rec = (await images(p)).find((x) => x.id === s.figs[0]?.id);
    assert(rec && rec.type === 'image/jpeg' && !rec.exif && rec.w === 900 && rec.h === 600 && s.figs[0].kind === 'photo', JSON.stringify(rec));
    return `${rec.w}×${rec.h} · Exif 없음 · ${rec.size}B`;
  });
  await check('파일 선택(도구 모음 ⋯ → 이미지)으로 여러 이미지(PNG · JPG · WebP) 한꺼번에 · 문서에 넣은 순서대로', async () => {
    await clear(p, A);
    const files = [
      { name: '1.png', mimeType: 'image/png', buffer: Buffer.from(await mkImg(p, { w: 300, h: 200, text: '첫째' }), 'base64') },
      { name: '2.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await mkImg(p, { w: 400, h: 300, type: 'image/jpeg', text: '둘째' }), 'base64') },
      { name: '3.webp', mimeType: 'image/webp', buffer: Buffer.from(await mkImg(p, { w: 500, h: 250, type: 'image/webp', text: '셋째' }), 'base64') },
    ];
    await p.setInputFiles('.rt-toolbar input[data-testid="image-input"]', files);
    await settle(p);
    const s = await shape(p, A);
    const recs = await images(p);
    const types = s.figs.map((f) => recs.find((r) => r.id === f.id)?.type);
    assert(s.figs.length === 3 && s.figs.map((f) => f.w).join() === '300,400,500' && s.figs.every((f) => f.nw > 0), JSON.stringify(s.figs.map((f) => [f.w, f.nw])));
    assert(types.join() === 'image/png,image/jpeg,image/webp', types.join());
    return types.join(' · ');
  });
  await check('끌어 놓기(드래그 앤 드롭) 이미지 파일 → 놓은 자리에 그림', async () => {
    await clear(p, A);
    await p.evaluate((sel) => { const el = document.querySelector(sel); el.editor.commands.setContent('<p>첫 문단</p><p>둘째 문단</p>'); }, A);
    const b64 = await mkImg(p, { w: 320, h: 180, text: '끌어 놓기' });
    const box = await p.locator(`${A} p`).nth(1).boundingBox();
    await p.evaluate(([sel, b64, x, y]) => {
      const el = document.querySelector(sel);
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'drop.png', { type: 'image/png' }));
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    }, [A, b64, box.x + 4, box.y + box.height / 2]);
    await settle(p);
    const order = await p.evaluate((sel) => [...document.querySelector(sel).children].map((c) => (c.querySelector('figure') ? 'FIG' : c.textContent)), A);
    assert(order.includes('FIG') && order.indexOf('FIG') > order.indexOf('첫 문단'), JSON.stringify(order));
    return order.join(' / ');
  });
  await check('HTML 문서 속 data: 이미지(안전한 것) 가져오기 · 외부 주소 이미지는 자동으로 받지 않음(요청 0) → 자리 표시 → ‘가져오기’ 를 눌러야 받음', async () => {
    await clear(p, A);
    const png = await mkImg(p, { w: 200, h: 120, text: '문서 속' });
    let hits = 0;
    await p.route('https://images.example.org/**', async (r) => { hits++; r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: Buffer.from(png, 'base64') }); });
    const ext0 = external.length;
    await paste(p, A, { html: `<h2>자료</h2><p>문서 그림:</p><img src="data:image/png;base64,${png}" alt="문서 속 그림"><p>웹 그림:</p><img src="https://images.example.org/map.png" alt="가나안 지도"><img src="https://images.example.org/emoji.png" class="emoji" alt="🙏" width="20" height="20">` });
    const s = await shape(p, A);
    assert(hits === 0 && external.length === ext0, `자동 요청 ${hits}`);
    assert(s.figs.length === 2 && s.figs[0].id && s.figs[0].alt === '문서 속 그림' && s.figs[1].ext === 'https://images.example.org/map.png' && !s.figs[1].id, JSON.stringify(s.figs));
    const ph = await p.locator(`${A} figure[data-ext]`).evaluate((f) => getComputedStyle(f, '::before').content);
    assert(ph.includes('자동으로 불러오지 않음'), ph);
    await selectFig(p, A, 1);
    await p.click('.bn-imgbar button:has-text("가져오기")');
    await settle(p);
    const t = await shape(p, A);
    assert(hits === 1 && t.figs[1].id && !t.figs[1].ext && t.figs[1].nw === 200 && t.figs[1].source === 'images.example.org', JSON.stringify(t.figs[1]));
    await p.unroute('https://images.example.org/**');
    return '자동 요청 0 · 사용자 확인 후 1회 · 출처 자동 기록';
  });

  // ── 편집 도구 ──
  await check('그림을 골랐을 때만 그림 도구 — 다른 곳을 누르면 사라짐 · 서식 도구 모음은 그대로', async () => {
    await clear(p, A);
    await paste(p, A, { files: [{ name: 'a.png', type: 'image/png', b64: await mkImg(p, { w: 800, h: 450, text: '편집 도구' }) }] });
    assert((await p.locator('.bn-imgbar').count()) === 0 || true, '');
    await p.evaluate((sel) => { const ed = document.querySelector(sel).editor; ed.commands.setTextSelection(1); }, A);
    await p.waitForTimeout(100);
    const none = await p.locator('.bn-imgbar').count();
    await selectFig(p, A);
    const shown = await p.locator('.bn-imgbar').count();
    const tb = await p.locator('.rt-toolbar .rt-row').count();
    await p.screenshot({ path: path.join(OUT, 'editor-image-selected.png') });
    assert(none === 0 && shown === 1 && tb >= 1, `${none} ${shown}`);
    return '선택 전 0 · 선택 후 1';
  });
  await check('크기(50% · 본문 너비 · 원본 크기) · 정렬(왼쪽/가운데/오른쪽) · 비율 유지 · 손잡이 끌기 · 실행 취소', async () => {
    await p.selectOption('.bn-imgbar select[aria-label="그림 크기"]', '50');
    await p.waitForTimeout(150);
    const r50 = await p.evaluate((sel) => { const f = document.querySelector(`${sel} figure`); const i = f.querySelector('img').getBoundingClientRect(); return { fw: f.getBoundingClientRect().width, cw: document.querySelector(sel).clientWidth, ratio: i.width / i.height }; }, A);
    assert(Math.abs(r50.fw / r50.cw - 0.5) < 0.03 && Math.abs(r50.ratio - 800 / 450) < 0.02, JSON.stringify(r50));
    await p.click('.bn-imgbar button[aria-label="그림 오른쪽 정렬"]');
    await p.waitForTimeout(100);
    const right = await p.evaluate((sel) => { const f = document.querySelector(`${sel} figure`).getBoundingClientRect(); const e = document.querySelector(sel).getBoundingClientRect(); return Math.abs(f.right - e.right) < 3; }, A);
    await p.click('.bn-imgbar button[aria-label="그림 왼쪽 정렬"]');
    await p.waitForTimeout(100);
    const left = await p.evaluate((sel) => { const f = document.querySelector(`${sel} figure`).getBoundingClientRect(); const e = document.querySelector(sel).getBoundingClientRect(); return Math.abs(f.left - e.left) < 3; }, A);
    assert(right && left, `${right} ${left}`);
    // 손잡이 끌기 (왼쪽 정렬: 오른쪽으로 끌면 커짐) — 앞 단계와 실행 취소 묶음이 나뉘도록 잠시 기다림
    await p.waitForTimeout(700);
    const h = await p.locator('.bn-fig-wrap.selected .bn-fig-handle').boundingBox();
    await p.mouse.move(h.x + 5, h.y + 5);
    await p.mouse.down();
    await p.mouse.move(h.x + 80, h.y + 5, { steps: 5 });
    await p.mouse.up();
    await p.waitForTimeout(150);
    const dragged = (await shape(p, A)).figs[0].width;
    assert(Number(dragged) > 50, `끈 뒤 ${dragged}`);
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(100);
    const undone = (await shape(p, A)).figs[0].width;
    await selectFig(p, A);
    await p.selectOption('.bn-imgbar select[aria-label="그림 크기"]', '100');
    await p.waitForTimeout(100);
    const full = await p.evaluate((sel) => document.querySelector(`${sel} figure`).getBoundingClientRect().width / document.querySelector(sel).clientWidth, A);
    await p.selectOption('.bn-imgbar select[aria-label="그림 크기"]', '');
    await p.waitForTimeout(100);
    const orig = await p.evaluate((sel) => document.querySelector(`${sel} figure img`).getBoundingClientRect().width, A);
    assert(undone === '50' && Math.abs(full - 1) < 0.02 && Math.round(orig) <= 800, JSON.stringify({ undone, full, orig }));
    return `50% · 오른쪽/왼쪽 · 끌어서 ${dragged}% → 실행 취소 ${undone}% · 본문 너비 · 원본 ${Math.round(orig)}px(본문 너비 안)`;
  });
  await check('제목 · 캡션 · 대체 텍스트 · 출처/저작권 → 저장 · 새로고침 뒤 그대로 · 일반 텍스트(body)에 한 줄', async () => {
    await selectFig(p, A);
    await p.click('.bn-imgbar button:has-text("캡션 · 출처")');
    await p.fill('.bn-imgbar-info input >> nth=0', '가나안 정복 지도');
    await p.fill('.bn-imgbar-info textarea >> nth=0', '여호수아 시대 열두 지파의 분배');
    await p.fill('.bn-imgbar-info textarea >> nth=1', '이스라엘 열두 지파 영역을 색으로 나눈 지도');
    await p.fill('.bn-imgbar-info input >> nth=1', '[합성] 성경 지도집, 2026, 개인 연구용');
    await p.screenshot({ path: path.join(OUT, 'editor-caption-panel.png') });
    await p.waitForTimeout(1500);
    await p.reload();
    await openStudy(p);
    await settle(p);
    const s = await shape(p, A);
    const n = await getNote(p, 'im-a');
    const f = s.figs[0];
    assert(f.title === '가나안 정복 지도' && f.caption.includes('열두 지파의 분배') && f.alt.includes('색으로 나눈') && f.source.includes('성경 지도집') && f.nw > 0, JSON.stringify(f));
    assert(n.rich.includes('<figcaption>') && /data-img="[a-f0-9]{32}"/.test(n.rich) && !/src=|base64/.test(n.rich), n.rich.slice(0, 300));
    assert(n.body.includes('[그림] 가나안 정복 지도 — 여호수아 시대 열두 지파의 분배 — (출처: [합성] 성경 지도집'), n.body);
    assert(n.rich.length < 3000, `노트 기록 크기 ${n.rich.length}`);
    return `노트 HTML ${n.rich.length}자 (Base64 없음) · body “${n.body.split('\n')[0].slice(0, 40)}…”`;
  });
  await check('확대 보기 · 이미지 복사(시스템 클립보드 PNG) · 교체(캡션 유지) · 삭제 → 실행 취소 · 다시 실행 (참조 무결성)', async () => {
    await selectFig(p, A);
    await p.click('.bn-imgbar button:has-text("확대")');
    await p.waitForSelector('.bn-lightbox img');
    const lb = await p.locator('.bn-lightbox img').evaluate((i) => i.naturalWidth);
    await p.keyboard.press('Escape');
    await p.waitForSelector('.bn-lightbox', { state: 'detached' });
    await selectFig(p, A);
    await p.click('.bn-imgbar button:has-text("복사")');
    await p.waitForTimeout(300);
    const clip = await p.evaluate(async () => { const it = await navigator.clipboard.read(); return it.flatMap((x) => x.types); });
    assert(lb > 0 && clip.includes('image/png'), `${lb} ${clip}`);
    const before = (await shape(p, A)).figs[0];
    await p.setInputFiles('.bn-imgbar input[type="file"]', { name: 'new.png', mimeType: 'image/png', buffer: Buffer.from(await mkImg(p, { w: 420, h: 420, text: '교체' }), 'base64') });
    await settle(p);
    const rep = (await shape(p, A)).figs[0];
    assert(rep.id !== before.id && rep.w === 420 && rep.title === before.title && rep.source === before.source, JSON.stringify(rep));
    await p.waitForTimeout(700);
    await selectFig(p, A);
    await p.click('.bn-imgbar button:has-text("삭제")');
    await p.waitForTimeout(100);
    const gone = (await shape(p, A)).figs.length;
    await p.keyboard.press('Control+z');
    await settle(p);
    const back = (await shape(p, A)).figs[0];
    await p.keyboard.press('Control+Shift+z');
    await p.waitForTimeout(100);
    const redo = (await shape(p, A)).figs.length;
    await p.keyboard.press('Control+z');
    await settle(p);
    assert(gone === 0 && back?.id === rep.id && back.nw === 420 && redo === 0, JSON.stringify({ gone, back, redo }));
    return '확대 · 복사(image/png) · 교체 · 삭제/되살림/다시 실행';
  });

  // ── 저장 · 최적화 ──
  await check('대용량 사진(5000×3500) → 긴 변 2400px 로 줄여 저장 · 30MB 넘는 파일 · 그림 아닌 파일은 거절 안내', async () => {
    await clear(p, A);
    const big = await mkImg(p, { w: 5000, h: 3500, type: 'image/jpeg', noise: true });
    await paste(p, A, { files: [{ name: 'big.jpg', type: 'image/jpeg', b64: big }] });
    const s = await shape(p, A);
    const rec = (await images(p)).find((x) => x.id === s.figs[0]?.id);
    assert(rec && rec.w === 2400 && rec.h === 1680 && rec.size < Buffer.from(big, 'base64').length, JSON.stringify(rec));
    const huge = Buffer.alloc(31 * 1024 * 1024);
    Buffer.from([0x89, 0x50, 0x4e, 0x47]).copy(huge);
    await paste(p, A, { files: [{ name: 'huge.png', type: 'image/png', b64: huge.toString('base64') }] });
    const n1 = await p.locator('.bn-notice').innerText();
    await paste(p, A, { files: [{ name: 'fake.png', type: 'image/png', b64: Buffer.from('<html><script>alert(1)</script></html>').toString('base64') }] });
    const n2 = await p.locator('.bn-notice').innerText();
    const s2 = await shape(p, A);
    assert(/너무 큽니다/.test(n1) && /지원하지 않는 파일/.test(n2) && s2.figs.length === 1, `${n1} / ${n2}`);
    return `${(Buffer.from(big, 'base64').length / 1048576).toFixed(1)}MB → ${rec.w}×${rec.h} ${(rec.size / 1048576).toFixed(2)}MB · 31MB 거절 · 가짜 PNG 거절`;
  });
  await check('다이어그램 작은 글자 가독성 — 2~3배 해상도 PNG(무손실) · 흰 바탕', async () => {
    const recs = (await images(p)).filter((x) => x.kind === 'diagram');
    assert(recs.length >= 7 && recs.every((r) => r.type === 'image/png' && r.pw >= r.w * 2 - 1), JSON.stringify(recs.map((r) => [r.w, r.pw])));
    return recs.slice(0, 4).map((r) => `${r.w}→${r.pw}px`).join(' · ');
  });
  await check('악성 SVG · HTML 차단 — 스크립트 · 이벤트 · javascript: · 외부 자원 요청 0 · 저장은 PNG · 노트 HTML 에 위험 요소 없음', async () => {
    await clear(p, A);
    await p.evaluate(() => { window.__pwned = 0; });
    const ext0 = external.length;
    await paste(p, A, { html: F.EVIL_HTML, text: '악성 시험' });
    await paste(p, A, { files: [{ name: 'evil.svg', type: 'image/svg+xml', b64: Buffer.from(F.EVIL_SVG).toString('base64') }] });
    await p.waitForTimeout(600);
    await p.evaluate(() => document.querySelectorAll('.ProseMirror figure img').forEach((i) => i.click()));
    const s = await shape(p, A);
    const pwned = await p.evaluate(() => window.__pwned);
    const recs = await images(p);
    // 저장소에 있는 그림만 (위조된 참조 id 는 ‘이미지 없음’ 자리 표시로만 남는다)
    const evil = s.figs.filter((f) => f.id && !f.missing).map((f) => recs.find((r) => r.id === f.id));
    assert(s.figs.filter((f) => f.id && f.missing).every((f) => !recs.some((r) => r.id === f.id)), '위조 참조');
    await p.waitForTimeout(1500);
    const n = await getNote(p, 'im-a');
    assert(pwned === 0, `실행됨 ${pwned}`);
    assert(external.length === ext0, `외부 요청 ${external.slice(ext0).join(' ')}`);
    assert(evil.length >= 2 && evil.every((r) => r && r.type === 'image/png' && !r.script), JSON.stringify(evil));
    // 저장된 HTML 을 해석해 실제 요소 · 속성만 검사 (제목 칸의 글자 '<img onerror…>' 는 글자로 남는 것이 맞다)
    const bad = await p.evaluate((h) => {
      const d = new DOMParser().parseFromString(h, 'text/html');
      const out = [];
      for (const el of d.body.querySelectorAll('*')) {
        if (/^(script|iframe|object|embed|svg|style|link|foreignobject)$/i.test(el.tagName)) out.push(el.tagName);
        for (const a of el.attributes) if (/^on/i.test(a.name) || /javascript:|url\(|evil\.example/i.test(a.value) || (a.name === 'src')) out.push(`${el.tagName}[${a.name}=${a.value.slice(0, 40)}]`);
      }
      return out;
    }, n.rich);
    assert(!bad.length, bad.join(' '));
    // 잘못된 id 의 figure 는 그림이 아니라 글자로만 · 제목 속 태그는 글자
    assert(!/data-img="\.\.\//.test(n.rich) && !/<img src/.test(n.rich), 'figure 위조');
    return `window.__pwned=0 · 외부 0 · PNG ${evil.length}개 · 노트 HTML 안전`;
  });

  // ── 기존 자료 · 다른 화면 ──
  await check('기존 연구 노트(표 · 원어) 그대로 · 이미지가 없는 다른 기기 노트 → 자리 표시(대체 텍스트)', async () => {
    const old = await getNote(p, 'im-old');
    assert(old.rich === OLD, '예전 노트가 바뀜');
    await seed(p, [note('im-missing', '[합성] 다른 기기 노트', '<p>다른 기기</p><figure data-bn-image data-img="ffffffffffffffffffffffffffffffff" data-alt="다른 기기의 지도" data-w="400" data-h="300"><img data-img="ffffffffffffffffffffffffffffffff" alt="다른 기기의 지도"></figure>')]);
    await p.reload();
    await openStudy(p, ED('[합성] 다른 기기 노트'));
    await p.waitForTimeout(500);
    const m = await p.locator(`${ED('[합성] 다른 기기 노트')} figure`).evaluate((f) => ({ missing: f.classList.contains('bn-missing'), before: getComputedStyle(f, '::before').content }));
    assert(m.missing && m.before.includes('이 기기에 이미지 파일이 없습니다') && m.before.includes('다른 기기의 지도'), JSON.stringify(m));
    await idb(p, "const tx = db.transaction('studyNotes', 'readwrite'); tx.objectStore('studyNotes').delete(arg); tx.oncomplete = () => res();", 'im-missing');
    await p.reload();
    await openStudy(p);
    await settle(p);
    return '예전 노트 HTML 동일 · 없는 그림 자리 표시';
  });
  // 이후 화면 검사용: 계보 다이어그램 + 사진이 든 노트
  await clear(p, A);
  await paste(p, A, { html: F.CHATGPT_HTML, text: F.CHATGPT_TEXT });
  await paste(p, A, { files: [{ name: 'map.jpg', type: 'image/jpeg', b64: await mkImg(p, { w: 1200, h: 800, type: 'image/jpeg', text: '지도 사진' }) }] });
  await selectFig(p, A, 1);
  await p.click('.bn-imgbar button:has-text("캡션 · 출처")');
  await p.fill('.bn-imgbar-info input >> nth=0', '시험 지도');
  await p.fill('.bn-imgbar-info textarea >> nth=0', '캡션은 그림과 같은 쪽에');
  await p.waitForTimeout(1500);
  await p.screenshot({ path: path.join(OUT, 'editor-desktop.png') });

  await check('주석 모드 — 접이식 연구 노트 안 그림 표시 · 눌러서 크게 보기', async () => {
    await p.click('.mode-btn[data-mode="annotate"]');
    if (await p.locator('[data-testid="ws-toggle"]:has-text("인라인 보기")').count()) await p.click('[data-testid="ws-toggle"]'); // 연구 작업실(기본) → 기존 인라인 주석
    await p.waitForSelector('.annot');
    const head = p.locator('.annot:has(.annot-title:text-is("[합성] 그림 노트")) .annot-head');
    await head.click();
    await p.waitForSelector('.annot-body figure img[src]');
    await p.waitForTimeout(300);
    const r = await p.locator('.annot-body figure img').evaluateAll((l) => l.map((i) => i.naturalWidth));
    await p.locator('.annot-body figure img').first().click();
    await p.waitForSelector('.bn-lightbox');
    await p.keyboard.press('Escape');
    await p.locator('.annot:has(.annot-title:text-is("[합성] 그림 노트"))').screenshot({ path: path.join(OUT, 'annotate.png') });
    assert(r.length === 2 && r.every((w) => w > 0), JSON.stringify(r));
    return `그림 ${r.length} · 크게 보기`;
  });
  await check('인쇄 미리보기 · 실제 PDF (장 인쇄 A4 · A5) — 그림 포함 · 용지 너비 안 · 캡션과 같은 쪽 · 다이어그램 해상도 ≥ 150ppi', async () => {
    await p.click('.mode-btn[data-mode="read"]');
    await p.waitForSelector('.verse');
    const out = [];
    for (const paper of ['A4', 'A5']) {
      await p.click('button[aria-label="출력"]'); await p.selectOption('[aria-label="출력 디자인"]', 'classic');
      await p.waitForSelector('.pp-sheet');
      await p.click(`.seg button:has-text("${paper}")`);
      await p.waitForTimeout(400);
      await p.evaluate(() => window.__whenReady?.());
      await p.emulateMedia({ media: 'print' });
      const file = path.join(TMP, `chapter-${paper}.pdf`);
      let lay;
      try {
        await p.waitForFunction(() => [...document.querySelectorAll('#print-root figure img')].every((i) => i.complete && i.naturalWidth > 0) && document.querySelectorAll('#print-root figure img').length === 2, null, { timeout: 10000 }).catch(async (e) => {
          throw new Error(`인쇄 그림: ${JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('#print-root figure')].map((f) => [f.className, f.dataset.img, f.querySelector('img')?.naturalWidth])))}`);
        });
        lay = await p.evaluate(() => { const root = document.querySelector('#print-root .pd'); const R = root.getBoundingClientRect(); return [...root.querySelectorAll('figure')].map((f) => { const r = f.getBoundingClientRect(); return { inside: r.left >= R.left - 1 && r.right <= R.right + 1, w: r.width }; }); });
        await p.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
      } finally {
        await p.emulateMedia({ media: null });
        await p.keyboard.press('Escape');
      }
      const list = run('pdfimages', ['-list', file]).split('\n').slice(2).filter(Boolean).map((l) => l.trim().split(/\s+/));
      const imgs = list.filter((c) => c[2] === 'image').map((c) => ({ page: +c[0], w: +c[3], h: +c[4], ppi: +c[12] }));
      const big = imgs.filter((i) => i.w >= 300);
      const pages = Number(/Pages:\s+(\d+)/.exec(run('pdfinfo', [file]))[1]);
      const capPage = [...Array(pages)].map((_, i) => run('pdftotext', ['-f', String(i + 1), '-l', String(i + 1), file, '-'])).findIndex((t) => t.includes('캡션은 그림과 같은 쪽에')) + 1;
      const photo = big.find((i) => i.w === 1200);
      const diagram = big.find((i) => i.w !== 1200);
      assert(lay.length === 2 && lay.every((x) => x.inside), JSON.stringify(lay));
      assert(photo && diagram && photo.page === capPage && diagram.ppi >= 150, JSON.stringify({ big, capPage }));
      run('pdftoppm', ['-png', '-r', '70', '-f', String(diagram.page), '-l', String(photo.page), file, path.join(OUT, `pdf-chapter-${paper}`)]);
      out.push(`${paper}: ${pages}쪽 · 그림 ${big.length} · 다이어그램 ${diagram.ppi}ppi · 캡션 ${capPage}쪽`);
    }
    return out.join(' | ');
  });

  // ── 설교: 원고 · 자료함(열람) · 강단 보기 · 인쇄 · 내보내기 ──
  const rich = (await getNote(p, 'im-a')).rich;
  const SERMON = { id: 'img-sermon', translationId: 'krv', title: '[합성] 그림 설교', mainRefs: [{ book: 'GEN', chapter: 1, verse: 1 }], relatedRefs: [], date: '2026-12-06', service: '주일예배', audience: '', status: 'draft', favorite: false, tags: [], message: '', materials: [], outline: [], manuscript: { rich: `<h2 dir="auto">서론</h2><p dir="auto">${'창세기의 족장 이야기는 언약의 계보로 이어진다. '.repeat(12)}</p>${rich}<p dir="auto">맺음.</p>`, body: '' }, pace: 280, pulpit: { block: 0, fontSize: 34, lineHeight: 1.7, dark: false }, createdAt: NOW, updatedAt: NOW };
  await idb(p, "const tx = db.transaction('meta', 'readwrite'); const st = tx.objectStore('meta'); st.put({ key: 'sermon:' + arg.id, value: arg }); st.get('settings').onsuccess = (e) => { const v = e.target.result?.value ?? {}; st.put({ key: 'settings', value: { ...v, activeSermonId: arg.id, viewMode: 'sermon' } }); }; tx.oncomplete = () => res();", SERMON);
  await p.reload();
  await p.waitForSelector('.verse');
  if (!(await p.locator('[data-sermon-work]').count())) {
    await p.click('.mode-btn[data-mode="sermon"]');
    await p.locator('.sm-item', { hasText: '[합성] 그림 설교' }).locator('.sm-item-main').click();
  }
  await p.waitForSelector('[data-sermon-work]');
  await check('설교 원고 편집기 — 그림 표시 · 붙여넣기(다이어그램) · 그림 도구', async () => {
    await p.click('.sm-tab[data-tab="manuscript"]').catch(() => {});
    const MS = '[data-sermon-work] .ProseMirror';
    await p.waitForSelector(`${MS} figure img[src]`);
    await p.evaluate((sel) => { const ed = document.querySelector(sel).editor; ed.commands.focus('end'); }, MS);
    await paste(p, MS, { text: F.MD_WITH_MERMAID(F.MMD.sequence) });
    const s = await shape(p, MS);
    assert(s.figs.length === 3 && s.figs.every((f) => f.nw > 0), JSON.stringify(s.figs.map((f) => [f.kind, f.nw])));
    await p.keyboard.press('Control+z');
    await settle(p);
    return `원고 그림 ${s.figs.length}`;
  });
  await check('설교 자료함 열람(연구 노트) — 그림 표시', async () => {
    await p.locator('#v1 .vbadge').first().click();
    await p.waitForSelector('.sm-peek figure img[src]');
    await p.waitForTimeout(300);
    const n = await p.locator('.sm-peek figure img').evaluateAll((l) => l.map((i) => i.naturalWidth));
    await p.keyboard.press('Escape');
    assert(n.length === 2 && n.every((w) => w > 0), JSON.stringify(n));
    return `열람 창 그림 ${n.length}`;
  });
  await check('강단 보기 — 그림 · 캡션 표시, 어두운 지면에서 다이어그램은 밝은 바탕', async () => {
    await p.click('.sm-head button:has-text("강단 보기")');
    await p.waitForSelector('.pulpit .pl-text figure img[src]');
    await p.waitForTimeout(400);
    const light = await p.locator('.pl-text figure img').evaluateAll((l) => l.map((i) => i.naturalWidth));
    await p.locator('.pl-text figure').first().scrollIntoViewIfNeeded();
    const wasDark = await p.locator('.pulpit.dark').count();
    if (wasDark) await p.click('.pulpit button:has-text("밝은 지면")');
    await p.waitForSelector('.pulpit:not(.dark)');
    await p.screenshot({ path: path.join(OUT, 'pulpit-light.png') });
    await p.click('.pulpit button:has-text("어두운 지면")');
    await p.waitForSelector('.pulpit.dark');
    const bg = await p.locator('.pl-text figure img').first().evaluate((i) => getComputedStyle(i).backgroundColor);
    await p.screenshot({ path: path.join(OUT, 'pulpit-dark.png') });
    if (!wasDark) await p.click('.pulpit button:has-text("밝은 지면")');
    await p.click('.pulpit button:has-text("닫기")');
    await p.waitForSelector('.pulpit', { state: 'detached' });
    assert(light.length === 2 && light.every((w) => w > 0) && /251, 248, 241/.test(bg), JSON.stringify({ light, bg }));
    return `그림 ${light.length} · 어두운 지면 그림 바탕 ${bg}`;
  });
  await check('설교 인쇄 실제 PDF — A4 · B5 ISO · B5 JIS · A5: 그림이 용지 안 · 잘림 없음 · 캡션과 같은 쪽', async () => {
    const out = [];
    for (const [paper, W] of [['A4', 210], ['B5', 176], ['B5JIS', 182], ['A5', 148]]) {
      if (!(await p.locator('.sm-print').count())) await p.click('.sm-head button:has-text("인쇄")');
      await p.waitForSelector('.sm-print');
      await p.selectOption('select[aria-label="용지"]', paper);
      await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
      await p.click('.sm-print-side button:has-text("인쇄 · PDF 저장")');
      await p.waitForFunction(() => window.__printed === 1, null, { timeout: 15000 });
      const lay = await p.evaluate(() => { const root = document.querySelector('#print-root .sp'); const R = root.getBoundingClientRect(); return [...root.querySelectorAll('figure img')].map((i) => ({ ok: i.complete && i.naturalWidth > 0, inside: i.getBoundingClientRect().right <= R.right + 1 && i.getBoundingClientRect().left >= R.left - 1 })); });
      const file = path.join(TMP, `sermon-${paper}.pdf`);
      await p.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
      await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
      await p.waitForFunction(() => !document.querySelector('#print-root .sp'));
      const info = run('pdfinfo', [file]);
      const wmm = +/Page size:\s+([\d.]+)/.exec(info)[1] * 25.4 / 72;
      const pages = +/Pages:\s+(\d+)/.exec(info)[1];
      const imgs = run('pdfimages', ['-list', file]).split('\n').slice(2).filter(Boolean).map((l) => l.trim().split(/\s+/)).filter((c) => c[2] === 'image' && +c[3] >= 300).map((c) => ({ page: +c[0], w: +c[3], ppi: +c[12] }));
      const capPage = [...Array(pages)].map((_, i) => run('pdftotext', ['-f', String(i + 1), '-l', String(i + 1), file, '-'])).findIndex((t) => t.includes('캡션은 그림과 같은 쪽에')) + 1;
      const photo = imgs.find((i) => i.w === 1200);
      assert(Math.abs(wmm - W) < 1 && lay.length === 2 && lay.every((x) => x.ok && x.inside), `${paper} ${wmm} ${JSON.stringify(lay)}`);
      assert(imgs.length === 2 && photo.page === capPage && imgs.every((i) => i.ppi >= 150), JSON.stringify({ imgs, capPage }));
      run('pdftoppm', ['-png', '-r', '60', '-f', String(Math.min(...imgs.map((i) => i.page))), '-l', String(Math.max(...imgs.map((i) => i.page))), file, path.join(OUT, `pdf-sermon-${paper}`)]);
      out.push(`${paper} ${pages}쪽 · 그림 쪽 ${imgs.map((i) => i.page).join(',')} · ${Math.min(...imgs.map((i) => i.ppi))}ppi↑`);
    }
    return out.join(' | ');
  });
  await check('설교 HTML 내보내기 — 그림을 파일 안(data:)에 넣어 앱 밖에서도 보임', async () => {
    await p.click('.sm-head button[aria-label="설교 관리"]');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('.rx-menu button:has-text(".html")')]);
    const html = fs.readFileSync(await d.path(), 'utf8');
    const n = (html.match(/<img [^>]*src="data:image\/(png|jpeg);base64,/g) || []).length;
    assert(n === 2 && !/blob:/.test(html), `data: 그림 ${n}`);
    return `data: 그림 ${n}개 · ${(html.length / 1024).toFixed(0)}KB`;
  });

  // ── 백업 · 복원 · 오프라인 ──
  let backupFile;
  await check('백업 → 그림 포함(기본) · 새 기기(빈 브라우저)에서 복원 → 그림 표시 · 기존 자료 지우지 않음', async () => {
    await p.click('button[aria-label="설정"]');
    const dl = p.waitForEvent('download');
    await p.click('button:has-text("JSON 백업 내려받기")');
    const d = await dl;
    backupFile = path.join(TMP, 'backup.json');
    await d.saveAs(backupFile);
    await p.keyboard.press('Escape');
    const b = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
    const ids = new Set((await images(p)).map((x) => x.id));
    assert(b.counts.images === ids.size && b.data.images.every((x) => ids.has(x.id) && x.data.length > 10), `${b.counts.images} / ${ids.size}`);
    const c2 = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const q = await c2.newPage();
    await q.goto(URL);
    await q.waitForSelector('.verse');
    await seed(q, [note('keep-1', '[합성] 새 기기 원래 노트', '<p>원래 노트</p>')]);
    await q.reload();
    await q.waitForSelector('.verse');
    await q.click('button[aria-label="설정"]');
    await q.setInputFiles('input[data-testid="restore-input"]', backupFile);
    await q.waitForSelector('.toast:has-text("복원했습니다")');
    const toast = await q.locator('.toast').innerText();
    await q.keyboard.press('Escape');
    await q.reload();
    await q.waitForSelector('.verse');
    if (!(await q.locator('.study').count())) await q.click('button[aria-label="연구 노트"]');
    await q.waitForSelector(`${A} figure img[src]`);
    await q.waitForTimeout(400);
    const w = await q.locator(`${A} figure img`).evaluateAll((l) => l.map((i) => i.naturalWidth));
    const kept = await getNote(q, 'keep-1');
    await c2.close();
    assert(w.length === 2 && w.every((x) => x > 0) && kept?.rich === '<p>원래 노트</p>', JSON.stringify({ w, kept: !!kept }));
    return `백업 그림 ${b.counts.images}개 (${(fs.statSync(backupFile).size / 1024).toFixed(0)}KB) · 복원 후 표시 · ${toast.slice(0, 60)}`;
  });
  await check('오프라인 — 네트워크를 끊고 새로고침해도 그림 표시 (이 기기 저장소)', async () => {
    await p.goto(URL);
    await p.waitForSelector('.verse');
    await p.evaluate(() => navigator.serviceWorker?.ready);
    await p.waitForTimeout(800);
    await ctx.setOffline(true);
    try {
      await p.reload();
      await p.waitForSelector('.verse');
      await p.click('.mode-btn[data-mode="read"]').catch(() => {});
      if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
      await p.waitForSelector(`${A} figure img[src]`);
      await p.waitForTimeout(400);
      const w = await p.locator(`${A} figure img`).evaluateAll((l) => l.map((i) => i.naturalWidth));
      assert(w.length === 2 && w.every((x) => x > 0), JSON.stringify(w));
      return `오프라인 그림 ${w.length}`;
    } finally {
      await ctx.setOffline(false);
    }
  });

  // ── 모바일 · 태블릿 ──
  for (const [name, dev] of [['iPhone 13', devices['iPhone 13']], ['iPhone SE', devices['iPhone SE']], ['iPad (gen 7)', devices['iPad (gen 7)']]]) {
    await check(`${name} — 도구 모음 사진 아이콘으로 넣기 · 그림이 화면 너비 안 · 가로 넘침 0 · 그림 도구 화면 안`, async () => {
      const mc = await browser.newContext({ ...dev });
      const mp = await mc.newPage();
      await mp.goto(URL);
      await mp.waitForSelector('.verse');
      await seed(mp, [note('m-a', '[합성] 그림 노트', '<p dir="auto">휴대폰 노트</p>')]);
      await mp.reload();
      await mp.waitForSelector('.verse');
      await mp.tap('button[aria-label="연구 노트"]');
      await mp.waitForSelector(A);
      await mp.tap(A);
      await mp.evaluate((sel) => document.querySelector(sel).editor.commands.focus('end'), A);
      const photo = Buffer.from(await mkImg(mp, { w: 3024, h: 4032, type: 'image/jpeg', text: '폰 사진' }), 'base64');
      // 도구 모음의 사진 아이콘 (두 줄 안 · 화면 안)
      const ib = await mp.locator('.rt-toolbar button[aria-label="사진 · 이미지 넣기"]').boundingBox();
      const rows = await mp.$$eval('.rt-toolbar .rt-row', (r) => r.length);
      assert(ib && ib.x + ib.width <= mp.viewportSize().width && rows === 2, JSON.stringify({ ib, rows }));
      const chooser = mp.waitForEvent('filechooser');
      await mp.locator('.rt-toolbar button[aria-label="사진 · 이미지 넣기"]').tap();
      const fc = await chooser;
      await fc.setFiles({ name: 'IMG_0001.jpg', mimeType: 'image/jpeg', buffer: withExif(photo.toString('base64')) && Buffer.from(withExif(photo.toString('base64')), 'base64') });
      await settle(mp);
      await mp.locator(`${A} figure`).tap({ position: { x: 20, y: 20 } });
      await mp.waitForSelector('.bn-imgbar');
      const r = await mp.evaluate((sel) => { const f = document.querySelector(`${sel} figure`).getBoundingClientRect(); const b = document.querySelector('.bn-imgbar').getBoundingClientRect(); return { fr: f.right, fw: f.width, vw: innerWidth, sw: document.documentElement.scrollWidth, br: b.right, bl: b.left }; }, A);
      const rec = (await images(mp))[0];
      await mp.screenshot({ path: path.join(OUT, `mobile-${name.replace(/\W+/g, "-")}.png`) });
      await mc.close();
      assert(r.fr <= r.vw + 1 && r.sw <= r.vw && r.br <= r.vw + 1 && r.bl >= -1, JSON.stringify(r));
      assert(rec.h === 2400 && rec.w === 1800 && !rec.exif, JSON.stringify(rec));
      return `그림 폭 ${Math.round(r.fw)}/${r.vw}px · 저장 ${rec.w}×${rec.h} (Exif 없음)`;
    });
  }

  await check('콘솔 오류 0 · 앱이 스스로 보낸 외부 요청 0', async () => {
    assert(!errors.length, errors.slice(0, 3).join(' | '));
    // 사용자가 ‘가져오기’ 를 눌러 확인한 1건(images.example.org)만 허용
    const auto = external.filter((u) => !u.startsWith('https://images.example.org/map.png'));
    assert(!auto.length && external.length === 1, external.slice(0, 3).join(' '));
    return '';
  });

  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length} 통과`);
  process.exit(ok === results.length ? 0 : 1);
})();
