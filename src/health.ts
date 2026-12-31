import { setFrontmatterField } from './frontmatter';
import type { ChangeResult } from './writeback';
import type { VaultIndex } from './index';
import { noteProjects } from './projects';
import { headingLine, normHeading } from './heading-link';
import type { Note } from './parse';
import type { VaultStorage } from './storage';
import { isSetAside } from './attachments';

export interface HealthReport {
  unresolved: { from: string; line: number; target: string; kind: 'wiki' | 'md'; suggestion?: string; suggestionPath?: string }[];
  ambiguous: { from: string; line: number; target: string; kind: 'wiki' | 'md'; candidates: string[] }[];
  /** A `[[Note#Heading]]` whose note exists but has no such heading (it was renamed or removed). `target` is the link text as written. */
  missingHeadings: { from: string; line: number; target: string; note: string; heading: string; suggestion?: string }[];
  duplicates: { name: string; paths: string[] }[];
  orphans: string[];
  untyped: string[];
  missingEmbeds: {
    from: string;
    line: number;
    target: string;
    /** The one unused file with the same name, when a file was moved or renamed outside the app. */ suggestionPath?: string;
  }[];
  unusedAttachments: string[];
}

/** A note that says `health: ignore` in its frontmatter is left out of every check (a template, a scratch page, a note that is meant to stand alone). */
export const isIgnored = (n: Note): boolean => /^(ignore|ignored|skip|true|yes)$/i.test(String(n.frontmatter.health ?? '').trim());

/**
 * A note that is already findable another way is not lost: it has tags, a project, a type, or it is a task note or a folder's index.
 * Only a note with none of those, and no links in or out, is an orphan.
 */
const isPlaced = (n: Note): boolean => n.name.toLowerCase() === 'index' || !!n.fileTask || !!n.type || n.tags.length > 0 || noteProjects(n).length > 0;

export const ATTACHMENT = /\.(png|jpe?g|gif|webp|svg|pdf|heic|mp3|m4a|mp4|mov)$/i;

/**
 * Edit distance between two strings. With `max`, gives up as soon as the distance must exceed it
 * and returns max + 1, which is much faster when only near matches matter.
 */
export function levenshtein(a: string, b: string, max: number = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    let rowMin = prev[0]!;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
      if (prev[j]! < rowMin) rowMin = prev[j]!;
    }
    if (rowMin > max) return max + 1;
  }
  return prev[b.length]!;
}

/** The path of the note closest to a broken link target, if it is close enough to be a likely typo. */
export function suggestNotePath(index: VaultIndex, target: string): string | undefined {
  const want = (target.split('/').pop() ?? target).replace(/\.md$/i, '').toLowerCase();
  const limit = Math.max(2, Math.floor(want.length * 0.2));
  let best: { path: string; d: number } | undefined;
  for (const n of index.notes.values()) {
    if (Math.abs(n.name.length - want.length) > limit) continue; // too different in length to be a typo
    const d = levenshtein(want, n.name.toLowerCase(), best ? Math.min(limit, best.d) : limit);
    if (d <= limit && (!best || d < best.d)) best = { path: n.path, d };
  }
  return best?.path;
}

/** Whether two headings have a word each that starts the same way for at least four letters. */
function sharesStem(a: string, b: string): boolean {
  const wb = b.split(' ');
  return a.split(' ').some((x) => x.length >= 4 && wb.some((y) => y.length >= 4 && y.slice(0, 4) === x.slice(0, 4)));
}

/**
 * The heading of a note closest to one a link names, when it is plainly the same heading changed a little: one contains the other
 * ("Risks" and "Risk log" do not, "Risks" and "Risks and issues" do) or they differ by a few letters. undefined when nothing is close.
 */
export function suggestHeading(headings: { text: string }[], wanted: string): string | undefined {
  const w = normHeading(wanted);
  if (!w) return undefined;
  const limit = Math.max(2, Math.floor(w.length * 0.3));
  let best: { text: string; d: number } | undefined;
  for (const h of headings) {
    const t = normHeading(h.text);
    if (!t) continue;
    const contained = w.length >= 3 && (t.includes(w) || w.includes(t)) ? 0 : undefined;
    // Failing that, a heading sharing the start of a word ("Risks" and "Risk log" share "risk") is a weaker match than a typo.
    const stem = contained === undefined && sharesStem(w, t) ? limit : undefined;
    const d = contained ?? stem ?? levenshtein(w, t, best ? Math.min(limit, best.d) : limit);
    if (d <= limit && (!best || d < best.d)) best = { text: h.text, d };
  }
  return best ? best.text.replace(/\s+#+\s*$/, '').trim() : undefined;
}

/**
 * Findings only. Nothing here blocks work, and nothing is changed by running it.
 * Pass `suggestions: false` for a quick count, as the navigation badge does.
 */
export function checkHealth(index: VaultIndex, opts: { suggestions?: boolean } = {}): HealthReport {
  const suggestions = opts.suggestions ?? true;
  const r: HealthReport = {
    unresolved: [],
    ambiguous: [],
    missingHeadings: [],
    duplicates: [],
    orphans: [],
    untyped: [],
    missingEmbeds: [],
    unusedAttachments: [],
  };
  const usedFiles = new Set<string>();
  const byName = new Map<string, string[]>();

  for (const n of [...index.notes.values()].sort((a, b) => a.path.localeCompare(b.path))) {
    if (isIgnored(n)) {
      // Left out of every check, but what it embeds still counts as used.
      for (const e of n.embeds) {
        const hit = index.resolveEmbed(n, e.target);
        if (hit) usedFiles.add(hit);
      }
      continue;
    }
    // Every project folder has an index.md, so that name is expected to repeat.
    if (n.name.toLowerCase() !== 'index') {
      const names = byName.get(n.name.toLowerCase());
      if (names) names.push(n.path);
      else byName.set(n.name.toLowerCase(), [n.path]);
    }

    let outgoing = 0;
    for (const l of n.links) {
      const res = index.resolveLink(n, l);
      if (res.path) {
        outgoing++;
        const heading = l.heading?.trim() ?? '';
        const dest = heading && !heading.startsWith('^') ? index.notes.get(res.path) : undefined; // `^id` names a block, not a heading
        if (dest && headingLine(dest.headings, heading) === undefined) {
          const suggestion = suggestions ? suggestHeading(dest.headings, heading) : undefined;
          r.missingHeadings.push({
            from: n.path,
            line: l.line,
            target: `${l.target}#${l.heading}`,
            note: dest.path,
            heading,
            ...(suggestion ? { suggestion } : {}),
          });
        }
      } else if (res.ambiguous) r.ambiguous.push({ from: n.path, line: l.line, target: l.target, kind: l.kind, candidates: res.ambiguous });
      else {
        // Spelling suggestions cost a comparison against every note, so only work them out when asked.
        const suggestionPath = suggestions ? suggestNotePath(index, l.target) : undefined;
        r.unresolved.push({
          from: n.path,
          line: l.line,
          target: l.target,
          kind: l.kind,
          suggestion: suggestionPath ? index.notes.get(suggestionPath)?.name : undefined,
          suggestionPath,
        });
      }
    }
    for (const e of n.embeds) {
      const hit = index.resolveEmbed(n, e.target);
      if (hit) usedFiles.add(hit);
      else r.missingEmbeds.push({ from: n.path, line: e.line, target: e.target });
    }
    if (outgoing === 0 && !isPlaced(n) && index.backlinks(n.path).length === 0) r.orphans.push(n.path);
    if (!n.type && !n.fileTask) r.untyped.push(n.path);
  }

  for (const [name, paths] of byName) if (paths.length > 1) r.duplicates.push({ name, paths });
  // Files already set aside (moved to the unused folder on purpose) are not listed again.
  for (const f of [...index.files].sort()) if (ATTACHMENT.test(f) && !usedFiles.has(f) && !isSetAside(f)) r.unusedAttachments.push(f);
  // A missing picture or file that has moved: exactly one unused attachment with the same file name is the likely new home.
  const base = (p: string): string => (p.split('/').pop() ?? p).toLowerCase();
  for (const m of r.missingEmbeds) {
    const same = r.unusedAttachments.filter((p) => base(p) === base(decodeURIComponentSafe(m.target)));
    if (same.length === 1) m.suggestionPath = same[0];
  }
  return r;
}

function decodeURIComponentSafe(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

/** Mark a note as left out of Vault health: one frontmatter line, written with the file's modified time as the guard. */
export async function ignoreInHealth(storage: VaultStorage, index: VaultIndex, path: string): Promise<ChangeResult> {
  const stat = await storage.stat(path);
  const text = await storage.read(path);
  const next = setFrontmatterField(text, 'health', 'ignore');
  if (next === text) return { path, line: 1, before: '', after: '', written: false };
  await storage.write(path, next, stat.mtime);
  await index.refreshFile(path);
  const at = next.split('\n').findIndex((l) => /^health\s*:/.test(l));
  return { path, line: at + 1, before: '', after: 'health: ignore', written: true };
}
