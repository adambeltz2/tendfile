import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // The files share one worker instead of each starting its own (about 6.7s down to 1.9s). They keep no state between files, which
    // `npx vitest run --sequence.shuffle.files --sequence.shuffle.tests` checks; a test that needs a fresh module state resets it itself.
    isolate: false,
  },
});
