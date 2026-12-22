import { ATTACHMENTS_DIR, safeName } from './attachments';
import { dirname, joinPath, type VaultIndex } from './index';
import { ADDRESS } from './link-syntax';
import { relativePath } from './move';
import { ExistsError, type VaultStorage } from './storage';
import { frontmatterLength } from './task-line';
import type { ChangeResult } from './writeback';

/**
 * Files that imported notes point at (pictures, PDFs and other attachments) are copied into the vault's attachments folder,
 * and the notes are changed to point there. The copy is made, never a move, so a file still wanted by a note that has not been
 * imported yet is not pulled out from under it, and the staged original is left for the person to remove. A file that is already
 * in the attachments folder, or an identical one with the same name, is reused. Links to notes are not handled here.
 */

export interface FileRef {
  /** 1-based line, and the span of the whole link on that line. */
  line: number;
  start: number;
  end: number;
  /** The address as written (decoded), without any `#anchor`. */
  target: string;
  /** Text after the address that stays as it was: an `#anchor` and a quoted title. */
  tail: string;
  embed: boolean;
  /** The words shown for it. Empty when none were given. */
  label: string;
  style: 'markdown' | 'wiki';
}

const FENCE = /^\s*(```|~~~)/;
const MDLINK = new RegExp(String.raw`(!?)\[([^\]]*)\]\((${ADDRESS})((?:\s+"[^"]*")?)\)`, 'g');
const WIKI = /(!?)\[\[([^\]|#]+?)(#[^\]|]*)?(?:\|([^\]]*))?\]\]/g;
const EXTERNAL = /^([a-z][a-z0-9+.-]*:|#|\/\/)/i;
const HAS_EXT = /\.[A-Za-z0-9]{1,8}$/;

const decode = (s: string): string => {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
};

/** Every link or embed in the note that could point at a file other than a note: not in front matter, code blocks or code spans. */
export function findFileRefs(text: string): FileRef[] {
  const lines = text.split('\n');
  const skip = text.slice(0, frontmatterLength(text)).split('\n').length - 1;
  const refs: FileRef[] = [];
  let fenced = false;
  for (let i = skip; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    if (FENCE.test(raw)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const masked = raw.replace(/`[^`]*`/g, (m) => ' '.repeat(m.length));
    for (const m of masked.matchAll(MDLINK)) {
      const full = decode(m[3] ?? '');
      if (EXTERNAL.test(full)) continue;
      const hash = full.indexOf('#');
      const target = hash >= 0 ? full.slice(0, hash) : full;
      if (!target || /\.md$/i.test(target) || !HAS_EXT.test(target)) continue;
      refs.push({
        line: i + 1,
        start: m.index,
        end: m.index + m[0].length,
        target,
        tail: (hash >= 0 ? full.slice(hash) : '') + (m[4] ?? ''),
        embed: m[1] === '!',
        label: m[2] ?? '',
        style: 'markdown',
      });
    }
    for (const m of masked.matchAll(WIKI)) {
      const target = (m[2] ?? '').trim();
      if (!target || /\.md$/i.test(target) || !HAS_EXT.test(target)) continue;
      refs.push({ line: i + 1, start: m.index, end: m.index + m[0].length, target, tail: m[3] ?? '', embed: m[1] === '!', label: m[4] ?? '', style: 'wiki' });
    }
  }
  return refs;
}

/** Finds the file a reference means: beside the note, then from the staging folder (how SilverBullet addresses a page), then from the vault root, then by name alone. */
export function fileResolver(index: VaultIndex, staging?: string): (notePath: string, target: string) => string | undefined {
  const exact = new Map<string, string>();
  const byName = new Map<string, string[]>();
  for (const f of index.files) {
    if (/\.md$/i.test(f)) continue;
    exact.set(f.toLowerCase(), f);
    const base = (f.split('/').pop() ?? f).toLowerCase();
    byName.set(base, [...(byName.get(base) ?? []), f]);
  }
  return (notePath, target) => {
    const t = target.replace(/^\/+/, '');
    const candidates = [target.startsWith('/') ? t : joinPath(dirname(notePath), t), ...(staging ? [joinPath(staging, t)] : []), t];
    for (const c of candidates) {
      const hit = exact.get(c.toLowerCase());
      if (hit) return hit;
    }
    if (!t.includes('/')) {
      const named = byName.get(t.toLowerCase()) ?? [];
      return named.find((f) => staging && f.startsWith(`${staging}/`)) ?? named[0];
    }
    return undefined;
  };
}

/** What the note's file links come to: the ones that reach a file in the vault, and the ones that do not. */
export function attachmentPlan(
  notePath: string,
  text: string,
  resolve: (notePath: string, target: string) => string | undefined,
): { found: { ref: FileRef; file: string }[]; missing: string[] } {
  const found: { ref: FileRef; file: string }[] = [];
  const missing: string[] = [];
  for (const ref of findFileRefs(text)) {
    const file = resolve(notePath, ref.target);
    // A wiki link such as [[v2.0 plan]] only counts when it really reaches a file; a missing one may be a note.
    if (!file) {
      if (ref.style === 'markdown') missing.push(ref.target);
      continue;
    }
    found.push({ ref, file });
  }
  return { found, missing };
}

/**
 * Put a copy of `source` in the attachments folder and say where it is. Nothing is overwritten: a name that is taken by a
 * different file gets `-2`, `-3` and so on, and an identical file with the same name is reused.
 */
export async function placeAttachment(storage: VaultStorage, index: VaultIndex, source: string): Promise<string> {
  if (source.startsWith(`${ATTACHMENTS_DIR}/`)) return source;
  const base = source.split('/').pop() ?? source;
  const wanted = safeName(base) || base.replace(/[^\w.-]+/g, '-');
  const dot = wanted.lastIndexOf('.');
  const stem = dot > 0 ? wanted.slice(0, dot) : wanted;
  const ext = dot > 0 ? wanted.slice(dot) : '';
  const bytes = await storage.readBinary(source);
  for (let n = 1; n < 1000; n++) {
    const path = `${ATTACHMENTS_DIR}/${stem}${n > 1 ? `-${n}` : ''}${ext}`;
    try {
      await storage.createBinary(path, bytes);
      await index.refreshFile(path);
      return path;
    } catch (e) {
      if (!(e instanceof ExistsError)) throw e;
      const there = await storage.readBinary(path);
      if (there.length === bytes.length && there.every((b, i) => b === bytes[i])) return path;
    }
  }
  throw new Error(`Could not find a free name for ${base}.`);
}

/** The line as it is after pointing the link at `dest` (a vault path), written relative to the note. */
export function rewriteRef(line: string, ref: FileRef, notePath: string, dest: string): string {
  const rel = relativePath(dirname(notePath), dest);
  const name = ref.target.split('/').pop() ?? ref.target;
  let next: string;
  if (ref.style === 'markdown') next = `${ref.embed ? '!' : ''}[${ref.label}](${rel}${ref.tail})`;
  else
    next = ref.embed
      ? `![${ref.label}](${rel}${ref.tail.startsWith('#') ? ref.tail : ''})`
      : `[${ref.label || name}](${rel}${ref.tail.startsWith('#') ? ref.tail : ''})`;
  return line.slice(0, ref.start) + next + line.slice(ref.end);
}

/**
 * Copy every file the note points at into the attachments folder and change the note to point there. The write is guarded by
 * the modified time. `copies` remembers where each source went, so a file used by many notes is copied once.
 */
export async function importAttachments(
  storage: VaultStorage,
  index: VaultIndex,
  notePath: string,
  resolve: (notePath: string, target: string) => string | undefined,
  copies: Map<string, string>,
): Promise<ChangeResult[]> {
  const stat = await storage.stat(notePath);
  const text = await storage.read(notePath);
  const plan = attachmentPlan(notePath, text, resolve);
  if (!plan.found.length) return [];
  const lines = text.split('\n');
  const changes: ChangeResult[] = [];
  // Last link on a line first, so the spans of the ones before it stay right.
  for (const { ref, file } of [...plan.found].sort((a, b) => b.ref.line - a.ref.line || b.ref.start - a.ref.start)) {
    let dest = copies.get(file);
    if (!dest) {
      dest = await placeAttachment(storage, index, file);
      copies.set(file, dest);
    }
    const raw = lines[ref.line - 1] ?? '';
    const cr = raw.endsWith('\r') ? '\r' : '';
    const before = cr ? raw.slice(0, -1) : raw;
    const after = rewriteRef(before, ref, notePath, dest);
    if (after !== before) lines[ref.line - 1] = after + cr;
  }
  const next = lines.join('\n');
  if (next === text) return [];
  await index.refreshFile(notePath, { text: next, entry: await storage.write(notePath, next, stat.mtime) });
  const was = text.split('\n');
  lines.forEach((l, i) => {
    if (l !== was[i]) changes.push({ path: notePath, line: i + 1, before: (was[i] ?? '').replace(/\r$/, ''), after: l.replace(/\r$/, ''), written: true });
  });
  return changes;
}

/** Files in the staging folder that no staged note points at, so they would be left behind. */
export function unreferencedFiles(index: VaultIndex, staging: string, notePaths: string[]): string[] {
  const resolve = fileResolver(index, staging);
  const used = new Set<string>();
  for (const p of notePaths) {
    const text = index.notes.get(p)?.text ?? '';
    for (const ref of findFileRefs(text)) {
      const f = resolve(p, ref.target);
      if (f) used.add(f);
    }
  }
  return [...index.files].filter((f) => f.startsWith(`${staging}/`) && !/\.md$/i.test(f) && !used.has(f)).sort();
}

/**
 * After a note has moved from `from` to `to`: links to attachments that are not pictures (`[ticket](../_attachments/x.pdf)`) were
 * written relative to the old folder, and the move only re-points pictures and links to notes. Point them from the new folder.
 */
export async function retargetFileLinks(storage: VaultStorage, index: VaultIndex, from: string, to: string): Promise<ChangeResult[]> {
  if (dirname(from) === dirname(to)) return [];
  const stat = await storage.stat(to);
  const text = await storage.read(to);
  const lines = text.split('\n');
  const was = [...lines];
  for (const ref of findFileRefs(text)
    .filter((r) => !r.embed && r.style === 'markdown')
    .sort((a, b) => b.line - a.line || b.start - a.start)) {
    const abs = joinPath(dirname(from), ref.target);
    if (!abs.startsWith(`${ATTACHMENTS_DIR}/`) || !index.files.has(abs)) continue;
    const raw = lines[ref.line - 1] ?? '';
    const cr = raw.endsWith('\r') ? '\r' : '';
    const before = cr ? raw.slice(0, -1) : raw;
    lines[ref.line - 1] = rewriteRef(before, ref, to, abs) + cr;
  }
  const next = lines.join('\n');
  if (next === text) return [];
  await index.refreshFile(to, { text: next, entry: await storage.write(to, next, stat.mtime) });
  const changes: ChangeResult[] = [];
  lines.forEach((l, i) => {
    if (l !== was[i]) changes.push({ path: to, line: i + 1, before: (was[i] ?? '').replace(/\r$/, ''), after: l.replace(/\r$/, ''), written: true });
  });
  return changes;
}
