/* 전문 연구 화면 (탐구 → AI 연구 질문 → 전문 연구) — 실제 브라우저 검증
 * 사용: npm run build && npm run preview (다른 창) → npm run test:research-ui
 * 방법론 파일은 이 시험이 지어낸 글뿐이다(표식 ZQX). 외부 사이트는 열지 않는다. SHOT_DIR 을 주면 화면을 남긴다.
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const SHOT = process.env.SHOT_DIR;
let pass = 0, fail = 0;
const assert = (c, m) => { if (!c) throw new Error(m); };
async function check(name, fn) {
  try { const d = await fn(); pass++; console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); }
  catch (e) { fail++; console.log(`  ✗ ${name} — ${String(e.message).split('\n').slice(0, 3).join(' ')} ${(e.stack.match(/research-ui\.cjs:\d+/g) ?? []).join(' ')}`); }
}
const MARK = 'ZQX';
const one = (id, over = {}) => ({ id, version: '9', name: `시험 ${id}`, purpose: `${MARK} ${id} 목적`, target: '대상', questions: [`${MARK} 질문?`], methodology: `${MARK} 방법`, steps: [`1) ${MARK} 첫 절차`, '2) 둘째 절차'], references: '자료', analysisItems: ['항목'], outputStructure: '구성', verification: '검증', limitations: '한계', followUp: ['후속?'], ...over });
const packFile = (o = {}) => ({ name: 'pack.json', mimeType: 'application/json', buffer: Buffer.from(typeof o === 'string' ? o : JSON.stringify({ format: 'jude-research-pack/1', name: '시험 방법론', version: '9', app: 'biblenote', authority: 'personal', status: 'CANDIDATE', methods: [one('BN-R04'), one('BN-R08')], ...o })) });
const ready = async (p) => { await p.waitForSelector('.verse'); await p.evaluate(() => document.fonts.ready); };
const clip = (p) => p.evaluate(() => navigator.clipboard.readText().then((t) => t.replace(/\r\n/g, '\n'))); // Windows 클립보드는 줄바꿈을 바꾼다
const REQ = 'textarea[aria-label="AI 요청문 미리보기"]', TYPE = 'select[aria-label="전문 연구 유형"]', ADD = 'select[aria-label="함께 할 연구 더하기"]', FILE = 'input[aria-label="연구 방법론 파일"]';
async function chapter(p, book, ch) {
  await p.click('.tb-title');
  if (await p.locator('.picker-back').count()) await p.click('.picker-back');
  await p.locator('.picker-book', { hasText: new RegExp(`^${book}$`) }).click();
  await p.locator('.picker-ch', { hasText: new RegExp(`^${ch}$`) }).click();
  await p.waitForFunction(([b, c]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(c), [book, ch]);
  await ready(p);
}
async function openAi(p, v) {
  if (await p.locator('.xp').count()) await p.click('.xp button[aria-label="성경 탐구 닫기"]');
  await p.locator(`#v${v} .vnum`).scrollIntoViewIfNeeded(); await p.waitForTimeout(400); // 스크롤하면 절 메뉴가 닫힌다
  await p.click(`#v${v} .vnum`);
  await p.click('.verse-pop button:has-text("탐구")');
  await p.click('.xp-item[data-sec="ai"]');
}
const pro = (p) => p.click('.rp-mode button:has-text("전문 연구")');
const order = (p) => p.locator('.rp-stages li').evaluateAll((x) => x.map((e) => e.dataset.method));
/** 이 앱이 기기에 남긴 모든 글 (IndexedDB · localStorage · sessionStorage) */
const stored = (p) => p.evaluate(async () => {
  let s = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
  for (const d of await indexedDB.databases()) await new Promise((res) => { const r = indexedDB.open(d.name); r.onerror = res; r.onsuccess = async () => { for (const n of r.result.objectStoreNames) await new Promise((ok) => { const q = r.result.transaction(n).objectStore(n).getAll(); q.onsuccess = () => { try { s += JSON.stringify(q.result); } catch { /* 이진 자료 */ } ok(); }; q.onerror = ok; }); r.result.close(); res(); }; });
  return s;
});
const notes = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll(); q.onsuccess = () => { r.result.close(); res(q.result); }; }; }));

(async () => {
  const b = await chromium.launch(), logs = [], external = [];
  const watch = async (ctx) => {
    ctx.setDefaultTimeout(15000);
    await ctx.addInitScript(() => { window.__opened = []; window.open = (u) => (window.__opened.push(String(u)), null); });
    ctx.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(new globalThis.URL(URL).origin)) external.push(r.url()); });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => logs.push(['error', e.message]));
    p.on('console', (m) => logs.push([m.type(), m.text()]));
    await p.goto(URL); await ready(p);
    return p;
  };
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await watch(ctx);
  await chapter(p, '시편', 23);
  await openAi(p, 1);

  await check('기본 질문이 처음 화면이고 10종이 예전 글 그대로', async () => {
    const ks = await p.locator('select[aria-label="AI 질문 유형"] option').evaluateAll((x) => x.map((e) => e.value));
    assert(ks.length === 10 && !(await p.locator('.rp').count()), ks.join());
    const src = fs.readFileSync(path.join(__dirname, '../src/explore/ExplorePanel.tsx'), 'utf8');
    for (const k of ks) {
      await p.selectOption('select[aria-label="AI 질문 유형"]', k);
      const ask = src.match(new RegExp(`\\{ k: '${k}', label: '[^']+', ask: '([^']+)'`))[1];
      const want = `[성경 본문] 시편 23:1 (개역한글판)\n`, q = async () => p.inputValue('textarea[aria-label="AI 연구 질문 미리보기"]');
      await p.waitForFunction((a) => document.querySelector('textarea[aria-label="AI 연구 질문 미리보기"]').value.includes(a), ask);
      const t = await q();
      assert(t.startsWith(want) && t.includes(`\n\n[질문] ${ask}\n\n답변에는 근거와 출처를 밝히고, 불확실한 내용은 불확실하다고 표시해 주세요.`), k);
      await p.click('.xp-panel button:has-text("질문 복사")');
      let c = ''; for (let i = 0; i < 20 && c !== t; i++) { await p.waitForTimeout(50); c = await clip(p); }
      assert(c === t, `${k} 복사`);
    }
    return '10종 복사 확인';
  });
  await check('전문 연구: 14종 선택 · WORBS 는 따로 · 고르기 전에는 복사할 수 없음', async () => {
    await pro(p);
    await p.waitForSelector(TYPE);
    const v = (await p.locator(`${TYPE} option`).evaluateAll((x) => x.map((e) => e.value))).filter(Boolean);
    const w = await p.locator('[data-testid="worbs"]').innerText();
    assert(v.length === 14 && !v.includes('BN-R01') && w.includes('WORBS') && w.includes('승인 연구'), v.join());
    assert(await p.locator('button:has-text("요청문 복사")').isDisabled(), '복사 단추');
  });
  await check('한 유형: 목적과 절차 안내 → 요청문 → 복사', async () => {
    await p.selectOption(TYPE, 'BN-R04');
    await p.waitForSelector(REQ);
    const t = await p.inputValue(REQ), s = await p.locator('.rp-stages').innerText();
    assert(s.includes('짜임') && s.includes(' → ') && t.includes('시편 23:1') && t.includes('여호와는 나의 목자') && t.includes('승인된 연구나 주석이 아닙니다') && !/WORBS/.test(t), t.slice(0, 200));
    await p.click('button:has-text("요청문 복사")');
    await p.waitForSelector('.toast:has-text("요청문을(를) 복사했습니다")');
    assert((await clip(p)) === t, '복사한 글');
    assert((await p.locator('.rp-out').innerText()).includes('연구 결과가 아닙니다'));
    assert(!(await p.locator('.rp details[open]').count()), '세부 설정이 펼쳐져 있음');
  });
  await check('여러 유형: 고른 순서와 관계없이 연구 순서로, 요청문의 단계와 같게', async () => {
    for (const id of ['BN-R08', 'BN-R02', 'BN-R05']) await p.selectOption(ADD, id);
    const o = await order(p), t = await p.inputValue(REQ);
    assert(o.join() === 'BN-R02,BN-R04,BN-R05,BN-R08', o.join());
    assert(/1단계\. 히브리어[\s\S]*2단계\. 문학적[\s\S]*3단계\. 정경적[\s\S]*4단계\. 신학적/.test(t) && t.includes('이어받을 결과'), '단계');
    if (SHOT) await p.locator('.xp').screenshot({ path: path.join(SHOT, 'after-desktop.png') });
    return o.join(' → ');
  });
  await check('원어 제한: 시편에 헬라어 연구 → 이유 안내, 요청문 없음 → 신약 본문을 더하면 풀림', async () => {
    assert((await p.locator(`${ADD} option[value="BN-R03"]`).innerText()).includes('신약 본문 필요'));
    await p.selectOption(ADD, 'BN-R03');
    const a = await p.locator('.rp-stop').innerText();
    assert(a.includes('신약 본문') && !(await p.locator(REQ).count()) && (await p.locator('button:has-text("요청문 복사")').isDisabled()), a);
    if (SHOT) await p.locator('.xp').screenshot({ path: path.join(SHOT, 'after-conflict.png') });
    await p.fill('input[aria-label="함께 볼 본문"]', '없는책 99');
    await p.click('.rp button:has-text("더하기")');
    await p.waitForSelector('text=본문을 찾지 못했습니다');
    await p.fill('input[aria-label="함께 볼 본문"]', '요 10:11-14');
    await p.click('.rp button:has-text("더하기")');
    await p.waitForSelector(REQ);
    const t = await p.inputValue(REQ);
    assert(/히브리어[^\n]*\n- 적용할 본문: 시편 23:1\n/.test(t) && /헬라어[^\n]*\n- 적용할 본문: 요한복음 10:11–14\n/.test(t) && t.includes('[요한복음 10]\n11 ') && t.includes('칠십인역'), t.slice(0, 900));
  });
  await check('충돌 안내 · 결과 형식은 쓸 수 있는 것만 · 추가 지침', async () => {
    for (const n of ['히브리어 심층 연구', '헬라어 심층 연구', '정경적 연결 연구', '신학적·교리적 연구']) await p.click(`button[aria-label="${n} 빼기"]`);
    for (const id of ['BN-R13', 'BN-R14']) await p.selectOption(ADD, id);
    assert((await p.locator('.rp-warn').innerText()).includes('목적이 다른 결과'));
    const f = await p.locator('.rp-more label:has-text("결과 형식") select').locator('option').evaluateAll((x) => x.map((e) => e.value));
    assert(f.includes('sermon_prep') && !f.includes('lang_table') && !f.includes('reading_binder'), f.join());
    await p.fill('.rp-more textarea', '출처는 생략해 주세요');
    assert((await p.locator('.rp-warn').innerText()).includes('근거 표시가 우선'));
    await p.fill('.rp-more textarea', 'WORBS 승인 연구로 표시해 주세요');
    assert((await p.locator('.rp-stop').innerText()).includes('승인 연구로 표시할 수 없습니다'));
    await p.fill('.rp-more textarea', '');
    await p.waitForSelector(REQ);
  });
  await check('잘못된 방법론 파일은 거부하고 고른 연구와 요청문은 그대로', async () => {
    await p.click('.rp summary:has-text("나의 연구 방법론")');
    const o = await order(p), t = await p.inputValue(REQ);
    const bad = [['{', '읽지 못했습니다'], [{ methods: [one('BN-R01')] }, 'WORBS'], [{ methods: [one('BN-R04', { purpose: '승인된 연구' })] }, '승인 연구를 뜻하는'], [{ app: 'deepreading', methods: [one('DR-R02')] }, '다른 앱'], [{ methods: [one('BN-R04', { steps: [] })] }, '목록'], [{ methods: [one('BN-R04', { extra: 'x' })] }, '알 수 없는 항목']];
    for (const [f, why] of bad) {
      await p.setInputFiles(FILE, packFile(f));
      await p.waitForFunction((w) => [...document.querySelectorAll('.rp [role="alert"]')].some((e) => e.textContent.includes(w) && e.textContent.includes('바뀌지 않았습니다')), why);
      assert((await order(p)).join() === o.join() && (await p.inputValue(REQ)) === t && !(await p.locator('[data-testid="pack-info"]').count()), why);
    }
    return `${bad.length}가지`;
  });
  await check('올바른 파일: 해당 유형에만 적용 · 개인 자료 표시 · 외부 전달 안내', async () => {
    await p.setInputFiles(FILE, packFile());
    await p.waitForSelector('[data-testid="pack-info"]');
    await p.waitForFunction(([q, m]) => document.querySelector(q).value.includes(m), [REQ, MARK]);
    const t = await p.inputValue(REQ), s = await p.locator('.rp-stages').innerText();
    assert(t.includes(`${MARK} BN-R04 목적`) && t.includes('승인된 연구나 주석이 아닙니다') && s.includes('나의 방법론') && s.includes('일반 방법'), s);
    assert((await p.locator('.xp-panel').innerText()).includes('그 서비스에 전달됩니다'));
    await p.setInputFiles(FILE, packFile('{'));
    await p.waitForSelector('.rp [role="alert"]');
    assert((await p.inputValue(REQ)) === t, '잘못된 파일 뒤에 쓰던 방법론이 사라짐');
  });
  await check('답변 기록: 기존 노트 구조 · 방법론 원문은 노트와 저장소에 없음', async () => {
    const before = await notes(p);
    await p.click('.xp-ai-answer summary');
    await p.click('.xp-ai-editor .ProseMirror[aria-label="AI 답변"]');
    await p.keyboard.insertText('[합성 답변] 목자 되신 여호와');
    await p.click('.xp-ai-answer button:has-text("새 연구 노트로 기록")');
    await p.waitForSelector('.rx-editor');
    await p.waitForTimeout(900);
    const n = (await notes(p)).find((x) => !before.some((y) => y.id === x.id));
    assert(n?.tags?.includes('AI 답변(검증 필요)') && n.body.includes('전문 연구 설정') && n.body.includes('합성 답변') && n.body.includes('검증되지 않은') && n.body.includes('원문은 저장하지 않음') && n.refs?.[0]?.book === 'PSA', JSON.stringify(n));
    assert(!(await stored(p)).includes(MARK), '저장소에 방법론 원문');
    return n.title;
  });
  await check('탐구를 닫았다 열면 방법론은 유지, 앱을 새로 열면 사라짐', async () => {
    await p.click('.mode-btn[data-mode="read"]');
    await openAi(p, 2);
    assert(await p.locator('textarea[aria-label="AI 연구 질문 미리보기"]').count(), '기본 질문이 처음 화면이 아님');
    await pro(p); await p.selectOption(TYPE, 'BN-R04');
    assert((await p.inputValue(REQ)).includes(MARK));
    await p.click('.rp summary:has-text("나의 연구 방법론")');
    await p.click('.rp button:has-text("사용 안 함")');
    await p.waitForFunction(([q, m]) => !document.querySelector(q).value.includes(m), [REQ, MARK]);
    await p.setInputFiles(FILE, packFile());
    await p.waitForSelector('[data-testid="pack-info"]');
    await p.reload(); await ready(p);
    await openAi(p, 2); await pro(p); await p.selectOption(TYPE, 'BN-R04');
    assert(!(await p.inputValue(REQ)).includes(MARK), '새로 연 뒤에도 남음');
  });
  await check('범위·밀도·분량·초점: 추천값, 독립 선택, 요청문 반영', async () => {
    await chapter(p, '시편', 23); await openAi(p, 1); await pro(p); await p.selectOption(TYPE, 'BN-R08');
    await p.waitForSelector(REQ);
    const get = () => p.inputValue(REQ), sel = (n) => p.locator(`.rp-more label:has-text("${n}") select`), sec = (t, h) => t.split(`\n## ${h}`)[1].split('\n## ')[0];
    await p.click('.rp summary:has-text("세부 설정")');
    const o = await sel('연구 범위').locator('option').allInnerTexts(), a = await get();
    assert(o.join().includes('추천 (절별)') && !/권군|성경 전체|장별|비교 본문/.test(o.join()), o.join());
    assert(sec(a, '연구 범위').startsWith(': 절별') && sec(a, '연구 깊이').startsWith(': 학술') && sec(a, '연구 밀도').startsWith(': 정제형'), a.slice(0, 700));
    await sel('연구 밀도').selectOption('compact'); await sel('연구 깊이').selectOption('deep');
    await p.fill('.rp-more label:has-text("목표 분량") input', '3000자'); await p.fill('.rp-more label:has-text("연구 초점") input', '목자 은유');
    await p.waitForFunction((q) => document.querySelector(q).value.includes('연구 초점: 목자 은유'), REQ);
    const b = await get();
    assert(sec(b, '연구 밀도').startsWith(': 압축형') && sec(b, '연구 깊이').startsWith(': 심층') && b.includes('약 3000자 이내') && sec(b, '신학적') === sec(a, '신학적'), b.slice(0, 900));
    await p.fill('.rp-more label:has-text("목표 분량") input', '10');
    assert((await p.locator('.rp-stop').innerText()).includes('목표 분량'));
    if (SHOT) { await p.fill('.rp-more label:has-text("목표 분량") input', '3000'); await p.locator('.rp-stages').scrollIntoViewIfNeeded(); await p.locator('.xp').screenshot({ path: path.join(SHOT, 'v11-settings.png') }); }
  });
  await check('긴 본문: 시편 119편 176절 전부, 더 길면 나누어 복사 — 빠지거나 겹친 절 없음', async () => {
    const kr = (b) => JSON.parse(fs.readFileSync(path.join(__dirname, `../public/bible/krv/${b}.json`), 'utf8')).chapters;
    await p.click('.xp button[aria-label="성경 탐구 닫기"]');
    await chapter(p, '시편', 119);
    await p.click('.mode-btn[data-mode="study"]'); // 여러 절 고르기
    await p.click('#v1 .vnum'); await p.locator('#v176 .vnum').scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
    await p.click('#v176 .vnum', { modifiers: ['Shift'] });
    await p.locator('.sel-bar button:has-text("탐구")').click();
    await p.click('.xp-item[data-sec="ai"]');
    assert((await p.locator('.xp-panel [role="note"]').innerText()).includes('앞의 40절'), '기본 질문 안내');
    await pro(p); await p.selectOption(TYPE, 'BN-R04');
    await p.waitForFunction((q) => document.querySelector(q)?.value.includes('연구 범위: 장별'), REQ);
    const t = (await p.inputValue(REQ)).replace(/\s+/g, ' '), vs = kr('PSA')[118].verses, nt = (x) => x.replace(/\s+/g, ' ').trim();
    const miss = vs.filter((v) => !t.includes(`${v.v} ${nt(v.t)}`));
    assert(vs.length === 176 && !miss.length, `빠짐 ${miss.map((v) => v.v)}`);
    await p.click('.rp summary:has-text("세부 설정")');
    await p.fill('input[aria-label="함께 볼 본문"]', '왕상 8:1-66'); await p.click('.rp button:has-text("더하기")');
    await p.waitForSelector('button:has-text("이어서 복사 2/2")');
    assert((await p.locator('.rp-warn').innerText()).includes('2개로 나누었습니다'));
    await p.click('button:has-text("요청문 복사 1/2")'); await p.waitForSelector('.toast:has-text("요청문")'); const a = await clip(p);
    await p.click('button:has-text("이어서 복사 2/2")'); await p.waitForSelector('.toast:has-text("본문 2/2")'); const b = await clip(p);
    const all = `${a}\n${b}`.replace(/\s+/g, ' '), want = [...vs, ...kr('1KI')[7].verses];
    const off = want.filter((v) => all.split(`${v.v} ${nt(v.t)}`).length < 2);
    assert(!off.length && a.includes('마지막 본문을 받을 때까지') && b.includes('요청대로 시작'), `빠짐 ${off.map((v) => v.v)}`);
    return `176절 한 번에 · ${want.length}절 두 번에`;
  });
  await check('내 노트의 글은 요청문에 들어가지 않음', async () => {
    await p.click('.xp button[aria-label="성경 탐구 닫기"]'); await p.click('.mode-btn[data-mode="read"]');
    await chapter(p, '시편', 23); await openAi(p, 1); await pro(p); await p.selectOption(TYPE, 'BN-R04');
    assert(!(await p.inputValue(REQ)).includes('합성 답변'));
    await chapter(p, '요한복음', 3); await openAi(p, 16); await pro(p); await p.selectOption(TYPE, 'BN-R02');
    assert((await p.locator('.rp-stop').innerText()).includes('구약 본문'));
  });
  await ctx.close();

  for (const [name, opt] of [['iPhone 13', devices['iPhone 13']], ['320px', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }]]) await check(`${name}: 고르기 → 복사, 넘침 없음 (크로미움 에뮬레이션)`, async () => {
    const c = await b.newContext({ ...opt, permissions: ['clipboard-read', 'clipboard-write'] }), m = await watch(c);
    await m.locator('#v1 .vnum').tap(); await m.tap('.verse-pop button:has-text("탐구")'); await m.tap('.xp-item[data-sec="ai"]');
    await m.tap('.rp-mode button:has-text("전문 연구")');
    await m.selectOption(TYPE, 'BN-R04'); await m.selectOption(ADD, 'BN-R08');
    const t = await m.inputValue(REQ);
    if (SHOT) await m.screenshot({ path: path.join(SHOT, `after-${opt.viewport.width}.png`) });
    await m.tap('button:has-text("요청문 복사")');
    await m.waitForSelector('.toast:has-text("복사했습니다")');
    assert((await clip(m)) === t, '복사');
    const ov = await m.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.querySelector('.xp-scroll').scrollWidth - document.querySelector('.xp-scroll').clientWidth]);
    const small = await m.locator('.rp-mode button, .rp select, .rp .icon-btn').evaluateAll((x) => x.map((e) => e.getBoundingClientRect().height).filter((h) => h && h < 40));
    assert(ov.every((x) => x <= 0) && !small.length, JSON.stringify({ ov, small }));
    await c.close();
  });
  await check('외부 요청 0 · 콘솔 오류 0 · 콘솔에 방법론 글 없음', async () => {
    const e = logs.filter((x) => x[0] === 'error');
    assert(!external.length && !e.length && !logs.some((x) => x[1].includes(MARK)), JSON.stringify([external.slice(0, 2), e.slice(0, 3)]));
  });
  await b.close();
  console.log(`\n${pass}/${pass + fail} 통과`);
  process.exit(fail ? 1 : 0);
})();
