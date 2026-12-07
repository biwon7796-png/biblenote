/**
 * 공개 관주 자료 → 앱용 책별 관주 색인 (BN-PCR-001 Phase 1)
 *
 * 원본: CrossReferences.org — github.com/CrossReferences-org/bible-cross-references (CC BY 4.0)
 *       tsv/crossreferences_kjv.tsv (KJV 장절 체계 · 구절 단위 연결만 쓴다. 영어 기준 문구(anchor)는 쓰지 않는다)
 * 개역한글(krv)은 KJV 장절 체계를 따르므로 장절 번호를 그대로 대응시키되, 앱의 성경 본문(public/bible/krv)에
 * 실제로 있는 절인지 하나하나 확인한다. 없는 절을 가리키는 관주는 넣지 않고 검토 목록으로 따로 남긴다.
 *
 * 사용: node scripts/build-xrefs.mjs <bible-cross-references 저장소 경로> <커밋 해시>
 * 결과: public/xrefs/<BOOK>.json (책별 지연 로딩) · public/xrefs/meta.json (출처·라이선스·개수) · data-src/xrefs/excluded.tsv
 */
import fs from 'node:fs';
import path from 'node:path';

const [repo, commit = 'unknown'] = process.argv.slice(2);
if (!repo) throw new Error('사용: node scripts/build-xrefs.mjs <저장소 경로> <커밋>');
const ROOT = path.resolve(import.meta.dirname, '..');
const KRV = path.join(ROOT, 'public/bible/krv');
const OUT = path.join(ROOT, 'public/xrefs');
const index = JSON.parse(fs.readFileSync(path.join(KRV, 'index.json'), 'utf8'));
const IDS = index.books.map((b) => b.id);
// KJV 약칭(원본 TSV) — 정경 순서. 앱 책 ID 와 순서대로 짝짓는다
const KJV = ['Gen', 'Exod', 'Lev', 'Num', 'Deut', 'Josh', 'Judg', 'Ruth', '1 Sam', '2 Sam', '1 Kgs', '2 Kgs', '1 Chr', '2 Chr', 'Ezra', 'Neh', 'Esth', 'Job', 'Ps', 'Prov', 'Eccl', 'Song', 'Isa', 'Jer', 'Lam', 'Ezek', 'Dan', 'Hos', 'Joel', 'Amos', 'Obad', 'Jonah', 'Mic', 'Nah', 'Hab', 'Zeph', 'Hag', 'Zech', 'Mal', 'Matt', 'Mark', 'Luke', 'John', 'Acts', 'Rom', '1 Cor', '2 Cor', 'Gal', 'Eph', 'Phil', 'Col', '1 Thess', '2 Thess', '1 Tim', '2 Tim', 'Titus', 'Phlm', 'Heb', 'Jas', '1 Pet', '2 Pet', '1 John', '2 John', '3 John', 'Jude', 'Rev'];
if (IDS.length !== 66 || KJV.length !== 66) throw new Error('66권이 아님');
const BOOK = new Map(KJV.map((k, i) => [k, IDS[i]]));

// 앱 본문에 있는 절 (책 → 장 → 절 집합)
const verses = new Map();
for (const id of IDS) {
  const b = JSON.parse(fs.readFileSync(path.join(KRV, `${id}.json`), 'utf8'));
  verses.set(id, new Map(b.chapters.map((c) => [c.chapter, new Set(c.verses.map((v) => v.v))])));
}
const has = (b, c, v) => !!verses.get(b)?.get(c)?.has(v);
// KJV 와 개역한글의 장절 수가 다른 장 (원본 bible_verses.json 의 KJV 절과 앱 본문을 대조해 찾은 3곳).
// 갈라지는 절부터는 번호가 같아도 내용이 같다고 보장할 수 없으므로 관주에서 빼고 검토 목록으로 둔다.
const UNCERTAIN = { 'SNG:6': 13, '2CO:13': 12, '3JN:1': 14 };
const uncertain = (b, c, v) => (UNCERTAIN[`${b}:${c}`] ?? Infinity) <= v;

const stats = { versificationReview: 0, sourceRows: 0, sourceRefs: 0, expanded: 0, kept: 0, duplicates: 0, selfRefs: 0, excludedSource: 0, excludedTarget: 0, unknownBook: 0, sourceVerses: 0 };
const excluded = [];
const byBook = new Map(IDS.map((id) => [id, new Map()]));
const TOKEN = /^((?:[1-3] )?[A-Za-z]+) (\d+):(.+)$/;
const lines = fs.readFileSync(path.join(repo, 'tsv/crossreferences_kjv.tsv'), 'utf8').split('\n');
for (const line of lines.slice(1)) {
  if (!line.trim()) continue;
  const [bk, ch, vs, , refs] = line.split('\t');
  stats.sourceRows++;
  const b = BOOK.get(bk);
  const c = +ch;
  const v = +vs;
  const list = (refs ?? '').split('|').filter(Boolean);
  stats.sourceRefs += list.length;
  if (!b) { stats.unknownBook += list.length; excluded.push([`${bk} ${ch}:${vs}`, refs, '알 수 없는 책']); continue; }
  if (!has(b, c, v)) { stats.excludedSource += list.length; excluded.push([`${bk} ${ch}:${vs}`, refs, '기준 절이 개역한글 본문에 없음']); continue; }
  if (uncertain(b, c, v)) { stats.versificationReview += list.length; excluded.push([`${bk} ${ch}:${vs}`, refs, '장절 체계 차이 — 검토 필요']); continue; }
  const key = `${c}:${v}`;
  const book = byBook.get(b);
  if (!book.has(key)) book.set(key, []);
  const out = book.get(key);
  for (const r of list) {
    const m = TOKEN.exec(r);
    const tb = m && BOOK.get(m[1]);
    if (!tb) { stats.unknownBook++; excluded.push([`${bk} ${ch}:${vs}`, r, '형식/책 인식 실패']); continue; }
    const tc = +m[2];
    for (const part of m[3].split(',')) {
      stats.expanded++;
      const [a, z] = part.split('-').map(Number);
      const end = z ?? a;
      if (!(a > 0) || !(end >= a) || !has(tb, tc, a) || !has(tb, tc, end)) { stats.excludedTarget++; excluded.push([`${bk} ${ch}:${vs}`, `${m[1]} ${tc}:${part}`, '대상 절이 개역한글 본문에 없음']); continue; }
      if (uncertain(tb, tc, end)) { stats.versificationReview++; excluded.push([`${bk} ${ch}:${vs}`, `${m[1]} ${tc}:${part}`, '장절 체계 차이 — 검토 필요']); continue; }
      if (tb === b && tc === c && a <= v && v <= end) { stats.selfRefs++; continue; }
      const id = `${tb}.${tc}.${a}${end !== a ? `-${end}` : ''}`;
      if (out.includes(id)) { stats.duplicates++; continue; }
      out.push(id);
      stats.kept++;
    }
  }
}
fs.mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const [id, m] of byBook) {
  const refs = {};
  for (const [k, v] of m) if (v.length) refs[k] = v.join(' ');
  stats.sourceVerses += Object.keys(refs).length;
  const s = JSON.stringify({ v: 1, book: id, refs });
  bytes += s.length;
  fs.writeFileSync(path.join(OUT, `${id}.json`), s);
}
const meta = {
  v: 1,
  name: 'CrossReferences.org 관주',
  source: 'https://github.com/CrossReferences-org/bible-cross-references',
  file: 'tsv/crossreferences_kjv.tsv',
  commit,
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: '관주 자료: CrossReferences.org (Treasury of Scripture Knowledge 기반) · CC BY 4.0 · 구절 단위 연결만 가져와 개역한글 장절에 맞춰 검증·중복 제거했습니다.',
  changes: '영어 기준 문구 제외 · 구절 단위 연결만 사용 · 쉼표 목록을 개별 연결로 분리 · 같은 기준 절의 중복 연결 제거 · 자기 자신 연결 제거 · 개역한글 본문에 없는 절 제외',
  versification: 'KJV — 개역한글과 장절 수가 다른 3곳(아 6:13~ · 고후 13:12~ · 요삼 1:14~)은 검토 대상으로 제외, 나머지는 절 존재 검증',
  generatedAt: new Date().toISOString(),
  stats: { ...stats, bytes },
};
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta, null, 1));
fs.mkdirSync(path.join(ROOT, 'data-src/xrefs'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'data-src/xrefs/excluded.tsv'), ['source\treference\treason', ...excluded.map((r) => r.join('\t'))].join('\n') + '\n');
console.log(JSON.stringify(meta.stats));
