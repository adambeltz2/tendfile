import { expect, test, type Page } from '@playwright/test';
import { nav, openVault, readFile, writeFileExternally } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES = {
  'a.md': '---\ntitle: A\ntags: [Launch, ops]\n---\nSee #launch and #ops.\n',
  'b.md': 'Plain #launch note\n- [ ] Do it #launch\n',
  'c.md': '---\ntitle: C\ntags:\n  - launch-plan\n---\nbody\n',
  'd.md': '---\ntitle: D\ntags: [launch_plan]\n---\nbody\n',
  'e.md': 'just #solo here\n',
  'f.md': 'also #launch-plan\n',
};

async function open(page: Page): Promise<string> {
  const dir = await openVault(page, FILES, true, 'home');
  await nav(page, 'Tags').click();
  await expect(page.getByRole('heading', { name: 'Tags' })).toBeVisible();
  return dir;
}

const row = (page: Page, tag: string) => page.locator('.tags-t tr', { has: page.getByRole('button', { name: `#${tag}`, exact: true }) });

test.describe('Tags', () => {
  test('lists every tag with how many notes use it, most used first, and filters', async ({ page }) => {
    await open(page);
    await expect(row(page, 'launch')).toContainText('2 notes');
    await expect(row(page, 'ops')).toContainText('1 note');
    await page.locator('#tags-filter').fill('launch-');
    await expect(page.locator('.tags-t tbody tr')).toHaveCount(1);
    await page.locator('#tags-filter').fill('');
    await page.getByRole('button', { name: 'Used once' }).click();
    await expect(page.locator('.tags-t tbody tr')).toHaveCount(3); // ops, launch_plan, solo
    await expect(row(page, 'launch')).toHaveCount(0);
  });

  test('rename: shows the lines that change first, writes nothing until Change, then Undo puts every byte back', async ({ page }) => {
    const dir = await open(page);
    await row(page, 'launch').getByRole('button', { name: 'Rename or merge…' }).click();
    await page.locator('#tag-new').fill('go-live');
    await page.getByRole('button', { name: 'Show what changes' }).click();
    const box = page.getByRole('group', { name: 'What would change' });
    await expect(box).toContainText('2 notes would change');
    await expect(box).toContainText('tags: [Launch, ops]');
    await expect(box).toContainText('tags: [go-live, ops]');
    expect(await readFile(page, dir, 'a.md')).toBe(FILES['a.md']);
    await page.getByRole('button', { name: 'Change 2 notes' }).click();
    await expect(page.locator('.tag-done')).toContainText('Renamed #launch to #go-live in 2 notes.');
    expect(await readFile(page, dir, 'a.md')).toBe('---\ntitle: A\ntags: [go-live, ops]\n---\nSee #go-live and #ops.\n');
    expect(await readFile(page, dir, 'b.md')).toBe('Plain #go-live note\n- [ ] Do it #go-live\n');
    expect(await readFile(page, dir, 'e.md')).toBe(FILES['e.md']);
    await expect(row(page, 'go-live')).toContainText('2 notes');
    await expect(row(page, 'launch')).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('.tag-done')).toContainText('Undone.');
    for (const [p, t] of Object.entries(FILES)) expect(await readFile(page, dir, p), p).toBe(t);
    await expect(row(page, 'launch')).toContainText('2 notes');
  });

  test('renaming to a tag that exists merges them', async ({ page }) => {
    const dir = await open(page);
    await row(page, 'solo').getByRole('button', { name: 'Rename or merge…' }).click();
    await page.locator('#tag-new').fill('ops');
    await page.locator('#tag-new').press('Enter');
    await page.getByRole('button', { name: 'Change 1 note' }).click();
    await expect(row(page, 'ops')).toContainText('2 notes');
    expect(await readFile(page, dir, 'e.md')).toBe('just #ops here\n');
  });

  test('look-alike tags are offered for merging into the most used one', async ({ page }) => {
    const dir = await open(page);
    const group = page.getByRole('group', { name: 'Tags that look alike' });
    await expect(group).toContainText('#launch-plan');
    await expect(group).toContainText('#launch_plan');
    await group.getByRole('button', { name: 'Merge into #launch-plan' }).click();
    await expect(page.getByRole('group', { name: 'What would change' })).toContainText('1 note would change');
    await page.getByRole('button', { name: 'Change 1 note' }).click();
    await expect(page.getByRole('group', { name: 'Tags that look alike' })).toHaveCount(0);
    expect(await readFile(page, dir, 'd.md')).toBe('---\ntitle: D\ntags: [launch-plan]\n---\nbody\n');
  });

  test('delete shows the lines, can be cancelled without a write, and removes the tag when confirmed', async ({ page }) => {
    const dir = await open(page);
    await row(page, 'ops').getByRole('button', { name: 'Delete…' }).click();
    await expect(page.getByRole('group', { name: 'What would change' })).toContainText('Delete #ops');
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect(await readFile(page, dir, 'a.md')).toBe(FILES['a.md']);
    await row(page, 'ops').getByRole('button', { name: 'Delete…' }).click();
    await page.getByRole('button', { name: 'Delete from 1 note' }).click();
    await expect(row(page, 'ops')).toHaveCount(0);
    expect(await readFile(page, dir, 'a.md')).toBe('---\ntitle: A\ntags: [Launch]\n---\nSee #launch and.\n');
    await expect(row(page, 'ops')).toHaveCount(0);
  });

  test('a tag name opens Search for it', async ({ page }) => {
    await open(page);
    await row(page, 'solo').getByRole('button', { name: '#solo' }).click();
    await expect(page.locator('#search-q')).toHaveValue('tag:solo');
  });

  test('a note edited elsewhere after the preview is not overwritten', async ({ page }) => {
    const dir = await open(page);
    await row(page, 'solo').getByRole('button', { name: 'Rename or merge…' }).click();
    await page.locator('#tag-new').fill('alone');
    await page.getByRole('button', { name: 'Show what changes' }).click();
    // Changed from outside the app, through the same folder.
    await writeFileExternally(page, dir, 'e.md', 'just #solo here, edited\n');
    await page.getByRole('button', { name: 'Change 1 note' }).click();
    await expect(page.locator('.tag-pending .err')).toContainText('changed on disk');
    expect(await readFile(page, dir, 'e.md')).toBe('just #solo here, edited\n');
  });
});
