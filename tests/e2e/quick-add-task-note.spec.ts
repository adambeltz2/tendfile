import { expect, test } from '@playwright/test';
import { listFiles, nav, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const PROJECT = '---\ntitle: Site\ntype: project\nactive: true\n---\n# Site\n\n## Tasks\n- [ ] Old one\n\n## Notes\nhello\n';

test.describe('the quick add row always makes a task note', () => {
  test('there is no "save it as" choice, and the line box takes the row with just Add beside it', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' }, true, 'home');
    await expect(page.locator('#quick-dest')).toHaveCount(0);
    await expect(page.locator('form.quick select')).toHaveCount(0);
    const box = await page.locator('#quick-text').boundingBox();
    const form = await page.locator('form.quick').boundingBox();
    expect(box && form && box.width / form.width).toBeGreaterThan(0.7);
    await page.locator('#quick-text').fill('Plain task');
    await page.locator('#quick-text').press('Enter');
    await expect.poll(() => listFiles(page, dir)).toContain('tasks/Plain task.md');
  });

  test('a stale saved choice from the old dropdown is ignored', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('plainfile-quick-dest', 'journal'));
    const dir = await openVault(page, { 'a.md': '# A\n' }, true, 'home');
    await page.locator('#quick-text').fill('Still a task note');
    await page.locator('#quick-text').press('Enter');
    await expect.poll(() => listFiles(page, dir)).toContain('tasks/Still a task note.md');
    expect((await listFiles(page, dir)).filter((f) => f.startsWith('journal/'))).toEqual([]);
  });

  test('+Project in the line files the task note in that project, and the note itself is not touched', async ({ page }) => {
    const dir = await openVault(page, { 'p/index.md': PROJECT }, true, 'home');
    await page.locator('#quick-text').fill('Email Sam +Site');
    await expect(page.locator('#quick-preview')).toContainText('Task note "Email Sam" in Site');
    await page.locator('#quick-text').press('Enter');
    await expect.poll(() => listFiles(page, dir)).toContain('p/tasks/Email Sam.md');
    expect(await readFile(page, dir, 'p/index.md')).toBe(PROJECT);
  });

  test("a project's own add row files a task note into that project, with no choice beside it", async ({ page }) => {
    const dir = await openVault(page, { 'p/index.md': PROJECT }, true, 'home');
    await nav(page, 'Projects').click();
    await page.locator('.pcard .ptitle').click();
    await expect(page.locator('.proj-quick #quick-text')).toBeVisible();
    await expect(page.locator('#quick-dest')).toHaveCount(0);
    await page.locator('#quick-text').fill('Order samples @dana');
    await expect(page.locator('#quick-preview')).toContainText('Site');
    await page.locator('#quick-text').press('Enter');
    await expect.poll(() => listFiles(page, dir)).toContain('p/tasks/Order samples.md');
    expect(await readFile(page, dir, 'p/tasks/Order samples.md')).toContain('project: p\n');
    expect(await readFile(page, dir, 'p/index.md')).toBe(PROJECT);
  });
});
