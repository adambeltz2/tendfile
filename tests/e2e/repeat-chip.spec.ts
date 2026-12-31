import { expect, test } from '@playwright/test';
import { nav, noteItem, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const NOTE = [
  '# Repeats',
  '- [ ] Weekly sync due:2026-12-20 rec:1w',
  '- [ ] Monthly after done rec:+1m',
  '- [ ] Obsidian style 🔁 every 2 weeks',
  '- [ ] Plain task due:2026-12-21',
  'rec:1w in a plain paragraph is not a task',
  '',
].join('\n');

test('a repeat rule on a task line is a chip with the rule in words, in every spelling, and on task lines only', async ({ page }) => {
  const dir = await openVault(page, { 'n.md': NOTE });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Repeats')).click();
  await expect(page.locator('.cm-content')).toContainText('Plain task');
  const chips = page.locator('.cm-chip.cm-recur');
  await expect(chips).toHaveText(['rec:1w', 'rec:+1m', '🔁 every 2 weeks']);
  await expect(chips.nth(0)).toHaveAttribute('title', 'Repeats every week');
  await expect(chips.nth(1)).toHaveAttribute('title', 'Repeats every month, after done');
  await expect(chips.nth(2)).toHaveAttribute('title', 'Repeats every 2 weeks');
  await expect(page.locator('.cm-line', { hasText: 'Plain task' }).locator('.cm-recur')).toHaveCount(0);
  await expect(page.locator('.cm-line', { hasText: 'in a plain paragraph' }).locator('.cm-recur')).toHaveCount(0);
  // The sign in front says "repeats" without colour; the text on disk is untouched.
  expect(await chips.first().evaluate((el) => getComputedStyle(el, '::before').content)).toContain('↻');
  expect(await readFile(page, dir, 'n.md')).toBe(NOTE);
});
