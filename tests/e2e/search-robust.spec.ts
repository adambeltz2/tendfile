import { expect, test } from '@playwright/test';
import { localDate, nav, openVault } from './helpers';

const TODAY = localDate(0);
const TOMORROW = localDate(1);

const FILES: Record<string, string> = {
  'meetings/2026.12.11 - Herff Jones Daily PMO.md': '---\ntype: meeting\n---\n# 2026.12.11 - Herff Jones Daily PMO\nAgenda.\n',
  'notes/Weekly sync.md': '# Weekly sync\nThe Daily PMO is mentioned here, once.\n',
  'notes/Daily PMO.md': '# Daily PMO\nThe series.\n',
  'notes/Café notes.md': '# Café notes\nBeans.\n',
  'tasks.md': `# Tasks\n- [ ] Due today thing due:${TODAY}\n- [ ] Due tomorrow thing due:${TOMORROW}\n`,
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await openVault(page, FILES);
  await nav(page, 'Search').click();
});

const res = (page: import('@playwright/test').Page) => page.locator('#search-results .res');

test('a date typed with dashes finds the note written with dots, and the match is marked in the title', async ({ page }) => {
  await page.locator('#search-q').fill('2026-12-11');
  await expect(res(page)).toHaveCount(1);
  await expect(res(page).first()).toContainText('Herff Jones Daily PMO');
  await expect(res(page).first().locator('mark').first()).toHaveText('2026.12.11');
});

test('accents do not matter: cafe finds Café, and the match is marked', async ({ page }) => {
  await page.locator('#search-q').fill('cafe');
  await expect(res(page)).toHaveCount(1);
  await expect(res(page).first().locator('mark').first()).toHaveText('Café');
});

test('the note named exactly what you typed is first, ahead of one that only mentions it', async ({ page }) => {
  await page.locator('#search-q').fill('daily pmo');
  await expect(res(page)).toHaveCount(3);
  await expect(res(page).nth(0)).toContainText('notes/Daily PMO.md'); // named exactly that
  await expect(res(page).nth(1)).toContainText('Herff Jones Daily PMO'); // the title contains it
  await expect(res(page).nth(2)).toContainText('notes/Weekly sync.md'); // only its text does
});

test('due:today and due:tomorrow find the tasks, and a date it cannot read says so instead of showing an empty list', async ({ page }) => {
  await page.locator('#search-q').fill('due:today');
  await expect(res(page)).toHaveCount(1);
  await expect(res(page).first()).toContainText('Due today thing');
  await page.locator('#search-q').fill('due:tomorrow');
  await expect(res(page)).toHaveCount(1);
  await expect(res(page).first()).toContainText('Due tomorrow thing');
  await page.locator('#search-q').fill('due:soonish');
  await expect(page.locator('#search-count')).toContainText('could not read the date in “due:soonish”');
  await expect(page.locator('#search-count')).toContainText('due:tomorrow');
  await expect(page.locator('#search-results')).toContainText('No matches');
  await page.locator('#search-q').fill('due:today');
  await expect(page.locator('#search-count')).not.toContainText('could not read');
});
