import { expect, test } from '@playwright/test';
import { listFiles, nav, noteItem, openVault, readFile } from './helpers';

const enc = encodeURIComponent;

test('an older release’s .plainfile folder is moved to .tendfile on open: history, trash and templates, byte for byte, with the notes untouched', async ({
  page,
}) => {
  await page.goto('/');
  const FILES: Record<string, string> = {
    'notes/a.md': '---\ntitle: A\n---\nNow.\r\n',
    [`.plainfile/history/${enc('notes/a.md')}/2026-11-01T10-00-00.md`]: '---\ntitle: A\n---\nEarlier.\r\n',
    '.plainfile/trash/2026-11-01T10-00-00__notes%2Fgone.md': '# Gone\n',
    '.plainfile/templates/review.md': '---\nplainfile:\n  name: Weekly review\n  folder: reviews\n---\nbody\n',
  };
  const dir = await openVault(page, FILES);
  // The app is moving files while this walks the folder, so a folder can vanish mid-walk: count that as "not yet" and look again.
  const count = async (prefix: string): Promise<number> =>
    (await listFiles(page, dir).catch(() => ['.plainfile/', '.tendfile/'])).filter((f) => f.startsWith(prefix)).length;
  await expect.poll(() => count('.tendfile/'), { timeout: 10_000 }).toBe(3);
  await expect.poll(() => count('.plainfile/'), { timeout: 10_000 }).toBe(0);
  expect(await readFile(page, dir, `.tendfile/history/${enc('notes/a.md')}/2026-11-01T10-00-00.md`)).toBe(
    FILES[`.plainfile/history/${enc('notes/a.md')}/2026-11-01T10-00-00.md`],
  );
  expect(await readFile(page, dir, '.tendfile/trash/2026-11-01T10-00-00__notes%2Fgone.md')).toBe('# Gone\n');
  expect(await readFile(page, dir, '.tendfile/templates/review.md')).toBe(FILES['.plainfile/templates/review.md']);
  expect(await readFile(page, dir, 'notes/a.md')).toBe(FILES['notes/a.md']); // the note itself is not touched
  // The old version is still there to restore, and the old template is still offered.
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'A')).click();
  await expect(page.getByRole('tab', { name: /^History 1$/ })).toBeVisible();
  await page.getByRole('button', { name: '+ New' }).click();
  await expect(page.locator('.modal')).toContainText('Weekly review');
});

test('a vault with no old folder gets no .tendfile folder just from being opened', async ({ page }) => {
  await page.goto('/');
  const dir = await openVault(page, { 'a.md': 'A\n' });
  await nav(page, 'Notes').click();
  await expect(page.locator('.note-item').first()).toBeVisible();
  expect(await listFiles(page, dir)).toEqual(['a.md']);
});
