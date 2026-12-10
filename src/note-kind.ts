import type { Note } from './parse';
import { isProjectNote } from './projects';

/** What a note is, for the icon beside it in lists. Read from the note itself (its `type`, and a task's `status`), never from the folder it sits in. */
export type NoteKind = 'project' | 'person' | 'task' | 'meeting' | 'journal' | 'note';

export const KIND_LABEL: Record<NoteKind, string> = {
  project: 'Project',
  person: 'Person',
  task: 'Task',
  meeting: 'Meeting',
  journal: 'Journal',
  note: 'Note',
};

/** A person's own note: `type: person`. */
export const isPersonNote = (n: Note): boolean => noteKind(n) === 'person';

export function noteKind(n: Note): NoteKind {
  const type = (n.type ?? '').trim().toLowerCase();
  if (isProjectNote(n)) return 'project';
  if (n.fileTask || type === 'task') return 'task';
  if (type === 'person' || type === 'people') return 'person';
  if (type === 'meeting') return 'meeting';
  if (type === 'journal' || type === 'daily') return 'journal';
  return 'note';
}

/**
 * A note that does not say what it is: no `type`, and not a project (`active`, `sortOrder`) or task file. A file brought in
 * from outside is untended until someone says what it is. Where it sits decides nothing, and `type: note` is an answer.
 */
export function isUntended(n: Note): boolean {
  return !(n.type ?? '').trim() && !n.fileTask && !isProjectNote(n);
}
