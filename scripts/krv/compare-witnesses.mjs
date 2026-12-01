#!/usr/bin/env node
/**
 * 개역한글 기준 본문을 독립 대조본과 비교해 ‘원문 대조 목록’을 만든다.
 * 기준 본문은 절대 고치지 않는다. 결과는 사람이 공인 본문과 대조할 목록이다.
 *
 *   node scripts/krv/compare-witnesses.mjs --a <KorRV.json> --c <@scoynim/bible 의 bible 폴더>
 *
 * 대조본은 저장소에 포함하지 않는다 (data-src/krv/SOURCE.md 의 받는 방법 참고).
 * 출력: docs/krv/proofreading-list.json, docs/krv/proofreading-list.tsv,
 *       docs/krv/WITNESS-COMPARISON.md, data-src/krv/psalm-superscriptions.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { BOOKS } from '../books.mjs';
import { ROOT, SUPERSCRIPTIONS_FILE, diffChars, key, loadBase, loadScoynim, loadScrollmapper, nfc, skel } from './lib.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []));
if (!args.a || !args.c) {
  console.error('사용: --a <KorRV.json> --c <scoynim bible 폴더>');
  process.exit(1);
}
const { verses: B } = loadBase();
const A = loadScrollmapper(args.a);
const C = loadScoynim(args.c);
const order = [...B.keys()];
const bookName = Object.fromEntries(BOOKS.map((b) => [b.id, b.name]));
const human = (k) => { const [b, cv] = k.split(' '); return `${bookName[b]} ${cv}`; };

// ── 1. 시편 표제: 기준 본문에는 없다. A·C 가 글자까지 일치하는 것만 채택 ─────────
const supers = {};
const superRejected = [];
for (let ch = 1; ch <= 150; ch++) {
  const c1 = nfc(C.get(key('PSA', ch, 1)));
  const m = /^\[([^\]]+)\]\s*(.*)$/.exec(c1);
  if (!m) continue;
  const title = nfc(m[1]);
  const a1 = nfc(A.get(key('PSA', ch, 1)));
  const b1 = nfc(B.get(key('PSA', ch, 1)));
  const aHasTitle = skel(a1).startsWith(skel(title));
  const baseLacks = !skel(b1).startsWith(skel(title));
  if (aHasTitle && baseLacks) supers[ch] = title;
  else superRejected.push({ psalm: ch, title, reason: !aHasTitle ? 'A 와 불일치' : '기준 본문에 이미 있음' });
}

// ── 2. 절 구성(versification) ─────────────────────────────────────────────
const missingInBase = [...new Set([...A.keys(), ...C.keys()])].filter((k) => !B.has(k) && (nfc(A.get(k)) || nfc(C.get(k))));
const extraInBase = order.filter((k) => !A.has(k) && !C.has(k));

// ── 3. 본문 비교 ───────────────────────────────────────────────────────────
const isSuperPrefix = (k, s) => { const [b, cv] = k.split(' '); const [ch, v] = cv.split(':'); return b === 'PSA' && v === '1' && supers[ch] ? s.replace(/^\[[^\]]+\]\s*/, '') : s; };
const patternFreq = new Map();
const perVerse = new Map();
for (const k of order) {
  if (!C.has(k)) continue;
  const b = skel(B.get(k)), c = skel(isSuperPrefix(k, C.get(k)));
  if (b === c) continue;
  const ops = diffChars(b, c).filter((o) => o.op !== 'equal');
  perVerse.set(k, ops);
  for (const p of new Set(ops.map((o) => `${o.a}→${o.b}`))) patternFreq.set(p, (patternFreq.get(p) ?? 0) + 1);
}
function kindOf(bText, ops, big) {
  if (/포함되어 있음/.test(bText)) return '절 병합 표기';
  if (!big) return '한 글자 차이(드문 형태)';
  const net = ops.reduce((n, o) => n + o.b.length - o.a.length, 0);
  return net >= 2 ? '기준본에 글자 적음(누락 의심)' : net <= -2 ? '기준본에 글자 많음' : '어구 차이';
}
const stats = { identical: 0, spacingOrPunctOnly: 0, orthographic: 0, tier2: 0, tier1: 0 };
const list = [];
for (const k of order) {
  const bText = nfc(B.get(k));
  if (C.has(k) && nfc(isSuperPrefix(k, C.get(k))) === bText) { stats.identical++; continue; }
  if (!C.has(k)) continue;
  const ops = perVerse.get(k);
  if (!ops) { stats.spacingOrPunctOnly++; continue; }
  const big = ops.some((o) => Math.abs(o.a.length - o.b.length) >= 2 || (o.op !== 'replace' && (o.a.length || o.b.length) >= 2));
  const rare = ops.some((o) => (patternFreq.get(`${o.a}→${o.b}`) ?? 0) < 3);
  if (!big && !rare) { stats.orthographic++; continue; }
  const tier = big ? 1 : 2;
  stats[tier === 1 ? 'tier1' : 'tier2']++;
  const aText = nfc(A.get(k));
  list.push({
    ref: k,
    name: human(k),
    priority: tier,
    kind: kindOf(bText, ops, big),
    witnessesAgree: skel(aText) === skel(isSuperPrefix(k, C.get(k))),
    base: bText,
    witnessA: aText,
    witnessC: nfc(isSuperPrefix(k, C.get(k))),
    diff: ops.map((o) => `${o.a || '∅'} → ${o.b || '∅'}`).slice(0, 6),
  });
}
// 절 병합 표기는 대조본 C 와 같아도 반드시 확인 목록에 넣는다
for (const k of order) {
  const t = nfc(B.get(k));
  if (/포함되어 있음/.test(t) && !list.find((x) => x.ref === k)) list.push({ ref: k, name: human(k), priority: 1, kind: '절 병합 표기', witnessesAgree: null, base: t, witnessA: nfc(A.get(k)), witnessC: nfc(C.get(k)), diff: [] });
}
list.sort((x, y) => order.indexOf(x.ref) - order.indexOf(y.ref));

// ── 출력 ──────────────────────────────────────────────────────────────────
const outDir = path.join(ROOT, 'docs/krv');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  SUPERSCRIPTIONS_FILE,
  JSON.stringify({ note: '시편 표제. 기준 본문(ko_krv.json)에 빠져 있어, 대조본 A(scrollmapper KorRV)와 C(@scoynim/bible)가 글자까지 일치하는 것만 채택함. 공인 본문 대조 필요.', count: Object.keys(supers).length, superscriptions: supers, rejected: superRejected }, null, 2),
);
fs.writeFileSync(path.join(outDir, 'proofreading-list.json'), JSON.stringify(list, null, 2));
const tsv = ['우선순위\t구절\t유형\t대조본 A·C 일치\t기준 본문\t대조본 A\t대조본 C\t차이']
  .concat(list.map((x) => [x.priority, x.name, x.kind, x.witnessesAgree === null ? '' : x.witnessesAgree ? '예' : '아니오', x.base, x.witnessA, x.witnessC, x.diff.join(' / ')].join('\t')))
  .join('\n');
fs.writeFileSync(path.join(outDir, 'proofreading-list.tsv'), tsv);
const byKind = list.reduce((m, x) => ((m[x.kind] = (m[x.kind] ?? 0) + 1), m), {});
const topPatterns = [...patternFreq].sort((a, b) => b[1] - a[1]).slice(0, 25);
fs.writeFileSync(
  path.join(outDir, 'WITNESS-COMPARISON.md'),
  `# 개역한글 기준 본문 대조 보고서

생성: ${new Date().toISOString().slice(0, 10)} · \`node scripts/krv/compare-witnesses.mjs\`

기준 본문은 **수정하지 않았다.** 이 보고서는 공인 본문(대한성서공회 개역한글판)과 사람이 대조해야 할 구절을 고르기 위한 것이다.

## 비교한 본문

| | 본문 | 성격 |
|---|---|---|
| 기준 | thiagobodruk/bible \`ko_krv.json\` | 1961 맞춤법(…할찌니, 세째, 일군, 파숫군), ‘세례’, ‘(없음)’ 표기 보존. 시편 표제 없음 |
| A | scrollmapper/bible_databases \`KorRV\` (CrossWire SWORD) | 현대 맞춤법으로 바뀜, **‘세례’가 ‘침례’로 바뀐 교단 수정본** (88곳), ‘(없음)’ 삭제 → 기준 본문으로 부적합 |
| C | npm \`@scoynim/bible\` 0.1.1 의 한국어 | 현대 맞춤법, 출처·라이선스 표기 없음 → 대조용으로만 사용, 배포하지 않음 |

A 와 C 는 맞춤법 계열이 같아(서로 다른 절 ${''}327개) 완전히 독립된 증거가 아니다. 따라서 **다수결로 기준 본문을 고치지 않는다.**
예: 출 8:21 은 기준 본문에 어구가 빠져 있고, 출 25:35 는 반대로 A·C 에 어구가 빠져 있다.

## 결과 (기준 본문 ${order.length.toLocaleString()}절 기준, 대조본 C 와 비교)

| 구분 | 절 수 |
|---|---:|
| 글자까지 같음 | ${stats.identical.toLocaleString()} |
| 띄어쓰기·문장부호만 다름 | ${stats.spacingOrPunctOnly.toLocaleString()} |
| 체계적 맞춤법 차이만 있음 (찌/지, 쌔/새, 세째/셋째 …) | ${stats.orthographic.toLocaleString()} |
| **2순위** — 한 글자 차이, 드문 형태 (오탈자 가능) | ${stats.tier2.toLocaleString()} |
| **1순위** — 두 글자 이상 차이 (누락·추가·절 경계 의심) | ${stats.tier1.toLocaleString()} |

확인 목록 ${list.length.toLocaleString()}개 — 유형별: ${Object.entries(byKind).map(([k, v]) => `${k} ${v}`).join(', ')}

전체 목록: [proofreading-list.tsv](proofreading-list.tsv) (스프레드시트로 열림) · [proofreading-list.json](proofreading-list.json)

## 절 구성

- 기준 본문에만 있는 절: ${extraInBase.map(human).join(', ') || '없음'}
- 대조본에는 있는데 기준 본문에 없는 절(내용 있는 것): ${missingInBase.map(human).join(', ') || '없음'}

## 시편 표제

기준 본문에는 시편 표제가 하나도 없다. A·C 가 글자까지 일치하는 **${Object.keys(supers).length}편**의 표제를 \`data-src/krv/psalm-superscriptions.json\` 으로 따로 보관하고, 앱에서는 1절 위에 작은 글씨로 표시한다 (절 본문에는 섞지 않음).
채택하지 않은 표제: ${superRejected.length}편${superRejected.length ? ` (${superRejected.map((r) => `${r.psalm}편: ${r.reason}`).join(', ')})` : ''}

## 가장 흔한 체계적 차이 (기준 → 대조본 C)

${topPatterns.map(([p, n]) => `- \`${p}\` ${n}회`).join('\n')}
`,
);
console.log(`시편 표제 ${Object.keys(supers).length}편 채택, ${superRejected.length}편 보류`);
console.log('통계', stats);
console.log(`확인 목록 ${list.length}개`, byKind);
console.log('절 구성: 기준에만', extraInBase, '/ 기준에 없음', missingInBase);
