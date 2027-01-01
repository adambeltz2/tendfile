import { loadConfig, setConfigValue } from '../src/config';
import { ExistsError } from '../src/storage';
import { openNote } from './notes';
import { errorMessage, render, state, today, writeFailure } from './store';

/**
 * The first-run card: a folder with no notes in it is asked how the week runs and offered a Welcome note. Nothing is written until a
 * button is pressed, and Done (which writes `setup: done` to `.tendfile/config.md`) keeps the card from coming back.
 */
const run = { error: '' };

const WELCOME = (day: string): string =>
  `---\ntitle: Welcome\ntype: note\ncreated: ${day}\n---\n# Welcome\n\nThis is a plain markdown file in your folder. Everything in tendfile is: notes, tasks, projects and links are ordinary files you can open in any editor.\n\n- Write a task anywhere with a checkbox: - [ ] call Dana due:tomorrow\n- Link to another note with [[double brackets]].\n- Tag with #words, and mention people with @names.\n- The ⋯ menu has the cheat sheet with every shortcut.\n\n`;

export function html(): string {
  if (!state.index || state.index.notes.size !== 0 || state.config.setupDone || state.screen !== 'home') return '';
  const c = state.config;
  const wk = (v: string, label: string, on: boolean): string => `<button class="btn small" data-fr-week="${v}" aria-pressed="${on}">${label}</button>`;
  return (
    '<div class="notice" role="group" aria-label="Set up this folder"><b>This folder has no notes yet.</b> tendfile keeps everything as plain markdown files here, so a note you write is a file you can open anywhere. Nothing is written until you choose.' +
    `<div class="fld" style="margin-top:8px"><b>Week starts on</b> <span class="row-gap" role="group" aria-label="Week starts on">${wk('monday', 'Monday', c.weekStart === 1)}${wk('sunday', 'Sunday', c.weekStart === 0)}</span></div>` +
    (run.error ? `<div class="notice err small" role="alert">${run.error}</div>` : '') +
    '<div class="row-gap" style="margin-top:8px"><button class="btn primary" data-fr-welcome>Add a Welcome note</button><button class="btn" data-fr-done>Start with an empty folder</button></div></div>'
  );
}

async function guarded(fn: () => Promise<void>): Promise<void> {
  try {
    run.error = '';
    await fn();
  } catch (e) {
    run.error = (writeFailure(e) ?? `Could not save. ${errorMessage(e)}`).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  }
  render();
}

export async function click(target: HTMLElement): Promise<boolean> {
  const { storage, index } = state;
  if (!storage || !index) return false;
  const week = target.closest<HTMLElement>('[data-fr-week]')?.dataset.frWeek;
  if (week) {
    await guarded(async () => {
      await setConfigValue(storage, 'weekStart', week);
      state.config = (await loadConfig(storage)).config;
    });
    return true;
  }
  if (target.closest('[data-fr-done]')) {
    await guarded(async () => {
      await setConfigValue(storage, 'setup', 'done');
      state.config = (await loadConfig(storage)).config;
    });
    return true;
  }
  if (target.closest('[data-fr-welcome]')) {
    await guarded(async () => {
      try {
        await storage.create('Welcome.md', WELCOME(today()));
      } catch (e) {
        if (!(e instanceof ExistsError)) throw e;
      }
      await index.refreshFile('Welcome.md');
      await setConfigValue(storage, 'setup', 'done');
      state.config = (await loadConfig(storage)).config;
      await openNote('Welcome.md');
    });
    return true;
  }
  return false;
}
