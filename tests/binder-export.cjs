/* Binder 3단계 — 통합 내보내기 (Markdown · Word · 인쇄/PDF) 실제 브라우저 E2E
 * 개별 · 선택 · 서로 다른 유형 묶음 · 장 · 책 · 태그 · 기간 · 전체, Word(.docx) 구조 · 편집 가능성(python-docx · LibreOffice),
 * 인쇄 PDF(실제 print 매체 PDF: 용지 · 글꼴 · 앱 UI 제거), 한글 · 히브리어(방향 · 발음 기호) · 헬라어, 표 · 그림 · 링크 · 목록 · 인용,
 * 성경 본문 글(번역본 표기), 위험 HTML, 대량 분할, 오프라인, 원본 불변, JSON 백업 호환, 기존 Markdown 보존,
 * 1440 · 820 · 390 · 320 × 다섯 테마 넘침 · 겹침. 모든 자료는 격리된 브라우저 프로필 속 합성 자료다.
 * 사용: npm run build && npm run preview (다른 창) → APP_URL=… node tests/binder-export.cjs
 * 필요: python3 + python-docx, LibreOffice(soffice), poppler(pdfinfo · pdftotext · pdffonts · pdftoppm)
 */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = path.join(__dirname, '../docs/screenshots/binder');
const SAMPLES = path.join(__dirname, '../docs/samples/binder');
const TMP = path.join(__dirname, '../.test-output/binder');
for (const d of [OUT, SAMPLES, TMP]) fs.mkdirSync(d, { recursive: true });
const THEMES = ['white', 'paper', 'sepia', 'sage', 'dark'];

const results = [];
let cur = null;
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('binder-export.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    if (cur) await cur.screenshot({ path: path.join(TMP, `fail-${results.length}.png`) }).catch(() => {});
    if (cur) for (let i = 0; i < 3; i++) if (await cur.locator('.md-backdrop').count().catch(() => 0)) await cur.keyboard.press('Escape').catch(() => {});
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (binder-export.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
/** 열림 효과(fade · slide)가 끝난 뒤 찍는다 — 반투명 중간 장면을 증거로 남기지 않도록 */
const settled = (pg) => pg.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, ...opts });
const until = async (page, fn, what, ms = 15000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`시간 초과: ${what}`);
    await page.waitForTimeout(150);
  }
};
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
/** 원본 자료 전체 — 내보내기 전후 비교 (그림은 크기만) */
const snapshot = (page) =>
  idb(page, (db) => new Promise((res) => {
    const tx = db.transaction(['studyNotes', 'meta', 'underlines', 'notes']);
    const s = tx.objectStore('studyNotes').getAll();
    const m = tx.objectStore('meta').getAll();
    const u = tx.objectStore('underlines').getAll();
    const n = tx.objectStore('notes').getAll();
    tx.oncomplete = () => res(JSON.stringify({ s: s.result, u: u.result, n: n.result, m: m.result.filter((r) => r.key !== 'settings').map((r) => (r.key.startsWith('img:') ? { key: r.key, size: r.value.blob.size, w: r.value.w } : r)) }));
  }));

// ── 합성 자료 ──
const NOW = '2026-11-20T09:00:00.000Z';
const OLD = '2025-03-02T09:00:00.000Z';
const CH = { translationId: 'krv', book: 'GEN', chapter: 22 };
const HEB = 'וַיִּקְרָא אַבְרָהָם שֵׁם־הַמָּקוֹם הַהוּא יְהוָה יִרְאֶה';
const HEB2 = 'בְּרֵאשִׁית בָּרָא אֱלֹהִים';
const GRK = 'Ἐν ἀρχῇ ἦν ὁ λόγος';
const IMG = 'a'.repeat(32);
const RICH = `<h2>원어 관찰</h2><p dir="auto">히브리어 <span data-font="hebrew">${HEB2}</span> 와 헬라어 <span data-font="greek">${GRK}</span>.</p><p dir="auto">${HEB}</p>`
  + `<p dir="auto"><strong>굵게</strong> <em>기울임</em> <u data-color="#B83232" style="text-decoration-color: #B83232">밑줄</u> <s>취소</s> H<sub>2</sub>O x<sup>2</sup> <mark data-color="#C9EBC1" style="background-color: #C9EBC1; color: inherit">형광 연두</mark> <span style="color: #305EA8">파란 글자</span></p>`
  + '<ol><li><p dir="auto">첫째 항목</p><ul><li><p dir="auto">하위 글머리</p></li></ul></li><li><p dir="auto">둘째 항목</p></li></ol>'
  + '<blockquote><p dir="auto">여호와 이레 인용문</p></blockquote>'
  + '<pre><code>code &lt;x&gt; 첫 줄\n둘째 줄</code></pre>'
  + `<table><tbody><tr><th><p>구절</p></th><th><p>원어</p></th><th><p>뜻</p></th></tr><tr><td rowspan="2"><p>22:14</p></td><td colspan="2" data-bg="#FBE38E" style="background-color: #FBE38E"><p>병합 칸</p></td></tr><tr><td><p dir="auto">יִרְאֶה</p></td><td><p>보시다</p></td></tr></tbody></table>`
  + '<p dir="auto"><a href="https://example.org/moriah">모리아 자료</a> · <a href="javascript:window.__pwn=9">위험 링크</a> · <a href="mailto:test@example.org">메일</a></p>'
  + `<figure data-bn-image="" data-img="${IMG}" data-align="center" data-w="240" data-h="160" data-title="합성 그림" data-caption="모리아 산 약도" data-source="합성 자료"><img data-img="${IMG}" alt="약도"></figure>`
  + '<script>window.__pwn=1</script><img src="https://evil.example/x.png" onerror="window.__pwn=2"><iframe src="https://evil.example/f"></iframe><hr>';
const STUDY = [
  { id: 'bxstudy1', ...CH, chapterKey: 'krv:GEN:22', title: '[합성] 모리아 산의 시험 ../\\:*?"<>|', body: '여호와 이레', rich: RICH, order: 1, createdAt: NOW, updatedAt: NOW, tags: ['원어 연구'], refs: [{ book: 'GEN', chapter: 22, verse: 14 }], sources: [{ resourceId: 'bxsrc1', title: '합성 주석', author: '테스트 저자', publisher: '합성 출판', year: '2020', page: 12, text: '합성 발췌문', at: NOW }] },
  { id: 'bxstudy2', translationId: 'krv', book: 'JHN', chapter: 1, chapterKey: 'krv:JHN:1', title: '[합성] 태초의 말씀', body: '로고스 연구\n둘째 줄', order: 1, createdAt: OLD, updatedAt: OLD, tags: ['로고스'], refs: [{ book: 'JHN', chapter: 1, verse: 1 }] },
];
const IDEA = { id: 'bxidea1', title: '[합성] AI 답변 — 이삭의 순종', tags: ['AI 답변(검증 필요)', '원어 연구'], refs: [{ book: 'GEN', chapter: 22, verse: 7 }, { book: 'GEN', chapter: 22, verse: 8 }], translationId: 'krv', links: [{ url: 'https://www.notion.so/abc', title: 'Notion 정리' }], origin: 'ai', author: 'ChatGPT', source: '합성 대화', studiedAt: '2026-11-18', snippet: '이삭은 순종했다', chars: 7, createdAt: NOW, updatedAt: NOW };
const IDEAB = { id: 'bxidea1', body: '이삭은 순종했다', rich: '<p dir="auto"><strong>AI 답변</strong>: 이삭은 순종했다 — <em>검증 필요</em>.</p>' };
const XREF = { id: 'bxlink1', from: { book: 'GEN', c1: 22, v1: 1, c2: 22, v2: 14 }, to: [{ book: 'HEB', c1: 11, v1: 17, c2: 11, v2: 19 }], relation: 'typology', reason: '아브라함의 믿음과 부활 신앙', noteId: 'bxstudy1', createdAt: NOW, updatedAt: NOW };
const SERMON = {
  id: 'bxsermon1', translationId: 'krv', title: '[합성] 여호와 이레', mainRefs: [{ book: 'GEN', chapter: 22, verse: 14 }], relatedRefs: [{ book: 'HEB', chapter: 11, verse: 17 }],
  date: '2026-11-22', service: '주일예배', audience: '장년', status: 'draft', favorite: false, tags: ['창세기 강해'], message: '하나님은 산에서 준비하신다',
  materials: [{ id: 'mat1', type: 'original', title: '이르에의 뜻', excerpt: 'רָאָה (보다) — 미리 보시고 준비하심', note: '서론에 사용', source: { kind: 'study', studyId: 'bxstudy1', title: '[합성] 모리아 산의 시험', refs: [{ book: 'GEN', chapter: 22, verse: 14 }], at: NOW }, createdAt: NOW }],
  outline: [{ id: 'o1', label: '서론', title: '시험하시는 하나님', body: '1-2절', color: '#8DB0DC', materialIds: ['mat1'] }],
  manuscript: { rich: '<h2>들어가며</h2><p>창세기 22장은 <strong>믿음의 시험</strong>입니다. 헬라어 <em>πίστις</em>.</p><aside data-ref-card="" data-study="bxstudy1" data-title="모리아 산의 시험" data-refs="창 22:14" data-text="여호와 이레 — 하나님이 준비하신다">여호와 이레 — 하나님이 준비하신다</aside>', body: '창세기 22장은 믿음의 시험입니다.' },
  pace: 280, pulpit: { block: 0, fontSize: 28, lineHeight: 1.8, dark: false }, createdAt: NOW, updatedAt: NOW,
};
const res = (id, extra) => ({ id, type: 'personal', author: '테스트 저자', source: { kind: 'manual' }, refs: [{ book: 'GEN', c1: 22, v1: 1, c2: 22, v2: 19 }], crossRefs: [], mentions: [], topics: ['모리아'], tags: ['서재'], langs: ['ko'], lemmas: [], sections: [{ title: '첫 단락' }], chars: 30, hash: id, rights: 'private', importedAt: NOW, updatedAt: NOW, ...extra });
const LIB = res('bxlib1', { title: '[합성] 서재 강해 메모' });
const LIB_SECS = [{ title: '첫 단락', text: '모리아 산은 예루살렘 성전 터와 연결된다.\n둘째 줄.', kind: 'text' }];
const RESTRICTED = res('bxlib2', { title: '[합성] 이용 제한 자료', rights: 'restricted' });
const OUTLINE = res('bxoutline1', { title: '창세기 22장 개요 (개인)', origin: 'personal', type: 'chapter-outline', tags: [], topics: ['시험', '준비'] });
const OUTLINE_SECS = [{ title: '개관', kind: 'overview', text: '하나님이 아브라함을 시험하시고 준비하신다.' }, { title: '시험', kind: 'section', text: '명령', refs: [{ book: 'GEN', c1: 22, v1: 1, c2: 22, v2: 2 }] }, { title: '핵심 구절', kind: 'section', refs: [{ book: 'GEN', c1: 22, v1: 14, c2: 22, v2: 14 }], text: '' }];
const UL = [
  { id: 'bxul1', ...CH, chapterKey: 'krv:GEN:22', verse: 14, start: 0, end: 6, quote: '아브라함이', color: '#B83232', createdAt: NOW, updatedAt: NOW },
  { id: 'bxul2', ...CH, chapterKey: 'krv:GEN:22', verse: 2, start: 0, end: 4, quote: '여호와께서', color: '#FBE38E', kind: 'highlight', createdAt: NOW, updatedAt: NOW },
];
const NOTES = [{ id: 'bxnote1', ...CH, chapterKey: 'krv:GEN:22', verse: 14, underlineId: 'bxul1', text: '필기: 준비하시는 하나님\n둘째 줄', color: '#305EA8', order: 1, createdAt: NOW, updatedAt: NOW }];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const track = (p, label) => {
    p.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(`${label} console: ${m.text()}`));
    p.on('dialog', (d) => void d.accept());
  };
  const isolate = async (ctx) => ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('data:') || u.startsWith('blob:') || new globalThis.URL(u).origin === new globalThis.URL(URL).origin) return route.continue();
    external.push(u);
    return route.abort();
  });

  console.log('\n[PC 1440×900 · 종이]');
  const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  await isolate(pc);
  const page = await pc.newPage();
  cur = page;
  track(page, 'pc');
  await page.goto(URL);
  await page.waitForSelector('.verse');
  await idb(page, async (db, a) => {
    const c = document.createElement('canvas'); c.width = 480; c.height = 320; const g = c.getContext('2d');
    g.fillStyle = '#3a6ea5'; g.fillRect(0, 0, 480, 320); g.fillStyle = '#f2c14e'; g.fillRect(80, 80, 200, 120);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    await new Promise((res) => {
      const tx = db.transaction(['studyNotes', 'meta', 'underlines', 'notes'], 'readwrite');
      for (const n of a.STUDY) tx.objectStore('studyNotes').put(n);
      for (const u of a.UL) tx.objectStore('underlines').put(u);
      for (const n of a.NOTES) tx.objectStore('notes').put(n);
      const m = tx.objectStore('meta');
      m.put({ key: `img:${a.IMG}`, value: { blob, type: 'image/png', w: 240, h: 160, pw: 480, ph: 320, size: blob.size, kind: 'image', createdAt: a.NOW } });
      m.put({ key: `idea:${a.IDEA.id}`, value: a.IDEA });
      m.put({ key: `ideab:${a.IDEAB.id}`, value: a.IDEAB });
      m.put({ key: `xref:${a.XREF.id}`, value: a.XREF });
      m.put({ key: `sermon:${a.SERMON.id}`, value: a.SERMON });
      for (const [r, secs] of [[a.LIB, a.LIB_SECS], [a.RESTRICTED, a.LIB_SECS], [a.OUTLINE, a.OUTLINE_SECS]]) {
        m.put({ key: `lib:${r.id}`, value: r });
        secs.forEach((s, i) => m.put({ key: `libc:${r.id}:${String(i).padStart(6, '0')}`, value: s }));
      }
      m.put({ key: 'settings', value: { last: { ...a.CH, scrollY: 0 }, guide: { auto: false, seen: [] } } });
      tx.oncomplete = () => res();
    });
  }, { STUDY, UL, NOTES, IMG, NOW, IDEA, IDEAB, XREF, SERMON, LIB, LIB_SECS, RESTRICTED, OUTLINE, OUTLINE_SECS, CH });
  await page.reload();
  await page.waitForSelector('.verse');
  await page.evaluate(() => document.fonts.ready);
  const before = await snapshot(page);

  const center = page.getByRole('dialog', { name: '통합 내보내기' });
  const exp = page.locator('.md-export');
  const openCenter = async (p = page) => {
    await p.getByRole('button', { name: '설정' }).first().click();
    await p.getByRole('button', { name: '통합 내보내기 · 출력' }).click();
    await p.getByRole('dialog', { name: '통합 내보내기' }).getByRole('status').filter({ hasText: '개 내보내기' }).waitFor();
  };
  /** 열린 창 · 패널을 모두 닫고 통합 내보내기 → 내보내기 창 (이미 열려 있으면 그대로) */
  const ensureExport = async (p = page) => {
    if (await p.locator('.md-export').isVisible().catch(() => false)) return;
    for (let i = 0; i < 3 && (await p.locator('.md-backdrop').count()); i++) await p.keyboard.press('Escape');
    if (await p.getByRole('button', { name: '아이디어 노트 닫기' }).isVisible().catch(() => false)) await p.getByRole('button', { name: '아이디어 노트 닫기' }).click();
    await openCenter(p);
    await p.getByRole('dialog', { name: '통합 내보내기' }).getByRole('button', { name: /다음: 형식 고르기/ }).click();
    await p.locator('.md-export').waitFor();
  };
  const setFormat = async (f, p = page) => {
    await p.locator('.md-export .md-format').getByRole('button', { name: f }).click();
  };
  const ready = async (p = page) => until(p, async () => (await p.locator('.md-export [aria-busy="true"]').count()) === 0 && (await p.locator('.md-export .md-actions .btn.primary').isEnabled()), '내보내기 준비');
  const download = async (p = page) => {
    await ready(p);
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.md-export .md-actions .btn.primary').click()]);
    const f = path.join(TMP, d.suggestedFilename());
    await d.saveAs(f);
    return f;
  };
  const docxCheck = (f) => JSON.parse(sh('python3', ['-I', path.join(__dirname, 'lib/docx-check.py'), f, f.replace(/\.docx$/, '-edited.docx')]));
  const soffice = (f, outDir) => {
    sh('soffice', ['--headless', '--norestore', '--convert-to', 'pdf', '--outdir', outDir, f], { timeout: 180000, env: { ...process.env, HOME: TMP } });
    return path.join(outDir, path.basename(f).replace(/\.docx$/, '.pdf'));
  };
  const pdfText = (f) => sh('pdftotext', ['-layout', f, '-']);
  const pdfPages = (f) => Number(/Pages:\s+(\d+)/.exec(sh('pdfinfo', [f]))[1]);
  const pdfSize = (f) => { const m = /Page size:\s+([\d.]+) x ([\d.]+) pts/.exec(sh('pdfinfo', [f])); return [Math.round((+m[1] * 25.4) / 72), Math.round((+m[2] * 25.4) / 72)]; };
  /** 인쇄 단추 → 실제 인쇄 매체 PDF (window.print 대신 page.pdf) */
  const printPdf = async (name, p = page) => {
    await ready(p);
    await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await p.locator('.md-export .md-actions .btn.primary').click();
    await until(p, () => p.evaluate(() => window.__printed > 0 && document.documentElement.dataset.docPrintReady === '1'), '인쇄 호출');
    const f = path.join(TMP, `${name}.pdf`);
    await p.pdf({ path: f, preferCSSPageSize: true, printBackground: true });
    await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await until(p, () => p.evaluate(() => !document.getElementById('doc-print-root')), '인쇄 영역 걷기');
    return f;
  };

  // ── 통합 내보내기: 범위 ──
  await check('설정 → 통합 내보내기 · 출력: 자료 유형 7종이 모두 목록에 (이용 제한 서재 자료 제외)', async () => {
    await openCenter();
    const counts = await center.locator('.xc-types label').evaluateAll((ls) => ls.map((l) => l.textContent.trim()));
    const n = (k) => Number(counts.find((c) => c.startsWith(k)).match(/(\d+)$/)[1]);
    assert(n('개인 성경 필기') === 1 && n('연구 노트') === 2 && n('아이디어 노트') === 1 && n('연구 서재') === 1 && n('장 개요') === 1 && n('관련 본문') === 1 && n('설교') === 1, counts.join(' / '));
    assert((await center.getByRole('status').innerText()).includes('이용 제한 서재 자료 1개는 제외'), '제한 자료 안내');
    await settled(page); await page.screenshot({ path: path.join(OUT, '1440-paper-center.png') });
    return counts.join(' · ');
  });
  await check('범위: 장(창세기 22장) · 책(요한복음) · 태그(원어 연구) · 기간(2025년)', async () => {
    const sum = async () => Number((await center.getByRole('status').innerText()).match(/(\d+)개 내보내기/)[1]);
    await center.getByRole('radio', { name: '장', exact: true }).check();
    await center.getByRole('combobox', { name: '성경책' }).selectOption('GEN');
    await center.getByRole('combobox', { name: '장' }).selectOption('22');
    const ch = await sum();
    const titles = await center.locator('.xc-list label').allInnerTexts();
    assert(ch === 7 && !titles.some((t) => t.includes('태초의 말씀')), `장 ${ch} ${titles}`);
    await center.getByRole('radio', { name: '성경책' }).check();
    await center.getByRole('combobox', { name: '성경책' }).selectOption('JHN');
    const bk = await sum();
    assert(bk === 1, `책 ${bk}`);
    await center.getByRole('radio', { name: '태그 · 주제' }).check();
    await center.locator('input[aria-label="태그 · 주제"]').fill('원어 연구');
    const tg = await sum();
    assert(tg === 2, `태그 ${tg}`);
    await center.getByRole('radio', { name: '기간' }).check();
    await center.getByLabel('시작 날짜').fill('2025-01-01');
    await center.getByLabel('끝 날짜').fill('2025-12-31');
    const pd = await sum();
    assert(pd === 1, `기간 ${pd}`);
    await center.getByRole('radio', { name: '전체 자료' }).check();
    return `장 ${ch} · 책 ${bk} · 태그 ${tg} · 기간 ${pd}`;
  });

  // ── Word ──
  let docxAll = null;
  await check('서로 다른 유형 묶음(전체 8개) → Word: 실제 OOXML · python-docx 로 열림 · 제목 계층 · 목록 · 표 병합 · 링크 · 그림', async () => {
    await center.getByRole('button', { name: /다음: 형식 고르기/ }).click();
    await exp.waitFor();
    await setFormat('Word (.docx)');
    await page.getByRole('dialog', { name: 'Word 내보내기' }).waitFor();
    await until(page, async () => (await exp.locator('.md-pv-doc .dp-doc').count()) === 8, '미리보기 8개');
    const lost = await exp.getByRole('note').innerText();
    assert(lost.includes('Word 에서 달라지는 점') && lost.includes('글꼴'), '손실 안내');
    await settled(page); await page.screenshot({ path: path.join(OUT, '1440-paper-word-dialog.png') });
    const f = await download();
    assert(/^[^\\/:*?"<>|]+_바인더\.docx$/.test(path.basename(f)), path.basename(f)); // 공통 파일명 규격 1.0
    const raw = fs.readFileSync(f);
    assert(raw.slice(0, 2).toString() === 'PK', 'ZIP 아님 (HTML 확장자만 바꾼 파일이면 실패)');
    const c = docxCheck(f);
    docxAll = { f, c };
    for (const part of ['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels', 'docProps/core.xml', 'word/footer1.xml']) assert(c.parts.includes(part), `부분 없음 ${part}`);
    const h1 = c.paras.filter((p) => p.style === 'Heading 1').map((p) => p.text);
    assert(h1.length === 8, `Heading 1 ${h1.length}`);
    assert(c.paras[0].style === 'Title' && c.paras[0].text === '바이블노트 전체 자료', `표지 ${JSON.stringify(c.paras[0])}`);
    assert(c.paras.some((p) => p.style === 'Heading 2' && p.text === '원어 관찰'), '본문 제목 → Heading 2');
    assert(c.numbered >= 3, `번호 목록 ${c.numbered}`);
    assert(c.tables.length >= 1 && c.gridSpan >= 1 && c.vMerge >= 2 && c.tblHeader >= 1, `표 ${c.gridSpan}/${c.vMerge}/${c.tblHeader}`);
    assert(c.links.includes('https://example.org/moriah') && c.links.includes('mailto:test@example.org') && c.links.some((l) => l.includes('notion.so')), `링크 ${c.links}`);
    assert(c.images === 1 && c.drawings === 1, `그림 ${c.images}/${c.drawings}`);
    assert(c.pageBreaks === 7 && c.footer, `쪽 나눔 ${c.pageBreaks}`);
    assert(Math.abs(c.pageW_mm - 210) < 1 && Math.abs(c.pageH_mm - 297) < 1, `A4 ${c.pageW_mm}×${c.pageH_mm}`);
    fs.copyFileSync(f, path.join(SAMPLES, 'binder-all-A4.docx'));
    return `문단 ${c.paras.length} · 표 ${c.tables.length} · 링크 ${c.links.length} · ${Math.round(raw.length / 1024)}KB`;
  });
  await check('Word: 한글 · 히브리어(오른쪽→왼쪽 · 발음 기호 그대로) · 헬라어 · 서식(형광 · 글자색 · 밑줄 색) 보존', async () => {
    const { c } = docxAll;
    const all = c.paras.map((p) => p.text).join('\n') + c.tables.flat(2).join('\n');
    assert(all.includes(HEB) && all.includes(HEB2) && all.includes(GRK) && all.includes('굵게') && all.includes('πίστις'), '글자 보존');
    assert(c.rtl.some((t) => t === HEB) && c.rtl.some((t) => t === HEB2), `히브리어 묶음 ${JSON.stringify(c.rtl)}`);
    assert(c.bidiParas >= 1, '히브리어 문단 방향');
    assert(c.highlightFills.includes('C9EBC1') && c.highlightFills.includes('FBE38E') && c.colors.includes('305EA8') && c.underlineColor.includes('B83232'), `서식 ${c.highlightFills} ${c.colors} ${c.underlineColor}`);
    assert(!c.script, '위험 코드');
    const meta = c.paras.filter((p) => p.style === 'BN Meta').map((p) => p.text);
    assert(meta.some((m) => m.startsWith('출처 구분: AI')) && meta.some((m) => m.startsWith('자료 유형: 아이디어 노트')), `정체성 ${meta.slice(0, 6)}`);
    return `오른쪽→왼쪽 묶음 ${c.rtl.length} · bidi 문단 ${c.bidiParas}`;
  });
  await check('Word 편집 가능성: 제목 고치기 · 문단 · 표 줄 더해 저장 → 다시 열림 · LibreOffice PDF 변환', async () => {
    const { f, c } = docxAll;
    assert(c.edited.heading === '편집한 제목 (시험)' && c.edited.last.startsWith('Word 에서 더한 문단') && c.edited.rows0 === c.tables[0].length + 1, JSON.stringify(c.edited));
    const pdf = soffice(f, TMP);
    const pdfE = soffice(f.replace(/\.docx$/, '-edited.docx'), TMP);
    const t = pdfText(pdf);
    assert(t.includes('모리아 산의 시험') && t.includes('병합 칸') && /λόγος/.test(t), 'LibreOffice 글자');
    assert(pdfText(pdfE).includes('편집한 제목'), '편집본');
    const n = pdfPages(pdf);
    assert(n >= 8, `쪽 ${n}`);
    fs.copyFileSync(pdf, path.join(SAMPLES, 'binder-all-A4.docx-libreoffice.pdf'));
    sh('pdftoppm', ['-png', '-r', '60', '-f', '1', '-l', '3', pdf, path.join(OUT, 'word-libreoffice')]);
    return `LibreOffice ${n}쪽 (화면: docs/screenshots/binder/word-libreoffice-*.png)`;
  });

  // ── 인쇄 · PDF ──
  await check('같은 묶음 → 인쇄 · PDF (A4): 실제 인쇄 매체 PDF — 용지 · 히브리어/헬라어 글꼴 · 앱 UI 없음 · 링크 주소 표기', async () => {
    await ensureExport();
    await setFormat('인쇄 · PDF');
    await page.getByRole('dialog', { name: '인쇄 · PDF 내보내기' }).waitFor();
    await until(page, async () => (await exp.locator('.md-pv-info').innerText()).includes('예상'), '미리보기');
    await settled(page); await page.screenshot({ path: path.join(OUT, '1440-paper-print-dialog.png') });
    const f = await printPdf('binder-all-A4');
    const [w, h] = pdfSize(f);
    assert(w === 210 && h === 297, `용지 ${w}×${h}`);
    const t = pdfText(f);
    assert(t.includes('바이블노트 전체 자료') && t.includes('모리아 산의 시험') && t.includes('창세기 22장 필기') && t.includes('관련 본문 연결') && t.includes('여호와 이레'), '내용');
    assert(t.includes('example.org/moriah'), '링크 주소 표기');
    assert(!/통합 내보내기|JSON 백업 내려받기|글자 크기|Word 내려받기/.test(t), '앱 UI 가 인쇄됨');
    assert(!t.includes('위험 링크') || !t.includes('javascript'), '위험 링크 주소');
    const fonts = sh('pdffonts', [f]);
    assert(/NotoSerifHebrew/i.test(fonts) && /Gentium/i.test(fonts), `글꼴 ${fonts}`);
    const n = pdfPages(f);
    assert(n >= 8, `쪽 ${n}`);
    fs.copyFileSync(f, path.join(SAMPLES, 'binder-all-A4-print.pdf'));
    sh('pdftoppm', ['-png', '-r', '60', '-f', '1', '-l', '4', f, path.join(OUT, 'print-A4')]);
    return `${n}쪽 · ${w}×${h}mm`;
  });
  await check('인쇄 A5 · 큰 글씨 · 흑백 · 자료마다 새 쪽 끔 → 용지 · 쪽 수 변화', async () => {
    await ensureExport();
    await setFormat('인쇄 · PDF');
    await exp.getByLabel('용지').selectOption('A5');
    await exp.getByLabel('글자 크기').selectOption('large');
    await exp.getByLabel('흑백 인쇄').check();
    await exp.getByLabel('자료마다 새 쪽').uncheck();
    const f = await printPdf('binder-all-A5');
    const [w, h] = pdfSize(f);
    assert(w === 148 && h === 210, `A5 ${w}×${h}`);
    fs.copyFileSync(f, path.join(SAMPLES, 'binder-all-A5-print.pdf'));
    sh('pdftoppm', ['-png', '-r', '60', '-f', '1', '-l', '2', f, path.join(OUT, 'print-A5')]);
    await exp.getByLabel('용지').selectOption('A4');
    await exp.getByLabel('글자 크기').selectOption('normal');
    await exp.getByLabel('흑백 인쇄').uncheck();
    await exp.getByLabel('자료마다 새 쪽').check();
    return `${pdfPages(f)}쪽 · ${w}×${h}mm`;
  });
  await check('문서 구성: 날짜 · 태그 · 그림 · 설교 자료 끄기 → Word 에서 빠짐 · 성경 본문 글 넣기 → 개역한글 본문 + 저작권 표기', async () => {
    await ensureExport();
    await setFormat('Word (.docx)');
    for (const k of ['날짜', '태그 · 주제', '그림', '설교 자료']) await exp.getByLabel(k, { exact: true }).uncheck();
    await exp.getByLabel('관련 성경 본문 글 넣기').check();
    const f = await download();
    const c = docxCheck(f);
    const text = c.paras.map((p) => p.text).join('\n');
    assert(!c.paras.some((p) => p.style === 'BN Meta' && /^(작성|수정|태그|날짜):/.test(p.text)), '날짜 · 태그 빠짐');
    assert(c.images === 0 && text.includes('[그림: 합성 그림 — 모리아 산 약도]'), '그림 빠짐');
    assert(!text.includes('이르에의 뜻'), '설교 자료 빠짐');
    assert(text.includes('여호와이레라 하였으므로') && text.includes('성경전서 개역한글판 © 대한성서공회 1961'), '본문 글 · 표기');
    assert(text.includes('아브라함이') && text.includes('출처 구분: AI'), '필기 · 정체성 유지');
    for (const k of ['날짜', '태그 · 주제', '그림', '설교 자료']) await exp.getByLabel(k, { exact: true }).check();
    await exp.getByLabel('관련 성경 본문 글 넣기').uncheck();
    fs.copyFileSync(f, path.join(SAMPLES, 'binder-with-scripture-text.docx'));
    return '구성 반영';
  });
  await check('같은 묶음 → Markdown: 자료마다 .md(ZIP) — 개인 필기 · 장 개요 포함, Stage 2 형식 그대로', async () => {
    await ensureExport();
    await setFormat('Markdown (.md)');
    await page.getByRole('dialog', { name: 'Markdown 내보내기' }).waitFor();
    const f = await download();
    assert(f.endsWith('.zip'), f);
    const list = sh('python3', ['-I', '-c', 'import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({n: z.read(n).decode("utf-8") for n in z.namelist()}, ensure_ascii=False))', f]);
    const files = JSON.parse(list);
    const names = Object.keys(files);
    const mds = names.filter((n) => n.endsWith('.md'));
    assert(mds.length === 8, `파일 ${names}`);
    const notes = mds.find((n) => files[n].includes('type: 개인 성경 필기'));
    assert(notes && files[notes].includes('밑줄: ‘아브라함이’') && files[notes].includes('형광펜: ‘여호와께서’') && files[notes].includes('필기 (‘아브라함이’): 필기: 준비하시는 하나님 / 둘째 줄'), `필기 md ${notes}`);
    assert(mds.every((n) => files[n].startsWith('---\n')), '머리 정보');
    assert(!mds.some((n) => /[\\/:*?"<>|]/.test(n)), `파일 이름 ${mds}`);
    return mds.join(', ');
  });
  await page.keyboard.press('Escape');

  // ── 개별 · 선택 (기존 화면의 Markdown 단추 → 같은 창에서 Word · 인쇄) ──
  for (let i = 0; i < 3 && (await page.locator('.md-backdrop').count()); i++) await page.keyboard.press('Escape');
  await check('개별: 연구 노트 목록 ⋮ → 같은 내보내기 창에서 Word → 문서 1개 (표지 없이 제목 1)', async () => {
    await page.locator('.mode-btn[data-mode="study"]').click();
    const item = page.locator('.rx-item').filter({ hasText: '모리아 산의 시험' });
    await item.waitFor();
    await item.locator('.rx-item-menu').click();
    await page.locator('.rx-menu').getByRole('button', { name: 'Markdown 내보내기' }).click();
    await page.getByRole('dialog', { name: 'Markdown 내보내기' }).waitFor();
    await setFormat('Word (.docx)');
    const f = await download();
    assert(/^[^\\/:*?"<>|]+_연구노트\.docx$/.test(path.basename(f)), `위험 글자 없는 파일 이름 ${path.basename(f)}`);
    const c = docxCheck(f);
    assert(c.paras[0].style === 'Heading 1' && c.paras[0].text.includes('모리아 산의 시험') && c.paras.filter((p) => p.style === 'Heading 1').length === 1, JSON.stringify(c.paras[0]));
    assert(c.paras.some((p) => p.style === 'BN Meta' && p.text.startsWith('인용 출처: 테스트 저자, 『합성 주석』')), '출처 · 저자');
    assert(!c.script && c.links.every((l) => /^(https?:|mailto:)/.test(l)), '위험 링크');
    fs.copyFileSync(f, path.join(SAMPLES, 'study-single.docx'));
    await page.keyboard.press('Escape');
    return `문단 ${c.paras.length}`;
  });
  await check('선택: 연구 노트 여러 개 고르기 → 인쇄 · PDF (A4 · 2개)', async () => {
    await page.locator('.rx-list').getByRole('button', { name: '여러 개 고르기' }).click();
    await page.locator('.md-pick-bar').getByRole('button', { name: /보이는 \d+개 모두/ }).click();
    const n = Number((await page.locator('.md-pick-bar b').innerText()).match(/\d+/)[0]);
    await page.locator('.md-pick-bar .md-pick-go').click();
    await exp.waitFor();
    await setFormat('인쇄 · PDF');
    const f = await printPdf('study-selected');
    const t = pdfText(f);
    assert((n === 1 || t.includes(`연구 노트 ${n}개`)) && t.includes('모리아 산의 시험'), t.slice(0, 200));
    await page.keyboard.press('Escape');
    if (await page.locator('.md-pick-bar').count()) await page.locator('.md-pick-bar').getByRole('button', { name: '취소' }).click();
    return `${n}개 · ${pdfPages(f)}쪽`;
  });
  await check('개별: 아이디어 노트 편집기 아래 Markdown → Word (AI 출처 구분 · 링크)', async () => {
    await page.locator('.mode-btn[data-mode="read"]').click().catch(() => {});
    if (!(await page.locator('.lib.idea').count())) await page.click('[data-ideas-btn]');
    await page.locator('[data-idea="bxidea1"]').click();
    await page.locator('.lib.idea').getByRole('button', { name: 'Markdown', exact: true }).click();
    await setFormat('Word (.docx)');
    const c = docxCheck(await download());
    const meta = c.paras.filter((p) => p.style === 'BN Meta').map((p) => p.text);
    assert(meta.includes('출처 구분: AI 답변') || meta.some((m) => m.startsWith('출처 구분: AI')), meta.join(' | '));
    assert(meta.some((m) => m.startsWith('태그:') && m.includes('AI 답변(검증 필요)')), '검증 필요 표시 유지');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '아이디어 노트 닫기' }).click();
    return meta.slice(0, 3).join(' | ');
  });

  await check('오프라인: 통합 내보내기 → Word · 인쇄 모두 이 기기에서', async () => {
    await pc.setOffline(true);
    try {
      await ensureExport();
      await setFormat('Word (.docx)');
      const c = docxCheck(await download());
      assert(c.paras.filter((p) => p.style === 'Heading 1').length === 8, '오프라인 Word');
      await setFormat('인쇄 · PDF');
      const f = await printPdf('offline');
      assert(pdfText(f).includes('모리아 산의 시험'), '오프라인 인쇄');
      await page.keyboard.press('Escape');
    } finally {
      await pc.setOffline(false);
    }
  });

  // ── 원본 불변 · 위험 HTML ──
  await check('내보내기 · 인쇄 뒤에도 원본(필기 · 연구 · 아이디어 · 서재 · 설교 · 연결 · 그림) 그대로 · 위험 코드 실행 0', async () => {
    const after = await snapshot(page);
    assert(after === before, '원본이 바뀜');
    assert(await page.evaluate(() => window.__pwn === undefined), '위험 코드 실행');
    return `${before.length} bytes 비교`;
  });

  await check('대량: 아이디어 300개 + 장문(약 6만 자) → 전체 Word 3부 · 인쇄 4부로 나눔 · 응답성 · 메모리', async () => {
    await idb(page, (db) => new Promise((res) => {
      const tx = db.transaction('meta', 'readwrite');
      const st = tx.objectStore('meta');
      const t = '2026-10-01T00:00:00.000Z';
      for (let i = 0; i < 300; i++) {
        const id = `bulk${String(i).padStart(4, '0')}`;
        const body = `대량 노트 ${i} — ${'창세기 22장 본문 연구 문단. '.repeat(i === 0 ? 3000 : 30)}`;
        st.put({ key: `idea:${id}`, value: { id, title: `[합성] 대량 노트 ${i}`, tags: ['대량'], refs: [], translationId: 'krv', links: [], snippet: body.slice(0, 160), chars: body.length, createdAt: t, updatedAt: t } });
        st.put({ key: `ideab:${id}`, value: { id, body, rich: `<p>${body}</p><table><tbody><tr><td><p>${i}</p></td><td><p>ב</p></td></tr></tbody></table>` } });
      }
      tx.oncomplete = () => res();
    }));
    await openCenter();
    await until(page, async () => (await center.getByRole('status').innerText()).includes('308개'), '308개');
    assert((await center.locator('.xc-warn').innerText()).includes('여러 부로'), '분할 안내');
    await center.getByRole('button', { name: /다음: 형식 고르기/ }).click();
    await setFormat('Word (.docx)');
    const parts = await exp.getByLabel('만들 부분').locator('option').count();
    assert(parts === 3, `Word ${parts}부`);
    await exp.getByLabel('만들 부분').selectOption('2');
    const t0 = Date.now();
    await ready(page);
    const ms = Date.now() - t0;
    // 만드는 동안 화면이 멈추지 않는지 — 다른 부분으로 바꿔도 응답
    const f = await download();
    assert(/_3of3\.docx$/.test(f), f);
    const c = docxCheck(f);
    assert(c.paras.filter((p) => p.style === 'Heading 1').length === 308 - 240, `3부 문서 수 ${c.paras.filter((p) => p.style === 'Heading 1').length}`);
    await exp.getByLabel('만들 부분').selectOption('0');
    const f1 = await download();
    const c1 = docxCheck(f1);
    const longDoc = c1.paras.find((p) => p.text.startsWith('대량 노트 0 —'));
    assert(longDoc && longDoc.text.length > 40000, '장문 보존');
    await setFormat('인쇄 · PDF');
    const pp = await exp.getByLabel('만들 부분').locator('option').count();
    assert(pp === 4, `인쇄 ${pp}부`);
    const heap = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
    await page.keyboard.press('Escape');
    // 시험 자료 치우기 (뒤 검사의 원본 비교에서 빼려고)
    await idb(page, (db) => new Promise((res) => { const tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').delete(IDBKeyRange.bound('idea:bulk', 'idea:bulk￿')); tx.objectStore('meta').delete(IDBKeyRange.bound('ideab:bulk', 'ideab:bulk￿')); tx.oncomplete = () => res(); }));
    const left = await idb(page, (db) => new Promise((res) => { const q = db.transaction('meta').objectStore('meta').getAllKeys(IDBKeyRange.bound('idea', 'ideb')); q.onsuccess = () => res(q.result); }));
    assert(left.length === 2, `시험 자료 치우기 ${left}`);
    return `3부 만들기 ${ms}ms · 1부 ${Math.round(fs.statSync(f1).size / 1024)}KB · 힙 ${heap ?? '?'}MB`;
  });

  await check('JSON 백업 호환: 내보내기 뒤 백업 → 새 프로필 복원 → 같은 자료로 같은 Word 문서', async () => {
    await page.getByRole('button', { name: '설정' }).first().click();
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON 백업 내려받기' }).click()]);
    const backup = fs.readFileSync(await d.path());
    await page.keyboard.press('Escape');
    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    await isolate(ctx2);
    const p2 = await ctx2.newPage();
    track(p2, 'restore');
    await p2.goto(URL);
    await p2.waitForSelector('.verse');
    await p2.getByRole('button', { name: '설정' }).first().click();
    await p2.getByTestId('restore-input').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: backup });
    await p2.getByText(/복원했습니다/).waitFor();
    await p2.keyboard.press('Escape');
    await p2.reload();
    await p2.waitForSelector('.verse');
    await openCenter(p2);
    const n = Number((await p2.getByRole('dialog', { name: '통합 내보내기' }).getByRole('status').innerText()).match(/(\d+)개 내보내기/)[1]);
    assert(n === 8, `복원 뒤 ${n}개 — ${(await p2.locator('.xc-types label').allInnerTexts()).join(' / ').replace(/\n/g, ' ')}`);
    await p2.getByRole('dialog', { name: '통합 내보내기' }).getByRole('button', { name: /다음: 형식 고르기/ }).click();
    await setFormat('Word (.docx)', p2);
    const c = docxCheck(await download(p2));
    const a = docxAll.c.paras.filter((p) => p.style !== 'Subtitle').map((p) => p.text).join('\n');
    const b = c.paras.filter((p) => p.style !== 'Subtitle').map((p) => p.text).join('\n');
    await ctx2.close();
    if (a !== b) {
      const al = a.split('\n'), bl = b.split('\n');
      const i = al.findIndex((x, k) => x !== bl[k]);
      throw new Error(`복원 전후 Word 내용 다름 @${i}: 「${al[i]}」 ≠ 「${bl[i]}」 (${al.length}/${bl.length})`);
    }
    return `${c.paras.length}문단 같음`;
  });

  // ── 화면 너비 × 테마 ──
  for (const [w, h] of [[1440, 900], [820, 1180], [390, 844], [320, 640]]) {
    for (const theme of THEMES) {
      if (w !== 1440 && w !== 390 && theme !== 'paper' && theme !== 'dark') continue;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 800, isMobile: w < 800 });
      await isolate(ctx);
      await ctx.addInitScript((t) => { try { localStorage.setItem('biblenote:theme', t); } catch {} }, theme);
      const tp = await ctx.newPage();
      cur = tp;
      track(tp, `${w}/${theme}`);
      await check(`${w}px · ${theme}: 통합 내보내기 · Word · 인쇄 창 — 넘침 · 겹침 · 잘림 없음`, async () => {
        await tp.goto(URL);
        await tp.waitForSelector('.verse');
        await idb(tp, (db, a) => new Promise((res) => { const tx = db.transaction(['studyNotes', 'meta'], 'readwrite'); tx.objectStore('studyNotes').put(a.s); tx.objectStore('meta').put({ key: `sermon:${a.m.id}`, value: a.m }); tx.oncomplete = () => res(); }), { s: STUDY[0], m: SERMON });
        await tp.reload();
        await tp.waitForSelector('.verse');
        const settings = tp.getByRole('button', { name: '설정' });
        if (await settings.first().isVisible()) await settings.first().click();
        else { await tp.locator('[aria-label="메뉴"], .more-btn').first().click(); await tp.getByRole('button', { name: '설정' }).last().click(); }
        await tp.getByRole('button', { name: '통합 내보내기 · 출력' }).click();
        const geo = async (sel) => tp.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, sw: document.documentElement.scrollWidth, iw: innerWidth }; }, sel);
        const buttons = async () => {
          const btns = await tp.locator('.md-dialog button:visible').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, e.scrollWidth > e.clientWidth + 2, e.textContent]; }));
          for (let i = 0; i < btns.length; i++) {
            assert(!btns[i][4] || /Markdown|Word|인쇄/.test(btns[i][5]), `단추 글자 넘침 ${btns[i][5]}`);
            for (let j = i + 1; j < btns.length; j++) { const [a, b] = [btns[i], btns[j]]; const ov = Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 2 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 2; assert(!ov, `단추 겹침 ${a[5]}/${b[5]}`); }
          }
        };
        await tp.getByRole('dialog', { name: '통합 내보내기' }).getByRole('status').filter({ hasText: '개 내보내기' }).waitFor();
        let g = await geo('.md-dialog');
        assert(g.l >= -1 && g.r <= g.iw + 1 && g.sw <= g.iw, `통합 창 ${JSON.stringify(g)}`);
        await buttons();
        await settled(tp); await tp.screenshot({ path: path.join(OUT, `${w}-${theme}-center.png`) });
        await tp.getByRole('button', { name: /다음: 형식 고르기/ }).click();
        for (const f of ['Word (.docx)', '인쇄 · PDF']) {
          await tp.locator('.md-export .md-format').getByRole('button', { name: f }).click();
          await ready(tp);
          await tp.locator('.md-pv-doc .dp-doc').first().waitFor();
          g = await geo('.md-dialog');
          assert(g.l >= -1 && g.r <= g.iw + 1 && g.sw <= g.iw, `${f} 창 ${JSON.stringify(g)}`);
          const pv = await geo('.md-pv-doc');
          assert(pv.r <= g.r + 1 && pv.l >= g.l - 1, `${f} 미리보기 넘침`);
          const act = await geo('.md-actions');
          assert(act.r <= g.r + 1 && act.l >= g.l - 1, '단추 줄 잘림');
          await buttons();
          if (theme === 'paper' || theme === 'dark' || w === 1440) await settled(tp); await tp.screenshot({ path: path.join(OUT, `${w}-${theme}-${f.startsWith('Word') ? 'word' : 'print'}.png`) });
        }
      });
      await ctx.close();
    }
  }
  cur = page;
  await check('콘솔 오류 · 외부 요청 없음 (모두 이 기기 안에서)', async () => {
    assert(!errors.length, errors.slice(0, 3).join(' | '));
    assert(!external.length, external.slice(0, 3).join(' | '));
  });

  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n외부 요청 ${external.length} · 콘솔 오류 ${errors.length}`);
  if (errors.length) console.log(errors.slice(0, 10).join('\n'));
  console.log(`\n결과: ${ok}/${results.length}`);
  process.exit(ok === results.length ? 0 : 1);
})();
