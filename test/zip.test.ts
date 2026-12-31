import { describe, expect, it } from 'vitest';
import { crc32, dosDateTime, readZip, zipName, zipParts, ZipLimitError, ZIP_MAX_FILES } from '../src/zip';

const join = (parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const text = (s: string): Uint8Array => new TextEncoder().encode(s);

describe('zip writer', () => {
  it('crc32 matches the standard check value', () => {
    expect(crc32(text('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('writes stored entries that read back byte for byte, with names kept, in order', () => {
    const bin = Uint8Array.from({ length: 300 }, (_, i) => (i * 7) % 256);
    const entries = [
      { path: 'a.md', data: text('---\ntitle: A\n---\r\nline\r\n') },
      { path: 'notes/Café — 日本語.md', data: text('é') },
      { path: '_attachments/p.png', data: bin },
      { path: 'empty.md', data: new Uint8Array() },
    ];
    const { parts, size } = zipParts(entries);
    const bytes = join(parts);
    expect(bytes.length).toBe(size);
    const back = readZip(bytes);
    expect(back.map((b) => b.path)).toEqual(entries.map((e) => e.path));
    back.forEach((b, i) => {
      expect(Array.from(b.data)).toEqual(Array.from(entries[i]!.data));
      expect(b.crc).toBe(crc32(entries[i]!.data));
    });
  });

  it('an empty list is a valid, empty zip', () => {
    const bytes = join(zipParts([]).parts);
    expect(bytes.length).toBe(22);
    expect(readZip(bytes)).toEqual([]);
  });

  it('cleans names: forward slashes, no leading slash, no . or .. parts; refuses an empty name and a repeated one', () => {
    expect(zipName('\\a\\b/../c/./d.md')).toBe('a/b/c/d.md');
    expect(zipName('/x.md')).toBe('x.md');
    expect(() => zipParts([{ path: '..', data: new Uint8Array() }])).toThrow(/no name/);
    expect(() =>
      zipParts([
        { path: 'a.md', data: new Uint8Array() },
        { path: '/a.md', data: new Uint8Array() },
      ]),
    ).toThrow(/twice/);
  });

  it('says so, rather than writing a file some tools cannot open, past 65,535 files', () => {
    const many = Array.from({ length: ZIP_MAX_FILES + 1 }, (_, i) => ({ path: `f${i}`, data: new Uint8Array() }));
    expect(() => zipParts(many)).toThrow(ZipLimitError);
    expect(zipParts(many.slice(0, ZIP_MAX_FILES)).size).toBeGreaterThan(0);
  });

  it('dates: a sensible time is kept (2-second steps, local time), anything else becomes now', () => {
    const now = new Date(2026, 11, 31, 10, 20, 30).getTime();
    const at = new Date(2026, 5, 15, 13, 45, 31).getTime();
    expect(dosDateTime(at, now)).toEqual({ time: (13 << 11) | (45 << 5) | 15, date: ((2026 - 1980) << 9) | (6 << 5) | 15 });
    const nowFields = dosDateTime(now, now);
    for (const bad of [undefined, NaN, 0, 1, now + 10 * 86_400_000]) expect(dosDateTime(bad, now)).toEqual(nowFields);
  });
});
