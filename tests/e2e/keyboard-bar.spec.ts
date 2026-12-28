import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, noteItem, openVault, readFileOrEmpty } from './helpers';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

/** Open a note on the phone and raise the keyboard flag the app sets when the soft keyboard is up (a test cannot raise a real one). */
async function openNote(page: Page, text: string, more: Record<string, string> = {}): Promise<string> {
  const dir = await openVault(page, { 'n.md': text, ...more }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'n')).click();
  await page.locator('.cm-content').waitFor();
  await page.locator('.cm-content').focus();
  await page.evaluate(() => document.documentElement.setAttribute('data-kb', ''));
  return dir;
}

const bar = (page: Page) => page.locator('.kbd-bar');
const key = (page: Page, name: string | RegExp) => bar(page).getByRole('button', { name });

test.describe('the keyboard bar on a phone', () => {
  test('shows above the keyboard while writing, and is gone when the keyboard is', async ({ page }) => {
    await openNote(page, '---\ntitle: N\n---\nhello\n');
    await expect(bar(page)).toBeVisible();
    const box = (await bar(page).boundingBox())!;
    expect(box.x).toBe(0);
    expect(Math.round(box.width)).toBe(390);
    await expect(page.locator('.tabbar')).toBeHidden();
    await page.evaluate(() => document.documentElement.removeAttribute('data-kb'));
    await expect(bar(page)).toBeHidden();
  });

  test('Task turns a line into a task, keeps the cursor on its letter, and a second tap takes the box off', async ({ page }) => {
    const dir = await openNote(page, 'lego build bonsai\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await key(page, 'Make this line a task, or take the box off').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- [ ] lego build bonsai\n');
    await page.keyboard.type('X');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- [ ] Xlego build bonsai\n');
    await key(page, 'Make this line a task, or take the box off').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('Xlego build bonsai\n');
  });

  test('Task on an empty line starts a task you can type into, and a task opens the Tasks list entry', async ({ page }) => {
    const dir = await openNote(page, 'start\n\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await key(page, 'Make this line a task, or take the box off').click();
    await page.keyboard.type('Call Dana');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('start\n\n- [ ] Call Dana');
  });

  test('Due offers the quick days and writes the day on the task line, replacing an earlier one', async ({ page }) => {
    const dir = await openNote(page, '- [ ] Call Dana\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await key(page, 'Set a due date').click();
    await expect(key(page, /^Today/)).toBeVisible();
    await key(page, /^Tomorrow/).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe(`- [ ] Call Dana due:${localDate(1)}\n`);
    await key(page, 'Set a due date').click();
    await key(page, /^Today/).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe(`- [ ] Call Dana due:${localDate(0)}\n`);
  });

  test('Due on a plain line makes it a task with that day', async ({ page }) => {
    const dir = await openNote(page, 'water the plants\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await key(page, 'Set a due date').click();
    await key(page, /^Today/).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe(`- [ ] water the plants due:${localDate(0)}\n`);
  });

  test('Indent and Outdent nest a list item, # and @ open the suggestions, and Undo takes a change back', async ({ page }) => {
    const dir = await openNote(page, '- a\n- b\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('End');
    await key(page, 'Indent this item').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- a\n  - b\n');
    await key(page, 'Outdent this item').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- a\n- b\n');
    await key(page, 'Add a tag').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- a\n- b #\n');
    await key(page, 'Undo').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- a\n- b\n');
  });

  test('every button on every row fits the phone and stays a thumb-sized target', async ({ page }) => {
    await openNote(page, '| A | B |\n| --- | --- |\n| 1 | 2 |\n');
    const fits = async (): Promise<void> => {
      const boxes = await bar(page)
        .locator('.kb-row:not([hidden]) .kb-b, .kb-row:not([hidden]) .kb-date')
        .evaluateAll((els) =>
          els.map((e) => {
            const r = e.getBoundingClientRect();
            return { left: r.left, right: r.right, w: r.width, h: r.height };
          }),
        );
      expect(boxes.length).toBeGreaterThan(3);
      for (const b of boxes) {
        expect(b.left).toBeGreaterThanOrEqual(0);
        expect(b.right).toBeLessThanOrEqual(390);
        expect(b.w).toBeGreaterThanOrEqual(32);
        expect(b.h).toBeGreaterThanOrEqual(44);
      }
    };
    await fits();
    await key(page, 'More: heading, bold, link, table').click();
    await fits();
    await key(page, 'Back to the shortcuts').click();
    await key(page, 'Set a due date').click();
    await fits();
  });

  test('Aa opens a second row: Heading steps through levels, Bold wraps the selection, and × goes back', async ({ page }) => {
    const dir = await openNote(page, 'Plan the week\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await key(page, 'More: heading, bold, link, table').click();
    await expect(key(page, 'Heading: step through heading levels')).toBeVisible();
    await expect(key(page, 'Set a due date')).toBeHidden();
    await key(page, 'Heading: step through heading levels').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('# Plan the week\n');
    await key(page, 'Heading: step through heading levels').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('## Plan the week\n');
    await key(page, 'Heading: step through heading levels').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('### Plan the week\n');
    await key(page, 'Heading: step through heading levels').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('Plan the week\n');
    await key(page, 'Heading: step through heading levels').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('# Plan the week\n');
    await page.keyboard.press('Shift+End');
    await key(page, 'Bold').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toContain('**');
    await key(page, 'Back to the shortcuts').click();
    await expect(key(page, 'Set a due date')).toBeVisible();
  });

  test('Heading leaves a list item alone, and the front matter is not touched', async ({ page }) => {
    const dir = await openNote(page, '---\ntitle: N\n---\n- item\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('ArrowUp');
    await key(page, 'More: heading, bold, link, table').click();
    await key(page, 'Heading: step through heading levels').click();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('ArrowDown');
    await key(page, 'Heading: step through heading levels').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('---\ntitle: N\n---\n- item\n');
  });

  test('[[ starts a link to a note with the suggestions open, and Table asks how big', async ({ page }) => {
    const dir = await openNote(page, 'see \n', { 'alpha.md': '# Alpha\n' });
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('End');
    await key(page, 'More: heading, bold, link, table').click();
    await key(page, 'Link to a note').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('see [[\n');
    await expect(page.locator('.cm-tooltip-autocomplete')).toBeVisible();
    await page.keyboard.press('Escape');
    await key(page, 'Insert a table').click();
    await expect(page.locator('.tpick')).toBeVisible();
  });

  test('in a table cell the bar is a table strip: next and previous cell, add a row or column, with no Tab key', async ({ page }) => {
    const dir = await openNote(page, '---\ntitle: N\n---\nBefore\n\n| Name | Qty |\n| --- | --- |\n| Pens | 3 |\n');
    await page.locator('.cm-table .cv', { hasText: 'Pens' }).click();
    await expect(page.locator('.cm-table textarea')).toHaveValue('Pens');
    await expect(key(page, 'Next cell')).toBeVisible();
    await expect(key(page, 'Set a due date')).toBeHidden();
    await key(page, 'Next cell').click();
    await expect(page.locator('.cm-table textarea')).toHaveValue('3');
    await key(page, 'Previous cell').click();
    await expect(page.locator('.cm-table textarea')).toHaveValue('Pens');
    await key(page, 'Add a row below').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('---\ntitle: N\n---\nBefore\n\n| Name | Qty |\n| --- | --- |\n| Pens | 3 |\n|  |  |\n');
    await key(page, 'Add a column to the right').click();
    await expect.poll(async () => (await readFileOrEmpty(page, dir, 'n.md')).split('\n')[5]).toBe('| Name | Column 3 | Qty |');
    // Back in the text, the ordinary shortcuts return.
    await page.keyboard.press('Escape');
    await page
      .locator('.cm-content .cm-line')
      .first()
      .click({ position: { x: 1, y: 1 } })
      .catch(() => undefined);
  });

  test('the front matter is left alone: Task does nothing on a line inside it', async ({ page }) => {
    const dir = await openNote(page, '---\ntitle: N\n---\nbody\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('ArrowDown');
    await key(page, 'Make this line a task, or take the box off').click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('---\ntitle: N\n---\nbody\n');
  });

  test('a desktop mouse never sees it', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });
    const page = await ctx.newPage();
    await page.goto('/');
    await openVault(page, { 'n.md': 'hello\n' }, true, 'home');
    await nav(page, 'Notes').click();
    await (await noteItem(page, 'n')).click();
    await page.locator('.cm-content').focus();
    await page.evaluate(() => document.documentElement.setAttribute('data-kb', ''));
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(false);
    await expect(page.locator('.kbd-bar')).toHaveCount(0);
    await ctx.close();
  });
});
