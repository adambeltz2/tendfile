import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { crc32, readZip } from '../../src/zip';
import { listFiles, nav, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const BYTES = [0, 255, 1, 254, 137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 128];

async function addBinary(page: import('@playwright/test').Page, dir: string, path: string, bytes: number[]): Promise<void> {
  await page.evaluate(
    async ({ dir, path, bytes }) => {
      let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir);
      const parts = path.split('/');
      const name = parts.pop() as string;
      for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
      const w = await (await d.getFileHandle(name, { create: true })).createWritable();
      await w.write(new Uint8Array(bytes));
      await w.close();
    },
    { dir, path, bytes },
  );
}

test('Back up this folder downloads one zip of every file, byte for byte, and changes nothing in the folder', async ({ page }) => {
  const dir = await openVault(page, {
    'a.md': '---\ntitle: A\n---\r\nline one\r\n',
    'notes/Café — 日本語.md': '# Café\n',
    '.tendfile/history/x/2026.md': 'hidden',
  });
  await addBinary(page, dir, '_attachments/p.png', BYTES);
  await nav(page, 'Notes').click(); // the folder is read again so the picture is known
  const before = await listFiles(page, dir);
  const contentBefore = await readFile(page, dir, 'a.md');

  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page
    .locator('.hdr-menu')
    .getByRole('menuitem', { name: /Back up this folder/ })
    .click();
  await expect(page.getByRole('dialog', { name: 'Back up this folder' })).toContainText('It only reads');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup (.zip)' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^[\w.-]+-backup-\d{4}-\d{2}-\d{2}\.zip$/);
  const entries = readZip(new Uint8Array(readFileSync((await download.path())!)));

  expect(entries.map((e) => e.path).sort()).toEqual(['_attachments/p.png', 'a.md', 'notes/Café — 日本語.md']); // not the hidden folder
  const by = new Map(entries.map((e) => [e.path, e]));
  expect(Array.from(by.get('_attachments/p.png')!.data)).toEqual(BYTES);
  expect(new TextDecoder().decode(by.get('a.md')!.data)).toBe(contentBefore); // line endings kept
  for (const e of entries) expect(e.crc).toBe(crc32(e.data));

  await expect(page.getByRole('dialog', { name: 'Back up this folder' })).toContainText('3 files');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog', { name: 'Back up this folder' })).toHaveCount(0);
  expect(await listFiles(page, dir)).toEqual(before); // nothing was written
  expect(await readFile(page, dir, 'a.md')).toBe(contentBefore);
});

test('Cancel and Escape close the backup dialog without downloading anything', async ({ page }) => {
  await openVault(page, { 'a.md': 'A\n' });
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page
    .locator('.hdr-menu')
    .getByRole('menuitem', { name: /Back up this folder/ })
    .click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog', { name: 'Back up this folder' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page
    .locator('.hdr-menu')
    .getByRole('menuitem', { name: /Back up this folder/ })
    .click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Back up this folder' })).toHaveCount(0);
  expect(downloads).toBe(0);
});

test('on a phone, Back up this folder is in the More sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await openVault(page, { 'a.md': 'A\n' });
  await page.locator('.tabbar').getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: /Back up this folder/ }).click();
  await expect(page.getByRole('dialog', { name: 'Back up this folder' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download backup (.zip)' })).toBeVisible();
});
