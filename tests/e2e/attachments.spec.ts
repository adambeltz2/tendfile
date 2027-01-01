import { expect, test, type Page } from '@playwright/test';
import { listFiles, nav, openVault, readFile, rescanApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const PNG = Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));

async function addBinary(page: Page, dir: string, path: string, bytes: number[]): Promise<void> {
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

const readBytes = (page: Page, dir: string, path: string): Promise<number[]> =>
  page.evaluate(
    async ({ dir, path }) => {
      let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir);
      const parts = path.split('/');
      const name = parts.pop() as string;
      for (const p of parts) d = await d.getDirectoryHandle(p);
      return Array.from(new Uint8Array(await (await (await d.getFileHandle(name)).getFile()).arrayBuffer()));
    },
    { dir, path },
  );

const NOTE = '# Pics\n![shown](_attachments/used.png)\n[spec](docs/spec.pdf)\n';

async function setup(page: Page): Promise<string> {
  const dir = await openVault(page, { 'pics.md': NOTE });
  await addBinary(page, dir, '_attachments/used.png', PNG);
  await addBinary(page, dir, '_attachments/old.png', PNG);
  await addBinary(page, dir, 'docs/spec.pdf', [37, 80, 68, 70]);
  await addBinary(page, dir, 'docs/unused.pdf', [37, 80, 68, 70, 1]);
  await rescanApp(page);
  await nav(page, /^Vault health/).click();
  return dir;
}

test.describe('unused attachments and the attachments grid', () => {
  test('an unused file can be set aside to _unused/ byte for byte, with the readout and Undo, and is then not listed as unused', async ({ page }) => {
    const dir = await setup(page);
    await page.getByRole('button', { name: /^Unused attachments/ }).click();
    const list = page.locator('.main');
    await expect(list).toContainText('_attachments/old.png');
    await expect(list).toContainText('docs/unused.pdf');
    await expect(list).not.toContainText('_attachments/used.png');
    await list.locator('li.res', { hasText: 'old.png' }).getByRole('button', { name: 'Set aside' }).click();
    await expect.poll(async () => (await listFiles(page, dir)).includes('_unused/_attachments/old.png')).toBe(true);
    await expect.poll(() => listFiles(page, dir)).not.toContain('_attachments/old.png'); // the old copy is removed just after the new one appears
    expect(await readBytes(page, dir, '_unused/_attachments/old.png')).toEqual(PNG);
    await expect(page.locator('.diff')).toContainText('_attachments/old.png → _unused/_attachments/old.png');
    await expect(list.locator('li.res')).toHaveCount(1); // only unused.pdf is left in the list
    expect(await readFile(page, dir, 'pics.md')).toBe(NOTE); // no note was touched
    await page.locator('.diff').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await listFiles(page, dir)).includes('_attachments/old.png')).toBe(true);
    await expect.poll(() => listFiles(page, dir)).not.toContain('_unused/_attachments/old.png'); // the old copy is removed just after the new one appears
    expect(await readBytes(page, dir, '_attachments/old.png')).toEqual(PNG);
  });

  test('Set all aside moves every unused file and leaves the used ones', async ({ page }) => {
    const dir = await setup(page);
    await page.getByRole('button', { name: /^Unused attachments/ }).click();
    await page.getByRole('button', { name: /^Set all 2 aside/ }).click();
    await expect
      .poll(async () => (await listFiles(page, dir)).filter((f) => f.startsWith('_unused/')).sort())
      .toEqual(['_unused/_attachments/old.png', '_unused/docs/unused.pdf']);
    expect(await listFiles(page, dir)).toEqual(expect.arrayContaining(['_attachments/used.png', 'docs/spec.pdf']));
    await expect(page.locator('.main')).toContainText('Nothing to fix here');
  });

  test('Trash moves an unused file to the trash and Undo restores it byte for byte', async ({ page }) => {
    const dir = await setup(page);
    await page.getByRole('button', { name: /^Unused attachments/ }).click();
    await page.locator('.main li.res', { hasText: 'old.png' }).getByRole('button', { name: 'Trash' }).click();
    await expect.poll(async () => (await listFiles(page, dir)).some((f) => f.startsWith('.tendfile/trash/') && f.includes('old.png'))).toBe(true);
    await expect.poll(() => listFiles(page, dir)).not.toContain('_attachments/old.png'); // the old copy is removed just after the new one appears
    await page.locator('.diff').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await listFiles(page, dir)).includes('_attachments/old.png')).toBe(true);
    expect(await readBytes(page, dir, '_attachments/old.png')).toEqual(PNG);
    await expect.poll(async () => (await listFiles(page, dir)).filter((f) => f.startsWith('.tendfile/trash/'))).toEqual([]);
  });

  test('the Attachments grid shows every file with its thumbnail and what uses it, filters, and acts on unused ones', async ({ page }) => {
    const dir = await setup(page);
    await page.getByRole('button', { name: /^Attachments/ }).click();
    const tiles = page.locator('.att-grid .att');
    await expect(tiles).toHaveCount(4);
    const used = tiles.filter({ hasText: 'used.png' }).first();
    await expect(used).toContainText('Used in 1 note: Pics');
    await expect(used.locator('img')).toHaveAttribute('src', /^blob:/);
    expect(await used.locator('img').evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(1);
    await expect(tiles.filter({ hasText: 'spec.pdf' }).locator('.att-ext')).toHaveText('PDF');
    await page.getByRole('button', { name: /^Unused 2/ }).click();
    await expect(tiles).toHaveCount(2);
    await expect(tiles.first()).toHaveClass(/unused/);
    await tiles.filter({ hasText: 'unused.pdf' }).getByRole('button', { name: 'Set aside' }).click();
    await expect.poll(async () => (await listFiles(page, dir)).includes('_unused/docs/unused.pdf')).toBe(true);
    await page.getByRole('button', { name: /^Set aside 1/ }).click();
    await tiles.filter({ hasText: 'unused.pdf' }).getByRole('button', { name: 'Put back' }).click();
    await expect.poll(async () => (await listFiles(page, dir)).includes('docs/unused.pdf')).toBe(true);
  });

  test('the Attachments count is not added to the things worth a look', async ({ page }) => {
    await setup(page);
    await expect(page.locator('.main .meta')).toContainText('unused attachments: 2');
    await expect(page.locator('.main .meta')).not.toContainText('attachments: 4');
  });
});
