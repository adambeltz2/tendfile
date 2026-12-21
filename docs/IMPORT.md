# Importing a pile of notes (from SilverBullet or anywhere)

Use this when you have a large set of markdown files to bring into an existing vault, and you want Claude Code to decide what each one is (type, project, tags, people) and where it goes. It works in four steps, and nothing is written to your notes until the last one.

The tool is `scripts/import-tool.ts` in the tendfile repository. It reuses the app's own guarded edits: only the front matter lines you asked for are added, a note that changed on disk is skipped, links to a moved note are rewritten, and a note's history follows it. Claude never edits your notes directly; it only fills in a table of decisions (`manifest.json`).

## Before you start

1. Clone the repository and run `npm install` in it (once). Node 22 or newer.
2. Put your vault under git, so everything below can be undone:

   ```bash
   cd /path/to/your/vault
   git init
   git add -A
   git commit -m "before import"
   ```

   (If your vault is already a git repository, just make sure it is committed.)

3. Copy the dump into a **visible** folder inside the vault, for example `_import/` (a folder that starts with a dot is hidden from tendfile). Leave out anything that is not your own writing, such as SilverBullet's own `Library/` or `Repo/` pages. Close tendfile on that vault while this runs, and press **Check for changes** when you open it again.

## Step 1: what the vault already uses

```bash
npx tsx scripts/import-tool.ts taxonomy /path/to/vault _import --out taxonomy.md
npx tsx scripts/import-tool.ts template /path/to/vault _import --out manifest.json
```

`taxonomy.md` lists the types, tags, projects, people and folders your vault used before the import (the staged notes are not counted). `manifest.json` has one empty row per staged note. Keep both next to each other, outside the vault.

## Step 2: let Claude fill in the table (no writes to your notes)

Start Claude Code in the folder that holds `taxonomy.md` and `manifest.json`, with the vault readable, and give it this prompt:

> I am importing notes into my tendfile vault. The notes to classify are in `/path/to/vault/_import/`. `manifest.json` has one row per note with empty fields; `taxonomy.md` lists what my vault already uses.
>
> **Do not edit, move, create or delete any note. The only file you write is `manifest.json`.**
>
> For each row, read the note and fill in:
>
> - `type`: one of note, person, meeting, topic, task, journal, project, or another type already in taxonomy.md. A task is a single thing to do (use sparingly: most notes are notes).
> - `project`: an existing project from taxonomy.md that the note clearly belongs to, else empty.
> - `tags`: up to five, lower case with dashes, preferring tags already in taxonomy.md. Only tags the content supports.
> - `people`: people the note is about or involving, using the names in taxonomy.md (lower case, dashes for spaces).
> - `folder`: the folder from taxonomy.md that holds the most similar notes. Do not invent folders; leave it empty if nothing fits.
> - `confidence`: high, medium or low. Use low whenever you are guessing.
> - `reason`: one short sentence.
>
> Rules: prefer leaving a field empty to guessing. Do not invent dates or any other metadata. A new tag, project or person is allowed only when clearly warranted; I will be shown every new one to approve. Keep the `path` and `title` fields exactly as they are. Work in batches of 25 rows and save `manifest.json` after each batch. When finished, tell me how many rows are high, medium and low confidence, and list every new tag, project and person you introduced.

## Step 3: check it (still no writes)

```bash
npx tsx scripts/import-tool.ts check /path/to/vault _import manifest.json
```

It prints, for each row, what would be written and where the note would move (and how many link lines would be rewritten), plus:

- **BLOCKED** rows (the note is missing, the name is taken in the folder, or two rows move to the same place);
- notes (for example a note that already says a different type, which is kept, or another note with the same name);
- **new** tags, projects, people and types the vault does not use yet;
- notes in `_import/` that are not in the manifest.

Edit `manifest.json` (by hand or by asking Claude) until you are happy, especially the low-confidence rows and the new terms.

## Step 4: apply in batches

```bash
npx tsx scripts/import-tool.ts apply /path/to/vault _import manifest.json --write --limit 50
```

Without `--write` it only repeats the check. Rows marked low confidence are skipped unless you add `--include-low`. Run it again after a failure or for the next batch: a row that is already done changes nothing, and rows that could not be applied are listed with the reason. After each batch:

```bash
cd /path/to/vault && git diff --stat && git add -A && git commit -m "import batch"
```

Then open tendfile on the vault: the **Inbox** should be nearly empty (a note with no `type:` is untended) and **Vault health** shows any broken links. To undo a batch, `git reset --hard` to the commit before it.

## What it will and will not do

- It writes only `type`, `project`, `tags` and `people` to the front matter (a task also gets `status: todo`, since a task note needs both), never over a type the note already has, and keeps key order, comments and line endings.
- It moves a note only if the row has a `folder`, keeping its file name. The folder is where the note sits; what a note is comes from the metadata.
- SilverBullet-only syntax (queries, `${...}` expressions, `[attr: value]` attributes) is left as it is and is plain text to tendfile. `#tags` and `[[links]]` work as they do in SilverBullet.
- Note contents are sent to Claude to be classified, so leave out anything you would not share.
- Each move rescans the vault, so a very large dump takes a while; use `--limit` to work in batches.
