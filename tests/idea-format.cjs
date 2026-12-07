/* 아이디어 노트 서식 편집 전수 검수 (BN-IDEA-EDITOR-FIX-001) — 실제 브라우저 · 실제 마우스/터치로 도구 모음을 누른다.
 * 글자색(적용·변경·초기화) · 밑줄(적용·해제) · 밑줄 색(글자색과 독립) · 글자 크기 · 굵게·기울임·취소선·형광펜 · 서식 지우기 ·
 * 부분/여러 줄 선택 · 팝업 중 선택 유지 · 팝업 취소 시 불변 · 한글·히브리어·헬라어 · 한글 IME · 저장 · 다른 노트 다녀오기 · 새로고침 ·
 * 오프라인 저장 · JSON 백업/복원 · 휴대폰/태블릿 · 콘솔 오류. 자료는 합성이며 격리된 프로필에서만 쓴다.
 * 사용: npm run build && npx vite preview --port 4173 (다른 창) → node tests/idea-format.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output/idea-format');
fs.mkdirSync(TMP, { recursive: true });
const results = [];
async function check(name, fn) {
  try { const d = await fn(); results.push(1); console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); }
  catch (e) { results.push(0); console.log(`  ✗ ${name} — ${e.message.split('\n')[0].slice(0, 500)}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const ED = '.idea-scroll .ProseMirror';
const tb = (l) => `.rt-toolbar button[aria-label="${l}"]`;
const html = (p) => p.evaluate((s) => document.querySelector(s).innerHTML, ED);
const ideasOf = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('idea', 'ideb')); q.onsuccess = () => { const hs = q.result.filter((x) => x.key.startsWith('idea:')).map((x) => x.value); const bs = new Map(q.result.filter((x) => x.key.startsWith('ideab:')).map((x) => [x.value.id, x.value])); r.result.close(); res(hs.map((h) => ({ ...h, ...(bs.get(h.id) ?? {}) }))); }; }; }));
/** 문구의 화면 위치 */
const rect = (p, word, nth = 0) => p.evaluate(([s, word, nth]) => {
  const el = document.querySelector(s); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let k = 0;
  for (let n; (n = w.nextNode());) { let i = -1; while ((i = n.data.indexOf(word, i + 1)) >= 0) { if (k++ === nth) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + word.length); const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; } } }
  return null;
}, [ED, word, nth]);
/** 마우스로 끌어서 고르기 (from 의 시작 → to 의 끝) */
async function drag(p, from, to = from) {
  const a = await rect(p, from); const b = await rect(p, to);
  assert(a && b, `문구 없음 ${from}/${to}`);
  // 같은 자리 연속 누르기가 더블/트리플 클릭(낱말·문단 선택)으로 묶이지 않도록 클릭 간격을 둔다
  await p.mouse.move(2, 2); await p.waitForTimeout(550);
  await p.mouse.move(a.x + 1, a.y + a.h / 2); await p.mouse.down();
  await p.mouse.move(b.x + b.w - 1, b.y + b.h / 2, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(60);
}
/** 터치 화면: 프로그램으로 고르고(터치 길게 누르기와 같은 결과) 도구는 탭 */
async function selectText(p, from, to = from) {
  await p.evaluate(([s, from, to]) => {
    const el = document.querySelector(s); el.focus();
    const find = (word, end) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) { const i = n.data.indexOf(word); if (i >= 0) return [n, end ? i + word.length : i]; } };
    const [a, ai] = find(from, false); const [b, bi] = find(to, true);
    const r = document.createRange(); r.setStart(a, ai); r.setEnd(b, bi); const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r);
  }, [ED, from, to]);
  await p.waitForTimeout(80);
}
const pick = async (p, btn, sw, tap) => { const b = p.locator(tb(btn)); tap ? await b.tap() : await b.click(); const s = p.locator(`.rt-pop ${sw}`).first(); await s.waitFor({ timeout: 4000 }); tap ? await s.tap() : await s.click(); await p.waitForTimeout(120); };
const wrapOf = (p, word) => p.evaluate(([s, word]) => {
  const el = document.querySelector(s); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) if (n.data.includes(word)) { const out = []; let e = n.parentElement; while (e && e !== el && !/^(P|LI|H\d)$/.test(e.tagName)) { out.push(e.tagName.toLowerCase() + (e.getAttribute('style') ? `{${e.getAttribute('style')}}` : '') + (e.dataset.color ? `[${e.dataset.color}]` : '')); e = e.parentElement; } const cs = getComputedStyle(n.parentElement); return { marks: out, color: cs.color, size: cs.fontSize, deco: cs.textDecorationLine, decoColor: cs.textDecorationColor, exact: n.data === word }; }
  return null;
}, [ED, word]);
const T1 = '가나다 라마바 사아자 차카타 끝';
const T2 = '둘째줄 하파 히브리어 בָּרָא 헬라어 λόγος';
const T3 = '셋째줄 마지막';
async function openPanel(p) { await p.click('[data-ideas-btn]'); await p.waitForSelector('.lib.idea'); }
async function newNote(p, title, lines) {
  await p.click('[data-idea-new]'); await p.waitForSelector(ED);
  await p.fill('.idea-title', title);
  await p.click(ED);
  for (let i = 0; i < lines.length; i++) { await p.keyboard.insertText(lines[i]); if (i < lines.length - 1) await p.keyboard.press('Enter'); }
  await p.waitForTimeout(300);
}
const saved = async (p, title, pred, ms = 6000) => { const t0 = Date.now(); let r; while (Date.now() - t0 < ms) { r = (await ideasOf(p)).find((x) => x.title === title); if (r && pred(r.rich ?? '')) return r; await p.waitForTimeout(150); } throw new Error(`저장 안 됨: ${(r?.rich ?? '').slice(0, 200)}`); };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  ctx.setDefaultTimeout(15000);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('dialog', (d) => void d.accept());
  await p.goto(URL); await p.waitForSelector('.verse');
  await openPanel(p);
  const TITLE = '[합성] 서식 검수 노트';
  await newNote(p, TITLE, [T1, T2, T3]);

  console.log('[PC]');
  await check('1 글자색 적용 · 다른 색으로 변경 (span 하나)', async () => {
    await drag(p, '라마바'); await pick(p, '글자색', '.rt-sw[aria-label="빨강"]');
    const a = await wrapOf(p, '라마바');
    await drag(p, '라마바'); await pick(p, '글자색', '.rt-sw[aria-label="파랑"]');
    const b = await wrapOf(p, '라마바');
    assert(a.exact && a.color === 'rgb(184, 50, 50)', JSON.stringify(a));
    assert(b.color === 'rgb(48, 94, 168)' && b.marks.length === 1, JSON.stringify(b));
    return `${a.color} → ${b.color}`;
  });
  await check('2 글자색 초기화 (기본 글자색)', async () => {
    await drag(p, '라마바'); await pick(p, '글자색', '.rt-sw.none');
    const a = await wrapOf(p, '라마바'); assert(a.marks.length === 0, JSON.stringify(a));
    return '서식 없음';
  });
  await check('3 밑줄 적용 · 해제', async () => {
    await drag(p, '사아자'); await p.click(tb('밑줄')); const a = await wrapOf(p, '사아자');
    await drag(p, '사아자'); await p.click(tb('밑줄')); const b = await wrapOf(p, '사아자');
    assert(a.marks.join() === 'u' && a.deco.includes('underline') && b.marks.length === 0, JSON.stringify({ a, b }));
    return 'u → 없음';
  });
  await check('4 밑줄 색은 글자색과 독립 (밑줄 색을 바꿔도 글자색 그대로)', async () => {
    await drag(p, '사아자'); await pick(p, '글자색', '.rt-sw[aria-label="빨강"]');
    await drag(p, '사아자'); await pick(p, '밑줄 색', '.rt-sw[aria-label="파랑"]');
    const a = await wrapOf(p, '사아자');
    assert(a.color === 'rgb(184, 50, 50)' && a.decoColor === 'rgb(48, 94, 168)' && a.deco.includes('underline'), JSON.stringify(a));
    await drag(p, '사아자'); await pick(p, '밑줄 색', '.rt-sw[aria-label="초록"]');
    const b = await wrapOf(p, '사아자');
    assert(b.color === 'rgb(184, 50, 50)' && b.decoColor !== a.decoColor && b.marks.filter((m) => m.startsWith('u')).length === 1, JSON.stringify(b));
    return `글자 ${a.color} · 밑줄 ${a.decoColor} → ${b.decoColor}`;
  });
  await check('5 글자 크기 변경 · 문서 기본 크기와 따로', async () => {
    await drag(p, '차카타'); await p.selectOption('.rt-toolbar select[aria-label="글자 크기"]', '20px'); await p.waitForTimeout(120);
    const a = await wrapOf(p, '차카타');
    const base = await p.evaluate((s) => getComputedStyle(document.querySelector(`${s} p`)).fontSize, ED);
    assert(a.size === '20px' && base !== '20px', JSON.stringify({ a, base }));
    const shown = await p.locator('.rt-toolbar select[aria-label="글자 크기"]').inputValue();
    return `선택 20px · 문서 ${base} · 도구 표시 ${shown || '기본'}`;
  });
  await check('6 여러 서식 동시 (굵게·기울임·취소선·형광펜·글자색)', async () => {
    await drag(p, '끝');
    await p.click(tb('굵게')); await p.click(tb('기울임')); await p.click(tb('취소선'));
    await pick(p, '형광펜', '.rt-sw:not(.none)'); await pick(p, '글자색', '.rt-sw[aria-label="빨강"]');
    const a = await wrapOf(p, '끝'); const m = a.marks.join(' ');
    assert(/strong/.test(m) && /em/.test(m) && /\bs\b|strike|\bs\{|^s|,s/.test(a.marks.map((x) => x.split('{')[0]).join(',')) && /background-color/.test(m) && /color: #?[0-9a-f]|color: rgb/i.test(m), m);
    return a.marks.map((x) => x.split('{')[0]).join('+');
  });
  await check('7 부분 선택 (낱말 일부만)', async () => {
    const a = await rect(p, '가나다');
    await p.mouse.move(a.x + 1, a.y + a.h / 2); await p.mouse.down(); await p.mouse.move(a.x + a.w * 0.6, a.y + a.h / 2, { steps: 4 }); await p.mouse.up();
    const sel = await p.evaluate(() => getSelection().toString());
    await pick(p, '글자색', '.rt-sw[aria-label="초록"]');
    const h = await html(p);
    assert(sel.length >= 1 && sel.length < 3 && new RegExp(`<span[^>]*>${sel}</span>`).test(h), `${sel} ${h.slice(0, 160)}`);
    return `‘${sel}’ 만`;
  });
  await check('8 여러 줄 선택 (첫째 줄 → 셋째 줄)에 글자 크기', async () => {
    await drag(p, '차카타', '셋째줄');
    await p.selectOption('.rt-toolbar select[aria-label="글자 크기"]', '18px'); await p.waitForTimeout(120);
    const a = await wrapOf(p, '하파'); const b = await wrapOf(p, '셋째줄');
    assert(a.size === '18px' && b.size === '18px', JSON.stringify({ a, b }));
    return '두 문단 이상 18px';
  });
  await check('9 · 11 팝업을 열어도 선택 유지 (한글)', async () => {
    await drag(p, '마지막'); const s0 = await p.evaluate(() => getSelection().toString());
    for (const b of ['글자색', '밑줄 색', '형광펜']) {
      await p.click(tb(b)); await p.locator('.rt-pop').waitFor();
      const s1 = await p.evaluate(() => getSelection().toString());
      const pm = await p.evaluate((s) => { const v = document.querySelector(s).editor?.state?.selection; return v ? v.to - v.from : -1; }, ED);
      assert(s1 === s0 || pm === s0.length, `${b}: ${s0} → ${s1}/${pm}`);
      await p.keyboard.press('Escape'); await p.waitForTimeout(80);
    }
    return `‘${s0}’ 그대로`;
  });
  await check('10 팝업 취소(Esc · 바깥 누르기) — 본문 불변', async () => {
    await drag(p, '마지막'); const h0 = await html(p);
    await p.click(tb('글자색')); await p.locator('.rt-pop').waitFor(); await p.keyboard.press('Escape');
    await drag(p, '마지막'); await p.click(tb('밑줄 색')); await p.locator('.rt-pop').waitFor(); await p.mouse.click(5, 880);
    await p.waitForTimeout(150);
    assert((await html(p)) === h0, '본문이 바뀜');
    assert((await p.locator('.rt-pop').count()) === 0, '팝업이 남음');
    return '변화 없음';
  });
  await check('12 히브리어 · 헬라어 서식', async () => {
    await drag(p, 'בָּרָא'); await pick(p, '글자색', '.rt-sw[aria-label="파랑"]');
    await drag(p, 'λόγος'); await p.click(tb('밑줄'));
    const a = await wrapOf(p, 'בָּרָא'); const b = await wrapOf(p, 'λόγος');
    assert(a.color === 'rgb(48, 94, 168)' && b.marks.includes('u'), JSON.stringify({ a, b }));
    return '히브리어 파랑 · 헬라어 밑줄';
  });
  await check('13 한글 IME 조합 뒤 서식 · 조합 글자 보존', async () => {
    const cdp = await ctx.newCDPSession(p);
    const m = await rect(p, '마지막'); await p.mouse.click(m.x + m.w + 2, m.y + m.h / 2); await p.keyboard.press('End');
    await p.keyboard.insertText(' ');
    for (const [c, f] of [['ㅅ', '서'], ['ㅓ', '서'], ['ㅅ', '서식']]) void c, void f;
    await cdp.send('Input.imeSetComposition', { text: 'ㅅ', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.imeSetComposition', { text: '서', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.insertText', { text: '서' });
    await cdp.send('Input.imeSetComposition', { text: 'ㅅ', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.imeSetComposition', { text: '식', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.insertText', { text: '식' });
    await p.waitForTimeout(200);
    await drag(p, '서식'); await pick(p, '글자색', '.rt-sw[aria-label="빨강"]');
    const a = await wrapOf(p, '서식');
    assert(a && a.color === 'rgb(184, 50, 50)' && (await p.locator(ED).innerText()).includes('마지막 서식'), JSON.stringify(a));
    return '‘서식’ 조합 → 빨강';
  });
  await check('서식 지우기 (더보기 → 선택 영역 서식 지우기)', async () => {
    await drag(p, '서식');
    await p.click(tb('더보기: 위·아래첨자, 들여쓰기, 정렬, 서식 지우기'));
    await p.locator('.rt-pop button', { hasText: '선택 영역 서식 지우기' }).click(); await p.waitForTimeout(120);
    const a = await wrapOf(p, '서식'); assert(a.marks.length === 0, JSON.stringify(a));
    return '서식 없음';
  });
  let finalHtml;
  await check('14 자동 저장에 서식 그대로', async () => {
    finalHtml = await html(p);
    const r = await saved(p, TITLE, (h) => h.includes('라마바') && /font-size: ?18px/.test(h) && /data-color/.test(h) && /<u/.test(h) && /<strong/.test(h));
    return `${r.rich.length}자`;
  });
  await check('다른 노트로 갔다가 돌아오기', async () => {
    await newNote(p, '[합성] 다른 노트', ['다른 노트 본문']);
    await p.waitForTimeout(600);
    await p.click(`.lib-row-main:has-text("서식 검수")`).catch(async () => { await p.click('button[aria-label="아이디어 노트 닫기"]').catch(() => {}); await openPanel(p); await p.click(`.lib-row-main:has-text("서식 검수")`); });
    await p.waitForSelector(ED); await p.waitForTimeout(300);
    assert((await html(p)) === finalHtml, '서식이 바뀜');
    return '같음';
  });
  await check('15 새로고침 뒤 서식 유지', async () => {
    await p.reload(); await p.waitForSelector('.verse');
    if (!(await p.locator('.lib.idea').count())) await openPanel(p);
    await p.click(`.lib-row-main:has-text("서식 검수")`); await p.waitForSelector(ED); await p.waitForTimeout(300);
    const h = await html(p);
    assert(h === finalHtml, `달라짐\n${h.slice(0, 200)}\n${finalHtml.slice(0, 200)}`);
    return '같음';
  });
  await check('16 오프라인에서 서식 적용 · 저장', async () => {
    await ctx.setOffline(true);
    await drag(p, '둘째줄'); await pick(p, '글자색', '.rt-sw[aria-label="초록"]');
    await saved(p, TITLE, (h) => /<span[^>]*color[^>]*>둘째줄/.test(h) || /둘째줄<\/span>/.test(h));
    await ctx.setOffline(false);
    finalHtml = await html(p);
    return '오프라인 저장';
  });
  let backup;
  await check('17 JSON 백업 → 새 프로필 복원 → 서식 동일', async () => {
    await p.waitForTimeout(600);
    await p.click('button[aria-label="아이디어 노트 닫기"]');
    await p.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("JSON 백업 내려받기")')]);
    backup = path.join(TMP, 'backup.json'); await dl.saveAs(backup); await p.keyboard.press('Escape');
    const c2 = await browser.newContext({ viewport: { width: 1280, height: 860 } }); const q = await c2.newPage(); q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(URL); await q.waitForSelector('.verse');
    await q.click('button[aria-label="설정"]'); await q.setInputFiles('[data-testid="restore-input"]', backup);
    await q.waitForSelector('.toast:has-text("복원했습니다")'); await q.keyboard.press('Escape');
    await openPanel(q); await q.click(`.lib-row-main:has-text("서식 검수")`); await q.waitForSelector(ED); await q.waitForTimeout(300);
    const h = await html(q); await c2.close();
    assert(h === finalHtml, `달라짐\n${h.slice(0, 200)}`);
    return '복원 동일';
  });
  await check('24 콘솔 오류 없음 (PC)', async () => { assert(!errors.length, errors.slice(0, 2).join(' | ')); return '0'; });
  await ctx.close();

  for (const [name, opt] of [['휴대폰 iPhone 13', { ...devices['iPhone 13'] }], ['태블릿 820px', { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true }]]) {
    console.log(`[${name}]`);
    const c = await browser.newContext(opt); c.setDefaultTimeout(15000);
    const q = await c.newPage(); const me = []; q.on('pageerror', (e) => me.push(e.message)); q.on('dialog', (d) => void d.accept());
    await q.goto(URL); await q.waitForSelector('.verse');
    await check(`23 ${name}: 글자색 · 밑줄 · 밑줄 색 · 글자 크기 (탭) · 팝업 화면 안 · 넘침 없음 · 오류 없음`, async () => {
      await openPanel(q);
      await q.locator('[data-idea-new]').tap(); await q.waitForSelector(ED);
      await q.locator(ED).tap(); await q.keyboard.insertText(T1); await q.waitForTimeout(200);
      await selectText(q, '라마바'); await pick(q, '글자색', '.rt-sw[aria-label="빨강"]', true);
      const pop = await q.locator('.rt-pop').count();
      await selectText(q, '사아자'); await q.locator(tb('밑줄')).tap();
      await selectText(q, '사아자'); await q.locator(tb('밑줄 색')).tap();
      const pb = await q.locator('.rt-pop').boundingBox(); const vw = await q.evaluate(() => innerWidth);
      await q.locator('.rt-pop .rt-sw[aria-label="파랑"]').tap(); await q.waitForTimeout(120);
      await selectText(q, '차카타'); await q.selectOption('.rt-toolbar select[aria-label="글자 크기"]', '20px'); await q.waitForTimeout(120);
      const a = await wrapOf(q, '라마바'); const b = await wrapOf(q, '사아자'); const d = await wrapOf(q, '차카타');
      const over = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(a.color === 'rgb(184, 50, 50)', `글자색 ${JSON.stringify(a)} 팝업 ${pop}`);
      assert(b.deco.includes('underline') && b.decoColor === 'rgb(48, 94, 168)', `밑줄 ${JSON.stringify(b)}`);
      assert(d.size === '20px', `크기 ${JSON.stringify(d)}`);
      assert(pb && pb.x >= 0 && pb.x + pb.width <= vw + 1, `팝업 화면 밖 ${JSON.stringify(pb)}`);
      assert(over <= 1 && !me.length, `넘침 ${over} 오류 ${me.join('|')}`);
      return `넘침 ${over}px`;
    });
    await c.close();
  }
  await browser.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
