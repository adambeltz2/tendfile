/**
 * The address of a note in the browser's address bar: `#/note/<path>`. The part after `#` is never sent to a server, and it names a
 * note inside whichever folder is open, not a place on disk, so the same address works for any folder that has that note.
 */
const PREFIX = '#/note/';

/** The address fragment for a note, with each part of the path encoded (spaces, `#`, `?`, accents). */
export function noteHash(path: string): string {
  return PREFIX + path.split('/').map(encodeURIComponent).join('/');
}

/** The note path an address fragment names, or undefined when it is not a note address (or is not safe to use as a path). */
export function parseNoteHash(hash: string): string | undefined {
  if (!hash.startsWith(PREFIX)) return undefined;
  const parts: string[] = [];
  for (const raw of hash.slice(PREFIX.length).split('/')) {
    let part: string;
    try {
      part = decodeURIComponent(raw);
    } catch {
      return undefined;
    }
    if (!part || part === '.' || part === '..' || part.includes('\\') || part.includes('\0')) return undefined;
    parts.push(part);
  }
  return parts.length ? parts.join('/') : undefined;
}
