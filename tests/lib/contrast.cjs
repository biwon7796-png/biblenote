/* WCAG 2.x 대비 계산 — 읽기 테마 색 검사용 (외부 라이브러리 없음)
 * hex · rgba 합성 · sRGB color-mix · CSS filter(invert, hue-rotate) 행렬을 그대로 계산한다. */
const hex = (h) => {
  h = h.replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a, b) => {
  const [x, y] = [lum(typeof a === 'string' ? hex(a) : a), lum(typeof b === 'string' ? hex(b) : b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** color-mix(in srgb, a p%, b) */
const mix = (a, p, b) => {
  const [x, y] = [typeof a === 'string' ? hex(a) : a, typeof b === 'string' ? hex(b) : b];
  return x.map((v, i) => v * p + y[i] * (1 - p));
};
/** rgba(c, alpha) over background */
const over = (c, alpha, bg) => mix(c, alpha, bg);
/** filter: invert(1) hue-rotate(180deg) — Filter Effects 1 의 행렬 */
const invertHue = (c) => {
  const v = (typeof c === 'string' ? hex(c) : c).map((x) => 255 - x);
  const a = Math.PI, cs = Math.cos(a), sn = Math.sin(a);
  const m = [
    [0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928],
    [0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.14, 0.072 - cs * 0.072 - sn * 0.283],
    [0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072],
  ];
  return m.map((r) => Math.max(0, Math.min(255, r[0] * v[0] + r[1] * v[1] + r[2] * v[2])));
};
module.exports = { hex, toHex, ratio, mix, over, invertHue, lum };
