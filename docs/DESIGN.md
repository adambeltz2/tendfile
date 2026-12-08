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

## What is kept in the browser, and how to forget it

Nothing goes to any server of ours. The browser holds, per device:

- **The Dropbox sign-in** in `localStorage` under `plainfile:dropbox` (the app key, the folder, and the access and refresh tokens; see `web/cloud.ts`).
  An app key is public by design (PKCE has no client secret); the tokens are not, and are never written into the code, a log or a file.
- **A saved copy of the parsed notes** in IndexedDB (`plainfile-index`, see `web/index-cache.ts`). It includes note text, so it is as private as the notes. It is only a cache.
- **Small choices**: the folder that was open last, the theme, the text width, the folder location you typed.

**Sign out of Dropbox** (the header's ⋯ menu while a Dropbox folder is open, the More sheet on a phone, and the first screen) asks Dropbox to end the
token (`auth/token/revoke`, best effort and capped at a few seconds so being offline does not hold it up), then removes the tokens, the
reopen-on-reload choice, the folder choices for Dropbox and the saved copy of its notes. The files in Dropbox are never touched.
Folders opened from this computer are forgotten from the first screen and keep no sign-in.

## Interface design

- Black and white only. A Light, Dark or Auto control on every screen; Auto follows your device.
- Typing `- [ ] ` converts to a checkbox as you type, and a typed `*` is saved as `-`.
  Inline formatting renders when you leave the line.
- X-ray shows any note as raw markdown.
- The ? button opens a cheat sheet of the syntax, with your own tags and frontmatter keys.
