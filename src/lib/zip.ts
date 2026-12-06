/**
 * 아주 작은 ZIP 읽기 · 쓰기 — Markdown 묶음 내보내기 · Word(.docx) 만들기 · Notion/Obsidian 내보내기 묶음 가져오기에 쓴다.
 * 네트워크 · 외부 라이브러리 · 저장소를 쓰지 않는다 (Blob · TextEncoder/Decoder · DecompressionStream 만 사용).
 *
 * ── 공개 계약 (REU-BN-001) ──────────────────────────────────────────────────
 *  crc32(data: Uint8Array): number
 *      표준 CRC-32 (IEEE 802.3). 부호 없는 32비트 정수.
 *
 *  makeZip(files: ZipFile[], when = new Date(), limits?: WriteLimits): Blob
 *      입력:  { name, data(Uint8Array | 문자열 → UTF-8) } 목록. 이름의 `\` 는 `/` 로, 앞의 `/` 는 뺀다.
 *      출력:  압축 없는(stored) ZIP Blob (application/zip). 이름은 UTF-8 표시(일반 목적 비트 11)를 켠다.
 *             같은 이름이 겹치면 ‘ (2)’ 를 붙인다. 시각은 로컬 시간의 DOS 시각 (같은 바이트가 필요하면 `when` 을 고정).
 *      오류:  ZipError — UNSAFE_NAME(빈 이름 · `..` · 드라이브 · 제어 문자), LIMIT(개수 · 크기 · 이름 길이 초과).
 *             ZIP64 가 필요한 크기(파일 65,534개 초과 · 4GiB 이상)는 만들지 않고 LIMIT 으로 거부한다 (조용히 깨진 ZIP 을 만들지 않는다).
 *
 *  readZip(buf: ArrayBuffer, limits = 기본 한도): Promise<{ entries, skipped }>
 *      입력:  ZIP 전체 바이트. 출력: 읽을 수 있는 항목(entries[].read() 가 내용을 풀어 줌)과 건너뛴 항목 이름(skipped).
 *      읽기:  stored(0) · deflate(8). 폴더 항목은 목록에서 뺀다.
 *      건너뜀(skipped): 안전하지 않은 이름 · 암호 항목 · 다른 압축 방식 · 개수/크기 한도 초과.
 *      오류:  ZipError — NOT_ZIP(ZIP 끝 표시 없음) · CORRUPT(중앙 디렉터리 · 항목 손상, 크기 불일치) · ZIP64(미지원 형식) ·
 *             CRC(내용이 저장된 CRC32 와 다름 — read() 에서) · LIMIT(압축을 푼 크기가 한도 초과).
 *      CRC32: read() 가 풀어 낸 바이트의 CRC32 를 중앙 디렉터리 값과 대조한다. 다르면 내용을 돌려주지 않고 CRC 오류를 던진다.
 *
 *  unsafeZipName(name: string): boolean
 *      절대 경로 · 드라이브 · 상위 폴더(`..`) · 제어 문자면 true.
 *
 * 지원 범위: 단일 파일 ZIP, stored 쓰기, stored/deflate 읽기, UTF-8 이름(UTF-8 표시가 없어도 UTF-8 로 읽히면 UTF-8,
 *   아니면 Latin-1 계열 디코더 — 진짜 CP437 이름은 보증하지 않음). 이름 정규화(NFC/NFD)는 하지 않는다 (소비자 몫).
 * 지원하지 않음(명시적 거부): ZIP64, 여러 조각(멀티 디스크) ZIP. 암호 · 다른 압축 방식 항목은 skipped.
 * 메모리: 읽기는 ZIP 전체와 항목 사본을 메모리에 둔다(스트리밍 아님, 데이터 크기의 약 2배). 한도 기본값 파일 2,000개 · 합계 200MB · 항목당 50MB.
 * 환경: Chromium 과 Node 22 에서 확인. DecompressionStream('deflate-raw') 가 필요하다 (stored 만 읽는다면 불필요).
 */

export type ZipErrorCode = 'NOT_ZIP' | 'CORRUPT' | 'CRC' | 'ZIP64' | 'LIMIT' | 'UNSAFE_NAME';
export class ZipError extends Error {
  code: ZipErrorCode;
  constructor(code: ZipErrorCode, message: string) {
    super(message);
    this.name = 'ZipError';
    this.code = code;
  }
}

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

/** 쓰기 한도 — 기본값은 ZIP64 없이 표현할 수 있는 최댓값 (시험에서는 작게 줄여 쓴다) */
export interface WriteLimits {
  /** 파일 개수 (기본 65,534 — 65,535 는 ZIP64 표시값) */
  files: number;
  /** 파일 한 개 크기 (기본 4GiB-2) */
  entry: number;
  /** 만든 ZIP 전체 크기 (기본 4GiB-2) */
  bytes: number;
}
const ZIP32_MAX = 0xfffffffe;
const DEFAULT_WRITE: WriteLimits = { files: 0xfffe, entry: ZIP32_MAX, bytes: ZIP32_MAX };

function dosTime(d: Date) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

/** 압축 없는 ZIP. 같은 이름이 겹치면 ‘ (2)’ 를 붙인다 */
export function makeZip(files: ZipFile[], when = new Date(), limits: Partial<WriteLimits> = {}): Blob {
  const lim = { ...DEFAULT_WRITE, ...limits };
  if (files.length > lim.files) throw new ZipError('LIMIT', `ZIP 에 넣을 파일이 너무 많습니다 (${files.length}개 > ${lim.files}개)`);
  const enc = new TextEncoder();
  const { time, date } = dosTime(when);
  const parts: BlobPart[] = [];
  const central: Uint8Array[] = [];
  const used = new Set<string>();
  let offset = 0;
  let centralSize = 0;
  for (const f of files) {
    let name = f.name.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!name || unsafeZipName(name)) throw new ZipError('UNSAFE_NAME', `ZIP 에 넣을 수 없는 파일 이름입니다: ${JSON.stringify(f.name)}`);
    if (used.has(name)) {
      const m = /^(.*?)(\.[^./]+)?$/.exec(name)!;
      let i = 2;
      while (used.has(`${m[1]} (${i})${m[2] ?? ''}`)) i++;
      name = `${m[1]} (${i})${m[2] ?? ''}`;
    }
    used.add(name);
    const nb = enc.encode(name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    if (nb.length > 0xffff) throw new ZipError('LIMIT', `ZIP 파일 이름이 너무 깁니다 (${nb.length}바이트)`);
    if (data.length > lim.entry) throw new ZipError('LIMIT', `ZIP 에 넣을 파일이 너무 큽니다: ${name} (${data.length}바이트 > ${lim.entry}바이트)`);
    // 이 항목까지 더한 전체 크기 (머리 30 + 이름 + 내용, 뒤에 붙는 중앙 디렉터리 46 + 이름, 끝 표시 22)
    const total = offset + 30 + nb.length + data.length + centralSize + 46 + nb.length + 22;
    if (total > lim.bytes) throw new ZipError('LIMIT', `ZIP 전체 크기가 한도를 넘습니다 (${total}바이트 > ${lim.bytes}바이트)`);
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
    centralSize += entry.length;
    offset += 30 + nb.length + data.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, central.length, true);
  end.setUint16(10, central.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

export interface ZipEntry {
  name: string;
  read: () => Promise<Uint8Array>;
}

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
    let r: ReadableStreamReadResult<Uint8Array>;
    try {
      r = await reader.read();
    } catch {
      throw new ZipError('CORRUPT', 'ZIP 항목이 손상되었습니다');
    }
    if (r.done) break;
    n += r.value.length;
    if (n > cap) {
      await reader.cancel().catch(() => {});
      throw new ZipError('LIMIT', '압축을 푼 크기가 너무 큽니다');
    }
    chunks.push(r.value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) (out.set(c, o), (o += c.length));
  return out;
}

const SENTINEL = 0xffffffff;
const corrupt = (what: string) => new ZipError('CORRUPT', `ZIP 파일이 손상되었습니다 (${what})`);
const zip64 = () => new ZipError('ZIP64', 'ZIP64 형식은 지원하지 않습니다');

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
  if (eocd < 0) throw new ZipError('NOT_ZIP', 'ZIP 파일이 아니거나 손상되었습니다');
  const count = v.getUint16(eocd + 10, true);
  const cdSize = v.getUint32(eocd + 12, true);
  let p = v.getUint32(eocd + 16, true);
  // ZIP64 (끝 표시 값이 최댓값이거나 ZIP64 끝 위치 표시가 바로 앞에 있음) · 여러 조각 ZIP 은 지원하지 않는다
  if (count === 0xffff || cdSize === SENTINEL || p === SENTINEL || (eocd >= 20 && v.getUint32(eocd - 20, true) === 0x07064b50)) throw zip64();
  if (v.getUint16(eocd + 4, true) !== 0 || v.getUint16(eocd + 6, true) !== 0 || v.getUint16(eocd + 8, true) !== count) throw corrupt('여러 조각 ZIP 은 지원하지 않습니다');
  if (p + cdSize > eocd) throw corrupt('중앙 디렉터리 위치');
  const dec = new TextDecoder('utf-8');
  const cp437 = new TextDecoder('latin1');
  const entries: ZipEntry[] = [];
  const skipped: string[] = [];
  let total = 0;
  // 실제로 풀어 낸 바이트 합계 (목록의 크기 표기를 믿지 않는다)
  let used = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.byteLength || v.getUint32(p, true) !== 0x02014b50) throw corrupt(`중앙 디렉터리 ${i + 1}번째 항목`);
    const flags = v.getUint16(p + 8, true);
    const method = v.getUint16(p + 10, true);
    const crc = v.getUint32(p + 16, true);
    const csize = v.getUint32(p + 20, true);
    const usize = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true);
    const xlen = v.getUint16(p + 30, true);
    const clen = v.getUint16(p + 32, true);
    const lho = v.getUint32(p + 42, true);
    if (p + 46 + nlen + xlen + clen > eocd) throw corrupt(`중앙 디렉터리 ${i + 1}번째 항목 길이`);
    if (csize === SENTINEL || usize === SENTINEL || lho === SENTINEL) throw zip64();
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
        if (v.getUint32(lho, true) !== 0x04034b50 || start + csize > buf.byteLength) throw new ZipError('CORRUPT', 'ZIP 항목이 손상되었습니다');
        const data = u8.slice(start, start + csize);
        // 한 항목: 적힌 크기와 항목 상한 중 작은 쪽 · 전체: 남은 상한까지만
        const cap = Math.min(usize, limits.entry, limits.bytes - used);
        const out = method === 0 ? (data.length > cap ? null : data) : await inflateCapped(data, cap);
        if (!out) throw new ZipError('LIMIT', '압축을 푼 크기가 너무 큽니다');
        // 무결성: 적힌 크기와 CRC32 가 모두 맞아야 내용을 돌려준다
        if (out.length !== usize) throw new ZipError('CORRUPT', `ZIP 항목 크기가 맞지 않습니다: ${name}`);
        if (crc32(out) !== crc) throw new ZipError('CRC', `ZIP 항목의 CRC32 가 맞지 않습니다 (내용이 손상됨): ${name}`);
        used += out.length;
        return out;
      },
    });
  }
  return { entries, skipped };
}
