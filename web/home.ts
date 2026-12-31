import { fmtDate, fmtDateLong } from '../src/dates';
import { dirname } from '../src/index';
import { portfolio } from '../src/hub';
import { homeJournal, journalFor, listJournals } from '../src/journal';
import { addDays } from '../src/query';
import { changedToday, waitingByPerson, waitingOn, weekAhead } from '../src/home';
import { inboxItems } from '../src/inbox';
import { listFollowUps, nextActions } from '../src/projects';
import { todayView } from '../src/query';
import { justDone, render, state, today } from './store';
import { homeCard, homeClick } from './saved-searches';
import { logHtml, openTaskRow, row, toggleTask } from './tasks';
import { quickBar } from './today';
import { esc } from './util';
import { kindIcon } from './kind-icon';
import { pinnedNotes } from '../src/pins';

/**
 * Home: one screen for "what should I do now?". A capture box, today's tasks, where you left off, what needs
 * filing, what you are waiting on, the week ahead and how the projects are going. Everything is worked out
 * from the notes each time, so there is nothing to keep up to date.
 */
/** How many of today's changed notes the Home card lists before "All N". */
const CHANGED_ROWS = 8;

export function html(): string {
  const idx = state.index;
  if (!idx) return '';
  const t = today();
  const v = todayView(idx.tasks(), t, justDone);
  const due = [...v.overdue, ...v.today];
  const unfiled = inboxItems(idx, t);
  const waiting = waitingOn(idx, t);
  const week = weekAhead(idx, t);
  const peak = Math.max(1, ...week.map((d) => d.open));
  const rows = portfolio(idx, t)
    .filter((r) => r.project.active)
    .slice(0, 5);

  const nexts = nextActions(idx, t);
  const card = (title: string, body: string, extra = ''): string => `<section class="card home-card"><h3>${esc(title)}${extra}</h3>${body}</section>`;
  const list = (items: string[]): string => `<ul class="plain home-rows">${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;

  const qb = quickBar('home-quick');
  let h = `<div class="home"><div class="home-top"><span class="meta home-date">${esc(fmtDateLong(t))}</span>${qb.form}</div>${qb.below}`;
  if (logHtml()) h += `<div class="home-log">${logHtml()}</div>`;
  h += `<div class="home-stats"><div class="home-bars" role="img" aria-label="Open tasks due each day for the next seven days">${week.map((d) => `<div class="wday${d.date === t ? ' today' : ''}"><i style="height:${Math.round((d.open / peak) * 100)}%"></i><b>${d.open}</b><span>${esc(fmtDate(d.date).slice(0, 3))}</span></div>`).join('')}</div></div>`;
  const todayCard = card(
    'Today',
    due.length
      ? `<ul class="tasks">${due
          .slice(0, 8)
          .map((x) => row(x))
          .join(
            '',
          )}</ul>${due.length > 8 ? `<p class="small muted">and ${due.length - 8} more</p>` : ''}<button class="btn small" data-nav="today">All of Today</button>`
      : '<p class="muted small" style="margin:0 0 6px">Nothing is due or late. Enjoy it, or look at the week below.</p><button class="btn small" data-nav="today">Open Today</button>',
    ` <span class="n">${due.length}</span>`,
  );
  const jl = listJournals(idx);
  const hj = homeJournal(jl, t);
  const yj = journalFor(jl, addDays(t, -1));
  const changed = changedToday(idx, t);
  const changedCard =
    '<section class="card home-card changed-card" aria-label="Changed today"><h3>Changed today' +
    (changed.length ? ` <span class="n">${changed.length}</span>` : '') +
    '</h3>' +
    (changed.length
      ? `<ul class="plain home-rows">${changed
          .slice(0, CHANGED_ROWS)
          .map(
            (n) =>
              `<li><button class="item note-quick" data-open="${esc(n.path)}"><span class="changed-time mono small muted">${esc(new Date(n.mtime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</span><span class="changed-title">${esc(n.title)}</span><span class="muted mono small changed-where">${esc(dirname(n.path) || '(top level)')}</span></button></li>`,
          )
          .join('')}</ul>` +
        `<button class="btn small" data-search-q="modified:today">${changed.length > CHANGED_ROWS ? `All ${changed.length}` : 'Search these'} →</button>`
      : '<p class="muted small" style="margin:0">Nothing changed today yet.</p>') +
    '</section>';
  h +=
    '<div class="home-grid"><div class="home-side"><div class="home-lead">' +
    '<section class="card home-card jr-card" aria-label="Journal"><h3>Journal</h3><div class="row-gap" style="margin:0">' +
    (hj.open
      ? `<button class="btn primary" data-journal-open="${esc(hj.open.path)}">${hj.latest ? `Open latest journal · ${esc(fmtDate(hj.open.date))}` : "Open today's journal"}</button>`
      : '') +
    (hj.start ? `<button class="btn${hj.open ? '' : ' primary'}" data-journal-start="${t}">Start today's journal</button>` : '') +
    (yj && yj !== hj.open ? `<button class="btn" data-journal-open="${esc(yj.path)}">Yesterday</button>` : '') +
    '<button class="btn" data-nav="calendar">All journals</button></div></section>' +
    changedCard +
    '</div>';
  const pins = pinnedNotes(idx);
  h += card(
    'Pinned',
    pins.length
      ? list(pins.slice(0, 8).map((p) => `<button class="item note-quick" data-open="${esc(p.path)}"><span>${kindIcon(p)}${esc(p.title)}</span></button>`)) +
          (pins.length > 8 ? `<p class="small muted">and ${pins.length - 8} more in Notes</p>` : '')
      : '<p class="muted small" style="margin:0">Nothing pinned. Open a note, then ⋯ More, then Pin to top, and it waits here.</p>',
    pins.length ? ` <span class="n">${pins.length}</span>` : '',
  );
  h += homeCard();
  h += card(
    'Projects',
    rows.length
      ? rows
          .map(
            (r) =>
              `<button class="home-proj" data-open-project="${esc(r.project.path)}"><span>${r.project.number ?? '–'} ${esc(r.project.title)}</span><span class="small muted">${r.open} open${r.overdue ? ` · ${r.overdue} late` : ''}</span>${nexts.has(r.project.path) ? `<span class="hp-next muted small">Next: ${esc(nexts.get(r.project.path)?.title ?? '')}</span>` : ''}<span class="prog"><i style="width:${r.total ? Math.round((r.done / r.total) * 100) : 0}%"></i></span></button>`,
          )
          .join('')
      : '<p class="muted small" style="margin:0">No projects yet. Make one from + New.</p>',
  );
  h += card(
    'Inbox',
    unfiled.length
      ? list(
          unfiled
            .slice(0, 3)
            .map(
              (u) =>
                `<button class="item note-quick" data-open="${esc(u.path)}"><span>${esc(u.title)}</span><span class="chip quiet">${u.kind === 'task' ? 'task' : 'note'}</span></button>`,
            ),
        ) + `<button class="btn small primary" data-nav="inbox">Open the Inbox</button>`
      : '<p class="muted small" style="margin:0">The Inbox is clear.</p>',
    unfiled.length ? ` <span class="chip late">${unfiled.length}</span>` : '',
  );
  const waitingGroups = waitingByPerson(idx, t, waiting);
  const WAIT_SHOWN = 6;
  let shown = 0;
  h += card(
    'Waiting on',
    waiting.length
      ? waitingGroups
          .map((g) => {
            const items = g.items.slice(0, Math.max(0, WAIT_SHOWN - shown));
            shown += items.length;
            if (!items.length) return '';
            return (
              `<div class="home-wgroup"><div class="small"><b>${g.person ? `@${esc(g.person)}` : 'Nobody named'}</b> <span class="muted">${g.items.length}</span></div>` +
              list(
                items.map(
                  (w) =>
                    `<button class="item note-quick" data-open="${esc(w.task.item.path)}" data-line="${w.task.item.line}"><span>${esc(w.task.item.title)}</span><span class="muted small">${w.days !== undefined ? `${w.days} d` : ''}${w.task.item.due ? `${w.days !== undefined ? ' · ' : ''}follow up ${esc(fmtDate(w.task.item.due))}` : ''}</span></button>`,
                ),
              ) +
              '</div>'
            );
          })
          .join('') + (waiting.length > shown ? `<p class="muted small" style="margin:4px 0 0">and ${waiting.length - shown} more</p>` : '')
      : '<p class="muted small" style="margin:0">You are not waiting on anything.</p>',
  );
  const followups = listFollowUps(idx);
  h += card(
    'Follow-ups',
    followups.length
      ? list(
          followups
            .slice(0, 4)
            .map(
              (f) =>
                `<button class="item note-quick" data-open="${esc(f.path)}" data-line="${f.line}"><span>${esc(f.title)}</span><span class="muted small">${esc(f.from)}</span></button>`,
            ),
        ) + (followups.length > 4 ? `<button class="btn small" data-nav="tasks" data-view="followups">All ${followups.length} follow-ups</button>` : '')
      : '<p class="muted small" style="margin:0">None. Tag a line or a task <code>#followup</code> and it shows here.</p>',
    followups.length ? ` <span class="n">${followups.length}</span>` : '',
  );
  return `${h}</div><div class="home-today">${todayCard}</div></div></div>`;
}

export async function click(target: HTMLElement): Promise<boolean> {
  if (homeClick(target)) {
    render();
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
