import { expect, test } from '@playwright/test';
import { nav, openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test.describe('the error bar', () => {
  test('an unhandled error shows a bar with details to copy, and Dismiss clears it', async ({ page }) => {
    await openVault(page, { 'a.md': '# A\n' });
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('test boom');
      }, 0);
    });
    const bar = page.locator('#fatal-bar');
    await expect(bar).toContainText('Something went wrong');
    await bar.locator('summary').click();
    const text = await bar.locator('textarea').inputValue();
    expect(text).toContain('tendfile v');
    expect(text).toContain('test boom');
    expect(text).toContain('Browser:');
    await bar.getByRole('button', { name: 'Dismiss' }).click();
    await expect(bar).toHaveCount(0);
    // The app still works.
    await expect(page.locator('.nav')).toBeVisible();
  });

  test('an unhandled promise rejection is shown too, once', async ({ page }) => {
    await openVault(page, { 'a.md': '# A\n' });
    await page.evaluate(() => {
      void Promise.reject(new Error('rejected for a test'));
      void Promise.reject(new Error('and another'));
    });
    await expect(page.locator('#fatal-bar')).toHaveCount(1);
    await expect(page.locator('#fatal-bar')).toContainText('Something went wrong');
  });
});

test.describe('a tab left open across a release', () => {
  // The service worker would answer the request itself, out of reach of the route below, so it is left out of this one.
  test.use({ serviceWorkers: 'block' });

  test('a screen whose code was replaced by a new release says the app was updated, and Reload fixes it', async ({ page }) => {
    await openVault(page, { 'a.md': '# A\n' });
    // The new release replaced the files this open tab wants: the request for the screen's code now fails.
    await page.route(/chunk-[A-Z0-9]+\.js/i, (r) => r.fulfill({ status: 404, body: 'not found' }));
    await nav(page, 'People').click();
    const bar = page.locator('#fatal-bar');
    await expect(bar).toContainText('tendfile was updated while this tab was open');
    await expect(bar).not.toContainText('Something went wrong');
    await expect(bar.getByRole('button', { name: 'Reload' })).toBeVisible();
    await page.unroute(/chunk-[A-Z0-9]+\.js/i);
    await bar.getByRole('button', { name: 'Reload' }).click();
    await expect(page.locator('#fatal-bar')).toHaveCount(0);
  });
});
