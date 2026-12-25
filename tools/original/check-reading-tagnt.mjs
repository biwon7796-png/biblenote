// 헬라어 음역 규칙(bn-read-grc/1) 대조: TAGNT 낱말 칸의 괄호 속 음역과 비교 (υ→u, 기식 h, 아포스트로피 무시)
// 사용: node --experimental-strip-types tools/original/check-reading-tagnt.mjs "<STEPBible-Data>/Translators Amalgamated OT+NT"
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { greekReading } from '../../src/lib/originalReading.ts';
const dir = process.argv[2];
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f'\u1FBD\u2019]/g, '').toLowerCase().replace(/y/g, 'u');
let n = 0, ok = 0; const bad = new Map();
for (const f of readdirSync(dir).filter((x) => x.startsWith('TAGNT'))) {
  for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
    const c = line.split('\t');
    if (!/#\d+=/.test(c[0] || '')) continue;
    const m = /^(\S+)\s+\(([^)]+)\)/.exec(c[1] || '');
    if (!m) continue;
    const w = m[1].replace(/[,.;·:¶⸀⸂⸃⸁\[\]()—“”‘’]/g, '');
    if (!w) continue;
    n++;
    const r = greekReading(w);
    if (norm(r.translit) === norm(m[2])) ok++;
    else { const k = `${w}\t${r.translit}\t${m[2]}\t${r.ko}`; bad.set(k, (bad.get(k) || 0) + 1); }
  }
}
console.log(JSON.stringify({ rules: 'bn-read-grc/1', tokens: n, agree: ok, rate: +(ok / n * 100).toFixed(2), top: [...bad].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => v + '\t' + k) }, null, 1));
