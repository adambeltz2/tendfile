/**
 * A failed load of a piece of the app that a newer release has replaced. This tab was opened before the release, and the files it wants
 * (named by their content) are gone from the site. A reload fetches the new version.
 */
export const isStaleBuild = (e: unknown): boolean =>
  /dynamically imported module|importing a module script|failed to load module script|loading chunk|chunk .* failed/i.test(
    e instanceof Error ? e.message : String(e),
  );
