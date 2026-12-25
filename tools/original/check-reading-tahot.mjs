// 발음 규칙(bn-read-he/1) 대조 시험: OSHB 낱말의 학술 음역 모음 골격을 STEPBible TAHOT 음역(음절 · 강세 표시)과 비교
// 사용: node --experimental-strip-types tools/original/check-reading-tahot.mjs "<STEPBible-Data>/Translators Amalgamated OT+NT" [--out report.json]
// TAHOT 는 대조에만 쓰고 저장소에 넣지 않습니다 (CC BY 4.0, 재배포 시 원본 대신 재구성 권장).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hebrewReading, hebrewClean } from '../../src/lib/originalReading.ts';

const dir = process.argv[2];
const outI = process.argv.indexOf('--out');
const tah = new Map(); // 정리한 표기 → Map(음역 → 횟수)
for (const f of readdirSync(dir).filter((x) => x.startsWith('TAHOT'))) {
  for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
    if (!/^[1-3A-Z][a-z]+\.\d+\.\d+.*#\d+=/.test(line)) continue;
    const c = line.split('\t');
    const w = hebrewClean(c[1] || '').replace(/[\u05BE\s]/g, '');
    if (!w || !c[2]) continue;
    const m = tah.get(w) || new Map(); m.set(c[2], (m.get(c[2]) || 0) + 1); tah.set(w, m);
  }
}
const skel = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ə/g, 'e').replace(/[^aeiou]/g, '');
// TAHOT 표기 관례: 이중모음 ei · ai(요드 반모음, 겹 요드 va/i.Yo)는 모음 하나로
const skelT = (t) => skel(t.replace(/([aeiou])\/?i(?![aeiou])/gi, '$1').replace(/([aeiou])\/?i\.(?=y)/gi, '$1.'));
const oshbDir = new URL('../../public/original/oshb/', import.meta.url);
let verify = 0, tokens = 0, compared = 0, agree = 0, notFound = 0, conv = 0;
const byNote = {}; const samples = {};
const seen = new Map();
for (const f of readdirSync(oshbDir)) {
  const d = JSON.parse(readFileSync(new URL(f, oshbDir)));
  for (const x of Object.values(d.v)) for (const w of x.w || []) {
    if (w[3] === 'k') continue;
    tokens++;
    const key = hebrewClean(w[0]).replace(/[\u05BE\s]/g, '');
    const r = hebrewReading(w[0], { lemma: w[1], flag: w[3], morph: w[2] });
    if (r.status === 'divine-name') continue;
    if (r.status === 'verify') verify++;
    const t = tah.get(key);
    if (!t) { notFound++; continue; }
    compared++;
    const best = [...t.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const ok = [...t.keys()].some((tr) => skelT(tr) === skel(r.translit));
    const kolConv = !ok && /^kol$|^kol-|-kol$/.test(r.translit) && [...t.keys()].some((tr) => /kal/i.test(tr));
    if (kolConv) { conv++; continue; }
    if (ok) agree++;
    else {
      const cat = (r.notes || ['none']).join('+');
      byNote[cat] = (byNote[cat] || 0) + 1;
      const s = seen.get(key + r.translit) || { w: key, mine: r.translit, ko: r.ko, tahot: best, n: 0, cat }; s.n++; seen.set(key + r.translit, s);
    }
  }
}
const top = [...seen.values()].sort((a, b) => b.n - a.n).slice(0, 60);
const rep = { rules: 'bn-read-he/1', tokens, compared, agree, rate: +(agree / compared * 100).toFixed(2), tahotKalConvention: conv, notFound, verifyTokens: verify, disagreeByNote: byNote, topDisagreements: top };
console.log(JSON.stringify({ ...rep, topDisagreements: top.slice(0, 40).map((s) => `${s.n}\t${s.mine}\t${s.tahot}\t${s.ko}\t${s.cat}`) }, null, 1));
if (outI > 0) writeFileSync(process.argv[outI + 1], JSON.stringify(rep, null, 1));
