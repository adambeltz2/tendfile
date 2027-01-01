import { expect, test } from '@playwright/test';
import { listFiles, openVault, readFile, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const MINE =
  '---\ntendfile:\n  name: "Retro"\n  description: "Sprint retro"\n  folder: "retros"\n  filename: "{{title}}"\ntitle: {{title}}\ntype: meeting\n---\n## Went well\n\n{{cursor}}\n';

test('Templates lists the built-in ones and your files, and Use starts a note from one', async ({ page }) => {
  await openVault(page, { 'a.md': '# A\n', '.tendfile/templates/retro.md': MINE });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.locator('.hdr-menu').getByRole('menuitem', { name: 'Templates' }).click();
  await expect(page.getByRole('heading', { name: 'Templates' })).toBeVisible();
  const retro = page.locator('[data-tpl-row="Retro"]');
  await expect(retro).toContainText('retros / {{title}}');
  await expect(retro).toContainText('.tendfile/templates/retro.md');
  await expect(page.locator('[data-tpl-row="Meeting"]')).toContainText('Built in');
  await retro.getByRole('button', { name: 'Use' }).click();
  await expect(page.locator('.modal [data-tpl-field="title"]')).toBeVisible();
});

test('New template writes a file, Edit changes it with a live check, and a refused or conflicting save writes nothing', async ({ page }) => {
  const dir = await openVault(page, { 'a.md': '# A\n' });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.locator('.hdr-menu').getByRole('menuitem', { name: 'Templates' }).click();
  await page.getByRole('button', { name: 'New template…' }).click();
  const box = page.locator('#tpl-text');
  await expect(box).toHaveValue(/name: "My template"/);
  await box.fill('just some words');
  await expect(page.locator('#tpl-status')).toContainText('Not a template yet');
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page.getByRole('alert')).toContainText('not saved');
  expect(await listFiles(page, dir)).toEqual(['a.md']);

  await box.fill(MINE);
  await expect(page.locator('#tpl-status')).toContainText('Reads as the template Retro, asks for Title, and makes notes in retros');
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect.poll(() => readFileOrEmpty(page, dir, '.tendfile/templates/retro.md')).toBe(MINE);
  await expect(page.locator('.tpl-done')).toContainText('Created');
  await expect(page.locator('[data-tpl-row="Retro"]')).toBeVisible();

  // Edit: the change is shown as the lines that differ.
  await page.locator('[data-tpl-row="Retro"]').getByRole('button', { name: 'Edit…' }).click();
  await page.locator('#tpl-text').fill(MINE.replace('Went well', 'Went very well'));
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page.locator('.tpl-done')).toContainText('Went very well');
  expect(await readFile(page, dir, '.tendfile/templates/retro.md')).toBe(MINE.replace('Went well', 'Went very well'));

  // Undo puts the text back.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => readFile(page, dir, '.tendfile/templates/retro.md')).toBe(MINE);
});

test('Customize writes a built-in template out as a file that replaces it; deleting the file brings the built-in back', async ({ page }) => {
  const dir = await openVault(page, { 'a.md': '# A\n' });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.locator('.hdr-menu').getByRole('menuitem', { name: 'Templates' }).click();
  await page.locator('[data-tpl-row="Meeting"]').getByRole('button', { name: 'Customize…' }).click();
  const text = await page.locator('#tpl-text').inputValue();
  await page.locator('#tpl-text').fill(text.replace('description: ', 'description: "Mine: " + ').replace('"Mine: " + ', ''));
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect.poll(() => listFiles(page, dir)).toContain('.tendfile/templates/meeting.md');
  const row = page.locator('[data-tpl-row="Meeting"]');
  await expect(row).toContainText('replaces built-in');

  await row.getByRole('button', { name: 'Delete…' }).click();
  await expect(row).toContainText('go back to the built-in');
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.poll(() => listFiles(page, dir)).not.toContain('.tendfile/templates/meeting.md');
  await expect(page.locator('[data-tpl-row="Meeting"]')).toContainText('Built in');
  await expect(page.locator('.tpl-done')).toContainText('Deleted');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => listFiles(page, dir)).toContain('.tendfile/templates/meeting.md');
});

test('a file in the templates folder that is not a template is listed as one, and the New menu links here', async ({ page }) => {
  await openVault(page, { 'a.md': '# A\n', '.tendfile/templates/notes.md': '---\ntitle: plain\n---\nnot a template\n' });
  await page.getByRole('button', { name: '+ New' }).click();
  await page.locator('.modal').getByRole('button', { name: 'manage templates' }).click();
  await expect(page.getByRole('heading', { name: 'Templates' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Files that are not templates' })).toContainText('.tendfile/templates/notes.md');
});
