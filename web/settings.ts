import { AUTOSAVE_SECONDS, CONFIG_PATH, loadConfig, setConfigValue, undoConfigChange, type ConfigChange } from '../src/config';
import { setTextWidth, textWidthFull } from './text-width';
import { errorMessage, render, state, writeFailure } from './store';
import { esc } from './util';

/**
 * Settings. Two kinds: the ones that belong to the folder, kept in `.tendfile/config.md` so they follow it to every device and can be
 * edited in any editor, and the ones that belong to this device (line width; Light | Dark | Auto and the palette are in the ⋯ menu).
 * A change edits one line of the file, shows that line before and after, and can be undone.
 */
export const settingsState = {
  done: undefined as undefined | { change: ConfigChange; undone?: boolean },
  error: '',
};

export function openList(): void {
  settingsState.error = '';
}

const secondsLabel = (s: number): string => `${s} second${s === 1 ? '' : 's'}`;

function choice(attr: string, value: string, label: string, on: boolean): string {
  return `<button class="btn small" ${attr}="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;
}

function doneHtml(): string {
  const d = settingsState.done;
  if (!d) return '';
  const c = d.change;
  return (
    `<div class="diff" role="status"><div class="cap">What changed on disk</div><div class="muted">${esc(c.path)}:${c.line}${c.previous === null ? ' (new file)' : ''}</div>` +
    (c.before ? `<div class="del"><span class="sg">−</span><span>${esc(c.before)}</span></div>` : '') +
    `<div class="add"><span class="sg">+</span><span>${esc(c.after)}</span></div>` +
    (d.undone ? '<div class="muted small">Undone.</div>' : '<div style="margin-top:6px"><button class="btn small" data-set-undo>Undo</button></div>') +
    '</div>'
  );
}

export function html(): string {
  const c = state.config;
  const ms = c.autosaveMs;
  const saveChoices = [...new Set([...AUTOSAVE_SECONDS, ms / 1000])].sort((a, b) => a - b);
  return (
    `<div class="frame" style="grid-template-columns:minmax(0,1fr)"><section class="main settings"><h2 class="title">Settings</h2>` +
    (settingsState.error ? `<div class="notice err small" role="alert">${esc(settingsState.error)}</div>` : '') +
    `<div class="grp" style="margin-top:0">This folder</div><p class="muted small" style="margin:0 0 8px">Kept in <code>${esc(CONFIG_PATH)}</code>, so it goes wherever the folder goes. You can also edit that file in any editor.</p>` +
    `<div class="fld"><b>Week starts on</b><div class="row-gap" role="group" aria-label="Week starts on">${choice('data-set-week', 'monday', 'Monday', c.weekStart === 1)}${choice('data-set-week', 'sunday', 'Sunday', c.weekStart === 0)}</div><div class="muted small">The Calendar’s month and week views.</div></div>` +
    `<div class="fld"><b>Save a note after typing stops for</b><div class="row-gap" role="group" aria-label="Autosave pause">${saveChoices.map((s) => choice('data-set-autosave', String(s), secondsLabel(s), Math.round(s * 1000) === ms)).join('')}</div><div class="muted small">Closing the tab or switching away always saves at once.</div></div>` +
    doneHtml() +
    `<div class="grp">On this device</div>` +
    `<div class="fld"><b>Width of text in a note</b><div class="row-gap" role="group" aria-label="Width of text">${choice('data-set-width', 'full', 'Fill the width', textWidthFull())}${choice('data-set-width', 'reading', 'Reading width', !textWidthFull())}</div><div class="muted small">Light, Dark or Auto, and the colour palette, are in the ⋯ menu.</div></div>` +
    '</section></div>'
  );
}

async function change(key: string, value: string): Promise<void> {
  const { storage } = state;
  if (!storage) return;
  try {
    settingsState.done = { change: await setConfigValue(storage, key, value) };
    settingsState.error = '';
    state.config = (await loadConfig(storage)).config;
  } catch (e) {
    settingsState.error = writeFailure(e) ?? `Could not save the setting. ${errorMessage(e)}`;
  }
  render();
}

export async function click(target: HTMLElement): Promise<boolean> {
  const q = (attr: string): string | undefined => target.closest<HTMLElement>(`[${attr}]`)?.getAttribute(attr) ?? undefined;
  const week = q('data-set-week');
  if (week !== undefined) {
    await change('weekStart', week);
    return true;
  }
  const save = q('data-set-autosave');
  if (save !== undefined) {
    await change('autosaveSeconds', save);
    return true;
  }
  const width = q('data-set-width');
  if (width !== undefined) {
    setTextWidth(width === 'full');
    render();
    return true;
  }
  if (target.closest('[data-set-undo]')) {
    const { storage } = state;
    const d = settingsState.done;
    if (!storage || !d || d.undone) return true;
    try {
      await undoConfigChange(storage, d.change);
      d.undone = true;
      state.config = (await loadConfig(storage)).config;
    } catch (e) {
      settingsState.error = writeFailure(e) ?? `Could not undo. ${errorMessage(e)}`;
    }
    render();
    return true;
  }
  return false;
}
