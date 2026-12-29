import { colonSlips, withColonSpaces } from './fmfix';
import { ADDRESS, ADDRESS_UNIT, INSIDE } from './link-syntax';
import { parse as parseYaml } from 'yaml';
import { extractInlineStatus, INLINE_STATUS_RE } from './inline-status';
import { extractPriority, normalizePriority, stripPriority } from './priority';
import { parseRecurrence, parseRepeatField, stripRecurrence, type Recurrence } from './recur';

/**
 * Reading is tolerant: any markdown file parses, with or without frontmatter,
 * and several task/date syntaxes are understood. Nothing here ever writes.
 */

export interface LinkRef {
  kind: 'wiki' | 'md';
  target: string;
  line: number; // 1-based
  /** For `[[Note#Heading]]`, the text after the `#` as written. The target is only the note. */
  heading?: string;
}

export interface EmbedRef {
  target: string;
  line: number;
}

export interface InlineTask {
  line: number; // 1-based
  /** Index of the [ ] state character within the line, used for surgical edits. */
  col: number;
  marker: string;
  state: ' ' | 'x';
  /** The full line without its line ending, used to detect that the file moved on. */
  raw: string;
  /** The text of the task as it reads: dates, people, tags and markdown marks removed. */
  title: string;
  /** For a line that is only a link (`- [ ] [[Task note]]`), what it links to. Such a line is a pointer to a task note, not a task. */
  linkTarget?: string;
  due?: string;
  /** It is not relevant before this day: `start:2026-11-25`, todo.txt's `t:`, or Obsidian Tasks' 🛫. */
  start?: string;
  /** When the task was added, from `created:2026-11-21` (or Obsidian Tasks' ➕ date). */
  created?: string;
  /** The day it started waiting, from `waiting:2026-12-08` (written when its status becomes waiting). */
  waiting?: string;
  /** `status:doing` or `status:waiting` on the line. */
  status?: 'doing' | 'waiting';
  /** The day it was finished, if it says so (`done:2026-11-23`). */
  completed?: string;
  /** `rec:1w` (or Obsidian's 🔁 every week): it comes back when finished. */
  recur?: Recurrence;
  /** `(A)` after the checkbox (or an Obsidian Tasks priority emoji): A is first. */
  priority?: string;
  who: string[];
  /** `+website` names on the line: the projects it belongs to, whatever note it is in (lower case, as typed). */
  projects: string[];
  tags: string[];
  /** Checkboxes nested under this one, at any depth: how many, and how many are ticked. */
  sub?: { done: number; total: number };
}

/** A note that is itself a task: frontmatter has `status` and `type: task`. Where the file sits decides nothing. */
export interface FileTask {
  status: string;
  done: boolean;
  due?: string;
  /** `start: 2026-11-25` in the frontmatter. */
  start?: string;
  created?: string;
  /** `waiting: 2026-12-08` in the frontmatter: the day the status became waiting. */
  waiting?: string;
  /** `completed: 2026-11-23` in the frontmatter. */
  completed?: string;
  /** `repeat: weekly` in the frontmatter. */
  recur?: Recurrence;
  /** `priority: A` in the frontmatter. */
  priority?: string;
  statusLine: number; // 1-based line of `status:` in the frontmatter
  statusRaw: string;
}

export interface Note {
  path: string;
  name: string; // file name without extension
  title: string;
  aliases: string[];
  type?: string;
  tags: string[];
  frontmatter: Record<string, unknown>;
  frontmatterError?: string;
  /** File lines (1-based) in the frontmatter that are missing the space after a colon, when that is what made it unreadable. */
  frontmatterFixLines?: number[];
  headings: { level: number; text: string; line: number }[];
  links: LinkRef[];
  embeds: EmbedRef[];
  tasks: InlineTask[];
  /** Lines tagged #followup that are not checkboxes (the first Notebook app's follow-ups). */
  followups: { line: number; title: string }[];
  /** The first plain lines of the body (no headings, tasks or follow-ups), used as a short preview. */
  preview: string;
  fileTask?: FileTask;
  text: string;
  hash: string;
  mtime: number;
  size: number;
}

const DONE_STATUSES = new Set(['done', 'complete', 'completed', 'closed', 'cancelled', 'canceled']);

const DATE = String.raw`\d{4}-\d{2}-\d{2}`;
const DUE_PATTERNS = [
  new RegExp(String.raw`#?\bdue:\s?(${DATE})`, 'i'), // due:2026-11-23, and #due:2026-11-23 from the first Notebook app
  new RegExp(String.raw`📅\s*(${DATE})`), // Obsidian Tasks
  new RegExp(String.raw`\[due::\s*(${DATE})\]`, 'i'), // Dataview
];

/** When a task was finished: `done:2026-11-23` (what tendfile writes), Obsidian Tasks' ✅ date, or Dataview's [completion:: date]. */
const COMPLETED_PATTERNS = [
  new RegExp(String.raw`\bdone:\s?(${DATE})`, 'i'),
  new RegExp(String.raw`✅\s*(${DATE})`),
  new RegExp(String.raw`\[completion::\s*(${DATE})\]`, 'i'),
];

/** When a task becomes relevant: `start:2026-11-25` (what tendfile writes), todo.txt's threshold `t:`, Obsidian Tasks' 🛫 date, or Dataview's [start:: date]. */
const START_PATTERNS = [
  new RegExp(String.raw`\bstart:\s?(${DATE})`, 'i'),
  new RegExp(String.raw`(?:^|\s)t:(${DATE})`),
  new RegExp(String.raw`🛫\s*(${DATE})`),
  new RegExp(String.raw`\[start::\s*(${DATE})\]`, 'i'),
];

const CREATED_PATTERNS = [
  new RegExp(String.raw`\bcreated:\s?(${DATE})`, 'i'), // created:2026-11-21
  new RegExp(String.raw`➕\s*(${DATE})`), // Obsidian Tasks
  new RegExp(String.raw`\[created::\s*(${DATE})\]`, 'i'), // Dataview
];

/** The day a task started waiting on someone: `waiting:2026-12-08`, written when its status becomes waiting. */
const WAITING_PATTERNS = [new RegExp(String.raw`\bwaiting:\s?(${DATE})`, 'i')];

export function extractWaiting(text: string): string | undefined {
  for (const p of WAITING_PATTERNS) {
    const m = p.exec(text);
    if (m) return m[1];
  }
  return undefined;
}

const TASK_LINE = /^(\s*)([-*+]|\d+[.)]) \[( |x|X)\](?: (.*))?$/;
const FENCE = /^\s*(```|~~~)/;
const HEADING = /^(#{1,6}) +(.*?)(?: +#+)?\s*$/;
const WIKI = /!?\[\[([^\]|#]+?)(?:#([^\]|]*))?(?:\|[^\]]*)?\]\]/g;
const MDLINK = new RegExp(String.raw`(!?)\[[^\]]*\]\((${ADDRESS}?)(?:#${ADDRESS_UNIT}*)?(?:\s+"[^"]*")?\)`, 'g');

/** Web page and domain endings: `[site](example.com)` and `[page](about.html)` are addresses, not files in the vault. */
const NOT_A_FILE = /\.(?:html?|xhtml|php|aspx?|jsp|com|org|net|io|dev|app|co|uk|edu|gov|de|fr|us|ca|au|me|info)$/i;

/** A link target that names a file (it has an ending with a letter in it, such as `.pdf`), and is not a folder, a number or a web address. */
export function isFileTarget(target: string): boolean {
  if (!target || target.endsWith('/')) return false;
  const name = target.split('/').pop() ?? '';
  return /\.(?=[a-z0-9]*[a-z])[a-z0-9]{1,6}$/i.test(name) && !NOT_A_FILE.test(name) && !/^www\./i.test(name);
}
const TAG = /(^|\s)#([\w/-]*[A-Za-z_][\w/-]*)(?![\w/-]|:\d)/g; // `#due:2026-...` is a date, not a tag
const WHO = /(^|\s)@([\w-]+)/g;
/** `+website` on a task line (the todo.txt project): it starts with a letter, so `+3d`, `rec:+1w` and `C++` are not projects. */
const PLUS = /(^|\s)\+([A-Za-z][\w-]*)(?![\w-])/g;

export function hashText(s: string): string {
  // cyrb53: small, fast, good enough to spot an identical file after a rename.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** A line as plain words: no list marker, images, link syntax, emphasis or code ticks. */
function plainText(line: string): string {
  return line
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
    .replace(new RegExp(String.raw`!\[[^\]]*\]\(${INSIDE}\)|!\[\[[^\]]*\]\]`, 'g'), '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(new RegExp(String.raw`\[([^\]]*)\]\(${INSIDE}\)`, 'g'), '$1')
    .replace(/(\*\*|__|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function maskCode(line: string): string {
  return line.replace(/`[^`]*`/g, (m) => ' '.repeat(m.length));
}

function toStringList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === 'string')
    return v
      .split(/[,\s]+/)
      .map((x) => x.trim())
      .filter(Boolean);
  return [];
}

function toIsoDate(v: unknown): string | undefined {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === 'string' && new RegExp(`^${DATE}$`).test(v.trim())) return v.trim();
  return undefined;
}

/**
 * Words as they read once the markdown around them is gone: `[[note|label]]` and `[[note]]` become their text, `[text](url)` becomes text,
 * images go, and bold, italic, strike and code marks go. Only marks that wrap words are removed, so snake_case and a lone * stay.
 */
export function plainInline(text: string): string {
  return text
    .replace(new RegExp(String.raw`!\[[^\]]*\]\(${INSIDE}\)|!\[\[[^\]]*\]\]`, 'g'), '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(new RegExp(String.raw`\[([^\]]*)\]\(${INSIDE}\)`, 'g'), '$1')
    .replace(/(\*\*|__|~~)(?=\S)([^]*?\S)\1/g, '$2')
    .replace(/(^|[^\w*])\*(?=[^\s*])([^*]*?[^\s*])\*(?![\w*])/g, '$1$2')
    .replace(/(^|[^\w_])_(?=[^\s_])([^_]*?[^\s_])_(?![\w_])/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1');
}

/** The words of a task line: dates, people, tags, status, priority, repeat and markdown marks removed. */
export function cleanTitle(text: string, plain = true): string {
  let t = stripRecurrence(stripPriority(plain ? plainInline(text) : text)).replace(new RegExp(INLINE_STATUS_RE.source, 'gi'), '$1');
  for (const p of [...DUE_PATTERNS, ...START_PATTERNS, ...CREATED_PATTERNS, ...COMPLETED_PATTERNS, ...WAITING_PATTERNS])
    t = t.replace(new RegExp(p.source, p.flags + 'g'), ' ');
  t = t.replace(WHO, '$1').replace(TAG, '$1').replace(PLUS, '$1');
  return t.replace(/\s+/g, ' ').trim();
}

export function extractCompleted(text: string): string | undefined {
  for (const p of COMPLETED_PATTERNS) {
    const m = p.exec(text);
    if (m) return m[1];
  }
  return undefined;
}

export function extractStart(text: string): string | undefined {
  for (const p of START_PATTERNS) {
    const m = p.exec(text);
    if (m) return m[1];
  }
  return undefined;
}

export function extractCreated(text: string): string | undefined {
  for (const p of CREATED_PATTERNS) {
    const m = p.exec(text);
    if (m) return m[1];
  }
  return undefined;
}

export function extractDue(text: string): string | undefined {
  for (const p of DUE_PATTERNS) {
    const m = p.exec(text);
    if (m) return m[1];
  }
  return undefined;
}

export function parseNote(path: string, rawText: string, meta: { mtime: number; size: number }): Note {
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const base = path.split('/').pop() ?? path;
  const name = base.replace(/\.md$/i, '');

  // Frontmatter: only valid if the very first line is ---
  let fm: Record<string, unknown> = {};
  let fmError: string | undefined;
  let fmFixLines: number[] | undefined;
  let bodyStart = 0;
  let fmEnd = -1;
  if (lines[0] === '---') {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i] === '---' || lines[i] === '...') {
        fmEnd = i;
        break;
      }
    }
    if (fmEnd > 0) {
      bodyStart = fmEnd + 1;
      try {
        const parsed = parseYaml(lines.slice(1, fmEnd).join('\n'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) fm = parsed as Record<string, unknown>;
      } catch (e) {
        fmError = e instanceof Error ? e.message.split('\n')[0] : 'invalid frontmatter';
        // A missing space after a colon (`series:Weekly`) is the usual cause: read it as it was meant, and say which line to fix.
        const body = lines.slice(1, fmEnd);
        const slips = colonSlips(body);
        if (slips.length) {
          try {
            const again = parseYaml(withColonSpaces(body).lines.join('\n'));
            if (again && typeof again === 'object' && !Array.isArray(again)) {
              fm = again as Record<string, unknown>;
              fmFixLines = slips.map((i) => i + 2);
              const first = slips[0] as number;
              fmError = `line ${first + 2}, "${body[first]}", needs a space after the colon. It is read as "${withColonSpaces(body).lines[first]}" for now.`;
            }
          } catch {
            /* still not readable: the original message stands */
          }
        }
      }
    }
  }

  const tags = new Set<string>(toStringList(fm.tags).map((t) => t.replace(/^#/, '').toLowerCase()));
  const links: LinkRef[] = [];
  // A task note's `source: "[[Note]]"` says which note it came from, and a meeting's `previous: "[[Meeting]]"` which one came before. They are the
  // only frontmatter values read as links, so a rename or a broken link in them is seen like any other.
  if (fmEnd > 0) {
    for (let i = 1; i < fmEnd; i++) {
      const m = /^(?:source|previous):\s*["']?\[\[([^\]|#]+?)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]["']?\s*$/.exec(lines[i] ?? '');
      if (m?.[1]?.trim()) links.push({ kind: 'wiki', target: m[1].trim(), line: i + 1 });
    }
  }
  const embeds: EmbedRef[] = [];
  const tasks: InlineTask[] = [];
  const noteCreated = toIsoDate(fm.created);
  const followups: Note['followups'] = [];
  const previewLines: string[] = [];
  const headings: Note['headings'] = [];
  let inFence = false;
  /** Open ancestors of the line being read, by indent, so nested checkboxes can be counted under them. */
  const open: { task: InlineTask; indent: number }[] = [];

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineNo = i + 1;
    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const masked = maskCode(line);

    const h = HEADING.exec(masked);
    if (h) headings.push({ level: h[1]!.length, text: (h[2] ?? '').trim(), line: lineNo });

    for (const m of masked.matchAll(WIKI)) {
      const target = (m[1] ?? '').trim();
      if (!target) continue;
      if (m[0].startsWith('!')) embeds.push({ target, line: lineNo });
      else links.push({ kind: 'wiki', target, line: lineNo, ...(m[2] !== undefined ? { heading: m[2] } : {}) });
    }
    for (const m of masked.matchAll(MDLINK)) {
      const target = decodeURI(m[2] ?? '');
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue; // external or in-page
      if (m[1] === '!') embeds.push({ target, line: lineNo });
      else if (/\.md$/i.test(target)) links.push({ kind: 'md', target, line: lineNo });
      else if (isFileTarget(target)) embeds.push({ target, line: lineNo }); // a link to a picture, PDF or other file counts as using it
    }
    const lineTags = [...masked.matchAll(TAG)].map((m) => (m[2] ?? '').toLowerCase());
    for (const g of lineTags) tags.add(g);

    const t = TASK_LINE.exec(line);
    if (line.trim()) {
      const indent = (/^[ \t]*/.exec(line)?.[0] ?? '').replace(/\t/g, '    ').length;
      while (open.length && (open[open.length - 1]?.indent ?? 0) >= indent) open.pop();
    }
    // A checkbox with nothing after it (`- [ ]`) is not a task yet: it has no text to list, tick or date.
    if (t && (t[4] ?? '').trim()) {
      const rest = t[4] ?? '';
      const taskTags = [...rest.matchAll(TAG)].map((x) => (x[2] ?? '').toLowerCase());
      tasks.push({
        line: lineNo,
        col: (t[1] ?? '').length + (t[2] ?? '').length + 2,
        marker: t[2] ?? '-',
        state: (t[3] ?? ' ') === ' ' ? ' ' : 'x',
        raw: line,
        title: cleanTitle(rest),
        linkTarget: linkLineTarget(cleanTitle(rest, false)),
        due: extractDue(rest),
        start: extractStart(rest),
        // A task with no date of its own was added when its note was: the note's `created:` stands in for it.
        created: extractCreated(rest) ?? noteCreated,
        waiting: extractWaiting(rest),
        priority: extractPriority(rest),
        status: extractInlineStatus(rest),
        completed: extractCompleted(rest),
        recur: parseRecurrence(rest),
        who: [...rest.matchAll(WHO)].map((x) => `@${(x[2] ?? '').toLowerCase()}`),
        projects: [...new Set([...rest.matchAll(PLUS)].map((x) => (x[2] ?? '').toLowerCase()))],
        tags: taskTags,
      });
      const mine = tasks[tasks.length - 1] as InlineTask;
      // An open task tagged #followup is a follow-up too (the tag is the view), as well as a task.
      if (mine.state === ' ' && taskTags.includes('followup')) followups.push({ line: lineNo, title: mine.title });
      for (const a of open) {
        a.task.sub = a.task.sub ?? { done: 0, total: 0 };
        a.task.sub.total++;
        if (mine.state === 'x') a.task.sub.done++;
      }
      open.push({ task: mine, indent: (/^[ \t]*/.exec(line)?.[0] ?? '').replace(/\t/g, '    ').length });
    } else if (!h && lineTags.includes('followup')) {
      followups.push({ line: lineNo, title: cleanTitle(line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')) });
    }
    if (previewLines.length < 2 && !h && !t && !lineTags.includes('followup')) {
      const plain = plainText(line);
      if (plain) previewLines.push(plain);
    }
  }

  const h1 = headings.find((h) => h.level === 1);
  // A title that is only digits (`title: 1234567`) is read as a number by YAML, and is still a title.
  const fmTitle = (typeof fm.title === 'string' || typeof fm.title === 'number') && String(fm.title).trim() ? String(fm.title).trim() : undefined;
  // An `index.md` with no title or heading (a project's own note) goes by its folder's name, not by "index", so a hundred
  // projects do not all read "index" in lists, search and link suggestions, and a link to the folder's name finds it.
  const folder = path.includes('/') ? (path.split('/').slice(-2, -1)[0] ?? '') : '';
  const title = fmTitle ?? h1?.text ?? (name.toLowerCase() === 'index' && folder ? folder : name);

  let fileTask: FileTask | undefined;
  if (
    fmEnd > 0 &&
    fm.status !== undefined &&
    String(fm.type ?? '')
      .trim()
      .toLowerCase() === 'task'
  ) {
    const idx = lines.slice(1, fmEnd).findIndex((l) => /^status\s*:/.test(l));
    if (idx >= 0) {
      const status = String(fm.status).trim().toLowerCase();
      fileTask = {
        status,
        done: DONE_STATUSES.has(status),
        due: toIsoDate(fm.due),
        start: toIsoDate(fm.start),
        created: toIsoDate(fm.created),
        waiting: toIsoDate(fm.waiting),
        priority: normalizePriority(fm.priority),
        completed: toIsoDate(fm.completed),
        recur: parseRepeatField(fm.repeat),
        statusLine: idx + 2,
        statusRaw: lines[idx + 1] ?? '',
      };
      // A task note tagged followup that is not finished is a follow-up too, as well as a task.
      if (!fileTask.done && toStringList(fm.tags).some((t) => t.replace(/^#/, '').toLowerCase() === 'followup')) followups.push({ line: 1, title });
    }
  }

  return {
    path,
    name,
    title,
    aliases: toStringList(fm.aliases),
    type: typeof fm.type === 'string' ? fm.type : undefined,
    tags: [...tags],
    frontmatter: fm,
    frontmatterError: fmError,
    frontmatterFixLines: fmFixLines,
    headings,
    links,
    embeds,
    tasks,
    followups,
    preview: previewLines.join(' ').slice(0, 200),
    fileTask,
    text,
    hash: hashText(text),
    mtime: meta.mtime,
    size: meta.size,
  };
}

/**
 * An inline task whose whole text is one link, `- [ ] [[Task note]]`: it stands for the task note it names. Returns the link's
 * target, or undefined for any other line.
 */
export function linkLineTarget(title: string): string | undefined {
  const m = /^\[\[([^\]|#]+?)(?:\|[^\]]*)?\]\]$/.exec(title.trim());
  return m?.[1]?.trim() || undefined;
}
