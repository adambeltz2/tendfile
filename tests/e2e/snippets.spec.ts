import { expect, test, type Page } from '@playwright/test';
import { listReady, nav, noteItem, openVault, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES = {
  'snippets/standup.md': '---\ntitle: Standup\ntype: snippet\n---\n\n- Yesterday: {{what}}\n- Today: {{what}}\n- Blocked: {{who}}\n',
  'anywhere/header.md': '---\ntitle: SQL header\ntype: snippet\n---\n-- Owner: Dana\n-- Table: ${HOME}\n',
  'snippets/log.md': '---\ntitle: Log line\ntype: snippet\n---\n## {{date}} {{weekday}} at {{time}} {{what}}\n',
  'draft.md': 'Draft',
  'plain.md': '---\ntitle: Standup ideas\ntype: note\n---\nnot a snippet\n',
};
const options = (page: Page) => page.locator('.cm-tooltip-autocomplete li');

async function openDraft(page: Page): Promise<string> {
  const dir = await openVault(page, FILES, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'draft')).click();
  await page.locator('.cm-content').waitFor();
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n');
  return dir;
}

test.describe('snippets', () => {
  test('typing / offers the snippets above the commands, by their titles', async ({ page }) => {
    await openDraft(page);
    await page.keyboard.type('/');
    await expect(options(page).filter({ hasText: '/standup' })).toBeVisible();
    await expect(options(page).filter({ hasText: '/sql-header' })).toBeVisible();
    await expect(options(page).filter({ hasText: '/table' })).toBeVisible();
    await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('Snippets');
    await page.keyboard.type('stand');
    await expect(options(page)).toHaveCount(1);
    await expect(options(page).filter({ hasText: 'standup-ideas' })).toHaveCount(0); // a note that is not type: snippet is not offered
  });

  test('typing /snippet lists only the snippets, as /snippet-name, and Enter inserts one; going back to / brings the commands back', async ({ page }) => {
    const dir = await openDraft(page);
    await page.keyboard.type('/snippet');
    await expect(options(page)).toHaveCount(3); // standup, sql-header, log-line: no /table
    await expect(options(page).filter({ hasText: '/snippet-standup' })).toBeVisible();
    await expect(options(page).filter({ hasText: '/snippet-sql-header' })).toBeVisible();
    await expect(options(page).filter({ hasText: '/table' })).toHaveCount(0);
    await page.keyboard.type('-sql');
    await expect(options(page)).toHaveCount(1);
    await listReady(page);
    await page.keyboard.press('Enter');
    await expect.poll(() => readFileOrEmpty(page, dir, 'draft.md'), { timeout: 5000 }).toBe('Draft\n-- Owner: Dana\n-- Table: ${HOME}');
    // Back to a bare slash: the commands are listed again beside the snippets.
    await page.keyboard.type('\n/');
    await expect(options(page).filter({ hasText: '/table' })).toBeVisible();
    await expect(options(page).filter({ hasText: '/standup' })).toBeVisible();
    await page.keyboard.type('sni');
    await expect(options(page).filter({ hasText: '/snippet-standup' })).toBeVisible();
    await page.keyboard.press('Backspace'); // /sn: back to plain /name labels
    await expect(options(page).filter({ hasText: '/standup' })).toBeVisible();
    await expect(options(page).filter({ hasText: '/snippet-standup' })).toHaveCount(0);
  });

  test('Enter puts the snippet at the cursor, each blank is selected to type over, and Tab moves to the next', async ({ page }) => {
    const dir = await openDraft(page);
    await page.keyboard.type('/stand');
    await expect(options(page)).toHaveCount(1);
    await listReady(page);
    await page.keyboard.press('Enter');
    await expect(page.locator('.cm-line', { hasText: 'Yesterday' })).toBeVisible();
    await page.keyboard.type('shipped it'); // the first blank is selected: type over it
    await page.keyboard.press('Tab');
    await page.keyboard.type('reviewing');
    await page.keyboard.press('Tab');
    await page.keyboard.type('nobody');
    await expect
      .poll(() => readFileOrEmpty(page, dir, 'draft.md'), { timeout: 5000 })
      .toBe('Draft\n- Yesterday: shipped it\n- Today: reviewing\n- Blocked: nobody');
  });

  test('the insertion is one editor edit: Undo takes the whole snippet back, Redo puts it again', async ({ page }) => {
    const dir = await openDraft(page);
    await page.keyboard.type('/stand');
    await expect(options(page)).toHaveCount(1);
    await listReady(page);
    await page.keyboard.press('Enter');
    await expect(page.locator('.cm-line', { hasText: 'Yesterday' })).toBeVisible();
    await page.locator('#note-undo').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'draft.md'), { timeout: 5000 }).toBe('Draft\n/stand'); // back to what was typed
    await page.locator('#note-redo').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'draft.md'), { timeout: 5000 }).toBe('Draft\n- Yesterday: what\n- Today: what\n- Blocked: who');
  });

  test('a snippet with no blanks goes in as written, keeping a literal ${ as typed, and the snippet note itself is untouched', async ({ page }) => {
    const dir = await openDraft(page);
    await page.keyboard.type('/sql');
    await expect(options(page)).toHaveCount(1);
    await listReady(page);
    await page.keyboard.press('Enter');
    await expect.poll(() => readFileOrEmpty(page, dir, 'draft.md'), { timeout: 5000 }).toBe('Draft\n-- Owner: Dana\n-- Table: ${HOME}');
    expect(await readFileOrEmpty(page, dir, 'anywhere/header.md')).toBe(FILES['anywhere/header.md']);
  });

  test('{{date}}, {{weekday}} and {{time}} are filled in at the insert, and only the other names are blanks', async ({ page }) => {
    const dir = await openDraft(page);
    await page.keyboard.type('/log-line');
    await expect(options(page)).toHaveCount(1);
    await listReady(page);
    await page.keyboard.press('Enter');
    await page.keyboard.type('shipped it'); // the one blank is selected: type over it
    await expect
      .poll(() => readFileOrEmpty(page, dir, 'draft.md'), { timeout: 5000 })
      .toMatch(/^Draft\n## \d{4}-\d{2}-\d{2} (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) at \d{2}:\d{2} shipped it$/);
    expect(await readFileOrEmpty(page, dir, 'snippets/log.md')).toBe(FILES['snippets/log.md']);
  });

  test('snippet notes are ordinary notes: they are in the list, and typed, so not in the Inbox', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await nav(page, 'Notes').click();
    await expect(page.locator('.note-item', { hasText: /^Standup$/ })).toBeVisible();
    await nav(page, 'Inbox').click();
    await expect(page.locator('.title')).toHaveText('Inbox');
    await expect(page.locator('.rv-card', { hasText: 'SQL header' })).toHaveCount(0);
    await expect(page.locator('.rv-card', { hasText: 'Standup' })).toHaveCount(0);
  });
});
