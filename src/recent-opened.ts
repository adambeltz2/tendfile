/**
 * The notes that were opened, newest first, so one can be found again. It is a list of paths with the time each was
 * opened, kept by the browser for each folder (never written into the notes), so it is only worked out here, from plain
 * values. A path that is no longer a note is left out when the list is read, and a rename or move carries a path along.
 */
export interface Opened {
  path: string;
  /** When it was opened, in milliseconds. */
  at: number;
}

/** How many are kept. */
export const OPENED_MAX = 20;

/** Read what was stored, whatever is in it: anything that is not a path with a time is dropped. */
export function parseOpened(raw: string | null): Opened[] {
  try {
    const v = JSON.parse(raw ?? 'null') as unknown;
    if (!Array.isArray(v)) return [];
    const out: Opened[] = [];
    for (const x of v) {
      const o = x as { path?: unknown; at?: unknown };
      if (typeof o?.path === 'string' && o.path && typeof o.at === 'number' && Number.isFinite(o.at) && !out.some((e) => e.path === o.path))
        out.push({ path: o.path, at: o.at });
    }
    return out.sort((a, b) => b.at - a.at).slice(0, OPENED_MAX);
  } catch {
    return [];
  }
}

/** This note was just opened: it goes to the top (once), and the oldest fall off the end. */
export function recordOpened(list: Opened[], path: string, at: number, max: number = OPENED_MAX): Opened[] {
  return [{ path, at }, ...list.filter((e) => e.path !== path)].slice(0, max);
}

/** The list without notes that are not there any more. */
export function liveOpened(list: Opened[], exists: (path: string) => boolean): Opened[] {
  return list.filter((e) => exists(e.path));
}

/** A note, or a folder of notes, was renamed or moved from `from` to `to`: the list follows it, keeping the newest time if the new path is already in it. */
export function remapOpened(list: Opened[], from: string, to: string): Opened[] {
  const out: Opened[] = [];
  for (const e of list) {
    const path = e.path === from ? to : e.path.startsWith(`${from}/`) ? `${to}${e.path.slice(from.length)}` : e.path;
    const at = out.find((x) => x.path === path);
    if (at) at.at = Math.max(at.at, e.at);
    else out.push({ path, at: e.at });
  }
  return out.sort((a, b) => b.at - a.at);
}

/** When it was opened, in words: `just now`, `12 min ago`, `3 h ago`, `yesterday`, `5 days ago`, then the date. `short` gives `now`, `12m`, `3h`, `1d`, `5d`. */
export function openedAgo(at: number, now: number, short = false): string {
  const m = Math.max(0, Math.round((now - at) / 60000));
  if (m < 1) return short ? 'now' : 'just now';
  if (m < 60) return short ? `${m}m` : `${m} min ago`;
  if (m < 60 * 24) return short ? `${Math.round(m / 60)}h` : `${Math.round(m / 60)} h ago`;
  const d = Math.round(m / 1440);
  if (d < 45) return short ? `${d}d` : d === 1 ? 'yesterday' : `${d} days ago`;
  return new Date(at).toISOString().slice(0, 10);
}
