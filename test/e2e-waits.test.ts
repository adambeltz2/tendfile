import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('browser specs', () => {
  it('wait for something that happens, not for a fixed time: waitForTimeout lives only in the named helpers', () => {
    const offenders = readdirSync('tests/e2e')
      .filter((f) => f.endsWith('.ts') && f !== 'helpers.ts')
      .filter((f) => /waitForTimeout\(/.test(readFileSync(`tests/e2e/${f}`, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
