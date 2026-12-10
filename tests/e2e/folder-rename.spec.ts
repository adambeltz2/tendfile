import { expect, test, type Page } from '@playwright/test';
import { addFolderExternally, goTo, listFiles, openVault, readFile, rescanApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES: Record<string, string> = {
  'projects/site/index.md': '---\ntitle: Site\ntype: project\n---\n# Site\n',
  'projects/site/pricing.md': '---\ntype: note\nproject: Site\n---\n# Pricing\nBack to [the site](index.md).\n',
  'people/Ken Moore.md': '---\ntype: person\n---\n# Ken Moore\nSee [the site](../projects/site/index.md) and [[projects/site/pricing]].\n',
  'loose.md': '# Loose\nno type\n',
};

const folder = (page: Page, path: string) => page.locator(`#note-list [data-tree-folder="${path}"]`);
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Rename folder' });

async function openNotes(page: Page): Promise<void> {
  await goTo(page, 'Notes');
  await expect(page.locator('#note-list .tree')).toBeVisible();
}

async function renameVia(page: Page, path: string, name: string): Promise<void> {
  await folder(page, path).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Rename/ }).click();
  await expect(page.locator('#fr-name')).toBeFocused();
  await page.locator('#fr-name').fill(name);
  await page.keyboard.press('Enter');
}

test.describe('renaming a folder from the tree', () => {
  test('right-click Rename shows what will change and writes nothing until confirmed; Undo puts everything back', async ({ page }) => {
    const dir = await openVault(page, FILES);
    const before = await listFiles(page, dir);
    await openNotes(page);
    await renameVia(page, 'projects/site', 'website');
    await expect(dialog(page)).toContainText('projects/site/');
    await expect(dialog(page)).toContainText('projects/website/');
    await expect(dialog(page)).toContainText('2 files and 1 folder');
    await expect(dialog(page)).toContainText('link line');
    await expect(dialog(page).locator('.diff .add').first()).toContainText('projects/website');
    expect(await listFiles(page, dir)).toEqual(before); // the preview writes nothing

    await dialog(page).getByRole('button', { name: 'Rename folder' }).click();
    await expect(page.locator('.snack')).toContainText('Renamed projects/site/ to projects/website/');
    expect((await listFiles(page, dir)).sort()).toEqual(['loose.md', 'people/Ken Moore.md', 'projects/website/index.md', 'projects/website/pricing.md'].sort());
    // Only the links that would break change; the rest of every file is as it was.
    expect(await readFile(page, dir, 'people/Ken Moore.md')).toBe(FILES['people/Ken Moore.md']!.replaceAll('projects/site', 'projects/website'));
    expect(await readFile(page, dir, 'projects/website/pricing.md')).toBe(FILES['projects/site/pricing.md']);
    await expect(folder(page, 'projects/website')).toBeVisible();
    await expect(folder(page, 'projects/site')).toHaveCount(0);

    await page.locator('.snack').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await listFiles(page, dir)).sort()).toEqual([...before].sort());
    for (const [p, text] of Object.entries(FILES)) expect(await readFile(page, dir, p), p).toBe(text);
    await expect(folder(page, 'projects/site')).toBeVisible();
    await expect(folder(page, 'projects/website')).toHaveCount(0);
  });

  test('an empty folder can be renamed, with F2, and the old name is gone after a rescan', async ({ page }) => {
    const dir = await openVault(page, FILES, true, 'home');
    await addFolderExternally(page, dir, 'later');
    await rescanApp(page);
    await openNotes(page);
    await folder(page, 'later').click(); // closes it and puts the cursor on it
    await folder(page, 'later').focus();
    await page.keyboard.press('F2');
    await expect(page.locator('#fr-name')).toHaveValue('later');
    await page.locator('#fr-name').fill('someday');
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toContainText('0 files');
    await dialog(page).getByRole('button', { name: 'Rename folder' }).click();
    await expect(folder(page, 'someday')).toBeVisible();
    await expect(folder(page, 'later')).toHaveCount(0);
    await rescanApp(page);
    await openNotes(page);
    await expect(folder(page, 'someday')).toBeVisible();
    await expect(folder(page, 'later')).toHaveCount(0);
    expect(await listFiles(page, dir)).not.toContain('later');
  });

  test('a folder keeps its place: it stays open, and the open note is still open at its new path', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await page.locator('#note-list .tnote[data-note="projects/site/pricing.md"]').click();
    await expect(page.locator('.cm-content')).toContainText('Pricing');
    await renameVia(page, 'projects/site', 'website');
    await dialog(page).getByRole('button', { name: 'Rename folder' }).click();
    await expect(folder(page, 'projects/website')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#note-list .tnote[data-note="projects/website/pricing.md"]')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('.cm-content')).toContainText('Pricing');
  });

  test('says why a name cannot be used, and Escape closes the dialog', async ({ page }) => {
    const dir = await openVault(page, FILES);
    const before = await listFiles(page, dir);
    await openNotes(page);
    await renameVia(page, 'projects/site', 'people/x');
    await expect(dialog(page).getByRole('alert')).toContainText('cannot contain a slash');
    await page.locator('#fr-name').fill('site');
    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('alert')).toContainText('already its name');
    await page.locator('#fr-name').fill('SITE');
    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('alert')).toContainText('capital letters');
    await page.locator('#fr-name').fill('   ');
    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('alert')).toContainText('Type a new name');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    expect(await listFiles(page, dir)).toEqual(before);
  });

  test('refuses a name another folder already has', async ({ page }) => {
    const dir = await openVault(page, FILES);
    const before = await listFiles(page, dir);
    await openNotes(page);
    await renameVia(page, 'people', 'projects');
    await expect(dialog(page).getByRole('alert')).toContainText('already there');
    expect(await listFiles(page, dir)).toEqual(before);
  });

  test('the right-click menu closes on Escape and a click elsewhere, and a note still has its own menu', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await folder(page, 'people').click({ button: 'right' });
    await expect(page.getByRole('menu', { name: 'Folder actions' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.locator('#note-list .tnote[data-note="loose.md"]').click({ button: 'right' });
    await expect(page.getByRole('menu', { name: 'Note actions' })).toBeVisible();
  });
});
