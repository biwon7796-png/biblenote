/* 연구 노트 서식 편집기 — 실제 브라우저(Chromium) 검증 + 스크린샷
 * 사용: npm run build && npm run preview (다른 창) → npm run test:editor
 *       APP_URL=https://…/biblenote/ npm run test:editor  (배포 주소)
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
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('editor.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false, detail: e.message.split('\n')[0] });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (editor.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, name), ...opts });

// 원어 표본 — 모음기호·악센트(칸틸레이션)·다중 악센트·기식부호 포함
const HEB = 'בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים'; // 창 1:1 (니쿠드 + 테아밈)
const GRK = 'Ἐν ἀρχῇ ἦν ὁ λόγος, καὶ ὁ λόγος ἦν πρὸς τὸν θεόν'; // 요 1:1 (다중 악센트·기식부호·이오타 하기)
const MIX = '여호와 יְהוָ֥ה 와 주 κύριος — LORD (출 3:15)';

async function ready(page) {
  await page.waitForSelector('.verse');
  await page.evaluate(() => document.fonts.ready);
}
async function openStudy(page) {
  if (!(await page.locator('.study').count())) await page.click('button[aria-label="연구 노트"]');
  await page.waitForSelector('.study');
}
const entry = (title) => `.study-entry:has(input[value="${title}"])`;
const editorOf = (title) => `${entry(title)} .study-body.ProseMirror`;
async function waitEditor(page, title) {
  await page.waitForSelector(editorOf(title));
}
/** 편집기 안의 문구를 선택 (ProseMirror 가 selectionchange 로 읽음) */
async function selectIn(page, title, phrase, { collapseToEnd = false } = {}) {
  await page.evaluate(([sel, phrase, collapseToEnd]) => {
    const root = document.querySelector(sel);
    root.focus();
    // 서식이 바뀐 곳에서 글자 노드가 나뉘어도 찾을 수 있도록, 문단(블록)마다 이어 붙여 찾는다
    for (const block of root.querySelectorAll('p, h1, h2, h3, li')) {
      const nodes = [];
      const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) nodes.push(n);
      const all = nodes.map((x) => x.data).join('');
      const i = all.indexOf(phrase);
      if (i < 0) continue;
      const at = (off) => {
        let pos = 0;
        for (const x of nodes) {
          if (off <= pos + x.data.length) return [x, off - pos];
          pos += x.data.length;
        }
      };
      const [sN, sO] = at(collapseToEnd ? i + phrase.length : i);
      const [eN, eO] = at(i + phrase.length);
      const r = document.createRange();
      r.setStart(sN, sO);
      r.setEnd(eN, eO);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      return;
    }
    throw new Error(`문구 없음: ${phrase}`);
  }, [editorOf(title), phrase, collapseToEnd]);
  await page.waitForTimeout(80);
}
/** 문구를 감싼 가장 가까운 요소의 정보 */
const wrapInfo = (page, title, phrase, tag) =>
  page.evaluate(([sel, phrase, tag]) => {
    const root = document.querySelector(sel);
    const el = [...root.querySelectorAll(tag)].find((e) => e.textContent.includes(phrase));
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { text: el.textContent, html: el.outerHTML, color: cs.color, bg: cs.backgroundColor, size: cs.fontSize, family: cs.fontFamily, font: el.dataset.font ?? null };
  }, [editorOf(title), phrase, tag]);
/** 저장소(IndexedDB)의 연구 노트 */
const dbStudy = (page) =>
  page.evaluate(() => new Promise((res, rej) => {
    const r = indexedDB.open('bible-study-notes');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const q = r.result.transaction('studyNotes').objectStore('studyNotes').getAll();
      q.onsuccess = () => { res(q.result); r.result.close(); };
    };
  }));
const paragraphsText = (page, title) =>
  page.evaluate((sel) => [...document.querySelector(sel).children].map((b) => b.textContent).join('\n'), editorOf(title));
async function pickSelect(page, label, value) {
  await page.selectOption(`.rt-toolbar select[aria-label="${label}"]`, value);
  await page.waitForTimeout(60);
}
const tb = (label) => `.rt-toolbar button[aria-label="${label}"]`;
/** 상대 휘도·대비 (WCAG) */
const contrast = (page, fgSel, bgSel) =>
  page.evaluate(([fgSel, bgSel]) => {
    const parse = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const fg = lum(parse(getComputedStyle(document.querySelector(fgSel)).color));
    const bg = lum(parse(getComputedStyle(document.querySelector(bgSel)).backgroundColor));
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  }, [fgSel, bgSel]);

(async () => {
  const browser = await chromium.launch();
  const external = [];
  const errors = [];
  const track = (page) => {
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('request', (r) => !r.url().startsWith(URL.replace(/\/$/, '')) && !r.url().startsWith('data:') && !r.url().startsWith('blob:') && external.push(r.url()));
    page.on('dialog', (d) => { errors.push(`dialog: ${d.message()}`); void d.dismiss(); });
  };

  // ════════ PC ════════
  console.log('\n[PC 1440×900 — 연구 노트 편집기]');
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
  await pc.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new globalThis.URL(URL).origin });
  const page = await pc.newPage();
  track(page);
  await page.goto(URL);
  await ready(page);
  const tid = await page.evaluate(async () => (await (await fetch('bible/krv/index.json')).json()).id);

  // ── 1. 기존(일반 텍스트) 노트 무손실 ──
  const LEGACY_BODY = [
    '첫 줄  두 칸 띄움   세 칸',
    '　전각 공백으로 들여쓴 줄',
    '',
    '빈 줄 다음\t탭 문자',
    `히브리어: ${HEB}`,
    `헬라어: ${GRK}`,
    '<script>window.__xss=1</script> & <b>꺾쇠는 글자 그대로</b>',
    '   ',
    '끝 줄 ',
  ].join('\n');
  const LEGACY = {
    id: 'legacy-plain-0001', translationId: tid, book: 'GEN', chapter: 1, chapterKey: `${tid}:GEN:1`,
    createdAt: '2025-03-01T09:00:00.000Z', updatedAt: '2025-03-01T09:00:00.000Z',
    title: '예전 노트', body: LEGACY_BODY, order: -1,
  };
  await check('기존 연구 노트 무손실 불러오기 (보기만 하면 기록도 그대로)', async () => {
    await page.evaluate((rec) => new Promise((res) => {
      const r = indexedDB.open('bible-study-notes');
      r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); tx.objectStore('studyNotes').put(rec); tx.oncomplete = () => { r.result.close(); res(); }; };
    }), LEGACY);
    await page.reload();
    await ready(page);
    await openStudy(page);
    await waitEditor(page, '예전 노트');
    const shown = await paragraphsText(page, '예전 노트');
    assert(shown === LEGACY_BODY, `표시 불일치\n${JSON.stringify(shown)}\n${JSON.stringify(LEGACY_BODY)}`);
    assert(!(await page.evaluate(() => window.__xss)), '스크립트 실행됨');
    assert(!(await page.locator(`${editorOf('예전 노트')} script, ${editorOf('예전 노트')} b`).count()), '꺾쇠 글자가 태그로 해석됨');
    await page.waitForTimeout(700);
    const rec = (await dbStudy(page)).find((r) => r.id === LEGACY.id);
    assert(JSON.stringify(rec) === JSON.stringify(LEGACY), '열어 보기만 했는데 기록이 바뀜');
    return `${LEGACY_BODY.split('\n').length}줄 · 공백·전각 공백·탭·원어·꺾쇠 글자 원문 그대로, 기록 변경 0`;
  });

  // ── 2. 새 노트 + 서식 ──
  const T = '서식 시험';
  await check('새 연구 노트 작성', async () => {
    await page.click('.study-add .link-btn');
    await page.keyboard.insertText(T);
    await page.keyboard.press('Enter');
    await page.waitForSelector(`${editorOf(T)}:focus`);
    for (const [i, line] of ['태초에 하나님이 천지를 창조하시니라', '빛이 있으라 하시매 빛이 있었고', '저녁이 되며 아침이 되니'].entries()) {
      if (i) await page.keyboard.press('Enter');
      await page.keyboard.insertText(line);
    }
    await page.waitForTimeout(500);
    const rec = (await dbStudy(page)).find((r) => r.title === T);
    assert(rec && rec.body === '태초에 하나님이 천지를 창조하시니라\n빛이 있으라 하시매 빛이 있었고\n저녁이 되며 아침이 되니', `body: ${JSON.stringify(rec?.body)}`);
    assert(rec.rich.includes('<p dir="auto">태초에'), `rich: ${rec.rich}`);
    return '제목 → Enter → 본문 3문단, 자동 저장(body + rich)';
  });

  await check('선택 영역별 글꼴 변경 (프리텐다드·나눔명조·헬라어)', async () => {
    await selectIn(page, T, '하나님이');
    await pickSelect(page, '글꼴', 'pretendard');
    await selectIn(page, T, '천지를');
    await pickSelect(page, '글꼴', 'nanum-myeongjo');
    const a = await wrapInfo(page, T, '하나님이', 'span');
    const b = await wrapInfo(page, T, '천지를', 'span');
    assert(a?.font === 'pretendard' && a.text === '하나님이' && /Pretendard/.test(a.family), JSON.stringify(a));
    assert(b?.font === 'nanum-myeongjo' && b.text === '천지를' && /Nanum Myeongjo/.test(b.family), JSON.stringify(b));
    await selectIn(page, T, '하나님이');
    const shown = await page.inputValue('.rt-toolbar select[aria-label="글꼴"]');
    assert(shown === 'pretendard', `도구 모음 표시: ${shown}`);
    await page.waitForFunction(() => document.fonts.check('16px "Pretendard Variable"', '하나님') && document.fonts.check('16px "Nanum Myeongjo"', '천지'), null, { timeout: 15000 });
    return '‘하나님이’ 프리텐다드 · ‘천지를’ 나눔명조 (글꼴 파일 실제 적용), 도구 모음에 현재 글꼴 표시';
  });

  await check('글자 크기 변경 (선택 영역 · 커서 이후 입력)', async () => {
    await selectIn(page, T, '빛이 있으라');
    await pickSelect(page, '글자 크기', '20px');
    const a = await wrapInfo(page, T, '빛이 있으라', 'span');
    assert(a?.size === '20px' && a.text === '빛이 있으라', JSON.stringify(a));
    assert((await page.inputValue('.rt-toolbar select[aria-label="글자 크기"]')) === '20px', '도구 모음 크기 표시');
    await selectIn(page, T, '빛이 있었고', { collapseToEnd: true });
    await pickSelect(page, '글자 크기', '28px');
    await page.keyboard.insertText(' — 큰 글씨');
    const b = await wrapInfo(page, T, '큰 글씨', 'span');
    assert(b?.size === '28px' && !b.text.includes('있었고'), JSON.stringify(b));
    for (const s of [12, 14, 16, 18, 20, 22, 24, 28, 32]) assert(await page.locator(`.rt-toolbar select[aria-label="글자 크기"] option[value="${s}px"]`).count(), `${s}px 없음`);
    return '선택 20px · 커서 뒤 입력 28px · 12–32px 9단계';
  });

  await check('글자색 · 형광펜 · 사용자 지정 색 · 초기화', async () => {
    await selectIn(page, T, '저녁이 되며');
    await page.click(tb('글자색'));
    await page.click('.rt-pop button[aria-label="파랑"]');
    let a = await wrapInfo(page, T, '저녁이 되며', 'span');
    assert(a?.color === 'rgb(48, 94, 168)', JSON.stringify(a));
    await page.click(tb('형광펜'));
    await page.click('.rt-pop button[aria-label="노랑"]');
    let m = await wrapInfo(page, T, '저녁이 되며', 'mark');
    assert(m && m.bg === 'rgb(251, 227, 142)', JSON.stringify(m));
    await selectIn(page, T, '아침이');
    await page.click(tb('글자색'));
    await page.locator('.rt-pop input[type=color]').evaluate((el) => {
      el.value = '#8a2be2';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.keyboard.press('Escape');
    const c = await wrapInfo(page, T, '아침이', 'span');
    assert(c?.color === 'rgb(138, 43, 226)', `사용자 지정: ${JSON.stringify(c)}`);
    // 초기화 / 형광펜 제거
    await selectIn(page, T, '아침이');
    await page.click(tb('글자색'));
    await page.click('.rt-pop button[aria-label="기본 글자색"]');
    await selectIn(page, T, '되며');
    await page.click(tb('형광펜'));
    await page.click('.rt-pop button[aria-label="형광펜 지우기"]');
    m = await wrapInfo(page, T, '되며', 'mark');
    const reset = await wrapInfo(page, T, '아침이', 'span');
    assert(!reset || reset.color === 'rgb(77, 69, 60)', `글자색 초기화: ${JSON.stringify(reset)}`);
    assert(!m, '형광펜 제거 실패');
    // 다시 칠해 둔다 (뒤 시험·스크린샷용)
    await selectIn(page, T, '저녁이 되며');
    await page.click(tb('형광펜'));
    await page.click('.rt-pop button[aria-label="노랑"]');
    return '파랑 · 노랑 형광펜 · 사용자 지정(#8A2BE2) · 기본색 되돌리기 · 형광펜 지우기';
  });

  await check('굵게 · 기울임 · 밑줄 · 취소선 · 위·아래첨자', async () => {
    await selectIn(page, T, '태초에');
    for (const l of ['굵게', '기울임', '밑줄']) await page.click(tb(l));
    const pressed = await page.locator(`${tb('굵게')}[aria-pressed="true"]`).count();
    await selectIn(page, T, '되니');
    await page.click(tb('취소선'));
    const html = await page.locator(editorOf(T)).innerHTML();
    assert(/<strong>.*태초에|태초에.*<\/strong>/.test(html) && html.includes('<em>') && html.includes('<u>') && html.includes('<s>'), html.slice(0, 300));
    assert(pressed === 1, '굵게 버튼 눌림 표시');
    // 위·아래첨자: 더보기
    await selectIn(page, T, '빛이 있었고', { collapseToEnd: true });
    await page.keyboard.insertText(' 창1:3');
    await selectIn(page, T, '1:3');
    await page.click(tb('더보기: 위·아래첨자, 들여쓰기, 정렬, 서식 지우기'));
    await page.click('.rt-pop button[aria-label="위첨자"]');
    await page.keyboard.press('Escape');
    assert(await page.locator(`${editorOf(T)} sup:text-is("1:3")`).count(), '위첨자');
    return '<strong><em><u><s><sup> 적용, 눌림 상태 표시';
  });

  await check('제목 1·2·3 · 인용문 · 본문 되돌리기 · 정렬 · 들여쓰기', async () => {
    await selectIn(page, T, '태초에');
    await pickSelect(page, '문단 형식', 'h2');
    assert(await page.locator(`${editorOf(T)} h2:has-text("태초에")`).count(), '제목 2');
    assert((await page.inputValue('.rt-toolbar select[aria-label="문단 형식"]')) === 'h2', '표시');
    await pickSelect(page, '문단 형식', 'h1');
    await pickSelect(page, '문단 형식', 'h3');
    await pickSelect(page, '문단 형식', 'h2');
    await selectIn(page, T, '저녁이 되며');
    await pickSelect(page, '문단 형식', 'quote');
    assert(await page.locator(`${editorOf(T)} blockquote:has-text("저녁이")`).count(), '인용문');
    await pickSelect(page, '문단 형식', 'p');
    assert(!(await page.locator(`${editorOf(T)} blockquote`).count()), '인용문 해제');
    await pickSelect(page, '문단 형식', 'quote');
    await selectIn(page, T, '빛이 있으라');
    await page.click(tb('더보기: 위·아래첨자, 들여쓰기, 정렬, 서식 지우기'));
    await page.click('.rt-pop button[aria-label="가운데 정렬"]');
    await page.click('.rt-pop button[aria-label="들여쓰기"]');
    await page.keyboard.press('Escape');
    const p = await page.evaluate((sel) => { const e = [...document.querySelector(sel).querySelectorAll('p')].find((x) => x.textContent.includes('빛이 있으라')); return { align: getComputedStyle(e).textAlign, indent: e.dataset.indent }; }, editorOf(T));
    assert(p.align === 'center' && p.indent === '1', JSON.stringify(p));
    await selectIn(page, T, '빛이 있으라');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const ind = await page.evaluate((sel) => [...document.querySelector(sel).querySelectorAll('p')].find((x) => x.textContent.includes('빛이 있으라')).dataset.indent, editorOf(T));
    assert(ind === '2', `Tab 들여쓰기 ${ind}`);
    return '제목 1→3→2 · 인용문 ↔ 본문 · 가운데 정렬 · 들여쓰기(버튼·Tab·Shift+Tab)';
  });

  await check('글머리 기호 · 번호 목록 작성', async () => {
    await page.locator(editorOf(T)).press('Control+End');
    await page.keyboard.press('Enter');
    await pickSelect(page, '문단 형식', 'p'); // 인용문 밖으로
    await page.keyboard.insertText('구조');
    await page.click(tb('글머리 기호 목록'));
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('형태를 만드심 (1–3일)');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.insertText('빛 · 궁창 · 뭍');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.insertText('채우심 (4–6일)');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter'); // 목록 끝내기
    await page.keyboard.insertText('적용');
    await page.click(tb('번호 목록'));
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('말씀을 붙든다');
    const r = await page.evaluate((sel) => {
      const root = document.querySelector(sel);
      return { ul: root.querySelectorAll(':scope > ul > li').length, nested: root.querySelectorAll('ul ul li').length, ol: root.querySelectorAll('ol > li').length };
    }, editorOf(T));
    assert(r.ul === 3 && r.nested === 1 && r.ol === 2, JSON.stringify(r));
    return `글머리 ${r.ul}항목(하위 ${r.nested}) · 번호 ${r.ol}항목`;
  });

  await check('한글 IME 조합 입력 (조합 중 글자 중복·누락 없음)', async () => {
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    const cdp = await pc.newCDPSession(page);
    for (const c of ['ㅇ', '으', '은', '은ㅎ', '은헤', '은혜']) await cdp.send('Input.imeSetComposition', { text: c, selectionStart: c.length, selectionEnd: c.length });
    await cdp.send('Input.insertText', { text: '은혜' });
    for (const c of ['ㄹ', '로']) await cdp.send('Input.imeSetComposition', { text: c, selectionStart: c.length, selectionEnd: c.length });
    await cdp.send('Input.insertText', { text: '로' });
    await page.keyboard.insertText(' 구원을 받았으니');
    const t = await paragraphsText(page, T);
    assert(t.includes('은혜로 구원을 받았으니') && !t.includes('은은') && !t.includes('ㅇ'), JSON.stringify(t.slice(-40)));
    return '‘은혜로 구원을 받았으니’';
  });

  await check('히브리어 RTL 입력 · 모음기호·악센트 보존', async () => {
    await page.keyboard.press('Enter');
    await page.keyboard.insertText(HEB);
    const p = await page.evaluate(([sel, heb]) => {
      const e = [...document.querySelector(sel).querySelectorAll('p')].find((x) => x.textContent === heb);
      return e && { dir: getComputedStyle(e).direction, align: getComputedStyle(e).textAlign, family: getComputedStyle(e).fontFamily };
    }, [editorOf(T), HEB]);
    assert(p && p.dir === 'rtl' && p.align === 'right', JSON.stringify(p));
    await page.waitForFunction(() => document.fonts.check('16px "Noto Serif Hebrew"', 'בְּרֵאשִׁ֖ית'), null, { timeout: 10000 });
    const marks = [...HEB].filter((c) => /[֑-ׇ]/.test(c)).length;
    return `오른쪽부터 쓰기(direction: rtl), 니쿠드·테아밈 ${marks}개, Noto Serif Hebrew`;
  });

  await check('헬라어 다중 악센트·기식부호 보존', async () => {
    await page.keyboard.press('Enter');
    await page.keyboard.insertText(GRK);
    await page.waitForFunction(() => document.fonts.check('16px "Gentium Book Plus"', 'ἀρχῇ'), null, { timeout: 10000 });
    const t = await paragraphsText(page, T);
    assert(t.includes(GRK), '헬라어 손실');
    return 'Ἐν ἀρχῇ … (Gentium Book Plus)';
  });

  await check('한글·히브리어·헬라어·영어 혼합 입력', async () => {
    await page.keyboard.press('Enter');
    await page.keyboard.insertText(MIX);
    const p = await page.evaluate(([sel, mix]) => {
      const e = [...document.querySelector(sel).querySelectorAll('p')].find((x) => x.textContent === mix);
      return e && getComputedStyle(e).direction;
    }, [editorOf(T), MIX]);
    assert(p === 'ltr', `방향 ${p}`);
    return '한 문단 안에서 섞어 쓰기, 문단 방향은 첫 글자(한글) 기준 ltr';
  });

  await check('원어 단어 복사 · 붙여넣기 (외부 HTML 은 정제)', async () => {
    await page.keyboard.press('Enter');
    // 다른 곳에서 복사한 서식 있는 원어 단어 + 위험한 HTML
    await page.evaluate(([heb, grk]) => {
      const dt = new DataTransfer();
      dt.setData('text/html', `<meta charset="utf-8"><span style="font-family: SBL Hebrew; color: rgb(184, 50, 50)">${heb}</span> <img src=x onerror="window.__xss=2"><a href="javascript:window.__xss=3">${grk}</a><script>window.__xss=4</script>`);
      dt.setData('text/plain', `${heb} ${grk}`);
      document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, [HEB, GRK]);
    await page.waitForTimeout(200);
    const html = await page.locator(editorOf(T)).innerHTML();
    const t = await paragraphsText(page, T);
    assert(t.includes(`${HEB} ${GRK}`), `붙여넣은 글자 손실: ${JSON.stringify(t.slice(-120))}`);
    assert(!/<img|<a |<script|onerror|javascript:/i.test(html), '위험한 요소가 남음');
    assert(!(await page.evaluate(() => window.__xss)), '스크립트 실행됨');
    // 앱 안에서 복사 → 붙여넣기 (클립보드 왕복)
    await selectIn(page, T, HEB);
    await page.keyboard.press('Control+C');
    await page.locator(editorOf(T)).press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+V');
    await page.waitForTimeout(200);
    const t2 = await paragraphsText(page, T);
    assert(t2.endsWith(HEB), `복사·붙여넣기 결과: ${JSON.stringify(t2.slice(-60))}`);
    return '글자 그대로 · 색 유지 · <img>·<a>·<script> 제거 · 복사→붙여넣기 왕복 일치';
  });

  await check('실행 취소 · 다시 실행 (단축키 · 버튼)', async () => {
    await page.waitForTimeout(700); // 앞선 입력과 다른 실행 취소 단계가 되도록 (편집기는 500ms 안의 연속 입력을 한 단계로 묶는다)
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('되돌릴 문장');
    await page.waitForTimeout(700);
    await page.keyboard.press('Control+Z');
    let t = await paragraphsText(page, T);
    assert(!t.includes('되돌릴 문장'), '실행 취소 실패');
    await page.click(tb('다시 실행'));
    t = await paragraphsText(page, T);
    assert(t.includes('되돌릴 문장'), '다시 실행 실패');
    await page.click(tb('실행 취소'));
    await page.keyboard.press('Control+Shift+Z');
    t = await paragraphsText(page, T);
    assert(t.includes('되돌릴 문장'), '단축키 다시 실행 실패');
    await page.keyboard.press('Control+Z');
    return 'Ctrl+Z · 버튼 ↷ · 버튼 ↶ · Ctrl+Shift+Z';
  });

  await check('선택 영역 서식 지우기', async () => {
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('서식을 지울 문장');
    await selectIn(page, T, '서식을 지울 문장');
    await page.click(tb('굵게'));
    await pickSelect(page, '글꼴', 'noto-sans');
    await page.click(tb('더보기: 위·아래첨자, 들여쓰기, 정렬, 서식 지우기'));
    await page.click('.rt-pop button[aria-label="오른쪽 정렬"]');
    await page.click('.rt-pop .rt-menu-wide button');
    const p = await page.evaluate((sel) => [...document.querySelector(sel).querySelectorAll('p')].find((x) => x.textContent === '서식을 지울 문장').outerHTML, editorOf(T));
    assert(p === '<p dir="ltr">서식을 지울 문장</p>', p); // 화면에는 정해진 방향이 붙는다 (저장값은 dir="auto" — bidi-mixed.cjs)
    return p;
  });

  let savedHtml = '';
  await page.click('.chapter', { position: { x: 5, y: 5 } });
  await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelector('.study-scroll').scrollTo(0, 0));
  await shot(page, '15-pc-연구노트-편집기.png');
  await check('자동 저장 · 새로고침 후 서식 유지', async () => {
    await page.waitForTimeout(600);
    savedHtml = await page.locator(editorOf(T)).innerHTML();
    await page.reload();
    await ready(page);
    await openStudy(page);
    await waitEditor(page, T);
    const after = await page.locator(editorOf(T)).innerHTML();
    assert(after === savedHtml, '새로고침 후 HTML 이 다름');
    const rec = (await dbStudy(page)).find((r) => r.title === T);
    for (const k of ['data-font="pretendard"', 'data-font="nanum-myeongjo"', 'font-size: 20px', 'font-size: 28px', 'color: #305EA8', 'data-color="#FBE38E"', '<h2', '<blockquote', '<ul', '<ol', '<sup>', 'data-indent="2"', 'text-align: center']) {
      assert(rec.rich.includes(k), `저장 안 됨: ${k}`);
    }
    assert(rec.body.includes(HEB) && rec.body.includes(GRK) && rec.body.includes(MIX), '일반 텍스트 본문에 원어 손실');
    return `서식 ${rec.rich.length.toLocaleString()}자 HTML · 13가지 서식 모두 유지`;
  });

  await check('서식 도구 모음 상단 고정 (노트만 스크롤, 도구 모음 아래로 글자가 지나가지 않음)', async () => {
    const r = await page.evaluate(async () => {
      const tb = document.querySelector('.rt-toolbar');
      const sc = document.querySelector('.study-scroll');
      const before = tb.getBoundingClientRect().top;
      sc.scrollTo(0, sc.scrollHeight);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const after = tb.getBoundingClientRect().top;
      const tbBottom = tb.getBoundingClientRect().bottom;
      const scTop = sc.getBoundingClientRect().top;
      // 스크롤 영역은 도구 모음 아래에서 시작하고 넘치는 글자는 잘린다 → 도구 모음과 겹쳐 보이는 글자 없음
      const clip = getComputedStyle(sc).overflowY;
      sc.scrollTo(0, 0);
      return { before, after, scrolled: sc.scrollHeight > sc.clientHeight, gap: Math.round(scTop - tbBottom), clip };
    });
    assert(r.scrolled, '스크롤할 만큼 내용이 없음');
    assert(r.before === r.after, `도구 모음이 움직임 ${r.before} → ${r.after}`);
    assert(r.gap >= 0 && r.clip === 'auto', JSON.stringify(r));
    return `노트를 끝까지 내려도 도구 모음 위치 그대로 (y=${Math.round(r.after)}), 노트 영역은 도구 모음 ${r.gap}px 아래부터`;
  });

  await check('편집 후에도 예전 노트 글자는 그대로 (일반 텍스트 본문 일치)', async () => {
    await selectIn(page, '예전 노트', '두 칸 띄움');
    await page.click(tb('굵게'));
    await page.waitForTimeout(600);
    const rec = (await dbStudy(page)).find((r) => r.id === LEGACY.id);
    assert(rec.body === LEGACY_BODY, `글자 변경됨: ${JSON.stringify(rec.body)}`);
    assert(rec.rich.includes('<strong>두 칸 띄움</strong>'), rec.rich.slice(0, 200));
    assert(!rec.rich.includes('<script'), 'script 태그 생김');
    return '굵게 한 번 → rich 생성, body 는 원문과 한 글자도 다르지 않음';
  });

  // ── 출력 ──
  await check('인쇄 미리보기에 서식 반영', async () => {
    await page.click('button[aria-label="출력"]'); await page.selectOption('[aria-label="출력 디자인"]', 'classic');
    await page.waitForSelector('.pp-sheet');
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const s = document.querySelector('.pp-sheet .pd-study') ?? document.querySelector('.pd-study');
      return s && { h2: !!s.querySelector('.rt h2'), mark: !!s.querySelector('.rt mark'), font: !!s.querySelector('.rt [data-font="pretendard"]'), ul: !!s.querySelector('.rt ul'), legacy: s.textContent.includes('전각 공백으로 들여쓴 줄') };
    });
    await page.keyboard.press('Escape');
    assert(r && r.h2 && r.mark && r.font && r.ul && r.legacy, JSON.stringify(r));
    return '제목·형광펜·글꼴·목록 + 예전 노트 출력';
  });

  // ── 백업 · 복원 ──
  let backupPath = '';
  await check('백업 파일에 서식 포함', async () => {
    await page.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("JSON 백업 내려받기")')]);
    backupPath = path.join(TMP, 'editor-backup.json');
    await dl.saveAs(backupPath);
    await page.keyboard.press('Escape');
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    const n = b.data.studyNotes.find((r) => r.title === T);
    assert(b.schemaVersion === 1 && n.rich.includes('data-font="pretendard"') && n.body.includes(HEB), '서식 누락');
    return `schemaVersion 1 그대로, 연구 노트 ${b.data.studyNotes.length}개 (서식 포함)`;
  });

  await check('외부 스크립트 삽입 방지 (조작된 백업 복원)', async () => {
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    b.data.studyNotes.push({
      ...b.data.studyNotes[0], id: 'evil-0001', title: '악성 노트', order: 99, updatedAt: '2030-01-01T00:00:00.000Z',
      body: '안전한 글자',
      rich: '<p onclick="window.__xss=5">안전한 글자<img src=x onerror="window.__xss=6"><script>window.__xss=7</script>'
        + '<span style="color: red; background-image: url(javascript:window.__xss=8)" data-font="x&quot; onmouseover=&quot;alert(1)">빨강</span>'
        + '<a href="javascript:window.__xss=9">링크</a><iframe src="https://evil.example"></iframe>'
        + '<mark data-color="red;}body{display:none" style="background-color:url(x)">형광</mark><style>body{display:none}</style></p>',
    });
    const evilPath = path.join(TMP, 'evil-backup.json');
    fs.writeFileSync(evilPath, JSON.stringify(b));
    await page.click('button[aria-label="설정"]');
    await page.setInputFiles('[data-testid="restore-input"]', evilPath);
    await page.waitForSelector('.toast:has-text("복원했습니다")');
    await page.keyboard.press('Escape');
    await waitEditor(page, '악성 노트');
    await page.hover(`${editorOf('악성 노트')} span`).catch(() => {});
    await page.click(editorOf('악성 노트'));
    await page.waitForTimeout(300);
    const html = await page.locator(editorOf('악성 노트')).innerHTML();
    const rec = (await dbStudy(page)).find((r) => r.id === 'evil-0001');
    assert(!(await page.evaluate(() => window.__xss)), '스크립트 실행됨');
    for (const bad of ['onclick', 'onerror', '<img', '<script', 'javascript:', '<a', '<iframe', '<style', 'onmouseover', 'url(']) {
      assert(!html.includes(bad) && !rec.rich.includes(bad), `남은 위험 요소: ${bad}`);
    }
    assert(html.includes('안전한 글자') && html.includes('빨강') && html.includes('형광'), '글자가 사라짐');
    assert(await page.evaluate(() => getComputedStyle(document.body).display !== 'none'), '스타일 주입됨');
    return 'on* 속성 · <script>/<img>/<a>/<iframe>/<style> · javascript: · url() 모두 제거, 글자는 보존';
  });

  // ── 성경 탐색 회귀 ──
  await check('성경 탐색 회귀 (장 이동 · 장별 노트 분리 · 돌아오면 유지)', async () => {
    await page.click('button[aria-label="다음 장"]');
    await page.waitForSelector('[data-vt="1"]:has-text("천지와 만물이 다 이루니라")');
    const other = await page.locator('.study-entry').count();
    await page.click('.tb-title');
    await page.click('.picker-back');
    await page.click('.picker-book:has-text("시편")');
    await page.click('.picker-ch:text-is("23")');
    await page.waitForSelector('[data-vt="1"]:has-text("여호와는 나의 목자시니")');
    await page.click('.tb-title');
    await page.click('.picker-back');
    await page.click('.picker-book:has-text("창세기")');
    await page.click('.picker-ch:text-is("1")');
    await page.waitForSelector('[data-vt="1"]:has-text("태초에")');
    await waitEditor(page, T);
    const back = await page.locator(editorOf(T)).innerHTML();
    assert(other === 0, `창 2장에 창 1장 노트가 보임 (${other})`);
    assert(back === savedHtml, '돌아온 뒤 서식이 다름');
    return '창 2 (노트 0) · 시 23 · 창 1 (서식 그대로)';
  });

  // ── 오프라인 ──
  await check('PWA 오프라인 편집 · 서식 · 저장', async () => {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
      await page.reload();
      await ready(page);
    }
    await pc.setOffline(true);
    await page.reload();
    await ready(page);
    await openStudy(page);
    await waitEditor(page, T);
    await page.locator(editorOf(T)).press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('오프라인 메모 ');
    await page.keyboard.insertText(GRK.slice(0, 12));
    await selectIn(page, T, '오프라인 메모');
    await page.click(tb('굵게'));
    await pickSelect(page, '글자 크기', '18px');
    await page.waitForTimeout(600);
    await page.reload();
    await ready(page);
    await openStudy(page);
    await waitEditor(page, T);
    const s = await wrapInfo(page, T, '오프라인 메모', 'strong');
    const greekFont = await page.evaluate(() => document.fonts.check('16px "Gentium Book Plus"', 'ἀρχῇ'));
    await pc.setOffline(false);
    assert(s && s.size === '18px', JSON.stringify(s));
    assert(greekFont, '오프라인 헬라어 글꼴');
    return '네트워크 차단 → 새로고침 → 편집기·서식·저장·원어 글꼴 정상';
  });

  await check('외부 요청 없음 · 콘솔 오류 없음', async () => {
    assert(external.length === 0, `외부 요청: ${external.slice(0, 3).join(', ')}`);
    assert(errors.length === 0, errors.join(' | '));
    return '외부 요청 0건 · 오류 0건';
  });

  // 시각 QA용 화면
  await selectIn(page, T, '저녁이 되며');
  await page.click(tb('글자색'));
  await page.waitForTimeout(150);
  await shot(page, '16-pc-글자색-선택.png', { clip: { x: 980, y: 40, width: 460, height: 520 } });
  await page.keyboard.press('Escape');
  await page.click(tb('더보기: 위·아래첨자, 들여쓰기, 정렬, 서식 지우기'));
  await page.waitForTimeout(150);
  await shot(page, '17-pc-더보기-메뉴.png', { clip: { x: 980, y: 40, width: 460, height: 520 } });
  await page.keyboard.press('Escape');
  await pc.close();

  // ════════ 새 기기에서 복원 ════════
  console.log('\n[새 브라우저 프로필에서 복원]');
  const fresh = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const fp = await fresh.newPage();
  track(fp);
  await fp.goto(URL);
  await ready(fp);
  await check('백업 · 복원 시 내용과 서식 보존', async () => {
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', backupPath);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    await fp.keyboard.press('Escape');
    await openStudy(fp);
    await waitEditor(fp, T);
    const html = await fp.locator(editorOf(T)).innerHTML();
    const legacy = await paragraphsText(fp, '예전 노트');
    assert(html === savedHtml, '복원 후 서식이 다름');
    assert(legacy.replace(/두 칸 띄움/, '') === LEGACY_BODY.replace(/두 칸 띄움/, ''), '예전 노트 글자 손실');
    return '새 기기에서 HTML 일치 · 예전 노트 글자 일치';
  });
  await fresh.close();

  // ════════ 모바일 ════════
  console.log('\n[모바일 iPhone 13 · 320px]');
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
    await check(`모바일 반응형 도구 모음 (${name})`, async () => {
      await mp.tap('button[aria-label="연구 노트"]');
      await mp.waitForSelector('.study.overlay .rt-toolbar select');
      await waitEditor(mp, T);
      await mp.tap(editorOf(T));
      await mp.waitForTimeout(250);
      const r = await mp.evaluate(() => {
        const t = document.querySelector('.rt-toolbar').getBoundingClientRect();
        const rows = [...document.querySelectorAll('.rt-row')].map((row) => [...row.querySelectorAll('.rt-btn, .rt-select')].map((c) => Math.round(c.getBoundingClientRect().top)));
        const study = document.querySelector('.study-scroll');
        return {
          page: document.documentElement.scrollWidth - innerWidth,
          panel: study.scrollWidth - study.clientWidth,
          right: t.right <= innerWidth,
          rows: rows.map((tops) => new Set(tops).size),
          height: Math.round(t.height),
          minBtn: Math.min(...[...document.querySelectorAll('.rt-btn, .rt-select')].map((b) => b.getBoundingClientRect().height)),
        };
      });
      assert(r.page <= 0 && r.panel <= 0 && r.right, `넘침 ${JSON.stringify(r)}`);
      assert(r.rows.every((n) => n === 1), `줄바꿈 ${JSON.stringify(r.rows)}`);
      const fixed = await mp.evaluate(async () => {
        const tb = document.querySelector('.rt-toolbar'), sc = document.querySelector('.study-scroll');
        const y = tb.getBoundingClientRect().top;
        sc.scrollTo(0, sc.scrollHeight);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const y2 = tb.getBoundingClientRect().top;
        sc.scrollTo(0, 0);
        return y === y2 && sc.getBoundingClientRect().top >= tb.getBoundingClientRect().bottom;
      });
      assert(fixed, '모바일 도구 모음이 고정되지 않음');
      await mp.tap(tb('더보기: 위·아래첨자, 들여쓰기, 정렬, 서식 지우기'));
      await mp.waitForSelector('.rt-pop');
      const popIn = await mp.evaluate(() => { const b = document.querySelector('.rt-pop').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; });
      assert(popIn, '더보기 메뉴가 화면 밖');
      await mp.waitForTimeout(150);
      await shot(mp, name === '320px' ? '19-모바일-320px-더보기.png' : '18-모바일-연구노트-편집기.png');
      await mp.tap('.study-head');
      return `가로 넘침 0 · 도구 모음 2줄(${r.height}px) · 버튼 높이 ${r.minBtn}px · 더보기 메뉴 화면 안`;
    });
    await mob.close();
  }

  // ════════ 다크 모드 ════════
  console.log('\n[다크 모드 (시스템 설정)]');
  const dark = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: 'dark' });
  const dp = await dark.newPage();
  track(dp);
  await dp.goto(URL);
  await ready(dp);
  await dp.click('button[aria-label="설정"]');
  await dp.setInputFiles('[data-testid="restore-input"]', backupPath);
  await dp.waitForSelector('.toast');
  await dp.keyboard.press('Escape');
  await check('다크 모드 가독성 (본문·서식 글자색·도구 모음 대비 4.5:1 이상)', async () => {
    await openStudy(dp);
    await waitEditor(dp, T);
    await dp.click(editorOf(T));
    const r = {
      body: await contrast(dp, editorOf(T), '.study'),
      blue: await contrast(dp, `${editorOf(T)} span[style*="color: rgb(48, 94, 168)"], ${editorOf(T)} span[style*="#305EA8"]`, '.study'),
      toolbar: await contrast(dp, '.rt-toolbar select', '.study'),
    };
    const scheme = await dp.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    assert(Object.values(r).every((v) => v >= 4.5), JSON.stringify(r));
    await shot(dp, '20-다크모드-연구노트.png');
    return `본문 ${r.body.toFixed(1)} · 파랑 ${r.blue.toFixed(1)} · 도구 모음 ${r.toolbar.toFixed(1)} : 1 (앱은 color-scheme: ${scheme} 지면 유지)`;
  });
  await dark.close();

  await check('전체 외부 요청 · 오류 없음', async () => {
    assert(external.length === 0, `외부 요청: ${external.slice(0, 3).join(', ')}`);
    assert(errors.length === 0, errors.join(' | '));
  });

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, 'editor-test-results.json'), JSON.stringify(results, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} 통과`);
  process.exit(failed.length ? 1 : 0);
})();
