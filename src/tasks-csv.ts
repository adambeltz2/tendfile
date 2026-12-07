import { describeRecurrence } from './recur';
import type { HubTask } from './hub';

/** The columns of the tasks export, in order. */
export const TASK_CSV_HEADER = [
  'Task',
  'Status',
  'Priority',
  'Due',
  'Start',
  'Created',
  'Completed',
  'Repeats',
  'Project',
  'People',
  'Tags',
  'Note',
  'Line',
] as const;

/**
 * One CSV cell. Quoted when it holds a comma, a quote or a line break, with quotes doubled. A cell that starts with `=`, `+`, `-`, `@`, a tab or
 * a return gets a leading apostrophe, so a spreadsheet shows it as text instead of running it as a formula.
 */
export function csvCell(value: string | number | undefined): string {
  let s = value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * The tasks as CSV text (comma separated, a header row, CRLF line ends, a byte order mark so Excel reads the accents). `project` is the
 * project they are all in when the list is one project; on All tasks each task names its own. The files are not touched.
 */
export function tasksToCsv(tasks: HubTask[], project = ''): string {
  const rows = tasks.map((t) => {
    const i = t.item;
    const folder = t.projects?.length ? t.projects : project ? [project] : [];
    const projects = [...folder, ...(i.projects ?? []).filter((p) => !folder.some((f) => f.toLowerCase() === p.toLowerCase()))];
    return [
      i.title,
      t.status,
      i.priority ?? '',
      t.due ?? '',
      i.start ?? '',
      i.created ?? '',
      i.completed ?? '',
      i.recur ? describeRecurrence(i.recur) : '',
      projects.join('; '),
      t.people.join('; '),
      t.tags.join('; '),
      t.note.path,
      i.kind === 'inline' ? i.line : '',
    ];
  });
  return '﻿' + [[...TASK_CSV_HEADER], ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
