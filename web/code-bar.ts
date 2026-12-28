import { EditorView, WidgetType } from '@codemirror/view';
import { codeBlockAt } from '../src/code-block';
import { copyText } from './clip';

/**
 * The small bar at the right end of a fenced code block's opening line: the language word (`sql`) and a Copy button that puts
 * what is between the fences on the clipboard, without the fences. It reads the note when pressed, so it is always current, and
 * it never changes the note.
 */
export class CodeBar extends WidgetType {
  constructor(readonly lang: string) {
    super();
  }
  eq(o: CodeBar): boolean {
    return o.lang === this.lang;
  }
  ignoreEvent(): boolean {
    return true;
  }
  toDOM(view: EditorView): HTMLElement {
    const bar = document.createElement('span');
    bar.className = 'cm-code-bar';
    bar.contentEditable = 'false';
    if (this.lang) {
      const l = document.createElement('span');
      l.className = 'cm-code-lang';
      l.textContent = this.lang;
      bar.appendChild(l);
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cm-code-copy';
    b.textContent = 'Copy';
    b.setAttribute('aria-live', 'polite');
    b.setAttribute('aria-label', this.lang ? `Copy this ${this.lang} code` : 'Copy this code');
    b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the cursor where it is
    b.addEventListener('click', () => void copyBlock(view, bar, b));
    bar.appendChild(b);
    return bar;
  }
}

const resets = new WeakMap<HTMLElement, number>();

async function copyBlock(view: EditorView, bar: HTMLElement, b: HTMLButtonElement): Promise<void> {
  const line = view.state.doc.lineAt(view.posAtDOM(bar)).number - 1;
  const block = codeBlockAt(view.state.doc.toString().split('\n'), line);
  if (!block) return;
  const ok = await copyText(block.body);
  if (!ok) view.focus();
  b.textContent = ok ? 'Copied' : 'Could not copy';
  window.clearTimeout(resets.get(b));
  resets.set(
    b,
    window.setTimeout(() => {
      b.textContent = 'Copy';
    }, 1500),
  );
}
