# Importing a pile of notes (from SilverBullet or anywhere)

Use this when you have a large set of markdown files to bring into an existing vault, and you want Claude Code to decide what each one is (type, project, tags, people) and where it goes, with the pictures and files they point at kept in the vault's attachments folder. It works in four steps, and nothing is written to your notes until the last one.

The tool is `scripts/import-tool.ts` in the tendfile repository. It reuses the app's own guarded edits: only the front matter lines you asked for are added, a note that changed on disk is skipped, links to a moved note are rewritten, and a note's history follows it. Claude never edits your notes directly; it only fills in a table of decisions (`manifest.json`).

## The whole process in one prompt

Open Claude Code **in your clone of the tendfile repository** (with `npm install` already run), and paste this. Change the two paths on the first line.

````text
I want to import a pile of notes into my tendfile vault, following docs/IMPORT.md in this repository. Read that file first.

VAULT = /full/path/to/my/vault
STAGING = _import        (a folder inside the vault that holds the notes to import, and the pictures and files they use)

Work through these stages in order. Stop and wait for my answer where it says STOP.

STAGE 0, safety.
- Confirm VAULT exists and STAGING is inside it with notes in it. Run `npm install` here if node_modules is missing.
- Check the vault is a git repository with everything committed. If it is not a git repository, tell me and STOP: I need to run `git init && git add -A && git commit -m "before import"` in it. If there are uncommitted changes, tell me and STOP.
- Rules for the whole job: never edit, move, create or delete any file inside VAULT yourself. The only things that change the vault are the commands `npx tsx scripts/import-tool.ts apply ... --write` in stage 4. Keep taxonomy.md and manifest.json in a work folder OUTSIDE the vault (for example ~/import-work). Do not send any note content anywhere except by reading it here.

STAGE 1, what the vault already uses.
- Run: npx tsx scripts/import-tool.ts taxonomy VAULT STAGING --out ~/import-work/taxonomy.md
- Run: npx tsx scripts/import-tool.ts template VAULT STAGING --out ~/import-work/manifest.json
- Tell me how many notes are staged and summarise taxonomy.md in five lines (types, number of tags, projects, people, main folders).

STAGE 2, classify. This writes only ~/import-work/manifest.json.
For every row, read the note in VAULT and fill in:
- type: one of note, person, meeting, topic, task, journal, project, or another type already listed in taxonomy.md. A task is one single thing to do; use it sparingly, most notes are notes.
- project: an existing project from taxonomy.md that the note clearly belongs to, else leave empty.
- tags: at most five, lower case with dashes, preferring tags already in taxonomy.md. Only tags the content supports.
- people: people the note is about or involves, using the names in taxonomy.md (lower case, dashes for spaces).
- folder: the folder from taxonomy.md that holds the most similar notes. Do not invent folders. Leave it empty if nothing fits.
- confidence: high, medium or low. Use low whenever you are guessing.
- reason: one short sentence.
Rules: prefer leaving a field empty to guessing. Never invent dates or other metadata. A new tag, project or person is allowed only when clearly warranted, and I will see every new one. Keep each row's path and title exactly as they are. Work in batches of 25 rows and save manifest.json after each batch. Do not touch the pictures and files: the tool copies those to the attachments folder by itself.

STAGE 3, check. Writes nothing.
- Run: npx tsx scripts/import-tool.ts check VAULT STAGING ~/import-work/manifest.json
- Show me: rows by confidence (high, medium, low), every BLOCKED row with its reason, every NEW tag, project, person and type, links to files that are not in the vault, files in STAGING that no note uses, and notes in STAGING that are not in the manifest. Then list the low-confidence rows with your reason for each.
- Fix what you can in manifest.json (blocked rows, wrong folders) and run check again until nothing is blocked.
- STOP. Ask me to approve the new terms and the low-confidence rows. Apply my corrections to manifest.json and re-run check.

STAGE 4, apply in batches. Only after I say "apply".
- Run: npx tsx scripts/import-tool.ts apply VAULT STAGING ~/import-work/manifest.json --write --limit 50
- Then in VAULT run `git diff --stat` and show me the summary, and commit: git add -A && git commit -m "import batch N".
- Spot check two or three changed notes by showing me their front matter and one rewritten link.
- Repeat until no rows are left. Report skipped rows with the reason, and fix them in manifest.json if the cause is mine (a taken file name, a wrong path); never force anything.
- Low-confidence rows are skipped unless I say to include them (--include-low).

STAGE 5, finish.
- Report: rows applied, rows skipped, files now in _attachments, the new tags, projects and people created, and the number of notes still in STAGING.
- Remind me to open tendfile on the vault, press Check for changes, and look at the Inbox (should be nearly empty) and Vault health (broken links). Tell me that STAGING still holds the original pictures and files, which I can delete once I have checked the result, and that `git reset --hard` in the vault to the commit before a batch undoes it.
````

## Step by step, if you prefer to run it yourself

### Before you start

1. Clone the repository and run `npm install` in it (once). Node 22 or newer.
2. Put your vault under git, so everything below can be undone:

   ```bash
   cd /path/to/your/vault
   git init
   git add -A
   git commit -m "before import"
   ```

   (If your vault is already a git repository, just make sure it is committed.)

3. Copy the dump into a **visible** folder inside the vault, for example `_import/` (a folder that starts with a dot is hidden from tendfile). Put the pictures and files the notes use in it too, keeping the folders as they were (SilverBullet addresses files from the root of the space, and the tool understands that). Leave out anything that is not your own writing, such as SilverBullet's own `Library/` or `Repo/` pages. Close tendfile on that vault while this runs, and press **Check for changes** when you open it again.

### Step 1: what the vault already uses

```bash
npx tsx scripts/import-tool.ts taxonomy /path/to/vault _import --out taxonomy.md
npx tsx scripts/import-tool.ts template /path/to/vault _import --out manifest.json
```

`taxonomy.md` lists the types, tags, projects, people and folders your vault used before the import (the staged notes are not counted). `manifest.json` has one empty row per staged note. Keep both outside the vault.

### Step 2: let Claude fill in the table (no writes to your notes)

Start Claude Code in the folder that holds `taxonomy.md` and `manifest.json`, with the vault readable, and give it the classification rules from stage 2 of the prompt above.

### Step 3: check it (still no writes)

```bash
npx tsx scripts/import-tool.ts check /path/to/vault _import manifest.json
```

It prints, for each row, what would be written, where the note would move (and how many link lines would be rewritten), and how many files it points at that would be copied to `_attachments/`, plus:

- **BLOCKED** rows (the note is missing, the name is taken in the folder, or two rows move to the same place);
- notes (for example a note that already says a different type, which is kept, another note with the same name, or a link to a file that is not in the vault);
- **new** tags, projects, people and types the vault does not use yet;
- files in `_import/` that no note points at (they would be left behind), and notes in `_import/` that are not in the manifest.

Edit `manifest.json` (by hand or by asking Claude) until you are happy, especially the low-confidence rows and the new terms.

### Step 4: apply in batches

```bash
npx tsx scripts/import-tool.ts apply /path/to/vault _import manifest.json --write --limit 50
```

Without `--write` it only repeats the check. Rows marked low confidence are skipped unless you add `--include-low`. Add `--no-attachments` to leave pictures and files alone. Run it again after a failure or for the next batch: a row that is already done changes nothing, and rows that could not be applied are listed with the reason. After each batch:

```bash
cd /path/to/vault && git diff --stat && git add -A && git commit -m "import batch"
```

Then open tendfile on the vault: the **Inbox** should be nearly empty (a note with no `type:` is untended) and **Vault health** shows any broken links. To undo a batch, `git reset --hard` to the commit before it.

## What it will and will not do

- It writes only `type`, `project`, `tags` and `people` to the front matter (a task also gets `status: todo`, since a task note needs both), never over a type the note already has, and keeps key order, comments and line endings.
- It moves a note only if the row has a `folder`, keeping its file name. The folder is where the note sits; what a note is comes from the metadata.
- **Pictures and files.** For each note, the files it points at are copied into `_attachments/` at the top of the vault (the same place pasted pictures go) and the note is changed to point there, written from the note's final folder. That covers `![](pic.png)`, `[text](doc.pdf)`, `![[pic.png]]` and `[[doc.pdf]]` (the last two become ordinary markdown links, `![](…)` and `[doc.pdf](…)`, which tendfile understands). A file is found next to the note, from the root of the staging folder (how SilverBullet writes it), from the vault root, or by its name alone. File names are made safe for links (spaces become dashes). A file used by several notes is copied once; an identical file already in `_attachments/` is reused; a different file with the same name gets `-2`. The originals stay in the staging folder, so nothing is lost and a note not yet imported still finds its picture; delete the staging folder yourself after checking. A link to a file that is not in the vault is left as it is and reported.
- SilverBullet-only syntax (queries, `${...}` expressions, `[attr: value]` attributes) is left as it is and is plain text to tendfile. `#tags` and `[[links]]` work as they do in SilverBullet.
- Note contents are sent to Claude to be classified, so leave out anything you would not share.
- Each move rescans the vault, so a very large dump takes a while; use `--limit` to work in batches.
