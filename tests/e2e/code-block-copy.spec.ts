import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, readFileOrEmpty } from './helpers';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const NOTE = '---\ntitle: N\n---\nIntro\n\n```sql\nSELECT 1\nFROM t\n```\n\nmiddle\n\n```\nplain text\n```\n';

async function open(page: Page, text: string): Promise<string> {
  const dir = await openVault(page, { 'n.md': text }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'N')).click();
  await page.locator('.cm-content').waitFor();
  return dir;
}

const clip = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());

test.describe('code blocks', () => {
  test('each block shows its language and a Copy button, and Copy puts the code (without the fences) on the clipboard', async ({ page }) => {
    const dir = await open(page, NOTE);
    const bars = page.locator('.cm-code-bar');
    await expect(bars).toHaveCount(2);
    await expect(bars.first().locator('.cm-code-lang')).toHaveText('sql');
    await expect(bars.nth(1).locator('.cm-code-lang')).toHaveCount(0);
    await bars.first().getByRole('button', { name: 'Copy this sql code' }).click();
    await expect(bars.first().getByRole('button')).toHaveText('Copied');
    expect(await clip(page)).toBe('SELECT 1\nFROM t');
    await bars.nth(1).getByRole('button', { name: 'Copy this code' }).click();
    expect(await clip(page)).toBe('plain text');
    await expect(bars.first().getByRole('button')).toHaveText('Copy'); // back after a moment
    expect(await readFileOrEmpty(page, dir, 'n.md')).toBe(NOTE); // copying changes nothing
  });

  test('Copy reads the block as it is now, after it has been edited', async ({ page }) => {
    await open(page, NOTE);
    await page.locator('.cm-line', { hasText: 'SELECT 1' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' WHERE x = 2');
    await page.locator('.cm-code-bar').first().getByRole('button').click();
    expect(await clip(page)).toBe('SELECT 1 WHERE x = 2\nFROM t');
  });

  test('the bar stays on the opening line and does not push the code or the note around', async ({ page }) => {
    await open(page, NOTE);
    const line = page.locator('.cm-code-open').first();
    const bar = page.locator('.cm-code-bar').first();
    const lb = (await line.boundingBox())!;
    const bb = (await bar.boundingBox())!;
    expect(bb.y).toBeGreaterThanOrEqual(lb.y - 1);
    expect(bb.y + bb.height).toBeLessThanOrEqual(lb.y + lb.height + 1);
    expect(bb.x + bb.width).toBeLessThanOrEqual(lb.x + lb.width + 1);
  });
});
