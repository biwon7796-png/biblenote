// REU-BN-001 ZIP Engine 단위 시험 (브라우저 · 앱 없음, Node 22):
//   node --experimental-strip-types tests/zip.mjs
// 독립 검증: 이 파일은 zip.ts 를 쓰지 않는 자체 ZIP 조립기(node:zlib)와 Python zipfile · unzip 으로 상호 운용을 확인한다.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import zlib from 'node:zlib';
import { crc32, makeZip, readZip, unsafeZipName, ZipError } from '../src/lib/zip.ts';

let n = 0;
let skipped = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok', name); };
const tmp = mkdtempSync(join(tmpdir(), 'zip-test-'));
const WHEN = new Date(2026, 11, 6, 12, 0, 0);
const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const bytes = async (blob) => Buffer.from(await blob.arrayBuffer());
const rejects = async (p, code) => {
  try { await p; } catch (e) { assert.ok(e instanceof ZipError, `ZipError 아님: ${e}`); assert.equal(e.code, code, `${e.code}: ${e.message}`); return e; }
  assert.fail(`${code} 오류가 나야 함`);
};
const throwsCode = (fn, code) => { try { fn(); } catch (e) { assert.ok(e instanceof ZipError); assert.equal(e.code, code, e.message); return e; } assert.fail(`${code} 오류가 나야 함`); };
const readAll = async (buf) => { const z = await readZip(ab(buf)); return { ...z, data: await Promise.all(z.entries.map(async (e) => [e.name, Buffer.from(await e.read())])) }; };
const have = (cmd, args) => { try { execFileSync(cmd, args, { stdio: 'ignore' }); return true; } catch { return false; } };
const PY = have('python3', ['-c', '1']);
const UNZIP = have('unzip', ['-v']);

// ── 독립 ZIP 조립기 (zip.ts 와 코드 공유 없음) ──
function build(files, { deflate = false, mutate } = {}) {
  const locals = []; const cds = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'); const raw = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8');
    const data = deflate ? zlib.deflateRawSync(raw) : raw;
    const crc = f.crc ?? zlib.crc32(raw); const usize = f.usize ?? raw.length; const csize = f.csize ?? data.length;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(f.flags ?? 0x800, 6); lh.writeUInt16LE(deflate ? 8 : 0, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(csize, 18); lh.writeUInt32LE(usize, 22); lh.writeUInt16LE(name.length, 26);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(f.flags ?? 0x800, 8); cd.writeUInt16LE(deflate ? 8 : 0, 10);
    cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(csize, 20); cd.writeUInt32LE(usize, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(off, 42);
    locals.push(lh, name, data); cds.push(cd, name); off += 30 + name.length + data.length;
  }
  const cdBuf = Buffer.concat(cds); const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10); eocd.writeUInt32LE(cdBuf.length, 12); eocd.writeUInt32LE(off, 16);
  const out = Buffer.concat([...locals, cdBuf, eocd]);
  return mutate ? mutate(out, { cdOff: off, eocd: out.length - 22 }) : out;
}

await t('crc32 표준 벡터', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array()), 0);
});

await t('정상 왕복: 한글 · 이모지 · 이진 · 빈 파일 · 중복 이름 · 역슬래시 · 앞 슬래시', async () => {
  const bin = new Uint8Array(256).map((_, i) => i);
  const buf = await bytes(makeZip([
    { name: '한글/모리아 묵상 🙏.md', data: '# 안녕 — ἐν ἀρχῇ בְּרֵאשִׁית' }, { name: 'a.txt', data: 'x' }, { name: 'a.txt', data: 'y' },
    { name: 'bin.dat', data: bin }, { name: '빈 파일.txt', data: '' }, { name: '\\win\\path.txt', data: 'w' }, { name: '/abs.txt', data: 'a' },
  ], WHEN));
  const { data, skipped: sk } = await readAll(buf);
  assert.deepEqual(sk, []);
  assert.deepEqual(data.map(([k]) => k), ['한글/모리아 묵상 🙏.md', 'a.txt', 'a (2).txt', 'bin.dat', '빈 파일.txt', 'win/path.txt', 'abs.txt']);
  assert.equal(data[0][1].toString(), '# 안녕 — ἐν ἀρχῇ בְּרֵאשִׁית');
  assert.ok(data[3][1].equals(Buffer.from(bin)) && data[4][1].length === 0);
  assert.ok(buf.equals(await bytes(makeZip([
    { name: '한글/모리아 묵상 🙏.md', data: '# 안녕 — ἐν ἀρχῇ בְּרֵאשִׁית' }, { name: 'a.txt', data: 'x' }, { name: 'a.txt', data: 'y' },
    { name: 'bin.dat', data: bin }, { name: '빈 파일.txt', data: '' }, { name: '\\win\\path.txt', data: 'w' }, { name: '/abs.txt', data: 'a' },
  ], WHEN))), '같은 입력 · 같은 시각 → 같은 바이트');
});

await t('NFD 이름은 정규화하지 않고 그대로 (소비자 몫)', async () => {
  const nfd = '모리아'.normalize('NFD');
  const { data } = await readAll(await bytes(makeZip([{ name: `${nfd}.md`, data: 'x' }], WHEN)));
  assert.equal(data[0][0], `${nfd}.md`);
});

await t('CRC 손상: stored · deflate 모두 read() 가 CRC 오류 (내용 반환 없음)', async () => {
  const good = build([{ name: 'a.md', data: '# 안녕하세요 모리아' }]);
  const flipped = Buffer.from(good); flipped[30 + 4 + 3] ^= 0xff; // 내용 한 바이트 (이름 4바이트 뒤)
  const z = await readZip(ab(flipped));
  await rejects(z.entries[0].read(), 'CRC');
  const badCrc = build([{ name: 'a.md', data: 'hello hello hello', crc: 123 }], { deflate: true });
  await rejects((await readZip(ab(badCrc))).entries[0].read(), 'CRC');
  assert.equal(Buffer.from(await (await readZip(ab(good))).entries[0].read()).toString(), '# 안녕하세요 모리아');
});

await t('항목 크기 불일치 · 로컬 헤더 손상 → CORRUPT', async () => {
  const sizeLie = build([{ name: 'a.md', data: 'abcdef', usize: 10 }]);
  await rejects((await readZip(ab(sizeLie))).entries[0].read(), 'CORRUPT');
  const bad = build([{ name: 'a.md', data: 'abcdef' }]); bad.writeUInt32LE(0xdeadbeef, 0);
  await rejects((await readZip(ab(bad))).entries[0].read(), 'CORRUPT');
  const trunc = build([{ name: 'a.md', data: 'abcdef', csize: 5000 }]);
  await rejects((await readZip(ab(trunc))).entries[0].read(), 'CORRUPT');
  const badDeflate = build([{ name: 'a.md', data: 'abcdef' }], { deflate: true, mutate: (b) => { b[30 + 4] = 0xff; b[30 + 5] = 0xff; return b; } });
  await rejects((await readZip(ab(badDeflate))).entries[0].read(), 'CORRUPT');
});

await t('잘린 ZIP · 쓰레기 · 빈 입력 → NOT_ZIP', async () => {
  const good = build([{ name: 'a.md', data: 'x' }, { name: 'b.md', data: 'y' }]);
  await rejects(readZip(ab(good.subarray(0, good.length - 30))), 'NOT_ZIP');
  await rejects(readZip(ab(Buffer.from('not a zip '.repeat(20)))), 'NOT_ZIP');
  await rejects(readZip(new ArrayBuffer(0)), 'NOT_ZIP');
  await rejects(readZip(new ArrayBuffer(10)), 'NOT_ZIP');
});

await t('중앙 디렉터리 손상: 조용히 끝나지 않고 CORRUPT', async () => {
  const two = [{ name: 'a.md', data: 'x' }, { name: 'b.md', data: 'y' }];
  // 두 번째 항목 서명 손상
  await rejects(readZip(ab(build(two, { mutate: (b, i) => { b.writeUInt32LE(0, i.cdOff + 46 + 4); return b; } }))), 'CORRUPT');
  // 항목 수가 실제보다 큼
  await rejects(readZip(ab(build(two, { mutate: (b, i) => { b.writeUInt16LE(5, i.eocd + 8); b.writeUInt16LE(5, i.eocd + 10); return b; } }))), 'CORRUPT');
  // 중앙 디렉터리 크기 · 위치가 끝 표시보다 큼
  await rejects(readZip(ab(build(two, { mutate: (b, i) => { b.writeUInt32LE(9999, i.eocd + 12); return b; } }))), 'CORRUPT');
  // 이름 길이가 중앙 디렉터리를 넘어감
  await rejects(readZip(ab(build(two, { mutate: (b, i) => { b.writeUInt16LE(60000, i.cdOff + 28); return b; } }))), 'CORRUPT');
  // 중앙 디렉터리 일부가 잘려 나감
  await rejects(readZip(ab(build(two, { mutate: (b, i) => Buffer.concat([b.subarray(0, i.cdOff + 20), b.subarray(i.eocd)]) }))), 'CORRUPT');
  // 여러 조각 ZIP
  await rejects(readZip(ab(build(two, { mutate: (b, i) => { b.writeUInt16LE(1, i.eocd + 4); return b; } }))), 'CORRUPT');
});

await t('ZIP64 미지원 형식은 명시적으로 거부', async () => {
  const one = [{ name: 'a.md', data: 'x' }];
  await rejects(readZip(ab(build(one, { mutate: (b, i) => { b.writeUInt16LE(0xffff, i.eocd + 10); return b; } }))), 'ZIP64');
  await rejects(readZip(ab(build(one, { mutate: (b, i) => { b.writeUInt32LE(0xffffffff, i.eocd + 16); return b; } }))), 'ZIP64');
  await rejects(readZip(ab(build(one, { mutate: (b, i) => { b.writeUInt32LE(0xffffffff, i.eocd + 12); return b; } }))), 'ZIP64');
  // 항목 크기 · 위치 표시값
  await rejects(readZip(ab(build(one, { mutate: (b, i) => { b.writeUInt32LE(0xffffffff, i.cdOff + 24); return b; } }))), 'ZIP64');
  await rejects(readZip(ab(build(one, { mutate: (b, i) => { b.writeUInt32LE(0xffffffff, i.cdOff + 42); return b; } }))), 'ZIP64');
  // ZIP64 끝 위치 표시(locator)가 끝 표시 바로 앞에 있음
  await rejects(readZip(ab(build(one, { mutate: (b, i) => { const loc = Buffer.alloc(20); loc.writeUInt32LE(0x07064b50, 0); return Buffer.concat([b.subarray(0, i.eocd), loc, b.subarray(i.eocd)]); } }))), 'ZIP64');
  if (PY) { // 실제 ZIP64: Python 이 항목 70,000개를 쓰면 끝 표시에 최댓값 + ZIP64 끝 기록을 만든다
    const f = join(tmp, 'z64.zip');
    execFileSync('python3', ['-I', '-c', `import zipfile;z=zipfile.ZipFile(${JSON.stringify(f)},'w');[z.writestr('n%d'%i,'') for i in range(70000)];z.close()`]);
    const z = await readZip(ab(readFileSync(f))).then((r) => ({ ok: r }), (e) => ({ err: e }));
    assert.ok(z.err instanceof ZipError && z.err.code === 'ZIP64', `실제 ZIP64 파일: ${z.err?.message ?? '거부되지 않음'}`);
  } else skipped++;
});

await t('위험 파일명: 쓰기는 거부(UNSAFE_NAME), 읽기는 건너뜀', async () => {
  for (const name of ['../x.md', 'a/../../b.md', 'a/..', 'C:/x.md', 'c:\\x.md', 'a\u0000b.md', 'a\u001fb.md', 'a\u007f.md', '', '/', '///', '\\']) throwsCode(() => makeZip([{ name, data: 'x' }]), 'UNSAFE_NAME');
  for (const ok of ['a/b.md', '..a/b.md', 'a/./b.md', '한글/노트.md', 'a b (2).md']) makeZip([{ name: ok, data: 'x' }]);
  const names = ['../x.md', '/abs.md', 'C:/x.md', 'a\\..\\b.md', 'ok.md'];
  const r = await readAll(build(names.map((name) => ({ name, data: 'x' }))));
  assert.deepEqual(r.data.map(([k]) => k), ['ok.md']);
  assert.equal(r.skipped.length, 4);
  assert.ok(r.skipped.every((s) => /안전하지 않은 경로/.test(s)));
  assert.equal(unsafeZipName('a/b'), false);
  assert.equal(unsafeZipName('..'), true);
});

await t('쓰기 한도: 개수 · 항목 크기 · 전체 크기 · 이름 길이 → LIMIT (조용히 깨진 ZIP 을 만들지 않음)', async () => {
  const f = (i) => ({ name: `f${i}.txt`, data: 'x' });
  throwsCode(() => makeZip([f(1), f(2), f(3)], WHEN, { files: 2 }), 'LIMIT');
  makeZip([f(1), f(2)], WHEN, { files: 2 });
  throwsCode(() => makeZip([{ name: 'a', data: new Uint8Array(11) }], WHEN, { entry: 10 }), 'LIMIT');
  makeZip([{ name: 'a', data: new Uint8Array(10) }], WHEN, { entry: 10 });
  throwsCode(() => makeZip([f(1), f(2)], WHEN, { bytes: 100 }), 'LIMIT');
  const one = (await bytes(makeZip([f(1)], WHEN))).length;
  makeZip([f(1)], WHEN, { bytes: one });
  throwsCode(() => makeZip([f(1)], WHEN, { bytes: one - 1 }), 'LIMIT');
  throwsCode(() => makeZip([{ name: 'a'.repeat(70000), data: 'x' }]), 'LIMIT');
  // 기본 한도: ZIP64 표시값(65,535)과 같은 개수는 만들지 않는다 — 입력만 훑고 바로 거부
  throwsCode(() => makeZip(Array.from({ length: 65535 }, (_, i) => ({ name: `n${i}`, data: '' }))), 'LIMIT');
});

await t('쓰기 한도 경계: 65,534개 ZIP 은 만들어져 Python 으로도 읽힌다', async () => {
  const buf = await bytes(makeZip(Array.from({ length: 65534 }, (_, i) => ({ name: `n${i}`, data: '' })), WHEN));
  const r = await readZip(ab(buf), { files: 70000, bytes: 1e9, entry: 1e9 });
  assert.equal(r.entries.length, 65534);
  if (PY) { const f = join(tmp, 'many.zip'); writeFileSync(f, buf); assert.equal(execFileSync('python3', ['-I', '-c', `import zipfile;z=zipfile.ZipFile(${JSON.stringify(f)});print(len(z.namelist()),z.testzip())`]).toString().trim(), '65534 None'); } else skipped++;
});

await t('읽기 한도 · 압축 폭탄', async () => {
  const many = await readZip(ab(await bytes(makeZip(Array.from({ length: 2100 }, (_, i) => ({ name: `f${i}.md`, data: 'x' })), WHEN))));
  assert.equal(many.entries.length, 2000); assert.equal(many.skipped.length, 100);
  const big = await readZip(ab(await bytes(makeZip([{ name: 'big.bin', data: new Uint8Array(60 * 1024 * 1024) }], WHEN))));
  assert.equal(big.entries.length, 0); assert.deepEqual(big.skipped, ['big.bin']);
  const total = await readZip(ab(await bytes(makeZip([{ name: 'a', data: new Uint8Array(30) }, { name: 'b', data: new Uint8Array(30) }], WHEN))), { files: 10, bytes: 50, entry: 40 });
  assert.deepEqual([total.entries.length, total.skipped], [1, ['b']]);
  // 폭탄: 적힌 크기는 작은데 실제로는 큼 (deflate) → 상한에서 멈춤
  const zeros = Buffer.alloc(5 * 1024 * 1024);
  const bomb = await readZip(ab(build([{ name: '폭탄.md', data: zeros, usize: 1000 }], { deflate: true })));
  const e = await rejects(bomb.entries[0].read(), 'LIMIT'); assert.match(e.message, /너무 큽니다/);
  // 정직한 큰 항목은 항목 한도에서 건너뜀
  const honest = await readZip(ab(build([{ name: '큰 글.md', data: zeros }], { deflate: true })), { files: 10, bytes: 1e9, entry: 1024 * 1024 });
  assert.deepEqual(honest.skipped, ['큰 글.md']);
  // 한 항목씩은 한도 안이지만 합계 한도를 넘는 읽기 누적
  const acc = await readZip(ab(build([{ name: 'a', data: Buffer.alloc(40) }, { name: 'b', data: Buffer.alloc(40) }], { deflate: true })), { files: 10, bytes: 100, entry: 50 });
  assert.equal((await acc.entries[0].read()).length, 40); assert.equal((await acc.entries[1].read()).length, 40);
});

await t('UTF-8 표시 없는 이름: UTF-8 이면 UTF-8, 아니면 Latin-1 계열 (진짜 CP437 은 보증하지 않음 — 문서화된 한계)', async () => {
  const a = await readAll(build([{ name: '한글.md', data: 'x', flags: 0 }]));
  assert.equal(a.data[0][0], '한글.md');
  const b = await readAll(build([{ name: 'caf\u00e9.md', data: 'x', flags: 0 }].map((f) => f), { mutate: (buf) => buf }));
  assert.equal(b.data.length, 1); // UTF-8 로 쓴 é(2바이트)는 UTF-8 로 읽힌다
  assert.equal(b.data[0][0], 'caf\u00e9.md');
});

await t('Python zipfile · unzip 상호 운용: 우리가 쓴 ZIP 을 외부 도구가 읽는다', async () => {
  const buf = await bytes(makeZip([{ name: '한글/모리아 묵상.md', data: '# 안녕 🙏' }, { name: 'a.txt', data: 'x' }, { name: 'a.txt', data: 'y' }, { name: 'bin.dat', data: new Uint8Array([0, 1, 2, 255]) }, { name: '빈.txt', data: '' }], WHEN));
  const f = join(tmp, 'w.zip'); writeFileSync(f, buf);
  if (PY) {
    const out = execFileSync('python3', ['-I', '-c', `import zipfile,sys;z=zipfile.ZipFile(${JSON.stringify(f)});print(z.testzip(),[i.filename for i in z.infolist()],[i.flag_bits for i in z.infolist()][0],z.read('한글/모리아 묵상.md').decode(),z.read('a (2).txt').decode())`]).toString().trim();
    assert.equal(out, `None ['한글/모리아 묵상.md', 'a.txt', 'a (2).txt', 'bin.dat', '빈.txt'] 2048 # 안녕 🙏 y`);
  } else skipped++;
  if (UNZIP) assert.match(execFileSync('unzip', ['-t', f]).toString(), /No errors detected/); else skipped++;
});

await t('Python zipfile 이 만든 ZIP(stored · deflate · 폴더 항목 · 데이터 설명자)을 우리가 읽는다', async () => {
  if (!PY) { skipped++; return; }
  const f = join(tmp, 'p.zip');
  execFileSync('python3', ['-I', '-c', `import zipfile
z=zipfile.ZipFile(${JSON.stringify(f)},'w',zipfile.ZIP_DEFLATED)
z.writestr('폴더/노트.md','가나다'*1000)
z.writestr('dir/','')
z.writestr(zipfile.ZipInfo('stored.txt'),'hi',compress_type=zipfile.ZIP_STORED)
z.close()`]);
  const r = await readAll(readFileSync(f));
  assert.deepEqual(r.data.map(([k, d]) => [k, d.length]), [['폴더/노트.md', 9000], ['stored.txt', 2]]);
  // 쓰기 불가 스트림에 쓴 ZIP = 데이터 설명자(비트 3) 사용
  const g = join(tmp, 'dd.zip');
  execFileSync('python3', ['-I', '-c', `import zipfile,io,sys
class W(io.RawIOBase):
    def __init__(s): s.b=bytearray()
    def writable(s): return True
    def write(s,d): s.b+=d; return len(d)
w=W(); z=zipfile.ZipFile(w,'w',zipfile.ZIP_DEFLATED); z.writestr('a.txt','데이터 설명자 시험'*50); z.close(); open(${JSON.stringify(g)},'wb').write(bytes(w.b))`]);
  const d = await readAll(readFileSync(g));
  assert.equal(d.data[0][1].toString(), '데이터 설명자 시험'.repeat(50));
});

await t('독립 조립기 ZIP(stored · deflate)을 읽고, 우리 ZIP 을 독립 CRC 로 대조한다', async () => {
  const files = [{ name: '가.md', data: '가나다 abc' }, { name: 'b/c.bin', data: Buffer.from([1, 2, 3, 250]) }];
  for (const deflate of [false, true]) {
    const r = await readAll(build(files, { deflate }));
    assert.deepEqual(r.data.map(([k, d]) => [k, d.toString('hex')]), files.map((f) => [f.name, Buffer.from(f.data).toString('hex')]));
  }
  const ours = await bytes(makeZip(files, WHEN));
  const eocd = ours.length - 22; let p = ours.readUInt32LE(eocd + 16);
  for (let i = 0; i < files.length; i++) {
    const nl = ours.readUInt16LE(p + 28); const lo = ours.readUInt32LE(p + 42);
    const data = ours.subarray(lo + 30 + ours.readUInt16LE(lo + 26), lo + 30 + ours.readUInt16LE(lo + 26) + ours.readUInt32LE(p + 24));
    assert.equal(ours.readUInt32LE(p + 16), zlib.crc32(data)); p += 46 + nl;
  }
});

await t('ZipError 는 Error 이고 code 를 가진다 (기존 소비자의 err.message 사용 호환)', async () => {
  const e = await rejects(readZip(new ArrayBuffer(5)), 'NOT_ZIP');
  assert.ok(e instanceof Error && e.name === 'ZipError' && /ZIP 파일이 아니거나 손상되었습니다/.test(e.message));
});

rmSync(tmp, { recursive: true, force: true });
console.log(`zip: ${n}/${n}${skipped ? ` (외부 도구 없어 건너뜀 ${skipped})` : ''}`);
