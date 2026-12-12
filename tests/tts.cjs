/* 말씀 듣기 (PR E) — 실제 브라우저(Chromium) 자동 시험
 * 사용: npm run build && npm run preview (다른 창) → npm run test:tts
 *
 * 주의: 이 시험은 ‘재생 논리’ 만 검증한다. 시험용 브라우저에는 음성이 없어서, 브라우저 표준 speechSynthesis 와 같은 모양의
 * 시험용 음성 엔진(소리 없음 — 읽은 글자·음성·속도를 기록)을 끼워 넣는다. 실제 음성의 자연스러움·발음은 사람이 들어서 판단해야 하며
 * 이 시험 통과로 PASS 처리하지 않는다.
 */
const { chromium, devices } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const path = require('path');

const URL = process.env.APP_URL || 'http://localhost:4173/';
const OUT = process.env.TTS_TEST_OUTPUT || path.join(__dirname, '../docs/screenshots');
const TMP = path.join(__dirname, '../.test-output');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const results = [];
async function check(name, fn) {
  try {
    const d = await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    const at = (e.stack ?? '').split('\n').find((l) => l.includes('tts.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${e.message.split('\n')[0]}${at ? ` (tts.cjs:${at})` : ''}`);
    if (global.cur) await global.cur.screenshot({ path: path.join(TMP, `ttsfail-${results.length}.png`) }).catch(() => {});
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

/** 시험용 음성 엔진 (소리 없음). voices: 이 기기가 알려 준다고 가정하는 목록 */
function fakeSpeech(voices) {
  return `(() => {
    const normalize = (list) => list.map((v) => ({ ...v, voiceURI: v.voiceURI ?? v.name, default: !!v.default }));
    let voices = normalize(${JSON.stringify(voices)});
    const T = (window.__tts = { log: [], failNext: null, msPerChar: 2, speaking: null });
    class U { constructor(t) { this.text = t; this.rate = 1; this.volume = 1; this.voice = null; this.lang = ''; } }
    window.SpeechSynthesisUtterance = U;
    const L = {};
    T.setVoices = (list) => { voices = normalize(list); for (const f of L.voiceschanged ?? []) f(new Event('voiceschanged')); };
    T.voiceListeners = () => L.voiceschanged?.length ?? 0;
    let q = [];
    const next = () => {
      if (T.speaking || !q.length) return;
      const u = q.shift();
      T.speaking = u;
      T.log.push({ text: u.text, voice: u.voice ? u.voice.name : null, rate: u.rate, at: Date.now() });
      const fail = T.failNext;
      if (fail) T.failNext = null;
      u._t = setTimeout(() => {
        if (fail === 'stall') return;
        u.onstart && u.onstart({});
        if (fail) { T.speaking = null; u.onerror && u.onerror({ error: fail }); next(); return; }
        u._t = setTimeout(() => { T.speaking = null; u.onend && u.onend({}); next(); }, Math.max(5, u.text.length * T.msPerChar / u.rate));
      }, 5);
    };
    const synth = {
      get speaking() { return !!T.speaking; }, get pending() { return q.length > 0; }, paused: false,
      getVoices: () => voices,
      speak(u) { q.push(u); next(); },
      cancel() { const c = T.speaking; q = []; T.speaking = null; if (c) { clearTimeout(c._t); c.onerror && c.onerror({ error: 'interrupted' }); } },
      pause() {}, resume() {},
      addEventListener(t, f) { (L[t] ??= []).push(f); }, removeEventListener(t, f) { L[t] = (L[t] ?? []).filter((x) => x !== f); },
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  })();`;
}
const VOICES = [
  { name: 'Microsoft SunHi Online (Natural) - Korean (Korea)', lang: 'ko-KR', localService: false, voiceURI: 'sunhi-online' },
  { name: 'Microsoft Heami - Korean (Korean)', lang: 'ko-KR', localService: true, voiceURI: 'heami', default: true },
  { name: 'Google 한국의', lang: 'ko-KR', localService: false, voiceURI: 'google-ko' },
  { name: 'Samantha', lang: 'en-US', localService: true },
];
const log = (p) => p.evaluate(() => window.__tts.log.filter((x) => x.text.trim()));
async function confirmVoice(page, action, accept) {
  const response = page.waitForEvent('dialog').then(async (dialog) => {
    const message = dialog.message();
    if (accept) await dialog.accept();
    else await dialog.dismiss();
    return message;
  });
  const [, message] = await Promise.all([action(), response]);
  return message;
}
function waitForSavedVoice(page, voice) {
  return page.waitForFunction((id) => new Promise((resolve) => {
    const open = indexedDB.open('bible-study-notes');
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction('meta').objectStore('meta').get('settings');
      read.onsuccess = () => { db.close(); resolve(read.result?.value?.tts?.voice === id); };
    };
  }), voice);
}
const clearLog = (p) => p.evaluate(() => (window.__tts.log = []));
const curVerse = (p) => p.evaluate(() => [...document.querySelectorAll('.verse.tts-cur')].map((e) => Number(e.id.slice(1))));
const where = (p) => p.locator('.tts .tts-where').innerText();
async function goChapter(p, bookName, ch) {
  await p.click('.tb-title');
  if (await p.locator('.picker-back').count()) await p.click('.picker-back');
  await p.locator('.picker-book', { hasText: new RegExp(`^${bookName}$`) }).click();
  await p.locator('.picker-ch', { hasText: new RegExp(`^${ch}$`) }).click();
  await p.waitForFunction(([b, c]) => document.querySelector('.ch-book')?.textContent === b && document.querySelector('.ch-num')?.textContent === String(c), [bookName, ch]);
}
const verseText = (p, v) => p.locator(`#v${v} .vt`).innerText();
const idb = (p) => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const db = r.result; const out = {}; const tx = db.transaction(['underlines', 'notes', 'studyNotes', 'meta']); for (const s of ['underlines', 'notes', 'studyNotes', 'meta']) tx.objectStore(s).getAll().onsuccess = (e) => (out[s] = e.target.result); tx.oncomplete = () => { db.close(); res(out); }; }; }));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const external = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  ctx.setDefaultTimeout(20000);
  await ctx.addInitScript(fakeSpeech(VOICES));
  ctx.on('request', (r) => { const h = new globalThis.URL(r.url()).hostname; if (!['localhost', '127.0.0.1', new globalThis.URL(URL).hostname].includes(h) && !/^(data|blob):/.test(r.url())) external.push(r.url()); });
  const p = await ctx.newPage();
  global.cur = p;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(URL);
  await p.waitForSelector('.verse');
  await p.evaluate(async () => { await navigator.serviceWorker?.ready; });
  // 기존 연구 데이터 (보존 확인용 합성 자료): 밑줄 하나 · 연구 노트 하나
  await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction(['underlines', 'studyNotes'], 'readwrite'); const t = '2026-12-01T00:00:00.000Z'; tx.objectStore('underlines').put({ id: 'ul-tts', translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', verse: 3, start: 0, end: 6, quote: '하나님이 가', color: '#B83232', createdAt: t, updatedAt: t }); tx.objectStore('studyNotes').put({ id: 'sn-tts', translationId: 'krv', book: 'GEN', chapter: 1, chapterKey: 'krv:GEN:1', createdAt: t, updatedAt: t, title: '[합성] 낭독 제외 연구', body: '이 연구 노트는 낭독되면 안 된다', order: 0, refs: [{ book: 'GEN', chapter: 1, verse: 3 }] }); tx.oncomplete = () => { r.result.close(); res(); }; }; }));
  await p.reload();
  await p.waitForSelector('.verse');
  const before = await idb(p);
  const v1 = await verseText(p, 1);

  await check('한국어 음성 검색 · 기기 내장/온라인 구분 · 성별(알려진 이름만) · 추천 · 기본은 기기 내장', async () => {
    await p.click('.ch-listen');
    await p.waitForSelector('.tts .tts-play');
    const offered = p.getByRole('button', { name: /추천 음성.*SunHi/ });
    const disclosure = await confirmVoice(p, () => offered.click(), false);
    assert(disclosure.includes('성경 본문') && disclosure.includes('음성 서비스 제공자에게 전송'), disclosure);
    await p.click('.tts button[aria-label="음성·반복·타이머 설정"]');
    const rows = await p.locator('.tts-voice').evaluateAll((xs) => xs.map((x) => ({ name: x.querySelector('.tts-vname').textContent, tags: [...x.querySelectorAll('.tts-tag')].map((t) => t.textContent), on: x.classList.contains('on') })));
    assert(rows.length === 3 && !rows.some((r) => r.name === 'Samantha'), JSON.stringify(rows));
    const sunhi = rows.find((r) => r.name.includes('SunHi'));
    const heami = rows.find((r) => r.name.includes('Heami'));
    const google = rows.find((r) => r.name.includes('Google'));
    assert(sunhi.tags.includes('온라인 · 인터넷 필요') && sunhi.tags.includes('여성') && sunhi.tags.includes('추천') && heami.tags.includes('기기 내장 · 오프라인 가능') && heami.on, JSON.stringify(rows));
    assert(!google.tags.includes('여성') && !google.tags.includes('남성'), '성별 추정 금지');
    assert((await log(p)).every((x) => x.voice.includes('Heami')), '동의 전에는 기기 내장 음성만 사용');
    return rows.map((r) => `${r.name.split(' - ')[0]}[${r.tags.join('/')}]${r.on ? '✓' : ''}`).join(' · ');
  });
  await check('현재 장 듣기 — 장 이름 → 1절부터 · 절 강조 · 진행 · 본문 원문 그대로 · 개인 연구·필기 읽지 않음', async () => {
    await p.waitForFunction(() => window.__tts.log.filter((x) => x.text.trim()).length >= 4);
    const l = await log(p);
    const hl = await curVerse(p);
    const w = await where(p);
    assert(l[0].text === '창세기 1장' && l[1].text === v1 && l[0].voice.includes('Heami'), JSON.stringify(l.slice(0, 2)));
    assert(hl.length === 1 && w.startsWith('창 1:'), `${hl} ${w}`);
    assert((await verseText(p, 1)) === v1 && !l.some((x) => x.text.includes('낭독 제외')), '본문·연구');
    return `${l[0].text} → ${l[1].text.slice(0, 12)}… · 강조 ${hl} · ${w}`;
  });
  await check('일시정지 · 이어 듣기 (그 절 처음부터) · 이전·다음 절', async () => {
    await p.click('.tts button[aria-label="일시정지"]');
    await p.waitForTimeout(200);
    const at = (await curVerse(p))[0];
    const n0 = (await log(p)).length;
    await p.waitForTimeout(500);
    const n1 = (await log(p)).length;
    await p.click('.tts button[aria-label="이어 듣기"]');
    await p.waitForTimeout(150);
    const resumed = (await log(p)).slice(n1)[0]?.text;
    await p.click('.tts button[aria-label="다음 절"]');
    await p.waitForTimeout(150);
    const nx = (await curVerse(p))[0];
    await p.click('.tts button[aria-label="이전 절"]');
    await p.click('.tts button[aria-label="이전 절"]');
    await p.waitForTimeout(150);
    const pv = (await curVerse(p))[0];
    assert(n0 === n1 && resumed === (await verseText(p, at)), `멈춤 ${n0}/${n1} · ${resumed}`);
    assert(nx >= at + 1 && pv === nx - 2, `${at} → ${nx} → ${pv}`);
    return `${at}절에서 멈춤 → ${at}절부터 · 다음 ${nx} · 이전 ${pv}`;
  });
  await check('재생 속도 · 절 번호 읽기 · 설정 기억(새로고침)', async () => {
    await p.selectOption('.tts select[aria-label="재생 속도"]', '1.25');
    await p.check('.tts-check:has-text("절 번호 읽기") input');
    await clearLog(p);
    await p.click('.tts button[aria-label="다음 절"]');
    // ‘N절.’ 은 문장 끝처럼 잠깐 쉬고 본문을 읽는다
    await p.waitForFunction(() => { const l = window.__tts.log.filter((x) => x.text.trim()); const i = l.findIndex((x) => /^\d+절\.$/.test(x.text)); return i >= 0 && l.length > i + 1; });
    const l = await log(p);
    const i = l.findIndex((e) => /^\d+절\.$/.test(e.text));
    const x = l[i];
    const vt = await verseText(p, Number(x.text.match(/\d+/)[0]));
    assert(l[i + 1] && vt.startsWith(l[i + 1].text), `절 번호 뒤 본문 ${l[i + 1]?.text} / ${vt}`);
    assert(x.rate === 1.25, JSON.stringify(x));
    await p.click('.tts button[aria-label="일시정지"]');
    await p.waitForTimeout(1200);
    await p.reload();
    await p.waitForSelector('.verse');
    const s = (await idb(p)).meta.find((m) => m.key === 'settings').value.tts;
    assert(s.rate === 1.25 && s.numbers === true && s.last?.key === 'krv:GEN:1', JSON.stringify(s));
    return `${x.text.slice(0, 14)}… · ${x.rate}× · 저장 ${JSON.stringify({ rate: s.rate, numbers: s.numbers, last: s.last.verse })}`;
  });
  await check('음성 미리 듣기 · 온라인 음성 선택 시 전송 안내 · 선택 기억', async () => {
    await p.click('.ch-listen');
    await p.waitForSelector('.toast:has-text("이어 듣습니다")');
    await p.click('.tts button[aria-label="일시정지"]');
    await p.click('.tts button[aria-label="음성·반복·타이머 설정"]');
    await clearLog(p);
    const preview = () => p.click('.tts-voice:has-text("SunHi") button:has-text("미리 듣기")');
    const notice = await confirmVoice(p, preview, false);
    assert(notice.includes('성경 예문') && notice.includes('전송'), notice);
    assert(!(await log(p)).length, '거절한 미리 듣기 전송');
    await confirmVoice(p, preview, true);
    await p.waitForTimeout(200);
    const pv = (await log(p))[0];
    const disclosure = await confirmVoice(p, () => p.check('.tts-voice:has-text("SunHi") input'), true);
    assert(disclosure.includes('성경 본문') && disclosure.includes('전송'), disclosure);
    await p.waitForTimeout(1200);
    const s = (await idb(p)).meta.find((m) => m.key === 'settings').value.tts;
    assert(pv.text.startsWith('태초에 하나님이') && pv.voice.includes('SunHi') && s.voice === 'sunhi-online', JSON.stringify({ pv, s }));
    return '미리 듣기 SunHi · 안내 · 저장';
  });
  await check('온라인 음성 오류(network) → 기기 내장 음성으로 바꿔 이어 읽기', async () => {
    await clearLog(p);
    await p.evaluate(() => (window.__tts.failNext = 'network'));
    await p.click('.tts button[aria-label="이어 듣기"]');
    await p.waitForSelector('.toast:has-text("기기 내장 음성")');
    await p.waitForFunction(() => window.__tts.log.filter((x) => x.text.trim()).length >= 2);
    const l = await log(p);
    await p.click('.tts button[aria-label="일시정지"]');
    assert(l[0].voice.includes('SunHi') && l[1].voice.includes('Heami') && l[1].text === l[0].text, JSON.stringify(l.slice(0, 2)));
    return `${l[0].voice.split(' ')[1]} 실패 → ${l[1].voice.split(' ')[1]} 같은 절 다시`;
  });
  await check('엔진 오류 반복 → 그 절 건너뛰기 · 멈춤 감시(시작 안 함) 복구', async () => {
    await p.click('.tts-voice:has-text("Heami") input');
    await clearLog(p);
    await p.evaluate(() => (window.__tts.failNext = 'synthesis-failed'));
    await p.click('.tts button[aria-label="이어 듣기"]');
    await p.waitForFunction(() => window.__tts.log.filter((x) => x.text.trim()).length >= 2);
    await p.evaluate(() => (window.__tts.failNext = 'stall'));
    const t0 = Date.now();
    const n = (await log(p)).length;
    await p.waitForFunction((n) => window.__tts.log.filter((x) => x.text.trim()).length >= n + 2, n, { timeout: 15000 });
    const l = await log(p);
    await p.click('.tts button[aria-label="일시정지"]');
    const stalled = l[n].text;
    assert(l.slice(n + 1).some((x) => x.text === stalled), '멈춘 발화를 다시 읽지 않음');
    return `오류 뒤 재시도 · 멈춤 ${Math.round((Date.now() - t0) / 1000)}초 만에 복구`;
  });
  await check('고른 절 듣기(글자 선택 → 듣기) · 범위 끝에서 멈춤 · 반복', async () => {
    await p.click('.tts-check:has-text("절 번호 읽기") input');
    await p.evaluate(() => { const tn = (sel) => document.createTreeWalker(document.querySelector(sel), NodeFilter.SHOW_TEXT).nextNode(); const a = tn('#v3 .vt'); const b = tn('#v5 .vt'); const r = document.createRange(); r.setStart(a, Math.min(1, a.length)); r.setEnd(b, b.length); getSelection().removeAllRanges(); getSelection().addRange(r); document.dispatchEvent(new Event('selectionchange')); });
    await p.locator('#v4').dispatchEvent('mouseup');
    await p.waitForSelector('.sel-icon[aria-label="듣기"]');
    await clearLog(p);
    await p.click('.sel-icon[aria-label="듣기"]');
    await p.waitForFunction(() => !document.querySelector('.verse.tts-cur') && window.__tts.log.filter((x) => x.text.trim()).length >= 3, null, { timeout: 15000 }).catch(async (e) => { console.log('DBG', JSON.stringify((await log(p)).map((x) => x.text.slice(0, 10))), await curVerse(p), await p.locator('.tts').innerText().catch(() => '-')); throw e; });
    const l = (await log(p)).map((x) => x.text);
    const want = [await verseText(p, 3), await verseText(p, 4), await verseText(p, 5)];
    const n = l.length;
    assert(l.join(' ') === want.join(' '), JSON.stringify(l));
    // 반복
    await p.click('.tts button[aria-label="음성·반복·타이머 설정"]').catch(() => {});
    if (!(await p.locator('.tts-panel').count())) await p.click('.tts button[aria-label="음성·반복·타이머 설정"]');
    await p.check('.tts-check:has-text("고른 절 반복") input');
    await clearLog(p);
    await p.click('.tts button:has-text("다시 시작")');
    await p.waitForFunction((n) => window.__tts.log.filter((x) => x.text.trim()).length >= n + 2, n, { timeout: 15000 });
    const r = (await log(p)).map((x) => x.text);
    await p.click('.tts button[aria-label="일시정지"]');
    await p.uncheck('.tts-check:has-text("반복") input');
    assert(r.slice(0, n).join(' ') === want.join(' ') && r[n] === want[0], JSON.stringify(r.map((x) => x.slice(0, 6))));
    return '3–5절 → 끝 · 반복 3,4,5,3,4…';
  });
  await check('다음 장 이어서 (장 끝 → 창세기 2장 1절)', async () => {
    if (await p.locator('.tts-panel').count()) await p.click('.tts button[aria-label="음성·반복·타이머 설정"]');
    await p.locator('#v31').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await p.click('#v31 .vnum');
    await clearLog(p);
    await p.click('.verse-pop button:has-text("여기부터 듣기")');
    await p.waitForFunction(() => document.querySelector('.ch-num')?.textContent === '2', null, { timeout: 15000 });
    await p.waitForFunction(() => window.__tts.log.filter((x) => x.text.trim()).length >= 3, null, { timeout: 15000 });
    const l = (await log(p)).map((x) => x.text);
    const v21 = await verseText(p, 1);
    await p.waitForFunction(() => document.querySelector('.verse.tts-cur'));
    const hl = await curVerse(p);
    assert(l[1] === '창세기 2장' && l[2] === v21 && hl[0] >= 1, JSON.stringify(l.map((x) => x.slice(0, 8))));
    return `31절 → ‘창세기 2장’ → 2:1 · 강조 ${hl}`;
  });
  await check('사용자가 다른 장으로 옮기면 멈춤 (안내)', async () => {
    await p.click('button[aria-label="다음 장"]');
    await p.waitForSelector('.toast:has-text("다른 장으로 옮겨 낭독을 멈췄습니다")');
    const playing = await p.locator('.tts button[aria-label="일시정지"]').count();
    const speaking = await p.evaluate(() => !!window.__tts.speaking);
    assert(playing === 0 && !speaking && (await curVerse(p)).length === 0, `${playing} ${speaking}`);
  });
  await check('취침 타이머 · 재생기 작게 · 닫기 (닫으면 멈춤·강조 지움)', async () => {
    await p.click('.ch-listen');
    await p.waitForFunction(() => document.querySelector('.verse.tts-cur'));
    if (!(await p.locator('.tts-panel').count())) await p.click('.tts button[aria-label="음성·반복·타이머 설정"]');
    await p.selectOption('.tts select[aria-label="취침 타이머"]', 'chapter');
    await p.click('.tts button[aria-label="재생기 작게"]');
    const mini = await p.locator('.tts-mini').count();
    await p.click('.tts-mini .tts-where');
    await p.click('.tts button[aria-label="말씀 듣기 닫기"]');
    const gone = await p.locator('.tts').count();
    const hl = await curVerse(p);
    const speaking = await p.evaluate(() => !!window.__tts.speaking);
    assert(mini === 1 && gone === 0 && hl.length === 0 && !speaking, `${mini} ${gone} ${hl} ${speaking}`);
  });
  await check('오프라인: 온라인 음성 선택 불가 · 기기 내장 음성으로 낭독', async () => {
    await p.waitForTimeout(600); // 앱의 설정 저장(250ms 모아 쓰기)이 끝난 뒤에 직접 고친다 — 아니면 새로고침 직전 저장이 덮어쓴다
    await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bible-study-notes'); r.onsuccess = () => { const tx = r.result.transaction('meta', 'readwrite'); const st = tx.objectStore('meta'); st.get('settings').onsuccess = (e) => { const v = e.target.result.value; v.tts = { ...v.tts, voice: 'sunhi-online' }; st.put({ key: 'settings', value: v }); }; tx.oncomplete = () => { r.result.close(); res(); }; }; }));
    await ctx.setOffline(true);
    await p.reload();
    await p.waitForSelector('.verse');
    await clearLog(p);
    await p.click('.ch-listen');
    await p.waitForFunction(() => window.__tts.log.filter((x) => x.text.trim()).length >= 2);
    const l = await log(p);
    await p.click('.tts button[aria-label="음성·반복·타이머 설정"]');
    const dis = await p.locator('.tts-voice:has-text("SunHi") input').isDisabled();
    await p.click('.tts button[aria-label="말씀 듣기 닫기"]');
    await ctx.setOffline(false);
    const stored = (await idb(p)).meta.find((m) => m.key === 'settings').value.tts.voice;
    assert(l.every((x) => x.voice.includes('Heami')) && dis && stored === 'sunhi-online', JSON.stringify({ l, stored }));
    return '오프라인 → Heami(기기 내장) · 온라인 음성 비활성';
  });
  await check('순수 읽기에서도 말씀 듣기', async () => {
    await p.click('.pure-toggle');
    const vis = await p.locator('.ch-listen').isVisible();
    await clearLog(p);
    await p.click('.ch-listen');
    const saved = p.getByRole('button', { name: /저장된 음성.*SunHi/ });
    await confirmVoice(p, () => saved.click(), true);
    await p.waitForFunction(() => window.__tts.log.filter((x) => x.text.trim()).length >= 1);
    await p.click('.tts button[aria-label="말씀 듣기 닫기"]');
    await p.click('.pure-toggle');
    assert(vis, '버튼 없음');
  });
  await check('기존 연구 데이터 보존 · 낭독 표시는 저장하지 않음 (설정의 tts 만 더해짐)', async () => {
    await p.waitForTimeout(800);
    const after = await idb(p);
    const norm = (a) => JSON.stringify([...a].sort((x, y) => String(x.id ?? x.key).localeCompare(String(y.id ?? y.key))));
    const sb = before.meta.find((m) => m.key === 'settings')?.value ?? {};
    const sa = after.meta.find((m) => m.key === 'settings').value;
    const strip = (x) => JSON.stringify({ ...x, tts: undefined, last: undefined, pureReading: undefined });
    assert(norm(after.underlines) === norm(before.underlines) && norm(after.notes) === norm(before.notes) && norm(after.studyNotes) === norm(before.studyNotes), '연구 기록 바뀜');
    const diff = Object.keys(sb).filter((k) => !['tts', 'last', 'pureReading'].includes(k) && JSON.stringify(sa[k]) !== JSON.stringify(sb[k]));
    assert(!diff.length && !JSON.stringify(after).includes('tts-cur'), `설정 차이 ${diff.map((k) => `${k}: ${JSON.stringify(sb[k])} → ${JSON.stringify(sa[k])}`).join(', ')}`);
    return `밑줄 ${after.underlines.length} · 연구 ${after.studyNotes.length} 그대로`;
  });
  await check('외부 서버 요청 없음 (낭독은 기기·브라우저 음성 API 만)', async () => {
    assert(external.length === 0, external.slice(0, 3).join(' '));
    return '0';
  });

  // 한국어 음성이 없는 기기
  await check('한국어 음성이 없는 기기 → 안내', async () => {
    const c2 = await browser.newContext({ viewport: { width: 1000, height: 800 } });
    await c2.addInitScript(fakeSpeech([{ name: 'Samantha', lang: 'en-US', localService: true }]));
    const q = await c2.newPage();
    await q.goto(URL);
    await q.waitForSelector('.verse');
    await q.click('.ch-listen');
    const t = await q.locator('.tts-none').innerText({ timeout: 8000 });
    await c2.close();
    assert(t.includes('한국어 음성'), t);
  });

  await check('재생기를 열어 둔 채 늦게 추가·제거되는 한국어 음성 반영 및 닫을 때 구독 해제', async () => {
    const context = await browser.newContext();
    try {
      await context.addInitScript(fakeSpeech([]));
      const page = await context.newPage();
      await page.goto(URL);
      await page.locator('.ch-listen').click();
      await page.locator('.tts-none').waitFor({ timeout: 8000 });
      await page.evaluate((list) => window.__tts.setVoices(list), VOICES);
      await page.getByRole('button', { name: '일시정지' }).click();
      await page.getByRole('button', { name: '음성·반복·타이머 설정' }).click();
      await page.locator('.tts-vname').filter({ hasText: 'SunHi' }).waitFor();
      await clearLog(page);
      await page.evaluate((list) => window.__tts.setVoices(list), [VOICES[1]]);
      await page.locator('.tts-vname').filter({ hasText: 'SunHi' }).waitFor({ state: 'detached' });
      assert(await page.locator('.tts-vname').count() === 1 && !(await log(page)).length, '목록만 바뀌어야 함');
      assert(await page.evaluate(() => window.__tts.voiceListeners()) === 1, '음성 구독 수');
      await page.getByRole('button', { name: '말씀 듣기 닫기' }).click();
      await page.waitForFunction(() => window.__tts.voiceListeners() === 0);
    } finally { await context.close(); }
  });

  await check('공식 Microsoft 모델이 확인될 때만 성별 표기', async () => {
    const context = await browser.newContext();
    try {
      const fixtures = [VOICES[0], VOICES[1], VOICES[2],
        { name: 'Microsoft InJoon Online (Natural) - Korean (Korea)', lang: 'ko-KR', localService: false },
        { name: 'Studio SunHi', lang: 'ko-KR', localService: true },
        { name: 'Microsoft InJoon Clone', lang: 'ko-KR', localService: true },
        { name: '표시 이름 검증', voiceURI: 'ko-KR-HyunsuMultilingualNeural', lang: 'ko-KR', localService: false },
      ];
      await context.addInitScript(fakeSpeech(fixtures));
      const page = await context.newPage();
      await page.goto(URL);
      await page.locator('.ch-listen').click();
      await page.getByRole('button', { name: '음성·반복·타이머 설정' }).click();
      const labels = await page.locator('.tts-voice').evaluateAll((rows) => Object.fromEntries(rows.map((row) => [
        row.querySelector('.tts-vname').textContent,
        [...row.querySelectorAll('.tts-tag')].map((tag) => tag.textContent).find((tag) => tag === '남성' || tag === '여성') ?? null,
      ])));
      const expected = ['여성', '여성', null, '남성', null, null, '남성'];
      assert(fixtures.every((fixture, i) => labels[fixture.name] === expected[i]), JSON.stringify(labels));
    } finally { await context.close(); }
  });

  await check('온라인 음성만 있을 때 Google 한국어 우선 추천 · 동의 전 무발화 · 이후 저장한 음성 우선', async () => {
    const context = await browser.newContext();
    try {
      await context.addInitScript(fakeSpeech([VOICES[2], { name: 'Studio Natural', lang: 'ko-KR', localService: false }]));
      const page = await context.newPage();
      await page.goto(URL);
      await page.locator('.ch-listen').click();
      const googleOffer = page.getByRole('button', { name: /추천 음성.*Google/ });
      await googleOffer.waitFor();
      assert(!(await log(page)).length && await page.getByRole('button', { name: '재생', exact: true }).isDisabled(), '동의 전 낭독이 가능함');
      await confirmVoice(page, () => googleOffer.click(), false);
      assert(!(await log(page)).length, '거절한 낭독 전송');
      await confirmVoice(page, () => googleOffer.click(), true);
      await page.waitForFunction(() => window.__tts.log.some((line) => line.text.trim() && line.voice?.includes('Google')));
      await waitForSavedVoice(page, 'google-ko');
      await page.reload();
      await page.locator('.ch-listen').click();
      await page.evaluate((list) => window.__tts.setVoices(list), VOICES);
      const savedOffer = page.getByRole('button', { name: /저장된 음성.*Google/ });
      await savedOffer.waitFor();
      assert(!(await log(page)).length && await page.getByRole('button', { name: /추천 음성.*SunHi/ }).count() === 0, '저장된 선택을 덮어씀');
      await confirmVoice(page, () => savedOffer.click(), true);
      await page.waitForFunction(() => window.__tts.log.some((line) => line.text.trim() && line.voice?.includes('Google')));
      assert((await log(page)).every((line) => line.voice.includes('Google')), '저장한 음성과 낭독 음성이 다름');
    } finally { await context.close(); }
  });

  await check('재생 중 늦은 추천은 표시에만 반영 · 현재 음성의 명시적 선택도 재시작 없이 저장', async () => {
    const context = await browser.newContext();
    try {
      const first = { name: '한국어 기기 음성', lang: 'ko-KR', localService: true };
      await context.addInitScript(fakeSpeech([first]));
      const page = await context.newPage();
      await page.goto(URL);
      await page.locator('.ch-listen').click();
      await page.waitForFunction(() => window.__tts.log.filter((line) => line.text.trim()).length >= 2);
      await page.evaluate((list) => window.__tts.setVoices(list), [first, ...VOICES]);
      await page.getByRole('button', { name: /추천 음성.*SunHi/ }).waitFor();
      await page.waitForFunction(() => window.__tts.log.filter((line) => line.text.trim()).length >= 4);
      await page.getByRole('button', { name: '음성·반복·타이머 설정' }).click();
      await page.locator('.tts-voice.on input').click();
      await waitForSavedVoice(page, first.name);
      assert(await page.getByRole('button', { name: /추천 음성.*SunHi/ }).count() === 0, '직접 선택 뒤 최초 추천 유지');
      const lines = await log(page);
      assert(lines.every((line) => line.voice === first.name), JSON.stringify(lines));
      assert(lines.filter((line) => line.text === '창세기 1장').length === 1, '목록 갱신으로 재생이 다시 시작됨');
    } finally { await context.close(); }
  });

  // 휴대전화
  for (const [name, opt] of [['iPhone 13', devices['iPhone 13']], ['320px', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }]]) {
    const mc = await browser.newContext(opt);
    await mc.addInitScript(fakeSpeech(VOICES));
    const mp = await mc.newPage();
    global.cur = mp;
    mp.on('pageerror', (e) => errors.push(e.message));
    await check(`${name}: 터치로 재생 · 재생기가 화면 안 · 본문을 과하게 가리지 않음 · 작게`, async () => {
      await mp.goto(URL);
      await mp.waitForSelector('.verse');
      await mp.tap('.ch-listen');
      await mp.waitForFunction(() => document.querySelector('.verse.tts-cur'));
      const vw = await mp.evaluate(() => innerWidth);
      const vh = await mp.evaluate(() => innerHeight);
      const bar = await mp.locator('.tts').boundingBox();
      const ov = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (name === 'iPhone 13') await mp.screenshot({ path: path.join(OUT, 'tts-mobile.png') });
      await mp.tap('.tts button[aria-label="재생기 작게"]');
      const mini = await mp.locator('.tts-mini').boundingBox();
      await mp.tap('.tts-mini .tts-where');
      await mp.tap('.tts button[aria-label="음성·반복·타이머 설정"]');
      const panel = await mp.locator('.tts').boundingBox();
      if (name === 'iPhone 13') await mp.screenshot({ path: path.join(OUT, 'tts-mobile-panel.png') });
      assert(ov <= 0 && bar.x >= 0 && bar.x + bar.width <= vw + 0.5 && bar.height <= 64 && bar.y + bar.height <= vh, JSON.stringify({ bar, vw, vh, ov }));
      assert(mini.width < vw * 0.7 && panel.y >= vh * 0.35, JSON.stringify({ mini, panel }));
      return `재생기 높이 ${Math.round(bar.height)}px (화면의 ${Math.round((bar.height / vh) * 100)}%) · 작게 ${Math.round(mini.width)}px`;
    });
    if (name === 'iPhone 13')
      await check(`${name}: 기존 여러 절 선택(범위 단추 + 떨어진 절)으로 고른 절만 듣기`, async () => {
        await mp.tap('.tts button[aria-label="말씀 듣기 닫기"]').catch(() => {});
        await mp.tap('.mode-btn[data-mode="study"]');
        await mp.waitForTimeout(500);
        if (await mp.locator('.rx-list.overlay').count()) await mp.keyboard.press('Escape');
        const tapV = async (v) => { await mp.locator(`#v${v} .vnum`).scrollIntoViewIfNeeded(); await mp.tap(`#v${v} .vnum`); await mp.waitForTimeout(120); };
        await tapV(2);
        await mp.tap('.sel-bar .sel-range');
        await tapV(4);
        await tapV(7);
        const chosen = await mp.locator('.verse.selected').evaluateAll((xs) => xs.map((x) => Number(x.id.slice(1))));
        const bar = await mp.locator('.sel-bar').evaluate((e) => e.scrollWidth - e.clientWidth);
        await mp.evaluate(() => (window.__tts.log = []));
        await mp.tap('.sel-bar button[aria-label="고른 절 듣기"]');
        await mp.waitForFunction(() => window.__tts.log.filter((x) => x.text.trim()).length >= 4 && !document.querySelector('.verse.tts-cur'), null, { timeout: 20000 });
        const heard = (await mp.evaluate(() => window.__tts.log.filter((x) => x.text.trim()).map((x) => x.text))).join(' ');
        const want = (await Promise.all([2, 3, 4, 7].map((v) => mp.locator(`#v${v} .vt`).innerText()))).join(' ');
        assert(JSON.stringify(chosen) === '[2,3,4,7]' && bar <= 0 && heard === want, JSON.stringify({ chosen, bar, heard: heard.slice(0, 60) }));
        return '2–4(범위) + 7 → 2·3·4·7절만 읽고 멈춤 · 선택 막대 넘침 0';
      });
    await mc.close();
  }
  global.cur = p;
  await check('데스크톱 화면 기록', async () => {
    if (await p.locator('.tts').count()) await p.click('.tts button[aria-label="말씀 듣기 닫기"]');
    await goChapter(p, '요한복음', 3);
    // 장 이동 뒤 앱이 글꼴 로딩 후 스크롤 위치를 한 번 더 맞춘다 → 그 뒤에 절로 이동해야 누를 곳이 움직이지 않는다
    await p.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await p.locator('#v16').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await p.waitForTimeout(200);
    await p.click('#v16 .vnum');
    await p.click('.verse-pop button:has-text("여기부터 듣기")');
    await p.waitForFunction(() => document.querySelector('.verse.tts-cur'));
    await p.click('.tts button[aria-label="일시정지"]');
    await p.click('.tts button[aria-label="음성·반복·타이머 설정"]');
    await p.screenshot({ path: path.join(OUT, 'tts-desktop.png') });
    await p.click('.tts button[aria-label="말씀 듣기 닫기"]');
  });
  await check('콘솔 오류 없음', async () => { assert(errors.length === 0, errors.slice(0, 3).join(' | ')); return '0'; });
  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
