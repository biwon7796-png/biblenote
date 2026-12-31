/* 자동 출처 연결 (BN-ASL-001) — 실제 브라우저 검증. 합성 자료 · 격리된 프로필.
 * 붙여넣기(HTML 링크 · 일반 URL · Markdown 링크 · DOI · ISBN · 참고 문헌 · 각주) → 본문 링크 · 출처 목록(기본 접힘) ·
 * 링크 미확인 + 검색 + 직접 URL 입력 · 중복 · 인용 쪽 · 한글/히브리어/헬라어 · 위험한 URL 차단 ·
 * 연구 노트/아이디어 노트 저장·새로고침 · 오프라인 · JSON 백업/복원 · Markdown/Word 내보내기 · 휴대폰/태블릿 · 실제 클립보드.
 * ChatGPT·Claude·Gemini 형식은 그 서비스의 복사 형식을 본뜬 **합성** 자료다 (실제 서비스 클립보드 아님).
 * 사용: npm run build && npx vite preview --port 4173 (다른 창) → node tests/source-link.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const { openCtx } = require('./_ctx.cjs');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output/source-link');
fs.mkdirSync(TMP, { recursive: true });
const results = [];
async function check(name, fn) {
  try { const d = await fn(); results.push(1); console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); }
  catch (e) { results.push(0); console.log(`  ✗ ${name} — ${e.message.split('\n').slice(0, process.env.VERBOSE ? 8 : 1).join(' ⏎ ').slice(0, 900)}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const NOW = '2026-12-01T00:00:00.000Z';
const note = (id, title, rich) => ({ id, translationId: 'krv', book: 'JHN', chapter: 8, chapterKey: 'krv:JHN:8', createdAt: NOW, updatedAt: NOW, title, body: rich.replace(/<[^>]+>/g, ' '), rich, order: 0, refs: [{ book: 'JHN', chapter: 8, verse: 32 }], tags: [] });
const SEED = [note('sl-a', '[합성] 출처 연결', '<p dir="auto"></p>'), note('sl-b', '[합성] 다른 노트', '<p dir="auto">요 8:32 진리가 너희를 자유롭게 하리라</p>')];
const put = (p, recs) => p.evaluate((recs) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => { r.result.close(); res(); }; }; }), recs);
const all = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }));
const ideasOf = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('idea', 'ideb')); q.onsuccess = () => { const hs = q.result.filter((x) => x.key.startsWith('idea:')).map((x) => x.value); const bs = new Map(q.result.filter((x) => x.key.startsWith('ideab:')).map((x) => [x.value.id, x.value])); r.result.close(); res(hs.map((h) => ({ ...h, ...(bs.get(h.id) ?? {}) }))); }; }; }));
const ready = async (p) => { await p.waitForSelector('.verse'); await p.evaluate(() => document.fonts.ready); };
async function goJohn8(p) {
  await p.click('.tb-title');
  if (await p.locator('.picker-back').count()) await p.click('.picker-back');
  await p.locator('.picker-book', { hasText: /^요한복음$/ }).click();
  await p.locator('.picker-ch', { hasText: /^8$/ }).click();
  await p.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '요한복음' && document.querySelector('.ch-num')?.textContent === '8');
  await ready(p);
}
async function openList(p) {
  await p.click('.mode-btn[data-mode="study"]').catch(() => {});
  if (await p.locator('.mode-extra', { hasText: '연구 목록' }).count()) await p.locator('.mode-extra', { hasText: '연구 목록' }).click();
  await p.waitForSelector('.rx-item');
}
const RX = (id) => `.rx-editor[data-rx-editor="${id}"]`;
const ED = (id) => `${RX(id)} .ProseMirror`;
const openNote = async (p, id) => { await p.click(`.rx-item[data-rx="${id}"] .rx-item-main`); await p.waitForSelector(ED(id)); };
/** 합성 붙여넣기 (클립보드 이벤트에 text/html · text/plain 을 담는다) */
const paste = (p, sel, html, text) => p.evaluate(([sel, h, t]) => { const el = document.querySelector(sel); el.focus(); el.editor.commands.focus('end'); const dt = new DataTransfer(); if (h) dt.setData('text/html', h); if (t) dt.setData('text/plain', t); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [sel, html, text]);
const clear = (p, sel) => p.evaluate((sel) => { const el = document.querySelector(sel); el.editor.commands.clearContent(true); }, sel);
const edHtml = (p, sel) => p.evaluate((sel) => document.querySelector(sel).editor.getHTML(), sel);
const edText = (p, sel) => p.evaluate((sel) => document.querySelector(sel).editor.state.doc.textContent, sel);
const anchors = (p, sel) => p.evaluate((sel) => [...document.querySelector(sel).querySelectorAll('a')].map((a) => ({ t: a.textContent, href: a.getAttribute('href'), bn: a.getAttribute('data-bn') })), sel);
const until = async (fn, msg, ms = 6000) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 150)); } throw new Error(`시간 초과: ${msg}`); };
const srcList = (p, scope) => p.evaluate((scope) => {
  const d = document.querySelector(`${scope} [data-testid="web-sources"]`);
  if (!d) return null;
  return { open: d.open, summary: d.querySelector('summary').textContent, items: [...d.querySelectorAll('li')].map((li) => ({ kind: li.dataset.kind, text: li.textContent, href: li.querySelector('a:not(.rx-websrc-search)')?.getAttribute('href') ?? null, search: li.querySelector('.rx-websrc-search')?.getAttribute('href') ?? null, unverified: li.classList.contains('unverified') })) };
}, scope);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  ctx.setDefaultTimeout(15000);
  const external = [];
  ctx.on('request', (r) => { const h = new globalThis.URL(r.url()).hostname; if (!['localhost', '127.0.0.1'].includes(h) && !/^(data|blob):/.test(r.url())) external.push(r.url()); });
  const p = await ctx.newPage();
  let promptAnswer = null;
  const alerts = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('dialog', (d) => { if (d.type() === 'prompt') void (promptAnswer === null ? d.dismiss() : d.accept(promptAnswer)); else { alerts.push(d.message()); void d.accept(); } });
  await p.goto(URL); await ready(p); await put(p, SEED); await p.reload(); await ready(p); await goJohn8(p); await openList(p);
  const before = JSON.stringify((await all(p)).filter((x) => x.id === 'sl-b'));
  await openNote(p, 'sl-a');
  const A = ED('sl-a');
  const step = async (html, text) => { await clear(p, A); await paste(p, A, html, text); await p.waitForTimeout(150); };

  console.log('[붙여넣기 · 연구 노트 · PC]');
  await check('01 일반 URL 붙여넣기 → 링크 (문장 부호·한글 조사 제외, 글자 그대로)', async () => {
    const t = '참고: https://www.biblegateway.com/passage/?search=John+8&version=KJV 를 보라. 또 (https://ko.wikipedia.org/wiki/요한복음).';
    await step('', t);
    const a = await anchors(p, A);
    assert(a.length === 2 && a[0].href === 'https://www.biblegateway.com/passage/?search=John+8&version=KJV' && a[1].href === 'https://ko.wikipedia.org/wiki/요한복음', JSON.stringify(a));
    assert((await edText(p, A)) === t, '글자 바뀜');
    return a.map((x) => x.href).join(' , ');
  });
  await check('02 HTML 하이퍼링크 보존 (제목·주소 그대로, 새 탭·noopener)', async () => {
    await step('<p>자료: <a href="https://example.org/a?x=1#y">예시 자료 제목</a> 를 참고.</p>', '자료: 예시 자료 제목 를 참고.');
    const h = await edHtml(p, A);
    assert(/<a [^>]*href="https:\/\/example\.org\/a\?x=1#y"[^>]*>예시 자료 제목<\/a>/.test(h) && /target="_blank"/.test(h) && /rel="noopener noreferrer nofollow"/.test(h), h);
    return 'href·target·rel';
  });
  await check('03 Markdown 링크 보존 (한 줄짜리도) → 표시 제목에 링크', async () => {
    await step('', '[개역개정 성경](https://www.bskorea.or.kr/bible/korbibReadpage.php) 과 [NA28](https://www.nestle-aland.com/en/read-na28-online/) 참고');
    const a = await anchors(p, A);
    assert(a.length === 2 && a[0].t === '개역개정 성경' && a[0].href === 'https://www.bskorea.or.kr/bible/korbibReadpage.php' && a[1].t === 'NA28', JSON.stringify(a));
    assert(!(await edText(p, A)).includes(']('), 'Markdown 문법이 글자로 남음');
    return a.map((x) => x.t).join(' · ');
  });
  await check('04 ChatGPT 형식(합성) HTML — 출처 링크·utm 매개변수·출처 목록 보존', async () => {
    const h = '<p data-start="0">요한복음 8장의 진리와 자유는 출애굽 전승과 연결된다 <span class="ms-1 inline-flex"><a href="https://en.wikipedia.org/wiki/Gospel_of_John?utm_source=chatgpt.com" target="_blank" rel="noopener" class="flex h-4.5 overflow-hidden rounded-xl"><span class="truncate">Wikipedia</span></a></span>.</p><h3>Sources</h3><ol><li><a href="https://www.britannica.com/topic/Gospel-According-to-John?utm_source=chatgpt.com">Britannica — Gospel According to John</a></li></ol>';
    await step(h, '');
    const a = await anchors(p, A);
    assert(a.length === 2 && a[0].href.endsWith('?utm_source=chatgpt.com') && a[0].t === 'Wikipedia' && a[1].t.startsWith('Britannica'), JSON.stringify(a));
    return `${a.length}개 링크`;
  });
  await check('05 URL 누락 출처 → 이름 보존 · ‘링크 미확인’ · 검색 링크 · 주소 지어내지 않음', async () => {
    await step('<p>칼뱅은 자유를 은혜의 열매로 본다.</p><p>출처: 존 칼뱅, 『기독교 강요』 3권 19장, 1559.</p>', '');
    assert((await anchors(p, A)).length === 0, '본문에 링크가 생김');
    const s = await until(() => srcList(p, RX('sl-a')), '출처 목록');
    const it = s.items.find((x) => x.text.includes('기독교 강요'));
    assert(it && it.unverified && !it.href && /링크 미확인/.test(it.text), JSON.stringify(s));
    assert(it.search === 'https://www.google.com/search?q=' + encodeURIComponent('존 칼뱅, 『기독교 강요』 3권 19장, 1559.'), it.search);
    assert(/링크 미확인 1/.test(s.summary), s.summary);
    return s.summary.trim();
  });
  await check('05b 링크 미확인 출처에 직접 URL 입력 → 본문의 그 글자에 링크 (위험한 주소는 거절)', async () => {
    await openCtx(p, RX('sl-a'));
    await p.locator(`${RX('sl-a')} [data-testid="web-sources"] > summary`).click();
    promptAnswer = 'javascript:alert(1)';
    await p.locator(`${RX('sl-a')} [data-testid="web-source-enter"]`).first().click();
    await p.waitForTimeout(200);
    assert(alerts.some((m) => m.includes('http:// 또는 https://')), `경고 없음 ${alerts}`);
    assert((await anchors(p, A)).length === 0, '위험 주소가 들어감');
    promptAnswer = 'https://www.ccel.org/ccel/calvin/institutes';
    await p.locator(`${RX('sl-a')} [data-testid="web-source-enter"]`).first().click();
    promptAnswer = null;
    const a = await until(async () => { const x = await anchors(p, A); return x.length ? x : null; }, '링크 생김');
    assert(a[0].href === 'https://www.ccel.org/ccel/calvin/institutes' && a[0].t === '존 칼뱅, 『기독교 강요』 3권 19장, 1559.', JSON.stringify(a));
    const s = await srcList(p, RX('sl-a'));
    assert(s.items.length === 1 && !s.items[0].unverified && !/미확인/.test(s.summary), JSON.stringify(s));
    return '링크 생김 · 미확인 0';
  });
  await check('06 Claude·Gemini 형식(합성) 참고 문헌 — Markdown 목록 그대로 · 링크 없는 항목은 미확인', async () => {
    const md = '## 요약\n\n- 요 8:31-36 은 **진리와 자유** 를 잇는다\n- 출애굽 모티프\n\n## 참고 문헌\n\n1. Bruce, F. F. *The Gospel of John*. Grand Rapids: Eerdmans, 1983, pp. 196–201.\n2. Keener, Craig S. *The Gospel of John: A Commentary*. Vol. 1. Peabody: Hendrickson, 2003.\n3. [Bible Hub — John 8](https://biblehub.com/john/8.htm)\n';
    await step('', md);
    const t = await edText(p, A);
    assert(t.includes('Bruce, F. F. The Gospel of John. Grand Rapids: Eerdmans, 1983, pp. 196–201.') && t.includes('Vol. 1. Peabody: Hendrickson, 2003.'), t);
    const s = await until(async () => { const x = await srcList(p, RX('sl-a')); return x && x.items.length === 3 ? x : null; }, '출처 3');
    assert(s.items.filter((x) => x.unverified).length === 2 && s.items.some((x) => x.href === 'https://biblehub.com/john/8.htm'), JSON.stringify(s.items));
    return s.summary.trim();
  });
  await check('07 DOI 인식 → https://doi.org/ (doi: · 맨 DOI · doi.org 주소)', async () => {
    await step('', 'Dodd, C. H. “Behind a Johannine Dialogue.” doi:10.1017/S0028688500012345.\nMarcus 2009, DOI 10.1163/156853608X257527 참고.\n이미 주소: https://doi.org/10.2307/3267738');
    const a = await anchors(p, A);
    assert(a.length === 3 && a[0].href === 'https://doi.org/10.1017/S0028688500012345' && a[1].href === 'https://doi.org/10.1163/156853608X257527' && a[2].href === 'https://doi.org/10.2307/3267738', JSON.stringify(a));
    const s = await srcList(p, RX('sl-a'));
    assert(s.items.every((x) => x.kind === 'doi'), JSON.stringify(s.items));
    return a.map((x) => x.href.slice(16)).join(' · ');
  });
  await check('08 ISBN 검증 — 검사 숫자가 맞는 ISBN-13/10 만 도서 검색 링크, 틀린 것은 글자 그대로', async () => {
    await step('', 'Eerdmans ISBN 978-0-8028-2491-2 / 구판 ISBN 0-306-40615-2 / 오타 ISBN 978-89-531-1234-5');
    const a = await anchors(p, A);
    assert(a.length === 2 && a[0].href === 'https://www.google.com/search?tbm=bks&q=isbn%3A9780802824912' && a[1].href.endsWith('isbn%3A0306406152'), JSON.stringify(a));
    assert((await edText(p, A)).includes('ISBN 978-89-531-1234-5'), '틀린 ISBN 글자 사라짐');
    return 'ISBN-13 · ISBN-10 · 오류 1 제외';
  });
  await check('09 학술 참고 문헌 보존 (저자·서명·논문·학술지·권호·쪽·출판사·연도·판본 글자 불변)', async () => {
    const lines = ['Brown, Raymond E. The Gospel According to John I–XII. 2nd ed. Anchor Bible 29. New York: Doubleday, 1966, 355–368.', 'Dodd, C. H. “Behind a Johannine Dialogue.” New Testament Studies 12, no. 4 (1966): 41–57.', '김세윤, 『요한복음 강해』 개정판 (서울: 두란노, 2001), 210쪽.'];
    await step(lines.map((l) => `<p>${l}</p>`).join(''), lines.join('\n'));
    const t = await edText(p, A);
    assert(lines.every((l) => t.includes(l)), t);
    assert((await anchors(p, A)).length === 0, '링크가 지어짐');
    return '3줄 그대로 · 링크 0';
  });
  await check('10 각주·인용 번호 보존 ([1] · 위첨자 · 참고 문헌 번호)', async () => {
    await step('<p>진리가 자유케 한다<sup>1</sup> 는 고백[2].</p><h3>각주</h3><ol><li>Bruce 1983, 199.</li><li>Keener 2003, 750.</li></ol>', '');
    const h = await edHtml(p, A);
    assert(/<sup>1<\/sup>/.test(h) && h.includes('고백[2].') && /<ol[^>]*>\s*<li/.test(h), h.slice(0, 300));
    const s = await srcList(p, RX('sl-a'));
    assert(s.items.length === 2 && s.items.every((x) => x.unverified), JSON.stringify(s.items));
    return '위첨자·[2]·번호 목록';
  });
  await check('11 중복 출처 한 번만 (같은 주소 두 번)', async () => {
    await step('', '첫 언급 https://biblehub.com/john/8-32.htm\n다시 https://biblehub.com/john/8-32.htm\n출처: Bruce 1983\n출처: Bruce 1983');
    const s = await srcList(p, RX('sl-a'));
    assert(s.items.length === 2, JSON.stringify(s.items));
    assert((await anchors(p, A)).length === 2, '본문 링크는 둘 다 그대로');
    return '출처 2 (본문 링크 2 · 이름 1)';
  });
  await check('12 서로 다른 인용 쪽·판본 보존', async () => {
    await step('', '출처: Bruce, The Gospel of John, p. 196\n출처: Bruce, The Gospel of John, p. 201\n출처: Bruce, The Gospel of John, 2nd ed., p. 196');
    const s = await srcList(p, RX('sl-a'));
    assert(s.items.length === 3, JSON.stringify(s.items));
    return '3개 따로';
  });
  await check('13 한글·히브리어·헬라어 혼합 자료 — 글자 불변 · 링크 정확', async () => {
    const t = 'בְּרֵאשִׁית בָּרָא (창 1:1) · ἀλήθεια ἐλευθερώσει ὑμᾶς (요 8:32) — https://www.blueletterbible.org/lexicon/g225/kjv/tr/0-1/ 참조 · 진리';
    await step('', t);
    assert((await edText(p, A)) === t, '글자 바뀜');
    const a = await anchors(p, A);
    assert(a.length === 1 && a[0].href === 'https://www.blueletterbible.org/lexicon/g225/kjv/tr/0-1/', JSON.stringify(a));
    return 'RTL·다이어크리틱 보존';
  });
  await check('14 성구 표기는 링크로 바꾸지 않음 (요 8:32 · 창 1:1 · 10.5절)', async () => {
    await step('', '요 8:32, 창 1:1-3, 롬 8:2 와 10.5절, 1.2.3 항목');
    assert((await anchors(p, A)).length === 0, JSON.stringify(await anchors(p, A)));
    return '링크 0';
  });
  await check('15 위키 링크(내부 연결)는 그대로 — href 없이 data-bn 만, 외부 링크와 다른 모양', async () => {
    // 기존 노트의 위키 링크(편집기 안에서 만든 내부 연결)가 있는 문서에 외부 URL 을 붙여 넣는다
    await p.evaluate((sel) => document.querySelector(sel).editor.commands.setContent('<p>내부 <a data-bn="study/sl-b">다른 노트</a> 와 외부 </p>'), A);
    await paste(p, A, '', 'https://example.org/x');
    await p.waitForTimeout(150);
    const a = await anchors(p, A);
    assert(a.length === 2 && a[0].bn === 'study/sl-b' && !a[0].href && a[1].href === 'https://example.org/x', JSON.stringify(a));
    const deco = await p.evaluate((sel) => [...document.querySelector(sel).querySelectorAll('a')].map((x) => getComputedStyle(x).textDecorationStyle), A);
    assert(deco[0] !== deco[1], deco.join('/'));
    return `내부 ${deco[0]} · 외부 ${deco[1]}`;
  });
  await check('16 AI 붙여넣기 표 변환 회귀 — Markdown 표 안의 URL 도 링크, 표 구조 그대로', async () => {
    await step('', '| 자료 | 주소 |\n|---|---|\n| Bible Hub | https://biblehub.com/john/8.htm |\n| DOI | 10.1017/S0028688500012345 |');
    const h = await edHtml(p, A);
    assert(/<table/.test(h) && (h.match(/<tr/g) ?? []).length === 3, h.slice(0, 300));
    assert((await anchors(p, A)).length === 2, JSON.stringify(await anchors(p, A)));
    return '표 3행 · 링크 2';
  });
  await check('22 위험한 URL 차단 (javascript: · data: · 대소문자/공백 우회 · Markdown · 글자)', async () => {
    await step('<p><a href="javascript:alert(1)">a</a> <a href=" JaVaScRiPt:alert(2)">b</a> <a href="data:text/html,&lt;script&gt;alert(3)&lt;/script&gt;">c</a> <a href="vbscript:x">d</a> <a href="https://ok.example/safe" onclick="window.__pwn=1">e</a></p>', '');
    await paste(p, A, '', '[x](javascript:alert(4)) javascript:alert(5) data:text/html;base64,PHNjcmlwdD4=');
    await p.waitForTimeout(150);
    const a = await anchors(p, A);
    assert(a.length === 1 && a[0].href === 'https://ok.example/safe', JSON.stringify(a));
    const h = await edHtml(p, A);
    assert(!/onclick|javascript:alert\(1|href="data:/i.test(h.replace(/javascript:alert\(5\)/, '')), h);
    assert(!(await p.evaluate(() => window.__pwn)), '스크립트 실행됨');
    return '안전한 1개만';
  });
  await check('실제 클립보드(Chromium 시스템 클립보드 · Ctrl+V) — HTML 링크 · 글자 URL', async () => {
    await clear(p, A);
    await p.evaluate(async () => { const it = new ClipboardItem({ 'text/html': new Blob(['<p>실제 <a href="https://example.org/real">클립보드 링크</a> 와 https://example.org/plain</p>'], { type: 'text/html' }), 'text/plain': new Blob(['실제 클립보드 링크 와 https://example.org/plain'], { type: 'text/plain' }) }); await navigator.clipboard.write([it]); });
    await p.click(A); await p.keyboard.press('Control+End'); await p.keyboard.press('Control+V');
    const a = await until(async () => { const x = await anchors(p, A); return x.length === 2 ? x : null; }, '링크 2');
    assert(a[0].href === 'https://example.org/real' && a[1].href === 'https://example.org/plain', JSON.stringify(a));
    return 'HTML 링크 + 자동 연결';
  });

  console.log('[저장 · 복원 · 내보내기]');
  const FINAL_MD = '## 본문\n\n진리와 자유 https://biblehub.com/john/8-32.htm\n\nDOI 10.1163/156853608X257527 · ISBN 978-0-8028-2491-2\n\n## 참고 문헌\n\n- Keener, Craig S. *The Gospel of John*. Hendrickson, 2003.\n- [Bible Hub](https://biblehub.com/john/8.htm)\n';
  let finalHtml;
  await check('17 연구 노트 저장 → 다른 노트 다녀오기 → 새로고침 → 다시 열기: 링크·출처 목록 유지', async () => {
    await step('', FINAL_MD);
    finalHtml = await edHtml(p, A);
    await until(async () => (await all(p)).find((x) => x.id === 'sl-a')?.rich?.includes('https://doi.org/10.1163/156853608X257527'), '저장', 8000);
    await openNote(p, 'sl-b'); await openNote(p, 'sl-a');
    assert((await edHtml(p, A)) === finalHtml, '다녀온 뒤 달라짐');
    await p.reload(); await ready(p); await goJohn8(p); await openList(p); await openNote(p, 'sl-a');
    assert((await edHtml(p, A)) === finalHtml, '새로고침 뒤 달라짐');
    const s = await srcList(p, RX('sl-a'));
    assert(s && !s.open && s.items.length === 5 && s.items.filter((x) => x.unverified).length === 1, JSON.stringify(s));
    return `출처 ${s.items.length} · 기본 접힘`;
  });
  await check('19 오프라인에서 붙여넣기·저장 (서비스 워커 캐시 · IndexedDB)', async () => {
    await p.evaluate(() => navigator.serviceWorker?.ready);
    await ctx.setOffline(true);
    await paste(p, A, '', '오프라인 https://example.org/offline');
    await until(async () => (await all(p)).find((x) => x.id === 'sl-a')?.rich?.includes('https://example.org/offline'), '오프라인 저장', 8000);
    await p.reload(); await ready(p); await goJohn8(p); await openList(p); await openNote(p, 'sl-a');
    const a = await anchors(p, A);
    await ctx.setOffline(false);
    assert(a.some((x) => x.href === 'https://example.org/offline'), JSON.stringify(a));
    finalHtml = await edHtml(p, A);
    return '오프라인 새로고침 뒤에도 링크';
  });

  // 아이디어 노트 (같은 편집기 · 연구 서식 붙여넣기)
  const IED = '.idea-scroll .ProseMirror';
  let ideaHtml;
  await check('18 아이디어 노트 — 붙여넣기 링크·출처 목록 → 저장 → 새로고침 → 다시 열기', async () => {
    await p.click('[data-ideas-btn]'); await p.waitForSelector('.lib.idea');
    await p.click('[data-idea-new]'); await p.waitForSelector(IED);
    await p.fill('.idea-title', '[합성] 출처 아이디어');
    await paste(p, IED, '', FINAL_MD);
    await p.waitForTimeout(200);
    ideaHtml = await edHtml(p, IED);
    assert(/href="https:\/\/doi\.org\/10\.1163\/156853608X257527"/.test(ideaHtml), ideaHtml.slice(0, 300));
    const s = await srcList(p, '.lib.idea');
    assert(s && s.items.length === 5, JSON.stringify(s));
    await until(async () => (await ideasOf(p)).find((x) => x.title === '[합성] 출처 아이디어')?.rich?.includes('doi.org'), '아이디어 저장', 8000);
    await p.reload(); await ready(p);
    await p.click('[data-ideas-btn]'); await p.waitForSelector('.lib.idea');
    await p.click('.lib-row-main:has-text("출처 아이디어")'); await p.waitForSelector(IED); await p.waitForTimeout(300);
    assert((await edHtml(p, IED)) === ideaHtml, '다시 연 뒤 달라짐');
    return `출처 ${s.items.length}`;
  });
  await check('21 Markdown · Word(.docx) 내보내기 — 링크가 [제목](주소) · w:hyperlink 로', async () => {
    await p.locator('.lib.idea').getByRole('button', { name: 'Markdown', exact: true }).click();
    const dlg = p.getByRole('dialog', { name: 'Markdown 내보내기' });
    await dlg.waitFor();
    const pv = await until(async () => { const v = await dlg.getByLabel('내보낼 Markdown 미리보기').inputValue(); return v.includes('doi.org') ? v : null; }, 'MD 미리보기');
    assert(pv.includes('[10.1163/156853608X257527](https://doi.org/10.1163/156853608X257527)') && pv.includes('[Bible Hub](https://biblehub.com/john/8.htm)') && pv.includes('https://biblehub.com/john/8-32.htm'), pv.slice(0, 800));
    await p.locator('.md-export .md-format').getByRole('button', { name: 'Word (.docx)' }).click();
    await until(async () => (await p.locator('.md-export [aria-busy="true"]').count()) === 0 && (await p.locator('.md-export .md-actions .btn.primary').isEnabled()), 'Word 준비');
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.md-export .md-actions .btn.primary').click()]);
    const f = path.join(TMP, 'idea.docx'); await d.saveAs(f);
    const out = JSON.parse(execFileSync('python3', ['-I', '-c', 'import zipfile,sys,json,re;z=zipfile.ZipFile(sys.argv[1]);r=z.read("word/_rels/document.xml.rels").decode();d=z.read("word/document.xml").decode();print(json.dumps({"links":re.findall(r\'Target="(https?://[^"]+)"\\s+TargetMode="External"\',r),"hl":d.count("<w:hyperlink")}))', f]).toString());
    assert(out.links.includes('https://doi.org/10.1163/156853608X257527') && out.links.includes('https://biblehub.com/john/8.htm') && out.hl >= 4, JSON.stringify(out));
    await p.keyboard.press('Escape');
    return `MD 링크 · docx 하이퍼링크 ${out.hl}`;
  });
  await check('20 JSON 백업 → 새 프로필 복원 → 연구·아이디어 링크 동일', async () => {
    await p.keyboard.press('Escape');
    if (await p.locator('button[aria-label="아이디어 노트 닫기"]').count()) await p.click('button[aria-label="아이디어 노트 닫기"]');
    await p.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("JSON 백업 내려받기")')]);
    const backup = path.join(TMP, 'backup.json'); await dl.saveAs(backup); await p.keyboard.press('Escape');
    const c2 = await browser.newContext({ viewport: { width: 1280, height: 860 } }); const q = await c2.newPage(); q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(URL); await ready(q);
    await q.click('button[aria-label="설정"]'); await q.setInputFiles('[data-testid="restore-input"]', backup);
    await q.waitForSelector('.toast:has-text("복원했습니다")'); await q.keyboard.press('Escape');
    await goJohn8(q); await openList(q); await openNote(q, 'sl-a');
    const h1 = await edHtml(q, A);
    await q.click('[data-ideas-btn]'); await q.waitForSelector('.lib.idea');
    await q.click('.lib-row-main:has-text("출처 아이디어")'); await q.waitForSelector(IED); await q.waitForTimeout(300);
    const h2 = await edHtml(q, IED);
    await c2.close();
    assert(h1 === finalHtml, `연구 달라짐\n${h1.slice(0, 200)}`);
    assert(h2 === ideaHtml, '아이디어 달라짐');
    return '둘 다 동일';
  });
  await check('24 자동 저장 · 한글 IME 회귀 — 조합 입력 뒤 붙여넣기, 조합 글자 보존·저장', async () => {
    if (!(await p.locator('.lib.idea').count())) { await p.click('[data-ideas-btn]'); await p.waitForSelector('.lib.idea'); }
    if (!(await p.locator(IED).count())) await p.click('.lib-row-main:has-text("출처 아이디어")');
    await p.waitForSelector(IED);
    await p.click(IED); await p.keyboard.press('Control+End');
    const cdp = await ctx.newCDPSession(p);
    for (const s of ['ㅈ', '자', '자ㅇ', '자유']) await cdp.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length });
    await cdp.send('Input.insertText', { text: '자유' });
    await paste(p, IED, '', ' https://example.org/ime');
    const r = await until(async () => { const x = (await ideasOf(p)).find((i) => i.title === '[합성] 출처 아이디어'); return x?.rich?.includes('https://example.org/ime') ? x : null; }, 'IME 뒤 저장', 8000);
    assert(/자유/.test(r.body) && !/ㅈ자|자ㅇ/.test(r.body), r.body.slice(-60));
    return '조합 완성 · 저장';
  });
  await check('원본 다른 노트 불변 · 외부 요청 0 (주소 확인 접속 없음)', async () => {
    const after = JSON.stringify((await all(p)).filter((x) => x.id === 'sl-b'));
    assert(after === before, '다른 노트 바뀜');
    assert(!external.length, external.slice(0, 3).join(' '));
    return '불변 · 0';
  });
  await check('콘솔 오류 없음 (PC)', async () => { assert(!errors.length, errors.slice(0, 2).join(' | ')); return '0'; });
  await ctx.close();

  console.log('[23 휴대폰 · 태블릿]');
  for (const [name, opt] of [['휴대폰 iPhone 13', { ...devices['iPhone 13'] }], ['태블릿 820px', { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true }]]) {
    const c = await browser.newContext(opt); c.setDefaultTimeout(15000);
    const m = await c.newPage(); const errs = []; m.on('pageerror', (e) => errs.push(e.message)); m.on('dialog', (d) => void d.accept());
    await m.goto(URL); await ready(m);
    await put(m, [note('sl-m', '[합성] 모바일 출처', '<p dir="auto">본문 <a href="https://example.org/very/long/path/that/should/wrap/without/overflowing/the/screen/edge/at/all?x=1" target="_blank" rel="noopener noreferrer nofollow">아주 긴 출처 제목이 줄바꿈되어야 하는 웹 자료</a> 와 <a href="https://doi.org/10.1017/S0028688500012345">DOI</a></p><h3>참고 문헌</h3><ul><li><p>Keener, Craig S. The Gospel of John: A Commentary. Vol. 1. Peabody: Hendrickson, 2003.</p></li></ul>')]);
    await m.reload(); await ready(m); await goJohn8(m); await openList(m);
    await m.click('.rx-item[data-rx="sl-m"] .rx-item-main'); await m.waitForSelector(RX('sl-m'));
    await check(`${name}: 출처 목록 접힘 → 탭으로 펼침 · 넘침 없음 · 터치 영역 · 콘솔 오류 없음`, async () => {
      const sum = m.locator(`${RX('sl-m')} [data-testid="web-sources"] > summary`);
      await openCtx(m, RX('sl-m'));
      await sum.scrollIntoViewIfNeeded();
      assert(!(await m.locator(`${RX('sl-m')} [data-testid="web-sources"]`).evaluate((e) => e.open)), '처음부터 펼쳐짐');
      await sum.tap();
      const s = await srcList(m, RX('sl-m'));
      assert(s.open && s.items.length === 3, JSON.stringify(s));
      const h = (await sum.boundingBox()).height;
      const over = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const listOver = await m.locator(`${RX('sl-m')} [data-testid="web-sources"]`).evaluate((e) => e.scrollWidth - e.clientWidth);
      assert(h >= 30 && over <= 0 && listOver <= 1, `높이 ${h} · 넘침 ${over}/${listOver}`);
      assert(!errs.length, errs[0]);
      return `요약 ${Math.round(h)}px · 넘침 0`;
    });
    await c.close();
  }
  await browser.close();
  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} 통과`);
  process.exit(ok === results.length ? 0 : 1);
})();
