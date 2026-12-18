import { expect, test } from '@playwright/test';
import { nav, openVault, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('a quick note has an empty type that can be set from Properties, and a task shows up in Tasks', async ({ page }) => {
  const dir = await openVault(page, { 'a.md': '---\ntitle: Existing\ntype: note\n---\nHello\n' });
  await nav(page, 'Notes').click();
  await page.locator('.notes-home').getByRole('button', { name: 'Quick note' }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  const path = ((await page.locator('.ed-head .path').textContent()) ?? '').trim();
  await page.keyboard.type('Check the Zendesk tokens');
  await expect.poll(() => readFileOrEmpty(page, dir, path)).toMatch(/\ntype:\n/);
  const picker = page.locator('#prop-type');
  await expect(picker).toHaveValue('');
  await picker.selectOption('task');
  await expect.poll(() => readFileOrEmpty(page, dir, path)).toMatch(/\ntype: task\n/);
  expect(await readFileOrEmpty(page, dir, path)).toContain('\nstatus: todo\n');
  await expect(picker).toHaveValue('task');
  await nav(page, 'Tasks').click();
  await expect(page.getByRole('button', { name: /^Mark done: \d{4}-\d{2}-\d{2} \d\d:\d\d/ })).toBeVisible();
});

test('any note can be changed from Properties, and a type the app does not list is kept and shown', async ({ page }) => {
  const dir = await openVault(page, { 'a.md': '---\ntitle: Existing\ntype: note\n---\nHello\n', 'r.md': '---\ntitle: Recipe\ntype: recipe\n---\nSalt\n' });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: 'Existing' }).first().click();
  await expect(page.locator('#prop-type')).toHaveValue('note');
  await page.locator('#prop-type').selectOption('person');
  await expect.poll(() => readFileOrEmpty(page, dir, 'a.md')).toBe('---\ntitle: Existing\ntype: person\n---\nHello\n');
  await page.locator('.note-item', { hasText: 'Recipe' }).first().click();
  await expect(page.locator('#prop-type')).toHaveValue('recipe');
});
