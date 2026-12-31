import { describe, expect, it } from 'vitest';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { dayCounts, reminderText } from '../src/reminder';

const counts = async (text: string, today: string) => {
  const idx = new VaultIndex(new MemoryStorage({ 'a.md': text }));
  await idx.scan();
  return dayCounts(idx.tasks(), today);
};

describe('the overdue number on the app icon and the daily reminder', () => {
  it('counts open tasks that are late and due today; done, undated and not-yet-started tasks count for neither', async () => {
    const c = await counts(
      [
        '- [ ] late one due:2026-12-20',
        '- [ ] late two due:2026-12-30',
        '- [x] late but done due:2026-12-01',
        '- [ ] today due:2026-12-31',
        '- [ ] tomorrow due:2027-01-01',
        '- [ ] no date',
        '- [ ] not started start:2027-01-05 due:2026-12-10',
        '',
      ].join('\n'),
      '2026-12-31',
    );
    expect(c).toEqual({ overdue: 2, today: 1 });
  });

  it('agrees with the Overdue list on Today', async () => {
    const text = '- [ ] a due:2026-12-01\n- [ ] b due:2026-12-30 start:2027-02-01\n- [ ] c due:2026-12-31\n';
    const idx = new VaultIndex(new MemoryStorage({ 'a.md': text }));
    await idx.scan();
    const { todayView } = await import('../src/query');
    expect(dayCounts(idx.tasks(), '2026-12-31').overdue).toBe(todayView(idx.tasks(), '2026-12-31').overdue.length);
  });

  it('says what is late and due, and nothing when there is nothing', () => {
    expect(reminderText({ overdue: 2, today: 1 })).toBe('2 overdue, 1 due today.');
    expect(reminderText({ overdue: 0, today: 3 })).toBe('3 due today.');
    expect(reminderText({ overdue: 1, today: 0 })).toBe('1 overdue.');
    expect(reminderText({ overdue: 0, today: 0 })).toBeUndefined();
  });
});
