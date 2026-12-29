import type { VaultIndex } from './index';
import { isTopicNote } from './meetings';
import { isUntended, noteKind } from './note-kind';

/**
 * The notes that link to a note, shown under what each one is (its `type`, and a task's status), never by the folder it sits in. Reading only.
 * Notes that do not say what they are come last, as untended.
 */
export interface BacklinkGroup<T> {
  label: string;
  items: T[];
}

const ORDER = ['Meetings', 'Journal', 'Tasks', 'Projects', 'Topics', 'People', 'Notes', 'Untended'] as const;

function labelOf(index: VaultIndex, path: string): (typeof ORDER)[number] {
  const n = index.notes.get(path);
  if (!n) return 'Notes';
  if (isTopicNote(n)) return 'Topics';
  switch (noteKind(n)) {
    case 'meeting':
      return 'Meetings';
    case 'journal':
      return 'Journal';
    case 'task':
      return 'Tasks';
    case 'project':
      return 'Projects';
    case 'person':
      return 'People';
    default:
      return isUntended(n) ? 'Untended' : 'Notes';
  }
}

/** The links in groups by the kind of note they come from, in a fixed order, each group keeping the order it had. A group with nothing in it is left out. */
export function groupBacklinks<T extends { from: string }>(index: VaultIndex, items: T[]): BacklinkGroup<T>[] {
  const by = new Map<string, T[]>();
  for (const b of items) {
    const label = labelOf(index, b.from);
    by.set(label, [...(by.get(label) ?? []), b]);
  }
  return ORDER.filter((l) => by.has(l)).map((label) => ({ label, items: by.get(label) as T[] }));
}
