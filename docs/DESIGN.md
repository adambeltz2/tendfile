# Principles and interface design

Back to the [README](../README.md).

## Principles

- **Files are the source of truth.** The index is a cache and can always be rebuilt.
- **Tolerant reading.** Any markdown file works, with or without frontmatter.
  Obsidian Tasks and Dataview date styles are understood.
- **Minimal writing.** The app edits the smallest piece of text it can: one
  checkbox character, one `status:` value. It never reformats a file, and never
  touches a file you did not change. Line endings are preserved.
- **Safe writes.** A write is refused if the file changed on disk since it was read.
- **Structure is opt-in.** Plain notes work. Frontmatter, types and templates
  unlock more, but nothing is required.
- **Metadata decides, not location.** A markdown file is just a file. What it is
  (`type`), its state (`status`), what it belongs to (`project`) and how it relates
  (tags, people, links) are in the file, so moving it changes nothing about it. See
  [Metadata over folders](#metadata-over-folders-and-tending).
- **Tend what arrives.** A file that does not say what it is or how it relates is
  shown as untended, and the app offers one-click ways to say so. It never guesses.

## Metadata over folders, and tending

The ethos: **a note is a file, and metadata drives behaviour.** The folder a file sits
in is for the person (and their sync tool), not for the app.

### Where the code used to read a path (done in 2.88.0)

These places used to give a folder meaning. Each now reads metadata only. Do not add another.

| Folder | What it used to decide | Now decided by | Code |
|---|---|---|---|
| `people/` | the note is a person | `type: person` | `src/note-kind.ts` |
| `meetings/` | the note is a meeting | `type: meeting` | `src/note-kind.ts` |
| `journal/`, `daily/` | the note is a journal entry (so it is on the Calendar) | `type: journal` | `src/note-kind.ts` |
| `topics/` | the note is a topic | `type: topic` | `src/meetings.ts` |
| `tasks/` | a note with `status:` is a task file | `status:` and `type: task` | `src/parse.ts`, `src/fields.ts` |
| `inbox/` | the note is waiting in the Inbox | untended: no `type:` | `src/home.ts`, `src/inbox.ts` |
| `projects/` | an open task there stays out of the Inbox | `project:` | `src/home.ts` |
| a folder with `index.md` or a note named after the folder | every note inside belongs to that project | `project:` on each note | `src/projects.ts` |
| same folder | counts as "related" in Explore | links, tags, people, `project:` | `src/related.ts` |

The old folder names survive in one file, `src/legacy-folders.ts`, and only to *suggest*
("looks like a person, in `people/`") and to offer a bulk `project:` fix for typed notes
that sit in a project's folder. Deleting that file removes the suggestions and changes no
behaviour. Writing followed the same rule: **Keep as a note** writes `type: note` and
moves nothing, and templates write `type:` instead of choosing a folder.

### Tending

An external file (any editor, another vault, a sync tool) arrives with whatever
metadata it has. The app must not guess from where it landed. A note is **untended**
when it does not say what it is: it has no `type` (a task file and a project say what they
are through `status:` and `active:`). Untended notes are listed as such (this is the Inbox's job),
and tending one writes only the metadata the user chose: a `type`, a `project`, tags.

A folder is still useful as a **selector**: "these 40 notes in `people/` are
untended; make them all `type: person`" is one preview and one click. After that the
metadata carries the meaning, and the files can move anywhere.

### Acceptance test

Bring untyped `.md` files into a vault from outside, in any folder, with and without
frontmatter, including ones in `people/`, `meetings/`, `tasks/` and `inbox/`. Then:

1. They open, search and link as plain notes (tolerant reading).
2. No note is shown as a person, meeting, topic, journal or task because of its folder.
3. They are listed as untended, with how many, and nothing is moved or written.
4. Tending one (or many) writes only the chosen metadata and shows the exact lines.
5. Moving a tended note to another folder changes nothing about what it is, and the
   links to it are fixed.
6. After a move, only the path and the links to and from the note differ: the rest of
   every file is byte-identical, and pins and version history follow the note.

This is a browser test as well as a unit test, run against a real folder.

### Folder navigation

A planning mockup of the folder tree on the left of Notes (drag a note to a folder, New folder,
Tend a folder, Move to… and the phone version) is [mockups-folders.html](mockups-folders.html).
It is a working page with made-up notes; open it in a browser. It is built after the step above,
so a move never changes what a note is.

Decisions (from the mockup):

- **One tree with folders and notes**, so people see everything. The Notes list and its sorts
  stay for flat views and phones.
- **Empty folders are real.** A new folder is made on disk (`createFolder` in the storage
  contract and every adapter, including Dropbox) so it persists and shows on every device.
- **Hidden follows the file system.** Dot folders (`.tendfile/`, `.git/`) are hidden. Anything
  the file system shows, including `_attachments/`, is shown.
- **A drag only opens the move preview.** It never moves a note by itself; Move to… and the `m`
  key do the same thing without dragging.

### Order of work

1. Docs (this).
2. Migration tools, with no change to how notes read: a Vault health group "Notes that rely on
   their folder" with a previewed bulk fix that writes `type:` and `project:`; everything the app
   creates writes its own metadata.
3. The owner runs the fix on their own vault. The next step waits for that.
4. Metadata decides: kind, task files, topics, journal and project membership read metadata only;
   the Inbox lists untended notes; Keep as a note writes `type: note`; Tend one or many notes;
   the acceptance test above as a browser spec.
5. **Done in 2.89.0:** `createFolder` in the storage contract and adapters, and empty folders in the index.
6. **Done in 2.90.0:** the read-only folder tree in the Notes list (counts, Untended filter,
   remembered open folders, keyboard; on a phone the full-screen list is the tree).
7. **Done in 2.91.0:** Move and New folder from the tree (drag preview, `m` key, Move to… picker, Undo).
8. **Done in 2.95.0:** rename a folder from the tree (right-click or F2; preview, Undo; empty folders
   rename too). Later: move a folder by dragging it (`src/folder-move.ts` already does the work).

## What is kept in the browser, and how to forget it

Nothing goes to any server of ours. The browser holds, per device:

- **The Dropbox sign-in** in `localStorage` under `plainfile:dropbox` (the app key, the folder, and the access and refresh tokens; see `web/cloud.ts`).
  An app key is public by design (PKCE has no client secret); the tokens are not, and are never written into the code, a log or a file.
- **A saved copy of the parsed notes** in IndexedDB (`plainfile-index`, see `web/index-cache.ts`). It includes note text, so it is as private as the notes. It is only a cache.
- **Small choices**: the folder that was open last, the theme, the text width.

**Sign out of Dropbox** (the header's ⋯ menu while a Dropbox folder is open, the More sheet on a phone, and the first screen) asks Dropbox to end the
token (`auth/token/revoke`, best effort and capped at a few seconds so being offline does not hold it up), then removes the tokens, the
reopen-on-reload choice, the folder choices for Dropbox and the saved copy of its notes. The files in Dropbox are never touched.
Folders opened from this computer are forgotten from the first screen and keep no sign-in.

## Interface design

- Black, white and grey by default, with four named palettes (Ocean, Forest, Clay, Plum) that add an accent, an overdue and an untended colour. State is never shown by hue alone. A Light, Dark or Auto control and the palette choice are on every screen; Auto follows your device.
- Typing `- [ ] ` converts to a checkbox as you type, and a typed `*` is saved as `-`.
  Inline formatting renders when you leave the line.
- X-ray shows any note as raw markdown.
- The ? button opens a cheat sheet of the syntax, with your own tags and frontmatter keys.
