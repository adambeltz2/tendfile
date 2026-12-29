import { expect, test } from '@playwright/test';
import { nav, noteMenu, openVault } from './helpers';

const note = (people: string[]): string =>
  `---\ntitle: Big meeting\ntype: meeting\ndate: 2026-11-25\npeople: [${people.join(', ')}]\n---\n# Agenda\n\n# Notes\n\nBody\n`;

test('the right panel is three tabs: Properties, Links with a count, History with a count', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'target.md': '---\ntitle: Target\n---\nBody\n', 'one.md': 'See [[Target]]\n' });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: 'Target' }).click();
  const side = page.locator('#note-side');
  await expect(page.getByRole('tab', { name: /^Properties/ })).toHaveAttribute('aria-selected', 'true');
  await expect(side.locator('.props')).toBeVisible();
  await expect(side.locator('.backlinks')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /^Links/ })).toContainText('1');
  await page.getByRole('tab', { name: /^Links/ }).click();
  await expect(page.getByRole('tab', { name: /^Links/ })).toHaveAttribute('aria-selected', 'true');
  await expect(side.locator('.backlinks')).toContainText('one');
  await expect(side.locator('.props')).toHaveCount(0);
  await page.getByRole('tab', { name: /^History/ }).click();
  await expect(side).toContainText('Earlier versions of this note appear here');
  await page.getByRole('tab', { name: /^Properties/ }).click();
  await expect(side.locator('.props')).toBeVisible();
});

test('a long list of people shows the first few and +N, and Show fewer folds it back', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'big.md': note(['ann', 'bob', 'cat', 'dan', 'eve', 'fay', 'gus']) });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: 'Big meeting' }).click();
  const chips = page.locator('#note-side .props .projchip', { hasText: /ann|bob|cat|dan|eve|fay|gus/ });
  await expect(chips).toHaveCount(4);
  await page.getByRole('button', { name: '+3 more' }).click();
  await expect(chips).toHaveCount(7);
  await page.getByRole('button', { name: 'Show fewer' }).click();
  await expect(chips).toHaveCount(4);
});

test('a few people are all shown, with no +N', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'big.md': note(['ann', 'bob', 'cat', 'dan', 'eve']) });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: 'Big meeting' }).click();
  await expect(page.locator('#note-side .props .projchip', { hasText: /ann|bob|cat|dan|eve/ })).toHaveCount(5);
  await expect(page.getByRole('button', { name: /more$/ })).toHaveCount(0);
});

test('History in the ⋯ menu opens the History tab', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'n.md': 'Original text' });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: 'n' }).first().click();
  await noteMenu(page, /History/);
  await expect(page.getByRole('tab', { name: /^History/ })).toHaveAttribute('aria-selected', 'true');
});

test('Links groups the notes that link here by what they are, and a single kind stays one list', async ({ page }) => {
  await page.goto('/');
  await openVault(page, {
    'target.md': '---\ntitle: Target\ntype: note\n---\nBody\n',
    'a/Standup.md': '---\ntitle: Standup\ntype: meeting\ndate: 2026-12-01\n---\nSee [[Target]]\n',
    'b/Plan.md': '---\ntitle: Plan\ntype: note\n---\nSee [[Target]]\n',
    'c/Do it.md': '---\ntitle: Do it\ntype: task\nstatus: todo\n---\nSee [[Target]]\n',
    'loose.md': 'See [[Target]]\n',
  });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: 'Target' }).first().click();
  await page.getByRole('tab', { name: /^Links/ }).click();
  const side = page.locator('#note-side');
  await expect(side.locator('.bl-group')).toHaveText([/^Meetings\s*1$/, /^Tasks\s*1$/, /^Notes\s*1$/, /^Untended\s*1$/]);
  await expect(side.locator('.bl-group').first().locator('xpath=following-sibling::ul[1]')).toContainText('Standup');
  await side.getByRole('button', { name: 'Do it' }).click(); // a grouped entry still opens its note
  await expect(page.locator('#note-title')).toHaveValue('Do it');
});
