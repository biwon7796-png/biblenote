// JudeBible 검증 기본 의미(VERIFIED glossKo) 재사용 — 확인 뒤 BibleNote 원어 자료에 붙일 작은 표를 만든다.
// 사용: node tools/original/build-gloss.mjs --judebible <JudeBible 저장소 경로>
// 히브리어: OSHB 표제어 키(같은 OSHB 빌드)로 그대로 연결. 헬라어: Strong 번호로 잇되, JudeBible 표제어와 TAGNT 표제어가
// 같은 낱말일 때만 씀(악센트 · 대소문자 무시). 다르면 쓰지 않고 보고서에 남긴다. 의미를 새로 만들지 않는다.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const jb = arg('--judebible');
if (!jb) { console.error('--judebible <path> 필요'); process.exit(2); }
const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ['hebrew/dict.js', 'greek/dict.js']) vm.runInContext(readFileSync(`${jb}/data/original-language/${f}`, 'utf8'), ctx);
const D = ctx.window.BVC_OL_DICT;
const sha = (s) => createHash('sha256').update(s).digest('hex');
const bare = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^α-ω]/g, '');
const root = new URL('../../public/original/', import.meta.url);

// 히브리어
const h = D.oshb, he = {};
h.lemma.forEach((lem, i) => { const id = h.lexical.lemma_to_id[i]; const e = id && h.lexical.entries[id]; if (e && e.glossKo) he[lem] = [e.headword || '', e.glossKo]; });
// 헬라어: TAGNT 표제어 수집
const tagLemma = new Map();
for (const f of readdirSync(new URL('tagnt/', root))) {
  const d = JSON.parse(readFileSync(new URL(`tagnt/${f}`, root)));
  for (const x of Object.values(d.v)) for (const w of x.w || []) {
    const n = String(parseInt(w[1].replace(/^G/, ''), 10));
    const s = tagLemma.get(n) || new Set(); s.add(w[3].split(',')[0].trim()); tagLemma.set(n, s);
  }
}
const g = D.sbl, grc = {}, mismatch = [];
const jbLemma = new Map();
g.lemma.forEach((lem, i) => { const id = g.lexical.lemma_to_id[i]; if (id) { const k = String(parseInt(id, 10)); const s = jbLemma.get(k) || new Set(); s.add(lem); jbLemma.set(k, s); } });
let unused = 0;
for (const [id, e] of Object.entries(g.lexical.entries)) {
  const k = String(parseInt(id, 10));
  const tl = tagLemma.get(k);
  if (!tl) { unused++; continue; }
  const jl = jbLemma.get(k) || new Set();
  const same = [...jl].some((a) => [...tl].some((b) => bare(a) === bare(b)));
  if (same) grc[k] = e.glossKo; else mismatch.push({ strong: 'G' + k, judebible: [...jl], tagnt: [...tl], glossKo: e.glossKo });
}
const meta = (src) => ({ generator: 'tools/original/build-gloss.mjs', reuse: 'JudeBible VERIFIED Korean basic gloss', judebibleBuild: D.oshb.build_id, ...src });
const out = {
  he: { ...meta({ lexicalSourceCommit: h.lexical.source_commit, reviewSha256: h.lexical.review_sha256, key: 'OSHB lemma', license: 'Korean glosses: JudeBible review (CC BY 4.0 lexical sources); headwords OSHB CC BY 4.0' }), entries: he },
  grc: { ...meta({ lexicalSourceCommit: g.lexical.source_commit, reviewSha256: g.lexical.review_sha256, key: 'Strong number (TAGNT lemma match verified)', license: 'Korean glosses: JudeBible review (Dodson lexicon CC0 bridge)' }), entries: grc },
};
mkdirSync(new URL('gloss/', root), { recursive: true });
const report = { he: Object.keys(he).length, grc: Object.keys(grc).length, grcMismatchExcluded: mismatch.length, grcNotInTagnt: unused, files: {} };
for (const k of ['he', 'grc']) { const txt = JSON.stringify(out[k]); writeFileSync(new URL(`gloss/${k}.json`, root), txt); report.files[`gloss/${k}.json`] = sha(txt); }
writeFileSync(new URL('../../docs/jbc/gloss-reuse-report.json', import.meta.url), JSON.stringify({ ...report, mismatch }, null, 1) + '\n');
console.log(JSON.stringify(report, null, 1));
