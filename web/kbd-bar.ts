import { startCompletion } from '@codemirror/autocomplete';
import { indentLess, indentMore, undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { frontmatterLength, minimalChange, setDue, toggleTask, type LineEdit } from '../src/task-line';
import { dueChoices, nest, onListLine } from './editor';

/**
 * The keyboard bar for a phone: a row of one-tap buttons above the on-screen keyboard, so a task does not take a trip to the
 * symbol keys for `- [ ]` and `due:`. It shows only for a touch screen while the soft keyboard is up (the `data-kb` flag set in
 * `main.ts`) and an editor has the cursor. Every button is one ordinary editor change, so Undo takes it back and the note
 * saves as it does for typing. The front matter is left alone. It lives in its own file and nothing depends on it.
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
    const showDue = (on: boolean): void => {
      main.hidden = on;
      due.hidden = !on;
    };
    main.append(
      btn('☐ Task', 'Make this line a task, or take the box off', () => lineEdit(toggleTask), 'kb-wide'),
      btn('Due', 'Set a due date', () => showDue(true), 'kb-wide'),
      btn('→', 'Indent this item', () => current && onListLine(current) && nest(current, indentMore)),
      btn('←', 'Outdent this item', () => current && onListLine(current) && nest(current, indentLess)),
      btn('#', 'Add a tag', () => symbol('#')),
      btn('@', 'Mention a person', () => symbol('@')),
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
    el.append(main, due);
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
