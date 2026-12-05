/**
 * 아주 작은 ZIP 읽기 · 쓰기 — Markdown 묶음 내보내기 · Notion/Obsidian 내보내기 묶음 가져오기에만 쓴다.
 *
 * 쓰기: 압축하지 않는 방식(stored)만. 글(Markdown)과 이미 압축된 그림(PNG · JPEG · WebP)이라 압축 이득이 작고,
 *       라이브러리 없이 모든 ZIP 프로그램 · Windows 탐색기 · macOS · Obsidian · Notion 가져오기에서 열린다.
 *       파일 이름은 UTF-8 표시(일반 목적 비트 11)를 켜서 한글 이름이 깨지지 않게 한다.
 * 읽기: stored 와 deflate(브라우저 내장 DecompressionStream) 두 가지 — 다른 방식 · 암호 걸린 항목은 건너뛰고 알린다.
 * 네트워크 · 외부 라이브러리를 쓰지 않는다.
 */

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(d: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipFile {
  name: string;
  data: Uint8Array | string;
}

function dosTime(d: Date) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

/** 압축 없는 ZIP. 같은 이름이 겹치면 ‘ (2)’ 를 붙인다 */
export function makeZip(files: ZipFile[], when = new Date()): Blob {
  const enc = new TextEncoder();
  const { time, date } = dosTime(when);
  const parts: BlobPart[] = [];
  const central: Uint8Array[] = [];
  const used = new Set<string>();
  let offset = 0;
  for (const f of files) {
    let name = f.name.replace(/\\/g, '/').replace(/^\/+/, '');
    if (used.has(name)) {
      const m = /^(.*?)(\.[^./]+)?$/.exec(name)!;
      let i = 2;
      while (used.has(`${m[1]} (${i})${m[2] ?? ''}`)) i++;
      name = `${m[1]} (${i})${m[2] ?? ''}`;
    }
    used.add(name);
    const nb = enc.encode(name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 이름
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nb.length, true);
    local.setUint16(28, 0, true);
    parts.push(local.buffer, nb, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, time, true);
    c.setUint16(14, date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, nb.length, true);
    c.setUint32(42, offset, true);
    const entry = new Uint8Array(46 + nb.length);
    entry.set(new Uint8Array(c.buffer), 0);
    entry.set(nb, 46);
    central.push(entry);
    offset += 30 + nb.length + data.length;
  }
  const size = central.reduce((n, e) => n + e.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, central.length, true);
  end.setUint16(10, central.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

export interface ZipEntry {
  name: string;
  read: () => Promise<Uint8Array>;
}

/** ZIP 목록 (중앙 디렉터리 기준). 지원하지 않는 항목은 skipped 에 이름을 남긴다 */
/** 안전하지 않은 이름: 절대 경로 · 드라이브 · 상위 폴더(..) · 제어 문자. 이 앱은 디스크에 풀지 않지만 이름을 경로로 쓰므로 받지 않는다 */
export function unsafeZipName(name: string): boolean {
  const n = name.replace(/\\/g, '/');
  // eslint-disable-next-line no-control-regex
  return /^\//.test(n) || /^[A-Za-z]:/.test(n) || n.split('/').includes('..') || /[\u0000-\u001f\u007f]/.test(n);
}

/** 압축 해제 결과를 상한까지만 읽는다 — 목록에 적힌 크기를 속인 압축 폭탄도 상한에서 멈춘다 */
async function inflateCapped(data: Uint8Array, cap: number): Promise<Uint8Array> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > cap) {
      await reader.cancel().catch(() => {});
      throw new Error('압축을 푼 크기가 너무 큽니다');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) (out.set(c, o), (o += c.length));
  return out;
}

export async function readZip(buf: ArrayBuffer, limits = { files: 2000, bytes: 200 * 1024 * 1024, entry: 50 * 1024 * 1024 }): Promise<{ entries: ZipEntry[]; skipped: string[] }> {
  const v = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 22 - 65535); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP 파일이 아니거나 손상되었습니다');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder('utf-8');
  const cp437 = new TextDecoder('latin1');
  const entries: ZipEntry[] = [];
  const skipped: string[] = [];
  let total = 0;
  // 실제로 풀어 낸 바이트 합계 (목록의 크기 표기를 믿지 않는다)
  let used = 0;
  for (let i = 0; i < count && p + 46 <= buf.byteLength; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const flags = v.getUint16(p + 8, true);
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const usize = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true);
    const xlen = v.getUint16(p + 30, true);
    const clen = v.getUint16(p + 32, true);
    const lho = v.getUint32(p + 42, true);
    const raw = u8.subarray(p + 46, p + 46 + nlen);
    const name = flags & 0x0800 ? dec.decode(raw) : (() => {
      // UTF-8 표시가 없어도 실제로는 UTF-8 인 경우가 많다 (macOS · Notion)
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(raw);
      } catch {
        return cp437.decode(raw);
      }
    })();
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    if (unsafeZipName(name)) {
      skipped.push(`${name} (안전하지 않은 경로)`);
      continue;
    }
    if (flags & 1 || (method !== 0 && method !== 8) || entries.length >= limits.files || usize > limits.entry || (total += usize) > limits.bytes || lho + 30 > buf.byteLength) {
      skipped.push(name);
      continue;
    }
    entries.push({
      name,
      read: async () => {
        const ln = v.getUint16(lho + 26, true);
        const lx = v.getUint16(lho + 28, true);
        const start = lho + 30 + ln + lx;
        if (v.getUint32(lho, true) !== 0x04034b50 || start + csize > buf.byteLength) throw new Error('ZIP 항목이 손상되었습니다');
        const data = u8.slice(start, start + csize);
        // 한 항목: 적힌 크기와 항목 상한 중 작은 쪽 · 전체: 남은 상한까지만
        const cap = Math.min(usize, limits.entry, limits.bytes - used);
        const out = method === 0 ? (data.length > cap ? null : data) : await inflateCapped(data, cap);
        if (!out) throw new Error('압축을 푼 크기가 너무 큽니다');
        used += out.length;
        return out;
      },
    });
  }
  return { entries, skipped };
}
