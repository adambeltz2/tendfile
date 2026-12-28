import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const NOTE = "---\ntitle: N\n---\n```sql\nSELECT id FROM t -- all\nWHERE n = 10 AND s = 'x'\n```\n\n```text\nSELECT stays plain\n```\n\n```\nSELECT too\n```\n";

async function open(page: Page, text: string): Promise<string> {
  const dir = await openVault(page, { 'n.md': text }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'N')).click();
  await page.locator('.cm-content').waitFor();
  return dir;
}

test.describe('code block colours', () => {
  test('a known language colours keywords, strings, numbers and comments, and the note is not changed', async ({ page }) => {
    const dir = await open(page, NOTE);
    const sql = page.locator('.cm-line', { hasText: 'SELECT id' });
    await expect(sql.locator('.cm-t-keyword')).toHaveText(['SELECT', 'FROM']);
    await expect(sql.locator('.cm-t-comment')).toHaveText('-- all');
    const second = page.locator('.cm-line', { hasText: 'WHERE n' });
    await expect(second.locator('.cm-t-number')).toHaveText('10');
    await expect(second.locator('.cm-t-string')).toHaveText("'x'");
    await expect(second.locator('.cm-t-keyword')).toHaveText(['WHERE', 'AND']);
    expect(await readFileOrEmpty(page, dir, 'n.md')).toBe(NOTE);
  });

  test('an unknown language and a block with no language stay plain text', async ({ page }) => {
    await open(page, NOTE);
    await expect(page.locator('.cm-line', { hasText: 'SELECT stays plain' }).locator('[class*="cm-t-"]')).toHaveCount(0);
    await expect(page.locator('.cm-line', { hasText: 'SELECT too' }).locator('[class*="cm-t-"]')).toHaveCount(0);
  });

  test('colours do not rely on a hue: keywords are bold, comments italic and muted, strings tinted, numbers underlined', async ({ page }) => {
    await open(page, NOTE);
    const sql = page.locator('.cm-line', { hasText: 'SELECT id' });
    await expect(sql.locator('.cm-t-keyword').first()).toHaveCSS('font-weight', '700');
    await expect(sql.locator('.cm-t-comment')).toHaveCSS('font-style', 'italic');
    const second = page.locator('.cm-line', { hasText: 'WHERE n' });
    await expect(second.locator('.cm-t-number')).toHaveCSS('text-decoration-line', 'underline');
    await expect(second.locator('.cm-t-string')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  });

  test('typing inside a block recolours it as you type', async ({ page }) => {
    await open(page, NOTE);
    await page.locator('.cm-line', { hasText: 'WHERE n' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' ORDER BY id');
    await expect(page.locator('.cm-line', { hasText: 'ORDER BY' }).locator('.cm-t-keyword')).toHaveText(['WHERE', 'AND', 'ORDER', 'BY']);
  });

  test('a very large block still opens quickly', async ({ page }) => {
    const big = `---\ntitle: N\n---\n\`\`\`sql\n${Array.from({ length: 3000 }, (_, i) => `SELECT ${i} FROM t -- row ${i}`).join('\n')}\n\`\`\`\n`;
    const t0 = Date.now();
    await open(page, big);
    await expect(page.locator('.cm-line', { hasText: 'SELECT 0 FROM' }).locator('.cm-t-keyword').first()).toBeVisible();
    expect(Date.now() - t0).toBeLessThan(8000);
  });
});
