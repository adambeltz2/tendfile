# Information architecture

Back to the [README](../README.md). The [product](PRODUCT.md) page says why; this one says what lives where.

## Four objects

| Object | What it is | Question it answers |
| --- | --- | --- |
| Task | An action with a status, and optionally a date, priority and project. An inline `- [ ]` line or a task note. | What needs to be done? |
| Project | An outcome that needs several tasks, notes and decisions. A folder with an `index.md`. | What am I trying to accomplish? |
| Note | Knowledge, reference, ideas, documentation. | What do I need to know or remember? |
| Journal | Time-based entries and daily notes. | What happened, and when? |

Everything else is a view or a workflow over these objects, never a new kind of data:

| Experience | Derived from |
| --- | --- |
| Home | Tasks, dates and active projects. |
| Inbox | Captured items not yet processed. |
| Calendar | Dated tasks and journal entries. |
| Project board and timeline | Tasks in a project. |
| Backlinks and related notes | Links between files. |
| People | `@name` references and person notes. |
| Search | An index across the vault. |

## Navigation

**Home · Inbox · Tasks · Projects · Notes**, then **Go to…**, a **Search** icon, a **Calendar** icon and **+ New**. One **⋯** menu holds the occasional screens (People, Topics, Explore connections, Vault health), the cheat sheet, Check for changes, Back up this folder, Change folder or service, and the Light | Dark | Auto switch. On a phone the same five places are the bottom bar, with the ⋯ menu as a sheet (More).

People, graph exploration and vault health do not compete for primary navigation.

## What each screen is for

| Screen | Job |
| --- | --- |
| Home | What deserves my attention today? A short, opinionated daily overview. Not configurable. |
| Inbox | What have I captured but not processed? Turn each item into a task, a note or a project item, defer it, or discard it. |
| Tasks | Every action across the vault, with consistent filters. Today is a view of this list, not a separate task system. |
| Projects | What outcomes am I pursuing, and what is the next action in each? |
| Notes | What do I know? The live editor and the note list. |
| Calendar | When do my dated commitments happen? |
| Search | Find anything by words and filters. |

## Rules for new work

- A feature is normally a new view or workflow over existing objects, not a new data model.
- Each screen has one job. If two screens answer the same question, one of them is a view of the other or goes away.
- Structure is opt-in: plain files work, and nothing is required.
- Derived data (indexes, counts, back-links, analytics) is rebuilt from the files and never stored as a second source of truth.

## Recommended folders for a new vault

For newly created vaults only. Existing structures always keep working, and nothing is moved.

```text
My Vault/
  inbox/
  projects/
    project-name/
      index.md
  tasks/
  notes/
  journal/
  people/
  templates/
  .tendfile/         (history, trash, templates; was .plainfile/, moved across automatically)
```
