/* 개선 전후 비교용 화면·수치 (합성 자료) — node tests/research-content-first.shots.cjs <before|after> <주소> <저장 폴더> */
const { chromium } = require('playwright');
require('./_noguide.cjs');
const fs = require('fs');
const [, , tag, url, out] = process.argv;
const { SEED, open } = require('./research-content-first.fixture.cjs');
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const res = {};
  await Promise.all([['desktop', 1440, 900], ['laptop', 1280, 800], ['tablet', 820, 1180], ['mobile', 390, 844]].map(async ([name, width, height]) => {
    const touch = width < 1000;
    const c = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    const p = await c.newPage();
    await open(p, url, SEED, 'cf-main');
    res[name] = await p.evaluate(() => {
      const pm = document.querySelector('.rx-editor .rx-scroll .ProseMirror').getBoundingClientRect();
      const ed = document.querySelector('.rx-editor').getBoundingClientRect();
      const shown = Math.max(0, Math.min(innerHeight, ed.bottom) - Math.max(pm.top, ed.top));
      return { editorTop: Math.round(ed.top), bodyTop: Math.round(pm.top), chrome: Math.round(pm.top - ed.top), bodyShown: Math.round(shown), share: Math.round((shown / (Math.min(innerHeight, ed.bottom) - ed.top)) * 100), overflow: document.documentElement.scrollWidth - innerWidth };
    });
    await p.waitForTimeout(900);
    await p.screenshot({ path: `${out}/${tag}-${name}.png` });
    if (tag === 'after') {
      await p.click('[data-testid="rx-ctx"]');
      await p.waitForTimeout(350);
      await p.screenshot({ path: `${out}/${tag}-${name}-panel.png` });
    }
    await c.close();
  }));
  fs.writeFileSync(`${out}/${tag}.json`, JSON.stringify(res, null, 2));
  console.log(tag, JSON.stringify(res));
  await browser.close();
})();
