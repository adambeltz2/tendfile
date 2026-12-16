import { expect, test } from '@playwright/test';
import { nav, noteItem, openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the day a task was added shows as a chip, in all three spellings, on a task line only', async ({ page }) => {
  await openVault(page, {
    'n.md':
      '# Notes\n- [ ] A created:2026-12-07\n- [ ] B ➕ 2026-12-08\n- [ ] C [created:: 2026-12-09]\n- [ ] D due:2026-12-20 created: 2026-12-10\nPlain line created:2026-12-11\n',
  });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Notes')).click();
  await expect(page.locator('.cm-content')).toContainText('Plain line');
  const chips = page.locator('.cm-chip.cm-created');
  await expect(chips).toHaveText(['created:2026-12-07', '➕ 2026-12-08', '[created:: 2026-12-09]', 'created: 2026-12-10']);
  await expect(page.locator('.cm-line', { hasText: 'Plain line' }).locator('.cm-chip')).toHaveCount(0);
  await expect(page.locator('.cm-line', { hasText: 'D ' }).locator('.cm-due')).toHaveText('due:2026-12-20');
});
