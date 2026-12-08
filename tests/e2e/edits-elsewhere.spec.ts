import { expect, test, type Page } from '@playwright/test';
import { listFiles, nav, openVault, readFile, writeFileExternally } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const BASE = ['# Plan', '', '- [ ] one', '', 'Middle', '', 'Last line'].join('\n');

async function openNoteInEditor(page: Page, title: string): Promise<void> {
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: title }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
}

/** Open the note, change the file from outside on the first line, then type at the very end in the editor. */
async function editBothPlaces(page: Page, outside: string, typed: string): Promise<string> {
  const dir = await openVault(page, { 'n.md': BASE });
  await openNoteInEditor(page, 'Plan');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await writeFileExternally(page, dir, 'n.md', outside);
  await page.keyboard.type(typed);
  return dir;
}

test('edits made elsewhere to a different part of the note are combined with yours, and nothing else is touched', async ({ page }) => {
  const dir = await editBothPlaces(page, BASE.replace('- [ ] one', '- [x] one'), ' typed here');
  await expect.poll(() => readFile(page, dir, 'n.md')).toBe(BASE.replace('- [ ] one', '- [x] one') + ' typed here');
  await expect(page.locator('#note-banner .notice.err')).toHaveCount(0);
  await expect(page.locator('#note-status')).toHaveText('Saved');
  // What was typed before the merge is kept as a version.
  expect((await listFiles(page, dir)).filter((f) => f.startsWith('.plainfile/history/')).length).toBeGreaterThan(0);
});

test('the same line changed in both places is not merged: the banner offers Keep both, Reload and Overwrite', async ({ page }) => {
  const dir = await editBothPlaces(page, BASE.replace('Last line', 'Last line changed outside'), ' typed here');
  const banner = page.locator('#note-banner');
  await expect(banner).toContainText('changed on disk');
  for (const name of ['Keep both', 'Reload from disk', 'Overwrite the file']) await expect(banner.getByRole('button', { name })).toBeVisible();
  expect(await readFile(page, dir, 'n.md')).toBe(BASE.replace('Last line', 'Last line changed outside'));
});

test('Reload from disk keeps what you typed in Version history first', async ({ page }) => {
  const dir = await editBothPlaces(page, BASE.replace('Last line', 'Last line changed outside'), ' my unsaved words');
  await page.getByRole('button', { name: 'Reload from disk' }).click();
  await expect(page.locator('.cm-content')).toContainText('Last line changed outside');
  expect(await readFile(page, dir, 'n.md')).toBe(BASE.replace('Last line', 'Last line changed outside'));
  const versions = (await listFiles(page, dir)).filter((f) => f.startsWith('.plainfile/history/'));
  const texts = await Promise.all(versions.map((v) => readFile(page, dir, v)));
  expect(texts).toContain(BASE + ' my unsaved words');
});

test('Keep both saves what you typed as a new note beside it and shows the file as it is on disk', async ({ page }) => {
  const dir = await editBothPlaces(page, BASE.replace('Last line', 'Last line changed outside'), ' my unsaved words');
  await page.getByRole('button', { name: 'Keep both' }).click();
  await expect(page.locator('.cm-content')).toContainText('Last line changed outside');
  await expect(page.locator('#note-banner .notice.err')).toHaveCount(0);
  expect(await readFile(page, dir, 'n.md')).toBe(BASE.replace('Last line', 'Last line changed outside'));
  expect(await readFile(page, dir, 'n (my edits).md')).toBe(BASE + ' my unsaved words');
});
