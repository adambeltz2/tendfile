import { attachmentInfo, putBack, setAside, trashAttachments, type AttachmentInfo, type TidyResult } from '../src/attachment-tidy';
import { mimeFor } from '../src/attachments';
import { listTrash, restoreNote } from '../src/delete';
import { errorMessage, rescan, render, state, writeFailure } from './store';
import { esc } from './util';

/**
 * Pictures and files notes refer to, in Vault health: the ones nothing uses can be set aside to `_unused/` or moved to the trash,
 * and a grid shows every one of them with the notes that use it. Nothing here edits a note.
 */

type Filter = 'all' | 'used' | 'unused' | 'aside';

export const att = {
  filter: 'all' as Filter,
  /** How many pages of the grid are drawn (each is PAGE tiles), so a vault with thousands of pictures loads only what is looked at. */
  pages: 1,
  /** What the last action did, in words, with what it needs to be undone. */
  log: undefined as undefined | { text: string; undo?: { aside?: { from: string; to: string }[]; trashed?: { trashPath: string; originalPath: string }[] } },
  busy: false,
};

const PAGE = 24;
const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const thumbs = new Map<string, string>();

const stamp = (): string => new Date().toISOString().slice(0, 19).replace(/:/g, '-');
const leaf = (p: string): string => p.split('/').pop() ?? p;

export const infos = (): AttachmentInfo[] => (state.index ? attachmentInfo(state.index) : []);

/** The tile for one file: a picture, or its extension, with what uses it and what can be done with it. */
function tile(a: AttachmentInfo): string {
  const image = IMAGE.test(a.path);
  const ext = (/\.([A-Za-z0-9]+)$/.exec(a.path)?.[1] ?? '').toUpperCase();
  const unused = !a.usedBy.length && !a.setAside;
  const note = state.index?.notes.get(a.usedBy[0] ?? '');
  const meta = a.setAside
    ? 'Set aside'
    : unused
      ? 'Not used by any note'
      : `Used in ${a.usedBy.length} note${a.usedBy.length === 1 ? '' : 's'}${a.usedBy.length === 1 ? `: ${esc(note?.title ?? a.usedBy[0] ?? '')}` : ''}`;
  const acts = a.setAside
    ? `<button class="btn small" data-att-back="${esc(a.path)}">Put back</button>`
    : unused
      ? `<button class="btn small" data-att-aside="${esc(a.path)}" title="Move it to the _unused folder. Undo puts it back.">Set aside</button><button class="btn small" data-att-trash="${esc(a.path)}" title="Move it to the trash, where it can be restored.">Trash</button>`
      : `<button class="btn small" data-open="${esc(a.usedBy[0] ?? '')}">Open note</button>`;
  return (
    `<li class="att${unused ? ' unused' : ''}"><div class="att-thumb">${image ? `<img data-att-src="${esc(a.path)}" alt="" loading="lazy">` : `<span class="att-ext">${esc(ext)}</span>`}</div>` +
    `<div class="att-name mono small" title="${esc(a.path)}">${esc(leaf(a.path))}</div><div class="att-meta small muted">${meta}</div><div class="acts">${acts}</div></li>`
  );
}

/** The grid of every attachment with a filter, a page at a time. */
export function galleryHtml(): string {
  const all = infos();
  const count = (f: Filter): number => all.filter((a) => match(a, f)).length;
  const shown = all.filter((a) => match(a, att.filter));
  const limit = att.pages * PAGE;
  const tabs = (['all', 'used', 'unused', 'aside'] as const)
    .map(
      (f) =>
        `<button class="btn small${att.filter === f ? ' primary' : ''}" data-att-filter="${f}" aria-pressed="${att.filter === f}">${{ all: 'All', used: 'Used', unused: 'Unused', aside: 'Set aside' }[f]} ${count(f)}</button>`,
    )
    .join('');
  let h = `<div class="row-gap" style="margin:0 0 10px" role="group" aria-label="Show">${tabs}</div>`;
  h += shown.length ? `<ul class="plain att-grid">${shown.slice(0, limit).map(tile).join('')}</ul>` : '<div class="empty">No attachments here.</div>';
  if (shown.length > limit)
    h += `<div class="row-gap" style="margin:10px 0"><button class="btn small" data-att-more>Show ${Math.min(PAGE, shown.length - limit)} more</button></div>`;
  window.setTimeout(loadThumbs, 0);
  return h;
}

const match = (a: AttachmentInfo, f: Filter): boolean =>
  f === 'all' ? true : f === 'aside' ? a.setAside : f === 'used' ? a.usedBy.length > 0 : !a.usedBy.length && !a.setAside;

/** Show the pictures in the grid. Each is read once and kept until the page closes. */
async function loadThumbs(): Promise<void> {
  const { storage } = state;
  if (!storage) return;
  for (const img of document.querySelectorAll<HTMLImageElement>('img[data-att-src]:not([src])')) {
    const path = img.dataset.attSrc ?? '';
    try {
      let url = thumbs.get(path);
      if (!url) {
        url = URL.createObjectURL(new Blob([(await storage.readBinary(path)) as unknown as BlobPart], { type: mimeFor(path) }));
        thumbs.set(path, url);
      }
      img.src = url;
    } catch {
      img.alt = 'Could not read this file';
    }
  }
}

/** The Unused attachments list's own row, with the two things that can be done to it. */
export function unusedRow(path: string): string {
  const acts =
    `<button class="btn small" data-att-aside="${esc(path)}" title="Move it to the _unused folder. Undo puts it back.">Set aside</button>` +
    `<button class="btn small" data-att-trash="${esc(path)}" title="Move it to the trash, where it can be restored.">Trash</button>`;
  return `<li class="res"><div class="row"><div style="min-width:0"><div class="rt mono small">${esc(path)}</div><div class="sn small">Not used by any note.</div></div><div class="acts">${acts}</div></div></li>`;
}

/** The buttons above the unused list. */
export function bulkHtml(count: number): string {
  return `<div class="row-gap" style="margin:0 0 10px"><button class="btn primary" data-att-aside-all${att.busy ? ' disabled' : ''}>Set all ${count} aside</button><button class="btn" data-att-browse>Browse attachments</button></div>`;
}

/** What the last action did, with Undo. */
export function logHtml(): string {
  if (!att.log) return '';
  return `<div class="diff plain" role="status"><div class="cap">What changed on disk</div>${esc(att.log.text)}${att.log.undo ? ' <button class="btn small" data-att-undo>Undo</button>' : ''}</div>`;
}

function said(verb: string, r: TidyResult, to: string): string {
  const lines = r.moved.slice(0, 6).map((m) => `${m.from} → ${m.to}`);
  const more = r.moved.length > 6 ? `, and ${r.moved.length - 6} more` : '';
  const skipped = r.skipped.length
    ? ` ${r.skipped.length} left alone: ${r.skipped
        .slice(0, 3)
        .map((s) => `${leaf(s.path)} (${s.reason})`)
        .join(', ')}${r.skipped.length > 3 ? ', …' : ''}.`
    : '';
  return r.moved.length
    ? `${verb} ${r.moved.length} file${r.moved.length === 1 ? '' : 's'} ${to}: ${lines.join(', ')}${more}.${skipped}`
    : `Nothing was changed.${skipped}`;
}

async function run(job: () => Promise<void>): Promise<void> {
  if (att.busy) return;
  att.busy = true;
  render();
  try {
    await job();
  } catch (e) {
    const friendly = writeFailure(e);
    att.log = { text: friendly ?? `Could not do that. ${errorMessage(e)}` };
  }
  att.busy = false;
  await rescan();
  render();
}

export async function click(target: HTMLElement): Promise<boolean> {
  const { storage, index } = state;
  const q = (attr: string): string | undefined => target.closest<HTMLElement>(`[${attr}]`)?.getAttribute(attr) ?? undefined;
  const f = target.closest<HTMLElement>('[data-att-filter]')?.dataset.attFilter as Filter | undefined;
  if (f) {
    att.filter = f;
    att.pages = 1;
    render();
    return true;
  }
  if (target.closest('[data-att-more]')) {
    att.pages++;
    render();
    return true;
  }
  if (!storage || !index) return false;
  const aside = q('data-att-aside');
  const trash = q('data-att-trash');
  const back = q('data-att-back');
  if (aside !== undefined || target.closest('[data-att-aside-all]')) {
    const paths =
      aside !== undefined
        ? [aside]
        : infos()
            .filter((a) => !a.usedBy.length && !a.setAside)
            .map((a) => a.path);
    await run(async () => {
      const r = await setAside(storage, index, paths);
      att.log = { text: said('Set aside', r, 'to _unused/'), undo: r.moved.length ? { aside: r.moved } : undefined };
    });
    return true;
  }
  if (trash !== undefined) {
    await run(async () => {
      const r = await trashAttachments(storage, index, [trash], stamp());
      att.log = {
        text: said('Moved', r, 'to the trash'),
        undo: r.moved.length ? { trashed: r.moved.map((m) => ({ trashPath: m.to, originalPath: m.from })) } : undefined,
      };
    });
    return true;
  }
  if (back !== undefined) {
    await run(async () => {
      const r = await putBack(storage, index, [{ from: back.replace(/^_unused\//, ''), to: back }]);
      att.log = { text: said('Put back', r, 'where they were') };
    });
    return true;
  }
  if (target.closest('[data-att-undo]') && att.log?.undo) {
    const u = att.log.undo;
    await run(async () => {
      if (u.aside) {
        const r = await putBack(storage, index, u.aside);
        att.log = { text: said('Put back', r, 'where they were') };
      } else if (u.trashed) {
        const items = await listTrash(storage);
        const restored: string[] = [];
        for (const t of u.trashed) {
          const item = items.find((i) => i.trashPath === t.trashPath);
          if (item) restored.push(await restoreNote(storage, index, item));
        }
        att.log = { text: `Put back from the trash: ${restored.join(', ') || 'nothing'}.` };
      }
    });
    return true;
  }
  return false;
}
