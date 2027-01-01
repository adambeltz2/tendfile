import { BOOKMARK_ICON, pinMenuHtml } from './pin-menu';
import { installUpdateCheck } from './update-check';
import { fsaSupported, FsaStorage } from '../src/fsa-storage';
import { loadScreen, screens } from './lazy-screens';
import * as paneResize from './pane-resize';
import * as journalScreen from './journal';
import * as cloudUi from './cloud';
import * as homeScreen from './home';
import { cacheNamespace } from './handle-store';
import * as inboxScreen from './inbox';
import * as taskEditor from './hub';
import * as newmenu from './newmenu';
import * as menu from './menu';
import * as folderRename from './folder-rename';
import * as firstRun from './first-run';
import * as templateSave from './template-save';
import { applyTextWidth } from './text-width';
import * as backup from './backup';
import * as popout from './popout';
import * as appBadge from './badge';
import * as sync from './sync';
import * as move from './move';
import * as notes from './notes';
import { installAddress, syncAddress } from './note-address';
import * as notesClick from './notes-click';
import { createFolder as createTreeFolder, hooks as treeHooks, treeDragEnd, treeDragOver, treeDragStart, treeDrop, treeKeydown, treePick } from './folder-tree';
import * as palette from './palette';
import { stepNote } from './opened';
import { cardActions } from './person-card';
import { tagActions } from './tag-card';
import { currentNoteAsFrom, openPersonPage } from './person-nav';
import * as projectScreen from './project';
import { installDiagnostics } from './diagnostics';
import { install, installButton, listenForInstall } from './install';
import { ALL_PROJECTS } from '../src/projects';
import * as rename from './rename';
import { planOutsideRename, renameKind } from '../src/rename';
import * as search from './search';
import * as suggest from './suggest';
import { searchState } from './search';
import {
  healthCount,
  cancelLoad,
  lastScanAt,
  justDone,
  loadContext,
  loading,
  paintProgress,
  loadVault,
  onVaultChange,
  openFolder,
  lastService,
  leaveVault,
  openSample,
  render as requestRender,
  quickAddLine,
  reopenSaved,
  rescan,
  resumeSaved,
  setRenderer,
  state,
  type ScreenId,
} from './store';
import * as todayScreen from './today';
import * as nextMeetingUi from './next-meeting';
import * as share from './share';
import { setStatus as setNoteStatus } from './notes-state';
import type { QuickView } from '../src/hub';
import { esc, closestEl } from './util';
import { LOGO_MARK } from './logo';

const app = document.getElementById('app') as HTMLElement;

/* ---------- theme ---------- */

type ThemeSetting = 'light' | 'dark' | 'system';

function themeSetting(): ThemeSetting {
  const set = document.documentElement.getAttribute('data-theme');
  return set === 'light' || set === 'dark' ? set : 'system';
}

/** Light, dark, or follow the system. The choice is remembered on this device. */
function setTheme(next: ThemeSetting): void {
  if (next === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', next);
  try {
    if (next === 'system') localStorage.removeItem('plainfile-theme');
    else localStorage.setItem('plainfile-theme', next);
  } catch {
    /* private window: the choice just lasts for this visit */
  }
  requestRender();
}

/** The named palettes. Greyscale is the default and sets no attribute. */
const PALETTES = [
  ['grey', 'Greyscale'],
  ['ocean', 'Ocean'],
  ['forest', 'Forest'],
  ['clay', 'Clay'],
  ['plum', 'Plum'],
] as const;
type Palette = (typeof PALETTES)[number][0];

function paletteSetting(): Palette {
  const set = document.documentElement.getAttribute('data-palette');
  return PALETTES.some(([v]) => v === set) ? (set as Palette) : 'grey';
}

/** Pick a palette (accent, state colours and tinted surfaces). The choice is remembered on this device. */
function setPalette(next: Palette): void {
  if (next === 'grey') document.documentElement.removeAttribute('data-palette');
  else document.documentElement.setAttribute('data-palette', next);
  try {
    if (next === 'grey') localStorage.removeItem('plainfile-palette');
    else localStorage.setItem('plainfile-palette', next);
  } catch {
    /* private window: the choice just lasts for this visit */
  }
  requestRender();
}

/** A magnifying glass, drawn with currentColor. */
const SEARCH_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

/** A small month grid, drawn with currentColor so it follows the light and dark themes. */
const CALENDAR_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';

function themeControl(): string {
  const cur = themeSetting();
  const btn = (v: ThemeSetting, label: string, title: string): string =>
    `<button data-theme-set="${v}" aria-pressed="${cur === v}" title="${title}">${label}</button>`;
  return (
    '<div class="seg theme-seg" role="group" aria-label="Color theme">' +
    btn('light', 'Light', 'Always light') +
    btn('dark', 'Dark', 'Always dark') +
    btn('system', 'Auto', 'Follow your device setting') +
    '</div>' +
    '<div class="palette-seg" role="group" aria-label="Palette">' +
    PALETTES.map(
      ([v, label]) =>
        `<button data-palette-set="${v}" aria-pressed="${paletteSetting() === v}" title="${label} palette"><span class="pal-dot" data-p="${v}" aria-hidden="true"></span>${label}</button>`,
    ).join('') +
    '</div>'
  );
}

/** Which header tab is the current one. Tasks and Projects are both the project screen; the path tells them apart. */
function isCurrent(id: ScreenId): boolean {
  const onAll = state.screen === 'projects' && projectScreen.projectState.path === ALL_PROJECTS;
  if (id === 'tasks') return onAll;
  if (id === 'projects') return state.screen === 'projects' && !onAll;
  return state.screen === id || (id === 'search' && state.screen === 'explore');
}

/* ---------- screens ---------- */

/** The tabs used every day sit in the header; the rest are under More, so the bar stays short. */
const NAV: { id: ScreenId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'inbox', label: 'Inbox' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'projects', label: 'Projects' },
  { id: 'topics', label: 'Topics' },
  { id: 'notes', label: 'Notes' },
];
/** Everything else is under the ⋯ menu (and Calendar has its own icon), so the header stays short. (On a phone the header tabs become the bottom bar, where Topics stays under More.) */
const NAV_MORE: { id: ScreenId; label: string }[] = [
  { id: 'people', label: 'People' },
  { id: 'tags', label: 'Tags' },
  { id: 'templates', label: 'Templates' },
  { id: 'settings', label: 'Settings' },
  { id: 'explore', label: 'Explore connections' },
  { id: 'health', label: 'Vault health' },
];
/** The header's ⋯ menu (more screens, the cheat sheet, folder actions, the color theme) is open. */
let hdrMenuOpen = false;
let pinMenuOpen = false;

/** Back from a note opened from another screen: that screen again, as it was left (its view, filters, search and scroll). */
async function backFromNote(): Promise<void> {
  const from = notes.notes.cameFrom;
  if (!from) return;
  const screen = from.screen as ScreenId;
  notes.notes.cameFrom = undefined;
  await loadScreen(screen);
  await notes.flush();
  state.log = undefined;
  state.error = '';
  state.modal = undefined;
  if (screen !== 'notes') await taskEditor.closeEditor();
  state.screen = screen;
  requestRender();
  window.setTimeout(() => window.scrollTo(0, from.y), 0);
}

async function go(screen: ScreenId, view?: QuickView): Promise<void> {
  notes.notes.cameFrom = undefined; // choosing a screen from the header starts fresh
  justDone.clear(); // a task just ticked stays struck in place only while you stay on that list
  await loadScreen(screen);
  await notes.flush();
  state.log = undefined; // the readout of the last change belongs to the screen it was made on
  if (screen !== 'notes') await taskEditor.closeEditor(); // the Tasks split view's editor belongs to that screen
  // Tasks is the project hub over everything, and the place to start the day. The old Today screen is the late and due-today view, as the Home Today card lists it.
  if (screen === 'today') return projectScreen.openTasksNow();
  if (screen === 'tasks') return projectScreen.openTasks(view ?? 'all');
  // The Projects tab shows the list of projects, not whichever project (or the all-tasks view) was open last.
  if (screen === 'projects') projectScreen.projectState.path = '';
  if (screen === 'inbox' && state.screen !== 'inbox') inboxScreen.startInbox();
  if (screen === 'calendar' && state.screen !== 'calendar') screens.calendar?.openAtToday();
  state.error = '';
  // Choosing People shows the list of people, not whichever person you looked at last.
  if (screen === 'people') screens.people?.openList();
  if (screen === 'topics') screens.topics?.openList();
  if (screen === 'tags') screens.tags?.openList();
  if (screen === 'templates') screens.templates?.openList();
  if (screen === 'settings') screens.settings?.openList();
  state.screen = screen;
  state.modal = undefined;
  if (screen === 'notes') {
    // The Notes tab shows the list first, with the note you were last in on top as Continue: with hundreds of notes, landing on one you did not choose only sends you back to the list.
    // An open note is closed (its edit is saved) so the tab does not bring it back.
    if (notes.notes.path) await notes.closeNote();
    if (window.matchMedia('(max-width: 760px)').matches) sideOpen.add('notes'); // on a phone the list is open, not behind the All notes button
  }
  requestRender();
  if (screen === 'search') document.getElementById('search-q')?.focus();
}

const REPO = 'https://github.com/adambeltz2/tendfile';

/** How many notes were read and how long it took, when a folder is open. */
function scanStat(): string {
  return state.index
    ? `<span class="foot-stat mono muted" title="How many notes were read, and how long it took">${state.index.notes.size} notes · scanned in ${state.scanMs} ms${state.index.fromCache ? ` (${state.index.fromCache} from the saved copy)` : ''}${state.demo ? ' · sample date 21 Nov 2026' : ''}</span>`
    : '';
}

/** What is new, Install (where offered) and GitHub. They open in a new tab, so you do not lose your place. */
function footLinks(): string {
  return (
    `<a href="?go=changelog" target="_blank" rel="noopener noreferrer" title="tendfile v${esc(__APP_VERSION__)}">What is new</a>` +
    installButton() +
    `<a href="${REPO}" target="_blank" rel="noopener noreferrer">GitHub</a>`
  );
}

/** On a phone, with a folder open, the footer is hidden (it took the bottom of every screen) and the same things sit at the end of the More sheet. */
function footer(): string {
  return `<footer class="foot${state.index ? ' foot-vault' : ''}">${scanStat()}${footLinks()}</footer>`;
}

function moreFoot(): string {
  return `<div class="more-foot">${scanStat()}<span class="mono muted" data-version>tendfile v${esc(__APP_VERSION__)}</span><span class="more-links">${footLinks()}</span></div>`;
}

/** A page opened in its own tab (What is new from the footer, or ?go=guide) in its own tab, before any folder is open. */
const standalone = ((): '' | 'changelog' | 'guide' => {
  const g = new URLSearchParams(location.search).get('go');
  return g === 'changelog' || g === 'guide' ? g : '';
})();

function standalonePage(): string {
  const body = (standalone === 'guide' ? screens.guide?.html() : screens.changelog?.html()) ?? '';
  return `<div class="theme-corner">${themeControl()}</div><div class="wrap"><header class="bar"><h1>tendfile</h1><a class="btn" href="./">Open tendfile</a></header><div class="frame two" style="grid-template-columns:minmax(0,1fr)"><section class="main">${body}</section></div>${footer()}</div>`;
}

function landing(): string {
  const supported = fsaSupported();
  if (popout.isPopout && !state.busy) {
    const again = supported && state.saved ? `<button class="btn primary" data-act="reopen">Reopen ${esc(state.saved.name)}</button>` : '';
    return (
      `<div class="theme-corner">${themeControl()}</div><main class="landing popout-landing"><h1>tendfile</h1>` +
      (state.error ? `<div class="notice err">${esc(state.error)}</div>` : '') +
      (again
        ? `<p class="muted">This window needs your folder again.</p><div class="row">${again}</div>`
        : '<p class="muted">Opening your folder…</p><p class="muted small">If nothing opens, open a folder in the main window of tendfile first, then pop out the Tasks again.</p>') +
      '</main>'
    );
  }
  let h = `<div class="theme-corner">${themeControl()}</div><main class="landing"><h1>tendfile</h1>`;
  h +=
    '<p class="landing-tag"><b>Tend to what matters.</b></p>' +
    '<p class="muted">A personal productivity environment built on files you own.</p>' +
    '<ul class="ethos">' +
    '<li><b>Your files stay yours.</b> Plain Markdown in a folder you choose. tendfile makes the smallest possible edit, shows you exactly what changed, and keeps a trash and history.</li>' +
    '<li><b>One calm place.</b> Tasks, projects, notes and your journal are different views of the same files. There is nothing to set up before it is useful.</li>' +
    '<li><b>Private by design.</b> No account, no server, nothing uploaded.</li>' +
    '</ul>';
  if (state.busy) {
    h +=
      `<div class="notice loading" role="status" aria-live="polite"><b>Reading ${esc(loading.name)}…</b>` +
      '<progress id="load-bar" aria-label="Reading progress"></progress>' +
      '<div id="load-text" class="small">Looking through the folder…</div><div id="load-time" class="muted small">0 s</div>' +
      '<p class="muted small" style="margin:6px 0">A big folder can take a minute or more the first time, especially on a phone. Nothing is uploaded and nothing in your folder is changed.</p>' +
      '<button class="btn" data-act="load-cancel">Cancel</button></div>';
    return `${h}</main>${footer()}`;
  }
  if (state.error) h += `<div class="notice err">${esc(state.error)}</div>`;
  h += share.waitingNotice();
  h += '<div class="row">';
  if (supported && state.saved) {
    h += `<button class="btn primary" data-act="reopen">Reopen ${esc(state.saved.name)}</button>`;
    h += '<button class="btn" data-act="open">Open a different folder</button>';
  } else if (supported) {
    h += '<button class="btn primary" data-act="open">Open a folder</button>';
  }
  h += `<button class="btn" data-act="demo">Try the sample vault</button></div>`;
  h += cloudUi.html();
  if (!supported) {
    h +=
      '<div class="notice">Opening a local folder needs Chrome, Edge, Brave or Opera on a desktop computer or an Android phone. ' +
      'In other browsers, connect Dropbox above, or try the sample vault.</div>';
  }
  return `${h}</main>${footer()}`;
}

/** The phone's More sheet and which side panels are open, so a redraw does not close them. */
let moreOpen = false;
const sideOpen = new Set<string>();
const SIDE_LABEL: Record<string, string> = {
  notes: 'All notes',
  search: 'Narrow by folder or tag',
  explore: 'Most connected notes',
  health: 'What was checked',
};

/** The bottom tab bar for phones: the screens used all day, with the rest under More. */
/** The "Sign out of Dropbox" entry of the ⋯ menu and the phone More sheet, shown only while a Dropbox folder is open. */
function signOutItem(menu: boolean): string {
  if (!/^Dropbox\b/.test(state.name)) return '';
  return menu
    ? '<button role="menuitem" class="stack" data-act="dropbox-signout-here"><span>Sign out of Dropbox</span><span class="muted small">forget this device; your files stay in Dropbox</span></button>'
    : '<button class="btn" data-act="dropbox-signout-here" data-more-item>Sign out of Dropbox</button>';
}

function tabbar(hc: number): string {
  const open = state.index ? state.index.tasks().filter((t) => !t.done).length : 0;
  const tab = (id: ScreenId, label: string): string =>
    `<button class="tab-b" data-nav="${id}" aria-current="${isCurrent(id)}">${label}${id === 'inbox' && inboxScreen.inboxCount() ? ` <span class="badge" aria-label="${inboxScreen.inboxCount()} to decide about">${inboxScreen.inboxCount()}</span>` : ''}${id === 'tasks' && open ? ` <span class="badge" aria-label="${open} open task${open === 1 ? '' : 's'}">${open}</span>` : ''}</button>`;
  const sheet = moreOpen
    ? '<div class="more-back" data-act="more-close"><div class="more-sheet" role="dialog" aria-label="More">' +
      [
        'people:People',
        'topics:Topics',
        'tags:Tags',
        'templates:Templates',
        'settings:Settings',
        'explore:Explore connections',
        'health:Vault health',
        'guide:Cheat sheet',
      ]
        .map((x) => {
          const [id, label] = x.split(':') as [ScreenId, string];
          const n = id === 'health' ? hc : id === 'tasks' ? open : 0;
          return `<button class="btn" data-nav="${id}" data-more-item>${label}${n ? ` <span class="badge"${id === 'tasks' ? ` aria-label="${n} open task${n === 1 ? '' : 's'}"` : ''}>${n}</span>` : ''}</button>`;
        })
        .join('') +
      '<button class="btn" data-act="rescan" data-more-item>Check for changes</button>' +
      '<button class="btn" data-act="popout-open" data-more-item>Pop out Tasks</button>' +
      (appBadge.remindersSupported()
        ? `<button class="btn" data-act="reminders-toggle" data-more-item>Daily reminder: ${appBadge.remindersOn() ? 'on' : 'off'}</button>`
        : '') +
      '<button class="btn" data-act="backup-open" data-more-item>Back up this folder…</button>' +
      '<button class="btn" data-act="switch-vault" data-more-item>Change folder or service…</button>' +
      `${signOutItem(false)}${themeControl()}${moreFoot()}<button class="btn" data-act="more-close">Close</button></div></div>`
    : '';
  return `<nav class="tabbar" aria-label="Main">${tab('home', 'Home')}${tab('inbox', 'Inbox')}${tab('tasks', 'Tasks')}${tab('projects', 'Projects')}${tab('notes', 'Notes')}<button class="tab-b" data-act="more-toggle" aria-expanded="${moreOpen}">More${hc ? ' •' : ''}</button></nav>${sheet}`;
}

function shell(): string {
  const hc = healthCount();
  /** Open tasks, for the small number on the Tasks tab. */
  const openTasks = state.index ? state.index.tasks().filter((t) => !t.done).length : 0;
  const waiting = inboxScreen.inboxCount();
  const focusing = state.screen === 'notes' && notes.notes.focus && !!notes.notes.path;
  let h = `<div class="wrap${focusing ? ' focus' : ''}"><header class="bar"><h1><button class="logo" data-nav="home" aria-label="tendfile, go to Home" title="Home">${LOGO_MARK}</button></h1>`;
  h += `<span class="tag-pill${state.demo ? '' : ' inv'}" title="${esc(state.name)}">${esc(state.name)}</span>`;
  h += '<nav class="nav" aria-label="Screens">';
  for (const n of NAV) {
    h += `<button class="navbtn" data-nav="${n.id}" aria-current="${isCurrent(n.id)}">${n.label}${n.id === 'inbox' && waiting ? ` <span class="badge" title="${waiting} thing${waiting === 1 ? '' : 's'} to decide about" aria-label="${waiting} thing${waiting === 1 ? '' : 's'} to decide about">${waiting}</span>` : ''}${n.id === 'tasks' && openTasks ? ` <span class="badge" title="${openTasks} open task${openTasks === 1 ? '' : 's'}" aria-label="${openTasks} open task${openTasks === 1 ? '' : 's'}">${openTasks}</span>` : ''}</button>`;
  }
  h += '</nav><span class="grow"></span>';
  h += '<button class="btn" data-act="palette-open" title="Open a note, add a task, or run an action (Ctrl/Cmd+P)" aria-label="Go to">Go to…</button>';
  h += `<button class="btn icon-btn" data-nav="search" aria-label="Search" title="Search notes and tasks (Ctrl/Cmd+K)" aria-current="${isCurrent('search')}">${SEARCH_ICON}</button>`;
  h += `<button class="btn icon-btn" data-nav="calendar" aria-label="Calendar" title="Calendar" aria-current="${isCurrent('calendar')}">${CALENDAR_ICON}</button>`;
  // The bookmark list is for a wide screen; on a phone the same notes are on Home's Pinned card.
  h +=
    `<span class="hdr-wide"><span class="pin-menu-wrap"><button class="btn icon-btn" data-act="pin-menu" aria-haspopup="menu" aria-expanded="${pinMenuOpen}" aria-label="Pinned" title="Pinned notes and saved searches">${BOOKMARK_ICON}</button>` +
    (pinMenuOpen ? pinMenuHtml() : '') +
    '</span></span>';
  h += '<button class="btn primary" data-act="new">+ New</button>';
  const inMore = NAV_MORE.some((n) => isCurrent(n.id)) || state.screen === 'guide';
  const badge = (n: number): string =>
    n
      ? ` <span class="badge" title="${n} thing${n === 1 ? '' : 's'} to look at in Vault health" aria-label="${n} thing${n === 1 ? '' : 's'} to look at in Vault health">${n}</span>`
      : '';
  // On a phone these live in the More sheet of the bottom bar, so the header is only the name, Go to…, Calendar and + New.
  h +=
    `<span class="hdr-wide"><span class="hdr-menu-wrap"><button class="btn" data-act="hdr-menu" aria-haspopup="menu" aria-expanded="${hdrMenuOpen}" aria-current="${inMore}" aria-label="Menu" title="More screens, the cheat sheet, folder actions and the color theme">⋯${badge(hc)}</button>` +
    (hdrMenuOpen
      ? '<div class="nav-menu hdr-menu" role="menu">' +
        NAV_MORE.map(
          (n) => `<button role="menuitem" data-nav="${n.id}" aria-current="${isCurrent(n.id)}">${n.label}${n.id === 'health' ? badge(hc) : ''}</button>`,
        ).join('') +
        '<div class="menu-sep" role="separator"></div>' +
        `<button role="menuitem" data-nav="guide" aria-current="${state.screen === 'guide'}">Cheat sheet</button>` +
        '<button role="menuitem" class="stack" data-act="rescan"><span>Check for changes</span><span class="muted small">read the folder again</span></button>' +
        '<button role="menuitem" class="stack" data-act="popout-open"><span>Pop out Tasks</span><span class="muted small">a small window for your day</span></button>' +
        (appBadge.remindersSupported()
          ? `<button role="menuitem" class="stack" data-act="reminders-toggle"><span>Daily reminder: ${appBadge.remindersOn() ? 'on' : 'off'}</span><span class="muted small">what is late and due, once a day</span></button>`
          : '') +
        '<button role="menuitem" class="stack" data-act="backup-open"><span>Back up this folder…</span><span class="muted small">every file in one zip</span></button>' +
        '<button role="menuitem" class="stack" data-act="switch-vault"><span>Change folder or service…</span><span class="muted small">back to the first screen</span></button>' +
        signOutItem(true) +
        `<div class="menu-theme">${themeControl()}</div>` +
        '<div class="menu-sep" role="separator"></div>' +
        `<a role="menuitem" class="menu-ver" href="?go=changelog" target="_blank" rel="noopener noreferrer" title="What is new in this version"><span>tendfile v${esc(__APP_VERSION__)}</span><span class="muted small">What is new</span></a>` +
        '</div>'
      : '') +
    '</span></span></header>';
  if (state.error) h += `<div class="notice err">${esc(state.error)}</div>`;
  if (state.index && state.index.notes.size === 0) {
    const s = state.index.summary();
    h +=
      `<div class="notice small" role="status"><b>No markdown notes were found in this folder.</b> tendfile looked through ${s.files.toLocaleString()} file${s.files === 1 ? '' : 's'} in ${s.folders.toLocaleString()} folder${s.folders === 1 ? '' : 's'}, down to ${s.depth} level${s.depth === 1 ? '' : 's'} deep` +
      (s.types.length ? ` (types: ${s.types.map(([t, c]) => `.${esc(t)} ${c}`).join(', ')})` : '') +
      `. There is no limit on how deep notes can be. Only files ending in <code>.md</code> count${s.hidden ? `, and ${s.hidden} item${s.hidden === 1 ? '' : 's'} whose names start with a dot (such as <code>.git</code>) are hidden` : ''}. Try <b>Open folder</b> and pick the folder that directly holds your notes.</div>`;
  }
  h += firstRun.html();
  const skipped = state.index?.skipped ?? [];
  if (skipped.length && !state.skippedHidden) {
    h +=
      `<div class="notice small" role="status"><b>${skipped.length} file${skipped.length === 1 ? '' : 's'} could not be read and ${skipped.length === 1 ? 'was' : 'were'} skipped.</b> The rest of your folder opened normally. A dropped connection is the usual cause: Try again reads them once more. ` +
      `<details><summary>Show ${skipped.length === 1 ? 'it' : 'them'}</summary><ul class="plain mono small">${skipped
        .slice(0, 50)
        .map((s) => `<li>${esc(s.path)} <span class="muted">${esc(s.reason)}</span></li>`)
        .join('')}${skipped.length > 50 ? `<li>and ${skipped.length - 50} more</li>` : ''}</ul></details> ` +
      '<button class="btn small" data-act="rescan">Try again</button> <button class="btn small" data-act="skipped-hide">Dismiss</button></div>';
  }
  if (state.renames.length && state.screen !== 'rename') {
    const r = state.renames[0]!;
    const broken = state.index ? planOutsideRename(state.index, r.from, r.to).edits.length : 0;
    h += `<div class="notice">Found during rescan: <span class="mono">${esc(r.from)}</span> was ${renameKind(r.from, r.to)} to <span class="mono">${esc(r.to)}</span> outside tendfile${broken ? `, so ${broken} link${broken === 1 ? '' : 's'} to it ${broken === 1 ? 'is' : 'are'} broken` : ''}. <button class="btn small" data-act="review-renames">Review${state.renames.length > 1 ? ` (${state.renames.length})` : ''}</button></div>`;
  }
  switch (state.screen) {
    case 'people':
      h += screens.people?.html() ?? '';
      break;
    case 'topics':
      h += screens.topics?.html() ?? '';
      break;
    case 'tags':
      h += screens.tags?.html() ?? '';
      break;
    case 'templates':
      h += screens.templates?.html() ?? '';
      break;
    case 'settings':
      h += screens.settings?.html() ?? '';
      break;
    case 'calendar':
      h += screens.calendar?.html() ?? '';
      break;
    case 'home':
      h += homeScreen.html();
      break;
    case 'inbox':
      h += inboxScreen.html();
      break;
    case 'projects':
      h += projectScreen.html();
      break;
    case 'guide':
      h += screens.guide?.html() ?? '';
      break;
    case 'changelog':
      h += screens.changelog?.html() ?? '';
      break;
    case 'explore':
      h += screens.explore?.html() ?? '';
      break;
    case 'rename':
      h += rename.html();
      break;
    case 'notes':
      h += notes.html();
      break;
    case 'search':
      h += search.html();
      break;
    case 'health':
      h += screens.health?.html() ?? '';
      break;
    default:
      h += homeScreen.html(); // 'today' is not a screen any more: the Tasks tab opens on its Today view
  }
  return `${h}${footer()}${tabbar(healthCount())}</div>`;
}

/**
 * On a phone a screen's side panel (views, folders, the note list) would push the work below the fold.
 * Each gets a button that opens it, and a side panel with nothing to say (no change to show) is left out.
 */
function foldSidePanels(): void {
  const key = state.screen;
  const side = app.querySelector<HTMLElement>('.frame > .side');
  if (side && SIDE_LABEL[key] && !side.querySelector('[data-side-toggle]')) {
    const open = sideOpen.has(key);
    side.classList.toggle('open', open);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'side-toggle btn';
    b.dataset.sideToggle = key;
    b.setAttribute('aria-expanded', String(open));
    b.textContent = `${SIDE_LABEL[key]} ${open ? '▴' : '▾'}`;
    side.prepend(b);
  }
  const src = app.querySelector<HTMLElement>('.frame > .source');
  if (src && key === 'today') src.classList.toggle('empty-source', !src.querySelector('.diff'));
}

/** The browser tab says where you are: the open note, the project or person, or the screen. */
function updateTabTitle(): void {
  const idx = state.index;
  let name = '';
  if (idx && !state.busy) {
    const known = [...NAV, ...NAV_MORE].find((n) => n.id === state.screen)?.label ?? '';
    if (state.screen === 'notes' && notes.notes.path) {
      const typed = (document.getElementById('note-title') as HTMLInputElement | null)?.value.trim();
      name = typed || idx.notes.get(notes.notes.path)?.title || known;
    } else if (state.screen === 'projects' && projectScreen.projectState.path) {
      name = projectScreen.projectState.path === '*' ? 'Tasks' : (idx.notes.get(projectScreen.projectState.path)?.title ?? known);
    } else if (state.screen === 'people' && screens.people?.peopleState.key) {
      name = idx.notes.get(`people/${screens.people?.peopleState.key}.md`)?.title ?? known;
    } else name = state.screen === 'today' ? 'Tasks' : known;
  }
  if (popout.isPopout && idx && !state.busy) name = 'Tasks';
  document.title = name ? `${name} · tendfile` : 'tendfile';
}

function render(): void {
  suggest.close();
  const active = document.activeElement as HTMLInputElement | HTMLElement | null;
  const focusId = active && active !== document.body ? active.id : '';
  const key = active?.dataset?.toggle
    ? `[data-toggle="${CSS.escape(active.dataset.toggle)}"]`
    : active?.dataset?.id
      ? `[data-id="${CSS.escape(active.dataset.id)}"]`
      : '';
  const selStart = 'selectionStart' in (active ?? {}) ? (active as HTMLInputElement).selectionStart : null;
  const selEnd = 'selectionEnd' in (active ?? {}) ? (active as HTMLInputElement).selectionEnd : null;
  const editorFocus = (state.screen === 'notes' || taskEditor.hubState.editing) && notes.hadFocus();
  // Opening a note redraws the page; the notes list stays where it was scrolled to, so you can go on down the tree.
  const listScroll = document.getElementById('note-list')?.scrollTop ?? 0;

  app.innerHTML =
    (state.index && !state.busy
      ? popout.isPopout
        ? `<div class="wrap popout-wrap">${popout.html()}</div>`
        : shell()
      : standalone && !state.busy
        ? standalonePage()
        : landing()) +
    newmenu.html() +
    move.html() +
    backup.html() +
    folderRename.html() +
    templateSave.html() +
    menu.html() +
    palette.html();

  paintProgress();
  foldSidePanels();
  updateTabTitle();
  syncAddress();
  appBadge.updateBadge();
  const list = document.getElementById('note-list');
  if (list && listScroll) list.scrollTop = listScroll;
  if (state.index && state.screen === 'notes') notes.afterRender(editorFocus);
  else if (state.index) notes.mountInPane(editorFocus);
  if (focusId && !editorFocus) {
    const el = document.getElementById(focusId) as HTMLInputElement | null;
    if (el) {
      el.focus();
      try {
        if (selStart !== null && selEnd !== null) el.setSelectionRange(selStart, selEnd);
      } catch {
        /* inputs such as date have no selection */
      }
    }
  } else if (key && !editorFocus) app.querySelector<HTMLElement>(key)?.focus({ preventScroll: true }); // the box you used may have moved (a ticked Board card goes to Done): keep the page where it is
  const modal = app.querySelector<HTMLElement>('.modal');
  if (modal && !modal.contains(document.activeElement)) modal.querySelector<HTMLElement>('input, button')?.focus();
}

setRenderer(render);
// Renaming a note in its title box changes the tab as soon as you leave the box.
app.addEventListener('focusout', (e) => {
  if ((e.target as HTMLElement).id === 'note-title') updateTabTitle();
});

/* ---------- events ---------- */

// The card on an @name sits outside the app's own click handling, so the app tells it what its buttons do.
cardActions.person = (key, line) => void openPersonPage(key, currentNoteAsFrom(line));
cardActions.note = (path) => void notes.openNote(path);
tagActions.tasks = (tag) => {
  void (async () => {
    await go('tasks'); // saves the note, leaves the editor, and opens the list; then the same list narrowed to the tag
    projectScreen.openTasks('all', undefined, undefined, [tag]);
  })();
};
tagActions.rename = (tag) => {
  void (async () => {
    await go('tags'); // saves the note and leaves the editor; the rename then starts on the Tags screen
    screens.tags?.startRename(tag);
  })();
};
cardActions.search = (q) => {
  searchState.q = q;
  void go('search');
};

app.addEventListener('click', (e) => {
  void (async () => {
    const target = e.target as HTMLElement;
    if (popout.isPopout && state.index && !state.busy && (await popout.click(target))) return;
    if (!state.index && (await cloudUi.click(target))) return;
    if (target.closest('[data-quick-note]') && state.index && !state.modal) return newmenu.quickNote();
    if (await palette.click(target)) return;
    if (await journalScreen.click(target)) return;
    if (await backup.click(target)) return;
    if (await move.click(target)) return;
    if (treePick(e)) return;
    if (await folderRename.click(target)) return;
    if (templateSave.click(target)) return;
    if (await firstRun.click(target)) return;
    if (await menu.click(target)) return;
    if (target.closest('[data-act="next-meeting"]') && notes.notes.path) return nextMeetingUi.openNextMeeting(notes.notes.path);
    if (state.modal && target.closest('[data-tpl-manage]')) return void go('templates'); // the link under the New menu
    if (state.modal && (await newmenu.click(target))) return;

    // The bookmark menu closes on a click outside it and after choosing from it. This comes before the handlers below, which return early.
    if (pinMenuOpen && (!target.closest('.pin-menu-wrap') || target.closest('[role="menuitem"]'))) {
      pinMenuOpen = false;
      requestRender();
    }

    const who = target.closest<HTMLElement>('[data-person]')?.dataset.person;
    if (who && state.screen !== 'people')
      return openPersonPage(who, currentNoteAsFrom(Number(target.closest<HTMLElement>('[data-from-line]')?.dataset.fromLine) || undefined));
    const pj = target.closest<HTMLElement>('[data-open-project]')?.dataset.openProject;
    if (pj) return projectScreen.openProject(pj);
    const cp = target.closest<HTMLElement>('[data-copy]');
    if (cp) return void screens.guide?.copy(cp);
    if (state.screen === 'explore' && (await screens.explore?.click(target))) return;
    const sc = target.closest<HTMLElement>('[data-scroll]')?.dataset.scroll;
    if (sc) return screens.guide?.scrollTo(sc);
    const sq = target.closest<HTMLElement>('[data-search-q]')?.dataset.searchQ;
    if (sq !== undefined) {
      searchState.q = sq;
      return void go('search');
    }

    const theme = target.closest<HTMLElement>('[data-theme-set]')?.dataset.themeSet as ThemeSetting | undefined;
    if (theme) return setTheme(theme);
    const look = target.closest<HTMLElement>('[data-palette-set]')?.dataset.paletteSet as Palette | undefined;
    if (look) return setPalette(look);

    if (target.closest('.more-sheet') && target.closest('[data-more-item]')) moreOpen = false;
    if (target.closest('[data-note]')) sideOpen.delete('notes'); // choosing a note folds the list again
    const toggle = target.closest<HTMLElement>('[data-side-toggle]')?.dataset.sideToggle;
    if (toggle) {
      if (sideOpen.has(toggle)) sideOpen.delete(toggle);
      else sideOpen.add(toggle);
      return requestRender();
    }
    // A click anywhere but the header ⋯ menu closes it (and after picking a screen or action from it).
    if (hdrMenuOpen && (!target.closest('.hdr-menu-wrap') || target.closest('[role="menuitem"]'))) {
      hdrMenuOpen = false;
      requestRender();
    }
    const nav = target.closest<HTMLElement>('[data-nav]')?.dataset.nav as ScreenId | undefined;
    if (nav) {
      moreOpen = false;
      sideOpen.clear();
      return void go(nav, target.closest<HTMLElement>('[data-nav]')?.dataset.view as QuickView | undefined);
    }

    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
    switch (act) {
      case 'dropbox-signout-here':
        return void (async () => {
          await notes.flush();
          await cloudUi.signOut();
          leaveVault();
        })();
      case 'switch-vault':
        return void (async () => {
          await notes.flush();
          leaveVault();
        })();
      case 'open':
        return void openFolder();
      case 'reopen':
        return void reopenSaved();
      case 'demo':
        return void openSample(__SAMPLE_VAULT__);
      case 'new':
        return newmenu.openNew();
      case 'hdr-menu':
        hdrMenuOpen = !hdrMenuOpen;
        return requestRender();
      case 'pin-menu':
        pinMenuOpen = !pinMenuOpen;
        return requestRender();
      case 'more-toggle':
        moreOpen = !moreOpen;
        return requestRender();
      case 'more-close':
        moreOpen = false;
        return requestRender();
      case 'install':
        return void install();
      case 'palette-open':
        return palette.openPalette();
      case 'skipped-hide':
        state.skippedHidden = true;
        return requestRender();
      case 'load-cancel':
        return cancelLoad();
      case 'new-task-file':
        return newmenu.openTemplate('Task');
      case 'proj-task':
      case 'proj-note': {
        const path = target.closest<HTMLElement>('[data-act]')?.dataset.path ?? '';
        const n = state.index?.notes.get(path);
        if (!n) return;
        const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
        const projectName = n.name.toLowerCase() === 'index' && dir ? (dir.split('/').pop() as string) : n.name;
        if (act === 'proj-task') return newmenu.openProjectTask(projectName);
        return newmenu.openTemplate('Project note', { projectDir: dir, projectName });
      }
      case 'explore-note':
        await loadScreen('explore');
        return void (notes.notes.path && screens.explore?.focus(notes.notes.path));
      case 'rename-note':
        return void rename.openRename(notes.notes.path);
      case 'review-renames':
        return void rename.openRename(undefined, 'out');
      case 'reminders-toggle': {
        hdrMenuOpen = false;
        moreOpen = false;
        state.log = { message: await appBadge.toggleReminders(), title: 'Daily reminder' };
        return void render();
      }
      case 'popout-open':
        hdrMenuOpen = false;
        moreOpen = false;
        if (!popout.openWindow())
          state.log = { message: 'Your browser blocked the pop-out window. Allow pop-ups for this site and try again.', title: 'Pop-out blocked' };
        return void render();
      case 'backup-open':
        hdrMenuOpen = false;
        moreOpen = false;
        return backup.openBackup();
      case 'rescan': {
        await rescan();
        if (state.selected) await loadContext(state.selected).catch(() => undefined);
        await notes.checkExternal();
        return requestRender();
      }
    }

    if (target.closest('[data-note-back]')) return void backFromNote();
    const open = target.closest<HTMLElement>('[data-open]');
    if (open?.dataset.open) {
      if (state.screen === 'search') search.rememberCurrent();
      return void notes.openNote(open.dataset.open, { line: open.dataset.line ? Number(open.dataset.line) : undefined, find: open.dataset.find || undefined });
    }
    const folder = target.closest<HTMLElement>('[data-folder]')?.dataset.folder;
    if (folder) {
      notes.notes.filter = `${folder}/`;
      return void go('notes');
    }

    switch (state.screen) {
      case 'today':
        await todayScreen.click(target);
        break;
      case 'people':
        await screens.people?.click(target);
        break;
      case 'topics':
        await screens.topics?.click(target);
        break;
      case 'tags':
        await screens.tags?.click(target);
        break;
      case 'templates':
        await screens.templates?.click(target);
        break;
      case 'settings':
        await screens.settings?.click(target);
        break;
      case 'calendar':
        await screens.calendar?.click(target);
        break;
      case 'home':
        await homeScreen.click(target);
        break;
      case 'inbox':
        await inboxScreen.click(target);
        break;
      case 'projects':
        await projectScreen.click(target);
        break;
      case 'rename':
        await rename.click(target);
        break;
      case 'notes':
        await notesClick.click(target);
        break;
      case 'search':
        await search.click(target);
        break;
      case 'health':
        await screens.health?.click(target);
        break;
    }
  })();
});

app.addEventListener('submit', (e) => {
  const form = e.target as HTMLElement;
  if (form.matches('[data-quick]')) {
    e.preventDefault();
    void todayScreen.submitQuick();
  } else if (form.matches('[data-wait]')) {
    e.preventDefault();
    void todayScreen.submitWaiting();
  } else if (form.matches('[data-rename]')) {
    e.preventDefault();
    void todayScreen.submitRename();
  } else if (form.matches('[data-cal-add]')) {
    e.preventDefault();
    void screens.calendar?.submitAdd();
  } else if (form.matches('[data-fr-form]')) {
    e.preventDefault();
    folderRename.submit(form as HTMLFormElement);
  } else if (form.matches('[data-ts-form]')) {
    e.preventDefault();
    templateSave.submit(form as HTMLFormElement);
  } else if (form.matches('[data-tree-new-form]')) {
    e.preventDefault();
    void createTreeFolder();
  } else if (form.matches('[data-person-add]')) {
    e.preventDefault();
    notes.addPerson();
  } else if (form.matches('[data-tag-add]')) {
    e.preventDefault();
    notes.addTag();
  } else if (form.matches('[data-proj-add]')) {
    e.preventDefault();
    notes.addProject();
  }
});

app.addEventListener('input', (e) => {
  suggest.onInput(e);
  if (!state.index && cloudUi.input(e)) return;
  if (palette.input(e)) return;
  if (move.input(e)) return;
  if (folderRename.input(e)) return;
  if (templateSave.input(e)) return;
  if (state.modal && newmenu.input(e)) return;
  if (state.screen === 'projects' && projectScreen.input(e)) return;
  if (state.screen === 'people' && screens.people?.input(e)) return;
  if (state.screen === 'tags' && screens.tags?.input(e)) return;
  if (state.screen === 'templates' && screens.templates?.input(e)) return;
  if (state.screen === 'inbox' && inboxScreen.input(e)) return;
  if (state.screen === 'calendar' && screens.calendar?.input(e)) return;
  if (todayScreen.input(e)) return;
  if (screens.explore?.input(e)) return;
  if (rename.input(e)) return;
  if (notes.input(e)) return;
  search.input(e);
});

app.addEventListener('change', (e) => {
  if ((e.target as HTMLElement).id === 'quick-dest' && todayScreen.change(e)) return; // the add row is on Home, Inbox, Tasks and every project
  if (state.screen === 'projects' && projectScreen.change(e)) return;
  if ((state.screen === 'today' || state.screen === 'projects') && todayScreen.change(e)) return;
  if (state.screen === 'inbox' && inboxScreen.change(e)) return;
  if (state.screen === 'calendar' && screens.calendar?.change(e)) return;
  if (rename.change(e)) return;
  notes.change(e);
});

treeHooks.move = (path, folder) => void move.openMove(path, folder);
treeHooks.moveMany = (paths, folder) => void move.openMoveMany(paths, folder);
treeHooks.moveFolder = (from, into) => void folderRename.openFolderMove(from, into);
treeHooks.rename = (folder) => void folderRename.openFolderRename(folder);
app.addEventListener('dragstart', (e) => {
  treeDragStart(e);
  screens.calendar?.dragStart(e);
});
app.addEventListener('dragover', (e) => {
  treeDragOver(e);
  screens.calendar?.dragOver(e);
});
app.addEventListener('drop', (e) => {
  treeDrop(e);
  screens.calendar?.drop(e);
});
app.addEventListener('dragend', () => {
  treeDragEnd();
  screens.calendar?.dragEnd();
});

// CodeMirror closes its suggestion list while handling Escape, before this page-level handler runs,
// so note whether one was open at the start of the key press.
let listOpenAtEscape = false;
app.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape') listOpenAtEscape = !!document.querySelector('.cm-tooltip-autocomplete, .date-menu');
  },
  true,
);

app.addEventListener('focusin', (e) => suggest.onFocus(e));
app.addEventListener('focusout', (e) => suggest.onBlur(e));

app.addEventListener('pointerdown', (e) => void paneResize.pointerDown(e));
app.addEventListener('dblclick', (e) => void paneResize.dblclick(e));

app.addEventListener('keydown', (e) => {
  if (state.screen === 'notes' && paneResize.keydown(e)) return;
  if (state.screen === 'notes' && notes.titleKey(e)) return;
  if (state.screen === 'notes' && treeKeydown(e)) return;
  if (suggest.onKeydown(e)) return;
  if (e.key === 'Escape' && state.modal) {
    newmenu.closeModal();
    return;
  }
  if (e.key === 'Escape' && state.screen === 'notes' && notes.notes.focus && !listOpenAtEscape) {
    notes.notes.focus = false;
    notes.notes.wantFocus = true;
    requestRender();
    return;
  }
  if (state.modal && e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
    e.preventDefault();
    const primary = app.querySelector<HTMLElement>('.modal .btn.primary');
    primary?.click();
    return;
  }
  if (state.screen === 'today' || state.screen === 'projects') todayScreen.keydown(e);
  if (state.screen === 'explore') screens.explore?.keydown(e);
  if (state.screen === 'tags') screens.tags?.keydown(e);
  if (state.screen === 'templates') screens.templates?.keydown(e);
});

// Another editor or a sync tool may have changed files while this tab was in the background. On coming back, the open note is checked at
// once (one stat; before you have typed), whatever the folder rescan below decides. A phone or installed app may fire only
// `visibilitychange`, a desktop browser may fire both, so one check at a time runs for either.
let checkingReturn = false;
function returnedToTab(): void {
  if (!state.index || state.demo || state.busy || checkingReturn) return;
  checkingReturn = true;
  void (async () => {
    try {
      await notes.checkExternal();
      if (Date.now() - lastScanAt < 30_000) return; // reading a big folder is slow on a phone; the Rescan button is always there
      const changed = await rescan();
      await notes.checkExternal();
      if (changed) {
        if (state.selected) await loadContext(state.selected).catch(() => undefined);
        requestRender();
      }
    } finally {
      checkingReturn = false;
    }
  })();
}
installUpdateCheck();
// The icon's number follows the day (it can turn over while the app sits open), and the day's reminder is said once when the app is in the background.
window.setInterval(() => {
  appBadge.updateBadge();
  appBadge.checkReminder();
}, 300_000);
document.addEventListener('visibilitychange', () => appBadge.checkReminder());
window.addEventListener('focus', returnedToTab);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') returnedToTab();
});

// Autosave waits a moment after typing stops. Closing or switching away from the tab inside that moment must not lose the last keystrokes,
// so save as soon as the page is hidden (`pagehide` covers browsers that skip `visibilitychange` when a tab is closed).
const saveWhenHidden = (): void => {
  if (document.visibilityState === 'hidden') void notes.flush();
};
document.addEventListener('visibilitychange', saveWhenHidden);
window.addEventListener('pagehide', () => void notes.flush());

window.addEventListener('beforeunload', (e) => {
  if (notes.isDirty()) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// Menus, the move dialog and the palette take the keys first, wherever the focus is.
document.addEventListener(
  'keydown',
  (e) => {
    if (palette.keydown(e) || backup.keydown(e) || move.keydown(e) || folderRename.keydown(e) || templateSave.keydown(e) || menu.keydown(e))
      e.stopPropagation();
  },
  true,
);

// The header More menu closes on Escape. This is on the document because redrawing the header drops the focus.
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && (hdrMenuOpen || pinMenuOpen)) {
    hdrMenuOpen = false;
    pinMenuOpen = false;
    requestRender();
  }
});

document.addEventListener('keydown', (e) => {
  if (!state.index || state.busy) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  const typing = closestEl(e.target, 'input, textarea, select, [contenteditable="true"]');
  const path = state.screen === 'notes' ? notes.notes.path : undefined;
  if (mod && !e.shiftKey && k === 'k') {
    e.preventDefault();
    void go('search');
  } else if (mod && !e.shiftKey && k === 'p') {
    e.preventDefault();
    palette.openPalette();
  } else if (mod && e.shiftKey && path && (k === 'm' || k === 'x' || k === 'e')) {
    e.preventDefault();
    void menu.run(k === 'm' ? 'move' : k === 'x' ? 'xray' : 'explore', path);
  } else if (
    e.altKey &&
    !mod &&
    !e.shiftKey &&
    path &&
    (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
    !palette.pal.open &&
    !menu.menu.open &&
    !state.modal
  ) {
    // Back and forward through the notes you opened. In the editor this stands in for "move by syntax", which nobody needs on Alt+Arrow.
    e.preventDefault();
    void stepNote(e.key === 'ArrowLeft' ? -1 : 1, (p) => notes.openNote(p));
  } else if (e.altKey && !mod && e.code === 'KeyN') {
    e.preventDefault();
    void newmenu.quickNote();
  } else if (e.key === 'F2' && path) {
    e.preventDefault();
    void menu.run('rename', path);
  } else if (
    (state.screen === 'today' || (state.screen === 'projects' && !!projectScreen.projectState.path)) &&
    !state.modal &&
    !palette.pal.open &&
    todayScreen.listKey(e)
  ) {
    // handled: j and k move through the tasks, x ticks, e opens
  } else if (e.key === '?' && !typing && !mod && !state.modal && !palette.pal.open) {
    e.preventDefault();
    void go('guide');
  }
});

palette.setRunner(async (item) => {
  switch (item.kind) {
    case 'note':
      return notes.openNote(item.path);
    case 'create': {
      newmenu.openTemplate('Note');
      const m = state.modal;
      if (m?.step === 'template') {
        m.values.title = item.title;
        requestRender();
      }
      return;
    }
    case 'screen':
      return item.screen === 'tasks-all' ? go('tasks', 'all') : go(item.screen as ScreenId);
    case 'hit':
      return notes.openNote(item.path, item.line ? { line: item.line } : undefined);
    case 'search-all':
      searchState.q = item.q;
      return go('search');
    case 'add-task': {
      const err = await quickAddLine(item.line);
      if (err) state.error = err;
      else state.error = '';
      return requestRender();
    }
    case 'make-task-note': {
      const made = await todayScreen.makeOwn(item.id);
      if (made) setNoteStatus(`Made “${made.title}” its own task note.`);
      else if (state.log && 'message' in state.log) setNoteStatus(state.log.message);
      return requestRender();
    }
    case 'new-task':
      state.modal = { step: 'task', text: '', due: '', tags: '', people: '', project: '', priority: '', error: '' };
      return requestRender();
    default:
      return;
  }
});

app.addEventListener('contextmenu', (e) => {
  if (menu.editorContextMenu(e)) return;
  if (state.screen === 'notes' && !folderRename.contextMenu(e)) menu.contextMenu(e);
});

notes.notes.makeTask = (line) => {
  if (notes.notes.path) void menu.run('maketask', notes.notes.path, line);
};

applyTextWidth();

window.__plainfile = {
  // Opened by name, without a folder id: the browser tests' headless Chromium on CI crashes when an origin-private handle is stored in IndexedDB.
  openHandle: (h, name) => loadVault(new FsaStorage(h), name ?? h.name, false),
  cacheNamespace: (h) => cacheNamespace(h),
};

installDiagnostics();
listenForInstall();

// App shortcuts (the manifest's "New task", "Today", "Search") open the page with ?go=...: act on it once a folder is open.
const goParam = new URLSearchParams(location.search).get('go');
if (goParam && ['quick', 'today', 'search', 'changelog', 'guide'].includes(goParam)) {
  let done = false;
  onVaultChange(() => {
    if (done) return;
    done = true;
    history.replaceState(null, '', location.pathname);
    window.setTimeout(() => {
      void go(goParam === 'quick' ? 'home' : (goParam as ScreenId)).then(
        () => window.setTimeout(() => document.getElementById(goParam === 'quick' ? 'quick-text' : 'search-q')?.focus(), 60), // only the first two have a box to focus
      );
    }, 0);
  });
}
// Something shared into the installed app (the Share sheet): hold it, and offer to save it to the Inbox once a folder is open.
share.captureFromAddress();
onVaultChange(() => window.setTimeout(share.offer, 0));
// The address bar names the note you are on (#/note/<path>); Back and Forward step through the notes, and a reload comes back to it.
installAddress({
  shown: () => (state.index && state.screen === 'notes' ? notes.notes.path : undefined),
  ready: () => !!state.index && !state.busy,
  has: (p) => !!state.index?.notes.has(p),
  open: (p) => notes.openNote(p),
  onFirstVault: (fn) => onVaultChange(() => window.setTimeout(fn, 0)),
});
// Two windows on one folder (this one and the pop-out Tasks window) keep each other up to date: the other window's writes are announced,
// and just those notes are read again here. A note sent from the pop-out to open is opened here, and answered, so it knows we heard.
if (popout.isPopout) {
  popout.rememberWhenMoved();
  popout.listenForAnswers();
}
const syncIn = sync.collect((paths, full) => {
  void (async () => {
    const idx = state.index;
    if (!idx || state.busy || state.demo) return;
    try {
      if (full) await rescan();
      else for (const p of paths) await idx.refreshFile(p);
    } catch {
      await rescan().catch(() => undefined);
    }
    if (state.selected && !idx.getTask(state.selected)) {
      state.selected = undefined;
      state.context = undefined;
    } else if (state.selected) await loadContext(state.selected).catch(() => undefined);
    await notes.checkExternal();
    // While you are typing in a note, a change to some other note does not redraw the page under you; the index has it, and the next screen shows it.
    if (state.screen === 'notes' && notes.notes.path && !full && !paths.includes(notes.notes.path)) return;
    requestRender();
  })();
});
sync.listen((m) => {
  if (m.k === 'changed') {
    if (m.vault === state.name) syncIn(m);
  } else if (m.k === 'open' && !popout.isPopout && state.index && !state.busy && m.vault === state.name && state.index.notes.has(m.path)) {
    void notes.openNote(m.path, { line: m.line }).then(() => {
      sync.post({ k: 'opened', id: m.id });
      window.focus();
    });
  }
});
requestRender();
if (standalone) void loadScreen(standalone).then(() => requestRender()); // the page opened in its own tab needs its screen loaded before it is drawn
void (async () => {
  if (await cloudUi.finishConnect()) return;
  const last = lastService();
  if (last === 'dropbox') return void (await cloudUi.resume());
  await resumeSaved();
})();

// On a phone the bottom bar steps aside while the on-screen keyboard is up (typing needs the room) and is back when it goes.
if (window.visualViewport) {
  const vv = window.visualViewport;
  vv.addEventListener('resize', () => document.documentElement.toggleAttribute('data-kb', window.innerHeight - vv.height > 150));
}

// A page that loaded fine is not stale: forget an earlier automatic reload so the next update can reload again.
window.addEventListener('load', () =>
  window.setTimeout(() => {
    try {
      sessionStorage.removeItem('plainfile:stale-reload');
    } catch {
      /* nothing to forget */
    }
  }, 5000),
);

// Installable and available offline. The worker replaces the earlier Notebook app's, at the same address.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('sw.js').catch(() => undefined));
}
