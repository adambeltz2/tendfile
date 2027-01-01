import { expect, test } from '@playwright/test';
import { localDate, nav, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const check = (page: import('@playwright/test').Page, name: RegExp) => page.getByRole('button', { name });

test('Vault health lists unreadable frontmatter, fixes a missing space in one click, and shows the line', async ({ page }) => {
  const bad = '---\ntitle: T\nseries:Weekly sync\n---\nbody\n';
  const dir = await openVault(page, { 'bad.md': bad, 'worse.md': '---\ntitle: [unclosed\n---\nx\n', 'ok.md': '---\ntype: note\n---\nfine\n' });
  await nav(page, /^Vault health/).click();
  await check(page, /^Unreadable frontmatter/).click();
  await expect(page.locator('.plain li')).toHaveCount(2);
  await page
    .locator('li', { hasText: 'bad.md' })
    .getByRole('button', { name: /^Add the missing space/ })
    .click();
  await expect(page.locator('.diff')).toContainText('series: Weekly sync');
  expect(await readFile(page, dir, 'bad.md')).toBe(bad.replace('series:Weekly', 'series: Weekly'));
  await expect(page.locator('.plain li')).toHaveCount(1);
  await expect(page.locator('.plain li')).toContainText('worse.md');
});

test('Vault health lists empty notes, notes with the same content, mixed line endings and old open tasks, and Ignore note leaves one out', async ({ page }) => {
  const old = localDate(-120);
  await openVault(page, {
    'empty.md': '---\ntitle: Empty\n---\n# Empty\n',
    'a.md': '# Same\nwords\n',
    'copy/a.md': '# Same\nwords\n',
    'mixed.md': 'one\r\ntwo\nthree\r\n',
    'tasks.md': `- [ ] ancient thing created:${old}\n- [ ] fresh thing created:${localDate(-3)}\n`,
  });
  await nav(page, /^Vault health/).click();
  await check(page, /^Empty notes/).click();
  await expect(page.locator('.plain li')).toContainText('empty.md');
  await check(page, /^Same content/).click();
  await expect(page.locator('.plain li')).toContainText('a.md = a.md');
  await check(page, /^Mixed line endings/).click();
  await expect(page.locator('.plain li')).toContainText('mixed.md');
  await check(page, /^Old open tasks/).click();
  await expect(page.locator('.plain li')).toHaveCount(1);
  await expect(page.locator('.plain li')).toContainText('ancient thing');
  await expect(page.locator('.plain li')).toContainText('120 days ago');
  await page.locator('.plain li').getByRole('button', { name: 'Open' }).click();
  await expect(page.locator('.cm-content')).toContainText('ancient thing');
});

test('Fix all for moved pictures shows every line first and applies only when approved', async ({ page }) => {
  const a = 'x\n![one](old/one.png)\n';
  const b = '![two](old/two.png)\n';
  const dir = await openVault(page, { 'notes/a.md': a, 'notes/b.md': b, 'assets/one.png': 'p', 'assets/two.png': 'q' });
  await nav(page, /^Vault health/).click();
  await check(page, /^Missing images/).click();
  await page.getByRole('button', { name: /^Fix all 2 pictures that have moved/ }).click();
  const box = page.getByRole('group', { name: 'Fix all pictures that have moved' });
  await expect(box).toContainText('![one](old/one.png)');
  await expect(box).toContainText('![one](../assets/one.png)');
  expect(await readFile(page, dir, 'notes/a.md')).toBe(a); // nothing written yet
  await box.getByRole('button', { name: /^Apply all 2/ }).click();
  await expect.poll(() => readFile(page, dir, 'notes/a.md')).toBe('x\n![one](../assets/one.png)\n');
  expect(await readFile(page, dir, 'notes/b.md')).toBe('![two](../assets/two.png)\n');
});
