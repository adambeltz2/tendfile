import { todayView } from '../src/query';
import { fmtDate, fmtDateLong } from '../src/dates';
import { daysSince, waitingByPerson } from '../src/home';
import type { TaskItem } from '../src/index';
import { post, listen, type SyncMessage } from './sync';
import { state, today, justDone } from './store';
import { quickBar } from './today';
import { simpleRow, toggleTask } from './tasks';
import { closestEl, esc } from './util';

/**
 * The pop-out Tasks window: a small second window of the app with no header or footer, for keeping beside your work. Quick add, then
 * what is late, what is due today, what you are waiting on (by person), and the rest of the week. It is worked out from the notes each
 * time, like Home. Ticking writes the file at once; the main window reads the change within a moment.
 */
const SIZE_KEY = 'tendfile:popout-window';

export const isPopout = new URLSearchParams(location.search).get('popout') === '1';

/** Where the window was last left (size and position), so it opens there again. */
export function remembered(): { width: number; height: number; left?: number; top?: number } {
  try {
    const v = JSON.parse(localStorage.getItem(SIZE_KEY) ?? '{}') as Record<string, unknown>;
    const n = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x) : undefined);
    const width = n(v.width);
    const height = n(v.height);
    return {
      width: width && width >= 280 && width <= 1600 ? width : 380,
      height: height && height >= 360 && height <= 1600 ? height : 760,
      left: n(v.left),
      top: n(v.top),
    };
  } catch {
    return { width: 380, height: 760 };
  }
}

/** The features string for `window.open`. */
export function windowFeatures(): string {
  const r = remembered();
  return ['popup=yes', `width=${r.width}`, `height=${r.height}`, r.left !== undefined && r.top !== undefined ? `left=${r.left},top=${r.top}` : '']
    .filter(Boolean)
    .join(',');
}

/** Open the pop-out window (or bring it forward if it is already open). */
export function openWindow(): boolean {
  const w = window.open(`${location.pathname}?popout=1`, 'tendfile-popout', windowFeatures());
  w?.focus();
  return !!w;
}

/** In the pop-out window: remember its size and place when it changes. */
export function rememberWhenMoved(): void {
  let timer: number | undefined;
  const save = (): void => {
    try {
      localStorage.setItem(SIZE_KEY, JSON.stringify({ width: window.outerWidth, height: window.outerHeight, left: window.screenX, top: window.screenY }));
    } catch {
      /* private mode */
    }
  };
  const later = (): void => {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = window.setTimeout(save, 400);
  };
  window.addEventListener('resize', later);
  window.addEventListener('pagehide', save);
}

const WEEK_SHOWN = 8;
const WAIT_SHOWN = 8;

function meta(t: TaskItem, date: boolean): string {
  const bits: string[] = [];
  if (date && t.due) bits.push(fmtDate(t.due));
  for (const w of t.who) bits.push(`@${w}`);
  if (t.projects?.[0]) bits.push(t.projects[0]);
  return bits.map(esc).join(' · ');
}

function late(t: TaskItem, day: string): { text: string; late: boolean } | undefined {
  const d = daysSince(t.due, day);
  return d && d > 0 ? { text: `${d}d late`, late: true } : undefined;
}

export function html(): string {
  const idx = state.index;
  if (!idx) return '';
  const day = today();
  const v = todayView(idx.tasks(), day, justDone);
  const waiting = waitingByPerson(idx, day);
  const waitCount = waiting.reduce((n, g) => n + g.items.length, 0);
  const qb = quickBar('popout-quick', true);
  const group = (title: string, n: number, body: string, cls = ''): string =>
    `<section class="po-group${cls}"><h3>${esc(title)} <span class="n">${n}</span></h3>${body}</section>`;
  const list = (items: TaskItem[], date: boolean, shown = 99): string =>
    `<ul class="tasks">${items
      .slice(0, shown)
      .map((t) => simpleRow(t, meta(t, date), late(t, day)))
      .join('')}</ul>${items.length > shown ? `<p class="small muted po-more">and ${items.length - shown} more</p>` : ''}`;

  let shown = 0;
  const waitBody = waiting
    .map((g) => {
      const items = g.items.slice(0, Math.max(0, WAIT_SHOWN - shown));
      shown += items.length;
      if (!items.length) return '';
      return (
        `<div class="home-wgroup"><div class="small"><b>${g.person ? `@${esc(g.person)}` : 'Nobody named'}</b> <span class="muted">${g.items.length}</span></div><ul class="plain home-rows">` +
        items
          .map(
            (w) =>
              `<li><button class="item note-quick" data-po-open="${esc(w.task.item.path)}" data-line="${w.task.item.line}"><span>${esc(w.task.item.title)}</span><span class="muted small">${
                w.days !== undefined ? `${w.days} d` : ''
              }${w.task.due ? ` · follow up ${esc(fmtDate(w.task.due))}` : ''}</span></button></li>`,
          )
          .join('') +
        '</ul></div>'
      );
    })
    .join('');

  const empty = !v.overdue.length && !v.today.length;
  return (
    `<div class="popout"><div class="po-top"><span class="meta po-date">${esc(fmtDateLong(day))}</span></div>${qb.form}${qb.below}` +
    (v.overdue.length ? group('Overdue', v.overdue.length, list(v.overdue, true), ' late') : '') +
    group(
      'Today',
      v.today.length,
      v.today.length ? list(v.today, false) : `<p class="muted small po-none">${empty ? 'Nothing is due or late.' : 'Nothing else is due today.'}</p>`,
    ) +
    (waitCount
      ? group('Waiting on', waitCount, waitBody + (waitCount > shown ? `<p class="small muted po-more">and ${waitCount - shown} more</p>` : ''))
      : '') +
    (v.thisWeek.length ? group('This week', v.thisWeek.length, list(v.thisWeek, true, WEEK_SHOWN)) : '') +
    '</div>'
  );
}

/** A title clicked in this window opens in the main window; with none open (or none for this folder) it opens in a window of its own. */
export async function openInMain(path: string, line?: number): Promise<void> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const answered = new Promise<boolean>((resolve) => {
    const timer = window.setTimeout(() => resolve(false), 600);
    pending.set(id, () => {
      window.clearTimeout(timer);
      resolve(true);
    });
  });
  post({ k: 'open', vault: state.name, path, line, id });
  const ok = await answered;
  pending.delete(id);
  if (!ok) window.open(`${location.pathname}#/note/${encodeURI(path)}`, '_blank', 'noopener');
}

const pending = new Map<string, () => void>();
/** Called once, in the pop-out window, to hear the main window say it opened a note. */
export function listenForAnswers(): void {
  listen((m: SyncMessage) => {
    if (m.k === 'opened') pending.get(m.id)?.();
  });
}

export async function click(target: HTMLElement): Promise<boolean> {
  const tg = closestEl(target, '[data-toggle]')?.dataset.toggle;
  if (tg) {
    await toggleTask(tg);
    return true;
  }
  const open = closestEl(target, '[data-po-open]');
  if (open?.dataset.poOpen) {
    await openInMain(open.dataset.poOpen, open.dataset.line ? Number(open.dataset.line) : undefined);
    return true;
  }
  const row = closestEl(target, 'li.task[data-id]');
  const task = row?.dataset.id ? state.index?.getTask(row.dataset.id) : undefined;
  if (task) {
    await openInMain(task.path, task.line);
    return true;
  }
  return false;
}
