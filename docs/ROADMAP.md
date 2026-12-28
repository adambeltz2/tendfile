# Roadmap

Back to the [README](../README.md). Written 25 December 2026, at version 2.107.3. It says what comes next and why, in what order, and what has to be true before each step is called done. The detailed, unordered list of every idea is [BACKLOG.md](../BACKLOG.md); this page orders it. What each release did is in [CHANGELOG.md](../CHANGELOG.md). What tendfile is for, and what it will not become, is in [PRODUCT.md](PRODUCT.md), and where things live is in [INFORMATION-ARCHITECTURE.md](INFORMATION-ARCHITECTURE.md).

Work is small, independently testable pull requests, one change each, shipped with `scripts/ship.sh`. There are no dates here on purpose: the order is the promise, not the calendar. Sizes are **S** (one pull request), **M** (two to four) and **L** (five or more, or it needs a decision first).

## Where it stands

- **Built:** the guarded core (parsing, minimal writes, history, trash, conflict handling, the storage contract across memory, a local folder and Dropbox); tasks as inline lines and as files; projects, notes, journal, calendar, people, topics, search, vault health; the Inbox as "untended notes"; metadata (not folders) deciding what a note is; a read-only folder tree with move and rename; palettes; the keyboard bar for phones; the address bar naming the note; the SilverBullet-style import tool, with attachments.
- **Weight:** about 312 releases, 25,000 lines of source, 818 unit tests and 600 browser tests. The browser suite alone takes about three and a half minutes locally; a pull request takes several minutes from push to merge.
- **What real use keeps finding** (from the change log and the review in [NEXT-VERSION.md](NEXT-VERSION.md)): dead clicks, clutter, and things that work on a desktop and break on a phone. The bug found on 23 December (a long press on text threw, because an event pointed at text, not an element) is the same kind: a phone-only path no test took. The roadmap therefore puts **verification on real devices and real data** ahead of new features.
- **Who is waiting on whom:** a few items need your hands (real devices, a copy of your real folder, domain and trademark checks, search-engine sign-ins). They are collected under [Needs you](#needs-you), so they are not lost behind code work.

## How items are ordered

Every item is scored on four questions, in this order. An item that fails the first is not built.

1. **Does it keep the promises?** Files stay the source of truth, writes stay minimal and guarded, nothing needs an account or AI ([PRODUCT.md](PRODUCT.md)).
2. **Does it protect trust?** Data safety, conflicts, and "works on my phone" come before convenience.
3. **How often would you feel it?** Daily capture and daily review beat a rare screen.
4. **How small is the first useful slice?** Prefer the version that ships in one pull request and can be undone.

## The plan

Milestones are in order. Inside a milestone, items are in order too. Work from one milestone can start early when an item is waiting on you, never by skipping its exit gate.

### Milestone 1: Solid ground (now)

Finish what is open, close the known bug classes, and make the app findable. Mostly **S** items.

| # | Item | Size | Why now |
|---|---|---|---|
| 1.1 | **Notes layout from 761 to 960 px.** Keep the list beside an open note down to phone width; today it folds away under 960 px, so a half-width desktop window shows one note and no list. If the editor gets too tight, hide the details panel first. **Done in 2.107.4.** | S | You hit it on a real window; the list is the way around hundreds of notes. |
| 1.2 | **Close the "event target is text" bug class.** Done for every `target.closest` (2.107.3). Add a unit test that fails on any raw `(e.target as HTMLElement).closest` in `web/`, so it cannot come back. **Done: `test/event-target.test.ts`.** | S | One cheap test replaces a lint rule we cannot run yet. |
| 1.3 | **Vault health reads plain file links.** `[ticket](x.pdf)` counts as a use of `x.pdf` and a missing file is reported. Without it, imported PDFs show as unused. **Done in 2.107.5.** | S | The import tool makes this common. |
| 1.4 | **Bare web addresses ending in `)`** keep the bracket (`trimUrl`). **Done in 2.107.6.** | S | Wrong links in notes. |
| 1.5 | **Stale docs.** The removed Weekly review in NEXT-VERSION and the Today wording in the cheat sheet. **Done in 2.107.7, with `test/docs-consistency.test.ts`.** | S | Docs should not contradict the app. |
| 1.6 | **Be findable.** Repository description and topics, Bing and Google site verification and the sitemap, the README opening on what it is for, a 40-second screen recording. Items marked ✋ are yours. **README opening done; repository settings and search-engine sign-ins are still yours.** | S ✋ | A new site with no links does not rank. |
| 1.7 | **Run the real import.** You run the SilverBullet import on a copy; we fix what it finds (tooling only, no app change). Decide re-import: stamp `source:` and `imported:` on notes, or compare by content, or neither. | M ✋ | The tool is only tested on small vaults. |
| 1.8 | **Real-device pass.** Phone and desktop, a copy of your real folder: tick, edit, rename, move, trash, undo, an edit made elsewhere while a note is open, Dropbox end to end, long-press menus, the keyboard over the bottom bar. A written list of what broke. | M ✋ | The biggest unknown named in the last review. |

**Exit gate:** 1.1 to 1.5 shipped; 1.8 done once with every finding either fixed or in the backlog with a reproduction; the import run once on real notes with no file changed that you did not ask for.

### Milestone 2: Capture anywhere

Capture is the best idea in the app, and the phone is where it is hardest. Mostly **M** items.

| # | Item | Size |
|---|---|---|
| 2.1 | **Share into the Inbox.** A Web Share Target, so text and links shared from another phone app arrive as an untended note. `web/manifest.json`, `src/share.ts`, `web/share.ts`. **Done in 2.108.0** (a confirm dialog, not a silent write, so the exit gate's "without opening the app first" is met by the Share sheet opening it). | M |
| 2.2 | **Choose where a quick-added task goes:** Inbox, today's journal, or a project note; and a quick-add row inside a project that files into that project. **Done in 2.109.0** (a Save it as choice on the add row, and an add row on each project page; the journal and project note options add one checkbox line). | M |
| 2.3 | **Phone toolbar, round two.** Heading and link buttons on the keyboard bar, and a strip for tables. Driven by what 1.8 finds. **Done in 2.110.0** (Aa row: heading, bold, link, table; a table strip). What the real-device pass (1.8) finds is still to do. | S to M |
| 2.4 | **Extract action items** from a note (`TODO`, `action:`, a bare `[ ]`) into tasks, with a preview and the exact lines shown. | M |
| 2.5 | **Today's note, ready.** Create the daily note on first open of the day (opt-in). | S |
| 2.6 | **Clip a page** with a bookmarklet into a note. | S |

**Exit gate:** a link shared from the phone's browser appears in the Inbox without opening the app first; no capture path writes a task anywhere the preview did not say.

### Milestone 3: Open on every device

Chromium on a desktop is the first-class path; everyone else depends on Dropbox. Mostly **L**. Starts with a decision.

| # | Item | Size |
|---|---|---|
| 3.0 | **Decide the second provider.** Options: a WebDAV adapter (pCloud was investigated; the account-password question must be settled), a Google Drive adapter (an exception to the pinned-script rule and no "write only if unchanged"; see [GOOGLE-DRIVE.md](GOOGLE-DRIVE.md)), or neither and a read-only offline mode first. | decision ✋ |
| 3.1 | **Read offline from the saved copy** when a service cannot be reached, read-only with a banner. | M |
| 3.2 | **The second adapter**, passing `test/storage-contract.test.ts` with the same end-to-end scenario, guarding writes with the provider's own revision, tokens in the browser only. | L |
| 3.3 | **First run.** A landing above the app: try the sample vault, open your folder, then "now open your own folder" after the tour. An empty folder offers the recommended structure without touching existing vaults. | M |
| 3.4 | **Zip in, zip out** (mode C), so a browser with no folder access can still import and export a whole vault. | M |
| 3.5 | **Open `.md` files with the installed app** (PWA file handling). | S |
| 3.6 | **Local server fallback (mode B)** only if 3.2 does not reach Safari and iPhone well enough. | L, only if needed |

**Exit gate:** a person on an iPhone with Safari can sign in, read, capture and tick a task, and the same files open correctly on the desktop afterwards; the storage contract passes for every adapter.

### Milestone 4: Fast at scale

The target is 5,000 notes on a phone and a vault that keeps growing. Measured today with the CPU slowed 4x: about 3.3 s for the first open, Insight 0.7 to 1.0 s, People and Topics 0.5 to 0.6 s. Mostly **M**.

| # | Item | Size |
|---|---|---|
| 4.1 | **Scan in a Web Worker**, and check what the saved copy buys on the second open. | M |
| 4.2 | **Update only what changed** in `VaultIndex` on a single-file change, instead of recomputing every link. | M |
| 4.3 | **Page People and Topics** (first page, more on scroll, as the Notes list does). | S |
| 4.4 | **Trim first-load code:** ship only the newest releases of the change log in the app; consider a smaller front-matter reader only with a large corpus of real front matter to test against (tolerant reading is load-bearing). | S to M |
| 4.5 | **Performance tests at 20,000 notes** and a budget per screen in CI. | S |
| 4.6 | **Dropbox round trips:** one request for stat and read; fewer re-fetches after a tick. | M |

**Exit gate:** `node scripts/perf.mjs 5000 4 --screens` shows first open under two seconds and no screen over half a second; the 20,000-note test passes.

### Milestone 5: Plan better

The app answers "what now?" well. This milestone makes it answer "what when?". Each item needs a syntax decision first, then the same minimal-edit treatment as `due:`. Mostly **L**.

| # | Item | Size |
|---|---|---|
| 5.1 | **Decide scheduling.** Which of these are wanted at all: a separate scheduled date, dependencies (`blocked by [[note]]`), time estimates, a day planner. Ship none by default. | decision ✋ |
| 5.2 | **Start and repeating tasks on the Calendar and Timeline** (start dates are chips since 2.106.0; they are not drawn on the calendar). | M |
| 5.3 | **`repeat:` as a chip** in the editor, like `due:` and `start:`; check `rec:+1w` against `rec:1w`. | S |
| 5.4 | **Notifications and an app badge** for what is overdue, while the app is open. | M |
| 5.5 | **Saved searches, ranked search, and "did you mean".** Best match first already (2.98.0); add typo tolerance, saved searches, and find-and-replace with a preview. | L |
| 5.6 | **Tag manager:** rename, merge, delete, unused tags, `Launch` against `launch`. | M |
| 5.7 | **Subtask progress** on project cards and in the Notes list. | S |

**Exit gate:** nothing here changes a task a user did not touch; each new syntax is read from other tools (Obsidian Tasks, Dataview, todo.txt) as well as written.

### Milestone 6: Easier to change (runs alongside the others)

The cost of every feature is the size of the files it touches. One refactor pull request per feature milestone, never a big-bang rewrite. All **S** to **M**.

- Split the largest files, one per pull request: `web/hub.ts`, `web/main.ts`, `web/notes.ts`, `web/editor.ts`.
- **Per-screen event handling.** `web/main.ts` routes every click through one long chain of `target.closest` checks, which is how the event-target bug reached every screen at once. Give each screen a `handles(target)`.
- **A render helper that escapes by default** in place of `innerHTML` strings (the escaping spec guards it today).
- **`npm run e2e:quick` maps source files to the specs that cover them**, so a source-only change gets a local browser run and not only CI.
- **Lint** (ESLint with typescript-eslint) when it supports the TypeScript version in use; a pre-commit format check.
- **Screenshot comparison** tests for the main screens in both themes and at phone width.
- **Write-back property tests:** random markdown, toggle a task, assert exactly one byte changes; every newer write feature has a step in the storage contract.

**Exit gate:** the full release check stays under ten minutes; no file in `web/` over 1,000 lines (today `web/hub.ts` has 1,428, `web/main.ts` 1,032 and `web/editor.ts` 1,015).

### Milestone 7: A name and a home (gated by you)

Mostly waiting on your decisions and checks, so it can happen at any point once they are made.

| # | Item | Size |
|---|---|---|
| 7.1 | **Check the name:** domains (`tendfile.app`, `.io`, `.com`) and a trademark search (classes 9 and 42). ✋ | S ✋ |
| 7.2 | **A custom address** (such as `tendfile.adambeltz.com`). This changes the Dropbox redirect address and the Dropbox app's display name ("Plainfile"), and the installed app needs re-installing. ✋ | S ✋ |
| 7.3 | **Finish the rename:** the `.plainfile/` folder in every vault becomes `.tendfile/`, read both forever, written only on an explicit, optional, reversible update, with no history, trash or templates lost; a template's `plainfile:` block; browser storage keys; the `plainfile` command alias. | L |
| 7.4 | **Settings in `.tendfile/config.md`** (week start, date format, autosave delay, text size, line width, folder names), and folder rules that give files a type and template without editing them. | L |

**Exit gate:** a vault made before the rename opens with all history, trash and templates intact, and a second open after the update changes nothing.

### Milestone 8: Write better

The editor is good enough that it is rarely the reason to leave. These make it better to stay in. **M** to **L**, none urgent.

- Render more in place (italics, strikethrough, quotes, rules, callouts, `![[note]]` transclusion) and read Dataview inline fields (`status:: doing`).
- Find in note, fold sections, hover preview on a `[[link]]`, several notes open as tabs, Alt and arrows to step through opened notes.
- A slash menu beyond `/table` (heading, task, date, link, template) and "insert a template at the cursor".
- The conflict screen shows two versions side by side and merges inside a line.
- Undo for every write the app makes (tick, board move, quick add, link fix, rename, template), with a visible list of what changed this session.
- A template manager (create, edit, delete, "Save this note as a template").

**Exit gate:** each item is a pure editor change with a test that the file on disk is byte-identical apart from the intended edit.

## Needs you

These cannot be done from here. They are the shortest path to catching the bugs that tests do not.

1. **Repository settings.** Description and topics on `github.com/adambeltz2/tendfile` (the session cannot change repository settings).
2. **Search engines.** Add the site to Bing Webmaster Tools and Google Search Console and submit its sitemap. Bing matters most for DuckDuckGo.
3. **A real-data run.** A copy of your real folder, then diff the files after tick, edit, rename, move, trash and undo. Edit a note in another editor while it is open in tendfile, then save from tendfile, and expect a conflict.
4. **Real devices.** Phone and Safari checks listed in 1.8.
5. **The import.** Run it on the SilverBullet dump with the prompt in [IMPORT.md](IMPORT.md) and report what it got wrong.
6. **One first-time user.** Watch one person open it cold, without telling them anything.
7. **Decisions** in the next section.

## Decisions waiting

Each is small, and none blocks Milestone 1.

| Decision | Options | Needed by |
|---|---|---|
| Re-importing a newer export of the same notes | Stamp `source:` and `imported:`; compare by content; do nothing | 1.7 |
| Second cloud provider | WebDAV (pCloud), Google Drive, neither | Milestone 3 |
| `index.md` for project notes (every project reads as "index" in another tool) | Also read `projects/site/site.md` and default new projects to it with an alias; or keep `index.md` | before 7.3 |
| Overlapping screens to cut | Explore graph against Related; Report against Export notes; Calendar against Timeline; Insight, People, Vault health unsure | Milestone 6 |
| Scheduling | Scheduled date, dependencies, estimates, a day planner | 5.1 |
| Encrypting chosen notes; an opt-in assistant | Not before Milestone 5; both would be off by default and send nothing until turned on | Milestone 8 |

## Risks

| Risk | What reduces it |
|---|---|
| **One person, one browser engine.** File access is Chromium-only; everyone else depends on a cloud adapter. | Milestone 3 and the storage contract; keep every adapter behind `VaultStorage`. |
| **A bug class reaches every screen** (the shared click handler). | 1.2 now, per-screen handling in Milestone 6. |
| **Phone-only paths untested.** | 1.8, and a phone-width pass on every UI spec. |
| **Data safety regressions as writing features grow.** | Byte-identical write tests, the storage contract, and the rule that a new write feature adds a step to it. |
| **Provider changes** (Dropbox API, browser storage eviction, a site address change dropping sign-in). | Tokens only in the browser, sign out that forgets everything, the saved index always safe to delete. |
| **Name or domain conflict.** | 7.1 before any custom address or promotion. |
| **Release time creeping up** as tests grow. | The ten-minute budget in Milestone 6; shard CI, map source to specs. |
| **Scope creep into a team or plugin product.** | [PRODUCT.md](PRODUCT.md): single person, no plugins, no accounts. |

## Not planned

Accounts, a server or a database; a plugin system or marketplace; real-time collaboration, sharing and roles; broad support for every Markdown convention; colour as decoration; and any feature that needs AI. A graph of the whole vault, advanced insight views and deeper project hierarchies stay deferred: not removed, not being added to. If one of these is reconsidered, it starts with a decision on this page, not a pull request.

## Done means

Unit tests, the type check and the production build pass; the relevant browser tests pass; a bug fix ships with a test that fails without it; existing vaults and Markdown are unaffected and write-back is byte-identical apart from the intended edit; outside edits and conflicts are handled safely; the layout works on a phone; keyboard use, focus, labels and contrast are checked; the docs, the Features list, the change log and the screenshots are updated; the version is bumped for any change users can see.
