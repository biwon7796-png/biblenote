/* 아이디어 노트 (Open Lifetime Knowledge Binder 1단계) — 실제 브라우저 E2E
 * AI 답변 저장 · 재열람, 한글 · 히브리어 · 헬라어 · 표 · 링크 · 강조 보존, 성경 본문 연결(선택) · 검색, 외부 링크(Notion),
 * 설교 작업실 자료 활용, 오프라인 저장, JSON 백업 · 복원(예전 백업 포함), 1만 건 성능, 다섯 테마 × PC · 휴대폰.
 * 모든 자료는 격리된 브라우저 프로필 속 합성 자료다 (실제 사용자 자료 아님 · AI 답변은 tests/fixtures/ai-paste.cjs 모의 자료).
 * 사용: npm run build && npm run preview (다른 창) → APP_URL=… node tests/ideas.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const F = require('./fixtures/ai-paste.cjs');
const { ratio } = require('./lib/contrast.cjs');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = path.join(__dirname, '../docs/screenshots/ideas');
const TMP = path.join(__dirname, '../.test-output/ideas');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });
const THEMES = ['white', 'paper', 'sepia', 'sage', 'dark'];

const results = [];
let cur = null;
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('ideas.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    if (cur) await cur.screenshot({ path: path.join(TMP, `fail-${results.length}.png`) }).catch(() => {});
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (ideas.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const idb = (page, fn, arg) =>
  page.evaluate(
    ([src, arg]) =>
      new Promise((res, rej) => {
        const r = indexedDB.open('bible-study-notes');
        r.onerror = () => rej(r.error);
        r.onsuccess = () => {
          const f = new Function('db', 'arg', `return (${src})(db, arg)`);
          Promise.resolve(f(r.result, arg)).then((v) => (r.result.close(), res(v)), rej);
        };
      }),
    [fn.toString(), arg],
  );
/** 저장소의 아이디어 노트 (머리 + 본문) */
const ideasOf = (page) =>
  idb(page, (db) => new Promise((res) => {
    const q = db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('idea', 'ideb'));
    q.onsuccess = () => {
      const heads = q.result.filter((r) => r.key.startsWith('idea:')).map((r) => r.value);
      const bodies = new Map(q.result.filter((r) => r.key.startsWith('ideab:')).map((r) => [r.value.id, r.value]));
      res(heads.map((h) => ({ ...h, ...(bodies.get(h.id) ?? {}) })));
    };
  }));
const sermonsOf = (page) => idb(page, (db) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound('sermon:', 'sermon:￿')); q.onsuccess = () => res(q.result.map((r) => r.value)); }));
const until = async (page, fn, what, ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`시간 초과: ${what}`);
    await page.waitForTimeout(120);
  }
};
async function ready(page) {
  await page.waitForSelector('.verse');
  await page.evaluate(() => document.fonts.ready);
}
async function paste(p, sel, html, text) {
  await p.evaluate(([sel, h, t]) => { const el = document.querySelector(sel); el.focus(); const dt = new DataTransfer(); if (h) dt.setData('text/html', h); if (t) dt.setData('text/plain', t); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [sel, html, text]);
  await p.waitForTimeout(400);
}
const ED = '.idea-scroll .ProseMirror';
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const openPanel = async (page) => {
  await page.click('[data-ideas-btn]');
  await page.waitForSelector('.lib.idea');
};
const newNote = async (page, title) => {
  await page.click('[data-idea-new]');
  await page.waitForSelector('.idea-title');
  await page.waitForSelector(ED);
  if (title) await page.fill('.idea-title', title);
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const track = (p, label) => {
    p.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    p.on('dialog', (d) => void d.accept());
    p.on('request', (r) => { const u = r.url(); if (!u.startsWith(URL.replace(/\/biblenote\/?$/, '')) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u); });
  };

  // ── PC: 기능 ──────────────────────────────────────────────────
  console.log('\n[PC 1440×900 · 종이]');
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await pc.newPage();
  cur = page;
  track(page, 'pc');
  await page.goto(URL);
  await ready(page);
  const bootIdeaReads = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.name.includes('IdeasPanel')).length);
  let aiId = null;

  await check('위쪽 막대에서 열기 · 빈 상태 안내 · 앱 시작 때 아이디어 화면을 읽지 않음', async () => {
    assert(bootIdeaReads === 0, '시작 때 IdeasPanel 을 읽음');
    await openPanel(page);
    await page.waitForSelector('.idea-empty');
    const t = await page.locator('.lib.idea .lib-storage').textContent();
    assert(t.includes('이 기기에 저장') && t.includes('백업'), t);
    return t.trim();
  });

  await check('AI 답변(HTML) 붙여넣기 → 제목 · 표 · 히브리어 · 헬라어 · 링크 · 강조 보존 · 저장', async () => {
    await newNote(page, '[테스트] AI 답변 — 창세기 1:1 원어');
    await page.press('.idea-title', 'Enter');
    await paste(page, ED, F.CHATGPT_HTML, F.CHATGPT_TEXT ?? '');
    const sh = await page.locator(ED).evaluate((el) => ({ table: el.querySelectorAll('table').length, h: el.querySelectorAll('h2,h3').length, strong: el.querySelectorAll('strong').length, em: el.querySelectorAll('em').length, a: [...el.querySelectorAll('a')].map((a) => a.getAttribute('href')), text: el.innerText }));
    assert(sh.table >= 1 && sh.h >= 2 && sh.strong >= 1 && sh.em >= 1, JSON.stringify({ ...sh, text: undefined }));
    assert(sh.text.includes('בָּרָא'), '히브리어');
    const r = await until(page, async () => (await ideasOf(page)).find((x) => x.title.includes('AI 답변') && x.rich?.includes('<table')), '저장');
    aiId = r.id;
    assert(r.body.includes('בָּרָא') && r.snippet.length > 0, '본문 · 미리보기');
    return `표 ${sh.table} · 제목 ${sh.h} · 굵게 ${sh.strong} · 링크 ${sh.a.length} · ${r.chars}자`;
  });

  await check('헬라어 · Markdown 답변 붙여넣기 (Claude 복사 형식)', async () => {
    await page.locator(ED).click();
    await page.keyboard.press('Control+End');
    await paste(page, ED, '', F.CLAUDE_MD);
    const r = await until(page, async () => { const x = (await ideasOf(page)).find((y) => y.id === aiId); return x && x.body.includes('λόγος') ? x : null; }, '헬라어 저장');
    assert((r.rich.match(/<table/g) || []).length >= 2, 'Markdown 표');
    return `표 ${(r.rich.match(/<table/g) || []).length}개 · 헬라어 포함`;
  });

  await check('출처 종류 · 저자/AI · 출처 · 연구 날짜 · 태그(추가 · 고치기 · 빼기)', async () => {
    await page.selectOption('select[aria-label="출처 종류"]', 'ai');
    await page.fill('input[aria-label="저자 또는 AI 서비스"]', 'ChatGPT');
    await page.fill('input[aria-label="출처 (책 · 글 · 대화 제목)"]', '창세기 원어 대화');
    await page.fill('input[aria-label="연구 날짜"]', '2026-11-30');
    const tag = 'input[aria-label="아이디어 노트 태그 추가"]';
    for (const t of ['창조', '원어', '지울것']) { await page.fill(tag, t); await page.press(tag, 'Enter'); }
    await page.click('button[aria-label="태그 원어 고치기"]');
    await page.fill('input.rx-tag-input', '히브리어');
    await page.click('[data-tag-add]');
    await page.click('button[aria-label="태그 지울것 빼기"]');
    const r = await until(page, async () => { const x = (await ideasOf(page)).find((y) => y.id === aiId); return x.tags.join() === '창조,히브리어' && x.author === 'ChatGPT' && x.studiedAt === '2026-11-30' && x.origin === 'ai' && x.source ? x : null; }, '필드 저장');
    return `${r.origin} · ${r.author} · ${r.source} · ${r.studiedAt} · #${r.tags.join(' #')}`;
  });

  await check('관련 성경 본문 여러 곳 연결 (선택) · 중복 제외 · 칩 묶음', async () => {
    await page.click('[data-pick="idea-ref"]');
    await page.fill('.sm-pick input[aria-label="성경 주소"]', '창 1:1-3; 요 1:1');
    await page.press('.sm-pick input[aria-label="성경 주소"]', 'Enter');
    await page.waitForSelector('.popover.sm-pick', { state: 'detached' });
    await page.click('[data-pick="idea-ref"]');
    await page.fill('.sm-pick input[aria-label="성경 주소"]', '요 1:1');
    await page.press('.sm-pick input[aria-label="성경 주소"]', 'Enter');
    await page.waitForSelector('.toast:has-text("이미 연결한 본문")');
    await page.waitForSelector('.popover.sm-pick', { state: 'detached' }); // 이미 닫혔다. 여기서 Esc 를 더 누르면 아이디어 노트가 닫힌다
    const r = (await ideasOf(page)).find((y) => y.id === aiId);
    assert(r.refs.length === 4, JSON.stringify(r.refs));
    const chips = await page.locator('.idea-ref .sm-tag-name').allTextContents();
    assert(chips.length === 2, chips.join('|'));
    return chips.join(' · ');
  });

  await check('외부 링크: Notion 페이지 · 웹 자료 (http(s) 만, 새 창)', async () => {
    await page.click('[data-add-link]');
    await page.fill('input[aria-label="링크 주소"]', 'javascript:alert(1)');
    await page.click('.sm-pick button[type="submit"]');
    await page.waitForSelector('.sm-pick-err');
    await page.fill('input[aria-label="링크 주소"]', 'https://www.notion.so/test-page-0123456789abcdef');
    await page.fill('input[aria-label="링크 이름"]', '창조 연구 (Notion)');
    await page.click('.sm-pick button[type="submit"]');
    await page.click('[data-add-link]');
    await page.fill('input[aria-label="링크 주소"]', 'example.org/genesis');
    await page.click('.sm-pick button[type="submit"]');
    const r = await until(page, async () => { const x = (await ideasOf(page)).find((y) => y.id === aiId); return x.links.length === 2 ? x : null; }, '링크 저장');
    assert(r.links.every((l) => /^https?:/.test(l.url)), '주소 형식');
    const a = page.locator('.idea-link.notion a');
    assert((await a.getAttribute('target')) === '_blank' && (await a.getAttribute('rel')).includes('noopener'), '새 창 · noopener');
    assert((await page.locator('.idea-badge').count()) === 1, 'Notion 표시');
    return r.links.map((l) => l.url).join(' · ');
  });

  await check('성경 본문 없이 자유 노트 저장 (연결 강제 없음)', async () => {
    await newNote(page, '[테스트] 묵상 — 본문 없는 생각');
    await page.locator(ED).click();
    await page.keyboard.type('목회 경험에서 얻은 생각: 기다림은 신뢰의 다른 이름이다. 고유검색어둘');
    const r = await until(page, async () => (await ideasOf(page)).find((x) => x.title.includes('묵상') && x.body.includes('고유검색어둘')), '저장');
    assert(r.refs.length === 0 && !r.origin, '연결 · 출처 없음');
    return `${r.title} · 본문 연결 0`;
  });

  await check('검색: 제목 · 태그 · 성경 주소 · 출처 · 본문(머리에 없는 낱말) · 태그 거르기', async () => {
    const s = 'input[aria-label="아이디어 노트 검색"]';
    const rows = () => page.locator('.lib.idea .lib-row').count();
    const out = [];
    for (const [q, n] of [['원어', 1], ['#히브리어', 1], ['창 1:1', 1], ['ChatGPT', 1], ['고유검색어둘', 1], ['אֱלֹהִים', 1], ['없는낱말xyz', 0]]) {
      await page.fill(s, q);
      await until(page, async () => (await rows()) === n && !(await page.locator('.idea-count').textContent()).includes('검색 중'), `‘${q}’ → ${n}`);
      out.push(`${q}:${n}`);
    }
    await page.fill(s, '');
    await page.selectOption('select[aria-label="태그로 거르기"]', '창조');
    assert((await rows()) === 1, '태그 거르기');
    await page.selectOption('select[aria-label="태그로 거르기"]', '');
    return out.join(' · ');
  });

  await check('새로고침 → 다시 열기: 서식 · 원어 · 필드 그대로', async () => {
    await page.waitForTimeout(600);
    await page.reload();
    await ready(page);
    await openPanel(page);
    await page.click(`[data-idea="${aiId}"]`);
    await page.waitForSelector(`${ED} table`);
    const t = await page.locator(ED).innerText();
    assert(t.includes('בָּרָא') && t.includes('λόγος'), '원어');
    assert((await page.inputValue('.idea-title')).includes('AI 답변'), '제목');
    assert((await page.locator('.idea-fields .rx-tag').count()) === 2 && (await page.locator('.idea-link').count()) === 2, '태그 · 링크');
    await page.screenshot({ path: path.join(OUT, 'pc-paper-editor.png') });
    return 'OK';
  });

  await check('본문 칩 → 성경 본문으로 이동', async () => {
    await page.locator('.idea-ref .sm-tag-name', { hasText: '요' }).click();
    await page.waitForSelector('.lib.idea', { state: 'detached' });
    await page.waitForFunction(() => document.querySelector('.ch-book')?.textContent === '요한복음' && document.querySelector('.ch-num')?.textContent === '1');
    return '요한복음 1장';
  });

  await check('설교 작업실: ‘+ 아이디어’ 로 자료함에 담기 · 출처 표시 · 원본 열람 · 중복 방지', async () => {
    await page.click('.mode-btn[data-mode="sermon"]');
    await page.click('.sm-new');
    await page.waitForSelector('.sm-work');
    await page.fill('.sm-title', '[테스트] 아이디어 활용 설교');
    await page.click('.sm-tab[data-tab="materials"]');
    await page.click('[data-add-idea]');
    await page.waitForSelector('.idea-pick');
    await page.fill('input[aria-label="아이디어 노트 찾기"]', '원어');
    await page.locator('.idea-pick-list button').first().click();
    const s = await until(page, async () => (await sermonsOf(page)).find((x) => x.materials.some((m) => m.source?.kind === 'idea')), '자료 저장');
    const m = s.materials.find((x) => x.source?.kind === 'idea');
    assert(m.source.ideaId === aiId && m.excerpt.includes('בָּרָא') && m.note.includes('ChatGPT'), JSON.stringify(m).slice(0, 200));
    assert((await page.locator('.sm-mat .rx-item-ref', { hasText: '아이디어 노트' }).count()) === 1, '출처 표시');
    // 같은 노트 다시 → 중복 방지
    await page.click('[data-add-idea]');
    await page.fill('input[aria-label="아이디어 노트 찾기"]', '원어');
    await page.locator('.idea-pick-list button').first().click();
    await page.waitForSelector('.toast:has-text("이미 담은 자료")');
    // 원본 열람
    await page.locator('.sm-mat-main').first().click();
    await page.click('.sm-source button:has-text("원본 열람")');
    await page.waitForSelector(`.lib.idea [data-idea-editor="${aiId}"]`);
    return `${m.title} · 발췌 ${m.excerpt.length}자`;
  });

  await check('아이디어 화면에서 ‘설교 자료로 담기’ (열린 설교로)', async () => {
    await page.click('.lib-row-main:has-text("묵상")');
    await page.click('.idea-foot button:has-text("설교 자료로 담기")');
    await page.waitForSelector('.toast:has-text("설교 자료에 담았습니다")');
    const s = (await sermonsOf(page)).find((x) => x.title.includes('아이디어 활용'));
    assert(s.materials.filter((m) => m.source?.kind === 'idea').length === 2, '2개');
    return '2개 담김';
  });

  await check('삭제 → 되돌리기 (원본 · 설교 자료 보존)', async () => {
    const n0 = (await ideasOf(page)).length;
    await page.click('.idea-foot button:has-text("삭제")');
    await until(page, async () => (await ideasOf(page)).length === n0 - 1, '삭제');
    await page.click('.toast button');
    const r = await until(page, async () => (await ideasOf(page)).find((x) => x.title.includes('묵상')), '되돌리기');
    assert(r.body.includes('고유검색어둘'), '본문 복구');
    return 'OK';
  });

  let backupPath;
  await check('JSON 백업에 아이디어 노트 포함 (머리 + 본문 · 서식)', async () => {
    await page.click('button[aria-label="아이디어 노트 닫기"]');
    await page.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("JSON 백업 내려받기")')]);
    backupPath = path.join(TMP, 'backup.json');
    await dl.saveAs(backupPath);
    await page.keyboard.press('Escape');
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert(b.counts.ideas === 2 && b.data.ideas.length === 2, JSON.stringify(b.counts));
    const x = b.data.ideas.find((i) => i.id === aiId);
    assert(x.rich.includes('<table') && x.body.includes('λόγος') && x.links.length === 2 && x.refs.length === 4, '내용');
    return JSON.stringify(b.counts);
  });

  await check('오프라인: 새 노트 작성 · 저장 · 새로고침 후 유지', async () => {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) { await page.reload(); await ready(page); }
    await pc.setOffline(true);
    await page.reload();
    await ready(page);
    await openPanel(page);
    await newNote(page, '[테스트] 오프라인 노트');
    await page.locator(ED).click();
    await page.keyboard.type('비행기 안에서 쓴 생각');
    await until(page, async () => (await ideasOf(page)).some((x) => x.body.includes('비행기')), '오프라인 저장');
    await page.waitForTimeout(500);
    await page.reload();
    await ready(page);
    await openPanel(page);
    assert((await page.locator('.lib-row-main:has-text("오프라인 노트")').count()) === 1, '유지');
    await pc.setOffline(false);
    return '네트워크 차단 상태에서 열기 · 작성 · 저장 · 새로고침 정상';
  });
  await pc.setOffline(false);

  // ── 백업 복원: 빈 기기 · 예전 백업 ─────────────────────────────
  console.log('\n[복원]');
  const fresh = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const fp = await fresh.newPage();
  cur = fp;
  track(fp, 'fresh');
  await fp.goto(URL);
  await ready(fp);
  await check('빈 기기에 복원 → 아이디어 노트 · 서식 · 링크 · 본문 연결 복원, 다시 복원해도 중복 없음', async () => {
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', backupPath);
    await fp.waitForSelector('.toast:has-text("복원했습니다")');
    await fp.keyboard.press('Escape');
    let xs = await ideasOf(fp);
    assert(xs.length === 2, `${xs.length}`);
    const x = xs.find((i) => i.id === aiId);
    assert(x.rich.includes('<table') && x.links.length === 2 && x.refs.length === 4 && x.tags.length === 2, '내용');
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', backupPath);
    await fp.waitForSelector('.toast:has-text("유지")');
    await fp.keyboard.press('Escape');
    xs = await ideasOf(fp);
    assert(xs.length === 2, '중복');
    await openPanel(fp);
    await fp.click(`[data-idea="${aiId}"]`);
    await fp.waitForSelector(`${ED} table`);
    return '2개 복원 · 재복원 중복 0';
  });
  await check('예전 백업(아이디어 칸 없음)을 복원해도 아이디어 노트는 그대로', async () => {
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    delete b.data.ideas;
    delete b.counts.ideas;
    const old = path.join(TMP, 'backup-old.json');
    fs.writeFileSync(old, JSON.stringify(b));
    await fp.click('button[aria-label="아이디어 노트 닫기"]');
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', old);
    await fp.waitForSelector('.toast:has-text("유지")');
    await fp.keyboard.press('Escape');
    assert((await ideasOf(fp)).length === 2, '사라짐');
    return '2개 유지';
  });
  await check('손상 · 위험 값이 든 백업: 스크립트 · javascript: 링크 제거', async () => {
    const b = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    b.data.ideas = [{ id: 'evil-1', title: '[테스트] 위험', body: 'x', rich: '<p>x<script>alert(1)</script><img src=x onerror=alert(1)></p>', links: [{ url: 'javascript:alert(1)' }, { url: 'https://ok.example/' }], refs: [{ book: 'GEN', chapter: 'x' }], tags: [1, '좋음'], updatedAt: '2099-01-01T00:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z' }];
    const bad = path.join(TMP, 'backup-evil.json');
    fs.writeFileSync(bad, JSON.stringify(b));
    await fp.click('button[aria-label="설정"]');
    await fp.setInputFiles('[data-testid="restore-input"]', bad);
    // 앞 복원의 ‘복원했습니다’ 알림이 아직 떠 있을 수 있으므로 알림 대신 복원된 기록을 기다린다
    await until(fp, async () => (await ideasOf(fp)).some((i) => i.id === 'evil-1'), '위험 값 백업 복원');
    await fp.keyboard.press('Escape');
    const x = (await ideasOf(fp)).find((i) => i.id === 'evil-1');
    assert(x && !/script|onerror/i.test(x.rich) && x.links.length === 1 && x.refs.length === 0 && x.tags.join() === '좋음', JSON.stringify(x));
    return '정제됨';
  });
  await fresh.close();

  // ── 무결성 · 그림 ──────────────────────────────────────────────
  console.log('\n[무결성 · 그림]');
  /** 저장소 쓰기를 실패시킨다: 아이디어 본문(ideab:)을 쓰는 순간 그 트랜잭션을 중단 (디스크 가득 · 저장 오류와 같은 결과) */
  const failIdeaBodies = (page, on) => page.evaluate((on) => {
    if (!window.__origPut) {
      window.__origPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (v, k) {
        const req = window.__origPut.call(this, v, k);
        const key = k ?? (v && v.key);
        if (window.__failIdea && typeof key === 'string' && key.startsWith('ideab:')) this.transaction.abort();
        return req;
      };
    }
    window.__failIdea = on;
  }, on);
  /** 머리(idea:)와 본문(ideab:)이 짝을 이루는지 */
  const pairs = (page) => idb(page, (db) => new Promise((res) => {
    const q = db.transaction('meta').objectStore('meta').getAllKeys(IDBKeyRange.bound('idea', 'ideb'));
    q.onsuccess = () => {
      const h = new Set(q.result.filter((k) => k.startsWith('idea:')).map((k) => k.slice(5)));
      const b = new Set(q.result.filter((k) => k.startsWith('ideab:')).map((k) => k.slice(6)));
      res({ heads: h.size, bodies: b.size, lone: [...h].filter((x) => !b.has(x)).concat([...b].filter((x) => !h.has(x))) });
    };
  }));
  const imgInfo = (page, id) => idb(page, (db, id) => new Promise((res) => {
    const q = db.transaction('meta').objectStore('meta').get('img:' + id);
    q.onsuccess = () => res(q.result ? { size: q.result.value.blob.size, type: q.result.value.type, w: q.result.value.w } : null);
  }), id);
  const ic = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  const ip = await ic.newPage();
  cur = ip;
  track(ip, 'img');
  await ip.goto(URL);
  await ready(ip);
  let imgId, imgNoteId, imgBackup, imgSize;
  await check('그림이 든 아이디어 노트: 붙여넣기 → 이 기기 그림 저장 · 노트에 참조', async () => {
    await openPanel(ip);
    await newNote(ip, '[테스트] 그림 노트 — 성막 배치도');
    await ip.locator(ED).click();
    await ip.keyboard.type('성막 배치 그림 설명');
    await ip.evaluate((sel) => {
      const c = document.createElement('canvas');
      c.width = 320; c.height = 200;
      const g = c.getContext('2d');
      g.fillStyle = '#c84'; g.fillRect(0, 0, 320, 200); g.fillStyle = '#fff'; g.font = '28px sans-serif'; g.fillText('성막', 120, 110);
      const bin = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), (ch) => ch.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bin], 'tabernacle.png', { type: 'image/png' }));
      const el = document.querySelector(sel);
      el.focus();
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, ED);
    await ip.waitForFunction((sel) => { const i = document.querySelector(`${sel} img[data-img]`); return i && i.complete && i.naturalWidth > 0; }, ED, { timeout: 10000 });
    imgId = await ip.locator(`${ED} img[data-img]`).first().getAttribute('data-img');
    const r = await until(ip, async () => (await ideasOf(ip)).find((x) => x.title.includes('그림 노트') && x.rich?.includes(imgId) && x.body.includes('성막 배치')), '그림 노트 저장');
    imgNoteId = r.id;
    const info = await imgInfo(ip, imgId);
    assert(info && info.type === 'image/png' && info.size > 0, JSON.stringify(info));
    imgSize = info.size;
    return `그림 ${imgId.slice(0, 8)}… · ${info.size}B · ${info.w}px`;
  });
  await check('저장 실패(트랜잭션 중단) → 머리 · 본문 둘 다 예전 그대로, 안내 표시 · 다시 저장되면 둘 다 새것', async () => {
    const before = (await ideasOf(ip)).find((x) => x.id === imgNoteId);
    await failIdeaBodies(ip, true);
    await ip.locator(ED).click();
    await ip.keyboard.press('End');
    await ip.keyboard.type(' 실패시험문구');
    await ip.waitForSelector('.idea-save-err', { timeout: 5000 });
    await ip.waitForTimeout(600);
    const mid = (await ideasOf(ip)).find((x) => x.id === imgNoteId);
    assert(mid.updatedAt === before.updatedAt && mid.snippet === before.snippet && !mid.body.includes('실패시험문구'), '반쪽 저장: ' + JSON.stringify({ u: [before.updatedAt, mid.updatedAt], s: mid.snippet }));
    await failIdeaBodies(ip, false);
    const after = await until(ip, async () => (await ideasOf(ip)).find((x) => x.id === imgNoteId && x.body.includes('실패시험문구') && x.snippet.includes('실패시험문구')), '재시도 저장', 8000);
    await until(ip, async () => !(await ip.locator('.idea-save-err').count()), '안내 사라짐');
    const pr = await pairs(ip);
    assert(!pr.lone.length && after.rich.includes(imgId), JSON.stringify(pr));
    return `실패 중 DB 변경 0 · 재시도 뒤 머리 · 본문 함께 갱신 · 짝 ${pr.heads}/${pr.bodies}`;
  });
  await check('그림 노트 JSON 백업: 노트 서식의 그림 참조 + 그림 내용(Base64) 함께', async () => {
    await ip.click('button[aria-label="아이디어 노트 닫기"]');
    await ip.click('button[aria-label="설정"]');
    const [dl] = await Promise.all([ip.waitForEvent('download'), ip.click('button:has-text("JSON 백업 내려받기")')]);
    imgBackup = path.join(TMP, 'backup-img.json');
    await dl.saveAs(imgBackup);
    await ip.keyboard.press('Escape');
    const b = JSON.parse(fs.readFileSync(imgBackup, 'utf8'));
    const n = b.data.ideas.find((x) => x.id === imgNoteId);
    const im = (b.data.images || []).find((x) => x.id === imgId);
    assert(n && n.rich.includes(imgId) && im && Buffer.from(im.data, 'base64').length === imgSize, JSON.stringify({ n: !!n, im: !!im, counts: b.counts }));
    return `ideas ${b.counts.ideas} · images ${b.counts.images} · ${imgSize}B 일치`;
  });
  await ic.close();

  const rc = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const rp2 = await rc.newPage();
  cur = rp2;
  track(rp2, 'img-restore');
  await rp2.goto(URL);
  await ready(rp2);
  await check('복원 도중 실패 → 아무것도 쓰지 않음 (노트 · 그림 모두 0, 반쪽 없음)', async () => {
    await failIdeaBodies(rp2, true);
    await rp2.click('button[aria-label="설정"]');
    await rp2.setInputFiles('[data-testid="restore-input"]', imgBackup);
    await rp2.waitForSelector('.toast:has-text("복원하지 못했습니다")');
    await rp2.keyboard.press('Escape');
    const pr = await pairs(rp2);
    const info = await imgInfo(rp2, imgId);
    assert(pr.heads === 0 && pr.bodies === 0 && !info, JSON.stringify({ pr, info }));
    await failIdeaBodies(rp2, false);
    return '‘복원하지 못했습니다 — 이 기기의 자료는 바뀌지 않았습니다’ · 머리 0 · 본문 0 · 그림 0';
  });
  await check('빈 기기에 복원 → 그림 노트 · 그림 원본 그대로 (표시 · 크기 · 내용 동일)', async () => {
    await rp2.click('button[aria-label="설정"]');
    await rp2.setInputFiles('[data-testid="restore-input"]', imgBackup);
    await rp2.waitForSelector('.toast:has-text("복원했습니다")');
    await rp2.keyboard.press('Escape');
    const info = await imgInfo(rp2, imgId);
    assert(info && info.size === imgSize && info.type === 'image/png', JSON.stringify(info));
    const pr = await pairs(rp2);
    assert(!pr.lone.length && pr.heads === 1, JSON.stringify(pr));
    await openPanel(rp2);
    await rp2.click(`[data-idea="${imgNoteId}"]`);
    await rp2.waitForFunction((sel) => { const i = document.querySelector(`${sel} img[data-img]`); return i && i.complete && i.naturalWidth > 0; }, ED, { timeout: 10000 });
    const body = await rp2.locator(ED).innerText();
    assert(body.includes('실패시험문구'), '본문');
    await rp2.screenshot({ path: path.join(OUT, "restored-image.png") });
    return `그림 ${info.size}B 동일 · 표시 정상 · 짝 ${pr.heads}/${pr.bodies}`;
  });
  await rc.close();

  // ── 1만 건 ────────────────────────────────────────────────────
  console.log('\n[대량: 아이디어 노트 10,000건]');
  const big = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const bp = await big.newPage();
  cur = bp;
  track(bp, 'big');
  await bp.goto(URL);
  await ready(bp);
  await check('10,000건: 열기 · 목록 · 머리 검색 · 본문 검색 · 노트 열기 시간', async () => {
    const t0 = Date.now();
    await idb(bp, (db) => new Promise((res) => {
      const tx = db.transaction('meta', 'readwrite');
      const st = tx.objectStore('meta');
      const para = '하나님의 말씀은 살아 있고 활력이 있어 좌우에 날선 어떤 검보다도 예리하다. '.repeat(12);
      for (let i = 0; i < 10000; i++) {
        const id = `bulk-${String(i).padStart(5, '0')}`;
        const body = `${para} 일련번호${i} ${i === 7777 ? '숨은낱말칠칠' : ''}`;
        const t = new Date(Date.UTC(2020, 0, 1) + i * 3600e3).toISOString();
        st.put({ key: 'idea:' + id, value: { id, title: `[테스트] 대량 노트 ${i}`, tags: [`묶음${i % 50}`], refs: i % 3 ? [] : [{ book: 'JHN', chapter: 1 + (i % 20), verse: 1 }], translationId: 'krv', links: [], snippet: body.slice(0, 160), chars: body.length, createdAt: t, updatedAt: t } });
        st.put({ key: 'ideab:' + id, value: { id, body, rich: `<h2>노트 ${i}</h2><p>${body}</p>` } });
      }
      tx.oncomplete = () => res();
    }));
    const seed = Date.now() - t0;
    await bp.reload();
    await ready(bp);
    const a = Date.now();
    await openPanel(bp);
    await bp.waitForFunction(() => /10,000개/.test(document.querySelector('.idea-count')?.textContent ?? ''));
    const open = Date.now() - a;
    const rows = await bp.locator('.lib.idea .lib-row').count();
    assert(rows <= 201, `한 번에 그린 줄 ${rows}`);
    const b = Date.now();
    await bp.fill('input[aria-label="아이디어 노트 검색"]', '대량 노트 9999');
    await bp.waitForFunction(() => document.querySelectorAll('.lib.idea .lib-row').length === 1);
    const head = Date.now() - b;
    const c = Date.now();
    await bp.fill('input[aria-label="아이디어 노트 검색"]', '숨은낱말칠칠');
    await bp.waitForFunction(() => document.querySelectorAll('.lib.idea .lib-row').length === 1 && !document.querySelector('.idea-count')?.textContent.includes('검색 중'), null, { timeout: 30000 });
    const body = Date.now() - c;
    const d = Date.now();
    await bp.locator('.lib-row-main').first().click();
    await bp.waitForSelector(`${ED} h2`);
    const openNote = Date.now() - d;
    const mem = await bp.evaluate(() => performance.memory?.usedJSHeapSize ?? 0);
    assert(open < 4000 && head < 1500 && body < 8000 && openNote < 2500, JSON.stringify({ open, head, body, openNote }));
    return `넣기 ${seed}ms · 화면 열기 ${open}ms (그린 줄 ${rows}) · 제목 검색 ${head}ms · 본문 검색 ${body}ms · 노트 열기 ${openNote}ms · 힙 ${Math.round(mem / 1048576)}MB`;
  });
  await check('10,000건 백업 · 복원 (JSON)', async () => {
    await bp.click('button[aria-label="아이디어 노트 닫기"]');
    await bp.click('button[aria-label="설정"]');
    const a = Date.now();
    const [dl] = await Promise.all([bp.waitForEvent('download', { timeout: 60000 }), bp.click('button:has-text("JSON 백업 내려받기")')]);
    const p2 = path.join(TMP, 'backup-10k.json');
    await dl.saveAs(p2);
    const ms = Date.now() - a;
    await bp.keyboard.press('Escape');
    const b = JSON.parse(fs.readFileSync(p2, 'utf8'));
    assert(b.counts.ideas === 10000, `${b.counts.ideas}`);
    const size = fs.statSync(p2).size;
    const c2 = await browser.newContext();
    const rp = await c2.newPage();
    track(rp, 'restore10k');
    await rp.goto(URL);
    await ready(rp);
    await rp.click('button[aria-label="설정"]');
    const r0 = Date.now();
    await rp.setInputFiles('[data-testid="restore-input"]', p2);
    await rp.waitForSelector('.toast:has-text("복원했습니다")', { timeout: 120000 });
    const rms = Date.now() - r0;
    const n = (await ideasOf(rp)).length;
    await c2.close();
    fs.rmSync(p2);
    assert(n === 10000, `${n}`);
    return `백업 ${ms}ms · ${(size / 1048576).toFixed(1)}MB · 복원 ${rms}ms · ${n}건`;
  });
  await big.close();

  // ── 다섯 테마 × PC · 휴대폰 ────────────────────────────────────
  for (const device of ['pc', 'phone']) {
    for (const theme of THEMES) {
      const ctx = await browser.newContext(device === 'pc' ? { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } : devices['iPhone 13']);
      await ctx.addInitScript((t) => { try { localStorage.setItem('biblenote:theme', t); } catch {} }, theme);
      const tp = await ctx.newPage();
      cur = tp;
      track(tp, `${device}/${theme}`);
      await tp.goto(URL);
      await ready(tp);
      await check(`${device} · ${theme}: 열기 · 작성 · 넘침 없음 · 글자 대비`, async () => {
        await openPanel(tp);
        await newNote(tp, '[테스트] 테마 확인 노트');
        await tp.locator(ED).click();
        await paste(tp, ED, F.CHATGPT_HTML, '');
        await tp.fill('input[aria-label="아이디어 노트 태그 추가"]', '테마');
        await tp.press('input[aria-label="아이디어 노트 태그 추가"]', 'Enter');
        await tp.click('[data-add-link]');
        await tp.fill('input[aria-label="링크 주소"]', 'https://www.notion.so/theme-check');
        await tp.click('.sm-pick button[type="submit"]');
        await until(tp, async () => (await ideasOf(tp)).some((x) => x.rich?.includes('<table') && x.links.length), '저장');
        const ov = await overflow(tp);
        assert(ov <= 0, `가로 넘침 ${ov}`);
        // 대비: 제목 · 본문 · 메타 · 태그 · 링크 (계산된 색과 바탕)
        const cs = await tp.evaluate(() => {
          const rgb = (s) => { const m = s.match(/rgba?\(([^)]+)\)/) || s.match(/color\(srgb ([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); const k = s.startsWith('color(') ? 255 : 1; return { c: v.slice(0, 3).map((x) => x * k), a: v.length > 3 ? v[3] : 1 }; };
          const bgOf = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c && c.a > 0.5) return c.c; } return [255, 255, 255]; };
          const pick = (sel) => { const e = document.querySelector(sel); return e ? { fg: rgb(getComputedStyle(e).color).c, bg: bgOf(e), sel } : null; };
          return ['.idea-title', '.idea-scroll .ProseMirror p', '.idea-foot', '.idea-fields .sm-label', '.idea-fields .rx-tag .sm-tag-name', '.idea-link a', '.lib-row.on .rx-item-title', '.lib-row.on .idea-meta'].map(pick).filter(Boolean);
        });
        const low = cs.map((c) => ({ sel: c.sel, r: ratio(c.fg, c.bg) })).filter((c) => c.r < 4.5);
        assert(!low.length, low.map((c) => `${c.sel} ${c.r.toFixed(2)}`).join(', '));
        const min = Math.min(...cs.map((c) => ratio(c.fg, c.bg)));
        if (device === 'phone') {
          await tp.click('.lib-back');
          await tp.waitForSelector('.lib-row-main');
          assert((await overflow(tp)) <= 0, '목록 넘침');
          await tp.locator('.lib-row-main').first().click();
          await tp.waitForSelector('.idea-title');
        }
        if (theme === 'paper' || theme === 'dark') await tp.screenshot({ path: path.join(OUT, `${device}-${theme}.png`) });
        return `대비 최저 ${min.toFixed(2)}:1 (${cs.length}곳)`;
      });
      await ctx.close();
    }
  }

  await browser.close();
  if (errors.length) console.log('\n페이지 오류:', errors);
  const ext = [...new Set(external)];
  if (ext.length) console.log('\n외부 요청:', ext);
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} 통과${errors.length ? ` · 페이지 오류 ${errors.length}` : ''}${ext.length ? ` · 외부 요청 ${ext.length}` : ''}`);
  process.exit(bad || errors.length || ext.length ? 1 : 0);
})();
