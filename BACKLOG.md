# Backlog

Deferred work for tendfile, per `CLAUDE.md` §4, grouped by feature area and then by fixes and debt. Tags: `[BUG]`, `[FEATURE]`, `[REFACTOR]`, `[DEBT]`. Items are written to be picked up on their own. Nothing here is a promise of order. Remove an item when it ships (what shipped is in `CHANGELOG.md`). Last consolidated 2026-12-08 (2.81.0).

## 1. Waiting on you

**Decisions**
- Which overlapping screens to cut: Explore graph vs Related, Report vs Export notes, the Tasks quick add, Calendar vs Timeline. Also unsure: Insight, People, Vault health.
- `index.md` project naming. In another tool every project shows as "index", and `[[index]]` is ambiguous. Options: also read the folder-note convention `projects/site/site.md` and make it the default for new projects with an `aliases: [<title>]`, or leave as is. Existing vaults use `index.md`. `src/projects.ts`, `src/templates.ts`, `src/delete.ts`, `web/hub.ts`, `web/main.ts`, `web/store.ts`, `src/vocabulary.ts`.
- Desktop: filters panel docked or flyout; simple rows by default; what the Today count means; whether the Recent block on the Notes page goes on phones; whether a checkbox tagged `#followup` should count as a follow-up (it does today).
- The final order of the header, More menu and phone bar. Settle it, then leave it.
- Recurring and scheduling choices that are not built: separate start/scheduled dates, task dependencies, time estimates and a day planner (see Tasks below).
- Google Drive: skip it, or a personal-use version on Google's sign-in script (hourly sign-in, no "only if unchanged" write, needs an exception in `CLAUDE.md` for an unpinned script). See `docs/GOOGLE-DRIVE.md`.
- Settings stored in `.plainfile/config.md`, a first-run folder setup, Home customisation, Empty trash, stamping a project choice on every task (decided against moving files by project; see Filing).

**Needs your hands**
- Check the tendfile name: domains (tendfile.app, .io, .com) and a USPTO search (classes 9 and 42). Then the custom address (`tendfile.adambeltz.com`), which also changes the Dropbox redirect address and the Dropbox app display name ("Plainfile").
- Run the app on a copy of your real folder and diff the files after tick, edit, rename, move, trash and undo. Edit a note in another editor while it is open, then save from tendfile: expect a conflict. Try table editing, a past-date journal and closing a sub-project on real data.
- Dropbox end to end on a phone, including an edit made elsewhere. Reload and re-install after the address change.
- Keyboard-only and screen-reader pass over the table editor; phone check on real devices (safe-area insets, keyboard with the bottom bar, long-press menus). `web/app.css`.
- A first-time-user test with one person; a short screen recording for the README and the Projects page; finish and publish the Projects page for your site.

## 2. Features by area

### Tasks
- **Waiting on** (the `waiting:` day is stamped since 2.81.0; typing `status:waiting` yourself still counts days from `created` until the task is moved through the app): a "Waiting on…" action in the task detail that sets the status and asks who (type-ahead, guarded write); use `due:` as the chase-by date and label it "Follow up"; group Home's waiting list by person; say in the cheat sheet that `@dana` on a waiting task means waiting on Dana. `src/home.ts`, `src/hub.ts`, `web/hub.ts`, `web/home.ts`, `web/guide.ts`.
- Edit due, status or title in place on a row (double-click or keys: `d` for the date, `s` for status). Rename and Reschedule exist in a task's Details since 2.83.0, and a title with a date or tag in the middle of it cannot be renamed there (it is refused, with the reason; edit the line in the note). `web/tasks.ts`, `web/hub.ts`, `web/today.ts`.
- Show subtask progress on project cards and in the Notes list. `web/project.ts`, `web/notes.ts`.
- Scheduled and start dates separate from due dates; task dependencies (`blocked by [[note]]`); time estimates and a day planner; recurring tasks shown on the calendar. `src/parse.ts`, `src/query.ts`, `src/calendar.ts`.
- A badge with the overdue count on the installed app icon, and notifications while the app is open. `web/main.ts`.
- Delete a task line (not only a task note) from Today; delete from Explore, Board and Today; delete several at once. `src/writeback.ts`, `web/explore.ts`, `web/hub.ts`.
- A note when a task is added to a closed-out project ("Weekend Work is archived") with a Reopen button. Only if wanted. `web/today.ts`, `web/store.ts`.

### Capture
- A quick add inside a project's page ("Add a task to <project>…"). `web/hub.ts`, `web/today.ts`.
- Choose where a quick-added task goes: Inbox, today's journal, or a project note. `src/capture.ts`, `web/today.ts`.
- Web Share Target (share text and links from other phone apps into the Inbox); a bookmarklet that clips a page into a note. `web/manifest.json`, `web/sw.js`, new `web/clip.ts`.
- Extract action items from a note (`TODO`, `action:`, a bare `[ ]`) into tasks, with a preview. New `src/extract.ts`.
- Create the daily or weekly note automatically on first open of the day. `src/templates.ts`, `web/main.ts`.

### Projects, board and views
- Drag a Board card or a Timeline bar to change status or date; drag project cards to reorder (write `sortOrder`). `web/hub.ts`, `web/today.ts`.
- Bulk: move tasks to another project, and set a phase. `src/bulk.ts`.
- Board: group by owner or due week. A table view over frontmatter fields with sortable columns and one-line edits. New `web/table.ts`.
- Configurable Today rails and Home cards (hide or reorder), saved in `.plainfile/`. `web/today.ts`, `web/home.ts`.
- Insight: tasks finished per week from saved review notes. `src/insight.ts`.
- Calendar: import a read-only `.ics`; drag across weeks and resize multi-day items. `src/calendar.ts`, `web/calendar.ts`.
- Filing rule (decided): a task belongs to projects by link (`project:` can list several), not by folder, so assigning a project never moves the file. Do not build "move into project folder". Open: tasks made with `+Project` are written into that project's `tasks/` folder; with several projects that is arbitrary, so consider always creating in `tasks/`. `src/capture.ts` (`addTaskNote`).

### Notes and the editor
- Slash menu beyond `/table`: heading, task, date, link, template. `web/editor.ts`.
- Render italics, strikethrough, blockquotes, rules, callouts and math in place; render `![[note]]` transclusion; read Dataview inline fields (`status:: doing`). `web/editor.ts`, `src/parse.ts`.
- Hold Alt to see the raw markdown; hover a `[[link]]` to preview; fetch a title for a bare pasted URL; fold sections and find in note (Ctrl F). `web/editor.ts`.
- Several notes open as tabs. A formatting toolbar for phones (checkbox, heading, link, date), and a tool strip above the keyboard for tables. `web/notes.ts`, `web/editor.ts`, `web/app.css`.
- Tables: paste from a spreadsheet; drag rows. `web/table-widget.ts`.
- Properties panel: tags as chips with autocomplete, any key, a date picker for date-like keys, a type menu. `web/notes.ts`.
- Insert a template at the cursor. `src/templates.ts`, `web/editor.ts`.
- History: timed versions while typing, labelled versions, word-level diff, clear a note's history. `src/history.ts`, `web/notes.ts`.
- Focus mode extras (typewriter scroll, dimmed paragraphs, daily word goal). Type-ahead extras (block-style frontmatter lists, a "create #newtag?" prompt, ranking by recent use). `web/notes.ts`, `web/editor.ts`, `web/suggest.ts`.
- Conflict screen, what is left after 2.78.0 (non-overlapping edits are merged by line, Keep both saves your text as a copy, Reload keeps it as a version): show the two versions side by side with the changed lines marked, and merge word by word inside a line. `web/notes.ts`, `src/merge.ts`.
- Mermaid diagrams (a fenced `mermaid` block drawn under its code, loaded lazily from a pinned, integrity-hashed CDN URL; also in Word, PDF and copy export, and click to enlarge). Built once and removed in 2.21.6 because it was never used or tested; the last version with it is 2.21.5. Bring it back only if a real need shows up. It would live in its own files (`src/diagrams.ts`, `web/mermaid.ts`, `web/mermaid-widget.ts`) with a `/mermaid` snippet.

### Files, folders and organising
- Move several notes at once; drag a whole folder onto another ("Move folder…"; the core is `src/folder-move.ts`, and Rename is built); a "Top level" drop target in the tree. `web/folder-tree.ts`, `web/folder-rename.ts`, `src/move.ts`.
- Delete an attachment, move unused ones to `_unused/`, browse attachments (a grid with the notes that use each). `src/delete.ts`, `web/health.ts`, new `web/attachments.ts`.
- Empty the trash and clear items older than 30 days automatically. `src/delete.ts`, `web/notes.ts`.
- Folder rules in `.plainfile/config.md` that give files a type and template without editing them. New `src/config.ts`.
- Several vaults: remember more than one folder and switch; a "Forget this folder" control (`forgetHandle`). `web/handle-store.ts`, `web/store.ts`.
- Export any chosen notes or a folder as one document; WebP and SVG images in the Word file; export presets and a custom report template. `src/report.ts`, `src/docx.ts`, `web/export.ts`.

### Search, links and exploring
- Ranked search (BM25) with typo tolerance and several matches per note; saved searches; find and replace across the vault with a preview. `src/query.ts`, `web/search.ts`, new `src/replace.ts`.
- Tag manager (rename, merge, delete a tag; tag tree; unused tags; `Launch` vs `launch`). New `src/tags.ts`, `web/tags.ts`.
- One-click "Link it" on an unlinked mention; related notes and tag suggestions in the editor's side panel; a whole-vault graph with filters and a path between two notes; a word cloud of a note, project, tag or vault. `src/fixes.ts`, `src/related.ts`, `web/explore.ts`, `web/notes.ts`.
- Treat remote (`https:`) embeds separately from local ones in `resolveEmbed`. `src/index.ts`.

### Templates and health
- Template manager (create, edit, delete; "Save this note as a template"); more variables (`{{clipboard}}`, `{{selection}}`, prompt types); multi-file project scaffolds. `src/templates.ts`, new `web/templates.ts`.
- Vault health: more checks (empty notes, duplicate content, YAML errors per file, tags differing by case, mixed line endings, very large attachments, open tasks older than 90 days); "Fix all" for duplicate names and missing images. A note can already opt out with `health: ignore` (2.80.0); a vault-wide ignore list (folders, patterns) in `.plainfile/config.md` is not built. Open: the real work vault had about 57 items before 2.80.0 and was not seen; open Vault health on it and list what is still noise. `src/health.ts`, `web/health.ts`.

### Undo and safety
- Undo for every write the app makes (tick, board move, quick add, link fix, rename, template create) from the before and after lines already shown; a visible history of what the app changed this session; dry-run for any bulk change. `src/writeback.ts`, `web/store.ts`, `src/rename.ts`, `src/fixes.ts`.

### Interface and settings
- Settings screen stored in `.plainfile/config.md` (folder names, week start, date format, `*` to `-`, autosave delay, text size, line width). First-run setup for an empty folder. New `src/config.ts`, `web/settings.ts`.
- PWA file handling so `.md` files open with the installed app; toasts for results; translations and regional date formats; encrypt chosen notes; an opt-in assistant (off by default, nothing sent until turned on). `web/manifest.json`, `web/store.ts`, `src/dates.ts`, new `src/crypto.ts`, `web/assist.ts`.

### Cloud, platform and migration
- Read offline from the saved copy when a service cannot be reached (read-only, with a banner). A provider picker on the first screen once a third provider exists. `web/store.ts`, `web/cloud.ts`.
- An optional `move` on `VaultStorage` so providers can rename without copying. `src/storage.ts`, `src/dropbox-storage.ts`.
- Local server fallback (mode B) for Safari, Firefox and phones (`serve <folder>` with a token and an `HttpStorage` adapter); GitHub repository adapter; WebDAV adapter; optional git sync in server mode; `FileSystemObserver` so changes appear without a rescan. New `src/server.ts`, `src/http-storage.ts`, `src/github-storage.ts`, `src/webdav-storage.ts`, `src/fsa-storage.ts`.
- Import: the first Notebook app's projects (from `localStorage` key `notebook_projects`), Obsidian, Logseq, Notion, Todoist, Keep and plain `.txt`; export or import the whole vault as a zip (mode C). New `src/notebook-import.ts`, `src/import/`, `src/zip.ts`.
- Google Drive adapter: see "Waiting on you". `src/gdrive-storage.ts`.
- CLI: `tendfile check --json` with a non-zero exit when problems are found (for CI); shell completions. `src/cli.ts`, `src/health.ts`.

## 3. Fixes, debt and refactors

**Bugs and suspected bugs**
- `[BUG]` (could not reproduce) A title with a slash ("Ken / Adam 1x1", "Review A/B plan") once failed with "Name is not allowed". Meeting templates and `/tasknote` now both file a flat name with `/` as `-` and keep the real title, each with a test (`test/templates.test.ts`, `test/tasklink.test.ts`). If it happens again, note which screen made the file. `src/templates.ts` (`clean`), `src/tasklink.ts`.
- `[DEBT]` A move can change which note a short link means when two notes share a name and one was chosen because it sat in the same folder; only full-path links are rewritten then. `src/move.ts`.
- `[DEBT]` Outside-rename detection matches identical content only, so a renamed and edited file is not noticed. A rename that fails part-way leaves both files and some updated links (nothing is lost, but there is no one-click resume). `src/index.ts`, `src/rename.ts`.
- `[DEBT]` Mixed line endings: a file with both CRLF and LF keeps stray carriage returns visible in the editor. `web/editor.ts`.
- `[DEBT]` The File System Access API has no compare-and-swap, so a tiny window remains between the modified-time check and the write closing. `src/fsa-storage.ts`.
- `[DEBT]` Pasted images are never deleted with their note; Vault health lists unused attachments for cleanup. `src/health.ts`.

**Security**
- `[DEBT]` Dropbox sign-in tokens sit in `localStorage` (the Content Security Policy stops other scripts from running on the page, which is what protects them). `docs/DESIGN.md` now says where they live, and **Sign out of Dropbox** (2.79.0) revokes the token at Dropbox and clears them and the saved copy. Still open: whether they should live in memory only and ask for a sign-in after a reload. `web/cloud.ts`, `web/index.html`.

**Performance** (measured at 5,000 notes with the CPU slowed 4x: `node scripts/perf.mjs 5000 4 --screens`)
- `[DEBT]` Insight is the slowest screen (about 0.7 to 1.0 s; the code in it is small, most is drawing). People is slow only with hundreds of person notes; page the list if it matters. `web/insight.ts`, `web/people.ts`.
- `[DEBT]` Opening and scanning 5,000 notes takes about 3.3 s the first time; check what the saved copy saves on a second open. Move scanning into a Web Worker. `src/index.ts`, `web/main.ts`.
- `[DEBT]` `VaultIndex.rebuild()` recomputes every link on each single-file change; update only what changed. Today computes day groups once per sidebar count. The editor scans the whole document to style on each change. The note list is not virtualised. `src/index.ts`, `web/today.ts`, `web/editor.ts`, `web/notes.ts`.
- `[DEBT]` `scope` and `scopeOwn` in `src/projects.ts` still serve one-off calls by scanning every note; fine today. Make file-read concurrency (16) configurable, lower on phones. `src/projects.ts`, `src/index.ts`.
- `[DEBT]` Search is a substring match over every note held in memory; move to a ranked index for very large vaults. Extend the performance tests to 20,000 notes. `src/query.ts`, `test/perf.test.ts`, `scripts/perf.mjs`.
- `[FEATURE]` Sign out for a local folder: the first screen forgets a folder (`forgetHandle`) but there is no menu entry while it is open. `web/handle-store.ts`, `web/main.ts`.
- `[DEBT]` Task-title cleaning (`plainInline` in `src/parse.ts`) strips marks only from inline tasks. A task note's title comes from frontmatter `title:` or its first `#` heading and is shown as written, so `# **Bold** note` still shows its asterisks on a card. `src/parse.ts`.
- `[DEBT]` The line-by-line merge in `src/merge.ts` gives up above about 2,000 changed lines per side (4 million comparisons) and treats lines that touch as a conflict; a note edited in the same paragraph from two places always asks. Fine for notes; revisit if long logs are edited from two devices. `src/merge.ts`.

**Refactors**
- `[REFACTOR]` Split the largest files, one per pull request: `web/hub.ts` (about 1,000 lines; next the filters panel and toolbar, then its `click` switch), `web/main.ts` (about 890), `web/notes.ts` (about 810; next the rendering of the list and Home, and the save and open code), `web/editor.ts` (about 780). Done so far: `notes-state.ts`, `notes-history.ts`, `notes-trash.ts`, `notes-side.ts` (Properties, Contents, Linked from), `notes-click.ts` (the click switch), `hub-views.ts`, `notelist.ts`, `lazy-screens.ts`.
- `[REFACTOR]` One module for "what changed on disk" lines (the note editor still has its own, `diffHtml` in `web/notes.ts`). Per-screen event routing in `web/main.ts` is a long chain of `target.closest` checks: give each screen a `handles(target)`. `web/main.ts`.
- `[REFACTOR]` Replace `innerHTML` string templates with a small render helper that escapes by default (audited: every user value goes through `esc()` today, and `tests/e2e/escaping.spec.ts` guards it). `web/*.ts`.

**Quality, tests and delivery**
- `[DEBT]` Property tests for write-back (random markdown, toggle a task, assert one byte changes); direct tests for `setTaskStatus` transitions; UTF-16 byte-order marks and mixed line endings on read; confirm every newer write feature (tables, journal start, sub-project close, rename person) has a step in `test/storage-contract.test.ts`. `test/`.
- `[DEBT]` Accessibility: a contrast check in both themes and focus handling after dialogs (axe runs on every main screen already). Screenshot comparison tests for the main screens in both themes. `tests/e2e/`.
- `[DEBT]` Lint (ESLint) once typescript-eslint supports TypeScript 7, plus a pre-commit check that runs `npm run format:check`. Generate API docs from the JSDoc (typedoc). Repo root.
- `[DEBT]` Finish the tendfile rename. The repository (now `adambeltz2/tendfile`) and site address are done; The package name, the `tendfile` command (with `plainfile` kept as an alias), the README and the planning mockups are done. Still `plainfile`: the `.plainfile/` folder in every vault (migrate or read both so no history, trash or templates are lost), a template's `plainfile:` frontmatter block, browser storage keys and database names, the service worker cache prefix, `window.__plainfile` (used by tests), and `docs/mockups*.html`. Needs a decision per item. `package.json`, `src/cli.ts`, `src/history.ts`, `src/delete.ts`, `src/templates.ts`, `web/cloud.ts`, `web/handle-store.ts`, `web/index-cache.ts`, `web/sw.js`, `web/main.ts`.
- `[FEATURE]` Release automation: a Pages preview for pull requests (tagging and release notes from `CHANGELOG.md` already run on merge). `.github/workflows/`.
- `[DEBT]` From the review: say in the docs that dates are local-day strings, so a note written in one time zone can read as a different "today" in another. `docs/DESIGN.md`.
- `[FEATURE]` From the review (positioning): repository description and topics, a README that opens with what it is for rather than its history, a landing page above the app (sample vault one click, Open your folder beside it), a 40-second screen recording, and a first-run "now open your own folder" step after the sample tour. Copy is in the review. `README.md`, `web/`.

- `[DEBT]` The Dropbox saved index is still named by service and folder path (for example "Dropbox: /Work"), so two accounts using the same path share one and are never pruned. Key them by account id. `web/index-cache.ts`, `web/cloud.ts`, `web/cloud-onedrive.ts`.
- `[FEATURE]` From the todo.txt and Tasks.org comparison: read bare todo.txt lines (`x 2026-11-29 2026-11-20 text`, `(A) text` with no checkbox) in `.txt` or `todo.txt` files; check `rec:+1w` (strict, from the due date) against `rec:1w` (from the completion date); a project-level default tag or priority for new tasks (a folder rule); a Reschedule action for a start date; show start dates on Calendar and Timeline. `src/parse.ts`, `src/recur.ts`, `src/config.ts`.
- `[DEBT]` `@` means a person here but a context (`@home`) in todo.txt, so an imported todo.txt file fills People with places. Decide whether to treat known context words differently. `src/parse.ts`, `src/people.ts`.
- `[FEATURE]` To discuss: an inline task (a `- [ ]` line in a note) carries little context compared with a task note: no project of its own, people or tags beyond the line, nothing about the heading, meeting or note it sits in. Ideas to weigh: inherit the note's `project:`, `people:` and tags (read, not written); show the note title and the heading above the line in lists and in the task pane; show the surrounding lines; the split task pane opens the whole note at the line. `src/parse.ts`, `src/index.ts`, `web/tasks.ts`.
- `[FEATURE]` Inside a project, the table has no quick-add row (only All tasks does), because a line typed there is filed in the Inbox unless it names `+project`. Make the row in a project file the task in that project. `web/hub.ts`, `web/today.ts`.
- `[REFACTOR]` The in-app change log is the whole `CHANGELOG.md` (about 130 KB and growing by about 3 KB a release). It loads only when "What is new" opens, but the service worker also stores it for offline use on every release. Ship only the newest 20 or so versions in the app and link to GitHub for the rest. `scripts/build.mjs`, `web/changelog.ts`.
- `[DEBT]` The `yaml` library is the second-largest piece of the first-load code (about 95 KB minified) and is needed for every scan. A smaller reader for the frontmatter shapes seen in practice, falling back to `yaml` only for unusual ones, would cut it, but tolerant reading is load-bearing, so it needs a large corpus of real frontmatter to test against. `src/parse.ts`.
- `[REFACTOR]` On a 5,000-note folder with the CPU slowed 4 times, People and Topics take about 0.5 to 0.6 s to open (People draws about 7,400 elements), against about 0.15 s for Home and Notes. Nothing is pathological, but People could draw a first page and add rows on scroll, as the Notes list does. Measure with `PROFILE=People node scripts/perf.mjs 5000 4 --screens`. `web/people.ts`.
- `[DEBT]` Dropbox speed, what is left after 2.71.2 to 2.71.4. (1) Open a note and every guarded edit do a stat and then a read (2 requests); a Dropbox download returns the file's metadata in its `dropbox-api-result` header, so one request could give both. (2) On Tasks, after a tick the details panel (`loadContext`) and the split editor (`loadNote`, `checkExternal`) each fetch the file again, about 3 more requests; reuse the text just written. (3) The first open with no saved copy downloads every note (16 at a time); `files/download_zip` plus a small unzip would replace that, but needs hand-written unzip code (no new dependency). `src/dropbox-storage.ts`, `web/store.ts`, `web/notes.ts`.
- `[REFACTOR]` Metadata over folders, step 2 (see `docs/DESIGN.md`, "Metadata over folders, and tending"): make `type:`, `status:` and `project:` decide kind, task files and project membership; make the Inbox the list of untended notes; stop "Keep as a note" moving files; stop "same folder" counting as related; add a Vault health fix and a bulk Tend action that write the metadata for a chosen set of notes (a folder as the selector); add the acceptance test as a browser spec. Needs a version bump and CHANGELOG. `src/note-kind.ts`, `src/meetings.ts`, `src/parse.ts`, `src/fields.ts`, `src/home.ts`, `src/inbox.ts`, `src/projects.ts`, `src/related.ts`, `src/templates.ts`, `web/inbox.ts`.
- `[FEATURE]` Folder navigation on the left of Notes, decided: one tree of folders and notes, empty folders are real (`createFolder` in the storage contract and every adapter), dot folders hidden and everything else shown, a drag only opens the move preview. Order of work is in `docs/DESIGN.md` ("Order of work"); it follows the metadata change so a move never changes what a note is. Mockup: `docs/mockups-folders.html`. `src/storage.ts`, `web/notes.ts`, `web/move.ts`, `src/move.ts`, `src/folder-move.ts`.
- `[FEATURE]` Theme options beyond black, white and grey: the owner wants to reconsider the strict no-colour rule (CLAUDE.md section 5.4, Colors) after the metadata and folder work. Decide first: does colour carry meaning (overdue, done, untended) or is it only decoration; one new look or a choice of themes; does the greyscale stay as one theme. Groundwork exists: every colour, shadow and corner is a token at the top of `web/app.css` and `test/tokens.test.ts` fails on a raw colour elsewhere, so a theme is a second token set and the Light | Dark | Auto control becomes a theme choice. Until decided, the rule stands. `web/app.css`, `web/main.ts`, `test/tokens.test.ts`, `CLAUDE.md`.

## 4. Principle from use
Folders, `status` and `active` can be changed at any time in any editor. The app reads them as they are and never assumes a location or an archive means a task is finished: an open task shows wherever it lives. Apply this to every new view and filter: decide by the task's own state, not by where its file sits.
- [FEATURE] An "Untended" chip in a note's header (with one-click type choices) so a note opened from anywhere shows it still needs tending. Affected: `web/notes.ts`, `src/note-kind.ts`.
- [DEBT] Link by folder path (`[[projects/site]]`) does not resolve to that folder's `index.md`; only `[[site]]` (its folder name as title) does. Affected: `src/index.ts` link resolution.
- [FEATURE] A folder's ⋯ menu in the Notes tree, with "Tend N untended here…" (from `docs/mockups-folders.html`). Affected: `web/folder-tree.ts`, `src/tend.ts`.
- [FEATURE] A phone sheet for folders (jump to a folder, then back to the list). Today the full-screen phone list is the tree, so this is only needed if the tree gets long. Affected: `web/folder-tree.ts`, `web/app.css`.
- [DEBT] The folder icon in the tree and the project icon look alike at 14px. Compare them on a phone and make one clearly different (shape, not colour). Affected: `web/folder-tree.ts`, `web/kind-icon.ts`.
- [FEATURE] Folder tree: drop a note on a "Top level" target to move it out of every folder (today use Move to… and pick the top level); remove or rename an empty folder; Undo for New folder (the storage contract has no delete-folder yet). Affected: `web/folder-tree.ts`, `src/storage.ts`, `src/folder-move.ts`.
- [FEATURE] Folder tree: drag a whole folder onto another (needs `src/folder-move.ts` wired to a preview). Affected: `web/folder-tree.ts`, `src/folder-move.ts`.
- `[FEATURE]` Folder rename follow-ups: Undo for a rename is the snackbar only (a reload loses it); a folder row ⋯ menu with more actions (Tend N untended here…, New folder inside); a case-only rename (Misc to misc) is refused because a case-insensitive file system cannot do it in one step, so it could be done through a temporary name. `web/folder-rename.ts`, `src/folder-move.ts`.
- `[FEATURE]` Alt+Left/Right and a ‹ › pair in the note header for stepping through opened notes (the browser Back button already does this since 2.102.0). The Recently opened list (`src/recent-opened.ts`, `web/opened.ts`) is the data. `web/notes.ts`, `web/main.ts`.
- `[REFACTOR]` Three near-identical "how long ago" helpers: `ago` in `web/hub.ts`, `ago` in `web/people.ts` and `openedAgo` in `src/recent-opened.ts`. Merge them into one in `src/`. Affected: `web/hub.ts`, `web/people.ts`, `src/recent-opened.ts`.
- `[FEATURE]` Search: when nothing matches, offer "Did you mean…" using the vocabulary the spell check already has (a typo such as `Dayly PMO` or `Hérff` finds nothing today). Affected: `src/query.ts`, `web/search.ts`, `src/vocabulary.ts`.
- `[DEBT]` Search reads a note's frontmatter as text, so a word such as `type` or `meeting` matches every note that has that key. Decide whether to search values but not keys; the same text is the snippet fallback (it can show a `title:` line). Affected: `src/query.ts` (`noteHay`, `snippet`), `src/parse.ts`.
- `[DEBT]` The Go to… box gets text hits in the order they are found (no ranking), because `search` stops early when given a limit. Rank a bounded number, or share the ranking with the box's own note ranking. Affected: `src/query.ts`, `web/palette.ts`.
- `[FEATURE]` pCloud (WebDAV) as a cloud adapter behind `VaultStorage`, which would give Safari, iPhone and Firefox a way in without Dropbox. Findings so far (pCloud help article and a browser login test, no code): US server `https://webdav.pcloud.com`, EU server `https://ewebdav.pcloud.com`; the username is the account email and the password is the real account password (no app password is mentioned); the server answers HTTP Basic and looks like Apache's WebDAV; a new browser or device sends a "New login attempt" email that must be approved within 3 minutes, even with 2FA off; the Crypto Folder is not reachable; pCloud advises WebDAV for small transfers only. Still unknown, and needed before any code: whether the server allows browser requests (CORS with the `Authorization` header and the WebDAV methods), whether `ETag` is readable by the page, and whether `If-Match` returns 412 on a stale write (the write guard). Test script: a console script that runs PROPFIND, MKCOL, PUT, GET, MOVE, DELETE and the `If-Match` / `If-None-Match` checks in a throwaway folder (recorded in the conversation, not in the repo). Must pass `test/storage-contract.test.ts`, keep credentials only in the browser, and never store the password without a clear warning. Affected: new `web/cloud-webdav.ts`, `web/cloud.ts`, `test/storage-contract.test.ts`.
- `[FEATURE]` Addresses for more than notes: a person (`#/person/<key>`), a screen, a project and a search, so Back and a reload return to those as well. Notes are done (2.102.0). A Dropbox sign-in drops the address, because the sign-in comes back to the page without it (`web/cloud.ts`). Affected: `web/note-address.ts`, `web/main.ts`, `web/cloud.ts`.
- `[FEATURE]` On the card for an `@name` with no person note, offer "Same as Ken Moore: add the alias ken" when exactly one person note's name starts with it, written to that note's `aliases:` through the guarded write path. Today `@ken` and `@ken-moore` count as two people. Affected: `web/person-card.ts`, `src/people.ts`, `src/frontmatter.ts`.
- `[DEBT]` `npm run e2e:quick` (used by `scripts/ship.sh`) runs only the specs that changed, because Playwright cannot tell which spec a change in `src/` or `web/` affects, so a source-only change gets no local browser run and relies on CI. Map the changed source folders or files to the specs that cover them (for example `web/people*.ts` to `people*.spec.ts`), or run a fixed smoke set with it. `scripts/ship.sh`, `package.json`.
- `[DEBT]` The slowest browser specs are inherent waits (autosave, a slowed folder read in `loading.spec.ts`, `note-status-jump.spec.ts` stepping through six widths); shorten them only with a test hook for the save delay. `notes-nav.spec.ts` and `projects.spec.ts` (about 45 s each of the 580 s of test time) were checked on 2.106.0: 89 tests, median 0.77 s, slowest 4.3 s, and the slow ones are the autosave wait, not opening a folder. A shared folder would save almost nothing and tests would leak state into each other, so it is not worth doing; the test hook for the save delay is the real lever.

- `[FEATURE]` `repeat:` on a checkbox line is still plain text in the editor, while `due:`, `status:`, `created:`, `start:` and `waiting:` are chips. Draw it as one too. `web/editor.ts`.

- `[BUG]` A click directly under a table that sits right above a code block still lands inside the code block unless "+ Add a line below" is used first (the table has no line of its own to receive it). `web/table-widget.ts`, `web/editor.ts`.
- `[FEATURE]` Quick add to the journal can still make today's journal silently (`journalForToday`), without the roll-over question the Start today's journal button asks. Decide whether it should ask too. Affected: `src/inline-capture.ts`, `web/store.ts`, `web/rollover.ts`.
- `[FEATURE]` Tags: a tag with a slash is its own tag, so renaming `a` leaves `a/b`; offer "also rename the tags under it" with the new names previewed. Affected: `src/tag-manager.ts`, `web/tags.ts`.
- `[FEATURE]` Hover preview and link preview have no touch equivalent (a long-press on a link could show it). Affected: `web/editor.ts`.
- `[FEATURE]` Fold all / Unfold all headings (a command in ⋯ More and Go to…), and fold levels (fold everything below ##). Affected: `web/heading-fold.ts`, `web/menu.ts`, `web/palette.ts`.
- `[DEBT]` Heading fold memory (`plainfile.folds`, by note path) is lost when a note is renamed or moved, and is not shared between devices. Affected: `web/notes.ts`.
- `[FEATURE]` Vault health does not check that the heading in `[[Note#Heading]]` still exists in the note (a renamed heading leaves a link that opens the note at the top). Affected: `src/health.ts`, `src/heading-link.ts`.
- `[FEATURE]` Snippets: built-in blanks such as `{{date}}` and `{{cursor}}` (today, where to leave the cursor), and a blank used twice filled in once (needs the editor to allow several cursors, which would change Ctrl-click). Affected: `src/snippets.ts`, `web/editor.ts`.
