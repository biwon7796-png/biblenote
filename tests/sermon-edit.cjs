/* 설교 작업실 편집 단추 결함 재현 · 회귀 시험
 * 대상: 주본문 바꾸기 · 관련 본문 + 선택 절 · + 태그 · 자료함 + 선택 절
 * 결함: 가운데 본문에서 절을 고르지 않으면 세 단추가 비활성(안내 없음), 휴대폰에서는 작업실이 본문을 덮어 절을 고를 수 없어 언제나 비활성.
 * 다섯 읽기 테마 × PC · 휴대폰. 모든 자료는 격리된 브라우저 프로필 속 가짜 자료다 (실제 사용자 자료 아님).
 * 사용: npm run build && npm run preview (다른 창) → node tests/sermon-edit.cjs
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');
const { ratio } = require('./lib/contrast.cjs');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = path.join(__dirname, '../docs/screenshots/sermon-edit');
const TMP = path.join(__dirname, '../.test-output');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });
const THEMES = (process.env.THEMES || 'white,paper,sepia,sage,dark').split(',');

const results = [];
let cur = null;
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('sermon-edit.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    if (cur) await cur.screenshot({ path: path.join(TMP, `sermon-edit-fail-${results.length}.png`) }).catch(() => {});
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (sermon-edit.cjs:${at})` : ''}`);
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
const getAllOf = (page, store) => idb(page, (db, store) => new Promise((res) => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result); }), store);
const putStudies = (page, recs) => idb(page, (db, recs) => new Promise((res) => { const tx = db.transaction('studyNotes', 'readwrite'); for (const x of recs) tx.objectStore('studyNotes').put(x); tx.oncomplete = () => res(); }), recs);
const active = async (page) => {
  const id = await page.locator('[data-sermon-work]').first().getAttribute('data-sermon-work');
  return (await getAllOf(page, 'meta')).map((m) => m.value).find((s) => s && s.id === id);
};
const until = async (page, fn, what, ms = 4000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`시간 초과: ${what}`);
    await page.waitForTimeout(120);
  }
};
const refsText = (refs) => refs.map((r) => `${r.book} ${r.chapter}:${r.verse}`).join(', ');
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const tab = (page, t) => page.click(`.sm-tab[data-tab="${t}"]`);
async function ready(page) {
  await page.waitForSelector('.verse');
  await page.evaluate(() => document.fonts.ready);
}
async function goChapter(page, bookName, ch) {
  await page.click('.tb-title');
  if (await page.locator('.picker-back').count()) await page.click('.picker-back');
  await page.locator('.picker-book', { hasText: new RegExp(`^${bookName}$`) }).click();
  await page.locator('.picker-ch', { hasText: new RegExp(`^${ch}$`) }).click();
  await page.waitForFunction(([b, c]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(c), [bookName, ch]);
  await ready(page);
}
/** 단추 상태 — 비활성 · 다른 요소에 가림 · 글자 대비(실제 계산된 색과 바탕) */
const ctrl = (page, sel) =>
  page.locator(sel).evaluate((b) => {
    const r = b.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    const rgb = (s) => {
      const m = s.match(/rgba?\(([^)]+)\)/) || s.match(/color\(srgb ([^)]+)\)/);
      if (!m) return null;
      const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      const k = s.startsWith('color(') ? 255 : 1;
      return { c: v.slice(0, 3).map((x) => x * k), a: v.length > 3 ? v[3] : 1 };
    };
    let bg = null;
    for (let e = b; e && !bg; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c && c.a > 0.5) bg = c.c; }
    return { disabled: b.disabled, hitSelf: !!top && (top === b || b.contains(top)), fg: rgb(getComputedStyle(b).color).c, bg: bg || [255, 255, 255], filter: getComputedStyle(b).filter, text: b.textContent.trim() };
  });

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const contrast = [];
  for (const device of ['pc', 'phone']) {
    for (const theme of THEMES) {
      const full = theme === 'paper'; // 저장 보존 · 새로고침 · 조합 입력은 기본 사용자 화면(종이)에서 한 번 더 깊게
      console.log(`\n[${device} · ${theme}]`);
      const ctx = await browser.newContext(device === 'pc' ? { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } : devices['iPhone 13']);
      await ctx.addInitScript((t) => { try { localStorage.setItem('biblenote:theme', t); } catch {} }, theme);
      const page = await ctx.newPage();
      cur = page;
      page.on('pageerror', (e) => errors.push(`${device}/${theme}: ${e.message}`));
      page.on('dialog', (d) => void d.accept());
      await page.goto(URL);
      await ready(page);
      const tid = await page.evaluate(async () => (await (await fetch('bible/krv/index.json')).json()).id);
      const STUDY = { id: 't-keep', translationId: tid, book: 'JHN', chapter: 3, chapterKey: `${tid}:JHN:3`, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', title: '[테스트] 보존될 연구 노트', body: '테스트 연구 본문', order: 0, refs: [{ book: 'JHN', chapter: 3, verse: 16 }] };
      await putStudies(page, [STUDY]);
      await page.reload();
      await ready(page);
      await goChapter(page, '요한복음', 3);
      const phone = device === 'phone';
      let before = null;

      await check('새 설교 · 원고 · 개요 · 자료 작성 (보존 대상)', async () => {
        assert((await page.evaluate(() => document.documentElement.dataset.theme)) === theme, '테마 적용');
        await page.click('.mode-btn[data-mode="sermon"]');
        if (phone) await page.click('.mode-extra[aria-label="설교 목록"]');
        await page.click('.sm-new');
        await page.waitForSelector(phone ? '.sm-work.overlay' : '.sm-work');
        await page.fill('.sm-title', `[테스트] 편집 단추 ${theme}`);
        await tab(page, 'outline');
        await page.click('button:has-text("기본 구성으로 시작")');
        await tab(page, 'manuscript');
        await page.click('.sm-ms-scroll .ProseMirror');
        await page.keyboard.type('보존될 원고 문단입니다.');
        await tab(page, 'materials');
        await page.click('.sm-toolbar button:has-text("+ 자료 추가")');
        await page.waitForTimeout(700);
        before = await until(page, async () => { const s = await active(page); return s && s.manuscript.body.includes('보존될 원고') && s.outline.length && s.materials.length === 1 ? s : null; }, '원고 · 개요 · 자료 저장');
        return `개요 ${before.outline.length}블록 · 자료 ${before.materials.length}`;
      });

      await check('결함 재현 조건: 절을 고르지 않은 상태에서도 세 단추가 활성 · 가리지 않음 · 글자 대비', async () => {
        const out = [];
        await tab(page, 'materials');
        for (const [name, sel] of [['주본문', '.sm-meta [data-pick="main"]'], ['관련 본문', '.sm-meta [data-pick="related"]'], ['자료함', '[data-pick="material"]']]) {
          await page.locator(sel).scrollIntoViewIfNeeded();
          const c = await ctrl(page, sel);
          const cr = ratio(c.fg, c.bg);
          contrast.push({ device, theme, control: name, ratio: +cr.toFixed(2), filter: c.filter });
          assert(!c.disabled, `${name} 비활성`);
          assert(c.hitSelf, `${name} 다른 요소에 가림`);
          // 다크는 필터 없이 토큰 색 그대로 — 계산값으로 판정
          assert(cr >= 4.5, `${name} 대비 ${cr.toFixed(2)}`);
          out.push(`${name} ‘${c.text}’ ${cr.toFixed(1)}:1`);
        }
        const tag = await ctrl(page, 'input[aria-label="설교 태그 추가"]');
        assert(!tag.disabled && tag.hitSelf, '태그 입력칸 가림');
        return out.join(' · ');
      });

      await check('주본문: 절 선택 없이 주소로 정하기 → 바꾸기', async () => {
        await page.click('.sm-meta [data-pick="main"]');
        await page.waitForSelector('.popover.sm-pick input[aria-label="성경 주소"]');
        const hint = await page.locator('.sm-pick-hint').textContent();
        assert(phone ? hint.includes('작업실을 닫고') : hint.includes('가운데 본문'), `안내 문구: ${hint}`);
        if (full) await page.screenshot({ path: path.join(OUT, `${device}-picker.png`) });
        // 잘못된 주소 → 안내, 저장 안 함
        await page.fill('.sm-pick input', '없는책 9:9');
        await page.click('.sm-pick button[type="submit"]');
        await page.waitForSelector('.sm-pick-err');
        assert(!(await active(page)).mainRefs.length, '잘못된 주소가 저장됨');
        await page.fill('.sm-pick input', '요 3:16-17');
        await page.press('.sm-pick input', 'Enter');
        await page.waitForSelector('.popover.sm-pick', { state: 'detached' });
        let s = await until(page, async () => { const x = await active(page); return x.mainRefs.length === 2 ? x : null; }, '주본문 저장');
        assert(refsText(s.mainRefs) === 'JHN 3:16, JHN 3:17', refsText(s.mainRefs));
        // 바꾸기
        assert((await page.locator('.sm-meta [data-pick="main"]').textContent()).includes('바꾸기'), '바꾸기 문구');
        await page.click('.sm-meta [data-pick="main"]');
        await page.fill('.sm-pick input', '롬 5:8');
        await page.click('.sm-pick button[type="submit"]');
        s = await until(page, async () => { const x = await active(page); return x.mainRefs.length === 1 && x.mainRefs[0].book === 'ROM' ? x : null; }, '주본문 바꾸기');
        assert((await overflow(page)) <= 0, '가로 넘침');
        return refsText(s.mainRefs);
      });

      await check('관련 본문: 주소로 여러 개 더하기 · 중복 제외 · 지우기', async () => {
        await page.click('.sm-meta [data-pick="related"]');
        await page.fill('.sm-pick input', '시 23:1; 요일 4:10');
        await page.click('.sm-pick button[type="submit"]');
        let s = await until(page, async () => { const x = await active(page); return x.relatedRefs.length === 2 ? x : null; }, '관련 본문 저장');
        await page.click('.sm-meta [data-pick="related"]');
        await page.fill('.sm-pick input', '시 23:1');
        await page.click('.sm-pick button[type="submit"]');
        await page.waitForSelector('.toast:has-text("이미 관련 본문에")');
        s = await active(page);
        assert(s.relatedRefs.length === 2, `중복 추가됨 ${refsText(s.relatedRefs)}`);
        // 바깥 누르면 닫힘 · Esc 로 닫힘
        await page.click('.sm-meta [data-pick="related"]');
        await page.waitForSelector('.popover.sm-pick');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.popover.sm-pick', { state: 'detached' });
        return refsText(s.relatedRefs);
      });

      await check('자료함: 절 선택 없이 주소로 성구 자료 담기 (본문 포함)', async () => {
        await tab(page, 'materials');
        const n0 = (await active(page)).materials.length;
        await page.click('[data-pick="material"]');
        await page.fill('.sm-pick input', '요 3:16');
        await page.click('.sm-pick button[type="submit"]');
        const s = await until(page, async () => { const x = await active(page); return x.materials.length === n0 + 1 ? x : null; }, '자료 저장');
        const m = s.materials[s.materials.length - 1];
        assert(m.type === 'verse' && m.source?.kind === 'verse' && m.source.refs.length === 1 && m.excerpt.includes('하나님이 세상을'), JSON.stringify(m).slice(0, 160));
        await page.waitForSelector('.sm-mat');
        return `${m.title} — ${m.excerpt.slice(0, 18)}…`;
      });

      await check('태그: 추가(Enter · 추가 단추) · 고치기 · 빼기', async () => {
        const inp = 'input.rx-tag-input';
        await page.fill(inp, '은혜');
        await page.press(inp, 'Enter');
        await until(page, async () => (await active(page)).tags.join() === '은혜', 'Enter 추가');
        await page.fill(inp, '#사랑');
        await page.click('[data-tag-add]');
        await until(page, async () => (await active(page)).tags.join() === '은혜,사랑', '추가 단추');
        // 고치기: 같은 자리에서 바뀐다
        await page.click('button[aria-label="태그 은혜 고치기"]');
        assert((await page.inputValue(inp)) === '은혜', '고칠 태그가 입력칸에');
        await page.fill(inp, '구원');
        await page.click('[data-tag-add]');
        await until(page, async () => (await active(page)).tags.join() === '구원,사랑', `고치기 ${(await active(page)).tags}`);
        // 고치기 취소 (Esc)
        await page.click('button[aria-label="태그 사랑 고치기"]');
        await page.fill(inp, '바뀌면안됨');
        await page.press(inp, 'Escape');
        await page.waitForTimeout(300);
        assert((await active(page)).tags.join() === '구원,사랑', 'Esc 취소 실패');
        // 빼기
        await page.click('button[aria-label="태그 사랑 빼기"]');
        await until(page, async () => (await active(page)).tags.join() === '구원', '빼기');
        // 다른 칸으로 이동(blur)해도 저장
        await page.fill(inp, '소망');
        await page.click('.sm-title');
        await until(page, async () => (await active(page)).tags.join() === '구원,소망', 'blur 저장');
        return (await active(page)).tags.map((t) => `#${t}`).join(' ');
      });

      if (full) {
        await check('태그: 한글 조합 중 Enter 는 조합이 끝난 뒤 추가 (휴대폰 자판 대비)', async () => {
          const added = await page.locator('input.rx-tag-input').evaluate(async (el) => {
            const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            el.focus();
            el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
            set.call(el, '믿음');
            el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: '믿음' }));
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true, cancelable: true }));
            await new Promise((r) => setTimeout(r, 200));
            const chipsDuring = document.querySelectorAll('.sm-tags .rx-tag').length;
            el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '믿음' }));
            await new Promise((r) => setTimeout(r, 300));
            return { chipsDuring, chipsAfter: document.querySelectorAll('.sm-tags .rx-tag').length, value: el.value };
          });
          assert(added.chipsAfter === added.chipsDuring + 1 && added.value === '', JSON.stringify(added));
          await until(page, async () => (await active(page)).tags.join() === '구원,소망,믿음', '조합 Enter 저장');
          return JSON.stringify(added);
        });
      }

      await check('절 선택 경로(기존 방식)도 그대로 작동', async () => {
        if (phone) {
          await page.click('.sm-head button[aria-label="설교 작업실 닫기"]');
          await page.waitForSelector('.sm-work.overlay', { state: 'detached' });
        }
        await page.locator('#v18 .vnum').scrollIntoViewIfNeeded();
        await page.click('#v18 .vnum');
        if (phone) {
          await page.click('.mode-extra[aria-label="설교 작업실 열기"]');
          await page.waitForSelector('.sm-work.overlay');
        }
        // 휴대폰: 작업실을 다시 열어도 고른 절은 남아 있다 → 단추가 바로 쓴다
        const label = await page.locator('.sm-meta [data-pick="related"]').textContent();
        assert(label.includes('선택 절'), `선택 반영 ${label}`);
        await page.click('.sm-meta [data-pick="related"]');
        const s = await until(page, async () => { const x = await active(page); return x.relatedRefs.some((r) => r.book === 'JHN' && r.verse === 18) ? x : null; }, '선택 절 → 관련 본문');
        assert((await page.locator('.popover.sm-pick').count()) === 0, '선택이 있는데 창이 열림');
        return refsText(s.relatedRefs);
      });

      await check('기존 원고 · 개요 · 자료 · 연구 노트 보존', async () => {
        const s = await active(page);
        assert(s.manuscript.body === before.manuscript.body && s.manuscript.rich === before.manuscript.rich, '원고 변경');
        assert(JSON.stringify(s.outline) === JSON.stringify(before.outline), '개요 변경');
        for (const m of before.materials) assert(s.materials.some((x) => x.id === m.id && JSON.stringify(x) === JSON.stringify(m)), `자료 변경 ${m.id}`);
        const st = (await getAllOf(page, 'studyNotes')).find((x) => x.id === 't-keep');
        assert(st && st.title === STUDY.title && st.body === STUDY.body && st.updatedAt === STUDY.updatedAt, '연구 노트 변경');
        return `원고 ${s.manuscript.body.length}자 · 개요 ${s.outline.length} · 자료 ${s.materials.length} · 연구 노트 그대로`;
      });

      if (full) {
        await check('새로고침 뒤 주본문 · 관련 본문 · 태그 · 자료 유지', async () => {
          const s0 = await active(page);
          await page.waitForTimeout(800);
          await page.reload();
          await ready(page);
          const all = (await getAllOf(page, 'meta')).map((m) => m.value).filter((x) => x && x.id === s0.id);
          const s = all[0];
          assert(s, '설교 사라짐');
          assert(refsText(s.mainRefs) === refsText(s0.mainRefs) && refsText(s.relatedRefs) === refsText(s0.relatedRefs), '본문 유지');
          assert(s.tags.join() === s0.tags.join() && s.materials.length === s0.materials.length, '태그 · 자료 유지');
          return `${refsText(s.mainRefs)} · ${s.tags.length}태그 · 자료 ${s.materials.length}`;
        });
      }
      if (full || theme === 'dark') {
        if (await page.locator('.sm-work').count()) await page.screenshot({ path: path.join(OUT, `${device}-${theme}.png`) });
      }
      await ctx.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'contrast.json'), JSON.stringify(contrast, null, 1));
  if (errors.length) console.log('\n페이지 오류:', errors);
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} 통과${errors.length ? ` · 페이지 오류 ${errors.length}` : ''}`);
  process.exit(bad || errors.length ? 1 : 0);
})();
