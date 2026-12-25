#!/usr/bin/env node
// 원어 성경 본문 빌드 — OSHB(구약) · STEPBible TAGNT(신약) → public/original/
//
// 쓰임:  node tools/original/build-original.mjs --judebible <JUDEBIBLE-context 경로> --tagnt <TAGNT 폴더> [--morphhb <morphhb 경로>]
//
// - 구약: JudeBible 에 이미 검증·보존된 OSHB v.2.2 빌드(data/original-language)와 개역한글 장절 대응표를 그대로 재사용한다.
//         (빌드 매니페스트의 파일 SHA-256 을 먼저 대조하고, --morphhb 가 있으면 원본 XML 과 낱말 단위로 대조한다.)
// - 신약: TAGNT 원본 파일을 읽어, THGNT(Tyn) 판에 있는 낱말만 읽기 본문으로 쓴다. NRSV 절 번호 그대로 잇고,
//         KJV 절 표시([..])가 붙은 곳(절 경계가 판마다 다른 곳)은 개역한글 경계를 확인할 수 없어 잇지 않는다.
// - 개역한글 절 구성과 맞지 않는 절은 연결하지 않고 holds 에 남긴다. 자동으로 나누거나 합치지 않는다.
// - 영어 · 스페인어 뜻풀이와 JudeBible 의 한국어 뜻 연결은 싣지 않는다 (본문 · 원형 · 형태 분석 · Strong 번호만).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const JB = arg('--judebible'), TAGNT = arg('--tagnt'), MORPHHB = arg('--morphhb');
if (!JB || !TAGNT) { console.error('--judebible 과 --tagnt 경로가 필요합니다'); process.exit(2); }
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const OUT = path.join(ROOT, 'public/original');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (dir) => { try { const h = fs.readFileSync(path.join(dir, '.git/HEAD'), 'utf8').trim(); if (!h.startsWith('ref:')) return h; const ref = h.slice(5); const p = path.join(dir, '.git', ref); if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8').trim(); const packed = fs.readFileSync(path.join(dir, '.git/packed-refs'), 'utf8'); return (packed.split('\n').find((l) => l.endsWith(' ' + ref)) || '').split(' ')[0]; } catch { return ''; } };

const OT = ['GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA', '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO', 'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO', 'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL'];
const NT = ['MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV'];

// ── 개역한글 절 구성 (BibleNote 자체 본문)
const krv = {};
for (const b of [...OT, ...NT]) {
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/bible/krv', b + '.json'), 'utf8'));
  krv[b] = new Map(j.chapters.map((c) => [c.chapter, new Set(c.verses.map((v) => v.v))]));
}
// 개역한글이 스스로 밝힌 합침: '(N절에 포함되어 있음)' — 그 절의 본문은 N절 안에 있다
const krvIn = {}; // book → Map(placeholderKey → targetKey)
for (const b of [...OT, ...NT]) {
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/bible/krv', b + '.json'), 'utf8'));
  for (const c of j.chapters) for (const v of c.verses) { const m = /^\((\d+)절에 포함되어 있음\)$/.exec(v.t.trim()); if (m) (krvIn[b] ||= new Map()).set(`${c.chapter}:${v.v}`, `${c.chapter}:${m[1]}`); }
}
const inTargets = (b) => { const t = new Map(); for (const [p, k] of krvIn[b] || []) { const [c, v] = p.split(':').map(Number); t.set(k, Math.max(t.get(k) ? +t.get(k).split(':')[1] : 0, v) && `${c}:${Math.max(t.get(k) ? +t.get(k).split(':')[1] : 0, v)}`); } return t; };
const span = (k, last) => { const [c, a] = k.split(':').map(Number); const b = +last.split(':')[1]; const out = []; for (let v = a; v <= b; v++) out.push(`${c}:${v}`); return out; };
const krvKeys = (b) => [...krv[b]].flatMap(([c, vs]) => [...vs].map((v) => `${c}:${v}`));

// ── JudeBible 원어 빌드 읽기 (window.* 에 싣는 생성 파일)
const OLD = path.join(JB, 'data/original-language');
const win = {}; const ctx = vm.createContext({ window: win });
const load = (f) => vm.runInContext(fs.readFileSync(path.join(OLD, f), 'utf8'), ctx, { filename: f });
load('manifest.js'); load('reference-map.js'); load('hebrew/dict.js');
const MAN = win.BVC_OL_MANIFEST, REF = win.BVC_OL_REFMAP, DICT = win.BVC_OL_DICT.oshb;
const bad = Object.entries(MAN.files).filter(([f, x]) => !fs.existsSync(path.join(OLD, f)) || sha(fs.readFileSync(path.join(OLD, f))) !== x.sha256).map(([f]) => f);
if (bad.length) { console.error('JudeBible 원어 빌드 지문 불일치:', bad); process.exit(1); }

// ── OSHB 원본 XML (선택) — 낱말 대조용
const rawOshb = (book) => {
  if (!MORPHHB) return null;
  const OSIS = { GEN: 'Gen', EXO: 'Exod', LEV: 'Lev', NUM: 'Num', DEU: 'Deut', JOS: 'Josh', JDG: 'Judg', RUT: 'Ruth', '1SA': '1Sam', '2SA': '2Sam', '1KI': '1Kgs', '2KI': '2Kgs', '1CH': '1Chr', '2CH': '2Chr', EZR: 'Ezra', NEH: 'Neh', EST: 'Esth', JOB: 'Job', PSA: 'Ps', PRO: 'Prov', ECC: 'Eccl', SNG: 'Song', ISA: 'Isa', JER: 'Jer', LAM: 'Lam', EZK: 'Ezek', DAN: 'Dan', HOS: 'Hos', JOL: 'Joel', AMO: 'Amos', OBA: 'Obad', JON: 'Jonah', MIC: 'Mic', NAM: 'Nah', HAB: 'Hab', ZEP: 'Zeph', HAG: 'Hag', ZEC: 'Zech', MAL: 'Mal' };
  const x = fs.readFileSync(path.join(MORPHHB, 'wlc', OSIS[book] + '.xml'), 'utf8');
  const m = new Map();
  for (const v of x.matchAll(/<verse osisID="[^.]+\.(\d+)\.(\d+)">([\s\S]*?)<\/verse>/g)) {
    // 케레(<rdg type="x-qere">)는 크티브 다음 낱말로 센다 (JudeBible 빌드와 같은 방식). 그 밖의 주석 안 낱말은 뺀다
    const body = v[3].replace(/<note[\s\S]*?<\/note>/g, (n) => (/<rdg type="x-qere">/.test(n) ? [...n.matchAll(/<rdg type="x-qere">([\s\S]*?)<\/rdg>/g)].map((r) => r[1]).join(' ') : ''));
    m.set(`${v[1]}:${v[2]}`, [...body.matchAll(/<w [^>]*>([\s\S]*?)<\/w>/g)].map((w) => w[1].replace(/<[^>]+>/g, '')) /* 큰 글자 · 작은 글자 · 매달린 글자 표시는 글자만 남긴다 */);
  }
  return m;
};

const parseRef = (s) => { const m = /^([a-z0-9]{3})-(\d+):(\d+)(?:\.\.(\d+))?$/.exec(s); if (!m) throw new Error('ref ' + s); const out = []; for (let v = +m[3]; v <= +(m[4] || m[3]); v++) out.push(`${m[2]}:${v}`); return out; };
const refs = (x) => (Array.isArray(x) ? x : [x]).flatMap(parseRef);

const holdsAll = [];
const stats = { oshb: { direct: 0, offset: 0, merge: 0, hold: 0, tokens: 0, aramaic: 0, rawMismatch: 0, rawChecked: 0 }, tagnt: { direct: 0, hold: 0, absent: 0, tokens: 0 } };
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'oshb'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'tagnt'), { recursive: true });
const files = {};
const write = (rel, obj) => { const s = JSON.stringify(obj); fs.writeFileSync(path.join(OUT, rel), s); files[rel] = { sha256: sha(s), bytes: Buffer.byteLength(s) }; };

// ── 구약
for (const B of OT) {
  const b = B.toLowerCase();
  load(`hebrew/${b}.js`);
  const src = win.BVC_OL_BOOK[`oshb:${b}`].v;
  const tok = (k) => (src[k] ? src[k].t.map((t, i) => { const [l, m] = src[k].a[i]; const w = [t[0] + (t[1] || ''), DICT.lemma[l] ?? '', DICT.morph[m] ?? '']; if (t[2]) w.push(t[2].toLowerCase()); return w; }) : null);
  const raw = rawOshb(B);
  if (raw) for (const [k, v] of Object.entries(src)) { stats.oshb.rawChecked++; const a = v.t.map((t) => t[0]).join(' '), r = (raw.get(k) || []).join(' '); if (a !== r) { stats.oshb.rawMismatch++; (stats.oshb.rawDiff ||= []).push(`${B} ${k}`); } }
  const rec = (REF.books[b] && REF.books[b].oshb && REF.books[b].oshb.records) || [];
  const map = new Map(); const hold = new Map();
  for (const r of rec) {
    const K = refs(r.krv), S = refs(r.src || []);
    if (r.status !== 'VERIFIED') { for (const k of K) hold.set(k, r.reason || r.type); continue; }
    if (r.type === 'OFFSET_MAP') { if (K.length !== S.length) { for (const k of K) hold.set(k, 'OFFSET_LENGTH'); continue; } K.forEach((k, i) => map.set(k, { s: [S[i]], t: 'offset' })); continue; }
    if (r.type === 'SPLIT_MERGE_MAP') {
      // 개역한글 한 절 = 원문 여러 절일 때만 합쳐 잇는다. 원문 한 절을 개역한글 여러 절로 나눠야 하면 연결하지 않는다.
      if (K.length === 1) map.set(K[0], { s: S, t: 'merge' }); else for (const k of K) hold.set(k, 'SPLIT_BOUNDARY_UNRESOLVED');
      continue;
    }
    for (const k of K) hold.set(k, r.type);
  }
  const used = new Set();
  for (const r of rec) if (r.status === 'VERIFIED') for (const s of refs(r.src || [])) used.add(s);
  const out = { corpus: 'oshb', book: B, scheme: 'KRV', v: {}, holds: [] };
  const inc = krvIn[B] || new Map(), tgt = inTargets(B);
  for (const k of krvKeys(B)) {
    if (inc.has(k)) { out.holds.push({ ref: k, code: 'KRV_INCLUDED_IN', into: inc.get(k) }); stats.oshb.krvIncluded = (stats.oshb.krvIncluded || 0) + 1; continue; }
    if (tgt.has(k)) {
      const S = span(k, tgt.get(k));
      if (S.some((x) => hold.has(x) || map.has(x) || used.has(x) || !src[x])) { out.holds.push({ ref: k, code: 'KRV_MERGE_WITH_OFFSET' }); stats.oshb.hold++; continue; }
      const w = S.flatMap(tok); stats.oshb.tokens += w.length; stats.oshb.aramaic += w.filter((x) => x[2].startsWith('A')).length;
      out.v[k] = { w, src: S, map: 'krv-merge' }; stats.oshb.merge++; continue;
    }
    if (hold.has(k)) { out.holds.push({ ref: k, code: hold.get(k) }); stats.oshb.hold++; continue; }
    const m = map.get(k);
    const S = m ? m.s : (used.has(k) ? null : [k]);
    if (!S || S.some((s) => !src[s])) { out.holds.push({ ref: k, code: 'NO_SOURCE_VERSE' }); stats.oshb.hold++; continue; }
    const w = S.flatMap(tok);
    stats.oshb.tokens += w.length; stats.oshb.aramaic += w.filter((x) => x[2].startsWith('A')).length;
    out.v[k] = m ? { w, src: S, map: m.t } : { w };
    stats.oshb[m ? (m.t === 'offset' ? 'offset' : 'merge') : 'direct']++;
  }
  for (const h of out.holds) holdsAll.push({ corpus: 'oshb', book: B, ref: h.ref, code: h.code });
  write(`oshb/${B}.json`, out);
}

// ── 신약 (TAGNT)
const REVIEWED = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/original/nt-versification-reviewed.json'), 'utf8')).reviewed;
const tagntFiles = fs.readdirSync(TAGNT).filter((f) => /^TAGNT .*\.txt$/.test(f)).sort();
const inputs = {};
const nt = {}, ntN = {}; // ntN: NRSV 절 번호 기준
for (const f of tagntFiles) {
  const buf = fs.readFileSync(path.join(TAGNT, f)); inputs[f] = sha(buf);
  for (const line of buf.toString('utf8').split('\n')) {
    const m = /^([1-3]?[A-Z][a-z]{1,2})\.(\d+)\.(\d+)(\([^)]*\))?(\[(\d+)\.(\d+)\])?(\{[^}]*\})?#(\d+)=([^\t]+)\t/.exec(line);
    if (!m) continue;
    const c = line.split('\t');
    const B = m[1].toUpperCase();
    if (!NT.includes(B)) continue;
    const eds = (c[5] || '').trim();
    // 읽기 본문: THGNT 에 있는 낱말. 'Tyn»1' · 'Tyn«2' 는 THGNT 에도 있으나 낱말 순서가 다른 곳 (순서는 TAGNT 행 순서를 따르고 표시만 남긴다)
    const tyn = eds.split('+').map((e) => e.trim()).find((e) => e === 'Tyn' || /^Tyn[»«]\d+$/.test(e));
    if (!tyn) continue;
    const ch = m[5] ? +m[6] : +m[2], vs = m[5] ? +m[7] : +m[3];
    const word = c[1].replace(/\s*\([^)]*\)\s*$/, '').trim();
    const [strong, morph] = (c[3] || '').split('=');
    const lemma = (c[4] || '').split('=')[0].trim();
    const key = `${ch}:${vs}`, nkey = `${m[2]}:${m[3]}`;
    const tok = [word, strong || '', morph || '', lemma];
    if (tyn !== 'Tyn') { tok.push('o'); stats.tagnt.orderDiffers = (stats.tagnt.orderDiffers || 0) + 1; }
    ((nt[B] ||= {})[key] ||= { w: [], nrsv: new Set() }).w.push(tok);
    nt[B][key].nrsv.add(nkey);
    (((ntN[B] ||= {})[nkey]) ||= []).push(tok);
    if (m[5]) stats.tagnt.kjvWord = (stats.tagnt.kjvWord || 0) + 1;
  }
}
// 원문에는 있으나 THGNT 에 없는 절 (예: 마 17:21) — 다른 판(TR · Byz)에만 있는 절임을 밝힌다
const absentEds = {};
for (const f of tagntFiles) for (const line of fs.readFileSync(path.join(TAGNT, f), 'utf8').split('\n')) {
  const m = /^([1-3]?[A-Z][a-z]{1,2})\.(\d+)\.(\d+)(\([^)]*\))?(\[(\d+)\.(\d+)\])?(\{[^}]*\})?#\d+=[^\t]+\t/.exec(line); if (!m) continue;
  const B = m[1].toUpperCase(); const key = m[5] ? `${m[6]}:${m[7]}` : `${m[2]}:${m[3]}`;
  const c = line.split('\t'); for (const e of (c[5] || '').trim().split('+')) if (e) ((absentEds[B] ||= {})[key] ||= new Set()).add(e.trim().replace(/[»«]\d+$/, ''));
}
for (const B of NT) {
  const src = nt[B] || {};
  const out = { corpus: 'tagnt', book: B, scheme: 'KRV', v: {}, holds: [], absent: [] };
  const K = new Set(krvKeys(B));
  // KJV 와 NRSV 절 경계가 다른 곳: 개역한글은 둘 중 어느 쪽도 아닐 수 있다 (예: 고후 13:11–13).
  // 낱말이 오간 두 절을 모두 연결하지 않는다.
  // 그 앞뒤 절도 개역한글 경계가 한 절 더 옮겨 있을 수 있으므로 함께 잇지 않는다 (예: 고후 13:11).
  // JudeBible SBLGNT 대응표의 예외 절도 합친다. 직접 대조해 경계를 확인한 절(REVIEWED)만 그 기준으로 잇는다.
  const moved = new Set();
  const near = (k, d) => { const [c, v] = k.split(':').map(Number); return `${c}:${v + d}`; };
  for (const [k, x] of Object.entries(src)) for (const n of x.nrsv) if (n !== k) for (const q of [k, n]) { moved.add(q); moved.add(near(q, -1)); moved.add(near(q, 1)); }
  const jb = (REF.books[B.toLowerCase()] && REF.books[B.toLowerCase()].sbl && REF.books[B.toLowerCase()].sbl.records) || [];
  const jbHold = new Set(jb.filter((r) => r.type !== 'HOLD').flatMap((r) => refs(r.krv)));
  for (const r of REVIEWED.filter((r) => r.book === B)) for (const k of r.refs) moved.add(k);
  const reviewed = new Map(REVIEWED.filter((r) => r.book === B).flatMap((r) => r.refs.map((k) => [k, r])));
  const inc = krvIn[B] || new Map(), tgt = inTargets(B);
  for (const k of K) {
    const x = src[k];
    const rv = reviewed.get(k);
    if (inc.has(k)) { out.holds.push({ ref: k, code: 'KRV_INCLUDED_IN', into: inc.get(k) }); stats.tagnt.krvIncluded = (stats.tagnt.krvIncluded || 0) + 1; continue; }
    if (tgt.has(k) && !rv) {
      const S = span(k, tgt.get(k));
      if (S.some((q) => moved.has(q) || jbHold.has(q) || !src[q])) { out.holds.push({ ref: k, code: 'KRV_MERGE_WITH_BOUNDARY' }); stats.tagnt.hold++; continue; }
      const w = S.flatMap((q) => src[q].w); stats.tagnt.tokens += w.length;
      out.v[k] = { w, src: S, map: 'krv-merge' }; stats.tagnt.merge = (stats.tagnt.merge || 0) + 1; continue;
    }
    if (rv && rv.basis !== 'HOLD') {
      const w = rv.basis === 'NRSV' ? (ntN[B] || {})[k] : x && x.w;
      if (!w) { out.holds.push({ ref: k, code: 'NO_SOURCE_VERSE' }); stats.tagnt.hold++; continue; }
      out.v[k] = { w, map: 'reviewed-' + rv.basis.toLowerCase() }; stats.tagnt.reviewed = (stats.tagnt.reviewed || 0) + 1; stats.tagnt.tokens += w.length; continue;
    }
    if (rv) { out.holds.push({ ref: k, code: 'VERSE_BOUNDARY_REVIEWED_HOLD', note: rv.evidence }); stats.tagnt.hold++; continue; }
    if (moved.has(k) || jbHold.has(k)) { out.holds.push({ ref: k, code: moved.has(k) ? 'VERSE_BOUNDARY_DIFFERS' : 'JUDEBIBLE_EXCEPTION', note: 'KJV · NRSV 절 경계가 다른 곳 또는 그 앞뒤 절 — 개역한글 경계 미확인' }); stats.tagnt.hold++; continue; }
    if (!x) {
      const eds = absentEds[B] && absentEds[B][k];
      if (eds && eds.size && eds.has('NA28')) { out.holds.push({ ref: k, code: 'EDITION_MARK_INCONSISTENT', editions: [...eds].sort() }); stats.tagnt.hold++; }
      else if (eds && eds.size) { out.absent.push({ ref: k, editions: [...eds].sort() }); stats.tagnt.absent++; }
      else { out.holds.push({ ref: k, code: 'NO_SOURCE_VERSE' }); stats.tagnt.hold++; }
      continue;
    }
    const nrsv = [...x.nrsv];
    stats.tagnt.tokens += x.w.length;
    out.v[k] = { w: x.w }; stats.tagnt.direct++;
  }
  // 개역한글에 없는 원문 절 — 어느 개역한글 절에도 잇지 않았으므로 기록만 한다
  const merged = new Set([...tgt].flatMap(([k, l]) => span(k, l)));
  for (const k of Object.keys(src)) if (!K.has(k) && !moved.has(k) && !merged.has(k)) { out.holds.push({ ref: k, code: 'NOT_IN_KRV', words: src[k].w.length }); stats.tagnt.hold++; }
  for (const h of out.holds) holdsAll.push({ corpus: 'tagnt', book: B, ref: h.ref, code: h.code });
  write(`tagnt/${B}.json`, out);
}

const index = {
  format: 'bn-original/1',
  builtBy: 'tools/original/build-original.mjs',
  krvSha256: sha(fs.readFileSync(path.join(ROOT, 'data-src/krv/ko_krv.json'))),
  corpora: {
    oshb: {
      name: 'Open Scriptures Hebrew Bible (OSHB)', languages: ['hbo', 'arc'], testament: 'OT', version: MAN.corpora.oshb.version, commit: MAN.corpora.oshb.commit,
      releaseSha256: MAN.corpora.oshb.release_zip_sha256, source: 'https://github.com/openscriptures/morphhb',
      reusedFrom: { repo: 'biwon7796-png/JUDEBIBLE-context', commit: git(JB), path: 'data/original-language', buildId: MAN.build_id, manifestVerified: true, referenceMap: REF.schema },
      crossCheck: MORPHHB ? { morphhbCommit: git(MORPHHB), versesChecked: stats.oshb.rawChecked, versesDiffering: stats.oshb.rawMismatch } : null,
      text: 'Westminster Leningrad Codex (WLC) — Public Domain', analysis: 'OSHB lemma(Strong) · morphology — CC BY 4.0',
      license: 'CC BY 4.0 (OSHB); WLC text Public Domain',
      attribution: 'Original work of the Open Scriptures Hebrew Bible available at https://github.com/openscriptures/morphhb',
      changes: '개역한글 장절에 맞춰 재배열(JudeBible 검증 대응표), 책별 JSON. 낱말 · 원형 · 형태 표기는 바꾸지 않음.',
      fields: ['surface (형태소 구분 / 포함)', 'lemma (Strong)', 'morph (OSHB, 첫 글자 H=히브리어 · A=아람어)', 'k=크티브(기록된 글자) · q=케레(읽는 글자), 없으면 일반 낱말'],
    },
    tagnt: {
      name: 'Translators Amalgamated Greek NT (TAGNT)', languages: ['grc'], testament: 'NT', commit: git(path.resolve(TAGNT, '..')), files: inputs,
      source: 'https://github.com/STEPBible/STEPBible-Data', textBasis: 'TAGNT 낱말 가운데 THGNT(Tyndale House GNT, 판 표시 Tyn)에 있는 낱말을 읽기 본문으로 씀. 철자는 TAGNT 그대로.',
      license: 'CC BY 4.0',
      attribution: 'Data created by www.STEPBible.org based on work at Tyndale House Cambridge (CC BY 4.0) — https://STEPBible.github.io/STEPBible-Data',
      changes: 'THGNT 낱말만 추림, NRSV 절 번호 그대로 개역한글 절에 잇고 KJV · NRSV 경계가 다른 절과 그 앞뒤 절은 잇지 않음(직접 대조한 절은 tools/original/nt-versification-reviewed.json), 음역 · 영어 · 스페인어 뜻풀이 · 이문 열을 뺌. 낱말 · Strong · 형태 · 원형은 바꾸지 않음.',
      fields: ['surface', 'strong (dStrong)', 'morph (TAGNT/Robinson 계열)', 'lemma', 'o = THGNT 에서 낱말 순서가 다른 곳 (TAGNT 순서로 실음)'],
      excluded: ['English (Berean Study Bible 기반)', 'Spanish', 'transliteration', 'meaning/spelling variants'],
    },
  },
  separation: '이 자료는 앱에서 쓰는 원어 본문입니다. WORBS 전문 연구의 학술 기준 판본(BHS · NA28)과 다르며, 그 기준을 바꾸지 않습니다. 사역 · 개인 원어 연구와도 분리됩니다.',
  stats, files,
};
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
fs.writeFileSync(path.join(ROOT, 'docs/jbc/original-holds.json'), JSON.stringify(holdsAll, null, 1));
const total = Object.values(files).reduce((a, x) => a + x.bytes, 0);
console.log(JSON.stringify(stats), 'files', Object.keys(files).length, 'bytes', total);
