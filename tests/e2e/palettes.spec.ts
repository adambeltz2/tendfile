import { expect, test } from '@playwright/test';
import { openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const html = (page: import('@playwright/test').Page) => page.locator('html');
const accent = (page: import('@playwright/test').Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());

test.describe('palettes', () => {
  test('the landing screen has the palette choice next to Light, Dark and Auto, and Greyscale is the default', async ({ page }) => {
    const group = page.getByRole('group', { name: 'Palette' });
    await expect(group).toBeVisible();
    await expect(group.getByRole('button', { name: /Greyscale/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(html(page)).not.toHaveAttribute('data-palette', /.+/);
    await expect(page.getByRole('group', { name: 'Color theme' })).toBeVisible();
  });

  test('choosing a palette changes the accent, is remembered after a reload, and Greyscale puts it back', async ({ page }) => {
    const group = page.getByRole('group', { name: 'Palette' });
    expect(await accent(page)).toBe('#000000'); // greyscale: the accent is the text colour
    await group.getByRole('button', { name: /Ocean/ }).click();
    await expect(html(page)).toHaveAttribute('data-palette', 'ocean');
    await expect(page.getByRole('group', { name: 'Palette' }).getByRole('button', { name: /Ocean/ })).toHaveAttribute('aria-pressed', 'true');
    expect(await accent(page)).toBe('#1d4ed8');
    await page.reload();
    await expect(html(page)).toHaveAttribute('data-palette', 'ocean'); // applied by theme.js before the first paint
    await page
      .getByRole('group', { name: 'Palette' })
      .getByRole('button', { name: /Greyscale/ })
      .click();
    await expect(html(page)).not.toHaveAttribute('data-palette', /.+/);
    await page.reload();
    await expect(html(page)).not.toHaveAttribute('data-palette', /.+/);
  });

  test('a palette and Dark work together: the dark set of the palette is used', async ({ page }) => {
    await page
      .getByRole('group', { name: 'Palette' })
      .getByRole('button', { name: /Forest/ })
      .click();
    await page.getByRole('group', { name: 'Color theme' }).getByRole('button', { name: 'Dark' }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    expect(await accent(page)).toBe('#5fd08a');
    await page.getByRole('group', { name: 'Color theme' }).getByRole('button', { name: 'Light' }).click();
    expect(await accent(page)).toBe('#166534');
  });

  test('in the app the choice is in the ⋯ menu, and an active filter and an overdue task use the palette', async ({ page }) => {
    await openVault(page, { 'a.md': '- [ ] Late one due:2020-01-01\n' }, true, 'today');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.locator('.menu-theme').getByRole('button', { name: /Clay/ }).click();
    await expect(html(page)).toHaveAttribute('data-palette', 'clay');
    const late = page.locator('.task .age.late').first();
    await expect(late).toBeVisible();
    await expect(page.locator('.grp.late').first()).toHaveCSS('color', 'rgb(159, 18, 57)'); // clay's overdue colour, #9f1239
    await expect(late).toHaveCSS('background-color', 'rgb(159, 18, 57)');
  });
});
