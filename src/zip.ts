/**
 * A zip file writer, for the whole-vault backup. Entries are stored, not compressed: the bytes in the zip are exactly the bytes of the
 * file, which keeps it simple to check and every unzip tool reads it. Names are UTF-8. No dependencies.
 *
 * It does not do Zip64, so a backup is limited to 65,535 files and 4 GiB in all; asking for more throws `ZipLimitError` with a message
 * that says so, instead of writing a file that some tools would not open.
 */

export interface ZipEntry {
  /** The path inside the zip, with `/` separators and no leading slash. */
  path: string;
  data: Uint8Array;
  /** Last-modified time in ms since 1970. Anything that is not a sensible date is replaced with `now`. */
  mtime?: number;
}

export class ZipLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZipLimitError';
  }
}

export const ZIP_MAX_FILES = 0xffff;
export const ZIP_MAX_BYTES = 0xffffffff;

let table: Uint32Array | undefined;

/** CRC-32 of some bytes, as zip files store it. */
export function crc32(data: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = (table[(crc ^ (data[i] as number)) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** A time as the two 16-bit fields a zip entry carries (local time, 2-second steps, from 1980). */
export function dosDateTime(ms: number | undefined, now: number = Date.now()): { time: number; date: number } {
  const ok = typeof ms === 'number' && Number.isFinite(ms) && ms >= Date.UTC(1980, 0, 2) && ms <= now + 86_400_000;
  const d = new Date(ok ? (ms as number) : now);
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

const enc = new TextEncoder();

/** Clean a path for use inside a zip: forward slashes, no leading slash, no `.` or `..` parts. */
export function zipName(path: string): string {
  return path
    .replace(/\\/g, '/')
    .split('/')
    .filter((p) => p && p !== '.' && p !== '..')
    .join('/');
}

/**
 * The pieces of a zip file, in order. Put them in a `Blob` (`new Blob(parts)`) to download them without joining them into one big array.
 * `size` is the length of the whole file.
 */
export function zipParts(entries: ZipEntry[], now: number = Date.now()): { parts: Uint8Array[]; size: number } {
  if (entries.length > ZIP_MAX_FILES)
    throw new ZipLimitError(`A zip file holds at most ${ZIP_MAX_FILES.toLocaleString()} files, and this has ${entries.length.toLocaleString()}.`);
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const seen = new Set<string>();
  for (const e of entries) {
    const name = zipName(e.path);
    if (!name) throw new Error(`Cannot put “${e.path}” in a zip file: it has no name.`);
    if (seen.has(name)) throw new Error(`Cannot put “${name}” in a zip file twice.`);
    seen.add(name);
    if (e.data.length > ZIP_MAX_BYTES) throw new ZipLimitError(`“${name}” is bigger than 4 GiB, which a zip file made here cannot hold.`);
    const nameBytes = enc.encode(name);
    const crc = crc32(e.data);
    const { time, date } = dosDateTime(e.mtime, now);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, e.data.length, true);
    lv.setUint32(22, e.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, e.data.length, true);
    cv.setUint32(24, e.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true); // where its local header starts
    cd.set(nameBytes, 46);
    central.push(cd);

    parts.push(local, e.data);
    offset += local.length + e.data.length;
    if (offset > ZIP_MAX_BYTES) throw new ZipLimitError('This backup is bigger than 4 GiB, which a zip file made here cannot hold.');
  }
  let cdSize = 0;
  for (const c of central) cdSize += c.length;
  if (offset + cdSize > ZIP_MAX_BYTES) throw new ZipLimitError('This backup is bigger than 4 GiB, which a zip file made here cannot hold.');
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  parts.push(...central, end);
  return { parts, size: offset + cdSize + end.length };
}

/** Read a zip made by `zipParts` (stored entries only): its names and bytes. Used by the tests, and handy for checking a backup. */
export function readZip(bytes: Uint8Array): { path: string; data: Uint8Array; crc: number }[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = bytes.length - 22;
  while (eocd >= 0 && v.getUint32(eocd, true) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('Not a zip file.');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out: { path: string; data: Uint8Array; crc: number }[] = [];
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Damaged zip file.');
    const method = v.getUint16(p + 10, true);
    if (method !== 0) throw new Error('Only stored entries can be read here.');
    const crc = v.getUint32(p + 16, true);
    const size = v.getUint32(p + 24, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const path = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    out.push({ path, data: bytes.subarray(start, start + size), crc });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}
