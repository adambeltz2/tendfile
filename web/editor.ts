import { isSnippetWord } from '../src/snippets';
import { PRIORITY_LETTERS } from '../src/priority';
import { BARE_URL, linkAt, trimUrl, type LinkAt } from '../src/linknote';
import { ADDRESS } from '../src/link-syntax';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { parseDueWord } from '../src/quickline';
import {
  acceptCompletion,
  autocompletion,
  snippet,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from '@codemirror/autocomplete';
import { markdown } from '@codemirror/lang-markdown';
import { Compartment, EditorSelection, EditorState, Facet, StateEffect, StateField, Transaction, type Extension, type Range } from '@codemirror/state';
import { renumberList } from '../src/listnumber';
import { openTablePicker } from './table-picker';
import { pasteLink } from '../src/paste-link';
import { pasteTable } from '../src/paste-table';
import { fenceLang } from '../src/code-block';
import { linkSpan } from '../src/link-preview';
import { describeRecurrence, OBSIDIAN_RE, parseRecurrence, REC_RE } from '../src/recur';
import { foldSections, headingFold, unfoldSections } from './heading-fold';
import { findExtension, findKeys, openFind } from './find-bar';
import { createHighlighter, type LineHighlighter } from '../src/code-highlight';
import { CodeBar } from './code-bar';

let plainPasteUntil = 0;
const HL_MAX_LINES = 600; // a code block is coloured up to this many lines, and lines up to this long: the rest stays plain, so a huge paste cannot slow typing
const HL_MAX_LINE = 1000;
import { tableExtension, tableOptions } from './table-widget';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  hoverTooltip,
  keymap,
  showTooltip,
  tooltips,
  type DecorationSet,
  type Tooltip,
  type ViewUpdate,
} from '@codemirror/view';
import { addDays } from '../src/query';
import type { LinkTarget, SuggestKind } from '../src/vocabulary';

/**
 * The live editor. The text in the editor is the markdown file, character for character.
 * Nothing is converted into a hidden model, so what you see is only ever a styled view of
 * the file. Block markers (`- [ ]`, `#`, `-`) show as a checkbox, a heading and a bullet as
 * soon as they are typed. Inline pieces (**bold**, [[links]], @people, #tags, due dates)
 * render when the cursor leaves the line. X-ray turns all of that off and shows the raw text.
 */

const TASK = /^(\s*)([-*+]) \[( |x|X)\](?= |$)/;
const BULLET = /^(\s*)([-*+]) (?!\[[ xX]\](?: |$))/;
const HEAD = /^(#{1,6}) /;
const FENCE = /^\s*(```|~~~)/;
const DUE = /#?\bdue:(\d{4}-\d{2}-\d{2})/g;

class Checkbox extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }
  eq(o: Checkbox): boolean {
    return o.checked === this.checked;
  }
  toDOM(view: EditorView): HTMLElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `cm-cb${this.checked ? ' on' : ''}`;
    b.textContent = this.checked ? '✓' : '';
    b.setAttribute('aria-label', this.checked ? 'Mark not done' : 'Mark done');
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => {
      const from = view.posAtDOM(b);
      const ch = view.state.doc.sliceString(from + 3, from + 4);
      view.dispatch({ changes: { from: from + 3, to: from + 4, insert: ch === ' ' ? 'x' : ' ' }, userEvent: 'input.toggle' });
    });
    return b;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

class Bullet extends WidgetType {
  toDOM(): HTMLElement {
    const s = document.createElement('span');
    s.className = 'cm-bullet';
    s.textContent = '•';
    return s;
  }
}

/**
 * Where an editor gets an image's bytes from (as a URL it can show).
 * Set per editor by createEditor. A facet, so it is there when the first pictures are drawn (as the editor is made).
 */
const imageOptions = Facet.define<{ load?: (rel: string) => Promise<string | undefined> }, { load?: (rel: string) => Promise<string | undefined> }>({
  combine: (v) => v[0] ?? {},
});
const IMAGE_LINE = new RegExp(String.raw`^\s*!\[([^\]]*)\]\((${ADDRESS})\)\s*$`);
/** `![[photo.png]]` or `![[flow.svg|Flow]]` on a line of its own: a picture too, found by name like a link. Only picture files; `![[a note]]` stays text. */
const WIKI_IMAGE_LINE = /^\s*!\[\[([^\]|]+\.(?:png|jpe?g|gif|webp|svg|avif|bmp))(?:\|([^\]]*))?\]\]\s*$/i;

/** An image on a line of its own, shown in place of its markdown until the cursor is on that line. */
class ImageWidget extends WidgetType {
  constructor(
    readonly rel: string,
    readonly alt: string,
  ) {
    super();
  }
  eq(o: ImageWidget): boolean {
    return o.rel === this.rel && o.alt === this.alt;
  }
  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('span');
    wrap.className = 'cm-img';
    wrap.textContent = this.alt || 'Loading image…';
    const { load } = view.state.facet(imageOptions);
    if (/^(https?:|data:)/i.test(this.rel)) this.show(wrap, this.rel);
    else if (load) {
      void load(this.rel).then((url) => {
        if (url) this.show(wrap, url);
        else wrap.textContent = `Image not found: ${this.rel}`;
      });
    }
    return wrap;
  }
  private show(wrap: HTMLElement, url: string): void {
    const img = document.createElement('img');
    img.src = url;
    img.alt = this.alt;
    img.className = 'cm-img-el';
    img.addEventListener('error', () => (wrap.textContent = `Could not show ${this.rel}`));
    img.addEventListener('load', () => wrap.replaceChildren(img));
  }
  ignoreEvent(): boolean {
    return false;
  }
}

const hide = Decoration.replace({});
const mark = (cls: string) => Decoration.mark({ class: cls });
/** A mark with a tooltip: used for a repeat rule, which says in words what it asks for. */
const markTitled = (cls: string, title: string) => Decoration.mark({ class: cls, attributes: { title } });

/** Which lines are frontmatter, and the line number where it ends (0 if none). */
function frontmatterEnd(view: EditorView): number {
  const doc = view.state.doc;
  if (doc.lines < 2 || doc.line(1).text.replace(/\r$/, '') !== '---') return 0;
  for (let n = 2; n <= doc.lines; n++) {
    const t = doc.line(n).text.replace(/\r$/, '');
    if (t === '---' || t === '...') return n;
  }
  return 0;
}

/** The frontmatter of a document: the line number where it ends (0 if none). */
function frontmatterEndOf(doc: EditorState['doc']): number {
  if (doc.lines < 2 || doc.line(1).text.replace(/\r$/, '') !== '---') return 0;
  for (let n = 2; n <= doc.lines; n++) {
    const t = doc.line(n).text.replace(/\r$/, '');
    if (t === '---' || t === '...') return n;
  }
  return 0;
}

/** One line saying what the frontmatter holds, for when it is folded: the type, the dates, the project, how many people. */
function frontmatterSummary(doc: EditorState['doc'], end: number): string {
  const vals = new Map<string, string>();
  for (let n = 2; n < end; n++) {
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*?)\s*$/.exec(doc.line(n).text.replace(/\r$/, ''));
    if (m) vals.set((m[1] as string).toLowerCase(), (m[2] as string).replace(/^["']|["']$/g, ''));
  }
  const bits: string[] = [];
  for (const k of ['type', 'status', 'date', 'due', 'project']) {
    const v = vals.get(k);
    if (v) bits.push(v);
  }
  const people = (vals.get('people') ?? '')
    .replace(/^\[|\]$/g, '')
    .split(',')
    .filter((x) => x.trim()).length;
  if (people) bits.push(`${people} ${people === 1 ? 'person' : 'people'}`);
  const tags = (vals.get('tags') ?? '')
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  if (tags.length)
    bits.push(
      tags
        .slice(0, 3)
        .map((t) => `#${t}`)
        .join(' '),
    );
  return bits.length ? bits.join(' · ') : `${end - 2} propert${end - 2 === 1 ? 'y' : 'ies'}`;
}

/** Open or close the frontmatter (the properties at the top of the file). */
const fmOpen = StateEffect.define<boolean>();

/**
 * The line that stands for the frontmatter. Folded it says what the frontmatter holds and opens it when pressed; open it is a bar above the
 * frontmatter that closes it when pressed. It stays as you left it: clicking elsewhere never folds it.
 */
class FrontmatterBar extends WidgetType {
  constructor(
    readonly summary: string,
    readonly open: boolean,
  ) {
    super();
  }
  eq(o: FrontmatterBar): boolean {
    return o.summary === this.summary && o.open === this.open;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement('div');
    el.className = `cm-fmfold${this.open ? ' open' : ''}`;
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.setAttribute('aria-expanded', String(this.open));
    el.setAttribute('aria-label', this.open ? 'Close the frontmatter' : 'Show the frontmatter');
    el.title = this.open ? 'Close the frontmatter (press again to show it)' : 'Show the frontmatter (the properties at the top of the file)';
    const label = document.createElement('span');
    label.textContent = this.open ? 'Properties' : `Properties · ${this.summary}`;
    const arrow = document.createElement('span');
    arrow.textContent = this.open ? '▾' : '▸';
    el.append(label, arrow);
    const toggle = (e: Event): void => {
      e.preventDefault();
      if (this.open) {
        // Closing: a cursor left inside the hidden lines would be typing into text you cannot see, so it moves to the text below.
        const end = frontmatterEndOf(view.state.doc);
        const to = end ? view.state.doc.line(end).to : 0;
        const inside = view.state.selection.ranges.some((r) => r.to <= to);
        view.dispatch({ effects: fmOpen.of(false), ...(inside ? { selection: { anchor: Math.min(to + 1, view.state.doc.length) } } : {}) });
      } else {
        view.dispatch({ effects: fmOpen.of(true), selection: { anchor: 0 } });
      }
      view.focus();
    };
    el.addEventListener('mousedown', toggle);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') toggle(e);
    });
    return el;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

function frontmatterDecos(state: EditorState, open: boolean): DecorationSet {
  const end = frontmatterEndOf(state.doc);
  if (end === 0) return Decoration.none;
  const summary = frontmatterSummary(state.doc, end);
  if (open) return Decoration.set([Decoration.widget({ block: true, side: -1, widget: new FrontmatterBar(summary, true) }).range(0)]);
  return Decoration.set([Decoration.replace({ block: true, widget: new FrontmatterBar(summary, false) }).range(0, state.doc.line(end).to)]);
}

/**
 * The frontmatter shows as one line until you open it, and stays open until you close it (X-ray shows everything). A cursor that lands in it,
 * from an arrow key or a jump to one of its lines, opens it too. Block decorations need a state field.
 */
const frontmatterFold = StateField.define<{ open: boolean; deco: DecorationSet }>({
  create: (state) => ({ open: true, deco: frontmatterDecos(state, true) }),
  update(v, tr) {
    let open = v.open;
    let said = false;
    for (const e of tr.effects)
      if (e.is(fmOpen)) {
        open = e.value;
        said = true;
      }
    // Only a cursor move you make (an arrow key, a click) or a jump to a line opens it, not the app placing the cursor while it loads a note.
    if (!open && !said && tr.selection && tr.isUserEvent('select')) {
      const end = frontmatterEndOf(tr.state.doc);
      if (end && tr.state.selection.ranges.some((r) => r.to <= tr.state.doc.line(end).to)) open = true;
    }
    if (!tr.docChanged && open === v.open) return v;
    return { open, deco: frontmatterDecos(tr.state, open) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});
const frontmatterFoldOn = [frontmatterFold];

function inline(text: string, base: number, start: number, items: Range<Decoration>[], atomic: Range<Decoration>[]): void {
  const taken: boolean[] = new Array(text.length).fill(false);
  const claim = (a: number, b: number): boolean => {
    for (let i = a; i < b; i++) if (taken[i]) return false;
    for (let i = a; i < b; i++) taken[i] = true;
    return true;
  };
  const hideRange = (a: number, b: number): void => {
    if (b <= a) return;
    const r = hide.range(base + a, base + b);
    items.push(r);
    atomic.push(r);
  };
  const scan = (re: RegExp, fn: (m: RegExpExecArray, s: number, e: number) => void): void => {
    re.lastIndex = start;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const s = m.index + (m[1] !== undefined && re.source.startsWith('(^|\\s)') ? (m[1] ?? '').length : 0);
      const e = m.index + m[0].length;
      if (s >= start && claim(s, e)) fn(m, s, e);
    }
  };

  scan(/`([^`\n]+)`/g, (_m, s, e) => {
    hideRange(s, s + 1);
    items.push(mark('cm-icode').range(base + s + 1, base + e - 1));
    hideRange(e - 1, e);
  });
  scan(/\[\[([^\]\n]+)\]\]/g, (m, s, e) => {
    const inner = m[1] ?? '';
    const bar = inner.indexOf('|');
    const from = bar >= 0 ? s + 2 + bar + 1 : s + 2;
    hideRange(s, from);
    items.push(mark('cm-link cm-int').range(base + from, base + e - 2));
    hideRange(e - 2, e);
  });
  scan(new RegExp(String.raw`\[([^\]\n]+)\]\((${ADDRESS})\)`, 'g'), (m, s, e) => {
    if (text[s - 1] === '!') return;
    const label = m[1] ?? '';
    hideRange(s, s + 1);
    // A link to a web address (or mail, phone and so on) leaves the notes; a path or #heading stays inside them.
    items.push(mark(/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(m[2] ?? '') ? 'cm-link cm-ext' : 'cm-link cm-int').range(base + s + 1, base + s + 1 + label.length));
    hideRange(s + 1 + label.length, e);
  });
  // A web address in the text is a link too, wherever it is not already part of one.
  scan(new RegExp(BARE_URL.source, 'g'), (m, s) => {
    items.push(mark('cm-link cm-ext').range(base + s, base + s + trimUrl(m[0]).length));
  });
  scan(/\*\*([^*\n]+)\*\*/g, (_m, s, e) => {
    hideRange(s, s + 2);
    items.push(mark('cm-bold').range(base + s + 2, base + e - 2));
    hideRange(e - 2, e);
  });
  scan(new RegExp(DUE.source, 'g'), (_m, s, e) => {
    items.push(mark('cm-chip cm-due').range(base + s, base + e));
  });
  // `status:doing` on a checkbox line is a chip like `due:`.
  if (/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/.test(text)) {
    scan(/(^|\s)(status:(?:todo|doing|waiting|done))(?![\w-])/gi, (_m, s, e) => {
      items.push(mark('cm-chip cm-status').range(base + s, base + e));
    });
  }
  // The quieter dates of a task: when it was added (`created:2026-11-21`, Obsidian Tasks' ➕, Dataview's [created:: …]), when it
  // becomes relevant (`start:`, todo.txt's `t:`, 🛫, [start:: …]) and the day it began waiting (`waiting:`). Each is a dashed chip.
  if (/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/.test(text)) {
    const D = String.raw`\d{4}-\d{2}-\d{2}`;
    const quiet: [string, RegExp][] = [
      ['cm-created', new RegExp(String.raw`(^|\s)(created:\s?${D})(?![\w-])`, 'gi')],
      ['cm-created', new RegExp(String.raw`(➕\s*${D})(?![\w-])`, 'g')],
      ['cm-created', new RegExp(String.raw`(\[created::\s*${D}\])`, 'gi')],
      ['cm-start', new RegExp(String.raw`(^|\s)(start:\s?${D})(?![\w-])`, 'gi')],
      ['cm-start', new RegExp(String.raw`(^|\s)(t:${D})(?![\w-])`, 'g')],
      ['cm-start', new RegExp(String.raw`(🛫\s*${D})(?![\w-])`, 'g')],
      ['cm-start', new RegExp(String.raw`(\[start::\s*${D}\])`, 'gi')],
      ['cm-waiting', new RegExp(String.raw`(^|\s)(waiting:\s?${D})(?![\w-])`, 'gi')],
    ];
    for (const [cls, re] of quiet) scan(re, (_m, s, e) => items.push(mark(`cm-chip ${cls}`).range(base + s, base + e)));
  }
  // How a task repeats: `rec:1w`, `rec:+2w`, or Obsidian Tasks' `🔁 every week`. A chip with the rule in words as its tooltip, and a ↻ so it
  // does not rely on colour. The text itself stays as it was written.
  if (/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/.test(text)) {
    for (const re of [new RegExp(REC_RE.source, 'gi'), new RegExp(OBSIDIAN_RE.source, 'gi')]) {
      scan(re, (m, s, e) => {
        const r = parseRecurrence(m[0] ?? '');
        if (!r) return;
        items.push(markTitled('cm-chip cm-recur', `Repeats ${describeRecurrence(r)}`).range(base + s, base + e));
      });
    }
  }
  // `+website` on a checkbox line is the project it belongs to.
  if (/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/.test(text)) {
    scan(/(^|\s)(\+[A-Za-z][\w-]*)(?![\w-])/g, (_m, s, e) => {
      items.push(mark('cm-chip').range(base + s, base + e));
    });
  }
  scan(/(^|\s)(@[\w-]+)/g, (_m, s, e) => {
    items.push(mark('cm-chip cm-mention').range(base + s, base + e));
  });
  scan(/(^|\s)(#[\w/-]*[A-Za-z_][\w/-]*)(?![\w/-]|:\d)/g, (_m, s, e) => {
    items.push(mark('cm-chip cm-tag').range(base + s, base + e));
  });
}

function build(view: EditorView): { all: DecorationSet; atomic: DecorationSet } {
  const doc = view.state.doc;
  const active = new Set<number>();
  for (const r of view.state.selection.ranges) {
    const a = doc.lineAt(r.from).number;
    const b = doc.lineAt(r.to).number;
    for (let n = a; n <= b; n++) active.add(n);
  }
  const fmEnd = frontmatterEnd(view);
  const items: Range<Decoration>[] = [];
  const atomic: Range<Decoration>[] = [];
  let inFence = false;
  let hl: LineHighlighter | undefined; // colours the lines of the open code block, if its language is known
  let hlLines = 0;
  let inComment = false; // inside an HTML comment: <!-- ... -->, which is a note to yourself and is not shown when exported

  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    const text = line.text;
    if (n <= fmEnd) {
      items.push(Decoration.line({ class: 'cm-fm' }).range(line.from));
      continue;
    }
    if (FENCE.test(text)) {
      inFence = !inFence;
      if (inFence) {
        hl = createHighlighter(fenceLang(text));
        hlLines = 0;
        // The opening fence carries the language word and a Copy button at its right end.
        items.push(Decoration.line({ class: 'cm-code cm-code-open' }).range(line.from));
        items.push(Decoration.widget({ widget: new CodeBar(fenceLang(text)), side: 1 }).range(line.to));
      } else items.push(Decoration.line({ class: 'cm-code' }).range(line.from));
      continue;
    }
    if (inFence) {
      items.push(Decoration.line({ class: 'cm-code' }).range(line.from));
      // Colour the line for the language on the fence (comments, strings, numbers, keywords). A very long block or line is left plain.
      if (hl && ++hlLines <= HL_MAX_LINES && text.length <= HL_MAX_LINE)
        for (const t of hl.line(text)) items.push(Decoration.mark({ class: `cm-t-${t.kind}` }).range(line.from + t.from, line.from + t.to));
      continue;
    }
    const startsComment: boolean = !inComment && text.trimStart().startsWith('<!--');
    if (inComment || startsComment) {
      items.push(Decoration.line({ class: 'cm-comment' }).range(line.from));
      inComment = !(startsComment ? text.slice(text.indexOf('<!--') + 4) : text).includes('-->');
      continue;
    }
    const isActive = active.has(n);
    const wiki = !isActive ? WIKI_IMAGE_LINE.exec(text) : null;
    const image = !isActive ? (IMAGE_LINE.exec(text) ?? (wiki ? ([wiki[0], wiki[2] ?? '', wiki[1]] as unknown as RegExpExecArray) : null)) : null;
    if (image && line.to > line.from) {
      const r = Decoration.replace({ widget: new ImageWidget(image[2] ?? '', image[1] ?? '') }).range(line.from, line.to);
      items.push(r);
      atomic.push(r);
      continue;
    }
    let inlineFrom = 0;

    const h = HEAD.exec(text);
    const t = TASK.exec(text);
    const b = t ? null : BULLET.exec(text);
    if (h) {
      const level = (h[1] ?? '#').length;
      items.push(Decoration.line({ class: `cm-h cm-h${Math.min(level, 3)}` }).range(line.from));
      if (isActive) items.push(mark('cm-mk').range(line.from, line.from + level + 1));
      else {
        const r = hide.range(line.from, line.from + level + 1);
        items.push(r);
        atomic.push(r);
        inlineFrom = level + 1;
      }
    } else if (t) {
      const indent = (t[1] ?? '').length;
      const checked = (t[3] ?? ' ') !== ' ';
      items.push(Decoration.line({ class: `cm-task${checked ? ' cm-done' : ''}` }).range(line.from));
      const r = Decoration.replace({ widget: new Checkbox(checked) }).range(line.from + indent, line.from + indent + 5);
      items.push(r);
      atomic.push(r);
      inlineFrom = indent + 5;
    } else if (b) {
      const indent = (b[1] ?? '').length;
      items.push(Decoration.line({ class: 'cm-li' }).range(line.from));
      if (isActive) items.push(mark('cm-mk').range(line.from + indent, line.from + indent + 1));
      else {
        const r = Decoration.replace({ widget: new Bullet() }).range(line.from + indent, line.from + indent + 1);
        items.push(r);
        atomic.push(r);
        inlineFrom = indent + 2;
      }
    }
    if (!isActive) inline(text, line.from, inlineFrom, items, atomic);
  }
  return { all: Decoration.set(items, true), atomic: Decoration.set(atomic, true) };
}

const livePreview = ViewPlugin.fromClass(
  class {
    deco: DecorationSet;
    atomic: DecorationSet;
    constructor(view: EditorView) {
      const b = build(view);
      this.deco = b.all;
      this.atomic = b.atomic;
    }
    update(u: ViewUpdate): void {
      if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged) {
        const b = build(u.view);
        this.deco = b.all;
        this.atomic = b.atomic;
      }
    }
  },
  {
    decorations: (v) => v.deco,
    provide: (p) => EditorView.atomicRanges.of((view) => view.plugin(p)?.atomic ?? Decoration.none),
  },
);

function inCode(doc: EditorState['doc'], lineNo: number): boolean {
  let fence = false;
  for (let n = 1; n < lineNo; n++) if (FENCE.test(doc.line(n).text)) fence = !fence;
  return fence;
}

/** A typed `*` or `+` list marker is saved as `-`. Only lines you type on are touched. */
const normalizeMarkers = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged) return tr;
  if (!(tr.isUserEvent('input.type') || tr.annotation(Transaction.userEvent) === 'input')) return tr;
  const doc = tr.newDoc;
  const fixes: { from: number; to: number; insert: string }[] = [];
  const seen = new Set<number>();
  tr.changes.iterChangedRanges((_fa, _ta, fromB, toB) => {
    const a = doc.lineAt(fromB).number;
    const b = doc.lineAt(Math.min(toB, doc.length)).number;
    for (let n = a; n <= b; n++) {
      if (seen.has(n)) continue;
      seen.add(n);
      const line = doc.line(n);
      const m = /^(\s*)([*+]) /.exec(line.text);
      if (m && !inCode(doc, n)) fixes.push({ from: line.from + (m[1] ?? '').length, to: line.from + (m[1] ?? '').length + 1, insert: '-' });
    }
  });
  return fixes.length ? [tr, { changes: fixes, sequential: true }] : tr;
});

/* ---------- date chip menu ---------- */

/** The quick days offered for a due date: today, tomorrow, next Monday and a week on, as [label, YYYY-MM-DD]. */
export function dueChoices(t: string): [string, string][] {
  const dow = new Date(`${t}T00:00:00Z`).getUTCDay();
  return [
    ['Today', t],
    ['Tomorrow', addDays(t, 1)],
    ['Next Monday', addDays(t, (8 - dow) % 7 || 7)],
    ['In a week', addDays(t, 7)],
  ];
}

function openDateMenu(view: EditorView, chip: HTMLElement, today: () => string): void {
  document.querySelector('.date-menu')?.remove();
  const pos = view.posAtDOM(chip);
  const line = view.state.doc.lineAt(pos);
  DUE.lastIndex = 0;
  let found: { from: number; to: number } | undefined;
  for (let m = DUE.exec(line.text); m; m = DUE.exec(line.text)) {
    const from = line.from + m.index + m[0].length - 10;
    if (pos >= line.from + m.index - 1 && pos <= from + 10) found = { from, to: from + 10 };
  }
  if (!found) return;
  const range = found;
  const options = dueChoices(today());
  const menu = document.createElement('div');
  menu.className = 'date-menu';
  menu.setAttribute('role', 'menu');
  const pick = (iso: string): void => {
    view.dispatch({ changes: { from: range.from, to: range.to, insert: iso }, userEvent: 'input.date' });
    menu.remove();
    view.focus();
  };
  for (const [label, iso] of options) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.textContent = `${label} · ${iso.slice(5)}`;
    b.addEventListener('click', () => pick(iso));
    menu.appendChild(b);
  }
  const input = document.createElement('input');
  input.type = 'date';
  input.setAttribute('aria-label', 'Pick a date');
  input.value = view.state.doc.sliceString(range.from, range.to);
  input.addEventListener('change', () => input.value && pick(input.value));
  menu.appendChild(input);
  const rect = chip.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 220))}px`;
  menu.style.top = `${rect.bottom + 4}px`;
  document.body.appendChild(menu);
  const close = (e: Event): void => {
    if (!menu.contains(e.target as Node)) {
      menu.remove();
      document.removeEventListener('mousedown', close, true);
    }
  };
  document.addEventListener('mousedown', close, true);
  menu.querySelector('button')?.focus();
}

/* ---------- type-ahead ---------- */

/** What the editor can offer while typing. The screen supplies it from the vault. */
export interface Suggester {
  links(): LinkTarget[];
  /** The headings of the note a `[[name#` link points to (the open note when the name is empty). */
  headings?(name: string): string[];
  names(kind: SuggestKind): string[];
  /** The notes with `type: snippet`, for the `/` menu: typing `/name` puts the snippet's text at the cursor. */
  snippets?(): { command: string; title: string; detail: string; template: string }[];
  /** Asked for by typing `/tasknote` at the end of a checkbox line: make that line its own task note. */
  makeTask?(line: number): void;
}

function applyLink(insert: string) {
  return (view: EditorView, _c: unknown, from: number, to: number): void => {
    const after = view.state.sliceDoc(to, to + 2);
    const text = insert + (after === ']]' ? '' : ']]');
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + insert.length + 2 }, userEvent: 'input.complete' });
  };
}

const SCALAR_KEYS: Record<string, SuggestKind> = { project: 'projects', type: 'types', status: 'statuses', company: 'companies', series: 'series' };
const STATUS_OPTIONS = [
  { label: 'doing', detail: 'under way', type: 'keyword' },
  { label: 'waiting', detail: 'waiting on someone', type: 'keyword' },
  { label: 'todo', detail: 'not started', type: 'keyword' },
  { label: 'done', detail: 'finished', type: 'keyword' },
];
const PRIORITY_OPTIONS = PRIORITY_LETTERS.map((l) => ({ label: l, detail: l === 'A' ? 'first' : undefined, type: 'keyword' }));
const LIST_KEYS: Record<string, SuggestKind> = { tags: 'tags', people: 'people', attendees: 'people' };

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** Day words offered after `due:`. Choosing one writes the real date, so the file never holds a word. */
function dueOptions(today: string): { label: string; detail: string; apply: string; type: string }[] {
  const fmt = (iso: string): string => `${WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]?.slice(0, 3)} ${iso}`;
  const words = ['today', 'tomorrow', 'next-week', ...WEEKDAYS.slice(1), 'sunday', '2w', '3d'];
  const out: { label: string; detail: string; apply: string; type: string }[] = [];
  for (const w of words) {
    const iso = parseDueWord(w, today);
    if (iso) out.push({ label: w, detail: fmt(iso), apply: iso, type: 'keyword' });
  }
  return out;
}

/** The `/` commands: typed at the start of a line, they put a block in the note. */
function slashOptions(s: Suggester, listAll = false): Completion[] {
  const snippets: Completion[] = (s.snippets?.() ?? []).map((sn) => ({
    // Typing /snippet lists them all as /snippet-name; otherwise each is just /name, beside the commands.
    label: listAll ? `/snippet-${sn.command}` : `/${sn.command}`,
    detail: sn.detail,
    type: 'text',
    section: { name: 'Snippets', rank: 0 },
    // One edit, so Undo takes it back whole; the blanks are fields to Tab through.
    apply: (view, c, from, to) => snippet(sn.template)(view, c, from, to),
  }));
  if (listAll && snippets.length) return snippets;
  return [
    ...snippets,
    {
      label: '/table',
      detail: 'Insert a table',
      type: 'keyword',
      ...(snippets.length ? { section: { name: 'Commands', rank: 1 } } : {}),
      apply: (view, _c, from, to) => openTablePicker(view, from, to), // asks how big, then makes the table
    },
  ];
}

/** `/tasknote` at the end of a checkbox line: the typed word goes, and the line becomes its own task note. */
function taskSlashOptions(
  s: Suggester,
): { label: string; detail: string; apply: (view: EditorView, c: unknown, from: number, to: number) => void; type: string }[] {
  return [
    {
      label: '/tasknote',
      detail: 'Make this its own task note',
      type: 'keyword',
      apply: (view, _c, from, to) => {
        const line = view.state.doc.lineAt(from).number;
        const start = from > 0 && view.state.sliceDoc(from - 1, from) === ' ' ? from - 1 : from; // the space before it goes too
        view.dispatch({ changes: { from: start, to }, selection: { anchor: start }, userEvent: 'input.complete' });
        s.makeTask?.(line);
      },
    },
  ];
}

/** The projects as `+name` tokens: the name with spaces and punctuation as hyphens, which is how a line names one. */
function projectTokens(s: Suggester): { label: string; detail: string; type: string }[] {
  return s.names('projects').map((n) => ({
    label: n
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, ''),
    detail: n,
    type: 'keyword',
  }));
}

function suggestSource(s: Suggester, today: () => string): CompletionSource {
  const options = (kind: SuggestKind) => s.names(kind).map((n) => ({ label: n, type: 'keyword' }));
  return (ctx: CompletionContext): CompletionResult | null => {
    const doc = ctx.state.doc;
    const line = doc.line(doc.lineAt(ctx.pos).number);
    const before = line.text.slice(0, ctx.pos - line.from);
    const fmEnd = (() => {
      if (doc.lines < 2 || doc.line(1).text.replace(/\r$/, '') !== '---') return 0;
      for (let n = 2; n <= doc.lines; n++) {
        const t = doc.line(n).text.replace(/\r$/, '');
        if (t === '---' || t === '...') return n;
      }
      return 0;
    })();

    if (!(fmEnd > 0 && line.number <= fmEnd)) {
      // [[Note#: offer the headings of that note (or of this one for [[#), and finish the link when one is chosen.
      const head = /\[\[([^\]|#\n]*)#([^\]|\n]*)$/.exec(before);
      if (head && s.headings) {
        const typed = head[2] ?? '';
        return {
          from: ctx.pos - typed.length,
          options: s.headings(head[1] ?? '').map((t, i) => ({ label: t, apply: applyLink(t), type: 'text', boost: 99 - Math.min(i, 198) })), // in the order they stand in the note
          validFor: /^[^\]|]*$/,
        };
      }
      const link = /\[\[([^\]|#\n]*)$/.exec(before);
      if (link) {
        const typed = link[1] ?? '';
        return {
          from: ctx.pos - typed.length,
          options: s.links().map((t) => ({ label: t.label, detail: t.detail, apply: applyLink(t.insert), type: 'text' })),
          validFor: /^[^\]|#]*$/,
        };
      }
      const slash = /^\s*(\/[\p{L}\p{N}-]*)$/u.exec(before);
      if (slash) {
        // /snippet (or /snip…) shows only the snippets, as /snippet-name. The list is worked out again when typing moves in or out of that.
        const listAll = isSnippetWord(slash[1] ?? '') && !!s.snippets?.().length;
        return {
          from: ctx.pos - (slash[1] ?? '').length,
          options: slashOptions(s, listAll),
          validFor: (text) => /^\/[\p{L}\p{N}-]*$/u.test(text) && (isSnippetWord(text) && !!s.snippets?.().length) === listAll,
        };
      }
      const taskSlash = /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+\S.*?\s(\/[A-Za-z]*)$/.exec(before);
      if (taskSlash) return { from: ctx.pos - (taskSlash[1] ?? '').length, options: taskSlashOptions(s), validFor: /^\/[A-Za-z]*$/ };
      const due = /(?:^|[\s(])#?due:([A-Za-z0-9+-]*)$/i.exec(before);
      if (due) return { from: ctx.pos - (due[1] ?? '').length, options: dueOptions(today()), validFor: /^[A-Za-z0-9+-]*$/ };
      if (/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/.test(before)) {
        const st = /(?:^|\s)status:([A-Za-z]*)$/i.exec(before);
        if (st) return { from: ctx.pos - (st[1] ?? '').length, options: STATUS_OPTIONS, validFor: /^[A-Za-z]*$/ };
        const plus = /(?:^|\s)\+([\w-]*)$/.exec(before);
        if (plus) return { from: ctx.pos - (plus[1] ?? '').length, options: projectTokens(s), validFor: /^[\w-]*$/ };
      }
      const tag = /(?:^|[\s(])#([\p{L}\p{N}_/-]*)$/u.exec(before);
      if (tag) return { from: ctx.pos - (tag[1] ?? '').length, options: options('tags'), validFor: /^[\p{L}\p{N}_/-]*$/u };
      const who = /(?:^|[\s(])@([\p{L}\p{N}_-]*)$/u.exec(before);
      if (who) return { from: ctx.pos - (who[1] ?? '').length, options: options('people'), validFor: /^[\p{L}\p{N}_-]*$/u };
      return null;
    }

    const m = /^([A-Za-z_][\w-]*)\s*:\s?(.*)$/.exec(before);
    if (!m) return null;
    const key = (m[1] ?? '').toLowerCase();
    const rest = m[2] ?? '';
    if (key === 'due' && !rest.includes('[')) return { from: ctx.pos - rest.length, options: dueOptions(today()), validFor: /^[A-Za-z0-9+-]*$/ };
    if (key === 'priority' && !rest.includes('[')) return { from: ctx.pos - rest.length, options: PRIORITY_OPTIONS, validFor: /^[A-Za-z]*$/ };
    const scalar = SCALAR_KEYS[key];
    if (scalar && !rest.includes('['))
      return {
        from: ctx.pos - rest.length,
        options: options(scalar).filter((o) => o.label.toLowerCase() !== rest.trim().toLowerCase()),
        validFor: scalar === 'companies' || scalar === 'series' ? /^[^\]\n]*$/ : /^[^\s,\]]*$/,
      }; // a company or a series can have spaces
    const list = LIST_KEYS[key];
    if (list) {
      const token = /(?:\[|,)\s*([^,\]]*)$/.exec(rest);
      if (token) return { from: ctx.pos - (token[1] ?? '').length, options: options(list), validFor: /^[^,\]]*$/ };
    }
    return null;
  };
}

/* ---------- public ---------- */

export interface EditorHandle {
  host: HTMLElement;
  view: EditorView;
  getText(): string;
  /** The selected text, or an empty string. */
  getSelection(): string;
  setText(text: string): void;
  setXray(on: boolean): void;
  focus(): void;
  hasFocus(): boolean;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  /** Open the find bar at the top of the note. */
  find(): void;
  /** Fold every heading with text under it, or only those of one level. */
  foldAll(level?: number): void;
  unfoldAll(): void;
  goToLine(line: number): void;
  /** Put the cursor on a line and scroll to it, without taking the keyboard focus. */
  scrollToLine(line: number): void;
  /** Save image files (from a file picker) beside the note and put them in at the cursor, as if pasted. */
  insertImageFiles(files: File[]): Promise<void>;
  goToOffset(offset: number): void;
  /** Select the first place `word` appears (on `line` if given, else anywhere), ignoring case, and scroll to it. */
  selectFirst(word: string, line?: number): void;
  /** Replace the whole text with `next` using the smallest change, so undo and the cursor survive. */
  applyText(next: string): void;
  destroy(): void;
}

/** Insert pasted or dropped images at the cursor, each on its own line. The screen saves the file and says how to link it. */
async function insertImages(view: EditorView, files: File[], save: (f: File) => Promise<string | null>, at?: number): Promise<void> {
  for (const f of files) {
    const md = await save(f).catch(() => null);
    if (!md) continue;
    const pos = at ?? view.state.selection.main.head;
    const line = view.state.doc.lineAt(pos);
    const lead = pos > line.from && line.text.slice(0, pos - line.from).trim() ? '\n' : '';
    const trail = pos < line.to && line.text.slice(pos - line.from).trim() ? '\n' : '\n';
    const text = `${lead}${md}${trail}`;
    view.dispatch({ changes: { from: pos, insert: text }, selection: { anchor: pos + text.length }, userEvent: 'input.paste' });
    at = undefined;
  }
}

const imagesIn = (list: FileList | DataTransferItemList | null | undefined): File[] =>
  [...((list as FileList | undefined) ?? [])].filter((f): f is File => f instanceof File && f.type.startsWith('image/'));

/** How many `*` sit in a row ending just before `pos` (or starting at it, when `after`). */
function starRun(doc: string, pos: number, after: boolean): number {
  let n = 0;
  if (after) while (doc[pos + n] === '*') n++;
  else while (pos - n - 1 >= 0 && doc[pos - n - 1] === '*') n++;
  return n;
}

/**
 * Ctrl/Cmd+B and Ctrl/Cmd+I: wrap the selection in `**` (bold) or `*` (italic), or take the marks off again when
 * they are already there. Italic is told apart from bold by the length of the run of stars, so `**x**` is bold only
 * and `***x***` is both. With nothing selected, a pair is inserted and the cursor goes between.
 */
export function toggleMark(view: EditorView, mark: '**' | '*'): boolean {
  const doc = view.state.doc.toString();
  const len = mark.length;
  const has = (run: number): boolean => (mark === '**' ? run >= 2 : run % 2 === 1);
  const spec = view.state.changeByRange((r) => {
    const sel = doc.slice(r.from, r.to);
    const before = starRun(doc, r.from, false);
    const after = starRun(doc, r.to, true);
    // The marks sit just outside the selection: take them off.
    if (!r.empty && has(before) && has(after)) {
      return {
        changes: [
          { from: r.from - len, to: r.from },
          { from: r.to, to: r.to + len },
        ],
        range: EditorSelection.range(r.anchor - len, r.head - len),
      };
    }
    // The selection includes its own marks: take them off.
    const inside = /^(\*+)([\s\S]*?)(\*+)$/.exec(sel);
    if (inside && inside[2] && has(Math.min((inside[1] as string).length, (inside[3] as string).length)) && !inside[2].startsWith('*')) {
      return { changes: [{ from: r.from, to: r.to, insert: inside[2] }], range: EditorSelection.range(r.from, r.from + inside[2].length) };
    }
    if (r.empty) return { changes: { from: r.from, insert: mark + mark }, range: EditorSelection.range(r.from + len, r.from + len) };
    return {
      changes: [
        { from: r.from, insert: mark },
        { from: r.to, insert: mark },
      ],
      range: EditorSelection.range(r.from + len, r.to + len),
    };
  });
  view.dispatch(spec, { scrollIntoView: true, userEvent: 'input' });
  return true;
}

/** Whether the cursor is on a bullet, numbered or task line, where Tab and Shift+Tab change the nesting. */
export function onListLine(view: EditorView): boolean {
  const line = view.state.doc.lineAt(view.state.selection.main.head).text;
  return /^\s*(?:[-*+]|\d+[.)])\s/.test(line);
}

/** Nest or un-nest the list item under the cursor, then put the numbers of its numbered list back in order. */
export function nest(view: EditorView, change: (v: EditorView) => boolean): boolean {
  if (!change(view)) return false;
  const doc = view.state.doc;
  const lines = doc.toString().split(view.state.lineBreak);
  const at = doc.lineAt(view.state.selection.main.head).number - 1;
  const edits = renumberList(lines, at);
  if (edits.length)
    view.dispatch({
      changes: edits.map((e) => ({ from: doc.line(e.line + 1).from + e.from, to: doc.line(e.line + 1).from + e.to, insert: e.text })),
      userEvent: 'input',
    });
  return true;
}

/** What the hover over a note link shows: the note it points to, or why there is nothing to show. */
export interface LinkPreview {
  kind: 'found' | 'missing' | 'ambiguous';
  title: string;
  /** Where the note is (found), or the notes that match (ambiguous). */
  path?: string;
  /** The opening lines of the note. */
  text?: string;
  more?: boolean;
  matches?: string[];
  /** The heading the link names, when it names one (and `headingMissing` when the note has no such heading, so its opening is shown instead). */
  heading?: string;
  headingMissing?: boolean;
}

/** The card the preview shows: the note's title, where it is and its opening lines, or why there is nothing to show. */
function previewDom(p: LinkPreview): HTMLElement {
  const dom = document.createElement('div');
  dom.className = 'cm-link-preview';
  const title = document.createElement('div');
  title.className = 'cm-lp-title';
  title.textContent = p.heading ? `${p.title} › ${p.heading}` : p.title;
  dom.appendChild(title);
  if (p.kind === 'found') {
    if (p.path) {
      const where = document.createElement('div');
      where.className = 'cm-lp-path';
      where.textContent = p.path;
      dom.appendChild(where);
    }
    if (p.headingMissing) {
      const gone = document.createElement('div');
      gone.className = 'cm-lp-note';
      gone.textContent = `There is no heading “${p.heading}” in this note. Click the link to open the note.`;
      dom.appendChild(gone);
    }
    const body = document.createElement('div');
    body.className = p.text ? 'cm-lp-text' : 'cm-lp-note';
    body.textContent = p.text ? p.text + (p.more ? '\n…' : '') : p.heading && !p.headingMissing ? 'Nothing under this heading.' : 'This note is empty.';
    dom.appendChild(body);
  } else {
    const note = document.createElement('div');
    note.className = 'cm-lp-note';
    note.textContent =
      p.kind === 'missing' ? 'No note by this name yet. Click the link to make it.' : `More than one note matches: ${(p.matches ?? []).join(', ')}.`;
    dom.appendChild(note);
  }
  return dom;
}

/** Hovering a `[[link]]` or `[text](note.md)` shows the first lines of the note it points to (after a short pause), or says it is not made yet. */
function linkHover(preview: (link: LinkAt) => Promise<LinkPreview | null>): Extension {
  return hoverTooltip(
    async (view, pos) => {
      const line = view.state.doc.lineAt(pos);
      const col = pos - line.from;
      const link = linkAt(line.text, col);
      const span = linkSpan(line.text, col);
      if (!link || link.kind === 'url' || !span) return null;
      const p = await preview(link).catch(() => null);
      if (!p) return null;
      return {
        pos: line.from + span.from,
        end: line.from + span.to,
        above: true,
        create: () => ({ dom: previewDom(p) }),
      };
    },
    { hoverTime: 350 },
  );
}

/** How long a finger rests on a link before its preview shows, and how far it may drift (in pixels) before it counts as scrolling. */
export const LONG_PRESS_MS = 500;
const LONG_PRESS_DRIFT = 10;
/** When a long press last showed a preview, so the lift of the finger does not also open the link. */
let touchPreviewAt = 0;
const showTouchPreview = StateEffect.define<Tooltip | null>();

/**
 * On a touch screen there is no hovering, so resting a finger on a `[[link]]` or `[text](note.md)` link for half a second shows the same
 * preview as hovering with a mouse. It stays until the next touch, a scroll or an edit; a short tap still opens the link.
 */
function linkLongPress(preview: (link: LinkAt) => Promise<LinkPreview | null>): Extension {
  const shown = StateField.define<Tooltip | null>({
    create: () => null,
    update(v, tr) {
      for (const e of tr.effects) if (e.is(showTouchPreview)) return e.value;
      return tr.docChanged ? null : v;
    },
    provide: (f) => showTooltip.from(f),
  });
  let timer: number | undefined;
  let at = { x: 0, y: 0 };
  const stop = (): void => {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
  };
  return [
    shown,
    EditorView.domEventHandlers({
      pointerdown(e, view) {
        stop();
        if (e.pointerType !== 'touch') return false;
        if (view.state.field(shown)) view.dispatch({ effects: showTouchPreview.of(null) });
        at = { x: e.clientX, y: e.clientY };
        timer = window.setTimeout(() => {
          timer = undefined;
          const pos = view.posAtCoords(at, false);
          if (pos === null || !overText(view, pos, at.x, at.y)) return;
          const line = view.state.doc.lineAt(pos);
          const link = linkAt(line.text, pos - line.from);
          const span = linkSpan(line.text, pos - line.from);
          if (!link || link.kind === 'url' || !span) return;
          void preview(link)
            .catch(() => null)
            .then((p) => {
              if (!p) return;
              touchPreviewAt = Date.now();
              view.dispatch({
                effects: showTouchPreview.of({ pos: line.from + span.from, end: line.from + span.to, above: true, create: () => ({ dom: previewDom(p) }) }),
              });
            });
        }, LONG_PRESS_MS);
        return false;
      },
      pointermove(e) {
        if (timer !== undefined && Math.hypot(e.clientX - at.x, e.clientY - at.y) > LONG_PRESS_DRIFT) stop();
        return false;
      },
      pointerup: () => (stop(), false),
      pointercancel: () => (stop(), false),
      scroll(_e, view) {
        stop();
        if (view.state.field(shown)) view.dispatch({ effects: showTouchPreview.of(null) });
        return false;
      },
      // The menu or selection a browser may start on a long press would cover the preview.
      contextmenu: () => Date.now() - touchPreviewAt < 1500,
    }),
  ];
}

/**
 * Whether a click at (x, y) is on the text near `pos` rather than in the empty space beside it. `posAtCoords(…, false)` answers with
 * the nearest position for any point, so a click in the blank part of a row, or in the padding to its left, would otherwise count as
 * a click on a link that ends or starts the line. The point has to fall between the characters either side of the position and
 * within the line's height.
 */
function overText(view: EditorView, pos: number, x: number, y: number): boolean {
  const here = view.coordsAtPos(pos);
  if (!here) return false;
  if (y < here.top - 1 || y > here.bottom + 1) return false;
  const line = view.state.doc.lineAt(pos);
  const near = (p: number): { left: number; right: number } | null => {
    const c = view.coordsAtPos(p);
    return c && Math.abs(c.top - here.top) < 2 ? c : null;
  };
  const before = pos > line.from ? near(pos - 1) : null;
  const after = pos < line.to ? near(pos + 1) : null;
  const lo = Math.min(here.left, before?.left ?? here.left);
  const hi = Math.max(here.right, after?.right ?? here.right);
  return x >= lo - 1 && x <= hi + 1;
}

export function createEditor(o: {
  openLink?: (link: LinkAt) => void;
  /** Looks up what a hover over a link shows. Left out, hovering shows nothing. */
  /** Where the folded headings of this note are remembered (read when the editor is made, written when they change). */
  folds?: { get: () => string[]; set: (keys: string[]) => void };
  previewLink?: (link: LinkAt) => Promise<LinkPreview | null>;
  /** A click on an `@name`: the screen shows who they are (a card), with the chip it was drawn on and the line it sits on. */
  onMention?: (name: string, chip: HTMLElement, line: number) => void;
  /** A click on a `#tag`: the screen shows where everything with that tag is listed (a card with the ways there). */
  onTag?: (tag: string, chip: HTMLElement) => void;
  text: string;
  crlf: boolean;
  today: () => string;
  onChange(): void;
  onSave(): void;
  suggest?: Suggester;
  pasteImage?: (f: File) => Promise<string | null>;
  loadImage?: (rel: string) => Promise<string | undefined>;
  /** Whether the frontmatter starts open (it does unless this is false), and a callback for when it opens or closes. */
  frontmatterOpen?: boolean;
  onFrontmatter?: (open: boolean) => void;
}): EditorHandle {
  const mode = new Compartment();
  const host = document.createElement('div');
  host.className = 'editor-host';

  const state = EditorState.create({
    doc: o.text,
    extensions: [
      imageOptions.of({ load: o.loadImage }),
      EditorState.lineSeparator.of(o.crlf ? '\r\n' : '\n'),
      history(),
      keymap.of([
        // Tab finishes the highlighted suggestion. With no list open it is left alone, so Tab still moves focus on.
        { key: 'Tab', run: (view) => acceptCompletion(view) || (onListLine(view) && nest(view, indentMore)) },
        // On a list or task line, Shift+Tab takes an item back out a level. Elsewhere it moves focus on, as usual.
        { key: 'Shift-Tab', run: (view) => onListLine(view) && nest(view, indentLess) },
        ...findKeys,
        { key: 'Mod-b', run: (view) => toggleMark(view, '**') },
        { key: 'Mod-i', run: (view) => toggleMark(view, '*') },
        {
          key: 'Mod-s',
          run: () => {
            o.onSave();
            return true;
          },
        },
        ...defaultKeymap,
        ...historyKeymap,
      ]),
      markdown({ pasteURLAsLink: false }), // the paste handler below makes the link, so Ctrl+Shift+V and the guards in src/paste-link.ts apply
      findExtension,
      EditorView.lineWrapping,
      EditorView.domEventHandlers({
        keydown(ev) {
          // Ctrl+Shift+V (Cmd+Shift+V) pastes as plain text: the next paste is not turned into a table.
          if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.key.toLowerCase() === 'v') plainPasteUntil = Date.now() + 1500;
          return false;
        },
        paste(ev, view) {
          // Cells copied from a spreadsheet or a query result (tabs between cells) become a markdown table, except in code, in the front matter, in a table cell, or after Ctrl+Shift+V.
          if (Date.now() > plainPasteUntil && !(ev.target instanceof HTMLTextAreaElement)) {
            const pasted = ev.clipboardData?.getData('text/plain') ?? '';
            const sel = view.state.selection.main;
            const plan = pasteTable(view.state.doc.toString(), sel.from, sel.to, pasted);
            if (plan) {
              ev.preventDefault();
              view.dispatch({
                changes: { from: plan.from, to: plan.to, insert: plan.insert },
                selection: { anchor: plan.from + plan.insert.length },
                scrollIntoView: true,
                userEvent: 'input.paste',
              });
              return true;
            }
          }
          // A web address pasted over selected words makes a link of them: [words](address). Not after Ctrl+Shift+V, not in a table cell's box, not in code or the front matter.
          if (Date.now() > plainPasteUntil && !(ev.target instanceof HTMLTextAreaElement)) {
            const sel = view.state.selection.main;
            const linked = pasteLink(view.state.doc.toString(), sel.from, sel.to, ev.clipboardData?.getData('text/plain') ?? '');
            if (linked !== undefined) {
              ev.preventDefault();
              view.dispatch({
                changes: { from: sel.from, to: sel.to, insert: linked },
                selection: { anchor: sel.from + linked.length },
                userEvent: 'input.paste',
              });
              return true;
            }
          }
          const files = imagesIn(ev.clipboardData?.files);
          if (!files.length || !o.pasteImage) return false;
          ev.preventDefault();
          void insertImages(view, files, o.pasteImage);
          return true;
        },
        drop(ev, view) {
          const files = imagesIn(ev.dataTransfer?.files);
          if (!files.length || !o.pasteImage) return false;
          ev.preventDefault();
          void insertImages(view, files, o.pasteImage, view.posAtCoords({ x: ev.clientX, y: ev.clientY }) ?? undefined);
          return true;
        },
      }),
      EditorView.contentAttributes.of({ 'aria-label': 'Note text', spellcheck: 'true' }),
      normalizeMarkers,
      // The keyboard bar on a phone covers the foot of the screen: keep the cursor above it.
      EditorView.scrollMargins.of(() => ({ bottom: document.documentElement.hasAttribute('data-kbbar') ? 56 : 0 })),
      ...(o.suggest
        ? [
            autocompletion({ override: [suggestSource(o.suggest, o.today)], icons: false, maxRenderedOptions: 40 }),
            // Draw the list over the page, so a small editor or a phone screen does not clip it.
            tooltips({ parent: document.body, position: 'fixed' }),
          ]
        : []),
      ...(o.previewLink ? [linkHover(o.previewLink), linkLongPress(o.previewLink)] : []),
      tableOptions.of({ openLink: o.openLink }),
      mode.of([livePreview, tableExtension, frontmatterFoldOn, ...(o.folds ? [headingFold(o.folds)] : [])]),
      EditorView.domEventHandlers({
        mousedown(e, view) {
          const el = e.target as HTMLElement;
          if (Date.now() - touchPreviewAt < 1000) {
            e.preventDefault(); // lifting the finger after a long press must not also open the link
            return true;
          }
          // A click on a link goes to the note, whether it is drawn as a link or is still raw text on the line
          // being typed. It is handled on mouse down, before the cursor lands and redraws the line.
          if (o.openLink && e.button === 0 && !e.shiftKey && !e.altKey) {
            const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }, false);
            if (pos !== null && overText(view, pos, e.clientX, e.clientY)) {
              const line = view.state.doc.lineAt(pos);
              const link = linkAt(line.text, pos - line.from);
              if (link) {
                e.preventDefault();
                o.openLink(link);
                return true;
              }
            }
          }
          if (el.classList?.contains('cm-due')) {
            e.preventDefault();
            openDateMenu(view, el, o.today);
            return true;
          }
          if (o.onMention && el.classList?.contains('cm-mention') && e.button === 0 && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            const pos = view.posAtDOM(el);
            o.onMention((el.textContent ?? '').replace(/^@/, ''), el, view.state.doc.lineAt(pos).number);
            return true;
          }
          if (o.onTag && el.classList?.contains('cm-tag') && e.button === 0 && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            o.onTag((el.textContent ?? '').replace(/^#/, ''), el);
            return true;
          }
          return false;
        },
      }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) o.onChange();
        const now = u.state.field(frontmatterFold, false)?.open;
        if (now !== undefined && now !== u.startState.field(frontmatterFold, false)?.open) o.onFrontmatter?.(now);
      }),
    ],
  });
  const view = new EditorView({ state, parent: host });
  if (o.frontmatterOpen === false) view.dispatch({ effects: fmOpen.of(false) });
  const text = (): string => view.state.doc.sliceString(0, view.state.doc.length, view.state.lineBreak);

  return {
    host,
    view,
    getText: text,
    getSelection: () => view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to),
    setText(t) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: t }, effects: fmOpen.of(true) });
    },
    setXray(on) {
      view.dispatch({
        effects: mode.reconfigure(
          on
            ? EditorView.contentAttributes.of({ class: 'cm-xray' })
            : [livePreview, tableExtension, frontmatterFoldOn, ...(o.folds ? [headingFold(o.folds)] : [])],
        ),
      });
    },
    find: () => {
      openFind(view);
      // A menu or the Go to box gives the focus back to what it came from as it closes: take it again for the find box.
      window.setTimeout(() => view.dom.querySelector<HTMLInputElement>('.cm-find-input')?.focus(), 60);
    },
    foldAll: (level) => void foldSections(view, level),
    unfoldAll: () => unfoldSections(view),
    focus: () => view.focus(),
    hasFocus: () => view.hasFocus,
    undo() {
      undo(view);
      view.focus();
    },
    redo() {
      redo(view);
      view.focus();
    },
    canUndo: () => undoDepth(view.state) > 0,
    canRedo: () => redoDepth(view.state) > 0,
    async insertImageFiles(files) {
      if (o.pasteImage)
        await insertImages(
          view,
          files.filter((f) => f.type.startsWith('image/')),
          o.pasteImage,
        );
    },
    scrollToLine(n) {
      const line = view.state.doc.line(Math.max(1, Math.min(n, view.state.doc.lines)));
      view.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }) });
    },
    goToLine(n) {
      const line = view.state.doc.line(Math.max(1, Math.min(n, view.state.doc.lines)));
      view.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }), userEvent: 'select.jump' });
      view.focus();
    },
    selectFirst(word, line) {
      if (!word) return;
      const doc = view.state.doc;
      const scan = (from: number, text: string): boolean => {
        const i = text.toLowerCase().indexOf(word.toLowerCase());
        if (i < 0) return false;
        view.dispatch({
          selection: { anchor: from + i, head: from + i + word.length },
          effects: EditorView.scrollIntoView(from + i, { y: 'center' }),
          userEvent: 'select.jump',
        });
        view.focus();
        return true;
      };
      if (line && line >= 1 && line <= doc.lines && scan(doc.line(line).from, doc.line(line).text)) return;
      scan(0, doc.sliceString(0, doc.length));
    },
    goToOffset(offset) {
      const at = Math.max(0, Math.min(offset, view.state.doc.length));
      view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: 'center' }), userEvent: 'select.jump' });
      view.focus();
    },
    applyText(next) {
      const cur = text();
      if (cur === next) return;
      let s = 0;
      while (s < cur.length && s < next.length && cur[s] === next[s]) s++;
      let ec = cur.length;
      let en = next.length;
      while (ec > s && en > s && cur[ec - 1] === next[en - 1]) {
        ec--;
        en--;
      }
      view.dispatch({ changes: { from: s, to: ec, insert: next.slice(s, en) }, userEvent: 'input.properties' });
    },
    destroy: () => view.destroy(),
  };
}
