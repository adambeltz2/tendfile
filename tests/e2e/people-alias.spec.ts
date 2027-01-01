import { expect, test } from '@playwright/test';
import { nav, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES: Record<string, string> = {
  'people/ken-moore.md': '---\ntitle: Ken Moore\ntype: person\n---\nBio\n',
  'people/ada-lee.md': '---\ntitle: Ada Lee\ntype: person\n---\n',
  'people/sam-lee.md': '---\ntitle: Sam Lee\ntype: person\n---\n',
  'a.md': '- [ ] Call @ken\n- [ ] Ping @lee\n- [ ] Plan @ken-moore\n',
};

const card = (page: import('@playwright/test').Page, name: string) =>
  page.locator('.ppl-card', { has: page.locator('.ppl-name', { hasText: new RegExp(`^${name}$`) }) });

test('a person with no profile whose name is part of one person note offers one alias, shows the line, joins them, and Undo takes it back', async ({
  page,
}) => {
  const dir = await openVault(page, FILES);
  await nav(page, 'People').click();
  await expect(card(page, 'Ken')).toContainText('Same as Ken Moore?');
  await expect(card(page, 'Lee')).not.toContainText('Same as'); // Ada Lee or Sam Lee: not guessed
  const other = await readFile(page, dir, 'a.md');
  await card(page, 'Ken').getByRole('button', { name: 'Add the alias ken' }).click();
  await expect.poll(() => readFile(page, dir, 'people/ken-moore.md')).toBe('---\ntitle: Ken Moore\ntype: person\naliases: [ken]\n---\nBio\n');
  expect(await readFile(page, dir, 'a.md')).toBe(other);
  const log = page.locator('.diff[role=status]');
  await expect(log).toContainText('people/ken-moore.md');
  await expect(log).toContainText('aliases: [ken]');
  await expect(card(page, 'Ken')).toHaveCount(0); // joined with Ken Moore
  await expect(card(page, 'Ken Moore')).toBeVisible();
  await log.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => readFile(page, dir, 'people/ken-moore.md')).toBe(FILES['people/ken-moore.md']);
  await expect(card(page, 'Ken')).toContainText('Same as Ken Moore?');
});

test('the person page of such a person offers the same alias', async ({ page }) => {
  const dir = await openVault(page, FILES);
  await nav(page, 'People').click();
  await card(page, 'Ken').locator('.ppl-btn').click();
  await expect(page.locator('.ppl-same')).toContainText('Same as Ken Moore?');
  await page.locator('.ppl-same').getByRole('button', { name: 'Add the alias ken' }).click();
  await expect.poll(() => readFile(page, dir, 'people/ken-moore.md')).toContain('aliases: [ken]');
});
