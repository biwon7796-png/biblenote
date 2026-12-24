/* 성경 주석 내보내기 (JBC → Paper Atelier) 실제 브라우저 검증
 *  - 설정 → 성경 주석 내보내기 → 범위 · 포함 항목 · 형식 → 다운로드
 *  - ZIP: manifest · SHA256SUMS 지문 일치 · commentary.json 스키마(ajv) 통과 · manuscript.md · research/*.md
 *  - 창 1장 · 1:2–3 범위 · 고른 연구 노트 · JSON · Markdown 형식
 *  - 원본 자료(연구 · 필기 · 밑줄) 무변경 · 외부 요청 0 · 콘솔 오류 0 · 휴대폰 화면에서도 열림
 * 모든 자료는 격리된 브라우저 프로필 속 가짜 자료다.
 * 사용: npm run build && npm run preview (다른 창) → APP_URL=… node tests/jbc-export.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const Ajv = require('ajv');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = process.env.SHOT_DIR || path.join(__dirname, '../.test-output/jbc-export');
fs.mkdirSync(OUT, { recursive: true });
const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '../docs/jbc/jbc-1.0.schema.json'), 'utf8'));
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);

const results = [];
let cur = null;
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('jbc-export.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    if (cur) await cur.screenshot({ path: path.join(OUT, `fail-${results.length}.png`) }).catch(() => {});
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (jbc-export.cjs:${at})` : ''}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const idb = (page, fn, arg) =>
  page.evaluate(([src, arg]) => new Promise((res, rej) => {
    const r = indexedDB.open('bible-study-notes');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => { const f = new Function('db', 'arg', `return (${src})(db, arg)`); Promise.resolve(f(r.result, arg)).then((v) => (r.result.close(), res(v)), rej); };
  }), [fn.toString(), arg]);
const snap = (page) => idb(page, (db) => Promise.all(['studyNotes', 'notes', 'underlines'].map((s) => new Promise((res) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); })))).then((x) => JSON.stringify(x));
const HEB = 'בְּרֵאשִׁ֖ית בָּרָ֣א';
const GRK = 'Ἐν ἀρχῇ ἦν ὁ λόγος';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

async function openDialog(page) {
  await page.click('button[aria-label="설정"]');
  await page.click('[data-testid="jbc-open"]');
  await page.waitForSelector('[data-testid="jbc-dialog"]');
}
async function download(page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="jbc-run"]')]);
  const p = path.join(OUT, dl.suggestedFilename());
  await dl.saveAs(p);
  return p;
}
function unzip(file) {
  const dir = fs.mkdtempSync(path.join(OUT, 'unz-'));
  execFileSync('python3', ['-I', '-c', 'import sys,zipfile;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', file, dir]);
  const top = fs.readdirSync(dir)[0];
  return path.join(dir, top);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const track = (p) => {
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    p.on('request', (r) => !r.url().startsWith(URL.replace(/\/$/, '')) && !/^(data|blob):/.test(r.url()) && external.push(r.url()));
  };
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  cur = page;
  track(page);
  await page.goto(URL);
  await page.waitForSelector('.verse');
  const tid = await page.evaluate(async () => (await (await fetch('bible/krv/index.json')).json()).id);
  const rec = (id, o) => ({ id, translationId: tid, book: 'GEN', chapter: 1, chapterKey: `${tid}:GEN:1`, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...o });
  const STUDIES = [
    rec('t-a', { title: '[테스트] 태초에 A', body: 'A', rich: '<p dir="auto">태초 <strong>A</strong></p>', order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 1 }] }),
    rec('t-b', { title: '[테스트] 태초에 B', body: 'B', order: 1, refs: [{ book: 'GEN', chapter: 1, verse: 1 }] }),
    rec('t-23', { title: '[테스트] 창조하는 말씀', body: '말씀', order: 2, refs: [{ book: 'GEN', chapter: 1, verse: 2 }, { book: 'GEN', chapter: 1, verse: 3 }] }),
    rec('t-img', { title: '[테스트] 하나님의 형상', body: `${HEB} ${GRK}`, rich: `<h2 dir="auto">원어</h2><table><tbody><tr><th><p>단어</p></th><th><p>뜻</p></th></tr><tr><td><p>${HEB}</p></td><td><p>형상</p></td></tr></tbody></table><p dir="auto">${GRK}</p>`, order: 3, refs: [{ book: 'GEN', chapter: 1, verse: 26 }, { book: 'GEN', chapter: 1, verse: 27 }],
      sources: [{ resourceId: 'r-x', title: '창세기 주석', author: '저자', page: 12, text: '인용문', at: '2026-01-01T00:00:00.000Z' }] }),
  ];
  const NOTES = [rec('n-1', { verse: 1, underlineId: null, text: '[테스트] 1절 필기', color: '#c00', order: 0 })];
  await idb(page, (db, a) => new Promise((res) => { const tx = db.transaction(['studyNotes', 'notes'], 'readwrite'); a.S.forEach((x) => tx.objectStore('studyNotes').put(x)); a.N.forEach((x) => tx.objectStore('notes').put(x)); tx.oncomplete = () => res(); }), { S: STUDIES, N: NOTES });
  await page.reload();
  await page.waitForSelector('.verse');
  const before = await snap(page);
  let zipDir = null;

  await check('설정 → 성경 주석 내보내기: 성경 · 범위 5종 · 포함 항목 10종(원어 3종 포함) · 형식 3종', async () => {
    await openDialog(page);
    const r = await page.evaluate(() => ({ scopes: document.querySelectorAll('input[name="jbc-scope"]').length, inc: document.querySelectorAll('.jbc-includes input').length, fmt: document.querySelectorAll('input[name="jbc-fmt"]').length, book: document.querySelector('select[aria-label="성경 권"]').value }));
    assert(r.scopes === 5 && r.inc === 10 && r.fmt === 3 && r.book === 'GEN', JSON.stringify(r));
    await page.screenshot({ path: path.join(OUT, 'dialog.png') });
    return JSON.stringify(r);
  });

  await check('현재 장 ZIP — 패키지 구조 · SHA-256 일치 · 스키마 통과 · 창 1장 31절', async () => {
    const f = await download(page);
    zipDir = unzip(f);
    const names = fs.readdirSync(zipDir).sort();
    for (const n of ['manifest.json', 'commentary.json', 'manuscript.md', 'metadata.json', 'research', 'SHA256SUMS.txt', 'README.md']) assert(names.includes(n), `${n} 없음: ${names}`);
    const man = JSON.parse(fs.readFileSync(path.join(zipDir, 'manifest.json'), 'utf8'));
    assert(man.format === 'jbc-package/1', man.format);
    for (const x of man.files) { const b = fs.readFileSync(path.join(zipDir, x.path)); assert(b.length === x.bytes && sha(b) === x.sha256, `지문 불일치 ${x.path}`); }
    for (const l of fs.readFileSync(path.join(zipDir, 'SHA256SUMS.txt'), 'utf8').trim().split('\n')) { const [h, p] = l.split(/\s+/); assert(sha(fs.readFileSync(path.join(zipDir, p))) === h, `SUMS 불일치 ${p}`); }
    const d = JSON.parse(fs.readFileSync(path.join(zipDir, 'commentary.json'), 'utf8'));
    assert(validate(d), JSON.stringify(validate.errors).slice(0, 300));
    assert(d.scripture.length === 31 && d.scripture[0].text.startsWith('태초에'), `${d.scripture.length}`);
    return `${man.files.length}개 파일 · 연구 ${d.research.length} · 주석 ${d.annotations.length}`;
  });

  await check('내용: 1:1 복수 연구 · 1:2–3 범위 · 1:26–27 한 번만 · 원어 보존 · 참고문헌 · 개인 연구는 미검증', async () => {
    const d = JSON.parse(fs.readFileSync(path.join(zipDir, 'commentary.json'), 'utf8'));
    const at = (v) => d.research.filter((r) => r.anchor.verse === v).map((r) => r.id);
    assert(JSON.stringify(at(1)) === JSON.stringify(['study/t-a', 'study/t-b']), at(1));
    assert(at(2)[0] === 'study/t-23' && d.research.find((r) => r.id === 'study/t-23').refs.length === 2, 'range');
    const img = d.research.find((r) => r.id === 'study/t-img');
    assert(img.anchor.verse === 26 && img.markdown.includes(HEB) && img.markdown.includes(GRK) && /\|/.test(img.markdown), img.markdown);
    assert(d.references.length === 1 && img.references[0] === d.references[0].id, 'refs');
    assert(d.research.every((r) => r.approval.level === 'personal-unverified'), 'approval');
    assert(d.annotations.length === 1 && d.annotations[0].text === '[테스트] 1절 필기', 'note');
    const md = fs.readFileSync(path.join(zipDir, 'manuscript.md'), 'utf8');
    assert(md.split('### [테스트] 하나님의 형상').length === 2 && md.includes(HEB), 'manuscript');
    assert(fs.readdirSync(path.join(zipDir, 'research')).length === 4, 'research files');
    // 원본 HTML 지문 = commentary 의 source.sha256
    assert(img.source.sha256 === sha(Buffer.from(STUDIES[3].rich)), 'sha');
    return 'id · 내용 대조 일치';
  });

  await check('장절 범위 1:2–3 (JSON 형식) — 그 절과 그 연구만', async () => {
    await openDialog(page);
    await page.check('input[name="jbc-scope"][value="range"]');
    await page.fill('input[aria-label="시작 절"]', '2');
    await page.fill('input[aria-label="끝 절"]', '3');
    await page.locator('input[name="jbc-fmt"]').nth(1).check();
    const f = await download(page);
    assert(f.endsWith('.jbc.json'), f);
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    assert(validate(d), JSON.stringify(validate.errors).slice(0, 200));
    assert(JSON.stringify(d.scripture.map((v) => v.verse)) === '[2,3]' && JSON.stringify(d.research.map((r) => r.id)) === '["study/t-23"]', JSON.stringify(d.research.map((r) => r.id)));
    return '2–3절 · 연구 1편';
  });

  await check('원어 본문 · 형태 분석 (JSON, 1:1–3) — JBC 1.1 · OSHB 판본 · 권리 · 사역 보류', async () => {
    await openDialog(page);
    const inc = (t) => page.locator('.jbc-includes label', { hasText: t }).locator('input');
    assert(await inc('원어 형태 분석').isDisabled(), '원어 본문을 고르기 전에는 형태 분석이 꺼져 있어야 함');
    await inc('원어 본문').check(); await inc('원어 형태 분석').check();
    await page.waitForSelector('[data-testid="jbc-orig-note"]');
    await page.check('input[name="jbc-scope"][value="range"]');
    await page.fill('input[aria-label="시작 절"]', '1');
    await page.fill('input[aria-label="끝 절"]', '3');
    await page.locator('input[name="jbc-fmt"]').nth(1).check();
    const d = JSON.parse(fs.readFileSync(await download(page), 'utf8'));
    assert(validate(d), JSON.stringify(validate.errors).slice(0, 200));
    assert(d.schemaVersion === '1.1.0' && d.editions.length === 1 && d.editions[0].id === 'oshb' && d.editions[0].license && d.editions[0].attribution, JSON.stringify(d.editions));
    assert(JSON.stringify(d.originalText.map((o) => [o.verse, o.status, o.language])) === '[[1,"ok","hbo"],[2,"ok","hbo"],[3,"ok","hbo"]]', JSON.stringify(d.originalText.map((o) => o.verse)));
    assert(d.originalText[0].text.normalize().startsWith('בְּרֵאשִׁ֖ית'.normalize()) && d.originalText[0].words[0].lemma === 'b/7225', d.originalText[0].text);
    assert(['TRANSLATION', 'ORIGINAL_SCHOLARLY_BASIS'].every((c) => d.holds.some((h) => h.code === c)) && !d.holds.some((h) => h.code === 'ORIGINAL_TEXT'), d.holds.map((h) => h.code).join());
    return `1.1.0 · 원어 ${d.originalText.length}절 · 낱말 ${d.originalText.reduce((n, o) => n + o.words.length, 0)}`;
  });

  await check('원어 읽기 도움 (JSON, 1:1) — JBC 1.2 · 한글 발음 · 학술 음역 · 형태 해설 · 기본 의미 · YHWH 원문 보존', async () => {
    await openDialog(page);
    const inc = (t) => page.locator('.jbc-includes label', { hasText: t }).locator('input');
    assert(await inc('원어 읽기 도움').isDisabled(), '원어 본문을 고르기 전에는 읽기 도움이 꺼져 있어야 함');
    await inc('원어 본문').check(); await inc('원어 읽기 도움').check();
    await page.waitForFunction(() => /근사 표기/.test(document.querySelector('[data-testid="jbc-orig-note"]')?.textContent || ''));
    await page.check('input[name="jbc-scope"][value="range"]');
    await page.fill('input[aria-label="시작 절"]', '1');
    await page.fill('input[aria-label="끝 절"]', '4');
    await page.locator('input[name="jbc-fmt"]').nth(1).check();
    const d = JSON.parse(fs.readFileSync(await download(page), 'utf8'));
    assert(validate(d), JSON.stringify(validate.errors).slice(0, 200));
    assert(d.schemaVersion === '1.2.0' && d.readingSystems.map((r) => r.id).join() === 'bn-read-he/1,bn-morph-ko/1,judebible-gloss-hbo', JSON.stringify(d.readingSystems?.map((r) => r.id)));
    const v1 = d.originalText[0];
    assert(v1.reading.ko === '베레쉬트 바라 엘로힘 에트 하샤마임 베에트 하아레츠' && v1.reading.translit === 'bərēʾšît bārāʾ ʾĕlōhîm ʾēt haššāmayim wəʾēt hāʾāreṣ', JSON.stringify(v1.reading));
    assert(v1.words[1].gloss === '창조하다' && v1.words[1].morphKo === '칼 완료 3인칭 남성 단수' && v1.words[1].morph === 'HVqp3ms', JSON.stringify(v1.words[1]));
    const yhwh = d.originalText.flatMap((o) => o.words).find((w) => w.rs === 'divine-name');
    assert(!yhwh || (yhwh.translit.endsWith('YHWH') && /아도나이|엘로힘/.test(yhwh.ko) && /יהו/.test(yhwh.w.replace(/[\u0591-\u05C7]/g, ''))), JSON.stringify(yhwh));
    return `1.2.0 · ${d.originalText.length}절 · 확인 대상 ${d.originalText.reduce((n, o) => n + (o.reading?.verify || 0), 0)}`;
  });

  await check('고른 연구 노트 (Markdown 형식) · 포함 항목 끄기', async () => {
    await openDialog(page);
    await page.check('input[name="jbc-scope"][value="notes"]');
    await page.locator('.jbc-notes label', { hasText: '하나님의 형상' }).locator('input').check();
    await page.locator('.jbc-includes label', { hasText: '성경 본문' }).locator('input').uncheck();
    await page.locator('input[name="jbc-fmt"]').nth(2).check();
    const f = await download(page);
    const md = fs.readFileSync(f, 'utf8');
    assert(f.endsWith('.md') && md.includes('### [테스트] 하나님의 형상') && !md.includes('태초 A') && !/^> \*\*1\*\*/m.test(md), md.slice(0, 300));
    return '연구 1편 · 본문 제외';
  });

  await check('원본 자료(연구 · 필기 · 밑줄) 무변경', async () => {
    assert((await snap(page)) === before, '바뀜');
    return '동일';
  });

  const m = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const mp = await m.newPage();
  cur = mp;
  track(mp);
  await check('휴대폰: 대화상자가 화면 안에 들어오고 내보내기 동작', async () => {
    await mp.goto(URL);
    await mp.waitForSelector('.verse');
    await openDialog(mp);
    const r = await mp.evaluate(() => { const b = document.querySelector('.jbc-dialog').getBoundingClientRect(); return { l: b.left, r: b.right, w: innerWidth, over: document.documentElement.scrollWidth - innerWidth }; });
    assert(r.l >= 0 && r.r <= r.w + 1 && r.over <= 0, JSON.stringify(r));
    await mp.screenshot({ path: path.join(OUT, 'phone.png') });
    const f = await download(mp);
    assert(fs.statSync(f).size > 1000, 'zip 크기');
    return `${Math.round(r.r - r.l)}px`;
  });
  await m.close();

  await check('외부 요청 0 · 콘솔 오류 0', async () => {
    assert(external.length === 0, external.slice(0, 3).join(', '));
    assert(errors.length === 0, errors.slice(0, 3).join(' | '));
    return '없음';
  });
  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length} 통과`);
  process.exit(ok === results.length ? 0 : 1);
})();
