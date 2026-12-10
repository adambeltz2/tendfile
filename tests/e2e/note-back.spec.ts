import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, openVault } from './helpers';

const DUE = localDate(-1);
const FILES: Record<string, string> = {
  'tasks/Plan the launch.md': `---\ntitle: Plan the launch\nstatus: todo\ntype: task\ndue: ${DUE}\n---\n\nFirst draft.\n`,
  'notes/Meeting.md': `# Meeting\n\n- [ ] Book the room due:${DUE}\n`,
};
const back = (page: Page) => page.getByRole('button', { name: '‹ Back' });

test.describe('a note opened from another screen has a Back button to that screen', () => {
  test('from Tasks: Back returns to the list as it was left, with its search kept; the header tabs start fresh', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto('/');
    await openVault(page, FILES);
    await nav(page, 'Tasks').click();
    await page.locator('#hub-q').fill('Book');
    await expect(page.locator('li.task')).toHaveCount(1);
    await page.locator('li.task', { hasText: 'Book the room' }).locator('.t').click();
    await page.getByRole('button', { name: /^Open in full/ }).click();
    await expect(page.locator('.frame.notes')).toBeVisible();
    await back(page).click();
    await expect(page.locator('.hubwrap')).toBeVisible();
    await expect(page.locator('#hub-q')).toHaveValue('Book');
    await expect(page.locator('li.task')).toHaveCount(1);
    await expect(back(page)).toHaveCount(0);
    // Going to Notes by the header is not "coming from" Tasks: no Back there.
    await nav(page, 'Notes').click();
    await expect(page.locator('.frame.notes')).toBeVisible();
    await expect(back(page)).toHaveCount(0);
  });

  test('from Search and on a phone: Back returns to the results', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    await openVault(page, FILES);
    await page.getByRole('button', { name: 'Search', exact: true }).first().click();
    await page.locator('#search-q').fill('Meeting');
    await page.locator('[data-open]').first().click();
    await expect(page.locator('.cm-content')).toContainText('Book the room');
    await back(page).click();
    await expect(page.locator('#search-q')).toHaveValue('Meeting');
    await expect(back(page)).toHaveCount(0);
  });
});
