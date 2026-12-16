import { fmtDate, localDateOf } from '../src/dates';
import { buildPeople, type PeopleIndex } from '../src/people';
import { state, today } from './store';

/**
 * Everyone in the notes, worked out once for each version of the index and day. The People screen, the card on an `@name`
 * and the people in a note's Properties all read this, so none of them builds it again.
 */
let cache: { version: number; today: string; built: PeopleIndex } | undefined;
export function builtPeople(): PeopleIndex | undefined {
  const idx = state.index;
  if (!idx) return undefined;
  if (cache?.version !== idx.version || cache.today !== today()) cache = { version: idx.version, today: today(), built: buildPeople(idx, today()) };
  return cache.built;
}

/** When someone last turned up in a note, in days: `today`, `yesterday`, `5 days ago`, then the date. `–` when never. */
export function agoDay(ms: number): string {
  if (!ms) return '–';
  const d = localDateOf(ms);
  if (d === today()) return 'today';
  const days = Math.round((Date.parse(`${today()}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / 86400000);
  return days < 0 ? fmtDate(d) : days === 1 ? 'yesterday' : days < 45 ? `${days} days ago` : fmtDate(d);
}
