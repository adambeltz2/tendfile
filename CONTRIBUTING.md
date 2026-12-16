# Contributing to tendfile

Thanks for helping. tendfile is a static web app over a plain folder of markdown files. Read `CLAUDE.md` for the rules the project follows (files are the source of truth, minimal writes, black and white, tests with every change).

## Set up

```bash
npm ci
npm run build
npm run serve        # http://127.0.0.1:4173
```

## Before you open a pull request

```bash
npm run format       # Prettier: run it, and your code matches the rest
npm run check        # format check, type check and unit tests together: what to run before pushing
npm run typecheck
npm test             # unit tests (Vitest; the files share one worker, so they must not rely on state left by another file)
npm run test:e2e     # browser tests (Playwright); run `npx playwright install chromium` once
npm run e2e:quick    # only the browser specs that changed since main
npm run coverage     # optional: how much of src/ the unit tests reach (about 89% of lines today)
```

The browser tests include an accessibility scan (axe) of every main screen in light and dark, and of the busiest screens in each palette; a new screen should be added to the `screens` list in `tests/e2e/a11y.spec.ts`. The scan opens one folder per colour set and visits the screens in turn, reporting each screen's violations by name, so adding a screen costs one scan, not one folder load.

CI runs the format check, type check, unit tests and browser tests on every push. A red run is fixed before merging.

## Branches, pull requests and releases

Work on a branch and open a pull request; CI runs the format check, type check, unit tests and browser tests on it. Merging to `main` deploys the site and, if the version in `package.json` is new, publishes a GitHub release with that version's section of `CHANGELOG.md`. So every change that should ship bumps the version and adds a changelog entry.

`scripts/ship.sh [--background] "<title>" "<body>"` does the whole round from a feature branch. It formats, commits and pushes first (so the working tree stays clean and CI starts at once), opens the pull request (or reuses the branch's open one), then runs the type check, unit tests, build and quick browser tests while CI runs, waits for every CI check to finish, squash-merges, and returns to `main`. With `--background` the commit, push and pull request happen before the command returns, and the checks and the merge carry on detached, so nothing is left uncommitted or unpushed while they run. It refuses to run on `main`, stops on untracked files outside the usual folders, and never merges unless the local checks passed and every CI check finished green (a failure, or a wait past 30 minutes, leaves the pull request open). Its output goes to `/tmp/ship-<branch>.log`, ending with a `SHIP RESULT:` line; a watcher should accept only a log written after it started, as the header of the script shows. `ATTRIBUTION_SESSION` adds the co-author trailer and PR footer.

## What a good change looks like

- **Small and focused.** One idea per pull request. A new idea you find on the way goes in `BACKLOG.md`.
- **With tests.** Any change in behavior adds or updates a test. Browser specs wait for what they need (`expect`, `expect.poll`, or the helpers `listReady`, `settled`, `quiet` in `tests/e2e/helpers.ts`), never `page.waitForTimeout`; `test/e2e-waits.test.ts` fails on one. Anything that writes to a user's files must have a test showing the file is byte-identical apart from the intended edit. Any visible UI change updates a browser spec in `tests/e2e/`.
- **Core in `src/`, screens in `web/`.** `src/` must not import from `web/`. Folder access goes through `VaultStorage`; a new storage adapter must pass `test/storage-contract.test.ts`.
- **Docs.** Bump the version in `package.json` and add a `CHANGELOG.md` entry; update `docs/FEATURES.md` for visible changes (and regenerate screenshots with `npm run screenshots`).
- **No new dependencies** unless the browser cannot do the job. Pin exact versions; a script loaded from a CDN needs a version and an integrity hash.

## Formatting

Prettier formats `.ts` and `.mjs` files (see `.prettierrc.json`). To keep `git blame` useful, run once:

```bash
git config blame.ignoreRevsFile .git-blame-ignore-revs
```
