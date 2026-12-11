import { expect, test } from '@playwright/test';
import { nav, noteItem, openVault, readFile, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
});

const FILES: Record<string, string> = {
  'meetings/2026-11-30 Daily PMO.md': '---\ntitle: Daily PMO\ntype: meeting\ndate: 2026-11-30\nseries: PMO\n---\nMonday\n',
  'meetings/2026-12-01 Daily PMO.md': '---\ntitle: Daily PMO\ntype: meeting\ndate: 2026-12-01\n---\nTuesday\n',
  'a.md': '# A\n',
};

test('a new meeting starts with empty series and previous lines to fill in', async ({ page }) => {
  await openVault(page, FILES);
  await page.getByRole('button', { name: '+ New' }).click();
  await page.locator('.menu-item[data-tpl="Meeting"]').click();
  await expect(page.locator('#tpl-preview')).toContainText('tags: [meeting]\nseries:\nprevious:');
});

test('the Properties panel of a meeting has Series and Previous, which write the lines and light up Previous and Next', async ({ page }) => {
  const dir = await openVault(page, FILES);
  await nav(page, 'Notes').click();
  const tue = 'meetings/2026-12-01 Daily PMO.md';
  await page.locator('.note-item[data-note="' + tue + '"]').click();
  const props = page.locator('#note-side');
  await expect(props.locator('#prop-series')).toHaveValue('');
  await expect(props.locator('#prop-series')).toHaveAttribute('list', 'series-names');
  await props.locator('#prop-series').fill('PMO');
  await props.locator('#prop-series').press('Tab');
  await expect.poll(() => readFileOrEmpty(page, dir, tue)).toContain('series: PMO');
  // With the series set, Monday's note is listed under "Same series" and can be chosen as the one before.
  await expect(props.locator('#prop-previous optgroup[label="Same series"] option')).toHaveText('2026-11-30 Daily PMO');
  await props.locator('#prop-previous').selectOption('meetings/2026-11-30 Daily PMO.md');
  await expect.poll(() => readFileOrEmpty(page, dir, tue)).toContain('previous: "[[2026-11-30 Daily PMO]]"');
  await expect(page.getByRole('button', { name: '‹ Previous' })).toBeVisible();
  // And back: None takes the line out again, and so does clearing the series.
  await props.locator('#prop-previous').selectOption('');
  await expect.poll(() => readFileOrEmpty(page, dir, tue)).not.toContain('previous:');
  await expect(page.getByRole('button', { name: '‹ Previous' })).toHaveCount(0);
  await props.locator('#prop-series').fill('');
  await props.locator('#prop-series').press('Tab');
  await expect.poll(() => readFileOrEmpty(page, dir, tue)).not.toContain('series:');
  expect(await readFile(page, dir, tue)).toContain('Tuesday');
});

test('choosing a different Previous over a line that is already quoted writes valid YAML, not doubled quotes', async ({ page }) => {
  const dir = await openVault(page, {
    ...FILES,
    'meetings/2026-12-02 Daily PMO.md':
      '---\ntitle: Daily PMO\ntype: meeting\ndate: 2026-12-02\nseries: PMO\nprevious: "[[2026-11-30 Daily PMO]]"\n---\nWednesday\n',
  });
  await nav(page, 'Notes').click();
  const wed = 'meetings/2026-12-02 Daily PMO.md';
  await page.locator('.note-item[data-note="' + wed + '"]').click();
  await page.locator('#note-side #prop-previous').selectOption('meetings/2026-12-01 Daily PMO.md');
  await expect.poll(() => readFileOrEmpty(page, dir, wed)).toContain('previous: "[[2026-12-01 Daily PMO]]"');
  expect(await readFile(page, dir, wed)).toBe(
    '---\ntitle: Daily PMO\ntype: meeting\ndate: 2026-12-02\nseries: PMO\nprevious: "[[2026-12-01 Daily PMO]]"\n---\nWednesday\n',
  );
  await expect(page.locator('#note-side')).not.toContainText('frontmatter has a problem');
});

test('a note that is not a meeting has no Series or Previous rows', async ({ page }) => {
  await openVault(page, FILES);
  await nav(page, 'Notes').click();
  await (await noteItem(page, /^A$/)).first().click();
  await expect(page.locator('#prop-series')).toHaveCount(0);
  await expect(page.locator('#prop-previous')).toHaveCount(0);
});
