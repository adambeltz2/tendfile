import { expect, test } from '@playwright/test';
import { localDate, nav, openVault, openViewMenu, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const NOTE = ['# Work', '', '- [ ] **Licensing (~8 hours)** due:' + localDate(0), '- [ ] Prep [[Other note]] and *the* `deck` status:doing', ''].join('\n');

test('task titles show words, not markdown marks, in the list and on Board cards, and the file keeps its marks', async ({ page }) => {
  const dir = await openVault(page, { 'work.md': NOTE, 'Other note.md': '# Other note\n' });
  await nav(page, 'Tasks').click();
  const rows = page.locator('.task .t, .tt .ttl, .hub-card .t');
  await expect(page.locator('.task', { hasText: 'Licensing (~8 hours)' }).first()).toBeVisible();
  await expect(page.locator('.task', { hasText: 'Prep Other note and the deck' }).first()).toBeVisible();
  for (const t of await rows.allTextContents()) expect(t).not.toMatch(/\*\*|\[\[|\]\]|`/);

  await openViewMenu(page);
  await page.getByRole('tab', { name: 'Board' }).click();
  await expect(page.locator('.hub-card', { hasText: 'Licensing (~8 hours)' })).toBeVisible();
  await expect(page.locator('.hub-card', { hasText: 'Prep Other note and the deck' })).toBeVisible();
  for (const t of await page.locator('.hub-card .t').allTextContents()) expect(t).not.toMatch(/\*\*|\[\[|\]\]|`/);

  // Ticking changes one character and leaves the marks in the file.
  await page.getByRole('button', { name: 'Mark done: Licensing (~8 hours)' }).click();
  await expect
    .poll(() => readFile(page, dir, 'work.md'))
    .toBe(NOTE.replace('- [ ] **Licensing', '- [x] **Licensing').replace('due:' + localDate(0), 'due:' + localDate(0) + ' done:' + localDate(0)));
});

test('a task card says which note and heading a checkbox line sits under, and a task note says nothing extra', async ({ page }) => {
  await openVault(page, {
    'Media plan.md': '# Media plan\n## Action items\n- [ ] Call Dana\n',
    'tasks/Own task.md': '---\ntitle: Own task\nstatus: todo\ntype: task\n---\n',
  });
  await nav(page, 'Tasks').click();
  await expect(page.locator('li.task', { hasText: 'Call Dana' }).first()).toContainText('Media plan › Action items');
  await expect(page.locator('li.task', { hasText: 'Own task' }).first()).not.toContainText('›');
});
