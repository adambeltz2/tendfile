import { expect, test } from '@playwright/test';
import { addFolderExternally, goTo, listFiles, openVault, readFile, rescanApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES: Record<string, string> = {
  'projects/site/index.md': '---\ntitle: Site\ntype: project\n---\n# Site\n',
  'projects/site/pricing.md': '---\ntype: note\nproject: Site\n---\n# Pricing\n',
  'people/Ken Moore.md': '---\ntype: person\n---\n# Ken Moore\n',
  'people/Dana Ortiz.md': '---\ntype: person\n---\n# Dana Ortiz\n',
  'loose.md': '# Loose\nno type\n',
  '.hidden/secret.md': '---\ntype: note\n---\n# Secret\n',
};

const tree = (page: import('@playwright/test').Page) => page.locator('#note-list .tree');
const folder = (page: import('@playwright/test').Page, path: string) => page.locator(`#note-list [data-tree-folder="${path}"]`);

async function openNotes(page: import('@playwright/test').Page): Promise<void> {
  await goTo(page, 'Notes');
  await expect(tree(page)).toBeVisible();
}

test.describe('the folder tree in Notes', () => {
  test('shows folders with note counts and the notes inside, and hides dot folders', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await expect(folder(page, 'people').locator('.tcount')).toHaveText('2');
    await expect(folder(page, 'projects').locator('.tcount')).toHaveText('2');
    await expect(folder(page, 'projects/site').locator('.tcount')).toHaveText('2');
    await expect(tree(page).locator('[data-note="people/Ken Moore.md"]')).toBeVisible();
    await expect(tree(page).locator('[data-note="loose.md"]')).toBeVisible();
    await expect(page.locator('#note-list [data-tree-folder=".hidden"]')).toHaveCount(0);
    await expect(tree(page).locator('[data-note=".hidden/secret.md"]')).toHaveCount(0);
  });

  test('an empty folder is shown with a count of 0', async ({ page }) => {
    const dir = await openVault(page, FILES, true, 'home');
    await addFolderExternally(page, dir, 'later');
    await rescanApp(page);
    await openNotes(page);
    await expect(folder(page, 'later')).toBeVisible();
    await expect(folder(page, 'later').locator('.tcount')).toHaveText('0');
  });

  test('clicking a folder opens or closes it and writes nothing; clicking a note opens it', async ({ page }) => {
    const dir = await openVault(page, FILES);
    const before = (await listFiles(page, dir)).sort();
    await openNotes(page);
    const ken = tree(page).locator('[data-note="people/Ken Moore.md"]');
    await expect(ken).toBeVisible();
    await folder(page, 'people').click();
    await expect(folder(page, 'people')).toHaveAttribute('aria-expanded', 'false');
    await expect(ken).toHaveCount(0);
    await folder(page, 'people').click();
    await expect(folder(page, 'people')).toHaveAttribute('aria-expanded', 'true');
    await ken.click();
    await expect(page.locator('.cm-content')).toContainText('Ken Moore');
    expect((await listFiles(page, dir)).sort()).toEqual(before);
    expect(await readFile(page, dir, 'people/Ken Moore.md')).toBe(FILES['people/Ken Moore.md']);
  });

  test('which folders are open is remembered after a reload', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await folder(page, 'people').click();
    await expect(folder(page, 'people')).toHaveAttribute('aria-expanded', 'false');
    const stored = JSON.parse((await page.evaluate(() => localStorage.getItem('plainfile.treeopen'))) ?? 'null') as string[];
    expect(stored).toContain('projects');
    expect(stored).not.toContain('people');
    // A new start reads that choice back: only projects open, and its inner folder closed.
    await page.evaluate(() => localStorage.setItem('plainfile.treeopen', JSON.stringify(['projects'])));
    await page.reload();
    await openVault(page, FILES);
    await openNotes(page);
    await expect(folder(page, 'projects')).toHaveAttribute('aria-expanded', 'true');
    await expect(folder(page, 'projects/site')).toHaveAttribute('aria-expanded', 'false');
    await expect(folder(page, 'people')).toHaveAttribute('aria-expanded', 'false');
  });

  test('opening a note opens the folders it sits in', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await folder(page, 'projects').click();
    await expect(folder(page, 'projects')).toHaveAttribute('aria-expanded', 'false');
    await expect(folder(page, 'projects/site')).toHaveCount(0);
    // Open the note from outside the tree: the palette goes to it by name.
    await page.keyboard.press('Control+p');
    await page.keyboard.type('Pricing');
    await page.keyboard.press('Enter');
    await expect(page.locator('.cm-content')).toContainText('Pricing');
    await expect(folder(page, 'projects')).toHaveAttribute('aria-expanded', 'true');
    await expect(tree(page).locator('[data-note="projects/site/pricing.md"]')).toHaveAttribute('aria-current', 'true');
  });

  test('the Untended filter shows only the notes with no type, and the folders that hold them', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    const pill = page.locator('[data-tree-untended]');
    await expect(pill).toContainText('Untended');
    await expect(pill).toContainText('1');
    await pill.click();
    await expect(pill).toHaveAttribute('aria-pressed', 'true');
    await expect(tree(page).locator('[data-note="loose.md"]')).toBeVisible();
    await expect(tree(page).locator('[data-note="people/Ken Moore.md"]')).toHaveCount(0);
    await expect(folder(page, 'people')).toHaveCount(0);
    await pill.click();
    await expect(tree(page).locator('[data-note="people/Ken Moore.md"]')).toBeVisible();
  });

  test('an untended note is marked for screen readers, and keeps its full title as the tooltip', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    const loose = tree(page).locator('[data-note="loose.md"]');
    await expect(loose).toHaveClass(/untended/);
    await expect(loose).toHaveAttribute('title', 'Loose');
    await expect(loose).toHaveAttribute('aria-description', /Untended/);
    await expect(tree(page).locator('[data-note="people/Ken Moore.md"]')).not.toHaveAttribute('aria-description', /.+/);
  });

  test('the arrow keys move through the tree, Right opens, Left closes, Enter opens a note', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await folder(page, 'people').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(folder(page, 'people')).toHaveAttribute('aria-expanded', 'false');
    await expect(folder(page, 'people')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(folder(page, 'people')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('ArrowRight'); // steps into the folder
    await expect(tree(page).locator('[role=treeitem]:focus')).toHaveAttribute('data-note', /people\//);
    await page.keyboard.press('ArrowLeft'); // steps out to the folder
    await expect(folder(page, 'people')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(tree(page).locator('[data-note="people/Dana Ortiz.md"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.cm-content')).toContainText('Dana Ortiz');
  });

  test('on a phone the tree is the list, and a tap opens a note', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openVault(page, FILES);
    await goTo(page, 'Notes');
    await expect(tree(page)).toBeVisible();
    await expect(folder(page, 'people')).toBeVisible();
    await tree(page).locator('[data-note="loose.md"]').click();
    await expect(page.locator('.cm-content')).toContainText('no type');
  });

  test('searching gives the flat results again, not the tree', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await page.locator('#note-filter').fill('Ken');
    await expect(page.locator('#note-list .tree')).toHaveCount(0);
    await expect(page.locator('#note-list [data-note="people/Ken Moore.md"]')).toBeVisible();
  });

  test('New folder makes a real folder, opens it in the tree, and writes no file', async ({ page }) => {
    const dir = await openVault(page, FILES);
    const before = (await listFiles(page, dir)).sort();
    await openNotes(page);
    await page.getByRole('button', { name: 'New folder' }).click();
    await expect(page.locator('#tree-new-name')).toBeFocused();
    await page.locator('#tree-new-name').fill('archive/2026');
    await page.keyboard.press('Enter');
    await expect(page.locator('#note-list .tree-said')).toContainText('Made the folder archive/2026/. Nothing was written inside it.');
    await expect(folder(page, 'archive')).toBeVisible();
    await expect(folder(page, 'archive/2026').locator('.tcount')).toHaveText('0');
    expect((await listFiles(page, dir)).sort()).toEqual(before);
    // It is a real folder, so a fresh scan of the folder still shows it.
    await rescanApp(page);
    await openNotes(page);
    await expect(folder(page, 'archive/2026')).toBeVisible();
  });

  test('New folder starts with the folder the cursor is on, and says so when a file has the name', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await folder(page, 'projects').click(); // the cursor is now on projects
    await page.getByRole('button', { name: 'New folder' }).click();
    await expect(page.locator('#tree-new-name')).toHaveValue('projects/');
    await page.locator('#tree-new-name').fill('loose.md');
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page.locator('#note-list [role=alert]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#tree-new-name')).toHaveCount(0);
  });

  test('dragging a note onto a folder opens the Move preview and moves nothing until it is confirmed; Undo moves it back', async ({ page }) => {
    const dir = await openVault(page, FILES);
    const before = (await listFiles(page, dir)).sort();
    await openNotes(page);
    await tree(page).locator('[data-note="people/Ken Moore.md"]').dragTo(folder(page, 'projects/site'));
    const dialog = page.getByRole('dialog', { name: 'Move note' });
    await expect(dialog).toContainText('Ken Moore');
    await expect(dialog).toContainText('projects/site/');
    expect((await listFiles(page, dir)).sort()).toEqual(before); // the preview writes nothing
    await dialog.getByRole('button', { name: /^Move to/ }).click();
    await expect(page.locator('.snack')).toContainText('Moved');
    expect((await listFiles(page, dir)).sort()).toContain('projects/site/Ken Moore.md');
    expect(await readFile(page, dir, 'projects/site/Ken Moore.md')).toBe(FILES['people/Ken Moore.md']);
    await page.locator('.snack').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await listFiles(page, dir)).sort()).toEqual(before);
    expect(await readFile(page, dir, 'people/Ken Moore.md')).toBe(FILES['people/Ken Moore.md']);
  });

  test('dropping a note on the folder it is already in does nothing', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await tree(page).locator('[data-note="people/Ken Moore.md"]').dragTo(folder(page, 'people'));
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('the m key on a note in the tree opens Move to…', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await tree(page).locator('[data-note="loose.md"]').focus();
    await page.keyboard.press('m');
    await expect(page.locator('#mv-dest')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Move note' })).toContainText('Loose');
  });

  test('an open empty folder says it is empty, so the notes below it are not taken for its contents', async ({ page }) => {
    const dir = await openVault(page, FILES, true, 'home');
    await addFolderExternally(page, dir, 'later');
    await rescanApp(page);
    await openNotes(page);
    await expect(folder(page, 'later')).toHaveAttribute('aria-expanded', 'true');
    await expect(folder(page, 'later').locator('+ .trow-empty')).toHaveText('Empty');
    await folder(page, 'later').click();
    await expect(page.locator('#note-list .trow-empty')).toHaveCount(0);
    await expect(folder(page, 'people').locator('+ .trow-empty')).toHaveCount(0); // a folder with notes has no hint
  });

  test('opening a note keeps the list where it was scrolled', async ({ page }) => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 80; i++) files[`bulk/note-${String(i).padStart(3, '0')}.md`] = `---\ntype: note\n---\n# Note ${i}\n`;
    await openVault(page, files);
    await openNotes(page);
    const list = page.locator('#note-list');
    expect(await list.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(300);
    await list.evaluate((el) => (el.scrollTop = 400));
    const before = await list.evaluate((el) => el.scrollTop);
    const row = tree(page).locator('[data-note="bulk/note-040.md"]');
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await expect(page.locator('.cm-content')).toContainText('Note 40');
    expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(Math.min(before, 300));
  });

  test('Folders is where the list starts, even when an older version saved another arrangement', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('plainfile.notesort', 'changed'));
    await page.reload();
    await openVault(page, FILES);
    await goTo(page, 'Notes');
    await expect(page.locator('#note-sort')).toHaveValue('folders');
    await expect(tree(page)).toBeVisible();
  });
});
