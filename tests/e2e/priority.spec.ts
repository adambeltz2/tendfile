import { expect, test } from '@playwright/test';
import { nav, noteItem, openVault, readFile, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

async function open(page: import('@playwright/test').Page, title: string): Promise<void> {
  await nav(page, 'Notes').click();
  await (await noteItem(page, title)).click();
  await expect(page.locator('.cm-content')).toBeVisible();
}

test.describe('priority in Properties', () => {
  test('+ Priority adds it, the list changes it, and None removes only that line', async ({ page }) => {
    const dir = await openVault(page, { 't.md': '---\ntitle: Call Dana\nstatus: todo\ntype: task\n---\nBody\n' });
    await open(page, 'Call Dana');
    await page.getByRole('button', { name: '+ Priority' }).click();
    const sel = page.locator('#prop-priority');
    await expect(sel).toHaveValue('A');
    await expect(sel.locator('option')).toHaveText(['None', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')]);
    await sel.selectOption('B');
    await expect.poll(() => readFile(page, dir, 't.md')).toBe('---\ntitle: Call Dana\nstatus: todo\ntype: task\npriority: B\n---\nBody\n');
    await sel.selectOption('');
    await expect.poll(() => readFile(page, dir, 't.md')).toBe('---\ntitle: Call Dana\nstatus: todo\ntype: task\n---\nBody\n');
    await expect(page.getByRole('button', { name: '+ Priority' })).toBeVisible();
  });

  test('every letter A to Z is offered in Properties, and a letter beyond C already in the note is selected', async ({ page }) => {
    const dir = await openVault(page, { 't.md': '---\ntitle: Odd\npriority: E\n---\nBody\n' });
    await open(page, 'Odd');
    await expect(page.locator('#prop-priority')).toHaveValue('E');
    await expect(page.locator('#prop-priority option')).toHaveText(['None', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')]);
    await page.locator('#prop-priority').selectOption('Z');
    await expect.poll(() => readFile(page, dir, 't.md')).toBe('---\ntitle: Odd\npriority: Z\n---\nBody\n');
  });
});

test('the New task form offers A to Z, and the chosen letter is written to the task note', async ({ page }) => {
  const dir = await openVault(page, { 'a.md': '# A\n' });
  await page.getByRole('button', { name: '+ New', exact: true }).click();
  await page.locator('.modal').getByRole('button', { name: /^Task/ }).click();
  await expect(page.locator('#new-task-priority option')).toHaveText(['None', 'A (first)', ...'BCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')]);
  await page.locator('#new-task-text').fill('Water the plants');
  await page.locator('#new-task-priority').selectOption('K');
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect.poll(() => readFileOrEmpty(page, dir, 'tasks/Water the plants.md')).toContain('priority: K');
});

test('a (A) typed straight against the first word in the quick add is a priority, not part of the title', async ({ page }) => {
  const dir = await openVault(page, { 'a.md': '# A\n' });
  await nav(page, 'Tasks').click();
  await page.locator('#quick-text').fill('(A)schedule car appointment');
  await page.locator('#quick-text').press('Enter');
  await expect.poll(() => readFileOrEmpty(page, dir, 'tasks/schedule car appointment.md')).toContain('title: schedule car appointment');
  expect(await readFile(page, dir, 'tasks/schedule car appointment.md')).toContain('priority: A');
});

test('status:doing in the quick add sets the status of the new task note and is not part of its title', async ({ page }) => {
  const dir = await openVault(page, { 'a.md': '# A\n' });
  await nav(page, 'Tasks').click();
  await page.locator('#quick-text').fill('missing wave org 25 status:doing');
  await expect(page.locator('#quick-preview')).toContainText('status doing');
  await page.locator('#quick-text').press('Enter');
  await expect.poll(() => readFileOrEmpty(page, dir, 'tasks/missing wave org 25.md')).toContain('title: missing wave org 25\n');
  const text = await readFile(page, dir, 'tasks/missing wave org 25.md');
  expect(text).toContain('status: doing\n');
  expect(text).not.toContain('status:doing');
});

test('an unknown status in the quick add is explained and nothing is written', async ({ page }) => {
  const dir = await openVault(page, { 'a.md': '# A\n' });
  await nav(page, 'Tasks').click();
  await page.locator('#quick-text').fill('Ship it status:soonish');
  await expect(page.locator('#quick-preview')).toContainText('Could not read "status:soonish"');
  await page.locator('#quick-text').press('Enter');
  await expect(page.locator('.notice.err')).toContainText('status:doing');
  expect(await readFileOrEmpty(page, dir, 'tasks/Ship it.md')).toBe('');
});
