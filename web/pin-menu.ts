import { pinnedNotes } from '../src/pins';
import { kindIcon } from './kind-icon';
import { savedSearches } from './saved-searches';
import { state } from './store';
import { esc } from './util';

/** A ribbon bookmark, drawn with currentColor so it follows the light and dark themes. */
export const BOOKMARK_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>';

/**
 * The header's bookmark menu: every pinned note (⋯ More, Pin to top), then the searches pinned to Home. Each opens with one click. Reading only:
 * the list is the notes' own `pinned: true` lines and the saved-search list, so there is nothing to keep in step.
 */
export function pinMenuHtml(): string {
  const idx = state.index;
  const notes = idx ? pinnedNotes(idx) : [];
  const searches = savedSearches();
  const head = (t: string, n: number): string => `<div class="menu-head" role="presentation">${t} <span class="n">${n}</span></div>`;
  if (!notes.length && !searches.length)
    return '<div class="nav-menu pin-menu" role="menu"><p class="muted small pin-empty">Nothing pinned yet. Open a note, then ⋯ More, then Pin to top, and it is here. Pin a search from Search to keep it here too.</p></div>';
  return (
    '<div class="nav-menu pin-menu" role="menu">' +
    (notes.length ? head('Pinned notes', notes.length) : '') +
    notes
      .map(
        (p) =>
          `<button role="menuitem" data-open="${esc(p.path)}" title="${esc(p.path)}"><span class="pin-title">${kindIcon(p)}${esc(p.title)}</span></button>`,
      )
      .join('') +
    (notes.length && searches.length ? '<div class="menu-sep" role="separator"></div>' : '') +
    (searches.length ? head('Saved searches', searches.length) : '') +
    searches.map((q) => `<button role="menuitem" data-search-q="${esc(q)}" title="Run this search"><span class="mono">${esc(q)}</span></button>`).join('') +
    '</div>'
  );
}
