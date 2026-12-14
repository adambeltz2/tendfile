import { expect, test } from '@playwright/test';
import { localDate, nav, openFilterSection, openVault } from './helpers';

const FILES: Record<string, string> = {
  'a.md': [
    `- [ ] Three days late due:${localDate(-3)}`,
    `- [ ] Due today due:${localDate(0)}`,
    `- [ ] In three days due:${localDate(3)}`,
    `- [ ] In twenty days due:${localDate(20)}`,
    `- [ ] In sixty days due:${localDate(60)}`,
    '- [ ] No date at all',
    '',
  ].join('\n'),
};

const tasks = (page: import('@playwright/test').Page, title: string) => page.locator('li.task', { hasText: title });
const tile = (page: import('@playwright/test').Page, name: RegExp) => page.locator('.pane-dash .tile', { hasText: name });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openVault(page, FILES);
  await nav(page, 'Tasks').click();
  await openFilterSection(page, 'Due');
});

test('Late or due today keeps both, shows a chip, and lights the Overdue and Today tiles', async ({ page }) => {
  await expect(page.locator('li.task')).toHaveCount(6);
  await page
    .locator('.fsec[data-sec="due"]')
    .getByRole('button', { name: /^Late or due today/ })
    .click();
  await expect(page.locator('li.task')).toHaveCount(2);
  await expect(tasks(page, 'Three days late')).toBeVisible();
  await expect(tasks(page, 'Due today')).toBeVisible();
  await expect(page.locator('.hub-active')).toContainText('Due: Late or due today');
  // The left side shows it too: both date tiles are lit, the other two are not.
  await expect(tile(page, /Overdue/)).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, /Today/)).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, /Upcoming/)).toHaveAttribute('aria-pressed', 'false');
  // Clicking a lit tile drops that half and leaves the other.
  await tile(page, /Overdue/).click();
  await expect(page.locator('li.task')).toHaveCount(1);
  await expect(tasks(page, 'Due today')).toBeVisible();
  await expect(page.locator('.hub-active')).toHaveCount(0);
  await expect(tile(page, /Today/)).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, /Overdue/)).toHaveAttribute('aria-pressed', 'false');
});

test('Next 7 days and Next 30 days count forward from today and leave out what is late', async ({ page }) => {
  const sec = page.locator('.fsec[data-sec="due"]');
  await sec.getByRole('button', { name: /^Next 7 days/ }).click();
  await expect(page.locator('li.task')).toHaveCount(2); // today and in three days
  await expect(tasks(page, 'Three days late')).toHaveCount(0);
  await sec.getByRole('button', { name: /^Next 30 days/ }).click();
  await expect(page.locator('li.task')).toHaveCount(3); // plus in twenty days
  await expect(page.locator('.hub-active')).toContainText('Due: Next 30 days');
  await page.getByRole('button', { name: 'Remove the due filter' }).click();
  await expect(page.locator('li.task')).toHaveCount(6);
});

test('From and To keep the tasks due between two days, ends included, and show a chip that clears it', async ({ page }) => {
  await page.locator('#due-from').fill(localDate(0));
  await page.locator('#due-to').fill(localDate(3));
  await expect(page.locator('li.task')).toHaveCount(2);
  await expect(tasks(page, 'In three days')).toBeVisible();
  await expect(tasks(page, 'No date at all')).toHaveCount(0); // no due date is left out of a range
  await expect(page.locator('.hub-active')).toContainText('Due:');
  await expect(page.locator('.fsec[data-sec="due"]')).toContainText('2 tasks');
  await page.getByRole('button', { name: 'Remove the due date range' }).click();
  await expect(page.locator('li.task')).toHaveCount(6);
  await expect(page.locator('#due-from')).toHaveValue('');
});

test('a quick choice and a range replace each other, and two dates the wrong way round are put right', async ({ page }) => {
  await page.locator('#due-from').fill(localDate(0));
  await page
    .locator('.fsec[data-sec="due"]')
    .getByRole('button', { name: /^Next 7 days/ })
    .click();
  await expect(page.locator('#due-from')).toHaveValue('');
  await page.locator('#due-to').fill(localDate(3));
  await expect(page.locator('.hub-active')).not.toContainText('Next 7 days');
  await page.locator('#due-from').fill(localDate(30)); // after the To date
  await expect(page.locator('#due-from')).toHaveValue(localDate(3));
  await expect(page.locator('#due-to')).toHaveValue(localDate(30));
});
