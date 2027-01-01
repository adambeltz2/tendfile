import { fmtDate, localDateOf } from '../src/dates';
import type { HubTask } from '../src/hub';
import {
  aliasSuggestions,
  buildPeople,
  filterPeople,
  groupPeople,
  mentionLine,
  personPage,
  previewTasks,
  quietDays,
  taskSpellings,
  type PeopleFilter,
  type PeopleIndex,
  type Person,
} from '../src/people';
import {
  addPersonAlias,
  applyPersonRename,
  planPersonRename,
  undoPersonAlias,
  undoPersonRename,
  type AliasWrite,
  type PersonRenamePlan,
} from '../src/people-rename';
import { openTemplate } from './newmenu';
import { errorMessage, rescan, render, state, today, writeFailure } from './store';
import { openedRenamed } from './opened';
import { openTasks } from './project';
import { agoDay as ago, builtPeople as built } from './people-index';
import type { PersonFrom } from './person-nav';
import { logHtml, openTaskRow, row, toggleTask } from './tasks';
import { esc } from './util';

/**
 * People: everyone who shows up in your notes, from @mentions and people fields, joined by person notes. The
 * table lists them with what is open and who you are waiting on; a person's page lists their tasks, meetings
 * and the notes that name them. It is a view, so there is nothing to maintain.
 */
export const peopleState = {
  key: '',
  sort: 'open',
  desc: true,
  /** The Rename person panel: the name typed, what it would change, and whether it is writing. */
  rename: undefined as undefined | { name: string; keepAlias: boolean; plan?: PersonRenamePlan; busy: boolean; error: string },
  /** The last alias added from a suggestion, with what it changed, so it can be taken back. */
  aliased: undefined as undefined | { alias: string; title: string; write: AliasWrite; undone?: boolean },
  /** The last rename, so its text changes can be undone. */
  last: undefined as undefined | { plan: PersonRenamePlan; text: string },
  /** The note this person's page was opened from (the card on an @name, or the people in Properties), so there is a way back. */
  from: undefined as undefined | PersonFrom,
  /** Cards (grouped by what needs doing) or Table (sortable columns). Remembered on this device. */
  view: ((): 'cards' | 'table' => {
    try {
      return localStorage.getItem('plainfile.peopleview') === 'table' ? 'table' : 'cards';
    } catch {
      return 'cards';
    }
  })(),
  filter: 'all' as PeopleFilter,
  find: '',
  showAllAttention: false,
  showAllRest: false,
};

/** Who you are, chosen on a person's page. It is kept on this device only (nothing is written to a note). */
const meKey = (): string => `plainfile:me:${state.name}`;
const meMemory = new Map<string, string>();
function getMe(): string {
  try {
    return localStorage.getItem(meKey()) ?? meMemory.get(meKey()) ?? '';
  } catch {
    return meMemory.get(meKey()) ?? '';
  }
}
function setMe(key: string): void {
  meMemory.set(meKey(), key);
  try {
    if (key) localStorage.setItem(meKey(), key);
    else localStorage.removeItem(meKey());
  } catch {
    // Storage can be blocked; the choice then lasts until the page is closed.
  }
}
const me = getMe;

/** Back to the list of everyone (what choosing People in the header shows). */
export function openList(): void {
  peopleState.key = '';
  peopleState.find = '';
  peopleState.filter = 'all';
  peopleState.showAllAttention = false;
  peopleState.showAllRest = false;
  peopleState.from = undefined;
  peopleState.rename = undefined;
  peopleState.last = undefined;
  state.log = undefined;
}

export function openPerson(key: string, from?: PersonFrom): void {
  peopleState.key = key;
  peopleState.from = from;
  peopleState.rename = undefined;
  peopleState.last = undefined;
  state.screen = 'people';
  state.log = undefined;
  render();
}

function table(p: PeopleIndex, list: Person[] = p.people): string {
  if (!p.people.length)
    return '<div class="empty">No people yet. Write <code>@dana</code> on a task, add <code>people: [dana]</code> to a note, or make a note of <code>type: person</code> (+ New, Person).</div>';
  const key: Record<string, (x: (typeof p.people)[number]) => string | number> = {
    name: (x) => x.name.toLowerCase(),
    open: (x) => x.open,
    waiting: (x) => x.waiting,
    overdue: (x) => x.overdue,
    notes: (x) => x.notes,
    seen: (x) => x.lastSeen,
  };
  const k = key[peopleState.sort] ?? key.open!;
  const rows = [...list].sort((a, b) => {
    const x = k(a);
    const y = k(b);
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return (peopleState.desc ? -c : c) || a.name.localeCompare(b.name);
  });
  const th = (id: string, label: string): string =>
    `<th aria-sort="${peopleState.sort === id ? (peopleState.desc ? 'descending' : 'ascending') : 'none'}"><button class="plain-btn" data-people-sort="${id}">${label}${peopleState.sort === id ? (peopleState.desc ? ' ▾' : ' ▴') : ''}</button></th>`;
  return (
    '<div class="table-wrap"><table class="portfolio people-t"><thead><tr>' +
    th('name', 'Person') +
    th('open', 'Open') +
    th('waiting', 'Waiting') +
    th('overdue', 'Overdue') +
    th('notes', 'Notes') +
    th('seen', 'Last seen') +
    '</tr></thead><tbody>' +
    rows
      .map(
        (r) =>
          `<tr data-person="${esc(r.key)}"><td><button class="link" data-person="${esc(r.key)}"><b>${esc(r.name)}</b></button>${r.note ? '' : ' <span class="chip quiet" title="They have no profile page of their own (a person note). They are still listed because notes mention them. Make one from their page.">no profile</span>'}</td><td>${r.open}</td><td>${r.waiting}</td><td>${r.overdue ? `<span class="chip late">${r.overdue}</span>` : '0'}</td><td>${r.notes}</td><td>${esc(ago(r.lastSeen))}</td></tr>`,
      )
      .join('') +
    '</tbody></table></div>'
  );
}

const CARD_ATTENTION = 6;
const CARD_REST = 8;

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The date on a card's task line: "Nov 23 · 22 days late", "today", or the date. */
function dueLabel(t: HubTask): string {
  if (t.status === 'waiting') return 'Waiting';
  if (!t.due) return 'No date';
  const days = Math.round((Date.parse(`${today()}T00:00:00Z`) - Date.parse(`${t.due}T00:00:00Z`)) / 86400000);
  if (days > 0) return `${fmtDate(t.due)} · ${plural(days, 'day')} late`;
  return days === 0 ? 'Due today' : fmtDate(t.due);
}

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('') || '?';

/** The "Same as …" suggestions, worked out once for each version of the people. */
const suggested = new WeakMap<PeopleIndex, ReturnType<typeof aliasSuggestions>>();
function sameAs(p: PeopleIndex, key: string): { alias: string; title: string } | undefined {
  let m = suggested.get(p);
  if (!m) suggested.set(p, (m = aliasSuggestions(p)));
  const s = m.get(key);
  return s ? { alias: s.alias, title: s.into.title } : undefined;
}

/** The line under a person with no profile whose name is a short form of someone who has one. */
function sameAsHtml(p: PeopleIndex, key: string): string {
  const s = sameAs(p, key);
  return s
    ? `<div class="ppl-same small muted">Same as <b>${esc(s.title)}</b>? <button class="btn small" data-person-alias="${esc(key)}" title="Adds ${esc(s.alias)} to the aliases: of ${esc(s.title)}'s note, so ${esc(s.alias)} means them. Nothing else changes.">Add the alias ${esc(s.alias)}</button></div>`
    : '';
}

/** What adding an alias changed, with Undo. */
function aliasedHtml(): string {
  const a = peopleState.aliased;
  if (!a) return '';
  const w = a.write.result;
  return (
    `<div class="diff" role="status"><div class="cap">What changed on disk</div><div class="muted">${esc(w.path)}:${w.line}</div>` +
    `<div class="del"><span class="sg">−</span><span>${esc(w.before)}</span></div><div class="add"><span class="sg">+</span><span>${esc(w.after)}</span></div>` +
    (a.undone ? '<span class="muted small">Undone.</span>' : `<button class="btn small" data-person-alias-undo>Undo</button>`) +
    '</div>'
  );
}

function card(p: PeopleIndex, x: Person): string {
  const { tasks, more } = previewTasks(p, x.key, today(), 2);
  const quiet = quietDays(x, today());
  const chips =
    (x.overdue ? `<span class="chip late">${x.overdue} overdue</span>` : '') +
    (x.waiting ? `<span class="chip dashed">${x.waiting} waiting</span>` : '') +
    (x.open - x.waiting > 0 ? `<span class="chip">${x.open - x.waiting} open</span>` : '') +
    (!x.note
      ? '<span class="chip quiet" title="They have no profile page of their own (a person note). They are still listed because notes mention them.">no profile</span>'
      : '');
  return (
    `<li class="ppl-card${x.overdue ? ' late' : ''}"><button class="ppl-btn" data-person="${esc(x.key)}">` +
    `<span class="ppl-top"><span class="ppl-av${x.note ? '' : ' none'}" aria-hidden="true">${esc(initials(x.name))}</span><span class="ppl-name">${esc(x.name)}</span></span>` +
    `<span class="ppl-chips">${chips}</span>` +
    (tasks.length
      ? `<span class="ppl-tasks">${tasks.map((t) => `<span class="ppl-task"><span class="ppl-tt">${esc(t.item.title)}</span><span class="ppl-due${t.due && t.due < today() && t.status !== 'waiting' ? ' late' : ''}">${esc(dueLabel(t))}</span></span>`).join('')}${more ? `<span class="ppl-more">+${more} more open</span>` : ''}</span>`
      : '<span class="ppl-none">Nothing open</span>') +
    `<span class="ppl-seen">${quiet === undefined ? 'Not in a note yet' : `Last in a note ${esc(ago(x.lastSeen))}`}</span>` +
    `</button>${sameAsHtml(p, x.key)}</li>`
  );
}

function cardGroups(p: PeopleIndex, people: Person[], filtered: boolean): string {
  if (!people.length) return '<div class="empty">No one matches. Clear the find box or choose All.</div>';
  const grid = (xs: Person[]): string => `<ul class="ppl-grid">${xs.map((x) => card(p, x)).join('')}</ul>`;
  if (filtered) return `<section class="ppl-group"><h3>Matches <span class="n">${people.length}</span></h3>${grid(people)}</section>`;
  const g = groupPeople(people, today(), me());
  const sec = (title: string, hint: string, xs: Person[], body: string): string =>
    xs.length ? `<section class="ppl-group"><h3>${title} <span class="n">${xs.length}</span></h3><p class="muted small">${hint}</p>${body}</section>` : '';
  const att = peopleState.showAllAttention ? g.attention : g.attention.slice(0, CARD_ATTENTION);
  const rest = peopleState.showAllRest ? g.rest : g.rest.slice(0, CARD_REST);
  return (
    sec(
      'Needs attention',
      'Overdue, waiting on them, or open work and quiet for three weeks.',
      g.attention,
      grid(att) +
        (g.attention.length > att.length
          ? `<button class="btn small" data-people-more="attention">Show ${g.attention.length - att.length} more: ${esc(
              g.attention
                .slice(att.length, att.length + 3)
                .map((x) => x.name)
                .join(', '),
            )}${g.attention.length - att.length > 3 ? '…' : ''}</button>`
          : ''),
    ) +
    sec('Active', 'Open work, nothing late.', g.active, grid(g.active)) +
    sec(
      'Everyone else',
      'Nothing open right now.',
      g.rest,
      grid(rest) + (g.rest.length > rest.length ? `<button class="btn small" data-people-more="rest">Show all ${g.rest.length}</button>` : ''),
    )
  );
}

/** The cards or the table, for whatever the chips and the find box leave in. */
function listBody(p: PeopleIndex): string {
  const people = filterPeople(p.people, peopleState.filter, peopleState.find);
  const filtered = peopleState.filter !== 'all' || !!peopleState.find.trim();
  return peopleState.view === 'table' ? table(p, people) : cardGroups(p, people, filtered);
}

/** You, set apart from everyone else: what is open on you, and a way to your page and your tasks. */
function youStrip(p: PeopleIndex): string {
  const mine = p.people.find((x) => x.key === me());
  if (!mine)
    return p.people.length
      ? '<p class="muted small ppl-hint">Which one is you? Open your page and choose <b>This is me</b>, and your own work is set apart here.</p>'
      : '';
  const names = JSON.stringify(taskSpellings(p, mine.key));
  return (
    `<section class="ppl-you" aria-label="You"><div><span class="ppl-av" aria-hidden="true">${esc(initials(mine.name))}</span> <b>${esc(mine.name)}</b> <span class="chip">You</span></div>` +
    `<div class="ppl-chips">${mine.overdue ? `<span class="chip late">${mine.overdue} overdue</span>` : ''}<span class="chip">${mine.open} open</span>${mine.waiting ? `<span class="chip dashed">${mine.waiting} waiting</span>` : ''}</div>` +
    `<div class="row-gap"><button class="btn small" data-person="${esc(mine.key)}">Open my page</button><button class="btn small" data-tasks-for="${esc(names)}">Open my tasks</button></div></section>`
  );
}

function listScreen(p: PeopleIndex): string {
  const count = (f: PeopleFilter): number => filterPeople(p.people, f, '').length;
  const chip = (f: PeopleFilter, label: string): string =>
    `<button class="chip ex${peopleState.filter === f ? ' on' : ''}" data-people-filter="${f}" aria-pressed="${peopleState.filter === f}">${label} ${count(f)}</button>`;
  return (
    `<h2 class="title">People</h2><p class="meta">${plural(p.people.length, 'person', 'people')} in your notes, from <code>@mentions</code> and <code>people:</code> fields</p>` +
    aliasedHtml() +
    (p.people.length
      ? youStrip(p) +
        `<div class="ppl-bar"><input id="people-find" class="inp" type="search" autocomplete="off" placeholder="Find a person" aria-label="Find a person" value="${esc(peopleState.find)}">` +
        `<span class="ppl-chips">${chip('all', 'All')}${chip('open', 'With open work')}${chip('waiting', 'Waiting on')}${chip('noprofile', 'No profile')}</span>` +
        `<span class="seg" role="group" aria-label="View"><button data-people-view="cards" aria-pressed="${peopleState.view === 'cards'}">Cards</button><button data-people-view="table" aria-pressed="${peopleState.view === 'table'}">Table</button></span></div>`
      : '') +
    `<div id="people-list">${p.people.length ? listBody(p) : table(p, [])}</div>`
  );
}

/** The preview under the name box: how many lines in how many notes, the note that is renamed, and a warning if two people join. */
function renamePreview(plan: PersonRenamePlan | undefined): string {
  if (!plan) return '<span class="muted small">Type the new name to see what changes.</span>';
  if (plan.error) return `<span class="err-text">${esc(plan.error)}</span>`;
  const files = new Set(plan.changes.map((c) => c.path)).size;
  let h = `<div class="small"><b>${plan.changes.length}</b> line${plan.changes.length === 1 ? '' : 's'} in <b>${files}</b> note${files === 1 ? '' : 's'} will change: <code>@${esc(plan.token)}</code> and <code>people:</code> values.</div>`;
  if (plan.note)
    h += `<div class="small">The person note <code>${esc(plan.note.from)}</code> becomes <code>${esc(plan.note.to)}</code>${plan.note.edits.length ? `, and ${plan.note.edits.length} link line${plan.note.edits.length === 1 ? '' : 's'} to it are updated` : ''}.</div>`;
  if (plan.joins)
    h += `<div class="notice small">${esc(plan.joins)} already exists. Everything named ${esc(plan.oldName)} will become ${esc(plan.joins)}.</div>`;
  const show = plan.changes.slice(0, 8);
  h += `<div class="diff">${show.map((c) => `<div class="muted">${esc(c.path)}:${c.line}</div><div class="del"><span class="sg">−</span><span>${esc(c.before)}</span></div><div class="add"><span class="sg">+</span><span>${esc(c.after)}</span></div>`).join('')}${plan.changes.length > show.length ? `<div class="muted">and ${plan.changes.length - show.length} more lines</div>` : ''}</div>`;
  return h;
}

function renamePanel(name: string): string {
  const r = peopleState.rename;
  if (!r) return '';
  const hasNote = !!built()?.people.find((x) => x.key === peopleState.key)?.note;
  if (r.busy)
    return `<div class="notice loading" role="status" aria-live="polite"><b>Renaming ${esc(name)}…</b><span class="small muted">Notes are changed one at a time. Keep this page open.</span></div>`;
  const ok = !!r.plan && !r.plan.error && (r.plan.changes.length > 0 || !!r.plan.note);
  return (
    `<div class="notice" role="group" aria-label="Rename person"><b>Rename ${esc(name)} everywhere</b>` +
    `<div class="row-gap" style="margin:8px 0"><label class="small" for="person-new-name">New name</label><input id="person-new-name" class="inp" type="text" autocomplete="off" value="${esc(r.name)}" placeholder="For example Ken Smith"></div>` +
    (hasNote
      ? `<label class="check small"><input type="checkbox" id="person-keep-alias"${r.keepAlias ? ' checked' : ''}> Keep the old name as an alias on their note, so old links still work</label>`
      : '') +
    `<div id="person-rename-preview" class="small" aria-live="polite">${renamePreview(r.plan)}</div>` +
    (r.error ? `<div class="notice err small">${esc(r.error)}</div>` : '') +
    `<div class="row-gap" style="margin-top:8px"><button class="btn primary small" data-people-rename-go${ok ? '' : ' disabled'}>Rename</button><button class="btn small" data-people-rename-cancel>Cancel</button></div></div>`
  );
}

function page(p: PeopleIndex, key: string): string {
  const pg = personPage(p, key, today());
  if (!pg) return '<div class="empty">That person is not in your notes any more. <button class="btn" data-people-back>All people</button></div>';
  const { person } = pg;
  const list = (title: string, n: number, body: string): string => `<section class="psec"><h3>${esc(title)} <span class="n">${n}</span></h3>${body}</section>`;
  // Each note shows the line that names them, and opens at that line.
  const is = (name: string): boolean => p.resolve(name) === key;
  const from = peopleState.from;
  const noteList = (notes: typeof pg.notes): string =>
    `<ul class="plain pnotes">${notes
      .slice(0, 25)
      .map((n) => {
        const m = mentionLine(n, is);
        return `<li><button class="res-btn" data-open="${esc(n.path)}" data-line="${m.line}"><span class="rt">${esc(n.title)}</span><span class="chips"><span class="chip quiet">${esc(fmtDate(localDateOf(n.mtime)))}</span><span class="chip src mono">${esc(n.path)}</span>${from?.path === n.path ? '<span class="chip">You came from here</span>' : ''}<span class="chip quiet">line ${m.line}</span></span>${m.context ? `<span class="sn mono">${esc(m.context)}</span>` : ''}</button></li>`;
      })
      .join('')}</ul>`;
  return (
    `<div class="row-gap" style="margin:0 0 8px">${from ? `<button class="btn" data-open="${esc(from.path)}"${from.line ? ` data-line="${from.line}"` : ''} data-people-from>← Back to ${esc(from.title)}</button>` : ''}<button class="btn" data-people-back>All people</button></div>` +
    `<div class="ed-head"><div style="min-width:0"><h2 class="title">${esc(person.name)}</h2><div class="meta">${person.note ? esc(String(person.note.frontmatter.company ?? '')) || 'Person note' : 'No person note yet'}${pg.quietDays !== undefined ? ` · last in a note ${pg.quietDays === 0 ? 'today' : `${pg.quietDays} day${pg.quietDays === 1 ? '' : 's'} ago`}` : ''}${pg.quietDays !== undefined && pg.quietDays >= 21 ? ' · <b>worth a follow-up</b>' : ''}</div></div>` +
    `<div class="ed-actions">${person.note ? `<button class="btn" data-open="${esc(person.note.path)}">Open note</button>` : `<button class="btn primary" data-people-make="${esc(person.key)}">Make a person note</button>`}<button class="btn" data-people-rename>Rename person</button><button class="btn" data-people-me="${me() === person.key ? '' : esc(person.key)}" aria-pressed="${me() === person.key}">${me() === person.key ? 'Not me' : 'This is me'}</button><button class="btn" data-search-q="@${esc(person.key)}">Search @${esc(person.key)}</button></div></div>` +
    renamePanel(person.name) +
    (person.note ? '' : sameAsHtml(p, person.key)) +
    aliasedHtml() +
    (peopleState.last
      ? `<div class="notice ok small" role="status">${esc(peopleState.last.text)} <button class="btn small" data-people-rename-undo>Undo the note changes</button></div>`
      : '') +
    `<div class="pstats"><div class="pstat"><b>${pg.open.length + pg.waiting.length}</b><span>open</span></div><div class="pstat${person.overdue ? ' late' : ''}"><b>${person.overdue}</b><span>overdue</span></div><div class="pstat"><b>${pg.waiting.length}</b><span>waiting</span></div><div class="pstat"><b>${pg.done}</b><span>done</span></div><div class="pstat"><b>${pg.meetings.length}</b><span>meetings</span></div></div>` +
    '<div class="pcols"><div>' +
    list(
      'Open tasks',
      pg.open.length,
      pg.open.length ? `<ul class="tasks">${pg.open.map((t) => row(t.item)).join('')}</ul>` : '<p class="muted small">Nothing open.</p>',
    ) +
    list(
      'Waiting on',
      pg.waiting.length,
      pg.waiting.length ? `<ul class="tasks">${pg.waiting.map((t) => row(t.item)).join('')}</ul>` : '<p class="muted small">Not waiting on anything.</p>',
    ) +
    '</div><div>' +
    list('Meetings', pg.meetings.length, pg.meetings.length ? noteList(pg.meetings) : '<p class="muted small">No dated notes name them.</p>') +
    (pg.journals.length ? list('Journal', pg.journals.length, noteList(pg.journals)) : '') +
    list('Notes', pg.notes.length, pg.notes.length ? noteList(pg.notes) : '<p class="muted small">No other notes name them.</p>') +
    '</div></div>' +
    (logHtml() ? `<div class="plog" aria-live="polite">${logHtml()}</div>` : '')
  );
}

export function html(): string {
  const p = built();
  if (!p) return '';
  const body = peopleState.key ? page(p, peopleState.key) : listScreen(p);
  return `<div class="frame" style="grid-template-columns:minmax(0,1fr)"><section class="main people">${body}</section></div>`;
}

let planSeq = 0;

/** Work out what the typed name would change, and show it under the box without redrawing the box. */
async function refreshPlan(): Promise<void> {
  const r = peopleState.rename;
  const { storage, index } = state;
  const people = built();
  if (!r || !storage || !index || !people) return;
  const seq = ++planSeq;
  const name = r.name;
  const plan = name.trim()
    ? await planPersonRename(storage, index, people, peopleState.key, name).catch((e) => ({ error: errorMessage(e) }) as unknown as PersonRenamePlan)
    : undefined;
  if (seq !== planSeq || peopleState.rename !== r) return;
  r.plan = plan;
  const prev = document.getElementById('person-rename-preview');
  if (prev) prev.innerHTML = renamePreview(plan);
  const go = document.querySelector<HTMLButtonElement>('[data-people-rename-go]');
  if (go) go.disabled = !(plan && !plan.error && (plan.changes.length > 0 || !!plan.note));
}

/** Typing the new name, and the alias box, in the Rename person panel. */
export function input(e: Event): boolean {
  const t = e.target as HTMLInputElement;
  if (t.id === 'people-find') {
    peopleState.find = t.value;
    const p = built();
    const list = document.getElementById('people-list');
    if (p && list) list.innerHTML = listBody(p);
    return true;
  }
  const r = peopleState.rename;
  if (!r) return false;
  if (t.id === 'person-new-name') {
    r.name = t.value;
    r.error = '';
    void refreshPlan();
    return true;
  }
  if (t.id === 'person-keep-alias') {
    r.keepAlias = t.checked;
    return true;
  }
  return false;
}

async function doRename(): Promise<void> {
  const r = peopleState.rename;
  const { storage, index } = state;
  if (!r?.plan || r.plan.error || !storage || !index) return;
  const plan = r.plan;
  r.busy = true;
  render();
  await new Promise((res) => setTimeout(res, 0)); // let the working message paint first
  try {
    const out = await applyPersonRename(storage, index, plan, { keepAlias: r.keepAlias });
    if (out.renamed) openedRenamed(out.renamed.from, out.renamed.to);
    const lines = out.changes.length;
    peopleState.rename = undefined;
    const people = buildPeople(index, today());
    peopleState.key = people.resolve(plan.newName);
    peopleState.last = plan.edits.length
      ? {
          plan,
          text: `Renamed ${plan.oldName} to ${plan.newName}: ${plan.changes.length} line${plan.changes.length === 1 ? '' : 's'} in ${lines} note${lines === 1 ? '' : 's'}${out.renamed ? ', and the person note' : ''}.`,
        }
      : undefined;
    state.log = out.changes[out.changes.length - 1] ?? out.renamed?.changes[out.renamed.changes.length - 1] ?? state.log;
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    r.busy = false;
    r.error = friendly ?? `Could not rename. ${errorMessage(e)}`;
    r.plan = undefined;
  }
  render();
}

async function undoRename(): Promise<void> {
  const last = peopleState.last;
  const { storage, index } = state;
  if (!last || !storage || !index) return;
  try {
    await undoPersonRename(storage, index, last.plan);
    peopleState.last = undefined;
    peopleState.key = buildPeople(index, today()).resolve(last.plan.oldName);
  } catch (e) {
    peopleState.last = undefined;
    state.log = { message: `Could not undo, a note has changed since. ${errorMessage(e)}` };
  }
  render();
}

async function addAlias(key: string): Promise<void> {
  const { storage, index } = state;
  const p = built();
  const s = p ? aliasSuggestions(p).get(key) : undefined;
  if (!storage || !index || !s) return;
  try {
    const write = await addPersonAlias(storage, index, s.into.path, s.alias);
    peopleState.aliased = { alias: s.alias, title: s.into.title, write };
  } catch (e) {
    const friendly = writeFailure(e);
    if (friendly) await rescan();
    state.log = { message: friendly ?? `Could not add the alias. ${errorMessage(e)}`, title: 'Not saved' };
  }
  await rescan();
  render();
}

async function removeAlias(): Promise<void> {
  const { storage, index } = state;
  const a = peopleState.aliased;
  if (!storage || !index || !a || a.undone) return;
  try {
    await undoPersonAlias(storage, index, a.write.result.path, a.write);
    a.undone = true;
  } catch (e) {
    const friendly = writeFailure(e);
    state.log = { message: friendly ?? `Could not undo it. ${errorMessage(e)}`, title: 'Not saved' };
  }
  await rescan();
  render();
}

export async function click(target: HTMLElement): Promise<boolean> {
  if (target.closest('[data-people-rename]')) {
    peopleState.last = undefined;
    peopleState.rename = { name: '', keepAlias: true, busy: false, error: '' };
    render();
    document.getElementById('person-new-name')?.focus();
    return true;
  }
  if (target.closest('[data-people-rename-cancel]')) {
    peopleState.rename = undefined;
    render();
    return true;
  }
  if (target.closest('[data-people-rename-go]')) {
    await doRename();
    return true;
  }
  if (target.closest('[data-people-rename-undo]')) {
    await undoRename();
    return true;
  }
  const pf = target.closest<HTMLElement>('[data-people-filter]')?.dataset.peopleFilter as PeopleFilter | undefined;
  if (pf) {
    peopleState.filter = pf;
    render();
    return true;
  }
  const pv = target.closest<HTMLElement>('[data-people-view]')?.dataset.peopleView;
  if (pv) {
    peopleState.view = pv === 'table' ? 'table' : 'cards';
    try {
      localStorage.setItem('plainfile.peopleview', peopleState.view);
    } catch {
      // Not remembered, still switched.
    }
    render();
    return true;
  }
  const more = target.closest<HTMLElement>('[data-people-more]')?.dataset.peopleMore;
  if (more) {
    if (more === 'attention') peopleState.showAllAttention = true;
    else peopleState.showAllRest = true;
    render();
    return true;
  }
  const mine = target.closest<HTMLElement>('[data-people-me]');
  if (mine) {
    setMe(mine.dataset.peopleMe ?? '');
    render();
    return true;
  }
  const tf = target.closest<HTMLElement>('[data-tasks-for]')?.dataset.tasksFor;
  if (tf) {
    let names: string[] = [];
    try {
      names = JSON.parse(tf) as string[];
    } catch {
      names = [];
    }
    openTasks('all', undefined, names);
    return true;
  }
  const aliasKey = target.closest<HTMLElement>('[data-person-alias]')?.dataset.personAlias;
  if (aliasKey !== undefined) {
    await addAlias(aliasKey);
    return true;
  }
  if (target.closest('[data-person-alias-undo]')) {
    await removeAlias();
    return true;
  }
  const person = target.closest<HTMLElement>('[data-person]')?.dataset.person;
  if (person) {
    openPerson(person);
    return true;
  }
  if (target.closest('[data-people-back]')) {
    peopleState.key = '';
    state.log = undefined;
    render();
    return true;
  }
  const sort = target.closest<HTMLElement>('[data-people-sort]')?.dataset.peopleSort;
  if (sort) {
    peopleState.desc = peopleState.sort === sort ? !peopleState.desc : sort !== 'name';
    peopleState.sort = sort;
    render();
    return true;
  }
  const make = target.closest<HTMLElement>('[data-people-make]')?.dataset.peopleMake;
  if (make) {
    const name = built()?.people.find((x) => x.key === make)?.name ?? make;
    openTemplate('Person');
    const m = state.modal;
    if (m?.step === 'template') {
      m.values.title = name.charAt(0).toUpperCase() + name.slice(1);
      render();
    }
    return true;
  }
  const tg = target.closest<HTMLElement>('[data-toggle]')?.dataset.toggle;
  if (tg) {
    await toggleTask(tg);
    return true;
  }
  if (await openTaskRow(target)) return true;
  return false;
}
