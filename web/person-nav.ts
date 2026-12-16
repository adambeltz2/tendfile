import { loadScreen, screens } from './lazy-screens';
import { notes } from './notes-state';
import { state } from './store';

/** The note a person's page was opened from, so the page can offer a way back to it (and to the line that named them). */
export interface PersonFrom {
  path: string;
  title: string;
  line?: number;
}

/** The note showing in the editor right now, if there is one: where a person's page is being opened from. */
export function currentNoteAsFrom(line?: number): PersonFrom | undefined {
  const path = notes.path;
  if (!path || (state.screen !== 'notes' && state.screen !== 'tasks')) return undefined;
  return { path, title: state.index?.notes.get(path)?.title ?? path, line };
}

/** Open a person's page. The People screen is loaded the first time it is asked for. */
export async function openPersonPage(key: string, from?: PersonFrom): Promise<void> {
  await loadScreen('people');
  screens.people?.openPerson(key, from);
}
