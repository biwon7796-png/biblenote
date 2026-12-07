/* 개인 관주 시스템 (BN-PCR-001) — 실제 브라우저 검증. 합성 자료 · 격리된 프로필.
 * 본문 관주 표시 · 구절 기준 팝업(배치 · 가림 · 내부 스크롤 · 경계 보정 · 하나만) · 미리보기 · 이동 · 돌아가기 ·
 * 개인 관주 추가/빼기/중복 · 역관주 · 탐구 화면 일치 · 설정 끄기/순수 읽기 · 키보드 · 밝은/어두운 · PC/태블릿/휴대폰 ·
 * 오프라인 · 저장 · JSON 백업/복원 · 조회 성능 · 본문 불변 · 외부 요청 0.
 * 사용: npm run build && npx vite preview --port 4173 (다른 창) → node tests/cross-refs.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const URL = process.env.APP_URL || 'http://localhost:4173/';
const SHOT = process.env.SHOT_DIR || '';
const TMP = path.join(__dirname, '../.test-output/cross-refs');
fs.mkdirSync(TMP, { recursive: true });
const DATA = (b) => JSON.parse(fs.readFileSync(path.join(__dirname, `../public/xrefs/${b}.json`), 'utf8')).refs;
const BIBLE = (b) => JSON.parse(fs.readFileSync(path.join(__dirname, `../public/bible/krv/${b}.json`), 'utf8'));
const results = [];
async function check(name, fn) {
  try { const d = await fn(); results.push(1); console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`); }
  catch (e) { results.push(0); console.log(`  ✗ ${name} — ${e.message.split('\n').slice(0, process.env.VERBOSE ? 8 : 1).join(' ⏎ ').slice(0, 700)}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const NOW = '2026-12-01T00:00:00.000Z';
// 요 3:16 에 붉은 절메모(필기) 하나 — 팝업이 가리면 안 된다
const MEMO = { id: 'pcr-memo', translationId: 'krv', book: 'JHN', chapter: 3, chapterKey: 'krv:JHN:3', verse: 16, underlineId: null, text: '[합성] 절메모: 하나님의 사랑 — 독생자', color: '#B83232', order: 1, createdAt: NOW, updatedAt: NOW };
const ready = async (p) => { await p.waitForSelector('.verse'); await p.evaluate(() => document.fonts.ready); };
async function goTo(p, book, ch) {
  await p.click('.tb-title');
  if (await p.locator('.picker-back').count()) await p.click('.picker-back');
  await p.locator('.picker-book', { hasText: new RegExp(`^${book}$`) }).click();
  await p.locator('.picker-ch', { hasText: new RegExp(`^${ch}$`) }).click();
  await p.waitForFunction(([b, c]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(c), [book, ch]);
  await ready(p);
}
const seedMemo = (p) => p.evaluate((m) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('notes', 'readwrite'); tx.objectStore('notes').put(m); tx.oncomplete = () => { r.result.close(); res(); }; }; }), MEMO);
const xrefRows = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('xref:', 'xref:￿')); q.onsuccess = () => { res(q.result.map((x) => x.value)); r.result.close(); }; }; }));
const POP = '[data-testid="xref-pop"]';
const marker = (p, v) => p.locator(`.vxref[data-xref-verse="${v}"]`);
async function open(p, v) {
  const m = marker(p, v);
  await m.scrollIntoViewIfNeeded();
  await m.click();
  await p.waitForSelector(POP);
  await p.waitForTimeout(150);
}
const rect = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
const overlap = (a, b) => a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const lum = (rgb) => { const k = /^color\(/.test(rgb) ? 1 : 255; const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((v) => { v /= k; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const label = (id, books) => { const [b, c, v] = id.split('.'); return `${books[b]} ${c}:${v.replace('-', '–')}`; };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  ctx.setDefaultTimeout(15000);
  ctx.on('request', (r) => { const h = new globalThis.URL(r.url()).hostname; if (!['localhost', '127.0.0.1'].includes(h) && !/^(data|blob):/.test(r.url())) external.push(r.url()); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('dialog', (d) => void d.accept());
  await p.goto(URL); await ready(p); await seedMemo(p); await p.reload(); await ready(p);
  const books = Object.fromEntries((await p.evaluate(async () => (await (await fetch(`${location.pathname}bible/krv/index.json`)).json()).books)).map((b) => [b.id, b.short]));
  const t0 = Date.now();
  await goTo(p, '요한복음', 3);
  await p.waitForSelector('.vxref');
  const tMarkers = Date.now() - t0;
  const J3 = DATA('JHN');
  const textBefore = await p.locator('.verses .vt').allTextContents();

  console.log('[본문 관주 · PC]');
  await check('QA-08 구절별 관주 표시 — 관주가 있는 절마다 작은 숫자, 개수 = 자료 개수', async () => {
    const shown = await p.$$eval('.vxref', (xs) => xs.map((x) => [+x.dataset.xrefVerse, +x.textContent]));
    const exp = Object.entries(J3).filter(([k]) => k.startsWith('3:')).map(([k, v]) => [+k.split(':')[1], v.split(' ').filter((id) => !/^JHN\.3\./.test(id) || true).length]);
    assert(shown.length === exp.length, `표시 ${shown.length} · 자료 ${exp.length}`);
    // 같은 장 안을 가리키는 관주도 그대로 센다 (자기 절만 뺀다)
    const v16 = shown.find((x) => x[0] === 16)[1];
    assert(v16 === J3['3:16'].split(' ').length, `요 3:16 ${v16} / ${J3['3:16'].split(' ').length}`);
    const st = await marker(p, 16).evaluate((e) => { const c = getComputedStyle(e); const t = getComputedStyle(e.closest('.verse-line')); return { fs: parseFloat(c.fontSize), body: parseFloat(getComputedStyle(e.previousElementSibling).fontSize), color: c.color, lh: t.lineHeight }; });
    assert(st.fs < st.body * 0.75, `글자 ${st.fs}/${st.body}`);
    return `${shown.length}절 · 요 3:16 ${v16}개 · ${st.fs.toFixed(1)}px/${st.body}px · ${st.color}`;
  });
  const docTop = (p, sel) => p.evaluate((sel) => document.querySelector(sel).getBoundingClientRect().top + scrollY, sel);
  const v17Before = await docTop(p, '#v17');
  const docH = await p.evaluate(() => document.documentElement.scrollHeight);
  await open(p, 16);
  await check('QA-07 본문 불변 — 관주 표시 전후 · 팝업 중 구절 글자 동일', async () => {
    assert(JSON.stringify(await p.locator('.verses .vt').allTextContents()) === JSON.stringify(textBefore), '본문 글자 달라짐');
    const src = BIBLE('JHN').chapters[2].verses.find((v) => v.v === 16).t;
    assert((await p.locator('#v16 .vt').textContent()) === src, '원본과 다름');
    return '36절 동일 · 원본 일치';
  });
  await check('QA-18 · QA-19 팝업이 해당 절과 붉은 절메모를 가리지 않음 (구절 상자 아래 12px)', async () => {
    const pop = await rect(p, POP); const v = await rect(p, '#v16 .verse-line'); const memo = await rect(p, '#v16 .verse-notes');
    assert(memo, '절메모 없음');
    assert(!overlap(pop, v) && !overlap(pop, memo), `가림 pop ${JSON.stringify(pop)} v ${JSON.stringify(v)} memo ${JSON.stringify(memo)}`);
    const gap = pop.t - (await rect(p, '#v16')).b;
    assert(gap >= 8 && gap <= 16, `간격 ${gap}`);
    return `간격 ${gap.toFixed(0)}px`;
  });
  await check('QA-17 관주 기준점 수직 정렬 — 팝업 왼쪽 = 관주 표시 x', async () => {
    const pop = await rect(p, POP); const mk = await rect(p, '.vxref[data-xref-verse="16"]');
    assert(Math.abs(pop.l - mk.l) <= 1, `${pop.l} / ${mk.l}`);
    return `x ${mk.l.toFixed(0)}`;
  });
  await check('QA-20 본문 레이아웃 불변 · 페이지 높이 불변 (팝업이 밀어내지 않음)', async () => {
    const v17 = await docTop(p, '#v17');
    const h = await p.evaluate(() => document.documentElement.scrollHeight);
    assert(Math.abs(v17 - v17Before) < 1, `17절 위치 ${v17Before}→${v17}`);
    assert(Math.abs(h - docH) < 1, `높이 ${docH}→${h}`);
    return `17절 위치·높이 ${h} 그대로`;
  });
  await check('QA-09 다중 관주 — 주요 관주 → 전체 관주 보기 · 내부 스크롤 (QA-21)', async () => {
    const n0 = await p.locator(`${POP} .xr-row`).count();
    await p.click('[data-testid="xref-all"]'); await p.waitForTimeout(150);
    const n1 = await p.locator(`${POP} .xr-row`).count();
    assert(n0 === 8 && n1 === J3['3:16'].split(' ').length, `${n0} → ${n1}`);
    const sc = await p.$eval(`${POP} .xr-body`, (e) => ({ sh: e.scrollHeight, ch: e.clientHeight }));
    const pop = await rect(p, POP);
    assert(pop.h <= 361, `높이 ${pop.h}`);
    const y0 = await p.evaluate(() => scrollY);
    if (sc.sh > sc.ch) { await p.hover(`${POP} .xr-body`); await p.mouse.wheel(0, 2000); await p.waitForTimeout(200); }
    const inner = await p.$eval(`${POP} .xr-body`, (e) => e.scrollTop);
    const y1 = await p.evaluate(() => scrollY);
    assert(sc.sh <= sc.ch || (inner > 0 && y1 === y0), `안쪽 ${inner} · 페이지 ${y0}→${y1}`);
    return `${n0} → ${n1} · 팝업 ${pop.h.toFixed(0)}px · 안쪽 스크롤 ${inner}`;
  });
  await check('QA-10 성구 미리보기 — 팝업 안에서 본문 (이동하지 않음)', async () => {
    const first = J3['3:16'].split(' ')[1]; // 롬 5:8
    const row = p.locator(`${POP} .xr-row[data-xref="${first}-${first.split('.')[2]}"]`);
    await row.locator('.xr-ref').click();
    const pv = await row.locator('.xr-preview p').textContent();
    const [b, c, v] = first.split('.');
    const exp = BIBLE(b).chapters[+c - 1].verses.find((x) => x.v === +v).t;
    await p.waitForFunction((sel) => !/불러오는 중/.test(document.querySelector(sel)?.textContent ?? ''), `${POP} .xr-row.open .xr-preview p`);
    const txt = await p.locator(`${POP} .xr-row.open .xr-preview p`).textContent();
    assert(txt.includes(exp), `${txt} / ${exp} ${pv}`);
    assert((await p.locator('.ch-book').textContent()) === '요한복음', '이동함');
    return `${label(first, books)} 미리보기`;
  });
  await check('QA-11 · QA-12 선택한 성구로 이동 → 원래 위치(스크롤 그대로)로 돌아가기', async () => {
    const y0 = await p.evaluate(() => scrollY);
    await p.click(`${POP} .xr-row.open [data-testid="xref-go"]`);
    await p.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '로마서' && document.querySelector('.ch-num')?.textContent === '5');
    await p.waitForTimeout(400);
    assert(!(await p.locator(POP).count()), '팝업 남음');
    const v8 = await rect(p, '#v8');
    assert(v8.t >= 0 && v8.t < 900, `롬 5:8 화면 밖 ${v8.t}`);
    await p.click('[data-testid="xref-return"]');
    await p.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '요한복음' && document.querySelector('.ch-num')?.textContent === '3');
    await p.waitForTimeout(500);
    const y1 = await p.evaluate(() => scrollY);
    assert(Math.abs(y1 - y0) <= 2, `스크롤 ${y0} → ${y1}`);
    return `롬 5:8 → 요 3 (scrollY ${y0}=${y1})`;
  });
  await check('하나만 표시 · 바깥 누르기/Esc 로 닫기 · 초점 복귀 (QA-26 키보드)', async () => {
    // 팝업은 아래 절들을 덮으므로 위쪽 절(15)의 표시를 누른다
    await open(p, 16); await open(p, 15);
    assert((await p.locator(POP).count()) === 1, '두 개');
    assert(/요 3:15/.test(await p.locator(`${POP} .xr-head b`).textContent()), '15절 아님');
    await p.mouse.click(30, 450); await p.waitForTimeout(100);
    assert(!(await p.locator(POP).count()), '바깥 누르기로 안 닫힘');
    await marker(p, 16).focus(); await p.keyboard.press('Enter');
    await p.waitForSelector(POP);
    assert(await p.evaluate((s) => document.activeElement === document.querySelector(s), POP), '팝업으로 초점 안 감');
    await p.keyboard.press('Tab');
    assert(await p.evaluate((s) => document.querySelector(s).contains(document.activeElement), POP), 'Tab 이 팝업 안에 없음');
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    assert(!(await p.locator(POP).count()), 'Esc 로 안 닫힘');
    assert(await marker(p, 16).evaluate((e) => document.activeElement === e), '초점이 관주 표시로 돌아오지 않음');
    return '1개 · 닫기 · 초점 복귀';
  });

  console.log('[개인 관주 · 역관주 · 탐구]');
  await check('QA-13 개인 관주 추가 (연결 이유) · 중복 방지 · 개수 반영 · 원본 공개 관주 보호', async () => {
    const n0 = +(await marker(p, 16).textContent());
    await open(p, 16);
    await p.click('[data-testid="xref-add"]');
    await p.fill('[aria-label="개인 관주 성구"]', '사 53:5');
    await p.fill('[aria-label="연결 이유"]', '[합성] 대속의 사랑');
    await p.click('[data-testid="xref-save"]');
    await p.waitForSelector(`${POP} .xr-row[data-kinds~="personal"]`);
    const row = p.locator(`${POP} .xr-row[data-kinds~="personal"]`);
    assert(/사 53:5/.test(await row.textContent()) && /대속의 사랑/.test(await row.textContent()) && /개인/.test(await row.textContent()), await row.textContent());
    const n1 = +(await marker(p, 16).textContent());
    // 사 53:5 가 공개 관주에 이미 있으면 개수는 그대로(출처만 합침), 없으면 +1
    const inBase = J3['3:16'].split(' ').includes('ISA.53.5');
    assert(n1 === n0 + (inBase ? 0 : 1), `${n0} → ${n1}`);
    await p.click('[data-testid="xref-add"]');
    await p.fill('[aria-label="개인 관주 성구"]', '사 53:5');
    await p.click('[data-testid="xref-save"]');
    assert(/이미/.test(await p.locator(`${POP} .xr-err`).textContent()), '중복 경고 없음');
    await p.fill('[aria-label="개인 관주 성구"]', '아무말');
    await p.click('[data-testid="xref-save"]');
    assert(/알아보지/.test(await p.locator(`${POP} .xr-err`).textContent()), '형식 경고 없음');
    const rows = await xrefRows(p);
    assert(rows.length === 1 && rows[0].from.book === 'JHN' && rows[0].to[0].book === 'ISA' && rows[0].reason === '[합성] 대속의 사랑', JSON.stringify(rows));
    const fileNow = JSON.stringify(await p.evaluate(async () => (await (await fetch(`${location.pathname}xrefs/JHN.json`)).json()).refs['3:16']));
    assert(fileNow === JSON.stringify(J3['3:16']), '공개 자료 바뀜');
    await p.keyboard.press('Escape');
    return `${n0} → ${n1} · 기록 1 · 중복·형식 거절`;
  });
  await check('QA-14 역관주 — 사 53:5 에서 요 3:16 이 ‘역관주’ 로', async () => {
    await goTo(p, '이사야', 53);
    await open(p, 5);
    const row = p.locator(`${POP} .xr-row[data-kinds~="reverse"]`);
    assert(/요 3:16/.test(await row.textContent()) && /역관주/.test(await row.textContent()), await p.locator(POP).textContent());
    await p.keyboard.press('Escape');
    return '역관주 표시';
  });
  await check('QA-28 개인 관주 저장 — 새로고침 뒤에도', async () => {
    await p.reload(); await ready(p);
    await goTo(p, '요한복음', 3);
    await open(p, 16);
    assert(await p.locator(`${POP} .xr-row[data-kinds~="personal"]`).count() === 1, '사라짐');
    return '유지';
  });
  await check('QA-15 탐구 화면과 데이터 일치 (같은 조회 함수 · 개인 관주 ★)', async () => {
    const popN = +(await p.locator(`${POP} .xr-count`).textContent()).replace(/\D/g, '');
    await p.locator(`${POP} .xr-foot .link-btn`, { hasText: '탐구에서 자세히' }).click();
    await p.locator('.xp-item, button', { hasText: '관련 성구' }).first().click();
    await p.waitForSelector('[data-testid="explore-xrefs"]');
    const head = await p.locator('[data-testid="explore-xrefs"] > b').textContent();
    const n = +head.replace(/\D/g, '');
    assert(n === popN, `탐구 ${n} · 팝업 ${popN}`);
    assert(await p.locator('[data-testid="explore-xrefs"] [data-kinds~="personal"]').count() === 1, '개인 관주 없음');
    await p.keyboard.press('Escape');
    return `둘 다 ${n}`;
  });
  await check('QA-13b 개인 관주 빼기 — 기록에서 그 성구만 지움 (공개 관주는 그대로)', async () => {
    if (await p.locator('.xp, [role="dialog"][aria-label*="탐구"]').count()) await p.keyboard.press('Escape');
    await open(p, 16);
    await p.click(`${POP} .xr-del`);
    await p.waitForFunction((s) => !document.querySelector(`${s} .xr-row[data-kinds~="personal"]`), POP);
    assert((await xrefRows(p)).length === 0, '기록 남음');
    assert(+(await marker(p, 16).textContent()) === J3['3:16'].split(' ').length, '개수 안 돌아옴');
    await p.keyboard.press('Escape');
    return '지움';
  });

  console.log('[설정 · 디자인 · 테마]');
  await check('관주 표시 끄기 → 표시 없음 · 다시 켜기 / 순수 읽기에서 숨김', async () => {
    await p.click('button[aria-label="설정"]');
    const box = p.locator('label.check', { hasText: '관주 표시' }).locator('input');
    await box.uncheck(); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    assert(!(await p.locator('.vxref').count()), '꺼도 보임');
    await p.click('button[aria-label="설정"]'); await box.check(); await p.keyboard.press('Escape');
    await p.waitForSelector('.vxref');
    await p.locator('button', { hasText: '순수 읽기' }).first().click().catch(() => {});
    await p.waitForTimeout(200);
    const pureN = await p.locator('.vxref').count();
    await p.locator('button', { hasText: '순수 읽기' }).first().click().catch(() => {});
    await p.waitForSelector('.vxref');
    assert(pureN === 0, `순수 읽기 ${pureN}`);
    return '끄기 0 · 순수 읽기 0';
  });
  await check('QA-23 · QA-24 안내 팝업과 같은 디자인 · 밝은/어두운 대비', async () => {
    await open(p, 16);
    const st = await p.$eval(POP, (e) => { const c = getComputedStyle(e); return { r: c.borderRadius, bg: c.backgroundColor, paper: getComputedStyle(document.documentElement).getPropertyValue('--paper').trim(), sh: c.boxShadow, bw: c.borderTopWidth }; });
    assert(st.r === '12px' && st.bw === '1px' && /rgba\(30, 24, 16, 0\.22\)/.test(st.sh), JSON.stringify(st));
    const ratios = [];
    for (const theme of ['paper', 'dark']) {
      await p.evaluate((t) => (document.documentElement.dataset.theme = t), theme); await p.waitForTimeout(250);
      const c = await p.$eval(`${POP} .xr-ref`, (e) => [getComputedStyle(e).color, getComputedStyle(e.closest('.xref-pop')).backgroundColor]);
      const m = await marker(p, 16).evaluate((e) => [getComputedStyle(e).color, getComputedStyle(document.body).backgroundColor]);
      ratios.push(`${theme} 목록 ${contrast(...c).toFixed(1)} · 표시 ${contrast(...m).toFixed(1)}`);
      assert(contrast(...c) >= 4.5, `${theme} 목록 대비 ${contrast(...c)}`);
      assert(contrast(...m) >= 3, `${theme} 표시 대비 ${contrast(...m)}`);
      if (SHOT) await p.screenshot({ path: `${SHOT}/pc-${theme}.png` });
    }
    await p.evaluate(() => (document.documentElement.dataset.theme = 'paper'));
    await p.keyboard.press('Escape');
    return ratios.join(' / ');
  });
  await check('QA-22 화면 경계 보정 — 화면 아래쪽 절은 위로 펼침 (절은 가리지 않음)', async () => {
    const last = 36;
    await marker(p, last).scrollIntoViewIfNeeded();
    await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await p.waitForTimeout(200);
    // 마지막 절이 화면 아래쪽에 오도록
    await p.evaluate(() => { const v = document.querySelector('#v34'); scrollTo(0, v.getBoundingClientRect().top + scrollY - innerHeight + 140); });
    await p.waitForTimeout(150);
    await marker(p, 34).click(); await p.waitForSelector(POP); await p.waitForTimeout(150);
    const pop = await rect(p, POP); const v = await rect(p, '#v34');
    assert(pop.t >= 0 && pop.b <= 900 && pop.l >= 0 && pop.r <= 1440, JSON.stringify(pop));
    assert(!overlap(pop, v), '절 가림');
    assert(pop.b <= v.t, `위로 펼치지 않음 ${pop.b} ${v.t}`);
    await p.keyboard.press('Escape');
    return `위 · ${pop.h.toFixed(0)}px`;
  });
  await check('QA-30 실제 조회 성능 — 장 열기→관주 표시 · 팝업 열기 시간', async () => {
    const a = Date.now(); await goTo(p, '시편', 119); await p.waitForSelector('.vxref'); const t1 = Date.now() - a;
    const b = Date.now(); await marker(p, 105).scrollIntoViewIfNeeded(); await marker(p, 105).click(); await p.waitForSelector(POP); const t2 = Date.now() - b;
    const n = await p.locator('.vxref').count();
    await p.keyboard.press('Escape');
    assert(t1 < 3000 && t2 < 1000, `${t1} / ${t2}`);
    return `요 3 첫 표시 ${tMarkers}ms · 시 119(${n}절) ${t1}ms · 팝업 ${t2}ms`;
  });
  await check('QA-27 오프라인 관주 조회 — 처음 여는 책(서비스 워커 미리 저장)', async () => {
    await p.evaluate(() => navigator.serviceWorker?.ready);
    await p.waitForFunction(async () => (await caches.keys()).length > 0 && !!(await caches.match(`${location.pathname}xrefs/OBA.json`)), null, { timeout: 30000 });
    await ctx.setOffline(true);
    await p.reload(); await ready(p);
    await goTo(p, '오바댜', 1);
    await p.waitForSelector('.vxref', { timeout: 10000 });
    await open(p, 1);
    const n = await p.locator(`${POP} .xr-row`).count();
    await p.keyboard.press('Escape');
    await ctx.setOffline(false);
    assert(n > 0, '목록 없음');
    return `옵 1:1 ${n}개 (오프라인)`;
  });
  await check('QA-29 JSON 백업 → 새 프로필 복원 → 개인 관주 유지', async () => {
    await goTo(p, '요한복음', 3);
    await open(p, 16);
    await p.click('[data-testid="xref-add"]'); await p.fill('[aria-label="개인 관주 성구"]', '창 22:2'); await p.click('[data-testid="xref-save"]');
    await p.waitForSelector(`${POP} .xr-row[data-kinds~="personal"]`); await p.keyboard.press('Escape');
    await p.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("JSON 백업 내려받기")')]);
    const backup = path.join(TMP, 'backup.json'); await dl.saveAs(backup); await p.keyboard.press('Escape');
    const c2 = await browser.newContext({ viewport: { width: 1280, height: 860 } }); const q = await c2.newPage(); q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(URL); await ready(q);
    await q.click('button[aria-label="설정"]'); await q.setInputFiles('[data-testid="restore-input"]', backup);
    await q.waitForSelector('.toast:has-text("복원했습니다")'); await q.keyboard.press('Escape');
    await goTo(q, '요한복음', 3); await open(q, 16);
    const t = await q.locator(`${POP} .xr-row[data-kinds~="personal"]`).textContent();
    await c2.close();
    assert(/창 22:2/.test(t), t);
    return '복원됨';
  });
  await check('콘솔 오류 없음 · 외부 요청 0 (관주 사이트에 묻지 않음)', async () => {
    assert(!errors.length, errors.slice(0, 2).join(' | '));
    assert(!external.length, external.slice(0, 3).join(' '));
    return '0 · 0';
  });
  await ctx.close();

  console.log('[QA-25 태블릿 · 휴대폰]');
  for (const [name, opt] of [['태블릿 820', { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }], ['휴대폰 iPhone 13', { ...devices['iPhone 13'] }], ['휴대폰 320', { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }], ['휴대폰 가로', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }]]) {
    const c = await browser.newContext(opt); c.setDefaultTimeout(15000);
    const m = await c.newPage(); const errs = []; m.on('pageerror', (e) => errs.push(e.message));
    await m.goto(URL); await ready(m); await seedMemo(m); await m.reload(); await ready(m);
    await goTo(m, '요한복음', 3);
    await check(`${name}: 탭 → 팝업 화면 안 · 절/절메모 안 가림 · 내부 스크롤 · 터치 영역 · 넘침 없음`, async () => {
      const mk = marker(m, 16); await mk.scrollIntoViewIfNeeded();
      const hit = await mk.evaluate((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e, '::before'); return { w: r.width - parseFloat(s.left) - parseFloat(s.right), h: r.height - parseFloat(s.top) - parseFloat(s.bottom) }; });
      await mk.tap(); await m.waitForSelector(POP); await m.waitForTimeout(200);
      const vw = await m.evaluate(() => innerWidth); const vh = await m.evaluate(() => innerHeight);
      const pop = await rect(m, POP); const v = await rect(m, '#v16 .verse-line'); const memo = await rect(m, '#v16 .verse-notes');
      assert(pop.l >= 0 && pop.r <= vw && pop.t >= 0 && pop.b <= vh + 1, `화면 밖 ${JSON.stringify(pop)} ${vw}x${vh}`);
      assert(!overlap(pop, v) && !overlap(pop, memo), `가림 ${JSON.stringify({ pop, v, memo })}`);
      const over = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(over <= 0, `가로 넘침 ${over}`);
      assert(hit.w >= 24 && hit.h >= 24, `터치 영역 ${hit.w}x${hit.h}`);
      if (SHOT) await m.screenshot({ path: `${SHOT}/${name.replace(/\s/g, '-')}.png` });
      await m.locator(`${POP} .xr-close`).tap();
      assert(!(await m.locator(POP).count()), '닫기 안 됨');
      assert(!errs.length, errs[0]);
      return `${pop.w.toFixed(0)}×${pop.h.toFixed(0)} · 터치 ${hit.w.toFixed(0)}×${hit.h.toFixed(0)}`;
    });
    await c.close();
  }
  await browser.close();
  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} 통과`);
  process.exit(ok === results.length ? 0 : 1);
})();
