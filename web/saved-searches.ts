import { search } from '../src/query';
import { cleanQuery, isSaved, moveSearch, parseSaved, pinSearch, unpinSearch } from '../src/saved-searches';
import { state, today } from './store';
import { closestEl, esc } from './util';

/**
 * Searches pinned to Home. Kept on this device (not in the notes), one list per folder or service, because a pinned search is a way of
 * looking, not part of what you wrote. Each shows how many notes it finds right now.
 */
const key = (): string => `plainfile.searches:${state.name}`;

export function savedSearches(): string[] {
  try {
    return parseSaved(JSON.parse(localStorage.getItem(key()) ?? '[]'));
  } catch {
    return [];
  }
}

function store(list: string[]): void {
  try {
    if (list.length) localStorage.setItem(key(), JSON.stringify(list));
    else localStorage.removeItem(key());
  } catch {
    // a blocked store only means the pins are not kept
  }
}

export const isPinned = (q: string): boolean => isSaved(savedSearches(), q);

/** Pin the search if it is not pinned, unpin it if it is. Returns what is true afterwards, or undefined when the list is full. */
export function togglePinned(q: string): boolean | undefined {
  const list = savedSearches();
  if (isSaved(list, q)) {
    store(unpinSearch(list, q));
    return false;
  }
  const next = pinSearch(list, q);
  if (next === list) return cleanQuery(q) ? undefined : false;
  store(next);
  return true;
}

let counted: { version: number; day: string; name: string; counts: Map<string, number> } | undefined;

/** How many notes and tasks a query finds now. Worked out once per change to the notes, so drawing Home again costs nothing. */
function countOf(q: string): number {
  const idx = state.index;
  if (!idx) return 0;
  if (!counted || counted.version !== idx.version || counted.day !== today() || counted.name !== state.name)
    counted = { version: idx.version, day: today(), name: state.name, counts: new Map() };
  let n = counted.counts.get(q);
  if (n === undefined) {
    n = search(idx, q, today()).length;
    counted.counts.set(q, n);
  }
  return n;
}

/** The Home card: each pinned search with how many it finds, to run it, and buttons to move or remove it. */
export function homeCard(): string {
  const list = savedSearches();
  const body = list.length
    ? `<ul class="plain home-rows saved-searches">${list
        .map(
          (q, i) =>
            `<li class="saved-row"><button class="item note-quick" data-search-q="${esc(q)}" title="Run this search"><span class="mono">${esc(q)}</span><span class="n">${countOf(q)}</span></button>` +
            `<span class="saved-tools"><button class="btn small ic" data-saved-move="${i}" data-by="-1" aria-label="Move ${esc(q)} up"${i === 0 ? ' disabled' : ''}>↑</button>` +
            `<button class="btn small ic" data-saved-move="${i}" data-by="1" aria-label="Move ${esc(q)} down"${i === list.length - 1 ? ' disabled' : ''}>↓</button>` +
            `<button class="btn small ic" data-saved-remove="${i}" aria-label="Unpin the search ${esc(q)}">✕</button></span></li>`,
        )
        .join('')}</ul>`
    : '<p class="muted small" style="margin:0">Nothing saved. Search for something, then press Pin to Home, and it waits here with a count.</p>';
  return `<section class="card home-card" aria-label="Saved searches"><h3>Saved searches${list.length ? ` <span class="n">${list.length}</span>` : ''}</h3>${body}</section>`;
}

/** A press on one of the card's buttons. Returns whether it was one. */
export function homeClick(target: EventTarget | null): boolean {
  const mv = closestEl(target, '[data-saved-move]');
  const rm = closestEl(target, '[data-saved-remove]');
  if (!mv && !rm) return false;
  const list = savedSearches();
  if (mv) store(moveSearch(list, Number(mv.dataset.savedMove), Number(mv.dataset.by) < 0 ? -1 : 1));
  else if (rm) {
    const q = list[Number(rm.dataset.savedRemove)];
    if (q !== undefined) store(unpinSearch(list, q));
  }
  return true;
}
