/* 최종 통합 시각 QA — 같은 빌드에서 주요 화면을 휴대전화 320·390 · 태블릿 · 데스크톱으로 찍고 가로 넘침을 확인한다
 * 사용: npm run build && npm run preview (다른 창) → node tests/visual-qa.cjs
 * 합성 자료만 쓴다 (연구 노트 1 · 설교 1).
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = path.join(__dirname, '../docs/screenshots/final');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const log = (ok, name, d) => { results.push({ ok, name }); console.log(`  ${ok ? '✓' : '✗'} ${name}${d ? ` — ${d}` : ''}`); };

const SIZES = [
  ['320', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
  ['390', { ...devices['iPhone 13'] }],
  ['tablet', { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
  ['desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }],
];

(async () => {
  const browser = await chromium.launch();
  for (const [name, opt] of SIZES) {
    const ctx = await browser.newContext(opt);
    ctx.setDefaultTimeout(20000);
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const touch = !!opt.hasTouch;
    const tap = (sel) => (touch ? p.tap(sel) : p.click(sel));
    const shot = async (label) => {
      await p.waitForTimeout(350);
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      await p.screenshot({ path: path.join(OUT, `${name}-${label}.png`) });
      log(ov <= 0, `${name} ${label}`, ov > 0 ? `가로 넘침 ${ov}px` : '');
    };
    try {
      await p.goto(URL);
      await p.waitForSelector('.verse');
      // 합성 설교 하나 (원고 · 히브리어 · 헬라어)
      await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('meta', 'readwrite'); const t = new Date().toISOString(); tx.objectStore('meta').put({ key: 'sermon:vqa', value: { id: 'vqa', translationId: 'krv', title: '[합성] 시각 QA 설교', mainRefs: [{ book: 'GEN', chapter: 1, verse: 1 }], relatedRefs: [], date: '2026-12-06', service: '주일예배', audience: '', status: 'draft', favorite: false, tags: [], message: '창조의 하나님', materials: [], outline: [], manuscript: { rich: '<h2 dir="auto">서론</h2><p dir="auto">태초에 하나님이 천지를 창조하시니라 — בְּרֵאשִׁית · Ἐν ἀρχῇ</p>', body: '' }, pace: 280, pulpit: { block: 0, fontSize: 34, lineHeight: 1.7, dark: false }, createdAt: t, updatedAt: t } }); tx.oncomplete = () => { r.result.close(); res(); }; }; }));
      await p.reload();
      await p.waitForSelector('.verse');
      await shot('01-read');
      // 성구 검색
      if (touch) {
        await tap('.tb-title');
        await p.fill('.picker-search input', '사랑');
        await tap('.picker-search button');
      } else {
        await p.keyboard.press('Control+k');
        await p.waitForSelector('.xs .rx-search');
      }
      if (!touch) {
        await p.fill('.xs .rx-search', '사랑');
        await p.press('.xs .rx-search', 'Enter');
      }
      await p.waitForSelector('.xs-count', { timeout: 60000 });
      await shot('02-search');
      await tap('.xs button[aria-label="성구 검색 닫기"]');
      // 탐구 메뉴
      await tap('#v1 .vnum');
      await tap('.verse-pop button:has-text("탐구")');
      await p.waitForSelector('.xp');
      await shot('03-explore');
      await tap('.xp button[aria-label="성경 탐구 닫기"]');
      // 연구 모드 · 여러 절 선택
      await tap('.mode-btn[data-mode="study"]');
      await p.waitForTimeout(500);
      if (await p.locator('.rx-list.overlay').count()) await p.keyboard.press('Escape');
      await p.locator('#v2 .vnum').scrollIntoViewIfNeeded();
      await tap('#v2 .vnum');
      await p.locator('#v4 .vnum').scrollIntoViewIfNeeded();
      if (touch) {
        await tap('.sel-bar .sel-range');
        await tap('#v4 .vnum');
      } else await p.click('#v4 .vnum', { modifiers: ['Shift'] });
      await p.waitForSelector('.sel-bar');
      await shot('04-study-select');
      await tap('.sel-bar .btn:has-text("+ 연구 노트")');
      await p.waitForSelector('.rx-title');
      await p.keyboard.insertText('[합성] 시각 QA 연구');
      await p.waitForTimeout(600);
      await shot('05-study-note');
      if (await p.locator('.rx-editor-sheet, .editor-sheet').count()) await p.keyboard.press('Escape');
      // 주석 모드
      await p.keyboard.press('Escape');
      await tap('.mode-btn[data-mode="annotate"]');
      await shot('06-annotate');
      // 설교 준비 (합성 설교 열기)
      await tap('.mode-btn[data-mode="sermon"]');
      await p.waitForTimeout(500);
      const item = p.locator('.sm-items li', { hasText: '[합성] 시각 QA 설교' }).first();
      if (!(await item.isVisible().catch(() => false))) await tap('button[aria-label*="설교 목록"]').catch(() => {});
      await p.locator('.sm-item[data-sermon="vqa"] .sm-item-main').click();
      await p.waitForTimeout(600);
      if (!(await p.locator('.sm-head').isVisible().catch(() => false))) await tap('button[aria-label="설교 작업실 열기"]');
      await p.waitForSelector('.sm-head');
      await shot('07-sermon');
      // 설교 인쇄 대화상자
      await tap('.sm-head button:has-text("인쇄")');
      await p.waitForSelector('.sm-print');
      await shot('08-sermon-print');
      await p.keyboard.press('Escape');
      await p.waitForSelector('.sm-print', { state: 'detached' });
      if (await p.locator('.sm-work.overlay').count()) await p.keyboard.press('Escape');
      // 연구 서재
      await tap('button[aria-label="연구 서재"]');
      await p.waitForSelector('.lib-head');
      await shot('09-library');
      await tap('button[aria-label="연구 서재 닫기"]');
      // 사용 안내
      await tap('.mode-btn[data-mode="read"]');
      if (await p.locator('button[aria-label="사용 안내"]').isVisible()) await tap('button[aria-label="사용 안내"]');
      else {
        await tap('button[aria-label="설정"]');
        await tap('.set-help .btn');
      }
      await p.waitForSelector('.gd-menu .gd-main');
      await tap('.gd-menu button:has-text("처음 안내 다시 보기")');
      await p.waitForSelector('.gd-bubble');
      await tap('.gd-bubble button:has-text("다음")');
      await shot('10-guide');
      await p.keyboard.press('Escape');
      log(errors.length === 0, `${name} 콘솔 오류 없음`, errors.slice(0, 2).join(' | '));
    } catch (e) {
      log(false, `${name} 진행`, e.message.split('\n')[0]);
      await p.screenshot({ path: path.join(OUT, `${name}-FAIL.png`) }).catch(() => {});
    }
    await ctx.close();
  }
  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
