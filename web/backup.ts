import { localToday } from '../src/dates';
import { ZipLimitError, zipParts, type ZipEntry } from '../src/zip';
import { downloadBlob } from './export';
import { errorMessage, render, state } from './store';
import { esc } from './util';

/**
 * Back up the vault: every visible file (notes, pictures, attachments) in one zip, downloaded to the browser's Downloads folder.
 * It only reads. Nothing in the vault is written, and the hidden `.tendfile/` folder (history, trash, templates) is not included.
 */
export const bk = {
  open: false,
  running: false,
  cancelled: false,
  done: 0,
  total: 0,
  error: '',
  /** The last finished backup, shown in the dialog until it is closed. */
  result: undefined as undefined | { name: string; files: number; bytes: number; failed: string[] },
};

/** More than this and the browser may run out of memory building the zip, so the backup says so instead of trying. */
export const BACKUP_MAX_BYTES = 1024 * 1024 * 1024;

export const fmtBytes = (n: number): string =>
  n < 1024
    ? `${n} bytes`
    : n < 1024 * 1024
      ? `${(n / 1024).toFixed(1)} KB`
      : n < 1024 ** 3
        ? `${(n / 1024 / 1024).toFixed(1)} MB`
        : `${(n / 1024 ** 3).toFixed(2)} GB`;

/** The name of the backup file: the folder's name and the day. */
export function backupName(vault: string, day: string): string {
  const base = vault
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'vault'}-backup-${day}.zip`;
}

export function openBackup(): void {
  if (!state.storage) return;
  Object.assign(bk, { open: true, running: false, cancelled: false, done: 0, total: 0, error: '', result: undefined });
  render();
}

function close(): void {
  if (bk.running) bk.cancelled = true;
  bk.open = false;
  render();
}

/** Read every file and download the zip. Files that cannot be read are listed, not skipped quietly. */
async function run(): Promise<void> {
  const { storage } = state;
  if (!storage || bk.running) return;
  Object.assign(bk, { running: true, cancelled: false, done: 0, total: 0, error: '', result: undefined });
  render();
  try {
    const files = await storage.list();
    const bytes = files.reduce((n, f) => n + f.size, 0);
    if (bytes > BACKUP_MAX_BYTES) {
      throw new ZipLimitError(
        `This folder is ${fmtBytes(bytes)}, which is too big to back up in the browser in one go. Copy the folder itself, or back up part of it.`,
      );
    }
    bk.total = files.length;
    render();
    const entries: ZipEntry[] = new Array(files.length);
    const failed: string[] = [];
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < files.length && !bk.cancelled) {
        const i = next++;
        const f = files[i] as (typeof files)[number];
        try {
          entries[i] = { path: f.path, data: await storage.readBinary(f.path), mtime: f.mtime };
        } catch {
          failed.push(f.path);
        }
        bk.done++;
        if (bk.done % 10 === 0 || bk.done === bk.total) render();
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, files.length) }, worker));
    if (bk.cancelled) return;
    const got = entries.filter(Boolean);
    const { parts, size } = zipParts(got);
    const name = backupName(state.name, localToday());
    downloadBlob(name, new Blob(parts as BlobPart[], { type: 'application/zip' }));
    bk.result = { name, files: got.length, bytes: size, failed };
  } catch (e) {
    bk.error = e instanceof ZipLimitError ? e.message : `Could not make the backup. ${errorMessage(e)}`;
  } finally {
    bk.running = false;
    render();
  }
}

export function html(): string {
  if (!bk.open) return '';
  let body = '<h2>Back up this folder</h2>';
  if (bk.result) {
    const r = bk.result;
    body +=
      `<div class="notice small" role="status"><b>Saved ${esc(r.name)}</b>: ${r.files.toLocaleString()} file${r.files === 1 ? '' : 's'}, ${fmtBytes(r.bytes)}. It went to your browser's Downloads folder.</div>` +
      (r.failed.length
        ? `<div class="notice err small"><b>${r.failed.length} file${r.failed.length === 1 ? '' : 's'} could not be read and ${r.failed.length === 1 ? 'is' : 'are'} not in the backup:</b><ul class="plain mono">${r.failed
            .slice(0, 10)
            .map((p) => `<li>${esc(p)}</li>`)
            .join('')}</ul>${r.failed.length > 10 ? `and ${r.failed.length - 10} more` : ''}</div>`
        : '') +
      '<p class="muted small" style="margin:8px 0">To restore, unzip it into an empty folder and open that folder here.</p>' +
      '<div class="row-gap"><button class="btn primary" data-act="bk-close">Done</button></div>';
  } else if (bk.running) {
    body +=
      `<p style="margin:0 0 8px">Reading files… ${bk.done.toLocaleString()} of ${bk.total ? bk.total.toLocaleString() : '…'}</p>` +
      `<div class="prog" style="width:100%"><i style="width:${bk.total ? Math.round((bk.done / bk.total) * 100) : 0}%"></i></div>` +
      '<div class="row-gap" style="margin-top:12px"><button class="btn" data-act="bk-close">Cancel</button></div>';
  } else {
    body +=
      '<p style="margin:0 0 8px">Makes one zip of every note, picture and attachment in this folder and downloads it. It only reads: nothing in your folder changes.</p>' +
      '<p class="muted small" style="margin:0 0 8px">The hidden <span class="mono">.tendfile</span> folder (history, trash, templates) is not included. The zip is built in the browser, so a very large folder may need to be copied by hand instead.</p>' +
      (bk.error ? `<div class="notice err small">${esc(bk.error)}</div>` : '') +
      '<div class="row-gap"><button class="btn primary" data-act="bk-go">Download backup (.zip)</button><button class="btn" data-act="bk-close">Cancel</button></div>';
  }
  return `<div class="modal-back" data-bk-backdrop><div class="modal" role="dialog" aria-modal="true" aria-label="Back up this folder">${body}</div></div>`;
}

export async function click(target: HTMLElement): Promise<boolean> {
  if (!bk.open) return false;
  if (target.matches('[data-bk-backdrop]')) {
    close();
    return true;
  }
  switch (target.closest<HTMLElement>('[data-act]')?.dataset.act) {
    case 'bk-close':
      close();
      return true;
    case 'bk-go':
      await run();
      return true;
  }
  return false;
}

export function keydown(e: KeyboardEvent): boolean {
  if (!bk.open || e.key !== 'Escape') return false;
  close();
  return true;
}
