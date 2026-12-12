/* 편집기 세밀한 사용성 — 서식 복사 · 밑줄 색 · 외부 문서 붙여넣기 (연구 노트 · 설교 원고 공용) — 실제 브라우저 검증
 * 사용: npm run build && npm run preview (다른 창) → npm run test:editor-format
 * 시험 자료는 이 파일이 만드는 합성 연구 노트·설교뿐이다. PDF 검사는 poppler(pdftoppm) + Python PIL.
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const TMP = path.join(__dirname, '../.test-output/editor-format');
const OUT = path.join(__dirname, '../docs/screenshots');
fs.mkdirSync(TMP, { recursive: true });

const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('editor-format.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (editor-format.cjs:${at})` : ''}`);
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `fail-${results.length}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

const TITLE = '[합성] 서식 시험';
const NOW = '2026-12-01T00:00:00.000Z';
const RICH =
  '<p dir="auto"><span data-font="noto-sans" style="font-size: 20px; color: #305EA8">원본서식</span> 평범한글자 <strong>대상하나</strong> 대상둘 대상셋</p>' +
  '<p dir="auto" style="text-align: center" data-indent="2">가운데문단 전체</p>' +
  '<p dir="auto">왼쪽문단 글자</p>' +
  '<p dir="auto">히브리어 בָּרָא · 헬라어 λόγος</p>';
const NOTE = {
  id: 'fmt-note', translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: NOW, updatedAt: NOW,
  title: TITLE, body: '원본서식 평범한글자 대상하나 대상둘 대상셋\n가운데문단 전체\n왼쪽문단 글자\n히브리어 בָּרָא · 헬라어 λόγος', rich: RICH, order: 0,
  refs: [{ book: 'GEN', chapter: 1, verse: 1 }], color: '#8DB0DC', tags: ['서식'],
  sources: [{ resourceId: 'res-1', title: '[합성] 출처 자료', page: 3, text: '발췌문', at: NOW }],
};
const SERMON = {
  id: 'fmt-sermon', translationId: 'krv', title: '[합성] 밑줄 색 설교', mainRefs: [{ book: 'GEN', chapter: 1, verse: 1 }], relatedRefs: [], date: '2026-12-06', service: '주일예배', audience: '', status: 'draft', favorite: false, tags: [], message: '',
  materials: [], outline: [], manuscript: { rich: '<p dir="auto">원고 첫 문단 <u data-color="#305EA8" style="text-decoration-color: #305EA8">파란밑줄원고</u> 이어지는 글</p><p dir="auto">둘째 문단 서식대상</p>', body: '' },
  pace: 280, pulpit: { block: 0, fontSize: 34, lineHeight: 1.7, dark: false }, createdAt: NOW, updatedAt: NOW,
};

const sel = (title) => `.study-entry:has(input[value="${title}"]) .study-body.ProseMirror`;
const ED = sel(TITLE);
const tb = (label) => `.rt-toolbar button[aria-label="${label}"]`;
const PAINT = '.rt-toolbar .rt-btn.paint';
/** 편집기 안 문구 선택 (whole: 문단 전체) */
async function selectIn(p, root, phrase) {
  await p.evaluate(([root, phrase]) => {
    const el = document.querySelector(root);
    el.focus();
    for (const block of el.querySelectorAll('p, h1, h2, h3, li')) {
      const nodes = [];
      const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) nodes.push(n);
      const all = nodes.map((x) => x.data).join('');
      const i = all.indexOf(phrase);
      if (i < 0) continue;
      const at = (off) => { let pos = 0; for (const x of nodes) { if (off <= pos + x.data.length) return [x, off - pos]; pos += x.data.length; } };
      const [sN, sO] = at(i);
      const [eN, eO] = at(i + phrase.length);
      const r = document.createRange();
      r.setStart(sN, sO);
      r.setEnd(eN, eO);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      return;
    }
    throw new Error(`문구 없음: ${phrase}`);
  }, [root, phrase]);
  await p.waitForTimeout(80);
}
/** 대상 문구를 고르고 손을 뗌 (서식 복사 적용 시점) */
async function paintOn(p, root, phrase) {
  await selectIn(p, root, phrase);
  await p.locator(root).dispatchEvent('mouseup');
  await p.waitForTimeout(120);
}
const html = (p, root) => p.locator(root).innerHTML();
/** 문구를 감싼 요소들 (안쪽부터) */
const wrapOf = (p, root, phrase) => p.evaluate(([root, phrase]) => {
  const el = document.querySelector(root);
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) if (n.data.includes(phrase)) break;
  if (!n) return null;
  const hex = (v) => v.replace(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/g, (_, r, g, b) => '#' + [r, g, b].map((x) => Number(x).toString(16).padStart(2, '0')).join('').toUpperCase()).replace(/;\s*$/, '').trim();
  const out = [];
  for (let e = n.parentElement; e && e !== el && !/^(P|H\d|LI)$/.test(e.tagName); e = e.parentElement) out.push(`${e.tagName.toLowerCase()}${e.dataset.font ? `[font=${e.dataset.font}]` : ''}${e.dataset.color ? `[${e.dataset.color}]` : ''}${e.getAttribute('style') ? `{${hex(e.getAttribute('style'))}}` : ''}`);
  const blk = n.parentElement.closest('p,h1,h2,h3,li');
  return { marks: out, block: `${hex(blk.getAttribute('style') ?? '')}|${blk.dataset.indent ?? ''}`, text: n.data, deco: getComputedStyle(n.parentElement).textDecorationColor };
}, [root, phrase]);
const plain = (p, root) => p.evaluate((root) => [...document.querySelector(root).children].map((b) => b.textContent).join('\n'), root);
const db = (p, store) => p.evaluate((store) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const q = r.result.transaction(store).objectStore(store).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }), store);
async function paste(p, root, h, text) {
  await p.evaluate(([root, h, text]) => {
    const el = document.querySelector(root);
    el.focus();
    const dt = new DataTransfer();
    dt.setData('text/html', h);
    dt.setData('text/plain', text);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [root, h, text]);
  await p.waitForTimeout(150);
}
async function caretEnd(p, root, phrase) {
  await p.evaluate(([root, phrase]) => {
    const el = document.querySelector(root);
    el.focus();
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) if (n.data.includes(phrase)) break;
    const r = document.createRange();
    r.setStart(n, n.data.indexOf(phrase) + phrase.length);
    r.collapse(true);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  }, [root, phrase]);
  await p.waitForTimeout(80);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  ctx.setDefaultTimeout(20000);
  const p = await ctx.newPage();
  global.cur = p;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(URL);
  await p.waitForSelector('.verse');
  await p.evaluate(([note, sm]) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction(['studyNotes', 'meta'], 'readwrite'); tx.objectStore('studyNotes').put(note); tx.objectStore('meta').put({ key: `sermon:${sm.id}`, value: sm }); tx.oncomplete = () => { r.result.close(); res(); }; }; }), [NOTE, SERMON]);
  await p.reload();
  await p.waitForSelector('.verse');
  if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
  await p.waitForSelector(ED);
  await p.click(ED);
  await p.waitForSelector(`${PAINT}:not([disabled])`);
  const origPlain = await plain(p, ED);

  // ── 서식 복사 ──
  await check('글자 서식 복사 → 한 번 적용 후 자동 종료 (글꼴·크기·색, 기존 굵게는 원본대로 바뀜)', async () => {
    await selectIn(p, ED, '원본서식');
    await p.click(PAINT);
    assert((await p.getAttribute(PAINT, 'aria-pressed')) === 'true', '켜짐 표시');
    const cur = await p.locator(ED).evaluate((e) => getComputedStyle(e).cursor);
    await paintOn(p, ED, '대상하나');
    const w = await wrapOf(p, ED, '대상하나');
    const off = await p.getAttribute(PAINT, 'aria-pressed');
    assert(w.marks.join() === 'span[font=noto-sans]{font-size: 20px; color: #305EA8}' && off === 'false' && cur === 'copy', JSON.stringify({ w, off, cur }));
    return `${w.marks.join()} · 커서 ${cur} · 한 번 뒤 꺼짐`;
  });
  await check('연속 적용 (두 번 누르기) → 여러 곳 · Esc 로 끝', async () => {
    await selectIn(p, ED, '원본서식');
    await p.dblclick(PAINT);
    await paintOn(p, ED, '대상둘');
    await paintOn(p, ED, '대상셋');
    const still = await p.getAttribute(PAINT, 'aria-pressed');
    const dot = await p.locator(`${PAINT} .rt-paint-dot`).count();
    await p.keyboard.press('Escape');
    const after = await p.getAttribute(PAINT, 'aria-pressed');
    const a = await wrapOf(p, ED, '대상둘');
    const b = await wrapOf(p, ED, '대상셋');
    assert(still === 'true' && dot === 1 && after === 'false' && a.marks[0].startsWith('span[font=noto-sans]') && b.marks[0].startsWith('span[font=noto-sans]'), JSON.stringify({ still, dot, after, a, b }));
    // 버튼 다시 누르기로도 끝
    await p.dblclick(PAINT);
    await p.click(PAINT);
    assert((await p.getAttribute(PAINT, 'aria-pressed')) === 'false', '재클릭 끝');
    return '2곳 적용 · Esc · 재클릭';
  });
  await check('문단 서식 복사 (문단 전체 선택 → 정렬·들여쓰기) · 글자 일부만 고르면 문단 서식은 그대로', async () => {
    const before = (await wrapOf(p, ED, '대상둘')).block;
    await selectIn(p, ED, '가운데문단 전체');
    await p.click(PAINT);
    await paintOn(p, ED, '왼쪽문단');
    const w = await wrapOf(p, ED, '왼쪽문단');
    assert(w.block === 'text-align: center|2' && before === '|', JSON.stringify({ w, before }));
    return `왼쪽문단 → ${w.block} · 앞선 글자 복사의 문단 서식 ${JSON.stringify(before)}`;
  });
  await check('되돌리기·다시 실행 — 서식 복사 한 번이 한 단계', async () => {
    await p.click(tb('실행 취소'));
    const u = await wrapOf(p, ED, '왼쪽문단');
    await p.click(tb('다시 실행'));
    const r = await wrapOf(p, ED, '왼쪽문단');
    assert(u.block === '|' && r.block === 'text-align: center|2', JSON.stringify({ u, r }));
  });

  // ── 밑줄 색 ──
  await check('밑줄 색: 글자색과 따로 · 기존 밑줄 색 바꿔도 하나 · 최근 색 · 직접 고른 색', async () => {
    await selectIn(p, ED, '평범한글자');
    await p.click(tb('밑줄 색'));
    await p.click('.rt-pop .rt-sw[aria-label="파랑"]');
    const a = await wrapOf(p, ED, '평범한글자');
    await selectIn(p, ED, '평범한글자');
    await p.click(tb('밑줄 색'));
    await p.click('.rt-pop .rt-sw[aria-label="빨강"]');
    const b = await wrapOf(p, ED, '평범한글자');
    const uCount = await p.locator(`${ED} u`).count();
    await selectIn(p, ED, '대상둘');
    await p.click(tb('밑줄 색'));
    const recent = await p.locator('.rt-pop [aria-label^="최근 색"]').evaluateAll((xs) => xs.map((x) => x.getAttribute('aria-label')));
    // 사용자 지정 색
    await p.locator('.rt-pop input[type="color"]').evaluate((el) => { el.value = '#a8520e'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await p.keyboard.press('Escape');
    const c = await wrapOf(p, ED, '대상둘');
    assert(a.marks.join() === 'u[#305EA8]{text-decoration-color: #305EA8}' && b.marks.join() === 'u[#B83232]{text-decoration-color: #B83232}' && uCount === 1, JSON.stringify({ a, b, uCount }));
    assert(b.deco === 'rgb(184, 50, 50)' && recent[0] === '최근 색 #B83232' && recent[1] === '최근 색 #305EA8', JSON.stringify({ b, recent }));
    assert(c.marks.some((m) => m.startsWith('u[#A8520E]')) && c.marks.some((m) => m.startsWith('span[font=noto-sans]')), JSON.stringify(c));
    return `파랑 → 빨강 (밑줄 ${uCount}개) · 글자색 그대로 · 최근 ${recent.length} · 직접 #A8520E`;
  });
  await check('밑줄 색 초기화 · 밑줄 제거 · 예전 밑줄(색 없음) 그대로', async () => {
    await selectIn(p, ED, '평범한글자');
    await p.click(tb('밑줄 색'));
    await p.click('.rt-pop .rt-sw.none');
    const reset = await wrapOf(p, ED, '평범한글자');
    await selectIn(p, ED, '평범한글자');
    await p.click(tb('밑줄 색'));
    await p.click('.rt-pop button:has-text("밑줄 제거")');
    const gone = await wrapOf(p, ED, '평범한글자');
    await selectIn(p, ED, '평범한글자');
    await p.click(tb('밑줄'));
    const plainU = await wrapOf(p, ED, '평범한글자');
    assert(reset.marks.join() === 'u' && gone.marks.length === 0 && plainU.marks.join() === 'u', JSON.stringify({ reset, gone, plainU }));
    return 'u[색] → u → 없음 → u (Ctrl+U)';
  });
  await check('서식 복사가 밑줄 색도 옮김', async () => {
    await selectIn(p, ED, '평범한글자');
    await p.click(tb('밑줄 색'));
    await p.click('.rt-pop .rt-sw[aria-label="초록"]');
    await selectIn(p, ED, '평범한글자');
    await p.click(PAINT);
    await paintOn(p, ED, '대상하나');
    const w = await wrapOf(p, ED, '대상하나');
    assert(w.marks.join() === 'u[#2F6B45]{text-decoration-color: #2F6B45}', JSON.stringify(w));
  });
  await check('서식만 바뀜 — 글자·성경 연결·출처·태그 그대로 · 자동 저장 · 새로고침 뒤 유지', async () => {
    const nowPlain = await plain(p, ED);
    await p.waitForTimeout(1200);
    await p.reload();
    await p.waitForSelector(ED);
    const n = (await db(p, 'studyNotes')).find((x) => x.id === 'fmt-note');
    const again = await wrapOf(p, ED, '대상하나');
    assert(nowPlain === origPlain && n.body === NOTE.body, '글자 바뀜');
    assert(JSON.stringify(n.refs) === JSON.stringify(NOTE.refs) && JSON.stringify(n.sources) === JSON.stringify(NOTE.sources) && JSON.stringify(n.tags) === JSON.stringify(NOTE.tags), '연결·출처 바뀜');
    assert(n.rich.includes('<u data-color="#2F6B45" style="text-decoration-color: #2F6B45">대상하나</u>') && n.rich.includes('data-indent="2"') && again.marks.join() === 'u[#2F6B45]{text-decoration-color: #2F6B45}', n.rich.slice(0, 300));
    return '글자 동일 · refs/sources/tags 동일';
  });

  // ── 붙여넣기 ──
  const GDOCS = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1234"><p dir="ltr" style="line-height:1.38;text-align:center;margin-top:0pt"><span style="font-size:11pt;font-family:Arial,sans-serif;color:#000000;font-weight:700;">굵은구글</span><span style="font-size:11pt;font-family:Arial;color:#b83232;font-style:italic;">빨간기울임</span><span style="font-size:11pt;background-color:#fbe38e;">노란형광</span></p></b><script>window.__pwned=1<\/script><img src="x" onerror="window.__pwned=2"><style>p{color:red}</style>';
  const GTEXT = '굵은구글빨간기울임노란형광';
  await check('Google Docs 붙여넣기 — 원본 서식 유지(지원하는 것만) · 문서 전체 굵게 오류 없음 · 스크립트 제거', async () => {
    await caretEnd(p, ED, '왼쪽문단 글자');
    await p.keyboard.press('Enter');
    await paste(p, ED, GDOCS, GTEXT);
    const bold = await wrapOf(p, ED, '굵은구글');
    const red = await wrapOf(p, ED, '빨간기울임');
    const hl = await wrapOf(p, ED, '노란형광');
    const chip = await p.locator('.rt-paste button.on').innerText();
    const h = await html(p, ED);
    const pwned = await p.evaluate(() => window.__pwned);
    assert(bold.marks.join() === 'strong' && red.marks.join().includes('em') && red.marks.join().includes('color: #B83232') && !red.marks.join().includes('strong'), JSON.stringify({ bold, red }));
    assert(hl.marks.join().startsWith('mark[#FBE38E]') && bold.block.startsWith('text-align: center'), JSON.stringify({ hl, bold }));
    assert(!/Arial|11pt|script|img|onerror|line-height/i.test(h) && pwned === undefined && chip === '원본 서식', `${pwned} ${chip}`);
    return `굵게·기울임+빨강·형광·가운데 · 글꼴 Arial·11pt 는 버림 · 붙여넣기 방식 “${chip}”`;
  });
  await check('붙여넣기 방식 바꾸기: 서식 맞추기 → 텍스트만 (붙여넣은 범위만)', async () => {
    await p.click('.rt-paste button:has-text("서식 맞추기")');
    const m1 = await wrapOf(p, ED, '빨간기울임');
    const m2 = await wrapOf(p, ED, '노란형광');
    const mb = await wrapOf(p, ED, '굵은구글');
    await p.click('.rt-paste button:has-text("텍스트만")');
    const t1 = await wrapOf(p, ED, '굵은구글');
    const t2 = await wrapOf(p, ED, '빨간기울임');
    const rest = await plain(p, ED);
    assert(m1.marks.join() === 'em' && m2.marks.length === 0 && mb.marks.join() === 'strong' && m1.block === '|', JSON.stringify({ m1, m2, mb }));
    assert(t1.marks.length === 0 && t2.marks.length === 0 && rest.startsWith(origPlain.split('\n').slice(0, 3).join('\n')), JSON.stringify({ t1, t2 }));
    // 다른 편집을 하면 방식 단추가 사라짐
    await p.keyboard.type('!');
    const chip = await p.locator('.rt-paste').count();
    assert(chip === 0, '방식 단추 남음');
    return '맞추기: 굵게·기울임만 · 텍스트만: 서식 없음 · 편집하면 단추 닫힘';
  });
  await check('Word 붙여넣기 (Office 태그·pt 크기) · 되돌리기 한 번으로 취소', async () => {
    const WORD = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>.MsoNormal{}</style></head><body><!--StartFragment--><p class=MsoNormal><b><span style='font-size:12.0pt;color:#305EA8'>워드굵게<o:p></o:p></span></b></p><p class=MsoNormal><u><span style='text-decoration-color:#B83232'>워드밑줄</span></u></p><!--EndFragment--></body></html>`;
    await caretEnd(p, ED, '왼쪽문단 글자');
    await p.keyboard.press('Enter');
    await paste(p, ED, WORD, '워드굵게\n워드밑줄');
    const a = await wrapOf(p, ED, '워드굵게');
    const b = await wrapOf(p, ED, '워드밑줄');
    const h = await html(p, ED);
    await p.click(tb('실행 취소'));
    const gone = await p.locator(ED).innerText();
    assert(a.marks.join().includes('strong') && a.marks.join().includes('color: #305EA8') && !/12pt|12\.0pt|o:p|Mso/i.test(h), JSON.stringify(a));
    assert(b.marks.join().startsWith('u') && !gone.includes('워드굵게'), JSON.stringify(b));
    return `${a.marks.join(' ')} · ${b.marks.join(' ')}`;
  });

  // ── 백업 · 복원 ──
  await check('백업 · 복원 (새 프로필) — 밑줄 색·서식 복사 결과 보존', async () => {
    await p.waitForTimeout(1000);
    await p.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("JSON 백업 내려받기")')]);
    const bp = path.join(TMP, 'backup.json');
    await dl.saveAs(bp);
    await p.keyboard.press('Escape');
    const n0 = JSON.parse(fs.readFileSync(bp, 'utf8')).data.studyNotes.find((x) => x.id === 'fmt-note');
    const fc = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const fp = await fc.newPage();
    await fp.goto(URL);
    await fp.waitForSelector('.verse');
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', bp);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    await fp.keyboard.press('Escape');
    const n1 = (await db(fp, 'studyNotes')).find((x) => x.id === 'fmt-note');
    await fc.close();
    assert(n0.rich.includes('data-color="#2F6B45"') && n1.rich === n0.rich, '복원 차이');
    return '백업·복원 HTML 완전 일치';
  });
  await check('주석 모드에 밑줄 색 표시', async () => {
    await p.click('.mode-btn[data-mode="annotate"]');
    if (await p.locator('[data-testid="ws-toggle"]:has-text("인라인 보기")').count()) await p.click('[data-testid="ws-toggle"]'); // 연구 작업실(기본) → 기존 인라인 주석
    await p.waitForSelector('.annot');
    await p.click('.mode-extra:has-text("모두 펼치기")');
    const deco = await p.locator('.annot-body .rt u[data-color="#2F6B45"]').first().evaluate((e) => getComputedStyle(e).textDecorationColor);
    await p.click('.mode-btn[data-mode="read"]');
    assert(deco === 'rgb(47, 107, 69)', deco);
    return deco;
  });

  // ── 설교 원고 (같은 공용 편집기) ──
  const SM = '.sm-ms-scroll .ProseMirror';
  await check('설교 원고: 같은 도구 (서식 복사·밑줄 색) · 강단 보기에 밑줄 색', async () => {
    await p.click('.mode-btn[data-mode="sermon"]');
    await p.locator('.sm-item[data-sermon="fmt-sermon"] .sm-item-main').click();
    await p.click('.sm-tab[data-tab="manuscript"]');
    await p.waitForSelector(SM);
    await p.click(SM);
    await selectIn(p, SM, '파란밑줄원고');
    await p.click(`.sm-manuscript ${PAINT}`);
    await paintOn(p, SM, '서식대상');
    const w = await wrapOf(p, SM, '서식대상');
    await p.waitForTimeout(1200);
    await p.click('.sm-head button:has-text("강단 보기")');
    await p.waitForSelector('.pulpit .pl-text');
    const deco = await p.locator('.pulpit .pl-text u[data-color="#305EA8"]').first().evaluate((e) => getComputedStyle(e).textDecorationColor);
    await p.keyboard.press('Escape');
    assert(w.marks.join() === 'u[#305EA8]{text-decoration-color: #305EA8}' && deco === 'rgb(48, 94, 168)', JSON.stringify({ w, deco }));
    return `원고 서식 복사 · 강단 보기 ${deco}`;
  });
  await check('실제 PDF — 컬러(A4·B5 JIS·A5)는 밑줄 색 그대로, 흑백은 밑줄도 검정', async () => {
    const out = [];
    const blue = (file) => {
      const png = path.join(TMP, path.basename(file, '.pdf'));
      execFileSync('pdftoppm', ['-png', '-r', '100', '-f', '1', '-l', '1', file, png]);
      const f = fs.readdirSync(TMP).filter((x) => x.startsWith(path.basename(png)) && x.endsWith('.png')).map((x) => path.join(TMP, x))[0];
      return Number(execFileSync('python3', ['-c', 'import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert("RGB");print(sum(1 for r,g,b in im.get_flattened_data() if b>r+60 and b>g+30))', f], { encoding: 'utf8' }).trim());
    };
    for (const [paper, bw] of [['A4', false], ['B5JIS', false], ['A5', false], ['A4', true]]) {
      await p.click('.sm-head button:has-text("인쇄")');
      await p.waitForSelector('.sm-print');
      await p.click('.sp-preset[data-preset="normal"]');
      await p.selectOption('select[aria-label="용지"]', paper);
      if (bw) await p.check('.sm-print-side .check:has-text("흑백") input');
      const pv = await p.locator('.sm-print-preview .sp u[data-color="#305EA8"]').first().evaluate((e) => getComputedStyle(e).textDecorationColor);
      await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
      await p.click('.sm-print-side button:has-text("인쇄 · PDF 저장")');
      await p.waitForFunction(() => window.__printed === 1);
      const file = path.join(TMP, `sermon-${paper}${bw ? '-bw' : ''}.pdf`);
      await p.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
      await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
      await p.waitForFunction(() => !document.querySelector('#print-root .sp'));
      const size = execFileSync('pdfinfo', [file], { encoding: 'utf8' }).match(/Page size:\s+([\d.]+) x ([\d.]+)/).slice(1).map((v) => (v * 25.4 / 72).toFixed(0)).join('×');
      out.push({ paper, bw, pv, size, blue: blue(file) });
    }
    const [a4, b5, a5, bw] = out;
    assert(a4.pv === 'rgb(48, 94, 168)' && bw.pv === 'rgb(0, 0, 0)', JSON.stringify(out));
    assert(a4.size === '210×297' && b5.size === '182×257' && a5.size === '148×210', JSON.stringify(out));
    assert(a4.blue > 20 && b5.blue > 20 && a5.blue > 20 && bw.blue === 0, JSON.stringify(out));
    return out.map((o) => `${o.paper}${o.bw ? ' 흑백' : ''} ${o.size} 파랑 픽셀 ${o.blue}`).join(' · ');
  });

  // ── 휴대전화 ──
  for (const [name, opt] of [['iPhone 13', devices['iPhone 13']], ['320px', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }]]) {
    const mc = await browser.newContext(opt);
    const mp = await mc.newPage();
    global.cur = mp;
    mp.on('pageerror', (e) => errors.push(e.message));
    await check(`${name}: 도구 모음 넘침 없음 · 서식 복사(터치) · 밑줄 색 메뉴 화면 안`, async () => {
      await mp.goto(URL);
      await mp.waitForSelector('.verse');
      await mp.evaluate((note) => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('studyNotes', 'readwrite'); tx.objectStore('studyNotes').put(note); tx.oncomplete = () => { r.result.close(); res(); }; }; }), NOTE);
      await mp.reload();
      await mp.waitForSelector('.verse');
      await mp.tap('button[aria-label="연구 노트"]');
      await mp.waitForSelector(ED);
      await mp.tap(ED);
      await mp.waitForSelector(`${PAINT}:not([disabled])`);
      const vw = await mp.evaluate(() => innerWidth);
      const bar = await mp.locator('.rt-toolbar').boundingBox();
      const btns = await mp.locator('.rt-toolbar button, .rt-toolbar select').evaluateAll((xs) => xs.map((x) => x.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.right]));
      await selectIn(mp, ED, '원본서식');
      await mp.tap(PAINT);
      await selectIn(mp, ED, '대상둘');
      await mp.locator(ED).dispatchEvent('touchend');
      await mp.waitForTimeout(150);
      const w = await wrapOf(mp, ED, '대상둘');
      await selectIn(mp, ED, '평범한글자');
      await mp.tap(tb('밑줄 색'));
      const pop = await mp.locator('.rt-pop').boundingBox();
      if (name === 'iPhone 13') await mp.screenshot({ path: path.join(OUT, 'editor-underline-color-mobile.png') });
      await mp.tap('.rt-pop .rt-sw[aria-label="파랑"]');
      const u = await wrapOf(mp, ED, '평범한글자');
      const ov = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(ov <= 0 && bar.x >= -1 && bar.x + bar.width <= vw + 1 && btns.every(([l, r]) => l >= -1 && r <= vw + 1), JSON.stringify({ ov, bar, vw }));
      assert(pop.x >= 0 && pop.x + pop.width <= vw + 0.5 && w.marks[0]?.startsWith('span[font=noto-sans]') && u.marks.join().startsWith('u[#305EA8]'), JSON.stringify({ pop, w, u }));
      return `넘침 0 · 도구 ${btns.length}개 화면 안 · 터치 서식 복사 · 밑줄 색`;
    });
    await mc.close();
  }
  global.cur = p;
  await check('데스크톱 화면 기록', async () => {
    await p.click('.mode-btn[data-mode="read"]');
    if (!(await p.locator('.study').count())) await p.click('button[aria-label="연구 노트"]');
    await p.waitForSelector(ED);
    await p.click(ED);
    await selectIn(p, ED, '대상하나');
    await p.click(tb('밑줄 색'));
    await p.screenshot({ path: path.join(OUT, 'editor-underline-color.png') });
    await p.keyboard.press('Escape');
    await selectIn(p, ED, '원본서식');
    await p.click(PAINT);
    await p.screenshot({ path: path.join(OUT, 'editor-format-painter.png') });
    await p.keyboard.press('Escape');
  });
  await check('콘솔 오류 없음', async () => { assert(errors.length === 0, errors.slice(0, 3).join(' | ')); return '0'; });
  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
