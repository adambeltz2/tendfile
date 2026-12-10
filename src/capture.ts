import type { VaultIndex } from './index';
import { ExistsError, type VaultStorage } from './storage';
import type { ChangeResult } from './writeback';

/** One line of task text: no line breaks, no leading list or checkbox markup. */
export function cleanTaskText(text: string): string {
  return text
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .replace(/^\s*(?:[-*+]\s+)?(?:\[[ xX]\]\s*)?/, '')
    .trim();
}

/** A file name for a task note: the title, without characters file systems refuse, and not too long. */
export function taskFileName(title: string): string {
  const clean = title
    .replace(/[\\/:?*"<>|#\[\]^]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s-]+|[\s.-]+$/g, '')
    .slice(0, 80)
    .trim();
  return clean || 'Task';
}

const yamlText = (v: string): string =>
  /^[\w][^:#]*$/.test(v) && !/^(true|false|null|yes|no|~)$/i.test(v) && !/\s$/.test(v) ? v : `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
const flow = (xs: string[]): string => `[${xs.map((x) => (/^[\w][\w./-]*$/.test(x) ? x : `"${x.replace(/"/g, '\\"')}"`)).join(', ')}]`;

export interface TaskNoteInput {
  title: string;
  due?: string;
  /** The day it becomes relevant, written as `start:`. */
  start?: string;
  /** A to Z, written as `priority:`. */
  priority?: string;
  /** `1w`, `+3d`: written as `repeat:`, so the task comes back when it is finished. */
  repeat?: string;
  created: string;
  tags?: string[];
  people?: string[];
  /** The project name written as `project:`, and the folder whose `tasks/` folder the note goes in. */
  project?: { name: string; dir: string };
  /** Where it began, written as `source: "[[Note]]"`: the note whose checkbox line it was made from. */
  source?: string;
  /** `doing`, `waiting`, `done`: for a task made from a line that already had one. Default `todo`. */
  status?: string;
  /** The day it was finished, written as `completed:`. */
  completed?: string;
}

/**
 * Create a task as its own note: `tasks/<title>.md` (or the project's `tasks/` folder) with `status`, `type: task`, `due`,
 * `created`, `project`, `tags` and `people` in its frontmatter. It shows in Tasks by its due date, on the
 * Board by its status, and in the Inbox view while it is not filed in a project. The result points at the
 * `title:` line, and the task's id is its `status:` line.
 */
export async function addTaskNote(storage: VaultStorage, index: VaultIndex, input: TaskNoteInput): Promise<ChangeResult & { taskId: string }> {
  const title = input.title.replace(/\s+/g, ' ').trim();
  if (!title) throw new Error('Type something for the task first.');
  const clean = (xs: string[] | undefined, re: RegExp): string[] => [
    ...new Set((xs ?? []).map((x) => x.trim().replace(re, '').replace(/\s+/g, '-')).filter(Boolean)),
  ];
  const build = (shown: string): string[] => {
    const fm = [`title: ${yamlText(shown)}`, `status: ${input.status && /^[a-z-]+$/i.test(input.status) ? input.status.toLowerCase() : 'todo'}`, 'type: task'];
    if (input.due) fm.push(`due: ${input.due}`);
    if (input.start) fm.push(`start: ${input.start}`);
    if (input.priority && /^[A-Z]$/.test(input.priority)) fm.push(`priority: ${input.priority}`);
    if (input.repeat && /^\+?\d{1,3}[dwmy]$/i.test(input.repeat)) fm.push(`repeat: ${input.repeat.toLowerCase()}`);
    fm.push(`created: ${input.created}`);
    if (input.completed) fm.push(`completed: ${input.completed}`);
    if (input.project) fm.push(`project: ${yamlText(input.project.name)}`);
    if (input.source) fm.push(`source: ${JSON.stringify(input.source)}`);
    fm.push(`tags: ${flow(clean(input.tags, /^#/))}`, `people: ${flow(clean(input.people, /^@/))}`);
    return fm;
  };
  const dir = `${input.project?.dir ? `${input.project.dir}/` : ''}tasks`;
  const base = taskFileName(title);
  for (let n = 1; n < 1000; n++) {
    const path = `${dir}/${base}${n > 1 ? ` ${n}` : ''}.md`;
    // A second task with the same name gets " 2" in its title too, so titles stay unique.
    const fm = build(n > 1 ? `${title} ${n}` : title);
    try {
      await storage.create(path, `---\n${fm.join('\n')}\n---\n\n`);
      await index.refreshFile(path);
      return { path, line: 2, before: '', after: fm[0] as string, written: true, taskId: `${path}:3` };
    } catch (e) {
      if (!(e instanceof ExistsError)) throw e;
    }
  }
  throw new Error('Could not find a free name for that task.');
}
