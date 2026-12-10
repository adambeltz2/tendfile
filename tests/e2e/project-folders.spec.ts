import { expect, test } from '@playwright/test';
import { nav, openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const proj = (title: string, body = ''): string => `---\ntitle: ${title}\ntype: project\nactive: true\n---\n${body}`;

test.describe('folders inside a project', () => {
  const FILES = {
    'projects/home-lab/index.md': proj('Home Lab', '- [ ] Rack the server\n'),
    'projects/home-lab/minecraft/index.md': '---\ntitle: Minecraft Server\nproject: Home Lab\n---\n- [ ] Open the port\n',
    'projects/home-lab/jellyfin/index.md': '---\nproject: Home Lab\n---\n# Jellyfin Media Server\n',
  };

  test('are just folders for notes: one project in the list and on Home, and the notes that name it are counted in it', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await expect(page.locator('.home-proj')).toHaveCount(1);
    await nav(page, 'Projects').click();
    await expect(page.locator('.pcard')).toHaveCount(1);
    await expect(page.locator('.pcard')).toContainText('2 open tasks');
    await expect(page.locator('.pnum')).toHaveText('1');
  });

  test('there is no sub-project button, section or picker anywhere', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await nav(page, 'Projects').click();
    await page.locator('.pcard .pbtn').click();
    await expect(page.locator('.hubwrap')).toBeVisible();
    await expect(page.getByRole('button', { name: /Sub-project/ })).toHaveCount(0);
    await expect(page.locator('.hub-subs')).toHaveCount(0);
    await page.getByRole('button', { name: '+ New', exact: true }).click();
    await page
      .locator('.modal')
      .getByRole('button', { name: /^Project/ })
      .click();
    await expect(page.locator('#tpl-title')).toBeVisible();
    await expect(page.locator('#tpl-parent')).toHaveCount(0);
  });
});

test.describe('the next action', () => {
  const FILES = {
    'projects/site/index.md': proj('Site', '- [ ] Write the copy due:2026-12-20\n- [ ] (A) Pick a host due:2026-12-30\n'),
    'projects/quiet/index.md': proj('Quiet', '- [x] Nothing left\n'),
  };

  test('shows on a project card, on Home, and under the project name, where it opens the task', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await expect(page.locator('.home-proj', { hasText: 'Site' })).toContainText('Next: Pick a host'); // priority A beats the earlier date
    await expect(page.locator('.home-proj', { hasText: 'Quiet' })).not.toContainText('Next:');
    await nav(page, 'Projects').click();
    await expect(page.locator('.pcard', { hasText: 'Site' }).locator('.pnext')).toContainText('Pick a host');
    await expect(page.locator('.pcard', { hasText: 'Quiet' }).locator('.pnext')).toHaveCount(0);
    await page.locator('.pcard', { hasText: 'Site' }).locator('.pbtn').click();
    const next = page.locator('.hub-nextaction');
    await expect(next).toContainText('Next: Pick a host');
    await next.getByRole('button', { name: 'Pick a host' }).click();
    await expect(page.locator('.cm-content')).toContainText('Pick a host');
  });
});
