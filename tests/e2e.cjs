/* 실제 브라우저(Chromium) 검증 + 스크린샷 생성
 * 사용: npm run build && npm run preview  (다른 창)  →  npm run test:e2e
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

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
    results.push({ name, ok: false, detail: e.message.split('\n')[0] });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, name), ...opts });

async function ready(page) {
  await page.waitForSelector('.verse');
  await page.evaluate(() => document.fonts.ready);
}
async function selectText(page, verse, phrase) {
  await page.evaluate(([v, phrase]) => {
    const el = document.querySelector(`[data-vt="${v}"]`);
    const start = el.textContent.indexOf(phrase), end = start + phrase.length;
    if (start < 0) throw new Error('phrase not found');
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
}
/** 연구 노트 편집기에 여러 줄 입력 — 줄마다 Enter 로 새 문단 */
async function typeLines(page, text) {
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (i) await page.keyboard.press('Enter');
    if (lines[i]) await page.keyboard.insertText(lines[i]);
  }
}
const counts = (page) => page.evaluate(() => ({
  ul: document.querySelectorAll('.chapter [data-ul]').length,
  uls: new Set([...document.querySelectorAll('.chapter [data-ul]')].map((e) => e.dataset.ul)).size,
  notes: document.querySelectorAll('.chapter .note').length,
  study: document.querySelectorAll('.study-entry').length,
}));

(async () => {
  const browser = await chromium.launch();
  const external = [];

  // ════════ PC ════════
  console.log('\n[PC 1440×900]');
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await pc.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => !r.url().startsWith(URL.replace(/\/$/, '')) && !r.url().startsWith('data:') && external.push(r.url()));
  await page.goto(URL);
  await ready(page);

  await check('첫 화면에서 본문이 바로 펼쳐짐', async () => {
    const t = await page.locator('[data-vt="1"]').textContent();
    assert(t.includes('태초에'), '본문 없음');
    const title = await page.title();
    assert(title === 'BibleNote 바이블노트', title);
    return `1절: ${t} · 제목 “${title}”`;
  });
  await check('본문 글꼴·크기 (Noto Serif KR, 21px)', async () => {
    const r = await page.evaluate(() => ({
      font: document.fonts.check('21px "Noto Serif KR"'),
      size: getComputedStyle(document.querySelector('.verse-line')).fontSize,
      family: getComputedStyle(document.querySelector('.verse-line')).fontFamily,
    }));
    assert(r.font && r.size === '21px', JSON.stringify(r));
    return `${r.size}, ${r.family.split(',')[0]}`;
  });
  await shot(page, '01-pc-첫화면.png');

  await check('마우스 끌기로 선택 → 밑줄 (기본 빨강)', async () => {
    const box = await page.locator('[data-vt="1"]').boundingBox();
    await page.mouse.move(box.x + 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForSelector('.sel-toolbar');
    await page.click('.sel-toolbar button:has-text("밑줄")');
    const ul = page.locator('[data-vt="1"] .ul').first();
    const color = await ul.evaluate((e) => getComputedStyle(e).textDecorationColor);
    const text = await ul.textContent();
    assert(color.includes('184, 50, 50'), color);
    return `‘${text}’ ${color}`;
  });

  await check('단어 선택 → 밑줄 + 필기, 한글 입력(IME 조합 포함)', async () => {
    await selectText(page, 2, '하나님의 신');
    await shot(page, '02-pc-선택도구.png', { clip: { x: 0, y: 260, width: 1440, height: 340 } });
    await page.click('.sel-toolbar button:has-text("밑줄 + 필기")');
    await page.waitForSelector('[data-verse="2"] .note textarea:focus');
    const cdp = await pc.newCDPSession(page);
    for (const c of ['ㄹ', '루', '루ㅇ', '루아']) await cdp.send('Input.imeSetComposition', { text: c, selectionStart: c.length, selectionEnd: c.length });
    await cdp.send('Input.insertText', { text: '루아' });
    await page.keyboard.insertText('흐(רוּחַ) — 바람, 숨, 영. 혼돈 위에 머무시는 하나님의 임재.');
    const v = await page.locator('[data-verse="2"] .note textarea').inputValue();
    assert(v.startsWith('루아흐(רוּחַ)'), v);
    await page.locator('body').click({ position: { x: 1000, y: 880 } });
    return v;
  });

  await check('한 절에 여러 노트 · 여러 줄 · 들여쓰기', async () => {
    for (const text of [
      ['개역개정은 ‘하나님의 영’으로 옮김.'],
      ['혼돈(토후)과 공허(보후)', '\t1–3일: 형태를 만드심', '\t4–6일: 채우심'],
    ]) {
      await page.click('[data-verse="2"] .vnum');
      await page.click('.mini-pop button:has-text("필기 쓰기")');
      await page.waitForSelector('[data-verse="2"] .note textarea:focus');
      for (const [i, line] of text.entries()) {
        if (i) await page.keyboard.press('Enter');
        if (line.startsWith('\t')) await page.keyboard.press('Tab');
        await page.keyboard.insertText(line.replace('\t', ''));
      }
      await page.locator('body').click({ position: { x: 1000, y: 880 } });
    }
    const vals = await page.locator('[data-verse="2"] .note textarea').evaluateAll((els) => els.map((e) => e.value));
    assert(vals.length === 3, `노트 ${vals.length}개`);
    assert(vals[2] === '혼돈(토후)과 공허(보후)\n\u30001–3일: 형태를 만드심\n\u30004–6일: 채우심', JSON.stringify(vals[2]));
    return `2절 노트 ${vals.length}개`;
  });

  await check('펜 색 변경(밑줄 파랑 · 글씨 초록) 및 절 전체 밑줄', async () => {
    await page.click('button[aria-label="펜 선택"]');
    await page.click('.pen-pop [aria-label="밑줄 색"] [aria-label="파랑"]');
    await page.click('.pen-pop [aria-label="필기 글씨 색"] [aria-label="초록"]');
    await page.keyboard.press('Escape');
    await page.locator('#v27').scrollIntoViewIfNeeded();
    await page.click('[data-verse="27"] .vnum');
    await page.click('.mini-pop button:has-text("절 전체 밑줄")');
    await page.click('[data-verse="27"] .vnum');
    await page.click('.mini-pop button:has-text("필기 쓰기")');
    await page.keyboard.insertText('형상(첼렘)·모양(데무트) — 관계와 사명으로서의 하나님의 형상');
    await page.locator('body').click({ position: { x: 1000, y: 880 } });
    const ulc = await page.locator('[data-vt="27"] .ul').evaluate((e) => getComputedStyle(e).textDecorationColor);
    const nc = await page.locator('[data-verse="27"] .note').evaluate((e) => getComputedStyle(e).color);
    assert(ulc.includes('48, 94, 168') && nc.includes('52, 115, 77'), `${ulc} / ${nc}`);
    return `밑줄 ${ulc}, 글씨 ${nc}`;
  });

  await check('밑줄 없이 선택 → 필기만', async () => {
    await selectText(page, 31, '심히 좋았더라');
    await page.click('.sel-toolbar button:has-text("필기만")');
    await page.keyboard.insertText('“좋았더라”(토브)가 일곱 번째에 “심히”로 절정에 이른다.');
    await page.locator('body').click({ position: { x: 1000, y: 880 } });
    const ul = await page.locator('[data-vt="31"] .ul').count();
    assert(ul === 0, '밑줄이 생김');
    return '31절 노트 1개, 밑줄 0개';
  });

  await check('기존 밑줄 수정(색)·삭제', async () => {
    await page.locator('#v1').scrollIntoViewIfNeeded();
    await page.click('[data-vt="1"] .ul');
    await page.click('.mini-pop [aria-label="검정"]');
    const c = await page.locator('[data-vt="1"] .ul').evaluate((e) => getComputedStyle(e).textDecorationColor);
    assert(c.includes('51, 51, 51'), c);
    await page.click('.mini-pop button:has-text("밑줄 지우기")');
    assert((await page.locator('[data-vt="1"] .ul').count()) === 0, '삭제 실패');
    // 다시 그어 둔다 (스크린샷용)
    await selectText(page, 1, '하나님이 천지를 창조하시니라');
    await page.click('.sel-toolbar button:has-text("밑줄")');
    return '색 변경 → 삭제 → 다시 긋기';
  });

  await check('노트 많으면 접기·펼치기', async () => {
    await page.locator('#v2').scrollIntoViewIfNeeded();
    await page.click('[data-verse="2"] .notes-toggle');
    assert((await page.locator('[data-verse="2"] .note').count()) === 0, '접히지 않음');
    await page.click('[data-verse="2"] .notes-toggle');
    assert((await page.locator('[data-verse="2"] .note').count()) === 3, '펼쳐지지 않음');
    return '3개 → 접힘 → 3개';
  });

  await check('연구 노트 작성 (제목 자유, 제안 제목 사용)', async () => {
    if (!(await page.locator('.study').count())) await page.click('button[aria-label="연구 노트"]'); // 읽기 모드 연구 노트 패널은 기본으로 닫혀 있다
    await page.click('.chip:has-text("문학적 구조")');
    await page.waitForSelector('.study-body:focus');
    await typeLines(page, 'A  1–2절   서론: 혼돈·공허·흑암\nB  3–13절  형태를 만드심 (빛 · 궁창 · 뭍과 식물)\nB′ 14–31절 채우심 (광명 · 새와 물고기 · 짐승과 사람)\n\n“저녁이 되며 아침이 되니” 여섯 번 반복되는 후렴이 단락을 나눈다.');
    await page.click('.study-add .link-btn');
    await page.keyboard.insertText('창조 언약의 질서');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.study-body:focus');
    await typeLines(page, '말씀 → 이루어짐 → 이름 붙이심 → 보시기에 좋음.\n창조는 혼돈을 몰아내는 ‘구별’의 연속이다.');
    await page.click('.chip:has-text("개인 묵상")');
    await page.waitForSelector('.study-body:focus');
    await page.keyboard.insertText('내 안의 혼돈과 공허 위에도 하나님의 영이 머무신다. 오늘 하루 ‘빛이 있으라’는 말씀을 붙든다.');
    await page.locator('.chapter').click({ position: { x: 5, y: 5 } });
    assert((await counts(page)).study === 3, '연구 노트 수');
    const body = await page.locator('.study-entry:has(input[value="창조 언약의 질서"]) .study-body').innerText();
    assert(body.startsWith('말씀'), `제목 Enter 가 본문에 줄바꿈을 남김: ${JSON.stringify(body.slice(0, 5))}`);
    return '3개';
  });

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await shot(page, '03-pc-필기와-연구노트.png');

  await check('새로고침 후 자료 유지', async () => {
    const before = await counts(page);
    await page.waitForTimeout(500);
    await page.reload();
    await ready(page);
    const after = await counts(page);
    assert(JSON.stringify(before) === JSON.stringify(after), `${JSON.stringify(before)} ≠ ${JSON.stringify(after)}`);
    return JSON.stringify(after);
  });

  await check('마지막 장·스크롤 위치 복원', async () => {
    await page.locator('#v20').evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 60));
    await page.waitForTimeout(800);
    const y = await page.evaluate(() => scrollY);
    await page.reload();
    await ready(page);
    await page.waitForTimeout(500);
    const y2 = await page.evaluate(() => scrollY);
    assert(Math.abs(y - y2) < 4, `${y} → ${y2}`);
    return `scrollY ${y} → ${y2}`;
  });
  await shot(page, '04-pc-스크롤-복원(20절).png');

  await check('개역한글 66권 1,189장 목차·출처 표시', async () => {
    const idx = await page.evaluate(() => fetch('bible/krv/index.json').then((r) => r.json()));
    const chapters = idx.books.reduce((n, b) => n + b.chapters.length, 0);
    assert(idx.books.length === 66 && chapters === 1189, `${idx.books.length}권 ${chapters}장`);
    const head = await page.locator('.ch-notice').textContent();
    assert(head === '성경전서 개역한글판 © 대한성서공회 1961', head);
    return `${idx.books.length}권 ${chapters}장 ${idx.verification.verses}절 · “${head}”`;
  });

  await check('장 이동 및 다른 장 기억 (권 경계 포함)', async () => {
    await page.click('button[aria-label="다음 장"]');
    await page.waitForSelector('[data-vt="1"]:has-text("천지와 만물이 다 이루니라")');
    await page.reload();
    await ready(page);
    const t = await page.locator('.tb-title').textContent();
    assert(t.includes('창세기 2장'), t);
    await page.click('button[aria-label="이전 장"]');
    await page.waitForSelector('[data-vt="1"]:has-text("태초에")');
    assert(await page.locator('button[aria-label="이전 장"]').isDisabled(), '창세기 1장 앞으로 이동 가능');
    // 권 선택기로 계시록 22장 (마지막 장)
    await page.click('.tb-title');
    await page.click('.picker-back');
    await page.click('.picker-book:has-text("요한계시록")');
    await page.click('.picker-ch:text-is("22")');
    await page.waitForSelector('text=주 예수의 은혜가 모든 자들에게 있을찌어다 아멘');
    assert(await page.locator('button[aria-label="다음 장"]').isDisabled(), '마지막 장 뒤로 이동 가능');
    // 말라기 4장 → 다음 장 = 마태복음 1장 (구약→신약)
    await page.click('.tb-title');
    await page.click('.picker-back');
    await page.click('.picker-book:has-text("말라기")');
    await page.click('.picker-ch:text-is("4")');
    await page.click('button[aria-label="다음 장"]');
    await page.waitForSelector('.tb-title:has-text("마태복음 1장")');
    return '창 1 ↔ 창 2 · 계 22(끝) · 말 4 → 마 1';
  });

  await check('시편 표제·(없음) 표기·1961 맞춤법 그대로 표시', async () => {
    await page.click('.tb-title');
    await page.click('.picker-back');
    await page.click('.picker-book:has-text("시편")');
    await page.click('.picker-ch:text-is("23")');
    await page.waitForSelector('.superscription');
    const sup = await page.locator('.superscription').textContent();
    const v4 = await page.locator('[data-vt="4"]').textContent();
    assert(sup === '다윗의 시' && v4.includes('다닐찌라도'), `${sup} / ${v4}`);
    await page.click('.tb-title');
    await page.click('.picker-back');
    await page.click('.picker-book:has-text("마태복음")');
    await page.click('.picker-ch:text-is("17")');
    const v21 = await page.locator('[data-vt="21"]').textContent();
    assert(v21 === '(없음)', v21);
    await page.locator('#v1').scrollIntoViewIfNeeded();
    await shot(page, '15-pc-시편23편.png');
    await page.click('.tb-title');
    await page.click('.picker-back');
    await page.click('.picker-book:has-text("창세기")');
    await page.click('.picker-ch:text-is("1")');
    await page.waitForSelector('[data-vt="1"]:has-text("태초에")');
    return `시 23 표제 “${sup}”, 4절 “다닐찌라도”, 마 17:21 “(없음)”`;
  });

  await check('본문 크기·줄 간격 조절', async () => {
    await page.click('button[aria-label="설정"]');
    await page.locator('.slider input').first().fill('24');
    const fs_ = await page.locator('.verse-line').first().evaluate((e) => getComputedStyle(e).fontSize);
    const nfs = await page.locator('.note').first().evaluate((e) => getComputedStyle(e).fontSize);
    await page.locator('.slider input').first().fill('21');
    const nfs21 = await page.locator('.note').first().evaluate((e) => getComputedStyle(e).fontSize);
    assert(fs_ === '24px', fs_);
    return `본문 24px → 필기 ${nfs} / 기본 필기 ${nfs21}`;
  });

  let backupPath;
  await check('JSON 백업 내려받기', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("JSON 백업 내려받기")')]);
    backupPath = path.join(TMP, 'backup.json');
    assert(/^BibleNote_전체백업_\d{8}_\d{6}\.json$/.test(dl.suggestedFilename()), `파일명: ${dl.suggestedFilename()}`);
    await dl.saveAs(backupPath);
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert(b.format === 'bible-study-notes-backup' && b.schemaVersion === 1, '형식');
    const n = b.data.notes[0];
    assert(n.translationId && n.book && n.chapter && n.verse && n.createdAt && n.updatedAt && n.color, '필드 누락');
    return `${path.basename(backupPath)} (${JSON.stringify(b.counts)})`;
  });
  await page.keyboard.press('Escape');

  // ── 인쇄 ──
  await check('출력 대화상자·쪽 미리보기', async () => {
    await page.click('button[aria-label="출력"]'); await page.selectOption('[aria-label="출력 디자인"]', 'classic');
    await page.waitForSelector('.pp-sheet');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    const pages = await page.locator('.pp-sheet').count();
    await shot(page, '05-pc-출력-미리보기-A4.png');
    await page.click('.seg button:has-text("A5")');
    await page.waitForTimeout(400);
    const pagesA5 = await page.locator('.pp-sheet').count();
    await shot(page, '06-pc-출력-미리보기-A5.png');
    await page.click('.seg button:has-text("A4")');
    return `A4 ${pages}쪽, A5 ${pagesA5}쪽`;
  });

  async function printPdf(paper, mutate) {
    if (mutate) await mutate();
    await page.waitForTimeout(200);
    const file = path.join(TMP, `print-${paper}.pdf`);
    await page.emulateMedia({ media: 'print' });
    const layout = await page.evaluate(() => {
      const root = document.querySelector('#print-root .pd');
      const blocks = [...root.querySelectorAll('.pd-head, .pd-line, .pd-note, .pd-study h3, .pd-study p')].map((e) => e.getBoundingClientRect());
      let overlaps = 0;
      for (let i = 1; i < blocks.length; i++) if (blocks[i].top < blocks[i - 1].bottom - 0.5) overlaps++;
      const wide = [...root.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > root.getBoundingClientRect().right + 1).length;
      const appHidden = getComputedStyle(document.getElementById('root')).display === 'none';
      const ulColor = getComputedStyle(root.querySelector('.pd-ul')).textDecorationColor;
      return { overlaps, wide, appHidden, ulColor, verses: root.querySelectorAll('.pd-verse').length };
    });
    await page.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: 'screen' });
    const info = execFileSync('pdfinfo', [file]).toString();
    const pages = Number(/Pages:\s+(\d+)/.exec(info)[1]);
    const size = /Page size:\s+(.+)/.exec(info)[1];
    const text = execFileSync('pdftotext', ['-layout', file, '-']).toString();
    execFileSync('pdftoppm', ['-png', '-r', '110', file, path.join(TMP, `print-${paper}`)]);
    return { file, pages, size, text, ...layout };
  }

  await check('인쇄(PDF) A4 — 메뉴 제거·색 유지·겹침/넘침 없음', async () => {
    const r = await printPdf('A4');
    assert(r.appHidden, '앱 화면이 인쇄됨');
    assert(r.overlaps === 0 && r.wide === 0, `겹침 ${r.overlaps}, 넘침 ${r.wide}`);
    // 밑줄 색은 펜 색 그대로 인쇄된다 (앞 시험에서 고친 ‘검정’ 이 마지막 밑줄 색으로 기억되어 다시 그은 밑줄에 쓰인다)
    assert(['184, 50, 50', '48, 94, 168', '51, 51, 51'].some((c) => r.ulColor.includes(c)), r.ulColor);
    assert(r.text.includes('창조하시니라') && r.text.includes('여섯째 날이니라') && r.text.includes('루아흐'), '본문/필기 누락');
    assert(!r.text.includes('인쇄 · PDF 저장'), '편집 도구가 인쇄됨');
    return `${r.pages}쪽, ${r.size}, 절 ${r.verses}개`;
  });
  await check('인쇄(PDF) A5 · 절 범위(1–13절) · 연구 노트 제외', async () => {
    const r = await printPdf('A5', async () => {
      await page.click('.seg button:has-text("A5")');
      await page.click('text=절 범위');
      await page.selectOption('select[aria-label="끝 절"]', '13');
      await page.click('label:has-text("연구 노트") input');
    });
    assert(r.overlaps === 0 && r.wide === 0, `겹침 ${r.overlaps}, 넘침 ${r.wide}`);
    assert(r.verses === 13 && !r.text.includes('문학적 구조'), `절 ${r.verses}`);
    return `${r.pages}쪽, ${r.size}, 절 ${r.verses}개`;
  });
  await page.click('.seg button:has-text("A4")');
  await page.click('text=이 장 전체');
  await page.click('label:has-text("연구 노트") input');
  await page.keyboard.press('Escape');

  await check('오프라인 작동 (서비스 워커)', async () => {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
      await page.reload();
      await ready(page);
    }
    await pc.setOffline(true);
    await page.reload();
    await ready(page);
    const ok = await page.evaluate(() => document.fonts.check('21px "Noto Serif KR"') && !!document.querySelector('.note'));
    await page.click('.tb-title');
    await page.click('.picker-back');
    await page.click('.picker-book:has-text("요한복음")');
    await page.click('.picker-ch:text-is("3")');
    await page.waitForSelector('[data-vt="16"]:has-text("하나님이 세상을 이처럼 사랑하사")');
    await page.click('.tb-title');
    await page.click('.picker-back');
    await page.click('.picker-book:has-text("창세기")');
    await page.click('.picker-ch:text-is("1")');
    await page.waitForSelector('[data-vt="1"]:has-text("태초에")');
    await pc.setOffline(false);
    assert(ok, '오프라인 글꼴/노트');
    return '네트워크 차단 상태에서 본문·글꼴·필기·다른 권(요 3장) 이동 정상';
  });

  await check('무해성 — 외부 요청 없음, 자체 저장소만 사용', async () => {
    const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
    const ls = await page.evaluate(() => localStorage.length);
    assert(external.length === 0, `외부 요청: ${external.slice(0, 3).join(', ')}`);
    assert(dbs.length === 1 && dbs[0] === 'bible-study-notes', JSON.stringify(dbs));
    return `IndexedDB: ${dbs.join(', ')} · localStorage ${ls}개 · 외부 요청 0건`;
  });
  await check('콘솔 오류 없음', async () => {
    assert(errors.length === 0, errors.join(' | '));
  });

  // ════════ 복원 (새 기기 가정) ════════
  console.log('\n[새 브라우저 프로필에서 복원]');
  const fresh = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const fp = await fresh.newPage();
  await fp.goto(URL);
  await ready(fp);
  await check('빈 상태 확인 후 백업 복원', async () => {
    const before = await counts(fp);
    assert(before.notes === 0, '빈 상태 아님');
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', backupPath);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    const toast = await fp.locator('.toast').textContent();
    await fp.keyboard.press('Escape');
    if (!(await fp.locator('.study').count())) await fp.click('button[aria-label="연구 노트"]'); // 읽기 모드 연구 노트 패널은 기본으로 닫혀 있다
    await fp.waitForSelector('.study');
    const after = await counts(fp);
    assert(after.notes >= 5 && after.study === 3, JSON.stringify(after));
    // 같은 파일을 다시 복원해도 중복되지 않음
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', backupPath);
    await fp.waitForSelector('.toast:has-text("유지")');
    await fp.keyboard.press('Escape');
    const again = await counts(fp);
    assert(JSON.stringify(after) === JSON.stringify(again), '중복 생성됨');
    return `${toast.trim()} → ${JSON.stringify(after)}`;
  });
  await check('잘못된 파일 복원 거부', async () => {
    const bad = path.join(TMP, 'bad.json');
    fs.writeFileSync(bad, '{"hello":1}');
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', bad);
    await fp.waitForSelector('.toast:has-text("백업 파일이 아닙니다")');
    await fp.keyboard.press('Escape');
  });
  await check('시제품 샘플 본문(krv-sample) 필기 → 개역한글로 자동 이전', async () => {
    const legacy = await fp.evaluate(async () => {
      const db = await new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => res(r.result); });
      const t = new Date('2026-11-01').toISOString();
      const base = { translationId: 'krv-sample', book: 'GEN', chapter: 1, chapterKey: 'krv-sample:GEN:1', createdAt: t, updatedAt: t };
      const tx = db.transaction(['underlines', 'notes'], 'readwrite');
      // 샘플 본문 기준 위치(일부러 어긋난 위치) + 원문
      tx.objectStore('underlines').put({ ...base, id: 'legacy-ul', verse: 21, start: 3, end: 8, quote: '날개 있는 모든 새를', color: '#305EA8' });
      tx.objectStore('notes').put({ ...base, id: 'legacy-note', verse: 21, underlineId: 'legacy-ul', text: '옛 샘플 본문에서 쓴 필기', color: '#305EA8', order: 0 });
      await new Promise((res) => (tx.oncomplete = res));
      db.close();
      return true;
    });
    await fp.reload();
    await ready(fp);
    await fp.locator('#v21').scrollIntoViewIfNeeded();
    const ul = await fp.locator('[data-vt="21"] .ul').textContent();
    const note = await fp.locator('[data-note="legacy-note"] textarea').inputValue();
    assert(legacy && ul === '날개 있는 모든 새를' && note.includes('옛 샘플'), `${ul} / ${note}`);
    return `밑줄 위치 재계산 → ‘${ul}’, 필기 유지`;
  });
  const backupFile = backupPath;
  await fresh.close();

  // ════════ 모바일 ════════
  console.log('\n[모바일 iPhone 13]');
  const mob = await browser.newContext({ ...devices['iPhone 13'] });
  const mp = await mob.newPage();
  await mp.goto(URL);
  await ready(mp);
  await shot(mp, '07-모바일-첫화면.png');
  await mp.click('button[aria-label="설정"]');
  await mp.setInputFiles('[data-testid="restore-input"]', backupFile);
  await mp.waitForSelector('.toast');
  await mp.keyboard.press('Escape');
  await mp.click('.modal-backdrop', { position: { x: 5, y: 300 } }).catch(() => {});

  await check('모바일 가독성 (가로 넘침 없음, 본문 21px)', async () => {
    const r = await mp.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      fs: getComputedStyle(document.querySelector('.verse-line')).fontSize,
      tools: [...document.querySelectorAll('.topbar button')].every((b) => b.getBoundingClientRect().right <= innerWidth),
    }));
    assert(r.overflow <= 0 && r.tools, JSON.stringify(r));
    return `가로 넘침 ${r.overflow}px, 본문 ${r.fs}`;
  });
  await mp.evaluate(() => window.scrollTo(0, 0));
  await mp.waitForTimeout(300);
  await shot(mp, '08-모바일-필기.png');

  await check('모바일 터치: 절 번호 탭 → 필기', async () => {
    await mp.locator('#v3').scrollIntoViewIfNeeded();
    await mp.tap('[data-verse="3"] .vnum');
    await mp.tap('.mini-pop button:has-text("필기 쓰기")');
    await mp.waitForSelector('[data-verse="3"] .note textarea:focus');
    await mp.keyboard.insertText('첫 창조의 말씀은 ‘빛’ — 어둠을 이기는 말씀의 능력');
    await mp.waitForTimeout(300);
    await shot(mp, '09-모바일-필기-입력중.png');
    await mp.tap('.ch-head');
    return await mp.locator('[data-verse="3"] .note textarea').inputValue();
  });
  await check('모바일 선택 도구 (선택 영역 아래 배치)', async () => {
    await selectText(mp, 4, '빛과 어두움을 나누사');
    const below = await mp.locator('.sel-toolbar').evaluate((e) => e.classList.contains('below'));
    await shot(mp, '10-모바일-선택도구.png');
    await mp.tap('.sel-toolbar button:has-text("밑줄")');
    assert(below, '위에 배치됨');
    return '밑줄 생성';
  });
  await check('모바일 연구 노트 패널 열기', async () => {
    await mp.tap('button[aria-label="연구 노트"]');
    await mp.waitForSelector('.study.overlay');
    await mp.waitForTimeout(250);
    await shot(mp, '11-모바일-연구노트.png');
    const n = await mp.locator('.study-entry').count();
    await mp.tap('.study button[aria-label="연구 노트 닫기"]');
    assert(n === 3, `${n}개`);
    return `${n}개`;
  });
  await check('모바일 출력 미리보기', async () => {
    await mp.tap('button[aria-label="출력"]'); await mp.selectOption('[aria-label="출력 디자인"]', 'classic');
    await mp.waitForSelector('.pp-sheet');
    await mp.waitForTimeout(400);
    await shot(mp, '12-모바일-출력.png');
    await mp.tap('.pdlg-title button');
  });
  await mob.close();

  // ════════ 태블릿 ════════
  console.log('\n[태블릿 iPad 가로]');
  const tab = await browser.newContext({ ...devices['iPad (gen 7) landscape'] });
  const tp = await tab.newPage();
  await tp.goto(URL);
  await ready(tp);
  await tp.click('button[aria-label="설정"]');
  await tp.setInputFiles('[data-testid="restore-input"]', backupFile);
  await tp.waitForSelector('.toast');
  await tp.keyboard.press('Escape');
  await check('태블릿: 본문 오른쪽 연구 노트 패널', async () => {
    if (!(await tp.locator('.study').count())) await tp.click('button[aria-label="연구 노트"]'); // 읽기 모드 연구 노트 패널은 기본으로 닫혀 있다
    await tp.waitForSelector('.study');
    const r = await tp.evaluate(() => {
      const a = document.querySelector('.chapter').getBoundingClientRect();
      const s = document.querySelector('.study').getBoundingClientRect();
      return { side: s.left >= a.right, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    assert(r.side && r.overflow <= 0, JSON.stringify(r));
    return '나란히 배치';
  });
  await tp.waitForTimeout(300);
  await shot(tp, '13-태블릿-가로.png');
  await tab.close();

  await browser.close();

  // 인쇄 결과 이미지 정리
  for (const f of fs.readdirSync(TMP).filter((f) => /^print-A[45]-\d+\.png$/.test(f))) {
    const [, paper, n] = /print-(A[45])-(\d+)/.exec(f);
    fs.copyFileSync(path.join(TMP, f), path.join(OUT, `14-인쇄-${paper}-${Number(n)}쪽.png`));
  }
  for (const p of ['A4', 'A5']) fs.copyFileSync(path.join(TMP, `print-${p}.pdf`), path.join(OUT, `인쇄-${p}.pdf`));

  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, 'test-results.json'), JSON.stringify(results, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} 통과`);
  process.exit(failed.length ? 1 : 0);
})();
