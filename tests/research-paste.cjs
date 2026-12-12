/* AI 연구 결과 붙여넣기 · 표 · 연구 노트 서식 · 줄/문단 간격 — 실제 브라우저 검증
 * 사용: npm run build && npm run preview (다른 창) → npm run test:research-paste
 * 시험 자료(tests/fixtures/ai-paste.cjs)는 ChatGPT·Claude·Gemini·Word 복사 형식을 본뜬 **모의 자료**이며 내용은 모두 합성이다.
 * 시각 품질은 이 시험 통과만으로 PASS 하지 않는다 — 스크린샷·PDF 쪽 이미지를 사람이 확인한다.
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const F = require('./fixtures/ai-paste.cjs');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output/research-paste');
const OUT = path.join(__dirname, '../docs/screenshots/research-paste');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('research-paste.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (research-paste.cjs:${at})` : ''}`);
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `fail-${results.length}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const NOW = '2026-12-01T00:00:00.000Z';
const note = (id, title, rich) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, title, body: '', rich, order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], tags: ['원어'], sources: [{ resourceId: 'r1', title: '[합성] 자료', text: '발췌', at: NOW }] });
const ED = (t) => `.study-entry:has(input[value="${t}"]) .study-body.ProseMirror`;
const A = ED('[합성] 붙여넣기');
const seed = (p, recs) => p.evaluate((recs) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => { r.result.close(); res(); }; }; }), recs);
const db = (p, store) => p.evaluate((store) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction(store).objectStore(store).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }), store);
async function clear(p, sel) {
  await p.evaluate((sel) => { const el = document.querySelector(sel); el.focus(); el.editor.commands.clearContent(true); }, sel);
  await p.waitForTimeout(100);
}
async function paste(p, sel, html, text) {
  await p.evaluate(([sel, h, t]) => { const el = document.querySelector(sel); el.focus(); const dt = new DataTransfer(); if (h) dt.setData('text/html', h); if (t) dt.setData('text/plain', t); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [sel, html, text]);
  await p.waitForTimeout(300);
}
/** 편집기 문서 구조 요약 */
const shape = (p, sel) => p.evaluate((sel) => {
  const el = document.querySelector(sel);
  const q = (s) => el.querySelectorAll(s).length;
  const tables = [...el.querySelectorAll('table')].map((t) => ({ rows: t.rows.length, cols: Math.max(...[...t.rows].map((r) => [...r.cells].reduce((n, c) => n + (c.colSpan || 1), 0))), th: t.querySelectorAll('th').length, cells: [...t.querySelectorAll('th,td')].map((c) => c.textContent.trim()), style: t.getAttribute('style') ?? '' }));
  return { tables, h1: q('h1'), h2: q('h2'), h3: q('h3'), ol: q('ol'), ul: q('ul'), nested: q('li ul, li ol'), quote: q('blockquote'), hr: q('hr'), pre: q('pre'), a: [...el.querySelectorAll('a')].map((a) => a.getAttribute('href')), strong: q('strong'), em: q('em'), sup: q('sup'), sub: q('sub'), mark: q('mark'), color: q('span[style*="color"]'), lh: q('[data-lh]'), text: el.innerText, html: el.innerHTML };
}, sel);
const norm = (t) => t.replace(/\s+/g, ' ').trim();

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  ctx.setDefaultTimeout(20000);
  ctx.on('request', (r) => { const h = new globalThis.URL(r.url()).hostname; if (!['localhost', '127.0.0.1', new globalThis.URL(URL).hostname].includes(h) && !/^(data|blob):/.test(r.url())) external.push(r.url()); });
  const p = await ctx.newPage();
  global.cur = p;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('dialog', (d) => d.dismiss());
  await p.goto(URL);
  await p.waitForSelector('.verse');
  const OLD_RICH = '<p dir="auto">예전 노트 첫 문단 <strong>굵게</strong> <span style="color: #305EA8">파란 글자</span></p><h2 dir="auto">예전 제목</h2><p dir="auto">둘째 문단 בָּרָא λόγος</p>';
  await seed(p, [note('rp-a', '[합성] 붙여넣기', '<p dir="auto"></p>'), note('rp-old', '[합성] 예전 노트', OLD_RICH)]);
  await p.reload();
  await p.waitForSelector('.verse');
  if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
  await p.waitForSelector(A);
  await p.click(A);

  // ── 붙여넣기 형식별 ──
  await check('ChatGPT HTML — 제목·형태론 표(머리글)·중첩 목록·인용·구분선·코드·링크 · 위험 링크 제거 · 원어 그대로', async () => {
    await clear(p, A);
    await paste(p, A, F.CHATGPT_HTML, F.CHATGPT_TEXT);
    const s = await shape(p, A);
    const t = s.tables[0];
    assert(s.tables.length === 1 && t.rows === 4 && t.cols === 5 && t.th === 5, JSON.stringify(t));
    assert(t.cells.includes('בְּרֵאשִׁית') && t.cells.includes('bᵉrēʾšît') && t.cells.includes('ʾĕlōhîm') && t.cells.includes('칼 완료 3인칭 남성 단수'), JSON.stringify(t.cells));
    assert(s.h2 === 1 && s.h3 === 2 && s.ol === 1 && s.nested === 1 && s.quote === 1 && s.hr === 1 && s.pre === 1 && s.sup === 1, JSON.stringify(s));
    assert(JSON.stringify(s.a) === '["https://www.example.org/study?id=1"]' && !/javascript:|min-w-full|language-|data-start|markdown prose/.test(s.html), JSON.stringify(s.a));
    assert(s.text.includes(F.HEB) && s.text.includes(F.GRK), '원어');
    const chip = await p.locator('.rt-paste button.on').innerText();
    return `표 4×5(머리글 5) · h2/h3 · 중첩 목록 · 인용 · 구분선 · 코드 · 링크 1(javascript: 제거) · “${chip}”`;
  });
  await check('Claude Markdown(텍스트만) → 실제 문서 구조 · Markdown 기호 노출 없음 · ‘Markdown 변환’ 표시', async () => {
    await clear(p, A);
    await paste(p, A, '', F.CLAUDE_MD);
    const s = await shape(p, A);
    const t = s.tables[0];
    const kind = await p.locator('.rt-paste-kind').innerText();
    assert(s.h1 === 1 && s.h2 === 2 && s.h3 === 1 && t.rows === 4 && t.cols === 4 && t.th === 4 && s.nested === 1 && s.quote === 1 && s.hr === 1 && s.pre === 1, JSON.stringify({ ...s, html: '' }));
    assert(!/^#{1,6}\s|\|\s*---|\*\*|^>\s|```/m.test(s.text) && s.strong >= 1 && s.em >= 3 && s.a.length === 1, s.text.slice(0, 200));
    assert(t.cells.includes('Ἐν ἀρχῇ') && t.cells.includes('ὁ λόγος') && s.text.includes('θεὸς ἦν ὁ λόγος'), '헬라어');
    // 한글 조사가 붙은 굵게 (CommonMark 에서 ** 가 남던 경우)
    assert(s.html.includes('<strong>로고스(λόγος)</strong>의') && !s.text.includes('**'), s.html.slice(s.html.indexOf('로고스') - 40, s.html.indexOf('로고스') + 60));
    return `h1·h2·h3 · 표 4×4 · 중첩 목록 · 인용 · 코드 · 참고문헌 기울임 · ${kind}`;
  });
  await check('Gemini HTML — 첫 줄 굵은 칸 → 머리글 · 고정 너비·웹 글꼴·과한 여백 제거 · 색·형광·첨자 유지 · 히브리어 칸', async () => {
    await clear(p, A);
    await paste(p, A, F.GEMINI_HTML, F.GEMINI_TEXT);
    const s = await shape(p, A);
    const t = s.tables[0];
    assert(t.th === 2 && t.rows === 4 && !/640px/.test(t.style) && !/Google Sans|Roboto|28px|24px/.test(s.html), JSON.stringify({ t, h: s.html.slice(0, 200) }));
    assert(s.color === 1 && s.mark === 1 && s.sub === 1 && s.sup === 1 && t.cells.some((c) => c.startsWith('בְּרֵאשִׁית')), JSON.stringify({ color: s.color, mark: s.mark, sub: s.sub, sup: s.sup }));
    return `머리글 2칸 · 고정 너비 640px 없음 · 글자색 1 · 형광 1 · 첨자`;
  });
  await check('HTML 이 문단뿐이고 글자가 Markdown → Markdown 쪽을 골라 표로', async () => {
    await clear(p, A);
    await paste(p, A, F.FLAT_HTML, F.FLAT_TEXT);
    const s = await shape(p, A);
    assert(s.h1 === 1 && s.tables[0]?.rows === 2 && !s.text.includes('|---'), JSON.stringify({ ...s, html: '' }));
  });
  await check('Word 표 — Office 속성 제거 · 굵은 첫 줄 머리글 · 칸 배경 유지(원본 서식)', async () => {
    await clear(p, A);
    await paste(p, A, F.WORD_HTML, '절\t본문\n시 23:1\t여호와는 나의 목자시니');
    const s = await shape(p, A);
    assert(s.tables[0].th === 2 && /data-bg="#D9E2F3"/.test(s.html) && !/Mso|mso-|o:p|150\.0pt/.test(s.html), s.html.slice(0, 300));
  });
  await check('붙여넣기 방식: 연구 노트 서식(색·배경 걷고 줄 160%·문단 간격) → 서식 맞추기 → 텍스트만 — 글자는 늘 그대로', async () => {
    await clear(p, A);
    await paste(p, A, F.GEMINI_HTML, F.GEMINI_TEXT);
    const keepText = norm((await shape(p, A)).text);
    await p.click('.rt-paste button:has-text("연구 노트 서식")');
    const r = await shape(p, A);
    await p.click('.rt-paste button:has-text("서식 맞추기")');
    const m = await shape(p, A);
    await p.click('.rt-paste button:has-text("텍스트만")');
    const t = await shape(p, A);
    assert(r.tables.length === 1 && r.color === 0 && r.mark === 0 && !/data-bg/.test(r.html) && r.lh >= 1 && /data-space="0.3"/.test(r.html), JSON.stringify({ color: r.color, mark: r.mark, lh: r.lh }));
    assert(m.tables.length === 1 && m.color === 0 && m.lh === 0 && t.tables.length === 0, `${m.tables.length} ${t.tables.length}`);
    assert(norm(r.text) === keepText && norm(m.text) === keepText, '글자가 바뀜');
    return '연구 노트 서식: 표 유지 · 색 0 · 형광 0 · 줄 간격 지정 · 글자 동일';
  });
  await check('되돌리기 한 번으로 붙여넣기 취소', async () => {
    await clear(p, A);
    await p.keyboard.type('앞 문장 ');
    await p.waitForTimeout(600);
    await paste(p, A, '', F.CLAUDE_MD);
    await p.click('.rt-toolbar button[aria-label="실행 취소"]');
    const s = await shape(p, A);
    assert(s.tables.length === 0 && s.text.includes('앞 문장'), s.text.slice(0, 80));
  });

  // ── 표 편집 ──
  await check('표 편집 도구는 표 안에서만 · 행·열 추가/삭제 · 머리글 줄 · 칸 색 · 칸 정렬 · Undo/Redo', async () => {
    await clear(p, A);
    await paste(p, A, '', F.CLAUDE_MD);
    const outside = await p.locator('.rt-table-row').count();
    await p.locator(`${A} td`).first().click();
    await p.waitForSelector('.rt-table-row');
    const size = async () => (await shape(p, A)).tables[0];
    const t0 = await size();
    await p.click('.rt-tbtn:has-text("아래 행")');
    const t1 = await size();
    await p.click('.rt-tbtn:has-text("오른쪽 열")');
    const t2 = await size();
    await p.click('.rt-tbtn:has-text("열 삭제")');
    await p.click('.rt-tbtn:has-text("행 삭제")');
    const t3 = await size();
    await p.click('.rt-tbtn:has-text("칸 색")');
    await p.click('.rt-pop .rt-sw[aria-label="하늘"]');
    await p.click('.rt-tbtn:has-text("정렬")');
    const cell = await p.locator(`${A} td[data-bg]`).count();
    const align = await p.locator(`${A} td p[style*="center"]`).count();
    await p.click('.rt-tbtn:has-text("머리글 줄")');
    const t4 = await size();
    await p.click('.rt-toolbar button[aria-label="실행 취소"]');
    const t5 = await size();
    await p.click('.rt-toolbar button[aria-label="다시 실행"]');
    const t6 = await size();
    assert(outside === 0 && t1.rows === t0.rows + 1 && t2.cols === t0.cols + 1 && t3.rows === t0.rows && t3.cols === t0.cols && cell === 1 && align === 1, JSON.stringify({ outside, t0: [t0.rows, t0.cols], t1: t1.rows, t2: t2.cols, t3: [t3.rows, t3.cols], cell, align }));
    assert(t4.th !== t0.th && t5.th === t0.th && t6.th === t4.th, `${t0.th} ${t4.th} ${t5.th} ${t6.th}`);
    return `행 ${t0.rows}→${t1.rows}→${t3.rows} · 열 ${t0.cols}→${t2.cols}→${t3.cols} · 칸 색·가운데 · 머리글 ${t0.th}→${t4.th} · 되돌리기/다시`;
  });
  await check('칸 병합·분할 · 칸 안 줄바꿈 · 표 넣기(3×3) · 표 복사 · 표 삭제', async () => {
    // 두 칸 고르기 (편집기 명령으로 칸 선택)
    await p.evaluate((sel) => { const ed = document.querySelector(sel).editor; let a = -1, b = -1; ed.state.doc.descendants((n, pos) => { if (n.type.name === 'tableCell') { if (a < 0) a = pos; else if (b < 0) b = pos; } }); ed.commands.setCellSelection({ anchorCell: a, headCell: b }); }, A);
    await p.waitForTimeout(150);
    await p.click('.rt-tbtn:has-text("병합")');
    const merged = await p.locator(`${A} td[colspan="2"]`).count();
    await p.click('.rt-tbtn:has-text("분할")');
    const split = await p.locator(`${A} td[colspan="2"]`).count();
    // 칸 안 줄바꿈 (Shift+Enter)
    await p.locator(`${A} td`).nth(1).click();
    await p.keyboard.press('End');
    await p.keyboard.press('Shift+Enter');
    await p.keyboard.type('둘째 줄');
    const br = await p.locator(`${A} td br`).count();
    // 표 복사
    await p.click('.rt-tbtn:has-text("표 복사")');
    const clip = await p.evaluate(async () => { const items = await navigator.clipboard.read().catch(() => []); for (const it of items) if (it.types.includes('text/html')) return await (await it.getType('text/html')).text(); return ''; });
    await p.click('.rt-tbtn:has-text("표 삭제")');
    const gone = (await shape(p, A)).tables.length;
    // 표 넣기
    await p.click('.rt-toolbar button[aria-label^="더보기"]');
    await p.click('.rt-pop button:has-text("표 넣기")');
    const ins = (await shape(p, A)).tables[0];
    assert(merged === 1 && split === 0 && br >= 1 && gone === 0 && ins.rows === 3 && ins.cols === 3 && ins.th === 3, JSON.stringify({ merged, split, br, gone, ins }));
    assert(/<table/.test(clip) || clip === '', '복사');
    return `병합 colspan 2 → 분할 · 칸 줄바꿈 · 표 복사(${clip ? 'HTML 표' : '클립보드 읽기 불가'}) · 삭제 · 3×3 넣기`;
  });
  await check('넓은 표(12열) — 편집기 표 영역 안 가로 스크롤, 화면·패널 밀어내지 않음', async () => {
    await clear(p, A);
    await paste(p, A, '', F.WIDE_MD);
    const r = await p.evaluate((sel) => { const w = document.querySelector(`${sel} .tableWrapper`); const panel = document.querySelector('.study-scroll') || document.querySelector('.study'); return { cols: w.querySelector('tr').cells.length, scroll: w.scrollWidth > w.clientWidth, page: document.documentElement.scrollWidth - innerWidth, panel: panel.scrollWidth - panel.clientWidth }; }, A);
    assert(r.cols === 12 && r.scroll && r.page <= 0 && r.panel <= 0, JSON.stringify(r));
    return '12열 · 표 영역 스크롤 · 화면 넘침 0';
  });

  // ── 줄 간격 · 문단 간격 · 서식 복사 · 연구 노트 서식으로 정리 ──
  await check('줄 간격·문단 간격 편집 · 서식 복사에 반영', async () => {
    await clear(p, A);
    await p.keyboard.type('첫째 문단 줄 간격');
    await p.keyboard.press('Enter');
    await p.keyboard.type('둘째 문단 대상');
    await p.evaluate((sel) => { const ed = document.querySelector(sel).editor; ed.commands.setTextSelection({ from: 1, to: 10 }); }, A);
    await p.click('.rt-toolbar button[aria-label^="더보기"]');
    await p.selectOption('.rt-pop select[aria-label="줄 간격"]', '2');
    await p.selectOption('.rt-pop select[aria-label="문단 간격"]', '1');
    await p.keyboard.press('Escape');
    const a = await p.locator(`${A} p`).first().evaluate((e) => ({ lh: e.dataset.lh, sp: e.dataset.space, css: getComputedStyle(e).lineHeight, mb: getComputedStyle(e).marginBottom }));
    // 문단 전체 선택 → 서식 복사 → 둘째 문단
    await p.evaluate((sel) => { const ed = document.querySelector(sel).editor; const end = ed.state.doc.firstChild.nodeSize - 1; ed.commands.setTextSelection({ from: 1, to: end }); }, A);
    await p.click('.rt-toolbar .rt-btn.paint');
    await p.evaluate((sel) => { const ed = document.querySelector(sel).editor; const s = ed.state.doc.firstChild.nodeSize + 1; ed.commands.setTextSelection({ from: s, to: s + 4 }); }, A);
    await p.locator(A).dispatchEvent('mouseup');
    await p.waitForTimeout(150);
    const b = await p.locator(`${A} p`).nth(1).evaluate((e) => ({ lh: e.dataset.lh, sp: e.dataset.space }));
    assert(a.lh === '2' && a.sp === '1' && a.css === '30px' && a.mb === '15px' && b.lh === '2' && b.sp === '1', JSON.stringify({ a, b }));
    return `줄 200% (30px) · 문단 뒤 1줄 · 서식 복사로 둘째 문단에도`;
  });
  await check('기존 노트 ‘연구 노트 서식으로 정리’ — 글자·연결·출처 그대로, 간격만 · 되돌리기 한 번', async () => {
    const O = ED('[합성] 예전 노트');
    await p.click(O);
    const before = norm(await p.locator(O).innerText());
    await p.click('.rt-toolbar button[aria-label^="더보기"]');
    await p.click('.rt-pop button:has-text("연구 노트 서식으로 정리")');
    const after = await p.locator(O).evaluate((e) => ({ text: e.innerText, lh: e.querySelectorAll('p[data-lh="1.6"]').length, h: e.querySelectorAll('h2[data-space="0.3"]').length, color: e.querySelectorAll('span[style*="color"]').length }));
    await p.click('.rt-toolbar button[aria-label="실행 취소"]');
    const undone = await p.locator(O).evaluate((e) => e.querySelectorAll('[data-lh],[data-space]').length);
    await p.click('.rt-toolbar button[aria-label="다시 실행"]');
    await p.waitForTimeout(1200);
    const n = (await db(p, 'studyNotes')).find((x) => x.id === 'rp-old');
    assert(norm(after.text) === before && after.lh === 2 && after.h === 1 && after.color === 1 && undone === 0, JSON.stringify({ after, undone }));
    assert(JSON.stringify(n.refs) === '[{"book":"GEN","chapter":1,"verse":1}]' && n.sources.length === 1 && n.tags[0] === '원어' && n.rich.includes('data-lh="1.6"'), '연결·출처');
    return '글자 동일 · 문단 2 · 제목 1 · 사용자 글자색 유지 · 되돌리기 한 번';
  });
  await check('예전 노트는 열어 보기만 하면 기록·표시 그대로 (간격 속성 없음)', async () => {
    const n = (await db(p, 'studyNotes')).find((x) => x.id === 'rp-old');
    // 정리 전 원본과 같은 형식의 노트 하나를 새로 넣고 열기만
    await seed(p, [note('rp-old2', '[합성] 예전 노트2', OLD_RICH)]);
    await p.reload();
    await p.waitForSelector(ED('[합성] 예전 노트2'));
    await p.waitForTimeout(800);
    const n2 = (await db(p, 'studyNotes')).find((x) => x.id === 'rp-old2');
    const mb = await p.locator(`${ED('[합성] 예전 노트2')} p`).first().evaluate((e) => getComputedStyle(e).marginBottom);
    assert(n2.rich === OLD_RICH && mb === '0px' && n, `${mb}`);
  });

  // ── 저장 · 보안 · 백업 ──
  await check('저장된 서식 HTML 안전 (스크립트·이벤트·javascript: 없음 · 링크 rel) · 새로고침 뒤 표 유지 · 본문(일반 텍스트)에 표 행', async () => {
    await p.click(A);
    await clear(p, A);
    await paste(p, A, F.CHATGPT_HTML + '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>', F.CHATGPT_TEXT);
    await p.waitForTimeout(1200);
    await p.reload();
    await p.waitForSelector(A);
    const n = (await db(p, 'studyNotes')).find((x) => x.id === 'rp-a');
    const s = await shape(p, A);
    const pwned = await p.evaluate(() => window.__pwned);
    assert(!/<script|onerror|javascript:|<img/i.test(n.rich) && /rel="noopener noreferrer nofollow"/.test(n.rich) && pwned === undefined, n.rich.slice(0, 200));
    assert(s.tables[0].rows === 4 && n.body.includes('בְּרֵאשִׁית | bᵉrēʾšît | ראשׁ | 전치사 + 명사 여성 단수 | 처음에'), n.body.slice(0, 300));
    return '정제 통과 · 표 4행 · 본문: “בְּרֵאשִׁית | bᵉrēʾšît | …”';
  });
  await check('백업 · 복원(새 프로필) — 표·간격·링크 HTML 완전 일치', async () => {
    await p.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("JSON 백업 내려받기")')]);
    const bp = path.join(TMP, 'backup.json');
    await dl.saveAs(bp);
    await p.keyboard.press('Escape');
    const n0 = JSON.parse(fs.readFileSync(bp, 'utf8')).data.studyNotes.find((x) => x.id === 'rp-a');
    const fc = await browser.newContext();
    const fp = await fc.newPage();
    await fp.goto(URL);
    await fp.waitForSelector('.verse');
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', bp);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    const n1 = (await db(fp, 'studyNotes')).find((x) => x.id === 'rp-a');
    await fc.close();
    assert(n0.rich.includes('<table') && n1.rich === n0.rich, '복원 차이');
  });
  await check('주석 모드 — 표·코드·링크 표시, 표는 자기 영역 안 가로 스크롤', async () => {
    await p.click('.mode-btn[data-mode="annotate"]');
    if (await p.locator('[data-testid="ws-toggle"]:has-text("인라인 보기")').count()) await p.click('[data-testid="ws-toggle"]'); // 연구 작업실(기본) → 기존 인라인 주석
    await p.waitForSelector('.annot');
    await p.click('.mode-extra:has-text("모두 펼치기")');
    const r = await p.locator('.annot:has(.annot-title:text-is("[합성] 붙여넣기")) .annot-body .rt').evaluate((e) => ({ table: e.querySelectorAll('table').length, th: e.querySelectorAll('th').length, pre: e.querySelectorAll('pre').length, display: getComputedStyle(e.querySelector('table')).display, page: document.documentElement.scrollWidth - innerWidth }));
    await p.locator('.annot:has(.annot-title:text-is("[합성] 붙여넣기"))').screenshot({ path: path.join(OUT, 'annotate-table.png') });
    await p.click('.mode-btn[data-mode="read"]');
    assert(r.table === 1 && r.th === 5 && r.pre === 1 && r.display === 'block' && r.page <= 0, JSON.stringify(r));
  });

  // ── 설교 원고 · 강단 보기 · 실제 PDF ──
  await check('설교 원고에 붙여넣기 → 강단 보기 표 · 실제 PDF(A4·B5 ISO·B5 JIS·A5) 표가 용지 안 · 긴 표 머리글 되풀이 · 넓은 표 잘림 없음', async () => {
    const SM = '.sm-ms-scroll .ProseMirror';
    await p.click('.mode-btn[data-mode="sermon"]');
    await p.locator('button', { hasText: '새 설교' }).first().click();
    await p.waitForSelector('[data-sermon-work]');
    await p.click('.sm-tab[data-tab="manuscript"]');
    await p.waitForSelector(SM);
    await p.click(SM);
    await paste(p, SM, '', F.CLAUDE_MD + '\n\n' + F.WIDE_MD + '\n\n' + F.LONG_MD);
    await p.click('.rt-paste button:has-text("연구 노트 서식")');
    await p.waitForTimeout(1200);
    const sm = await shape(p, SM);
    await p.click('.sm-head button:has-text("강단 보기")');
    await p.waitForSelector('.pulpit .pl-text table');
    const pl = await p.locator('.pulpit .pl-text').evaluate((e) => ({ tables: e.querySelectorAll('table').length, page: document.documentElement.scrollWidth - innerWidth }));
    await p.keyboard.press('Escape');
    const out = [];
    for (const [paper, W] of [['A4', 210], ['B5', 176], ['B5JIS', 182], ['A5', 148]]) {
      await p.click('.sm-head button:has-text("인쇄")');
      await p.waitForSelector('.sm-print');
      await p.click('.sp-preset[data-preset="normal"]');
      await p.selectOption('select[aria-label="용지"]', paper);
      await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
      await p.click('.sm-print-side button:has-text("인쇄 · PDF 저장")');
      await p.waitForFunction(() => window.__printed === 1);
      const file = path.join(TMP, `sermon-${paper}.pdf`);
      await p.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
      await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
      await p.waitForFunction(() => !document.querySelector('#print-root .sp'));
      const info = execFileSync('pdfinfo', [file], { encoding: 'utf8' });
      const pages = Number(info.match(/Pages:\s+(\d+)/)[1]);
      const bbox = execFileSync('pdftotext', ['-bbox', file, '-'], { encoding: 'utf8' });
      const maxX = Math.max(...[...bbox.matchAll(/xMax="([\d.]+)"/g)].map((m) => +m[1])) * 25.4 / 72;
      const texts = Array.from({ length: pages }, (_, i) => execFileSync('pdftotext', ['-layout', '-f', String(i + 1), '-l', String(i + 1), file, '-'], { encoding: 'utf8' }));
      const headPages = texts.filter((t) => t.includes('장:절')).length;
      const all = texts.join('\n');
      out.push({ paper, pages, right: +(W - maxX).toFixed(1), headPages, cells12: all.includes('1-12') && all.includes('3-12'), heb: /[֐-׿]/.test(all), grk: /[Ͱ-Ͽἀ-῿]/.test(all) });
      if (paper === 'A4' || paper === 'A5') execFileSync('pdftoppm', ['-png', '-r', '60', '-f', '1', '-l', String(Math.min(pages, 4)), file, path.join(OUT, `pdf-${paper}`)]);
    }
    assert(sm.tables.length === 3 && pl.tables === 3 && pl.page <= 0, JSON.stringify({ sm: sm.tables.length, pl }));
    for (const o of out) assert(o.right >= 15 && o.headPages >= 2 && o.cells12 && o.heb && o.grk, JSON.stringify(o));
    return out.map((o) => `${o.paper} ${o.pages}쪽 오른쪽 여백 ${o.right}mm 머리글 ${o.headPages}쪽`).join(' · ');
  });

  // ── 오프라인 · 휴대전화 ──
  await check('오프라인에서 Markdown 붙여넣기 (변환은 기기 안에서)', async () => {
    // e2e.cjs ‘오프라인 작동’ 과 같은 준비: 서비스 워커가 설치(사전 캐시)를 마치고 이 페이지를 제어할 때까지 기다린 뒤 끊는다
    // (실제 네트워크에서는 첫 방문 사전 캐시가 수십 초 걸려, 기다리지 않으면 앱이 아니라 시험 순서 때문에 실패했다)
    await p.evaluate(async () => { await navigator.serviceWorker.ready; });
    if (!(await p.evaluate(() => !!navigator.serviceWorker.controller))) {
      await p.reload();
      await p.waitForSelector(A);
    }
    await ctx.setOffline(true);
    await p.click('.mode-btn[data-mode="read"]');
    await p.reload();
    await p.waitForSelector(A);
    await p.click(A);
    await clear(p, A);
    await paste(p, A, '', F.CLAUDE_MD);
    const s = await shape(p, A);
    await ctx.setOffline(false);
    assert(s.tables.length === 1 && s.h1 === 1, '오프라인 변환');
  });
  // ── AI-MARKDOWN-REGRESSION-01: <pre> 안 Markdown 표 · 한 줄로 합쳐진 표 · 전각 ｜ 표 (합성 자료) ──
  const TBL = '| 원어 | 음역 | 뜻 |\n|---|---|---|\n| בְּרֵאשִׁית | bereshit | **태초에** |\n| Ἐν ἀρχῇ | en archē | *태초에* |\n';
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const tableOk = (s, cells) => { const t = s.tables[0]; assert(s.tables.length === 1 && t.rows === 3 && t.cols === 3 && t.th === 3, JSON.stringify(s.tables)); for (const c of cells) assert(t.cells.includes(c), `칸 ${c}: ${JSON.stringify(t.cells)}`); assert(!/\|\s*---|\*\*/.test(s.text), s.text.slice(0, 120)); };
  await check('<pre> 코드 블록에 담겨 온 Markdown 표(ChatGPT ‘코드 복사’) → 표 · 원어 · 굵게/기울임', async () => {
    await clear(p, A);
    await paste(p, A, `<pre><code class="language-markdown">${esc(TBL)}</code></pre>`, TBL);
    const s = await shape(p, A);
    tableOk(s, ['בְּרֵאשִׁית', 'Ἐν ἀρχῇ', 'bereshit']);
    assert(s.strong === 1 && s.em === 1 && s.pre === 0, JSON.stringify({ strong: s.strong, em: s.em, pre: s.pre }));
    return '표 3×3 · 굵게 1 · 기울임 1 · 코드 블록 0';
  });
  await check('<pre> 코드 블록 보존 — 표가 아닌 코드 · 설명 글이 함께 있는 표 예시 · 표 예시 없는 Markdown 글', async () => {
    await clear(p, A);
    await paste(p, A, '<pre><code>const a = 1 | 2;\nlet b = "x";</code></pre>', 'const a = 1 | 2;\nlet b = "x";');
    let s = await shape(p, A);
    assert(s.pre === 1 && s.tables.length === 0, JSON.stringify({ pre: s.pre, t: s.tables.length }));
    await clear(p, A);
    await paste(p, A, `<p>Markdown 표는 이렇게 씁니다:</p><pre><code>${esc(TBL)}</code></pre>`, `Markdown 표는 이렇게 씁니다:\n\n${TBL}`);
    s = await shape(p, A);
    assert(s.pre === 1 && s.tables.length === 0 && /\|---\|/.test(s.text), JSON.stringify({ pre: s.pre, t: s.tables.length }));
    return '일반 코드 · 설명과 함께 온 표 예시는 코드 블록 그대로';
  });
  await check('줄바꿈이 사라져 한 줄이 된 표(text/plain) → 표 · 칸 수가 안 맞으면 원문 그대로', async () => {
    await clear(p, A);
    await paste(p, A, '', '아래는 비교표입니다.\n\n| 원어 | 음역 | 뜻 | |---|---|---| | בְּרֵאשִׁית | bereshit | **태초에** | | Ἐν ἀρχῇ | en archē | *태초에* |\n\n끝.');
    let s = await shape(p, A);
    tableOk(s, ['בְּרֵאשִׁית', 'Ἐν ἀρχῇ', 'en archē']);
    assert(s.text.includes('아래는 비교표입니다.') && s.text.includes('끝.'), s.text.slice(0, 80));
    await clear(p, A);
    const bad = '| 가 | 나 | |---|---| | a | b | c |';
    await paste(p, A, '', bad);
    s = await shape(p, A);
    assert(s.tables.length === 0 && s.text.replace(/\s+/g, ' ').includes('| 가 | 나 | |---|---| | a | b | c |'), s.text);
    return '표 3×3 · 앞뒤 문단 유지 · 모호한 입력은 원문 보존';
  });
  await check('한 줄 표 안의 이스케이프 \\| · 빈 칸 · 정렬 표시', async () => {
    await clear(p, A);
    await paste(p, A, '', '| a | b | |:---|---:| | x \\| y | | | 2 | 3 |');
    const s = await shape(p, A);
    const t = s.tables[0];
    assert(s.tables.length === 1 && t.rows === 3 && t.cols === 2, JSON.stringify(s.tables));
    assert(t.cells.includes('x | y'), JSON.stringify(t.cells));
    return '표 3×2 · 칸 안 | 보존';
  });
  await check('전각 ｜ 구분자 표 → 표 · 전각 ｜ 가 있는 일반 문장은 그대로', async () => {
    await clear(p, A);
    await paste(p, A, '', '｜ 원어 ｜ 음역 ｜ 뜻 ｜\n｜---｜---｜---｜\n｜ בְּרֵאשִׁית ｜ bereshit ｜ **태초에** ｜\n｜ Ἐν ἀρχῇ ｜ en archē ｜ *태초에* ｜\n');
    let s = await shape(p, A);
    tableOk(s, ['בְּרֵאשִׁית', 'Ἐν ἀρχῇ']);
    await clear(p, A);
    await paste(p, A, '', '창세기 ｜ 1장 ｜ 1절은 **중요**하다. 또한 `code` 와 - 목록\n둘째 줄');
    s = await shape(p, A);
    assert(s.tables.length === 0 && s.text.includes('창세기 ｜ 1장 ｜ 1절'), s.text);
    return '표 3×3 · 일반 문장의 ｜ 보존';
  });
  await check('울타리 코드(```) 안의 표 · 정상 HTML 표 · 정상 Markdown 표는 훼손 없음', async () => {
    await clear(p, A);
    await paste(p, A, '', '설명\n\n```\n| a | b | |---|---| | 1 | 2 |\n｜x｜y｜\n```\n\n끝 **굵게**');
    let s = await shape(p, A);
    assert(s.pre === 1 && s.tables.length === 0 && s.text.includes('｜x｜y｜') && s.text.includes('| a | b | |---|---| | 1 | 2 |'), s.text);
    await clear(p, A);
    await paste(p, A, '<table><thead><tr><th>원어</th><th>뜻</th></tr></thead><tbody><tr><td>בְּרֵאשִׁית</td><td>태초</td></tr></tbody></table>', '원어\t뜻\nבְּרֵאשִׁית\t태초');
    s = await shape(p, A);
    assert(s.tables.length === 1 && s.tables[0].th === 2 && s.tables[0].rows === 2, JSON.stringify(s.tables));
    await clear(p, A);
    await paste(p, A, '', '## 제목\n\n' + TBL + '\n- 목록\n> 인용\n\n[출처](https://example.org/a)');
    s = await shape(p, A);
    tableOk(s, ['bereshit']);
    assert(s.h2 === 1 && s.ul === 1 && s.quote === 1 && JSON.stringify(s.a) === '["https://example.org/a"]', JSON.stringify({ h2: s.h2, ul: s.ul, quote: s.quote, a: s.a }));
    return '코드 안 표 보존 · HTML 표 · Markdown 표+제목·목록·인용·링크';
  });
  await check('붙여넣은 표 저장 · 새로고침 뒤 재조회 · 한 줄/전각/<pre> 표가 같은 모양으로 저장', async () => {
    await clear(p, A);
    await paste(p, A, `<pre><code>${esc(TBL)}</code></pre>`, TBL);
    await p.waitForTimeout(1500);
    const saved = (await db(p, 'studyNotes')).find((n) => n.id === 'rp-a');
    assert(saved && /<table/.test(saved.rich) && !/\|---/.test(saved.rich) && saved.rich.includes('בְּרֵאשִׁית') && /<strong>태초에<\/strong>/.test(saved.rich), (saved?.rich ?? '').slice(0, 200));
    await p.reload();
    await p.waitForSelector('.verse');
    if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
    await p.waitForSelector(A);
    const s = await shape(p, A);
    tableOk(s, ['בְּרֵאשִׁית', 'Ἐν ἀρχῇ']);
    const old = (await db(p, 'studyNotes')).find((n) => n.id === 'rp-old');
    assert(old && old.rich.includes('예전 노트 첫 문단'), '기존 노트 보존');
    await p.click(A);
    return '저장 rich 에 <table> · 새로고침 뒤 표 3×3 · 기존 노트 그대로';
  });
  for (const [name, opt] of [['태블릿(820px)', { viewport: { width: 820, height: 1180 }, hasTouch: true }], ['휴대폰 iPhone 13', devices['iPhone 13']]]) {
    const rc = await browser.newContext(opt);
    const rp = await rc.newPage();
    global.cur = rp;
    await check(`${name}: 한 줄 표 · 전각 표 · <pre> 표 붙여넣기 — 표로 변환 · 화면 넘침 없음`, async () => {
      await rp.goto(URL);
      await rp.waitForSelector('.verse');
      await seed(rp, [note('rp-r', '[합성] 붙여넣기', '<p dir="auto"></p>')]);
      await rp.reload();
      await rp.waitForSelector('.verse');
      if (!(await rp.locator(A).count())) await rp.click('button[aria-label="연구 노트"]');
      await rp.waitForSelector(A);
      await rp.click(A);
      for (const [h, t] of [['', '| 원어 | 음역 | 뜻 | |---|---|---| | בְּרֵאשִׁית | bereshit | 태초에 아주 긴 설명 문장이 한 칸에 이어지는 경우 | | Ἐν ἀρχῇ | en archē | 태초에 |'], ['', '｜ 원어 ｜ 음역 ｜ 뜻 ｜\n｜---｜---｜---｜\n｜ בְּרֵאשִׁית ｜ bereshit ｜ 태초에 ｜\n｜ Ἐν ἀρχῇ ｜ en archē ｜ 태초에 ｜'], [`<pre><code>${esc(TBL)}</code></pre>`, TBL]]) {
        await clear(rp, A);
        await paste(rp, A, h, t);
        const s = await shape(rp, A);
        tableOk(s, ['bereshit']);
        const over = await rp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert(over <= 1, `화면 가로 넘침 ${over}px`);
      }
      return '3가지 입력 모두 표 3×3 · 가로 넘침 없음';
    });
    await rc.close();
  }
  await check('외부 서버 요청 없음 (붙여넣기·변환·저장 전 과정)', async () => { assert(external.length === 0, external.slice(0, 3).join(' ')); return '0'; });

  for (const [name, opt] of [['iPhone 13', devices['iPhone 13']], ['320px', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }]]) {
    const mc = await browser.newContext(opt);
    const mp = await mc.newPage();
    global.cur = mp;
    mp.on('pageerror', (e) => errors.push(e.message));
    await check(`${name}: 붙여넣은 연구 문서·넓은 표 — 화면 넘침 없음 · 표 영역 스크롤 · 표 도구 화면 안`, async () => {
      await mp.goto(URL);
      await mp.waitForSelector('.verse');
      await seed(mp, [note('rp-m', '[합성] 붙여넣기', '<p dir="auto"></p>')]);
      await mp.reload();
      await mp.waitForSelector('.verse');
      await mp.tap('button[aria-label="연구 노트"]');
      await mp.waitForSelector(A);
      await mp.tap(A);
      await paste(mp, A, F.CHATGPT_HTML, F.CHATGPT_TEXT);
      await paste(mp, A, '', F.WIDE_MD);
      await mp.locator(`${A} td`).first().tap();
      await mp.waitForSelector('.rt-table-row');
      const vw = await mp.evaluate(() => innerWidth);
      const r = await mp.evaluate(() => ({ page: document.documentElement.scrollWidth - innerWidth, wr: [...document.querySelectorAll('.tableWrapper')].map((w) => [w.getBoundingClientRect().right, w.scrollWidth > w.clientWidth]), tools: [...document.querySelectorAll('.rt-table-row button')].map((b) => b.getBoundingClientRect().right) }));
      if (name === 'iPhone 13') {
        await mp.locator(A).evaluate((e) => e.querySelector('table').scrollIntoView({ block: 'center' }));
        await mp.screenshot({ path: path.join(OUT, 'mobile-table.png') });
      }
      assert(r.page <= 0 && r.wr.every(([right]) => right <= vw + 1) && r.wr.some(([, s]) => s) && r.tools.every((x) => x <= vw + 1), JSON.stringify({ ...r, vw }));
      return `넘침 0 · 표 ${r.wr.length}개 영역 안 · 표 도구 ${r.tools.length}개 화면 안`;
    });
    await mc.close();
  }
  global.cur = p;
  await check('데스크톱 화면 기록 (연구 노트 서식)', async () => {
    await p.click(A);
    await clear(p, A);
    await paste(p, A, F.CHATGPT_HTML, F.CHATGPT_TEXT);
    await p.click('.rt-paste button:has-text("연구 노트 서식")');
    await p.locator('.study').screenshot({ path: path.join(OUT, 'desktop-research-format.png') });
  });
  await check('콘솔 오류 없음', async () => { assert(errors.length === 0, errors.slice(0, 3).join(' | ')); return '0'; });
  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
