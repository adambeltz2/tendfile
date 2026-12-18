import { expect, test } from '@playwright/test';
import { nav, noteItem, openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('start and waiting dates on a task line are chips, in every spelling, on a task line only', async ({ page }) => {
  await openVault(page, {
    'n.md':
      '# Notes\n- [ ] A start:2026-12-07\n- [ ] B t:2026-12-08 due:2026-12-20\n- [ ] C 🛫 2026-12-09\n- [ ] D [start:: 2026-12-10]\n- [ ] E waiting:2026-12-11 status:waiting\nPlain start:2026-12-12 waiting:2026-12-13\n',
  });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Notes')).click();
  await expect(page.locator('.cm-content')).toContainText('Plain start');
  await expect(page.locator('.cm-chip.cm-start')).toHaveText(['start:2026-12-07', 't:2026-12-08', '🛫 2026-12-09', '[start:: 2026-12-10]']);
  await expect(page.locator('.cm-chip.cm-waiting')).toHaveText(['waiting:2026-12-11']);
  await expect(page.locator('.cm-line', { hasText: 'Plain start' }).locator('.cm-chip')).toHaveCount(0);
  expect(
    await page
      .locator('.cm-chip.cm-start')
      .first()
      .evaluate((el) => getComputedStyle(el).borderTopStyle),
  ).toBe('dashed');
});
