/* Connected Knowledge Phase 1 — 실제 브라우저 검증 (합성 자료, 격리된 프로필)
 * 위키 링크([[) · 제목을 바꿔도 유지 · 역링크 · 관련 기록 패널 · 대상 삭제 · 오프라인 · 백업/복원 · Markdown 왕복 · data-bn 검증
 * 사용: npm run build && npx vite preview --port 4173 (다른 창) → node tests/knowledge.cjs
 */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output/knowledge');
fs.mkdirSync(TMP, { recursive: true });
const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    results.push({ name, ok: false });
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('knowledge.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    console.log(`  ✗ ${name} — ${e.message.split('\n').slice(0, 6).join(' ⏎ ').slice(0, 900)}${at ? ` (knowledge.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const NOW = '2026-12-01T00:00:00.000Z';
const A = 'kn-aaa', B = 'kn-bbb', C = 'kn-ccc', D = 'kn-ddd';
const lnk = (id, t) => `<a data-bn="study/${id}">${t}</a>`;

const store = (p, s) => p.evaluate((s) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }), s);
const put = (p, recs) => p.evaluate((recs) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => { r.result.close(); res(); }; }; }), recs);
const del = (p, id) => p.evaluate((id) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); tx.objectStore('studyNotes').delete(id); tx.oncomplete = () => { r.result.close(); res(); }; }; }), id);
const note = (id, title, extra = {}) => ({ id, translationId: 'krv', book: 'JHN', chapter: 1, chapterKey: 'krv:JHN:1', createdAt: NOW, updatedAt: NOW, title, body: `${title} 본문`, rich: `<p dir="auto">${title} 본문</p>`, order: 0, refs: [{ book: 'JHN', chapter: 1, verse: 1 }], ...extra });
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
const relRow = (p, k) => p.locator(`[data-testid="related-records"] .rx-related-row[data-kind="${k}"]`);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => void d.accept());
  await page.goto(URL);
  await ready(page);
  await goJohn1(page);
  const seed = [
    note(A, '로고스 개관', { rich: `<p dir="auto">서론 ${lnk(B, '말씀의 기원')} 과 ${lnk(D, '지운 노트')} 참고.</p>` }),
    note(B, '말씀의 기원', { order: 1 }),
    note(C, '요 1:1 헬라어', { order: 2 }),
    note(D, '곧 지울 노트', { order: 3 }),
  ];
  await put(page, seed);
  await restart(page);

  await check('역링크 · 같은 구절: B 를 열면 “이 노트를 가리키는 기록” 에 A, 같은 구절에 A·C·D', async () => {
    await openNote(page, B);
    const back = await relRow(page, 'back').locator('button.rx-link').allTextContents();
    assert(back.length === 1 && back[0] === '로고스 개관', JSON.stringify(back));
    const verse = (await relRow(page, 'verse').locator('button.rx-link').allTextContents()).sort();
    assert(verse.join() === ['곧 지울 노트', '로고스 개관', '요 1:1 헬라어'].sort().join(), verse.join());
    return `back=${back} verse=${verse.length}`;
  });

  await check('A 열기: 가리키는 기록 2개(), 편집기에 링크가 보임', async () => {
    await openNote(page, A);
    const out = await relRow(page, 'out').locator('button.rx-link').allTextContents();
    assert(out.length === 2 && out.includes('말씀의 기원') && out.includes('곧 지울 노트'), JSON.stringify(out));
    const n = await page.locator('.rx-editor .study-body a[data-bn]').count();
    assert(n === 2, `편집기 링크 ${n} (잘못된 값은 링크 아님)`);
    return '2 링크';
  });

  await check('제목을 바꿔도 링크 유지: B 이름 변경 후 A 의 링크는 같은 B 를 열고, 패널에는 새 제목', async () => {
    const b = (await store(page, 'studyNotes')).find((x) => x.id === B);
    await put(page, [{ ...b, title: '말씀의 기원(개정)', updatedAt: '2026-12-02T00:00:00.000Z' }]);
    await restart(page);
    await openNote(page, A);
    const out = await relRow(page, 'out').locator('button.rx-link').allTextContents();
    assert(out.includes('말씀의 기원(개정)'), JSON.stringify(out));
    const a = (await store(page, 'studyNotes')).find((x) => x.id === A);
    assert(a.rich.includes(`data-bn="study/${B}"`), 'A 본문 링크 주소 유지');
    await page.locator('.rx-editor .study-body a[data-bn]').first().click();
    await page.waitForSelector(`.rx-editor[data-rx-editor="${B}"]`);
    return '새 제목 표시 · 클릭으로 같은 노트 열림';
  });

  await check('[[ 자동완성: C 에서 [[ 입력 → 후보 → Enter → 영구 주소 링크 삽입 · B 에 역링크 2', async () => {
    await openNote(page, C);
    await page.click('.rx-editor .study-body');
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText('보라 [[');
    await page.keyboard.insertText('말씀');
    await page.waitForSelector('.wiki-suggest button');
    const opts = await page.locator('.wiki-suggest button').allInnerTexts();
    assert(opts.length === 1 && opts[0] === '말씀의 기원(개정)', JSON.stringify(opts));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const c = (await store(page, 'studyNotes')).find((x) => x.id === C);
    assert(c.rich.includes(`<a data-bn="study/${B}">말씀의 기원(개정)</a>`), c.rich);
    assert(!c.rich.includes('[[') && c.body.includes('보라 말씀의 기원(개정)'), c.body);
    await openNote(page, B);
    const back = (await relRow(page, 'back').locator('button.rx-link').allTextContents()).sort();
    assert(back.join() === ['로고스 개관', '요 1:1 헬라어'].sort().join(), back.join());
    return '링크 삽입 · 역링크 2';
  });

  await check('[[ 에서 Esc 는 글자를 그대로 두고 후보만 닫는다', async () => {
    await openNote(page, C);
    await page.click('.rx-editor .study-body');
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText(' [[말');
    await page.waitForSelector('.wiki-suggest');
    await page.keyboard.press('Escape');
    assert((await page.locator('.wiki-suggest').count()) === 0 || !(await page.locator('.wiki-suggest').isVisible()), '후보 닫힘');
    await page.waitForTimeout(600);
    const c = (await store(page, 'studyNotes')).find((x) => x.id === C);
    assert(c.body.includes('[[말'), c.body);
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
    await page.waitForTimeout(500);
  });

  await check('대상 삭제: D 를 지워도 A 의 본문 링크 글자·주소는 그대로, 패널은 끊어진 링크로 표시', async () => {
    const before = (await store(page, 'studyNotes')).find((x) => x.id === A).rich;
    await del(page, D);
    await restart(page);
    await openNote(page, A);
    const after = (await store(page, 'studyNotes')).find((x) => x.id === A).rich;
    assert(before === after && after.includes('지운 노트'), '본문 변경됨');
    const broken = relRow(page, 'out').locator('button.broken');
    assert((await broken.count()) === 1 && (await broken.textContent()).includes('지운 노트') && (await broken.isDisabled()), '끊어진 표시');
    await page.locator('.rx-editor .study-body a[data-bn]').nth(1).click();
    await page.waitForTimeout(300);
    assert((await page.locator(`.rx-editor[data-rx-editor="${A}"]`).count()) === 1, '없는 대상 클릭은 아무 일도 없다');
    return '글자 보존 · 끊김 표시';
  });

  await check('data-bn 검증: 저장 정제 — 잘못된 주소·href 주입은 글자만, bn: 주소는 data-bn 으로', async () => {
    const out = await page.evaluate(async () => {
      const m = await import(/* @vite-ignore */ new URL('assets/', document.baseURI).href).catch(() => null);
      return m;
    }).catch(() => null);
    // 번들 안의 함수를 직접 부를 수 없으므로, 화면을 통한 경로로 검증: 위험한 값이 든 노트를 심어 열고 다시 저장되게 한다
    const evil = note('kn-evil', '정제 시험', {
      rich: '<p dir="auto"><a data-bn="javascript:alert(1)" href="javascript:alert(1)">J</a><a data-bn="study/ok-1" href="https://evil.example" onclick="x()" style="color:red">K</a><a href="bn:study/ok-2">L</a><a data-bn="study/a/b">M</a> 끝</p>',
    });
    await put(page, [evil]);
    await restart(page);
    await openNote(page, 'kn-evil');
    await page.click('.rx-editor .study-body');
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText('!');
    await page.waitForTimeout(700);
    const e = (await store(page, 'studyNotes')).find((x) => x.id === 'kn-evil').rich;
    assert(/<a data-bn="study\/ok-1">K<\/a>/.test(e) && /<a data-bn="study\/ok-2">L<\/a>/.test(e), e);
    assert(!/javascript:|evil\.example|onclick|style=|study\/a\/b/.test(e) && e.includes('J') && e.includes('M'), e);
    return e.slice(0, 160);
  });

  await check('백업 · 복원: JSON 백업 → 새 프로필 복원 → 링크 주소·글자·역링크 동일', async () => {
    const orig = (await store(page, 'studyNotes')).filter((x) => x.id === A || x.id === C).sort((a, b) => a.id.localeCompare(b.id));
    await page.getByRole('button', { name: '설정' }).first().click();
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON 백업 내려받기' }).click()]);
    const backup = fs.readFileSync(await d.path());
    await page.keyboard.press('Escape');
    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p2 = await ctx2.newPage();
    p2.on('dialog', (x) => void x.accept());
    await p2.goto(URL);
    await p2.waitForSelector('.verse');
    await p2.getByRole('button', { name: '설정' }).first().click();
    await p2.getByTestId('restore-input').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: backup });
    await p2.getByText(/복원했습니다/).waitFor();
    await p2.keyboard.press('Escape');
    const back = (await store(p2, 'studyNotes')).filter((x) => x.id === A || x.id === C).sort((a, b) => a.id.localeCompare(b.id));
    assert(JSON.stringify(back.map((x) => x.rich)) === JSON.stringify(orig.map((x) => x.rich)), `본문 링크 달라짐\n${JSON.stringify(orig.map((x) => x.rich))}\n${JSON.stringify(back.map((x) => x.rich))}`);
    assert(back[0].rich.includes(`data-bn="study/${B}"`), '주소');
    await p2.reload();
    await goJohn1(p2);
    await p2.click('.mode-btn[data-mode="study"]');
    await p2.waitForSelector('.rx-item');
    await openNote(p2, B);
    const bl = (await relRow(p2, 'back').locator('button.rx-link').allTextContents()).sort();
    assert(bl.join() === ['로고스 개관', '요 1:1 헬라어'].sort().join(), bl.join());
    // 같은 백업을 같은 기기에 다시 복원해도 중복·손실 없음
    const n0 = (await store(p2, 'studyNotes')).length;
    await p2.getByRole('button', { name: '설정' }).first().click();
    await p2.getByTestId('restore-input').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: backup });
    await p2.getByText(/복원했습니다/).waitFor();
    assert((await store(p2, 'studyNotes')).length === n0, '재복원 중복');
    await ctx2.close();
    return `노트 ${n0}개 · 재복원 중복 0`;
  });

  await check('오프라인: 네트워크를 끊어도 [[ 링크 삽입 · 클릭 열기 · 역링크가 그대로 동작', async () => {
    await ctx.setOffline(true);
    await openNote(page, C);
    await page.click('.rx-editor .study-body');
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText(' [[로고');
    await page.waitForSelector('.wiki-suggest button');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const c = (await store(page, 'studyNotes')).find((x) => x.id === C);
    assert(c.rich.includes(`<a data-bn="study/${A}">로고스 개관</a>`), c.rich);
    await page.locator('.rx-editor .study-body a[data-bn]').last().click();
    await page.waitForSelector(`.rx-editor[data-rx-editor="${A}"]`);
    const back = await relRow(page, 'back').locator('button.rx-link').allTextContents();
    assert(back.includes('요 1:1 헬라어'), JSON.stringify(back));
    await ctx.setOffline(false);
    return '오프라인 삽입 · 열기 · 역링크';
  });

  await check('Markdown 왕복: 아이디어로 가져온 [제목](bn:study/ID) → data-bn 으로 저장 → 내보내면 같은 bn: 주소', async () => {
    // 내보내기: 연구 노트 C(B 로 가는 링크 포함)의 Markdown 미리보기에 영구 주소가 그대로 나온다
    await page.locator('.mode-btn[data-mode="study"]').click();
    await page.locator(`.rx-item[data-rx="${C}"] .rx-item-menu`).click();
    await page.locator('.rx-menu').getByRole('button', { name: 'Markdown 내보내기' }).click();
    const exportDlg = page.getByRole('dialog', { name: 'Markdown 내보내기' });
    const pv = exportDlg.getByLabel('내보낼 Markdown 미리보기');
    await page.waitForFunction(() => /---/.test(document.querySelector('[aria-label="내보낼 Markdown 미리보기"]')?.value ?? ''));
    const out = await pv.inputValue();
    assert(out.includes(`[말씀의 기원(개정)](bn:study/${B})`), out);
    await exportDlg.getByRole('button', { name: '닫기', exact: true }).click();
    // 가져오기: 그 주소가 들어 있는 .md → 링크로 복원 (잘못된 주소는 글자만, 웹 링크는 그대로)
    const md = `# 링크 시험\n\n보라 [말씀의 기원](bn:study/${B}) 그리고 [위험](bn:study/a%20b) 그리고 [웹](https://example.org/x).\n`;
    if (!(await page.locator('.lib.idea').count())) await page.click('[data-ideas-btn]');
    await page.waitForSelector('.lib.idea');
    await page.locator('.lib.idea').getByRole('button', { name: '가져오기', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Markdown 가져오기' });
    await dlg.waitFor();
    await dlg.getByLabel('Markdown 파일').setInputFiles({ name: 'link.md', mimeType: 'text/markdown', buffer: Buffer.from(md) });
    await dlg.locator('.md-draft').first().waitFor();
    await dlg.getByRole('button', { name: '1개 가져오기' }).click();
    await dlg.locator('.md-result').waitFor();
    await page.waitForTimeout(500);
    const ideas = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('idea', 'ideb')); q.onsuccess = () => { const rows = q.result; const bodies = new Map(rows.filter((x) => x.key.startsWith('ideab:')).map((x) => [x.value.id, x.value])); res(rows.filter((x) => x.key.startsWith('idea:')).map((x) => ({ ...x.value, ...(bodies.get(x.value.id) ?? {}) }))); r.result.close(); }; }; }));
    const it = ideas.find((x) => x.title === '링크 시험');
    assert(it, '아이디어 저장');
    const rich = it.rich ?? '';
    assert(rich.includes(`<a data-bn="study/${B}">말씀의 기원</a>`), rich);
    assert(!rich.includes('a%20b') && !/bn:/.test(rich) && rich.includes('위험') && /<a [^>]*href="https:\/\/example\.org\/x"/.test(rich), rich);
    return 'import → data-bn';
  });

  await check('콘솔 오류 없음', async () => { assert(errors.length === 0, errors.slice(0, 3).join(' | ')); });
  await browser.close();
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\nknowledge e2e: ${results.length - bad}/${results.length}`);
  process.exit(bad ? 1 : 0);
})();
