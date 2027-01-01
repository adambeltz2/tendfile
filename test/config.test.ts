import { describe, expect, it } from 'vitest';
import { monthGrid, weekOf, weekStart } from '../src/calendar';
import { CONFIG_PATH, DEFAULT_CONFIG, loadConfig, parseConfig, setConfigValue, undoConfigChange } from '../src/config';
import { MemoryStorage } from '../src/memory-storage';

describe('parseConfig', () => {
  it('no file, no frontmatter or nonsense is the defaults', () => {
    expect(parseConfig(null)).toEqual(DEFAULT_CONFIG);
    expect(parseConfig('just text')).toEqual(DEFAULT_CONFIG);
    expect(parseConfig('---\nweekStart: [unclosed\n---\n')).toEqual(DEFAULT_CONFIG);
    expect(parseConfig('---\nweekStart: friday\nautosaveSeconds: soon\n---\n')).toEqual(DEFAULT_CONFIG);
  });
  it('reads each setting, in any case, and refuses a pause that is out of range', () => {
    expect(parseConfig('---\nweekStart: Sunday\nautosaveSeconds: 2\nsetup: done\n---\n')).toEqual({ weekStart: 0, autosaveMs: 2000, setupDone: true });
    expect(parseConfig('---\nautosaveSeconds: 0.1\n---\n').autosaveMs).toBe(800);
    expect(parseConfig('---\nautosaveSeconds: 99\n---\n').autosaveMs).toBe(800);
    expect(parseConfig('---\nautosaveSeconds: 0.5\n---\n').autosaveMs).toBe(500);
  });
});

describe('setConfigValue', () => {
  it('makes the file when there is none, and undo removes it again', async () => {
    const store = new MemoryStorage({});
    const c = await setConfigValue(store, 'weekStart', 'sunday');
    expect(c).toMatchObject({ path: CONFIG_PATH, before: '', after: 'weekStart: sunday', previous: null });
    expect((await loadConfig(store)).config.weekStart).toBe(0);
    await undoConfigChange(store, c);
    expect((await store.list()).length + (await store.listDir('.tendfile')).length).toBe(0);
  });
  it('changes only its own line in a file that is already there, keeping every other line, comment and line ending', async () => {
    const text = '---\r\n# mine\r\nweekStart: monday\r\nfuture: keep me\r\n---\r\nNotes\r\n';
    const store = new MemoryStorage({ [CONFIG_PATH]: text });
    const c = await setConfigValue(store, 'weekStart', 'sunday');
    expect(c).toMatchObject({ line: 3, before: 'weekStart: monday', after: 'weekStart: sunday' });
    expect(await store.read(CONFIG_PATH)).toBe(text.replace('weekStart: monday', 'weekStart: sunday'));
    await undoConfigChange(store, c);
    expect(await store.read(CONFIG_PATH)).toBe(text);
  });
  it('adds a missing key at the end of the frontmatter', async () => {
    const text = '---\nweekStart: sunday\n---\n';
    const store = new MemoryStorage({ [CONFIG_PATH]: text });
    await setConfigValue(store, 'autosaveSeconds', '2');
    expect(await store.read(CONFIG_PATH)).toBe('---\nweekStart: sunday\nautosaveSeconds: 2\n---\n');
  });
});

describe('a week that starts on Sunday', () => {
  it('weekStart, weekOf and monthGrid follow the first day, and Monday stays the default', () => {
    expect(weekStart('2026-11-25')).toBe('2026-11-23'); // a Wednesday: Monday before
    expect(weekStart('2026-11-25', 0)).toBe('2026-11-22'); // the Sunday before
    expect(weekStart('2026-11-22', 0)).toBe('2026-11-22'); // a Sunday starts its own week
    expect(weekStart('2026-11-22')).toBe('2026-11-16'); // but ends a Monday week
    expect(weekOf('2026-11-25', 0)).toEqual(['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28']);
    const grid = monthGrid('2026-11-15', 0);
    expect(grid[0]?.[0]).toBe('2026-11-01'); // 1 November 2026 is a Sunday
    expect(grid.every((w) => w.length === 7)).toBe(true);
    expect(monthGrid('2026-11-15')[0]?.[0]).toBe('2026-10-26');
  });
});
