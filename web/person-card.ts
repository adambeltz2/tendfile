import { notes } from './notes-state';
import { agoDay, builtPeople } from './people-index';
import { esc, closestEl } from './util';

/**
 * The card that opens when you click an `@name` in a note: who they are and where they stand (open, waiting, overdue), with a way to
 * their page, their own note and a search. It is drawn over the page and nothing is written. Esc, a click elsewhere, or choosing a
 * button closes it, and you stay on the note until you choose to leave.
 */
let open: { el: HTMLElement; off: () => void } | undefined;

/**
 * What the card's buttons do. The card is drawn on the page body, outside the app's own click handling, so the app hands these in once
 * when it starts (they go to a person's page, open a note, and search).
 */
export const cardActions: { person?: (key: string, line: number) => void; note?: (path: string) => void; search?: (q: string) => void } = {};

export function closePersonCard(): void {
  open?.off();
  open?.el.remove();
  open = undefined;
}

const initials = (name: string): string =>
  name
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');

/**
 * Draw a card of buttons under a chip and run `pick` with the `data-pc` value of the button chosen. Shared by the card on an `@name` and
 * the card on a `#tag`. Esc, a click elsewhere or scrolling closes it, and the note keeps its place.
 */
export function showCard(chip: HTMLElement, label: string, innerHtml: string, pick: (what: string) => void): void {
  closePersonCard();
  const el = document.createElement('div');
  el.className = 'mention-card';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', label);
  el.innerHTML = innerHtml;
  document.body.appendChild(el);
  const rect = chip.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  el.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - w - 8))}px`;
  el.style.top = `${rect.bottom + 8 + h > window.innerHeight && rect.top - 8 - h > 0 ? rect.top - 8 - h : rect.bottom + 8}px`;
  const outside = (e: Event): void => {
    if (!el.contains(e.target as Node)) closePersonCard();
  };
  const key_ = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    closePersonCard();
    notes.handle?.focus();
  };
  el.addEventListener('click', (e) => {
    const what = closestEl<HTMLElement>(e.target, '[data-pc]')?.dataset.pc;
    if (!what) return;
    closePersonCard();
    pick(what);
  });
  document.addEventListener('mousedown', outside, true);
  document.addEventListener('keydown', key_, true);
  window.addEventListener('scroll', closePersonCard, { capture: true, once: true });
  open = {
    el,
    off: () => {
      document.removeEventListener('mousedown', outside, true);
      document.removeEventListener('keydown', key_, true);
      window.removeEventListener('scroll', closePersonCard, true);
    },
  };
  el.querySelector<HTMLElement>('button')?.focus();
}

export function openPersonCard(name: string, chip: HTMLElement, line: number): void {
  closePersonCard();
  const people = builtPeople();
  const key = people?.resolve(name) ?? name;
  const person = people?.people.find((p) => p.key === key);
  const shown = person?.name ?? name;
  const sub = person
    ? `${person.note ? 'Person note' : 'No person note'} · last in a note ${agoDay(person.lastSeen)}`
    : 'Not in your notes yet. It appears here once the note is saved.';
  const stat = (n: number, label: string, cls = ''): string => `<span class="pc-stat ${cls}"><b>${n}</b><span>${label}</span></span>`;
  const html =
    `<div class="pc-head"><span class="pc-av${person?.note ? '' : ' dashed'}" aria-hidden="true">${esc(initials(shown))}</span><div><div class="pc-name">${esc(shown)}</div><div class="muted small">${esc(sub)}</div></div></div>` +
    (person
      ? `<div class="pc-stats">${stat(person.open, 'open')}${stat(person.waiting, 'waiting', 'wait')}${stat(person.overdue, 'overdue', person.overdue ? 'late' : '')}</div>`
      : '') +
    `<div class="pc-btns">${
      person ? '<button class="btn primary small" data-pc="person">Open person</button>' : ''
    }${person?.note ? '<button class="btn small" data-pc="note">Open note</button>' : ''}<button class="btn small" data-pc="search">Search @${esc(person?.key ?? name)}</button></div>` +
    '<div class="muted small">Esc closes. You stay on this note until you choose.</div>';
  showCard(chip, shown, html, (what) => {
    if (what === 'person' && person) cardActions.person?.(person.key, line);
    else if (what === 'note' && person?.note) cardActions.note?.(person.note.path);
    else if (what === 'search') cardActions.search?.(`@${person?.key ?? name}`);
  });
}
