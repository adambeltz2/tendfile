import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, openVault } from './helpers';

declare global {
  interface Window {
    __badge: number[];
    __notes: { title: string; body?: string }[];
    __hidden: boolean;
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__badge = [];
    window.__notes = [];
    window.__hidden = false;
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    nav.setAppBadge = async (n?: number) => void window.__badge.push(n ?? 0);
    nav.clearAppBadge = async () => void window.__badge.push(0);
    Object.defineProperty(document, 'visibilityState', { get: () => (window.__hidden ? 'hidden' : 'visible') });
    class FakeNotification {
      static permission = 'default';
      static async requestPermission(): Promise<string> {
        FakeNotification.permission = 'granted';
        return 'granted';
      }
      constructor(title: string, o?: { body?: string }) {
        window.__notes.push({ title, body: o?.body });
      }
    }
    (window as unknown as { Notification: unknown }).Notification = FakeNotification;
    if (window.ServiceWorkerRegistration)
      ServiceWorkerRegistration.prototype.showNotification = async (title: string, o?: NotificationOptions) =>
        void window.__notes.push({ title, body: o?.body });
  });
  await page.goto('/');
});

const last = (page: Page) => page.evaluate(() => window.__badge[window.__badge.length - 1]);
const FILES = () => ({
  'a.md': [
    `- [ ] Late one due:${localDate(-3)}`,
    `- [ ] Late two due:${localDate(-1)}`,
    `- [x] Done late due:${localDate(-9)}`,
    `- [ ] Not started start:${localDate(5)} due:${localDate(-8)}`,
    `- [ ] Today one due:${localDate(0)}`,
    '',
  ].join('\n'),
});

test('the installed app icon shows the number of overdue tasks and clears when there are none', async ({ page }) => {
  await openVault(page, FILES());
  await expect.poll(() => last(page)).toBe(2);
  await nav(page, 'Tasks').click();
  await page.getByRole('button', { name: 'Mark done: Late one' }).click();
  await expect.poll(() => last(page)).toBe(1);
  await page.getByRole('button', { name: 'Mark done: Late two' }).click();
  await expect.poll(() => last(page)).toBe(0);
});

test('the number is not set for the sample vault, and is cleared when you leave the folder', async ({ page }) => {
  await openVault(page, FILES());
  await expect.poll(() => last(page)).toBe(2);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page
    .locator('.hdr-menu')
    .getByRole('menuitem', { name: /Change folder or service/ })
    .click();
  await expect.poll(() => last(page)).toBe(0);
});

test('Daily reminder is off until you turn it on; then it says once a day, when the app is in the background, what is late and due', async ({ page }) => {
  await openVault(page, FILES());
  // Off: nothing is said however often the app goes to the background.
  await page.evaluate(() => {
    window.__hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    window.__hidden = false;
  });
  expect(await page.evaluate(() => window.__notes.length)).toBe(0);

  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page
    .locator('.hdr-menu')
    .getByRole('menuitem', { name: /Daily reminder: off/ })
    .click();
  await expect(page.locator('.diff.plain').first()).toContainText('Daily reminder is on');

  // In front of you: not said. In the background: said, once.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(await page.evaluate(() => window.__notes.length)).toBe(0);
  await page.evaluate(() => {
    window.__hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => page.evaluate(() => window.__notes)).toEqual([{ title: 'tendfile', body: '2 overdue, 1 due today.' }]);
  expect(await page.evaluate(() => window.__notes.length)).toBe(1);

  await page.evaluate(() => (window.__hidden = false));
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page
    .locator('.hdr-menu')
    .getByRole('menuitem', { name: /Daily reminder: on/ })
    .click();
  await expect(page.locator('.diff.plain').first()).toContainText('Daily reminder is off');
});

test('no reminder when nothing is late or due', async ({ page }) => {
  await openVault(page, { 'a.md': `- [ ] Later due:${localDate(9)}\n` });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page
    .locator('.hdr-menu')
    .getByRole('menuitem', { name: /Daily reminder: off/ })
    .click();
  await page.evaluate(() => {
    window.__hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await page.evaluate(() => window.__notes.length)).toBe(0);
});
