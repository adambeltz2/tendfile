import { expect, test } from '@playwright/test';
import { nav, noteItem, openVault, readFile, settled } from './helpers';

// The service worker would answer the request for sw.js itself, out of reach of a route, so it is left out here.
test.use({ serviceWorkers: 'block' });

const sw = (v: string): string => `const CACHE = 'plainfile-${v}';\nself.addEventListener('fetch', () => {});\n`;

async function away(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}

test.describe('a new release while the app is open', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('a later version on the site shows a bar with Reload; Later hides it', async ({ page }) => {
    await openVault(page, { 'a.md': '# A\n' });
    await page.route(/\/sw\.js/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: sw('99.0.0') }));
    await away(page);
    const bar = page.locator('#update-bar');
    await expect(bar).toContainText('A new version of tendfile is ready');
    await expect(bar).toContainText('v99.0.0');
    await bar.getByRole('button', { name: 'Later' }).click();
    await expect(bar).toHaveCount(0);
  });

  test('Reload saves what you typed first, then reloads', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' });
    await nav(page, 'Notes').click();
    await (await noteItem(page, /^A$/)).click();
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' typed just before');
    await page.route(/\/sw\.js/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: sw('99.0.0') }));
    await away(page);
    const loaded = page.waitForEvent('load');
    await page.locator('#update-bar').getByRole('button', { name: 'Reload' }).click();
    await loaded;
    await expect(page.locator('#update-bar')).toHaveCount(0);
    await page.goto('/');
    expect(await readFile(page, dir, 'a.md')).toContain('typed just before');
  });

  for (const [what, body] of [
    ['an older version', sw('0.0.1')],
    ['a file that is not the worker', '<html>offline page</html>'],
  ] as const) {
    test(`${what} on the site shows nothing`, async ({ page }) => {
      await openVault(page, { 'a.md': '# A\n' });
      await page.route(/\/sw\.js/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body }));
      const asked = page.waitForRequest(/\/sw\.js/);
      const answered = page.waitForResponse(/\/sw\.js/);
      await away(page);
      await asked; // it did look
      await answered;
      await settled(page);
      await expect(page.locator('#update-bar')).toHaveCount(0);
    });
  }
});
