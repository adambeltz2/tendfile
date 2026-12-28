import { expect, test, type Page } from '@playwright/test';
import { nav, openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES = {
  'a.md': '---\ntitle: Alpha\ntags: [launch]\n---\nBody\n',
  'b.md': '---\ntitle: Beta\ntags: [launch]\n---\nBody\n',
  'c.md': '---\ntitle: Gamma\ntags: [other]\n---\nBody\n',
};

async function pin(page: Page, q: string): Promise<void> {
  await nav(page, 'Search').click();
  const box = page.locator('#search-q');
  await box.fill(q);
  await page.locator('#search-pin').click();
  await expect(page.locator('#search-pin')).toHaveAttribute('aria-pressed', 'true');
}

const card = (page: Page) => page.getByRole('region', { name: 'Saved searches' });

test.describe('pinned searches', () => {
  test('Home says how to pin one when there are none', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await expect(card(page)).toContainText('Nothing saved');
  });

  test('Pin to Home waits for a query, pins it, and Home shows it with how many notes it finds', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await nav(page, 'Search').click();
    await expect(page.locator('#search-pin')).toBeDisabled();
    await pin(page, 'tag:launch');
    await expect(page.locator('#search-pin')).toHaveText('Pinned to Home ✓');
    await nav(page, 'Home').click();
    const row = card(page).locator('.saved-row').first();
    await expect(row).toContainText('tag:launch');
    await expect(row.locator('.n')).toHaveText('2');
  });

  test('pressing a pinned search runs it', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await pin(page, 'tag:other');
    await nav(page, 'Home').click();
    await card(page)
      .getByRole('button', { name: /tag:other/ })
      .first()
      .click();
    await expect(page.locator('#search-q')).toHaveValue('tag:other');
    await expect(page.locator('#search-results')).toContainText('Gamma');
  });

  test('pressing Pinned again unpins it; searches can be moved and removed on Home', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await pin(page, 'tag:launch');
    await pin(page, 'tag:other');
    await page.locator('#search-pin').click(); // already pinned: unpins
    await expect(page.locator('#search-pin')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#search-pin').click();
    await nav(page, 'Home').click();
    await expect(card(page).locator('.saved-row .mono')).toHaveText(['tag:launch', 'tag:other']);
    await card(page).getByRole('button', { name: 'Move tag:other up' }).click();
    await expect(card(page).locator('.saved-row .mono')).toHaveText(['tag:other', 'tag:launch']);
    await expect(card(page).getByRole('button', { name: 'Move tag:other up' })).toBeDisabled();
    await card(page).getByRole('button', { name: 'Unpin the search tag:other' }).click();
    await expect(card(page).locator('.saved-row .mono')).toHaveText(['tag:launch']);
  });

  test('a ninth pin is refused with a message, and nothing else changes', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    for (let i = 1; i <= 8; i++) await pin(page, `tag:t${i}`);
    await page.locator('#search-q').fill('tag:t9');
    await page.locator('#search-pin').click();
    await expect(page.locator('#search-count')).toContainText('Eight searches are already pinned');
    await nav(page, 'Home').click();
    await expect(card(page).locator('.saved-row')).toHaveCount(8);
  });
});
