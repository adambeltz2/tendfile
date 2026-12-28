import { startCompletion } from '@codemirror/autocomplete';
import { indentLess, indentMore, undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { cycleHeading, frontmatterLength, minimalChange, setDue, toggleTask, type LineEdit } from '../src/task-line';
import { dueChoices, nest, onListLine, toggleMark } from './editor';
import { openTablePicker } from './table-picker';

/**
 * The keyboard bar for a phone: a row of one-tap buttons above the on-screen keyboard, so a task does not take a trip to the
 * symbol keys for `- [ ]` and `due:`. It shows only for a touch screen while the soft keyboard is up (the `data-kb` flag set in
 * `main.ts`) and an editor has the cursor. Every button is one ordinary editor change, so Undo takes it back and the note
 * saves as it does for typing. The front matter is left alone. **Aa** opens a second row (heading, bold, link, table), and while a
 * table cell has the cursor the bar is a strip for the table (next and previous cell, add a row or column, bold, link), since a phone
 * has no Tab key. The strip presses the table's own tools, so a table is edited the one way. It lives in its own file and nothing depends on it.
 */

let installed = false;

export function installKeyboardBar(today: () => string): void {
  if (installed || !window.matchMedia('(pointer: coarse)').matches) return;
  installed = true;
  const root = document.documentElement;
  let current: EditorView | undefined;
  let bar: HTMLElement | undefined;

  const btn = (label: string, aria: string, run: () => void, cls = ''): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `kb-b ${cls}`.trim();
    b.textContent = label;
    b.setAttribute('aria-label', aria);
    // Keep the cursor and the keyboard where they are: a press on the bar must not take the focus.
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', run);
    return b;
  };

  /** Apply a one-line edit to the line under the cursor as the smallest change, and put the cursor where the edit says. */
  const lineEdit = (make: (line: string, cursor: number) => LineEdit): void => {
    const view = current;
    if (!view) return;
    const head = view.state.doc.lineAt(view.state.selection.main.head);
    if (head.from < frontmatterLength(view.state.doc.toString())) return;
    const edit = make(head.text, view.state.selection.main.head - head.from);
    const c = minimalChange(head.text, edit.text);
    view.dispatch({
      changes: { from: head.from + c.at, to: head.from + c.at + c.remove, insert: c.insert },
      selection: { anchor: head.from + edit.cursor },
      scrollIntoView: true,
      userEvent: 'input',
    });
    view.focus();
  };

  /** The table cell being edited, if the cursor is in one: its box and the table around it. */
  const cell = (): { ta: HTMLTextAreaElement; table: HTMLElement } | undefined => {
    const a = document.activeElement;
    const ta = a instanceof HTMLTextAreaElement && a.classList.contains('ci') ? a : undefined;
    const table = ta?.closest<HTMLElement>('.cm-table');
    return ta && table ? { ta, table } : undefined;
  };
  /** Press one of the table's own tools by its label, so the strip and the table's toolbar do the same thing. */
  const tableTool = (label: string): void => {
    cell()?.table.querySelector<HTMLButtonElement>(`.tb button[aria-label="${label}"]`)?.click();
  };
  const moveCell = (back: boolean): void => {
    const c = cell();
    if (c) c.ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: back, bubbles: true, cancelable: true }));
  };

  const wikiLink = (): void => {
    const view = current;
    if (!view) return;
    const at = view.state.selection.main.head;
    const prev = at > 0 ? view.state.sliceDoc(at - 1, at) : '';
    const text = prev && !/\s/.test(prev) ? ' [[' : '[[';
    view.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, userEvent: 'input.type' });
    view.focus();
    startCompletion(view);
  };

  const symbol = (ch: string): void => {
    const view = current;
    if (!view) return;
    const at = view.state.selection.main.head;
    const prev = at > 0 ? view.state.sliceDoc(at - 1, at) : '';
    const text = prev && !/\s/.test(prev) ? ` ${ch}` : ch;
    view.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, userEvent: 'input.type' });
    view.focus();
    startCompletion(view);
  };

  const build = (): HTMLElement => {
    const el = document.createElement('div');
    el.className = 'kbd-bar';
    el.setAttribute('role', 'toolbar');
    el.setAttribute('aria-label', 'Writing shortcuts');
    const main = document.createElement('div');
    main.className = 'kb-row kb-main';
    const due = document.createElement('div');
    due.className = 'kb-row kb-due';
    due.hidden = true;
    const fmt = document.createElement('div');
    fmt.className = 'kb-row kb-fmt';
    fmt.hidden = true;
    const tbl = document.createElement('div');
    tbl.className = 'kb-row kb-tbl';
    tbl.hidden = true;
    let row: 'main' | 'due' | 'fmt' = 'main';
    const rows = (): void => {
      const inCell = !!cell();
      main.hidden = inCell || row !== 'main';
      due.hidden = inCell || row !== 'due';
      fmt.hidden = inCell || row !== 'fmt';
      tbl.hidden = !inCell;
    };
    el.addEventListener('kb-refresh', rows);
    const showRow = (r: 'main' | 'due' | 'fmt'): void => {
      row = r;
      rows();
    };
    const showDue = (on: boolean): void => showRow(on ? 'due' : 'main');
    main.append(
      btn('☐ Task', 'Make this line a task, or take the box off', () => lineEdit(toggleTask), 'kb-wide'),
      btn('Due', 'Set a due date', () => showDue(true), 'kb-wide'),
      btn('→', 'Indent this item', () => current && onListLine(current) && nest(current, indentMore)),
      btn('←', 'Outdent this item', () => current && onListLine(current) && nest(current, indentLess)),
      btn('#', 'Add a tag', () => symbol('#')),
      btn('@', 'Mention a person', () => symbol('@')),
      btn('Aa', 'More: heading, bold, link, table', () => showRow('fmt')),
      btn('↶', 'Undo', () => {
        if (current) undo(current);
        current?.focus();
      }),
    );
    const pickDay = (iso: string): void => {
      showDue(false);
      lineEdit((line, cursor) => setDue(line, cursor, iso));
    };
    for (const [label, iso] of dueChoices(today())) {
      // Short labels, so the row fits a phone: Today, Tomorrow, Next Mon, In a week.
      due.append(btn(label.replace('Next Monday', 'Mon').replace('In a week', '+1 wk'), `${label}, ${iso}`, () => pickDay(iso), 'kb-wide'));
    }
    const pick = document.createElement('input');
    pick.type = 'date';
    pick.className = 'kb-date';
    pick.setAttribute('aria-label', 'Pick a date');
    pick.addEventListener('change', () => {
      if (pick.value) pickDay(pick.value);
      pick.value = '';
    });
    due.append(
      pick,
      btn('×', 'Back to the shortcuts', () => showDue(false)),
    );
    fmt.append(
      btn('H', 'Heading: step through heading levels', () => lineEdit(cycleHeading), 'kb-wide'),
      btn('B', 'Bold', () => current && toggleMark(current, '**'), 'kb-wide'),
      btn('[[', 'Link to a note', wikiLink, 'kb-wide'),
      btn(
        'Table',
        'Insert a table',
        () => {
          const view = current;
          if (!view) return;
          const at = view.state.selection.main.head;
          openTablePicker(view, at, at);
        },
        'kb-wide',
      ),
      btn('×', 'Back to the shortcuts', () => showRow('main')),
    );
    tbl.append(
      btn('◂', 'Previous cell', () => moveCell(true)),
      btn('▸', 'Next cell', () => moveCell(false)),
      btn('+ Row', 'Add a row below', () => tableTool('Add a row below'), 'kb-wide'),
      btn('+ Col', 'Add a column to the right', () => tableTool('Add a column to the right'), 'kb-wide'),
      btn('B', 'Bold', () => tableTool('Bold (Ctrl or Cmd+B)')),
    );
    el.append(main, due, fmt, tbl);
    return el;
  };

  const place = (): void => {
    const vv = window.visualViewport;
    const covered = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    root.style.setProperty('--kb-covered', `${Math.round(covered)}px`);
  };

  const update = (): void => {
    const show = !!current && current.dom.isConnected && root.hasAttribute('data-kb');
    if (show) {
      // Built fresh each time it opens, since the days it offers are worked out from today.
      if (!bar || bar.hidden) {
        bar?.remove();
        bar = document.body.appendChild(build());
      }
      bar.hidden = false;
      bar.dispatchEvent(new Event('kb-refresh')); // main shortcuts, or the table strip while a table cell has the cursor
      place();
      root.setAttribute('data-kbbar', '');
    } else {
      if (bar) bar.hidden = true;
      root.removeAttribute('data-kbbar');
    }
  };

  document.addEventListener('focusin', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest?.('.kbd-bar')) return;
    const ed = t.closest?.('.cm-content') ? EditorView.findFromDOM(t.closest('.cm-editor') as HTMLElement) : null;
    current = ed ?? undefined;
    update();
  });
  document.addEventListener('focusout', (e) => {
    const next = e.relatedTarget as HTMLElement | null;
    if (next?.closest?.('.kbd-bar') || next?.closest?.('.cm-content')) return;
    window.setTimeout(() => {
      const a = document.activeElement as HTMLElement | null;
      if (a?.closest?.('.kbd-bar') || a?.closest?.('.cm-content')) return;
      current = undefined;
      update();
    }, 0);
  });
  new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['data-kb'] });
  window.visualViewport?.addEventListener('resize', place);
  window.visualViewport?.addEventListener('scroll', place);
}
