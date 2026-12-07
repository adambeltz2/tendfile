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
