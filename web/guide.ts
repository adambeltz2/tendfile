import { ALIASES, STATUSES } from '../src/fields';
import { frontmatterKeys, tagCounts } from '../src/vocabulary';
import { state } from './store';
import { esc } from './util';

/** The cheat sheet: how notes are written, with examples you can copy, and what your own vault already uses. */

const KNOWN = new Set(['title', 'type', 'tags', 'status', 'due', 'project', 'aliases', 'active', 'sortOrder']);

const EX = {
  plus: `A meeting note that is in the transformhj project folder:
- [ ] Create a diagram for the org setup @adam +transformhj due:2026-12-05

and a line in a note of another project, filed under +website instead:
- [ ] Order the new logo files +website`,
  tasklink: `A task line in a note:
- [ ] Draft the JD @sam due:2026-12-04

Right-click it, then "Make this its own task note". The line becomes a link:
- [ ] [[Draft the JD]]

and tasks/Draft the JD.md holds the date, the person and the status:
---
title: Draft the JD
status: todo
due: 2026-12-04
created: 2026-11-30
people: [sam]
source: "[[Leadership meeting]]"
---
Tick the box in either place and both are ticked.`,
  meeting: `---
title: Leadership meeting
type: meeting
date: 2026-12-07
series: Leadership meeting
previous: "[[2026-11-30 Leadership meeting]]"
people: [ken, sam]
---
## Agenda
- [[Hiring plan]]
  - [ ] Draft the JD @sam due:2026-12-11
- [[Q1 budget]]

## Action items
- [ ] [[Send the budget draft]]`,
  topic: `---
title: Hiring plan
type: topic
---
## Where we are
JD drafted, two roles open.

## Decisions
- 2026-11-30 Hire the platform role first.`,
  note: `---
title: Kickoff call with Dana
type: meeting
date: 2026-11-17
project: website-relaunch
tags: [launch, meeting]
aliases: [Dana call]
---

## Decisions
- Launch date is **Dec 8**
- [ ] Send logo files @dana due:2026-11-23
- [ ] Draft the memo status:doing       # or status:waiting`,
  tags: `tags: [launch, meeting]        # a short list in the frontmatter

tags:                          # or one per line
  - launch
  - meeting

See #launch and #area/home     # tags can sit in the text too`,
  quick: `Send logo files +website-relaunch @dana #launch due:friday

start with (A) for a priority: (A) Call Dana +site
repeat at the end: Team sync every week  ·  Standup every monday
plus: due:today  due:tomorrow  due:mon  due:next-week  due:+3d  due:2026-11-23
     start:mon  (hidden from Today and Overdue until then)
status:  status:doing  status:waiting  status:todo (the default)

or dates in plain words at the end of the line:
Call Dana tomorrow  ·  Send report next fri  ·  Renew in 3 days  ·  Pay rent end of month`,
  task: `- [ ] Send logo files @dana #launch due:2026-11-23 created:2026-11-21
- [x] Share staging link`,
  taskfile: `---
title: Write pricing page copy
status: doing
due: 2026-11-24
created: 2026-11-21
project: website-relaunch
tags: [launch]
people: [dana]
---
Draft three tiers.`,
  links: `[[pricing-research]]                 a link by name
[[pricing-research#Risks]]           to one heading of it (typing # offers them)
[[#Risks]]                           to a heading of this note
[[pricing-research|the research]]    with your own words shown
[[projects/site/index]]              with a folder, if two notes share a name
[the plan](projects/site/plan.md)    a normal markdown link
![logo](../_attachments/logo.png)    an image`,
  follow: `- Ask Dana to confirm the launch date #followup`,
  project: `---
title: Kitchen Remodel
active: true
sortOrder: 1
---
Cabinet quote came in at $14,200.`,
  dates: `created:2026-11-21      when it was added (filled in for you)
done:2026-11-23         when it was finished (filled in when you tick it)
rec:1w                  repeats a week after its due date (rec:+3d: 3 days after you finish it)
due:2026-11-23          what tendfile writes
#due:2026-11-23         from the first Notebook app
📅 2026-11-23           Obsidian Tasks
[due:: 2026-11-23]      Dataview`,
  template: `---
tendfile:
  name: Weekly review
  folder: reviews
  filename: "{{date}} review"
title: Review {{date}}
tags: [review]
---
## Wins
{{cursor}}

## Next week`,
};

const KEYS: [string, string, string][] = [
  ['title', 'title: Kickoff call', 'The name shown in lists and links. If missing, the first # heading, then the file name.'],
  ['type', 'type: meeting', 'Groups notes. type: project makes a Project card. type: task makes a task file.'],
  ['tags', 'tags: [launch, meeting]', 'Same as #launch in the text. Find them with tag:launch in Search.'],
  ['status', 'status: doing', 'Makes a task file (with status: and type: task, in any folder). Board columns on the Tasks screen: todo, doing, waiting, done.'],
  ['due', 'due: 2026-11-24', 'The date for a task file. It appears in Tasks, grouped by date (overdue, today, this week, later).'],
  ['created', 'created: 2026-11-21', 'When a note or task was made. tendfile fills it in for tasks, notes in a project, and new projects.'],
  ['people', 'people: [dana, sam]', 'Who a task file involves, the same as @dana in an inline task. Search with @dana.'],
  ['series', 'series: Leadership meeting', "Names a recurring meeting. If missing, the meeting's title is its series."],
  [
    'previous',
    'previous: "[[2026-11-30 Leadership meeting]]"',
    'The meeting before this one. Written by Next meeting. Gives the Previous and Next buttons on a meeting note.',
  ],
  ['source', 'source: "[[Leadership meeting]]"', 'Where a task note came from. Written when a task line is made its own note.'],
  ['project', 'project: website-relaunch', 'Files a note under that project, and links related notes in Explorer.'],
  ['aliases', 'aliases: [Dana, D. Ortiz]', 'Other names a [[link]] can use. Renaming a note adds its old name here.'],
  ['active', 'active: true', 'With sortOrder, makes a numbered Project card. active: false keeps it, collapsed.'],
  ['sortOrder', 'sortOrder: 1', 'The order of Project cards, lowest first.'],
  ['anything else', 'client: Northfield', 'Kept exactly as you wrote it and shown in the properties panel.'],
];

const SHORTCUTS: [string, string][] = [
  [
    'Ctrl/Cmd + P',
    'Go to: open a note by a few letters, add a task by typing it (Call Dana @dana due:friday), make a note, or run an action. Words that appear inside notes and tasks are found too, under "In your notes and tasks". Try "move kick" to move the note whose name matches',
  ],
  [
    'Alt + ← / →',
    'Back and forward through the notes you opened (the ‹ › buttons above the note do the same). Opening a note part way back drops what was ahead.',
  ],
  ['Ctrl/Cmd + K', 'Search'],
  ['Alt + N (Option + N on a Mac)', 'Quick note: a new note named with the date and time, ready to type'],
  [
    'Share from another app',
    'With tendfile installed, choose it in the Share sheet of a browser or app: a Save to your Inbox dialog shows the note it would make, and Save puts it in the Inbox',
  ],
  [
    'Paste cells from a spreadsheet or a query result',
    'Cells copied from Excel, Sheets or a database tool paste as a markdown table (not inside code or a table). Ctrl/Cmd + Shift + V pastes plain text instead',
  ],
  [
    'Copy, Copy as SQL and Download CSV (under a table)',
    'Copy the table as tab-separated text for a spreadsheet or ticket, as a SQL VALUES list (numbers bare, text quoted, empty cells NULL), or download a CSV file. Nothing is changed in the note',
  ],
  [
    '← + Column, ← Move and Move → (table toolbar)',
    'Add a column to the left of the one you are in, or move that column one place left or right. The header, the alignment and every cell move together, so nothing is left behind',
  ],
  [
    'Sort A–Z and Sort Z–A (table toolbar)',
    'Put the table rows in order by the column of the cell you are in: numbers as numbers, text ignoring case, empty cells last. Only the order of the lines changes; Undo puts it back',
  ],
  [
    'The arrow at the end of a heading',
    "Folds that heading's section (everything up to the next heading of the same or a higher level) behind one line. Ctrl+Shift+[ folds the section the cursor is in, Ctrl+Shift+] opens it. Ctrl+Alt+[ folds every heading in the note and Ctrl+Alt+] opens them all (the note's ⋯ More menu has the same two, and Go to… also has Fold headings at level 1, 2 and 3, to see the outline one level down). The text stays in the note, and X-ray shows it all",
  ],
  [
    'Pin to Home (on Search)',
    "Keeps the search you typed as a row on Home's Saved searches card, with a live count of what it finds. Press a row to run it; ↑ ↓ reorder and ✕ unpins. Up to eight, kept on this device",
  ],
  [
    'Paste a web address over selected words',
    'Select words and paste an address: they become [words](address). Ctrl/Cmd + Shift + V pastes the address as plain text instead. Not in code or the properties',
  ],
  [
    'A fenced code block',
    'Shows its language (the word after the three backticks) and a Copy button that copies the code without the fences. SQL, JSON, JavaScript and TypeScript, Python, shell and YAML blocks are coloured as you type',
  ],
  [
    "Start today's journal",
    'When the journal before it has open tasks, they are shown exactly as they are and you choose: Move them to the new journal, Copy them (the earlier one stays as it is), or start without them',
  ],
  ['Point at a [[link]]', 'Shows the first lines of the note it links to (or says it does not exist yet). Clicking still opens it'],
  ['Click a #tag', 'A card shows how many open tasks and notes carry it, and opens the Tasks screen filtered to it, the topic that claims it, or a search'],
  ['Ctrl/Cmd + S', 'Save the open note now (it also saves by itself)'],
  ['Ctrl/Cmd + B / I', 'Bold or italic the selection (press again to take it off); with nothing selected, type between the marks'],
  ['Ctrl/Cmd + V on an image', 'Paste a screenshot into the open note: it is saved in _attachments and shown inline'],
  ['⋯ More, then Copy as formatted text', 'Copy the note (or the selection) cleanly for Word, Docs or email. Print or save as PDF is beside it'],
  [
    '/ then a snippet name at the start of a line',
    'Put a snippet there: a note with type: snippet, whose text is inserted at the cursor. A {{word}} in it is a blank: type over it, Tab goes to the next. {{date}}, {{time}} and {{weekday}} are filled in for you. Type /snippet to see only the snippets',
  ],
  [
    '/table at the start of a line',
    'Insert a table: it asks how many columns and rows. Click a cell to type in it; Tab and Enter move between cells, Ctrl/Cmd+B bolds, and Show markdown swaps one table to its lines',
  ],
  ['Alt + N', 'Quick note: titled with the date and time, ready to type'],
  ['J and K, then X or E (on Tasks)', 'Move down and up the task list, tick the chosen task (X), or open its note (E)'],
  ['F2', 'Rename the open note'],
  ['F2 (on a folder in the tree)', 'Rename that folder. Right-click a folder and choose Rename… for the same'],
  ['Ctrl/Cmd + Shift + M', 'Move the open note to another folder'],
  ['M (on a note in the folder tree)', 'Move that note to another folder. Dragging a note onto a folder opens the same preview'],
  [
    'X (on a note in the folder tree)',
    'Pick the note, to move it together with others picked (Ctrl or Cmd+click does the same). Dragging a picked note takes all of them; a folder can be dragged onto a folder too',
  ],
  ['Ctrl/Cmd + F', 'Find in this note (Enter or F3 for the next match, Shift for the one before, Esc to close)'],
  ['Ctrl/Cmd + Shift + X', 'Toggle X-ray'],
  ['Ctrl/Cmd + Shift + E', 'Explore notes related to the open note'],
  ['Right-click or long-press a note', 'Its actions: open, move, rename, duplicate, pin, copy link, delete'],
  ['?', 'This cheat sheet'],
  ['Esc', 'Close a menu, dialog or focus mode'],
];

const OPERATORS: [string, string][] = [
  ['tag:launch   #launch', 'Notes and tasks with that tag'],
  ['folder:projects', 'Only inside a folder'],
  [
    'project:website   project:"Tax 2026"',
    'Everything in a project: the notes whose project: names it, wherever they sit. Also works in the Notes list filter',
  ],
  ['type:meeting', 'Notes of a type. type:task finds tasks'],
  ['is:task  is:note  is:open  is:done', 'Narrow by kind or state'],
  [
    'due:<2026-12-01   due:>2026-11-20   due:2026-11-24   due:today  due:tomorrow  due:friday',
    'Tasks by due date, as a date or a word (the words quick add understands, and yesterday)',
  ],
  ['modified:today  modified:week  modified:<2026-11-01', 'Notes changed on a day, in the last week, or before a date'],
  ['created:today  created:2026-11-21', 'Notes and tasks by their created date'],
  ['@dana', 'A person on a task, or a name in the text. Click it in a note for a card with Open person'],
  ['"exact phrase"', 'Words in that order. Case, accents and the difference between - . _ / do not matter: 2026-12-11 finds 2026.12.11, cafe finds Café'],
];

function block(id: string, caption: string, code: string): string {
  return (
    `<div class="ex"><div class="ex-h"><span>${esc(caption)}</span><button class="btn small" data-copy="${id}">Copy</button></div>` +
    `<pre class="code" id="ex-${id}">${esc(code)}</pre></div>`
  );
}

function section(id: string, title: string, body: string): string {
  return `<section class="gsec" id="sec-${id}"><h3>${esc(title)}</h3>${body}</section>`;
}

function vault(): string {
  const idx = state.index;
  if (!idx) return '<p class="muted">Open a folder to see the tags and keys your own notes use.</p>';
  const tags = tagCounts(idx).slice(0, 60);
  const keys = frontmatterKeys(idx);
  let h = '';
  if (!tags.length) h += '<p class="muted">No tags yet. Add <code>tags: [launch]</code> to a note, or <code>#launch</code> in its text.</p>';
  else {
    const max = tags[0]?.count ?? 1;
    h += '<div class="cloud" role="list" aria-label="Tags in your vault, bigger means more notes">';
    for (const t of tags) {
      const size = max > 1 ? 13 + 15 * (Math.log(t.count) / Math.log(max)) : 16;
      h += `<button class="cloud-tag mono" role="listitem" style="font-size:${size.toFixed(1)}px" data-search-q="tag:${esc(t.tag)}" title="${t.count} note${t.count === 1 ? '' : 's'}. Click to search.">#${esc(t.tag)}<sup>${t.count}</sup></button>`;
    }
    h += '</div>';
  }
  h += '<h4>Frontmatter keys your notes use</h4>';
  if (!keys.length) return `${h}<p class="muted">None of your notes have frontmatter yet. That is fine: plain notes work too.</p>`;
  h += '<div class="table-wrap"><table><thead><tr><th>Key</th><th>Notes</th><th>Example values</th><th>tendfile uses it</th></tr></thead><tbody>';
  for (const k of keys) {
    h += `<tr><td class="mono">${esc(k.key)}</td><td>${k.count}</td><td class="mono small">${k.samples.map(esc).join(' &nbsp; ')}</td><td>${KNOWN.has(k.key) ? 'yes' : '<span class="muted">kept as written</span>'}</td></tr>`;
  }
  return `${h}</tbody></table></div>`;
}

export function html(): string {
  const toc: [string, string][] = [
    ['note', 'A note'],
    ['keys', 'Keys'],
    ['tags', 'Tags'],
    ['tasks', 'Tasks'],
    ['links', 'Links'],
    ['meetings', 'Meetings and topics'],
    ['notebook', 'Follow-ups and projects'],
    ['search', 'Search'],
    ['fields', 'Standard fields'],
    ['shortcuts', 'Quick keys'],
    ['templates', 'Templates'],
    ['vault', 'Your vault'],
  ];
  let h = '<div class="frame" style="grid-template-columns:minmax(0,1fr)"><section class="main guide">';
  h +=
    '<h2 class="title">Cheat sheet</h2><p class="meta">How to write notes so tendfile can use them. Everything here is plain text in your files. Nothing is required.</p>';
  h += `<nav class="toc" aria-label="Sections">${toc.map(([id, l]) => `<button class="chip" data-scroll="sec-${id}">${esc(l)}</button>`).join('')}</nav>`;

  h += section(
    'note',
    'A note',
    '<p>A note is a markdown file. While you type, <code>[[</code>, <code>#</code>, <code>@</code> and frontmatter values such as <code>project:</code> offer what already exists. The block between the two <code>---</code> lines at the top is the <b>frontmatter</b>: properties as <code>key: value</code>. Everything under it is the note.</p>' +
      block('note', 'A meeting note', EX.note),
  );

  h += section(
    'keys',
    'Keys tendfile understands',
    '<p>Any key is allowed and is kept exactly as you wrote it. These ones also do something:</p><div class="table-wrap"><table><thead><tr><th>Key</th><th>Looks like</th><th>What it does</th></tr></thead><tbody>' +
      KEYS.map(([k, e, d]) => `<tr><td class="mono">${esc(k)}</td><td class="mono small">${esc(e)}</td><td>${esc(d)}</td></tr>`).join('') +
      '</tbody></table></div>',
  );

  h += section(
    'tags',
    'Tags',
    '<p>Tags are not case sensitive. They can use letters, numbers, <code>-</code>, <code>_</code> and <code>/</code> for nesting, and need at least one letter, so <code>#2026</code> is not a tag.</p>' +
      block('tags', 'Three ways to tag', EX.tags),
  );

  h += section(
    'tasks',
    'Tasks',
    '<p>A task is a checkbox line in any note, or a note of its own. Typing <code>- [ ] </code> turns into a checkbox as you type, and a typed <code>*</code> is saved as <code>-</code>.</p>' +
      block('quick', 'Quick add: one line in the box on Home or Tasks', EX.quick) +
      "<p>Beside the box, <b>Save it as</b> chooses where the line goes: a task note of its own (the default), one checkbox line in today's journal, or one checkbox line in the note of the project named with <code>+Project</code>. Each project page has its own box that files into that project.</p>" +
      block('task', 'A task inside a note', EX.task) +
      block('taskfile', 'A task as its own file (status: and type: task)', EX.taskfile) +
      '<p>Dates are read in several styles, and written the first way:</p>' +
      block('dates', 'Due dates', EX.dates) +
      "<p><b>Waiting on someone.</b> In a task's details, <b>Waiting on…</b> asks who and sets <code>status:waiting</code>, the day it began and <code>@name</code> in one step. On a task that is waiting, <code>@dana</code> means you are waiting on Dana, and its <code>due:</code> date is the day to follow up (Reschedule is renamed Follow up). Home groups what you are waiting on by person.</p>" +
      '<p><b>A window for your day.</b> <b>Pop out this view</b> in the Tasks View menu (or <b>Pop out Tasks</b> in the ⋯ menu) opens a small second window with no tabs: quick add, then what is late, due today, what you are waiting on, and the week. Tick a task there and it is written to the file at once; the main window reads the change within a moment, and the other way round. Click a title and the note opens in the main window. The window opens again at the size and place you left it.</p>' +
      '<p><b>Peek at a link.</b> Point at a <code>[[link]]</code> in the editor and pause, or, on a touch screen, rest a finger on it for half a second, to see the opening lines of the note it points to. A short tap opens the link.</p>' +
      '<p><b>Overdue on the icon, and a daily reminder.</b> In the installed app, the icon shows how many tasks are overdue (the same ones as Overdue on Today), and the number clears when you catch up. <b>Daily reminder</b> in the ⋯ menu asks the browser for permission and, once a day, while tendfile is open in the background, says what is late and due today. It only works while the app is open: there is no server to wake it. Turn it off in the same place.</p>' +
      "<p><b>A task line can become a note of its own.</b> Right-click a checkbox line in the editor (Shift+right-click keeps the browser menu), type <code>/tasknote</code> at the end of the line (works on a phone), use the button in the task pane, or type <i>make this task</i> in Go to…. The line is replaced by a link to the new task note, and ticking either one ticks both, whichever was changed last, even when the tick is made in another program and tendfile then checks for changes. A <code>status:doing</code> on the line becomes the note's status. Tasks lists it once.</p>" +
      block('tasklink', 'A task line made its own note', EX.tasklink) +
      "<p><b><code>+project</code> files a task line under a project</b>, whatever note it is in (the todo.txt way). Type <code>+</code> on a checkbox line and pick one of your projects. The task shows in that project, its next action and its counts, and in the note it is written in. The name must be the project's title, folder or file name, with hyphens for spaces, and a name that is not a project does nothing. It is not for <code>+3d</code> or <code>rec:+1w</code>, which stay what they are.</p>" +
      block('plus', '+project on a task line', EX.plus),
  );

  h += section(
    'links',
    'Links',
    '<p>Links are worked out from your files, so back-links are never stored. Rename a note in tendfile and every link to it is rewritten.</p>' +
      block('links', 'Linking', EX.links),
  );

  h += section(
    'meetings',
    'Meetings and topics',
    "<p><b>One note per meeting, so you can see that it happened. Topics are their own notes, where you consolidate what you know.</b> A meeting links to the topics it discussed, so a topic's back-links are its meetings. Nothing is copied between them. Open a topic and its <b>Context</b> tab collects, each time you look, its open tasks, the meetings that discussed it with what you wrote under the link, and other notes that mention it. To collect by tag too, the topic claims one in its own <code>tags:</code> line (the Context tab has a button), and then anything tagged with it, in any note, joins the topic. <b>Pin</b> beside a line adds it under the topic's Decisions with a link back. Vault health's Topics check finds tags that no topic collects.</p>" +
      block('meeting', 'A meeting note (type: meeting)', EX.meeting) +
      block('topic', 'A topic note (type: topic)', EX.topic) +
      '<ul>' +
      '<li><b>Next meeting…</b> (on a meeting note) asks for its name (the title and the file name; a day at the start of the title moves to the new date) and makes the next dated note from your Meeting template, in the same folder as the meeting before it. It keeps the people and project, adds <code>series:</code> and <code>previous:</code>, puts the topics you tick under the agenda, and carries over the open actions you tick. It suggests the same gap as between the last two meetings, else a week. Nothing is written until you press Make.</li>' +
      '<li><b>Carried actions</b> become task notes that both meetings link to, so ticking one ticks it in both. The old meeting keeps its line, now a link.</li>' +
      '<li><b>Connecting meetings you already have:</b> the New meeting form has a Series box (it offers the recurring meetings you already have), and a new meeting starts with that <code>series:</code> and an empty <code>previous:</code> line. On any meeting, the Properties panel has a Series box and a Previous picker that fill them in, so you can link an older run of notes one at a time.</li>' +
      '<li><b>Previous and Next</b> buttons come from the <code>previous:</code> links. Next is worked out from the links, so nothing is stored. Renaming a meeting in tendfile rewrites the link.</li>' +
      '<li><b>The Topics screen</b> (under ⋯ More) lists every topic with when a meeting last discussed it, how many meetings, and the open actions. A dashed date means more than two weeks quiet. A meeting dated after today has not discussed anything yet, so it does not count.</li>' +
      '<li><b>Which actions belong to a topic:</b> a task on a line that links the topic, a task indented under a list item that links it (as in the example), or a task written in the topic note itself.</li>' +
      '<li>A topic is made with + New, Topic (or + Topic on the Topics screen). Start a meeting with + New, Meeting.</li>' +
      '<li><b>The Tags screen</b> (under ⋯ More) lists every tag with how many notes use it. <b>Rename or merge</b> changes a tag everywhere it is written (the <code>tags:</code> list and every <code>#word</code>, except in code) and shows the lines before and after first; naming an existing tag merges them. Tags that look alike (<code>launch-plan</code>, <code>launch_plan</code>) are offered for merging, <b>Delete</b> takes a tag out of every note, and Undo puts every note back.</li>' +
      '</ul>',
  );

  h += section(
    'notebook',
    'Follow-ups and projects',
    '<p>From the first Notebook app, still supported. Any line tagged <code>#followup</code> appears in Follow-ups, and so does any task (a checkbox line, or a task made with the one-line add) tagged <code>#followup</code> until it is done. A note with <code>active</code> or <code>sortOrder</code> becomes a numbered card in Projects. Make one with <b>+ New</b> then <b>Project</b>: it creates a folder with an index note, and the + Task and + Note buttons on its card file new things inside it.</p>' +
      block('follow', 'A follow-up', EX.follow) +
      block('project', 'A project note', EX.project),
  );

  h += section(
    'search',
    'Search',
    '<p>Words search titles, text, paths and tags. Add operators to narrow them. Press Ctrl or Cmd K anywhere.</p><div class="table-wrap"><table><tbody>' +
      OPERATORS.map(([o, d]) => `<tr><td class="mono small">${esc(o)}</td><td>${esc(d)}</td></tr>`).join('') +
      '</tbody></table></div>',
  );

  h += section(
    'fields',
    'Standard fields (keeping notes uniform)',
    '<p>tendfile reads many spellings and never requires any of them: a note that lacks a field just has no value for it. What the app <b>writes</b> always uses the standard names below. In a project, the <b>Tidy</b> panel lists notes that differ and fixes them one line at a time, only when you press Fix.</p><div class="table-wrap"><table><thead><tr><th>Field</th><th>Standard value</th><th>Also understood</th></tr></thead><tbody>' +
      `<tr><td class="mono">status</td><td class="mono small">${STATUSES.join(' · ')}</td><td class="small">${esc('"In Progress", wip, blocked, on hold, complete, closed …')}; or the key <span class="mono">${ALIASES.status?.join(', ')}</span></td></tr>` +
      `<tr><td class="mono">due</td><td class="mono small">2026-11-23</td><td class="small">${esc('"Nov 23 2026"')}; or the key <span class="mono">${ALIASES.due?.join(', ')}</span></td></tr>` +
      `<tr><td class="mono">people</td><td class="mono small">[dana, sam]</td><td class="small">@name on a task line; or the key <span class="mono">${ALIASES.people?.join(', ')}</span></td></tr>` +
      '<tr><td class="mono">project</td><td class="mono small">site, or [site, kitchen]</td><td class="small">names the project; a folder does not</td></tr>' +
      '<tr><td class="mono">tags</td><td class="mono small">[launch]</td><td class="small">#launch in the text</td></tr>' +
      '<tr><td class="mono">created</td><td class="mono small">2026-11-21</td><td class="small">➕ 2026-11-21, [created:: 2026-11-21]</td></tr>' +
      '</tbody></table></div>',
  );

  h += section(
    'shortcuts',
    'Quick keys and menus',
    '<p>On a phone, a row of buttons above the keyboard writes a task for you: <b>☐ Task</b> (a checkbox on the line), <b>Due</b> (a day), indent and outdent, <b>#</b>, <b>@</b> and Undo. Use <b>Go to…</b> in the header and the <b>⋯ More</b> menu on a note. Pin a note to keep it at the top of the list (it writes <code>pinned: true</code>). Moving a note updates the links that would break and offers Undo.</p><div class="table-wrap"><table><tbody>' +
      SHORTCUTS.map(([k, d]) => `<tr><td class="mono small">${esc(k)}</td><td>${esc(d)}</td></tr>`).join('') +
      '</tbody></table></div>',
  );

  h += section(
    'templates',
    'Templates',
    '<p>A template is a markdown file in <code>.tendfile/templates/</code>. Its <code>tendfile:</code> block names it and says where the new note goes, and is removed from the note it makes. Each <code>{{name}}</code> becomes a question when you use it. <code>{{date}}</code>, <code>{{date+7d}}</code>, <code>{{date-1d}}</code>, <code>{{time}}</code>, <code>{{datetime}}</code>, <code>{{weekday}}</code>, <code>{{weekdayshort}}</code>, <code>{{monthshort}}</code>, <code>{{weekstart}}</code> (the Monday of this week), <code>{{weekend}}</code> (the Sunday; both take + and - days), <code>{{day}}</code>, <code>{{week}}</code>, <code>{{month}}</code>, <code>{{year}}</code>, <code>{{datelong}}</code> and <code>{{cursor}}</code> are built in. <b>Save as template…</b> in the More menu of a note makes a template from that note, and <b>Templates</b> in the ⋯ menu lists, changes and deletes them.</p>' +
      block('template', '.tendfile/templates/weekly-review.md', EX.template),
  );

  h += section('vault', 'In your vault', `<p class="muted">Bigger tags are on more notes. Click one to search it.</p>${vault()}`);
  return `${h}</section></div>`;
}

/** Copy an example. Falls back to selecting it, because some browsers refuse clipboard access. */
export async function copy(button: HTMLElement): Promise<void> {
  const pre = document.getElementById(`ex-${button.dataset.copy}`);
  if (!pre) return;
  const original = button.textContent;
  try {
    await navigator.clipboard.writeText(pre.textContent ?? '');
    button.textContent = 'Copied';
  } catch {
    const r = document.createRange();
    r.selectNodeContents(pre);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
    button.textContent = 'Selected. Press Ctrl+C';
  }
  window.setTimeout(() => {
    button.textContent = original;
  }, 2200);
}

export function scrollTo(id: string): void {
  const el = document.getElementById(id);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
}
