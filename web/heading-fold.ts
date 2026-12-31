import { Decoration, EditorView, keymap, WidgetType, type DecorationSet } from '@codemirror/view';
import { EditorSelection, Facet, StateEffect, StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { foldedLines, foldKeys, sections } from '../src/fold';

/**
 * Fold a heading's section: a small arrow at the right end of each heading that has text under it hides that text behind one line
 * ("12 lines hidden"). Folding changes only what is drawn: the lines stay in the file, in search, in copies and in X-ray, which shows everything.
 * Which headings are folded is remembered for the note (by the heading's level and words, so it survives edits above it), never written into it.
 * A cursor that lands in a hidden section (an arrow key, Find, a jump) opens it.
 */

/** Fold or unfold the heading whose line starts at this position. */
const toggleFold = StateEffect.define<number>();
/** Replace which headings are folded (start positions of their lines): Fold all, Fold level, Unfold all. */
const setFolds = StateEffect.define<number[]>();
/** Where the remembered folds of the open note come from, asked when the editor is made. */
export const foldMemory = Facet.define<{ get: () => string[]; set: (keys: string[]) => void }, { get: () => string[]; set: (keys: string[]) => void }>({
  combine: (v) => v[0] ?? { get: () => [], set: () => undefined },
});

interface FoldState {
  /** Start positions of the folded headings' lines. */
  at: number[];
  keys: string;
  deco: DecorationSet;
}

class Chevron extends WidgetType {
  constructor(readonly folded: boolean) {
    super();
  }
  eq(o: Chevron): boolean {
    return o.folded === this.folded;
  }
  toDOM(view: EditorView): HTMLElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cm-fold-chev';
    b.tabIndex = -1;
    b.textContent = this.folded ? '▸' : '▾';
    b.setAttribute('aria-expanded', String(!this.folded));
    b.setAttribute('aria-label', this.folded ? 'Unfold this section' : 'Fold this section');
    b.title = this.folded ? 'Unfold this section' : 'Fold this section (the text stays in the note)';
    b.addEventListener('mousedown', (e) => {
      e.preventDefault();
      flip(view, view.state.doc.lineAt(view.posAtDOM(b)).from);
    });
    return b;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

class Bar extends WidgetType {
  constructor(readonly count: number) {
    super();
  }
  eq(o: Bar): boolean {
    return o.count === this.count;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement('div');
    el.className = 'cm-fold-bar';
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.setAttribute('aria-label', `Unfold: ${this.count} hidden line${this.count === 1 ? '' : 's'}`);
    el.textContent = `▸ ${this.count} line${this.count === 1 ? '' : 's'} hidden`;
    const open = (e: Event): void => {
      e.preventDefault();
      const start = view.posAtDOM(el);
      flip(view, view.state.doc.lineAt(Math.max(0, start - 1)).from);
    };
    el.addEventListener('mousedown', open);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') open(e);
    });
    return el;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

/** Fold or unfold one heading. Folding moves a cursor that is inside the section to the end of its heading, so it is never left in hidden text. */
function flip(view: EditorView, from: number): void {
  const st = view.state;
  const folding = !st.field(foldField).at.includes(from);
  const line = st.doc.lineAt(from);
  const sec = sections(st.doc.toString()).find((s) => s.line === line.number);
  const to = sec?.bodyTo ? st.doc.line(sec.bodyTo).to : line.to;
  const inside = folding && st.selection.ranges.some((r) => r.to > line.to && r.from <= to);
  view.dispatch({ effects: toggleFold.of(from), ...(inside ? { selection: EditorSelection.cursor(line.to) } : {}) });
  view.focus();
}

function build(state: EditorState, at: number[]): { at: number[]; keys: string; deco: DecorationSet } {
  const text = state.doc.toString();
  const secs = sections(text);
  const byLine = new Map(secs.map((s) => [s.line, s]));
  const kept: number[] = [];
  const items: Range<Decoration>[] = [];
  const open = new Set<number>();
  for (const p of at) {
    const n = state.doc.lineAt(p).number;
    const s = byLine.get(n);
    if (s?.bodyTo && !open.has(n)) {
      open.add(n);
      kept.push(state.doc.line(n).from);
    }
  }
  for (const s of secs) {
    if (!s.bodyTo) continue;
    const line = state.doc.line(s.line);
    const folded = open.has(s.line);
    items.push(Decoration.widget({ widget: new Chevron(folded), side: 1 }).range(line.to));
    if (folded)
      items.push(Decoration.replace({ block: true, widget: new Bar(s.bodyTo - s.line) }).range(state.doc.line(s.line + 1).from, state.doc.line(s.bodyTo).to));
  }
  return { at: kept, keys: foldKeys(text, [...open]).join('\n'), deco: Decoration.set(items, true) };
}

const foldField: StateField<FoldState> = StateField.define<FoldState>({
  create(state) {
    const start = state.facet(foldMemory).get();
    const lines = start.length ? foldedLines(state.doc.toString(), start) : [];
    return build(
      state,
      lines.map((n) => state.doc.line(n).from),
    );
  },
  update(v, tr) {
    let at = tr.docChanged ? v.at.map((p) => tr.changes.mapPos(p, -1)) : v.at;
    let said = false;
    for (const e of tr.effects)
      if (e.is(toggleFold)) {
        said = true;
        const p = tr.state.doc.lineAt(tr.changes.mapPos(e.value, -1)).from;
        at = at.includes(p) ? at.filter((x) => x !== p) : [...at, p];
      } else if (e.is(setFolds)) {
        said = true;
        at = e.value.map((p) => tr.state.doc.lineAt(tr.changes.mapPos(p, -1)).from);
      }
    // A cursor that lands in a hidden section opens it (Find, an arrow key, a jump), unless this very change folded it.
    if (!said && at.length && (tr.docChanged || tr.selection)) {
      const secs = new Map(sections(tr.state.doc.toString()).map((s) => [s.line, s]));
      at = at.filter((p) => {
        const line = tr.state.doc.lineAt(p);
        const s = secs.get(line.number);
        if (!s?.bodyTo) return true;
        const from = tr.state.doc.line(s.line + 1).from;
        const to = tr.state.doc.line(s.bodyTo).to;
        return !tr.state.selection.ranges.some((r) => r.head >= from && r.head <= to);
      });
    }
    if (!tr.docChanged && !said && at === v.at && at.length === v.at.length && !(tr.selection && v.at.length)) return v;
    return build(tr.state, at);
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});

/**
 * Fold every heading that has text under it (or only the headings of one level, so a note shows its outline one level down), or unfold
 * them all. A cursor left in text that is now hidden moves to the end of the outermost folded heading above it. Returns how many headings are folded.
 */
export function foldSections(view: EditorView, level?: number): number {
  const st = view.state;
  const secs = sections(st.doc.toString()).filter((s) => s.bodyTo && (level === undefined || s.level === level));
  const from = secs.map((s) => st.doc.line(s.line).from);
  const head = st.selection.main.head;
  const hit = secs.find((s) => head > st.doc.line(s.line).to && head <= st.doc.line(s.bodyTo).to);
  view.dispatch({ effects: setFolds.of(from), ...(hit ? { selection: EditorSelection.cursor(st.doc.line(hit.line).to) } : {}) });
  return from.length;
}

export function unfoldSections(view: EditorView): void {
  view.dispatch({ effects: setFolds.of([]) });
}

/** The fold nearest the cursor: the deepest heading whose section holds the cursor's line. */
function sectionAtCursor(state: EditorState, folded: boolean): number | undefined {
  const n = state.doc.lineAt(state.selection.main.head).number;
  const at = new Set(state.field(foldField).at.map((p) => state.doc.lineAt(p).number));
  let best: number | undefined;
  for (const s of sections(state.doc.toString())) if (s.bodyTo && s.line <= n && n <= s.bodyTo && at.has(s.line) === folded) best = s.line;
  return best === undefined ? undefined : state.doc.line(best).from;
}

const foldKeys2 = keymap.of([
  {
    key: 'Mod-Alt-[',
    run(view) {
      foldSections(view);
      return true;
    },
  },
  {
    key: 'Mod-Alt-]',
    run(view) {
      unfoldSections(view);
      return true;
    },
  },
  {
    key: 'Ctrl-Shift-[',
    run(view) {
      const p = sectionAtCursor(view.state, false);
      if (p === undefined) return false;
      flip(view, p);
      return true;
    },
  },
  {
    key: 'Ctrl-Shift-]',
    run(view) {
      const p = sectionAtCursor(view.state, true);
      if (p === undefined) return false;
      flip(view, p);
      return true;
    },
  },
]);

/** The fold extension. Pass where the remembered folds are read and written. */
export function headingFold(memory: { get: () => string[]; set: (keys: string[]) => void }): Extension {
  return [
    foldMemory.of(memory),
    foldField,
    foldKeys2,
    EditorView.updateListener.of((u) => {
      const a = u.startState.field(foldField, false)?.keys;
      const b = u.state.field(foldField).keys;
      if (a !== undefined && a !== b) memory.set(b ? b.split('\n') : []);
    }),
  ];
}
