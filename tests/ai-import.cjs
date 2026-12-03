/* AI 답변 가져오기(성경 탐구 → AI 연구 질문 → ‘새 연구 노트로 기록’) 서식 보존 — 실제 브라우저 검증
 * 사용: npm run build && npm run preview (다른 창) → npm run test:ai-import
 *
 * 같은 AI 답변을 (가) AI 답변 칸에 붙여넣고 연구 노트로 기록한 결과와 (나) 연구 노트에 직접 붙여넣은 결과를
 * 같은 붙여넣기 방식에서 비교한다. 시험 자료는 tests/fixtures/ai-paste.cjs · media-paste.cjs 의 **모의 자료**
 * (ChatGPT · Claude · Gemini 복사 형식을 본뜸)와 이 시험이 만든 합성 그림이다. 내용은 모두 합성.
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const F = require('./fixtures/ai-paste.cjs');
const M = require('./fixtures/media-paste.cjs');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output/ai-import');
const OUT = path.join(__dirname, '../docs/screenshots/ai-import');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('ai-import.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (ai-import.cjs:${at})` : ''}`);
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `fail-${results.length}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m);
};
const NOW = '2026-12-01T00:00:00.000Z';
const note = (id, title) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, title, body: '', rich: '<p dir="auto"></p>', order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], tags: ['합성'] });
/** 연구 모드의 노트 편집기 (기록하면 연구 모드로 열린다) */
const RX = '.rx-editor .study-body.ProseMirror';
const AI_ED = '.xp-ai-editor .ProseMirror[aria-label="AI 답변"]';
const seed = (p, recs) => p.evaluate((recs) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => { r.result.close(); res(); }; }; }), recs);
const db = (p, store) => p.evaluate((store) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction(store).objectStore(store).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }), store);
async function paste(p, sel, html, text) {
  await p.evaluate(([sel, h, t]) => { const el = document.querySelector(sel); el.focus(); const dt = new DataTransfer(); if (h) dt.setData('text/html', h); if (t) dt.setData('text/plain', t); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [sel, html, text]);
  // 그림 · 다이어그램이 든 붙여넣기는 저장한 뒤 들어온다 (비동기) → 붙여넣기 방식 단추가 뜰 때까지
  await p.waitForFunction((sel) => !!document.querySelector(sel)?.closest('.rt-wrap')?.querySelector('.rt-paste'), sel, { timeout: 20000 });
  await p.waitForTimeout(200);
}
/** 붙여넣은 편집기의 방식 단추 (편집 영역 선택자 → 그 편집기 틀) */
const wrapOf = (sel) => sel.replace(/ \.(study-body\.)?ProseMirror.*$/, ' .rt-wrap');
const modeBtn = (p, sel, label) => p.locator(`${wrapOf(sel)} .rt-paste button`, { hasText: label });
const pressedMode = (p, sel) => p.locator(`${wrapOf(sel)} .rt-paste button[aria-pressed="true"]`).innerText();
async function setMode(p, sel, label) {
  if ((await pressedMode(p, sel)) === label) return;
  await modeBtn(p, sel, label).click();
  await p.waitForFunction(([sel, l]) => document.querySelector(sel)?.closest('.rt-wrap')?.querySelector('.rt-paste button[aria-pressed="true"]')?.textContent === l, [sel, label]);
  await p.waitForTimeout(150);
}
/** 기록된 AI 노트에서 답변 부분만 (머리글 문단 뒤 ~ ‘나의 정리’ 앞 구분선) */
const answerOf = (rich) => {
  const a = rich.indexOf('</p>', rich.indexOf('<strong>AI 답변</strong>')) + 4;
  const b = rich.lastIndexOf('<hr><p dir="auto"><strong>나의 정리</strong>');
  return rich.slice(a, b);
};
/** 비교용: 끝의 빈 문단만 뺀다 (편집기 끝 빈 줄) */
const canon = (h) => h.replace(/(<p dir="auto"><\/p>)+$/, '').trim();
/** 저장된 HTML 의 구조 요약 (사람이 읽을 수 있게) */
const shapeOf = (p, html) =>
  p.evaluate((html) => {
    const d = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstElementChild;
    const q = (s) => d.querySelectorAll(s).length;
    return { h: q('h1,h2,h3'), table: q('table'), th: q('th'), ol: q('ol'), ul: q('ul'), quote: q('blockquote'), a: q('a[href]'), strong: q('strong'), em: q('em'), u: q('u'), mark: q('mark'), color: q('span[style*="color"]'), fig: q('figure[data-bn-image]'), mermaid: q('figure[data-mermaid]'), pre: q('pre'), text: d.textContent.replace(/\s+/g, ' ').trim() };
  }, html);
/** 이 기기 그림 하나 (합성) */
const mkPng = (p, text) =>
  p.evaluate((text) => {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 300;
    const g = c.getContext('2d');
    g.fillStyle = '#f4efe6';
    g.fillRect(0, 0, 480, 300);
    g.strokeStyle = '#305EA8';
    g.lineWidth = 5;
    g.strokeRect(12, 12, 456, 276);
    g.fillStyle = '#222';
    g.font = '28px sans-serif';
    g.fillText(text, 40, 160);
    return c.toDataURL('image/png').split(',')[1];
  }, text);

async function openAi(p, verse = 1) {
  if (await p.locator('.xp').count()) await p.click('.xp button[aria-label="성경 탐구 닫기"]');
  await p.click('.mode-btn[data-mode="read"]');
  await p.click(`#v${verse} .vnum`);
  await p.click('.verse-pop button:has-text("탐구")');
  await p.waitForSelector('.xp');
  await p.click('.xp-item[data-sec="ai"]');
  if (!(await p.locator('.xp-ai-answer[open]').count())) await p.click('.xp-ai-answer summary');
  await p.waitForSelector(AI_ED);
}
async function recordAi(p, svc) {
  await p.selectOption('.xp select[aria-label="답변한 AI"]', svc);
  const before = (await db(p, 'studyNotes')).length;
  await p.locator('.xp-ai-answer button', { hasText: '새 연구 노트로 기록' }).click();
  await p.waitForSelector('.toast:has-text("연구 노트에 기록했습니다")');
  await p.waitForFunction((n) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => { res(q.result.length > n && q.result.some((x) => (x.rich ?? '').includes('나의 정리'))); r.result.close(); }; }; }), before);
  const all = await db(p, 'studyNotes');
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).find((x) => (x.tags ?? []).includes('AI 답변(검증 필요)') && !seen.has(x.id));
}
const seen = new Set();
/** 직접 붙여넣기: 연구 노트 하나를 만들어 붙여넣고 저장될 때까지 */
async function direct(p, title, html, text, mode) {
  const id = 'ai-direct-' + Math.random().toString(36).slice(2, 8);
  await seed(p, [note(id, title)]);
  await p.reload();
  await p.waitForSelector('.verse');
  const sel = await openNote(p, id);
  await p.click(sel);
  await paste(p, sel, html, text);
  await setMode(p, sel, mode);
  await p.waitForFunction((id) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').get(id); q.onsuccess = () => { res((q.result?.rich ?? '').length > 30); r.result.close(); }; }; }), id);
  await p.waitForTimeout(900); // 저장 지연(디바운스)이 끝나도록
  return (await db(p, 'studyNotes')).find((x) => x.id === id);
}
/** 연구 모드에서 노트 하나 열기 → 편집 영역 선택자 */
async function openNote(p, id) {
  if (await p.locator('.xp').count()) await p.click('.xp button[aria-label="성경 탐구 닫기"]');
  await p.click('.mode-btn[data-mode="study"]');
  await p.click(`.rx-item[data-rx="${id}"] .rx-item-main`);
  await p.waitForFunction((id) => document.querySelector(`.rx-item[data-rx="${id}"]`)?.classList.contains('on'), id);
  await p.waitForSelector(RX);
  await p.waitForTimeout(300);
  return RX;
}
/** AI 답변 칸에 붙여넣기 → 방식 → 기록 */
async function viaAi(p, svc, html, text, mode) {
  await openAi(p);
  await p.evaluate((sel) => { const el = document.querySelector(sel); el.focus(); el.editor.commands.clearContent(true); }, AI_ED);
  await paste(p, AI_ED, html, text);
  const first = await pressedMode(p, AI_ED);
  await setMode(p, AI_ED, mode);
  const n = await recordAi(p, svc);
  seen.add(n.id);
  return { n, first };
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  ctx.setDefaultTimeout(20000);
  await ctx.addInitScript(() => { window.open = () => null; });
  ctx.on('request', (r) => { const h = new globalThis.URL(r.url()).hostname; if (!['localhost', '127.0.0.1', new globalThis.URL(URL).hostname].includes(h) && !/^(data|blob):/.test(r.url())) external.push(r.url()); });
  const p = await ctx.newPage();
  global.cur = p;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('dialog', (d) => d.dismiss());
  await p.goto(URL);
  await p.waitForSelector('.verse');
  await p.click('.mode-btn[data-mode="read"]');

  const png = await mkPng(p, '[합성] 갈릴리 지도');
  const IMG_HTML = `<div class="markdown prose"><h2>[합성] 갈릴리 지명</h2><p>아래 지도는 <strong>가버나움</strong>과 <em>벳새다</em>의 위치입니다.</p><figure><img src="data:image/png;base64,${png}" alt="[합성] 갈릴리 바다 주변 지도"><figcaption>[합성] 갈릴리 바다 주변</figcaption></figure><p>출처: [합성] 지도 자료집, 2026.</p></div>`;
  const CASES = [
    { k: 'ChatGPT', svc: 'ChatGPT', html: F.CHATGPT_HTML, text: F.CHATGPT_TEXT, want: (s) => s.h >= 3 && s.table === 1 && s.th === 5 && s.ol >= 1 && s.ul >= 1 && s.quote === 1 && s.a === 1 && s.pre === 1 && s.text.includes('בָּרָא') && s.text.includes('bārāʾ') },
    { k: 'Claude (Markdown)', svc: 'Claude', html: '', text: F.CLAUDE_MD, want: (s) => s.h >= 2 && s.table >= 1 && s.text.includes('λόγος') },
    { k: 'Gemini', svc: 'Gemini', html: F.GEMINI_HTML, text: F.GEMINI_TEXT, want: (s) => s.h >= 1 && s.text.length > 50 },
    { k: 'Mermaid (Markdown)', svc: 'ChatGPT', html: '', text: M.MD_WITH_MERMAID(M.MMD.flowchart), want: (s) => s.mermaid === 1 && s.strong >= 1 },
    // 2026-12-03 운영 결함: ChatGPT 다이어그램의 렌더링 CSS 가 글자로 (tests/chatgpt-diagram.cjs 와 같은 자료)
    { k: 'ChatGPT 다이어그램 (그림 + 같은 그림의 CSS 글자)', svc: 'ChatGPT', html: M.CG_HTML_SVG_AND_TEXT, text: M.CG_TEXT_TC, want: (s) => s.fig === 2 && s.table === 1 && !M.CG_LEAK.test(s.text) && !/아브라함이삭|바로모세바로/.test(s.text) },
    { k: 'ChatGPT 다이어그램 (그림 정보 없이 CSS 글자 + Mermaid 원본)', svc: 'ChatGPT', html: M.CG_HTML_TEXT_ONLY, text: M.CG_MD, want: (s) => s.fig === 2 && s.table === 1 && !M.CG_LEAK.test(s.text) },
    { k: '그림 + 캡션 (HTML)', svc: '기타', html: IMG_HTML, text: '[합성] 갈릴리 지명\n아래 지도는 가버나움과 벳새다의 위치입니다.', want: (s) => s.fig === 1 && s.h === 1 && s.text.includes('출처') },
  ];
  const made = {};
  for (const c of CASES) {
    await check(`${c.k}: AI 답변 칸 → 연구 노트 = 연구 노트에 직접 붙여넣기 (연구 노트 서식)`, async () => {
      const { n, first } = await viaAi(p, c.svc, c.html, c.text, '연구 노트 서식');
      const d = await direct(p, `[합성] 직접 — ${c.k}`, c.html, c.text, '연구 노트 서식');
      const a = canon(answerOf(n.rich));
      const b = canon(d.rich);
      const sa = await shapeOf(p, a);
      const sb = await shapeOf(p, b);
      assert(first === '연구 노트 서식', `AI 칸 처음 방식: ${first}`);
      assert(c.want(sa), `보존 안 됨 ${JSON.stringify({ ...sa, text: sa.text.slice(0, 80) })}`);
      assert(a === b, `직접 붙여넣기와 다름\nAI: ${a.slice(0, 300)}\n직접: ${b.slice(0, 300)}`);
      assert(!/(src|href)="data:|base64,/.test(n.rich), 'Base64 가 노트에 들어감');
      made[c.k] = n;
      return `${JSON.stringify({ ...sa, text: undefined })}`;
    });
  }
  await check('같은 답변 · 원본 서식 / 서식 맞추기 / 텍스트만 — 두 경로 결과 같음 (Gemini · ChatGPT)', async () => {
    const out = [];
    for (const [mode, c] of [['원본 서식', CASES[2]], ['서식 맞추기', CASES[0]], ['텍스트만', CASES[0]]]) {
      const { n } = await viaAi(p, c.svc, c.html, c.text, mode);
      const d = await direct(p, `[합성] 직접 — ${c.k} · ${mode}`, c.html, c.text, mode);
      const a = canon(answerOf(n.rich));
      const b = canon(d.rich);
      assert(a === b, `${mode} 다름\nAI: ${a.slice(0, 200)}\n직접: ${b.slice(0, 200)}`);
      const s = await shapeOf(p, a);
      if (mode === '텍스트만') assert(s.table === 0 && s.h === 0 && s.strong === 0 && s.text.includes('창조의 시작'), JSON.stringify(s));
      if (mode === '원본 서식') assert(s.color + s.mark + s.strong > 0, JSON.stringify(s));
      out.push(`${mode} ${a.length}자`);
    }
    return out.join(' · ');
  });
  await check('기록된 노트: 제목 · 성구 연결 · 태그 · 출처 표시 · 질문 · ‘나의 정리’ 유지', async () => {
    const n = made.ChatGPT;
    assert(n.title.includes('AI 연구') && n.refs?.length === 1 && n.refs[0].book === 'GEN' && n.refs[0].verse === 1, `${n.title} ${JSON.stringify(n.refs)}`);
    assert(n.tags.includes('AI 답변(검증 필요)'), JSON.stringify(n.tags));
    assert(n.rich.includes('AI 연구 질문') && n.rich.includes('<strong>AI 답변</strong> — ChatGPT') && n.rich.includes('검증되지 않은 참고 자료') && n.rich.includes('나의 정리'), '머리글');
    assert(n.body.includes('검증되지 않은') && n.body.includes('בָּרָא'), 'body 글자');
    return n.title;
  });
  await check('새로고침 뒤 기록된 노트가 연구 노트 편집기에서 서식 그대로 (표 · 원어 · 그림 · 다이어그램)', async () => {
    await p.reload();
    await p.waitForSelector('.verse');
    const pick = async (n) => {
      const sel = await openNote(p, n.id);
      await p.waitForFunction((sel) => [...document.querySelectorAll(`${sel} figure img[data-img]`)].every((i) => i.complete && i.naturalWidth > 0), sel, { timeout: 10000 }).catch(() => {});
      return p.evaluate((sel) => {
        const el = document.querySelector(sel);
        return { table: el.querySelectorAll('table').length, h: el.querySelectorAll('h1,h2,h3').length, figs: [...el.querySelectorAll('figure[data-bn-image]')].map((f) => ({ nw: f.querySelector('img')?.naturalWidth ?? 0, cap: f.dataset.caption ?? '', alt: f.dataset.alt ?? '', mmd: !!f.dataset.mermaid })), text: el.innerText };
      }, sel);
    };
    const g = await pick(made.ChatGPT);
    assert(g.table === 1 && g.h >= 3 && g.text.includes('בְּרֵאשִׁית') && g.text.includes('bᵉrēʾšît'), JSON.stringify({ ...g, text: g.text.slice(0, 60) }));
    await p.locator('.rx-editor').screenshot({ path: path.join(OUT, 'desktop-chatgpt-note.png') });
    const im = await pick(made['그림 + 캡션 (HTML)']);
    await p.locator('.rx-editor').screenshot({ path: path.join(OUT, 'desktop-image-note.png') });
    const mm = await pick(made['Mermaid (Markdown)']);
    assert(im.figs.length === 1 && im.figs[0].nw > 0 && im.figs[0].alt.includes('갈릴리'), JSON.stringify(im.figs));
    assert(mm.figs.length === 1 && mm.figs[0].mmd && mm.figs[0].nw > 0, JSON.stringify(mm.figs));
    return `그림 캡션 ‘${im.figs[0].cap || '(없음)'}’ · 대체 텍스트 ‘${im.figs[0].alt}’`;
  });
  await check('AI 답변 칸 미리보기 화면 (데스크톱) — 붙여넣기 방식 단추 4개 · 처음 값 연구 노트 서식', async () => {
    await openAi(p);
    await p.evaluate((sel) => { const el = document.querySelector(sel); el.focus(); el.editor.commands.clearContent(true); }, AI_ED);
    await paste(p, AI_ED, F.CHATGPT_HTML, F.CHATGPT_TEXT);
    const labels = await p.locator(`${wrapOf(AI_ED)} .rt-paste button[aria-pressed]`).allInnerTexts();
    assert(labels.join() === '원본 서식,연구 노트 서식,서식 맞추기,텍스트만', labels.join());
    assert((await pressedMode(p, AI_ED)) === '연구 노트 서식', '처음 값');
    await p.locator('.xp').screenshot({ path: path.join(OUT, 'desktop-ai-answer.png') });
    await p.click('.xp button[aria-label="성경 탐구 닫기"]');
    return labels.join(' · ');
  });

  let backup;
  await check('백업 → 새 기기 복원: AI 노트 서식 · 그림 그대로', async () => {
    await p.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("JSON 백업 내려받기")')]);
    backup = path.join(TMP, 'backup.json');
    await dl.saveAs(backup);
    await p.keyboard.press('Escape');
    const b = JSON.parse(fs.readFileSync(backup, 'utf8'));
    const ids = Object.values(made).map((n) => n.id);
    const inB = b.data.studyNotes.filter((x) => ids.includes(x.id));
    assert(inB.length === ids.length && inB.every((x) => x.rich === Object.values(made).find((n) => n.id === x.id).rich || x.rich.includes('나의 정리')), '백업 노트');
    const figIds = [...JSON.stringify(inB).matchAll(/data-img=\\"([a-f0-9]{32})\\"/g)].map((m) => m[1]);
    assert(figIds.length >= 2 && figIds.every((id) => (b.data.images ?? []).some((x) => x.id === id)), `백업 그림 ${figIds.length}`);
    const fresh = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const fp = await fresh.newPage();
    await fp.goto(URL);
    await fp.waitForSelector('.verse');
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', backup);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    await fp.keyboard.press('Escape');
    const restored = (await db(fp, 'studyNotes')).filter((x) => ids.includes(x.id));
    const diff = restored.map((x) => { const y = inB.find((z) => z.id === x.id).rich; let i = 0; while (i < y.length && x.rich[i] === y[i]) i++; return i < Math.max(y.length, x.rich.length) ? `${x.title}: 백업 ‘${y.slice(i - 20, i + 60)}’ / 복원 ‘${x.rich.slice(i - 20, i + 60)}’` : ''; }).filter(Boolean);
    const same = diff.length === 0;
    if (!same) console.log('   ', diff.join('\n    '));
    const sel = await openNote(fp, made['그림 + 캡션 (HTML)'].id);
    const nw = await fp.waitForFunction((sel) => { const i = document.querySelector(`${sel} figure img`); return i && i.complete && i.naturalWidth > 0 ? i.naturalWidth : 0; }, sel, { timeout: 10000 }).then((h) => h.jsonValue());
    await fresh.close();
    assert(restored.length === ids.length && same && nw > 0, `${restored.length}/${ids.length} ${same} ${nw}`);
    return `노트 ${restored.length} · 그림 ${figIds.length} 참조`;
  });
  await check('클라우드 동기화 대상 기록으로 알맞음 — Base64 없음 · 기록 1MB 미만 · 그림은 참조(data-img)만', async () => {
    const all = Object.values(made);
    const big = Math.max(...all.map((n) => Buffer.byteLength(JSON.stringify(n))));
    assert(all.every((n) => !/base64,|src="data:/.test(n.rich)) && big < 1024 * 1024, `${big}B`);
    return `가장 큰 기록 ${(big / 1024).toFixed(1)}KB (실제 동기화 왕복은 sync · image-sync 시험이 같은 노트 형식으로 확인)`;
  });

  // ── 휴대폰 ──
  await check('휴대폰(iPhone 13): AI 답변 칸 붙여넣기 · 방식 단추가 화면 안 · 기록 결과 = 직접 붙여넣기', async () => {
    const mctx = await browser.newContext({ ...devices['iPhone 13'] });
    mctx.setDefaultTimeout(20000);
    await mctx.addInitScript(() => { window.open = () => null; });
    const m = await mctx.newPage();
    global.cur = m;
    m.on('pageerror', (e) => errors.push(e.message));
    await m.goto(URL);
    await m.waitForSelector('.verse');
    await m.click('.mode-btn[data-mode="read"]').catch(() => {});
    await openAi(m);
    await paste(m, AI_ED, F.CHATGPT_HTML, F.CHATGPT_TEXT);
    const box = await m.locator(`${wrapOf(AI_ED)} .rt-paste`).boundingBox();
    const vw = m.viewportSize().width;
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await m.locator('.xp').screenshot({ path: path.join(OUT, 'phone-ai-answer.png') });
    assert(box && box.x >= 0 && box.x + box.width <= vw + 1 && overflow <= 1, `단추 ${JSON.stringify(box)} · 넘침 ${overflow}`);
    const n = await recordAi(m, 'ChatGPT');
    seen.add(n.id);
    const a = canon(answerOf(n.rich));
    assert(a === canon(answerOf(made.ChatGPT.rich)), '데스크톱 결과와 다름');
    await m.waitForSelector('.study-body.ProseMirror');
    await m.screenshot({ path: path.join(OUT, 'phone-ai-note.png') });
    await mctx.close();
    global.cur = p;
    return `단추 ${Math.round(box.width)}px / 화면 ${vw}px`;
  });

  await check('외부 요청 · 콘솔 오류 없음', async () => {
    assert(external.length === 0, external.slice(0, 3).join(' '));
    const real = errors.filter((e) => !/favicon|ResizeObserver/.test(e));
    assert(real.length === 0, real.slice(0, 3).join(' | '));
  });

  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length} 통과`);
  process.exit(ok === results.length ? 0 : 1);
})();
