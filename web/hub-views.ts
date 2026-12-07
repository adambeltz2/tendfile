import { fmtDate } from '../src/dates';
import { applyFilters, type Filters, type HubTask } from '../src/hub';
import { notStarted } from '../src/query';
import { justDone, today } from './store';
import { esc } from './util';

export const COLS: [string, string][] = [
  ['todo', 'To do'],
  ['doing', 'Doing'],
  ['waiting', 'Waiting'],
  ['done', 'Done'],
];

/** The board: a column per status, a card per task. The Done column ignores the date view, so it is never empty because of it. */
export function boardHtml(all: HubTask[], filters: Filters): string {
  const f = { ...filters, hideDone: false };
  const open = applyFilters(all, f, justDone, today());
  // The Done column ignores the date view (Overdue, Today, Upcoming, No date): a finished task is not due any more, so a date view would empty it.
  const finished = applyFilters(all, { ...f, due: undefined }, justDone, today()).filter((t) => t.status === 'done');
  const vis = [...open.filter((t) => t.status !== 'done'), ...finished];
  // Columns that hold cards share the room; an empty one stays slim, so three cards do not sit in a narrow strip.
  const sizes = COLS.map(([key]) => (vis.some((t) => t.status === key) ? '1fr' : '0.45fr'));
  return (
    `<div class="hub-cols" style="--cols:${sizes.map((x) => `minmax(0,${x})`).join(' ')}">` +
    COLS.map(([key, label], ci) => {
      const cards = vis
        .filter((t) => t.status === key)
        .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.item.title.localeCompare(b.item.title));
      return (
        `<div class="hub-col" data-col="${key}"><h3>${label} <span class="n">${cards.length}</span></h3>` +
        cards
          .slice(0, 60)
          .map((t) => {
            const prev = COLS[ci - 1]?.[0];
            const next = COLS[ci + 1]?.[0];
            return (
              `<div class="hub-card" data-card-open="${esc(t.item.path)}" data-line="${t.item.line}"><div class="t">${esc(t.item.title)}</div><div class="chips">${t.due ? `<span class="chip${t.due < today() && t.status !== 'done' && !notStarted(t.item, today()) ? ' late' : ''}">${esc(fmtDate(t.due))}</span>` : ''}${t.people.map((p) => `<span class="chip mono">@${esc(p)}</span>`).join('')}</div>` +
              `<div class="hub-move">${prev ? `<button class="btn small" data-hub-move="${esc(t.item.id)}|${prev}" aria-label="Move to ${prev}">←</button>` : ''}<button class="btn small" data-open="${esc(t.item.path)}" data-line="${t.item.line}">Open</button>${next ? `<button class="btn small" data-hub-move="${esc(t.item.id)}|${next}" aria-label="Move to ${next}">→</button>` : ''}<button class="cb" data-toggle="${esc(t.item.id)}" aria-pressed="${t.status === 'done'}" aria-label="${t.status === 'done' ? 'Mark not done' : 'Mark done'}: ${esc(t.item.title)}">${t.status === 'done' ? '✓' : ''}</button></div></div>`
            );
          })
          .join('') +
        (cards.length === 0 ? '<p class="muted small">Nothing here.</p>' : '') +
        '</div>'
      );
    }).join('') +
    '</div>'
  );
}
