import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
});

const FILES = {
  'journal/j.md': '---\ntitle: J\ntype: journal\n---\n## Notes\n[[topics/Data Migration]]\n## End\nCursor here\n',
  'topics/Data Migration.md': '---\ntitle: Data Migration\ntype: topic\n---\nx\n',
};

async function openJournal(page: Page): Promise<void> {
  await openVault(page, FILES, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'J')).click();
  // Caret on the last line so the link above is drawn, not raw.
  await page.locator('.cm-line', { hasText: 'Cursor here' }).click();
}

const row = (page: Page) => page.locator('.cm-line', { hasText: 'Data Migration' });

test.describe('a click only follows a link when it lands on the link', () => {
  test('clicking the empty space to the right of a link stays on the note and shows the raw [[link]] on that line', async ({ page }) => {
    await openJournal(page);
    const line = (await row(page).boundingBox())!;
    const text = (await row(page).locator('.cm-link').boundingBox())!;
    await page.mouse.click(text.x + text.width + 40, line.y + line.height / 2);
    await expect(page).toHaveURL(/note\/journal\/j\.md/);
    await expect(page.locator('.cm-line', { hasText: '[[topics/Data Migration]]' })).toHaveCount(1);
    await page.mouse.click(line.x + line.width - 20, line.y + line.height / 2); // far right of the row
    await expect(page).toHaveURL(/note\/journal\/j\.md/);
  });

  test('clicking the link text, or its first and last letters, still opens the note', async ({ page }) => {
    await openJournal(page);
    const text = (await row(page).locator('.cm-link').boundingBox())!;
    const y = text.y + text.height / 2;
    await page.mouse.click(text.x + text.width - 3, y); // the last letter
    await expect(page).toHaveURL(/note\/topics\/Data%20Migration\.md/);
    await page.goBack();
    await page.locator('.cm-content').waitFor();
    await page.locator('.cm-line', { hasText: 'Cursor here' }).click();
    const t2 = (await row(page).locator('.cm-link').boundingBox())!;
    await page.mouse.click(t2.x + 3, t2.y + t2.height / 2); // the first letter
    await expect(page).toHaveURL(/note\/topics\/Data%20Migration\.md/);
  });
});
