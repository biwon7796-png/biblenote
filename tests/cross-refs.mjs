// BN-PCR-001 관주 엔진 단위 시험 (node --experimental-strip-types tests/cross-refs.mjs)
import fs from 'node:fs';
const { parseXrefId, baseRefsOf, mergeXrefs, chapterCounts } = await import('../src/lib/crossRefs.ts');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗', m); } };
const X = (b) => JSON.parse(fs.readFileSync(new URL(`../public/xrefs/${b}.json`, import.meta.url))).refs;
const meta = JSON.parse(fs.readFileSync(new URL('../public/xrefs/meta.json', import.meta.url)));
const idx = JSON.parse(fs.readFileSync(new URL('../public/bible/krv/index.json', import.meta.url)));
// QA-01 라이선스·출처
ok(meta.license === 'CC BY 4.0' && /CrossReferences-org\/bible-cross-references/.test(meta.source) && /^[0-9a-f]{40}$/.test(meta.commit), 'QA-01 라이선스·출처·버전');
// QA-02 66권 매핑 · 모든 관주가 실제 절을 가리킴
const ids = idx.books.map((b) => b.id);
const vs = new Map(); for (const id of ids) { const b = JSON.parse(fs.readFileSync(new URL(`../public/bible/krv/${id}.json`, import.meta.url))); vs.set(id, new Map(b.chapters.map((c) => [c.chapter, new Set(c.verses.map((v) => v.v))]))); }
const has = (b, c, v) => !!vs.get(b)?.get(c)?.has(v);
let total = 0, bad = 0, dup = 0, self = 0, files = 0;
for (const id of ids) {
  if (!fs.existsSync(new URL(`../public/xrefs/${id}.json`, import.meta.url))) continue; files++;
  for (const [k, s] of Object.entries(X(id))) {
    const [c, v] = k.split(':').map(Number); if (!has(id, c, v)) bad++;
    const list = s.split(' '); if (new Set(list).size !== list.length) dup++;
    for (const x of list) { total++; const r = parseXrefId(x); if (!r || !has(r.book, r.c1, r.v1) || !has(r.book, r.c2, r.v2) || r.v2 < r.v1) bad++; if (r && r.book === id && r.c1 === c && r.v1 <= v && v <= r.v2) self++; }
  }
}
ok(files === 66, `QA-02 66권 파일 ${files}`);
ok(bad === 0, `QA-03 잘못된 장절 ${bad}`);
ok(dup === 0 && self === 0, `QA-04 중복 ${dup} · 자기 연결 ${self}`);
ok(total === meta.stats.kept, `통계 일치 ${total}/${meta.stats.kept}`);
// 장절 체계 차이 3곳은 제외
ok(!Object.keys(X('2CO')).some((k) => k === '13:12' || k === '13:13') && !Object.values(X('ROM')).join(' ').includes('2CO.13.13'), '장절 차이(고후 13:12~) 제외');
// QA-06 범위
const r = parseXrefId('PRO.8.22-24'); ok(r && r.c1 === 8 && r.v1 === 22 && r.v2 === 24, 'QA-06 범위 해석');
ok(parseXrefId('bad') === null && parseXrefId('GEN.1') === null, '형식 오류 거절');
// 요 3:16 기본 관주
const j316 = baseRefsOf(X('JHN'), 3, 16);
ok(j316.length > 5 && j316.some((x) => x.book === 'ROM' && x.c1 === 5 && x.v1 === 8), `요 3:16 관주 ${j316.length} (롬 5:8 포함)`);
// QA-05 출처 통합 · 개인/역관주/연구 합치기
const links = [
  { id: 'L1', from: { book: 'JHN', c1: 3, v1: 16, c2: 3, v2: 16 }, to: [{ book: 'ROM', c1: 5, v1: 8, c2: 5, v2: 8 }, { book: 'GEN', c1: 22, v1: 2, c2: 22, v2: 2 }], reason: '독생자', createdAt: '', updatedAt: '' },
  { id: 'L2', from: { book: 'ISA', c1: 53, v1: 5, c2: 53, v2: 5 }, to: [{ book: 'JHN', c1: 3, v1: 14, c2: 3, v2: 17 }], createdAt: '', updatedAt: '' },
];
const m = mergeXrefs({ book: 'JHN', chapter: 3, verse: 16, base: j316, links, research: [{ noteId: 'N1', refs: [{ book: 'JHN', chapter: 3, verse: 16 }, { book: 'ROM', chapter: 5, verse: 8 }, { book: 'JHN', chapter: 3, verse: 16 }] }] });
const rom = m.find((x) => x.range.book === 'ROM' && x.range.v1 === 8);
ok(rom && rom.kinds.join() === 'personal,research,base' && rom.reason === '독생자' && rom.noteIds[0] === 'N1', `QA-05 출처 통합 ${JSON.stringify(rom)}`);
ok(m[0].kinds[0] === 'personal' && m.filter((x) => x.range.book === 'ROM' && x.range.v1 === 8).length === 1, '개인 관주 먼저 · 한 줄');
const isa = m.find((x) => x.range.book === 'ISA' && x.range.v1 === 5);
ok(isa && isa.kinds.includes('reverse') && isa.linkIds[0] === 'L2', 'QA-14 역관주');
ok(!m.some((x) => x.range.book === 'JHN' && x.range.c1 === 3 && x.range.v1 === 16 && x.range.v2 === 16), '자기 자신 제외');
const counts = chapterCounts({ book: 'JHN', chapter: 3, verses: [14, 15, 16, 99], refs: X('JHN'), links });
ok(counts.get(16) === m.length - 0 || counts.get(16) === mergeXrefs({ book: 'JHN', chapter: 3, verse: 16, base: j316, links }).length, '장 개수');
ok(!counts.has(99), '없는 절은 0');
// QA-30 조회 성능
const t0 = performance.now(); const all = X('PSA'); const t1 = performance.now();
let n = 0; for (let c = 1; c <= 150; c++) for (let v = 1; v <= 30; v++) n += baseRefsOf(all, c, v).length;
const t2 = performance.now();
console.log(`  성능: 시편 색인 읽기 ${(t1 - t0).toFixed(1)}ms · 4500 절 조회 ${(t2 - t1).toFixed(1)}ms (${n} 관주) · 전체 ${(meta.stats.bytes / 1e6).toFixed(2)}MB`);
ok(t2 - t1 < 500, 'QA-30 조회 성능');
console.log(`cross-refs: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
