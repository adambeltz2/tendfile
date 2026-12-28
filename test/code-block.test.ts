import { describe, expect, it } from 'vitest';
import { codeBlockAt } from '../src/code-block';

const lines = (s: string): string[] => s.split('\n');

describe('codeBlockAt', () => {
  it('reads the language and the lines between the fences', () => {
    const b = codeBlockAt(lines('text\n```sql\nSELECT 1\nFROM t\n```\nafter'), 1)!;
    expect(b).toEqual({ lang: 'sql', body: 'SELECT 1\nFROM t', open: 1, close: 4 });
  });

  it('works with no language, ~~~ fences, indentation, upper case and Windows line ends', () => {
    expect(codeBlockAt(lines('```\nx\n```'), 0)).toMatchObject({ lang: '', body: 'x' });
    expect(codeBlockAt(lines('~~~JSON\n{"a":1}\n~~~'), 0)).toMatchObject({ lang: 'json', body: '{"a":1}' });
    expect(codeBlockAt(lines('  ```py\n  x = 1\n  ```'), 0)).toMatchObject({ lang: 'py', body: '  x = 1' });
    expect(codeBlockAt(['```sql\r', 'a\r', '```\r'], 0)).toMatchObject({ body: 'a', close: 2 });
  });

  it('a longer fence is not closed by a shorter one, and a block never closed runs to the end', () => {
    expect(codeBlockAt(lines('````\n```\ninner\n```\n````'), 0)).toMatchObject({ body: '```\ninner\n```', close: 4 });
    expect(codeBlockAt(lines('```\none\ntwo'), 0)).toMatchObject({ body: 'one\ntwo', close: 2 });
  });

  it('an empty block is empty, and a line that is not an opening fence is nothing', () => {
    expect(codeBlockAt(lines('```\n```'), 0)).toMatchObject({ body: '', close: 1 });
    expect(codeBlockAt(lines('plain'), 0)).toBeUndefined();
    expect(codeBlockAt(lines('a'), 5)).toBeUndefined();
  });
});
