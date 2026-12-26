/* 한글 · 히브리어 혼합 문장의 방향 (BN-MIXED-HEBREW-BIDI-01) — 글자마다 화면 좌표를 재서 부호 · 숫자의 자리를 확인한다. 자료는 모두 합성.
 * 사용: 빌드한 앱을 띄우고 APP_URL=… node tests/bidi-mixed.cjs [w390|pc]   (SHOTS=화면 저장 폴더, PDF=인쇄 파일 저장 경로) */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const U = process.env.APP_URL || 'http://localhost:4173/', SHOTS = process.env.SHOTS;
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) throw new Error(m); };
const check = async (n, f) => { try { const d = await f(); ok++; console.log(`  ✓ ${n}${d ? ` — ${d}` : ''}`); } catch (e) { bad++; console.log(`  ✗ ${n} — ${e.message.split('\n').slice(0, 2).join(' ').slice(0, 700)}`); } };
const VERSE = 'בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים אֵ֥ת הַשָּׁמַ֖יִם וְאֵ֥ת הָאָֽרֶץ׃';
/* [이름, 줄, 화면에서 왼쪽부터 보여야 하는 순서(글자 조각), 문단 방향] */
const CASES = [
  ['히브리어로 시작', 'בְּרֵאשִׁית는 무엇을 뜻하는가?', ['בְּרֵאשִׁית', '는', '가', '?'], 'ltr'],
  ['한글로 시작', '창세기의 בָּרָא는 누가 쓰는 동사인가?', ['창', 'בָּרָא', '는 누', '?'], 'ltr'],
  ['물음표로 끝나는 히브리어', '핵심어는 אֱלֹהִים?', ['핵', 'אֱלֹהִים', '?'], 'ltr'],
  ['괄호', 'אֱלֹהִים(하나님)과 (רוּחַ) 의 관계.', ['אֱלֹהִים', '(하', ')과', '(ר', 'רוּחַ', ') 의', '계', '.'], 'ltr'],
  ['번갈아 반복', 'תֹּהוּ와 בֹהוּ, 그리고 חֹשֶׁךְ: 세 낱말!', ['תֹּהוּ', '와', 'בֹהוּ', ', 그', '리고', 'חֹשֶׁךְ', ': 세', '!'], 'ltr'],
  ['낱말 나열', '이름은 אֱלֹהִים, יְהוָה, אֲדֹנָי.', ['이', 'אֱלֹהִים', 'יְהוָה', 'אֲדֹנָי', '.'], 'ltr'],
  ['바로 뒤의 숫자', 'בְּרֵאשִׁית 1:1 본문', ['בְּרֵאשִׁית', '1:', ':1', '본'], 'ltr'],
  ['한 구절', '첫 구절 בָּרָא אֱלֹהִים 을 보라.', ['첫', 'אֱלֹהִים', 'בָּרָא', '을', '.'], 'ltr'],
  ['일부만 굵은 구절', '굵은 **בָּרָא** אֱלֹהִים 2회.', ['굵', 'אֱלֹהִים', 'בָּרָא', '2', '회', '.'], 'ltr'],
  ['헬라어 · 영어', 'λόγος와 דָּבָר, the Word?', ['λ', '와', 'דָּבָר', ', t', 'W', '?'], 'ltr'],
  ['히브리어만', VERSE, null, 'rtl'],
];
const strip = (s) => s.replace(/\*\*/g, '');
const MD = `# 혼합 문장 시험\n\n${CASES.map((c) => c[1]).join('\n\n')}\n\n1. חֶסֶד는 인애인가?\n2. 둘째 אֱמֶת 3개.\n\n- שָׁלוֹם의 뜻?\n\n| 원어 | 뜻 |\n|---|---|\n| צֶלֶם 1:26 참조? | 형상(צֶלֶם)인가? |\n\n${'긴 문장에서 줄이 바뀌어도 '.repeat(3)}רוּחַ אֱלֹהִים는 1:2에서 ${'물 위에 있었는가 하는 물음은 '.repeat(3)}남는가?`;
const LIST = [['번호 목록', 'חֶסֶד는 인애인가?', ['חֶסֶד', '는', '?'], 'ltr'], ['번호 목록 숫자', '둘째 אֱמֶת 3개.', ['둘', 'אֱמֶת', '3', '개', '.'], 'ltr'], ['글머리', 'שָׁלוֹם의 뜻?', ['שָׁלוֹם', '의', '?'], 'ltr'], ['표 칸 숫자', 'צֶלֶם 1:26 참조?', ['צֶלֶם', '1:', '26', '참', '?'], 'ltr'], ['표 칸 괄호', '형상(צֶלֶם)인가?', ['형', '(צ', 'צֶלֶם', ')인', '?'], 'ltr']];
/* 보이는 문단마다: 방향과, 각 조각의 첫 글자 좌표 */
const measure = (p, root) => p.evaluate(([root, cases]) => {
  const R = document.querySelector(root); if (!R) return null;
  const bl = [...R.querySelectorAll('p,li,td')].filter((e) => !e.querySelector('p,li'));
  return cases.map(([name, text, parts]) => {
    const e = bl.find((x) => x.textContent.trim() === text); if (!e) return { name, missing: true };
    const nodes = []; const w = document.createTreeWalker(e, 4); for (let n; (n = w.nextNode());) nodes.push(n);
    const full = nodes.map((n) => n.data).join('');
    const at = (i) => { for (const n of nodes) { if (i < n.length) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; } i -= n.length; } };
    const xs = (parts || []).map((q) => at(full.indexOf(q)));
    let mk = null; const li = e.closest('li'); if (li) mk = getComputedStyle(li).direction;
    return { name, dir: getComputedStyle(e).direction, align: getComputedStyle(e).textAlign, xs, li: mk, same: full.trim() === text };
  });
}, [root, [...CASES, ...LIST].map((c) => [c[0], strip(c[1]), c[2]])]);
const verify = (rs, where) => {
  assert(rs, `${where}: 화면 없음`); const all = [...CASES, ...LIST], errs = [];
  rs.forEach((r, i) => { const [name, , parts, dir] = all[i];
    if (r.missing) return errs.push(`${name}: 문단 없음(글자가 달라짐)`);
    if (r.dir !== dir) errs.push(`${name}: 방향 ${r.dir}`);
    if (dir === 'rtl' && r.align !== 'right') errs.push(`${name}: 정렬 ${r.align}`);
    if (r.li === 'rtl') errs.push(`${name}: 목록 기호 방향`);
    for (let k = 1; parts && k < parts.length; k++) { const a = r.xs[k - 1], b = r.xs[k]; if (Math.abs(a.y - b.y) < 12 ? b.x <= a.x : b.y < a.y) errs.push(`${name}: 「${parts[k - 1]}」 → 「${parts[k]}」 순서 (${a.x.toFixed(0)},${a.y.toFixed(0)} → ${b.x.toFixed(0)},${b.y.toFixed(0)})`); }
  });
  assert(!errs.length, `${where}: ${errs.join(' / ')}`); return `${rs.length}문장`;
};
const notes = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }));
const ED = '.xp-ai-editor .ProseMirror';

async function run(b, name, width, height) {
  const c = await b.newContext({ viewport: { width, height }, ...(name === 'pc' ? {} : { isMobile: true, hasTouch: true }) }), p = await c.newPage(), errors = [];
  p.setDefaultTimeout(12000); p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.addInitScript(() => { window.CB = {}; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.CB = { 'text/plain': t }; }, readText: async () => window.CB['text/plain'] ?? '', read: async () => [{ types: Object.keys(window.CB), getType: async (t) => new Blob([window.CB[t]], { type: t }) }] } }); });
  await p.goto(U); await p.waitForSelector('.verse'); await p.evaluate(() => document.fonts.ready);
  const shot = (n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/bidi-${name}-${n}.png` }) : 0);
  let rich = '';
  await check(`${name}: AI 답변 가져오기 미리보기`, async () => {
    if (await p.locator('.mode-btn[data-mode="read"]').isVisible()) await p.click('.mode-btn[data-mode="read"]');
    await p.click('#v1 .vnum'); await p.click('.verse-pop button:has-text("탐구")'); await p.click('.xp-item[data-sec="ai"]'); const btn = p.locator('.xp-ai-answer .xp-big').first(); await btn.waitFor();
    await p.evaluate((t) => { window.CB = { 'text/plain': t }; }, MD); await btn.click(); await p.waitForSelector(`${ED} table`); await p.waitForTimeout(500);
    await p.locator(`${ED} p`).nth(1).scrollIntoViewIfNeeded(); await shot('import');
    return verify(await measure(p, ED), '미리보기');
  });
  await check(`${name}: 줄이 바뀌는 긴 문장 — 글자가 읽는 순서대로 이어지고 화면을 넘지 않는다`, async () => {
    const r = await p.evaluate((s) => { const e = [...document.querySelectorAll(`${s} p`)].find((x) => x.textContent.startsWith('긴 문장')); const w = document.createTreeWalker(e, 4), out = []; for (let n; (n = w.nextNode());) for (let i = 0; i < n.length; i++) if (/[가-힣?]/.test(n.data[i])) { const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 1); const b = g.getBoundingClientRect(); out.push([b.left, b.top + b.height / 2]); } return { bad: out.filter((q, i) => i && (Math.abs(q[1] - out[i - 1][1]) < 8 ? q[0] <= out[i - 1][0] : q[1] < out[i - 1][1])).length, lines: new Set(out.map((q) => Math.round(q[1] / 8))).size, over: document.documentElement.scrollWidth - innerWidth }; }, ED);
    assert(r.bad === 0 && r.over <= 1 && (name === 'pc' || r.lines > 1), JSON.stringify(r)); return `${r.lines}줄`;
  });
  await check(`${name}: 고쳐 쓰면 방향이 바로 따라온다 (히브리어만 → 한글을 붙이면 왼쪽부터 → 지우면 다시 오른쪽부터)`, async () => {
    const e = p.locator(`${ED} p`).filter({ hasText: 'הָאָֽרֶץ' }).first(), dir = () => e.evaluate((x) => [getComputedStyle(x).direction, x.getAttribute('dir')].join()); assert((await dir()) === 'rtl,rtl', await dir());
    await e.click(); await p.keyboard.press('Control+End'); await e.evaluate((x) => { const r = document.createRange(); r.selectNodeContents(x); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }); await p.waitForTimeout(80);
    await p.keyboard.insertText('은?'); await p.waitForTimeout(80); assert((await dir()) === 'ltr,ltr', `붙인 뒤 ${await dir()}`); await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); await p.waitForTimeout(80); assert((await dir()) === 'rtl,rtl', `지운 뒤 ${await dir()}`);
    assert((await e.textContent()) === VERSE, '글자가 달라짐');
  });
  await check(`${name}: 복사한 글자와 HTML 에 원문만 있다`, async () => {
    const r = await p.evaluate((s) => { const e = document.querySelector(s); e.focus(); const g = document.createRange(); g.selectNodeContents(e); const q = getSelection(); q.removeAllRanges(); q.addRange(g); return new Promise((res) => setTimeout(() => { const d = new DataTransfer(); e.dispatchEvent(new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true })); res({ t: d.getData('text/plain'), h: d.getData('text/html') }); }, 120)); }, ED);
    for (const x of [...CASES, ...LIST]) assert(r.t.includes(strip(x[1])), `빠짐: ${x[0]}`);
    assert(!/[\u200E\u200F\u2066-\u2069]/.test(r.t + r.h), '방향 문자가 섞임'); assert(!/<bdi|class="he/.test(r.h), '표시용 태그가 복사됨');
  });
  await check(`${name}: 저장 원문 — 글자 · 모음 부호 그대로, 표시용 태그 없음, 문단은 예전 형식(dir="auto")`, async () => {
    await p.locator('.xp-ai-answer .xp-big', { hasText: '연구 노트로 저장' }).click(); await p.waitForSelector('.toast:has-text("연구 노트에 기록했습니다")'); await p.waitForTimeout(900);
    const n = (await notes(p)).find((x) => (x.tags ?? []).includes('AI 답변(검증 필요)')); rich = n.rich;
    assert(!/<bdi|class="he|dir="(rtl|ltr)"|[\u200E\u200F]/.test(rich), '저장값에 표시가 남음'); for (const x of CASES) assert(n.body.includes(strip(x[1])), `글자: ${x[0]}`); assert(rich.includes(VERSE), '악센트');
  });
  await check(`${name}: 새로고침 뒤 연구 노트 편집 · 읽기 화면`, async () => {
    await p.reload(); await p.waitForSelector('.verse, .study-body'); await p.click('.mode-btn[data-mode="study"]'); const list = p.locator('button:has-text("연구 목록")').first(); await p.locator('.rx-item-main:visible, button:has-text("연구 목록"):visible').first().waitFor(); if (!(await p.locator('.rx-item-main:visible').count())) await list.click(); await p.locator('.rx-item-main:visible').first().click();
    const s = '.rx-editor .ProseMirror'; await p.waitForSelector(`${s} table`); await p.waitForTimeout(400); await p.locator(`${s} h1`).first().scrollIntoViewIfNeeded(); await shot('saved'); verify(await measure(p, s), '편집');
    const q = p.locator('[data-testid="rx-read"]'); if (await q.count()) { await q.click(); await p.waitForTimeout(400); }
    return verify(await measure(p, '.rx-editor'), '읽기');
  });
  if (name === 'pc') {
    await check('pc: 주석 보기', async () => {
      const id = (await notes(p)).find((x) => (x.tags ?? []).includes('AI 답변(검증 필요)')).id; await p.reload(); await p.waitForSelector('.mode-btn'); await p.click('.mode-btn[data-mode="annotate"]'); await p.waitForSelector('[data-testid="ws-center"]');
      if (await p.locator('.ws-reader').count()) await p.click('.ws-icon[aria-label="연구 목록"]'); await p.click(`.ws-item[data-ws-study="${id}"]`); await p.waitForSelector('.ws-rt table'); await shot('commentary'); return verify(await measure(p, '.ws-rt'), '주석');
    });
    await p.evaluate((rich) => new Promise((res) => { const T = '2026-12-26T00:00:00.000Z', s = { id: 'sp-bidi', translationId: 'krv', title: '[합성] 혼합 문장', mainRefs: [{ book: 'GEN', chapter: 1, verse: 1 }], relatedRefs: [], message: '', date: '', service: '', audience: '', favorite: false, pace: 280, tags: [], status: 'draft', materials: [], outline: [], manuscript: { rich, body: '' }, pulpit: { block: 0, fontSize: 34, lineHeight: 1.7, dark: false }, createdAt: T, updatedAt: T }; const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('meta', 'readwrite'), st = tx.objectStore('meta'); st.put({ key: 'sermon:sp-bidi', value: s }); st.get('settings').onsuccess = (e) => st.put({ key: 'settings', value: { ...(e.target.result?.value ?? {}), activeSermonId: 'sp-bidi', viewMode: 'sermon' } }); tx.oncomplete = () => { r.result.close(); res(); }; }; }), rich);
    await check('pc: 인쇄 · PDF', async () => {
      await p.reload(); await p.waitForSelector('.verse, .study-body, [data-sermon-work]'); if (!(await p.locator('[data-sermon-work]').count())) await p.click('.mode-btn[data-mode="sermon"]');
      await p.click('.sm-head button:has-text("인쇄")'); await p.waitForSelector('.sm-print'); await p.waitForSelector('.sp-pv-body .sp-ms table'); const d = verify(await measure(p, '.sp-pv-body'), '인쇄 미리보기');
      await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; }); await p.click('.sm-print-side button:has-text("인쇄 · PDF 저장")'); await p.waitForFunction(() => window.__printed === 1);
      await p.emulateMedia({ media: 'print' }); verify(await measure(p, '#print-root'), '인쇄 화면'); await p.emulateMedia({ media: null }); if (process.env.PDF) await p.pdf({ path: process.env.PDF, preferCSSPageSize: true, printBackground: true }); await p.evaluate(() => window.dispatchEvent(new Event('afterprint'))); return d;
    });
  }
  await check(`${name}: 페이지 오류 없음`, async () => assert(!errors.length, errors.join(' / ')));
  await c.close();
}
(async () => {
  const b = await chromium.launch(), all = { w390: [390, 844], w320: [320, 640], pc: [1280, 900] };
  await Promise.all(Object.entries(all).filter(([k]) => !process.argv[2] || k === process.argv[2]).map(([k, [w, h]]) => run(b, k, w, h)));
  await b.close(); console.log(`${ok}/${ok + bad} 통과`); process.exit(bad ? 1 : 0);
})();
