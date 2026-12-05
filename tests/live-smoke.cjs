const { chromium, devices } = require('playwright');
// 운영 사이트 동기화 메뉴 · PWA 확인 (로그인 없음 · 사용자 자료 없음). 사용: node tests/live-smoke.cjs [주소]
const URL = process.argv[2] || process.env.APP_URL || 'https://biwon7796-png.github.io/biblenote/';
const res = []; let fail = 0;
const ok = (c, m) => { res.push(`${c ? '✓' : '✗'} ${m}`); if (!c) fail++; };
(async () => {
  const b = await chromium.launch();
  const mk = async (dev) => { const ctx = await b.newContext(dev); const p = await ctx.newPage(); p.errs = []; p.ext = [];
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type()==='error' && p.errs.push(m.text()));
    p.on('request', r => { const h = new globalThis.URL(r.url()).hostname; if (!/^(data|blob):/.test(r.url()) && h !== 'biwon7796-png.github.io') p.ext.push(r.url()); });
    p.ctx = ctx; return p; };
  const heads = async (p) => { await p.click('button[aria-label="설정"]'); await p.waitForSelector('.sheet[aria-label="설정"]'); await p.waitForTimeout(500); return p.locator('.sheet h3').allTextContents(); };
  // PC 에서 켠 주소를 휴대폰으로 (PR #28 결함 3)
  const pc = await mk({ viewport: { width: 1280, height: 800 } });
  await pc.goto(URL + '?sync=preview'); await pc.waitForSelector('.verse', { timeout: 30000 });
  const shared = await pc.evaluate(() => location.href);
  ok(shared.includes('sync=preview'), `PC 주소창에 ?sync=preview 유지 — ${shared}`);
  for (const [n, d] of [['iPhone 13', devices['iPhone 13']], ['Pixel 7', devices['Pixel 7']], ['iPad', devices['iPad (gen 7)']]]) {
    const p = await mk(d); await p.goto(shared); await p.waitForSelector('.verse', { timeout: 30000 });
    const h = await heads(p); const i = h.indexOf('표시');
    ok(i >= 0 && h[i+1] === '개인 클라우드 동기화', `${n}: 설정 순서 ${h.join(' / ')}`);
    ok(await p.locator('.sync-sec button:has-text("Google 로 로그인")').isVisible(), `${n}: Google 로그인 단추 보임`);
    ok(p.ext.length === 0, `${n}: 로그인 전 외부 요청 ${p.ext.length} ${p.ext.slice(0,3).join(' ')}`);
    ok(p.errs.length === 0, `${n}: 콘솔 오류 ${p.errs.length} ${p.errs.slice(0,2).join(' | ')}`);
    await p.ctx.close();
  }
  const bare = await mk(devices['iPhone 13']); await bare.goto(URL); await bare.waitForSelector('.verse', { timeout: 30000 });
  const hb = await heads(bare);
  ok(!hb.includes('개인 클라우드 동기화'), `매개변수 없는 휴대폰: 동기화 메뉴 숨김 (${hb.join(' / ')})`);
  ok(bare.ext.length === 0, `매개변수 없는 휴대폰: 외부 요청 ${bare.ext.length}`);
  // PWA: 서비스 워커 등록 · 오프라인 재실행
  await bare.goto(URL); await bare.waitForSelector('.verse');
  const sw = await bare.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  ok(sw, 'PWA 서비스 워커 활성');
  await bare.waitForTimeout(3000); await bare.reload(); await bare.waitForSelector('.verse');
  await bare.ctx.setOffline(true); await bare.reload(); 
  try { await bare.waitForSelector('.verse', { timeout: 15000 }); ok(true, 'PWA 오프라인 재실행 — 본문 표시'); } catch { ok(false, 'PWA 오프라인 재실행 실패'); }
  await b.close();
  console.log(res.join('\n')); console.log(`\n${res.length - fail}/${res.length} 통과`); process.exit(fail ? 1 : 0);
})().catch(e => { console.log(res.join('\n')); console.error(e); process.exit(2); });
