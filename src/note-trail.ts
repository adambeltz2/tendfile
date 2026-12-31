/**
 * The trail of notes you opened in one sitting, so ‹ and › (Alt+Left and Alt+Right) step back to the note you came from and forward
 * again, as in a browser or a code editor. Opening a note from somewhere else while you are part way back drops what was ahead. It is kept
 * in memory only, and it is only worked out here, from plain values.
 */
export interface Trail {
  paths: string[];
  /** Where you are in `paths`, or -1 when nothing was opened yet. */
  at: number;
}

export const TRAIL_MAX = 50;

export const emptyTrail = (): Trail => ({ paths: [], at: -1 });

/** A note was opened (not by stepping): it goes after the one you are on, and what was ahead is dropped. The same note twice in a row is one stop. */
export function visit(t: Trail, path: string, max: number = TRAIL_MAX): Trail {
  if (t.paths[t.at] === path) return t;
  const paths = [...t.paths.slice(0, t.at + 1), path];
  const cut = Math.max(0, paths.length - max);
  return { paths: paths.slice(cut), at: paths.length - cut - 1 };
}

/** The next stop in a direction (-1 back, +1 forward) that is still a note, skipping any that are gone. Undefined when there is none. */
export function stopFrom(t: Trail, dir: -1 | 1, exists: (path: string) => boolean): number | undefined {
  for (let i = t.at + dir; i >= 0 && i < t.paths.length; i += dir) if (exists(t.paths[i] as string)) return i;
  return undefined;
}

/** Step to that stop. */
export function moveTo(t: Trail, at: number): Trail {
  return { paths: t.paths, at };
}

/** A note, or a folder of notes, was renamed or moved: the trail follows it. */
export function remapTrail(t: Trail, from: string, to: string): Trail {
  return { at: t.at, paths: t.paths.map((p) => (p === from ? to : p.startsWith(`${from}/`) ? `${to}${p.slice(from.length)}` : p)) };
}
