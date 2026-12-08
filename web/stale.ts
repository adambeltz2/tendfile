/**
 * A failed load of a piece of the app that a newer release has replaced. This tab was opened before the release, and the files it wants
 * (named by their content) are gone from the site. A reload fetches the new version.
 */
export const isStaleBuild = (e: unknown): boolean =>
  /dynamically imported module|importing a module script|failed to load module script|loading chunk|chunk .* failed/i.test(
    e instanceof Error ? e.message : String(e),
  );

/** The app version a service worker file was built for (its cache name carries it), or undefined if the text is not that file. */
export function parseSwVersion(text: string): string | undefined {
  return /plainfile-(\d+\.\d+\.\d+)/.exec(text)?.[1];
}

/** Whether `live` is a later release than `current` (so a rolled-back site never asks anyone to "update" to an older one). */
export function isNewerVersion(live: string, current: string): boolean {
  const a = live.split('.').map(Number);
  const b = current.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}
