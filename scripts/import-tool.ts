// Brings a pile of notes into a vault in four steps. Nothing is written until the last one, and that one asks for --write.
//   npx tsx scripts/import-tool.ts taxonomy <vault> <staging-folder> [--out taxonomy.md]
//   npx tsx scripts/import-tool.ts template <vault> <staging-folder> [--out manifest.json]
//   npx tsx scripts/import-tool.ts check    <vault> <staging-folder> <manifest.json>
//   npx tsx scripts/import-tool.ts apply    <vault> <staging-folder> <manifest.json> [--write] [--limit 50] [--include-low] [--no-attachments]
// See docs/IMPORT.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { VaultIndex } from '../src/index';
import { unreferencedFiles } from '../src/import-attachments';
import { HideFolder, applyEntries, checkEntries, manifestTemplate, notesIn, parseManifest, taxonomyReport } from '../src/import-manifest';
import { NodeStorage } from '../src/node-storage';

const args = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(`--${name}`);
const option = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const positional: string[] = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i] as string;
  if (a === '--out' || a === '--limit') i++;
  else if (!a.startsWith('--')) positional.push(a);
}
const [command, vaultArg, staging, manifestArg] = positional;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!command || !vaultArg || !staging) fail('Usage: import-tool.ts <taxonomy|template|check|apply> <vault> <staging-folder> [manifest.json]');
const vault = resolve(vaultArg);
if (!existsSync(vault)) fail(`No such folder: ${vault}`);

const storage = new NodeStorage(vault);
const index = new VaultIndex(storage);
await index.scan();
const staged = notesIn(index, staging);
if (!staged.length) fail(`No notes found in ${staging}/ inside ${vault}.`);
// The vocabulary is what the vault used before the import, so the staged notes do not count as "already used".
const before = new VaultIndex(new HideFolder(storage, staging));
await before.scan();

const out = option('out');
const emit = (text: string): void => {
  if (out) {
    writeFileSync(out, text);
    console.log(`Wrote ${out}`);
  } else console.log(text);
};

if (command === 'taxonomy') {
  emit(taxonomyReport(before));
} else if (command === 'template') {
  emit(`${JSON.stringify(manifestTemplate(index, staged), null, 2)}\n`);
} else if (command === 'check' || command === 'apply') {
  if (!manifestArg) fail('Give the manifest file.');
  let entries;
  try {
    entries = parseManifest(readFileSync(resolve(manifestArg), 'utf8'));
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
  const rows = await checkEntries(storage, index, before, entries, flag('no-attachments') ? undefined : staging);
  const left = staged.filter((p) => !entries.some((e) => e.path === p));
  let blocked = 0;
  const fresh = new Map<string, Set<string>>();
  for (const [n, r] of rows.entries()) {
    const e = entries[n]!;
    const lines: string[] = [];
    for (const p of r.problems) lines.push(`  BLOCKED: ${p}`);
    for (const w of r.warnings) lines.push(`  note: ${w}`);
    if (r.edit)
      lines.push(
        `  writes: ${[e.type && `type: ${e.type}`, e.project && `project: ${e.project}`, e.tags?.length && `tags: ${e.tags.join(', ')}`, e.people?.length && `people: ${e.people.join(', ')}`].filter(Boolean).join('; ')}`,
      );
    if (r.attachments?.copy) lines.push(`  copies ${r.attachments.copy} file${r.attachments.copy === 1 ? '' : 's'} to _attachments/`);
    if (r.move) lines.push(`  moves to ${r.move.to}${r.move.links ? ` (rewrites ${r.move.links} link line${r.move.links === 1 ? '' : 's'})` : ''}`);
    if (r.problems.length) blocked++;
    for (const t of r.newTerms) fresh.set(t.kind, (fresh.get(t.kind) ?? new Set()).add(t.name));
    if (lines.length) console.log(`${r.path}\n${lines.join('\n')}`);
  }
  console.log('');
  for (const [kind, names] of fresh) console.log(`New ${kind}s the vault does not use yet (approve or change): ${[...names].sort().join(', ')}`);
  if (left.length)
    console.log(`${left.length} note${left.length === 1 ? '' : 's'} in ${staging}/ are not in the manifest, for example ${left.slice(0, 3).join(', ')}`);
  const loose = flag('no-attachments') ? [] : unreferencedFiles(index, staging, staged);
  if (loose.length)
    console.log(
      `${loose.length} file${loose.length === 1 ? '' : 's'} in ${staging}/ ${loose.length === 1 ? 'is' : 'are'} not used by any note and would be left behind, for example ${loose.slice(0, 3).join(', ')}`,
    );
  console.log(`${rows.length} rows, ${rows.length - blocked} ready, ${blocked} blocked.`);

  if (command === 'apply') {
    if (!flag('write')) {
      console.log('Nothing was written. Add --write to apply.');
    } else {
      if (!existsSync(join(vault, '.git')) && !flag('no-git')) {
        fail(
          'This vault is not under git, so the changes could not be undone. Run `git init && git add -A && git commit -m before` in it first, or pass --no-git.',
        );
      }
      const limit = option('limit');
      const report = await applyEntries(storage, index, entries, {
        includeLow: flag('include-low'),
        staging,
        attachments: !flag('no-attachments'),
        limit: limit ? Number(limit) : undefined,
      });
      for (const a of report.applied) console.log(`done: ${a.path}${a.to ? ` -> ${a.to}` : ''}`);
      for (const s of report.skipped) console.log(`skipped: ${s.path} (${s.reason})`);
      console.log(`${report.applied.length} applied, ${report.skipped.length} skipped.`);
    }
  }
} else fail(`Unknown command: ${command}`);
