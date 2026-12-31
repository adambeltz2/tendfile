import { expect, test, type Page } from '@playwright/test';
import { goTo, listFiles, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES: Record<string, string> = {
  'inbox/a.md': '---\ntype: note\n---\n# Alpha\nSee [Beta](b.md)\n',
  'inbox/b.md': '---\ntype: note\n---\n# Beta\n',
  'inbox/c.md': '---\ntype: note\n---\n# Gamma\n',
  'projects/site/index.md': '---\ntitle: Site\ntype: project\n---\n# Site\n',
  'projects/site/pricing.md': '---\ntype: note\nproject: Site\n---\n# Pricing\n',
  'archive/old.md': '---\ntype: note\n---\n# Old\n',
  'top.md': '---\ntype: note\n---\n# Top\nLinks: [a](inbox/a.md)\n',
};

const tree = (page: Page) => page.locator('#note-list .tree');
const folder = (page: Page, path: string) => page.locator(`#note-list [data-tree-folder="${path}"]`);
const note = (page: Page, path: string) => tree(page).locator(`[data-note="${path}"]`);

async function openNotes(page: Page): Promise<void> {
  await goTo(page, 'Notes');
  await expect(tree(page)).toBeVisible();
}

test.describe('moving several notes, and folders, in the tree', () => {
  test('Ctrl+click picks notes (with a tick, not only colour) instead of opening them; Clear lets them go', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await note(page, 'inbox/a.md').click({ modifiers: ['Control'] });
    await note(page, 'inbox/b.md').click({ modifiers: ['Control'] });
    await expect(note(page, 'inbox/a.md')).toHaveAttribute('aria-selected', 'true');
    await expect(note(page, 'inbox/b.md')).toHaveClass(/picked/);
    await expect(note(page, 'inbox/c.md')).toHaveAttribute('aria-selected', 'false');
    await expect(page.locator('.tree-picked')).toContainText('2 picked');
    await expect(page.locator('.cm-content')).toHaveCount(0); // nothing was opened
    expect(
      await note(page, 'inbox/a.md')
        .locator('.note-title')
        .evaluate((el) => getComputedStyle(el, '::before').content),
    ).toContain('✓');
    await note(page, 'inbox/b.md').click({ modifiers: ['Control'] });
    await expect(page.locator('.tree-picked')).toContainText('1 picked');
    await page.locator('.tree-picked').getByRole('button', { name: 'Clear' }).click();
    await expect(page.locator('.tree-picked')).toHaveCount(0);
    await expect(note(page, 'inbox/a.md')).toHaveAttribute('aria-selected', 'false');
  });

  test('the x key picks a note from the keyboard', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await note(page, 'inbox/c.md').focus();
    await page.keyboard.press('x');
    await expect(note(page, 'inbox/c.md')).toHaveAttribute('aria-selected', 'true');
  });

  test('Move… on the picked notes shows which move and what changes, writes nothing until confirmed, and Undo moves each back', async ({ page }) => {
    const dir = await openVault(page, FILES);
    const before = (await listFiles(page, dir)).sort();
    await openNotes(page);
    await note(page, 'inbox/a.md').click({ modifiers: ['Control'] });
    await note(page, 'inbox/b.md').click({ modifiers: ['Control'] });
    await page.locator('.tree-picked').getByRole('button', { name: 'Move…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Move notes' });
    await expect(dialog).toContainText('Move 2 notes');
    await dialog.locator('#mv-dest').fill('archive');
    await dialog.locator('.mv-row[data-mv-pick="archive"]').click();
    await expect(dialog).toContainText('Move 2 notes to archive/');
    await expect(dialog).toContainText('inbox/a.md → archive/a.md');
    await expect(dialog).toContainText('inbox/b.md → archive/b.md');
    expect((await listFiles(page, dir)).sort()).toEqual(before); // the preview writes nothing
    await dialog.getByRole('button', { name: /^Move 2 notes to archive/ }).click();
    await expect(page.locator('.snack')).toContainText('Moved 2 notes');
    await expect
      .poll(async () => (await listFiles(page, dir)).sort())
      .toEqual([...before.filter((f) => f !== 'inbox/a.md' && f !== 'inbox/b.md'), 'archive/a.md', 'archive/b.md'].sort());
    // Beta's link to Alpha still works (they moved together), and the link in top.md follows Alpha.
    expect(await readFile(page, dir, 'archive/a.md')).toBe(FILES['inbox/a.md']);
    expect(await readFile(page, dir, 'top.md')).toBe(FILES['top.md']!.replace('inbox/a.md', 'archive/a.md'));
    await expect(page.locator('.tree-picked')).toHaveCount(0);
    await page.locator('.snack').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await listFiles(page, dir)).sort()).toEqual(before);
    expect(await readFile(page, dir, 'top.md')).toBe(FILES['top.md']);
  });

  test('dragging one of the picked notes onto a folder takes all of them; a note that is already there stays and is said so', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await openNotes(page);
    await note(page, 'inbox/a.md').click({ modifiers: ['Control'] });
    await note(page, 'archive/old.md').click({ modifiers: ['Control'] });
    await note(page, 'inbox/a.md').dragTo(folder(page, 'archive'));
    const dialog = page.getByRole('dialog', { name: 'Move notes' });
    await expect(dialog).toContainText('Move 1 note to archive/');
    await expect(dialog).toContainText('will stay where it is');
    await expect(dialog).toContainText('already in that folder');
    await dialog.getByRole('button', { name: /^Move 1 note/ }).click();
    await expect.poll(async () => (await listFiles(page, dir)).includes('archive/a.md')).toBe(true);
  });

  test('dragging a note onto the Top level target moves it out of its folder', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await openNotes(page);
    const src = note(page, 'inbox/c.md');
    const box = (await src.boundingBox())!;
    await page.mouse.move(box.x + 10, box.y + 5);
    await page.mouse.down();
    await page.mouse.move(box.x + 12, box.y + 20);
    const top = page.locator('#note-list .ttop');
    await expect(top).toBeVisible();
    await expect(top).toContainText('Top level');
    await top.hover();
    await page.mouse.up();
    const dialog = page.getByRole('dialog', { name: 'Move note' });
    await expect(dialog).toContainText('the top level');
    await dialog.getByRole('button', { name: /^Move to/ }).click();
    await expect.poll(async () => (await listFiles(page, dir)).sort()).toContain('c.md');
    await expect(page.locator('#note-list .ttop')).toHaveCount(0);
  });

  test('dragging a folder onto another folder previews the move, writes nothing until confirmed, rewrites links, and Undo puts it back', async ({ page }) => {
    const files = { ...FILES, 'ref.md': '---\ntype: note\n---\n# Ref\n[price](projects/site/pricing.md)\n' };
    const dir = await openVault(page, files);
    const before = (await listFiles(page, dir)).sort();
    await openNotes(page);
    await folder(page, 'projects/site').dragTo(folder(page, 'archive'));
    const dialog = page.getByRole('dialog', { name: 'Move folder' });
    await expect(dialog).toContainText('Move the folder “site” into archive/');
    expect((await listFiles(page, dir)).sort()).toEqual(before);
    await dialog.getByRole('button', { name: 'Move folder' }).click();
    await expect(page.locator('.snack')).toContainText('Moved projects/site/ to archive/site/');
    await expect.poll(async () => (await listFiles(page, dir)).sort()).toContain('archive/site/pricing.md');
    expect(await readFile(page, dir, 'ref.md')).toBe(files['ref.md']!.replace('projects/site/pricing.md', 'archive/site/pricing.md'));
    await page.locator('.snack').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await listFiles(page, dir)).sort()).toEqual(before);
    expect(await readFile(page, dir, 'ref.md')).toBe(files['ref.md']);
  });

  test('a folder cannot be dropped into itself or where it already is', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await folder(page, 'projects').dragTo(folder(page, 'projects/site'));
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await folder(page, 'projects/site').dragTo(folder(page, 'projects'));
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a folder dropped where a folder of that name already is says so and moves nothing', async ({ page }) => {
    const dir = await openVault(page, { ...FILES, 'archive/site/x.md': '# X\n' });
    const before = (await listFiles(page, dir)).sort();
    await openNotes(page);
    await folder(page, 'projects/site').dragTo(folder(page, 'archive'));
    const dialog = page.getByRole('dialog', { name: 'Move folder' });
    await expect(dialog).toContainText('A folder called archive/site/ is already there.');
    await expect(dialog.getByRole('button', { name: 'Move folder' })).toHaveCount(0);
    expect((await listFiles(page, dir)).sort()).toEqual(before);
  });
});
