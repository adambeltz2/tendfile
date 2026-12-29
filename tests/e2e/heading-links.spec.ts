import { expect, test, type Page } from '@playwright/test';
import { listReady, nav, noteItem, openVault, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILLER = Array.from({ length: 60 }, (_, i) => `Filler line ${i}.`).join('\n\n');
const PLAN = `---\ntitle: Plan\n---\n# Plan\nIntro text.\n\n## Goals\nShip it.\n\n${FILLER}\n\n## Risks\nFirst risk.\nSecond risk.\n\n## After\nLater.\n`;
const MAIN =
  '---\ntitle: Main\n---\nSee [[Plan#Risks]] and [[Plan#Nope]] and [[Plan#Goals|the goals]] and [md](plan.md#Risks).\n\nGo [[#Bottom]].\n\nCursor goes here.\n\n' +
  FILLER +
  '\n\n## Bottom\nThe end.\n';

async function open(page: Page, name = 'Main'): Promise<string> {
  const dir = await openVault(page, { 'main.md': MAIN, 'plan.md': PLAN, 'draft.md': 'Draft' }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, name)).click();
  await page.locator('.cm-content').waitFor();
  return dir;
}

const tip = (page: Page) => page.locator('.cm-link-preview');
const link = (page: Page, text: string) => page.locator('.cm-line', { hasText: 'See' }).getByText(text).first();
/** Put the caret on the last line so the links above are drawn, not raw. */
const away = (page: Page) => page.locator('.cm-line', { hasText: 'Cursor goes here' }).click();

test.describe('links to a heading', () => {
  test('hovering [[Note#Heading]] shows that section, not the top of the note', async ({ page }) => {
    const dir = await open(page);
    await away(page);
    await link(page, 'Plan#Risks').hover();
    await expect(tip(page).locator('.cm-lp-title')).toHaveText('Plan › Risks');
    await expect(tip(page).locator('.cm-lp-text')).toHaveText('First risk.\nSecond risk.');
    await expect(tip(page).locator('.cm-lp-text')).not.toContainText('Intro text');
    expect(await readFileOrEmpty(page, dir, 'main.md')).toBe(MAIN);
  });

  test('a heading that is not in the note says so and shows the opening of the note', async ({ page }) => {
    await open(page);
    await away(page);
    await link(page, 'Plan#Nope').hover();
    await expect(tip(page)).toContainText('There is no heading “Nope” in this note');
    await expect(tip(page).locator('.cm-lp-text')).toContainText('Intro text');
  });

  test('a markdown link with #Heading previews and opens the same way', async ({ page }) => {
    await open(page);
    await away(page);
    await link(page, 'md').hover();
    await expect(tip(page).locator('.cm-lp-text')).toContainText('First risk.');
  });

  test('clicking opens the note at that heading', async ({ page }) => {
    await open(page);
    await away(page);
    await link(page, 'Plan#Risks').click();
    await expect(page.locator('.cm-line', { hasText: 'Second risk' })).toBeInViewport();
    await expect(page.locator('.cm-line', { hasText: 'Risks' }).first()).toBeInViewport();
  });

  test('[[#Heading]] goes to a heading of the same note', async ({ page }) => {
    await open(page);
    await away(page);
    await page.locator('.cm-line', { hasText: 'Go' }).getByText('#Bottom').first().click();
    await expect(page.locator('.cm-line', { hasText: 'The end.' })).toBeInViewport();
  });

  test('typing [[Plan# offers the headings of Plan, and Enter finishes the link', async ({ page }) => {
    const dir = await open(page, 'draft');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\n[[Plan#');
    const options = page.locator('.cm-tooltip-autocomplete li');
    await expect(options).toHaveText(['Plan', 'Goals', 'Risks', 'After']);
    await page.keyboard.type('Ri');
    await expect(options).toHaveCount(1);
    await listReady(page);
    await page.keyboard.press('Enter');
    await expect.poll(() => readFileOrEmpty(page, dir, 'draft.md'), { timeout: 5000 }).toBe('Draft\n[[Plan#Risks]]');
  });
});
