import { parse as parseYaml } from 'yaml';
import { adoptLegacyDir, appDir, legacyAppDir } from './app-data';
import type { VaultIndex } from './index';
import { listProjects } from './projects';
import { kindForPrompt } from './vocabulary';
import { ExistsError, type VaultStorage } from './storage';

/**
 * Templates are markdown files. The frontmatter's `tendfile:` block (`plainfile:` in older templates still works) holds the
 * template's own settings and is removed from the file it creates:
 *
 *   ---
 *   tendfile:
 *     name: Meeting
 *     folder: projects/{{project}}
 *     filename: "{{date}} {{title}}"
 *   title: {{title}}
 *   type: meeting
 *   ---
 *   ## Agenda
 *   - {{cursor}}
 *
 * Variables: {{date}}, {{date+7d}}, {{date-1d}}, {{time}}, {{datetime}}, {{weekday}}, {{weekdayshort}}, {{month}}, {{monthshort}}, {{year}},
 * {{day}}, {{week}}, {{weekstart}} (the Monday of this week), {{weekend}} (the Sunday), {{datelong}}, {{cursor}} and any other {{name}},
 * which becomes a prompt. {{weekstart}} and {{weekend}} take + and - days like {{date}}.
 */
export const TEMPLATE_DIR = appDir('templates');

export interface TemplatePrompt {
  id: string;
  label: string;
  default: string;
}

export interface Template {
  name: string;
  description: string;
  folder: string;
  filename: string;
  prompts: TemplatePrompt[];
  /** Frontmatter lines for the new file, without the --- fences. May be empty. */
  fm: string;
  body: string;
  /** "built-in" or the path of the template file. */
  source: string;
  /** Not shown in the New menu. Used from a project's own buttons. */
  hidden?: boolean;
  /** If the note this makes already exists (a daily note, say), open it instead of making a numbered copy. */
  reuse?: boolean;
}

export const BUILT_IN: Template[] = [
  {
    name: 'Note',
    // Not in the New menu: Quick note is the way to start a note. This is still used when you type a name in Go to… and choose "New note".
    hidden: true,
    description: 'A blank note. You give it a title first.',
    folder: 'inbox',
    filename: '{{title}}',
    prompts: [{ id: 'title', label: 'Title', default: '' }],
    fm: 'title: {{title}}\ntype: note',
    body: '\n{{cursor}}\n',
    source: 'built-in',
  },
  {
    name: 'Task',
    hidden: true,
    description: 'One file per task, with status and due date. Shows up in Tasks.',
    folder: 'tasks',
    filename: '{{title}}',
    prompts: [
      { id: 'title', label: 'Title', default: '' },
      { id: 'due', label: 'Due', default: '{{date+7d}}' },
    ],
    fm: 'title: {{title}}\nstatus: todo\ntype: task\ndue: {{due}}\ncreated: {{date}}\ntags: []\npeople: []',
    body: '\n{{cursor}}\n',
    source: 'built-in',
  },
  {
    name: 'Project',
    description: 'A project folder with a note of the same name. Tasks and notes can then be filed into it.',
    folder: 'projects/{{title|slug}}',
    filename: '{{title|slug}}',
    prompts: [
      { id: 'title', label: 'Project name', default: '' },
      { id: 'goal', label: 'Goal (optional)', default: '' },
    ],
    fm: 'title: {{title}}\ntype: project\nactive: true\nsortOrder: {{sortOrder}}\ncreated: {{date}}\ntags: []',
    body: [
      '',
      '## Goal',
      '{{goal}}',
      '',
      '## Milestones',
      '{{cursor}}',
      '',
      '## Notes',
      '- ',
      '',
      '## Tasks',
      '<!--',
      'Add a task here as a checkbox line, one per line: a dash, a space, [ ], a space, then the text.',
      'For example, the line  - [ ] Call the supplier @dana due:friday  makes a task with a person and a date.',
      'Or use "+ Task" at the top of this project to make a task as its own note.',
      '-->',
      '',
    ].join('\n'),
    source: 'built-in',
  },
  {
    name: 'Project task',
    description: 'A task file inside a project.',
    hidden: true,
    folder: '{{projectDir}}/tasks',
    filename: '{{title}}',
    prompts: [
      { id: 'title', label: 'Title', default: '' },
      { id: 'due', label: 'Due', default: '{{date+7d}}' },
    ],
    fm: 'title: {{title}}\nstatus: todo\ntype: task\ndue: {{due}}\ncreated: {{date}}\nproject: {{projectName}}\ntags: []\npeople: []',
    body: '\n{{cursor}}\n',
    source: 'built-in',
  },
  {
    name: 'Project note',
    description: 'A note inside a project.',
    hidden: true,
    folder: '{{projectDir}}',
    filename: '{{title}}',
    prompts: [{ id: 'title', label: 'Title', default: '' }],
    fm: 'title: {{title}}\ntype: note\ncreated: {{date}}\nproject: {{projectName}}\ntags: []',
    body: '\n{{cursor}}\n',
    source: 'built-in',
  },
  {
    name: 'Quick note',
    description:
      'No questions: named with the date and time, ready to type. Its type is left empty, so it waits in the Inbox until you say what it is (in the Inbox, or the type in Properties).',
    folder: 'inbox',
    filename: '{{date}} {{timefile}}',
    prompts: [],
    fm: 'title: "{{date}} {{time}}"\ntype:\ncreated: {{date}}\nproject:\ntags: []\npeople: []',
    body: '\n{{cursor}}\n',
    source: 'built-in',
  },
  {
    name: 'Snippet',
    description: 'Text you type often. Typing / and its name in any note puts it there; {{word}} marks a blank to fill in.',
    folder: 'snippets',
    filename: '{{title}}',
    prompts: [{ id: 'title', label: 'Title', default: '' }],
    fm: 'title: {{title}}\ntype: snippet',
    body: '\n{{cursor}}\n',
    source: 'built-in',
  },
  {
    name: 'Meeting',
    description: 'Agenda, decisions and action items.',
    folder: 'meetings',
    filename: '{{title}}',
    prompts: [
      { id: 'title', label: 'Title', default: 'Weekly sync' },
      { id: 'attendees', label: 'People (attendees)', default: '' },
      { id: 'project', label: 'Project (optional)', default: '' },
      { id: 'series', label: 'Series (optional, the recurring meeting this belongs to)', default: '' },
    ],
    fm: 'title: {{title}}\ntype: meeting\ndate: {{date}}\nproject: {{project}}\npeople: [{{attendees}}]\ntags: [meeting]\nseries: {{series}}\nprevious:',
    body: '\n## Agenda\n- \n\n## Decisions\n\n## Action items\n- [ ] {{cursor}}\n',
    source: 'built-in',
  },
  {
    name: 'Topic',
    description: 'A subject you keep up to date: where it stands, and what was decided. Meetings link to it.',
    folder: 'topics',
    filename: '{{title}}',
    prompts: [{ id: 'title', label: 'Topic', default: '' }],
    fm: 'title: {{title}}\ntype: topic\ncreated: {{date}}',
    body: '\n## Where we are\n{{cursor}}\n\n## Decisions\n',
    source: 'built-in',
  },
  {
    name: 'Daily journal',
    description: 'Priorities, tasks, notes and an end-of-day check.',
    folder: 'journal',
    filename: '{{date}}',
    prompts: [],
    fm: 'title: {{date}}\ntype: journal\ndate: {{date}}',
    body: '\n## Priorities\n- {{cursor}}\n\n## Tasks\n- \n\n## Notes\n- \n\n## End of day\n- \n',
    source: 'built-in',
    reuse: true,
  },
  {
    name: 'Person',
    description: 'Contact notes. Link to it from other notes with [[name]].',
    folder: 'people',
    filename: '{{title|slug}}',
    prompts: [
      { id: 'title', label: 'Name', default: '' },
      { id: 'company', label: 'Company', default: '' },
    ],
    fm: 'title: {{title}}\ntype: person\ncompany: {{company}}\ntags: [people]',
    body: '\n## Contact\n- Email: \n\n## Notes\n{{cursor}}\n',
    source: 'built-in',
  },
];

const VAR = /\{\{\s*(\w+)(?:([+-])(\d+)d)?(?:\|(\w+))?\s*\}\}/g;
/** Names the app fills in itself, so they are never asked for. */
const BUILT_IN_VARS = new Set([
  'date',
  'time',
  'timefile',
  'datetime',
  'weekday',
  'weekdayshort',
  'month',
  'monthshort',
  'year',
  'day',
  'week',
  'weekstart',
  'weekend',
  'datelong',
  'cursor',
  'sortOrder',
  'projectDir',
  'projectName',
]);

/** The date variables that are a day, which can be moved with `+Nd` and `-Nd`: {{date}}, {{weekstart}} (Monday) and {{weekend}} (Sunday). */
function dayVariable(name: string, today: string): string | undefined {
  if (name === 'date') return today;
  if (name !== 'weekstart' && name !== 'weekend') return undefined;
  const back = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // days since Monday
  return addDays(today, name === 'weekstart' ? -back : 6 - back);
}

/** `+3` or `-3` days from the optional sign and number of a variable. */
const shift = (sign?: string, n?: string): number => (n ? (sign === '-' ? -Number(n) : Number(n)) : 0);

const two = (n: number): string => String(n).padStart(2, '0');
/** The time now as 14:35, or 1435 where a file name cannot hold a colon. */
export function clock(d: Date = new Date(), forFile = false): string {
  return forFile ? `${two(d.getHours())}${two(d.getMinutes())}` : `${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "Kitchen Remodel" becomes "kitchen-remodel". */
export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/** Values the app fills in itself, which a template can use without asking: {{sortOrder}} is the next project number. */
const extrasCache = new WeakMap<VaultIndex, { version: number; extras: Record<string, string> }>();
export function templateExtras(index: VaultIndex): Record<string, string> {
  const hit = extrasCache.get(index);
  if (hit?.version === index.version) return hit.extras;
  const orders = listProjects(index).map((p) => p.sortOrder ?? 0);
  const extras = { sortOrder: String((orders.length ? Math.max(...orders) : 0) + 1) };
  extrasCache.set(index, { version: index.version, extras });
  return extras;
}

/** Replace {{date}}, {{date+Nd}} and prompt values. {{cursor}} is left for the caller. */
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The pieces of a date a template can use: `{{weekday}}` is Monday, `{{week}}` the ISO week number, and so on. */
export function dateParts(iso: string): Record<string, string> {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = d.getUTCDate();
  // ISO week: the week containing this date's Thursday.
  const thu = new Date(d);
  thu.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const week = Math.ceil(((thu.getTime() - Date.UTC(thu.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  const weekday = WEEKDAYS[d.getUTCDay()] ?? '';
  const month = MONTHS[d.getUTCMonth()] ?? '';
  return {
    weekday,
    weekdayshort: weekday.slice(0, 3),
    month,
    monthshort: month.slice(0, 3),
    year: String(d.getUTCFullYear()),
    day: String(day),
    week: String(week),
    datelong: `${weekday} ${day} ${month} ${d.getUTCFullYear()}`,
  };
}

function expand(s: string, values: Record<string, string>, today: string): string {
  return s.replace(VAR, (m, name: string, sign?: string, n?: string, mod?: string) => {
    const day = dayVariable(name, today);
    if (day !== undefined) return addDays(day, shift(sign, n));
    if (name === 'cursor') return m;
    const part = dateParts(today)[name];
    if (part !== undefined) return part;
    if (name === 'time') return values.time ?? clock();
    if (name === 'datetime') return `${today} ${values.time ?? clock()}`;
    if (name === 'timefile') return values.timefile ?? clock(new Date(), true);
    const v = values[name] ?? '';
    return mod === 'slug' ? slug(v) : v;
  });
}

/**
 * The date and time variables of a text worked out (`{{date}}`, `{{date+7d}}`, `{{time}}`, `{{weekday}}`, `{{month}}`, `{{year}}`, `{{day}}`,
 * `{{week}}`, `{{datelong}}`), and every other `{{name}}` left exactly as it is. Used by snippets, where the other names are blanks to type over.
 */
export function fillDateVariables(s: string, today: string, now: Date = new Date()): string {
  return s.replace(VAR, (m, name: string, sign?: string, n?: string) => {
    const day = dayVariable(name, today);
    if (day !== undefined) return addDays(day, shift(sign, n));
    if (name === 'time') return clock(now);
    if (name === 'datetime') return `${today} ${clock(now)}`;
    const parts = dateParts(today);
    return Object.hasOwn(parts, name) ? (parts[name] as string) : m;
  });
}

/** The prompt default, with date variables already worked out. */
export function promptDefault(p: TemplatePrompt, today: string): string {
  return expand(p.default, {}, today);
}

/** Read a template file. Returns null if it has no `tendfile:` (or older `plainfile:`) settings. */
export function parseTemplateFile(path: string, text: string): Template | null {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== '---') return null;
  const end = lines.indexOf('---', 1);
  if (end < 0) return null;
  let settings: Record<string, unknown> | undefined;
  try {
    const parsed = parseYaml(lines.slice(1, end).join('\n')) as Record<string, unknown> | null;
    settings = (parsed?.tendfile ?? parsed?.plainfile) as Record<string, unknown> | undefined;
  } catch {
    return null;
  }
  if (!settings || typeof settings !== 'object') return null;

  const fmLines: string[] = [];
  let skipping = false;
  for (const l of lines.slice(1, end)) {
    if (/^(?:tendfile|plainfile)\s*:/.test(l)) {
      skipping = true;
      continue;
    }
    if (skipping && (/^\s/.test(l) || l === '')) continue;
    skipping = false;
    fmLines.push(l);
  }
  const fm = fmLines.join('\n').replace(/\s+$/, '');
  const body = lines.slice(end + 1).join('\n');
  const name = String(settings.name ?? path.split('/').pop()?.replace(/\.md$/i, '') ?? 'Template');
  const folder = String(settings.folder ?? 'inbox');
  const filename = String(settings.filename ?? '{{title}}');

  const declared = Array.isArray(settings.prompts) ? settings.prompts : undefined;
  let prompts: TemplatePrompt[];
  if (declared) {
    prompts = declared.map((p) =>
      typeof p === 'string'
        ? { id: p, label: p.charAt(0).toUpperCase() + p.slice(1), default: '' }
        : {
            id: String((p as Record<string, unknown>).id),
            label: String((p as Record<string, unknown>).label ?? (p as Record<string, unknown>).id),
            default: String((p as Record<string, unknown>).default ?? ''),
          },
    );
  } else {
    const ids: string[] = [];
    for (const m of `${folder}\n${filename}\n${fm}\n${body}`.matchAll(VAR)) {
      const id = m[1] as string;
      if (!BUILT_IN_VARS.has(id) && !ids.includes(id)) ids.push(id);
    }
    prompts = ids.map((id) => ({ id, label: id.charAt(0).toUpperCase() + id.slice(1), default: '' }));
  }
  return {
    name,
    description: String(settings.description ?? ''),
    reuse: settings.reuse === true,
    ...(settings.hidden === true ? { hidden: true } : {}),
    folder,
    filename,
    prompts,
    fm,
    body,
    source: path,
  };
}

/**
 * The text of a template file made from a note: the note's front matter and body as they are, except that `title:` becomes `{{title}}`
 * (so each new note asks for its own), a `date:` becomes `{{date}}`, and `created:`, `aliases:`, `id:` and `pinned:` are left out, since
 * they belong to that one note. The template's own settings go in a `tendfile:` block at the top. Nothing else is touched.
 */
export function templateFromNote(text: string, opts: { name: string; description?: string; folder: string }): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let fm: string[] = [];
  let body = lines;
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) {
      fm = lines.slice(1, end);
      body = lines.slice(end + 1);
    }
  }
  const out: string[] = [];
  let skipping = false;
  for (const l of fm) {
    const key = /^([A-Za-z_][\w-]*)\s*:/.exec(l)?.[1]?.toLowerCase();
    if (key) skipping = false;
    else if (skipping && /^\s/.test(l)) continue; // the lines of a list that is being left out
    if (key === 'title') out.push('title: {{title}}');
    else if (key === 'date') out.push('date: {{date}}');
    else if (key && ['created', 'aliases', 'id', 'pinned'].includes(key)) skipping = true;
    else if (/^(?:tendfile|plainfile)\s*:/i.test(l)) skipping = true;
    else out.push(l);
  }
  if (!out.some((l) => l.startsWith('title:'))) out.unshift('title: {{title}}');
  const q = (v: string): string => JSON.stringify(v);
  const head = [
    'tendfile:',
    `  name: ${q(opts.name)}`,
    ...(opts.description ? [`  description: ${q(opts.description)}`] : []),
    `  folder: ${q(opts.folder || 'inbox')}`,
    '  filename: "{{title}}"',
  ];
  return `---\n${[...head, ...out].join('\n')}\n---\n${body.join('\n')}`;
}

/** Write a template into `.tendfile/templates/` under a name made from its own, never over another file (` 2`, ` 3` are added). */
export async function saveTemplateFile(storage: VaultStorage, name: string, text: string): Promise<string> {
  const base = `${TEMPLATE_DIR}/${slug(name) || 'template'}`;
  for (let n = 1; n < 1000; n++) {
    const path = `${base}${n > 1 ? `-${n}` : ''}.md`;
    try {
      await storage.create(path, text);
      return path;
    } catch (e) {
      if (!(e instanceof ExistsError)) throw e;
    }
  }
  throw new Error('Could not find a free name for the template.');
}

/** A template file's text for a template that is in the app (or one read from a file): every setting written out, the fields and text as they are. */
export function templateToFile(t: Template): string {
  const q = (v: string): string => JSON.stringify(v);
  const head = [
    'tendfile:',
    `  name: ${q(t.name)}`,
    ...(t.description ? [`  description: ${q(t.description)}`] : []),
    `  folder: ${q(t.folder)}`,
    `  filename: ${q(t.filename)}`,
    ...(t.reuse ? ['  reuse: true'] : []),
    ...(t.hidden ? ['  hidden: true'] : []),
    ...(t.prompts.length
      ? [
          '  prompts:',
          ...t.prompts.flatMap((p) => [`    - id: ${q(p.id)}`, `      label: ${q(p.label)}`, ...(p.default ? [`      default: ${q(p.default)}`] : [])]),
        ]
      : ['  prompts: []']),
  ];
  return `---\n${[...head, ...(t.fm ? [t.fm] : [])].join('\n')}\n---\n${t.body}`;
}

/** What New template starts from: a name, a folder, one question and a body to change. */
export const STARTER_TEMPLATE = `---
tendfile:
  name: "My template"
  description: "What it is for"
  folder: "inbox"
  filename: "{{title}}"
title: {{title}}
type: note
---
## {{title}}

{{cursor}}
`;

export interface TemplateFile {
  path: string;
  mtime: number;
  /** Null when the file is not a template (it has no `tendfile:` settings, or they cannot be read). */
  template: Template | null;
}

/** Every markdown file in `.tendfile/templates/`, read, including the ones that are not templates, so the manager can say so. */
export async function templateFiles(storage: VaultStorage): Promise<TemplateFile[]> {
  await adoptLegacyDir(storage, legacyAppDir('templates'), TEMPLATE_DIR);
  const out: TemplateFile[] = [];
  for (const f of await storage.listDir(TEMPLATE_DIR)) {
    if (!/\.md$/i.test(f.path)) continue;
    out.push({ path: f.path, mtime: f.mtime, template: parseTemplateFile(f.path, await storage.read(f.path)) });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Built-in templates, with any template files in `.tendfile/templates/` added or replacing a built-in of the same name. */
export async function loadTemplates(storage: VaultStorage): Promise<Template[]> {
  await adoptLegacyDir(storage, legacyAppDir('templates'), TEMPLATE_DIR); // templates kept by an older release
  const found: Template[] = [];
  for (const f of await storage.listDir(TEMPLATE_DIR)) {
    if (!/\.md$/i.test(f.path)) continue;
    const t = parseTemplateFile(f.path, await storage.read(f.path));
    if (t) found.push(t);
  }
  const names = new Set(found.map((t) => t.name.toLowerCase()));
  return [...BUILT_IN.filter((t) => !names.has(t.name.toLowerCase())), ...found];
}

export interface Rendered {
  path: string;
  content: string;
  /** Character offset where the cursor should start, if the template has {{cursor}}. */
  cursor?: number;
}

export function clean(name: string): string {
  return name
    .replace(/[\\/:?*"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/** What a template would create, without writing anything. Used for the live preview. */
/**
 * A list of names as a note can carry them in `people:`: `Eric Zinn, @Ken Moore` becomes `eric-zinn, ken-moore`. The same
 * lower-case, hyphenated form is what an `@mention` can be (it cannot hold a space), so a name written one way in one
 * file and another way in a second file still means one person.
 */
export function peopleList(v: string): string {
  return v
    .split(',')
    .map((x) =>
      x
        .trim()
        .replace(/^@/, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, ''),
    )
    .filter(Boolean)
    .join(', ');
}

export function renderTemplate(t: Template, raw0: Record<string, string>, today: string): Rendered {
  const values = { ...raw0 };
  for (const p of t.prompts) if (kindForPrompt(p.id) === 'people' && values[p.id]) values[p.id] = peopleList(values[p.id] as string);
  const folder = expand(t.folder, values, today).replace(/^\/+|\/+$/g, '');
  const name = clean(expand(t.filename, values, today)) || 'untitled';
  const fm = expand(t.fm, values, today);
  const raw = (fm.trim() ? `---\n${fm}\n---\n` : '') + expand(t.body, values, today);
  const at = raw.indexOf('{{cursor}}');
  const content = raw.replace(/\{\{cursor\}\}/g, '');
  return { path: `${folder ? `${folder}/` : ''}${name}.md`, content, cursor: at >= 0 ? at : undefined };
}

/** The same note with " 2" (or " 3"...) added to its frontmatter title, and the cursor moved to match. */
export function numberTitle(content: string, cursor: number | undefined, n: number): { content: string; cursor: number | undefined } {
  const m = /^(---\r?\n(?:(?!---)[\s\S])*?)(title:[ \t]*)([^\r\n]*)/.exec(content);
  if (!m) return { content, cursor };
  const raw = (m[3] ?? '').trim().replace(/^["']|["']$/g, '');
  if (!raw) return { content, cursor };
  const next = `title: ${JSON.stringify(`${raw} ${n}`)}`;
  const start = (m[1] ?? '').length;
  const end = start + (m[2] ?? '').length + (m[3] ?? '').length;
  const out = content.slice(0, start) + next + content.slice(end);
  return { content: out, cursor: cursor === undefined ? undefined : cursor + (out.length - content.length) };
}

/** The path a new note would really get, and whether that is not the one asked for because the name is taken. */
export function freePath(files: ReadonlySet<string>, path: string): { path: string; taken: boolean } {
  const lower = new Set([...files].map((f) => f.toLowerCase()));
  const base = path.replace(/\.md$/i, '');
  for (let n = 1; n < 1000; n++) {
    const p = n === 1 ? path : `${base} ${n}.md`;
    if (!lower.has(p.toLowerCase())) return { path: p, taken: n > 1 };
  }
  return { path, taken: true };
}

/** Create the file. If the name is taken, " 2", " 3" and so on are added. Nothing is ever overwritten. */
export async function createFromTemplate(
  storage: VaultStorage,
  index: VaultIndex,
  t: Template,
  values: Record<string, string>,
  today: string,
): Promise<Rendered> {
  const r = renderTemplate(t, { ...templateExtras(index), ...values }, today);
  const base = r.path.replace(/\.md$/i, '');
  for (let n = 1; n < 1000; n++) {
    const path = n === 1 ? r.path : `${base} ${n}.md`;
    // A second note with the same name gets " 2" in its title as well, so no two notes share a title.
    const same = n === 1 ? { content: r.content, cursor: r.cursor } : numberTitle(r.content, r.cursor, n);
    try {
      await storage.create(path, same.content);
      await index.refreshFile(path);
      return { ...r, ...same, path };
    } catch (e) {
      if (!(e instanceof ExistsError)) throw e;
    }
  }
  throw new Error(`Could not find a free file name for ${r.path}`);
}
