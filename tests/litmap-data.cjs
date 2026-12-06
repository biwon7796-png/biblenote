/* 성경문학지도 대제목·소제목 로컬 데이터 전수 검사 (브라우저 없음)
 * 사용: node tests/litmap-data.cjs
 *       LITMAP_SOURCE=<malsum-forest-site>/bible-literary-map/reader.html node tests/litmap-data.cjs   ← 원천 전수 대조까지
 * 검사: 66권 · ID 유일 · 장절 범위(개역한글 절 수) · 거시 구획/세부 단락 누락·중복 · 계층(단락 ⊂ 구획) ·
 *       장을 넘는 단위 · 제목 원문 보존 · 원천 해시
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/litmap/headings.json'), 'utf8'));
const results = [];
function check(name, fn) {
  try {
    const d = fn();
    results.push(true);
    console.log(`  ✓ ${name}${d ? ` — ${d}` : ''}`);
  } catch (e) {
    results.push(false);
    console.log(`  ✗ ${name} — ${e.message}`);
  }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

// 원천에 있는 그대로 둔 빈 자리 (제목을 지어내지 않는다): 시편 72:20 — 72편 단락이 72:1–19 로 끝나고 73편 단락이 73:1 에서 시작
const KNOWN_GAPS = ['PSA 72:20'];

const codes = Object.keys(data.books);
const krv = {};
for (const c of codes) {
  const b = JSON.parse(fs.readFileSync(path.join(ROOT, `public/bible/krv/${c}.json`), 'utf8'));
  krv[c] = Object.fromEntries(b.chapters.map((ch) => [ch.chapter, ch.verses.map((v) => v.v)]));
}
const last = (c, ch) => Math.max(...krv[c][ch]);
const has = (c, ch, v) => !!krv[c][ch] && krv[c][ch].includes(v);
const k = (ch, v) => ch * 1000 + v;
/** 거시 구획의 null 절 = 장 단위 경계: 시작은 그 장 1절, 끝은 그 장 마지막 절 */
const mStart = (m) => [m[2], m[3] ?? 1];
const mEnd = (c, m) => [m[4], m[5] ?? last(c, m[4])];
/** 다음 절 (장 끝이면 다음 장 1절) */
function next(c, ch, v) {
  const vs = krv[c][ch];
  const i = vs.indexOf(v);
  return i < vs.length - 1 ? [ch, vs[i + 1]] : [ch + 1, krv[c][ch + 1]?.[0] ?? 1];
}
/** 구간 목록이 책 전체를 빈틈·겹침 없이 덮는지 — 빈 자리는 'BOOK ch:v' 목록으로 */
function coverage(c, spans) {
  const gaps = [], overlaps = [];
  const chs = Object.keys(krv[c]).map(Number).sort((a, b) => a - b);
  let exp = [chs[0], krv[c][chs[0]][0]];
  for (const [id, s, e] of spans) {
    if (k(...s) > k(...exp)) {
      // 빈 절 하나하나
      let cur = exp;
      while (k(...cur) < k(...s)) { gaps.push(`${c} ${cur[0]}:${cur[1]}`); cur = next(c, ...cur); }
    } else if (k(...s) < k(...exp)) overlaps.push(`${id} @ ${s.join(':')}`);
    if (k(...e) >= k(...exp) || k(...s) >= k(...exp)) exp = next(c, ...e);
  }
  const endCh = chs[chs.length - 1];
  if (k(...exp) <= k(endCh, last(c, endCh))) {
    let cur = exp;
    while (k(...cur) <= k(endCh, last(c, endCh))) { gaps.push(`${c} ${cur[0]}:${cur[1]}`); cur = next(c, ...cur); }
  }
  return { gaps, overlaps };
}

console.log(`성경문학지도 데이터 — ${data.source.passageVersion} · sha256 ${data.source.fileSha256.slice(0, 12)}…`);

check('66권 · 정경 순서 · 개역한글 책과 일치', () => {
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/bible/krv/index.json'), 'utf8'));
  const order = (idx.books ?? idx.testaments?.flatMap((t) => t.books) ?? []).map((b) => b.id ?? b.book);
  assert(codes.length === 66, `책 ${codes.length}`);
  if (order.length) assert(order.join() === codes.join(), '정경 순서 다름');
  for (const c of codes) assert(data.books[c].m.length > 0 && data.books[c].p.length > 0, `${c} 비어 있음`);
  return `대제목 ${data.counts.macros} · 소제목 ${data.counts.passages}`;
});

check('ID 유일 · 제목 비어 있지 않음 · 개수 일치', () => {
  const ids = new Set();
  let m = 0, p = 0;
  for (const c of codes) for (const u of [...data.books[c].m, ...data.books[c].p]) {
    assert(!ids.has(u[0]), `중복 ID ${u[0]}`);
    ids.add(u[0]);
    assert(typeof u[1] === 'string' && u[1].trim() === u[1] && u[1].length > 0, `${u[0]} 제목 이상`);
  }
  for (const c of codes) { m += data.books[c].m.length; p += data.books[c].p.length; }
  assert(m === data.counts.macros && p === data.counts.passages, '개수 불일치');
  return `${ids.size}개`;
});

check('장·절 범위 유효 (개역한글 절 수 기준)', () => {
  let n = 0;
  for (const c of codes) {
    for (const m of data.books[c].m) {
      const s = mStart(m), e = mEnd(c, m);
      assert(has(c, ...s) && has(c, ...e) && k(...s) <= k(...e), `${m[0]} ${s} – ${e}`);
      n++;
    }
    for (const p of data.books[c].p) {
      assert(has(c, p[2], p[3]) && has(c, p[4], p[5]) && k(p[2], p[3]) <= k(p[4], p[5]), `${p[0]}`);
      n++;
    }
  }
  return `${n}개 단위`;
});

check('대제목(거시 구획) — 66권 전체 누락·중복 없음', () => {
  const bad = [];
  for (const c of codes) {
    const r = coverage(c, data.books[c].m.map((m) => [m[0], mStart(m), mEnd(c, m)]));
    bad.push(...r.gaps.map((g) => `빈 절 ${g}`), ...r.overlaps.map((o) => `겹침 ${o}`));
  }
  assert(!bad.length, bad.slice(0, 8).join(', '));
});

check('소제목(세부 단락) — 누락·중복 없음 (원천의 빈 자리만 그대로)', () => {
  const gaps = [], ov = [];
  for (const c of codes) {
    const r = coverage(c, data.books[c].p.map((p) => [p[0], [p[2], p[3]], [p[4], p[5]]]));
    gaps.push(...r.gaps); ov.push(...r.overlaps);
  }
  assert(!ov.length, `겹침 ${ov.slice(0, 5)}`);
  assert(gaps.join() === KNOWN_GAPS.join(), `빈 절 ${gaps.slice(0, 8)}`);
  return `원천 빈 자리 ${gaps.join(', ')} (제목 만들지 않음)`;
});

check('계층 — 모든 소제목이 자기 대제목 구획 안 · 구획 첫 단락이 구획 시작 절에서 시작', () => {
  let n = 0;
  const offStart = [];
  for (const c of codes) {
    const { m: ms, p: ps } = data.books[c];
    for (const p of ps) {
      const m = ms[p[6]];
      assert(m, `${p[0]} 구획 없음`);
      assert(k(...mStart(m)) <= k(p[2], p[3]) && k(p[4], p[5]) <= k(...mEnd(c, m)), `${p[0]} ⊄ ${m[0]}`);
      n++;
    }
    ms.forEach((m, i) => {
      const first = ps.find((p) => p[6] === i);
      assert(first, `${m[0]} 단락 없음`);
      if (k(first[2], first[3]) !== k(...mStart(m))) offStart.push(`${m[0]}≠${first[0]}`);
    });
  }
  assert(!offStart.length, offStart.slice(0, 5).join(', '));
  return `${n}개 단락 · 구획 ${data.counts.macros}개`;
});

check('장을 넘는 문학 단위 — 원래 경계 그대로 (시작 절에만 제목)', () => {
  let mc = 0, pc = 0;
  for (const c of codes) {
    mc += data.books[c].m.filter((m) => m[2] !== m[4]).length;
    pc += data.books[c].p.filter((p) => p[2] !== p[4]).length;
  }
  assert(mc > 0 && pc > 0, '장을 넘는 단위 없음');
  // 예: 창세기 1:26–2:3 은 2장 1절에 새 제목이 생기지 않아야 한다 (화면 시험에서 확인)
  const gen = data.books.GEN.p.find((p) => p[2] === 1 && p[4] === 2);
  assert(gen && gen[3] === 26 && gen[5] === 3, '창 1:26–2:3 경계');
  return `대제목 ${mc} · 소제목 ${pc}개가 장을 넘음`;
});

check('제목에 작업 표식(HOLD · VERIFY · TODO · 미작성) 없음', () => {
  for (const c of codes) for (const u of [...data.books[c].m, ...data.books[c].p]) assert(!/HOLD|VERIFY|TODO|DRAFT|미작성/.test(u[1]), `${u[0]} ${u[1]}`);
});

check('출처 표기 문구', () => {
  assert(data.attribution === '본문의 문학 단위 구분과 대제목·소제목은 『말씀의 숲 성경문학지도』의 연구 성과를 바탕으로 제공합니다.', '출처 문구');
  assert(data.support === '연구 지원: Jude Lee OS', '연구 지원');
});

check('기존 탐구 메뉴(links.json litmap)의 거시 구획과 같음', () => {
  const links = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/explore/links.json'), 'utf8'));
  const all = Object.values(data.books).flatMap((b) => b.m);
  const byId = Object.fromEntries(all.map((m) => [m[0], m]));
  let n = 0;
  for (const x of links.litmap.filter((x) => x.id.includes('-M'))) {
    const m = byId[x.id];
    assert(m && m[1] === x.t && m[2] === x.c1 && m[3] === x.v1 && m[4] === x.c2 && m[5] === x.v2, `${x.id}`);
    n++;
  }
  assert(n === all.length, `${n} ≠ ${all.length}`);
  return `${n}개`;
});

const SRC = process.env.LITMAP_SOURCE;
if (SRC) {
  check('원천 reader.html 전수 대조 — 해시 · 제목 원문 · 경계 · 계층', () => {
    const buf = fs.readFileSync(SRC);
    assert(crypto.createHash('sha256').update(buf).digest('hex') === data.source.fileSha256, '원천 파일 해시 다름');
    const t = buf.toString('utf8');
    const blk = (id) => JSON.parse(t.match(new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`))[1]);
    const map = blk('data-map'), pas = blk('data-passages');
    const code = Object.fromEntries(map.books.map((b, i) => [b.book_id, codes[i]]));
    const mine = new Map();
    for (const c of codes) {
      for (const m of data.books[c].m) mine.set(m[0], { c, t: m[1], r: [m[2], m[3], m[4], m[5]] });
      for (const p of data.books[c].p) mine.set(p[0], { c, t: p[1], r: [p[2], p[3], p[4], p[5]], macro: data.books[c].m[p[6]][0] });
    }
    let n = 0;
    const macros = map.units.filter((u) => u.level === 'MACRO');
    for (const u of macros) {
      const x = mine.get(u.unit_id);
      assert(x && x.c === code[u.book_id] && x.t === u.display_title, `${u.unit_id} 제목`);
      assert(x.r.join() === [u.start_ref.chapter, u.start_ref.verse, u.end_ref.chapter, u.end_ref.verse].join(), `${u.unit_id} 경계`);
      n++;
    }
    for (const p of pas.passages) {
      const x = mine.get(p.passage_id);
      assert(x && x.c === code[p.book_id] && x.t === p.title, `${p.passage_id} 제목`);
      assert(x.r.join() === [p.start_ref.chapter, p.start_ref.verse, p.end_ref.chapter, p.end_ref.verse].join(), `${p.passage_id} 경계`);
      assert(x.macro === p.macro_ids[0], `${p.passage_id} 계층`);
      n++;
    }
    assert(n === mine.size, `원천 ${n} · 로컬 ${mine.size}`);
    return `${macros.length} + ${pas.passages.length} = ${n}개 일치`;
  });
} else console.log('  · 원천 대조 생략 (LITMAP_SOURCE 없음)');

const ok = results.filter(Boolean).length;
console.log(`\n${ok}/${results.length} 통과`);
process.exit(ok === results.length ? 0 : 1);
