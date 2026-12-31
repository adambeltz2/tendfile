# tendfile

**Local-first notes, tasks and projects in a plain folder of markdown files.** No account, no database, nothing to install: your files stay yours and open in any editor.

It is for one person who wants a single place to capture, plan and look back, without handing their writing to a service. Tasks, notes, people and projects are ordinary `.md` files; tendfile reads them and shows what needs attention. Delete the app and every file still opens anywhere.

<a href="https://www.buymeacoffee.com/adambeltz" target="_blank" rel="noopener noreferrer"><img src="https://www.buymeacoffee.com/assets/img/custom_images/orange_img.png" alt="Buy me a coffee" height="36" /></a>

**Live app: <https://adambeltz2.github.io/tendfile/>** (open it in Chrome, Edge or Brave to use a
local folder, or connect Dropbox in any browser, including iPhone).

![A short tour of tendfile: add a task from one line, tick it, open a project and its board, edit a note, search, and the calendar](docs/demo.gif)

A productivity hub over a plain folder of markdown files. Tasks, notes, tags and
links live in ordinary `.md` files with frontmatter. The app reads them and
gives you one place to see everything. Nothing is stored anywhere else, so the
folder is the whole repository and works with any editor or sync tool.

**The idea in one line:** your markdown files are the source of truth, and the app is a small, install-free lens on them.

**Name and history.** tendfile was Plainfile, and before that Notebook. The hidden folder inside a vault for history, trash and templates is `.tendfile/`; a vault from an earlier release has its `.plainfile/` folder moved across automatically the first time it is opened, with nothing lost.

## Get started

1. Open the **[live app](https://adambeltz2.github.io/tendfile/)**. Choose **Open folder** (Chrome, Edge or Brave), **Connect Dropbox** (any browser, including iPhone), or **Try the sample vault**.
2. On **Home**, type a task in the box at the top: `Call Dana +Website @dana due:friday`. It becomes its own note.
3. Open **Tasks** to see everything across every project, **Notes** to write, and press **?** for the cheat sheet and quick keys.

New here? **[Getting started](docs/GETTING-STARTED.md)** explains what a task, a note, a journal, a meeting, a project and a person are, and walks through your first five minutes.

Your folder stays plain markdown the whole time; delete the app and every file still opens anywhere.

## How I want to work

tendfile is built around one rule: **the source of truth is plain markdown files.** Every note, task, project, tag and link is text in a `.md` file, in a folder you own. That is what makes it portable: the folder opens in any editor, syncs with anything (Dropbox, iCloud, Syncthing, git) and outlives the app. The software around it is kept as small as it can be, and there is **nothing to install**: open a web page, point it at the folder, and work.

Three tools shaped how I want to work:

- **<a href="https://github.com/todotxt/todo.txt" target="_blank" rel="noopener noreferrer">todo.txt</a>: a task is a line of text.** A priority in front, `+project` and `@context` words in the line, `due:` as a plain key and value, all readable in any text editor with no database behind it. tendfile reads and writes that style (`- [ ] (A) Call Dana +Website @dana due:friday`) and also understands Obsidian Tasks and Dataview syntax. Lists stay as short as a todo.txt list: a title and one line, with detail one tap away.
- **<a href="https://silverbullet.md/" target="_blank" rel="noopener noreferrer">SilverBullet</a>: notes are files you own, and everything else is worked out from them.** Pages are a folder of markdown, linked with `[[wikilinks]]`, edited live in the browser. Back-links, project views, counts and the index are computed from the text and never stored; the index is a cache you can delete.
- **<a href="https://nullboard.io/" target="_blank" rel="noopener noreferrer">Nullboard</a>: a board that is just a web page.** A minimal kanban you open without installing anything, with no account and no server. tendfile keeps that stance (a static page, a Board of status columns for any project) but keeps your data in your own folder, as markdown, rather than in the browser.

It also borrows from <a href="https://obsidian.md/" target="_blank" rel="noopener noreferrer">Obsidian</a> (wikilinks, a folder as the vault, reading other people's conventions). The approach differs in a few ways:

- **Tasks are their own thing, and notes can hold tasks too.** A task can be an inline `- [ ]` line or its own note with a `status:`; a project is a note, a note belongs to it by naming it in `project:`, and folders are just where files sit. Home, Tasks (opening on All, grouped by date), the project hub and the Inbox are views over those files, not a second database.
- **Simple by default, detail on demand.** The Tasks list shows a title and one line. Filters live in one panel (docked on a wide screen, a flyout on a phone), and a task's full detail, its exact lines in the file and Reschedule are one tap away.
- **A deliberately small software stack.** TypeScript compiled into plain static files, served from a web page. There is no server, database, account or plugin system, and nothing to install or run. You can also install it as an app, and it works offline.
- **It reads other people's conventions without rewriting them.** `due:`, `📅`, Dataview `[due:: …]`, `#tags` and `[[links]]` all work, and writes touch the smallest piece of text possible.
- **It shows its work.** After every write you see the exact before and after lines; deleting goes to a trash; every save keeps history.
- **Black and white by default, colour if you want it.** State is shown with weight, borders and inversion, and four optional palettes (Ocean, Forest, Clay, Plum) add an accent and an overdue colour, each checked for contrast in light and dark.

## What it looks like

Screenshots are of the built-in sample vault, regenerated with `npm run screenshots`.

| | |
|---|---|
| **Home**: a one-line capture bar, week bars, Journal beside the notes changed today, then pinned notes and pinned searches (each with a live count), projects, today, filing, waiting and follow-ups | ![Home](docs/screenshots/home.png) |
| **Inbox**: what you captured and have not decided about, with File, Do it, Not now, Keep as a note and Discard on each card | ![Inbox](docs/screenshots/inbox.png) |
| **Tasks**: opens on All, grouped by date. Search, a View menu and a collapsed Overview bar, short rows with "3d late" badges, and one Filters panel on the left (Show, status, project, people, tags, created) | ![Tasks, grouped by date](docs/screenshots/today.png) |
| **Filters**: pick a tag, person, status or project from the panel; counts say what each choice leaves, and Show done brings finished tasks back | ![Tasks](docs/screenshots/tasks.png) |
| **Task editor**: click a task and its whole file opens in the editor beside the list; Open in full goes to the Notes page | ![Task editor](docs/screenshots/tasks-split.png) |
| **Group by project**: the same list grouped under each project, from the View menu | ![Tasks by project](docs/screenshots/tasks-by-project.png) |
| **Quick add**: `Send logos +website-relaunch @dana #launch due:friday`, with a live preview | ![Quick add](docs/screenshots/quick-add.png) |
| **Project hub**: tasks grouped and filtered, progress, next action, tabs and bulk changes | ![Project hub](docs/screenshots/project.png) |
| **Project board**: the same tasks by status columns | ![Project board](docs/screenshots/project-board.png) |
| **Calendar, agenda**: journals, notes and tasks in one list, with a switch for each kind | ![Calendar agenda](docs/screenshots/calendar-agenda.png) |
| **Calendar, month** (where it opens): the same, by day; tasks run from start to due, and a task can be dragged to reschedule | ![Calendar](docs/screenshots/calendar.png) |
| **Notes**: a live editor with X-ray, a properties panel (including what the note is: Note, Person, Meeting, Topic, Task or Journal), history and focus mode, and an address for every note so Back and bookmarks work | ![Notes](docs/screenshots/notes.png) |
| **Notes home**: pinned, modified today, recent and folders | ![Notes home](docs/screenshots/notes-home.png) |
| **⋯ More menu**: move, rename, duplicate, pin, delete | ![More menu](docs/screenshots/notes-menu.png) |
| **Move**: a preview of the links it fixes, then Undo | ![Move](docs/screenshots/move.png) |
| **Go to…**: the command palette | ![Palette](docs/screenshots/palette.png) |
| **Search**: operators, plus `modified:today` and other date chips | ![Search](docs/screenshots/search.png) |
| **Explore** (a switch inside Search): related notes and a neighbourhood graph | ![Explore](docs/screenshots/explore.png) |
| **People** (⋯ menu): cards grouped by what needs doing, with overdue, waiting and open chips, their most pressing tasks and when they last turned up; a Table switch keeps the sortable columns | ![People](docs/screenshots/people.png) |
| **Dark mode**: Light, Dark or Auto on every screen | ![Dark mode](docs/screenshots/today-dark.png) |
| **Palettes**: Greyscale, Ocean, Forest, Clay or Plum, each with a light and a dark set, chosen next to Light, Dark and Auto | ![Palettes](docs/screenshots/palettes.png) |

**On a phone** (installable, works offline): Home, then Tasks with its filters flyout, a task's sheet, and a note with the keyboard bar (a task box, a due day, indent, tag, person, undo, and a second row for heading, bold, link and table, one tap each, above the keyboard; in a table it becomes a strip for moving between cells and adding rows and columns).

<img src="docs/screenshots/phone-today.png" alt="Home on a phone" width="200"> <img src="docs/screenshots/phone-tasks.png" alt="Tasks on a phone" width="200"> <img src="docs/screenshots/phone-filters.png" alt="The filters flyout on a phone" width="200"> <img src="docs/screenshots/phone-sheet.png" alt="A task's sheet on a phone" width="200"> <img src="docs/screenshots/phone-keyboard-bar.png" alt="A note on a phone with the keyboard bar above the keyboard" width="200">

## Highlights

- **One list of tasks** from inline `- [ ]` lines and one-file-per-task notes, with Tasks (opens on All, grouped by date; one filters panel for date views, status, project, people and tags; short rows, detail on demand), a project hub (and a Board of status columns) and Calendar.
- **A live editor** with `[[links]]`, `#tags`, `@people` and type-ahead; click a link to go there, or to create it.
- **Safe by design:** every write is the smallest edit, guarded by the file's modified time, with history, a trash, and a readout of the exact lines changed.
- **Yours:** plain files, no account or server; sync with whatever you already use. Copy as formatted text for Word, Docs or email, or print to PDF.

## Documentation

- [Getting started](docs/GETTING-STARTED.md): what's what, and your first five minutes.
- [Product](docs/PRODUCT.md): what tendfile is for, who it is for, and what it will not become.
- [Information architecture](docs/INFORMATION-ARCHITECTURE.md): the four objects, the screens, and what each is for.
- [Roadmap](docs/ROADMAP.md): what is done, what is next, and what is deferred.
- [Features](docs/FEATURES.md): everything it does, by area.
- [Task formats](docs/TASK-FORMATS.md): the task syntaxes it reads and writes.
- [Principles and interface design](docs/DESIGN.md): what the app will not do and why.
- [Connecting Dropbox](docs/DROPBOX.md): setup for your own app key.
- [Google Drive](docs/GOOGLE-DRIVE.md): why it is not built yet, and the choices.
- [Importing notes](docs/IMPORT.md): bring in a pile of markdown (from SilverBullet, say), with Claude Code deciding the type, project, tags and folder for each.
- [CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md), [BACKLOG.md](BACKLOG.md), and `CLAUDE.md` for the engineering conventions.

## Develop and run it locally

```bash
npm install
npm run build && npm run serve   # then open http://127.0.0.1:4173
npm test                         # unit tests
npm run test:e2e                 # browser tests, including a real folder
npm run screenshots              # regenerate docs/screenshots (needs the server running)
npm run demo                     # re-record docs/demo.gif (needs the server running and ffmpeg)
```

## License

MIT. See `LICENSE`.
