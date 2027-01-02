# Changelog

All notable changes to this project are documented here. Versions follow
`MAJOR.MINOR.PATCH`. The version in `package.json` is bumped on every
deploy-intended change, together with an entry here.

## [2.159.0] - 2026-12-31

### Added
- **A task note follows its title.** Retitling a task note, in the task's Rename box or in the title above the note, now renames its file to match and rewrites the checkbox line (and any other link) that points at it, so the title, the file name and the link text keep saying the same thing. The readout shows the file name and each link line before and after. A note whose file was named on purpose keeps its name, and a name already taken gets the next free number.

### Fixed
- Anything that writes to the open note (renaming it, ticking a task in it, and so on) now waits for a save that is already under way before it starts. Before, it could carry on while the editor's save was still being written, and the write that followed was refused as "changed on disk since it was read".

## [2.158.3] - 2026-12-31

### Fixed
- Renaming a project note (in the app, or outside it and fixed from the banner) no longer leaves its tasks and notes behind. They say `project: <the old name>`, which stopped matching. The project now keeps its old name as an `aliases:` value (shown in the rename preview and readout), so everything stays in it and nothing else is edited. `[[old name]]` links keep working too.

## [2.158.2] - 2026-12-31

### Changed
- The quick add row no longer has a **Save it as** menu. It is the line box and **Add**, so there is more room to type, especially on a phone. Every quick add makes a task note, as it did by default. The choice to add one checkbox line to today's journal or a project's note is gone from the screen (the lines already written are unaffected).

## [2.158.1] - 2026-12-31

### Fixed
- The title above a note now follows the `title:` line when you edit it in the note's properties. It used to keep showing the old title until the note was opened again, so the header and the `title:` line could disagree.

## [2.158.0] - 2026-12-31

### Changed
- **A new project's note is named after its folder** (`projects/new-vehicle-purchase/new-vehicle-purchase.md`) instead of `index.md`, so projects no longer all share one file name. Projects made with `index.md` keep working unchanged, and both kinds are treated as their folder's own note when moving a project folder, in Delete's project warning and in Vault health.

## [2.157.0] - 2026-12-31

### Added
- **Settings** (⋯ menu): the week start (Monday or Sunday, used by the Calendar) and the autosave pause are kept in the folder's `.tendfile/config.md`, each change shown as the line that changed, with Undo; the width of text is kept on the device.
- A folder with no notes shows a **first-run card** on Home: choose the week start, add a Welcome note or start empty. Nothing is written until a button is pressed.

## [2.156.0] - 2026-12-31

### Added
- **Vault health** has five more checks: **Unreadable frontmatter** (with a one-click fix for a missing space after a colon, one note or all), **Empty notes**, **Same content**, **Mixed line endings** and **Old open tasks** (added over 90 days ago). They are worked out only while the screen is open and are not in the badge count.
- **Missing images** has **Fix all … pictures that have moved**: every line is shown first, each write is guarded, and a line that changed since is skipped.

## [2.155.0] - 2026-12-31

### Added
- **Templates** screen (⋯ menu, and a link under the New menu): every built-in and file template with its folder, questions and source; New template…, Edit… (the template's markdown with a live check that it still reads as one), Customize… (write a built-in out as a file that replaces it), Delete… (with a second click), and Use. Saves and deletes show the lines that changed and have Undo; a save of something that is not a template, or of a file changed elsewhere, writes nothing. Files in the templates folder that are not templates are listed.
- A template file can say `hidden: true` (kept out of the New menu, as the built-in project-only templates are).

## [2.154.0] - 2026-12-31

### Added
- **Save as template…** in a note's More menu makes a template from the note (its fields and text, with the title and date asked for each time). You name it and choose the folder; it never writes over another template, and it shows under New at once.
- **More template variables:** `{date-1d}`, `{datetime}`, `{weekdayshort}`, `{monthshort}`, `{weekstart}` and `{weekend}` (which take `+Nd` and `-Nd`).

### Fixed
- A date variable such as `{weekday}` or `{year}` in a template that declared no questions of its own was asked for as if it were one.

## [2.153.0] - 2026-12-31

### Added
- **Same person, two names.** A person with no profile whose name is the first or last word of exactly one person note (`@ken` and Ken Moore) shows "Same as Ken Moore? Add the alias ken" on their card and page. One click adds the alias to that note's `aliases:` (one line, shown before and after, with Undo) and the two become one person. Ambiguous short names are not suggested.

## [2.152.0] - 2026-12-31

### Added
- **Renaming a tag takes the tags under it along.** Renaming `work` to `job` offers to rename `work/q1` to `job/q1` and `work/q1/plan` to `job/q1/plan` too (ticked by default; untick to rename only `work`). The preview lists every line first and Undo restores every byte.

## [2.151.0] - 2026-12-31

### Added
- **Set aside or trash unused attachments.** In Vault health, an unused picture or file can be moved to `_unused/` (keeping its path) or to the trash, one at a time or all at once. Each is checked at the moment of the click, the readout names the before and after path, Undo puts it back, and no note is edited. A file set aside is not listed as unused again.
- **An Attachments grid** in Vault health: every picture and file with a thumbnail, the note that uses it, and All, Used, Unused and Set aside filters.

### Fixed
- A picture or other file restored from the trash comes back byte for byte (the restore used to read every file as text).

## [2.150.0] - 2026-12-31

### Added
- **Move several notes at once.** Ctrl or Cmd+click notes in the folder tree (or press X) to pick them, then Move… or drag any one of them onto a folder. One preview shows which notes go where, how many links change, and which stay put and why; nothing is written until you confirm, and Undo moves each back.
- **Drag a folder onto another folder** to move it, with the same preview as Rename folder, links rewritten and Undo. A folder cannot go into itself or onto a folder of the same name.
- **A Top level target** appears at the foot of the tree while you drag, for taking a note or folder out of its folder.

## [2.149.0] - 2026-12-31

### Added
- **Long-press preview on a touch screen.** Resting a finger on a `[[link]]` or `[text](note.md)` link for half a second shows the same preview as hovering with a mouse. It stays after you lift the finger (and does not open the link); the next touch, a scroll or an edit puts it away. A short tap still opens the link.

## [2.148.0] - 2026-12-31

### Added
- **A repeat rule is a chip in the editor.** On a task line, `rec:1w`, `rec:+1m` and `🔁 every 2 weeks` get a chip with a ↻ in front and the rule in words as its tooltip. The text is untouched.

## [2.147.0] - 2026-12-31

### Added
- **Step back and forward through the notes you opened.** **‹** and **›** above the note, and Alt+Left and Alt+Right, open the note you came from and go forward again. The trail (up to 50 notes, in memory only) drops what was ahead when you open a note part way back, skips notes that are gone and follows renames and moves. New `src/note-trail.ts`.

## [2.146.0] - 2026-12-31

### Added
- **Fold all, Unfold all and fold a level.** Ctrl+Alt+[ folds every heading that has text under it and Ctrl+Alt+] opens them all; both are in the note's ⋯ More menu, and Go to… adds Fold headings at level 1, 2 and 3 (only the headings of that level, to see the outline one level down). A cursor left in text that gets folded moves to the end of its heading. Nothing is written to the note.

## [2.145.0] - 2026-12-31

### Added
- **The installed app's icon shows the overdue count.** Uses the Badging API (Chrome and Edge on desktop, Android); nothing is asked of you. It is the same count as Overdue on Today, follows ticking and edits, and clears at zero. Not set for the sample vault.
- **Daily reminder** (⋯ menu, off until you turn it on): asks the browser for permission, then once a day, while the app is open in the background, says what is overdue and due today. Tapping it brings the app forward. It only works while the app is open. New `src/reminder.ts` (`dayCounts`, `reminderText`) and `web/badge.ts`.
- A short message in the readout can now carry its own heading (it used to say "Not saved" for everything).

## [2.144.0] - 2026-12-31

### Added
- **Pop out Tasks.** **Pop out this view** in the Tasks View menu, and **Pop out Tasks** in the ⋯ menu and the phone's More sheet, open a small second window of the app (`?popout=1`) with no header or footer: quick add, **Overdue**, **Today**, **Waiting on** by person, and **This week**. Ticking a task writes the file at once; clicking a title opens the note in the main window (or in a window of its own when none is open). The window opens again at the size and place you left it.
- **Windows keep each other up to date.** Every write is announced on a browser `BroadcastChannel` (the paths of the visible notes it touched, never their text) and the other window reads just those notes again, so a tick in one shows in the other within a moment. Writes are still guarded by the file's modified time. New `web/sync.ts` (`announcing`, `collect`) and `web/popout.ts`.

## [2.143.0] - 2026-12-31

### Added
- **Waiting on… in a task's details.** It asks who and sets `status:waiting`, the day it began and `@name` in one guarded write (a checkbox line gets `status:waiting waiting:<day> @name`; a task note gets `status`, `waiting` and `people`). A waiting task shows who and since when, with **No longer waiting** to take it back. New `waitOn` in `src/home.ts` and a `waiting` bulk action.
- **Follow up.** On a waiting task, `due:` is the day to follow up: Reschedule is renamed Follow up, and rows and cards say "follow up" before the date.
- **Home's Waiting on is grouped by person**, the longest wait first, tasks that name nobody last, each with days waited and its follow-up day. The cheat sheet says what `@dana` means on a waiting task.

## [2.142.0] - 2026-12-31

### Added
- **Back up this folder.** In the ⋯ menu (and the More sheet on a phone): one zip of every visible file in the folder, downloaded to your Downloads folder, with the file count and size shown when it is done. It only reads. Files are stored exactly as they are, with their folders and dates; a file that cannot be read is listed. The hidden `.tendfile/` folder is not included, and a folder over 1 GB is refused with an explanation. New `src/zip.ts` (a small zip writer, no dependency, checked against Python's and `unzip`'s readers) and `web/backup.ts`.

## [2.141.0] - 2026-12-31

### Added
- **Project health on each card.** Under a project's preview, a strip shows how many tasks are overdue, how many were closed in the last 14 days, and how many days the project's own note has been quiet. It is worked out only when the Projects screen is open and is left off inactive projects. New `projectHealth` in `src/projects.ts`.

## [2.140.2] - 2026-12-31

### Fixed
- A picture on its own line no longer has an empty row above and below it. Those rows were part of the picture's line, so the cursor seemed to sit one row away from the picture, and clicking or arrowing into that row opened the picture's `![](…)` markdown instead of going where you meant. The line is now exactly as tall as the picture (plus its small margin); the markdown is still one click or arrow key away.

## [2.140.1] - 2026-12-31

### Fixed
- A click just under a table that a code block (or any line) follows with nothing between now makes room and puts the cursor below the table, as "Add a line below" does, instead of landing inside the code block and opening it. A blank line below only gets the cursor; a cell being edited is saved first; a click well inside the code block still goes into it.

## [2.140.0] - 2026-12-31

### Changed
- **The app's folder in a vault is now `.tendfile/`** (it was `.plainfile/`). History, trash and templates move across automatically from a vault written by an earlier release: a note's history the first time it is looked at, the trash and templates when they are first read, and a quiet sweep of every note's history when the vault is opened (once per device). Each file is copied byte for byte before the old one is removed; a file that cannot be moved stays where it is and is tried again; two different files with the same name are both kept. Notes are never touched, and a vault with no old folder gets no new one. A template's `plainfile:` settings block still works beside the new `tendfile:`. The browser storage keys and the `window.__plainfile` test hook keep their old names for now, because renaming them could sign you out of Dropbox or make the browser forget your folder (see `BACKLOG.md`). New `src/app-data.ts`.

## [2.139.0] - 2026-12-30

### Added
- **Tags in the Properties panel.** A note's Properties now has a **tags** row like people and projects: a chip for each tag (click to search it, × to remove it) and an **Add a tag** box with type-ahead from the tags that already exist. Before, tags showed only as read-only chips, and only if the note already had a `tags:` line, so a note like a snippet had no way to add one. It writes only the `tags:` line.

## [2.138.0] - 2026-12-30

### Changed
- **The Daily journal template has a bullet under each section.** A new day is `## Priorities`, `## Tasks`, `## Notes` and `## End of day`, each followed by an empty `- ` bullet, with the cursor in the first. Journal days already written are not touched. The first task added to a day fills in the empty bullet under Tasks (as it already did for an empty checkbox), so no empty bullet is left above it.

## [2.137.1] - 2026-12-30

### Fixed
- **Renaming a note nothing links to no longer asks about links.** The Rename screen showed "0 links will update", an alias question and "Rename and update 0 links" even when no note linked to the one being renamed. With no links, the link step is skipped: just the name and a **Rename** button, and the note's file is not touched beyond the rename (no `aliases:` line is added, which kept an old name alive for links that do not exist). A note with links is unchanged.

## [2.137.0] - 2026-12-29

### Added
- **Rename or merge a tag from its card.** The card that opens when you click a `#tag` in a note has a **Rename or merge…** button. It opens the Tags screen with that rename already started: type the new name (an existing tag merges them), see every line that would change, press Change, and Undo puts every byte back. The same guarded path as the Tags screen; nothing new is written by the card itself.

## [2.136.1] - 2026-12-29

### Changed
- **Speed check on 5,000 notes.** Measured this session's features (grouped backlinks, unlinked mentions, topic context, grouping by project, heading-link health) on a 5,000-note vault: each takes under 60 ms, and every screen opens in under 600 ms with the CPU slowed 4x, so nothing needed changing. They are now part of the speed budgets in `test/perf.test.ts`, and `scripts/perf.mjs` works again (it still looked for Topics in the ⋯ menu and for an old search box).

## [2.136.0] - 2026-12-29

### Added
- **Stale tasks are marked.** An open task that has been open for 30 days or more (counted from its created date) has its age drawn with a dashed edge and italic, with "Open for N days, since <date>" in its tooltip; the compact table now shows that marker beside the due date too (it showed only the late marker before). Late tasks keep their late marker; done and undated tasks show nothing. New `staleDays` in `src/hub.ts`.

## [2.135.0] - 2026-12-29

### Added
- **Type /snippet to see only the snippets.** After a slash, `/snip` (three letters or more of the word) or `/snippet` lists just the snippets, each as `/snippet-name`, instead of mixing them with the commands; keep typing to narrow (`/snippet-stand`). A bare `/` and `/name` work as before.

## [2.134.0] - 2026-12-29

### Added
- **A bookmark list in the header.** A bookmark icon beside Search and Calendar (wide screens) opens every pinned note, then the searches pinned to Home, from any screen; one click opens or runs it. It closes on Escape, a click elsewhere, or after choosing, and never shows together with the ⋯ menu. With nothing pinned it says how to pin. Nothing is stored for it: it reads the notes' `pinned: true` lines and the saved-search list.

## [2.133.0] - 2026-12-29

### Added
- **Snippets fill in the date and time.** `{{date}}`, `{{date+7d}}`, `{{time}}`, `{{weekday}}`, `{{week}}`, `{{month}}`, `{{year}}`, `{{day}}` and `{{datelong}}` in a snippet are worked out when it is inserted, instead of being blanks to type over; any other `{{name}}` is still a blank. New `fillDateVariables` in `src/templates.ts`.

## [2.132.0] - 2026-12-29

### Changed
- **The Links tab groups "linked from" by what each note is.** The notes that link to the open note now sit under Meetings, Journal, Tasks, Projects, Topics, People and Notes (untended notes last), each with a count, instead of one long list. The group is read from the note's `type`, never its folder, so moving a note changes nothing. When all the linking notes are of one kind the list stays plain. New `src/backlink-groups.ts`.

## [2.131.0] - 2026-12-29

### Added
- **Vault health lists a heading link whose heading is gone.** `[[Plan#Risks]]` where Plan no longer has a "Risks" heading (it was renamed or removed) now shows under Broken links, with the closest heading when there is one (**Link to “Risk log”**), which edits only the heading in the link and keeps its alias. Links to a block (`#^id`) are left alone. The count in the ⋯ menu includes them. A wiki link now keeps its `#heading` as `heading` on the parsed link (the target is still only the note).

## [2.130.0] - 2026-12-29

### Added
- **Add a column to the left, and move a column.** The table toolbar gains **← + Column** (a blank column before the one you are in) and **← Move** / **Move →** (the column changes places with its neighbour; its header, alignment and every cell go with it). Only the table's own lines are rewritten, and Undo puts it back. New `moveCol` in `src/tables.ts`.

## [2.129.0] - 2026-12-29

### Changed
- **A link collects a task into a topic, like a tag.** On a topic's Context tab, open actions now also include a task line that links to the topic (`- [ ] Confirm the view [[Data migration]]`) in any note, a task note whose text links to the topic, and a `- [ ] [[Task]]` line written inside the topic note. Before, only tags and tasks nested under a link in a meeting collected. A task still lives on one line and shows under its project (`+name`, `project:`) and under the topic at once.

## [2.128.1] - 2026-12-29

### Fixed
- **A click follows a link only when it lands on the link.** Clicking anywhere in a row whose line ended with a link (the empty space to its right, or the padding to its left) opened that link, so you could not click behind it to see the raw `[[…]]`. The click now has to fall on the link text; the empty space places the caret on the line instead, which shows the raw link. Clicking the link itself, including its first and last letters, still opens the note.

## [2.128.0] - 2026-12-29

### Changed
- **A topic's open actions are grouped by project.** A topic cuts across projects, so on its Context tab the open actions now sit under the project each belongs to (in project order, soonest due first inside), with the tasks in no project last; the project's name opens its dashboard. A task in two projects shows under both. Where no task is in a project it stays one plain list. Nothing moves or is written. New `src/topic-projects.ts` and `byProject` on the topic context, with tests.

## [2.127.1] - 2026-12-29

### Changed
- **Topics is in the header.** Topics moved from the ⋯ menu to a tab of its own between Projects and Notes, so the header has six places. On a phone the bottom bar is unchanged and Topics stays under More.

## [2.127.0] - 2026-12-29

### Added
- **Click a #tag.** A `#tag` in a note was only a label. Clicking it now opens a small card with the number of open tasks and notes that carry it, the topic that claims it (if any), and the ways to where it is all listed: **Open tasks** (the Tasks screen filtered to the tag), **Open the topic**, and **Search #tag**. Nothing is written; Esc closes it. The card machinery of the `@name` card is shared (`showCard` in `web/person-card.ts`). New `web/tag-card.ts` and `tests/e2e/tag-card.spec.ts`.

## [2.126.1] - 2026-12-29

### Changed
- **Daily journal template.** A new journal now has the sections Priorities, Tasks, Notes and End of day, in that order, with the cursor under Priorities (it used to start with Tasks and an empty checkbox). Tasks added to the journal still go under Tasks. Journals you already have are not touched, and a Daily journal template of your own in `.plainfile/templates/` still wins.

## [2.126.0] - 2026-12-29

### Changed
- **Next meeting asks for the name.** The dialog has a Name field, which is the new meeting's title and its file name, so a series needs no rename afterwards. It starts as the series title, and when that title begins with a day (`2026.12.17 - Herff Jones Daily PMO`) the day is moved to the new date in the same style. It follows the date until you type over it. A name that starts with a day is the file name as it stands, instead of getting the date put in front a second time (which made `2026-12-28 2026.12.17 - Herff Jones Daily PMO`). `nextMeetingName` and `startsWithDate` in `src/meetings.ts`, with tests.

## [2.125.1] - 2026-12-29

### Fixed
- **Rename with a name that is already taken.** The Rename screen showed only a grey line ("… already exists") and no buttons, which looked like a broken screen. It now says which note has the name and offers **Use “name 2”** (the nearest free name) and **Open the note that has this name**. Nothing is ever renamed over an existing note. New `renameClash` in `src/rename.ts`, with tests.

## [2.125.0] - 2026-12-29

### Added
- **Snippets.** A note with `type: snippet` (any folder; New > Snippet makes one) is text you type often. Typing `/` at the start of a line lists the snippets above the commands, named by their titles in lower case with hyphens; Enter inserts the text under the front matter at the cursor as one edit (Undo takes it back whole). A `{{word}}` is a blank: the word shows selected, type over it, Tab moves to the next. `snippet` is offered as a `type:` value. The slash menu now matches names with digits and hyphens. New `src/snippets.ts`, `test/snippets.test.ts`, `tests/e2e/snippets.spec.ts`.

## [2.124.0] - 2026-12-29

### Added
- **Mentioned, not linked.** The Links tab of a note now lists other notes that say its title or an alias in plain words without a link, with the line and the words marked. **Make it a link** rewrites only those words on that line (`[[words]]`, or `[[file-name|words]]` when they would find another note), shows the exact before and after lines and has Undo. Links, code, comments, web addresses, front matter and longer words are not mentions. Worked out only while the tab is open. New `src/mentions.ts`, `web/mentions.ts`, `test/mentions.test.ts`, a step in `test/storage-contract.test.ts`, `tests/e2e/mentions.spec.ts` and a case in `tests/e2e/clicks.spec.ts`.

## [2.123.0] - 2026-12-29

### Added
- **Links to a heading.** `[[Note#Heading]]` and `[text](note.md#Heading)` now do something with the heading: typing `[[Note#` offers that note's headings, clicking opens the note at that heading, `[[#Heading]]` goes to a heading of the open note, and the hover preview shows that section (titled `Note › Heading`) instead of the top of the note, or says the heading is not there. Matching ignores case and marks, and also accepts the address form (`open-questions`). New `src/heading-link.ts`, `sectionExcerpt` in `src/link-preview.ts`, `linkAt` returns the heading, `test/heading-link.test.ts` and `tests/e2e/heading-links.spec.ts`.

## [2.122.1] - 2026-12-29

### Fixed
- **Pasting an address over selected words is now governed by tendfile's own rule.** The editor's built-in version made the link whatever you did. Now Ctrl/Cmd+Shift+V pastes the address as plain text, and nothing is linked when the selection already holds brackets, the address has a bracket that does not close, or the cursor is in front matter or a code block. New `src/paste-link.ts`, `test/paste-link.test.ts` and `tests/e2e/paste-link.spec.ts` (this had no test before).

## [2.122.0] - 2026-12-29

### Added
- **Download CSV under every table.** Beside Copy and Copy as SQL: a `table.csv` with the header first, CRLF line ends and a byte order mark so Excel reads accents; marks are taken off the cells and a cell that starts like a formula is kept as text. Nothing is written to the note or the folder. `toCsv` in `src/table-export.ts`.

## [2.121.0] - 2026-12-28

### Added
- **Pinned searches on Home.** On Search, **Pin to Home** keeps the query as a row on Home's new **Saved searches** card, with how many notes and tasks it finds now. Press a row to run it, ↑ ↓ to reorder, ✕ to unpin. Up to eight, kept on this device for the folder or service (only the query text; the count is worked out from your notes, and cached until they change). New `src/saved-searches.ts`, `web/saved-searches.ts`, `test/saved-searches.test.ts` and `tests/e2e/pinned-searches.spec.ts`.

## [2.120.0] - 2026-12-28

### Added
- **Fold headings.** An arrow at the right end of each heading that has text under it hides its section behind one line ("12 lines hidden"). The section runs to the next heading of the same or a higher level and includes tables and code blocks. Ctrl+Shift+[ and Ctrl+Shift+] fold and open the section at the cursor. Nothing is written to the note; which headings are folded is remembered on this device by the heading's level and words. A cursor that lands in a hidden section (an arrow key, Find) opens it, and X-ray shows everything. New `src/fold.ts`, `web/heading-fold.ts`, `test/fold.test.ts` and `tests/e2e/fold-headings.spec.ts`.

## [2.119.0] - 2026-12-28

### Added
- **Sort a table by a column.** **Sort A–Z** and **Sort Z–A** in the table toolbar order the rows by the column of the cell you are in. Numbers sort as numbers, text ignores case and marks (with numbers inside text in order), empty cells come last, ties keep their order, and every row keeps its own text; only the order of the lines changes. Undo puts it back. New `sortRows` in `src/tables.ts`, `test/table-sort.test.ts` and `tests/e2e/table-sort.spec.ts`.

### Fixed
- **Undo while a table cell is open could write the old text back.** If the note changed under the open cell (Undo, or a sort), the cell's box still held its old text and saved it over the new row on the next write. The box now follows the note when you have not typed in it.

## [2.118.0] - 2026-12-28

### Added
- **Copy a table out.** Under every table: **Copy** (tab-separated text for Excel, Sheets or a ticket, with bold, links and other marks taken off) and **Copy as SQL** (a `-- column names` comment and a `VALUES` list: numbers bare, text quoted with `'` doubled, empty cells `NULL`). The note is not touched. New `src/table-export.ts`, `web/clip.ts` (the clipboard helper the code block Copy button now shares), unit tests and `tests/e2e/table-copy-out.spec.ts`.

## [2.117.1] - 2026-12-28

### Fixed
- **Rolling tasks over now shows what changed on disk.** The 2.115.0 notes said the readout shows the lines added and removed, but after Move or Copy the new journal opened with only a one-line status. It now opens on its History tab with the readout at the top: the lines added to the new journal and, for Move, the lines taken out of the earlier one. Move also keeps every line ending exactly as it was, even in a file that mixes `\n` and `\r\n`.
- **The note paths in the Tags preview and in the result after a change open the note when clicked.** `tests/e2e/clicks.spec.ts` has a case for it.
- The cheat sheet now covers paste as table, code block Copy and colours, rolling tasks over and the link preview.

## [2.117.0] - 2026-12-28

### Added
- **Hover preview on note links.** Pointing at a `[[link]]` or a `[text](note.md)` link and pausing shows the note's title, where it is and its first lines (without front matter or a heading that repeats the title; up to 8 lines, with … when there is more). A link to a note that does not exist says so, and a name that matches several notes lists them. The note is read only when you hover and kept until it changes; nothing is written. New `src/link-preview.ts`, unit tests and `tests/e2e/link-preview.spec.ts`.

## [2.116.0] - 2026-12-28

### Added
- **Tags screen (under ⋯).** Every tag with how many notes use it, a filter, sorting, and a Used once view. **Rename or merge…** changes a tag everywhere it is written (the `tags:` list in any of its forms and every `#word`, except in code and other front matter keys); naming an existing tag merges them. **Delete…** takes a tag out of every note. Tags that look alike (`launch-plan`, `launch_plan`) are listed with a one-click Merge into the most used one. Each change is shown first as the exact line before and after in every note it touches, nothing is written until you confirm, a note edited meanwhile stops the run without being overwritten, and Undo restores every byte. New `src/tag-manager.ts` and `mapFrontmatterListItems` in `src/frontmatter.ts`, `web/tags.ts`, unit tests (including byte-identical undo and Windows line endings), a step in the storage contract, `tests/e2e/tags.spec.ts` and an accessibility check.

## [2.115.0] - 2026-12-28

### Added
- **Roll over unfinished tasks into a new journal.** Pressing Start today's journal when the journal before it has open `- [ ]` lines now shows those lines exactly as they are, each with a box, before anything is made. **Move** puts them in the new journal's Tasks section and takes them out of the earlier one (only where a line is still exactly as shown), **Copy instead** leaves the earlier journal untouched, and **Start without them** makes the journal as before. A task with lines under it comes along as one piece. The new journal is written first, so nothing is lost if the earlier one has been edited meanwhile. The readout shows the lines added and removed. New `src/rollover.ts` and `web/rollover.ts`, unit tests (including byte-identical copies, Windows line endings and edited lines) and `tests/e2e/journal-rollover.spec.ts`. The readout no longer draws an empty added line for a removal.

## [2.114.1] - 2026-12-28

### Fixed
- **Clicks and arrow keys below a table landed on the wrong line.** A table had its space above and below it as a margin, which the editor does not count when it measures the table, so every line under a table was drawn about 20 pixels lower than the editor believed. A click on a line below a table put the cursor one line further down, and the Down arrow skipped lines (for example straight past the opening line of the code block under a table). The space is now padding inside the table's box, so it is measured. `tests/e2e/table-navigation.spec.ts` clicks every kind of line under a table and walks them with the Down arrow.

## [2.114.0] - 2026-12-28

### Added
- **Find in note.** Ctrl/Cmd+F (and **Find in this note** in the note's ⋯ menu and in Go to…, for a phone) opens a find bar at the top of the editor. Matches are marked as you type with the current one stronger, the bar counts them (“2 of 7”), Enter or F3 steps forward, Shift+Enter back, wrapping round, Aa matches case, and Esc closes it leaving the match selected. A selected word fills the box. The text is looked for as typed, never as a pattern. Reading only: nothing is written to the note. New `src/find.ts` and `web/find-bar.ts`, with unit tests and `tests/e2e/find-in-note.spec.ts`.

## [2.113.0] - 2026-12-28

### Added
- **Colours in code blocks.** A fenced block whose language word is SQL, JSON, JavaScript or TypeScript (`js`, `ts`, `tsx`), Python, shell (`bash`, `sh`) or YAML is coloured as you type: keywords bold, comments italic and muted, strings tinted, numbers underlined. It leans on weight, italics, a tint and an underline and not on a hue, so it reads the same in every palette. It uses a small built-in reader that follows block comments and multi-line strings across lines (`src/code-highlight.ts`, no library and nothing downloaded), a block with no or an unknown language stays plain, and a block over 600 lines (or a line over 1,000 characters) is left plain so typing stays fast. The note is never changed. Unit tests for every language and `tests/e2e/code-highlight.spec.ts`.

## [2.112.0] - 2026-12-28

### Added
- **Copy button on code blocks.** A fenced code block (``` or ~~~) now shows its language word (`sql`) and a **Copy** button at the right end of its opening line. Copy puts what is between the fences on the clipboard, without the fences, as the block is at that moment, and changes nothing in the note. The button says Copied for a moment, falls back to a hidden-box copy where the browser refuses the clipboard, and is larger on a touch screen. New `src/code-block.ts` and `web/code-bar.ts`, with unit tests and `tests/e2e/code-block-copy.spec.ts`.

## [2.111.0] - 2026-12-28

### Added
- **Paste cells as a table.** Cells copied from a spreadsheet (Excel, Sheets) or a query result now paste into a note as a markdown table, with the first row as the header; a cell holding a line break becomes `<br>` and a `|` is escaped. At least two rows and two columns of tab-separated cells are needed, so ordinary text and a single row paste as before. It stays text inside a code block, the front matter or a table cell, and **Ctrl+Shift+V** (Cmd+Shift+V) pastes plain text anywhere. A blank line is kept between the table and the text around it, only that spot in the note changes, and Undo takes it back in one step. New `src/paste-table.ts` with unit tests and `tests/e2e/paste-table.spec.ts`.

## [2.110.1] - 2026-12-28

### Fixed
- **You can keep writing after a table.** A table at the end of a note, or followed straight away by text or a code fence, had no line of its own below it, so the cursor could only land inside its last row (typing there added text to the row) or jump into the next block. The table now offers **+ Add a line below** (always shown when nothing follows it, and while you are editing a cell otherwise). It saves the cell you were in, adds a blank line and an empty line after the last row and puts the cursor on the empty one; if a blank line is already there it only moves the cursor to it. Undo takes the lines back. New `roomBelowTable` in `src/tables.ts` with unit tests, and browser tests for a table at the end of a note, before a code fence, with a blank line already below, and Undo.

## [2.110.0] - 2026-12-28

### Added
- **The phone keyboard bar, round two.** A new **Aa** button opens a second row: **H** steps the current line through `#`, `##`, `###` and back to plain text (a list item or task keeps its marker and is left alone), **B** bolds the selection (or types `****` with the cursor between), **[[** starts a link to a note with the note suggestions open, and **Table** asks how big and inserts a table. **×** goes back to the first row.
- **A table strip.** While the cursor is in a table cell the bar becomes a strip for the table: **◂** and **▸** move to the previous and next cell (a phone has no Tab key; the last cell adds a row, as Tab does), **+ Row** and **+ Col** add a row below or a column to the right, and **B** bolds. The strip presses the table's own tools, so a table is edited the one way. Before this the ordinary shortcuts showed over a table cell and acted on the line under the text cursor.
- New `cycleHeading` in `src/task-line.ts` with unit tests; browser tests for each button, for the table strip and for every button fitting a 390 px phone at a thumb-sized height.

## [2.109.0] - 2026-12-28

### Added
- **Choose where a quick-added task goes.** The add row on Home, Inbox and Tasks has a **Save it as** choice beside the box: **Task note** (the default, as before: its own file, in the Inbox or filed in the project), **Today's journal** (one checkbox line added under the Tasks heading of today's journal, which is made from the Daily journal template if there is none) or **Project note** (one checkbox line added to the note of the project named with `+Project`). The preview under the box says exactly where the line goes, and a line that cannot go there (a project note with no `+Project`, a journal line with a `+Project`) says so and writes nothing. The choice is remembered on the device. Only the new line is added to the note (an empty checkbox left by the journal template is filled in); everything else in it, including line endings, stays as it was, and a note changed since it was read is refused rather than overwritten.
- **Add inside a project.** Each project page now has its own add row that files into that project, as a task note or as a line in the project's note, so `+Project` is not needed. New `src/inline-capture.ts`, a step in the storage contract on every adapter, `test/inline-capture.test.ts` and `tests/e2e/quick-destination.spec.ts`.

## [2.108.0] - 2026-12-28

### Added
- **Share into the Inbox.** With tendfile installed, it now appears in the Share sheet of other apps (on Android, for a page, a link or some text from Chrome or any app). Choosing it opens tendfile with a **Save to your Inbox** dialog showing the title, text and address and the exact file it would make; **Save to Inbox** writes one new note with an empty `type:`, so it waits in the Inbox until you say what it is, and opens it. **Discard**, Close and Esc write nothing. If no folder is open yet, the first screen says something is waiting and the dialog appears as soon as the folder opens; a reload keeps it for that tab. A name that is already taken gets a number (in the file name and the title) and the existing note is never touched. An address inside the shared text is taken out as the address. If tendfile was installed before this version, remove and install it again if it does not show in the Share sheet. New `src/share.ts` and `web/share.ts`, `share_target` in `web/manifest.json`, a step in the storage contract on every adapter, and `tests/e2e/share-target.spec.ts`.

## [2.107.7] - 2026-12-28

### Fixed
- **The cheat sheet says where a task's `due:` date shows.** It said "on the Today view", which does not exist; Tasks opens on All, grouped by date. A new test keeps the README, the Features list, the guide and the cheat sheet from naming removed screens or the wrong default view again.

## [2.107.6] - 2026-12-28

### Fixed
- **A web address ending in a bracket keeps it.** `https://en.wikipedia.org/wiki/Foo_(bar)` typed in a note lost its last `)` when it was drawn or opened, so the link went to the wrong page. A closing bracket now stays when it closes one opened inside the address, and is still dropped when it ends the sentence around it (`(see https://x.com/page)`). The same rule is used in the editor, on click and in copies and exports. Nothing in your notes is changed.

## [2.107.5] - 2026-12-28

### Fixed
- **A plain link to a file counts as using it.** `[ticket](x.pdf)` (not only `![](x.png)`) is now read as a reference to that file. Vault health no longer lists a PDF or other file as an unused attachment when a note links to it, reports a link to a file that is not there (with the file that moved as the suggestion), and moving a note now re-points those links from its new folder, as it already did for pictures. Links to web addresses, pages (`about.html`), folders and notes are not files and are left out. Nothing in your notes is changed.

## [2.107.4] - 2026-12-28

### Fixed
- **The notes list stays beside the open note in a half-width window.** From 761 to 960 px wide (a desktop window snapped to half a screen, a tablet) the Notes screen showed either the list or the note, so with a note open you saw one note and no list. The list now stays on the left down to phone width, and Details moves under the note in that range. A phone (760 px and narrower) still shows the list first, then the note.

## [2.107.3] - 2026-12-23

### Fixed
- **"Something went wrong: e.target.closest is not a function" on a phone.** A long press or drag on text can name a piece of text, not an element, as the target of the event, and the menus and drag handlers asked it for its nearest element and threw. They now look at the element around the text, so a long press on a note opens its menu as intended. Your files were never affected.

## [2.107.2] - 2026-12-22

### Changed
- **The Notes tab opens the list, not the last note.** With hundreds of notes, landing on one you did not pick meant going back to the list or searching. Notes now shows the list (and the Notes home) first on every screen, with the note you were last in on top as **Continue**. A note that is open is closed (its edit is saved) rather than brought back.

## [2.107.1] - 2026-12-22

### Changed
- **The site is easier to find.** The page has a descriptive title and description, a canonical address, preview tags for shared links, a short readable introduction that search engines can read before the app loads, a `robots.txt` and a `sitemap.xml`. Nothing changes in the app itself.

## [2.107.0] - 2026-12-19

### Added
- **A keyboard bar for writing on a phone.** On a touch screen, while the keyboard is up and the cursor is in a note, a row of one-tap buttons sits above the keyboard: **☐ Task** (make the line a task, or take the box off), **Due** (Today, Tomorrow, next Monday, +1 week or a date, written as `due:YYYY-MM-DD`), indent and outdent, **#**, **@** (open the tag and people suggestions) and Undo. A task no longer needs a trip to the symbol keys. Each button is one ordinary editor change, so Undo takes it back; the front matter is left alone; a mouse never shows the bar.

## [2.106.0] - 2026-12-18

### Added
- **`start:` and `waiting:` dates on a task line are chips.** `start:2026-11-25` (also todo.txt's `t:`, Obsidian Tasks' 🛫 and Dataview's `[start:: …]`) and `waiting:2026-12-08` now draw as dashed chips in the editor, the same quiet style as the added date. Only checkbox lines get them, and the file is not touched.

## [2.105.1] - 2026-12-18

### Fixed
- **The Inbox's "It is a: Task" now writes `status: todo` as well as `type: task`**, for one note or many (Tend N…), unless the note already has a status. Before, the note was typed but still did not reach Tasks.

## [2.105.0] - 2026-12-18

### Added
- **Say what a note is from its Properties.** Every note has a **type** row at the top of its Properties panel (Note, Person, Meeting, Topic, Task, Journal). **Not set** means the note has no type yet and waits in the Inbox. Choosing one writes only the `type:` line; Task also adds `status: todo` if there is none, so the note appears in Tasks. A type the list does not know (`recipe`) is kept and shown, and any note can be changed.
- **A new Quick note has an empty `type:` line**, so there is a visible place to fill in later. It is still untended until you choose, so it still waits in the Inbox.

## [2.104.0] - 2026-12-16

### Changed
- **A task with no added date uses its note's.** An inline task with no `created:` of its own now counts as added on the day in its note's `created:` frontmatter, in the Created filter, the "added" date on a card, the CSV export and search. A date on the task line still wins. Notes with no `created:` (or one that is not a date) behave as before, and the file's modified time is not used. Nothing is written to your files.

## [2.103.0] - 2026-12-16

### Added
- **The added date on a task line is a chip.** `created:2026-12-07` (and `➕ 2026-12-07`, `[created:: 2026-12-07]`) on a checkbox line now shows as a quiet dashed chip beside the due date, instead of plain text. Only the way it is drawn changes; the file and how the date is read are the same.

## [2.102.1] - 2026-12-16

### Fixed
- **A note moved outside the app keeps its Version history.** Accepting **Yes, it was moved** (or renamed) now carries the saved versions to the new path, as moves and renames made inside the app already did. Before, the History tab started empty and the old versions were left under the old path.
- **A note that only changed folder is not edited.** It no longer gets an alias naming itself added; the file is left exactly as it was.

### Changed
- **Clearer wording for notes changed outside the app.** The banner and the review page say **moved** when only the folder changed and **renamed** when the name changed. They mention broken links only when some exist, the button says **Yes, it was moved** (adding "Fix N links" only when there are links to fix), and the "No `id:` in the file" line is replaced by "The text is identical, so it looks like the same note."

## [2.102.0] - 2026-12-16

### Added
- **The address bar names the note you are on.** Opening a note puts `#/note/<path>` in the address, so the browser's **Back and Forward** (and the phone's back gesture) step through the notes you opened, and a reload or a bookmark comes back to the note. Going to another screen clears the address, and Back returns to the note. If the address is in the bar before a folder is open (a reload, a bookmark, the installed app), it waits and opens that note once the folder is open; a local folder asks to be reopened first, as it always did. An address for a note the folder does not have is dropped quietly. The part after `#` is never sent to a server, and nothing is written to your folder.

## [2.101.0] - 2026-12-16

### Changed
- **People opens as cards, grouped by what needs doing.** **Needs attention** (overdue, waiting on them, or open work and quiet for three weeks), **Active**, and **Everyone else**. Each card shows their initials, overdue, waiting and open chips, their two most pressing tasks with how late they are, and when they last turned up in a note. The whole card opens their page. Long groups show the first few and **Show N more**.
- **Find a person, narrow by chip.** A find box and chips for All, With open work, Waiting on and No profile (with counts). **Cards | Table** switches to the sortable table, and the choice is remembered on this device. Whole rows in the table open the person too.
- **Names read like names.** `@adam-beltz`, `@ken_moore` and `@sam` are listed as Adam Beltz, Ken Moore and Sam when nothing gives a better name (a person note's title always wins). Your notes are not changed.

### Added
- **This is me.** On a person's page, choose **This is me** and a **You** strip appears above the cards with your overdue, open and waiting work, **Open my page** and **Open my tasks** (the Tasks screen filtered to every spelling of your name). Kept on this device only; nothing is written to a note.

## [2.100.0] - 2026-12-16

### Added
- **Click an `@name` in a note.** A small card shows who they are: open, waiting and overdue, whether they have a person note, and when they last turned up in a note, with **Open person**, **Open note** and **Search**. Esc closes it. You stay on the note until you choose, and nothing is written to the file.
- **From a person back to the note.** A person's page opened from a note has **← Back to that note**, which puts the cursor on the line you clicked. The people in a note's Properties panel are links to their pages as well (underlined, with an arrow).
- **Each mention shows its line.** On a person's page every note that names them now shows the line that does (a `people:` field or the `@name`) and its number, and opens at that line. The note you came from is marked. **‹ Back** on that note returns to the person.

## [2.99.0] - 2026-12-16

### Removed
- **Copy path is gone.** The **Copy path** button beside a note's path, the **Copy file path** and **Folder location…** items in the ⋯ More menu, and the "Where is this folder" question are removed. A browser cannot tell the app where a folder is on the computer, so the full path could never be right without being typed in. The note's path inside the folder is still shown under its title, and **Copy link** is unchanged. A folder location you typed earlier stays in this browser's storage and is no longer used.

## [2.98.0] - 2026-12-15

### Added
- **Search puts the best match first.** The note named exactly what you typed comes first, then notes whose title starts with it, then titles that contain it, then each word found in a title, a tag or a file name, then the text. A task with the words in its title comes before a note that only mentions them, and ties go to the most recently changed. Before, results came back in the order the notes happened to be listed, so a note called "Daily PMO" could come after notes that mentioned it once. Asking about when (`modified:`) still lists the newest first, and the Go to… box still shows what it finds first.
- **`due:` understands words.** `due:today`, `due:tomorrow`, `due:yesterday`, `due:friday` and `due:eom` work like the dates quick add already understands, with `<` and `>` (`due:<today` is everything late). A date it cannot read matches nothing, and the Search screen says which one, instead of showing an empty list.

### Fixed
- **Search ignores accents and the difference between `- . _ /`.** A date typed `2026-12-11` finds a title written `2026.12.11`, `cafe` finds `Café`, `TMD 969` finds `TMD-969`, and a folder path finds the notes in it. The matches are marked in the results the same way, and the line shown under a result is the line that matched. Nothing in your files changes. The text searched is prepared once per note instead of on every key press, so a search that matches all of 5,000 notes still takes about 30 ms. Also, `due:<` followed by something that is not a date no longer matches every task with a due date.

## [2.97.1] - 2026-12-14

### Fixed
- **Next meeting puts the new note in the same folder as the meeting before it.** A series kept in `projects/transformhj/meetings/daily pmo/` used to get its next meeting in the Meeting template's folder (`meetings/`). The note's file name still comes from the template, but its folder is now the previous meeting's, in the preview and when it is made. Where a file sits is only a convenience: the note's `series:` and `previous:` are what tie the series together.

## [2.97.0] - 2026-12-14

### Added
- **A Due section in the filters panel, like Created.** Choose **Late or due today** (everything the Today card on Home lists), **Next 7 days** or **Next 30 days** (counting forward from today, late tasks left out), or set **From** and **To** dates to keep the tasks due between two days, ends included. Each shows a chip you can remove. While Late or due today is on, the **Overdue** and **Today** tiles are both lit, and clicking one of them drops it and leaves the other. Home's **All of Today** button opens this view.

## [2.96.1] - 2026-12-14

### Fixed
- **"All of Today" on Home no longer opens an empty list.** The Today card on Home lists what is late and what is due today, but its button opened a view of only what is due on the day itself, so with 30 late tasks and none due today it showed "No tasks match". The button now opens the Tasks screen on both together, marked by a **Late or due today** chip you can click away to see everything.

## [2.96.0] - 2026-12-12

### Fixed
- **Opening several notes in quick succession could write one note's text into another.** Clicking a second note before the first had finished loading left the app holding the editor of the note it had just left, so the next save wrote that note's text into the new note's file (a history copy of the overwritten file was kept). The old editor is now let go as soon as it is closed, and a note whose load was overtaken by a newer click is skipped. If a note ever shows the text of another, open its History and restore the version from just before.

### Added
- **Recently opened.** Go to… (Ctrl/Cmd+P) now lists the notes you opened most recently before you type anything, newest first with how long ago and the path, so getting back to a note you left is one keypress away (Enter opens the top one). The Notes list has the same **Recently opened** section between Pinned and the folders (five shown, **Show more** for up to twenty), replacing the old list of recently modified notes. The list is kept in this browser per folder (the last 20), writes nothing to your files, follows a note or folder when it is renamed or moved, and drops a note that was deleted.

## [2.95.3] - 2026-12-11

### Fixed
- **A link whose address has parentheses in it is one link.** A SharePoint or Word link ending in `(TOP PRIORITY).docx` (or a Wikipedia address ending `Foo_(bar)`) was cut at the first `)`, so the note showed `LINK` followed by the rest of the address as plain text. The address is now read to its real end when drawing the note, when finding links to other notes, under the cursor (click to open), in titles and plain text, in exports and in reading time. One pair of parentheses inside an address is understood, which covers these addresses. Nothing in your files is rewritten.

## [2.95.2] - 2026-12-11

### Fixed
- **Choosing a different Previous meeting no longer breaks the note's properties.** When the `previous:` line already had quotes (as Next meeting writes it), the Previous picker wrapped the new link in a second pair, giving `previous: ""[[…]]""`, which is not valid YAML, so the Properties panel said "The frontmatter has a problem". A value that is already quoted is now written as it is, so the same goes for Series with a colon in it and a copied note's title. If a note already has the doubled quotes, change that line to `previous: "[[Your meeting]]"` (one pair) once and it works again.

## [2.95.1] - 2026-12-11

### Fixed
- **Link suggestions write the note's current name, not an old alias.** After a note is renamed with "keep the old name as an alias", typing `[[` still finds it by the old name (it is listed as "alias of …"), but choosing that row now writes a link to the note's current name. Before, it wrote the old name, so a new link depended on the alias staying in the note. Links already in your notes are not changed.

## [2.95.0] - 2026-12-10

### Added
- **Rename a folder from the tree.** Right-click a folder in the Notes tree and choose **Rename…** (or put the cursor on it and press F2). Type the new name, review, and confirm: every file and every empty folder inside moves with it, each link that would stop working is rewritten (in the moved notes and in all the others), and the preview shows the exact before and after lines. Nothing is written until you confirm, and **Undo** renames it back. An empty folder can be renamed too. Only the last part of the name changes; a name that another folder or file already has, one that differs only in capitals, or one with a slash is refused with the reason. The open note stays open at its new path and the folders you had open stay open.

### Changed
- **Moving a folder carries its empty folders, and removes the old one on Dropbox and in memory too.** A moved folder used to leave its emptied original behind there (a real folder on disk already removed it). Only a folder with no file anywhere beneath it is removed.

## [2.94.0] - 2026-12-10

### Changed
- **A misspelled note name is underlined.** The browser's spell check is now on in the note title box and the Rename name box, so a typo in a name is marked and the browser offers the fix (right-click the word). tendfile still has no spell checker of its own; the note text already used the browser's. Search, Go to, folder and path boxes stay off, since they take paths and search terms.

## [2.93.0] - 2026-12-10

### Fixed
- **Clicking a note in the folder tree no longer jumps the list back to the top.** Opening a note redraws the page, which reset the list's scroll; it now stays where you had scrolled it.
- **An open empty folder looks empty.** It shows a muted "Empty" line, and each level is indented a little more, so the notes below an empty folder are not taken for its contents.

### Changed
- **The Move dialog lists every folder, as a tree.** It showed only the first 10 folders as large blocks, so a folder such as `topics/misc` could not be picked without typing. It is now a compact scrolling list of all folders (up to 400, then type to narrow), indented by depth and named by their last part, with the note count on each row and the folder the note is in greyed out. Typing narrows it to whole paths, and a name that does not exist still offers New folder.
- **The folder tree is where the Notes list starts for everyone.** An arrangement saved by an earlier version (Changed, A to Z or Type) is not read any more, so the tree shows once; pick another arrangement from the menu and it is remembered again.

## [2.92.0] - 2026-12-10

### Added
- **Palettes.** Black, white and grey is still the default, and there are now four named palettes to choose from beside Light | Dark | Auto (on the first screen and in the ⋯ menu): **Ocean**, **Forest**, **Clay** and **Plum**, each with a light and a dark set. A palette sets the accent (the marker on a selected row, focus rings, primary buttons, active filters, ticks and progress), an overdue colour and an untended colour, and tints the surfaces. State is still also shown with weight, borders and icons, so nothing depends on hue alone. The choice is remembered on this device and applied before the first paint.
- **Contrast is checked.** `test/tokens.test.ts` now reads every palette and fails if any text, accent or state pair falls below WCAG AA contrast, and the accessibility spec runs axe on the main screens in all eight palette and mode combinations.

### Changed
- The colours that were the text colour used as a fill (selection, active filters, primary buttons, badges, progress, overdue chips) now come from `--accent`, `--on-accent`, `--late`, `--on-late` and `--new`; in the default theme they are the same black, white and grey as before. Group headers on the Tasks screen use the soft surface instead of the browser's button colour.

## [2.91.0] - 2026-12-10

### Added
- **Move and make folders from the folder tree.** Drag a note onto a folder in the Notes tree, or press **M** on a note in it, and the Move preview opens with that folder chosen (the new path, and every link that will be updated); nothing moves until you confirm, and Undo moves it back. A note dropped on the folder it is already in is ignored. **New folder** in the tree makes a real empty folder (it starts with the folder the cursor is on, and `archive/2026` makes both) and writes no file.

## [2.90.0] - 2026-12-10

### Added
- **The Notes list is a folder tree.** The Folders arrangement now shows folders as a tree, as in a file explorer, with the number of notes in each folder (empty folders too, as 0). Click a folder, or press Left and Right, to close and open it; which folders are open is remembered, a small vault starts fully open and a large one closed, and the folders above the open note open themselves. Up, Down, Home and End move through the rows and Enter opens a note. An **Untended** button shows only the notes that do not say what they are (no `type:`), with the folders that hold them; those notes are in italics with a dashed icon. The tree only reads where files sit and writes nothing. Searching, a `project:` term and the other sorts still give the flat list.

## [2.89.0] - 2026-12-10

### Added
- **Empty folders are real.** The storage contract now has `createFolder` (creates a folder and its parents, does nothing if it is already there, and refuses a name a file has) and a listing of every visible folder, empty ones included, on every adapter: memory, a folder on disk, the browser's folder access and Dropbox (`create_folder_v2`). A folder stays after its last file is removed, as on a real file system, and folders whose names start with a dot stay hidden. The **Move** dialog now offers empty folders (with 0 notes), so a folder made in a file manager is a place to move to. This is the groundwork for the folder tree and New folder.

## [2.88.0] - 2026-12-10

### Changed
- **Metadata decides what a note is; a folder decides nothing.** A note is a person, meeting, topic, journal entry or task file because its own `type:` (and, for a task file, `status:`) says so, not because it sits in `people/`, `meetings/`, `topics/`, `journal/` or `tasks/`. A note belongs to a project when its `project:` names it, not because it is in the project's folder. Notes in the same folder are no longer "related" in Explore, and moving a note changes only its path and the links to it. **This changes how existing folders are read:** a vault that relied on folder names will show those notes as plain notes until they are tended (see below), and notes that sit in a project's folder without `project:` are listed in the new Vault health check **In a project folder only**, with **Add project** and **Add project to all N**, which write one line each and move nothing.
- **The Inbox lists untended notes.** Any note with no `type:`, in any folder (including files dropped in from another editor or an Obsidian vault), waits in the Inbox, along with task notes nobody has placed. Each card has an **It is a** choice (Note, Person, Meeting, Topic, Task or Journal) and a hint such as "looks like a person, in people/" taken from an old folder name. **Keep as a note** now writes `type: note` and leaves the file where it is (it used to move it to `notes/`). The list shows 50 at a time.
- **New notes and templates say what they are.** A task note is written with `status:` then `type: task`; the Note and Project note templates write `type: note`. The Quick note template stays untyped on purpose, so it waits in the Inbox until you say what it is.

### Added
- **Tend many notes at once.** On the Inbox, **Looks like…** groups untended notes by the old folder they sit in ("2 in people/ look like a person"). **Tend N…** shows the exact lines that would be written, **Write to N notes** writes only the `type:` (never over a type a note already has), and a note that changed on disk is skipped while the rest are done. Nothing is moved or renamed.
- **Vault health: In a project folder only.** Typed notes in a project's folder that do not name the project, with a one-click fix.

### Fixed
- **A project's `index.md` no longer shows up as "index".** With no `title:` and no `# heading`, a note called `index.md` now goes by its folder's name, so projects read as `site` and `kitchen` in lists, search and link suggestions instead of all being "index", and `[[site]]` finds `site/index.md`. A title or heading it has is still used first.

## [2.87.0] - 2026-12-09

### Changed
- **"What changed on disk" is under History only, and saving shows an icon.** The box with the exact before and after lines was at the bottom of every tab of a note's side panel. It is now at the top of the **History** tab, above the saved versions. The status beside the note shows a small spinner while it saves and a tick once it has.

## [2.86.0] - 2026-12-09

### Changed
- **Links inside your notes and links out of them look different.** In the editor, a link to a web address (or `mailto:`, a bare address and so on) keeps the dotted underline and gets a small ↗ after it; a link to another note (`[[wiki link]]`, a relative path, a `#heading`) has a solid underline. It is shape only, no colour.

## [2.85.0] - 2026-12-08

### Added
- **Explore a meeting and see its whole series.** On a meeting note, Explore now lists the other meetings in its series (`series:`, or the same title), newest first, with each one's day and the first line written in it. The 6 nearest in time are drawn in the graph as dotted neighbours, so you see the meetings just before and after. Other series that only share the folder no longer fill the Related list, and the series is not repeated there.

## [2.84.0] - 2026-12-08

### Added
- **Explore a person and see everywhere they are named.** On a person's note, Explore now lists every note that names them (a `people`, `attendees`, `owner` or `assignee` field, or `@name` in the text, in any spelling from their `aliases`), newest first, with the line that names them. The newest 12 are drawn in the graph as dotted neighbours. Before, only linked notes and a few notes with similar words or tags were shown, so most meetings and tasks that tag the person were missing. Those notes are no longer repeated under Related, not linked.

## [2.83.1] - 2026-12-08

### Fixed
- **No error while you are still typing `status:`, `due:` or `start:`.** The quick add's preview showed "Could not read "status:(nothing)"" as soon as you typed the colon. While the last word is an unfinished one of these, it now says what to type next; a finished word it does not know (and pressing Enter on an empty one) still gives the error.

## [2.83.0] - 2026-12-08

### Added
- **Rename a task in place.** A task's **Details** has a Rename box beside Reschedule. Saving changes only the title: on a checkbox line its dates, people, tags, status and spacing stay exactly as they were, and on a task note the `title:` line changes. The exact before and after lines are shown. If a date, person or tag sits in the middle of the title, there is no clean place to cut, so it says to rename it in the note and writes nothing.

## [2.82.0] - 2026-12-08

### Added
- **A task card says where it lives.** A checkbox line in a note now shows the note's title and the heading above it under its title ("Media plan › Action items"), and a table row has it in its tooltip. A task that is its own note shows nothing extra, and a heading that only repeats the note's title is left out.

## [2.81.0] - 2026-12-08

### Added
- **Waiting on counts from the day you started waiting.** When a task's status becomes waiting (Board, status picker, bulk Set status), the day is written on it: `waiting:2026-12-08` on a checkbox line, `waiting:` in a task note's frontmatter. Home's **Waiting on** card counts days from that day instead of from when the task was created, and any other status (doing, todo, done) removes it. A task you set to waiting by typing `status:waiting` still counts from its created date until it is moved through the app.

## [2.80.0] - 2026-12-08

### Changed
- **Vault health reports less that is not a problem.** Every project folder has an `index.md`, and those were listed as duplicate names; they no longer are. A note is only an orphan when it has no links in or out **and** no tag, project or type (a tagged note is findable already), and task notes and `index` notes never are.

### Added
- **Ignore note.** Orphan and broken-link rows have an **Ignore note** button, which adds `health: ignore` to that note's frontmatter (one line, shown in the readout). A note that says `health: ignore` is left out of every check. Delete the line to bring it back.

## [2.79.1] - 2026-12-08

### Fixed
- **Task titles no longer show markdown marks.** A task written as `- [ ] **Licensing (~8 hours)**` or `- [ ] Prep [[Zaelab Ticket Level UAT Prep]]` showed the `**` and `[[ ]]` on Board cards and in every task list. Titles now read as words (bold, italic, strike and code marks go, links show their text, images are dropped). The file is not changed: the marks stay in the note, and ticking still edits one character.

## [2.79.0] - 2026-12-08

### Added
- **Sign out of Dropbox from the menu.** While a Dropbox folder is open, the ⋯ menu (and the More sheet on a phone) has **Sign out of Dropbox**, for a shared or borrowed device. Your files in Dropbox are not touched.

### Changed
- **Signing out now forgets everything of the account on this device.** Before, only the sign-in was removed; the token stayed valid at Dropbox and a saved copy of your notes stayed in the browser. Now Dropbox is asked to end the token (best effort, a few seconds at most), and the tokens, the reopen-on-reload choice, the folder choices and the saved copy of the notes are removed. The first screen's **Sign out** does the same.
- `docs/DESIGN.md` says what the browser keeps and where.

## [2.78.0] - 2026-12-08

### Added
- **Edits made in two places are combined when they do not collide.** If a note is changed on disk (another device, a sync tool, another editor) while you are typing in it, and the changes touch different parts of the note, tendfile now combines them instead of stopping: the file as it is on disk plus your typing, saved in one write. What you had typed is kept in Version history first, so nothing is lost if the result is not what you wanted. If both sides changed the same lines, or lines right next to each other, nothing is merged and the banner asks.
- **Keep both.** On that banner, **Keep both** saves what you typed as a new note beside the open one (`name (my edits).md`) and shows the file as it is on disk.

### Changed
- **Reload from disk keeps your unsaved text.** It now saves what you had typed as a version first, so it can be restored from Version history.

## [2.77.0] - 2026-12-08

### Added
- **A notice when a new version is out.** An installed app or a tab left open can run old code for days. When you come back to the tab (and every half hour while it is open) tendfile now checks the site, and if a later version is there a bar says "A new version of tendfile is ready" with Reload and Later. Reload saves what you typed first. It never reloads on its own.
- **Try again on the skipped-files notice.** "N files could not be read and were skipped" now has a Try again button that reads them once more, so a dropped connection on a first open no longer needs a trip to ⋯ ▸ Check for changes.

## [2.76.0] - 2026-12-07

### Added
- **The current version is in the ⋯ menu.** The last row of the ⋯ menu reads `tendfile v2.76.0` with "What is new" beside it, and opens the change log in a new tab. On a phone the More sheet shows the version above its links. The footer stays without a version label.

## [2.75.2] - 2026-12-07

### Fixed
- **Ticking a card on the Board no longer throws the page to another place.** After a tick the screen is redrawn and the keyboard focus goes back to the tick button, and focusing a button scrolls it into view. On the Board the ticked card moves to the Done column, so the page jumped to where the card landed. The page now stays where you were. The list was never affected, because its row stays put.

## [2.75.1] - 2026-12-07

### Fixed
- **A tab left open across a release no longer shows a scary error.** Opening a screen (People, say) in a tab that was loaded before a new version came out failed with "Failed to fetch dynamically imported module", because the new release had replaced the files that screen needs. The bar now says "tendfile was updated while this tab was open" with a Reload button that gets the new version, instead of "Something went wrong" and a block of technical details. Your files were never affected.

## [2.75.0] - 2026-12-07

### Added
- **Export tasks to CSV.** **View ▸ Export tasks to CSV**, on the Tasks and Board tabs (All tasks or inside a project), downloads the tasks the list is showing as a spreadsheet file: Task, Status, Priority, Due, Start, Created, Completed, Repeats, Project, People, Tags, the note it lives in and its line. Your search, filters and Show done decide which tasks go in. It opens in Excel and Google Sheets, a title that begins with `=`, `+`, `-` or `@` is made safe to open, and nothing in your folder changes.

## [2.74.8] - 2026-12-07

### Fixed
- **Every card on the Board now has the tick box.** Only cards for checkbox lines had it; cards for task notes (the ones the quick add makes) showed just the arrows and Open, so the board looked inconsistent. Ticking a task note's box writes `status: done` in its file and the card moves to Done, as it does in the list.

## [2.74.7] - 2026-12-07

### Fixed
- **`status:doing` in the quick add now sets the status.** Typing `missing wave org 25 status:doing` made a task titled "missing wave org 25 status:doing" with the status left at todo, because the quick add did not know `status:`. It now reads `status:doing`, `status:waiting` and `status:todo` (and spellings such as `in-progress` or `blocked`), writes `status:` in the new task note, keeps the word out of the title, and shows "status doing" in the preview and the Add task row. A word it does not know, and `status:done`, are explained instead of being kept in the title.

## [2.74.6] - 2026-12-07

### Changed
- **Text in a note now fills the width by default.** Lines used to stop at about 100 characters, which left a third of a wide window empty and made long task lines wrap early. ⋯ More now offers "Use a reading width for text" for those who prefer the narrower column; it is remembered on this device. Anyone who had already switched to the reading width keeps it.

## [2.74.5] - 2026-12-07

### Changed
- **People: "no note" is now "no profile".** The chip beside a name means the person has no person note (a profile page of their own), not that no note mentions them, which is what it seemed to say. Hover it for the explanation. On a phone the table now keeps the Notes count (how many notes mention them) and drops only Last seen, so you can see they are in notes.

## [2.74.4] - 2026-12-06

### Fixed
- **Opening a Dropbox folder on a new device no longer leaves files out.** The first open reads every note at once, and Dropbox can answer a burst like that by dropping some connections, which the browser reports as "NetworkError when attempting to fetch resource". Those files were skipped, so the newest tasks went missing from Home and Tasks until you chose Check for changes. Now a read that gets no answer is tried again (up to three times, with a growing pause) for listing and reading, never for saving or deleting, where a repeat could turn into a false conflict. Any file that still fails gets one more go at the end of the scan, a few at a time.

## [2.74.3] - 2026-12-06

### Fixed
- **The note no longer jumps while you type.** The save status (Saved, Unsaved changes, Saving…) sat in the row of buttons above the note. At some window widths "Unsaved changes" was too long for that row, so the buttons wrapped onto a second line and pushed the whole note down, then back up when it said Saved, on every autosave. The status now sits on the line under the title, next to the word count, where it has room, so nothing moves. In focus mode the header leaves room for the Details panel, so the button that closes it stays reachable.

## [2.74.2] - 2026-12-06

### Fixed
- **`(A)` typed against the first word is a priority.** In the quick add, `(A)schedule the car` (no space, easy to do on a phone) was kept as part of the title and the task had no priority. It now becomes priority A with the title `schedule the car`, the same as `(A) schedule the car`. Only the quick add is more forgiving: in a note's own text, `(A)` still has to be followed by a space to count, as in the todo.txt format.

## [2.74.1] - 2026-12-06

### Fixed
- **Fewer "this file changed on disk" prompts.** Coming back to a note you left open now checks it straight away (one lookup of that file, before you type), on a phone as well as on a computer; it used to wait for the next folder rescan, up to 30 seconds, so you could type on stale text and then be refused. And a file that was only touched, with the same text and a new modified time (a sync tool or Dropbox can do that), no longer stops you saving: the new time is taken and your edit is written. A file that really changed is still never overwritten.

## [2.74.0] - 2026-12-05

### Changed
- **Ticking shows a saving state on the row, not a readout.** The box ticks at once, and until the file is written the row dims and a small spinner shows in its corner (a moment on Dropbox). When the write returns both go. The "What changed on disk" box no longer appears after a tick; it still does for every other change. A tick that also makes something else, such as the next copy of a repeating task, shows it. If the save fails, the box goes back and the message says why.

## [2.73.2] - 2026-12-05

### Fixed
- **A ticked task no longer lingers when Show done is off.** A task you tick stays on the list, struck through, so you can untick a slip. It used to stay for the whole session; now it goes as soon as you change what is listed (a search, a filter, a date tile, a tab, Group by) or leave the screen. If you change the list while the save is still running, the finished save no longer puts the task back.

## [2.73.1] - 2026-12-05

### Changed
- **Ticking a task no longer opens it.** The box ticks the moment you tap it (the file is written behind it, which takes a moment on Dropbox), and no panel slides up over the list. The "What changed on disk" readout still shows the exact before and after lines. A box that could not be saved goes back to how it was. Tap a task's title to open it.

## [2.73.0] - 2026-12-05

### Added
- **‹ Back from a note.** A note opened from another screen (Open in full on a task, a Search result, a Home card, Go to…) now has a **‹ Back** button in its header that returns to that screen as you left it: the same Tasks view, filters and search text, and the same place in the list. Choosing a screen from the header or the bottom bar starts fresh, as before, and a journal note opened from Calendar keeps its **‹ Calendar** button.

## [2.72.1] - 2026-12-05

### Changed
- **Adding a task no longer opens it.** After the quick add (Tasks, Home, Calendar) or **+ New ▸ Task**, the new task appears in the list but is not selected, so no panel slides over the list and the quick add box stays focused for the next one. The line written to the file is still shown. Click the task to open it as before.

## [2.72.0] - 2026-12-05

### Changed
- **Phone: a shorter top on Tasks, and no footer.** The Overview bar is gone on a phone (on Tasks and on a project's page); it came between you and the list. **Filters** and **View** now share one line, with **Search** full width under them. The footer, which sat under every screen, is hidden on a phone while a folder is open; its notes-scanned line, **What is new**, **Install** (where your browser offers it) and **GitHub** are now at the end of the **More** sheet. Wide screens and the first screen (before a folder is open) are unchanged.

## [2.71.4] - 2026-12-05

### Fixed
- **Dropbox: one request fewer before every write.** A save, tick or delete first asked Dropbox for the file's details, even though the app had just read them. The app now remembers the revision each file was last seen at and sends it with the write, and Dropbox refuses the write if the file has changed since, which is the same protection as before: another device's edit is still never overwritten, and a file the app has not seen itself is still looked up first. With the 2.71.2 and 2.71.3 changes, a tick on Dropbox is 3 requests (it was 6) and a first autosave of a note about 3 (it was 7).

## [2.71.3] - 2026-12-05

### Fixed
- **Fewer round trips after every save, tick and edit (helps most on Dropbox).** After writing a file, the app used to ask the storage for the file's details and then download it again, only to learn what it had just written. It now uses the reply the write already gave and the text it wrote. On Dropbox a tick drops from 6 requests to 4, and every autosave loses 2, with the same files written. Local folders skip the re-read too. The index after a write is checked in a test to be exactly what a fresh scan of the files builds.

## [2.71.2] - 2026-12-05

### Fixed
- **Saving a note on Dropbox no longer waits for the version history.** The first save of a note (and then one every five minutes) kept the previous text as a version before it wrote yours, and on Dropbox that took three or more requests in a row, so "Saving…" stayed up for a few seconds on a phone. The version is now started first and runs at the same time as the write, so the save takes as long as the slower of the two. History is as before: best effort, never fails a save, the same files in the same place.

## [2.71.1] - 2026-12-05

### Changed
- **The footer no longer shows the app version.** The `tendfile v2.71.1` line is gone from the bottom of every screen, which leaves the notes-scanned line and the What is new and GitHub links (less to read on a phone). The version is still one hover away on the **What is new** link, at the top of the What is new page, and in the diagnostics.

## [2.71.0] - 2026-12-05

### Added
- **A badge on every task card, and finished tasks fade.** The badge on the right of a task card is "3d late" for a late task, as before, and for every other open task with a created date it now says how long ago the task was added: "today", "3d", "2w", "4mo". Tasks without a created date show nothing. With **Show done** on, finished tasks stay in their group as faded cards (and faded rows in Compact) with a line through the title and dashed chips, and no badge. There is no × on cards: delete is still in the task's details, with Undo.

## [2.70.0] - 2026-12-05

### Added
- **Tasks as cards, with Compact in the View menu.** On a wide screen each task is now a card: the title, then its date and outlined chips for the project (on All tasks), people, tags and a status that says something, with "3d late" on the right. A late task has a heavier edge on the left, and a task due today a lighter one. The one-line table is still there as **View ▸ Rows ▸ Compact**, and the choice is remembered on this device. **Detailed rows** still wins over both, and a phone keeps its short rows. Ticking, opening and selecting work as before, and only the checkbox in the file changes.

## [2.69.0] - 2026-12-05

### Changed
- **Tasks: Search and Add across the top, and a date dashboard.** On a wide screen **Search** and the **quick add** line (on All tasks) now sit side by side at the top of the list, with a count beside them ("7 of 8": the tasks showing, of all the tasks here) that follows what you type. The quick add used to be the first row of the table. Inside a project the top bar has Search and the count, and the **+ Task** button still adds. The tabs and View menu share the next line. At the top of the filters panel, **Overdue, Today, Upcoming and No date** are now four tiles with big counts: one click filters the list and the chosen tile is inverted; Overdue has a heavier border while anything is late. The Show list keeps All, Inbox and Follow-ups. A phone is unchanged. This is the first step toward the card layout from your other task app; the files are not touched.

## [2.68.5] - 2026-12-05

### Fixed
- **The tabs stay on one line when the task editor is open.** With a task open beside the list on Tasks, the middle column is narrow, and the tabs (Tasks, Board, Notes, Activity) broke over several lines, with "Tasks 7" split in two. The tabs now stay on one line (and scroll sideways if the column is very narrow), and the search box and View menu move under them when there is no room beside them.

## [2.68.4] - 2026-12-05

### Fixed
- **The open note is a soft grey row everywhere, not solid black.** In the Notes list the **Pinned** and **Recent** rows, and the list on the Explore screen, still showed the open note as a solid black row with white text, after the other note lists went soft grey with a marker on the left edge. They now match. The filter buttons on Tasks and Projects stay solid, as before.

## [2.68.3] - 2026-12-05

### Fixed
- **Inbox cards look like cards again.** Each card in the Inbox lost its styling when the Weekly review screen was removed, so its project box, tags box and buttons ran together and stretched across the screen. Each card is now a bordered box: the title and age on top, the project, tags and **File** on one row, **Not now** with its dates on the next, then **Keep as a note** and **Discard**. Nothing about what the buttons do has changed.

## [2.68.2] - 2026-12-05

### Fixed
- **The sample vault's files are dated on the sample day.** The sample vault pretends it is 21 November 2026, but its files were dated by the real clock, so "Changed today" on Home, "Modified today" on Notes and the `modified:today` search all came up empty and a project showed a last change after "today". The sample files are now dated that morning, so those places show notes.

### Changed
- The README screenshots were checked against the app and regenerated. The Calendar agenda picture now shows the agenda (it was showing the month), the Explore picture shows a note's connections and graph (it showed the empty start screen), and the Home, Search and Notes pictures show notes changed today. The README and `docs/FEATURES.md` now say the Calendar opens on the month, describe the Tasks and Group by project pictures as they look, and the demo animation was re-recorded.

## [2.68.1] - 2026-12-04

### Changed
- **Home fills a wide screen.** Home used to stop at 1500 pixels wide and leave the rest of a large monitor empty. It now uses the whole width: from 1700 pixels up the cards (Pinned, Projects, Inbox, Waiting on, Follow-ups) spread out in one row, with more room between them, and Today stays a column at the right, up to 600 pixels wide so its rows stay easy to read. Narrower screens look as before.

## [2.68.0] - 2026-12-04

### Added
- **Home lists the notes you changed today.** A new **Changed today** card sits at the top of Home, beside Journal, so getting back to what you were editing takes no scrolling. It lists today's notes newest first, each with the time and the folder it is in (up to eight; click one to open it). **All N →** opens Search on `modified:today` for the rest. On a phone the card sits under Journal. The Notes screen's own Modified today list now uses the same code, so the two always agree.

## [2.67.1] - 2026-12-04

### Changed
- **A new meeting is saved under the title you typed, with no date added in front.** Typing "2026.12.04 - Koffee with Ken" used to give `2026-12-04 2026.12.04 - Koffee with Ken.md`, because the Meeting template always put today's date before the title. The date was never needed to keep names apart (a name that is already taken still gets " 2"), and a meeting's day is in its `date:` line. **Next meeting** still puts the date in the file name, since a series repeats one title. Existing files are not renamed.

## [2.67.0] - 2026-12-04

### Added
- **Drag the Notes list wider or narrower.** On a wide screen there is a thin handle on the right edge of the list of notes. Drag it to see more of long titles and paths (170 to 560 pixels, and the editor always keeps its room), or focus it and use the left and right arrow keys (Shift for bigger steps, Home for the usual width, End for the widest). Double-click it to go back to the usual width. The width is remembered on this device. Phones have no handle; the list is its own page there.

## [2.66.0] - 2026-12-04

### Changed
- **Go to… separates notes, screens and actions.** The box now puts its rows under headings: **Notes** (the notes you can open), **Screens** (Go to Home, Inbox, Calendar and so on, each marked "Screen") and **Actions** (New task, Add task, New note, and things to do with the open note). Before, a note and a screen were mixed in one list and looked alike. The first row stays the best match, and what you typed still finds text inside your notes under **In your notes and tasks**.

## [2.65.0] - 2026-12-04

### Changed
- **Priorities A to Z are offered everywhere, not just A, B and C.** The Properties list, the New task form and the suggestions you get when typing `priority:` in a note now list every letter from A to Z, so you can give a note or task any priority without typing it. On Tasks, the bulk bar still has quick A, B and C buttons and gains a **D to Z** list for the rest, with the usual preview and Undo. Nothing about how priorities are read or written changes: `(Q)` on a task line or `priority: Q` in a note already worked and sorts after P.

## [2.64.1] - 2026-12-04

### Changed
- **The Move dialog says what it does in plain words.** After you pick a folder it now asks "Move “Kickoff” to meetings/", shows **From** and **To** folders, says the new full path and that the file name does not change, and has one button, **Move to meetings/**, plus **Pick a different folder**. "Will become", "No links need to change" and the first step's "Now in inbox. Type a folder" line are gone. When links must be updated it says how many will be updated so they still work, with the exact before and after lines as before. Nothing about what is written changes.

## [2.64.0] - 2026-12-04

### Added
- **Created: From and To dates on Tasks.** Under the Created choices in the filters panel there are two date boxes. Pick both for "created between 1 and 15 November", or one for "since" or "until". Both days are included, and the panel says how many tasks that leaves. Tasks with no created date are left out of a range (the **No created date** choice still finds them). A chip above the list shows the range and removes it; Clear all does too. A quick choice (Last 7 days and so on) and a range replace each other, and two dates the wrong way round are swapped for you.

## [2.63.0] - 2026-12-04

### Added
- **`project:` in Search and in the Notes list filter.** `project:website` (or `project:"Tax 2026"`) finds everything that belongs to a project: the notes in its folder, plus notes filed elsewhere whose `project:` names it, such as a meeting in `meetings/`. Tasks that name the project with `+name` are found too. It is the same rule the project page uses, it matches the title, folder or file name with case and punctuation ignored, and it combines with the other operators (`project:website is:open`). Nothing is written to your files. Before this, `folder:` only saw the folder and missed those notes.

## [2.62.2] - 2026-12-04

### Changed
- **Progress is an Overview bar, not a column.** The always-open Progress column on the right of Tasks and project pages is now one slim, closed line above the list: "Overview · 1 of 5 done · 1 overdue". Open it to see Progress, Who has what (click a person to filter), Due soonest and Done per week. With no task selected there is no right column any more, so the list takes the full width; selecting a task still opens its editor on the right. On a phone the same bar sits above the list.

## [2.62.1] - 2026-12-04

### Changed
- **The selected note and the selected task are a soft grey row with a marker on the left, not a solid black block.** A big inverted block pulled the eye away from the page you were reading. Buttons, the filter you have switched on and the active tab keep the solid look, so what is a control and what is just where you are stay different at a glance. Hovering a row is now a lighter grey than a selected one.

## [2.62.0] - 2026-12-04

### Changed
- **Dark mode is a neutral charcoal, not pure black.** The page is a dark grey (`#161616`) with slightly lighter panels, and the text is a soft white, so panels and borders lift off the page and long reading is easier on the eyes. Light mode and the black, white and grey rule are unchanged.
- **One set of design tokens.** Every colour, shadow and corner size now comes from a few named values at the top of the stylesheet (`--bg`, `--fg`, `--mute`, `--line`, `--soft`, `--sel`, `--shadow`, `--scrim`, `--r`). A test fails if a raw colour is added anywhere else, or a colour with a hue. Nothing else you see changes.

## [2.61.3] - 2026-12-03

### Changed
- **The editor loads about 160 KB less.** The Markdown support the editor uses also bundles parsers for HTML, CSS and JavaScript, only to colour HTML tags inside a note, which tendfile never does. They are replaced by a plain-text stand-in when the app is built, so the editor's code is 395 KB instead of 556 KB and the whole app 1.2 MB instead of 1.4 MB. Typing, lists, links, tables and everything else work as before. The one difference is that typing `<` no longer offers HTML tag names.

## [2.61.2] - 2026-12-03

### Changed
- **A topic's Context and the Topics check in Vault health are worked out once, not on every redraw.** The side panel asked for a topic's context twice each time it redrew (after every pause in typing), and Vault health read every meeting each time it drew. Each answer is now kept until a note changes or the day moves on. Nothing you see changes.

## [2.61.1] - 2026-12-03

### Changed
- **Tidy-up after the cuts.** Removed code nothing used any more: eight unused functions, the old "append a task to Inbox.md" path and the table starter that the table picker replaced, plus about fifty style rules left from the Journal screen and old menus. Nothing you see or any file changes. The performance script (`scripts/perf.mjs`) works again after the screens were removed, and now also times the People, Topics and Vault health screens and a topic's Context tab on a 5,000-note folder.

## [2.61.0] - 2026-12-03

### Added
- **Pin on a topic's Context.** Beside each collected line, **Pin** adds that line under the topic's Decisions heading (the heading is added at the end if the note has none) as one ordinary list line with a link back to the meeting, for example `- Review one ticket at a time ([[2026-11-30 UAT prep]])`. The change shows as a before and after, pinning the same line again does nothing, and Undo takes it back.
- **A Topics check in Vault health.** It lists tags used in two or more meetings that no topic collects, with **Create topic** (a topic that claims the tag), and topics with open actions that no meeting has discussed for a month. It is advice only and does not count as something broken.

## [2.60.0] - 2026-12-03

### Added
- **A topic page collects its own context.** A topic note has a **Context** tab (the first tab, shown when you first open the note) that gathers, each time you look, its open tasks, the meetings that discussed it, newest first, with what you wrote under the link, and the other notes that mention it. Nothing collected is saved in any file.
- **Topics collect by tag as well as by link.** A topic claims a tag in its own `tags:` line (the Context tab has a **Claim #name** button that adds that one line). Then any task or line tagged with it, in a meeting, a journal day or any note, joins the topic. The Topics screen counts those too. A topic that claims no tag works as before, by link only.

## [2.59.0] - 2026-12-03

### Changed
- **On a phone, the Notes tab shows the list first.** The last note you were in is on top as **Continue**, one tap to resume, with the filter and the list under it. Tapping Notes while a note is open goes back to the list (your edit is saved first). A wide screen still reopens the last note.

## [2.58.0] - 2026-12-03

### Changed
- **A quick note starts from three places, not five.** The Quick note button on Home (and on the All tasks quick add, which had the same button) and the Quick note item in Go to… are gone. Alt+N (Option+N on a Mac), **+ New ▸ Quick note** and the Quick note button on the Notes page are unchanged. Home keeps the one-line task box.

## [2.57.0] - 2026-12-03

### Removed
- **The terminal command** (`npm run tendfile -- check`, `today`, `search` and the rest). It had no screen, and Vault health in the app runs the same checks with one-click fixes. The app and your files are unchanged.

## [2.56.0] - 2026-12-03

### Removed
- **The "file name differs from the title" notice.** A note whose written title and file name say different things is no longer flagged, and there is no Keep it button to remember. Rename is unchanged (⋯ More or F2) and still rewrites links to the note with a preview.

## [2.55.0] - 2026-12-03

### Removed
- **OneDrive.** It was built and tested only against a stand-in for Microsoft, and you use Dropbox. The OneDrive card on the first screen, its sign-in, its storage code and tests, and the setup guide are gone, and the Content Security Policy no longer allows Microsoft's addresses. Your files in OneDrive are untouched, and a synced local folder still opens as before. If a reload used to reopen OneDrive, it now opens the first screen.

## [2.54.0] - 2026-12-03

### Removed
- **The Weekly review screen.** It is gone from the ⋯ menu, the phone More sheet and the Go to… list. Inbox and the Late and Waiting views in Tasks show the same things. Your notes and files are unchanged, and nothing was stored about reviews. Home loses the one-time "review done" message that only the review used.

## [2.53.0] - 2026-12-03

### Changed
- **The header shows the small mark without the name.** The word "tendfile" is gone from the header on every screen size; the mark still goes Home, and its label for screen readers is unchanged.

## [2.52.0] - 2026-12-02

### Changed
- **A note opens with its Properties showing.** The frontmatter is open by default in Notes, under the bar that folds it into one line when you press it. Each note remembers if you folded it, until you close the app. The Tasks pane, which is small, still starts folded.

## [2.51.0] - 2026-12-02

### Fixed
- **The Notes editor has one left edge.** The 100-character reading width from 2.44.0 was measured per line, so headings, paragraphs, bullets and the Properties line each got a different width and started at a different place on a wide screen. The column is now one fixed width (about 100 characters) kept at the left, with the title, the Properties line and the text lined up.
- **The editor fills the pane.** On a wide screen there is no inner card, and the editor grows to the height of the pane instead of stopping at 340 pixels with an empty strip below, and a click below the text keeps typing at the end of the note. The Notes list fills its pane too, and the labels in Properties line up with the top of their fields.

## [2.50.0] - 2026-12-02

### Added
- **The New meeting form has a Series box.** Type the recurring meeting this belongs to and it offers the series you already have (names with spaces work), then writes `series:` in the new note. Leave it empty and the line stays empty, as before.

## [2.49.0] - 2026-12-02

### Changed
- **The Properties line is a toggle.** Press it to open the frontmatter and press the bar again to close it. It no longer folds itself when you click away, and it stays as you left it for that note until you close the app. A cursor you move into it (an arrow key up from the text, a jump to one of its lines) still opens it, and closing it while the cursor is inside moves the cursor to the text below.

### Added
- **`series:` offers the recurring meetings you already have**, as you type it in the frontmatter, with spaces allowed in a name. A suggestion that matches exactly what you typed is no longer offered.
- **A missing space after a colon is read as you meant it.** `series:HJ-SI-PMO-Weekly` used to make the whole frontmatter unreadable, so Properties showed no series and no other fields. Now the note is read as `series: HJ-SI-PMO-Weekly`, the Properties panel says which line needs the space, and "Add the missing space" fixes the file with that one change.

## [2.48.0] - 2026-12-02

### Changed
- **Tasks is quieter at the top and lists tasks as a table.** On a wide screen the tabs, search and View share one line, the four big count tiles are gone (the filters panel on the left has the same counts, and small pills come back if you fold the panel), and quick add is the first row of the table instead of a box above it. Tasks are rows of task, project (on All tasks), who and due, one line each, with the full title as a tooltip, and a task open beside the list gets a wider editor. The Calendar link at the top is gone because View has it. A phone keeps its layout, and View ▸ Detailed rows brings the longer rows back.
- The optional table layout from 2.47.0 (filter bar, project rail, View switch) is removed, since the table is now the way Tasks looks and the filters panel stays.

### Fixed
- Folding the filters panel on a wide screen left the list squeezed into a narrow column. It now takes the room.

## [2.47.1] - 2026-12-02

### Fixed
- **Table layout for Tasks:** the "late" badge in the Due column is shown whole instead of cut off, and a filter menu on the bar folds when you click anywhere else or go to another project, instead of staying open.

## [2.47.0] - 2026-12-02

### Added
- **A table layout for Tasks, to compare with the current one.** On a wide screen, View ▸ "Table layout (new)" swaps the filters panel for one bar above the list (a menu each for Status, People, Tags, Priority and Created, with how many are on, plus Show done, Select tasks and Clear filters), and shows the tasks as a table: task, project, who and due, one line each with the full title in the tooltip. A slim project list sits on the left of All tasks and goes away inside one project (with ‹ All tasks to go back). Opening a task gives the editor more width, and the table keeps Task and Due while it is open. It is off until you turn it on, the choice is remembered on that device, and a phone keeps its layout.

## [2.46.0] - 2026-12-02

### Changed
- **The Notes details panel is three tabs.** Properties (with Contents under it), Links (what links here, and a meeting's topics) and History each have their own tab, and the Links and History tabs show how many they hold. A long list of people shows the first four and "+N more". The ⋯ menu's History opens the History tab.

## [2.45.0] - 2026-12-02

### Changed
- **The Notes list shows one line per note.** The full title is in the tooltip (and wraps on a phone), so more notes fit on screen. The four arrange buttons became one sort menu (Folders, A to Z, Changed, Type) above the list, next to the note count; the choice is still remembered in this browser.

## [2.44.0] - 2026-12-02

### Changed
- **The Notes editor has more room for the note.** The frontmatter folds into one line saying what it holds (type, dates, project, how many people, tags) and opens when you press it or put the cursor in it; X-ray still shows the whole file. The header's tools (Undo, Redo, Notes list, Details, Focus) are one group of small icon buttons. On a wide screen text stops at about 100 characters a line, with tables and pictures still full width, and ⋯ More has "Let text fill the width" if you prefer the old way.

## [2.43.0] - 2026-12-01

### Added
- **Series and Previous on every meeting.** A new meeting starts with empty `series:` and `previous:` lines, ready to fill in. A meeting's Properties panel has a **Series** box (it suggests the series you already use) and a **Previous** picker listing the meetings of the same series first, newest first, then other meetings. Choosing one writes `previous: "[[Meeting]]"` for you, and None or an empty box takes the line out. The ‹ Previous and Next › buttons update as soon as the note is saved. This is how to connect meetings you made before Next meeting existed.

## [2.42.2] - 2026-12-01

### Fixed
- **A stray click no longer closes a form.** Clicking beside the New meeting, New task or other New forms used to close them and lose what you had typed. They now close only with Close, Cancel or Esc. The New menu itself, which has nothing typed in it, still closes when you click beside it.

## [2.42.1] - 2026-12-01

### Fixed
- **Numbered lists renumber when you nest them.** Press Tab on `2.` and it becomes `1.` under the item above (or carries on from the items already at that depth), and the items after it close the gap. Shift+Tab takes an item back out as the next number of the level it returns to. Only the digits change, and only in the list you are editing.

## [2.42.0] - 2026-12-01

### Added
- **`+project` on a task line.** Write `+website` on a checkbox line (the todo.txt way) and the task belongs to that project, whatever note it is in. Typing `+` offers your projects and the name shows as a chip. The task appears in that project's Tasks list, page, next action and portfolio counts, as well as in the project of the note it is written in, and "Make this its own task note" (and `/tasknote`) files the new note in the named project. The name must be the project's title, folder or file name; `+3d`, `rec:+1w` and `C++` are left alone, and a name that is not a project does nothing.

## [2.41.5] - 2026-12-01

### Fixed
- **The release job could not tag older versions** (GitHub answered 403 when asked to tag the commit that shipped 2.33.0). It now tries that commit first and, if it is refused, tags the current commit with the same notes, so every version after 2.32.0 gets its release.

## [2.41.4] - 2026-12-01

### Fixed
- **The version number was stuck at 2.32.0.** Every release since 2.33.0 shipped its changes but not its version bump in `package.json`, so the footer said v2.32.0 and GitHub published no releases after it. The version now matches this change log (2.41.4), and a test fails the build if `package.json` and the newest change log entry ever disagree again.
- **GitHub releases are published for every version newer than the latest release**, oldest first and each on the commit that shipped it, so 2.33.0 to 2.41.4 appear after this merge. (They used to be made only for the version in `package.json`.)

## [2.41.3] - 2026-12-01

### Changed
- **Internal:** the Notes screen's code is split into smaller files (`web/notes-side.ts` for Properties, Contents, Linked from and History; `web/notes-click.ts` for what is pressed). `web/notes.ts` goes from 1,245 to 811 lines. Nothing changes on screen, and every test passes unchanged.

## [2.41.2] - 2026-12-01

### Changed
- **A lighter first page.** The screens opened from the ⋯ menu (Calendar, Weekly review, People, Topics, Explore, Vault health, the cheat sheet and What is new) are loaded the first time you open one, instead of with the app. The JavaScript needed to show the first screen drops from 607 KB to 418 KB, and the change log (117 KB of text on its own) is only fetched when What is new is opened. Everything still works offline once visited, because the service worker keeps every piece.

## [2.41.1] - 2026-12-01

### Security
- **A Content Security Policy** on the page: scripts run only from this site (the inline theme script moved to `theme.js`), nothing is loaded from other sites, and the app can connect only to its own site, Dropbox and Microsoft. Inline styles stay allowed because the editor and screens set them. A browser test goes through every screen under the policy and fails if the browser blocks anything, and a unit test checks that every address the Dropbox and OneDrive code uses is allowed.
- Not checked against a live account: OneDrive's download and upload addresses vary, so the policy allows `*.sharepoint.com`, `*.1drv.com` and `*.microsoftpersonalcontent.com`. If a Dropbox or OneDrive folder will not open after this release, the browser console names the blocked address.

## [2.41.0] - 2026-12-01

### Added
- **`/tasknote`** at the end of a checkbox line makes that line its own task note, like the right-click. Type `/task` after the task text, pick the suggestion, and the typed word goes and the line becomes `- [ ] [[Task title]]`. It works from a phone keyboard, in Notes and in the Tasks pane, and is only offered at the end of a checkbox line (not on other lines, or inside a web address).

## [2.40.0] - 2026-12-01

### Removed
- **Download as Word (.docx)** on a note's ⋯ menu and in Go to…, with the Word file writer. Copy as formatted text (pictures included) pastes into Word, Docs and email, and Print or save as PDF stays.

## [2.39.0] - 2026-12-01

### Removed
- **Export CSV and Export JSON** in the Tasks filters panel. Select tasks and Select all shown stay. Your tasks are ordinary files, so nothing is lost from your vault.

## [2.38.0] - 2026-12-01

### Removed
- **The Insight screen:** the activity heat map, month totals, folder sizes, the drill-down lists and the CSV and JSON export of those numbers. Overdue and the day's priorities are on Home and in Tasks, and Search answers "what did I touch" with `modified:week`.

### Changed
- **Fields to tidy moved to Vault health.** The list of notes that write a field differently from the standard names, with a Fix button on each line and Fix all, was only on Insight. It is now the last check in Vault health, and works the same way: each fix changes one line in one note, only when you press it.

## [2.37.0] - 2026-12-01

### Removed
- **The Timeline view and Phases.** A project has List, Board, Notes and Activity. Tasks are no longer grouped or filtered by phase, the status column no longer lists phases, and a heading above a task or a `phase:` key is no longer read as one. The `phase` column is gone from the CSV and JSON task export, and Vault health no longer offers to rename `milestone`, `section` or `stage` to `phase`. Your notes are untouched: the headings and keys are still there.

## [2.36.0] - 2026-12-01

### Removed
- **The draw.io Edit diagram helper.** A `.drawio.svg` or `.drawio.png` is now a picture like any other image: it still shows in the note and moves with it, and dropping an SVG saves it with its own name, but there is no Edit diagram button and the picture is no longer redrawn when you come back to the window.

## [2.35.0] - 2026-12-01

### Removed
- **A project's Report and Export notes buttons.** The project page already shows its progress, next action and overdue, and Copy as formatted text and Download as Word still work on any one note. Reports saved earlier under `reports/` are ordinary notes and stay where they are.

## [2.34.0] - 2026-12-01

### Removed
- **Three items on a note's ⋯ menu:** Download as markdown, Download as a web page, and the switch that kept tags in copies. Copy as formatted text, Download as Word and Print or save as PDF stay, and copies and Word files always leave out the frontmatter and the #tags, @people and due: markers. A note already is a markdown file, so nothing is lost from your vault.

## [2.33.0] - 2026-12-01

### Added
- **Next meeting…** on a meeting note: makes the next dated note from your Meeting template, with `series:` and `previous:` (a link to this meeting), the topics you tick under its agenda, and the open actions you tick carried over as task notes that both meetings link to (ticking one ticks both). It suggests the same gap as between the last two meetings, else a week, shows the file before it is made, and writes nothing until you press Make.
- **Previous and Next buttons** on a meeting note, from the `previous:` links (Next is worked out, never stored), and a Topics list in its side panel with when each topic came up before.
- **A Topics screen** (⋯ menu): every topic note with when a meeting last discussed it (dashed after two weeks), how many meetings, and its open actions. A meeting dated after today does not count as having discussed anything. A new **Topic** template (+ New, Topic).
- **The cheat sheet** has a Meetings and topics section, and explains a task line made its own note.

### Fixed
- The Calendar journal test no longer depends on the day of the month.

## [2.32.0] - 2026-11-30

### Added
- **Go to… also searches your text.** Type three or more letters and, under its own results (notes by title, screens, actions), it lists the first three notes and tasks that mention them, found the way Search finds them (so `tag:launch` and `due:today` work too), with the matching line beside each. Choosing one opens it at the task's line. A last row, "Search all notes and tasks for …", opens the Search screen with the same words. A note already listed by its title is not repeated, and an action on a named note ("move kick") does not search.

## [2.31.2] - 2026-11-30

### Fixed
- **A task that has not started yet is no longer counted as late** in the Board card's date chip, the Timeline's Overdue column (it now sits in the week it starts), Insight's overdue count and its drill-down, People's overdue count, and the project and portfolio overdue counts. It counts again on its start day.

## [2.31.1] - 2026-11-30

### Added
- **Right-click a task line in the editor to make it its own task note.** It works in Notes and in the Tasks pane. Only a checkbox line gets the menu; every other right-click, and Shift+right-click on a task line, keeps the browser's own menu (spelling, copy, paste). A line that is already a link to a task note is left alone.

## [2.31.0] - 2026-11-30

### Added
- **A task line can become its own note, and stay tied to it.** "Make this its own task note" (Tasks pane, or the Go to palette with the cursor on a checkbox line) creates the task note with the line's date, people, tags and status, and replaces only that line with `- [ ] [[Task note]]`. The task note says where it came from (`source: "[[Note]]"`), and its page shows `From Note › Heading`.
- **Ticking either one ticks both.** The task note's `status` is the task; the line's checkbox mirrors it. A tick made in the Tasks list, the note editor, or another program (picked up when the app checks for changes) is carried to the other file, following whichever was changed last. Each write is guarded and the readout shows both files' exact before and after lines.
- Tasks lists a linked task once. A `source:` link is read like any link, so renaming the source note rewrites it and a missing source shows in Vault health.

### Changed
- A link that spells out a whole path (`[[tasks/Pay rent]]`) now resolves to that exact note even when other notes end with the same words.

## [2.30.1] - 2026-11-30

### Added
- **`status:` on a task line behaves like `due:`** in the editor: `status:doing`, `waiting`, `todo` and `done` show as a chip, and typing `status:` offers the four values.

### Changed
- **The Calendar opens on the current month** whenever you arrive from another screen, with today selected.
- **Faster, tidier checks:** the duplicate phone-fit tests are one test, and CI runs the quick checks and the browser tests in parallel (two shards). `npm run e2e:quick` runs only the browser specs you changed; `npm run docs:assets` regenerates the screenshots and demo GIF.

## [2.30.0] - 2026-11-30

### Added
- **A Created filter** in the Tasks filters panel: tasks made today, in the last 7 days, in the last 30 days, older than 30 days, or with no created date, with counts and a chip to remove it.

### Fixed
- **Searching finds tasks that have no date.** Typing in the Tasks search box only searched inside the view you were on (Today, say), so a task with no date, such as one in a meeting note, could not be found from there. Search now looks through every date. Other filters you chose (status, person, tag) still apply.

### Changed
- **Overdue, Today and Upcoming no longer overlap.** Today used to include everything overdue and the next seven days (20 tasks when 13 were overdue), so clicking Overdue and then Today looked the same. Today is now what is due today, Overdue is before today, Upcoming is after today, and No date has none.
- **Tasks opens on All, grouped by date** (overdue, due today, this week, later, no date), so the whole day's picture is there when you start without clicking a count.
 - 2026-11-30

### Fixed
- **Suggestions in the task editor.** In the Tasks split view, typing a date, a status or a person (for example `due: fr` or `status: d`) showed the suggestions for a moment and then lost them. The autosave redrew the task list when a saved edit changed something the list shows (a date, a status), and the redraw closed the suggestion box. The list now waits until you leave the editor to catch up, so the editor behaves exactly as it does on the Notes page.
 - 2026-11-30

### Added
- **A split view for tasks.** On a wide screen, clicking a task now opens its whole file in the live editor on the right, with the list staying put. It is the same editor as Notes: it autosaves, keeps history and offers type-ahead, and a task line inside a note opens that note at its line. **Open in full ↗** goes to the Notes page at that line, and ✕ closes the editor. The exact lines, Reschedule and Move to Trash are under **Details**. When you tick a task or move its date from the list, what you have typed is saved first and the change is then brought into the editor, so the two cannot conflict, and an edit that changes a task's title, date, status or priority updates the list after it saves. On a phone nothing changes: the task opens as a sheet.

### Changed
- Clicking a task's title on the Tasks screen used to open its note; it now selects the task and opens the editor beside the list (Open in full is one click away, and the **E** key still opens the note).
 - 2026-11-30

### Changed
- **The Calendar shows everything, and the Journal screen is gone.** The Calendar opens on the **Agenda** (the past two weeks and the next thirty days) with journal entries (▪), notes (◇) and tasks (☐) all showing, and a switch for each kind. A task runs from its `start:` to the day it was finished, or if unfinished to its due date, or sits on its due date alone with no start. A journal is on its day, a meeting on its `date:`, and any other note on the day in its `created:` line. The day panel can start a journal for a day (today's at once, another day asks first), and the bar has **Open today's journal**. Home's journal buttons are unchanged, and **All journals** opens the Calendar. Journal is no longer in the ⋯ menu or the phone More sheet, and a journal note's **‹ Calendar** button comes back to the calendar.
 - 2026-11-30

### Changed
- **Explore connections is in the ⋯ menu.** The graph of linked notes was still there (the Explore switch inside Search, or ⋯ More → Explore related on a note) but nothing in the header pointed to it. It now has its own entry in the ⋯ menu and in the phone's More sheet.
- **The ⋯ menu reads better.** It is wide enough that "Check for changes" and "Change folder or service…" no longer wrap, with their quiet line underneath.

## [2.27.0] - 2026-11-30

### Removed
- **Sub-projects.** They were confusing, so they are gone: no ↳ rows, "Part of" line, Sub-projects section, **+ Sub-project** button, **Not a project** button, **Sits inside** list in the New project form, or rule that a parent must wait for its sub-projects before closing out. A project is a folder with an `index.md` marked as a project, and the folders inside it are just folders for its notes: everything in them, however deep, belongs to the project and counts in it. A folder with its own `index.md` inside a project is an ordinary note, not a project, so a folder you only meant to hold notes never shows up on Projects. Every active project is now numbered. Nothing in your files changes. A `type: note` line that **Not a project** may have written stays, and is harmless. - 2026-11-30

### Fixed
- **Open a folder could do nothing after you picked the folder.** The app remembers the folder you chose in a small browser database. In 2.21.8 that database needed an upgrade, and the upgrade waits for any other tab with an older copy of the app (such as one still open on Plainfile) to let go, which it never does, so opening a folder waited for ever. It now stops waiting at once and carries on without the saved copy, other tabs are asked to let go, connections are closed when finished, and the folder step gives up waiting after three seconds. If you saw this, closing the old tab also fixes it; after this update you do not need to.
 - 2026-11-30

### Added
- **Each project shows its next action.** On a project card, on Home's Projects card and under the project's name: the open task to do next, and clicking it on the project page opens the task. A task under way comes first, then the higher priority, then the earlier date; a task that is waiting on someone, or whose `start:` day has not come, is chosen only when nothing else is open. A project's sub-projects count toward it, and a project with nothing open shows none. The side list that was called "Next up" (the next three by date) is now "Due soonest", so the two do not look like the same thing.

## [2.25.0] - 2026-11-30

### Added
- **An Inbox.** A new tab (and a phone tab) for what you captured and have not decided about: quick notes in `inbox/` and task notes with no project, date or tags. Each one has a card with **File** (pick a project and tags), **Do it** (a due date, for tasks), **Not now** (Tomorrow or Next week: it writes `start:` and the item returns that day), **Keep as a note** (moves it to `notes/`, fixing links) and **Discard** (to the trash, with Undo). Every choice is one guarded edit and shows the exact lines it changed. The capture box is on the page too. The count shows on the tab.

### Changed
- **What counts as unfiled.** A task note with a due date or a tag has been decided about, so it no longer appears in the Inbox, Home's Inbox card or the weekly review's triage step. Home's "Needs filing" card is now the Inbox card and opens the Inbox.

## [2.24.2] - 2026-11-30

### Changed
- **A Search icon in the header, and a quieter Home.** Search is a magnifier beside Go to… and the Calendar icon, on a phone too (where the name drops out of the header on a narrow screen to make room). Home no longer has a row of shortcut buttons (the note count, All tasks, Search, Explore, Weekly review, Upcoming): each is one tap away in the header, the ⋯ menu or Tasks, and Explore is a switch inside Search.
 - 2026-11-30

### Added
- **The first screen says what tendfile is for.** Before asking for a folder or a service, it now says "Tend to what matters. A personal productivity environment built on files you own." with three lines: your files stay yours, one calm place, and private by design.
- **Product documents.** `docs/PRODUCT.md` (purpose, audience, promises, non-goals and the feature test), `docs/INFORMATION-ARCHITECTURE.md` (the four objects, the screens and their jobs) and `docs/ROADMAP.md` (done, next, later and deferred), linked from the README.

## [2.24.0] - 2026-11-30

### Changed
- **A simpler header: four places, a Calendar icon and one ⋯ menu.** The tabs are now Home, Tasks, Projects and Notes. Calendar is an icon beside Go to… (on a phone too). Everything else is in one **⋯** menu: Search, Journal, People, Weekly review, Insight, Vault health (with its count), the cheat sheet, Check for changes, Change folder or service, and the Light | Dark | Auto switch. The separate ? button, theme switch and More tab are gone from the header. On a phone the bottom bar keeps its More sheet, without the Calendar entry that moved to the header.
 - 2026-11-29

### Fixed
- **Vault health no longer says "16 things" above an empty list.** It always opened on Broken links, even when the things worth a look were somewhere else (16 orphan notes, say), so on a phone, where the list of checks is folded away, it looked empty. It now opens on the first check that has something in it, and the line at the top says where they are, for example "16 things worth a look (orphan notes: 16)".

## [2.23.4] - 2026-11-29

### Changed
- **The Quick note shortcut says Option+N on a Mac.** It is the same key as Alt+N on Windows and Linux, and it already worked on a Mac; only the label said Alt. The labels in **+ New** and Go to… now use the name your computer uses, and the cheat sheet (?) lists the shortcut.

## [2.23.3] - 2026-11-29

### Changed
- **Main projects and sub-projects look different.** On Projects a card now says "Sub-project of Home Lab", and a main project says how many sub-projects it has. Home lists each main project with its sub-projects indented under it, marked ↳, so you can open one straight from Home. The main project's open count still includes its sub-projects.

## [2.23.2] - 2026-11-29

### Changed
- **The note list on the left only finds notes.** It had a Quick note button beside the filter box, which mixed making a note into a panel for filtering. Quick note is still on the Notes page, on Home, under **+ New**, in Go to… and on Alt+N.

## [2.23.1] - 2026-11-29

### Added
- **Not a project.** A folder is listed as a sub-project when it has an `index.md` inside a project, even without project frontmatter. If that is not what you meant (a docs folder, say), open its page and press **Not a project**: it adds one `type: note` line to that note, and the folder is no longer listed. You can write the same thing by hand: an `index.md` with any other `type:`, or `project: false`, is never made a sub-project. A note that is a project by its own frontmatter has no such button.

## [2.23.0] - 2026-11-29

### Added
- **Make a sub-project from + New.** The New project form has a **Sits inside** list of your existing projects. Pick one and the new project is made as a sub-project, filed inside that project's folder, with the same name and goal you already typed and a preview of the path. Leave it on "Nothing" for a project of its own. Only folder projects that are not already sub-projects are listed, because sub-projects are one level deep.

## [2.22.2] - 2026-11-29

### Fixed
- **Sub-projects that were not marked as projects now show on Projects.** A folder with an `index.md` inside a project's folder is its sub-project, even when its index has no `type: project`, `active:` or `sortOrder:`. Before, only folders marked as projects were listed, so a Home Lab project with Minecraft Server and Jellyfin folders showed none. Their tasks count in the parent, and an `index.md` outside a project is still an ordinary note.

## [2.22.1] - 2026-11-29

### Changed
- **The name tendfile is used everywhere you read it.** The command line tool is now `npm run tendfile -- today` (the old `npm run plainfile` still works), its help says `tendfile`, the package is named `tendfile`, and the planning mockups in `docs/` say tendfile. The README no longer says the live address keeps its old name. The hidden `.plainfile/` folder inside a vault, and the saved settings in your browser, still use the earlier name so nothing you have is lost; renaming them is a separate migration.

## [2.22.0] - 2026-11-29

### Added
- **Start dates.** `start:2026-12-01` on a task (or `start:` in a task note) says it is not relevant before that day. Until then it is not overdue and not for today, whatever its due date says: Overdue, Today and the weekly review leave it out, its row says "starts Dec 1", and it waits in a collapsed **Starts later** group when tasks are grouped by date. It is still in All tasks and returns to the normal views on its start day. Quick add takes `start:mon` or `start:2026-12-01`. tendfile also reads todo.txt's `t:2026-12-01`, Obsidian Tasks' `🛫 2026-12-01` and Dataview's `[start:: 2026-12-01]`, and never rewrites them.

## [2.21.9] - 2026-11-29

### Changed
- **The Go to box no longer suggests typing a task.** Its hint read "Open a note, or type a task: Call Dana @dana due:friday", which made searching for a note feel like creating a task. It now says "Go to a note or screen". Typing a task there still works, and is listed in the cheat sheet.

## [2.21.8] - 2026-11-29

### Fixed
- **Two folders with the same name no longer share a saved index.** The speed-up that remembers what is in a folder was filed under the folder's name, so two different folders both called "Notes" used the same drawer. Each folder you open now gets its own id, found again when you reopen it.
- **The saved indexes no longer pile up.** A folder not opened for 90 days loses its saved index, and indexes saved under the old name-only scheme are cleared. The first open of a folder after this update re-reads its files once.

## [2.21.7] - 2026-11-29

### Fixed
- **Closing or leaving the tab right after typing no longer loses the last words.** Notes autosave a moment after you stop typing, and a tab closed inside that moment could drop what you had just typed. The note is now saved the instant the page is hidden or closed.

## [2.21.6] - 2026-11-29

### Removed
- **Mermaid diagrams.** A fenced `mermaid` block was drawn under its code, but the feature was never used or tested against real notes, and it was the only thing loading a script from outside the app. It is back in the backlog. A `mermaid` block is now just a code block, and nothing in your files changes. Pictures saved from draw.io are unaffected.

## [2.21.5] - 2026-11-29

### Security
- **The shipped app can no longer be pointed at a different Mermaid file.** The test stand-in for loading Mermaid skipped the integrity check and was present in the published bundle. It is now compiled in only for the browser tests, so the live app always loads the pinned file with its hash.
- **GitHub checks the dependencies for known vulnerabilities** on every run (`npm audit`, production packages), and checks that the built app has no test hooks.

### Changed
- `yaml`, `typescript`, `vitest`, `tsx` and `@types/node` are pinned to exact versions, as the project rules say.

## [2.21.4] - 2026-11-29

### Changed
- **The browser tests on GitHub retry a failing test twice.** One unrelated test once failed on a browser-storage hiccup, which blocked that version's release. A test that fails every time still fails the build; only a one-off no longer does.

## [2.21.3] - 2026-11-29

### Fixed
- **The People table could still be wider than a phone** with some fonts. Its columns are now fixed, so no font or long name can push it past the edge.

## [2.21.2] - 2026-11-29

### Fixed
- **A phone pass over every screen.** Notes: note names and their folders are stacked instead of run together, and the "A to Z" switch no longer wraps. Insight: the activity grid fits its card. Vault health: the empty box at the top is now a "What was checked" button. Journal: the header no longer breaks "November 2026" and the Entries button across lines. People: the table fits (Notes and Last seen are on a person's page). Chips and small buttons are at least 32 px tall to tap.

## [2.21.1] - 2026-11-29

### Fixed
- **Weekly review on a phone:** the fourth step tab ("4. Plan the week") was cut off at the edge; the four tabs now sit two by two. A "was due …" tag no longer breaks across two lines.

## [2.21.0] - 2026-11-29

### Changed
- **The weekly review says what it wants.** Each step opens with a bold line and a count ("2 tasks are overdue", "Pick a new day for each, or mark it done"), the header says "Step 2 of 4", and Next names where it goes ("Next: Waiting on"). **Slipped** is now **Overdue**.
- **Each task is a card** with the same layout on every step: the title and "was due Wed 25 Nov", then a labelled **Move to** line (Tomorrow, Next week, or pick any date) and quiet **Done** and **No date** links, so finishing a task is no longer the loudest button. Waiting on has **Check again** and **Arrived**.
- **Handled rows say what happened.** A task you deal with collapses to one line ("Stuff moved to Tomorrow") with **Undo**, the count goes down ("1 of 2 handled"), and when none are left the step says **All caught up**.

## [2.20.5] - 2026-11-29

### Changed
- **Notes on a phone.** With **All notes** open, the list now uses the whole screen instead of a small scrolling box, and the page below no longer repeats Recent, Modified today and Folders (they come back when the list is closed). The hint no longer says "Press Ctrl+P… right-click"; on a phone it says to tap Go to… or open All notes.

## [2.20.4] - 2026-11-29

### Fixed
- **Notes would not open after an update ("Failed to fetch dynamically imported module").** When a new release is published while a page is open, the page asks for a part of the app (the editor) that the new release has replaced, and it is gone. tendfile now notices this and reloads the page once to pick up the new version, instead of showing the error on every note. If the reload does not fix it, it says to reload.

## [2.20.3] - 2026-11-29

### Fixed
- **On a phone the bottom bar is back when a note is open.** Opening a note (from a task, say) hid Home, Tasks, Projects, Notes and More, so there was no quick way to another screen. The bar now stays, and steps aside only while the on-screen keyboard is up, so typing keeps its room.
- **A checkbox with no text is not a task.** A line that is only `- [ ]` showed in Tasks as a blank row. It now waits to be a task until it has text.

## [2.20.2] - 2026-11-29

### Changed
- **"Open another folder…" is gone from the ⋯ menu and the phone's More sheet.** **Change folder or service…** does the same job and more: the first screen has Open a folder, Dropbox, OneDrive and the sample vault.

## [2.20.1] - 2026-11-29

### Changed
- **The repository and the live address moved.** The code is at `github.com/adambeltz2/tendfile` and the app at `adambeltz2.github.io/tendfile/`. The footer's GitHub link, What is new, the release notes, the README and the docs use the new addresses. Sign-in to Dropbox and OneDrive needs the new address registered as a redirect address (see their docs); folders, notes and your Dropbox files are unaffected. A browser treats the new address as a different site, so saved settings, the installed copy and a saved folder permission start fresh there.

## [2.20.0] - 2026-11-28

### Changed
- **Reloading reopens Dropbox or OneDrive.** If a service was the one open, a reload or a new visit opens it again without a click (the sign-in is already saved). **Change folder or service…** and opening a folder clear that, so you land on the first screen next time.

## [2.19.1] - 2026-11-28

### Added
- **Vault health can fix a picture or diagram moved outside the app.** Under Missing images, when exactly one unused file has the same name, a button "Point to …" rewrites only that link's address (with the exact lines shown). With two candidates, or none, nothing is guessed.

## [2.19.0] - 2026-11-28

### Added
- **`![[picture.png]]` shows as a picture.** A wiki-style embed of a picture file (`png`, `jpg`, `gif`, `webp`, `svg`, `avif`, `bmp`, including a `.drawio.svg` diagram) on a line of its own is drawn in the note, found by its name like a link, with `|text` as its description. `![[a note]]` stays as text.

## [2.18.1] - 2026-11-28

### Changed
- **"Keep it" on the file name notice is remembered.** A note you keep named differently from its title stops being flagged, in this browser, for that folder. It used to come back on the next visit.

## [2.18.0] - 2026-11-28

### Added
- **A way out of the open folder or service.** **Change folder or service…** (in the ⋯ menu on a wide screen, in More on a phone) goes back to the first screen, where you can open another folder, Dropbox, OneDrive or the sample vault. Before, only "Open another folder…" existed, and only where the browser can open folders, so a phone could not leave Dropbox for another service. Nothing is closed, deleted or signed out.

## [2.17.0] - 2026-11-28

### Added
- **The Notes list can be one flat list.** A switch under the filter box arranges it by **Folders** (as before), **A to Z**, **Changed** (Today, Yesterday, Earlier this week, Earlier this month, Older) or **Type** (projects, people, tasks, meetings, journals, notes). In the flat views each row shows its folder (or the time, for today) in small type. The list says how many notes there are, shows 100 at a time in the flat views (300 in Folders) with "Show N more", and your choice is remembered in this browser.

### Fixed
- **Folders listed the top level twice** when a top-level note's name sorted after a folder's (such as `old.md` after `Personal/`). A folder's notes are now together.

## [2.16.0] - 2026-11-27

### Added
- **A note says when its file name and title disagree.** If the title written in a note (`title:`) says something different from the file name, a small notice offers **Rename the file to “…”** (it opens Rename with that name ready, with the usual link preview and Undo) or **Keep it** for this visit. Names that match in spirit (case, spaces, hyphens: "Pricing research" and `pricing-research.md`) and project `index` notes are not flagged. Nothing is renamed on its own.

### Fixed
- **A title made only of digits was ignored.** `title: 1234567` is a number to YAML, so the note was still called by its file name (`1`) in lists and search. It is now read as the title.

## [2.15.1] - 2026-11-27

### Fixed
- **A task tagged #followup now shows in Follow-ups.** Typing `doing things #followup` in the one-line add makes a task, and Follow-ups listed only lines that are not checkboxes, so the task never appeared there. Follow-ups now include any open task tagged `#followup` (a task made with the one-line add, or a checkbox line), and it leaves the list when it is done. It stays in Tasks as before. Home's Follow-ups card, the Tasks Follow-ups view and a project's follow-ups all follow.

## [2.15.0] - 2026-11-27

### Added
- **OneDrive, ready to switch on.** Open a vault stored in OneDrive (a personal account, or a work or school one) from any browser, including iPhone and Safari. A save is sent with OneDrive's own revision, so an edit made on another device is refused, never overwritten; large images go up in pieces; the first screen has a **OneDrive** card with an optional folder. The card appears once the site has a registered Microsoft app: the steps, and the one public ID to send, are in `docs/ONEDRIVE.md`. A copy of tendfile can build its own in with `ONEDRIVE_CLIENT_ID`, or paste one under "Use my own OneDrive app". Microsoft ends a browser sign-in after a day, so tendfile says so and offers to sign in again.
- **Google Drive: the choices written down** (`docs/GOOGLE-DRIVE.md`). It is not built: Google's rules for a page with no server leave one route with hourly sign-ins, no "only if unchanged" write, and a script that cannot be version-pinned. It needs your decision.

### Changed
- Sign-in code shared by Dropbox and OneDrive: the token request takes the provider's address and scope. Dropbox behaves as before.

## [2.14.0] - 2026-11-27

### Added
- **draw.io diagrams in a note.** A diagram saved from draw.io as `name.drawio.svg` (or `.drawio.png`) shows in the note like any picture, and gets an **Edit diagram** button. Drop or paste the file into a note (it keeps its own name in `_attachments/`) or link it with `![](path/flow.drawio.svg)`. The button copies where the file is, so you can open it in draw.io (desktop, the web app or the VS Code extension); when you come back to tendfile the picture is redrawn with your changes. tendfile never edits the diagram itself, and moving the note rewrites its link and leaves the file where it is.

### Fixed
- **A note that already had a picture in it showed only the picture's description when opened.** The picture's loader was attached a moment too late for the first draw, so only pictures added after the note was open appeared. They now show on open.

## [2.13.2] - 2026-11-27

### Changed
- **A broad search shows the first 100 results, with "Show 100 more".** A word that matches thousands of notes used to draw a row for every one, which took over a second on a phone with 5,000 notes. The count still says how many matched ("230 results in 231 notes, showing the first 100"), and a new search starts from the first page again.

### Fixed
- **Home, Tasks and Projects were slow in a folder with many projects.** Each project read every note to work out what it covers, so the work grew with projects times notes. What every project covers is now worked out in one pass per change. With 5,000 notes and 125 projects, on a CPU slowed to phone speed: Home 0.85 s to 0.25 s, Tasks 1.2 s to 0.23 s, Projects 0.47 s to 0.23 s, and a broad search 1.6 s to 0.15 s (with the 2.13.1 changes).

## [2.13.1] - 2026-11-27

### Fixed
- **Big folders felt slow.** Tested with 5,000 notes and the CPU slowed to phone speed, the list of projects was worked out again every time it was asked for (and it is asked for on most screens). It is now worked out once per change. Opening the New form went from 2.4 s to 0.7 s, Tasks from 1.2 s to 0.4 s and Notes from 0.8 s to 0.15 s.
- **A broad search spent most of its time formatting dates.** One date formatter is now reused, which takes about 0.9 s off a search that matches thousands of notes.

### Changed
- `scripts/perf.mjs` has a `--screens` option that times opening every screen and a search in a large folder.

## [2.13.0] - 2026-11-26

### Changed
- **Plainfile is now tendfile** (always lowercase), with the tagline "tend your notes". The name changes everywhere you see it: the header, the browser tab ("Tasks · tendfile"), the install name, the footer, the cheat sheet, the README and the docs. The header now shows a small copy of the app icon before the name; the app icon itself is unchanged.
- **Nothing you have breaks.** The `.plainfile/` folder inside a vault (history, trash, templates), a template's `plainfile:` settings, saved settings in the browser, the live address and the GitHub repository all keep their old names for now, so existing folders, installs and sign-ins keep working.

### Added
- **Getting started** (docs/GETTING-STARTED.md): what a task, note, journal, meeting, project and person are, and your first five minutes. Linked from the README.

## [2.12.2] - 2026-11-26

### Fixed
- **The Board's Done column was empty while Show done said there were finished tasks.** A date view (Overdue, Today, Upcoming, No date) leaves out a finished task with no date, so Done showed nothing. The Done column now ignores the date view and lists the finished tasks that match your other filters (people, tags, project, search).

### Changed
- **The Board on a phone is one column of full-width cards**, not a squeezed 2 by 2 grid. An empty column shrinks to a single short line.

## [2.12.1] - 2026-11-25

### Changed
- **Calendar is in the header and Journal is under More.** The tab between Notes and Search is now Calendar; Journal moved to the More menu (the Journal button on Home is unchanged).
- **One click opens a journal.** Clicking a date in the Journal list, or a day with a dot in the calendar, opens that journal straight away. A day with no journal is still selected first, with the option to make it.

## [2.12.0] - 2026-11-25

### Added
- **Edit a table as a table.** Click a cell and type. Tab and Shift+Tab move between cells (Tab in the last cell adds a row), Enter moves down (in the last row it adds a row), Shift+Enter is a line break, and Escape leaves. A toolbar above the table you are in adds and deletes rows and columns, aligns a column left, centre or right, and has Bold, Italic, Code and Link; **Show markdown** swaps that one table to its lines. A cell can hold any inline markdown: you see and edit its plain text, and it is drawn formatted (bold, italic, code, links, `[[links]]`) when you leave it.
- **`/table` asks how big.** A hover grid or Columns and Rows boxes (a header row is always included); Insert makes the table and puts the caret in the first heading, Cancel takes the typed command away.
- Only the lines of the table you edit are rewritten, a row you did not change keeps its own text and padding, a typed `|` is written as `\|`, and a table with a row that has more cells than its header is left as text, so nothing is ever dropped.

## [2.11.0] - 2026-11-25

### Added
- **A Journal tab** between Notes and Search (under More on a phone). It opens a month calendar with a dot on every day that has a journal, and a list of the dates on the left. Pick a day and open its journal. A day with no journal asks before making one from the Daily journal template; today's can be started at once. A journal's header has **‹ Journals** to come back.
- **A Journal card on Home** with one button: **Open today's journal** (or the latest one, with **Start today's journal** beside it), plus Yesterday and All journals.

## [2.10.1] - 2026-11-25

### Added
- **A Calendar link on the Tasks screen**, at the right of the tab row (Tasks, Board, Timeline, Notes, Activity) and in the View menu, so the calendar is one click from your task list. On a phone it is in the View menu.

## [2.10.0] - 2026-11-25

### Added
- **The browser tab names where you are.** With a note open the tab reads the note's title (and follows a rename), in a project it reads the project, and elsewhere it reads the screen, for example "Tasks · Plainfile".

### Fixed
- **A journal entry is no longer listed as a meeting.** On a person's page, a journal note that names them now appears under its own **Journal** heading, newest first. **Meetings** is for meetings (dated notes that are not journals), and the meetings count at the top no longer includes journal entries.

## [2.9.0] - 2026-11-25

### Added
- **Companies you have used before are offered as you type.** In the New person form, the Company box lists the companies already written in your notes (most used first) and fills in the one you pick exactly as written, with its capitals and spaces. The same list appears after `company:` in a note's frontmatter.

## [2.8.3] - 2026-11-25

### Changed
- **People are written as lower-case, hyphenated names again.** A new person note from the Person template is filed as `people/eric-zinn.md` and keeps `title: Eric Zinn`, so the file name is the same form an `@mention` takes. The people of a new meeting (`Eric Zinn, @Ken Moore`) are written as `people: [eric-zinn, ken-moore]`. Matching never depended on this (a person is found by their name with case, spaces and hyphens ignored), so existing files with spaces keep working; this only keeps what the app writes tidy and easy to use in other tools.

## [2.8.2] - 2026-11-25

### Fixed
- **Search no longer lists the same result twice.** A task that is its own note showed up once as the note and once as the task. It now shows once, as the task (with its tick box and date). A note that matches only by its body text still shows as a note.

## [2.8.1] - 2026-11-25

### Fixed
- **The "What changed on disk" readout no longer follows you around.** After ticking a task or changing a date, the readout stayed on screen when you tapped a date count, picked a filter, switched view or changed Group by or Show done, and when you moved to another screen. It now clears as soon as you look at something else, and still shows right after the change itself.

## [2.8.0] - 2026-11-25

### Changed
- **A simpler Tasks screen, on a phone and on a wide screen.** The list comes first, and everything else is one tap away.
  - **One filters panel** replaces the project rail, the eight view chips, the five tiles and the "More filters" drawer. On a wide screen it is docked on the left (**« Hide** folds it away); on a phone it is a flyout from the left with **Show N tasks** at the bottom. It holds Show done, Show (All, Late, Today, Upcoming, Inbox, No date, Follow-ups), Status, Project (with sub-projects), People, Tags, Priority, Phase, and Select and Export. Every choice shows a count.
  - **Four date counts** (Overdue, Today, Upcoming, No date) sit above the list and filter it when tapped. Tap again to clear.
  - **Search and View on one line.** The **View** menu has List, Board, Timeline, Notes and Activity, Group by, and **Detailed rows**.
  - **Short rows.** A row is the title and one line (date, people, tags, project, a status that says something, "1 of 3", repeat), with "3d late" on the right when late. Detailed rows brings back the status, added date and file chips, and is remembered on this device.
  - **Done is hidden by default**, with a **Show done** switch at the top of the filters panel. The Board still has its Done column.
  - **The selected task** fills the right column on a wide screen (Reschedule, its lines in the file, Open note) and slides up as a sheet on a phone, where a tap now selects a task and Open note is in the sheet. The project's progress shows when no task is selected.
  - The "All tasks" title block and project picker are gone (the filters panel has the project list), and the tab row is hidden on a phone (the View menu has the views).

### Added
- **Move to Trash for a task that is its own note**, in the selected task's panel, with Undo. A task line inside another note has no file of its own, so it has no such button.

### Removed
- The five tiles (open, overdue, done, notes, follow-ups) on the project hub: the date counts, the tab labels and Show done cover them. The Waiting quick view is now **waiting** under Status.

## [2.7.1] - 2026-11-24

### Changed
- **The Plainfile name in the header is a button to Home**, on a wide screen and on a phone.

## [2.7.0] - 2026-11-24

### Changed
- **A simpler Tasks screen on a phone.** The list now comes first: no "All tasks" title block or project picker on All tasks (the bottom bar says where you are), no Quick note button beside the quick add (it is under **+ New**), the quick views are one row you swipe sideways instead of two, the filter box and Group by share one line, and each task shows just its title, date, people and tags, plus a status when it is not a plain "todo". The "added" date and the file path are hidden on a phone; tap the title to open the note. Wide screens are unchanged.

## [2.6.1] - 2026-11-24

### Changed
- The header button is **Go to…** again, not **Add or go to…**. It still opens the same box (Ctrl/Cmd+P): type a note name to open it, or a sentence to add a task. Adding is also under **+ New** and in the quick add on Home and Tasks.

## [2.6.0] - 2026-11-24

### Added
- **Sub-projects.** A project folder inside another project's folder is a sub-project, one level deep. **+ Sub-project** on a project's page files a new one inside it. The parent's page lists its sub-projects and counts their tasks and notes; a sub-project's page links back to its parent. They show indented under the parent in the project list, the Projects rail and the project picker, and are not numbered. A project cannot be closed out while one of its sub-projects is still open (the button is disabled and says why), and closing a sub-project does not move its folder.

### Changed
- **Home is laid out in two columns.** Today is a column on the right and the smaller cards (Pinned, Projects, Needs filing, Waiting on, Follow-ups) sit together on the left, so the cards below a long Today list are no longer pushed off the first screen. On a phone Today comes first. Home shows only top-level projects.

## [2.5.0] - 2026-11-24

### Changed
- **One drawer for the extra controls.** The separate **Filter & group** button on Tasks and on each project is gone. Its contents now live in the one folded drawer under the filter box: **More filters, select and export** on the Tasks list (Hide done, Select tasks, Export, then Priority, People, Tags, Phases and Status), and **More filters** on the Board. It still opens by itself while a filter from it is on.

### Added
- **The Board has the quick views.** All, Late, Today, Upcoming, Waiting, Inbox, No date and Follow-ups sit above the Board as they do above the list, so you can show only your Inbox tasks, or only what is late, as cards.

## [2.4.1] - 2026-11-24

### Fixed
- **The header no longer jumps between screens.** Home, Search, Calendar, Insight and the other screens were centred in a narrower column than Tasks, Projects and Notes, so the title and tabs moved sideways every time you switched on a wide window. Every screen now uses the same width.

## [2.4.0] - 2026-11-24

### Added
- **Contents.** A note with two or more headings shows a Contents list in the side panel under Properties. Click a heading to jump to it; Hide folds the list away. It follows the note as you type, and nothing is written to the file. Headings inside code blocks, comments and frontmatter are not listed.

## [2.3.0] - 2026-11-24

### Added
- **Tables.** Type `/table` at the start of a line to insert a starter table. A markdown table is now drawn as a table while the cursor is elsewhere; click it (or focus it and press Enter) to edit the markdown. The file is not changed by looking at it, and X-ray shows the raw text. Tables inside code blocks, comments and frontmatter stay as text.
- **Priority in Properties.** A Priority list (None, A, B, C) and a **+ Priority** button on every note. Only the `priority:` line is written. The editor also suggests A, B and C after `priority:`.

## [2.2.0] - 2026-11-24

### Removed
- **Board screen** (under More). The Board tab on Tasks and on every project does the same job and also covers tasks written as checkbox lines.
- **Recent screen** (under More) and the Recent button on Home. The Notes screen already lists recent notes first, and Home shows where you left off.
- The **Overdue / Due this week / No date** buttons in the Tasks "Filter & group" drawer: the quick views above the list (Late, Today, Upcoming, No date) do this. A date filter that is on still shows as a chip you can remove.
- The per-project **Tidy** panel. Vault health and Insight still list and fix non-standard fields across the whole folder.

## [2.1.0] - 2026-11-24

### Changed
- **Quick note is the way to start a note.** The New menu no longer has a separate **Note** entry, and the Notes screen's **+ New note** button is gone: Quick note (one tap, or Alt+N) makes a note named with the date and time, ready to type, and you rename it afterwards. If you want a note with a name from the start, type the name in **Add or go to…** and choose **New note**; that still asks for the title.

## [2.0.1] - 2026-11-23

### Fixed
- The New menu still said a task "shows in Today"; it now says Tasks. The Note and Quick note descriptions now say how they differ: Note asks for a title first, Quick note asks nothing and names itself with the date and time.

## [2.0.0] - 2026-11-23

### Changed
- **Today is now part of Tasks.** There are three places that answered "what now?" (Home, Today, Tasks); now there are two. The **Today tab is gone**: the **Tasks** tab opens on its **Today** view, which shows what the Today screen did (late, due today and due in the next seven days), and old Today links, shortcuts and `?go=today` open it too. The quick views above the list are **All, Late, Today, Upcoming, Waiting, Inbox, No date and Follow-ups**, each with its count. Inbox is tasks that are in no project, and Follow-ups lists the `#followup` lines (also a new card on Home). The projects list stays on the left of Tasks; the folders and tags lists that Today had are in Notes and under "More filters".
- On the Tasks list, **click a task's title to open its note**, or click its date (or anywhere else on the row) to select it: the right-hand column then shows its lines in the file with Open note and **Reschedule** (Tomorrow, Next Monday, In a week, No date, or a date). The j / k / x / e keys and 1 2 3 0 for priority work there too.
- After a quick add on Tasks, the list switches to a view that shows the new task (Today for something due this week, Upcoming for later, All for no date).
- The Projects tab always shows the list of projects, and each project card has **Dashboard**, **+ Task** and **+ Note**. On a phone, Tasks is in the bottom bar with its open-task count.
- The footer shows how many notes were read and how long it took (it was in Today's side panel).

## [1.25.0] - 2026-11-23

### Added
- Quick views on the Tasks screen: **All, Late, Today, This week, Waiting, No date**, each with its count, right above the list. They were the Today screen's tabs and a drawer of filters; now one click shows them, in any project or across all of them. Switching view keeps the people, tags and words you had picked. Today means due today or late.

## [1.24.0] - 2026-11-23

### Added
- The header button **Go to…** is now **Add or go to…** (Ctrl/Cmd+P as before). Type a note name to open it, or type a task and the first choice is **Add task: …** with a one-line summary of what it will make (project, priority, due date, repeat, people, tags). A sentence, or anything using `@`, `#`, `+`, `due:`, `(A)` or `every`, puts Add task first; a short word puts the matching note first and Add task last. Enter adds it as a task note, the same as the quick add on Home.

## [1.23.0] - 2026-11-23

### Changed
- A calmer header: **Rescan** and **Open folder** are now one **⋯** menu with **Check for changes** and **Open another folder…**, so there are two fewer buttons before your work starts. The same words are in the More sheet on a phone.
- The number on **More** now says what it counts when you hover it or use a screen reader ("3 things to look at in Vault health").
- Plainer words: the panel beside Today is **In your file** (it was "Source on disk"), and the note menu item is **Show raw markdown (X-ray)**.

## [1.22.3] - 2026-11-23

### Changed
- The footer no longer has a Cheat sheet link, because the **?** button in the header opens the same page on every screen (and it is under More on a phone). The footer is now the version, What is new, Install and GitHub.

## [1.22.2] - 2026-11-23

### Changed
- Every link in the footer now opens in a new tab, so you do not lose your place: What is new, Cheat sheet and GitHub. What is new and the Cheat sheet are the app's own pages, so they open as their own small page (with an Open Plainfile button) even before a folder is open, and show your tags and keys if your folder opens there. The ? button in the header still opens the cheat sheet in the same tab.

## [1.22.1] - 2026-11-23

### Fixed
- Choosing People in the header now shows the list of everyone, not the last person you looked at. After opening one person (or renaming one), the People tab kept showing that person's page, so it looked as if nobody else was there. "All people" and the tab both go to the list.
- A note in a `people/` folder with no `type:` line now counts as a person note too. A note elsewhere that is only tagged #people does not.

## [1.22.0] - 2026-11-23

### Added
- **Repeating tasks.** Write `rec:1w` on a checkbox line (`d` days, `w` weeks, `m` months, `y` years; `rec:+3d` counts from the day you finish it), or `repeat: weekly` (or `1w`, `every 2 weeks`) in a task note. Finishing the task makes the next one, and the readout shows exactly what was written. On a checkbox line the next copy is added just below it (and its sub-items), unticked, with the new due date and today as its created date; unticking the finished one takes that copy away again if it is still unchanged. A task note stays a to-do and its due date moves on in the same file. A task that is several periods late makes one next task, due today or later, not one per missed week. Obsidian Tasks' `🔁 every week` is read but never rewritten. A bulk Mark done leaves repeating tasks alone, so you finish them one at a time. Lists show a ↻ chip.
- Quick add understands it: `Team sync every week`, `Check in every 2 weeks`, `Water plants daily`, and `Standup every monday` (weekly, first due next Monday). The preview says "repeats every week".
- **Pinned on Home.** Home has a Pinned card with your pinned notes (⋯ More, Pin to top), one click to open, and a hint on how to pin when there are none.

## [1.21.0] - 2026-11-23

### Added
- **Copy path** beside a note's path, and **Copy file path** in the ⋯ More menu, copy where the file is so you can paste it somewhere else. In Dropbox you get its Dropbox path. For a folder on your computer you get the full path, such as `C:\Users\you\Notes\inbox\Kickoff.md`: a browser cannot tell Plainfile where a folder is, so it asks once ("Folder location"), remembers the answer in this browser, and writes the slashes the way you typed it. The prompt also offers to copy just the path inside the folder, and ⋯ More → Folder location… changes the saved location.

## [1.20.1] - 2026-11-23

### Added
- A web address in a note is now a link in the editor, whether it is bare (`https://example.com/page`), in `<angle brackets>`, or written as `[text](https://example.com)`. Clicking it opens a new tab (with `noopener`). Nothing is written into your file, which stays plain markdown: no HTML tag is added. The full stop or bracket at the end of a sentence is not part of the link, and a click at the end of the line still just places the cursor.
- Links in copied formatted text, Word-friendly HTML and printed pages open in a new tab too, and bare web addresses become links there as well.

## [1.20.0] - 2026-11-23

### Added
- Finishing a task now records the day it was finished. Ticking a checkbox line adds `done:2026-11-23` to the end of the line; finishing a task note (or moving its card to Done) adds `completed: 2026-11-23` to its frontmatter. Reopening removes it. The "What changed on disk" readout shows both changed lines. Obsidian's ✅ date and Dataview's `[completion:: date]` are read too, and a task that already says when it was finished keeps that date.
- "Done per week" and the finished-tasks counts and lists in Insight use the real finish date where a task has one, and fall back to the old estimate (when its note last changed) where it does not. A task ticked in another editor has no date, which is fine.

### Changed
- Ticking a task now changes two things on its line: the box and the date, so the file is no longer "one character" different. Everything else in the file is still left byte for byte.

## [1.19.1] - 2026-11-23

### Fixed
- On Today, clicking a task that is already selected (or double-clicking one) now opens its note at that line. Before, a click only selected it, so it looked as if the note could not be opened. The panel on the right says so, and E still opens it.

### Changed
- The project page now uses the width of the window, and on the Board a column with no cards stays slim while the columns that hold cards share the room, so a few cards are not squeezed into narrow strips.
- An HTML comment in a note (`<!-- a note to yourself -->`, like the how-to in a new project) now shows greyed and italic in the editor, and is left out when you copy, print or export the note to Word or HTML. Comments inside code blocks are left alone.

## [1.19.0] - 2026-11-23

### Added
- Ctrl/Cmd+B makes the selection bold and Ctrl/Cmd+I italic in the editor: they wrap it in `**` or `*`, and pressing again takes the marks off (bold and italic together work too). With nothing selected they type a pair of marks and leave the cursor between them.
- A checkbox line can carry a status, the way it carries a due date: `- [ ] Draft the memo status:doing` or `status:waiting`. It shows as a status chip and in the project page's status grouping, bulk Set status works on it, and the project board moves it between columns. The word stays out of the title, ticking the box means done and removes it, and `#waiting` still works as before.

## [1.18.1] - 2026-11-23

### Fixed
- **+ Task** on a project page now opens the same New task form as + New, instead of a bare title and due date. It has a priority, people, tags and a due date (with Today, Tomorrow and Next week), the project is fixed to the one you are on, and you stay on the project page afterwards.
- The task line in that form (and in + New > Task) understands the one-line quick add: `(A) Call Dana @dana #launch due:friday` sets the priority, person, tag and date, and keeps them out of the title. Before, `@ada` was saved as part of the title.

## [1.18.0] - 2026-11-23

### Added
- Rename person. On a person's page in People, **Rename person** asks for the new name and previews every line that would change: each `@mention` in text and tasks, and each name in `people:`, `attendees:`, `owner:` and `assignee:`. Rename then rewrites just those names (one guarded write per note, line endings and everything else untouched). If the person has a note, it is renamed too with the links to it, its title follows, and the old name can be kept as an alias so old links still work. If the new name is someone who already exists, the preview says the two will become one. Undo puts the text changes back.

### Changed
- An `@handle` inside a fenced code block is no longer counted as a person.

## [1.17.5] - 2026-11-23

### Fixed
- Line breaks inside a paragraph are kept when you copy a note as formatted text, download it as Word or HTML, print it, or copy plain text. Lines such as a list of codes, one per line, used to run together into one long line.
- In focus mode, Details and Notes list now work: each opens its panel over the note, and a second press closes it. Before, they did nothing because the panels are hidden in focus mode.

### Changed
- The X-ray button is no longer in the note header. It is still in the ⋯ More menu as "X-ray (show raw markdown)", and on Ctrl/Cmd+Shift+X.

## [1.17.4] - 2026-11-23

### Added
- Every note in the Notes list (and in Pinned and Recent) has a small icon for what it is: a folder for a project, a head for a person, a tick box for a task, a speech bubble for a meeting, a calendar for a journal, and a page for any other note. The kind is read from the note itself (its `type`, its fields or its folder), so it follows whatever you change, and it is named for screen readers.

## [1.17.3] - 2026-11-23

### Added
- Each side panel on the Notes screen has its own « Hide / Hide » button, and when a panel is hidden a small tab on the window edge brings it back. The choice is remembered. (The Notes list and Details buttons in the note header still work too.)

## [1.17.2] - 2026-11-23

### Added
- A note's Properties panel has a People row, like Projects: type a name (several words are fine, "Ken Moore") and press Add, with type-ahead from the people you already have. Each person shows as a chip with an × to remove. It edits only the `people:` line of the frontmatter.

## [1.17.1] - 2026-11-23

### Changed
- A new project note now has a Milestones section under Goal, with the cursor placed there.
- A new project no longer starts with a blank placeholder task. The Tasks section holds a comment explaining how to add one (a checkbox line, or + Task for a task as its own note).

## [1.17.0] - 2026-11-23

### Added
- Priority, the todo.txt way: a capital letter in parentheses straight after the checkbox, `- [ ] (A) Call Dana`, or `priority: A` in a task note. A shows as an inverted badge, B bold outlined, C thin outlined, D to Z grey. Plainfile also reads the Obsidian Tasks emoji (🔺 ⏫ 🔼 🔽 ⏬) and never rewrites them unless you change that task's priority.
- Tasks sort by priority first (A, then B, then none), then by date, in every list.
- Start a quick add with `(A)` to set a priority. On Today, select a task and press 1, 2 or 3 to set A, B or C, and 0 to clear it. In a project, the Priority filter and the bulk bar set it for many tasks, with a preview and Undo.
- Each change edits one letter, shows the exact lines written, and leaves the rest of the file byte for byte.

## [1.16.2] - 2026-11-23

### Fixed
- A task that is still open now shows in the Tasks tab even when its project is archived. Only finished tasks of a closed-out project are left out of the list. Before, adding a task to an archived project made it vanish.

## [1.16.1] - 2026-11-23

### Fixed
- Close out and Reopen now show a working message at once ("Closing out the project…", then "Moving the folder to …") and ignore a second tap while files are written. Before, the confirmation just sat there until the folder move finished, which can take a while on Dropbox or a phone.
- The "Also move the project folder" line no longer breaks into pieces on a narrow screen.

## [1.16.0] - 2026-11-23

### Added
- **Pictures in the Word file.** A note's images (pasted screenshots and attachments: PNG, JPEG and GIF) are now embedded in the downloaded .docx at their real proportions, scaled to the page width, with the alt text kept as the picture's description. Images Word cannot show (SVG, WebP) still appear as `[image: description]`.

## [1.15.0] - 2026-11-23

### Added
- **Export a project's notes as one document.** **Export notes** in a project (beside Report) builds a single document: the project's title, a contents list, then each note as a chapter (its headings moved down a level, its frontmatter left out; task notes are in the status report). Copy it as formatted text, download it as Word, print or save as PDF, or save it as a note.

## [1.14.0] - 2026-11-23

### Changed
- **A faster first load.** The note editor (CodeMirror, most of the code) is now loaded the first time you open a note, so the main file is about 360 KB instead of 1 MB, and Home, Tasks and the other screens appear sooner. The installed app's offline copy includes the editor.

## [1.13.1] - 2026-11-23

### Added
- **Performance budgets in the unit tests** (`test/perf.test.ts`): on a synthetic 5,000-note vault, opening, task listing, search, Today, All tasks and the health badge must each stay within a generous time limit, so a change that makes any of them several times slower fails CI. Measured here: scan about 0.5 s, search about 25 ms.

## [1.13.0] - 2026-11-23

### Added
- **Fix all, with a preview, in Vault health.** When two or more broken links (wiki or markdown) have a close match, **Fix all N with a close match…** lists the exact line before and after for each, and writes only when you press Apply. Only link addresses change, each write is guarded, and a line that changed since is skipped, not forced.

## [1.12.0] - 2026-11-23

### Added
- **A search result opens with the match selected.** Clicking a result opens the note scrolled to the first place your first search word appears (on the task's line for a task), with that word selected.

## [1.11.1] - 2026-11-23

### Changed
- **The daily journal opens today's note if it exists** instead of offering a numbered copy. A template file can ask for the same with `reuse: true` in its `plainfile:` settings.

## [1.11.0] - 2026-11-23

### Added
- **Subtask progress.** A task with checkboxes nested under it (at any depth) shows "1 of 3" on its row in Today, Tasks and the project hub. The saved index is rebuilt once after updating.

## [1.10.0] - 2026-11-23

### Added
- **Reschedule from Today.** Choosing a task shows a Reschedule box beside it: Tomorrow, Next Monday, In a week, No date, or a date picker. Only the task's due date changes, and the exact line is shown.

## [1.9.0] - 2026-11-23

### Added
- **Insight time range.** Choose 13, 26 or 52 weeks for the activity grid, and step back through earlier months in the month card (‹ ›), where each count shows the change since the month before (+3, −1). The drill-down lists follow the month you are looking at.

## [1.8.1] - 2026-11-23

### Added
- **Keys for the Today list:** `j` and `k` move down and up the tasks, `x` ticks the chosen one, `e` opens its note. They do nothing while you are typing in a box. Listed in the cheat sheet.

## [1.8.0] - 2026-11-23

### Added
- **Fix broken markdown links, not only `[[wiki]]` ones.** In Vault health a broken `[text](path.md)` link with a close match gets a **Link to …** button that changes only its address (the text and any `#anchor` stay), written as the path from the linking note.

## [1.7.3] - 2026-11-23

### Added
- **App shortcuts.** When Plainfile is installed, pressing and holding its icon (or right-clicking it) offers **New task**, **Today** and **Search**, each opening the app on that screen (New task and Search focus their box).

## [1.7.2] - 2026-11-23

### Added
- **Create the note a broken link names.** In Vault health, a link that points nowhere has a **Create note** button: it makes the note (titled, dated, ready to fill in) beside the note that links to it. The linking note is not touched, and the list updates.

## [1.7.1] - 2026-11-23

### Added
- **Recent searches.** The Search screen lists the last eight searches that led you to a result, as chips that re-run with a click, with a Clear link. They are kept in this browser only.

## [1.7.0] - 2026-11-23

### Added
- **Tab and Shift+Tab nest list items.** On a bullet, numbered or task line, Tab indents the item and Shift+Tab takes it back out. On any other line they move focus as before. (Alt+Up and Alt+Down already move a line.)
- **Paste a web address over selected text to make a link:** select a word, paste `https://…`, and it becomes `[word](https://…)`.

## [1.6.5] - 2026-11-23

### Changed
- **Linked from shows the line itself.** In a note's Details panel each back-link now shows the linking note's title and the line the link is on, not just `path:line`, so you can tell what each mention says. Clicking still opens the note at that line.

## [1.6.4] - 2026-11-23

### Added
- **An Install button in the footer** for browsers that offer to install Plainfile as an app. It appears only while the browser is willing and the app is not already installed, and asks once.

## [1.6.3] - 2026-11-23

### Added
- **More template variables:** `{{weekday}}` (Monday), `{{day}}`, `{{week}}` (ISO week number), `{{month}}`, `{{year}}` and `{{datelong}}` (Monday 23 November 2026), beside `{{date}}`, `{{date+7d}}` and `{{time}}`. These names are now built in, so a template prompt with one of these names would be filled from the date instead of asked.

## [1.6.2] - 2026-11-23

### Added
- **Dates in plain words in the quick add.** End a line with `tomorrow`, `friday`, `next fri` (the Friday of next week), `on thu`, `in 3 days`, `in 2 weeks`, `next week`, `next month`, `end of month` or `eom` and it becomes the due date, shown in the preview and written as `due:YYYY-MM-DD`. Only the last words are read, so `Plan tomorrow's talk` is left alone, `@people`, `#tags` and `+Project` may follow the date, and an explicit `due:` always wins.

## [1.6.1] - 2026-11-23

### Fixed
- **The quick add box empties the moment you press Enter**, not after the save finishes. Typing the next task straight away could lose it; now it can't. If a line cannot be added (for example, an unknown `+Project`), it is put back in the box.

## [1.6.0] - 2026-11-23

### Added
- **Move a project's folder to the archive when closing it out, and back when reopening.** The confirmation has an "Also move the project folder to…" option (on by default, `archive/<name>`, the destination editable) with a live preview: how many files move and how many link lines in how many notes will be updated. Reopening a project that is under `archive/` offers to move it back (default `projects/<name>`).
  - Every file in the folder moves, notes and attachments, and every link that would break is rewritten, in the moved notes and in all the others: path wiki links (`[[projects/site/Plan]]`), markdown links and images. Links by plain name keep working untouched. A name clash with a note elsewhere is warned about.
  - It is applied in a safe order: copies first, then links elsewhere (each guarded by modified time), then the old files are removed last. If anything fails, the copies are removed and the old files are untouched. Version history moves with each note, and the emptied folders are removed.
  - Moving there and back leaves every file byte-for-byte as it began (tested).
- The engine is `src/folder-move.ts`; storage adapters can offer an optional `removeEmptyFolders`.

### Changed
- The Archived banner no longer says the files are untouched, since closing out can now move them.

## [1.5.2] - 2026-11-23

### Added
- **The open task count on a phone.** Tasks in the More sheet now shows the same small number as the desktop header.

## [1.5.1] - 2026-11-23

### Added
- **Word count and reading time** under a note's title ("320 words · 1 min read"), updating as you type. Frontmatter, code blocks and link addresses are not counted.

## [1.5.0] - 2026-11-23

### Added
- **A friendly error bar.** If something unexpected throws, a bar appears with what happened, **Copy details** (version, browser, screen size and the error, to paste into a bug report), **Reload** and **Dismiss**. Nothing is sent anywhere or collected.

## [1.4.2] - 2026-11-23

### Added
- **An accessibility check in the browser tests** (`tests/e2e/a11y.spec.ts`, `@axe-core/playwright`, dev only): axe scans 13 screens in light and dark against WCAG 2 A and AA, so a regression fails CI.

### Fixed
- Found by that check: file-name chips were too faint in dark mode and the greyed-out days of the Calendar month in light mode; the Calendar grid and the Insight activity grid used ARIA roles that did not fit their content; the sort state on the People and Projects tables was on the wrong element; and Home's week bars wrapped buttons inside an image role.

## [1.4.1] - 2026-11-23

### Added
- **`npm run coverage`** reports how much of `src/` the unit tests reach (`@vitest/coverage-v8`, dev only). Today: about 89% of lines, 78% of branches. The two files at 0% are `src/cli.ts` (tested by running the real command) and `src/fsa-storage.ts` (browser-only, exercised by the Playwright tests).

## [1.4.0] - 2026-11-23

### Added
- **Close out a project to the Archive.** A project's page shows its status (Active, or Archived with the date it was closed) and a **Close out** button; when every task is done it also offers to close the project. Closing out writes two lines in the project note (`active: false` and `completed: <date>`) after a confirmation, and nothing else changes, no file moves. **Reopen** undoes it.
- Archived projects are listed under **Archived** on the Projects screen and in the project rail, and their tasks are left out of the Tasks tab and Home. A task that is also in a live project stays.

## [1.3.1] - 2026-11-23

### Removed
- **The project drop-down beside the quick add.** Typing `+` already offers your projects as you type (`+Home` finishes to `+home-lab`), so the box was a second way to do the same thing, and a remembered choice could file the next task in the wrong place.

## [1.3.0] - 2026-11-23

### Changed
- **A calmer Tasks screen and project hub.**
  - The five numbers (open, overdue, done, notes, follow-ups) are buttons: each shows what it counts.
  - Filter, view and export controls are folded under **Filter & group**; the search box and Group by stay on top.
  - The long summary and the duplicate progress bar are gone, and the quick-add hint only appears while you type.
  - Each task row has one tick box; the select box only appears after **Select tasks**.
- **A small number on the Tasks tab** shows how many tasks are open.

### Removed
- **Saved views** (the View menu and Name this view / Save view). They were not wanted. Files already in `.plainfile/views/` are left alone and ignored.

## [1.2.1] - 2026-11-23

### Changed
- **The repository is now `adambeltz2/Plainfile`**, and the live app is at <https://adambeltz2.github.io/Plainfile/>. The README, the footer's GitHub and change log links, release notes and `package.json` point there. The Dropbox page explains that the redirect address must match the site's address.

## [1.2.0] - 2026-11-23

### Added
- **Export Insight as CSV or JSON.** Links at the top of the Insight screen download the activity per day, this month's numbers, topics, people and folders. The CSV is one flat table with a `section` column; the JSON keeps the structure.

## [1.1.3] - 2026-11-23

### Changed
- **A shorter header.** The everyday tabs (Home, Today, Tasks, Projects, Notes, Search) stay in the header. Calendar, People, Board, Recent, Insight and Vault health are under a **More** menu (with the Vault health count on it). It closes on Escape or a click elsewhere. Phones are unchanged (bottom bar).

## [1.1.2] - 2026-11-23

### Changed
- **The README is short.** It now has a three-step Get started, the SilverBullet and Obsidian comparison, screenshots, highlights and links. The feature list, principles, task formats and Dropbox setup moved to `docs/` (`FEATURES.md`, `DESIGN.md`, `TASK-FORMATS.md`, `DROPBOX.md`). The task formats page now lists every syntax Plainfile reads.

## [1.1.1] - 2026-11-23

### Added
- **GitHub releases.** When a new version reaches `main`, CI tags it (`v1.1.1`) and publishes a GitHub release with that version's notes from this file. Changes now go in through pull requests.

## [1.1.0] - 2026-11-23

### Added
- **Export tasks as CSV or JSON.** On the Tasks tab and in a project, Export CSV and Export JSON download the tasks currently shown (filters applied). CSV opens in a spreadsheet, with cells that could run as formulas defused.
- **Download a note as markdown or as a web page** (⋯ More), beside Word and PDF. The web page is one self-contained file with its images embedded.
- **Insert image…** in ⋯ More opens a file picker and puts the image in at the cursor, saved like a pasted one. Useful on phones.

### Changed
- **A note's version history now follows it** when it is moved or renamed (it used to stay under the old path).
- Reading tasks is faster: the task list is worked out once per change instead of on every call.
- Source maps are no longer published with the site (set `SOURCEMAP=1` when profiling).
- Issue and pull request templates, and a tidier `BACKLOG.md` (shipped items removed).
- The ⋯ More menu is measured after it is drawn and moved up if its last item (Delete) would fall below the screen.
- The demo vault has real modified times (no more "Thu 1 Jan"), and the sample project has a goal.

## [1.0.0] - 2026-11-23

First major version, for a project that is ready for outside contributions.

### Added
- **Prettier.** All TypeScript and script files are formatted with Prettier (`npm run format`), and CI fails if a file is not (`npm run format:check`). Settings are in `.prettierrc.json`; styles, docs and generated files are left alone.
- **`CONTRIBUTING.md`**: how to set up, what to run before a pull request, and what a good change looks like.
- **`.git-blame-ignore-revs`**, so `git blame` skips the one commit that reformatted the code.

### Changed
- Every `.ts` and `.mjs` file was reformatted once (whitespace and line wrapping only; no behavior change). The unit tests, browser tests and build are unchanged.

## [0.48.0] - 2026-11-23

### Added
- **`plainfile check --json` and `--strict`.** `--json` prints the Vault health report as JSON (with a `broken` count); `--strict` exits with status 1 if any link or embed is broken or ambiguous, so a CI job can fail on it. Without `--strict` it only reports.

### Changed
- The type check is stricter: unused variables and parameters, missing returns and switch fall-through are now errors. One unused parameter was removed. ESLint could not be added because typescript-eslint does not support TypeScript 7 yet (logged in the backlog).

## [0.47.3] - 2026-11-23

### Fixed
- The folder adapter used by the command line (`NodeStorage`) now refuses any path that would leave the vault folder, such as `../file.md`, for every read, write and delete. The browser adapters were already confined by the browser. An outside review pointed at path safety; the rest of its list is in `BACKLOG.md`.

## [0.47.2] - 2026-11-23

### Added
- **Pick a project when adding a task.** The quick add on Home and on the Tasks tab has a project picker beside Add. The task is filed in that project (in its folder, with `project:` set). A `+Project` typed in the line wins over the picker, and the choice is kept for the next task so you can add several in a row.

## [0.47.1] - 2026-11-23

### Added
- **Add tasks from the Tasks tab.** The same one-line quick add as Home (`Call Dana +Website @dana due:friday`, with the live preview and a Quick note button) sits at the top of the Tasks tab. Home and Tasks share one piece of code for it.

## [0.47.0] - 2026-11-23

### Added
- **Tasks tab: everything, in one place.** A new Tasks tab (and the All tasks button on Home and in Projects) opens the project hub over every task in every project and in notes that belong to none. Group by the new **Project** option to see them side by side; a task in several projects appears under each. Tasks, board, timeline, filters and saved views work as in a project. No file moves: a task belongs to a project by link, wherever it lives.

## [0.46.1] - 2026-11-22

### Added
- **What is new** in the footer opens the change log inside the app, by version and without dates, with a GitHub link. The README and that screen now say how Plainfile relates to SilverBullet and Obsidian.

### Changed
- Tidied: removed code and styles nothing used any more (the old "Pick up where you left off" helper, unused imports and CSS), and updated the project notes in `CLAUDE.md`.

## [0.46.0] - 2026-11-22

### Added
- **Mermaid diagrams (experimental).** A fenced block starting with ```` ```mermaid ```` is drawn as a diagram under its code in the editor, in the app's black and white. The code stays visible, so the markdown is unchanged. A diagram that cannot be drawn shows the reason instead.
  - Mermaid 11.4.1 is loaded from the jsDelivr CDN the first time a note has a diagram, pinned with an integrity hash. Offline, or if it fails to load, the note shows its code as before.
  - It is one removable module: `web/mermaid.ts`, `web/mermaid-widget.ts`, `src/diagrams.ts`, and the lines marked `MERMAID` in `web/editor.ts`.
  - Not in Word, PDF or copy-as-formatted export yet (they show the code).

## [0.45.1] - 2026-11-22

### Fixed
- Clicking a task in a project's task list did nothing. It now opens the note at that line. A new browser test (`tests/e2e/clicks.spec.ts`) clicks a note or task row on every screen that lists them, so a dead click is caught by CI.

## [0.45.0] - 2026-11-22

### Added
- **Insight numbers open the data behind them.** Click any This month number (changed, created, tasks created, finished, open, overdue) or a day on the activity grid to see the notes or tasks counted, and click one to open it. The Health numbers go to Vault health, and "Fields to tidy" opens the tidy list.

## [0.44.2] - 2026-11-22

### Added
- Home shows the note count ("128 notes"); click it to open the Notes list. Search and Explore buttons sit beside it.

## [0.44.1] - 2026-11-22

### Fixed
- A link you have just typed (still shown as raw `[[text]]` on the line you are writing) can be clicked straight away, to open the note or to create it. The "no note called…" bar now stays in view when the note is scrolled.

## [0.44.0] - 2026-11-22

### Added
- **Click a link to go to the note.** A `[[link]]` or `[text](note.md)` in a note opens its target on one click. If the note does not exist, a bar offers to create it beside the note you are in (titled, dated, ready to type).
- **Hide the side panels.** On a wide screen the Notes screen has Notes list and Details buttons to hide either panel, and it now uses the full window width. The choice is remembered.

### Changed
- **Search and Explore share one tab.** Explore is no longer a separate item in the navigation; a Search | Explore connections switch sits at the top of both. The Go to… palette and Ctrl+Shift+E still reach Explore directly.
- The note menu stays on screen when it is tall.

## [0.43.0] - 2026-11-22

### Added
- **Click the title to rename it.** The title above a note is now a box: type, then Enter (or click away) to save, Escape to cancel. Only the `title:` line changes, and it is quoted only when it needs to be. The file name stays the same; use ⋯ More, Rename to change that and fix links.

## [0.42.4] - 2026-11-22

### Changed
- Recent is a flat table: note, folder, project, type and when it changed (Today 22:54), one row each. Click anywhere on the row to open it.

## [0.42.3] - 2026-11-22

### Changed
- Focus mode uses more of the screen: the writing column is up to 68rem wide (it was 46rem), still centred.

## [0.42.2] - 2026-11-22

### Fixed
- Clicking a card on the Board, or in a project's board view, did nothing. It now opens the note. The Open and arrow buttons work as before.

## [0.42.1] - 2026-11-22

### Fixed
- Clicking a task on Calendar or People did nothing for the same reason. It now opens the note too.
- Clicking a task on Home did nothing, because Home has no side panel to show it in. It now opens the note, at the task's line.

## [0.42.0] - 2026-11-21

### Added
- **Recent screen.** Every note by when it last changed, newest first, grouped (Today, Yesterday, Earlier this week,
  then by month), with a filter box and Show more. It replaces Home's "Pick up where you left off" card, which only
  showed four notes. Home keeps a Recent button.

### Changed
- **Home is tighter.** No "Home" heading; the date and a one-line quick add (with Quick note) sit at the top, then the
  week bars and the projects, with Today and the rest below.

## [0.41.1] - 2026-11-21

### Changed
- **Rename no longer shows a confusing "Renamed outside" tab.** That choice is only for repairing links after a file
  was renamed in another app, and Plainfile offers it by itself (the banner, with a count) when it notices one.
  Otherwise the Rename screen is just the rename.

## [0.41.0] - 2026-11-21

### Added
- **Insight.** A quiet look at your own files, all worked out in the browser from modified times, dates and tags:
  an **activity heatmap** (notes changed per day, last 26 weeks), **this month** (notes changed and created, tasks
  created and finished, open and overdue), **topics** (a tag cloud that leads to a search), **people**, **folders**
  by size, and **health** (broken links, shared names, orphans, unused attachments) with a **vault-wide Tidy list**
  that fixes non-standard fields one line at a time. It is in the header, under More on a phone, and in Go to….

## [0.40.0] - 2026-11-21

### Added
- **Share a note outside markdown.** In a note's **⋯ More** menu (and in Go to…):
  - **Copy as formatted text** puts clean HTML and plain text on the clipboard, so it pastes into Word, Google Docs
    or an email with headings, bold, lists, checkboxes (☐ ☑), tables and pasted images. Select part of the note
    first to copy only that.
  - **Download as Word (.docx)** writes a real Word file, with no library.
  - **Print or save as PDF** opens the browser's print dialog on a clean copy.
  Copies are **clean** by default: no frontmatter, no `#tags`, `@people`, `due:` or `created:` markers, `[[links]]` as
  plain words. A menu switch keeps them when you want them.
- **Project status report.** A **Report** button on a project's page builds a snapshot from the hub's numbers (progress,
  phases, overdue, due in two weeks, who you are waiting on, follow-ups, recent notes), shown as a preview you can
  copy for an email, download as Word, print, or **save as a note** under `reports/`.

## [0.39.0] - 2026-11-21

### Added
- **People.** A table of everyone in your notes, from `@mentions`, `people:` and `attendees:` fields and notes of
  `type: person`: open, waiting, overdue, notes and last seen, sortable. A person's note (its title, file name and
  `aliases:`) joins spellings such as `@dana`, `@dana-ortiz` and "Dana O" into one person. Each person has a page
  with their open tasks (tick them there), what you are waiting on from them, meetings and the notes that name them,
  and a "worth a follow-up" flag after three quiet weeks. Someone without a note gets **Make a person note**, which
  starts from their name. Nothing is stored; it is a view over your notes.

## [0.38.0] - 2026-11-21

### Added
- **Calendar.** A month, a week or an agenda of your tasks (by due date) and your dated notes (meetings, journal
  entries: any note with a `date:`). Today is marked and every day lists what is on it, with a field to move a task
  to another date and a box to add a task for that day. **Drag a task** to another day and its due date changes in
  its own file (only that one value). On a phone the month shows a count per day and tapping a day lists it.
  Next/Previous/Today buttons move through time. It is under Calendar in the header, under More on a phone, and in
  Go to….

## [0.37.0] - 2026-11-21

### Added
- **Home** is now the first screen: a capture box (the one-line quick add), today's tasks you can tick, where you
  left off, **Needs filing**, **Waiting on**, the week ahead as a small chart, and project progress, all worked
  out from your notes.
- **Weekly review**, in four steps, each a small guarded edit to your own notes:
  1. **Triage**: give unfiled quick notes and task notes a project and tags (only those two fields change);
  2. **Slipped**: move overdue tasks to tomorrow, next week or no date, or finish them;
  3. **Waiting on**: mark what arrived, or check again tomorrow or next week;
  4. **Plan the week**: see the next seven days (heavy days are marked) and give undated tasks a day.
  Open it from Home, More on a phone, or Go to… Finishing returns Home with a count of the changes made.

### Changed
- The phone's bottom bar is Home, Today, Projects, Notes and More (Search, Board, Explore, Weekly review, Vault
  health and the rest are under More; Search is also under Go to… and Ctrl/Cmd+K).

### Fixed
- Filing a note whose frontmatter had `project:` with nothing after it wrote `project:site` with no space.

## [0.36.0] - 2026-11-21

### Added
- **Saved index.** The browser keeps a copy of the parsed notes (in IndexedDB, per folder). Reopening a folder,
  local or Dropbox, reads only the notes whose file changed, so a big folder opens in a fraction of the time. The
  copy is only a cache: a note is used from it only when its path, modified time and size all match, it is dropped
  when the parser changes, and nothing breaks if storage is blocked. Today's sidebar says how many notes came
  from the saved copy.
- **Dropbox rescans ask only what changed.** After the first listing, Rescan (and returning to the tab) makes one
  small request using Dropbox's change cursor instead of listing the whole folder. Deleted files and folders,
  edits from other devices and new files are picked up; if Dropbox stops accepting the cursor the folder is
  listed in full again.

## [0.35.0] - 2026-11-21

### Changed
- **Phone navigation.** On a phone there is now a **bottom tab bar** (Today, Projects, Notes, Search, More). More
  holds Board, Explore, Vault health, the cheat sheet, Rescan, Open folder and the Light/Dark/Auto choice. The
  header is just the name, Go to… and + New. The bar steps aside while a note is open so the keyboard has room.
- **Side panels fold away on a phone** (Today's views, folders and tags; the Notes list; Board's projects; Search's
  filters; Explore's list) behind one button, so the work starts at the top of the screen. The note list folds again
  once you choose a note. Today's "what changed on disk" panel only shows when there is something to show, and the
  quick add hint is hidden.
  Wide screens are unchanged.

## [0.34.1] - 2026-11-21

### Changed
- **Far fewer things to tap on a phone.** On a narrow screen:
  - the header keeps the screen tabs (one scrolling row), Go to… and + New; Rescan, Open folder, the cheat
    sheet and the Light/Dark/Auto choice are behind one ⋯ button;
  - the project page shows the title, + Task and a ⋯ for Note, Meeting and Open note; the number tiles are
    hidden, tabs scroll sideways, and the first tasks are on the first screen;
  - grouping, saved views, date and people filters sit in one **Filter & group** drawer (the search box stays
    out), and the status column is one **Status** line that opens on demand;
  - task tick boxes for bulk changes only appear after **Select tasks**.
  Wide screens are unchanged.

## [0.34.0] - 2026-11-21

### Added
- **Project hub.** A project's page is now a hub built for hundreds of tasks:
  - a **rail** to switch projects, and **tabs**: Tasks, Board, Timeline, Notes, Activity;
  - **group tasks** by due date, status, person, phase, tag or note; groups collapse, show counts and a mini
    progress bar, and list 25 at a time ("Show 25 more");
  - **filter** with a search box and chips (overdue, due this week, no date, people, tags, phases, status),
    shown as removable chips;
  - a **status column** that stays in view: progress, phases (from headings or `phase:`), who has what, next
    up, and tasks finished per week (an estimate from file times);
  - **Board** (move task notes between statuses with ← →) and **Timeline** (weeks across, phases down);
  - **bulk changes**: tick tasks (or Select all shown), choose Done, Reopen, a status, a due date, a person or a
    tag, review the exact lines that will change, Apply, and Undo;
  - **saved views** (grouping plus filters) kept as small files in `.plainfile/views/`;
  - a **Table** on the Projects screen with progress, open, overdue, next due and last change, sortable.
- **Tidy and standard fields.** Frontmatter is read tolerantly (many spellings of a status or key, a date
  written as "Nov 23 2026") and never required. The hub's **Tidy** panel lists notes that differ from the
  standard fields and fixes them one line at a time, only when you press Fix. A new Standard fields section in
  the cheat sheet lists the standard names and what else is understood.

### Changed
- The hub reads a task's phase from the heading above it (headings like Goal, Notes and Tasks do not count).

## [0.33.0] - 2026-11-21

### Added
- **Paste or drop an image into a note.** Paste a screenshot (or drop an image file) in the editor: it is
  saved as `_attachments/pasted-2026-11-21-143512.png`, a link relative to the note (`![](../_attachments/...)`)
  is typed at the cursor, and the image shows in the note. Move onto its line to see the markdown. A name
  that is taken gets `-2`, never an overwrite. Works on every storage adapter, Dropbox included.
- Storage can now read and create binary files (`readBinary`, `createBinary`), covered by the storage contract.

### Changed
- **The same title twice no longer makes two notes with one title.** A second note named like an existing one is
  saved as `Gift Shopping 2.md` and its title becomes "Gift Shopping 2". The New dialog says so before you
  create it. Task notes do the same.

## [0.32.0] - 2026-11-21

### Added
- **Quick note.** One click (Notes screen, the New menu, the Go to palette, or **Alt+N**) makes a note in
  `inbox/` titled with the date and time (`2026-11-21 14:35`), with a ready header (`created`, `project`,
  `tags`, `people`) and the cursor in the body, so you can start typing at once and tag it later. Two made
  in the same minute never collide. The built-in template can be replaced by your own `Quick note`.
- Template variables `{{time}}` (14:35) and `{{timefile}}` (1435), for any template.
- Under the hood for the coming project hub: tolerant field reading and tidy fixes (`src/fields.ts`) and
  the hub's grouping, filtering and summary code (`src/hub.ts`), with tests.

## [0.31.1] - 2026-11-21

### Fixed
- **Tab finishes the highlighted suggestion** in the editor, for links, tags, people, projects and dates, as it
  already did in the form fields. With no list open, Tab behaves as before.

## [0.31.0] - 2026-11-21

### Changed
- **One Task, always its own note.** The New menu has a single **Task** (it had two). Every task you
  create, from New > Task or the one-line box on Today, is a note in `tasks/` (or the project's `tasks/`
  folder with `project:`), with `status`, `due`, `created`, `tags` and `people`. The title is just the words:
  `Call Dana @dana #launch due:friday` becomes the note "Call Dana". The **Inbox** view lists these notes
  (until they are filed in a project) as well as lines in `inbox/`. After adding, the new task is shown in
  Today if it is due within the week, otherwise in the Inbox.
- The New > Task form has a Project field with type-ahead.

### Added
- **Type-ahead for dates.** After `due:` in a note (inline or in the frontmatter) the editor offers today,
  tomorrow, next-week, weekdays, 2w and 3d, and writes the real date. The one-line box on Today offers the
  day words after `due:` too.
- **Tag a note with projects.** The properties panel has a Projects row: add the note to one or more
  projects (type-ahead, existing projects only) and remove it with ×. One project is written
  `project: site`, several `project: [site, kitchen]`. The project dashboard lists the note and its tasks.
  The project chip opens that dashboard.

## [0.30.2] - 2026-11-21

### Changed
- The README now links to the live app near the top.

## [0.30.1] - 2026-11-21

### Changed
- Dropbox sign-in works out of the box: Plainfile's own Dropbox app key is the default (it is public by
  design). "Use my own Dropbox app" lets a private copy use its own key.

## [0.30.0] - 2026-11-21

### Added
- **Dropbox.** Connect Dropbox on the first screen and open a vault from it, in any browser, including
  iPhone, Safari and Firefox. Optionally pick a folder (such as `/Notes`). Sign-in is OAuth with PKCE,
  straight from the page, with no server and no secret. Tokens are kept only in this browser; Sign out
  forgets them. Notes, tasks, move, rename, delete, trash and history all work, and every write is
  checked against Dropbox's own revision so another device's edit is never overwritten.
- `DropboxStorage` and the sign-in code pass the same storage contract as the other adapters, with a
  fake Dropbox in the tests (pagination, token refresh, rate limits, accents in names, same-second
  edits, folder isolation) and browser tests for the whole sign-in and edit flow.
- Setup: create an app at dropbox.com/developers/apps (Scoped access; permissions
  `files.metadata.read/write` and `files.content.read/write`), add the page address as a Redirect URI, and
  paste the app key into Plainfile, or set the `DROPBOX_APP_KEY` repository variable so the key is built in.

### Known limits
- A cloud folder reads every note on first open, which is slow for thousands of notes. A saved index
  cache is next on the backlog.

## [0.29.3] - 2026-11-21

### Added
- **Storage contract tests** (`test/storage-contract.test.ts`): one suite every storage adapter must pass
  (exact reads, create refusing to overwrite, guarded writes and removes, hidden folders, deep paths),
  plus an end-to-end scenario (tick, move, rename, delete) that must leave the same files on every
  adapter. It runs on the in-memory and on-disk adapters now and is the gate for future cloud adapters.

## [0.29.2] - 2026-11-21

### Fixed
- **Deleting (and opening) a file the phone lists but will not look up by name.** Some Android folders
  say "A requested file or directory could not be found" for a name that is plainly in the folder. Delete,
  open, and every write now fall back to the exact handle the folder listing gave, and removal uses the
  file's own stored name. Folders get the same fallback.
- **Delete shows it is working.** The buttons change to "Moving to trash…" and cannot be pressed twice.

## [0.29.1] - 2026-11-21

### Added
- **A folder that shows no notes now explains itself.** The notice says how many files and folders
  were looked through, how deep, the file types seen, how many dot-named items (`.git`) were hidden,
  and that there is no limit on how deep notes can be. Notes 15 levels down are covered by a test.

### Fixed
- The Quick keys section of the cheat sheet no longer clashes with the frontmatter Keys section.
- Type-ahead browser tests wait for the suggestion list to settle (no change to the app).

## [0.29.0] - 2026-11-21

### Added
- **Move a note to another folder.** From the note's **⋯ More** menu, the list's right-click menu,
  Ctrl/Cmd+Shift+M or the palette. Pick or type a folder (a new one is created), see the exact link
  lines that will change, then move. Links that would break (folder paths, relative markdown links,
  and relative links and images inside the note) are rewritten; links by name keep working. The new
  file is made first and the old one removed last, and an **Undo** snackbar moves it back.
- **Notes landing.** Notes reopens the last note you were in. With none open it shows a home: Pinned,
  Modified today, Recent and folders. The list has Pinned and Recent sections.
- **⋯ More menu** on a note (X-ray, Explore, History, Move, Rename, Duplicate, Pin, Copy link, Add
  default frontmatter, Delete). The header keeps Undo, Redo, Focus and X-ray. The same actions open by
  right-click or long-press on a note in the list (a bottom sheet on a phone).
- **Duplicate** a note (the copy's `title:` gets " copy") and **Pin** a note (`pinned: true`).
- **Go to… palette** (Ctrl/Cmd+P or the header button): find a note by a few letters, create one, jump to
  a screen, or run an action. "move kick" moves the note whose name matches.
- **Quick keys:** F2 rename, Ctrl/Cmd+Shift+M move, +X X-ray, +E explore, ? cheat sheet. They are listed
  in a new Keys section of the cheat sheet.

### Changed
- Rename, Explore and Delete moved from the note header into the ⋯ More menu.

## [0.28.2] - 2026-11-21

### Fixed
- **One unreadable file no longer stops a folder from opening.** A file or folder the browser
  refuses (for example "Name is not allowed" on Android, or no permission) is skipped, and a
  notice lists what was skipped, with Dismiss. Files are tried again on every rescan. Files whose
  names `getFileHandle` rejects are now opened through the handle the folder listing gave us.

## [0.28.1] - 2026-11-21

### Added
- README rewritten with screenshots of each screen, a feature list and the new module table.
  `npm run screenshots` regenerates the images from the sample vault.
- `test/readme.test.ts` fails if a header screen is missing from the README or a screenshot it
  references is missing, and `CLAUDE.md` now requires README and screenshot updates with UI changes.

## [0.28.0] - 2026-11-21

### Added
- **Project dashboard.** A new **Projects** screen shows every project as a card. Opening one
  gives a page with: the goal, counts (open, overdue, done, notes, follow-ups), a progress bar,
  open tasks grouped Overdue / Coming up / No date (tick them in place; the exact change on disk
  is shown), the project's notes newest first, follow-ups, and the people and tags involved
  (click to search). **+ Task**, **+ Note**, **+ Meeting** and **Open note** start from the
  project. A project covers its folder and any note elsewhere whose `project:` names it, such as
  a meeting. Today's project cards and a project note's side panel link to the dashboard.

### Changed
- Internal: task rows, ticking and the "what changed on disk" readout now live in one module
  (`web/tasks.ts`) shared by Today and the dashboard.

## [0.27.0] - 2026-11-21

### Added
- **Add default frontmatter.** A note with no frontmatter shows a button in its Properties panel
  that puts a starter block (title, today as `created:`, empty `tags`) above it. The note's own
  text is not touched, and its line endings are kept.
- **Find what changed today.** Search has `modified:` and `created:` (`today`, `yesterday`,
  `week`, `month`, `3d`, a date, `<date`, `>date`), plus "Modified today", "Yesterday",
  "This week" and "Created today" chips. Results show when each note was edited, newest first,
  and an empty search lists recently modified notes.

### Changed
- **Meeting notes have people and a project.** The Meeting template asks for People and a
  Project (both with type-ahead) and writes `project:` and `people:` (it used `attendees:`).

## [0.26.0] - 2026-11-21

### Changed
- **Quick add is one line.** Type `Here is a task +Project @Adam #tag due:tomorrow` and press
  Enter. A preview under the box shows where it goes, who, which tags and which day before you
  save. `due:` takes `today`, `tomorrow`, `mon`..`sun`, `next-week`, `+3d`, `2w` or a date;
  `+Project` files the task in that project's note. An unknown project or date is explained
  instead of guessed. The separate people, tags and due fields are gone from Today (the
  New > Task form keeps them).
- Type-ahead works inside the line: `@` offers people, `#` tags, `+` projects.

## [0.25.1] - 2026-11-21

### Fixed
- **Opening a big folder no longer looks frozen.** The first screen now shows a progress bar
  with live counts ("Checking files", then "Reading notes: 840 of 3,200"), elapsed seconds and
  a **Cancel** button. Cancelling returns to the first screen without an error.
- **Big folders open faster.** Listing and reading files now run in parallel (8 folders, 24
  file checks and 16 note reads at a time) instead of one file after another.

## [0.25.0] - 2026-11-21

### Added
- **Type-ahead for things that already exist.**
  - **In the editor:** `[[` offers your notes (and their aliases) and completes the link with
    the shortest name that reaches it; `#` offers your tags; `@` offers your people (from
    tasks, `people`/`attendees` frontmatter and person notes); and in the frontmatter, `project:`,
    `type:`, `status:`, and the lists in `tags: [` and `people: [` offer the values already used.
    The list appears over the page, so a phone screen does not clip it, and Esc closes it
    without leaving focus mode.
  - **In form fields:** the @people and #tags fields in quick add and the New task form, and
    template prompts named like project, people, attendees, tags, type or status, show a dropdown
    of what exists as you type. It leaves out names already in the field, never takes Enter
    unless you have moved onto a suggestion (so Enter still adds the task), and Tab takes the
    first one.
- Core: `peopleNames`, `tagNames`, `projectNames`, `valueNames`, `linkTargets`, `matchSuggestions`.

### Changed
- **The due date in quick add is now visible.** On Android an empty date field showed as a tiny
  blank box. It now has a "Due" label, is wide enough to read, and has **Today**, **Tomorrow**
  and **Next week** buttons beside it (pressing a pressed one clears it). The New task form has
  the same buttons.

### Fixed
- Esc closing a suggestion list also left focus mode, because the list was already closed by the
  time the page checked.

## [0.24.1] - 2026-11-21

### Fixed
- **Lag when pressing Create file** (and after anything that changes the notes). The Vault
  health badge recomputed a "did you mean…?" spelling suggestion for every broken link by
  comparing it with every note, each time the index changed. The badge only needs a count, so
  suggestions are now worked out only when the Vault health screen is open, and the comparison
  skips notes whose names are too different in length and stops as soon as a match is too far.
  In a 2,000-note folder on a 4x slower CPU, creating a note went from about 1.2 s to 0.4 s.
- The Create file and Add task buttons now change to "Creating…" the moment you tap them and
  ignore a second tap, so a slow folder gives feedback instead of looking frozen and a double
  tap cannot make two files.
- Returning to the tab no longer re-reads a big folder if it was read in the last 30 seconds.
  The Rescan button always works.
- The Notes list shows at most 300 notes at a time, with a Show more button and the open note
  always included, instead of thousands of buttons.
- The next project number in the New Project form is worked out once per change, not on every
  keystroke.

### Added
- `scripts/perf.mjs`: builds a large synthetic folder, slows the CPU, and prints how long Create
  takes and where the time goes. Run with `NO_MINIFY=1 npm run build` first to keep function
  names.

## [0.24.0] - 2026-11-21

### Added
- **Focus mode.** A Focus button above the editor hides the header, navigation, sidebars and
  footer and centres the note at a comfortable reading width with larger text. The cursor stays
  in the note, Undo, Redo, X-ray and the save status stay on screen, and Esc or Exit focus brings
  everything back. Works on phones.
- **Undo and Redo buttons**, so a phone can undo without a keyboard. They are disabled when there
  is nothing to undo or redo.
- **Version history.** Before the app overwrites a note it keeps what was on disk in
  `.plainfile/history/`: always for the first save in a session, then at most one every five
  minutes, and the newest 30 per note. A History section in the note's side panel lists them
  with **Compare** (exactly which lines would change) and **Restore**. Restoring is an edit, so
  Undo brings back what you had, and the version you had is kept too. History survives closing
  the note, and is hidden from the notes list and search.

### Notes on saving
- Notes autosave about 0.8 seconds after you stop typing. Ctrl or Cmd S saves at once, and leaving
  the note saves too. The status beside the title shows Unsaved changes, Saving, then Saved.

## [0.23.0] - 2026-11-21

### Added
- **Delete a note from disk.** A Delete button in Notes opens a confirmation that says which
  notes link to it, how many open tasks go with it, and when it is a project's note.
  - **Move to trash** (the default) keeps a copy in `.plainfile/trash/`, with its original path
    in the file name, and shows an **Undo** button that puts it back exactly.
  - **Delete permanently** is a separate choice with a second confirmation and no undo.
  - A **Trash** list in the Notes sidebar restores any deleted note later, or deletes it forever
    after a second click. A restore never overwrites a note that has taken its place.
  - Like every other write, it is guarded: if the note changed on disk after the app last showed
    it, nothing is deleted.
  - Notes that linked to the deleted note are left as they are; Vault health lists the links
    that now point nowhere.

### Changed
- On a phone, Notes shows the note list or the open note, not both stacked, with an **All notes**
  button to go back, and the note's buttons stay on one line.
- The delete guard compares with the modified time the app last showed you, not the time of the
  click.

## [0.22.0] - 2026-11-21

### Added
- **Explore screen**, for finding related content. Pick a note (start from the most connected
  ones, search by title, or press Explore on any note) and see:
  - a **graph** of its neighbourhood: solid lines are real links, dashed lines are notes related
    by tags or words but not linked. Click any note to move the focus there, and Back to return.
    1 hop or 2 hops. Large tap targets for phones, and it works from the keyboard.
  - **Links to** and **Linked from**, each with the line the link sits on.
  - **Related, not linked**: notes sharing its tags, similar text (with the shared words as the
    reason), or the same folder or project, leaving out notes already linked.
  - Notes that **mention this one by name without linking**, and notes **this one mentions
    without linking**, with the match highlighted.
  - Links that go nowhere, and the open tasks in the note.
- Core: `src/related.ts` (links, related by tags, text, place, mentions, hubs, graph and layout).

## [0.21.0] - 2026-11-21

### Added
- **New Project.** + New then Project creates `projects/<name>/index.md` (type project, active,
  numbered after your last project, with today as its created date) and shows it in Projects.
  Each project card, and the project's own page, has **+ Task** and **+ Note** buttons that file a
  new task file or note inside the project folder with `project:` already set. The project's page
  lists its open tasks and notes. Tasks and notes made this way also show on the Board under
  that project.
- **Created date on tasks.** Quick add writes `created:<today>`, new task files get a `created:`
  line, and Today shows a quiet "added" date. Read in three styles: `created:`, `➕ date` and
  `[created:: date]`.
- **Tags and people placeholders.** Quick add has `@people` and `#tags` fields, and new task
  files start with `tags: []` and `people: []` to fill in. `people` on a task file shows as
  `@names` and is found by `@dana` in Search.
- The cheat sheet covers `created`, `people` and the project buttons.

### Changed
- Template variables can use `|slug` (for example `{{title|slug}}`) and the app supplies
  `{{sortOrder}}`, `{{projectDir}}` and `{{projectName}}`.

## [0.20.0] - 2026-11-21

### Added
- **Cheat sheet** (the ? button in the header, and a footer link): how a note is written, the
  frontmatter keys Plainfile understands, tags, tasks, dates, links, follow-ups and projects,
  search operators and templates, each with an example you can copy. It also shows **your own
  vault**: a tag cloud sized by how many notes use each tag (click one to search it) and the
  frontmatter keys your notes actually use, with example values.
- **Footer** on every screen with the app version, a link to what is new, and GitHub.
- A **new app icon**: a plain white note on black, readable down to the 16 pixel tab icon.
- A much larger **backlog**, grouped by area, with the suggested next items at the top.

### Changed
- The version shown in the footer comes from `package.json` at build time.

## [0.19.0] - 2026-11-21

### Added
- **Follow-ups view** in Today: every line tagged `#followup`, from every note, with the tag
  and bullet removed. Open jumps to that line. This is the first Notebook app's Follow-ups rail.
- **Projects view** in Today: numbered cards like Notebook's dashboard. A project is a note
  with `active` or `sortOrder` in its frontmatter, or `type: project`. Active projects are
  numbered 1 to N in sort order, each shows a plain-text preview and its open task and
  follow-up counts, and inactive ones are kept, dashed and unnumbered, behind a Show button.
  A folder's `index.md` covers every note in that folder.
- Core: `listProjects`, `listFollowUps`, follow-up and preview extraction in the parser.

## [0.18.0] - 2026-11-21

### Added
- **Installable app.** Plainfile has a web manifest, black and white icons (including a
  maskable one) and a service worker, so Chrome, Edge and Safari offer to install it and it
  opens in its own window. After the first visit the app also opens with no connection
  (the shell only: opening a folder still needs the browser's folder permission, and the
  sample vault works offline).
- The worker replaces the earlier Notebook app's, which lived at the same address, and
  deletes the caches Notebook left behind. It is network first, so a new release shows up
  as soon as there is a connection.
- Browser tests check the manifest and icons, that the app opens offline, that old caches
  are cleared, and that Chromium reports no installability errors.

## [0.17.0] - 2026-11-21

### Added
- A **Light | Dark | Auto** control on every screen, including the first screen before a
  folder is open. It shows the current choice, Auto follows the device setting, and the choice
  is remembered on this device.

### Changed
- Replaces the single header button, which was labelled with the mode it would switch to and
  was missing from the first screen.

## [0.16.1] - 2026-11-21

### Fixed
- The text cursor in the editor was black on black in dark mode, so it could not be seen.
  It now follows the theme in both modes, and a test checks it.

## [0.16.0] - 2026-11-21

### Added
- **Board screen**: task files in status columns (todo, doing, waiting, done, plus any other
  status you use), filtered by project. Drag a card to another column or use the arrows and
  only its `status:` line changes, with a readout of what changed on disk.
- **Rename screen**. Rename a note in Plainfile and see every link that will change before
  anything is written, with a checkbox per link, an option to keep the old name as an alias,
  and a note when another note already has the new name. The new file is created first, links
  are rewritten with the usual guards, and the old file is removed last, so a failure part-way
  never loses a note.
- **Renamed outside the app**: when a file vanishes and an identical one appears, Plainfile
  offers to point the broken links at the new name and add the old name as an alias.
- Core: `planRename`, `applyRename`, `planOutsideRename`, `applyOutsideRename`.

### Fixed
- Checkboxes, selects and date fields follow the black and white theme.

## [0.15.0] - 2026-11-21

### Added
- **Notes screen with the live editor** (CodeMirror 6, pinned). Typing `- [ ] ` becomes a
  checkbox, `#` a heading and `- ` a bullet as you type; a typed `*` or `+` list marker is
  saved as `-`. `**bold**`, `[[links]]`, `@people`, `#tags` and due dates render when the
  cursor leaves the line. X-ray shows the raw markdown. Clicking a `due:` chip opens a quick
  date picker. Autosave with a modified-time guard, a conflict banner if the file changed
  elsewhere, and a readout of what changed on disk. CRLF files keep their line endings.
- **Properties panel** for the open note: status and due date edit one frontmatter line,
  with a Show YAML toggle, plus the notes that link here.
- **+ New menu** and **quick add**: add a task to the Inbox from the top of Today, or create
  a note, task file, meeting, daily journal or person from a template with prompts and a live
  preview of the file. Your own templates go in `.plainfile/templates/`. A taken name gets a
  number and is never overwritten.
- **Search screen**: words plus `tag:`, `folder:`, `type:`, `is:`, `due:` and `@name`,
  highlighted matches, and facets that narrow the query. Ctrl or Cmd K opens it.
- **Vault health screen**: broken and ambiguous links with one-click fixes that edit only the
  link text, duplicate names, orphans, missing images and unused attachments.
- Today now has Upcoming, Inbox, Waiting on and All open views, a Folders list, and an Open
  button on every task.
- Core: `create`, `listDir` and `remove` on every storage adapter, frontmatter editing,
  `setTaskStatus`, link retargeting, templates and quick add.

### Fixed
- The quick-add date no longer carries over to the next task.

## [0.14.0] - 2026-11-21

### Added
- Browser app, first screen: Today. Opens a folder with the File System Access
  API and remembers it for the next visit. Shows overdue, due today and this week,
  an All open view, a tag filter, a source panel with the exact file lines, and a
  readout of what changed on disk after ticking a task.
- `FsaStorage`, the browser folder adapter, with a modified-time check before every
  write. A task ticked just now stays on screen, struck through.
- A sample vault to try in any browser, black and white light and dark themes, and
  a phone layout.
- Rescan on tab focus and a Rescan button, because browsers have no folder watcher.
- Build (`npm run build`) and local server (`npm run serve`) scripts.
- Browser tests (Playwright) that run the real adapter against a browser-held
  folder: byte-for-byte write checks, an edit made elsewhere, and rescan.

### Changed
- CI now runs typecheck, unit tests and browser tests, and deploys the built app
  to Pages in place of the status page.
- `todayView` can keep listed done tasks visible.

## [0.13.0] - 2026-11-21

Rewrite. Notebook, the single-file app that lived in this repository up to
0.12.1, is replaced by Plainfile. The last Notebook release is preserved at the
commit `76ac8ba`.

### Added
- Core library: storage interface, parser, incremental index, link resolution
  and back-links, rename detection by content hash.
- Today view and search with `tag:`, `folder:`, `type:`, `is:`, `due:` and `@name`
  operators.
- Safe write-back that edits one checkbox character or one `status:` value and
  leaves every other byte unchanged, guarded against external edits.
- Vault health checks: unresolved and ambiguous links, duplicate names, orphans,
  missing images, unused attachments.
- Command-line tool and a sample vault.
- Reads Notebook's `#due:date` and `#followup` syntax.
- Planning mockups in `docs/mockups.html`.

### Removed
- The Notebook app (`index.html`, service worker, manifest, Dropbox sync,
  Playwright tests). See commit `76ac8ba`.
