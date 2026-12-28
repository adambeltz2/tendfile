import { journalFor, listJournals } from '../src/journal';
import { createFromTemplate } from '../src/templates';
import { errorMessage, render, rescan, state, writeFailure } from './store';
import { openNote } from './notes';
import * as rollover from './rollover';

/**
 * Journal entries are notes of `type: journal`, one a day, and they live on the Calendar with everything else. This is the
 * small part that makes one from the Daily journal template and opens one that exists, for the buttons on Home and in
 * the Calendar. Nothing is stored apart from the notes.
 */
let creating = false;

/** Make the journal for a day from the Daily journal template, then open it. */
export async function startJournal(date: string): Promise<void> {
  const { storage, index } = state;
  const t = state.templates.find((x) => x.name === 'Daily journal');
  if (!storage || !index || !t || creating) return;
  creating = true;
  try {
    // If the journal before this day has unfinished tasks, ask first whether they come along. Nothing is written until then.
    if (!journalFor(listJournals(index), date) && (await rollover.offer(date))) return;
    const r = await createFromTemplate(storage, index, t, {}, date);
    await openNote(r.path);
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    state.error = friendly ?? `Could not make the journal. ${errorMessage(e)}`;
    render();
  } finally {
    creating = false;
  }
}

/** Clicks on the journal buttons (Home and Calendar). Returns true when it used the click. */
export async function click(target: HTMLElement): Promise<boolean> {
  const q = (attr: string): string | undefined => target.closest<HTMLElement>(`[${attr}]`)?.getAttribute(attr) ?? undefined;
  const open = q('data-journal-open');
  if (open) {
    await openNote(open);
    return true;
  }
  const start = q('data-journal-start');
  if (start) {
    await startJournal(start);
    return true;
  }
  return false;
}
