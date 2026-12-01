const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message));
  p.on('console', (m) => console.log('LOG', m.type(), m.text().slice(0, 200)));
  p.on('requestfailed', (r) => console.log('FAILED', r.url().slice(-60), r.failure()?.errorText));
  await p.goto('http://localhost:4173/biblenote/'); await p.waitForSelector('.verse');
  await p.click('.mode-btn[data-mode="study"]');
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.reload(); await p.waitForSelector('.verse');
  await c.setOffline(true);
  await p.reload(); await p.waitForSelector('.verse');
  for (const t of [100, 500, 1500, 3000]) {
    await p.waitForTimeout(t);
    console.log(t, await p.evaluate(() => performance.getEntriesByType('resource').filter(e => /RichEditor/.test(e.name)).map(e => [e.name.slice(-30), Math.round(e.responseEnd)])));
  }
  await b.close();
})();
