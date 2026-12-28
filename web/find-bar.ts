import { EditorView, Decoration, showPanel, type DecorationSet, type Panel } from '@codemirror/view';
import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { findAll, matchFrom, type Match } from '../src/find';

/**
 * Find in this note: Ctrl/Cmd+F (or Find in this note in the ⋯ menu) opens a small bar at the top of the editor. Matches are
 * marked as you type, the current one is stronger, and Enter / Shift+Enter (or F3) step through them. Plain text, never a
 * pattern. It only reads the note and moves the selection; nothing is written.
 */
interface FindState {
  open: boolean;
  query: string;
  cs: boolean;
  /** The index of the match the bar is on, or -1. */
  current: number;
}

const setFind = StateEffect.define<Partial<FindState>>();

const findField = StateField.define<FindState>({
  create: () => ({ open: false, query: '', cs: false, current: -1 }),
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setFind)) v = { ...v, ...e.value };
    return v;
  },
});

interface Found {
  matches: Match[];
  capped: boolean;
}

/** The matches, worked out again only when the note or the search changes. */
const foundField = StateField.define<Found>({
  create: () => ({ matches: [], capped: false }),
  update(prev, tr) {
    const f = tr.state.field(findField);
    const before = tr.startState.field(findField);
    if (!tr.docChanged && f.open === before.open && f.query === before.query && f.cs === before.cs) return prev;
    if (!f.open || !f.query) return { matches: [], capped: false };
    return findAll(tr.state.doc.toString(), f.query, f.cs);
  },
});

const matchDeco = Decoration.mark({ class: 'cm-find' });
const currentDeco = Decoration.mark({ class: 'cm-find cm-find-cur' });

const decorations = EditorView.decorations.compute([findField, foundField], (state): DecorationSet => {
  const { current } = state.field(findField);
  const { matches } = state.field(foundField);
  if (!matches.length) return Decoration.none;
  return Decoration.set(matches.map((m, i) => (i === current ? currentDeco : matchDeco).range(m.from, m.to)));
});

function countText(state: EditorState): string {
  const f = state.field(findField);
  const { matches, capped } = state.field(foundField);
  if (!f.query) return '';
  if (!matches.length) return 'No matches';
  const n = `${matches.length}${capped ? '+' : ''}`;
  return f.current >= 0 ? `${f.current + 1} of ${n}` : `${n} found`;
}

/** Select match `i` and bring it into view. */
function select(view: EditorView, i: number): void {
  const m = view.state.field(foundField).matches[i];
  if (!m) return;
  view.dispatch({
    selection: { anchor: m.from, head: m.to },
    effects: [setFind.of({ current: i }), EditorView.scrollIntoView(m.from, { y: 'center' })],
  });
}

function step(view: EditorView, backwards: boolean): boolean {
  const { matches } = view.state.field(foundField);
  if (!matches.length) return false;
  const cur = view.state.field(findField).current;
  const sel = view.state.selection.main;
  const i =
    cur >= 0 && matches[cur] && matches[cur]!.from === sel.from
      ? (cur + (backwards ? -1 : 1) + matches.length) % matches.length
      : matchFrom(matches, backwards ? sel.from : sel.to, backwards);
  select(view, i);
  return true;
}

function panel(view: EditorView): Panel {
  const dom = document.createElement('div');
  dom.className = 'cm-find-panel';
  dom.setAttribute('role', 'search');

  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'cm-find-input';
  input.placeholder = 'Find in this note';
  input.setAttribute('aria-label', 'Find in this note');
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.value = view.state.field(findField).query;

  const count = document.createElement('span');
  count.className = 'cm-find-count';
  count.setAttribute('aria-live', 'polite');

  const btn = (cls: string, label: string, text: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `cm-find-btn ${cls}`;
    b.textContent = text;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the focus where it is
    b.addEventListener('click', onClick);
    return b;
  };
  const prev = btn('cm-find-prev', 'Previous match', '↑', () => step(view, true));
  const next = btn('cm-find-next', 'Next match', '↓', () => step(view, false));
  const cs = btn('cm-find-case', 'Match case', 'Aa', () => {
    view.dispatch({ effects: setFind.of({ cs: !view.state.field(findField).cs }) });
    const f = view.state.field(foundField);
    if (f.matches.length) select(view, matchFrom(f.matches, view.state.selection.main.from));
  });
  const close = btn('cm-find-close', 'Close find', '×', () => closeFind(view));

  input.addEventListener('input', () => {
    view.dispatch({ effects: setFind.of({ query: input.value, current: -1 }) });
    const f = view.state.field(foundField);
    if (f.matches.length) select(view, matchFrom(f.matches, view.state.selection.main.from)); // jump to the first match from the cursor, keeping the focus here
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      step(view, e.shiftKey);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeFind(view);
    } else if (e.key === 'F3' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g')) {
      e.preventDefault();
      step(view, e.shiftKey);
    }
  });

  dom.append(input, count, prev, next, cs, close);
  const paint = (state: EditorState): void => {
    count.textContent = countText(state);
    cs.setAttribute('aria-pressed', String(state.field(findField).cs));
    cs.classList.toggle('on', state.field(findField).cs);
    input.classList.toggle('none', !!state.field(findField).query && !state.field(foundField).matches.length);
  };
  paint(view.state);
  return {
    dom,
    top: true,
    mount() {
      input.focus();
      input.select();
    },
    update(u) {
      paint(u.state);
      const q = u.state.field(findField).query;
      if (input.value !== q && document.activeElement !== input) input.value = q;
    },
  };
}

function closeFind(view: EditorView): void {
  view.dispatch({ effects: setFind.of({ open: false, current: -1 }) });
  view.focus();
}

/** Open the bar (or go back to it), with a selection on one line as the text to look for. */
export function openFind(view: EditorView): boolean {
  const sel = view.state.selection.main;
  const picked = !sel.empty && sel.to - sel.from <= 200 ? view.state.sliceDoc(sel.from, sel.to) : '';
  const usable = picked && !picked.includes('\n') ? picked : '';
  const was = view.state.field(findField);
  view.dispatch({ effects: setFind.of({ open: true, ...(usable ? { query: usable, current: -1 } : {}) }) });
  if (was.open) {
    const input = view.dom.querySelector<HTMLInputElement>('.cm-find-input');
    if (input) {
      if (usable) input.value = usable;
      input.focus();
      input.select();
    }
  }
  const f = view.state.field(foundField);
  if (usable && f.matches.length) select(view, matchFrom(f.matches, sel.from));
  return true;
}

export const findKeys = [
  { key: 'Mod-f', run: openFind, preventDefault: true },
  {
    key: 'F3',
    run: (v: EditorView) => v.state.field(findField).open && step(v, false),
    shift: (v: EditorView) => v.state.field(findField).open && step(v, true),
  },
  {
    key: 'Mod-g',
    run: (v: EditorView) => v.state.field(findField).open && step(v, false),
    shift: (v: EditorView) => v.state.field(findField).open && step(v, true),
    preventDefault: true,
  },
  {
    key: 'Escape',
    run: (v: EditorView) => {
      if (!v.state.field(findField).open) return false;
      closeFind(v);
      return true;
    },
  },
];

export const findExtension: Extension = [findField, foundField, decorations, showPanel.from(findField, (f) => (f.open ? panel : null))];
