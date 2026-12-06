/* 휴대폰 AI 답변 붙여넣기 서식 보존 — 브라우저 에뮬레이션 검증 (실제 기기 아님)
 * 사용: npm run build && npm run preview (다른 창) → node tests/mobile-paste.cjs
 *
 * 휴대폰에서 붙여넣기가 들어오는 길은 셋이다.
 *  (가) 길게 눌러 ‘붙여넣기’ — paste 이벤트 (HTML · Markdown 글자 · 일반 글자 · 그림)
 *  (나) 키보드(Gboard · 삼성 키보드)의 클립보드 칸 · 붙여넣기 제안 — paste 이벤트 없이 글자 ‘입력’
 *       CDP Input.insertText(취소할 수 있는 insertText) · Input.imeSetComposition(조합 글자)로 흉내 낸다.
 *  (다) beforeinput insertFromPaste — paste 이벤트 없이 붙여넣기 입력만 오는 브라우저
 * 기기 이름(Pixel 7 · Galaxy S9+ 삼성 인터넷 UA · iPhone 13)은 화면 크기 · 터치 · UA 만 흉내 낸다. 엔진은 모두 Chromium 이다.
 * 자료는 모두 합성이다.
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const F = require('./fixtures/ai-paste.cjs');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const results = [];
let cur = null;
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('mobile-paste.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (mobile-paste.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const NOW = '2026-12-01T00:00:00.000Z';

/** 서식 보존 대상을 모두 담은 합성 AI 답변 (Markdown) */
const MD = [
  '# [합성] 요한복음 1:1 연구',
  '',
  '## 1. 낱말',
  '',
  '태초에 **말씀(λόγος)**이 계시니라. 이 말은 *창세기 1:1*을 떠올리게 한다.',
  '둘째 줄은 같은 문단 안의 줄바꿈이다.',
  '',
  '### 비교',
  '',
  '1. 첫째: 시간의 시작',
  '2. 둘째: 존재의 근원',
  '   - 하위 항목 가',
  '   - 하위 항목 나',
  '',
  '- 글머리 하나',
  '- 글머리 둘',
  '',
  '> 태초에 하나님이 천지를 창조하시니라',
  '',
  '| 낱말 | 원어 | 뜻 |',
  '|---|---|---|',
  '| 태초 | בְּרֵאשִׁית | 처음 |',
  '| 말씀 | λόγος | 말 · 이성 |',
  '',
  '참고: [합성 자료](https://example.com/logos)',
  '',
].join('\n');
const PLAIN = '[합성] 일반 글자 첫 문단입니다.\n같은 문단의 둘째 줄.\n\n둘째 문단 בָּרָא 와 λόγος 가 섞인 글.\n\n셋째 문단.';
/** Markdown 신호가 하나뿐(제목 # 만) — 굵게(**)는 편집기 붙여넣기 규칙이 원래 바꾸므로 제목만으로 시험 */
const WEAK = '## [합성] 첫 제목\n본문 한 줄입니다.\n## 둘째 제목\n본문 두 줄입니다.';
const LONG = Array.from({ length: 40 }, (_, i) => `## [합성] 단락 ${i + 1}\n\n**${i + 1}번째** 연구 내용 — 히브리어 תּוֹרָה 와 헬라어 χάρις 를 비교한다. ${'긴 설명 문장. '.repeat(8)}\n\n- 항목 가\n- 항목 나\n`).join('\n') + '\n' + F.LONG_MD;

const shape = (p, sel) => p.evaluate((sel) => {
  const el = document.querySelector(sel);
  const q = (s) => el.querySelectorAll(s).length;
  return { h1: q('h1'), h2: q('h2'), h3: q('h3'), ol: q('ol'), ul: q('ul'), nested: q('li ul, li ol'), table: q('table'), rows: q('tr'), th: q('th'), quote: q('blockquote'), strong: q('strong'), em: q('em'), a: [...el.querySelectorAll('a')].map((a) => a.getAttribute('href')), p: q('p'), br: q('br'), img: q('img, figure'), text: el.innerText, raw: /\*\*|^#{1,3} |\|---/m.test(el.innerText), bar: el.closest('.rt-wrap')?.querySelector('.rt-paste')?.innerText ?? '', pressed: el.closest('.rt-wrap')?.querySelector('.rt-paste button[aria-pressed="true"]')?.textContent ?? '' };
}, sel);
const full = (s) => s.h1 + s.h2 + s.h3 >= 3 && s.ol >= 1 && s.ul >= 2 && s.nested >= 1 && s.table === 1 && s.th === 3 && s.quote === 1 && s.strong >= 1 && s.em >= 1 && s.a.includes('https://example.com/logos') && !s.raw && s.text.includes('בְּרֵאשִׁית') && s.text.includes('λόγος');
const brief = (s) => `제목 ${s.h1 + s.h2 + s.h3} · 번호 ${s.ol} · 글머리 ${s.ul} · 중첩 ${s.nested} · 표 ${s.table}(머리 ${s.th}) · 인용 ${s.quote} · 굵게 ${s.strong} · 기울임 ${s.em} · 링크 ${s.a.length}`;

async function clear(p, sel) {
  await p.evaluate((sel) => { const el = document.querySelector(sel); el.focus(); el.editor.commands.clearContent(true); }, sel);
  await p.waitForTimeout(80);
}
/** (가) paste 이벤트 */
async function paste(p, sel, { html, text, png }) {
  await p.evaluate(async ([sel, h, t, png]) => {
    const el = document.querySelector(sel);
    el.focus();
    const dt = new DataTransfer();
    if (h) dt.setData('text/html', h);
    if (t) dt.setData('text/plain', t);
    if (png) dt.items.add(new File([await (await fetch(png)).blob()], '캡처.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [sel, html, text, png]);
  await p.waitForTimeout(350);
}
/** (나) 키보드 클립보드 칸: 취소할 수 있는 글자 입력 */
async function keyboardInsert(p, cdp, sel, text) {
  await p.focus(sel);
  await cdp.send('Input.insertText', { text });
  await p.waitForTimeout(350);
}
/** (나') 키보드가 조합 글자로 넣는 경우 (막을 수 없음 → 뒤늦게 변환 제안) */
async function keyboardCompose(p, cdp, sel, text) {
  await p.focus(sel);
  await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await cdp.send('Input.insertText', { text: '' });
  await p.waitForTimeout(400);
}
/** (다) beforeinput insertFromPaste 만 */
async function beforeInputPaste(p, sel, { html, text }) {
  const r = await p.evaluate(([sel, h, t]) => {
    const el = document.querySelector(sel);
    el.focus();
    const dt = new DataTransfer();
    if (h) dt.setData('text/html', h);
    if (t) dt.setData('text/plain', t);
    const ev = new InputEvent('beforeinput', { inputType: 'insertFromPaste', dataTransfer: dt, bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  }, [sel, html, text]);
  await p.waitForTimeout(350);
  return r;
}
/**
 * 붙여넣기 방식 단추 누르기. 단추를 스크립트로 누른다 — 휴대폰 에뮬레이션에서 조합 입력(imeSetComposition) 뒤에는
 * 고정 패널의 크기 계산이 실제 기기와 달라 단추가 화면 밖으로 계산되는 경우가 있다(실제 기기 확인은 HOLD).
 */
async function modeClick(p, sel, label) {
  await p.evaluate(([sel, label]) => [...document.querySelector(sel).closest('.rt-wrap').querySelectorAll('.rt-paste button')].find((b) => b.textContent === label).click(), [sel, label]);
  await p.waitForTimeout(300);
}
const pngUrl = (p) => p.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; const x = c.getContext('2d'); x.fillStyle = '#3978C5'; x.fillRect(0, 0, 60, 40); return c.toDataURL('image/png'); });
const seedStudy = (p, recs) => p.evaluate((recs) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => { r.result.close(); res(); }; }; }), recs);
const all = (p, store) => p.evaluate((store) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction(store).objectStore(store).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }), store);
const note = (id, title) => ({ id, translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW, title, body: '', rich: '<p dir="auto"></p>', order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }], tags: [] });
const OLD = { ...note('mp-old', '[합성] 예전 노트'), body: '예전 본문', rich: '<p dir="auto">예전 노트 <strong>굵게</strong> בָּרָא</p><table><tbody><tr><th><p>가</p></th></tr><tr><td><p>나</p></td></tr></tbody></table>' };
const SA = '.study-entry:has(input[value="[합성] 휴대폰 붙여넣기"]) .study-body.ProseMirror';

const DEVICES = [
  ['Android Chrome (Pixel 7)', devices['Pixel 7']],
  ['Samsung Internet (Galaxy S9+ UA)', { ...devices['Galaxy S9+'], userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36' }],
  ['iPhone Safari (iPhone 13 UA · Chromium 엔진)', devices['iPhone 13']],
  ['PC 1440', { viewport: { width: 1440, height: 900 } }],
];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  for (const [name, dev] of DEVICES) {
    console.log(`\n[${name}]`);
    const ctx = await browser.newContext({ ...dev });
    ctx.setDefaultTimeout(20000);
    ctx.on('request', (r) => { const h = new globalThis.URL(r.url()).hostname; if (!['localhost', '127.0.0.1', new globalThis.URL(URL).hostname].includes(h) && !/^(data|blob):/.test(r.url())) external.push(r.url()); });
    const p = await ctx.newPage();
    cur = p;
    p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
    p.on('dialog', (d) => d.dismiss());
    const cdp = await ctx.newCDPSession(p);
    await p.goto(URL);
    await p.waitForSelector('.verse');
    await seedStudy(p, [note('mp-a', '[합성] 휴대폰 붙여넣기'), OLD]);
    await p.reload();
    await p.waitForSelector('.verse');
    if (!(await p.locator('.study').count())) await p.locator('button[aria-label="연구 노트"]').first().click();
    await p.waitForSelector(SA);
    await p.click(SA);

    await check('HTML 클립보드(ChatGPT 복사) — 제목 · 표 · 목록 · 인용 · 링크 · 원어', async () => {
      await clear(p, SA);
      await paste(p, SA, { html: F.CHATGPT_HTML, text: F.CHATGPT_TEXT });
      const s = await shape(p, SA);
      assert(s.h1 + s.h2 + s.h3 >= 3 && s.table === 1 && s.ol >= 1 && s.ul >= 1 && s.nested >= 1 && s.quote === 1 && s.text.includes('בָּרָא') && !s.a.some((a) => /^javascript/i.test(a)), JSON.stringify(s).slice(0, 200));
      return brief(s);
    });
    await check('Markdown 클립보드(Claude 복사 · 글자만) — 서식 보존 대상 전부 · ‘Markdown 변환’ 표시', async () => {
      await clear(p, SA);
      await paste(p, SA, { text: MD });
      const s = await shape(p, SA);
      assert(full(s) && /Markdown 변환/.test(s.bar), `${brief(s)} raw=${s.raw} bar=${s.bar}`);
      return brief(s);
    });
    await check('일반 글자 클립보드 — 문단 · 줄 그대로, 한글 · 히브리어 · 헬라어, 변환 제안 없음', async () => {
      await clear(p, SA);
      await paste(p, SA, { text: PLAIN });
      const s = await shape(p, SA);
      const lines = PLAIN.split('\n').filter((l) => l.trim());
      assert(lines.every((l) => s.text.includes(l)) && s.p >= lines.length && !s.bar, `p=${s.p} bar=${s.bar} ${s.text}`);
      return `문단 ${s.p} · 글자 그대로`;
    });
    await check('키보드 클립보드 칸(paste 이벤트 없음 · 글자 입력) — paste 와 같은 결과', async () => {
      await clear(p, SA);
      await keyboardInsert(p, cdp, SA, MD);
      const s = await shape(p, SA);
      assert(full(s) && /Markdown 변환/.test(s.bar), `${brief(s)} raw=${s.raw} bar=${s.bar}`);
      return brief(s);
    });
    await check('beforeinput insertFromPaste 만 오는 경우 — HTML 정제 경로', async () => {
      await clear(p, SA);
      const prevented = await beforeInputPaste(p, SA, { html: F.CHATGPT_HTML, text: F.CHATGPT_TEXT });
      const s = await shape(p, SA);
      assert(prevented && s.table === 1 && s.h1 + s.h2 + s.h3 >= 3 && s.text.includes('בָּרָא'), `${prevented} ${brief(s)}`);
      return brief(s);
    });
    await check('키보드가 조합 글자로 넣은 Markdown — 글자 그대로 두고 변환 제안 → 누르면 문서 구조', async () => {
      await clear(p, SA);
      await keyboardCompose(p, cdp, SA, MD);
      let s = await shape(p, SA);
      assert(/키보드로 붙여넣은 글/.test(s.bar) && s.pressed === '텍스트만', `bar=${s.bar} pressed=${s.pressed}`);
      await modeClick(p, SA, '연구 노트 서식');
      s = await shape(p, SA);
      assert(s.table === 1 && s.h1 + s.h2 + s.h3 >= 3 && s.ul >= 2 && s.quote === 1 && !s.raw, `${brief(s)} raw=${s.raw}`);
      // 에뮬레이션의 조합 상태(끝나지 않은 조합)가 다음 시험에 남지 않도록 새로 연다 — 실제 키보드는 조합을 끝낸다
      await p.reload();
      await p.waitForSelector('.verse');
      if (!(await p.locator('.study').count())) await p.locator('button[aria-label="연구 노트"]').first().click();
      await p.waitForSelector(SA);
      await p.click(SA);
      return `제안 → ${brief(s)}`;
    });
    await check('Markdown 신호가 하나뿐(제목 # 만) — 자동 변환하지 않고 제안만, 누르면 제목 · ‘텍스트만’ 으로 되돌림', async () => {
      await clear(p, SA);
      await paste(p, SA, { text: WEAK });
      let s = await shape(p, SA);
      assert(s.text.includes('## [합성] 첫 제목') && /Markdown 기호 있음/.test(s.bar) && s.h2 === 0 && s.pressed === '텍스트만', `${s.text} bar=${s.bar}`);
      await modeClick(p, SA, '원본 서식');
      s = await shape(p, SA);
      assert(s.h2 === 2 && !s.text.includes('## '), `h2=${s.h2} ${s.text}`);
      await modeClick(p, SA, '텍스트만');
      s = await shape(p, SA);
      assert(s.text.includes('## 둘째 제목') && s.h2 === 0, s.text);
      return '제안 · 변환 · 되돌림';
    });
    await check('그림 클립보드(화면 캡처) — 그림으로 들어감', async () => {
      await clear(p, SA);
      await paste(p, SA, { png: await pngUrl(p) });
      await p.waitForFunction((sel) => document.querySelector(sel).querySelector('img'), SA, { timeout: 8000 });
      return '그림 1';
    });
    await check('긴 연구 자료(40단락 + 61행 표, 약 30KB) 키보드 붙여넣기 — 구조 · 응답 시간', async () => {
      await clear(p, SA);
      const t0 = Date.now();
      await keyboardInsert(p, cdp, SA, LONG);
      const ms = Date.now() - t0;
      const s = await shape(p, SA);
      assert(s.h2 === 40 && s.table === 1 && s.rows === 61 && !s.raw && ms < 5000, `h2=${s.h2} rows=${s.rows} ${ms}ms`);
      return `${LONG.length}자 · 제목 40 · 표 61행 · ${ms}ms`;
    });
    await check('보통 타자 · 한글 조합 · Enter 는 그대로 (붙여넣기 제안 없음)', async () => {
      await clear(p, SA);
      await p.keyboard.type('짧은 글 # 기호 입력');
      await p.keyboard.press('Enter');
      await cdp.send('Input.imeSetComposition', { text: '한', selectionStart: 1, selectionEnd: 1 });
      await cdp.send('Input.imeSetComposition', { text: '한글', selectionStart: 2, selectionEnd: 2 });
      await cdp.send('Input.insertText', { text: '한글' });
      await p.waitForTimeout(300);
      const s = await shape(p, SA);
      assert(!s.bar && s.text.includes('짧은 글 # 기호 입력') && s.text.includes('한글') && s.p >= 2, `bar=${s.bar} ${s.text}`);
      return '제안 0';
    });
    await check('붙여넣은 뒤 한글 IME 로 고치기 → 저장 → 새로고침 뒤 그대로 · 예전 노트 그대로', async () => {
      await clear(p, SA);
      await keyboardInsert(p, cdp, SA, MD);
      await p.evaluate((sel) => { const el = document.querySelector(sel); el.editor.commands.focus('end'); }, SA);
      await cdp.send('Input.imeSetComposition', { text: '고친', selectionStart: 2, selectionEnd: 2 });
      await cdp.send('Input.insertText', { text: '고친 문장' });
      await p.waitForTimeout(1200);
      await p.reload();
      await p.waitForSelector('.verse');
      if (!(await p.locator('.study').count())) await p.locator('button[aria-label="연구 노트"]').first().click();
      await p.waitForSelector(SA);
      const s = await shape(p, SA);
      const n = (await all(p, 'studyNotes')).find((x) => x.id === 'mp-a');
      const old = (await all(p, 'studyNotes')).find((x) => x.id === 'mp-old');
      assert(full(s) && s.text.includes('고친 문장') && n.rich.includes('<table') && !/<script|javascript:/i.test(n.rich) && n.body.includes('고친 문장'), `${brief(s)} ${n?.rich?.slice(0, 80)}`);
      assert(old.rich === OLD.rich && old.body === OLD.body && old.updatedAt === OLD.updatedAt, '예전 노트 바뀜');
      return `${brief(s)} · 저장 ${n.rich.length}B`;
    });
    await ctx.close();
  }

  // ── 다른 편집 화면 (같은 공통 편집기) — 휴대폰(Pixel 7)에서 키보드 붙여넣기 ──
  console.log('\n[다른 편집 화면 · Android Chrome (Pixel 7)]');
  {
    const ctx = await browser.newContext({ ...devices['Pixel 7'] });
    ctx.setDefaultTimeout(20000);
    await ctx.addInitScript(() => { window.open = () => null; });
    const p = await ctx.newPage();
    cur = p;
    p.on('pageerror', (e) => errors.push(`screens: ${e.message}`));
    p.on('dialog', (d) => d.accept());
    const cdp = await ctx.newCDPSession(p);
    await p.goto(URL);
    await p.waitForSelector('.verse');

    await check('아이디어 노트 — 키보드 붙여넣기 · 저장', async () => {
      await p.click('[data-ideas-btn]');
      await p.waitForSelector('.lib.idea');
      await p.click('[data-idea-new]');
      const ED = '.idea-scroll .ProseMirror';
      await p.waitForSelector(ED);
      await p.fill('.idea-title', '[합성] 휴대폰 아이디어');
      await keyboardInsert(p, cdp, ED, MD);
      const s = await shape(p, ED);
      assert(full(s), `${brief(s)} raw=${s.raw}`);
      await p.waitForTimeout(1200);
      const ideas = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').getAll(); q.onsuccess = () => { res(q.result.filter((x) => String(x.key).startsWith('ideab:')).map((x) => JSON.stringify(x.value))); r.result.close(); }; }; }));
      assert(ideas.some((v) => v.includes('<table') && v.includes('λόγος')), '저장 안 됨');
      await p.keyboard.press('Escape');
      if (await p.locator('.lib.idea').count()) await p.click('button[aria-label="아이디어 노트 닫기"]').catch(() => {});
      return brief(s);
    });
    await check('설교 원고 — 키보드 붙여넣기', async () => {
      await p.click('.mode-btn[data-mode="sermon"]');
      if (await p.locator('.mode-extra[aria-label="설교 목록"]').count()) await p.click('.mode-extra[aria-label="설교 목록"]');
      await p.click('.sm-new');
      await p.waitForSelector('.sm-work');
      await p.fill('.sm-title', '[합성] 휴대폰 설교');
      await p.click('.sm-tab[data-tab="manuscript"]');
      const ED = '.sm-ms-scroll .ProseMirror';
      await p.waitForSelector(ED);
      await keyboardInsert(p, cdp, ED, MD);
      const s = await shape(p, ED);
      assert(full(s), `${brief(s)} raw=${s.raw}`);
      return brief(s);
    });
    await check('AI 답변 가져오기(성경 탐구 → AI 답변 칸) — 키보드 붙여넣기 → 새 연구 노트로 기록', async () => {
      await p.goto(URL);
      await p.waitForSelector('.verse');
      await p.click('.mode-btn[data-mode="read"]');
      await p.click('#v1 .vnum');
      await p.click('.verse-pop button:has-text("탐구")');
      await p.waitForSelector('.xp');
      await p.click('.xp-item[data-sec="ai"]');
      if (!(await p.locator('.xp-ai-answer[open]').count())) await p.click('.xp-ai-answer summary');
      const ED = '.xp-ai-editor .ProseMirror[aria-label="AI 답변"]';
      await p.waitForSelector(ED);
      await keyboardInsert(p, cdp, ED, MD);
      const s = await shape(p, ED);
      assert(full(s), `${brief(s)} raw=${s.raw}`);
      await p.selectOption('.xp select[aria-label="답변한 AI"]', 'Claude');
      await p.locator('.xp-ai-answer button', { hasText: '새 연구 노트로 기록' }).click();
      await p.waitForSelector('.toast:has-text("연구 노트에 기록했습니다")');
      await p.waitForTimeout(800);
      const n = (await all(p, 'studyNotes')).find((x) => (x.tags ?? []).includes('AI 답변(검증 필요)'));
      assert(n && n.rich.includes('<table') && n.rich.includes('<blockquote') && n.rich.includes('λόγος'), n?.rich?.slice(0, 100));
      return `${brief(s)} → 연구 노트 기록`;
    });
    await check('연구 서재 직접 작성 — Markdown 글은 기존 Markdown 가져오기로: 제목별 단락 · 기호 없음 · 원어 그대로', async () => {
      await p.goto(URL);
      await p.waitForSelector('.verse');
      await p.click('button[aria-label="연구 서재"]');
      await p.waitForSelector('.lib-head');
      await p.click('.lib-head button:has-text("+ 자료 등록")');
      await p.click('.lib-import .sm-tab[data-mode="write"]');
      await p.fill('input[aria-label="작성 제목"]', '[합성] 휴대폰 서재 글');
      await p.fill('input[aria-label="작성 성경 범위"]', '요 1:1');
      await p.fill('textarea[aria-label="작성 내용"]', MD);
      await p.click('.lib-form button:has-text("목록에 추가")');
      await p.waitForSelector('.lib-preview tbody tr');
      await p.check('[data-testid="rights-ok"]');
      await p.click('.lib-import-foot .btn.primary');
      await p.waitForSelector('.lib-import', { state: 'detached' });
      await p.waitForTimeout(500);
      const rows = await all(p, 'meta');
      const r = rows.map((x) => x.value).find((v) => v && v.title === '[합성] 휴대폰 서재 글');
      const secs = rows.filter((x) => String(x.key).startsWith(`libc:${r.id}:`)).map((x) => x.value);
      const text = secs.map((x) => x.text).join('\n');
      const titles = r.sections.map((x) => x.title).filter(Boolean);
      assert(r.source.kind === 'manual' && r.rights === 'private' && r.refs.some((x) => x.book === 'JHN') && titles.includes('1. 낱말') && titles.includes('비교'), JSON.stringify({ src: r.source, titles, refs: r.refs }));
      assert(!/\*\*|^#|\|---/m.test(text) && text.includes('בְּרֵאשִׁית') && text.includes('λόγος'), text.slice(0, 200));
      return `단락 제목 ${titles.length}개 · 기호 0 · 출처 manual · 개인`;
    });
    await ctx.close();
  }

  await check('외부 서버 요청 없음', async () => { assert(external.length === 0, external.slice(0, 3).join(' ')); return '0'; });
  await check('콘솔 · 페이지 오류 없음', async () => { assert(errors.length === 0, errors.slice(0, 3).join(' | ')); return '0'; });
  await browser.close();
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fail}/${results.length} 통과`);
  process.exit(fail ? 1 : 0);
})();
