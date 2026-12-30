import { expect, test } from '@playwright/test';
import { nav, noteItem, openVault, readFileOrEmpty } from './helpers';

const SNIPPET = '---\ntitle: SQL - Reset Sequence\ntype: snippet\n---\n\nDELETE FROM t;\n';
const FILES: Record<string, string> = {
  'snippets/SQL - Reset Sequence.md': SNIPPET,
  'other.md': '---\ntitle: Other\ntype: note\ntags: [sql-tools, ops]\n---\nx\n',
};

test.describe('tags in the Properties panel, like people and projects', () => {
  test('a note with no tags gets an Add a tag box: type-ahead from existing tags, # and spaces handled, written to tags: and nothing else', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto('/');
    const dir = await openVault(page, FILES);
    await nav(page, 'Notes').click();
    await (await noteItem(page, 'SQL - Reset Sequence')).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    const side = page.locator('#note-side');
    await expect(side.locator('dt', { hasText: /^tags$/ })).toBeVisible();
    await expect(page.locator('#prop-tag')).toHaveAttribute('placeholder', '+ Add a tag');
    // Existing tags are offered as you type.
    await page.locator('#prop-tag').fill('sql');
    await expect(page.locator('.suggest')).toContainText('sql-tools');
    await page.locator('#prop-tag').fill('#Data Fix');
    await page.locator('#prop-tag').press('Enter');
    await expect(side.locator('.projchip', { hasText: '#Data-Fix' })).toBeVisible();
    await expect
      .poll(() => readFileOrEmpty(page, dir, 'snippets/SQL - Reset Sequence.md'), { timeout: 5000 })
      .toBe(SNIPPET.replace('type: snippet\n', 'type: snippet\ntags: [Data-Fix]\n'));
    await expect(page.locator('#prop-tag')).toHaveAttribute('placeholder', '+ Another tag');
    await page.locator('#prop-tag').fill('ops');
    await page.locator('#prop-tag').press('Enter');
    await expect.poll(() => readFileOrEmpty(page, dir, 'snippets/SQL - Reset Sequence.md'), { timeout: 5000 }).toContain('tags: [Data-Fix, ops]');
    // Adding the same tag again changes nothing.
    await page.locator('#prop-tag').fill('OPS');
    await page.locator('#prop-tag').press('Enter');
    await expect(side.locator('.projchip', { hasText: '#ops' })).toHaveCount(1);
    // × takes one out, and the last one leaves an empty list.
    await page.getByRole('button', { name: 'Remove #Data-Fix' }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'snippets/SQL - Reset Sequence.md'), { timeout: 5000 }).toContain('tags: [ops]');
    await page.getByRole('button', { name: 'Remove #ops' }).click();
    await expect
      .poll(() => readFileOrEmpty(page, dir, 'snippets/SQL - Reset Sequence.md'), { timeout: 5000 })
      .toBe(SNIPPET.replace('type: snippet\n', 'type: snippet\ntags: []\n'));
  });

  test('a tag chip searches that tag, and the tags are no longer a second read-only row', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto('/');
    await openVault(page, FILES);
    await nav(page, 'Notes').click();
    await (await noteItem(page, 'Other')).click();
    const side = page.locator('#note-side');
    await expect(side.locator('dt', { hasText: /^tags$/ })).toHaveCount(1);
    await expect(side.locator('.projchip')).toHaveCount(2);
    await side.locator('.projchip', { hasText: '#ops' }).getByRole('button', { name: '#ops', exact: true }).click();
    await expect(page.locator('#search-q')).toHaveValue('tag:ops');
  });
});
