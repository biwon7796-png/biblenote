/* 본문 밑줄·형광펜·연결 필기 — 실제 브라우저(Chromium) 검증 + 스크린샷
 * 사용: npm run build && npm run preview (다른 창) → npm run test:marks
 *       APP_URL=https://…/biblenote/ npm run test:marks  (배포 주소)
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = path.join(__dirname, '../docs/screenshots');
const TMP = path.join(__dirname, '../.test-output');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail ?? '' });
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('marks.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false, detail: e.message.split('\n')[0] });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (marks.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, name), ...opts });

const RED = '#B83232', BLUE = '#305EA8', GREEN = '#34734D', BLACK = '#333333';
const HL = { 노랑: '#FBE7A1', 연두: '#D9EDBF', 하늘: '#CDE5F4', 분홍: '#F7D4DD', 주황: '#FADCBC', 보라: '#E4D8F2' };
const rgb = (hex) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;

async function ready(page) {
  await page.waitForSelector('.verse');
  await page.evaluate(() => document.fonts.ready);
}
/** 본문 문구 선택 → 선택 도구가 뜰 때까지 */
async function select(page, verse, phrase) {
  await page.locator(`#v${verse}`).scrollIntoViewIfNeeded();
  await page.evaluate(([v, phrase]) => {
    const el = document.querySelector(`[data-vt="${v}"]`);
    const start = el.textContent.indexOf(phrase), end = start + phrase.length;
    if (start < 0) throw new Error(`문구 없음: ${phrase}`);
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let pos = 0, n, sN, sO, eN, eO;
    while ((n = w.nextNode())) {
      const L = n.data.length;
      if (!sN && start < pos + L) { sN = n; sO = start - pos; }
      if (end <= pos + L) { eN = n; eO = end - pos; break; }
      pos += L;
    }
    const r = document.createRange();
    r.setStart(sN, sO); r.setEnd(eN, eO);
    getSelection().removeAllRanges(); getSelection().addRange(r);
  }, [verse, phrase]);
  await page.waitForSelector('.sel-toolbar');
  await page.waitForTimeout(60);
}
const tool = (page, name) => page.locator('.sel-toolbar').getByRole('button', { name, exact: true });
async function pickColor(page, label) {
  await tool(page, '색 고르기').click();
  await page.locator('.sel-toolbar').getByRole('radio', { name: label, exact: true }).click();
}
async function deleteFromSelection(page, text) {
  await tool(page, '지우기').click();
  await page.locator('.sel-sub button', { hasText: text }).click();
}
/** 밑줄·형광펜 글자를 눌러 표시 메뉴를 연다 (새 필기로 스크롤하는 중이면 끝난 뒤) */
async function clickMark(page, selector) {
  await page.waitForTimeout(600);
  await page.locator(selector).first().scrollIntoViewIfNeeded();
  await page.locator(selector).first().click();
  await page.waitForSelector('.mark-pop');
}
async function verseMenu(page, verse) {
  // 새 필기로 부드럽게 스크롤하는 중에는 메뉴가 닫히므로(스크롤하면 닫히는 설계) 스크롤이 끝난 뒤 연다
  await page.waitForTimeout(600);
  await page.locator(`#v${verse}`).scrollIntoViewIfNeeded();
  await page.click(`#v${verse} .vnum`);
  await page.waitForSelector('.verse-pop');
}
/** 저장소(IndexedDB) */
const db = (page, store) =>
  page.evaluate((store) => new Promise((res, rej) => {
    const r = indexedDB.open('bible-study-notes');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const q = r.result.transaction(store).objectStore(store).getAll();
      q.onsuccess = () => { res(q.result); r.result.close(); };
    };
  }), store);
const marksOf = async (page, verse, kind) =>
  (await db(page, 'underlines')).filter((u) => u.chapterKey.endsWith(':GEN:1') && u.verse === verse && (kind ? (kind === 'highlight' ? u.kind === 'highlight' : u.kind !== 'highlight') : true));
const settingsOf = (page) =>
  page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('bible-study-notes');
    r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').get('settings'); q.onsuccess = () => { res(q.result?.value); r.result.close(); }; };
  }));
/** 화면에 보이는 절 구간: 글자 · 밑줄색 · 형광펜색 */
const visible = (page, verse) =>
  page.evaluate((v) => [...document.querySelectorAll(`[data-vt="${v}"] > span`)].map((s) => ({
    text: s.textContent,
    ul: s.classList.contains('ul') ? getComputedStyle(s).textDecorationColor : null,
    hl: s.classList.contains('hl') ? getComputedStyle(s).getPropertyValue('--hl').trim().toUpperCase() : null,
  })), verse);
const disjoint = (list) => list.every((a, i) => list.every((b, j) => i === j || a.end <= b.start || b.end <= a.start));
const settle = (page) => page.waitForTimeout(350);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const track = (page) => {
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('request', (r) => !r.url().startsWith(URL.replace(/\/$/, '')) && !r.url().startsWith('data:') && !r.url().startsWith('blob:') && external.push(r.url()));
    page.on('dialog', (d) => void d.accept());
  };

  console.log('\n[PC 1440×900 — 본문 밑줄·형광펜·연결 필기]');
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
  let page = await pc.newPage();
  track(page);
  await page.goto(URL);
  await ready(page);

  // 연구 노트(서식 포함)를 먼저 하나 만들어 두고, 끝에서 그대로인지 본다
  if (!(await page.locator('.study').count())) await page.click('button[aria-label="연구 노트"]'); // 읽기 모드 연구 노트 패널은 기본으로 닫혀 있다
  await page.click('.study-add .link-btn');
  await page.keyboard.insertText('보존 확인');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.study-body:focus');
  await page.keyboard.insertText('굵은 글씨와 원어 בְּרֵאשִׁ֖ית');
  await page.keyboard.press('Control+A');
  await page.click('.rt-toolbar button[aria-label="굵게"]');
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(600);
  const studyBefore = (await db(page, 'studyNotes')).find((n) => n.title === '보존 확인');

  // ── 밑줄 색 교체 ──
  await check('1. 밑줄 색상 교체 (빨강 → 파랑 → 초록, 같은 범위는 기록 하나)', async () => {
    await select(page, 1, '하나님이 천지를');
    await tool(page, '밑줄').click();
    await settle(page);
    const first = await marksOf(page, 1, 'underline');
    for (const [label, hex] of [['밑줄 파랑', BLUE], ['밑줄 초록', GREEN]]) {
      await select(page, 1, '하나님이 천지를');
      await pickColor(page, label);
      await settle(page);
      const m = await marksOf(page, 1, 'underline');
      assert(m.length === 1 && m[0].color === hex && m[0].id === first[0].id, `${label}: ${JSON.stringify(m.map((x) => [x.color, x.start, x.end]))}`);
    }
    const v = await visible(page, 1);
    assert(v.some((s) => s.text === '하나님이 천지를' && s.ul === rgb(GREEN)), JSON.stringify(v));
    return '같은 ID 기록 1개의 색만 빨강 → 파랑 → 초록, 화면도 초록';
  });

  await check('2. 같은 밑줄 반복 적용 시 중복 방지', async () => {
    for (let i = 0; i < 3; i++) {
      await select(page, 1, '하나님이 천지를');
      await tool(page, '밑줄').click();
    }
    await settle(page);
    const m = await marksOf(page, 1, 'underline');
    assert(m.length === 1, `${m.length}개`);
    return '3번 더 그어도 기록 1개';
  });

  await check('3. 일부 겹치는 선택 영역의 색 교체 (선택 밖은 원래 색 그대로)', async () => {
    // 1절: [하나님이 천지를](초록) + [천지를 창조하시니라](파랑) → 겹친 ‘천지를’ 만 파랑
    await select(page, 1, '천지를 창조하시니라');
    await pickColor(page, '밑줄 파랑');
    await settle(page);
    const m = (await marksOf(page, 1, 'underline')).sort((a, b) => a.start - b.start);
    const v = await visible(page, 1);
    assert(m.length === 2 && disjoint(m), JSON.stringify(m.map((x) => [x.quote, x.color])));
    assert(m[0].quote === '하나님이 ' && m[0].color === GREEN && m[1].quote === '천지를 창조하시니라' && m[1].color === BLUE, JSON.stringify(m.map((x) => [x.quote, x.color])));
    // 3절 전체 밑줄(초록) 안의 한 단어만 빨강 → 앞뒤는 초록으로 남는다
    await verseMenu(page, 3);
    await page.click('.verse-pop button:has-text("절 전체 밑줄")');
    await select(page, 3, '빛이 있으라');
    await pickColor(page, '밑줄 빨강');
    await settle(page);
    const m3 = (await marksOf(page, 3, 'underline')).sort((a, b) => a.start - b.start);
    assert(m3.length === 3 && disjoint(m3) && m3[0].color === BLUE && m3[1].color === RED && m3[1].quote === '빛이 있으라' && m3[2].color === BLUE, JSON.stringify(m3.map((x) => [x.quote, x.color])));
    return `1절 ‘하나님이 ’ 초록 + ‘천지를 창조하시니라’ 파랑 · 3절 파랑|빨강|파랑 (겹침 0)`;
  });

  // ── 형광펜 ──
  await check('4. 형광펜 적용', async () => {
    await select(page, 2, '하나님의 신은');
    await tool(page, '형광펜').click();
    await settle(page);
    const m = await marksOf(page, 2, 'highlight');
    const v = await visible(page, 2);
    assert(m.length === 1 && m[0].kind === 'highlight' && m[0].color === HL.노랑, JSON.stringify(m));
    assert(v.some((s) => s.text === '하나님의 신은' && s.hl === HL.노랑 && !s.ul), JSON.stringify(v));
    return '‘하나님의 신은’ 노랑 형광펜 (기본색)';
  });

  await check('5. 형광펜 색상 교체', async () => {
    await select(page, 2, '하나님의 신은');
    await pickColor(page, '형광펜 하늘');
    await settle(page);
    const m = await marksOf(page, 2, 'highlight');
    const v = await visible(page, 2);
    assert(m.length === 1 && m[0].color === HL.하늘, JSON.stringify(m));
    assert(v.filter((s) => s.hl).every((s) => s.hl === HL.하늘), JSON.stringify(v));
    return '기록 1개 · 노랑 → 하늘';
  });

  await check('6. 형광펜 중복 방지 (반복 적용해도 진해지지 않음)', async () => {
    for (let i = 0; i < 3; i++) {
      await select(page, 2, '하나님의 신은');
      await tool(page, '형광펜').click();
    }
    await select(page, 2, '수면에 운행하시니라');
    await tool(page, '형광펜').click();
    await select(page, 2, '신은 수면에');
    await tool(page, '형광펜').click();
    await settle(page);
    const m = await marksOf(page, 2, 'highlight');
    const layers = await page.evaluate(() => [...document.querySelectorAll('[data-vt="2"] .hl')].map((e) => e.dataset.hl.split(' ').length));
    assert(disjoint(m) && layers.every((n) => n === 1), JSON.stringify(m.map((x) => [x.quote, x.start, x.end])));
    assert(m.length === 3, `${m.length}개`);
    return `겹치는 형광펜 3번 → 기록 ${m.length}개, 서로 겹침 0, 글자마다 형광펜 1겹`;
  });

  await check('7. 밑줄과 형광펜 동시 적용 (서로 독립)', async () => {
    await select(page, 2, '흑암이 깊음 위에 있고');
    await tool(page, '형광펜').click();
    await select(page, 2, '깊음 위에');
    await tool(page, '밑줄').click();
    await settle(page);
    const v = await visible(page, 2);
    const both = v.find((s) => s.text === '깊음 위에');
    const ul = await marksOf(page, 2, 'underline');
    assert(both && both.ul && both.hl === HL.하늘, JSON.stringify(v));
    assert(ul.length === 1, `밑줄 ${ul.length}`);
    return '‘깊음 위에’ 밑줄 + 형광펜 함께, 형광펜 기록은 그대로';
  });

  // ── 삭제 ──
  await check('8. 밑줄만 삭제 (형광펜 유지 · 실행 취소)', async () => {
    await select(page, 2, '깊음 위에');
    await deleteFromSelection(page, '밑줄만 지우기');
    await settle(page);
    assert((await marksOf(page, 2, 'underline')).length === 0, '밑줄 남음');
    assert((await marksOf(page, 2, 'highlight')).length >= 1, '형광펜까지 지워짐');
    await page.click('.toast-undo');
    await settle(page);
    assert((await marksOf(page, 2, 'underline')).length === 1, '실행 취소 실패');
    await select(page, 2, '깊음 위에');
    await deleteFromSelection(page, '밑줄만 지우기');
    await settle(page);
    return '밑줄만 사라짐 → 실행 취소로 복구 → 다시 지움';
  });

  // 4절: 밑줄 + 연결 필기, 같은 절의 따로 쓴 필기
  const typeNote = async (text) => {
    await page.waitForSelector('.note-text:focus');
    await page.keyboard.insertText(text);
  };
  await select(page, 4, '빛과 어두움을');
  await tool(page, '밑줄 + 필기').click();
  await typeNote('빛과 어두움의 구별 — 첫 분리');
  await verseMenu(page, 4);
  await page.click('.verse-pop button:has-text("필기 쓰기")');
  await typeNote('4절 따로 쓴 필기');
  await select(page, 4, '하나님의 보시기에 좋았더라');
  await tool(page, '형광펜').click();
  await page.evaluate(() => document.activeElement?.blur());
  await settle(page);

  await check('9. 형광펜만 삭제 (밑줄·필기 유지)', async () => {
    await select(page, 4, '보시기에');
    await deleteFromSelection(page, '형광펜만 지우기');
    await settle(page);
    const hl = await marksOf(page, 4, 'highlight');
    const ul = await marksOf(page, 4, 'underline');
    const ns = (await db(page, 'notes')).filter((n) => n.verse === 4);
    // 선택한 ‘보시기에’ 만 지워지고 앞뒤 형광펜은 남는다
    assert(hl.length === 2 && hl.every((h) => !h.quote.includes('보시기에')), JSON.stringify(hl.map((h) => h.quote)));
    assert(ul.length === 1 && ns.length === 2, `밑줄 ${ul.length} · 필기 ${ns.length}`);
    await verseMenu(page, 4);
    await page.click('.verse-del button:has-text("형광펜만")');
    await settle(page);
    assert((await marksOf(page, 4, 'highlight')).length === 0, '절 형광펜 남음');
    assert((await marksOf(page, 4, 'underline')).length === 1 && (await db(page, 'notes')).filter((n) => n.verse === 4).length === 2, '밑줄·필기 손실');
    return '선택 부분만 지우기 → 절 형광펜 전체 지우기, 밑줄 1·필기 2 그대로';
  });

  await check('10. 메모만 삭제 (밑줄 유지 · 실행 취소로 글자 그대로 복구)', async () => {
    const before = (await db(page, 'notes')).filter((n) => n.verse === 4).sort((a, b) => a.id.localeCompare(b.id));
    await verseMenu(page, 4);
    await page.click('.verse-del button:has-text("필기만")');
    await settle(page);
    assert((await db(page, 'notes')).filter((n) => n.verse === 4).length === 0, '필기 남음');
    assert((await marksOf(page, 4, 'underline')).length === 1, '밑줄 사라짐');
    await page.click('.toast-undo');
    await settle(page);
    const after = (await db(page, 'notes')).filter((n) => n.verse === 4).sort((a, b) => a.id.localeCompare(b.id));
    assert(JSON.stringify(after) === JSON.stringify(before), '복구된 필기가 다름');
    return '필기 2개만 지움 → 실행 취소: ID·글자·작성일·연결 그대로';
  });

  await check('11. 밑줄과 연결 메모 일괄 삭제 (따로 쓴 필기·다른 절 유지)', async () => {
    // 5절에도 밑줄 + 필기 (지우지 않을 절)
    await select(page, 5, '빛을 낮이라');
    await tool(page, '밑줄 + 필기').click();
    await typeNote('5절 필기 — 지워지면 안 됨');
    await page.evaluate(() => document.activeElement?.blur());
    await settle(page);
    const v5 = JSON.stringify([await marksOf(page, 5), (await db(page, 'notes')).filter((n) => n.verse === 5)]);
    await clickMark(page, '[data-vt="4"] .ul');
    await page.click('.mark-pop button:has-text("밑줄과 연결 필기 1개 지우기")');
    await settle(page);
    let ns = (await db(page, 'notes')).filter((n) => n.verse === 4);
    assert((await marksOf(page, 4, 'underline')).length === 0 && ns.length === 1 && ns[0].text === '4절 따로 쓴 필기', JSON.stringify(ns));
    assert(JSON.stringify([await marksOf(page, 5), (await db(page, 'notes')).filter((n) => n.verse === 5)]) === v5, '5절이 바뀜');
    // 실행 취소 → 선택 도구의 같은 항목으로 다시
    await page.click('.toast-undo');
    await settle(page);
    assert((await marksOf(page, 4, 'underline')).length === 1 && (await db(page, 'notes')).filter((n) => n.verse === 4).length === 2, '실행 취소 실패');
    await select(page, 4, '어두움');
    await deleteFromSelection(page, '밑줄과 연결 필기 1개 지우기');
    await settle(page);
    ns = (await db(page, 'notes')).filter((n) => n.verse === 4);
    assert((await marksOf(page, 4, 'underline')).length === 0 && ns.length === 1, '선택 도구 일괄 삭제 실패');
    return '밑줄 + 연결 필기 한 번에 (밑줄 누름·선택 도구 모두), 따로 쓴 필기·5절 그대로, 실행 취소 가능';
  });

  await check('12. 해당 절의 모든 표시·필기 삭제 (다른 절 유지)', async () => {
    await select(page, 6, '물 가운데 궁창이 있어');
    await tool(page, '밑줄 + 필기').click();
    await typeNote('궁창 — 라키아(רָקִיעַ)');
    await select(page, 6, '물과 물로 나뉘게');
    await tool(page, '형광펜').click();
    await settle(page);
    const others = JSON.stringify([(await db(page, 'underlines')).filter((u) => u.verse !== 6), (await db(page, 'notes')).filter((n) => n.verse !== 6)]);
    await verseMenu(page, 6);
    await page.click('.verse-del button:has-text("모두")');
    await settle(page);
    assert((await marksOf(page, 6)).length === 0 && (await db(page, 'notes')).filter((n) => n.verse === 6).length === 0, '6절 남음');
    assert(JSON.stringify([(await db(page, 'underlines')).filter((u) => u.verse !== 6), (await db(page, 'notes')).filter((n) => n.verse !== 6)]) === others, '다른 절이 바뀜');
    await page.click('.toast-undo');
    await settle(page);
    assert((await marksOf(page, 6)).length === 2 && (await db(page, 'notes')).filter((n) => n.verse === 6).length === 1, '실행 취소 실패');
    // 선택 도구에서도
    await select(page, 6, '궁창이');
    await deleteFromSelection(page, '6절의 표시·필기 모두 지우기');
    await settle(page);
    assert((await marksOf(page, 6)).length === 0 && (await db(page, 'notes')).filter((n) => n.verse === 6).length === 0, '선택 도구 절 전체 삭제 실패');
    return '6절 밑줄·형광펜·필기 모두 지움, 다른 절 기록 그대로, 실행 취소 가능';
  });

  // ── 마지막 색 기억 ──
  await check('13. 마지막 밑줄 색 유지 (색 고르기 · 기존 밑줄 색 바꾸기 모두)', async () => {
    await select(page, 7, '궁창을 만드사');
    await pickColor(page, '밑줄 파랑');
    await select(page, 7, '궁창 아래의 물과');
    await tool(page, '밑줄').click();
    await settle(page);
    let m = (await marksOf(page, 7, 'underline')).find((u) => u.quote === '궁창 아래의 물과');
    assert(m?.color === BLUE, `파랑 기대: ${m?.color}`);
    // 1:1 파랑 → 빨강 (이미 그은 밑줄의 색 바꾸기) → 다음 밑줄도 빨강
    await clickMark(page, '[data-vt="7"] .ul');
    await page.click('.mark-pop [aria-label="밑줄 색 바꾸기"] [aria-label="빨강"]');
    await page.keyboard.press('Escape');
    await select(page, 7, '궁창 위의 물로');
    await tool(page, '밑줄').click();
    await settle(page);
    m = (await marksOf(page, 7, 'underline')).find((u) => u.quote === '궁창 위의 물로');
    assert(m?.color === RED, `빨강 기대: ${m?.color}`);
    return '파랑 고름 → 다음 밑줄 파랑 · 밑줄을 빨강으로 바꿈 → 다음 밑줄 빨강';
  });

  await check('14. 마지막 형광펜 색 유지 (밑줄 색과 따로)', async () => {
    await select(page, 8, '하늘이라 칭하시니라');
    await pickColor(page, '형광펜 분홍');
    await select(page, 8, '저녁이 되며');
    await tool(page, '형광펜').click();
    await settle(page);
    const m = (await marksOf(page, 8, 'highlight')).find((u) => u.quote === '저녁이 되며');
    const s = await settingsOf(page);
    assert(m?.color === HL.분홍 && s.highlightColor === HL.분홍 && s.underlineColor === RED, JSON.stringify({ m: m?.color, s: [s.underlineColor, s.highlightColor] }));
    return '형광펜 분홍 · 밑줄 빨강 각각 기억';
  });

  await check('15. 다른 장으로 이동한 뒤에도 색 유지', async () => {
    await page.click('button[aria-label="다음 장"]');
    await page.waitForSelector('[data-vt="1"]:has-text("천지와 만물이 다 이루니라")');
    await select(page, 1, '천지와 만물이');
    await tool(page, '밑줄').click();
    await select(page, 1, '다 이루니라');
    await tool(page, '형광펜').click();
    await settle(page);
    const v = await visible(page, 1);
    assert(v.some((x) => x.text === '천지와 만물이' && x.ul === rgb(RED)) && v.some((x) => x.text === '다 이루니라' && x.hl === HL.분홍), JSON.stringify(v));
    return '창 2:1 밑줄 빨강 · 형광펜 분홍';
  });

  await check('16. 앱을 다시 실행해도 색 유지', async () => {
    await page.close();
    page = await pc.newPage();
    track(page);
    await page.goto(URL);
    await ready(page);
    await page.waitForSelector('[data-vt="1"]:has-text("천지와 만물이")');
    await select(page, 2, '일곱째 날이 이를 때에');
    await tool(page, '밑줄').click();
    await select(page, 3, '복 주사');
    await tool(page, '형광펜').click();
    await settle(page);
    const v2 = await visible(page, 2);
    const v3 = await visible(page, 3);
    const pen = await page.evaluate(() => getComputedStyle(document.querySelector('.pen-ind-line')).backgroundColor);
    assert(v2.some((x) => x.ul === rgb(RED)) && v3.some((x) => x.hl === HL.분홍), JSON.stringify([v2, v3]));
    assert(pen === rgb(RED), `상단 펜 표시 ${pen}`);
    await page.click('button[aria-label="이전 장"]');
    await page.waitForSelector('[data-vt="1"]:has-text("태초에")');
    return '새 창: 밑줄 빨강 · 형광펜 분홍, 상단 펜 표시도 빨강';
  });

  // ── 밑줄 + 필기 색 동기화 ──
  let snapshot = '';
  const otherVerses = async () => JSON.stringify([(await db(page, 'underlines')).filter((u) => !(u.chapterKey.endsWith(':GEN:1') && u.verse === 9)), (await db(page, 'notes')).filter((n) => n.verse !== 9)]);
  await check('17. 밑줄 + 필기 → 같은 색으로 생성', async () => {
    await select(page, 9, '천하의 물이');
    await pickColor(page, '밑줄 파랑');
    snapshot = await otherVerses();
    await select(page, 9, '한곳으로 모이고');
    await tool(page, '밑줄 + 필기').click();
    await typeNote('모이고 — 이크바(יִקָּווּ) · συναχθήτω');
    await page.evaluate(() => document.activeElement?.blur());
    await settle(page);
    const u = (await marksOf(page, 9, 'underline')).find((x) => x.quote === '한곳으로 모이고');
    const n = (await db(page, 'notes')).find((x) => x.underlineId === u.id);
    assert(u.color === BLUE && n.color === BLUE, JSON.stringify([u.color, n.color]));
    return '밑줄 파랑 + 연결 필기 파랑';
  });

  await check('18. 필기 색 바꾸기 → 연결 밑줄도 함께 (필기 글자·작성일 그대로)', async () => {
    const u0 = (await marksOf(page, 9, 'underline')).find((x) => x.quote === '한곳으로 모이고');
    const n0 = (await db(page, 'notes')).find((x) => x.underlineId === u0.id);
    await page.click(`[data-note="${n0.id}"] .note-text`);
    await page.click(`[data-note="${n0.id}"] .note-tools [aria-label="빨강"]`);
    await page.evaluate(() => document.activeElement?.blur());
    await settle(page);
    const u = (await marksOf(page, 9, 'underline')).find((x) => x.id === u0.id);
    const n = (await db(page, 'notes')).find((x) => x.id === n0.id);
    const shown = await page.locator(`[data-ul="${u0.id}"]`).first().evaluate((e) => getComputedStyle(e).textDecorationColor);
    assert(u.color === RED && n.color === RED && shown === rgb(RED), JSON.stringify([u.color, n.color, shown]));
    assert(n.text === n0.text && n.createdAt === n0.createdAt && n.underlineId === n0.underlineId, '필기 내용·작성일·연결이 바뀜');
    return '필기 빨강 → 본문 밑줄 빨강 (저장소·화면), 글자·원어·작성일 그대로';
  });

  await check('19. 밑줄 색 바꾸기 → 연결 필기도 함께', async () => {
    const u0 = (await marksOf(page, 9, 'underline')).find((x) => x.quote === '한곳으로 모이고');
    await clickMark(page, `[data-ul="${u0.id}"]`);
    await page.click('.mark-pop [aria-label="밑줄 색 바꾸기"] [aria-label="초록"]');
    await page.keyboard.press('Escape');
    await settle(page);
    const n = (await db(page, 'notes')).find((x) => x.underlineId === u0.id);
    const pen = await page.locator(`[data-note="${n.id}"]`).evaluate((e) => getComputedStyle(e).getPropertyValue('--pen').trim().toUpperCase());
    assert(n.color === GREEN && pen === GREEN, JSON.stringify([n.color, pen]));
    // 새로고침 뒤에도 둘 다 초록
    await page.reload();
    await ready(page);
    const u = (await marksOf(page, 9, 'underline')).find((x) => x.id === u0.id);
    assert(u.color === GREEN && (await db(page, 'notes')).find((x) => x.id === n.id).color === GREEN, '새로고침 후 불일치');
    return '밑줄 초록 → 필기 초록, 새로고침 후에도 일치';
  });

  await check('20. 다른 절의 표시·필기는 바뀌지 않음', async () => {
    const now = await otherVerses();
    assert(now === snapshot, '9절 밖의 기록이 바뀜');
    return '9절 작업 전후 다른 절 기록 완전 일치';
  });

  await check('21. 연구 노트 내용·서식 보존', async () => {
    const after = (await db(page, 'studyNotes')).find((n) => n.id === studyBefore.id);
    assert(JSON.stringify(after) === JSON.stringify(studyBefore), '연구 노트 기록이 바뀜');
    assert(after.rich.includes('<strong>') && after.body.includes('בְּרֵאשִׁ֖ית'), after.rich);
    if (!(await page.locator('.study').count())) await page.click('button[aria-label="연구 노트"]'); // 읽기 모드 연구 노트 패널은 기본으로 닫혀 있다
    const html = await page.locator('.study-entry:has(input[value="보존 확인"]) .study-body').innerHTML();
    assert(html.includes('<strong>'), html);
    return '기록 완전 일치 (굵게 · 히브리어)';
  });

  // ── 백업 · 복원 ──
  let backupPath = '';
  await check('22. 백업 · 복원 (밑줄·형광펜·연결·색 보존)', async () => {
    await page.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("JSON 백업 내려받기")')]);
    backupPath = path.join(TMP, 'marks-backup.json');
    await dl.saveAs(backupPath);
    await page.keyboard.press('Escape');
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert(b.schemaVersion === 1, '백업 형식 버전이 바뀜');
    const fresh = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const fp = await fresh.newPage();
    track(fp);
    await fp.goto(URL);
    await ready(fp);
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', backupPath);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    await fp.keyboard.press('Escape');
    const norm = (a) => JSON.stringify([...a].sort((x, y) => x.id.localeCompare(y.id)));
    const [u1, n1, u2, n2] = [await db(page, 'underlines'), await db(page, 'notes'), await db(fp, 'underlines'), await db(fp, 'notes')];
    assert(norm(u1) === norm(u2) && norm(n1) === norm(n2), '복원 결과가 다름');
    const hl = u2.filter((u) => u.kind === 'highlight').length;
    const linked = n2.filter((n) => n.underlineId).length;
    const v = await visible(fp, 9);
    assert(v.some((x) => x.ul === rgb(GREEN)), '복원 화면 색');
    await fresh.close();
    return `새 기기: 밑줄 ${u2.length - hl} · 형광펜 ${hl} · 필기 ${n2.length}(연결 ${linked}) 완전 일치, 백업 형식 v1 그대로`;
  });

  // ── 오프라인 ──
  await check('23. PWA 오프라인 — 칠하기·색 교체·동기화·삭제·실행 취소·저장', async () => {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
      await page.reload();
      await ready(page);
    }
    await pc.setOffline(true);
    await page.reload();
    await ready(page);
    await select(page, 10, '뭍을 땅이라');
    await tool(page, '형광펜').click();
    await select(page, 10, '뭍을 땅이라');
    await pickColor(page, '형광펜 연두');
    await select(page, 10, '모인 물을 바다라');
    await tool(page, '밑줄 + 필기').click();
    await typeNote('오프라인 필기');
    await page.evaluate(() => document.activeElement?.blur());
    const u = (await marksOf(page, 10, 'underline'))[0];
    await clickMark(page, `[data-ul="${u.id}"]`);
    await page.click('.mark-pop [aria-label="밑줄 색 바꾸기"] [aria-label="검정"]');
    await page.keyboard.press('Escape');
    await verseMenu(page, 10);
    await page.click('.verse-del button:has-text("모두")');
    await page.click('.toast-undo');
    await settle(page);
    await page.reload();
    await ready(page);
    const hl = await marksOf(page, 10, 'highlight');
    const ul = await marksOf(page, 10, 'underline');
    const n = (await db(page, 'notes')).find((x) => x.underlineId === ul[0]?.id);
    await pc.setOffline(false);
    assert(hl.length === 1 && hl[0].color === HL.연두, JSON.stringify(hl));
    assert(ul.length === 1 && ul[0].color === BLACK && n?.color === BLACK && n.text === '오프라인 필기', JSON.stringify([ul, n]));
    return '네트워크 차단 상태에서 모두 정상, 새로고침 후 유지';
  });

  // ── 시각 QA ──
  await check('24-a. PC 화면 (선택 도구 · 색 · 지우기 · 표시 누름 · 절 메뉴)', async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await select(page, 2, '흑암이 깊음 위에 있고');
    await tool(page, '색 고르기').click();
    await page.waitForTimeout(150);
    const r1 = await page.locator('.sel-toolbar').boundingBox();
    await shot(page, '21-pc-선택도구-색.png', { clip: { x: Math.max(0, r1.x - 260), y: Math.max(0, r1.y - 120), width: 900, height: 330 } });
    await tool(page, '지우기').click();
    await page.waitForTimeout(150);
    const r2 = await page.locator('.sel-toolbar').boundingBox();
    await shot(page, '22-pc-선택도구-지우기.png', { clip: { x: Math.max(0, r2.x - 260), y: Math.max(0, r2.y - 120), width: 900, height: 330 } });
    await page.evaluate(() => document.activeElement?.blur());
    await page.locator('#v9').scrollIntoViewIfNeeded();
    await clickMark(page, '[data-vt="9"] .ul');
    await page.waitForTimeout(150);
    const r3 = await page.locator('.mark-pop').boundingBox();
    await shot(page, '23-pc-밑줄-필기-연결.png', { clip: { x: Math.max(0, r3.x - 300), y: Math.max(0, r3.y - 160), width: 900, height: 420 } });
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.activeElement?.blur());
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    await shot(page, '24-pc-밑줄-형광펜-본문.png');
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(ov <= 0, `가로 넘침 ${ov}`);
    return '스크린샷 21–24';
  });
  await pc.close();

  for (const [name, opts] of [['iPhone 13', devices['iPhone 13']], ['320px', { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
    const mob = await browser.newContext(opts);
    const mp = await mob.newPage();
    track(mp);
    await mp.goto(URL);
    await ready(mp);
    await mp.click('button[aria-label="설정"]');
    await mp.setInputFiles('[data-testid="restore-input"]', backupPath);
    await mp.waitForSelector('.toast');
    await mp.keyboard.press('Escape');
    await check(`24-b. 모바일 시각 QA (${name}) — 선택 도구·색·지우기가 화면 안`, async () => {
      await select(mp, 2, '흑암이 깊음 위에 있고');
      const fits = async () => mp.evaluate(() => { const b = document.querySelector('.sel-toolbar').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 0.5; });
      const below = await mp.locator('.sel-toolbar').evaluate((e) => e.classList.contains('below'));
      assert(await fits(), '선택 도구가 화면 밖');
      await tool(mp, '색 고르기').tap();
      await mp.waitForTimeout(150);
      assert(await fits(), '색 패널이 화면 밖');
      if (name === 'iPhone 13') await shot(mp, '25-모바일-선택도구-색.png');
      await tool(mp, '지우기').tap();
      await mp.waitForTimeout(150);
      assert(await fits(), '지우기 패널이 화면 밖');
      if (name === 'iPhone 13') await shot(mp, '26-모바일-선택도구-지우기.png');
      // 형광펜 칠하기 (터치)
      await mp.locator('.sel-toolbar').getByRole('radio').first().isVisible().catch(() => false);
      await tool(mp, '형광펜').tap();
      await mp.waitForTimeout(300);
      const hl = await mp.locator('[data-vt="2"] .hl').count();
      const ov = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(hl > 0 && ov <= 0, `형광펜 ${hl} · 넘침 ${ov}`);
      return `선택 도구(${below ? '선택 영역 아래' : '위'})·색·지우기 모두 화면 안, 터치로 형광펜, 가로 넘침 0`;
    });
    await mob.close();
  }

  await check('외부 요청 · 콘솔 오류 없음', async () => {
    assert(external.length === 0, `외부 요청: ${external.slice(0, 3).join(', ')}`);
    assert(errors.length === 0, errors.join(' | '));
    return '0건 · 0건';
  });

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, 'marks-test-results.json'), JSON.stringify(results, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} 통과`);
  process.exit(failed.length ? 1 : 0);
})();
