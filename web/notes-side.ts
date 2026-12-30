import { addDays } from '../src/query';
import { groupBacklinks } from '../src/backlink-groups';
import { isProjectNote, listProjects, noteProjects, projectContents } from '../src/projects';
import { isMeetingNote, isTopicNote, meetingDate, meetingTopics, previousMeeting, seriesOf, topicContext, type TopicContext } from '../src/meetings';
import { normalizePriority, PRIORITY_LETTERS } from '../src/priority';
import { outline } from '../src/outline';
import { listOf } from '../src/fields';
import { fmtDate } from '../src/dates';
import { findProject } from '../src/quickline';
import { frontmatterText } from '../src/frontmatter';
import { parseNote, type Note } from '../src/parse';
import { state, today } from './store';
import { logHtml } from './tasks';
import { esc } from './util';
import { notes } from './notes-state';
import { historyHtml } from './notes-history';
import { html as mentionsHtml } from './mentions';
import { builtPeople } from './people-index';

/**
 * The right-hand side of the Notes screen: Properties (the title, type, status, due, priority, projects, people and tags of the open
 * note, with its Contents) | Links (Linked from, and the topics of a meeting) | History, as tabs. Built from the open note, and from the editor's text.
 */
const STATUSES = ['todo', 'doing', 'waiting', 'done'];
/** Every letter A to Z is offered in Properties, so a note can have any priority without typing it. */
const PRIORITIES = PRIORITY_LETTERS;

function diffHtml(): string {
  // A change made elsewhere that ended up on this note (a journal made with tasks rolled over into it) is shown as its own readout, until the next save here.
  const log = state.log;
  if (log && !('message' in log) && log.written && log.path === notes.path && !notes.diff) return `<div class="plog">${logHtml()}</div>`;
  const d = notes.diff;
  if (!d || !notes.path) return '';
  const show = 6;
  let h = `<div class="diff"><div class="cap">What changed on disk</div><div class="muted">${esc(notes.path)} · line ${d.start}</div>`;
  for (const l of d.removed.slice(0, show)) h += `<div class="del"><span class="sg">−</span><span>${esc(l) || ' '}</span></div>`;
  for (const l of d.added.slice(0, show)) h += `<div class="add"><span class="sg">+</span><span>${esc(l) || ' '}</span></div>`;
  const more = Math.max(d.removed.length, d.added.length) - show;
  if (more > 0) h += `<div class="muted">and ${more} more changed line${more === 1 ? '' : 's'}</div>`;
  return `${h}</div>`;
}

/** For a meeting note: which recurring meeting it belongs to, and which meeting came before it. Both are plain lines in the frontmatter. */
function meetingRows(n: Note): string[] {
  const idx = state.index;
  if (!idx) return [];
  const series = typeof n.frontmatter.series === 'string' || typeof n.frontmatter.series === 'number' ? String(n.frontmatter.series).trim() : '';
  const meetings = [...idx.notes.values()].filter((x) => isMeetingNote(x) && x.path !== n.path);
  const names = [...new Set(meetings.map(seriesOf))].sort((a, b) => a.localeCompare(b));
  const newest = (a: Note, b: Note): number => (meetingDate(b) ?? '').localeCompare(meetingDate(a) ?? '') || a.path.localeCompare(b.path);
  const label = (x: Note): string => esc(`${meetingDate(x) ? `${meetingDate(x)} ` : ''}${x.title}`);
  const cur = previousMeeting(idx, n);
  const mine = series ? meetings.filter((x) => seriesOf(x).toLowerCase() === series.toLowerCase()).sort(newest) : [];
  const rest = meetings
    .filter((x) => !mine.includes(x))
    .sort(newest)
    .slice(0, 40);
  const curNote = cur ? idx.notes.get(cur) : undefined;
  if (curNote && !mine.includes(curNote) && !rest.includes(curNote)) rest.unshift(curNote);
  const opt = (x: Note): string => `<option value="${esc(x.path)}"${x.path === cur ? ' selected' : ''}>${label(x)}</option>`;
  const picker =
    `<select id="prop-previous" class="inp" aria-label="The meeting before this one"><option value="">None</option>` +
    (mine.length ? `<optgroup label="Same series">${mine.map(opt).join('')}</optgroup>` : '') +
    (rest.length ? `<optgroup label="${mine.length ? 'Other meetings' : 'Meetings, newest first'}">${rest.map(opt).join('')}</optgroup>` : '') +
    '</select>';
  return [
    `<dt><label for="prop-series">series</label></dt><dd><input id="prop-series" class="inp" type="text" list="series-names" autocomplete="off" placeholder="Name of the recurring meeting" value="${esc(series)}"><datalist id="series-names">${names.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></dd>`,
    `<dt><label for="prop-previous">previous</label></dt><dd>${picker}</dd>`,
  ];
}

/** The kinds a note can be said to be: the same list the Inbox offers. */
const NOTE_TYPES: [string, string][] = [
  ['note', 'Note'],
  ['person', 'Person'],
  ['meeting', 'Meeting'],
  ['topic', 'Topic'],
  ['task', 'Task'],
  ['journal', 'Journal'],
];

function propsHtml(): string {
  const h = notes.handle;
  if (!h || !notes.path) return '';
  const text = h.getText();
  const n = parseNote(notes.path, text, { mtime: 0, size: 0 });
  if (notes.yaml) {
    const raw = frontmatterText(text);
    return `<pre class="yaml">${esc(raw ?? '(no frontmatter)')}</pre>`;
  }
  const fm = n.frontmatter;
  let out = '';
  if (frontmatterText(text) === null) {
    out +=
      '<div class="notice small" style="margin:0 0 8px">This note has no frontmatter. Add a starter block with its title, today as the created date, and empty tags. The text of the note is not changed.' +
      '<div class="row-gap"><button class="btn primary small" data-act="add-frontmatter">Add default frontmatter</button></div></div>';
  }
  if (n.frontmatterError)
    out += `<div class="notice err small">The frontmatter has a problem: ${esc(n.frontmatterError)}${n.frontmatterFixLines?.length ? `<div class="row-gap"><button class="btn small primary" data-act="fix-colon">Add the missing space${n.frontmatterFixLines.length > 1 ? 's' : ''}</button></div>` : ''}</div>`;
  const rows: string[] = [];
  // What the note is. Empty means it has not been said yet (it waits in the Inbox); any note can be changed from here.
  const curType = typeof fm.type === 'string' ? fm.type.trim().toLowerCase() : '';
  const knownTypes = NOTE_TYPES.map(([v]) => v);
  const typeOpts =
    (curType ? '' : '<option value="" selected>Not set</option>') +
    (curType && !knownTypes.includes(curType) ? `<option value="${esc(curType)}" selected>${esc(curType)}</option>` : '') +
    NOTE_TYPES.map(([v, l]) => `<option value="${v}"${v === curType ? ' selected' : ''}>${l}</option>`).join('');
  rows.push(`<dt><label for="prop-type">type</label></dt><dd><select id="prop-type" class="inp">${typeOpts}</select></dd>`);
  const hasStatus = fm.status !== undefined;
  const hasDue = fm.due !== undefined;
  if (hasStatus) {
    const cur = String(fm.status).toLowerCase();
    const opts = (STATUSES.includes(cur) ? STATUSES : [cur, ...STATUSES]).map((s) => `<option${s === cur ? ' selected' : ''}>${esc(s)}</option>`).join('');
    rows.push(`<dt><label for="prop-status">status</label></dt><dd><select id="prop-status" class="inp">${opts}</select></dd>`);
  }
  if (hasDue) {
    const d = n.fileTask?.due ?? String(fm.due);
    rows.push(
      `<dt><label for="prop-due">due</label></dt><dd><input id="prop-due" class="inp" type="date" value="${esc(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '')}"></dd>`,
    );
  }
  const hasPriority = fm.priority !== undefined;
  if (hasPriority) {
    const cur = normalizePriority(fm.priority);
    const opts = ['', ...PRIORITIES].map((l) => `<option value="${l}"${l === (cur ?? '') ? ' selected' : ''}>${l || 'None'}</option>`).join('');
    rows.push(`<dt><label for="prop-priority">priority</label></dt><dd><select id="prop-priority" class="inp">${opts}</select></dd>`);
  }
  if (isMeetingNote(n)) rows.push(...meetingRows(n));
  for (const [k, v] of Object.entries(fm)) {
    if (k === 'status' || k === 'due' || k === 'priority' || k === 'project' || k === 'people' || k === 'tags') continue;
    if (isMeetingNote(n) && (k === 'series' || k === 'previous')) continue; // they have their own rows above
    const val = Array.isArray(v) ? v.map((x) => `<span class="chip mono">${esc(String(x))}</span>`).join(' ') : esc(String(v));
    rows.push(`<dt>${esc(k)}</dt><dd>${val}</dd>`);
  }
  const who = listOf(fm.people).map((x) => x.replace(/^@/, ''));
  const people = who.length ? builtPeople() : undefined;
  const SHOWN = 4;
  const allWho = notes.peopleAll === notes.path;
  const seen = allWho || who.length <= SHOWN + 1 ? who : who.slice(0, SHOWN);
  const hidden = who.length - seen.length;
  const moreBtn =
    hidden > 0
      ? `<button class="chip quiet plain-btn" data-act="people-all" title="Show everyone">+${hidden} more</button>`
      : allWho && who.length > SHOWN + 1
        ? '<button class="chip quiet plain-btn" data-act="people-all">Show fewer</button>'
        : '';
  rows.push(
    `<dt>people</dt><dd class="projrow">${seen
      .map(
        (name) =>
          `<span class="chip projchip"><button class="plain-btn pname" data-person="${esc(people?.resolve(name) ?? name)}" title="Open ${esc(name.replace(/-/g, ' '))}'s page">${esc(name.replace(/-/g, ' '))} ↗</button><button class="plain-btn x" data-act="person-remove" data-name="${esc(name)}" aria-label="Remove ${esc(name.replace(/-/g, ' '))}">×</button></span>`,
      )
      .join(
        '',
      )}${moreBtn}<form data-person-add class="projadd"><input id="prop-person" class="inp" type="text" autocomplete="off" data-suggest="people" data-suggest-one data-suggest-sep="" placeholder="${who.length ? '+ Another person' : '+ Add a person'}" aria-label="Add a person"><button class="btn small" type="submit">Add</button></form></dd>`,
  );
  const mine = noteProjects(n);
  const known = state.index ? listProjects(state.index) : [];
  rows.push(
    `<dt>projects</dt><dd class="projrow">${mine
      .map((name) => {
        const p = state.index ? findProject(known, name) : undefined;
        return `<span class="chip projchip">${p ? `<button class="plain-btn" data-open-project="${esc(p.path)}" title="Open the project dashboard">${esc(name)}</button>` : `<span title="No project with this name yet">${esc(name)}</span>`}<button class="plain-btn x" data-act="project-remove" data-name="${esc(name)}" aria-label="Remove from ${esc(name)}">×</button></span>`;
      })
      .join(
        '',
      )}<form data-proj-add class="projadd"><input id="prop-project" class="inp" type="text" autocomplete="off" data-suggest="projects" placeholder="${mine.length ? '+ Another project' : '+ Add to a project'}" aria-label="Add to a project"><button class="btn small" type="submit">Add</button></form></dd>`,
  );
  // Tags: the `tags:` list, with a chip to search each one, a × to take it out, and a box to add one (existing tags are offered as you type).
  const tagList = listOf(fm.tags);
  rows.push(
    `<dt>tags</dt><dd class="projrow">${tagList
      .map((raw) => {
        const t = raw.replace(/^#/, '');
        return `<span class="chip projchip"><button class="plain-btn pname" data-search-q="tag:${esc(t)}" title="Search the notes tagged #${esc(t)}">#${esc(t)}</button><button class="plain-btn x" data-act="tag-remove" data-name="${esc(raw)}" aria-label="Remove #${esc(t)}">×</button></span>`;
      })
      .join(
        '',
      )}<form data-tag-add class="projadd"><input id="prop-tag" class="inp" type="text" autocomplete="off" data-suggest="tags" data-suggest-one data-suggest-sep="" placeholder="${tagList.length ? '+ Another tag' : '+ Add a tag'}" aria-label="Add a tag"><button class="btn small" type="submit">Add</button></form></dd>`,
  );
  out += rows.length ? `<dl class="props">${rows.join('')}</dl>` : '<p class="muted small" style="margin:0 0 6px">No properties yet.</p>';
  const add: string[] = [];
  if (!hasStatus) add.push('<button class="btn small" data-act="add-prop" data-key="status" data-val="todo">+ Status</button>');
  if (!hasPriority) add.push('<button class="btn small" data-act="add-prop" data-key="priority" data-val="A">+ Priority</button>');
  if (!hasDue) add.push(`<button class="btn small" data-act="add-prop" data-key="due" data-val="${esc(addDays(today(), 7))}">+ Due date</button>`);
  return out + (add.length ? `<div class="row-gap">${add.join('')}</div>` : '');
}

/** The little buttons that collapse a side panel, and the edge tabs that bring it back. Wide screens only. */
export function paneHide(which: 'list' | 'details'): string {
  return which === 'list'
    ? '<button class="pane-hide only-wide" data-act="pane-list" aria-label="Collapse left pane" title="Hide this list for more room">« Hide</button>'
    : '<button class="pane-hide only-wide" data-act="pane-details" aria-label="Collapse right pane" title="Hide the details for more room">Hide »</button>';
}

export function sideHtml(): string {
  return paneHide('details') + sideBody();
}

/** The headings of the open note, each a button that jumps the editor to it. Shown from two headings up. */
function contentsHtml(): string {
  const heads = outline(notes.handle?.getText() ?? '');
  if (heads.length < 2) return '';
  const top = Math.min(...heads.map((x) => x.level));
  let h = `<h2 style="margin-top:16px">Contents <button class="btn small" data-act="toc-toggle" aria-expanded="${notes.tocOpen}">${notes.tocOpen ? 'Hide' : `Show ${heads.length}`}</button></h2>`;
  if (!notes.tocOpen) return h;
  h += '<ul class="plain outline small">';
  for (const x of heads) {
    h += `<li style="padding-left:${Math.min(x.level - top, 4) * 12}px"><button class="link" data-act="toc-go" data-line="${x.line}">${esc(x.title)}</button></li>`;
  }
  return `${h}</ul>`;
}

/** For a meeting note: the topics it links to, and when each came up before. Worked out from the links, never stored. */
function meetingTopicsHtml(path: string): string {
  const idx = state.index;
  if (!idx) return '';
  const topics = meetingTopics(idx, path, today());
  if (!topics.length) return '';
  const when = (d: string): string => fmtDate(d);
  return (
    '<h2 style="margin-top:16px">Topics</h2><ul class="plain small">' +
    topics
      .map(
        (t) =>
          `<li><button class="link" data-open="${esc(t.path)}">${esc(t.title)}</button> <span class="chip quiet">${t.before ? `last discussed ${esc(when(t.before))}` : 'first time'}</span>` +
          `<span class="muted"> · ${t.meetings} meeting${t.meetings === 1 ? '' : 's'}${t.open ? ` · ${t.open} open` : ''}</span></li>`,
      )
      .join('') +
    '</ul>'
  );
}

/** The three tabs of the panel, with how many links and saved versions each holds. */
function tabsHtml(links: number, context?: number): string {
  const tab = (id: 'props' | 'links' | 'history' | 'context', label: string, n?: number): string =>
    `<button class="tab${notes.sideTab === id ? ' on' : ''}" role="tab" id="side-tab-${id}" aria-selected="${notes.sideTab === id}" data-act="side-tab" data-tab="${id}">${label}${n === undefined ? '' : ` <span class="n">${n}</span>`}</button>`;
  return `<div class="tabs side-tabs" role="tablist" aria-label="Note details">${context === undefined ? '' : tab('context', 'Context', context)}${tab('props', 'Properties')}${tab('links', 'Links', links)}${tab('history', 'History', notes.versions.length)}</div>`;
}

function linksHtml(idx: NonNullable<typeof state.index>, back: { from: string; line: number }[]): string {
  // Under what each linking note is (meetings, tasks, topics…) when there is more than one kind; a single kind stays one plain list.
  const groups = groupBacklinks(idx, back);
  let h = !back.length
    ? '<p class="muted small" style="margin:0">No other note links here.</p>'
    : groups.length < 2
      ? `<ul class="plain backlinks">${back.map((b) => backlinkItem(idx, b)).join('')}</ul>`
      : groups
          .map(
            (g, i) =>
              `<h2 class="bl-group"${i ? ' style="margin-top:12px"' : ''}>${esc(g.label)} <span class="n">${g.items.length}</span></h2><ul class="plain backlinks">${g.items.map((b) => backlinkItem(idx, b)).join('')}</ul>`,
          )
          .join('');
  const me = notes.path ? idx.notes.get(notes.path) : undefined;
  if (me && isMeetingNote(me)) h += meetingTopicsHtml(me.path);
  if (me) h += mentionsHtml(idx, me);
  return h;
}

function projectHtml(idx: NonNullable<typeof state.index>): string {
  const me = notes.path ? idx.notes.get(notes.path) : undefined;
  if (!notes.path || !me || !isProjectNote(me)) return '';
  const c = projectContents(idx, notes.path);
  let h = `<h2 style="margin-top:16px">In this project <button class="btn small" data-open-project="${esc(notes.path)}">Dashboard</button></h2>`;
  h += `<div class="row-gap" style="margin-top:0"><button class="btn small" data-act="proj-task" data-path="${esc(notes.path)}">+ Task</button><button class="btn small" data-act="proj-note" data-path="${esc(notes.path)}">+ Note</button></div>`;
  h += `<p class="muted small" style="margin:8px 0 4px">${c.tasks.length} open task${c.tasks.length === 1 ? '' : 's'}, ${c.notes.length} note${c.notes.length === 1 ? '' : 's'}</p>`;
  if (c.tasks.length) {
    h += `<ul class="plain small">${c.tasks
      .slice(0, 8)
      .map(
        (t) =>
          `<li><button class="link" data-open="${esc(t.path)}" data-line="${t.line}">${esc(t.title)}</button>${t.due ? ` <span class="muted">${esc(t.due)}</span>` : ''}</li>`,
      )
      .join('')}</ul>`;
  }
  if (c.notes.length) {
    h += `<ul class="plain small" style="margin-top:6px">${c.notes
      .slice(0, 10)
      .map((n) => `<li><button class="link" data-open="${esc(n.path)}">${esc(n.title)}</button></li>`)
      .join('')}</ul>`;
  }
  return h;
}

/** The slug a topic would claim as its tag: its title in lower case with hyphens. */
const tagSlug = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

/** A topic note's Context tab: its open tasks, the meetings that discussed it, and other notes that mention it. Collected each time, never saved. */
function contextHtml(c: TopicContext | undefined): string {
  if (!c) return '';
  const slug = tagSlug(c.topic.title);
  let h =
    '<p class="muted small" style="margin:0 0 10px">Collected from your notes each time you look. Nothing here is saved in this file.</p>' +
    (c.tags.length
      ? `<p class="small" style="margin:0 0 10px">Collects what links here, and anything tagged ${c.tags.map((g) => `<span class="chip mono">#${esc(g)}</span>`).join(' ')}.</p>`
      : slug
        ? `<p class="small" style="margin:0 0 10px">Collects what links here. To collect tagged tasks and lines too, <button class="btn small" data-act="topic-claim" data-tag="${esc(slug)}">Claim #${esc(slug)}</button></p>`
        : '');
  h += `<h2>Open actions <span class="n">${c.actions.length}</span></h2>`;
  const row = (t: (typeof c.actions)[number]): string =>
    `<li><button class="link" data-open="${esc(t.path)}" data-line="${t.line}">${esc(t.title)}</button>${t.due ? ` <span class="muted">${esc(fmtDate(t.due))}</span>` : ''}${t.who.length ? ` <span class="muted">${esc(t.who.join(' '))}</span>` : ''}</li>`;
  if (!c.actions.length) h += '<p class="muted small" style="margin:0">None. A task under a link to this topic, or tagged with its tag, shows here.</p>';
  else if (c.byProject.every((g) => !g.project)) h += `<ul class="plain small">${c.actions.map(row).join('')}</ul>`;
  else {
    // A topic spans projects: its tasks under the project each one belongs to, the ones in no project last.
    for (const g of c.byProject)
      h +=
        `<div class="grp topic-proj" style="margin-top:10px">${
          g.path
            ? `<button class="link" data-open-project="${esc(g.path)}" title="Open the project">${esc(g.project)}</button>`
            : g.project
              ? esc(g.project)
              : 'No project'
        } <span class="n">${g.tasks.length}</span></div>` + `<ul class="plain small">${g.tasks.map(row).join('')}</ul>`;
  }
  h += `<h2 style="margin-top:16px">Discussed in <span class="n">${c.meetings.length}</span></h2>`;
  h += c.meetings.length
    ? c.meetings
        .map(
          (m) =>
            `<div class="tmention"><div><b>${m.meeting.date ? esc(fmtDate(m.meeting.date)) : ''}</b> <button class="link" data-open="${esc(m.meeting.path)}">${esc(m.meeting.title)}</button></div>` +
            (m.lines.length
              ? `<ul class="plain small tlines">${m.lines
                  .map(
                    (l) =>
                      `<li class="tline" style="padding-left:${l.depth * 12}px"><span>${esc(l.text)}</span><button class="plain-btn pin-btn" data-act="topic-pin" data-meeting="${esc(m.meeting.path)}" data-text="${esc(l.text)}" title="Add this line to Decisions in this topic, with a link back" aria-label="Pin to Decisions: ${esc(l.text)}">Pin</button></li>`,
                  )
                  .join('')}</ul>`
              : '') +
            '</div>',
        )
        .join('')
    : '<p class="muted small" style="margin:0">No meeting has discussed it yet. Put <code>[[' +
      esc(c.topic.title) +
      ']]</code> on an agenda line, with notes indented under it.</p>';
  if (c.also.length)
    h +=
      `<h2 style="margin-top:16px">Also mentioned in <span class="n">${c.also.length}</span></h2><ul class="plain small">` +
      c.also.map((a) => `<li><button class="link" data-open="${esc(a.path)}">${esc(a.title)}</button></li>`).join('') +
      '</ul>';
  return h;
}

function sideBody(): string {
  const idx = state.index;
  if (!notes.path || !idx) return '<h2>Note</h2><p class="muted small" style="margin:0">Open a note to see its properties, links and what changed.</p>';
  const back = idx.backlinks(notes.path);
  const me = idx.notes.get(notes.path);
  const topics = me && isMeetingNote(me) ? meetingTopics(idx, me.path, today()).length : 0;
  const isTopic = !!me && isTopicNote(me);
  // A topic note opens on its Context the first time you look at it; a note that is not a topic has no such tab.
  if (isTopic && notes.contextShownFor !== notes.path) {
    notes.contextShownFor = notes.path;
    notes.sideTab = 'context';
  }
  if (!isTopic && notes.sideTab === 'context') notes.sideTab = 'props';
  const ctx = isTopic ? topicContext(idx, notes.path, today()) : undefined;
  let h = tabsHtml(back.length + topics, isTopic ? (ctx?.meetings.length ?? 0) : undefined);
  if (notes.sideTab === 'context' && isTopic) h += contextHtml(ctx);
  else if (notes.sideTab === 'links') h += linksHtml(idx, back);
  else if (notes.sideTab === 'history')
    h += diffHtml() + historyHtml(); // what the last write changed, above the saved versions
  else {
    h += `<h2>Properties <button class="btn small" data-act="yaml" aria-pressed="${notes.yaml}">${notes.yaml ? 'Show form' : 'Show YAML'}</button></h2>${propsHtml()}`;
    h += contentsHtml() + projectHtml(idx);
  }
  return h;
}

/** One back-link: the note's title, and the line the link sits on, so you can tell what each mention says. */
function backlinkItem(idx: NonNullable<typeof state.index>, b: { from: string; line: number }): string {
  const n = idx.notes.get(b.from);
  const raw = (n?.text.split('\n')[b.line - 1] ?? '').replace(/\r$/, '').trim();
  const line = raw.length > 140 ? `${raw.slice(0, 139)}…` : raw;
  return (
    `<li><button class="link" data-open="${esc(b.from)}" data-line="${b.line}" title="${esc(b.from)}:${b.line}">${esc(n?.title ?? b.from)}</button>` +
    `${line ? `<div class="backline small muted">${esc(line)}</div>` : ''}</li>`
  );
}
