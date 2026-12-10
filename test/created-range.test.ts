import { describe, expect, it } from 'vitest';
import { applyFilters, createdInRange, hasCreatedRange, hubTasks, newFilters } from '../src/hub';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { ALL_PROJECTS } from '../src/projects';

const TODAY = '2026-12-04';
const FILES: Record<string, string> = {
  'a.md': [
    '- [ ] Early created:2026-10-30',
    '- [ ] First day created:2026-11-01',
    '- [ ] Middle created:2026-11-10',
    '- [ ] Last day created:2026-11-15',
    '- [ ] After created:2026-11-16',
    '- [ ] Undated',
    '',
  ].join('\n'),
  'tasks/File task.md': '---\ntitle: File task\nstatus: todo\ntype: task\ncreated: 2026-11-12\n---\n',
};

async function titles(from?: string, to?: string, more: Partial<ReturnType<typeof newFilters>> = {}): Promise<string[]> {
  const idx = new VaultIndex(new MemoryStorage(FILES));
  await idx.scan();
  const f = { ...newFilters(), createdFrom: from, createdTo: to, ...more };
  return applyFilters(hubTasks(idx, ALL_PROJECTS), f, new Set(), TODAY)
    .map((t) => t.item.title)
    .sort();
}

describe('createdInRange', () => {
  it('includes both ends and works with one end empty', () => {
    expect(createdInRange('2026-11-01', '2026-11-01', '2026-11-15')).toBe(true);
    expect(createdInRange('2026-11-15', '2026-11-01', '2026-11-15')).toBe(true);
    expect(createdInRange('2026-10-31', '2026-11-01', '2026-11-15')).toBe(false);
    expect(createdInRange('2026-11-16', '2026-11-01', '2026-11-15')).toBe(false);
    expect(createdInRange('2026-11-20', '2026-11-01', undefined)).toBe(true); // since
    expect(createdInRange('2026-10-01', '2026-11-01', undefined)).toBe(false);
    expect(createdInRange('2026-10-01', undefined, '2026-11-01')).toBe(true); // until
  });
  it('never includes a task with no created date, or a date it cannot read', () => {
    expect(createdInRange(undefined, '2026-11-01', '2026-11-15')).toBe(false);
    expect(createdInRange('soon', undefined, '2026-11-15')).toBe(false);
  });
  it('hasCreatedRange is true when at least one end is set', () => {
    expect(hasCreatedRange({})).toBe(false);
    expect(hasCreatedRange({ createdFrom: '2026-11-01' })).toBe(true);
    expect(hasCreatedRange({ createdTo: '2026-11-01' })).toBe(true);
  });
});

describe('the Created range in the task filters', () => {
  it('keeps the tasks created between the two days, ends included, from inline lines and task notes alike', async () => {
    expect(await titles('2026-11-01', '2026-11-15')).toEqual(['File task', 'First day', 'Last day', 'Middle']);
  });
  it('since and until', async () => {
    expect(await titles('2026-11-12', undefined)).toEqual(['After', 'File task', 'Last day']);
    expect(await titles(undefined, '2026-11-01')).toEqual(['Early', 'First day']);
  });
  it('leaves tasks without a created date out of a range, and everything in when there is no range', async () => {
    expect(await titles('2026-01-01', '2026-12-31')).not.toContain('Undated');
    expect(await titles()).toContain('Undated');
  });
  it('combines with the other filters', async () => {
    expect(await titles('2026-11-01', '2026-11-15', { text: 'last' })).toEqual(['Last day']);
  });
});
