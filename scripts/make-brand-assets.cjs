// BibleNote 브랜드 이미지 생성: data-src/brand/*.webp → public/icons/*.png, public/og-image.jpg
//  - app-icon.webp  (정사각형 로고)  → 파비콘·앱 아이콘·상단 막대 로고
//  - og-banner.webp (가로형 배너)    → 공유용 OG 이미지 1200×630
// 사용: node scripts/make-brand-assets.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '../data-src/brand');
const ICONS = path.join(__dirname, '../public/icons');
const PAPER = '#FBF8F1'; // manifest background_color · theme_color 와 같은 미색

const dataUrl = (f) => 'data:image/webp;base64,' + fs.readFileSync(path.join(SRC, f)).toString('base64');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent('<body></body>');
  const out = await page.evaluate(
    async ({ icon, banner, PAPER }) => {
      const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
      const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

      // 1) 로고만 투명 배경으로 분리 (미색 바탕을 색 거리로 걷어내고, 가장자리는 부드럽게)
      const src = await load(icon);
      const c0 = canvas(src.width, src.height), x0 = c0.getContext('2d');
      x0.drawImage(src, 0, 0);
      const img = x0.getImageData(0, 0, src.width, src.height), d = img.data;
      const bg = [d[0], d[1], d[2]], T0 = 16, T1 = 56;
      let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
      for (let i = 0; i < d.length; i += 4) {
        const dist = Math.hypot(d[i] - bg[0], d[i + 1] - bg[1], d[i + 2] - bg[2]);
        const a = Math.max(0, Math.min(1, (dist - T0) / (T1 - T0)));
        if (a > 0) for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, Math.round((d[i + k] - (1 - a) * bg[k]) / a)));
        d[i + 3] = Math.round(a * 255);
        if (a > 0.5) { const p = i / 4, x = p % src.width, y = (p / src.width) | 0; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
      }
      x0.putImageData(img, 0, 0);
      const lw = maxX - minX + 1, lh = maxY - minY + 1;
      const logo = canvas(lw, lh); logo.getContext('2d').drawImage(c0, minX, minY, lw, lh, 0, 0, lw, lh);

      const draw = (size, scale, { fill = true, radius = 0 } = {}) => {
        const c = canvas(size, size), x = c.getContext('2d');
        x.imageSmoothingQuality = 'high';
        if (fill) { x.fillStyle = PAPER; x.beginPath(); x.roundRect(0, 0, size, size, radius); x.fill(); }
        const w = size * scale, h = (w * lh) / lw;
        x.drawImage(logo, (size - w) / 2, (size - h) / 2, w, h);
        return c.toDataURL('image/png');
      };
      const res = {
        'icons/icon-512.png': draw(512, 0.8),
        'icons/icon-192.png': draw(192, 0.8),
        'icons/icon-maskable-512.png': draw(512, 0.62), // 안전 영역(지름 80%) 안에 로고
        'icons/apple-touch-icon.png': draw(180, 0.8),
        'icons/favicon-32.png': draw(32, 0.94, { radius: 6 }),
        'icons/favicon-16.png': draw(16, 0.98, { radius: 3 }),
      };
      // 상단 막대용 로고 (투명, 높이 96px = 화면 32px의 3배)
      const th = 96, tw = Math.round((th * lw) / lh), t = canvas(tw, th), tx = t.getContext('2d');
      tx.imageSmoothingQuality = 'high'; tx.drawImage(logo, 0, 0, tw, th);
      res['icons/logo.png'] = t.toDataURL('image/png');

      // 2) OG 이미지 1200×630 (가운데 맞춰 채우기)
      const b = await load(banner), W = 1200, H = 630, og = canvas(W, H), ox = og.getContext('2d');
      const s = Math.max(W / b.width, H / b.height), bw = b.width * s, bh = b.height * s;
      ox.imageSmoothingQuality = 'high';
      ox.drawImage(b, (W - bw) / 2, (H - bh) / 2, bw, bh);
      res['og-image.jpg'] = og.toDataURL('image/jpeg', 0.9);
      return res;
    },
    { icon: dataUrl('app-icon.webp'), banner: dataUrl('og-banner.webp'), PAPER },
  );
  for (const [f, url] of Object.entries(out)) {
    const file = path.join(__dirname, '../public', f);
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    console.log(f, fs.statSync(file).size, 'bytes');
  }
  await browser.close();
})();
