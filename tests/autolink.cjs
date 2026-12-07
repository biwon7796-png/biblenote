/* 자동 연결 (BN-AKL-PHASE-01) — 실제 브라우저 검증. 합성 자료 · 격리된 프로필.
 * 성구 자동 인식 · 고유 제목 자동 연결 · 동일 제목 모호성 · 자동 백링크 · 수동/자동 중복 방지 · 해제와 재생성 방지 · 제목 변경 · 대상 삭제 ·
 * 본문 불변 · 오프라인 · 일반 단어 · 대량 성능 · 휴대폰/태블릿/PC
 * 사용: npm run build && npx vite preview --port 4173 (다른 창) → node tests/autolink.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const results = [];
async function check(name, fn) {
  try { const d = await fn(); results.push(1); console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); }
  catch (e) { results.push(0); console.log(`  ✗ ${name} — ${e.message.split('\n')[0].slice(0, 600)}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const NOW = '2026-12-01T00:00:00.000Z';
const lnk = (id, t) => `<a data-bn="study/${id}">${t}</a>`;
const note = (id, title, body, extra = {}) => ({ id, translationId: 'krv', book: 'JHN', chapter: 1, chapterKey: 'krv:JHN:1', createdAt: NOW, updatedAt: NOW, title, body, rich: `<p dir="auto">${body}</p>`, order: extra.order ?? 0, refs: [{ book: 'JHN', chapter: 1, verse: 1 }], tags: [], ...extra });
const put = (p, recs) => p.evaluate((recs) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => { r.result.close(); res(); }; }; }), recs);
const del = (p, id) => p.evaluate((id) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); tx.objectStore('studyNotes').delete(id); tx.oncomplete = () => { r.result.close(); res(); }; }; }), id);
const all = (p, s = 'studyNotes') => p.evaluate((s) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }), s);
const ready = async (p) => { await p.waitForSelector('.verse'); await p.evaluate(() => document.fonts.ready); };
async function goJohn1(p) {
  await p.click('.tb-title');
  if (await p.locator('.picker-back').count()) await p.click('.picker-back');
  await p.locator('.picker-book', { hasText: /^요한복음$/ }).click();
  await p.locator('.picker-ch', { hasText: /^1$/ }).click();
  await p.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '요한복음' && document.querySelector('.ch-num')?.textContent === '1');
  await ready(p);
}
const openNote = async (p, id) => { await p.click(`.rx-item[data-rx="${id}"] .rx-item-main`); await p.waitForSelector(`.rx-editor[data-rx-editor="${id}"]`); };
const restart = async (p) => { await p.reload(); await ready(p); await p.click('.mode-btn[data-mode="study"]'); await p.waitForSelector('.rx-item'); };
const row = (p, k) => p.locator(`[data-testid="auto-links"] .rx-related-row[data-kind="${k}"]`);
const waitAuto = (p, k, ms = 8000) => row(p, k).first().waitFor({ timeout: ms });

const T_LOGOS = '로고스 개관 연구', T_COV = '언약의 구조 비교', T_CRE = '창조 기사 정리', T_ADAM = '아담 계보 노트';
const SEED = [
  note('al-a', T_LOGOS, '로고스 개관 본문입니다.', { order: 0 }),
  note('al-b1', T_COV, '첫째 노트', { order: 1 }),
  note('al-b2', T_COV, '둘째 노트', { order: 2 }),
  note('al-c', '자동 연결 메모', `${T_LOGOS} 를 다시 보고 ${T_COV} 도 비교한다. 창세기 22:1-19 와 요한복음 1:1 참고. 하나님 은혜 사랑. ${T_CRE} 는 따로.`, { order: 3 }),
  note('al-d', '수동 연결 메모', `수동 ${lnk('al-a', T_LOGOS)} 과 같은 글 ${T_LOGOS}`, { order: 4, rich: `<p dir="auto">수동 ${lnk('al-a', T_LOGOS)} 과 같은 글 ${T_LOGOS}</p>` }),
  note('al-e', T_CRE, '창조 기사 본문', { order: 5 }),
  note('al-g', '하나님', '일반 단어 제목', { order: 6 }),
];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  ctx.setDefaultTimeout(20000);
  ctx.on('request', (r) => { const h = new globalThis.URL(r.url()).hostname; if (!['localhost', '127.0.0.1'].includes(h) && !/^(data|blob):/.test(r.url())) external.push(r.url()); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => void d.accept());
  await p.goto(URL); await ready(p); await goJohn1(p);
  await put(p, SEED);
  const before = JSON.stringify((await all(p)).sort((x, y) => x.id.localeCompare(y.id)));
  await restart(p);
  await openNote(p, 'al-c');

  await check('성구 자동 인식: 본문의 창세기 22:1–19 · 요한복음 1:1 이 자동 연결에 표시 (일반 숫자·단어는 제외)', async () => {
    await waitAuto(p, 'auto-verse');
    const t = await row(p, 'auto-verse').innerText();
    assert(/창 ?22:1.19/.test(t) || /창세기 ?22:1.19/.test(t), t);
    assert(/요 ?1:1/.test(t), t);
    return t.replace(/\s+/g, ' ');
  });
  await check('성구를 누르면 그 본문으로 이동', async () => {
    await row(p, 'auto-verse').locator('button.rx-chip', { hasText: /22/ }).click();
    await p.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '창세기' && document.querySelector('.ch-num')?.textContent === '22');
    await goJohn1(p);
    await p.click('.mode-btn[data-mode="study"]'); await p.waitForSelector('.rx-item'); await openNote(p, 'al-c'); await waitAuto(p, 'auto-out');
    return '창세기 22장으로 이동 후 복귀';
  });
  await check('고유 제목은 자동 연결 · 같은 제목이 둘이면 자동 확정하지 않고 관련 연구로 추천 · 일반 단어 제목은 연결하지 않음', async () => {
    const out = await row(p, 'auto-out').innerText();
    assert(out.includes(T_LOGOS) && out.includes(T_CRE) && !out.includes(T_COV), out);
    const sug = await row(p, 'auto-suggest').innerText();
    assert(sug.includes(T_COV) && /\(1\)/.test(sug) && /\(2\)/.test(sug), sug);
    assert(!out.includes('하나님'), '일반 단어');
    return `자동 ${out.replace(/\s+/g, ' ')} · 추천 ${sug.replace(/\s+/g, ' ').slice(0, 60)}`;
  });
  await check('자동 백링크(이 기록을 참조한 연구) · 수동 연결과 중복 표시 없음', async () => {
    await openNote(p, 'al-a');
    await waitAuto(p, 'auto-back');
    const auto = await row(p, 'auto-back').innerText();
    assert(auto.includes('자동 연결 메모') && !auto.includes('수동 연결 메모'), auto);
    // 관련 기록 묶음은 기본 접힘 — 펼쳐서 확인
    const mrow = p.locator('[data-testid="related-records"] > .rx-related-row[data-kind="back"]');
    await mrow.locator('> summary').click();
    const manual = await mrow.innerText();
    assert(manual.includes('수동 연결 메모'), manual);
    return '자동: 자동 연결 메모 · 수동: 수동 연결 메모';
  });
  await check('수동 연결이 있는 메모(al-d)는 같은 대상을 자동으로 또 잇지 않음', async () => {
    await openNote(p, 'al-d');
    await p.waitForTimeout(800);
    const n = await p.locator('[data-testid="auto-links"] [data-kind="auto-out"]').count();
    assert(n === 0, '자동 연결 중복');
    return '중복 없음';
  });
  await check('자동 연결 해제 → 사라짐 · 새로고침 뒤에도 다시 생기지 않음 · ‘다시 보기’ 로 복원', async () => {
    await openNote(p, 'al-c'); await waitAuto(p, 'auto-out');
    await row(p, 'auto-out').locator('.rx-link-row', { hasText: T_CRE }).locator('[data-testid="auto-dismiss"]').click();
    await p.waitForFunction((t) => !document.querySelector('[data-kind="auto-out"]')?.textContent.includes(t), T_CRE);
    await restart(p); await openNote(p, 'al-c'); await waitAuto(p, 'auto-out');
    assert(!(await row(p, 'auto-out').innerText()).includes(T_CRE), '재생성');
    const meta = (await all(p, 'meta')).find((m) => m.key === 'akl:dismissed');
    assert(meta && meta.value.keys.includes('al-c>study/al-e'), JSON.stringify(meta));
    await p.locator('[data-testid="auto-restore"]').click();
    await p.waitForFunction((t) => document.querySelector('[data-kind="auto-out"]')?.textContent.includes(t), T_CRE);
    return '해제 기록 저장 · 복원 확인';
  });
  await check('제목 변경: 새 제목으로 따라가고(옛 제목 글자는 더 잇지 않음) · 대상 삭제 후에도 오류 없이 연결만 사라짐', async () => {
    const notes = await all(p);
    const a = notes.find((n) => n.id === 'al-a');
    await put(p, [{ ...a, title: '완전히 다른 새 제목', updatedAt: '2026-12-02T00:00:00.000Z' }]);
    await restart(p); await openNote(p, 'al-c'); await waitAuto(p, 'auto-out');
    assert(!(await row(p, 'auto-out').innerText()).includes(T_LOGOS), '옛 제목 연결');
    await del(p, 'al-e');
    await restart(p); await openNote(p, 'al-c'); await p.waitForTimeout(800);
    const t = await p.locator('[data-testid="related-records"]').innerText();
    assert(!t.includes(T_CRE), '삭제된 대상 연결');
    return '제목 변경 · 삭제 반영';
  });
  await check('노트 본문·서식은 자동 연결이 바꾸지 않는다 (시험 전 저장된 내용 그대로)', async () => {
    const after = (await all(p)).filter((n) => !['al-a', 'al-e'].includes(n.id)).sort((x, y) => x.id.localeCompare(y.id));
    const orig = JSON.parse(before).filter((n) => !['al-a', 'al-e'].includes(n.id));
    assert(JSON.stringify(after) === JSON.stringify(orig), '노트가 바뀜');
    return `${after.length}개 노트 바이트 단위 동일`;
  });
  await check('오프라인: 외부 요청 없이 로컬에서 연결을 계산', async () => {
    await ctx.setOffline(true);
    await restart(p); await openNote(p, 'al-c'); await waitAuto(p, 'auto-verse');
    await ctx.setOffline(false);
    assert(external.length === 0, external.slice(0, 2).join());
    return '외부 요청 0';
  });
  await check('콘솔 오류 없음', async () => { assert(errors.length === 0, errors.slice(0, 2).join(' | ')); return '0'; });

  // 대량 성능: 1500 노트
  await check('대량 연구노트 1500개: 자동 연결이 표시되기까지 · 입력 중 멈춤 없음', async () => {
    const many = [];
    for (let i = 0; i < 1500; i++) many.push(note('al-m' + i, `대량 노트 제목 번호 ${i}`, `본문 ${'가나다라 '.repeat(80)} 대량 노트 제목 번호 ${(i * 7) % 1500} `, i < 20 ? { order: 100 + i } : { order: 100 + i, book: 'GEN', chapter: (i % 50) + 1, chapterKey: `krv:GEN:${(i % 50) + 1}`, refs: [{ book: 'GEN', chapter: (i % 50) + 1, verse: 1 }] }));
    await put(p, many);
    const t0 = Date.now();
    await restart(p);
    await p.locator('.rx-item[data-rx="al-m10"] .rx-item-main').scrollIntoViewIfNeeded().catch(() => {});
    await p.evaluate(() => document.querySelector('.rx-item[data-rx="al-m10"] .rx-item-main')?.click());
    await p.waitForSelector('.rx-editor[data-rx-editor="al-m10"]');
    await waitAuto(p, 'auto-out', 15000);
    const ms = Date.now() - t0;
    // 입력 지연: 편집기에 60자 입력
    const ed = '.rx-editor[data-rx-editor="al-m10"] .ProseMirror';
    await p.evaluate((e) => document.querySelector(e).focus(), ed); await p.keyboard.press('Control+End');
    const t1 = Date.now();
    await p.keyboard.type('입력 지연 시험 문장입니다 가나다라마바사아자차카타파하', { delay: 5 });
    const typing = Date.now() - t1;
    assert(ms < 15000 && typing < 6000, `표시 ${ms}ms · 입력 ${typing}ms`);
    return `1500개 노트 · 로드부터 연결 표시 ${ms}ms · 30자 입력 ${typing}ms`;
  });
  await ctx.close();

  // 모바일 · 태블릿
  for (const [name, opt, mobile] of [['휴대폰 iPhone 13', devices['iPhone 13'], true], ['태블릿 820px', { viewport: { width: 820, height: 1180 }, hasTouch: true }, false]]) {
    const c = await browser.newContext(opt);
    c.setDefaultTimeout(20000);
    const q = await c.newPage();
    q.on('dialog', (d) => void d.accept());
    await check(`${name}: 자동 연결 패널 ${mobile ? '기본 접힘 · 펼치면 보임' : '표시'} · 가로 넘침 없음`, async () => {
      await q.goto(URL); await ready(q);
      await put(q, SEED);
      await q.reload(); await ready(q);
      await goJohn1(q);
      await q.click('.mode-btn[data-mode="study"]').catch(() => {});
      if (await q.locator('.mode-extra', { hasText: '연구 목록' }).count()) await q.locator('.mode-extra', { hasText: '연구 목록' }).click();
      await q.waitForSelector('.rx-item');
      await q.click('.rx-item[data-rx="al-c"] .rx-item-main');
      await q.waitForSelector('.rx-editor[data-rx-editor="al-c"]');
      // 모바일·태블릿 읽기 모드: 관련 기록 묶음은 접혀 있다 — 펼쳐서 자동 연결 패널을 확인한다
      const grp = q.locator('[data-testid="rx-group"] > summary');
      if (await grp.count()) await grp.click();
      const d = q.locator('[data-testid="auto-links"]');
      await d.waitFor({ timeout: 10000 });
      const open0 = await d.evaluate((e) => e.open);
      if (mobile) { assert(open0 === false, '모바일에서 펼쳐져 있음'); await d.locator('summary').click(); }
      else assert(open0 === true, '펼쳐져 있어야 함');
      await q.waitForFunction(() => document.querySelector('[data-testid="auto-links"]').open);
      const over = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const b = await d.boundingBox();
      assert(over <= 1 && b && b.x >= -1, `넘침 ${over}`);
      return `넘침 ${over}px`;
    });
    await c.close();
  }
  await browser.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
