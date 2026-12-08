import { describe, expect, it } from 'vitest';
import { isStaleBuild } from '../web/stale';

describe('a screen whose code could not be fetched', () => {
  it('is told apart from other errors', () => {
    expect(isStaleBuild('Failed to fetch dynamically imported module: https://x.github.io/tendfile/chunk-BLN7RDFX.js')).toBe(true);
    expect(isStaleBuild('error loading dynamically imported module: https://x/chunk-A.js')).toBe(true); // Firefox
    expect(isStaleBuild('Importing a module script failed.')).toBe(true); // Safari
    expect(isStaleBuild('Loading chunk 12 failed.')).toBe(true);
    expect(isStaleBuild("Cannot read properties of undefined (reading 'x')")).toBe(false);
    expect(isStaleBuild('NetworkError when attempting to fetch resource.')).toBe(false);
  });
});

import { isNewerVersion, parseSwVersion } from '../web/stale';

describe('noticing a new release', () => {
  it('reads the version from the service worker file', () => {
    expect(parseSwVersion("const CACHE = 'plainfile-2.77.0';\nconst SHELL = [];")).toBe('2.77.0');
    expect(parseSwVersion('<html>not a worker</html>')).toBeUndefined();
  });
  it('only offers a later release, never an older one', () => {
    expect(isNewerVersion('2.77.0', '2.76.0')).toBe(true);
    expect(isNewerVersion('2.76.1', '2.76.0')).toBe(true);
    expect(isNewerVersion('3.0.0', '2.99.9')).toBe(true);
    expect(isNewerVersion('2.76.0', '2.76.0')).toBe(false);
    expect(isNewerVersion('2.75.9', '2.76.0')).toBe(false);
    expect(isNewerVersion('2.9.0', '2.10.0')).toBe(false); // numbers, not text
  });
});
