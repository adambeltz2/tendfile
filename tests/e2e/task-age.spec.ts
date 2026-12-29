import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, openVault } from './helpers';

const FILES: Record<string, string> = {
  'a.md':
    `- [ ] Fresh one created:${localDate(-3)}\n` +
    `- [ ] Month old created:${localDate(-30)}\n` +
    `- [ ] Old one created:${localDate(-75)}\n` +
    `- [ ] Almost a month created:${localDate(-29)}\n` +
    `- [ ] No created date\n` +
    `- [x] Old but done created:${localDate(-90)}\n` +
    `- [ ] Old and overdue created:${localDate(-90)} due:${localDate(-4)}\n`,
};

async function open(page: Page, density: 'cards' | 'compact'): Promise<void> {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.addInitScript((d) => localStorage.setItem('plainfile-task-density', d), density);
  await page.goto('/');
  await openVault(page, FILES);
  await nav(page, 'Tasks').click();
}

test.describe('a task open for a month or more is marked as stale', () => {
  test('on a card: the age is dashed and italic from 30 days, with the days in its tooltip; younger, undated and done tasks are not marked', async ({
    page,
  }) => {
    await open(page, 'cards');
    const age = (t: string) => page.locator('li.task.card', { hasText: t }).locator('.age');
    await expect(age('Month old')).toHaveClass(/\bstale\b/);
    await expect(age('Month old')).toHaveAttribute('title', `Open for 30 days, since ${localDate(-30)}`);
    await expect(age('Old one')).toHaveClass(/\bstale\b/);
    await expect(age('Old one')).toHaveText('2mo');
    await expect(age('Fresh one')).not.toHaveClass(/\bstale\b/);
    await expect(age('Almost a month')).not.toHaveClass(/\bstale\b/);
    await expect(page.locator('li.task.card', { hasText: 'No created date' }).locator('.age')).toHaveCount(0);
    await expect(page.locator('li.task.card', { hasText: 'Old but done' }).locator('.age')).toHaveCount(0);
    // A late task keeps its "late" marker, which already says it needs attention.
    await expect(age('Old and overdue')).toHaveClass(/\blate\b/);
    await expect(age('Old and overdue')).not.toHaveClass(/\bstale\b/);
  });

  test('in the compact table: only a stale task gets a marker beside its due date', async ({ page }) => {
    await open(page, 'compact');
    const age = (t: string) => page.locator('li.trow', { hasText: t }).locator('.age');
    await expect(age('Month old')).toHaveClass(/\bstale\b/);
    await expect(age('Old one')).toHaveText('2mo');
    await expect(age('Fresh one')).toHaveCount(0);
    await expect(age('Almost a month')).toHaveCount(0);
    await expect(age('Old but done')).toHaveCount(0);
    await expect(age('Old and overdue')).toHaveClass(/\blate\b/);
  });
});
