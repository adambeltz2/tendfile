import type { TaskItem } from './index';
import { notStarted } from './query';

/** How many open tasks are late and how many are due today. A task that has not started yet is neither, whatever its date says. */
export function dayCounts(tasks: readonly TaskItem[], today: string): { overdue: number; today: number } {
  let overdue = 0;
  let due = 0;
  for (const t of tasks) {
    if (t.done || !t.due || notStarted(t, today)) continue;
    if (t.due < today) overdue++;
    else if (t.due === today) due++;
  }
  return { overdue, today: due };
}

/** The words of the daily reminder, or nothing when there is nothing to say. */
export function reminderText(c: { overdue: number; today: number }): string | undefined {
  const bits: string[] = [];
  if (c.overdue) bits.push(`${c.overdue} overdue`);
  if (c.today) bits.push(`${c.today} due today`);
  return bits.length ? `${bits.join(', ')}.` : undefined;
}
