import type { TaskItem, VaultIndex } from './index';
import { listProjects, plusProjectTitles, projectNotes } from './projects';

/**
 * A topic cuts across projects, so its open tasks are shown under the project each one belongs to (by the project notes and `project:`
 * fields that cover its note, and by `+name` on its line), with the tasks that are in no project last. A task in two projects shows under
 * both. Reading only: nothing is stored and no task is moved.
 */
export interface ProjectGroup {
  /** The project's title; empty for the tasks that are in no project. */
  project: string;
  /** The project note's path, to open its dashboard; none for the no-project group. */
  path?: string;
  tasks: TaskItem[];
}

export function groupByProject(index: VaultIndex, tasks: TaskItem[]): ProjectGroup[] {
  if (!tasks.length) return [];
  const wanted = new Set(tasks.map((t) => t.path));
  const titlesOf = new Map<string, string[]>();
  const order: string[] = [];
  const pathOf = new Map<string, string>();
  for (const p of listProjects(index)) {
    order.push(p.title);
    pathOf.set(p.title, p.path);
    for (const n of projectNotes(index, p.path)) if (wanted.has(n.path)) titlesOf.set(n.path, [...(titlesOf.get(n.path) ?? []), p.title]);
  }
  const groups = new Map<string, TaskItem[]>();
  const none: TaskItem[] = [];
  for (const t of tasks) {
    const ps = [...new Set([...(titlesOf.get(t.path) ?? []), ...plusProjectTitles(index, t.id)])];
    if (!ps.length) none.push(t);
    for (const p of ps) groups.set(p, [...(groups.get(p) ?? []), t]);
  }
  const rank = (p: string): number => {
    const i = order.indexOf(p);
    return i < 0 ? order.length : i;
  };
  const out = [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
    .map(([project, ts]): ProjectGroup => ({ project, ...(pathOf.has(project) ? { path: pathOf.get(project) } : {}), tasks: ts }));
  if (none.length) out.push({ project: '', tasks: none });
  return out;
}
