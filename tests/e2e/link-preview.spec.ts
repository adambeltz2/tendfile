import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES = {
  'main.md': '---\ntitle: Main\n---\nSee [[Pricing]] and [[Nowhere]] and [[Dup]] and [list](notes/list.md).\n\nCursor goes here.\n',
  'pricing.md':
    '---\ntitle: Pricing\ntags: [x]\n---\n# Pricing\n\nThe price is **ten**.\n- [ ] Check it\n\nLine 4\nLine 5\nLine 6\nLine 7\nLine 8\nLine 9\nLine 10\n',
  'notes/list.md': 'Just the list note.\n',
  'a/Dup.md': 'one\n',
  'b/Dup.md': 'two\n',
};

async function open(page: Page): Promise<string> {
  const dir = await openVault(page, FILES, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Main')).click();
  await page.locator('.cm-content').waitFor();
  // Put the caret on the last line so the links above are drawn, not raw.
  await page.locator('.cm-line', { hasText: 'Cursor goes here' }).click();
  return dir;
}

const link = (page: Page, text: string) => page.locator('.cm-line', { hasText: 'See' }).getByText(text).first();
const tip = (page: Page) => page.locator('.cm-link-preview');

test.describe('hover preview on note links', () => {
  test('hovering a [[link]] shows the first lines of the note, without its front matter or a repeated title, and says there is more', async ({ page }) => {
    const dir = await open(page);
    await link(page, 'Pricing').hover();
    await expect(tip(page)).toBeVisible();
    await expect(tip(page).locator('.cm-lp-title')).toHaveText('Pricing');
    await expect(tip(page).locator('.cm-lp-path')).toHaveText('pricing.md');
    await expect(tip(page).locator('.cm-lp-text')).toContainText('The price is **ten**.');
    await expect(tip(page).locator('.cm-lp-text')).toContainText('- [ ] Check it');
    await expect(tip(page).locator('.cm-lp-text')).not.toContainText('tags:');
    await expect(tip(page).locator('.cm-lp-text')).not.toContainText('# Pricing');
    await expect(tip(page).locator('.cm-lp-text')).toContainText('…');
    await expect(tip(page).locator('.cm-lp-text')).not.toContainText('Line 10');
    expect(await readFile(page, dir, 'main.md')).toBe(FILES['main.md']); // looking writes nothing
  });

  test('a link to a note that does not exist says so, and an ambiguous one lists the matches', async ({ page }) => {
    await open(page);
    await link(page, 'Nowhere').hover();
    await expect(tip(page)).toContainText('No note by this name yet');
    await page.mouse.move(5, 5);
    await expect(tip(page)).toHaveCount(0);
    await link(page, 'Dup').hover();
    await expect(tip(page)).toContainText('More than one note matches');
    await expect(tip(page)).toContainText('a/Dup.md');
    await expect(tip(page)).toContainText('b/Dup.md');
  });

  test('a markdown link shows its note too, and moving away closes the preview', async ({ page }) => {
    await open(page);
    await link(page, 'list').hover();
    await expect(tip(page).locator('.cm-lp-text')).toHaveText('Just the list note.');
    await page.mouse.move(5, 5);
    await expect(tip(page)).toHaveCount(0);
  });

  test('clicking the link still opens the note', async ({ page }) => {
    await open(page);
    await link(page, 'Pricing').hover();
    await expect(tip(page)).toBeVisible();
    await link(page, 'Pricing').click();
    await expect(page.locator('.cm-content')).toContainText('The price is');
  });

  test('the preview shows the note as it is now, after it was changed', async ({ page }) => {
    await open(page);
    await link(page, 'Pricing').hover();
    await expect(tip(page).locator('.cm-lp-text')).toContainText('The price is');
    await page.mouse.move(5, 5);
    await expect(tip(page)).toHaveCount(0);
    await link(page, 'Pricing').click();
    await page.locator('.cm-line', { hasText: 'The price is' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' NEWTEXT');
    await expect(page.locator('.cm-content')).toContainText('NEWTEXT');
    await (await noteItem(page, 'Main')).click();
    await page.locator('.cm-line', { hasText: 'Cursor goes here' }).click();
    await link(page, 'Pricing').hover();
    await expect(tip(page).locator('.cm-lp-text')).toContainText('NEWTEXT');
  });
});

/** A finger on the screen: pointer events of type touch at the middle of an element, which is what a touch browser sends. */
async function touch(page: Page, target: ReturnType<typeof link>, kind: 'pointerdown' | 'pointerup' | 'pointermove', dx = 0): Promise<void> {
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2 + dx;
  const y = box.y + box.height / 2;
  await page.evaluate(
    ({ x, y, kind }) => {
      const el = document.elementFromPoint(x, y)!;
      el.dispatchEvent(
        new PointerEvent(kind, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 7, clientX: x, clientY: y, isPrimary: true }),
      );
    },
    { x, y, kind },
  );
}

test.describe('long press on a note link, on a touch screen', () => {
  test('resting a finger on a [[link]] shows the same preview, stays after the finger lifts, and does not open the link', async ({ page }) => {
    await open(page);
    const l = link(page, 'Pricing');
    await touch(page, l, 'pointerdown');
    await expect(tip(page)).toBeVisible();
    await expect(tip(page).locator('.cm-lp-title')).toHaveText('Pricing');
    await expect(tip(page).locator('.cm-lp-text')).toContainText('The price is **ten**.');
    await touch(page, l, 'pointerup');
    await expect(tip(page)).toBeVisible();
    await expect(page.locator('#note-title')).toHaveValue('Main'); // still in the note
    // The next touch anywhere puts it away.
    await touch(page, page.locator('.cm-line', { hasText: 'Cursor goes here' }), 'pointerdown');
    await expect(tip(page)).toHaveCount(0);
    await touch(page, page.locator('.cm-line', { hasText: 'Cursor goes here' }), 'pointerup');
  });

  test('a short touch, or a finger that drifts, shows nothing; a long press on a missing note says so', async ({ page }) => {
    await open(page);
    const l = link(page, 'Pricing');
    await touch(page, l, 'pointerdown');
    await touch(page, l, 'pointerup');
    await touch(page, l, 'pointerdown');
    await touch(page, l, 'pointermove', 40); // dragging: it is a scroll
    await expect.poll(() => tip(page).count(), { timeout: 1500 }).toBe(0);
    await touch(page, l, 'pointerup');
    await touch(page, link(page, 'Nowhere'), 'pointerdown');
    await expect(tip(page)).toContainText('No note by this name yet');
    await touch(page, link(page, 'Nowhere'), 'pointerup');
  });

  test('a mouse press does not start a long press', async ({ page }) => {
    await open(page);
    await link(page, 'Pricing').click({ delay: 700 });
    await expect(page.locator('#note-title')).toHaveValue('Pricing'); // it opened the note, as a click does
  });
});
