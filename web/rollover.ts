import { fmtDateLong } from '../src/dates';
import { makeJournalWithRollover, planRollover, type Block } from '../src/rollover';
import { around, openNote } from './notes';
import { notes as noteState, setStatus } from './notes-state';
import { errorMessage, render, rescan, state, writeFailure } from './store';
import { esc } from './util';

/**
 * Starting a day's journal when the journal before it has unfinished tasks: a step that shows the lines exactly as they are and
 * asks. Nothing is written until a button is pressed; "Start without them" makes the journal as it always was.
 */
export type RolloverModal = {
  step: 'rollover';
  date: string;
  from: string;
  fromDate: string;
  blocks: Block[];
  /** Which blocks come along (indexes into `blocks`). */
  picked: number[];
  error: string;
  busy?: boolean;
};

/** Offer the roll-over for `date` if there is something to roll over. Returns false when there is not (the caller makes the journal as usual). */
export async function offer(date: string): Promise<boolean> {
  const { storage, index } = state;
  if (!storage || !index || state.modal) return false;
  const plan = await planRollover(storage, index, date).catch(() => undefined);
  if (!plan) return false;
  state.modal = {
    step: 'rollover',
    date,
    from: plan.from.path,
    fromDate: plan.from.date,
    blocks: plan.blocks,
    picked: plan.blocks.map((_, i) => i),
    error: '',
  };
  render();
  return true;
}

const plural = (n: number): string => `${n} task${n === 1 ? '' : 's'}`;

function buttons(m: RolloverModal): string {
  const n = m.picked.length;
  const off = m.busy || !n ? ' disabled' : '';
  return (
    `<button class="btn primary" data-act="rollover-move"${off}>${m.busy ? 'Making…' : n ? `Move ${plural(n)} to the new journal` : 'Nothing picked'}</button>` +
    `<button class="btn" data-act="rollover-copy"${off}>Copy instead</button>` +
    `<button class="btn" data-act="rollover-skip"${m.busy ? ' disabled' : ''}>Start without them</button>`
  );
}

export function body(m: RolloverModal): string {
  const rows = m.blocks
    .map(
      (b, i) =>
        `<div class="nm-opt"><input type="checkbox" id="ro-${i}" data-ro="${i}"${m.picked.includes(i) ? ' checked' : ''}><label for="ro-${i}"><pre class="code" style="margin:0;display:inline-block;vertical-align:top;white-space:pre-wrap">${esc(b.lines.join('\n'))}</pre></label></div>`,
    )
    .join('');
  return (
    '<h2>Bring unfinished tasks along?</h2>' +
    `<p class="muted small" style="margin:0 0 8px">The journal for <b>${esc(fmtDateLong(m.fromDate))}</b> has ${plural(m.blocks.length)} still open. These are the lines exactly as they are in it. Untick any you want to leave behind.</p>` +
    rows +
    '<p class="muted small" style="margin:8px 0">Move takes the lines out of that journal, only where they are still exactly as shown. Copy leaves that journal as it is. Nothing is written until you press a button.</p>' +
    (m.error ? `<div class="notice err small">${esc(m.error)}</div>` : '') +
    `<div class="row-gap" id="ro-actions">${buttons(m)}</div>`
  );
}

/** A box ticked or cleared: keep the choice and redraw only the buttons. */
export function input(m: RolloverModal, t: HTMLInputElement): boolean {
  const i = t.dataset.ro;
  if (i === undefined) return false;
  const n = Number(i);
  m.picked = t.checked ? [...new Set([...m.picked, n])].sort((a, b) => a - b) : m.picked.filter((x) => x !== n);
  const box = document.getElementById('ro-actions');
  if (box) box.innerHTML = buttons(m);
  return true;
}

async function make(m: RolloverModal, mode: 'move' | 'copy' | 'none'): Promise<void> {
  const { storage, index } = state;
  const template = state.templates.find((x) => x.name === 'Daily journal');
  if (!storage || !index || !template || m.busy) return;
  m.busy = true;
  m.error = '';
  render();
  try {
    const picked = mode === 'none' ? [] : m.blocks.filter((_, i) => m.picked.includes(i));
    const r = await around(() => makeJournalWithRollover(storage, index, template, m.date, m.from, picked, mode === 'move' ? 'move' : 'copy'));
    state.modal = undefined;
    if (picked.length) {
      state.log = {
        path: r.path,
        line: 1,
        before: '',
        after: r.added[0] ?? '',
        written: true,
        more: [
          ...r.added.slice(1).map((l) => ({ path: r.path, line: 0, before: '', after: l })),
          ...r.removed.map((x) => ({ path: m.from, line: x.line, before: x.text, after: '' })),
        ],
      };
    }
    await openNote(r.path);
    if (picked.length) {
      noteState.sideTab = 'history'; // the readout of what was written sits at the top of History
      render();
    }
    if (picked.length)
      setStatus(
        mode === 'move'
          ? `Moved ${plural(picked.length - r.left)} here from ${fmtDateLong(m.fromDate)}${r.left ? `; ${plural(r.left)} had been edited there, so ${r.left === 1 ? 'it was' : 'they were'} left in place` : ''}.`
          : `Copied ${plural(picked.length)} here from ${fmtDateLong(m.fromDate)}.`,
      );
  } catch (e) {
    m.busy = false;
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    m.error = friendly ?? `Could not make the journal. ${errorMessage(e)}`;
    render();
  }
}

export async function click(m: RolloverModal, act: string | undefined): Promise<boolean> {
  if (act === 'rollover-move') await make(m, 'move');
  else if (act === 'rollover-copy') await make(m, 'copy');
  else if (act === 'rollover-skip') await make(m, 'none');
  else return false;
  return true;
}
