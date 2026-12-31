import { expect, test } from '@playwright/test';
import { localDate, nav, openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const proj = (title: string, body = ''): string => `---\ntitle: ${title}\ntype: project\nactive: true\n---\n${body}`;

test('each project card has a health strip: overdue, closed in the last 14 days, and how long the project note has been quiet', async ({ page }) => {
  await openVault(page, {
    'a/index.md': proj(
      'Alpha',
      `- [ ] late due:${localDate(-3)}\n- [ ] later due:${localDate(5)}\n- [x] shipped done:${localDate(-2)}\n- [x] long ago done:${localDate(-40)}\n`,
    ),
    'b/index.md': proj('Beta', '- [ ] fine\n'),
  });
  await nav(page, 'Projects').click();
  const alpha = page.locator('.pcard', { hasText: 'Alpha' });
  await expect(alpha.locator('.phealth')).toContainText('1 overdue');
  await expect(alpha.locator('.phealth')).toContainText('1 closed in 14d');
  await expect(alpha.locator('.phealth')).toContainText('touched today'); // the note was only just written
  await expect(alpha.locator('.phealth .late')).toHaveCount(1); // overdue is also bold, not only coloured
  const beta = page.locator('.pcard', { hasText: 'Beta' });
  await expect(beta.locator('.phealth')).toContainText('0 overdue');
  await expect(beta.locator('.phealth')).toContainText('0 closed in 14d');
  await expect(beta.locator('.phealth .late')).toHaveCount(0);
});

test('an inactive project’s card has no health strip, and the card still opens the project', async ({ page }) => {
  await openVault(page, {
    'a/index.md': '---\ntitle: Old\ntype: project\nactive: false\n---\n- [ ] x\n',
    'b/index.md': proj('Live', '- [ ] y\n'),
  });
  await nav(page, 'Projects').click();
  await expect(page.locator('.pcard', { hasText: 'Old' }).locator('.phealth')).toHaveCount(0);
  await page.locator('.pcard', { hasText: 'Live' }).locator('.pbtn').click();
  await expect(page.locator('.hub-main .title')).toHaveText('Live');
});
