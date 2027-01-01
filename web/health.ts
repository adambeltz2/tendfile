import { applyFieldFix, fieldIssues, type FieldIssue } from '../src/fields';
import { applyLinkFixes, bestLinkTarget, planLinkFixes, retargetMarkdownLink, retargetWikiLink } from '../src/fixes';
import { ignoreInHealth } from '../src/health';
import { brokenFrontmatter, emptyNotes, fixFrontmatterSpaces, mixedLineEndings, oldOpenTasks, planEmbedFixes, sameContent } from '../src/health-more';
import { inProjectFolderOnly } from '../src/legacy-folders';
import { tendMany, tendNote } from '../src/tend';
import { newNoteForLink } from '../src/linknote';
import { createTopicForTag, topicHealth } from '../src/meetings';
import { ExistsError } from '../src/storage';
import { errorMessage, getHealth, rescan, render, state, today, writeFailure, type Log } from './store';
import * as attachmentsUi from './attachments';
import { esc } from './util';

type Cat = 'links' | 'dups' | 'orphans' | 'embeds' | 'attachments' | 'gallery' | 'fields' | 'topics' | 'folders' | 'yaml' | 'empty' | 'same' | 'eol' | 'old';

/** `cat` is the check you chose; until you choose one, the first check that has something in it is shown. */
export const healthState = { cat: undefined as Cat | undefined, log: undefined as Log | undefined, previewAll: undefined as 'links' | 'embeds' | undefined };

interface Section {
  id: Cat;
  name: string;
  help: string;
  count: number;
  items: string;
  /** A place to look around rather than a problem: its count is not added to the things worth a look. */
  browse?: boolean;
}

function ignoreBtn(path: string): string {
  return `<button class="btn small" data-health-ignore="${esc(path)}" title="Adds health: ignore to this note, so no check reports on it. Undo by deleting that line.">Ignore note</button>`;
}

function openBtn(path: string, line?: number, label = 'Open'): string {
  return `<button class="btn small" data-open="${esc(path)}"${line ? ` data-line="${line}"` : ''}>${label}</button>`;
}

/** Notes that write a field a different way from the standard names, worked out again only when the notes change. */
let issuesCache: { version: number; list: FieldIssue[] } | undefined;
function tidyIssues(): FieldIssue[] {
  const idx = state.index;
  if (!idx) return [];
  if (issuesCache?.version !== idx.version) issuesCache = { version: idx.version, list: fieldIssues(idx, [...idx.notes.values()]) };
  return issuesCache.list;
}

/** The advice-only checks, worked out again only when the notes change and only while this screen is open (they are not on the badge). */
interface More {
  yaml: ReturnType<typeof brokenFrontmatter>;
  empty: string[];
  same: string[][];
  eol: string[];
  old: ReturnType<typeof oldOpenTasks>;
}
let moreCache: { version: number; day: string; list: More } | undefined;
function more(): More {
  const idx = state.index;
  const day = today();
  if (!idx) return { yaml: [], empty: [], same: [], eol: [], old: [] };
  if (moreCache?.version !== idx.version || moreCache.day !== day)
    moreCache = {
      version: idx.version,
      day,
      list: { yaml: brokenFrontmatter(idx), empty: emptyNotes(idx), same: sameContent(idx), eol: mixedLineEndings(idx), old: oldOpenTasks(idx, day) },
    };
  return moreCache.list;
}

function sections(): Section[] {
  const r = getHealth(true);
  const idx = state.index;
  if (!r || !idx) return [];
  const tidy = tidyIssues();
  const th = topicHealth(idx, today());
  const folderOnly = inProjectFolderOnly(idx);
  const m = more();
  const item = (main: string, sub: string, acts: string): string =>
    `<li class="res"><div class="row"><div style="min-width:0"><div class="rt mono small">${main}</div><div class="sn small">${sub}</div></div><div class="acts">${acts}</div></div></li>`;

  const links = [
    ...r.unresolved.map((u) => {
      const fixTo = u.kind === 'wiki' && u.suggestionPath ? bestLinkTarget(idx, u.from, u.suggestionPath) : '';
      const fix = fixTo
        ? `<button class="btn small primary" data-fix-from="${esc(u.from)}" data-fix-line="${u.line}" data-fix-old="${esc(u.target)}" data-fix-to="${esc(fixTo)}">Link to ${esc(fixTo)}</button>`
        : u.kind === 'md' && u.suggestionPath
          ? `<button class="btn small primary" data-fixmd-from="${esc(u.from)}" data-fixmd-line="${u.line}" data-fixmd-old="${esc(u.target)}" data-fixmd-to="${esc(u.suggestionPath)}">Link to ${esc(u.suggestionPath)}</button>`
          : '';
      const create = `<button class="btn small" data-create-from="${esc(u.from)}" data-create-kind="${u.kind}" data-create-target="${esc(u.target.split('#')[0] ?? u.target)}" title="Make this note, beside the one that links to it">Create note</button>`;
      return item(
        `${u.kind === 'wiki' ? `[[${esc(u.target)}]]` : esc(u.target)}`,
        `${esc(u.from)}:${u.line}${u.suggestion ? ` · closest match: ${esc(u.suggestion)}` : ' · no close match'}`,
        fix + create + openBtn(u.from, u.line) + ignoreBtn(u.from),
      );
    }),
    ...r.missingHeadings.map((u) => {
      const name = idx.notes.get(u.note)?.name ?? u.note;
      const fixTo = u.suggestion ? `${u.target.slice(0, u.target.indexOf('#') + 1)}${u.suggestion}` : '';
      return item(
        `[[${esc(u.target)}]]`,
        `${esc(u.from)}:${u.line} · ${esc(name)} has no heading “${esc(u.heading)}”${u.suggestion ? ` · closest heading: ${esc(u.suggestion)}` : ' · no close heading'}`,
        (fixTo
          ? `<button class="btn small primary" data-fix-from="${esc(u.from)}" data-fix-line="${u.line}" data-fix-old="${esc(u.target)}" data-fix-to="${esc(fixTo)}">Link to “${esc(u.suggestion ?? '')}”</button>`
          : '') + openBtn(u.from, u.line),
      );
    }),
    ...r.ambiguous.map((u) =>
      item(
        `[[${esc(u.target)}]]`,
        `${esc(u.from)}:${u.line} · matches ${u.candidates.length} notes. Pick one:`,
        (u.kind === 'wiki'
          ? u.candidates
              .map(
                (c) =>
                  `<button class="btn small" data-fix-from="${esc(u.from)}" data-fix-line="${u.line}" data-fix-old="${esc(u.target)}" data-fix-to="${esc(c.replace(/\.md$/i, ''))}">${esc(c)}</button>`,
              )
              .join('')
          : '') + openBtn(u.from, u.line),
      ),
    ),
  ];
  return [
    {
      id: 'links',
      name: 'Broken links',
      help: 'Links that point to nothing, to more than one note, or to a heading the note no longer has. A fix edits only the link text.',
      count: links.length,
      items: links.join(''),
    },
    {
      id: 'dups',
      name: 'Duplicate names',
      help: 'Two notes share a name, so a link by name is ambiguous. Links will include the folder.',
      count: r.duplicates.length,
      items: r.duplicates
        .map((d) =>
          item(esc(d.name), esc(d.paths.join(', ')), d.paths.map((p) => openBtn(p, undefined, `Open ${esc(p.split('/').slice(-2).join('/'))}`)).join('')),
        )
        .join(''),
    },
    {
      id: 'orphans',
      name: 'Orphan notes',
      help: 'Notes with no links in or out. They are only findable by search.',
      count: r.orphans.length,
      items: r.orphans.map((p) => item(esc(p), 'No links to or from this note, and no tag, project or type.', openBtn(p) + ignoreBtn(p))).join(''),
    },
    {
      id: 'embeds',
      name: 'Missing images',
      help: 'Images and files a note refers to that are not in the folder. If the file was moved or renamed outside the app and one unused file has the same name, a fix points the link at it.',
      count: r.missingEmbeds.length,
      items: r.missingEmbeds
        .map((m) =>
          item(
            esc(m.target),
            `${esc(m.from)}:${m.line}`,
            (m.suggestionPath
              ? `<button class="btn small primary" data-fixmd-from="${esc(m.from)}" data-fixmd-line="${m.line}" data-fixmd-old="${esc(m.target)}" data-fixmd-to="${esc(m.suggestionPath)}">Point to ${esc(m.suggestionPath)}</button>`
              : '') + openBtn(m.from, m.line),
          ),
        )
        .join(''),
    },
    {
      id: 'attachments',
      name: 'Unused attachments',
      help: 'Images and files that no note refers to. Nothing is deleted automatically.',
      count: r.unusedAttachments.length,
      items: r.unusedAttachments.map(attachmentsUi.unusedRow).join(''),
    },
    {
      id: 'gallery',
      name: 'Attachments',
      help: 'Every picture and file that notes refer to, with the notes that use them. Set aside moves an unused one to the _unused folder and Trash moves it to the trash; both can be undone, and no note is edited.',
      count: attachmentsUi.infos().length,
      items: '',
      browse: true,
    },
    {
      id: 'fields',
      name: 'Fields to tidy',
      help: 'Notes that write a field a different way from the standard names, such as a status spelled "In Progress" or a deadline instead of due. Each fix changes one line in one note, and only when you press it.',
      count: tidy.length,
      items:
        tidy
          .slice(0, 60)
          .map((i) =>
            item(
              esc(i.path),
              `${esc(i.message)}${i.fix ? ` <span class="mono">${esc(i.fix.before)} → ${esc(i.fix.after)}</span>` : ''}`,
              (i.fix ? `<button class="btn small primary" data-tidy-fix="${esc(i.id)}">Fix</button>` : '') + openBtn(i.path),
            ),
          )
          .join('') + (tidy.length > 60 ? `<li class="muted small">and ${tidy.length - 60} more</li>` : ''),
    },
    {
      id: 'folders',
      name: 'In a project folder only',
      help: "Notes that sit in a project's folder but do not name the project. A folder no longer makes a note belong to a project; only project: does. Each fix adds one project: line to one note, and nothing moves.",
      count: folderOnly.length,
      items: folderOnly
        .map((f) =>
          item(
            esc(f.note.path),
            `Add <span class="mono">project: ${esc(f.project)}</span>`,
            `<button class="btn small primary" data-pf-path="${esc(f.note.path)}" data-pf-project="${esc(f.project)}">Add project</button>` +
              openBtn(f.note.path),
          ),
        )
        .join(''),
    },
    {
      id: 'yaml',
      name: 'Unreadable frontmatter',
      help: 'Notes whose frontmatter cannot be read as YAML, so their fields (type, status, tags, due…) are ignored until it is fixed. A missing space after a colon is fixed in one click; anything else is yours to correct in the note.',
      count: m.yaml.length,
      items: m.yaml
        .map((b) =>
          item(
            esc(b.path),
            esc(b.message),
            (b.fixLines.length
              ? `<button class="btn small primary" data-yaml-fix="${esc(b.path)}">Add the missing space${b.fixLines.length > 1 ? 's' : ''}</button>`
              : '') +
              openBtn(b.path) +
              ignoreBtn(b.path),
          ),
        )
        .join(''),
    },
    {
      id: 'empty',
      name: 'Empty notes',
      help: 'Notes with nothing in them but a heading, and no link, picture or task: a quick note never written in. Advice only; open one to write in it or delete it.',
      count: m.empty.length,
      items: m.empty.map((p) => item(esc(p), 'Nothing in it yet.', openBtn(p) + ignoreBtn(p))).join(''),
    },
    {
      id: 'same',
      name: 'Same content',
      help: 'Notes whose whole text is the same as another note’s, such as a copy made by a sync tool. Open them to decide which to keep.',
      count: m.same.length,
      items: m.same
        .map((g) =>
          item(
            esc(g.map((p) => p.split('/').pop() ?? p).join(' = ')),
            esc(g.join(', ')),
            g.map((p) => openBtn(p, undefined, `Open ${esc(p.split('/').slice(-2).join('/'))}`)).join(''),
          ),
        )
        .join(''),
    },
    {
      id: 'eol',
      name: 'Mixed line endings',
      help: 'Notes that use both Windows and Unix line endings, usually after two programs edited them. tendfile keeps whichever ending each line has and never converts a file, so this is only to tell you.',
      count: m.eol.length,
      items: m.eol.map((p) => item(esc(p), 'Uses both kinds of line ending.', openBtn(p) + ignoreBtn(p))).join(''),
    },
    {
      id: 'old',
      name: 'Old open tasks',
      help: 'Tasks still open that say they were added more than 90 days ago. Finish them, put them off, or let them go; nothing is changed here.',
      count: m.old.length,
      items:
        m.old
          .slice(0, 60)
          .map((t) => item(esc(t.title), `${esc(t.path)}:${t.line} · added ${esc(t.created)}, ${t.days} days ago`, openBtn(t.path, t.line)))
          .join('') + (m.old.length > 60 ? `<li class="muted small">and ${m.old.length - 60} more (Tasks shows them all)</li>` : ''),
    },
    {
      id: 'topics',
      name: 'Topics',
      help: 'Tags used in several meetings that no topic collects, and topics with open actions that no meeting has discussed for a month. Advice only: a topic claims a tag in its own tags: line.',
      count: th.strayTags.length + th.quietTopics.length,
      items:
        th.strayTags
          .map((s) =>
            item(
              `#${esc(s.tag)}`,
              `Used on ${s.lines} line${s.lines === 1 ? '' : 's'} in ${s.meetings} meetings, and no topic collects it.`,
              `<button class="btn small primary" data-topic-create="${esc(s.tag)}">Create topic</button>`,
            ),
          )
          .join('') +
        th.quietTopics
          .map((q) => item(esc(q.title), `${q.open} open action${q.open === 1 ? '' : 's'}, last discussed ${q.days} days ago.`, openBtn(q.path)))
          .join(''),
    },
  ];
}

/** The safe fixes (broken links with a close match) in one go: a button, then the exact lines for approval. */
function fixAllHtml(kind: 'links' | 'embeds'): string {
  const r = getHealth(true);
  const idx = state.index;
  if (!r || !idx) return '';
  const fixes = kind === 'links' ? planLinkFixes(idx, r.unresolved) : planEmbedFixes(idx, r.missingEmbeds);
  if (fixes.length < 2) return '';
  const what = kind === 'links' ? 'with a close match' : 'pictures that have moved';
  if (healthState.previewAll !== kind) {
    return `<div class="row-gap" style="margin:0 0 10px"><button class="btn" data-fixall-preview="${kind}">Fix all ${fixes.length} ${what}…</button></div>`;
  }
  const shown = fixes.slice(0, 40);
  return (
    `<div class="notice" role="group" aria-label="Fix all ${kind === 'links' ? 'links with a close match' : what}"><b>${fixes.length} ${kind === 'links' ? 'links' : 'pictures'} will change.</b> Only the link address is edited, on exactly these lines. Each write is guarded, and a line that has changed since is skipped.` +
    `<div class="fixall-list">${shown.map((f) => `<div class="small"><span class="mono muted">${esc(f.from)}:${f.line}</span><div class="del"><span class="sg">−</span><span>${esc(f.before)}</span></div><div class="add"><span class="sg">+</span><span>${esc(f.after)}</span></div></div>`).join('')}${fixes.length > shown.length ? `<div class="small muted">and ${fixes.length - shown.length} more</div>` : ''}</div>` +
    `<button class="btn primary small" data-fixall-apply>Apply all ${fixes.length}</button> <button class="btn small" data-fixall-cancel>Cancel</button></div>`
  );
}

export function html(): string {
  const secs = sections();
  const r = getHealth(true);
  if (!secs.length || !r) return '';
  const checks = secs.filter((s) => !s.browse);
  const total = checks.reduce((n, s) => n + s.count, 0);
  const cur = secs.find((s) => s.id === healthState.cat) ?? checks.find((s) => s.count > 0) ?? secs[0]!;
  let h = '<div class="frame two"><aside class="side"><div><h2>Checks</h2><ul>';
  for (const s of secs) {
    h += `<li><button class="item" data-cat="${s.id}" aria-current="${s.id === cur.id}">${esc(s.name)} <span class="n">${s.browse ? s.count : s.count || '✓'}</span></button></li>`;
  }
  h += `</ul></div><div class="stat">${state.index?.notes.size ?? 0} notes</div></aside><section class="main"><h2 class="title">Vault health</h2>`;
  const breakdown = checks
    .filter((s) => s.count)
    .map((s) => `${s.name.toLowerCase()}: ${s.count}`)
    .join(', ');
  h += `<p class="meta">${total ? `${total} thing${total === 1 ? '' : 's'} worth a look (${esc(breakdown)}). None of them stop anything from working.` : 'All checks are clear.'}</p>`;
  h += `<div class="grp" style="margin-top:0">${esc(cur.name)}</div><p class="muted small" style="margin:0 0 6px">${esc(cur.help)}</p>`;
  if (cur.id === 'links' || cur.id === 'embeds') h += fixAllHtml(cur.id);
  if (cur.id === 'yaml' && more().yaml.filter((b) => b.fixLines.length).length > 1)
    h += `<div class="row-gap" style="margin:0 0 10px"><button class="btn primary" data-yaml-all>Add the missing spaces in all ${more().yaml.filter((b) => b.fixLines.length).length}</button></div>`;
  if (cur.id === 'fields' && tidyIssues().filter((i) => i.fix).length > 1)
    h += `<div class="row-gap" style="margin:0 0 10px"><button class="btn primary" data-tidy-fixall>Fix all ${tidyIssues().filter((i) => i.fix).length}</button></div>`;
  if (cur.id === 'folders' && cur.count > 1)
    h += `<div class="row-gap" style="margin:0 0 10px"><button class="btn primary" data-pf-all>Add project to all ${cur.count}</button></div>`;
  if (cur.id === 'attachments' && cur.count > 0) h += attachmentsUi.bulkHtml(cur.count);
  if (cur.id === 'gallery') h += attachmentsUi.galleryHtml();
  else h += cur.count ? `<ul class="plain">${cur.items}</ul>` : '<div class="empty">Nothing to fix here.</div>';
  if (cur.id === 'attachments' || cur.id === 'gallery') h += attachmentsUi.logHtml();
  const log = healthState.log;
  if (log) {
    if ('message' in log) h += `<div class="diff plain"><div class="cap">${esc(log.title ?? 'Not saved')}</div>${esc(log.message)}</div>`;
    else {
      h +=
        `<div class="diff"><div class="cap">What changed on disk</div><div class="muted">${esc(log.path)}:${log.line}</div>` +
        `<div class="del"><span class="sg">−</span><span>${esc(log.before)}</span></div>` +
        `<div class="add"><span class="sg">+</span><span>${esc(log.after)}</span></div></div>`;
    }
  }
  h += `<p class="note">Nothing here blocks you from working. Every fix edits the smallest piece of text and shows what it changed. ${r.untyped.length} note${r.untyped.length === 1 ? ' is' : 's are'} untended (no type); the Inbox lists them.</p></section></div>`;
  return h;
}

export async function click(target: HTMLElement): Promise<boolean> {
  if (target.closest('[data-att-browse]')) {
    healthState.cat = 'gallery';
    healthState.log = undefined;
    render();
    return true;
  }
  if (await attachmentsUi.click(target)) return true;
  const cat = target.closest<HTMLElement>('[data-cat]')?.dataset.cat as Cat | undefined;
  if (cat) {
    healthState.cat = cat;
    healthState.log = undefined;
    render();
    return true;
  }
  if (target.closest('[data-fixall-preview]') || target.closest('[data-fixall-cancel]')) {
    healthState.previewAll =
      target.closest<HTMLElement>('[data-fixall-preview]')?.dataset.fixallPreview === 'embeds'
        ? 'embeds'
        : target.closest('[data-fixall-preview]')
          ? 'links'
          : undefined;
    render();
    return true;
  }
  if (target.closest('[data-fixall-apply]')) {
    const { storage, index } = state;
    const r = getHealth(true);
    if (!storage || !index || !r) return true;
    const kind = healthState.previewAll;
    healthState.previewAll = undefined;
    try {
      const { changes, skipped } = await applyLinkFixes(
        storage,
        index,
        kind === 'embeds' ? planEmbedFixes(index, r.missingEmbeds) : planLinkFixes(index, r.unresolved),
      );
      const last = changes[changes.length - 1];
      healthState.log = last ?? { message: 'Nothing was changed.' };
      if (skipped) healthState.log = { message: `Fixed ${changes.length}; ${skipped} had changed since and were left alone.` };
    } catch (e) {
      const friendly = writeFailure(e);
      if (friendly) await rescan();
      healthState.log = { message: friendly ?? `Could not save that change. ${errorMessage(e)}` };
    }
    await rescan();
    render();
    return true;
  }
  const pf = target.closest<HTMLElement>('[data-pf-path]');
  if (pf || target.closest('[data-pf-all]')) {
    const { storage, index } = state;
    if (!storage || !index) return true;
    try {
      if (pf) healthState.log = await tendNote(storage, index, pf.dataset.pfPath ?? '', { project: pf.dataset.pfProject ?? '' });
      else {
        // One guarded write per note; each is worked out from the current index, and a note that changed on disk is left alone.
        let last: Log | undefined;
        let skipped = 0;
        for (const f of inProjectFolderOnly(index)) {
          const done = await tendMany(storage, index, [f.note.path], { project: f.project });
          skipped += done.skipped.length;
          if (done.done.length) last = done.done[done.done.length - 1];
        }
        healthState.log = skipped
          ? { message: `Fixed what could be; ${skipped} had changed since and were left alone.` }
          : (last ?? { message: 'Nothing was changed.' });
      }
    } catch (e) {
      const friendly = writeFailure(e);
      if (friendly) await rescan();
      healthState.log = { message: friendly ?? `Could not save that change. ${errorMessage(e)}` };
    }
    await rescan();
    render();
    return true;
  }
  const yamlOne = target.closest<HTMLElement>('[data-yaml-fix]')?.dataset.yamlFix;
  if (yamlOne || target.closest('[data-yaml-all]')) {
    const { storage, index } = state;
    if (!storage || !index) return true;
    const paths = yamlOne
      ? [yamlOne]
      : brokenFrontmatter(index)
          .filter((b) => b.fixLines.length)
          .map((b) => b.path);
    let last: Log | undefined;
    let skipped = 0;
    for (const p of paths) {
      try {
        const done = await fixFrontmatterSpaces(storage, index, p);
        if (done.written) last = done;
      } catch (e) {
        const friendly = writeFailure(e);
        if (!friendly) {
          last = { message: `Could not save that change. ${errorMessage(e)}` };
          break;
        }
        skipped++;
        await rescan();
      }
    }
    healthState.log = skipped
      ? { message: `Fixed what could be; ${skipped} had changed since and were left alone.` }
      : (last ?? { message: 'Nothing was changed.' });
    render();
    return true;
  }
  const ignore = target.closest<HTMLElement>('[data-health-ignore]')?.dataset.healthIgnore;
  if (ignore) {
    const { storage, index } = state;
    if (!storage || !index) return true;
    try {
      const done = await ignoreInHealth(storage, index, ignore);
      healthState.log = done.written ? done : { message: 'That note already says health: ignore.' };
    } catch (e) {
      const friendly = writeFailure(e);
      if (friendly) await rescan();
      healthState.log = { message: friendly ?? `Could not save that change. ${errorMessage(e)}` };
    }
    render();
    return true;
  }
  const tidyOne = target.closest<HTMLElement>('[data-tidy-fix]')?.dataset.tidyFix;
  if (tidyOne || target.closest('[data-tidy-fixall]')) {
    const { storage, index } = state;
    if (!storage || !index) return true;
    const todo = (tidyOne ? tidyIssues().filter((i) => i.id === tidyOne) : tidyIssues().filter((i) => i.fix)).map((i) => i.id);
    for (const id of todo) {
      try {
        // Worked out again from what is on disk now, since one note can have several fixes.
        issuesCache = undefined;
        const now = tidyIssues().find((i) => i.id === id);
        if (now) healthState.log = await applyFieldFix(storage, index, now);
      } catch (e) {
        const friendly = writeFailure(e);
        if (friendly) await rescan();
        healthState.log = { message: friendly ?? `Could not tidy a note. ${errorMessage(e)}` };
        break;
      }
    }
    issuesCache = undefined;
    render();
    return true;
  }
  const create = target.closest<HTMLElement>('[data-create-from]');
  if (create) {
    const { storage, index } = state;
    if (!storage || !index) return true;
    let log: Log;
    try {
      const plan = newNoteForLink(
        create.dataset.createFrom ?? '',
        { kind: create.dataset.createKind === 'md' ? 'md' : 'wiki', target: create.dataset.createTarget ?? '' },
        today(),
      );
      await storage.create(plan.path, plan.content);
      await index.refreshFile(plan.path);
      log = { path: plan.path, line: 2, before: '', after: `title: ${plan.title}`, written: true };
    } catch (e) {
      const friendly = e instanceof ExistsError ? 'That note already exists. Rescan to update this list.' : writeFailure(e);
      log = { message: friendly ?? `Could not create the note. ${errorMessage(e)}` };
    }
    await rescan(); // the list is worked out again from the files
    healthState.log = log;
    render();
    return true;
  }
  const mkTopic = target.closest<HTMLElement>('[data-topic-create]');
  if (mkTopic) {
    const { storage, index } = state;
    if (!storage || !index) return true;
    let log: Log;
    try {
      const path = await createTopicForTag(storage, index, mkTopic.dataset.topicCreate ?? '', today());
      log = { path, line: 2, before: '', after: `type: topic, tags: [${mkTopic.dataset.topicCreate ?? ''}]`, written: true };
    } catch (e) {
      log = { message: writeFailure(e) ?? `Could not create the topic. ${errorMessage(e)}` };
    }
    await rescan();
    healthState.log = log;
    render();
    return true;
  }
  const fixMd = target.closest<HTMLElement>('[data-fixmd-from]');
  if (fixMd) {
    const { storage, index } = state;
    if (!storage || !index) return true;
    try {
      healthState.log = await retargetMarkdownLink(
        storage,
        index,
        fixMd.dataset.fixmdFrom ?? '',
        Number(fixMd.dataset.fixmdLine),
        fixMd.dataset.fixmdOld ?? '',
        fixMd.dataset.fixmdTo ?? '',
      );
    } catch (e) {
      const friendly = writeFailure(e);
      if (friendly) await rescan();
      healthState.log = { message: friendly ?? `Could not save that change. ${errorMessage(e)}` };
    }
    render();
    return true;
  }
  const fix = target.closest<HTMLElement>('[data-fix-from]');
  if (fix) {
    const { storage, index } = state;
    if (!storage || !index) return true;
    try {
      healthState.log = await retargetWikiLink(
        storage,
        index,
        fix.dataset.fixFrom ?? '',
        Number(fix.dataset.fixLine),
        fix.dataset.fixOld ?? '',
        fix.dataset.fixTo ?? '',
      );
    } catch (e) {
      const friendly = writeFailure(e);
      if (friendly) await rescan();
      healthState.log = { message: friendly ?? `Could not save that change. ${errorMessage(e)}` };
    }
    render();
    return true;
  }
  return false;
}
